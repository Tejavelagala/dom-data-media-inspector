import { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileJson,
  Search,
} from 'lucide-react'
import { exportAsJsonFile } from '../services/chromeInspector'
import type { StructuredJsonEntry } from '../types/inspector'
import { formatBytes } from '../utils/url'

interface JsonNodeProps {
  name?: string
  value: unknown
  depth: number
  searchQuery: string
}

const serializedSearchCache = new WeakMap<object, string>()

function matchesSearch(value: unknown, query: string): boolean {
  if (!query) return true
  const lowerQuery = query.toLowerCase()
  if (value !== null && typeof value === 'object') {
    let serialized = serializedSearchCache.get(value)
    if (serialized === undefined) {
      try {
        serialized = JSON.stringify(value).toLowerCase()
      } catch {
        serialized = ''
      }
      serializedSearchCache.set(value, serialized)
    }
    return serialized.includes(lowerQuery)
  }
  return String(value).toLowerCase().includes(lowerQuery)
}

function JsonNode({ name, value, depth, searchQuery }: JsonNodeProps) {
  const [expanded, setExpanded] = useState(depth < 2)

  const isObject = value !== null && typeof value === 'object'
  const isArray = Array.isArray(value)

  if (!isObject) {
    let valueEl: React.ReactNode
    if (typeof value === 'string') {
      const display = value.length > 180 ? `${value.slice(0, 180)}…` : value
      valueEl = <span className="text-emerald-700 break-all">"{display}"</span>
    } else if (typeof value === 'number') {
      valueEl = <span className="text-amber-700">{value}</span>
    } else if (typeof value === 'boolean') {
      valueEl = <span className="text-blue-700">{String(value)}</span>
    } else if (value === null) {
      valueEl = <span className="text-slate-400 italic">null</span>
    } else {
      valueEl = <span className="text-slate-600">{String(value)}</span>
    }

    const highlight =
      searchQuery &&
      ((name && name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        String(value).toLowerCase().includes(searchQuery.toLowerCase()))

    return (
      <div
        className={`flex items-start gap-1.5 py-0.5 font-mono text-[11px] leading-relaxed ${
          highlight ? 'bg-blue-50 ring-1 ring-blue-200 rounded px-1 -mx-1' : ''
        }`}
      >
        {name !== undefined && (
          <span className="text-blue-800 font-medium shrink-0">"{name}":</span>
        )}
        {valueEl}
      </div>
    )
  }

  const entries = isArray
    ? (value as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>)

  const filteredEntries = searchQuery
    ? entries.filter(
        ([k, v]) =>
          k.toLowerCase().includes(searchQuery.toLowerCase()) ||
          matchesSearch(v, searchQuery),
      )
    : entries

  const preview = isArray
    ? `Array(${entries.length})`
    : `Object(${entries.length})`

  return (
    <div className="font-mono text-[11px] leading-relaxed">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex items-center gap-1 py-0.5 text-left hover:bg-slate-100 rounded px-1 -mx-1 w-full focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        {expanded ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        )}
        {name !== undefined && (
          <span className="text-blue-800 font-medium">"{name}":</span>
        )}
        <span className="text-slate-600">{isArray ? '[' : '{'}</span>
        {!expanded && (
          <span className="text-slate-400 text-[10px] ml-1">
            {preview} {isArray ? ']' : '}'}
          </span>
        )}
      </button>

      {expanded && (
        <div className="pl-4 border-l border-slate-200 ml-1.5">
          {filteredEntries.slice(0, 150).map(([k, v]) => (
            <JsonNode
              key={k}
              name={isArray ? undefined : k}
              value={v}
              depth={depth + 1}
              searchQuery={searchQuery}
            />
          ))}
          {filteredEntries.length > 150 && (
            <div className="text-slate-500 italic py-0.5">
              … {filteredEntries.length - 150} more items (export JSON to view all)
            </div>
          )}
          <div className="text-slate-600">{isArray ? ']' : '}'}</div>
        </div>
      )}
    </div>
  )
}

interface JsonTreeViewerProps {
  nextData: StructuredJsonEntry | null
  jsonLd: StructuredJsonEntry[]
  embeddedJson: StructuredJsonEntry[]
  onCopy: (text: string, label: string) => void
}

