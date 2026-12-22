"""Tests for scripts/build_site.py, the website built from README.md."""

from __future__ import annotations

from datetime import datetime, timezone

import build_site

SNIPPET = """
## Official

- [MCP Specification](https://modelcontextprotocol.io/specification) - The official protocol specification.

## Servers

### Data & Databases

| Server | Description | Language |
|--------|-------------|----------|
| [Acme MCP](https://github.com/acme/mcp-server) | Acme widget API | Go |
| [Mono MCP](https://github.com/org/mono/tree/main/src/mcp) | Lives in a monorepo folder | Python |

### Security

| Server | Description | Language |
|--------|-------------|----------|
| [Evil <script>](https://example.com/x?a=1&b=2) | Quotes " and <tags> | Remote |

## Clients

| Client | Description | MCP Support |
|--------|-------------|-------------|
| [Some Client](https://github.com/c/client) | A desktop client | Tools only |
"""


def _items():
    return build_site.load_items(SNIPPET.strip("\n").splitlines(True))


def test_items_carry_their_tab_and_category():
    by_name = {i.name: i for i in _items()}

    assert by_name["Acme MCP"].tab == "servers"
    assert by_name["Acme MCP"].category == "Data & Databases"
    assert by_name["Acme MCP"].tag == "Go"
    assert by_name["Some Client"].tab == "clients"
    assert by_name["Some Client"].tag == "Tools only"
    assert by_name["MCP Specification"].tab == "official"


def test_github_slug_handles_repo_roots_and_monorepo_folders():
    assert (
        build_site.github_slug("https://github.com/acme/mcp-server")
        == "acme/mcp-server"
    )
    assert build_site.github_slug("https://github.com/acme/mcp.git") == "acme/mcp"
    assert (
        build_site.github_slug("https://github.com/org/mono/tree/main/src/mcp")
        == "org/mono"
    )
    assert build_site.github_slug("https://example.com/org/repo") == ""


def test_star_counts_are_short():
    assert build_site._stars(None) == ""
    assert build_site._stars(950) == "950"
    assert build_site._stars(1000) == "1k"
    assert build_site._stars(187076) == "187.1k"


def test_rendered_page_escapes_entry_text():
    template = "<main>{{CARDS}}</main><p>{{SERVER_COUNT}} {{CATEGORY_COUNT}}</p>"
    page = build_site.render_page(
        _items(), template, datetime(2026, 9, 26, tzinfo=timezone.utc)
    )

    assert "<script>" not in page
    assert "Evil &lt;script&gt;" in page
    assert "a=1&amp;b=2" in page
    assert "<p>3 2</p>" in page  # three servers across two categories


def test_every_placeholder_in_the_real_template_is_filled():
    template = (build_site.SITE_SRC / "index.html").read_text(encoding="utf-8")
    page = build_site.render_page(
        _items(), template, datetime(2026, 9, 26, tzinfo=timezone.utc)
    )

    assert "{{" not in page


def test_the_real_readme_builds():
    lines = (build_site.ROOT / "README.md").read_text(encoding="utf-8").splitlines(True)
    items = build_site.load_items(lines)

    assert len([i for i in items if i.tab == "servers"]) > 100
    assert {i.tab for i in items} >= {"servers", "frameworks", "clients"}


def test_added_date_is_the_oldest_commit_that_added_the_row():
    """Re-aligning a table re-adds every row, which does not make them new."""
    log = (
        "@2026-12-02\n@@ -1 +1 @@\n+| [New](https://github.com/n/n) | N | Go |\n"
        "+| [Old](https://github.com/o/o)   | O | Go |\n"
        "@2026-11-01\n+| [Old](https://github.com/o/o) | O | Go |\n"
    )

    added = build_site.parse_added(log)

    assert added["https://github.com/o/o"][0] == "2026-11-01"
    assert added["https://github.com/n/n"][0] == "2026-12-02"
    assert added["https://github.com/n/n"][1] > added["https://github.com/o/o"][1]


def test_landing_pages_cover_categories_and_only_large_languages(monkeypatch):
    monkeypatch.setattr(build_site, "MIN_LANGUAGE_PAGE", 1)
    every = {p.slug: [i.name for i in s] for p, s in build_site.landing_pages(_items())}
    monkeypatch.setattr(build_site, "MIN_LANGUAGE_PAGE", 2)
    large = {p.slug for p, _ in build_site.landing_pages(_items())}

    assert every["data-databases-mcp-servers"] == ["Acme MCP", "Mono MCP"]
    assert every["go-mcp-servers"] == ["Acme MCP"]
    assert every["remote-mcp-servers"] == ["Evil <script>"]
    assert "productivity-mcp-servers" not in every
    assert large == {"data-databases-mcp-servers", "security-mcp-servers"}


def test_landing_page_addresses_are_unique():
    lines = (build_site.ROOT / "README.md").read_text(encoding="utf-8").splitlines(True)
    slugs = [p.slug for p, _ in build_site.landing_pages(build_site.load_items(lines))]

    assert len(slugs) == len(set(slugs)) > 20


def test_a_landing_page_fills_every_placeholder_and_links_up_one_level():
    template = (build_site.SITE_SRC / "index.html").read_text(encoding="utf-8")
    landings = build_site.landing_pages(_items())
    page, subset = landings[0]

    html = build_site.render_page(
        subset,
        template,
        datetime(2026, 12, 22, tzinfo=timezone.utc),
        page,
        build_site.render_browse(landings, "../"),
    )

    assert "{{" not in html and "{n}" not in html
    assert 'href="../styles.css"' in html
    assert f'rel="canonical" href="{build_site.SITE_URL}{page.slug}/"' in html
    assert 'href="../security-mcp-servers/"' in html
    assert "<dt>Clients</dt>" not in html  # a landing page lists none


def test_most_starred_shows_one_entry_per_repository():
    """Every server in a monorepo carries its stars and would fill the image."""
    items = [
        build_site.Item(f"S{n}", f"https://x.dev/{n}", "", "Go", "servers", "C", slug)
        for n, slug in enumerate(["org/mono", "Org/Mono", "a/b", "", ""])
    ]

    kept = build_site.one_per_repository(items)

    assert [i.name for i in kept] == ["S0", "S2", "S3", "S4"]


def test_readme_images_escape_and_shorten_names():
    svg = build_site.render_panel("Top", "1 & 2", [("<b>" + "x" * 60, "A & B", "1k")])

    assert "<b>" not in svg
    assert "&lt;b&gt;" in svg
    assert "A &amp; B" in svg and "1 &amp; 2" in svg
    assert "..." in svg
