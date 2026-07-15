#!/usr/bin/env python3
"""Rebuild public/gifs.json by scraping Giphy search/channel pages.

No API key needed: GIF IDs come from the public HTML pages, and titles come
from Giphy's keyless oEmbed endpoint. Results are filtered to Sopranos-related
titles/authors because search pages include unrelated trending GIFs.

Usage: python3 scripts/build_bank.py
"""
import json
import pathlib
import re
import time
import urllib.parse
import urllib.request

UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"}
PAGES = [
    "https://giphy.com/thesopranos",
    "https://giphy.com/search/the-sopranos",
    "https://giphy.com/search/sopranos",
    "https://giphy.com/search/tony-soprano",
    "https://giphy.com/search/paulie-walnuts",
    "https://giphy.com/search/christopher-moltisanti",
    "https://giphy.com/search/carmela-soprano",
    "https://giphy.com/search/silvio-dante",
    "https://giphy.com/search/uncle-junior",
    "https://giphy.com/search/james-gandolfini",
    "https://giphy.com/search/sopranos-gabagool",
    "https://giphy.com/search/badabing",
]
KEYWORDS = re.compile(
    r"sopranos?|gandolfini|paulie|gabagool|bada\s?bing|moltisanti|carmela"
    r"|silvio|melfi|furio|tony\s?soprano|uncle\s?junior|bacala|hbo",
    re.I,
)
OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "gifs.json"


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers=UA)
    return urllib.request.urlopen(req, timeout=15).read().decode("utf-8", "ignore")


def main() -> None:
    ids: set[str] = set()
    for page in PAGES:
        try:
            html = fetch(page)
        except Exception as exc:
            print(f"skip {page}: {exc}")
            continue
        ids |= set(re.findall(r"media/v1\.[^/]*/([A-Za-z0-9]{8,})/", html))
        ids |= set(re.findall(r'giphy\.com/media/([A-Za-z0-9]{8,})(?:/|")', html))
        print(f"{page}: {len(ids)} cumulative ids")
        time.sleep(0.3)

    kept = []
    for gid in sorted(ids):
        oembed = "https://giphy.com/services/oembed?url=" + urllib.parse.quote(
            f"https://giphy.com/gifs/{gid}", safe=""
        )
        try:
            data = json.loads(fetch(oembed))
        except Exception:
            continue
        title = data.get("title", "").replace(" - Find & Share on GIPHY", "").strip()
        author = data.get("author_name", "")
        if KEYWORDS.search(title) or KEYWORDS.search(author):
            kept.append(
                {
                    "id": gid,
                    "title": title,
                    "author": author,
                    "url": data.get("url", ""),
                    "width": data.get("width"),
                    "height": data.get("height"),
                }
            )
        time.sleep(0.15)

    kept.sort(key=lambda g: g["title"].lower())
    OUT.write_text(json.dumps(kept, indent=1) + "\n")
    print(f"wrote {len(kept)} gifs to {OUT}")


if __name__ == "__main__":
    main()
