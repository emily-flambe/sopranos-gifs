# sopranos-gifs

A searchable bank of Sopranos GIFs, live at [sopranos.emilycogsdill.com](https://sopranos.emilycogsdill.com).

## How it works

Cloudflare Worker serving a static bank of Giphy-hosted Sopranos GIFs
(`public/gifs.json`, hand-captioned) with hybrid search:

- **Keyword**: instant client-side substring match over title/author/caption/tags.
- **Semantic**: each GIF's caption is embedded with Workers AI
  (`bge-small-en-v1.5`) at build time into `public/embeddings.json`; at query
  time the Worker's `/api/embed` endpoint embeds the query and the client ranks
  by cosine similarity, so "disappointment" finds sad Tony without the word
  appearing anywhere.

## Refreshing the GIF bank

```bash
python3 scripts/build_bank.py          # fetch + filter candidates from Giphy
# caption any new GIFs in scripts/captions.json (manual, visual pass)
npx wrangler deploy                    # ship worker so /api/embed exists
python3 scripts/build_embeddings.py    # embed captions -> public/embeddings.json
npx wrangler deploy                    # ship the embeddings
```

`scripts/excluded_ids.txt` pins manually-audited rejects (brand "Soprano"
products, opera singers, Silvio Berlusconi) so rebuilds can't reintroduce them.

## Curation admin

`/admin` (password-only login form, password `hunter2` — hardcoded on purpose,
this is a toy; sets a year-long cookie):

- **Remove** deletes a GIF from the live site permanently. No undo. Excluded
  IDs accumulate in the `CURATION` KV namespace and the Worker filters
  `/gifs.json` through them, so removals survive deploys and bank rebuilds.
  (Re-adding the same GIF by URL is the only way back.)
- **Add GIF** takes a Giphy URL or ID plus an optional search caption. The
  Worker pulls metadata from Giphy, embeds caption+title with Workers AI at
  add time, and stores both in KV; `/gifs.json` and `/embeddings.json` are
  merged through KV, so added GIFs are searchable (including semantically)
  immediately, no deploy needed.


## Deploy

```bash
npx wrangler deploy
```

The custom domain `sopranos.emilycogsdill.com` is configured in `wrangler.jsonc`.
