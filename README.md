# sopranos-gifs

A searchable bank of Sopranos GIFs, live at [sopranos.emilycogsdill.com](https://sopranos.emilycogsdill.com).

## How it works

Static site on a Cloudflare Worker (assets-only). `public/gifs.json` is a curated
bank of Giphy-hosted Sopranos GIFs with titles; search runs client-side over
title + author. No API keys, no backend.

## Refreshing the GIF bank

```bash
python3 scripts/build_bank.py
```

Scrapes Giphy's Sopranos channel and search pages for GIF IDs, pulls titles via
the keyless oEmbed endpoint, and filters to Sopranos-related results.

## Deploy

```bash
npx wrangler deploy
```

The custom domain `sopranos.emilycogsdill.com` is configured in `wrangler.jsonc`.