export function JsonTreeViewer({
  nextData,
  jsonLd,
  embeddedJson,
  onCopy,
}: JsonTreeViewerProps) {
  const allEntries = useMemo(() => {
    const list: StructuredJsonEntry[] = []
    if (nextData) list.push(nextData)
    list.push(...jsonLd)
    list.push(...embeddedJson)
    return list
  }, [nextData, jsonLd, embeddedJson])

  const [selectedId, setSelectedId] = useState<string>(
    allEntries[0]?.id ?? '',
  )
  const [treeFilter, setTreeFilter] = useState('')
  const [debouncedFilter, setDebouncedFilter] = useState('')
  const [viewMode, setViewMode] = useState<'tree' | 'raw'>('tree')

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedFilter(treeFilter)
    }, 150)
    return () => clearTimeout(timer)
  }, [treeFilter])

  const activeEntry =
    allEntries.find((e) => e.id === selectedId) ?? allEntries[0] ?? null
  const effectiveSelectedId = activeEntry?.id ?? ''

  if (allEntries.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-slate-500 py-12 px-6 text-center bg-slate-50">
        <FileJson className="w-10 h-10 text-slate-300 mb-3" />
        <p className="text-sm font-medium text-slate-700">
          No structured JSON payloads found
        </p>
        <p className="text-xs text-slate-500 mt-1 max-w-sm">
          This page does not expose{' '}
          <code className="text-slate-700 bg-slate-200/70 px-1 rounded">
            __NEXT_DATA__
          </code>
          ,{' '}
          <code className="text-slate-700 bg-slate-200/70 px-1 rounded">
            application/ld+json
          </code>
          , or embedded JSON script tags.
        </p>
      </div>
    )
  }

  const rawJson = activeEntry
    ? JSON.stringify(activeEntry.data, null, 2)
    : ''

  return (
    <div className="flex h-full min-h-0 bg-white">
      {/* Left sidebar: Payload list */}
      <div className="w-56 shrink-0 border-r border-slate-200 overflow-y-auto p-2 space-y-1 bg-slate-50">
        {allEntries.map((entry) => {
          const isActive = entry.id === effectiveSelectedId
          const badgeColor =
            entry.source === 'next-data'
              ? 'bg-blue-50 text-blue-700 border-blue-200'
              : entry.source === 'json-ld'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'

          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => setSelectedId(entry.id)}
              className={`w-full text-left p-2 rounded-lg border transition-colors ${
                isActive
                  ? 'bg-white border-blue-500 shadow-xs text-slate-900'
                  : 'bg-transparent border-transparent hover:bg-slate-100 text-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${badgeColor}`}
                >
                  {entry.source === 'next-data'
                    ? 'NEXT'
                    : entry.source === 'json-ld'
                      ? 'JSON-LD'
                      : 'JSON'}
                </span>
                <span className="text-[10px] text-slate-500">
                  {formatBytes(entry.rawSize)}
                </span>
              </div>
              <div className="text-xs font-medium truncate mt-1">
                {entry.label}
              </div>
            </button>
          )
        })}
      </div>

      {/* Right pane: Tree / Raw viewer */}
      {activeEntry && (
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white">
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50/70">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={treeFilter}
                onChange={(e) => setTreeFilter(e.target.value)}
                aria-label="Filter JSON keys or values"
                placeholder="Filter keys or values..."
                className="w-full bg-white border border-slate-300 rounded-md pl-8 pr-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <div className="flex rounded-md border border-slate-300 bg-slate-100 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setViewMode('tree')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    viewMode === 'tree'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tree
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('raw')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    viewMode === 'raw'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Raw
                </button>
              </div>

              <button
                type="button"
                onClick={() => onCopy(rawJson, activeEntry.label)}
                className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 text-slate-700 rounded-md border border-slate-300"
                title="Copy JSON"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>

              <button
                type="button"
                onClick={() =>
                  exportAsJsonFile(
                    activeEntry.data,
                    `${activeEntry.id || 'payload'}.json`,
                  )
                }
                className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-md"
                title="Download JSON file"
              >
                <Download className="w-3 h-3" />
                Export
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-3 bg-white">
            {viewMode === 'tree' ? (
              <JsonNode
                value={activeEntry.data}
                depth={0}
                searchQuery={debouncedFilter}
              />
            ) : (
              <pre className="font-mono text-[11px] leading-relaxed text-slate-800 whitespace-pre-wrap break-all">
                {rawJson}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
