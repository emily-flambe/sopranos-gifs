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

`/admin` (basic auth, any username, password `hunter2` — hardcoded on purpose,
this is a toy) shows every GIF with a **Whack** button. Whacked IDs live in the
`CURATION` KV namespace; the Worker filters `/gifs.json` through that set, so
whacking takes effect immediately without a deploy. Restore from the
"show whacked only" view. KV exclusions are runtime-only — to make one
permanent across bank rebuilds, also add the ID to `scripts/excluded_ids.txt`.

## Deploy

```bash
npx wrangler deploy
```

The custom domain `sopranos.emilycogsdill.com` is configured in `wrangler.jsonc`.
