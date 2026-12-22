# DOM Data & Media Inspector

A production-ready **Manifest V3 Chrome Extension** for inspecting webpages and extracting embedded structured JSON, Next.js `__NEXT_DATA__`, JSON-LD schemas, Open Graph / Twitter metadata, video & streaming URLs (`.mp4`, `.webm`, `.m3u8`, `.mpd`), high-resolution images, and dynamically requested media resources.

Built with a clean **light-theme** React popup interface, per-tab `chrome.storage.session` persistence, and privacy-respecting `optional_host_permissions`.

---

## Key Features

- **Structured JSON & Framework Payloads**
  - Extracts Next.js `__NEXT_DATA__`, JSON-LD (`application/ld+json` with `@type` and `@graph` resolution), `<script type="application/json">`, Nuxt `__NUXT_DATA__`, and strict-JSON inline global state assignments (`__INITIAL_STATE__`, `__APOLLO_STATE__`, etc.).
  - Interactive collapsible JSON tree viewer with key/value filtering, raw JSON toggle, one-click clipboard copy, and `.json` file export.
- **Social & SEO Metadata**
  - Groups Open Graph (`og:*`), Twitter Card (`twitter:*`), and standard SEO tags (`canonical`, `description`, `robots`, etc.).
  - Renders a live **Social Share Preview** card when Open Graph title or image tags are present.
- **Videos, Streams & High-Resolution Images**
  - Detects `<video>`, `<source>`, streaming manifests (`.m3u8`, `.mpd`), and media URLs embedded in metadata or structured JSON.
  - Extracts `<img>`, `<picture><source>`, `srcset` highest-resolution candidates, and inline CSS background images, tagging high-resolution (`HD`) assets.
  - Generates ready-to-run `yt-dlp` commands (including `--referer`) for video and streaming URLs.
- **Dynamic Network Media Capture**
  - Automatically reads `PerformanceResourceTiming` entries from the active page.
  - Supports passive, read-only `chrome.webRequest.onCompleted` monitoring **only** on sites explicitly authorized by the user via `optional_host_permissions`.
  - Stores per-tab captures in `chrome.storage.session` with URL deduplication and automatic cleanup on tab close or navigation.

---

## Technology Stack

- **UI**: React (`19.3.1`), Tailwind CSS (`4.3.5`), `lucide-react`
- **Language & Build**: TypeScript (`~7.1.2`), Vite (`8.4.5`), `@crxjs/vite-plugin` (`3.0.0`)
- **Extension Platform**: Chrome Extensions Manifest V3 (`@types/chrome`)
- **Quality & Testing**: `oxlint`, `vitest`, `jsdom`, `@testing-library/react`

---

## Architecture Overview

```text
manifest.json                     # MV3 manifest (activeTab, scripting, storage, webRequest, downloads, optional_host_permissions)
src/
  App.tsx                         # Light-theme popup shell (Overview, JSON & Data, Metadata, Media, Dynamic)
  components/
    JsonTreeViewer.tsx            # Collapsible JSON tree, raw view, search filter, copy & export
    MetadataView.tsx              # Open Graph, Twitter Card & SEO tables + social preview card
    MediaGallery.tsx              # Videos/streams (with yt-dlp command copy) & HD image gallery
    NetworkMediaView.tsx          # Dynamic media list + per-origin authorization prompt
  content/
    extractors.ts                 # Pure DOM, JSON, metadata, and media extraction engine
    inspector.ts                  # Content script listener for INSPECT_PAGE
  background/
    service-worker.ts             # Passive webRequest.onCompleted listener & tab lifecycle cleanup
  services/
    chromeInspector.ts            # Popup-to-tab messaging, executeScript fallback, export/download helpers
    sessionStorage.ts             # chrome.storage.session per-tab persistence & write queue
    permissions.ts                # Optional host permission helpers (contains / request)
    messageValidation.ts          # Runtime validation for background messages
  utils/
    url.ts                        # URL normalization, srcset ranking, media classification, yt-dlp builder
```

