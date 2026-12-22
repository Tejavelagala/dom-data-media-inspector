// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { inspectDocument } from './extractors'

describe('inspectDocument', () => {
  it('extracts __NEXT_DATA__, multiple JSON-LD scripts, nested JSON, and metadata', () => {
    document.head.innerHTML = `
      <title>Structured Media Fixture</title>
      <link rel="canonical" href="https://shop.example.com/item/42" />
      <meta name="description" content="Sample product description" />
      <meta property="og:title" content="OG Product Title" />
      <meta property="og:image" content="https://cdn.example.com/og-hero.jpg" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:image" content="https://cdn.example.com/tw-hero.png" />
      <script id="__NEXT_DATA__" type="application/json">
        {"props":{"pageProps":{"nested":{"hls":"https://cdn.example.com/hls/master.m3u8","dash":"https://cdn.example.com/dash/stream.mpd"}}}}
      </script>
      <script type="application/ld+json">
        {"@context":"https://schema.org","@type":"Product","name":"Inspector Pro","image":"https://cdn.example.com/schema.webp"}
      </script>
      <script type="application/ld+json">
        {"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Acme"},{"@type":"VideoObject","contentUrl":"https://cdn.example.com/promo.webm"}]}
      </script>
      <script id="app-config" type="application/json">
        {"apiVersion":"v2","featureFlags":{"inspector":true}}
      </script>
    `

    document.body.innerHTML = `
      <video poster="/poster.jpg" width="1280" height="720">
        <source src="https://cdn.example.com/demo.mp4" type="video/mp4" />
        <source src="https://cdn.example.com/demo.mp4" type="video/mp4" />
        <source src="https://cdn.example.com/demo.webm" type="video/webm" />
      </video>
      <img src="/thumb.avif" srcset="/thumb-400.avif 400w, /full-1920.avif 1920w" alt="Gallery" />
      <div style="background-image: url('/bg-banner.png')"></div>
    `

    const result = inspectDocument(document, 'https://shop.example.com/item/42', [
      {
        name: 'https://cdn.example.com/dynamic-chunk.mp4',
        initiatorType: 'fetch',
        transferSize: 524288,
      },
      {
        name: 'https://cdn.example.com/dynamic-photo.webp',
        initiatorType: 'img',
        transferSize: 120000,
      },
    ])

    expect(result.page.title).toBe('Structured Media Fixture')
    expect(result.page.frameworkHints).toContain('Next.js')
    expect(result.page.frameworkHints).toContain('JSON-LD')
    expect(result.page.frameworkHints).toContain('Open Graph')

    expect(result.nextData).not.toBeNull()
    expect(result.jsonLd).toHaveLength(2)
    expect(result.jsonLd[0].schemaType).toBe('Product')
    expect(result.jsonLd[1].schemaType).toBe('Organization, VideoObject')
    expect(result.embeddedJson).toHaveLength(1)

    expect(result.openGraph.map((m) => m.key)).toContain('og:title')
    expect(result.twitterMeta.map((m) => m.key)).toContain('twitter:card')
    expect(result.otherMeta.map((m) => m.key)).toContain('canonical')

    // Deduplication check for duplicate <source src="...demo.mp4">
    const videoUrls = result.videosAndStreams.map((v) => v.url)
    expect(videoUrls.filter((u) => u === 'https://cdn.example.com/demo.mp4')).toHaveLength(1)
    expect(videoUrls).toContain('https://cdn.example.com/demo.webm')
    expect(videoUrls).toContain('https://cdn.example.com/hls/master.m3u8')
    expect(videoUrls).toContain('https://cdn.example.com/dash/stream.mpd')

    const imageUrls = result.images.map((i) => i.url)
    expect(imageUrls).toContain('https://cdn.example.com/og-hero.jpg')
    expect(imageUrls).toContain('https://cdn.example.com/tw-hero.png')
    expect(imageUrls).toContain('https://cdn.example.com/schema.webp')
    expect(imageUrls).toContain('https://shop.example.com/full-1920.avif')
    expect(imageUrls).toContain('https://shop.example.com/bg-banner.png')

    expect(result.dynamicMedia).toHaveLength(2)
    expect(result.dynamicMedia[0].source).toBe('performance')
  })

  it('handles malformed JSON and missing metadata without crashing', () => {
    document.head.innerHTML = `
      <title>Broken JSON Page</title>
      <script id="__NEXT_DATA__" type="application/json">{broken json: [</script>
      <script type="application/ld+json">{not valid json}</script>
      <script type="application/json">{"unterminated": </script>
      <script>window.__INITIAL_STATE__ = {notStrictJson: true, fn: () => {}}</script>
    `
    document.body.innerHTML = `<p>Plain text only</p>`

    const result = inspectDocument(document, 'https://broken.example.com/')

    expect(result.nextData).toBeNull()
    expect(result.jsonLd).toHaveLength(0)
    expect(result.embeddedJson).toHaveLength(0)
    expect(result.openGraph).toHaveLength(0)
    expect(result.twitterMeta).toHaveLength(0)
    expect(result.videosAndStreams).toHaveLength(0)
    expect(result.images).toHaveLength(0)
  })

  it('extracts <picture><source> srcset and strict inline global state assignments', () => {
    document.head.innerHTML = `
      <title>Picture & Inline State</title>
      <script>window.__APOLLO_STATE__ = {"ROOT_QUERY":{"__typename":"Query","video":"https://cdn.example.com/apollo.mp4"}};</script>
    `
    document.body.innerHTML = `
      <picture>
        <source srcset="/pic-600.avif 600w, /pic-1400.avif 1400w" type="image/avif" />
        <img src="/pic-fallback.jpg" alt="Hero Picture" />
      </picture>
    `

    const result = inspectDocument(document, 'https://media.example.com/post')

    expect(result.embeddedJson).toHaveLength(1)
    expect(result.embeddedJson[0].label).toBe('window.__APOLLO_STATE__')
    expect(result.videosAndStreams.map((v) => v.url)).toContain(
      'https://cdn.example.com/apollo.mp4',
    )
    expect(result.images.map((i) => i.url)).toContain(
      'https://media.example.com/pic-1400.avif',
    )
  })
})
