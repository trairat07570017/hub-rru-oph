# Open House • AI Game Hub (`งานเปิดบ้าน`)

## Repo & Deployment
- **GitHub Repo:** `https://github.com/trairat07570017/hub-rru-oph` (branch `main`, GitHub Pages from root `/`)
- **GAS Project ID:** `1jr6PMsQEmyALqM3UwbQ9cl17IBBpBATAqj6bXHuOtt_Yc3WxWfBOUErc` (configured in `gas/.clasp.json`)
- **GAS Web App Deployment ID:** `AKfycbzZg-yGvI1si1aBFBvNI5G0QbR-DYKNSECyFe7VH3OqC4JurNIIwYhJTZ2TfGYTw1Rc`
- **Published Hub:** always keep `config.js` and `gas/Code.gs` free of passwords; `ADMIN_PASSWORD` lives strictly in the Google Sheets `Admin` tab (never exposed by `doGet`), and `TOKEN_SECRET` stays in GAS **Script Properties**.

## Working Rules
- **Always commit, push, and deploy:** After every meaningful change to the hub (frontend, docs, config, or `gas/`):
  1. Commit with a clear message and run `git push origin main`.
  2. When changing `gas/`, also run `cd gas && clasp push -f` and `clasp deploy -i AKfycbzZg-yGvI1si1aBFBvNI5G0QbR-DYKNSECyFe7VH3OqC4JurNIIwYhJTZ2TfGYTw1Rc -d "<short message>"` so the live `/exec` URL updates in place.
- **Internal Games:** Place self-hosted games under `/games/<slug>/` so they deploy together on GitHub Pages.
- **School Branding (required for ALL existing and future games):** Every game and the hub MUST include **School Branding** via `/shared/branding.js`:
  - School: `โรงเรียนรัฐราษฎร์อุปถัมภ์`
  - Department: `กลุ่มสาระการเรียนรู้คณิตศาสตร์`
  - Developer credit: `พัฒนาระบบโดย ครูไตรรัตน์ จันทร์มาศ`
  - Display the school logo from Hub Settings (`logoUrl`, synced read-only from cache/`GAS_WEB_APP_URL`) and update the browser tab favicon automatically.
- **Domain glossary & architecture:** See `CONTEXT.md` and `docs/adr/`.
