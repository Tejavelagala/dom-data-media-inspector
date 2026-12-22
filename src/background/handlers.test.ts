import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  handleBackgroundMessage,
  handleCompletedMediaRequest,
  handleHistoryStateUpdated,
  handleTabRemoved,
  handleTabUpdated,
  initializeExistingTabRoutes,
  type CompletedRequestDetails,
} from './handlers'
import { getRouteStorageKey, getTabMedia } from '../services/sessionStorage'

function createMockSessionStorage() {
  const store = new Map<string, unknown>()
  return {
    store,
    get: vi.fn(async (keys: string | string[]) => {
      const list = Array.isArray(keys) ? keys : [keys]
      const out: Record<string, unknown> = {}
      for (const k of list) {
        if (store.has(k)) out[k] = store.get(k)
      }
      return out
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(items)) {
        store.set(k, v)
      }
    }),
    remove: vi.fn(async (keys: string | string[]) => {
      const list = Array.isArray(keys) ? keys : [keys]
      for (const k of list) {
        store.delete(k)
      }
    }),
  }
}

describe('background service worker handlers', () => {
  let mockSession: ReturnType<typeof createMockSessionStorage>

  beforeEach(() => {
    mockSession = createMockSessionStorage()
    vi.stubGlobal('chrome', {
      storage: {
        session: mockSession,
      },
    })
  })

  it('records 200 media responses and ignores 4xx/5xx or non-tab requests', async () => {
    await handleCompletedMediaRequest({
      tabId: 1,
      url: 'https://cdn.example.com/hls/master.m3u8',
      statusCode: 200,
      type: 'xmlhttprequest',
      timeStamp: 1000,
      responseHeaders: [
        { name: 'Content-Type', value: 'application/vnd.apple.mpegurl' },
        { name: 'Content-Length', value: '4096' },
      ],
    } as CompletedRequestDetails)

    await handleCompletedMediaRequest({
      tabId: 1,
      url: 'https://cdn.example.com/missing.mp4',
      statusCode: 404,
      type: 'media',
      timeStamp: 1010,
    } as CompletedRequestDetails)

    const items = await getTabMedia(1)
    expect(items).toHaveLength(1)
    expect(items[0].kind).toBe('stream')
    expect(items[0].format).toBe('m3u8')
    expect(items[0].sizeBytes).toBe(4096)
  })

  it('clears stale media on SPA route change, ignores hash-only changes and duplicate events', async () => {
    // Initial route established
    expect(await handleTabUpdated(2, { url: 'https://app.example.com/watch?v=1' })).toBe(true)

    await handleCompletedMediaRequest({
      tabId: 2,
      url: 'https://cdn.example.com/video-1.mp4',
      statusCode: 200,
      type: 'media',
      timeStamp: 2000,
    } as CompletedRequestDetails)
    expect(await getTabMedia(2)).toHaveLength(1)

    // Hash-only change should preserve media
    expect(
      await handleHistoryStateUpdated({
        tabId: 2,
        frameId: 0,
        url: 'https://app.example.com/watch?v=1#comments',
      }),
    ).toBe(false)
    expect(await getTabMedia(2)).toHaveLength(1)

    // Subframe history update should be ignored
    expect(
      handleHistoryStateUpdated({
        tabId: 2,
        frameId: 3,
        url: 'https://app.example.com/embed/other',
      }),
    ).toBeUndefined()
    expect(await getTabMedia(2)).toHaveLength(1)

    // Meaningful SPA route change should clear stale media
    expect(
      await handleHistoryStateUpdated({
        tabId: 2,
        frameId: 0,
        url: 'https://app.example.com/watch?v=2',
      }),
    ).toBe(true)
    expect(await getTabMedia(2)).toHaveLength(0)

    // New media arrives on route 2, then duplicate tabs.onUpdated for same route fires -> must NOT clear!
    await handleCompletedMediaRequest({
      tabId: 2,
      url: 'https://cdn.example.com/video-2.mp4',
      statusCode: 200,
      type: 'media',
      timeStamp: 3000,
    } as CompletedRequestDetails)
    expect(
      await handleTabUpdated(2, {
        status: 'complete',
        url: 'https://app.example.com/watch?v=2',
      }),
    ).toBe(false)
    expect(await getTabMedia(2)).toHaveLength(1)
  })

  it('cleans up media and route state on tab removal', async () => {
    await handleTabUpdated(5, { url: 'https://example.com/page' })
    await handleCompletedMediaRequest({
      tabId: 5,
      url: 'https://cdn.example.com/clip.webm',
      statusCode: 200,
      type: 'media',
      timeStamp: 4000,
    } as CompletedRequestDetails)

    await handleTabRemoved(5)
    expect(await getTabMedia(5)).toEqual([])
    expect(mockSession.store.has(getRouteStorageKey(5))).toBe(false)
  })

  it('handles GET_DYNAMIC_MEDIA and CLEAR_DYNAMIC_MEDIA messages', async () => {
    await handleCompletedMediaRequest({
      tabId: 8,
      url: 'https://cdn.example.com/photo.avif',
      statusCode: 200,
      type: 'image',
      timeStamp: 5000,
    } as CompletedRequestDetails)

    const getRes = await new Promise<{ items: unknown[] }>((resolve) => {
      handleBackgroundMessage(
        { type: 'GET_DYNAMIC_MEDIA', tabId: 8 },
        {} as chrome.runtime.MessageSender,
        resolve,
      )
    })
    expect(getRes.items).toHaveLength(1)

    const clearRes = await new Promise<{ items: unknown[] }>((resolve) => {
      handleBackgroundMessage(
        { type: 'CLEAR_DYNAMIC_MEDIA', tabId: 8 },
        {} as chrome.runtime.MessageSender,
        resolve,
      )
    })
    expect(clearRes.items).toEqual([])
    expect(await getTabMedia(8)).toEqual([])
  })

  it('initializes existing HTTP(S) tab routes without clearing media and clears stale media if route key was missing', async () => {
    vi.stubGlobal('chrome', {
      storage: { session: mockSession },
      tabs: {
        query: vi.fn(async () => [
          { id: 30, url: 'https://existing.example.com/a' },
          { id: 31, url: 'chrome://extensions' },
        ]),
      },
    })

    await handleCompletedMediaRequest({
      tabId: 30,
      url: 'https://cdn.example.com/existing.mp4',
      statusCode: 200,
      type: 'media',
      timeStamp: 6000,
    } as CompletedRequestDetails)

    await initializeExistingTabRoutes()
    expect(mockSession.store.get(getRouteStorageKey(30))).toBe(
      'https://existing.example.com/a',
    )
    expect(mockSession.store.has(getRouteStorageKey(31))).toBe(false)
    expect(await getTabMedia(30)).toHaveLength(1)

    // Pre-existing tab without route key that had media captured before first observed navigation
    await handleCompletedMediaRequest({
      tabId: 32,
      url: 'https://cdn.example.com/stale-preexisting.mp4',
      statusCode: 200,
      type: 'media',
      timeStamp: 6100,
    } as CompletedRequestDetails)
    await handleTabUpdated(32, { url: 'https://example.com/new-route' })
    expect(await getTabMedia(32)).toEqual([])
  })

  it('cleans up tab media and route state on non-HTTP(S) navigation without duplicate removals or affecting other tabs', async () => {
    await handleTabUpdated(40, { url: 'https://example.com/video' })
    await handleCompletedMediaRequest({
      tabId: 40,
      url: 'https://cdn.example.com/video.mp4',
      statusCode: 200,
      type: 'media',
      timeStamp: 7000,
    } as CompletedRequestDetails)

    await handleTabUpdated(41, { url: 'https://other.example.com/keep' })
    await handleCompletedMediaRequest({
      tabId: 41,
      url: 'https://cdn.example.com/keep.mp4',
      statusCode: 200,
      type: 'media',
      timeStamp: 7010,
    } as CompletedRequestDetails)

    mockSession.remove.mockClear()
    expect(await handleTabUpdated(40, { url: 'chrome://newtab' })).toBe(true)
    expect(await getTabMedia(40)).toEqual([])
    expect(mockSession.store.has(getRouteStorageKey(40))).toBe(false)

    // Duplicate non-HTTP(S) update should not perform redundant remove
    expect(await handleTabUpdated(40, { url: 'about:blank' })).toBe(false)
    expect(mockSession.remove).toHaveBeenCalledTimes(1)

    // Other tab remains isolated
    expect(await getTabMedia(41)).toHaveLength(1)
  })
})
