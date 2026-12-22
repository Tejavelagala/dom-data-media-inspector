import type { MediaKind } from '../types/inspector'

const STREAM_EXTENSIONS = new Set(['m3u8', 'mpd', 'ism', 'isml'])
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'ogg', 'ogv', 'mov', 'm4v', 'flv', 'ts', 'm4s'])
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'svg', 'bmp', 'ico', 'tiff'])

export function resolveUrl(raw: string | null | undefined, baseUrl: string): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (
    !trimmed ||
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:') ||
    trimmed === 'about:blank'
  ) {
    return null
  }
  if (trimmed.startsWith('data:')) {
    // Allow data:image/* only if reasonably sized, skip tiny 1x1 tracking pixels
    if (trimmed.startsWith('data:image/') && trimmed.length > 128 && trimmed.length < 200_000) {
      return trimmed
    }
    return null
  }
  try {
    const parsed = new URL(trimmed, baseUrl)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'blob:') {
      return parsed.href
    }
    return null
  } catch {
    return null
  }
}

export function inferFormatFromUrl(url: string, mimeType?: string): string | undefined {
  if (mimeType) {
    const lowerMime = mimeType.toLowerCase().split(';')[0].trim()
    if (lowerMime === 'application/vnd.apple.mpegurl' || lowerMime === 'application/x-mpegurl') {
      return 'm3u8'
    }
    if (lowerMime === 'application/dash+xml') {
      return 'mpd'
    }
    if (lowerMime.startsWith('video/')) {
      return lowerMime.slice('video/'.length)
    }
    if (lowerMime.startsWith('image/')) {
      const sub = lowerMime.slice('image/'.length)
      return sub === 'svg+xml' ? 'svg' : sub
    }
  }

  try {
    const pathname = new URL(url).pathname.toLowerCase()
    const match = pathname.match(/\.([a-z0-9]{2,5})$/)
    if (match) {
      const ext = match[1]
      if (STREAM_EXTENSIONS.has(ext) || VIDEO_EXTENSIONS.has(ext) || IMAGE_EXTENSIONS.has(ext)) {
        return ext
      }
    }
  } catch {
    // Ignore invalid URLs
  }
  return undefined
}

export function classifyMediaKind(url: string, mimeType?: string): MediaKind | null {
  const format = inferFormatFromUrl(url, mimeType)
  if (format) {
    if (STREAM_EXTENSIONS.has(format)) return 'stream'
    if (VIDEO_EXTENSIONS.has(format)) return 'video'
    if (IMAGE_EXTENSIONS.has(format)) return 'image'
  }
  if (mimeType) {
    const lower = mimeType.toLowerCase()
    if (lower.includes('mpegurl') || lower.includes('dash+xml')) return 'stream'
    if (lower.startsWith('video/')) return 'video'
    if (lower.startsWith('image/')) return 'image'
  }
  return null
}

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || bytes < 0 || Number.isNaN(bytes)) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function parseSrcset(srcset: string, baseUrl: string): Array<{ url: string; score: number }> {
  const results: Array<{ url: string; score: number }> = []
  const candidates = srcset.split(',')
  for (const candidate of candidates) {
    const parts = candidate.trim().split(/\s+/)
    if (!parts[0]) continue
    const resolved = resolveUrl(parts[0], baseUrl)
    if (!resolved) continue
    let score = 0
    const descriptor = parts[1]
    if (descriptor) {
      if (descriptor.endsWith('w')) {
        score = parseInt(descriptor.slice(0, -1), 10) || 0
      } else if (descriptor.endsWith('x')) {
        score = Math.round((parseFloat(descriptor.slice(0, -1)) || 1) * 1000)
      }
    }
    results.push({ url: resolved, score })
  }
  results.sort((a, b) => b.score - a.score)
  return results
}

export function buildYtDlpCommand(url: string, referer?: string): string {
  const safeUrl = url.replace(/"/g, '\\"')
  if (referer) {
    const safeReferer = referer.replace(/"/g, '\\"')
    return `yt-dlp --referer "${safeReferer}" "${safeUrl}"`
  }
  return `yt-dlp "${safeUrl}"`
}

export function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}
