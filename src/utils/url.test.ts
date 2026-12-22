import { describe, expect, it } from 'vitest'
import {
  buildYtDlpCommand,
  classifyMediaKind,
  formatBytes,
  inferFormatFromUrl,
  isSafeExternalUrl,
  parseSrcset,
  resolveUrl,
} from './url'

describe('url utilities', () => {
  it('resolves relative, protocol-relative, and rejects unsafe URLs', () => {
    expect(resolveUrl('/assets/hero.png', 'https://example.com/blog/post')).toBe(
      'https://example.com/assets/hero.png',
    )
    expect(resolveUrl('//cdn.example.com/video.mp4', 'https://example.com')).toBe(
      'https://cdn.example.com/video.mp4',
    )
    expect(resolveUrl('javascript:void(0)', 'https://example.com')).toBeNull()
    expect(resolveUrl('mailto:user@example.com', 'https://example.com')).toBeNull()
    expect(resolveUrl('data:image/png;base64,tiny', 'https://example.com')).toBeNull()
  })

  it('classifies MP4, WebM, M3U8, MPD, JPG, PNG, WebP, and AVIF accurately', () => {
    expect(classifyMediaKind('https://cdn.example.com/clip.mp4')).toBe('video')
    expect(classifyMediaKind('https://cdn.example.com/clip.webm')).toBe('video')
    expect(classifyMediaKind('https://cdn.example.com/live/index.m3u8?token=abc')).toBe('stream')
    expect(classifyMediaKind('https://cdn.example.com/dash/manifest.mpd')).toBe('stream')
    expect(classifyMediaKind('https://cdn.example.com/photo.jpg')).toBe('image')
    expect(classifyMediaKind('https://cdn.example.com/photo.png')).toBe('image')
    expect(classifyMediaKind('https://cdn.example.com/photo.webp')).toBe('image')
    expect(classifyMediaKind('https://cdn.example.com/photo.avif')).toBe('image')

    expect(inferFormatFromUrl('https://cdn.example.com/stream', 'application/dash+xml')).toBe('mpd')
    expect(
      classifyMediaKind('https://cdn.example.com/stream', 'application/vnd.apple.mpegurl'),
    ).toBe('stream')
  })

  it('parses srcset and ranks highest resolution first', () => {
    const parsed = parseSrcset(
      '/img-400.jpg 400w, /img-1600.jpg 1600w, /img-800.jpg 800w',
      'https://example.com',
    )
    expect(parsed[0].url).toBe('https://example.com/img-1600.jpg')
    expect(parsed[0].score).toBe(1600)
  })

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.00 MB')
    expect(formatBytes(undefined)).toBe('—')
  })

  it('generates yt-dlp commands with optional referer', () => {
    expect(buildYtDlpCommand('https://cdn.example.com/master.m3u8')).toBe(
      'yt-dlp "https://cdn.example.com/master.m3u8"',
    )
    expect(
      buildYtDlpCommand(
        'https://cdn.example.com/master.m3u8',
        'https://example.com/watch',
      ),
    ).toBe(
      'yt-dlp --referer "https://example.com/watch" "https://cdn.example.com/master.m3u8"',
    )
  })

  it('validates safe external http/https URLs', () => {
    expect(isSafeExternalUrl('https://example.com/video.mp4')).toBe(true)
    expect(isSafeExternalUrl('http://localhost:3000/img.png')).toBe(true)
    expect(isSafeExternalUrl('blob:https://example.com/123')).toBe(false)
    expect(isSafeExternalUrl('data:image/svg+xml,<svg></svg>')).toBe(false)
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false)
  })
})
