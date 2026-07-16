#!/usr/bin/env python3
"""Build public/embeddings.json: one bge-small-en-v1.5 vector per GIF.

Embeds caption + title + tags through the site's own /api/embed endpoint
(mode=doc, no query prefix), so no Cloudflare API token is needed locally.
Deploy the worker first, then run this, then deploy again to ship the file.

Usage: python3 scripts/build_embeddings.py [base_url]
"""
import json
import pathlib
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://sopranos.emilycogsdill.com"
BATCH = 20


def main() -> None:
    gifs = json.loads((ROOT.parent / "public" / "gifs.json").read_text())
    captions = json.loads((ROOT / "captions.json").read_text())

    texts, ids = [], []
    for g in gifs:
        cap = captions.get(g["id"], "")
        text = " . ".join(filter(None, [cap, g["title"], " ".join(g.get("tags", []))]))
        texts.append(text[:500])
        ids.append(g["id"])

    vectors = []
    for i in range(0, len(texts), BATCH):
        payload = json.dumps({"texts": texts[i : i + BATCH], "mode": "doc"}).encode()
        req = urllib.request.Request(
            f"{BASE}/api/embed",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        resp = json.loads(urllib.request.urlopen(req, timeout=60).read())
        vectors.extend(resp["vectors"])
        print(f"embedded {min(i + BATCH, len(texts))}/{len(texts)}")

    out = {
        "model": "bge-small-en-v1.5",
        "ids": ids,
        "vectors": [[round(x, 4) for x in v] for v in vectors],
    }
    (ROOT.parent / "public" / "embeddings.json").write_text(json.dumps(out))
    print(f"wrote {len(vectors)} vectors")


if __name__ == "__main__":
    main()
