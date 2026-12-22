import {
  handleBackgroundMessage,
  handleCompletedMediaRequest,
  handleHistoryStateUpdated,
  handleTabRemoved,
  handleTabUpdated,
  initializeExistingTabRoutes,
} from './handlers'

chrome.runtime.onInstalled.addListener(() => {
  void initializeExistingTabRoutes()
})

chrome.runtime.onStartup.addListener(() => {
  void initializeExistingTabRoutes()
})

chrome.webRequest.onCompleted.addListener(
  (details) => {
    void handleCompletedMediaRequest(details)
  },
  {
    urls: ['http://*/*', 'https://*/*'],
    types: ['media', 'image', 'xmlhttprequest', 'other'],
  },
  ['responseHeaders'],
)

chrome.tabs.onRemoved.addListener((tabId) => {
  void handleTabRemoved(tabId)
})

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  void handleTabUpdated(tabId, changeInfo)
})

chrome.webNavigation.onHistoryStateUpdated.addListener(
  (details) => {
    void handleHistoryStateUpdated(details)
  },
  {
    url: [{ schemes: ['http', 'https'] }],
  },
)

chrome.runtime.onMessage.addListener(handleBackgroundMessage)
