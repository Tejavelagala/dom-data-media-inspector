import { useState } from 'react'
import { Copy, ExternalLink, ImageOff, Tags } from 'lucide-react'
import type { MetaTagEntry } from '../types/inspector'
import { isSafeExternalUrl } from '../utils/url'

interface MetadataViewProps {
  openGraph: MetaTagEntry[]
  twitterMeta: MetaTagEntry[]
  otherMeta: MetaTagEntry[]
  searchQuery: string
  onCopy: (text: string, label: string) => void
}

function MetaSection({
  title,
  badgeClass,
  items,
  onCopy,
}: {
  title: string
  badgeClass: string
  items: MetaTagEntry[]
  onCopy: (text: string, label: string) => void
}) {
  if (items.length === 0) return null

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            {title}
          </h3>
          <span
            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${badgeClass}`}
          >
            {items.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() =>
            onCopy(
              JSON.stringify(
                Object.fromEntries(items.map((i) => [i.key, i.value])),
                null,
                2,
              ),
              title,
            )
          }
          className="text-[11px] font-medium text-slate-600 hover:text-blue-600 flex items-center gap-1"
        >
          <Copy className="w-3 h-3" />
          Copy group
        </button>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 shadow-2xs">
        {items.map((item) => {
          const isUrl =
            item.value.startsWith('http://') ||
            item.value.startsWith('https://')
          return (
            <div
              key={`${item.key}-${item.value}`}
              className="flex items-start justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50"
            >
              <span className="font-mono text-[11px] font-medium text-blue-700 shrink-0 w-40 truncate">
                {item.key}
              </span>
              <span className="text-slate-800 break-all flex-1">
                {item.value}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {isUrl && isSafeExternalUrl(item.value) && (
                  <a
                    href={item.value}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
                    title="Open URL"
                    aria-label={`Open URL for ${item.key}`}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onCopy(item.value, item.key)}
                  className="p-1 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
                  title="Copy value"
                  aria-label={`Copy ${item.key}`}
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function MetadataView({
  openGraph,
  twitterMeta,
  otherMeta,
  searchQuery,
  onCopy,
}: MetadataViewProps) {
  const q = searchQuery.toLowerCase().trim()
  const filterItems = (list: MetaTagEntry[]) =>
    q
      ? list.filter(
          (item) =>
            item.key.toLowerCase().includes(q) ||
            item.value.toLowerCase().includes(q),
        )
      : list

  const ogFiltered = filterItems(openGraph)
  const twFiltered = filterItems(twitterMeta)
  const otherFiltered = filterItems(otherMeta)

  const ogTitle = openGraph.find((m) => m.key === 'og:title')?.value
  const ogDesc = openGraph.find((m) => m.key === 'og:description')?.value
  const ogImg =
    openGraph.find((m) => m.key === 'og:image:secure_url')?.value ||
    openGraph.find((m) => m.key === 'og:image')?.value
  const [failedOgImg, setFailedOgImg] = useState<string | null>(null)

  if (
    ogFiltered.length === 0 &&
    twFiltered.length === 0 &&
    otherFiltered.length === 0
  ) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-slate-500 py-12 px-6 text-center bg-slate-50">
        <Tags className="w-10 h-10 text-slate-300 mb-3" />
        <p className="text-sm font-medium text-slate-700">
          No matching metadata tags
        </p>
        <p className="text-xs text-slate-500 mt-1">
          {q
            ? 'Try clearing your search filter.'
            : 'No Open Graph, Twitter, or standard SEO meta tags were detected.'}
        </p>
      </div>
    )
  }

  return (
    <div className="p-4 space-y-5 overflow-y-auto h-full bg-slate-50">
      {!q && (ogTitle || ogImg) && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden flex gap-3 p-3 shadow-2xs">
          {ogImg && (
            failedOgImg === ogImg ? (
              <div className="w-28 h-20 rounded-lg bg-slate-100 border border-slate-200 shrink-0 flex flex-col items-center justify-center text-slate-400">
                <ImageOff className="w-4 h-4" />
                <span className="text-[9px] text-slate-500 mt-0.5">Unavailable</span>
              </div>
            ) : (
              <img
                src={ogImg}
                alt="Open Graph preview"
                onError={() => setFailedOgImg(ogImg)}
                className="w-28 h-20 object-cover rounded-lg bg-slate-100 border border-slate-200 shrink-0"
              />
            )
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase tracking-wider text-blue-600 font-semibold">
              Social Share Preview
            </div>
            {ogTitle && (
              <div className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                {ogTitle}
              </div>
            )}
            {ogDesc && (
              <div className="text-xs text-slate-600 line-clamp-2 mt-1">
                {ogDesc}
              </div>
            )}
          </div>
        </div>
      )}

      <MetaSection
        title="Open Graph"
        badgeClass="bg-blue-50 text-blue-700 border-blue-200"
        items={ogFiltered}
        onCopy={onCopy}
      />
      <MetaSection
        title="Twitter Card"
        badgeClass="bg-sky-50 text-sky-700 border-sky-200"
        items={twFiltered}
        onCopy={onCopy}
      />
      <MetaSection
        title="Standard & SEO"
        badgeClass="bg-slate-100 text-slate-700 border-slate-300"
        items={otherFiltered}
        onCopy={onCopy}
      />
    </div>
  )
}
