import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST_PATH = path.resolve(__dirname, '../dist')
const SCREENSHOT_DIR = path.resolve(__dirname, '../docs/screenshots')

// Minimal valid 1x1 PNG
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

function startFixtureServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1')

      if (reqUrl.pathname === '/media/hero.png') {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': TINY_PNG.length })
        res.end(TINY_PNG)
        return
      }

      if (reqUrl.pathname === '/media/clip.mp4') {
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': 16 })
        res.end(Buffer.alloc(16))
        return
      }

      if (reqUrl.pathname === '/empty') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end('<!doctype html><html><head><title>Empty Fixture</title></head><body><p>Minimal page</p></body></html>')
        return
      }

      if (reqUrl.pathname === '/page2') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<!doctype html>
<html>
  <head>
    <title>Second E2E Page</title>
    <meta property="og:title" content="Second Page OG" />
    <script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"page":2}}}</script>
  </head>
  <body>
    <img src="/media/hero.png" alt="Second Hero" />
    <button id="spa-nav" onclick="history.pushState({}, '', '/spa-next'); document.title='SPA Route Next'">SPA Nav</button>
  </body>
</html>`)
        return
      }

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html>
<html>
  <head>
    <title>E2E Inspector Fixture</title>
    <meta name="description" content="Production QA fixture page for DOM Data & Media Inspector" />
    <meta property="og:title" content="Fixture OG Title" />
    <meta property="og:description" content="Inspecting structured JSON, social tags, and media streams." />
    <meta property="og:image" content="/media/hero.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <script id="__NEXT_DATA__" type="application/json">
      {"props":{"pageProps":{"headline":"E2E Next Payload","stream":"https://cdn.example.com/live/master.m3u8"}}}
    </script>
    <script type="application/ld+json">
      {"@context":"https://schema.org","@type":"Article","headline":"E2E Article"}
    </script>
  </head>
  <body>
    <h1>Fixture Page</h1>
    <img src="/media/hero.png" width="1200" height="800" alt="Hero Banner" />
    <video width="1280" height="720">
      <source src="/media/clip.mp4" type="video/mp4" />
    </video>
  </body>
</html>`)
    })

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` })
    })
  })
}

async function openExtensionPopup(
  context: BrowserContext,
  extensionId: string,
): Promise<Page> {
  let [sw] = context.serviceWorkers()
  if (!sw) {
    sw = await context.waitForEvent('serviceworker')
  }

  const popupPromise = context.waitForEvent('page', {
    predicate: (p) =>
      p.url().startsWith(`chrome-extension://${extensionId}/index.html`),
    timeout: 8000,
  })
  await sw.evaluate(async () => {
    await chrome.windows.create({
      url: chrome.runtime.getURL('index.html'),
      type: 'popup',
      width: 756,
      height: 618,
    })
  })
  const popup = await popupPromise
  await popup.setViewportSize({ width: 740, height: 580 })
  return popup
}

test.describe('DOM Data & Media Inspector E2E (Real Chrome MV3)', () => {
  test('inspects all 5 tabs, JSON interactions, Clear Dynamic, Clear All, and captures screenshots', async () => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
    const { server, baseUrl } = await startFixtureServer()
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${DIST_PATH}`,
        `--load-extension=${DIST_PATH}`,
      ],
    })

    try {
      const webPage = await context.newPage()
      await webPage.goto(`${baseUrl}/page1`, { waitUntil: 'networkidle' })
      await webPage.bringToFront()

      let [sw] = context.serviceWorkers()
      if (!sw) {
        sw = await context.waitForEvent('serviceworker')
      }
      const extensionId = new URL(sw.url()).host

      const popup = await openExtensionPopup(context, extensionId)

      // 1. Overview tab
      await expect(popup.getByText('E2E Inspector Fixture', { exact: true })).toBeVisible()
      await expect(popup.getByText('Next.js', { exact: true })).toBeVisible()
      await popup.screenshot({ path: path.join(SCREENSHOT_DIR, 'overview.png') })

      // 2. JSON & Data tab (tree expand, filter, raw mode)
      await popup.getByRole('tab', { name: /JSON & Data/i }).click()
      await expect(popup.getByText('__NEXT_DATA__')).toBeVisible()
      await expect(popup.getByText('JSON-LD (Article)')).toBeVisible()
      await popup.getByText('"pageProps":').click()
      await expect(popup.getByText('"E2E Next Payload"')).toBeVisible()
      await popup.screenshot({ path: path.join(SCREENSHOT_DIR, 'json-data.png') })

      await popup.getByRole('button', { name: /^Raw$/i }).click()
      await expect(popup.getByText(/"headline": "E2E Next Payload"/)).toBeVisible()
      await popup.getByRole('button', { name: /^Tree$/i }).click()

      // 3. Metadata tab
      await popup.getByRole('tab', { name: /^Metadata/i }).click()
      await expect(popup.getByText('Fixture OG Title').first()).toBeVisible()
      await expect(popup.getByText('summary_large_image')).toBeVisible()
      await popup.screenshot({ path: path.join(SCREENSHOT_DIR, 'metadata.png') })

      // 4. Media tab
      await popup.getByRole('tab', { name: /^Media/i }).click()
      await expect(popup.getByText(/clip\.mp4/)).toBeVisible()
      await expect(popup.getByText('Hero Banner')).toBeVisible()
      await popup.screenshot({ path: path.join(SCREENSHOT_DIR, 'media.png') })

      // 5. Dynamic tab & Clear Dynamic
      await popup.getByRole('tab', { name: /^Dynamic/i }).click()
      await popup.screenshot({ path: path.join(SCREENSHOT_DIR, 'dynamic.png') })

      const clearButtons = popup.getByRole('button', { name: /^Clear$/i })
      if ((await clearButtons.count()) > 1) {
        await clearButtons.nth(1).click()
        await expect(popup.getByText('No dynamic media requests captured')).toBeVisible()
      }

      // Header Clear All
      await popup.getByTitle('Clear inspection data').click()
      await expect(popup.getByText('Inspection data cleared')).toBeVisible()
      await popup.close()
    } finally {
      await context.close()
      server.close()
    }
  })

  test('handles full-page navigation, SPA pushState navigation, Refresh, and empty pages', async () => {
    const { server, baseUrl } = await startFixtureServer()
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${DIST_PATH}`,
        `--load-extension=${DIST_PATH}`,
      ],
    })

    try {
      const webPage = await context.newPage()
      await webPage.goto(`${baseUrl}/page2`, { waitUntil: 'networkidle' })
      await webPage.bringToFront()

      let [sw] = context.serviceWorkers()
      if (!sw) {
        sw = await context.waitForEvent('serviceworker')
      }
      const extensionId = new URL(sw.url()).host

      const popup = await openExtensionPopup(context, extensionId)
      await expect(popup.getByText('Second E2E Page', { exact: true })).toBeVisible()

      // SPA pushState navigation + Refresh
      await webPage.click('#spa-nav')
      await popup.getByTitle('Re-inspect active tab').click()
      await expect(popup.getByText('SPA Route Next', { exact: true })).toBeVisible()

      // Full-page navigation to empty page + Refresh
      await webPage.goto(`${baseUrl}/empty`, { waitUntil: 'networkidle' })
      await popup.getByTitle('Re-inspect active tab').click()
      await expect(popup.getByText('Empty Fixture', { exact: true })).toBeVisible()

      await popup.getByRole('tab', { name: /JSON & Data/i }).click()
      await expect(popup.getByText('No structured JSON payloads found')).toBeVisible()
      await popup.close()
    } finally {
      await context.close()
      server.close()
    }
  })
})
