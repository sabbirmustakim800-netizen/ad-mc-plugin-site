# ad-mc-plugin-site

Website for **ad-mc-plugin**. A Minecraft server admin runs `/admc` in-game to get a joining code.
The player enters that code on this website to connect the website with the server.
The website then gives an ad-only link for the server: `/a/<server-name-xxxx>`.

- `site/` — Node 24 + Express 5 + `node:sqlite` website.
- `render.yaml` — Render Blueprint (free web service, root directory `site`).

## Environment variables

| Name | Meaning |
| --- | --- |
| `PORT` | Port to listen on (Render sets it) |
| `BASE_URL` | Public URL of this site, used in the ad links (no trailing slash) |
| `API_KEY` | Shared secret; must match `site.api-key` in the plugin `config.yml` |
| `DATA_DIR` | Folder for `admc.db` (default `./data`) |

## Deploy on Render

Render Dashboard → **New → Blueprint** → select this repo → set `API_KEY` → **Apply**.
Render creates the web service at `https://ad-mc-plugin-site.onrender.com`.

Note: free Render services have no persistent disk. When the service restarts or redeploys, the
SQLite data is cleared; the plugin registers again automatically and gets a new joining code.

## Local run

```bash
cd site
npm install
PORT=3000 BASE_URL=http://localhost:3000 API_KEY=dev-api-key-change-me node server.js
npm run smoke
```
