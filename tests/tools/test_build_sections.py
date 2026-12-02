"""Integration tests of tools/build_sections.py, run as a subprocess (F02-T02, AC1 and AC2).

Run with: uv run --with pytest==9.1.1 pytest tests/tools
"""

import os
import shutil
import subprocess
from html.parser import HTMLParser
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "tools" / "build_sections.py"
FIXTURES = ROOT / "tests" / "fixtures" / "sections"

EXIT_OK = 0
EXIT_STALE = 1
EXIT_REFUSED = 2

ALLOWED_TAGS = {
    "h3", "h4", "h5", "h6", "p", "ul", "ol", "li", "strong", "em",
    "table", "thead", "tbody", "tr", "th", "td", "a", "div",
}


@pytest.fixture
def site(tmp_path):
    """A copy of the fixture domain folder and page, which a test may change."""
    shutil.copytree(FIXTURES / "domain", tmp_path / "domain")
    shutil.copy(FIXTURES / "page.html", tmp_path / "page.html")
    return tmp_path


def run(site, *args):
    return subprocess.run(
        ["uv", "run", "--quiet", str(TOOL),
         "--domain", str(site / "domain"), "--page", str(site / "page.html"), *args],
        capture_output=True, text=True, check=False,
    )


def page(site):
    return (site / "page.html").read_text(encoding="utf-8")


def set_body(site, name, body):
    """Replace a corpus file's Markdown body, keeping its front matter."""
    path = site / "domain" / "corpus" / name
    head, _, _ = path.read_text(encoding="utf-8").partition("\n---\n")
    path.write_text(f"{head}\n---\n{body}", encoding="utf-8")


def section(text, name):
    start, end = f"<!-- corpus:{name} -->", f"<!-- /corpus:{name} -->"
    return text[text.index(start) + len(start):text.index(end)]


class Tags(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.attrs, self.text = set(), [], []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag)
        self.attrs.append((tag, attrs))

    def handle_data(self, data):
        self.text.append(data)


def parse(fragment):
    parser = Tags()
    parser.feed(fragment)
    return parser


def write_faq_en(site, body):
    """Run the tool with this English FAQ body: the English FAQ block's HTML, parsed, and its text."""
    set_body(site, "faq-en.md", body)
    result = run(site)
    assert result.returncode == EXIT_OK, result.stderr
    html = section(page(site), "faq").partition('<div class="doc pt"')[0]
    parsed = parse(html)
    return html, parsed, "".join(parsed.text)


def test_writes_the_expected_en_and_pt_sections_between_the_markers(site):
    result = run(site)

    assert result.returncode == EXIT_OK, result.stderr
    assert page(site) == (FIXTURES / "expected.html").read_text(encoding="utf-8")


@pytest.mark.parametrize("flag", ["reviewed_by_owner: false\n", ""], ids=["false", "missing"])
def test_refuses_a_file_not_reviewed_by_the_owner(site, flag):
    path = site / "domain" / "corpus" / "narrative-pt.md"
    text = path.read_text(encoding="utf-8").replace("reviewed_by_owner: true\n", flag)
    path.write_text(text, encoding="utf-8")
    before = page(site)

    result = run(site)

    assert result.returncode == EXIT_REFUSED
    assert "narrative-pt.md" in result.stderr
    assert "reviewed_by_owner" in result.stderr
    assert page(site) == before


def test_reads_front_matter_closed_on_the_last_line_as_the_ingest_does(site):
    # rag_core.ingest.frontmatter.parse accepts a document that is only front matter, its closing `---` with
    # no newline after it; the tool accepts it too, with an empty body
    path = site / "domain" / "corpus" / "narrative-en.md"
    head, _, _ = path.read_text(encoding="utf-8").partition("\n---\n")
    path.write_text(f"{head}\n---", encoding="utf-8")

    result = run(site)

    assert result.returncode == EXIT_OK, result.stderr
    assert '<div class="doc en" lang="en">\n</div>' in section(page(site), "narrative")


def test_escapes_html_in_the_text(site):
    html, parsed, _ = write_faq_en(site, (
        "# FAQ\n\n"
        "<script>alert(1)</script>\n\n"
        "A picture <img src=x onerror=alert(1)> inline.\n\n"
        "<div>raw block</div>\n"
    ))

    assert not parsed.tags & {"script", "img"}
    assert [tag for tag, _ in parsed.attrs].count("div") == 1  # only the language block
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html
    assert "&lt;img src=x onerror=alert(1)&gt;" in html
    assert "&lt;div&gt;raw block&lt;/div&gt;" in html


def test_keeps_only_the_allowed_tags(site):
    _, parsed, text = write_faq_en(site, (
        "# FAQ\n\n"
        "> A quoted line.\n\n"
        "Some `inline code` here.\n\n"
        "    indented code\n\n"
        "```\nfenced code\n```\n\n"
        "![a brain picture](https://github.com/brain.png)\n\n"
        "---\n\n"
        "Line one  \nline two.\n\n"
        "| Left | Right |\n| :--- | ---: |\n| a | b |\n"
    ))

    assert parsed.tags <= ALLOWED_TAGS, parsed.tags - ALLOWED_TAGS
    for kept in ("A quoted line.", "inline code", "indented code", "fenced code", "a brain picture",
                 "Line one", "line two.", "Left", "Right"):
        assert kept in text
    # the only attributes are the language block's class and lang, a link's href and an ordered list's start
    assert {(tag, name) for tag, attrs in parsed.attrs for name, _ in attrs} <= {
        ("div", "class"), ("div", "lang"), ("a", "href"), ("ol", "start"),
    }


