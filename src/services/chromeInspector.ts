import type {
  DynamicMediaResponse,
  InspectionResult,
  MediaItem,
} from '../types/inspector'
import { getTabMedia } from './sessionStorage'

export function mergeDynamicMedia(
  networkItems: MediaItem[],
  perfItems: MediaItem[],
): MediaItem[] {
  const merged = new Map<string, MediaItem>()
  for (const item of networkItems) {
    merged.set(item.url, item)
  }
  for (const item of perfItems) {
    if (!merged.has(item.url)) {
      merged.set(item.url, item)
    }
  }
  return Array.from(merged.values())
}

async function sendInspectMessage(tabId: number): Promise<InspectionResult> {
  const response = await chrome.tabs.sendMessage(tabId, { type: 'INSPECT_PAGE' })
  if (!response?.ok || !response.data) {
    throw new Error(response?.error || 'Failed to inspect page DOM.')
  }
  return response.data as InspectionResult
}

export async function getActiveTab(): Promise<chrome.tabs.Tab> {
  let [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.url?.startsWith('chrome-extension://')) {
    const activeTabs = await chrome.tabs.query({ active: true })
    const otherTab = activeTabs.find(
      (t) =>
        t.id !== undefined &&
        t.id !== tab.id &&
        (!t.url || t.url.startsWith('http://') || t.url.startsWith('https://')),
    )
    if (otherTab) {
      tab = otherTab
    }
  }
  if (!tab?.id) {
    throw new Error('No active browser tab found.')
  }
  if (tab.url && !tab.url.startsWith('http://') && !tab.url.startsWith('https://')) {
    throw new Error(
      `Cannot inspect restricted page (${new URL(tab.url).protocol}//). Open an HTTP or HTTPS webpage.`,
    )
  }
  return tab
}

export async function inspectActiveTab(): Promise<{
  tabId: number
  result: InspectionResult
}> {
  const tab = await getActiveTab()
  const tabId = tab.id!

  let domResult: InspectionResult
  try {
    domResult = await sendInspectMessage(tabId)
  } catch {
    // Tab may have been open before extension install/reload: inject content script and retry
    const contentFiles =
      chrome.runtime.getManifest().content_scripts?.[0]?.js ?? []
    if (contentFiles.length === 0) {
      throw new Error('Content script is not configured in manifest.json.')
    }
    await chrome.scripting.executeScript({
      target: { tabId },
      files: contentFiles,
    })
    domResult = await sendInspectMessage(tabId)
  }

  let networkItems: MediaItem[] = []
  try {
    networkItems = await getTabMedia(tabId)
    if (networkItems.length === 0) {
      const bgResp = (await chrome.runtime.sendMessage({
        type: 'GET_DYNAMIC_MEDIA',
        tabId,
      })) as DynamicMediaResponse | undefined
      networkItems = bgResp?.items ?? []
    }
  } catch {
    networkItems = []
  }

  const finalResult: InspectionResult = {
    ...domResult,
    dynamicMedia: mergeDynamicMedia(networkItems, domResult.dynamicMedia),
  }

  return {
    tabId,
    result: finalResult,
  }
}

async function sendBackgroundClear(
  type: 'CLEAR_DYNAMIC_MEDIA' | 'CLEAR_TAB_SESSION',
  tabId: number,
): Promise<void> {
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await chrome.runtime.sendMessage({ type, tabId })
      return
    } catch (err) {
      lastError = err
    }
  }
  const reason =
    lastError instanceof Error ? lastError.message : 'Background worker unavailable'
  throw new Error(`Failed to clear tab storage (${type}): ${reason}`)
}

export function clearDynamicMedia(tabId: number): Promise<void> {
  return sendBackgroundClear('CLEAR_DYNAMIC_MEDIA', tabId)
}

export function clearAllTabData(tabId: number): Promise<void> {
  return sendBackgroundClear('CLEAR_TAB_SESSION', tabId)
}

export async function downloadMediaUrl(
  url: string,
  filename?: string,
): Promise<void> {
  if (chrome.downloads?.download) {
    await chrome.downloads.download({
      url,
      filename,
      saveAs: false,
    })
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

export function exportAsJsonFile(data: unknown, filename: string): void {
  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const blobUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = blobUrl
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
}
