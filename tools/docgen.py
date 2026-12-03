"""What the site's page generators share (zorzo-site LLD, "Corpus sections" and "Blog").

Imported by tools/build_sections.py and tools/build_posts.py, which run it under their own uv script
metadata (markdown-it-py 4.3.0, pyyaml 6.0.3): Python puts a script's folder first on sys.path, so
`import docgen` finds this file. It is not run by itself.

- the front matter split and the review check of a Markdown file;
- the Markdown filter: commonmark with HTML off, the token allowlist and the link-host check;
- the domain's link_hosts;
- reading and writing a page byte for byte, the write atomic.
"""

import functools
import os
import stat
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

import yaml
from markdown_it import MarkdownIt
from markdown_it.token import Token

# zorzo-api's domain package next to this repository, where both tools read the corpus and the link hosts
DEFAULT_DOMAIN = Path(__file__).resolve().parents[2] / "zorzo-api" / "domains" / "zorzo" / "src" / "domain_zorzo"

# language code -> the lang attribute of its block
LANGS = {"en": "en", "pt": "pt-BR"}

MAX_HEADING = 6
NEW_FILE_MODE = 0o666  # a new page's mode before the umask, as open() would create it

# The constructs that stay as tags: headings, paragraphs, lists, tables, emphasis and links (zorzo-api LLD,
# "Published data"), with no attribute but a checked href and an ordered list's start when it is a
# non-negative integer other than 1. Hidden paragraphs (inside tight list items) render no tag.
BLOCK_KEPT = {
    "heading_open", "heading_close", "paragraph_open", "paragraph_close",
    "bullet_list_open", "bullet_list_close", "ordered_list_open", "ordered_list_close",
    "list_item_open", "list_item_close",
    "table_open", "table_close", "thead_open", "thead_close", "tbody_open", "tbody_close",
    "tr_open", "tr_close", "th_open", "th_close", "td_open", "td_close",
}
INLINE_KEPT = {"text", "strong_open", "strong_close", "em_open", "em_close"}

EXIT_OK = 0
EXIT_STALE = 1
EXIT_REFUSED = 2


class RefusedError(Exception):
    """An input the tool won't use; the message names the file and the rule, never a value."""


@functools.cache
def _parser() -> MarkdownIt:
    return MarkdownIt("commonmark", {"html": False}).enable("table")


def _shift(tag: str, heading_shift: int) -> str:
    return f"h{min(int(tag[1]) + heading_shift, MAX_HEADING)}"


def _text(content: str) -> Token:
    token = Token("text", "", 0)
    token.content = content
    return token


def _paragraph(content: str) -> list[Token]:
    inline = Token("inline", "", 0)
    inline.children = [_text(content)]
    return [Token("paragraph_open", "p", 1), inline, Token("paragraph_close", "p", -1)]


def _allowed_link(href: str, link_hosts: tuple[str, ...]) -> bool:
    """http or https to a link host or a subdomain of one (zorzo-api LLD, "6.4").

    The same rule as zorzo-api's rag_core/services/guard.py::_link_allowed, applied to a parsed href
    instead of free text.
    """
    try:
        url = urlsplit(href)
        host = (url.hostname or "").lower()
    except ValueError:
        return False
    if url.scheme.lower() not in ("http", "https") or not host:
        return False
    return any(host == allowed or host.endswith("." + allowed) for allowed in link_hosts)


def _filter_inline(children: list[Token], md: MarkdownIt, link_hosts: tuple[str, ...]) -> list[Token]:
    kept, dropped_link = [], False
    for token in children:
        if token.type == "link_open":
            href = token.attrGet("href") or ""
            dropped_link = not _allowed_link(str(href), link_hosts)
            if not dropped_link:
                token.attrs = {"href": href}
                kept.append(token)
        elif token.type == "link_close":
            if not dropped_link:
                kept.append(token)
            dropped_link = False
        elif token.type in INLINE_KEPT:
            token.attrs = {}
            kept.append(token)
        elif token.type in ("softbreak", "hardbreak"):
            kept.append(Token("softbreak", "", 0))  # a line break is not an allowed tag
        elif token.type == "image":
            kept.append(_text(md.renderer.renderInlineAsText(token.children or [], md.options, {})))
        elif token.content:  # code and anything else: its text only
            kept.append(_text(token.content))
    return kept


def _filter(tokens: list[Token], md: MarkdownIt, link_hosts: tuple[str, ...], heading_shift: int) -> list[Token]:
    """Only the allowed constructs, with no attributes; any other construct keeps only its text."""
    kept = []
    for token in tokens:
        if token.type == "inline":
            token.children = _filter_inline(token.children or [], md, link_hosts)
            kept.append(token)
        elif token.type in BLOCK_KEPT:
            if token.type.startswith("heading_"):
                token.tag = _shift(token.tag, heading_shift)
            start = token.attrGet("start") if token.type == "ordered_list_open" else None
            token.attrs = {"start": start} if str(start).isdigit() and int(start) != 1 else {}
            kept.append(token)
        elif token.type in ("code_block", "fence"):
            kept.extend(_paragraph(token.content.rstrip("\n")))
        # a blockquote's markers and a rule go; the blockquote's inner blocks stay
    return kept


