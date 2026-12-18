# GLA Wanted share API

The static site stores each complete share in Cloudflare KV and exposes it through a Cloudflare Worker. A per-share Durable Object serializes ID reservation and provides strongly consistent reads; KV is the persistent share store. Shares do not expire.

## Deploy

1. Install Node.js 20 or later and authenticate Wrangler:

   ```sh
   npx wrangler login
   ```

2. From this directory, create the production and preview KV namespaces:

   ```sh
   npx wrangler kv namespace create GLA_WANTED_SHARES
   npx wrangler kv namespace create GLA_WANTED_SHARES_PREVIEW
   ```

3. Copy the namespace IDs printed by Wrangler into `id` and `preview_id` in `wrangler.toml`. The zero-filled values in the checked-in file are placeholders and must be replaced before deployment.
4. Review `ALLOWED_ORIGINS`. Keep the GitHub Pages origin and add any production custom domain; do not use `*`.
5. Deploy from this directory:

   ```sh
   npx wrangler deploy
   ```

   Wrangler prints the deployed `workers.dev` URL, for example `https://gla-wanteds-share-api.<account>.workers.dev`.
6. Set `window.GLA_SHARE_API_URL` in `../js/share-config.js` to the Worker origin (without `/api/shares`), then publish the static site to GitHub Pages. Example:

   ```js
   window.GLA_SHARE_API_URL = "https://gla-wanteds-share-api.<account>.workers.dev";
   ```

   This URL is public configuration, not a secret. Do not put Cloudflare API tokens in the frontend.

Do not expose Cloudflare API tokens or account credentials in the frontend. The public API only returns a share when its 96-bit random identifier is supplied.

## Local development

Temporarily set `window.GLA_SHARE_API_URL` in `js/share-config.js` to `http://127.0.0.1:8787`, then start the static site from the repository root on an allowed origin:

```sh
python -m http.server 8000
```

In another terminal, start the Worker from this directory:

```sh
cd worker
npx wrangler dev --local --port 8787
```

Open `http://127.0.0.1:8000`. Wrangler stores local KV and Durable Object state between restarts.

## API

- `POST /api/shares` validates and stores the full versioned payload and returns `{ "id": "<16 URL-safe characters>" }`.
- `GET /api/shares/{id}` returns the stored configuration or `404`.
- CORS allows only origins listed in `ALLOWED_ORIGINS`.
- The Durable Object serializes ID reservation and strongly consistent reads; it also checks KV and its own storage to avoid overwriting an existing ID.
- KV and Durable Object records have no expiration. A newly generated link is an independent snapshot, so updating a shared URL creates a new record rather than changing the old link.

## Tests

From the repository root, run:

```sh
node --test test/sharing.test.mjs worker/test/share-api.test.mjs
```

The tests cover 0, 3, 50 and 100 notes, all Wanteds, single-Wanted shares, 500-character Unicode notes and line breaks, independent storage, collisions, API failures, unknown IDs, CORS, constant-length URLs, and the previous `d`/`n` link format. The tests use in-memory Worker bindings; real cross-browser and restart persistence should additionally be verified after deployment or with Wrangler local state.
