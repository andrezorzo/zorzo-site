"""Serve the site locally with one origin, as CloudFront does in production (zorzo-api ADR 0003).

Static files from the built site (`dist/`, or `--root DIR`), as `python3 -m http.server` would; `/data/` and
`/demo-data/` from the repository's folders, which the build leaves out (production serves `/data/` from the
bucket); `/api/*` forwarded to the API, with the response streamed as it arrives so the question's events show
live, and `/dash/*` to the dashboard, so the trace link opens on the same origin.

  python3 tools/serve.py [PORT] [--root DIR]      (or: npm run serve, which builds first)

PORT defaults to 4173; 0 binds a free port, and the line printed at start says which. The API address comes from
API_URL (default http://127.0.0.1:8000) and the dashboard's from DASH_URL (default http://127.0.0.1:8001,
zorzo-api's compose `dashboard` service). Binds to 127.0.0.1.
"""
import argparse, http.client, os, posixpath, stat
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
API = urlsplit(os.environ.get("API_URL", "http://127.0.0.1:8000"))
DASH = urlsplit(os.environ.get("DASH_URL", "http://127.0.0.1:8001"))
UPSTREAMS = {"/api/": API, "/dash/": DASH}                                # path prefix → where it goes
REPO_FOLDERS = ("/data/", "/demo-data/")                                  # served from the repository, not the build
FORWARDED = ("Content-Type", "Accept")                                    # request headers the upstreams read
HOP_BY_HOP = {"connection", "keep-alive", "transfer-encoding", "upgrade"}   # never copied back
DOT_SEGMENTS = {".", ".."}
SEGMENT_SAFE = "!$&'()*+,;=:@"                                            # sub-delims, ":" and "@" stay as sent (RFC 3986 pchar)
REFUSED = ()                                                              # a path no route takes: 404


def requested(target):
    """The request target's path, decoded, and its query: split the way SimpleHTTPRequestHandler maps a path (no
    `//host` authority), so routing and mapping read the same string."""
    path, _, query = target.partition("#")[0].partition("?")
    return unquote(path), query


def encoded_normalized(encoded):
    """The path `encoded`, still encoded, with its dot segments (escaped ones too) and repeated slashes resolved,
    inside the root, a trailing '/' kept, each segment re-encoded byte for byte (a `%2F` stays inside its segment, a
    raw byte http.server read as Latin-1 becomes its escape, so the path is ASCII); or None for a segment hiding a
    `..` behind an escaped slash."""
    segments = []
    for segment in encoded.split("/"):
        name = unquote(segment, encoding="latin-1")
        if "/" in name and ".." in name.split("/"):
            return None
        if name == "..":
            segments = segments[:-1]
        elif segment and name != ".":
            segments.append(quote(name, safe=SEGMENT_SAFE, encoding="latin-1"))
    return "/" + "/".join(segments) + ("/" if encoded.endswith("/") and segments else "")


def normalized(raw):
    """`raw` with its dot segments and repeated slashes resolved, inside the root, a trailing '/' kept."""
    clean = posixpath.normpath("/" + raw.lstrip("/"))
    return clean + "/" if raw.endswith("/") and clean != "/" else clean


def prefixed(clean, prefixes):
    """The prefix `clean` falls under (the bare folder, `/dash`, included), or None."""
    return next((prefix for prefix in prefixes if (clean.rstrip("/") + "/").startswith(prefix)), None)


class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        raw, _ = requested(self.path)
        clean = normalized(raw)
        prefix = prefixed(clean, REPO_FOLDERS)
        return self._send_repo_file(prefix, raw, clean) if prefix else super().send_head()

    def _send_repo_file(self, prefix, raw, clean):
        """A regular file inside the repository folder, opened without following a last-moment symlink and typed by
        the name asked for; anything else (a folder, a listing, a symlink out of the folder, a trailing '/', a dot
        segment, a name the filesystem refuses) gets a 404. `clean` is `raw` normalized."""
        if raw.endswith("/") or DOT_SEGMENTS & set(raw.split("/")):
            return self.send_error(404)
        try:
            folder = (ROOT / prefix.strip("/")).resolve()
            try:
                target = (ROOT / clean.lstrip("/")).resolve()
            except RuntimeError:   # a symlink loop, before Python 3.13
                return self.send_error(404)
            if folder not in target.parents:
                return self.send_error(404)
            file = os.fdopen(os.open(target, os.O_RDONLY | os.O_NOFOLLOW), "rb")
        except (ValueError, OSError):   # ValueError: a NUL byte in the name
            return self.send_error(404)
        try:
            info = os.fstat(file.fileno())
            if not stat.S_ISREG(info.st_mode):
                file.close()
                return self.send_error(404)
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(clean))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Length", str(info.st_size))
            self.send_header("Last-Modified", self.date_time_string(info.st_mtime))
            self.end_headers()
            return file
        except BaseException:
            file.close()
            raise

    def upstream(self):
        """Where the request goes, and the path to send it with, normalized; None for a file; REFUSED for a path
        hiding a `..` in a segment. The route is chosen on the decoded path normalized as `send_head` does."""
        encoded, _, query = self.path.partition("#")[0].partition("?")
        path = encoded_normalized(encoded)
        if path is None:
            return REFUSED
        prefix = prefixed(normalized(unquote(path)), UPSTREAMS)
        if prefix is None:
            return None
        return UPSTREAMS[prefix], path + (f"?{query}" if query else "")

    def route(self, local):
        """Forward the request upstream, refuse it, or answer it here with `local`."""
        route = self.upstream()
        if route is REFUSED: self.send_error(404)
        elif route: self.forward(*route)
        else: local()

    def do_GET(self): self.route(super().do_GET)
    def do_HEAD(self): self.route(super().do_HEAD)
    def do_POST(self): self.route(lambda: self.send_error(405))

    def forward(self, upstream, path):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        headers = {k: self.headers[k] for k in FORWARDED if self.headers[k]}
        conn = http.client.HTTPConnection(upstream.hostname, upstream.port or 80, timeout=60)
        try:
            conn.request(self.command, path, body or None, headers)
            res = conn.getresponse()
        except ValueError:   # a path or header http.client won't send (a control character, a non-ASCII query)
            conn.close()
            self.send_error(400)
            return
        except (OSError, http.client.HTTPException):
            conn.close()
            self.send_error(503, "upstream unreachable")   # the page reads an unreachable API as offline (zorzo-api LLD, "Front against the API")
            return
        try:
            self.send_response(res.status, res.reason)
            for name, value in res.getheaders():
                if name.lower() not in HOP_BY_HOP: self.send_header(name, value)
            self.end_headers()   # HTTP/1.0: the body ends when the connection closes
            while True:
                try:
                    chunk = res.read1(65536)
                except (OSError, http.client.HTTPException) as exc:
                    self.log_error("upstream stream ended early: %r", exc)
                    return
                if not chunk:
                    return
                self.wfile.write(chunk)
                self.wfile.flush()
        except OSError:
            pass   # the visitor left (a new question cancels the current one)
        finally:
            conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Serve the built site locally with one origin.")
    parser.add_argument("port", nargs="?", type=int, default=4173)
    parser.add_argument("--root", type=Path, default=ROOT / "dist", help="the built site (default: dist)")
    args = parser.parse_args()
    site = args.root.resolve()
    if not (site / "index.html").is_file():
        parser.error(f"{site} has no index.html: build the site first (npm run build)")
    server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, directory=str(site)))
    print(f"http://127.0.0.1:{server.server_address[1]}  {site}  (/api/* → {API.geturl()}, /dash/* → {DASH.geturl()})", flush=True)
    server.serve_forever()
