"""Integration tests of tools/build_posts.py, run as a subprocess (F02-T14, AC3).

Run with: uv run --with pytest==9.1.1 pytest tests/tools
"""

import json
import shutil
import subprocess
from html.parser import HTMLParser
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "tools" / "build_posts.py"
FIXTURES = ROOT / "tests" / "fixtures" / "posts"
FIRST = "2026-12-04-first-round"
SECOND = "2026-12-18-second-round"

EXIT_OK = 0
EXIT_STALE = 1
EXIT_REFUSED = 2


@pytest.fixture
def blog(tmp_path):
    """An empty blog folder with no rounds yet; add_round copies a fixture round into it."""
    (tmp_path / "blog" / "rounds").mkdir(parents=True)
    return tmp_path / "blog"


def add_round(blog, name):
    shutil.copytree(FIXTURES / "rounds" / name, blog / "rounds" / name)
    return blog / "rounds" / name


def run(blog, *args):
    return subprocess.run(
        ["uv", "run", "--quiet", str(TOOL), "--blog", str(blog), "--domain", str(FIXTURES / "domain"), *args],
        capture_output=True, text=True, check=False,
    )


def built(blog):
    """Every generated page in the blog folder, by name."""
    return {path.name: path.read_bytes() for path in sorted(blog.glob("*.html"))}


class Page(HTMLParser):
    """The tags, the text and the table cells of a page."""

    def __init__(self):
        super().__init__()
        self.tags, self.text, self.cells, self.links = set(), [], [], []
        self._cell = None

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag)
        if tag in ("td", "th"):
            self._cell = []
        if tag == "a":
            self.links.append(dict(attrs).get("href"))

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._cell is not None:
            self.cells.append(" ".join("".join(self._cell).split()))
            self._cell = None

    def handle_data(self, data):
        self.text.append(data)
        if self._cell is not None:
            self._cell.append(data)


def parse(html):
    page = Page()
    page.feed(html)
    return page


def set_front(path, old, new):
    text = path.read_text(encoding="utf-8")
    assert old in text
    path.write_text(text.replace(old, new), encoding="utf-8")


def edit_results(path, change):
    data = json.loads(path.read_text(encoding="utf-8"))
    change(data)
    path.write_text(json.dumps(data), encoding="utf-8")


def test_builds_the_post_and_the_index_from_a_results_file_and_a_reviewed_text(blog):
    add_round(blog, FIRST)

    result = run(blog)

    assert result.returncode == EXIT_OK, result.stderr
    assert set(built(blog)) == {"index.html", f"{FIRST}.html"}
    post = (blog / f"{FIRST}.html").read_text(encoding="utf-8")
    page = parse(post)
    text = "".join(page.text)
    # both languages on one page, the prose from the Markdown
    assert '<article class="post en" lang="en">' in post and '<article class="post pt" lang="pt-BR">' in post
    assert "Which model routes the questions" in text and "Qual modelo roteia as perguntas" in text
    assert "The chosen order" in text and "A ordem escolhida" in text
    # the tables come from the results files: every stage, every candidate, the numbers
    assert "google/gemini-3.5-flash-lite" in page.cells and "meta/llama-5-70b" in page.cells
    assert "0.95" in text and "0,95" in text  # the value, in each language's number format
    assert "800 / 2100" in page.cells and "rate limited 3, timeout 1, empty 1" in page.cells
    # the probe that failed: no metrics, and the candidate's name escaped
    assert "example/tiny-&lt;b&gt;model&lt;/b&gt;" in post and "<b>" not in post
    # the prose went through the shared allowlist: raw HTML is text, a link to another host is dropped
    assert post.count("<script") == 2 and "&lt;script&gt;" in post  # only the page's own: the language scripts
    assert "https://github.com/andrezorzo/zorzo-api" in page.links
    assert not any("evil.example" in (link or "") for link in page.links)
    index = (blog / "index.html").read_text(encoding="utf-8")
    assert f'href="{FIRST}.html"' in index
    assert "Which model routes the questions" in index and "Qual modelo roteia as perguntas" in index


def test_the_fixture_rounds_build_the_committed_expected_pages(blog):
    # the pages the browser tests serve (tests/e2e/blog.spec.ts) are this tool's output, not hand-written
    add_round(blog, FIRST)
    add_round(blog, SECOND)

    result = run(blog)

    assert result.returncode == EXIT_OK, result.stderr
    expected = {path.name: path.read_bytes() for path in sorted((FIXTURES / "expected").glob("*.html"))}
    assert built(blog) == expected


def test_builds_an_empty_index_with_no_rounds(blog):
    result = run(blog)

    assert result.returncode == EXIT_OK, result.stderr
    assert set(built(blog)) == {"index.html"}
    text = "".join(parse((blog / "index.html").read_text(encoding="utf-8")).text)
    assert "First post coming soon" in text and "Primeiro post em breve" in text
    # the browser tests serve this page as the empty blog's index
    assert (blog / "index.html").read_bytes() == (FIXTURES / "expected-empty" / "index.html").read_bytes()


@pytest.mark.parametrize("flag", ["reviewed_by_owner: false\n", ""], ids=["false", "missing"])
def test_refuses_a_text_without_reviewed_by_owner(blog, flag):
    folder = add_round(blog, FIRST)
    set_front(folder / "post-pt.md", "reviewed_by_owner: true\n", flag)

    result = run(blog)

    assert result.returncode == EXIT_REFUSED
    assert "post-pt.md" in result.stderr and "reviewed_by_owner" in result.stderr
    assert built(blog) == {}


