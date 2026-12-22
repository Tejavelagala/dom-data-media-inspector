import type { InspectionResult, MediaItem } from '../types/inspector'

const MAX_ITEMS_PER_TAB = 250
const MEDIA_KEY_PREFIX = 'tab_media_'
const INSPECTION_KEY_PREFIX = 'tab_inspection_'

// Per-tab write queue to prevent read-modify-write races across concurrent webRequest events
const writeQueues = new Map<number, Promise<void>>()

export function getMediaStorageKey(tabId: number): string {
  return `${MEDIA_KEY_PREFIX}${tabId}`
}

export function getInspectionStorageKey(tabId: number): string {
  return `${INSPECTION_KEY_PREFIX}${tabId}`
}

function getSessionArea(): chrome.storage.StorageArea | null {
  if (typeof chrome !== 'undefined' && chrome.storage?.session) {
    return chrome.storage.session
  }
  return null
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
  const prev = writeQueues.get(tabId) ?? Promise.resolve()
  const next = prev
    .catch(() => undefined)
    .then(async () => {
      const area = getSessionArea()
      if (!area) return
      const key = getMediaStorageKey(tabId)
      const current = await getTabMedia(tabId)

      // Deduplicate by URL: replace existing entry with latest metadata, or append
      const deduped = current.filter((existing) => existing.url !== item.url)
      deduped.unshift(item)

      if (deduped.length > MAX_ITEMS_PER_TAB) {
        deduped.length = MAX_ITEMS_PER_TAB
      }

      await area.set({ [key]: deduped })
    })

  writeQueues.set(tabId, next)
  return next
}

export async function clearTabMedia(tabId: number): Promise<void> {
  const area = getSessionArea()
  if (!area) return
  await area.remove(getMediaStorageKey(tabId))
}

export async function saveTabInspection(
  tabId: number,
  result: InspectionResult,
): Promise<void> {
  const area = getSessionArea()
  if (!area) return
  await area.set({ [getInspectionStorageKey(tabId)]: result })
}

export async function getTabInspection(
  tabId: number,
): Promise<InspectionResult | null> {
  const area = getSessionArea()
  if (!area) return null
  const key = getInspectionStorageKey(tabId)
  const stored = await area.get(key)
  return (stored[key] as InspectionResult | undefined) ?? null
}

export async function clearTabSessionData(tabId: number): Promise<void> {
  const area = getSessionArea()
  if (!area) return
  await area.remove([getMediaStorageKey(tabId), getInspectionStorageKey(tabId)])
}
