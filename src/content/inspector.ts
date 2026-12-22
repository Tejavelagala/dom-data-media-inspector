import { inspectDocument } from './extractors'

declare global {
  interface Window {
    __DOM_DATA_MEDIA_INSPECTOR_INITIALIZED__?: boolean
  }
}

if (!window.__DOM_DATA_MEDIA_INSPECTOR_INITIALIZED__) {
  window.__DOM_DATA_MEDIA_INSPECTOR_INITIALIZED__ = true

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'INSPECT_PAGE') {
      try {
        const perfEntries = performance
          .getEntriesByType('resource')
          .map((entry) => {
            const res = entry as PerformanceResourceTiming
            return {
              name: res.name,
              initiatorType: res.initiatorType,
              transferSize: res.transferSize,
              responseEnd: res.responseEnd,
            }
          })

        const result = inspectDocument(document, window.location.href, perfEntries)
        sendResponse({ ok: true, data: result })
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to inspect document',
        })
      }
      return true
    }
    return false
  })
}
