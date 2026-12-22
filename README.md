# DOM Data & Media Inspector

A production-ready **Manifest V3 Chrome Extension** for inspecting webpages and extracting embedded structured JSON, Next.js `__NEXT_DATA__`, JSON-LD schemas, Open Graph / Twitter metadata, video & streaming URLs (`.mp4`, `.webm`, `.mov`, `.m4v`, `.m3u8`, `.mpd`), high-resolution images, and dynamically requested media resources.

---

## Problem Being Solved

Modern web applications embed rich structured payloads (`__NEXT_DATA__`, JSON-LD, inline state), social metadata, and adaptive media streams (`.m3u8`, `.mpd`) across DOM nodes, `<script>` tags, and dynamic network requests. Inspecting and exporting these assets manually requires switching across DevTools Elements, Network, and Console panels. **DOM Data & Media Inspector** consolidates these into a single, accessible, light-theme popup with per-tab session isolation and zero external telemetry.

---

## Key Features

- **Structured JSON & Framework Payloads**
  - Extracts Next.js `__NEXT_DATA__`, JSON-LD (`application/ld+json` with `@type` and `@graph` resolution), `<script type="application/json">`, Nuxt `__NUXT_DATA__`, and strict-JSON inline global state assignments (`__INITIAL_STATE__`, `__APOLLO_STATE__`, etc.).
  - Interactive collapsible JSON tree viewer with debounced key/value search, raw JSON toggle, selection preservation across refreshes, one-click copy, and `.json` file export.
- **Social & SEO Metadata**
  - Groups Open Graph (`og:*`), Twitter Card (`twitter:*`), and standard SEO tags (`canonical`, `description`, `robots`, etc.).
  - Renders a live **Social Share Preview** card with graceful fallback for unavailable preview images.
- **Videos, Streams & High-Resolution Images**
  - Detects `<video>`, `<source>`, streaming manifests (`.m3u8`, `.mpd`), and media URLs embedded in metadata or structured JSON.
  - Extracts `<img>`, `<picture><source>`, `srcset` highest-resolution candidates, and inline CSS background images, tagging high-resolution (`HD`) assets.
  - Displays broken-image fallback placeholders (`Preview unavailable`) and accurate truncation counts (`Showing 90 of N images`).
  - Generates ready-to-run `yt-dlp` commands (including `--referer`) for video and streaming URLs.
- **Dynamic Network Media Capture & Lifecycle**
  - Automatically reads `PerformanceResourceTiming` entries from the active page.
  - Supports passive, read-only `chrome.webRequest.onCompleted` monitoring **only** on sites explicitly authorized by the user via `optional_host_permissions`.
  - Tracks meaningful per-tab routes (`chrome.storage.session`) across full-page and SPA `pushState` / `replaceState` navigations while ignoring tracking parameters (`utm_*`, `gclid`, `fbclid`) and `#hash` fragments.

---

## Technology Stack

- **UI**: React (`19.3.1`), Tailwind CSS (`4.3.5`), `lucide-react`
- **Language & Build**: TypeScript (`~7.1.2`), Vite (`8.4.5`), `@crxjs/vite-plugin` (`3.0.0`)
- **Extension Platform**: Chrome Extensions Manifest V3 (`@types/chrome`)
- **Quality & Testing**: `oxlint`, `vitest`, `jsdom`, `@testing-library/react`, `@playwright/test`

---

## Architecture Overview & Project Structure

