import type { MediaItem } from '../types/inspector'

const MAX_ITEMS_PER_TAB = 250
const MEDIA_KEY_PREFIX = 'tab_media_'
const ROUTE_KEY_PREFIX = 'tab_route_'

const EXACT_TRACKING_PARAMS = new Set([
  'gclid',
  'fbclid',
  'msclkid',
  'dclid',
  'yclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'ref_src',
  '_ga',
  '_gl',
])

// Per-tab operation queue and synchronous epoch counter to prevent stale async writes
// from overwriting newer clear/navigation operations within the service worker context.
const operationQueues = new Map<number, Promise<unknown>>()
const tabEpochs = new Map<number, number>()

export function getMediaStorageKey(tabId: number): string {
  return `${MEDIA_KEY_PREFIX}${tabId}`
}

export function getRouteStorageKey(tabId: number): string {
  return `${ROUTE_KEY_PREFIX}${tabId}`
}

function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.startsWith('utm_') || EXACT_TRACKING_PARAMS.has(lower)
}

/**
 * Normalizes an HTTP(S) URL to origin + pathname + sorted non-tracking query parameters,
 * ignoring #hash fragments and known tracking parameters (utm_*, gclid, fbclid, etc.).
 * Preserves content-identifying parameters such as YouTube's ?v= and parameter-order invariance.
 */
export function getMeaningfulRouteKey(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }

    const keptEntries: Array<[string, string]> = []
    for (const [key, value] of parsed.searchParams.entries()) {
      if (!isTrackingParam(key)) {
        keptEntries.push([key, value])
      }
    }

    keptEntries.sort(
      (a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]),
    )

    const normalizedParams = new URLSearchParams(keptEntries).toString()
    const search = normalizedParams ? `?${normalizedParams}` : ''
    return `${parsed.origin}${parsed.pathname}${search}`
  } catch {
    return null
  }
}

function getSessionArea(): chrome.storage.StorageArea | null {
  if (typeof chrome !== 'undefined' && chrome.storage?.session) {
    return chrome.storage.session
  }
  return null
}

function getTabEpoch(tabId: number): number {
  return tabEpochs.get(tabId) ?? 0
}

function bumpTabEpoch(tabId: number): number {
  const next = getTabEpoch(tabId) + 1
  tabEpochs.set(tabId, next)
  return next
}

function serializeTabOp<T>(tabId: number, fn: () => Promise<T>): Promise<T> {
  const prev = operationQueues.get(tabId) ?? Promise.resolve()
  const next = prev.catch(() => undefined).then(fn)
  operationQueues.set(tabId, next)
  return next
}

export async function getTabMedia(tabId: number): Promise<MediaItem[]> {
  const area = getSessionArea()
  if (!area) return []
  const key = getMediaStorageKey(tabId)
  const stored = await area.get(key)
  const items = stored[key]
  return Array.isArray(items) ? (items as MediaItem[]) : []
}

export function enqueueTabMediaWrite(
  tabId: number,
  item: MediaItem,
): Promise<void> {
  const capturedEpoch = getTabEpoch(tabId)

  return serializeTabOp(tabId, async () => {
    // Discard stale write if a clear or route change occurred after this write was queued
    if (getTabEpoch(tabId) !== capturedEpoch) return

    const area = getSessionArea()
    if (!area) return
    const key = getMediaStorageKey(tabId)
    const current = await getTabMedia(tabId)

    // Re-check epoch after async storage read
    if (getTabEpoch(tabId) !== capturedEpoch) return

    // Deduplicate by URL: replace existing entry with latest metadata, or prepend
    const deduped = current.filter((existing) => existing.url !== item.url)
    deduped.unshift(item)

    if (deduped.length > MAX_ITEMS_PER_TAB) {
      deduped.length = MAX_ITEMS_PER_TAB
    }

    await area.set({ [key]: deduped })
  })
}

export function clearTabMedia(tabId: number): Promise<void> {
  bumpTabEpoch(tabId)
  return serializeTabOp(tabId, async () => {
    const area = getSessionArea()
    if (!area) return
    await area.remove(getMediaStorageKey(tabId))
  })
}

/**
 * Establishes initial route state for an existing HTTP(S) tab without clearing media.
 */
export function initializeTabRoute(
  tabId: number,
  url: string,
): Promise<boolean> {
  const route = getMeaningfulRouteKey(url)
  if (!route) return Promise.resolve(false)

  return serializeTabOp(tabId, async () => {
    const area = getSessionArea()
    if (!area) return false

    const routeKey = getRouteStorageKey(tabId)
    const stored = await area.get(routeKey)
    if (typeof stored[routeKey] === 'string') {
      return false
    }

    await area.set({ [routeKey]: route })
    return true
  })
}

export function handleTabRouteChange(
  tabId: number,
  url: string,
): Promise<boolean> {
  const nextRoute = getMeaningfulRouteKey(url)
  if (!nextRoute) return Promise.resolve(false)

  return serializeTabOp(tabId, async () => {
    const area = getSessionArea()
    if (!area) return false

    const routeKey = getRouteStorageKey(tabId)
    const mediaKey = getMediaStorageKey(tabId)
    const stored = await area.get([routeKey, mediaKey])
    const prevRoute =
      typeof stored[routeKey] === 'string'
        ? (stored[routeKey] as string)
        : undefined

    if (prevRoute === nextRoute) {
      return false
    }

    bumpTabEpoch(tabId)
    await area.set({ [routeKey]: nextRoute })

    const hasPriorMedia =
      Array.isArray(stored[mediaKey]) && stored[mediaKey].length > 0
    if (prevRoute !== undefined || hasPriorMedia) {
      await area.remove(mediaKey)
    }
    return true
  })
}

export function clearTabSessionData(tabId: number): Promise<void> {
  bumpTabEpoch(tabId)
  return serializeTabOp(tabId, async () => {
    const area = getSessionArea()
    if (!area) return
    await area.remove([getMediaStorageKey(tabId), getRouteStorageKey(tabId)])
  })
}

export function clearTabSessionIfPresent(tabId: number): Promise<boolean> {
  return serializeTabOp(tabId, async () => {
    const area = getSessionArea()
    if (!area) return false

    const keys = [getMediaStorageKey(tabId), getRouteStorageKey(tabId)]
    const stored = await area.get(keys)
    const hasAny = keys.some((k) => stored[k] !== undefined)
    if (!hasAny) {
      return false
    }

    bumpTabEpoch(tabId)
    await area.remove(keys)
    return true
  })
}