@pytest.mark.parametrize(("items", "tag"), [
    ("3. third\n4. fourth\n", '<ol start="3">'),
    ("0. zero\n1. one\n", '<ol start="0">'),
    ("1. one\n2. two\n", "<ol>"),
], ids=["3", "0", "1"])
def test_an_ordered_list_keeps_its_start(site, items, tag):
    html, parsed, _ = write_faq_en(site, f"# FAQ\n\n{items}")

    assert tag in html
    assert {(tag, name) for tag, attrs in parsed.attrs for name, _ in attrs} <= {
        ("div", "class"), ("div", "lang"), ("ol", "start"),
    }


def test_refuses_a_corpus_file_it_cannot_read(site):
    path = site / "domain" / "corpus" / "faq-pt.md"
    path.unlink()
    path.mkdir()
    before = page(site)

    result = run(site)

    assert result.returncode == EXIT_REFUSED, result.stderr
    assert "faq-pt.md" in result.stderr
    assert "Traceback" not in result.stderr
    assert page(site) == before


@pytest.mark.skipif(os.geteuid() == 0, reason="root writes through any permission")
def test_refuses_when_the_page_cannot_be_written(site):
    set_body(site, "narrative-en.md", "# Career narrative\n\nA new paragraph.\n")
    before = page(site)
    site.chmod(0o555)  # the page's folder: no new file and no rename in it
    try:
        result = run(site)
    finally:
        site.chmod(0o755)

    assert result.returncode == EXIT_REFUSED, result.stderr
    assert "page.html" in result.stderr
    assert "Traceback" not in result.stderr
    assert page(site) == before


@pytest.mark.skipif(os.geteuid() == 0, reason="root writes through any permission")
def test_refuses_a_page_that_is_not_writable(site):
    set_body(site, "narrative-en.md", "# Career narrative\n\nA new paragraph.\n")
    before = page(site)
    (site / "page.html").chmod(0o444)

    result = run(site)

    assert result.returncode == EXIT_REFUSED, result.stderr
    assert "page.html: the page can't be written" in result.stderr
    assert "Traceback" not in result.stderr
    assert page(site) == before


def page_missing(path):
    path.unlink()


def page_is_a_folder(path):
    path.unlink()
    path.mkdir()


def page_not_utf8(path):
    path.write_bytes(b"<!-- corpus:faq --> \xff\xfe")


@pytest.mark.parametrize(("break_page", "message"), [
    (page_missing, "page.html: the page is missing"),
    (page_is_a_folder, "page.html: the page can't be read"),
    (page_not_utf8, "page.html: the page is not UTF-8"),
], ids=["missing", "folder", "not UTF-8"])
def test_refuses_a_page_it_cannot_read(site, break_page, message):
    break_page(site / "page.html")

    result = run(site)

    assert result.returncode == EXIT_REFUSED, result.stderr
    assert message in result.stderr
    assert "Traceback" not in result.stderr


def test_keeps_the_page_line_endings_and_writes_through_a_link(site):
    target = site / "real.html"
    target.write_bytes((FIXTURES / "expected.html").read_bytes().replace(b"\n", b"\r\n"))
    (site / "page.html").unlink()
    (site / "page.html").symlink_to(target)

    check = run(site, "--check")
    write = run(site)

    assert check.returncode == EXIT_STALE  # CRLF is not what the tool writes, and the check sees it
    assert write.returncode == EXIT_OK, write.stderr
    assert (site / "page.html").is_symlink()
    assert run(site, "--check").returncode == EXIT_OK


def test_drops_links_to_hosts_outside_the_link_hosts(site):
    links = {
        "code": "https://github.com/andrezorzo",
        "profile": "https://www.linkedin.com/in/andrezorzo",
        "evil": "https://evil.com/x",
        "lookalike": "https://zorzo.dev.br.evil.com/",
        "script": "javascript:alert(1)",
        "mail": "mailto:someone@example.com",
        "anchor": "/#faq",
    }
    items = "\n".join(f"- [{label}]({href})" for label, href in links.items())
    _, parsed, text = write_faq_en(site, f"# FAQ\n\n{items}\n")

    hrefs = [dict(attrs)["href"] for tag, attrs in parsed.attrs if tag == "a"]
    assert hrefs == [links["code"], links["profile"]]
    for label in links:
        assert label in text


def change_nothing(site):
    pass


def change_a_corpus_file(site):
    set_body(site, "narrative-en.md", "# Career narrative\n\nA new paragraph.\n")


def edit_a_section_by_hand(site):
    edited = page(site).replace("<h4>Which languages does he use?</h4>", "<h4>Which languages?</h4>")
    (site / "page.html").write_text(edited, encoding="utf-8")


@pytest.mark.parametrize(("change", "code", "stale"), [
    pytest.param(change_nothing, EXIT_OK, None, id="the check passes when the sections match"),
    pytest.param(change_a_corpus_file, EXIT_STALE, "narrative",
                 id="the check fails when a corpus file changed"),
    pytest.param(edit_a_section_by_hand, EXIT_STALE, "faq",
                 id="the check fails when a section was edited by hand"),
])
def test_the_check(site, change, code, stale):
    # the page as the tool writes it from the fixture folder (the first test proves it)
    shutil.copy(FIXTURES / "expected.html", site / "page.html")
    change(site)
    before = page(site)

    result = run(site, "--check")

    assert result.returncode == code, result.stderr
    for name in ("faq", "narrative"):
        assert (name in result.stderr) == (name == stale)
    assert page(site) == before