```text
manifest.json                     # MV3 manifest (activeTab, scripting, storage, webRequest, webNavigation, downloads, optional_host_permissions)
vitest.config.ts                  # Vitest config (excludes e2e/ and dist/)
playwright.config.ts              # Playwright E2E config (real Chromium MV3 tests in e2e/)
.github/workflows/ci.yml          # GitHub Actions CI (lint, unit tests, production build)
docs/
  SCREENSHOT_GUIDE.md             # Manual & automated capture guide
  screenshots/                    # Genuine popup screenshots captured from dist/
e2e/
  extension.spec.ts               # Real-browser Playwright MV3 extension suite
src/
  App.tsx                         # Light-theme popup shell + ARIA tablist/keyboard navigation
  components/
    JsonTreeViewer.tsx            # Collapsible JSON tree, cached search, raw view, export
    MetadataView.tsx              # Open Graph, Twitter Card & SEO tables + social preview card
    MediaGallery.tsx              # Videos/streams (with yt-dlp copy) & HD image gallery + fallbacks
    NetworkMediaView.tsx          # Dynamic media list + per-origin authorization prompt
  content/
    extractors.ts                 # Pure DOM, JSON, metadata, and media extraction engine
    inspector.ts                  # Content script listener for INSPECT_PAGE
  background/
    handlers.ts                   # Testable background event & message handlers
    service-worker.ts             # Passive webRequest, webNavigation, tabs, and runtime listeners
  services/
    chromeInspector.ts            # Popup-to-tab messaging, retry logic, export/download helpers
    sessionStorage.ts             # Serialized per-tab chrome.storage.session persistence & route normalization
    permissions.ts                # Optional host permission helpers
    messageValidation.ts          # Runtime validation for background messages
  utils/
    url.ts                        # URL normalization, safe external URL check, srcset ranking, yt-dlp builder
```

---

## Installation & Development Setup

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
```

### Production Build & Loading in Chrome
```bash
npm run build      # Type-check (tsc -b) and build production extension into dist/
```
1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select the **`dist/`** directory (not the repository root).

---

## Testing

### Unit & Component Tests (Vitest + React Testing Library)
```bash
npm test           # Runs Vitest unit & component suites (excludes e2e/)
```

### Real-Browser E2E Tests (Playwright + Chromium MV3)
```bash
npm run build      # Ensure dist/ is up to date
npm run test:e2e   # Launches real Chromium with dist/ loaded and tests all 5 tabs & navigation
```

---

## Screenshots & Demo

Captured from the live built extension (`dist/`):

| Overview | JSON & Data |
| --- | --- |
| ![Overview Tab](docs/screenshots/overview.png) | ![JSON & Data Tab](docs/screenshots/json-data.png) |

| Metadata | Media Gallery |
| --- | --- |
| ![Metadata Tab](docs/screenshots/metadata.png) | ![Media Tab](docs/screenshots/media.png) |

| Dynamic Network |
| --- |
| ![Dynamic Tab](docs/screenshots/dynamic.png) |

> **Demo GIF / Video:** Follow the 25-second capture storyboard in [docs/SCREENSHOT_GUIDE.md](docs/SCREENSHOT_GUIDE.md) to record `docs/screenshots/demo.gif` from a live Chrome session.

---

## Permissions, Privacy & Security

| Permission | Purpose |
| --- | --- |
| `activeTab` & `scripting` | Inspect the active tab's DOM on demand when the user opens the popup |
| `storage` | Persist per-tab dynamic media and route state in `chrome.storage.session` |
| `webRequest` + `optional_host_permissions` (`http://*/*`, `https://*/*`) | Passive, read-only observation of completed media requests **only** on sites explicitly authorized by the user; no request interception or modification |
| `webNavigation` | Detect top-level SPA route changes (`history.pushState` / `replaceState`) to clear stale per-tab dynamic media automatically |
| `downloads` | Trigger one-click downloads for extracted media files |

- **Local-only processing**: All DOM parsing, JSON formatting, and storage happen locally in the browser with zero external telemetry.
- **URL & message hardening**: External links are restricted to `http:` and `https:` (`isSafeExternalUrl`), `javascript:`/`blob:`/`data:image/svg+xml` are never opened as top-level links, and background runtime messages validate both schema and `sender.id`.

---

## Known Limitations & Troubleshooting

- **Icon loading error (`Could not load icon 'icons/icon16.png'`)**: Occurs if the repository root is loaded in `chrome://extensions` instead of `dist/`. Always run `npm run build` and load `dist/`.
- **Restricted pages**: `chrome://`, `edge://`, `chrome-extension://`, and Chrome Web Store pages cannot be inspected due to browser security boundaries.
- **Protected media**: DRM-encrypted streams (Widevine/FairPlay) or cookie-gated URLs require valid browser session credentials when downloaded externally.
- **Demo GIF**: Automated headless Chromium captures static screenshots cleanly; recording `docs/screenshots/demo.gif` requires manual screen capture.
