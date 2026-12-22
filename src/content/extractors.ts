import type {
  InspectionResult,
  MediaItem,
  MetaTagEntry,
  StructuredJsonEntry,
} from '../types/inspector'
import {
  classifyMediaKind,
  inferFormatFromUrl,
  parseSrcset,
  resolveUrl,
} from '../utils/url'

const INLINE_STATE_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'window.__NEXT_DATA__', regex: /window\.__NEXT_DATA__\s*=\s*/ },
  { name: 'window.__NUXT__', regex: /window\.__NUXT__\s*=\s*/ },
  { name: 'window.__INITIAL_STATE__', regex: /window\.__INITIAL_STATE__\s*=\s*/ },
  { name: 'window.__PRELOADED_STATE__', regex: /window\.__PRELOADED_STATE__\s*=\s*/ },
  { name: 'window.__APOLLO_STATE__', regex: /window\.__APOLLO_STATE__\s*=\s*/ },
  { name: 'window.__remixContext', regex: /window\.__remixContext\s*=\s*/ },
]

function extractBalancedJson(text: string, startIndex: number): string | null {
  const openChar = text[startIndex]
  if (openChar !== '{' && openChar !== '[') return null
  const closeChar = openChar === '{' ? '}' : ']'

  let depth = 0
  let inString = false
  let escaped = false
  const limit = Math.min(text.length, startIndex + 500_000)

  for (let i = startIndex; i < limit; i++) {
    const ch = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }

    if (ch === '"') {
      inString = true
    } else if (ch === openChar) {
      depth++
    } else if (ch === closeChar) {
      depth--
      if (depth === 0) {
        return text.slice(startIndex, i + 1)
      }
    }
  }
  return null
}

function getSchemaType(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined
  if (Array.isArray(data)) {
    const types = data
      .map((item) => getSchemaType(item))
      .filter((t): t is string => Boolean(t))
    return types.length > 0 ? Array.from(new Set(types)).join(', ') : undefined
  }
  const record = data as Record<string, unknown>
  if (typeof record['@type'] === 'string') return record['@type']
  if (Array.isArray(record['@type'])) {
    return record['@type'].filter((v): v is string => typeof v === 'string').join(', ')
  }
  if (Array.isArray(record['@graph'])) {
    return getSchemaType(record['@graph'])
  }
  return undefined
}

