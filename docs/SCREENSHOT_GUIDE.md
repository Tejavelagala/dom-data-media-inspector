# Screenshot & Demo Capture Guide

Use the live production extension (`dist/`) loaded in Chrome to capture authentic screenshots—never fabricate or mock UI states.

## Setup
1. Run `npm run build`.
2. Load `D:\Projects\dom-data-media-inspector\dist` in `chrome://extensions` (Developer mode).
3. Open a public Next.js / media-rich webpage (e.g., a news article, product page, or documentation site with Open Graph tags, JSON-LD, images, and video).
4. Create `docs/screenshots/` and save the captures below.

## Screenshot Checklist

1. **`docs/screenshots/overview.png`**
   - Open the popup on a Next.js + Open Graph page so framework badges (`Next.js`, `JSON-LD`, `Open Graph`) and summary cards are populated.
2. **`docs/screenshots/json-data.png`**
   - Switch to **JSON & Data**, select `__NEXT_DATA__` or a `JSON-LD` entry, expand 2–3 nested levels, and optionally type a filter keyword.
3. **`docs/screenshots/metadata.png`**
   - Switch to **Metadata** showing the **Social Share Preview** card alongside Open Graph, Twitter Card, and Standard/SEO tables.
4. **`docs/screenshots/media-gallery.png`**
   - Switch to **Media** showing both **Videos & Streams** (with the `yt-dlp` button visible) and the **Images** grid with `HD` badges.
5. **`docs/screenshots/dynamic-network.png`**
   - Switch to **Dynamic** after authorizing the site and playing/scrolling media so captured `network` and `performance` entries appear with MIME types and byte sizes.

## Recommended Demo GIF / Video Sequence (`docs/screenshots/demo.gif`, ~20–25 seconds)
1. **0–4s**: Click the extension icon on a media-rich Next.js page to open the **Overview** tab.
2. **4–9s**: Click **Structured JSON** → browse `__NEXT_DATA__` tree → click **Export**.
3. **9–13s**: Switch to **Metadata** → show Social Share Preview and copy an `og:image` URL.
4. **13–19s**: Switch to **Media** → toggle **High-Res Images** → copy a `yt-dlp` command for a video/stream.
5. **19–25s**: Switch to **Dynamic** → click **Authorize Site** (if not yet granted), refresh, and show live captured media requests.
