"""Tests for the installable skill in skills/find-mcp-server."""

from __future__ import annotations

import importlib.util
import re
from dataclasses import asdict
from pathlib import Path

import build_site

SKILL = Path(__file__).resolve().parent.parent / "skills" / "find-mcp-server"
_spec = importlib.util.spec_from_file_location("find", SKILL / "scripts" / "find.py")
find = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(find)


def _entry(name: str, desc: str, tag: str = "Go", stars: int = 1, tab: str = "servers"):
    """An entry exactly as build_site.py publishes it, so a renamed field fails here."""
    url = f"https://github.com/a/{name}"
    return asdict(build_site.Item(name, url, desc, tag, tab, "Security", "a/b", stars))


ENTRIES = [
    _entry("postgres-kit", "Runs queries", "Python", 5),
    _entry("warehouse", "Reads postgres tables", "Remote", 900),
    _entry("reviewer", "Reviews any code", "Go", 5000),
    _entry("postgres-client", "A desktop client", "Tools", tab="clients"),
]


def _names(*args, **kwargs) -> list[str]:
    return [h["name"] for h in find.search(ENTRIES, *args, **kwargs)]


def test_a_name_match_ranks_above_a_more_starred_description_match():
    assert _names("postgres") == ["postgres-kit", "warehouse"]


def test_an_entry_matching_every_word_ranks_first():
    """'terraform review' put a popular code reviewer above the Terraform one."""
    entries = [
        _entry("review-review", "Review code", stars=9000),
        _entry("cloud", "Checks terraform and can review it", stars=2),
    ]

    hits = find.search(entries, "terraform review")

    assert [h["name"] for h in hits] == ["cloud", "review-review"]


def test_a_long_word_matches_the_start_of_a_name_as_well_as_the_whole_name():
    """'postgres' listed a 0-star linter above the popular PostgreSQL server."""
    entries = [
        _entry("postgres-lint", "Lints", stars=0),
        _entry("PostgreSQL MCP", "Queries", stars=3500),
    ]

    assert find.search(entries, "postgres")[0]["name"] == "PostgreSQL MCP"


def test_hosted_and_local_split_the_list():
    assert _names(hosted=True) == ["warehouse"]
    assert _names(hosted=False) == ["reviewer", "postgres-kit"]


def test_language_and_category_ignore_case():
    assert _names(language="python", category="security") == ["postgres-kit"]


def test_the_hosted_value_is_the_one_the_list_uses():
    assert build_site.REMOTE == find.HOSTED
    assert find.DATA_URL == f"{build_site.SITE_URL}servers.json"


def test_the_skill_frontmatter_names_its_folder():
    text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
    head = text.split("---\n")[1]

    assert re.search(r"^name: (.+)$", head, re.M).group(1) == SKILL.name
    description = head.split("description: >-\n", 1)[1].split("\nlicense:", 1)[0]
    assert 0 < len(" ".join(description.split())) <= 1024
