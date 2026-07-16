#!/usr/bin/env python3
"""Rebuild public/gifs.json from the Giphy search API.

Uses Giphy's publicly-known web-client API key (the one giphy.com itself ships
to every browser) for build-time scraping only — the deployed site is static
and makes no Giphy API calls.

A GIF is kept only if its title/slug/username contains a Sopranos-specific
token (see KEYWORDS). Generic terms like bare "silvio" or "hbo" are NOT
sufficient — that's how Silvio Berlusconi got in once. IDs listed in
scripts/excluded_ids.txt are dropped unconditionally (manual audit rejects).

Usage: python3 scripts/build_bank.py
"""
import json
import pathlib
import re
import time
import urllib.parse
import urllib.request

API_KEY = "Gc7131jiJuvI7IdN0HZ1D7nh0ow5BU6g"  # giphy.com's own web-client key
UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"}
QUERIES = [
    "the sopranos",
    "sopranos",
    "tony soprano",
    "paulie walnuts",
    "christopher moltisanti",
    "carmela soprano",
    "silvio dante sopranos",
    "junior soprano",
    "james gandolfini",
    "gabagool",
    "bada bing",
    "aj soprano",
    "meadow soprano",
    "bobby bacala",
    "johnny sack sopranos",
    "ralph cifaretto",
    "richie aprile",
    "artie bucco",
    "phil leotardo",
    "adriana la cerva",
    "big pussy sopranos",
    "vito spatafore",
    "dr melfi",
    "furio sopranos",
    "sopranos ziti",
    "sopranos madone",
]
MAX_PER_QUERY = 300
PAGE = 50
KEYWORDS = re.compile(
    r"sopranos?|gandolfini|moltisanti|gabagool|bada.?bing|cifaretto|leotardo"
    r"|bacala|bucco|la.?cerva|spatafore|melfi|paulie.?walnuts|imperioli"
    r"|sirico|van.?zandt|edie.?falco",
    re.I,
)
# Matched against title + slug + username. The show only — no prequel-movie promo.
BLOCKED = re.compile(r"many.?saints", re.I)
ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT.parent / "public" / "gifs.json"
EXCLUDED = ROOT / "excluded_ids.txt"


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers=UA)
    return json.loads(urllib.request.urlopen(req, timeout=20).read())


def main() -> None:
    excluded = set()
    if EXCLUDED.exists():
        excluded = {
            line.split("#")[0].strip()
            for line in EXCLUDED.read_text().splitlines()
            if line.split("#")[0].strip()
        }

    seen: dict[str, dict] = {}
    for q in QUERIES:
        offset, total = 0, None
        while offset < MAX_PER_QUERY and (total is None or offset < total):
            url = (
                "https://api.giphy.com/v1/gifs/search?"
                + urllib.parse.urlencode(
                    {"api_key": API_KEY, "q": q, "limit": PAGE, "offset": offset}
                )
            )
            try:
                resp = fetch_json(url)
            except Exception as exc:
                print(f"skip {q}@{offset}: {exc}")
                break
            total = resp.get("pagination", {}).get("total_count", 0)
            batch = resp.get("data", [])
            if not batch:
                break
            for g in batch:
                gid = g["id"]
                if gid in seen or gid in excluded:
                    continue
                title = (g.get("title") or "").strip()
                slug = g.get("slug") or ""
                username = g.get("username") or ""
                hay = f"{title} {slug} {username}"
                if not KEYWORDS.search(hay):
                    continue
                if BLOCKED.search(hay):
                    continue
                # slug words (minus the trailing id) double as search tags
                tags = [w for w in slug.split("-")[:-1] if w and not w.isdigit()]
                original = g.get("images", {}).get("original", {})
                seen[gid] = {
                    "id": gid,
                    "title": title or "The Sopranos GIF",
                    "author": username,
                    "url": original.get("url", f"https://media.giphy.com/media/{gid}/giphy.gif"),
                    "width": int(original.get("width", 480)),
                    "height": int(original.get("height", 360)),
                    "tags": tags,
                }
            offset += PAGE
            time.sleep(0.2)
        print(f"{q}: bank now {len(seen)}")

    captions_path = ROOT / "captions.json"
    captions = json.loads(captions_path.read_text()) if captions_path.exists() else {}
    uncaptioned = 0
    for g in seen.values():
        g["caption"] = captions.get(g["id"], "")
        uncaptioned += not g["caption"]
    if uncaptioned:
        print(f"WARNING: {uncaptioned} gifs lack captions — re-run the captioning pass")

    gifs = sorted(seen.values(), key=lambda g: g["title"].lower())
    OUT.write_text(json.dumps(gifs, indent=1) + "\n")
    print(f"wrote {len(gifs)} gifs to {OUT}")
    print("If captions or the bank changed, rebuild embeddings: scripts/build_embeddings.py")


if __name__ == "__main__":
    main()