export function extractStructuredJson(doc: Document): {
  nextData: StructuredJsonEntry | null
  jsonLd: StructuredJsonEntry[]
  embeddedJson: StructuredJsonEntry[]
} {
  let nextData: StructuredJsonEntry | null = null
  const jsonLd: StructuredJsonEntry[] = []
  const embeddedJson: StructuredJsonEntry[] = []

  const scripts = Array.from(doc.querySelectorAll('script'))
  let jsonIndex = 0

  for (const script of scripts) {
    const id = script.id?.trim() || undefined
    const type = (script.getAttribute('type') || '').toLowerCase().trim()
    const raw = script.textContent?.trim()
    if (!raw) continue

    if (id === '__NEXT_DATA__') {
      try {
        const parsed = JSON.parse(raw)
        nextData = {
          id: 'next-data',
          source: 'next-data',
          label: '__NEXT_DATA__',
          scriptId: id,
          mimeType: type || 'application/json',
          data: parsed,
          rawSize: raw.length,
        }
      } catch {
        // Ignore malformed __NEXT_DATA__
      }
      continue
    }

    if (type === 'application/ld+json') {
      try {
        const parsed = JSON.parse(raw)
        const schemaType = getSchemaType(parsed)
        jsonLd.push({
          id: `jsonld-${++jsonIndex}`,
          source: 'json-ld',
          label: schemaType ? `JSON-LD (${schemaType})` : 'JSON-LD',
          scriptId: id,
          mimeType: type,
          schemaType,
          data: parsed,
          rawSize: raw.length,
        })
      } catch {
        // Ignore malformed JSON-LD
      }
      continue
    }

    const isJsonScript =
      type === 'application/json' ||
      type === 'text/json' ||
      type.endsWith('+json') ||
      id === '__NUXT_DATA__'

    if (isJsonScript) {
      try {
        const parsed = JSON.parse(raw)
        embeddedJson.push({
          id: `embedded-${++jsonIndex}`,
          source: id === '__NUXT_DATA__' ? 'nuxt-data' : 'embedded-json',
          label: id ? `script#${id}` : `Embedded JSON #${jsonIndex}`,
          scriptId: id,
          mimeType: type || 'application/json',
          data: parsed,
          rawSize: raw.length,
        })
      } catch {
        // Ignore non-JSON script payloads
      }
      continue
    }

    // Scan inline JS scripts for known global state assignments (bounded for performance)
    if (!script.src && (!type || type === 'text/javascript' || type === 'application/javascript') && raw.length < 750_000) {
      for (const pattern of INLINE_STATE_PATTERNS) {
        const match = pattern.regex.exec(raw)
        if (!match) continue
        const jsonStart = match.index + match[0].length
        const candidate = extractBalancedJson(raw, jsonStart)
        if (!candidate) continue
        try {
          const parsed = JSON.parse(candidate)
          if (pattern.name === 'window.__NEXT_DATA__' && !nextData) {
            nextData = {
              id: 'next-data-inline',
              source: 'next-data',
              label: '__NEXT_DATA__ (inline)',
              data: parsed,
              rawSize: candidate.length,
            }
          } else {
            embeddedJson.push({
              id: `inline-${++jsonIndex}`,
              source: 'inline-state',
              label: pattern.name,
              data: parsed,
              rawSize: candidate.length,
            })
          }
        } catch {
          // Ignore JS object literals that aren't strict JSON
        }
      }
    }
  }

  return { nextData, jsonLd, embeddedJson }
}

export function extractMetaTags(doc: Document, baseUrl: string): {
  openGraph: MetaTagEntry[]
  twitterMeta: MetaTagEntry[]
  otherMeta: MetaTagEntry[]
} {
  const openGraph: MetaTagEntry[] = []
  const twitterMeta: MetaTagEntry[] = []
  const otherMeta: MetaTagEntry[] = []
  const seen = new Set<string>()

  const metas = Array.from(doc.querySelectorAll('meta'))
  for (const meta of metas) {
    const property = meta.getAttribute('property')?.trim()
    const name = meta.getAttribute('name')?.trim()
    const content = meta.getAttribute('content')?.trim()
    const key = property || name
    if (!key || !content) continue

    const lowerKey = key.toLowerCase()
    const dedupKey = `${lowerKey}::${content}`
    if (seen.has(dedupKey)) continue
    seen.add(dedupKey)

    if (lowerKey.startsWith('og:') || lowerKey.startsWith('article:') || lowerKey.startsWith('music:') || lowerKey.startsWith('video:')) {
      openGraph.push({ group: 'open-graph', key, value: content })
    } else if (lowerKey.startsWith('twitter:')) {
      twitterMeta.push({ group: 'twitter', key, value: content })
    } else if (
      lowerKey === 'description' ||
      lowerKey === 'keywords' ||
      lowerKey === 'author' ||
      lowerKey === 'robots' ||
      lowerKey === 'theme-color' ||
      lowerKey === 'application-name' ||
      lowerKey === 'generator'
    ) {
      otherMeta.push({ group: 'standard', key, value: content })
    }
  }

  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href')?.trim()
  if (canonical) {
    const resolved = resolveUrl(canonical, baseUrl) || canonical
    otherMeta.unshift({ group: 'standard', key: 'canonical', value: resolved })
  }

  return { openGraph, twitterMeta, otherMeta }
}

