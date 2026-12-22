import { isValidBackgroundMessage } from '../services/messageValidation'
import {
  clearTabSessionData,
  enqueueTabMediaWrite,
  getTabMedia,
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

type CompletedRequestDetails = Parameters<
  Parameters<typeof chrome.webRequest.onCompleted.addListener>[0]
>[0]

function recordMediaRequest(details: CompletedRequestDetails): void {
  if (details.tabId < 0) return
  if (details.statusCode >= 400) return

  const mimeType = getHeaderValue(details.responseHeaders, 'content-type')
  const kind = classifyMediaKind(details.url, mimeType)

  // Also capture explicit 'media' resource type even if extension/mime is opaque
  const resolvedKind = kind ?? (details.type === 'media' ? 'video' : null)
  if (!resolvedKind) return

  const contentLengthRaw = getHeaderValue(details.responseHeaders, 'content-length')
  const sizeBytes = contentLengthRaw ? parseInt(contentLengthRaw, 10) : undefined

  void enqueueTabMediaWrite(details.tabId, {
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

chrome.webRequest.onCompleted.addListener(
  recordMediaRequest,
  {
    urls: ['http://*/*', 'https://*/*'],
    types: ['media', 'image', 'xmlhttprequest', 'other'],
  },
  ['responseHeaders'],
)

chrome.tabs.onRemoved.addListener((tabId) => {
  void clearTabSessionData(tabId)
})

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && changeInfo.url) {
    void clearTabSessionData(tabId)
  }
})

chrome.runtime.onMessage.addListener(
  (
    message: unknown,
    _sender,
    sendResponse: (res: DynamicMediaResponse) => void,
  ) => {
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
      void clearTabSessionData(message.tabId).then(() => {
        sendResponse({ items: [] })
      })
      return true
    }

    return false
  },
)