### Data Flow
1. Opening the popup triggers `inspectActiveTab()` in `src/services/chromeInspector.ts`.
2. The popup queries the content script (`INSPECT_PAGE`), automatically injecting it via `chrome.scripting.executeScript` if the tab was open before the extension loaded.
3. Extracted DOM data is merged with `chrome.storage.session` captures recorded by the background service worker (`webRequest.onCompleted`) and saved per tab.

---

## Installation & Development

### Prerequisites
- Node.js 22+ and npm
- Google Chrome (or Chromium-based browser supporting Manifest V3)

### Local Setup
```bash
git clone https://github.com/Tejavelagala/dom-data-media-inspector.git
cd dom-data-media-inspector
npm install
```

### Development Commands
```bash
npm run dev        # Start Vite + CRXJS dev server
npm run lint       # Run oxlint across the codebase
npm test           # Run Vitest unit and component tests
npm run build      # Type-check (tsc -b) and build production extension into dist/
```

### Loading the Extension in Chrome
1. Run `npm run build` to generate the `dist/` directory.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** (top-right).
4. Click **Load unpacked** and select the **`dist/`** folder (not the repository root).

---

## Screenshots & Demo

> **Note:** Capture screenshots from the live Chrome extension UI using [docs/SCREENSHOT_GUIDE.md](docs/SCREENSHOT_GUIDE.md) and save them under `docs/screenshots/`.

| View | Planned File | Description |
| --- | --- | --- |
| Overview | `docs/screenshots/overview.png` | Summary cards for JSON, Metadata, Videos/Streams, Images, and Dynamic Media |
| JSON & Data | `docs/screenshots/json-data.png` | Collapsible `__NEXT_DATA__` / JSON-LD tree viewer with search and export |
| Metadata | `docs/screenshots/metadata.png` | Social Share Preview card and grouped Open Graph / Twitter / SEO tables |
| Media | `docs/screenshots/media-gallery.png` | Videos/streams with `yt-dlp` command copy and high-resolution image grid |
| Dynamic | `docs/screenshots/dynamic-network.png` | Live `webRequest` + `PerformanceResourceTiming` captures and site authorization |
| Demo | `docs/screenshots/demo.gif` | Short walkthrough of inspecting a page, copying `yt-dlp`, and exporting JSON |

---

## Permissions & Privacy

| Permission | Purpose |
| --- | --- |
| `activeTab` & `scripting` | Inspect the active tab's DOM on demand when the user opens the popup |
| `storage` | Persist per-tab inspection results and captured media in `chrome.storage.session` |
| `webRequest` + `optional_host_permissions` (`http://*/*`, `https://*/*`) | Passive, read-only observation of completed media requests **only** on sites explicitly authorized by the user; no request interception or modification |
| `downloads` | Trigger one-click downloads for extracted media files |

- **Local-only processing**: All DOM parsing, JSON formatting, and storage happen locally in the browser. No analytics, telemetry, or external API calls are performed.
- **Ephemeral storage**: `chrome.storage.session` data is cleared automatically when a tab closes, navigates to a new URL, or the browser session ends.

---

## Limitations & Troubleshooting

- **Icon loading error (`Could not load icon 'icons/icon16.png'`)**: This happens if you load the repository root instead of `dist/` in `chrome://extensions`. Always run `npm run build` and load the `dist/` folder.
- **Restricted pages**: `chrome://`, `edge://`, `chrome-extension://`, and Chrome Web Store pages cannot be inspected due to browser security restrictions.
- **Protected media**: DRM-encrypted streams (Widevine/FairPlay) or cookie-gated URLs cannot be downloaded directly without valid session credentials.
- **Inline state parsing**: Only strict JSON assignments in inline `<script>` tags are parsed; non-JSON JavaScript object literals are safely skipped.