function scanJsonForMediaUrls(
  value: unknown,
  baseUrl: string,
  out: Array<{ url: string; kind: 'video' | 'stream' | 'image' }>,
  depth = 0,
  visited = new Set<unknown>(),
): void {
  if (depth > 8 || out.length >= 120 || value === null || value === undefined) return
  if (typeof value === 'string') {
    if (value.length > 8 && value.length < 2048 && (value.startsWith('http') || value.startsWith('//') || value.startsWith('/'))) {
      const resolved = resolveUrl(value, baseUrl)
      if (resolved) {
        const kind = classifyMediaKind(resolved)
        if (kind) {
          out.push({ url: resolved, kind })
        }
      }
    }
    return
  }
  if (typeof value !== 'object') return
  if (visited.has(value)) return
  visited.add(value)

  if (Array.isArray(value)) {
    for (let i = 0; i < Math.min(value.length, 60); i++) {
      scanJsonForMediaUrls(value[i], baseUrl, out, depth + 1, visited)
    }
    return
  }

  const entries = Object.entries(value as Record<string, unknown>)
  for (let i = 0; i < Math.min(entries.length, 80); i++) {
    scanJsonForMediaUrls(entries[i][1], baseUrl, out, depth + 1, visited)
  }
}

export function extractMedia(
  doc: Document,
  baseUrl: string,
  openGraph: MetaTagEntry[],
  twitterMeta: MetaTagEntry[],
  structuredEntries: StructuredJsonEntry[],
  perfEntries: Array<{ name: string; initiatorType?: string; transferSize?: number; responseEnd?: number }> = [],
): {
  videosAndStreams: MediaItem[]
  images: MediaItem[]
  dynamicMedia: MediaItem[]
} {
  const videoMap = new Map<string, MediaItem>()
  const imageMap = new Map<string, MediaItem>()
  const dynamicMap = new Map<string, MediaItem>()
  let idx = 0

  const addVideo = (item: Omit<MediaItem, 'id'>) => {
    const existing = videoMap.get(item.url)
    if (!existing) {
      videoMap.set(item.url, { id: `vid-${++idx}`, ...item })
    } else if (!existing.poster && item.poster) {
      existing.poster = item.poster
    }
  }

  const addImage = (item: Omit<MediaItem, 'id'>) => {
    const existing = imageMap.get(item.url)
    if (!existing) {
      imageMap.set(item.url, { id: `img-${++idx}`, ...item })
    } else {
      if ((item.width ?? 0) > (existing.width ?? 0)) existing.width = item.width
      if ((item.height ?? 0) > (existing.height ?? 0)) existing.height = item.height
      if (item.isHighRes) existing.isHighRes = true
      if (!existing.alt && item.alt) existing.alt = item.alt
    }
  }

  // 1. <video> and <source> elements
  const videos = Array.from(doc.querySelectorAll('video'))
  for (const video of videos) {
    const poster = resolveUrl(video.getAttribute('poster'), baseUrl) ?? undefined
    if (poster) {
      addImage({
        kind: 'image',
        url: poster,
        source: 'dom',
        format: inferFormatFromUrl(poster),
        isHighRes: true,
        alt: 'Video poster',
      })
    }

    const directSrc = resolveUrl(video.currentSrc || video.getAttribute('src'), baseUrl)
    if (directSrc) {
      const kind = classifyMediaKind(directSrc) === 'stream' ? 'stream' : 'video'
      addVideo({
        kind,
        url: directSrc,
        source: 'dom',
        format: inferFormatFromUrl(directSrc),
        width: video.videoWidth || undefined,
        height: video.videoHeight || undefined,
        poster,
      })
    }

    const sources = Array.from(video.querySelectorAll('source'))
    for (const srcEl of sources) {
      const srcUrl = resolveUrl(srcEl.getAttribute('src'), baseUrl)
      if (!srcUrl) continue
      const mimeType = srcEl.getAttribute('type') || undefined
      const kind = classifyMediaKind(srcUrl, mimeType) === 'stream' ? 'stream' : 'video'
      addVideo({
        kind,
        url: srcUrl,
        source: 'dom',
        format: inferFormatFromUrl(srcUrl, mimeType),
        mimeType,
        width: video.videoWidth || undefined,
        height: video.videoHeight || undefined,
        poster,
      })
    }
  }

  // 2. <img> and <picture><source> elements
  const images = Array.from(doc.querySelectorAll('img'))
  for (const img of images) {
    const width = img.naturalWidth || parseInt(img.getAttribute('width') || '0', 10) || undefined
    const height = img.naturalHeight || parseInt(img.getAttribute('height') || '0', 10) || undefined
    const alt = img.getAttribute('alt')?.trim() || undefined

    const srcsetAttr = img.getAttribute('srcset') || img.getAttribute('data-srcset')
    if (srcsetAttr) {
      const candidates = parseSrcset(srcsetAttr, baseUrl)
      if (candidates.length > 0) {
        const best = candidates[0]
        addImage({
          kind: 'image',
          url: best.url,
          source: 'srcset',
          format: inferFormatFromUrl(best.url),
          width: width ?? (best.score >= 300 ? best.score : undefined),
          height,
          alt,
          isHighRes: (width ?? 0) >= 800 || (height ?? 0) >= 800 || best.score >= 800,
        })
      }
    }

    const rawSrc =
      img.currentSrc ||
      img.getAttribute('src') ||
      img.getAttribute('data-src') ||
      img.getAttribute('data-original') ||
      img.getAttribute('data-lazy-src')

    const resolved = resolveUrl(rawSrc, baseUrl)
    if (resolved) {
      addImage({
        kind: 'image',
        url: resolved,
        source: 'dom',
        format: inferFormatFromUrl(resolved),
        width,
        height,
        alt,
        isHighRes: (width ?? 0) >= 800 || (height ?? 0) >= 800,
      })
    }
  }

  const pictureSources = Array.from(doc.querySelectorAll('picture source'))
  for (const source of pictureSources) {
    const srcset = source.getAttribute('srcset')
    if (!srcset) continue
    const candidates = parseSrcset(srcset, baseUrl)
    if (candidates.length > 0) {
      const best = candidates[0]
      const mimeType = source.getAttribute('type') || undefined
      addImage({
        kind: 'image',
        url: best.url,
        source: 'srcset',
        format: inferFormatFromUrl(best.url, mimeType),
        mimeType,
        width: best.score >= 300 ? best.score : undefined,
        isHighRes: best.score >= 800,
      })
    }
  }

  // 3. Inline CSS background-image URLs
  const styledEls = Array.from(doc.querySelectorAll('[style*="background"]'))
  for (const el of styledEls.slice(0, 150)) {
    const style = el.getAttribute('style') || ''
    const matches = style.matchAll(/url\((['"]?)(.*?)\1\)/gi)
    for (const m of matches) {
      const resolved = resolveUrl(m[2], baseUrl)
      if (!resolved) continue
      const kind = classifyMediaKind(resolved)
      if (kind === 'image' || !kind) {
        addImage({
          kind: 'image',
          url: resolved,
          source: 'css',
          format: inferFormatFromUrl(resolved),
        })
      }
    }
  }

  // 4. Open Graph & Twitter media tags
  for (const meta of [...openGraph, ...twitterMeta]) {
    const k = meta.key.toLowerCase()
    if (k === 'og:image' || k === 'og:image:url' || k === 'og:image:secure_url' || k === 'twitter:image' || k === 'twitter:image:src') {
      const resolved = resolveUrl(meta.value, baseUrl)
      if (resolved) {
        addImage({
          kind: 'image',
          url: resolved,
          source: 'meta',
          format: inferFormatFromUrl(resolved),
          isHighRes: true,
          alt: meta.key,
        })
      }
    } else if (k === 'og:video' || k === 'og:video:url' || k === 'og:video:secure_url' || k === 'twitter:player:stream') {
      const resolved = resolveUrl(meta.value, baseUrl)
      if (resolved) {
        const kind = classifyMediaKind(resolved) === 'stream' ? 'stream' : 'video'
        addVideo({
          kind,
          url: resolved,
          source: 'meta',
          format: inferFormatFromUrl(resolved),
        })
      }
    }
  }

  // 5. Media URLs embedded in structured JSON (__NEXT_DATA__, JSON-LD, etc.)
  const jsonMedia: Array<{ url: string; kind: 'video' | 'stream' | 'image' }> = []
  for (const entry of structuredEntries) {
    scanJsonForMediaUrls(entry.data, baseUrl, jsonMedia)
  }
  for (const item of jsonMedia) {
    if (item.kind === 'image') {
      addImage({
        kind: 'image',
        url: item.url,
        source: 'structured-data',
        format: inferFormatFromUrl(item.url),
      })
    } else {
      addVideo({
        kind: item.kind,
        url: item.url,
        source: 'structured-data',
        format: inferFormatFromUrl(item.url),
      })
    }
  }

  // 6. Performance resource timing entries (dynamic media requests observed by the page)
  for (const entry of perfEntries) {
    const resolved = resolveUrl(entry.name, baseUrl)
    if (!resolved) continue
    const kind = classifyMediaKind(resolved)
    if (!kind) continue
    if (!dynamicMap.has(resolved)) {
      dynamicMap.set(resolved, {
        id: `perf-${++idx}`,
        kind,
        url: resolved,
        source: 'performance',
        format: inferFormatFromUrl(resolved),
        sizeBytes: entry.transferSize && entry.transferSize > 0 ? entry.transferSize : undefined,
      })
    }
  }

  // Sort images so high-res and largest dimensions appear first
  const sortedImages = Array.from(imageMap.values()).sort((a, b) => {
    const scoreA = (a.isHighRes ? 10_000_000 : 0) + (a.width ?? 0) * (a.height ?? 1)
    const scoreB = (b.isHighRes ? 10_000_000 : 0) + (b.width ?? 0) * (b.height ?? 1)
    return scoreB - scoreA
  })

  return {
    videosAndStreams: Array.from(videoMap.values()),
    images: sortedImages,
    dynamicMedia: Array.from(dynamicMap.values()),
  }
}

export function inspectDocument(
  doc: Document,
  baseUrl: string,
  perfEntries: Array<{ name: string; initiatorType?: string; transferSize?: number; responseEnd?: number }> = [],
): InspectionResult {
  const { nextData, jsonLd, embeddedJson } = extractStructuredJson(doc)
  const { openGraph, twitterMeta, otherMeta } = extractMetaTags(doc, baseUrl)

  const structuredEntries: StructuredJsonEntry[] = [
    ...(nextData ? [nextData] : []),
    ...jsonLd,
    ...embeddedJson,
  ]

  const { videosAndStreams, images, dynamicMedia } = extractMedia(
    doc,
    baseUrl,
    openGraph,
    twitterMeta,
    structuredEntries,
    perfEntries,
  )

  const frameworkHints: string[] = []
  if (nextData) frameworkHints.push('Next.js')
  if (embeddedJson.some((e) => e.source === 'nuxt-data')) frameworkHints.push('Nuxt')
  if (jsonLd.length > 0) frameworkHints.push('JSON-LD')
  if (openGraph.length > 0) frameworkHints.push('Open Graph')
  if (twitterMeta.length > 0) frameworkHints.push('Twitter Card')

  const faviconHref =
    doc.querySelector('link[rel="icon"]')?.getAttribute('href') ||
    doc.querySelector('link[rel="shortcut icon"]')?.getAttribute('href') ||
    '/favicon.ico'

  return {
    page: {
      url: baseUrl,
      title: doc.title || baseUrl,
      favicon: resolveUrl(faviconHref, baseUrl) ?? undefined,
      inspectedAt: Date.now(),
      frameworkHints,
    },
    nextData,
    jsonLd,
    embeddedJson,
    openGraph,
    twitterMeta,
    otherMeta,
    videosAndStreams,
    images,
    dynamicMedia,
  }
}
