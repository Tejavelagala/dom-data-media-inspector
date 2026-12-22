import { isValidBackgroundMessage } from '../services/messageValidation'
import {
  clearTabMedia,
  clearTabSessionData,
  clearTabSessionIfPresent,
  enqueueTabMediaWrite,
  getMeaningfulRouteKey,
  getTabMedia,
  handleTabRouteChange,
  initializeTabRoute,
} from '../services/sessionStorage'
import type { DynamicMediaResponse } from '../types/inspector'
import { classifyMediaKind, inferFormatFromUrl } from '../utils/url'

let seq = 0

function getHeaderValue(
  headers: chrome.webRequest.HttpHeader[] | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined
  const target = name.toLowerCase()
  return headers.find((h) => h.name.toLowerCase() === target)?.value
}

export type CompletedRequestDetails = Parameters<
  Parameters<typeof chrome.webRequest.onCompleted.addListener>[0]
>[0]

export function handleCompletedMediaRequest(
  details: CompletedRequestDetails,
): Promise<void> | undefined {
  if (details.tabId < 0) return undefined
  if (details.statusCode >= 400) return undefined

  const mimeType = getHeaderValue(details.responseHeaders, 'content-type')
  const kind = classifyMediaKind(details.url, mimeType)

  // Also capture explicit 'media' resource type even if extension/mime is opaque
  const resolvedKind = kind ?? (details.type === 'media' ? 'video' : null)
  if (!resolvedKind) return undefined

  const contentLengthRaw = getHeaderValue(
    details.responseHeaders,
    'content-length',
  )
  const sizeBytes = contentLengthRaw ? parseInt(contentLengthRaw, 10) : undefined

  return enqueueTabMediaWrite(details.tabId, {
    id: `net-${Date.now()}-${++seq}`,
    kind: resolvedKind,
    url: details.url,
    source: 'network',
    format: inferFormatFromUrl(details.url, mimeType),
    mimeType: mimeType?.split(';')[0].trim(),
    sizeBytes: sizeBytes && !Number.isNaN(sizeBytes) ? sizeBytes : undefined,
    timestamp: Math.round(details.timeStamp),
  })
}

export async function initializeExistingTabRoutes(): Promise<void> {
  if (!chrome.tabs?.query) return
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] })
  await Promise.all(
    tabs
      .filter((t): t is chrome.tabs.Tab & { id: number; url: string } =>
        Boolean(t.id !== undefined && t.id >= 0 && t.url),
      )
      .map((t) => initializeTabRoute(t.id, t.url)),
  )
}

export function handleTabRemoved(tabId: number): Promise<void> {
  return clearTabSessionData(tabId)
}

export function handleTabUpdated(
  tabId: number,
  changeInfo: { status?: string; url?: string },
): Promise<boolean> | undefined {
  if (!changeInfo.url) return undefined
  if (getMeaningfulRouteKey(changeInfo.url) === null) {
    return clearTabSessionIfPresent(tabId)
  }
  return handleTabRouteChange(tabId, changeInfo.url)
}

export function handleHistoryStateUpdated(details: {
  tabId: number
  frameId: number
  url: string
}): Promise<boolean> | undefined {
  // Only react to top-level frame SPA navigations (pushState / replaceState)
  if (details.tabId < 0 || details.frameId !== 0) return undefined
  if (getMeaningfulRouteKey(details.url) === null) {
    return clearTabSessionIfPresent(details.tabId)
  }
  return handleTabRouteChange(details.tabId, details.url)
}

export function handleBackgroundMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (res: DynamicMediaResponse) => void,
): boolean {
  if (
    sender?.id &&
    typeof chrome !== 'undefined' &&
    chrome.runtime?.id &&
    sender.id !== chrome.runtime.id
  ) {
    return false
  }
  if (!isValidBackgroundMessage(message)) {
    return false
  }

  if (message.type === 'GET_DYNAMIC_MEDIA') {
    void getTabMedia(message.tabId).then((items) => {
      sendResponse({ items })
    })
    return true
  }

  if (message.type === 'CLEAR_DYNAMIC_MEDIA') {
    void clearTabMedia(message.tabId).then(() => {
      sendResponse({ items: [] })
    })
    return true
  }

  if (message.type === 'CLEAR_TAB_SESSION') {
    void clearTabSessionData(message.tabId).then(() => {
      sendResponse({ items: [] })
    })
    return true
  }

  return false
}
