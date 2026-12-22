import { useState } from 'react'
import {
  Activity,
  Copy,
  Download,
  ExternalLink,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react'
import { downloadMediaUrl } from '../services/chromeInspector'
import type { MediaItem, MediaKind } from '../types/inspector'
import {
  buildYtDlpCommand,
  formatBytes,
  isSafeExternalUrl,
} from '../utils/url'

interface NetworkMediaViewProps {
  items: MediaItem[]
  pageUrl: string
  hasNetworkPermission: boolean
  onRequestPermission: () => void
  searchQuery: string
  onClear: () => void
  onCopy: (text: string, label: string) => void
}

export function NetworkMediaView({
  items,
  pageUrl,
  hasNetworkPermission,
  onRequestPermission,
  searchQuery,
  onClear,
  onCopy,
}: NetworkMediaViewProps) {
  const [kindFilter, setKindFilter] = useState<'all' | MediaKind>('all')
  const q = searchQuery.toLowerCase().trim()

  const filtered = items.filter((item) => {
    if (kindFilter !== 'all' && item.kind !== kindFilter) return false
    if (!q) return true
    return (
      item.url.toLowerCase().includes(q) ||
      (item.mimeType?.toLowerCase().includes(q) ?? false) ||
      (item.format?.toLowerCase().includes(q) ?? false)
    )
  })

  let hostname = 'this site'
  try {
    hostname = new URL(pageUrl).hostname
  } catch {
    // Keep fallback
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-slate-50">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-1.5 text-xs">
          {(['all', 'stream', 'video', 'image'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKindFilter(k)}
              className={`px-2.5 py-1 rounded-md font-medium capitalize transition-colors ${
                kindFilter === k
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {k}
            </button>
          ))}
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-rose-600 px-2 py-1 rounded hover:bg-slate-100"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      {!hasNetworkPermission && (
        <div className="mx-4 mt-3 p-3 rounded-lg border border-blue-200 bg-blue-50 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Passive network capture is disabled for {hostname}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Grant optional host permission for {hostname} to capture live
                media requests via <code className="text-slate-800">webRequest</code>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestPermission}
            className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shrink-0"
          >
            Authorize Site
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-500 text-center">
            <Activity className="w-10 h-10 text-slate-300 mb-3" />
            <p className="text-sm font-medium text-slate-700">
              No dynamic media requests captured
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Play a video, scroll lazy-loaded galleries, or trigger network
              media loads on the page, then click Refresh.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 shadow-2xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span
                      className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                        item.kind === 'stream'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : item.kind === 'video'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {item.format || item.kind}
                    </span>
                    <span className="text-[10px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                      {item.source}
                    </span>
                    {item.mimeType && (
                      <span className="text-[10px] text-slate-500 font-mono">
                        {item.mimeType}
                      </span>
                    )}
                    {item.sizeBytes !== undefined && (
                      <span className="text-[10px] text-slate-500">
                        {formatBytes(item.sizeBytes)}
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-slate-800 truncate">
                    {item.url}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {(item.kind === 'video' || item.kind === 'stream') && (
                    <button
                      type="button"
                      onClick={() =>
                        onCopy(
                          buildYtDlpCommand(item.url, pageUrl),
                          'yt-dlp command',
                        )
                      }
                      className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-slate-700 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 rounded border border-slate-200"
                      title="Copy yt-dlp command"
                    >
                      <Terminal className="w-3 h-3" />
                      yt-dlp
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onCopy(item.url, 'Media URL')}
                    className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100"
                    title="Copy URL"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {isSafeExternalUrl(item.url) && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100"
                      title="Open URL"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void downloadMediaUrl(item.url)}
                    className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100"
                    title="Download"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
