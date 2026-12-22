import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  AlertCircle,
  Check,
  Code2,
  Download,
  FileJson,
  Film,
  Globe,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  Search,
  Tags,
  Trash2,
} from 'lucide-react'
import { JsonTreeViewer } from './components/JsonTreeViewer'
import { MediaGallery } from './components/MediaGallery'
import { MetadataView } from './components/MetadataView'
import { NetworkMediaView } from './components/NetworkMediaView'
import {
  clearAllTabData,
  clearDynamicMedia,
  exportAsJsonFile,
  inspectActiveTab,
} from './services/chromeInspector'
import {
  hasOriginPermission,
  requestOriginPermission,
} from './services/permissions'
import type { InspectionResult, TabKey } from './types/inspector'

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tabId, setTabId] = useState<number | null>(null)
  const [data, setData] = useState<InspectionResult | null>(null)
  const [hasNetworkPermission, setHasNetworkPermission] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    setToast(message)
    toastTimerRef.current = setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 2000)
  }, [])

  const handleCopy = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text)
        showToast(`Copied ${label}`)
      } catch {
        showToast('Clipboard copy failed')
      }
    },
    [showToast],
  )

  const runInspection = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await inspectActiveTab()
      setTabId(res.tabId)
      setData(res.result)
      const permitted = await hasOriginPermission(res.result.page.url)
      setHasNetworkPermission(permitted)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to inspect active tab.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    inspectActiveTab()
      .then(async (res) => {
        if (!active) return
        setTabId(res.tabId)
        setData(res.result)
        const permitted = await hasOriginPermission(res.result.page.url)
        if (active) setHasNetworkPermission(permitted)
      })
      .catch((err) => {
        if (!active) return
        setError(
          err instanceof Error ? err.message : 'Unable to inspect active tab.',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleRequestNetworkPermission = useCallback(async () => {
    if (!data) return
    const granted = await requestOriginPermission(data.page.url)
    setHasNetworkPermission(granted)
    if (granted) {
      showToast('Live network capture enabled for this site')
    } else {
      showToast('Site permission was not granted')
    }
  }, [data, showToast])

  const handleClearNetwork = useCallback(async () => {
    if (tabId === null) return
    try {
      await clearDynamicMedia(tabId)
      setData((prev) => (prev ? { ...prev, dynamicMedia: [] } : prev))
      showToast('Cleared captured network media')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to clear network media',
      )
    }
  }, [tabId, showToast])

  const handleClearAllData = useCallback(async () => {
    try {
      if (tabId !== null) {
        await clearAllTabData(tabId)
      }
      setData(null)
      setSearchQuery('')
      showToast('Cleared inspection data')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to clear inspection data',
      )
    }
  }, [tabId, showToast])

  const jsonCount = data
    ? (data.nextData ? 1 : 0) + data.jsonLd.length + data.embeddedJson.length
    : 0
  const metaCount = data
    ? data.openGraph.length + data.twitterMeta.length + data.otherMeta.length
    : 0
  const mediaCount = data
    ? data.videosAndStreams.length + data.images.length
    : 0
  const dynamicCount = data ? data.dynamicMedia.length : 0

  const tabs: Array<{
    key: TabKey
    label: string
    count?: number
    icon: React.ReactNode
  }> = [
    { key: 'overview', label: 'Overview', icon: <Layers className="w-3.5 h-3.5" /> },
    {
      key: 'json',
      label: 'JSON & Data',
      count: jsonCount,
      icon: <FileJson className="w-3.5 h-3.5" />,
    },
    {
      key: 'metadata',
      label: 'Metadata',
      count: metaCount,
      icon: <Tags className="w-3.5 h-3.5" />,
    },
    {
      key: 'media',
      label: 'Media',
      count: mediaCount,
      icon: <ImageIcon className="w-3.5 h-3.5" />,
    },
    {
      key: 'network',
      label: 'Dynamic',
      count: dynamicCount,
      icon: <Activity className="w-3.5 h-3.5" />,
    },
  ]

  let hostname = ''
  if (data?.page.url) {
    try {
      hostname = new URL(data.page.url).hostname
    } catch {
      hostname = data.page.url
    }
  }

  return (
    <div className="flex flex-col h-full bg-slate-50 text-slate-900 select-none">
      {/* Header */}
      <header className="px-4 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
            <Code2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-slate-900 truncate">
                DOM Data &amp; Media Inspector
              </h1>
              {data?.page.frameworkHints.slice(0, 3).map((hint) => (
                <span
                  key={hint}
                  className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 shrink-0"
                >
                  {hint}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
              <Globe className="w-3 h-3 shrink-0 text-slate-400" />
              <span className="truncate">
                {hostname ? `${hostname} — ${data?.page.title}` : 'Active Tab'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void runInspection()}
            disabled={loading}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 disabled:opacity-50"
            title="Re-inspect active tab"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {data && (
            <>
              <button
                type="button"
                onClick={() => void handleClearAllData()}
                className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-300"
                title="Clear inspection data"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  exportAsJsonFile(data, `${hostname || 'page'}-inspection.json`)
                  showToast('Exported full inspection report')
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white"
                title="Export complete JSON report"
              >
                <Download className="w-3.5 h-3.5" />
                Export
              </button>
            </>
          )}
        </div>
      </header>

      {/* Navigation Tabs & Search */}
      <div className="px-4 py-2 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
        <nav
          className="flex items-center gap-1"
          role="tablist"
          aria-label="Inspector sections"
        >
          {tabs.map((tab, index) => {
            const isActive = activeTab === tab.key
            const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
              let nextIdx: number | null = null
              if (e.key === 'ArrowRight') nextIdx = (index + 1) % tabs.length
              else if (e.key === 'ArrowLeft')
                nextIdx = (index - 1 + tabs.length) % tabs.length
              else if (e.key === 'Home') nextIdx = 0
              else if (e.key === 'End') nextIdx = tabs.length - 1
              if (nextIdx !== null) {
                e.preventDefault()
                const targetTab = tabs[nextIdx]
                setActiveTab(targetTab.key)
                tabRefs.current[targetTab.key]?.focus()
              }
            }

            return (
              <button
                key={tab.key}
                ref={(el) => {
                  tabRefs.current[tab.key] = el
                }}
                id={`tab-${tab.key}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`panel-${tab.key}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActiveTab(tab.key)}
                onKeyDown={handleKeyDown}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      isActive
                        ? 'bg-blue-500 text-white'
                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {activeTab !== 'overview' && activeTab !== 'json' && (
          <div className="relative w-44">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search current tab"
              placeholder="Search..."
              className="w-full bg-white border border-slate-300 rounded-md pl-8 pr-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
          </div>
        )}
      </div>

      {/* Main Content */}
      <main className="flex-1 min-h-0 overflow-hidden relative bg-slate-50">
        {loading && !data ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-500 gap-3">
            <RefreshCw className="w-7 h-7 animate-spin text-blue-600" />
            <p className="text-xs">Inspecting DOM, structured data, and media...</p>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center h-full px-6 text-center">
            <AlertCircle className="w-10 h-10 text-rose-500 mb-3" />
            <p className="text-sm font-medium text-slate-900">
              Inspection Unavailable
            </p>
            <p className="text-xs text-slate-600 mt-1 max-w-md">{error}</p>
            <button
              type="button"
              onClick={() => void runInspection()}
              className="mt-4 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white"
            >
              Try Again
            </button>
          </div>
        ) : !data ? (
          <div className="flex flex-col items-center justify-center h-full px-6 text-center">
            <Layers className="w-10 h-10 text-slate-300 mb-3" />
            <p className="text-sm font-medium text-slate-700">
              Inspection data cleared
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Click Refresh to re-inspect the active tab.
            </p>
            <button
              type="button"
              onClick={() => void runInspection()}
              className="mt-4 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white"
            >
              Inspect Page
            </button>
          </div>
        ) : (
          <div
            role="tabpanel"
            id={`panel-${activeTab}`}
            aria-labelledby={`tab-${activeTab}`}
            className="h-full min-h-0"
          >
            {activeTab === 'overview' && (
              <div className="p-4 overflow-y-auto h-full space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab('json')}
                    className="text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-blue-400 transition-colors shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-blue-600 mb-2">
                      <FileJson className="w-4 h-4" />
                      <span className="text-lg font-bold text-slate-900">
                        {jsonCount}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900">
                      Structured JSON
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {data.nextData ? 'Next.js + ' : ''}
                      {data.jsonLd.length} JSON-LD · {data.embeddedJson.length}{' '}
                      other
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('metadata')}
                    className="text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-blue-400 transition-colors shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-sky-600 mb-2">
                      <Tags className="w-4 h-4" />
                      <span className="text-lg font-bold text-slate-900">
                        {metaCount}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900">
                      Open Graph &amp; Meta
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {data.openGraph.length} OG · {data.twitterMeta.length}{' '}
                      Twitter · {data.otherMeta.length} SEO
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('media')}
                    className="text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-blue-400 transition-colors shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-amber-600 mb-2">
                      <Film className="w-4 h-4" />
                      <span className="text-lg font-bold text-slate-900">
                        {data.videosAndStreams.length}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900">
                      Videos &amp; Streams
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      MP4, WebM, HLS (.m3u8), DASH (.mpd)
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('media')}
                    className="text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-blue-400 transition-colors shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-emerald-600 mb-2">
                      <ImageIcon className="w-4 h-4" />
                      <span className="text-lg font-bold text-slate-900">
                        {data.images.length}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900">
                      Extracted Images
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {data.images.filter((i) => i.isHighRes).length} high-res
                      candidates
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('network')}
                    className="text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-blue-400 transition-colors col-span-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-rose-600 mb-2">
                      <Activity className="w-4 h-4" />
                      <span className="text-lg font-bold text-slate-900">
                        {dynamicCount}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900">
                      Dynamically Requested Media
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {hasNetworkPermission
                        ? 'Live webRequest capture active for this site'
                        : 'PerformanceResourceTiming active · Click to authorize live webRequest'}
                    </div>
                  </button>
                </div>

                {/* Quick Page Info */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5 shadow-2xs">
                  <div className="text-xs font-semibold text-slate-700">
                    Inspected Page
                  </div>
                  <div className="text-xs text-slate-900 font-medium">
                    {data.page.title}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 break-all">
                    {data.page.url}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'json' && (
              <JsonTreeViewer
                nextData={data.nextData}
                jsonLd={data.jsonLd}
                embeddedJson={data.embeddedJson}
                onCopy={(t, l) => void handleCopy(t, l)}
              />
            )}

            {activeTab === 'metadata' && (
              <MetadataView
                openGraph={data.openGraph}
                twitterMeta={data.twitterMeta}
                otherMeta={data.otherMeta}
                searchQuery={searchQuery}
                onCopy={(t, l) => void handleCopy(t, l)}
              />
            )}

            {activeTab === 'media' && (
              <MediaGallery
                videosAndStreams={data.videosAndStreams}
                images={data.images}
                pageUrl={data.page.url}
                searchQuery={searchQuery}
                onCopy={(t, l) => void handleCopy(t, l)}
              />
            )}

            {activeTab === 'network' && (
              <NetworkMediaView
                items={data.dynamicMedia}
                pageUrl={data.page.url}
                hasNetworkPermission={hasNetworkPermission}
                onRequestPermission={() => void handleRequestNetworkPermission()}
                searchQuery={searchQuery}
                onClear={() => void handleClearNetwork()}
                onCopy={(t, l) => void handleCopy(t, l)}
              />
            )}
          </div>
        )}

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-3 right-3 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg"
          >
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            {toast}
          </div>
        )}
      </main>
    </div>
  )
}

export default App
