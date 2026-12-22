#!/usr/bin/env python3
"""Search Awesome MCP Servers (https://github.com/Sagargupta16/awesome-mcp-servers).

    python find.py "postgres"
    python find.py "send email" --hosted --limit 5
    python find.py --category Security --language python --json

Reads the list's published servers.json and prints the best matches. Standard
library only; it sends nothing but the request for that one file.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

DATA_URL = "https://sagargupta.online/awesome-mcp-servers/servers.json"
HOSTED = "Remote"  # the list's language value for a server you connect to by URL


def load(source: str) -> list[dict]:
    """Return the entries from a URL, or from a local copy of servers.json."""
    if not source.startswith("https://"):
        return json.loads(Path(source).read_text(encoding="utf-8"))
    req = urllib.request.Request(source, headers={"User-Agent": "find-mcp-server"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)


def words(text: str) -> list[str]:
    return re.findall(r"[^\W_]+", text.lower())


def score(entry: dict, terms: list[str]) -> tuple[int, int]:
    """(terms matched, points). A word in the name counts most, then the description."""
    fields = (
        (4, words(entry["name"])),
        (2, words(entry["desc"])),
        (1, words(f"{entry['category']} {entry['slug']}")),
    )
    matched = points = 0
    for term in terms:
        best = 0
        for weight, found in fields:
            starts = any(w.startswith(term) for w in found)
            # "postgres" means PostgreSQL, but "mail" may not mean Mailchimp
            if term in found or (starts and len(term) > 4):
                best = max(best, weight * 2)
            elif starts and len(term) > 2:
                best = max(best, weight)
        matched += best > 0
        points += best
    return matched, points


def search(
    entries: list[dict],
    query: str = "",
    category: str = "",
    language: str = "",
    hosted: bool | None = None,
) -> list[dict]:
    """Matching servers, best first: every word matched, then where, then stars."""
    terms = words(query)
    hits = []
    for e in entries:
        if e["tab"] != "servers":
            continue
        if hosted is not None and (e["tag"] == HOSTED) != hosted:
            continue
        if category and e["category"].lower() != category.lower():
            continue
        if language and e["tag"].lower() != language.lower():
            continue
        matched, points = score(e, terms)
        if terms and not matched:
            continue
        hits.append((matched, points, e["stars"] or 0, e))
    hits.sort(key=lambda h: (-h[0], -h[1], -h[2], h[3]["name"].lower()))
    return [h[3] for h in hits]


def render(entry: dict) -> str:
    where = (
        "hosted, connect by URL"
        if entry["tag"] == HOSTED
        else f"runs locally ({entry['tag']})"
    )
    facts = [entry["category"], where]
    if entry["stars"] is not None:
        facts.append(f"{entry['stars']:,} stars")
    if entry["pushed"]:
        facts.append(f"last push {entry['pushed']}")
    return "\n".join(
        [
            entry["name"],
            f"  {entry['desc']}",
            f"  {' | '.join(facts)}",
            f"  {entry['url']}",
        ]
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Search Awesome MCP Servers.")
    parser.add_argument("query", nargs="*", help="words describing the task")
    parser.add_argument("--category", default="", help='for example "Data & Databases"')
    parser.add_argument("--language", default="", help="for example python or go")
    where = parser.add_mutually_exclusive_group()
    where.add_argument(
        "--hosted",
        dest="hosted",
        action="store_const",
        const=True,
        help="only servers you connect to by URL",
    )
    where.add_argument(
        "--local",
        dest="hosted",
        action="store_const",
        const=False,
        help="only servers that run on your machine",
    )
    parser.add_argument("--limit", type=int, default=8)
    parser.add_argument("--json", action="store_true", help="print raw entries")
    parser.add_argument("--source", default=DATA_URL, help="URL or local servers.json")
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    try:
        entries = load(args.source)
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        print(f"could not read {args.source}: {exc}", file=sys.stderr)
        return 1
    hits = search(
        entries, " ".join(args.query), args.category, args.language, args.hosted
    )
    shown = hits[: args.limit]
    if args.json:
        print(json.dumps(shown, indent=1, ensure_ascii=False))
        return 0
    if not hits:
        print("No match. Try one or two plainer words.")
        return 0
    print("\n\n".join(render(e) for e in shown))
    if len(hits) > len(shown):
        print(f"\n{len(hits) - len(shown)} more; raise --limit to see them.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
