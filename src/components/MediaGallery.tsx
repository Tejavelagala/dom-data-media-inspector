import { useState } from 'react'
import {
  Copy,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  ImageOff,
  Sparkles,
  Terminal,
} from 'lucide-react'
import { downloadMediaUrl } from '../services/chromeInspector'
import type { MediaItem } from '../types/inspector'
import { buildYtDlpCommand, isSafeExternalUrl } from '../utils/url'

interface MediaGalleryProps {
  videosAndStreams: MediaItem[]
  images: MediaItem[]
  pageUrl: string
  searchQuery: string
  onCopy: (text: string, label: string) => void
}

const MAX_GALLERY_IMAGES = 90

export function MediaGallery({
  videosAndStreams,
  images,
  pageUrl,
  searchQuery,
  onCopy,
}: MediaGalleryProps) {
  const [subFilter, setSubFilter] = useState<'all' | 'videos' | 'highres'>('all')
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set())
  const q = searchQuery.toLowerCase().trim()

  const handleImageError = (url: string) => {
    setFailedUrls((prev) => {
      if (prev.has(url)) return prev
      const next = new Set(prev)
      next.add(url)
      return next
    })
  }

  const matchesQuery = (item: MediaItem) =>
    !q ||
    item.url.toLowerCase().includes(q) ||
    (item.format?.toLowerCase().includes(q) ?? false) ||
    (item.alt?.toLowerCase().includes(q) ?? false)

  const filteredVideos = videosAndStreams.filter(matchesQuery)
  const filteredImages = images
    .filter((img) => (subFilter === 'highres' ? Boolean(img.isHighRes) : true))
    .filter(matchesQuery)
  const displayedImages = filteredImages.slice(0, MAX_GALLERY_IMAGES)

  const showVideos = subFilter !== 'highres' && filteredVideos.length > 0
  const showImages = subFilter !== 'videos' && filteredImages.length > 0

  return (
    <div className="flex flex-col h-full min-h-0 bg-slate-50">
      {/* Sub-filter bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setSubFilter('all')}
            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
              subFilter === 'all'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All ({videosAndStreams.length + images.length})
          </button>
          <button
            type="button"
            onClick={() => setSubFilter('videos')}
            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
              subFilter === 'videos'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Videos &amp; Streams ({videosAndStreams.length})
          </button>
          <button
            type="button"
            onClick={() => setSubFilter('highres')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
              subFilter === 'highres'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            High-Res Images ({images.filter((i) => i.isHighRes).length})
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {!showVideos && !showImages && (
          <div className="flex flex-col items-center justify-center py-12 text-slate-500 text-center">
            <ImageIcon className="w-10 h-10 text-slate-300 mb-3" />
            <p className="text-sm font-medium text-slate-700">
              No media items match your filter
            </p>
          </div>
        )}

        {showVideos && (
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-amber-600" />
              Videos &amp; Streams ({filteredVideos.length})
            </h3>
            <div className="space-y-2">
              {filteredVideos.map((vid) => (
                <div
                  key={vid.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 shadow-2xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                          vid.kind === 'stream'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {vid.format || vid.kind}
                      </span>
                      <span className="text-[10px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                        {vid.source}
                      </span>
                      {vid.width && vid.height && (
                        <span className="text-[10px] text-slate-500">
                          {vid.width}×{vid.height}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-800 truncate">
                      {vid.url}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onCopy(
                          buildYtDlpCommand(vid.url, pageUrl),
                          'yt-dlp command',
                        )
                      }
                      className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-slate-700 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 rounded border border-slate-200"
                      title="Copy yt-dlp command"
                    >
                      <Terminal className="w-3 h-3" />
                      yt-dlp
                    </button>
                    <button
                      type="button"
                      onClick={() => onCopy(vid.url, 'Video URL')}
                      className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
                      title="Copy URL"
                      aria-label={`Copy video URL ${vid.url}`}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {isSafeExternalUrl(vid.url) && (
                      <a
                        href={vid.url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
                        title="Open in new tab"
                        aria-label={`Open video URL in new tab`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void downloadMediaUrl(vid.url)}
                      className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
                      title="Download"
                      aria-label={`Download video ${vid.url}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {showImages && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                Images ({filteredImages.length})
              </h3>
              {filteredImages.length > MAX_GALLERY_IMAGES && (
                <span className="text-[11px] font-medium text-slate-600">
                  Showing {displayedImages.length} of {filteredImages.length} images
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {displayedImages.map((img) => {
                const isBroken = !img.url || failedUrls.has(img.url)
                return (
                <div
                  key={img.id}
                  className="group rounded-lg border border-slate-200 bg-white overflow-hidden flex flex-col hover:border-slate-300 shadow-2xs"
                >
                  <div className="relative h-28 bg-slate-100 flex items-center justify-center overflow-hidden">
                    {isBroken ? (
                      <div className="flex flex-col items-center justify-center gap-1 text-slate-400 px-2 text-center">
                        <ImageOff className="w-5 h-5" />
                        <span className="text-[10px] font-medium text-slate-500">
                          Preview unavailable
                        </span>
                      </div>
                    ) : (
                      <img
                        src={img.url}
                        alt={img.alt || 'Extracted image'}
                        loading="lazy"
                        onError={() => handleImageError(img.url)}
                        className="max-h-full max-w-full object-contain"
                      />
                    )}
                    {img.isHighRes && (
                      <span className="absolute top-1.5 left-1.5 text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                        HD
                      </span>
                    )}
                    {img.format && (
                      <span className="absolute top-1.5 right-1.5 text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/90 text-slate-800 border border-slate-200">
                        {img.format}
                      </span>
                    )}
                  </div>
                  <div className="p-2 flex items-center justify-between gap-1 border-t border-slate-200 bg-white">
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium text-slate-700 truncate">
                        {img.width && img.height
                          ? `${img.width}×${img.height}`
                          : img.source}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {img.alt || img.url}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onCopy(img.url, 'Image URL')}
                        className="p-1 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
                        title="Copy URL"
                        aria-label={`Copy image URL ${img.alt || img.url}`}
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadMediaUrl(img.url)}
                        className="p-1 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
                        title="Download"
                        aria-label={`Download image ${img.alt || img.url}`}
                      >
                        <Download className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
                )
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
