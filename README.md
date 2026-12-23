# printhub — FORM / FIGURE 3D Print Hub

Single-file storefront and custom figurine configurator (`index.html`) with a
small local proxy server (`server.js`) that turns one uploaded image into a
printable 3D model via Tencent TokenHub Hy3D 3.6 Flash.

- Upload an image in the **Custom image** section, then choose **Generate 3D model**.
- The server submits it as Geometry at 300,000 faces in STL format, polls until
  ready, and the result opens in the built-in STL/3MF viewer.
- Viewer: drag to orbit, right-drag to pan, scroll or pinch to zoom,
  **Reset view**, **Open STL/3MF**, **Download STL**. Models preview Z-up.

The API key stays server-side in `.env` (see `.env.example`). Never commit `.env`.

## Run locally

Requirements: Node.js 18 or newer.

1. Copy `.env.example` to `.env` and set `TOKENHUB_API_KEY` to your TokenHub key.
2. Start the server:

   ```sh
   npm start
   ```

3. Open <http://127.0.0.1:8787/> in a browser.
4. Scroll to **Custom image**, upload a photo, and select **Generate 3D model**.

Generation needs the Node server running — opening the HTML file directly from
disk serves the page, but the proxy calls (`/api/generate`, `/api/status`,
`/api/file`) will not work without it.

## Configuration (`.env`)

| Variable | Required | Default |
| --- | --- | --- |
| `TOKENHUB_API_KEY` | Yes | — |
| `TOKENHUB_BASE` | No | `https://tokenhub-intl.tencentcloudmaas.com` (falls back to `https://tokenhub.tencentmaas.com`) |
| `TOKENHUB_MODEL` | No | `hy-3d-3.6-flash` |
| `FACE_COUNT` | No | `300000` |
| `HOST` | No | `127.0.0.1` |
| `PORT` | No | `8787` |

## Files

| File | Purpose |
| --- | --- |
| `index.html` | The whole page: storefront, configurator, and STL/3MF viewer. |

## GitHub Pages

The repo is published via GitHub Pages from `main` at <https://arjuntare.github.io/printhub/>.
Pages is static hosting, so browsing and the STL/3MF viewer work online, but
**Generate 3D model** needs the Node proxy (`npm start`) because the TokenHub
key must stay server-side in `.env`.
| `server.js` | Local proxy: serves the page and calls TokenHub so the key never reaches the browser. |
| `package.json` | `npm start` runs `node server.js`. |
| `.env.example` | Template for your local `.env` (git-ignored). |

Local model files, photos, backups, and archives are intentionally not tracked
in git — see `.gitignore`.