def render(markdown: str, link_hosts: tuple[str, ...], *, heading_shift: int) -> str:
    """The filtered HTML of one document; `#` becomes h(1 + heading_shift), capped at h6."""
    md = _parser()
    return md.renderer.render(_filter(md.parse(markdown), md, link_hosts, heading_shift), md.options, {})


def read_reviewed(path: Path, lang: str) -> tuple[dict, str]:
    """The front matter and the Markdown body of a file, after the review check.

    The front matter is split as zorzo-api's rag_core/ingest/frontmatter.py::parse splits it, and two fields
    are checked here: reviewed_by_owner is true and lang is the file's language. A caller checks any other
    field it reads.
    """
    name = path.name
    try:
        text = path.read_bytes().decode("utf-8-sig").replace("\r\n", "\n")
    except FileNotFoundError:
        raise RefusedError(f"{name}: the file is missing") from None
    except OSError:
        raise RefusedError(f"{name}: the file can't be read") from None
    except UnicodeDecodeError:
        raise RefusedError(f"{name}: the file is not UTF-8") from None
    if not text.startswith("---\n"):
        raise RefusedError(f"{name}: the front matter is missing")
    head, sep, body = text[len("---\n"):].partition("\n---\n")
    if not sep:
        if not text.rstrip("\n").endswith("\n---"):
            raise RefusedError(f"{name}: the front matter is not closed")
        head, body = text[len("---\n"):].rstrip("\n")[: -len("\n---")], ""
    try:
        meta = yaml.safe_load(head)
    except Exception:  # bad YAML, an impossible date (PyYAML builds dates), nesting too deep
        raise RefusedError(f"{name}: the front matter is not readable YAML") from None
    if not isinstance(meta, dict):
        raise RefusedError(f"{name}: the front matter is not a mapping")
    if meta.get("reviewed_by_owner") is not True:
        raise RefusedError(f"{name}: reviewed_by_owner must be true")
    if meta.get("lang") != lang:
        raise RefusedError(f"{name}: lang must be the file's language ({lang})")
    return meta, body


def read_link_hosts(domain: Path) -> tuple[str, ...]:
    """The domain's link_hosts (domain.yaml), lowercased."""
    path = domain / "domain.yaml"
    if not path.is_file():
        hint = "; pass --domain DIR, the domain package folder" if domain == DEFAULT_DOMAIN else ""
        raise RefusedError(f"domain.yaml: not found in {domain}{hint}")
    try:
        hosts = yaml.safe_load(path.read_text(encoding="utf-8"))["link_hosts"]
        if not isinstance(hosts, list) or not all(isinstance(host, str) and host for host in hosts):
            raise TypeError
    except Exception:
        raise RefusedError("domain.yaml: link_hosts must be a list of host names") from None
    return tuple(host.lower() for host in hosts)


def read_page(path: Path) -> str:
    """The page's text as it is on disk (newline="": no line ending is translated)."""
    try:
        with path.open(encoding="utf-8", newline="") as file:
            return file.read()
    except FileNotFoundError:
        raise RefusedError(f"{path.name}: the page is missing") from None
    except OSError:
        raise RefusedError(f"{path.name}: the page can't be read") from None
    except UnicodeDecodeError:
        raise RefusedError(f"{path.name}: the page is not UTF-8") from None


def _umask() -> int:
    mask = os.umask(0)
    os.umask(mask)
    return mask


def write_page(path: Path, text: str) -> None:
    """Write through a temporary file in the target's folder, so a failed write leaves the old page.

    A link is followed (the real file is replaced) and the mode is kept; ownership and extended attributes
    are not. A page that doesn't exist yet gets the mode open() would give it.
    """
    name, target = path.name, path.resolve()
    exists = target.exists()
    if not os.access(target if exists else target.parent, os.W_OK):
        raise RefusedError(f"{name}: the page can't be written")
    tmp = None
    try:
        fd, tmp = tempfile.mkstemp(dir=target.parent, prefix=f".{target.name}.", suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as file:
            file.write(text)
            file.flush()
            os.fsync(file.fileno())
        mode = stat.S_IMODE(target.stat().st_mode) if exists else NEW_FILE_MODE & ~_umask()
        os.chmod(tmp, mode)
        os.replace(tmp, target)
        tmp = None
    except OSError:
        raise RefusedError(f"{name}: the page can't be written") from None
    finally:
        if tmp is not None:
            Path(tmp).unlink(missing_ok=True)