@pytest.mark.parametrize(("name", "old", "new", "rule"), [
    ("post-en.md", "lang: en", "lang: pt", "lang"),
    ("post-en.md", "date: 2026-12-04", "date: 2026-12-05", "date"),
    ("post-pt.md", "title: Qual modelo roteia as perguntas\n", "", "title"),
    ("post-pt.md", "lang: pt\n", "lang: pt\nauthor: someone\n", "author"),
], ids=["wrong-lang", "wrong-date", "no-title", "unknown-field"])
def test_refuses_a_text_with_a_wrong_front_matter(blog, name, old, new, rule):
    folder = add_round(blog, FIRST)
    set_front(folder / name, old, new)

    result = run(blog)

    assert result.returncode == EXIT_REFUSED
    assert name in result.stderr and rule in result.stderr
    assert built(blog) == {}


def _drop(key):
    return lambda data: data.pop(key)


def _set(*path_and_value):
    *path, value = path_and_value

    def change(data):
        target = data
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value
    return change


@pytest.mark.parametrize("change", [
    _drop("failed_to_measure"),
    _set("question", "what is it?"),
    _set("stage", "rerank"),
    _set("round", "2026-12-06"),
    _set("round", "2026-12-4"),
    _set("eval_set", "9f2c" * 16),
    _set("model_config_version", "abc1234"),
    _set("calls", "p50_ms", 800.5),
    _set("metrics", [{"name": "abstention", "lang": "en", "value": 1, "target": 0.9, "passed": True, "n": 1}]),
    _set("corpus_version", True),
    _set("calls", "failures", "unknown", 1),
    _set("calls", "requests", -1),
    _set("metrics", [{"name": "abstention", "lang": "en", "value": 0.9, "target": 0.9, "passed": True}]),
    _set("metrics", [{"name": "abstention", "lang": "de", "value": 0.9, "target": 0.9, "passed": True, "n": 1}]),
    _set("metrics", [{"name": "abstention", "lang": "en", "value": 0.9, "target": None, "passed": True, "n": 1}]),
    _set("probe", "passed", False),  # a failed probe has no metrics
    _set("probe", "calls", [{"call": "route", "lang": "en", "answered": True, "valid": True, "tokens_out": 1,
                             "seconds": 0.1, "answer": "the text"}]),
], ids=["missing-field", "unknown-field", "unknown-stage", "round-two-days-after-the-post", "round-not-a-date",
        "eval-set-not-a-version", "config-not-a-sha256", "latency-not-an-int", "value-not-a-float", "bool-as-int",
        "unknown-failure",
        "negative-count", "metric-missing-n", "metric-unknown-lang", "passed-without-target",
        "failed-probe-with-metrics", "probe-call-with-text"])
def test_refuses_an_invalid_results_file(blog, change):
    folder = add_round(blog, FIRST)
    edit_results(folder / "route-flash-lite.json", change)

    result = run(blog)

    assert result.returncode == EXIT_REFUSED
    assert "route-flash-lite.json" in result.stderr
    assert built(blog) == {}


def test_a_second_round_leaves_the_first_page_unchanged(blog):
    add_round(blog, FIRST)
    assert run(blog).returncode == EXIT_OK
    first = (blog / f"{FIRST}.html").read_bytes()

    add_round(blog, SECOND)
    result = run(blog)

    assert result.returncode == EXIT_OK, result.stderr
    assert (blog / f"{FIRST}.html").read_bytes() == first
    index = (blog / "index.html").read_text(encoding="utf-8")
    assert index.index(f'href="{SECOND}.html"') < index.index(f'href="{FIRST}.html"')  # newest first


def test_check_names_a_stale_page(blog):
    add_round(blog, FIRST)
    add_round(blog, SECOND)
    assert run(blog).returncode == EXIT_OK
    assert run(blog, "--check").returncode == EXIT_OK
    set_front(blog / "rounds" / FIRST / "post-en.md", "Each stage", "Every stage")
    (blog / f"{SECOND}.html").unlink()
    before = built(blog)

    result = run(blog, "--check")

    assert result.returncode == EXIT_STALE
    assert f"{FIRST}.html" in result.stderr and f"{SECOND}.html" in result.stderr
    assert "index.html" not in result.stderr
    assert built(blog) == before


def test_a_round_whose_runs_span_earlier_days_builds_and_shows_each_run_date(blog):
    folder = add_round(blog, FIRST)
    edit_results(folder / "route-flash-lite.json", _set("round", "2026-11-30"))
    edit_results(folder / "answer-llama.json", _set("round", "2026-12-02"))

    result = run(blog)

    assert result.returncode == EXIT_OK, result.stderr
    cells = parse((blog / f"{FIRST}.html").read_text(encoding="utf-8")).cells
    assert "2026-11-30" in cells and "2026-12-02" in cells


def test_a_value_that_misses_its_target_never_prints_as_the_target(blog):
    folder = add_round(blog, FIRST)
    metric = {"name": "abstention", "lang": "en", "value": 0.9996, "target": 1.0, "passed": False, "n": 20}
    edit_results(folder / "route-flash-lite.json", _set("metrics", [metric]))

    result = run(blog)

    assert result.returncode == EXIT_OK, result.stderr
    cells = parse((blog / f"{FIRST}.html").read_text(encoding="utf-8")).cells
    assert "0.9996 · target 1 · failed" in cells


def test_a_run_whose_utc_date_is_a_day_past_the_post_builds(blog):
    # the folder's date is the owner's local date (UTC-3): a run at 21:30 there is already the next day in UTC
    folder = add_round(blog, FIRST)
    edit_results(folder / "route-flash-lite.json", _set("round", "2026-12-05"))

    result = run(blog)

    assert result.returncode == EXIT_OK, result.stderr
    assert "2026-12-05" in parse((blog / f"{FIRST}.html").read_text(encoding="utf-8")).cells
