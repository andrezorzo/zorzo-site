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
import argparse, http.client, os, posixpath
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
API = urlsplit(os.environ.get("API_URL", "http://127.0.0.1:8000"))
DASH = urlsplit(os.environ.get("DASH_URL", "http://127.0.0.1:8001"))
UPSTREAMS = {"/api/": API, "/dash/": DASH}                                # path prefix → where it goes
REPO_FOLDERS = ("/data/", "/demo-data/")                                  # served from the repository, not the build
FORWARDED = ("Content-Type", "Accept")                                    # request headers the upstreams read
NOT_FOUND = "/nonexistent/zorzo-serve"                                   # a path that isn't there: a 404
HOP_BY_HOP = {"connection", "keep-alive", "transfer-encoding", "upgrade"}   # never copied back


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        # normalized first, so /data/../.env or /data/%2e%2e/... is not taken for a repository folder
        raw = unquote(urlsplit(path).path)
        clean = posixpath.normpath(raw)
        for prefix in REPO_FOLDERS:
            if (clean + "/").startswith(prefix):
                return self._repo_file(prefix, path, raw)
        return super().translate_path(path)

    def _repo_file(self, prefix, path, raw):
        """A regular file inside the repository folder, resolved; anything else (a folder, a listing, a symlink
        out of the folder, a trailing '/', a name the filesystem refuses) maps to a path that gives a 404."""
        if raw.endswith("/"):
            return NOT_FOUND
        try:
            target = Path(self._from(ROOT, path)).resolve()
            folder = (ROOT / prefix.strip("/")).resolve()
            inside = folder in target.parents and target.is_file()
        except (ValueError, OSError, RuntimeError):   # RuntimeError: a symlink loop, before Python 3.13
            return NOT_FOUND
        if not inside:
            return NOT_FOUND
        self._requested = (str(target), raw)   # the type comes from the name asked for, not the symlink's target
        return str(target)

    def guess_type(self, path):
        served, requested = getattr(self, "_requested", (None, None))
        return super().guess_type(requested if path == served else path)

    def _from(self, root, path):
        directory, self.directory = self.directory, str(root)
        try:
            return super().translate_path(path)
        finally:
            self.directory = directory

    def upstream(self):
        return next((url for prefix, url in UPSTREAMS.items() if self.path.startswith(prefix)), None)

    def do_GET(self):
        if (url := self.upstream()): self.forward(url)
        else: super().do_GET()

    def do_POST(self):
        if (url := self.upstream()): self.forward(url)
        else: self.send_error(405)

    def forward(self, upstream):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        headers = {k: self.headers[k] for k in FORWARDED if self.headers[k]}
        conn = http.client.HTTPConnection(upstream.hostname, upstream.port or 80, timeout=60)
        try:
            conn.request(self.command, self.path, body or None, headers)
            res = conn.getresponse()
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
