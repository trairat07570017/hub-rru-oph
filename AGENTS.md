# Open House • AI Game Hub (`งานเปิดบ้าน`)

## Repo & Deployment
- **GitHub Repo:** `https://github.com/trairat07570017/hub-rru-oph` (branch `main`, GitHub Pages from root `/`)
- **GAS Project ID:** `1jr6PMsQEmyALqM3UwbQ9cl17IBBpBATAqj6bXHuOtt_Yc3WxWfBOUErc` (configured in `gas/.clasp.json`)
- **Published Hub:** always keep `config.js` free of secrets; store `ADMIN_PASSWORD` and `TOKEN_SECRET` in GAS **Script Properties** only.

## Working Rules
- **Always commit and push the hub:** After every meaningful change to the hub (frontend, docs, config, or `gas/`), commit with a clear message and run `git push origin main`.
- **GAS updates:** When changing `gas/Code.gs`, push via `cd gas && clasp push`, then update the Web App deployment version (Deploy → Manage deployments → New version) if needed.
- **Internal Games:** Place self-hosted games under `/games/<slug>/` so they deploy together on GitHub Pages.
- **Domain glossary & architecture:** See `CONTEXT.md` and `docs/adr/`.
