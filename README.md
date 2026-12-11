# cellobjects.com

The CellObjects website: a tracking and development platform for Durable Objects, human supervised,
verified and tested. It tracks every issue and fork of celld and presents Mitosis, the continuation.

Static pages, built with [Eleventy](https://www.11ty.dev) from `src/` into `public/`, and served by a
Cloudflare Worker with static assets (`wrangler.jsonc`).

## Layout

| Path | What it is |
|---|---|
| `src/*.njk` | The pages: home, issue tracker, Mitosis, community, forks (`/librecelld/`), 404 |
| `src/_includes/` | The base layout (the page shell: left menu, right section rail), the issue page layout, the logo |
| `src/issues/<owner>--<repo>/<number>.md` | One page per issue: its whole GitHub conversation, written by `scripts/shape-data.py` |
| `src/data/*.json` | Issues, forks and the numbers the pages show; also served at `/data/` |
| `src/assets/` | `site.css`, `site.js` (shell, tracker, fork list, fork form, the WebGL cell in Fig. 1), favicon |
| `scripts/fetch-data.sh` | Reads celld's issues, comments and forks from GitHub (`gh`, read-only) |

The issue pages hold text written by strangers, so Markdown renders with raw HTML off and without a
template engine, and Nunjucks escapes every value (`eleventy.config.js`).

## Commands

```sh
npm install
npm run data      # refresh src/data and src/issues from GitHub (a few minutes; needs gh signed in)
npm run build     # public/ from src/
npx eleventy --serve --port 18789   # preview
CLOUDFLARE_ACCOUNT_ID=<account id> npx wrangler deploy
```

On a machine without an IPv6 route, wrangler's sign-in refresh can time out; prefix it with
`NODE_OPTIONS=--network-family-autoselection-attempt-timeout=3000`.

## Notes

- CellObjects is not affiliated with Deno Land Inc. or Cloudflare, Inc. Durable Objects is a trademark of
  Cloudflare, Inc.
- Copied comments stay their authors'; each issue page links back to GitHub and says how to ask for a removal.
- © 2026 Reactive Technologies LLC.
