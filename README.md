# DOM Data & Media Inspector

A Manifest V3 Chrome Extension built with React 19, TypeScript, Vite, Tailwind CSS, and `@crxjs/vite-plugin` for inspecting webpages and extracting structured data, social metadata, videos, streams, high-resolution images, and dynamically requested media.

## Features

- **Structured JSON Extraction**:
  - Next.js `__NEXT_DATA__` payloads.
  - JSON-LD (`application/ld+json`) schemas with `@type` and `@graph` detection.
  - Embedded `<script type="application/json">`, Nuxt (`__NUXT_DATA__`), and inline global state objects (`__INITIAL_STATE__`, `__APOLLO_STATE__`, etc.).
  - Interactive collapsible JSON tree viewer with key/value search, raw view, one-click copy, and `.json` export.
- **Metadata Extraction**:
  - Open Graph (`og:*`), Twitter Card (`twitter:*`), and standard SEO tags (`canonical`, `description`, `robots`, etc.) with a live social share preview card.
- **Video, Stream & Image Extraction**:
  - Detects `<video>`, `<source>`, `og:video`, `twitter:player:stream`, and streaming manifests (`.m3u8`, `.mpd`) plus structured-data media URLs.
  - Extracts `<img>`, `<picture>`, `srcset` highest-resolution candidates, CSS background images, and marks high-resolution assets (`HD`).
  - Generates ready-to-run `yt-dlp` commands (with `--referer`) for video and stream URLs.
- **Dynamic Network Media Capture**:
  - Captures `PerformanceResourceTiming` entries automatically and supports passive `chrome.webRequest.onCompleted` monitoring on user-authorized sites via `optional_host_permissions`.
  - Persists per-tab captures in `chrome.storage.session` across service worker restarts and clears automatically on tab close or navigation.

## Architecture

```text
manifest.json                  # Manifest V3 config (optional_host_permissions, MV3 SW, content script)
src/
  App.tsx                      # Light-theme React popup UI (Overview, JSON & Data, Metadata, Media, Dynamic)
  components/
    JsonTreeViewer.tsx         # Collapsible JSON tree + raw viewer + search + export
    MetadataView.tsx           # Grouped Open Graph / Twitter / SEO tables + share preview
    MediaGallery.tsx           # Videos/streams (with yt-dlp copy) & high-res image gallery
    NetworkMediaView.tsx       # Dynamic media requests + per-origin permission prompt
  content/
    extractors.ts              # Pure DOM/JSON/metadata/media extraction engine
    inspector.ts               # Content script listener for INSPECT_PAGE
  background/
    service-worker.ts          # Passive webRequest.onCompleted listener + tab cleanup
  services/
    chromeInspector.ts         # Popup-to-tab messaging, script injection fallback, export/download
    sessionStorage.ts          # chrome.storage.session per-tab persistence & deduplication
    permissions.ts             # Optional host permission helpers
    messageValidation.ts       # Runtime validation for background messages
  utils/
    url.ts                     # URL normalization, srcset ranking, media classification, yt-dlp builder
```

## Installation (Unpacked Extension)

1. Build the extension (see **Production Build** below).
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `dist/` directory.

## Development Commands

```bash
npm install        # Install dependencies
npm run dev        # Start Vite + CRXJS dev server
npm run lint       # Run oxlint across src/
npm test           # Run Vitest unit & component tests
```

## Production Build

```bash
npm run build      # Runs TypeScript check (tsc -b) and Vite + CRXJS production build into dist/
```

## Permissions

- `activeTab` & `scripting`: Inspect the active tab's DOM on demand when the user opens the popup.
- `storage`: Persist per-tab dynamic media captures and inspection results in `chrome.storage.session`.
- `webRequest` + `optional_host_permissions` (`http://*/*`, `https://*/*`): Passive, read-only observation of completed media requests **only** on origins explicitly authorized by the user. No request interception or modification is performed.
- `downloads`: Trigger one-click downloads for extracted media files.

## Privacy

- All inspection, parsing, and storage occur locally in the browser.
- No telemetry, analytics, or external network calls are made by the extension.
- Session data is stored in `chrome.storage.session` (cleared when the browser session ends, when a tab closes, or when a tab navigates to a new URL).

## Limitations

- Restricted browser pages (`chrome://`, `edge://`, `chrome-extension://`, Chrome Web Store) cannot be inspected due to Chrome security boundaries.
- DRM-encrypted streams (Widevine/FairPlay) or authenticated media URLs may require session cookies or headers when downloaded externally.
- Inline JS state extraction only parses strict JSON assignments; arbitrary JavaScript expressions are skipped safely.

## Capturing Screenshots

1. Load `dist/` in Chrome via `chrome://extensions`.
2. Navigate to any public webpage (e.g., a Next.js site or media-rich article).
3. Click the **DOM Data & Media Inspector** toolbar icon to open the 740×580 light-theme popup.
4. Capture screenshots of the **Overview**, **JSON & Data**, **Metadata**, **Media**, and **Dynamic** tabs using Chrome DevTools or your OS screenshot tool.
