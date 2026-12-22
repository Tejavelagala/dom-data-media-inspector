import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handleBackgroundMessage } from '../background/handlers'
import {
  clearAllTabData,
  clearDynamicMedia,
  inspectActiveTab,
  mergeDynamicMedia,
} from './chromeInspector'
import { isValidBackgroundMessage } from './messageValidation'
import { getOriginPattern } from './permissions'
import {
  clearTabMedia,
  clearTabSessionData,
  enqueueTabMediaWrite,
  getMeaningfulRouteKey,
  getMediaStorageKey,
  getTabMedia,
  handleTabRouteChange,
} from './sessionStorage'
import type { MediaItem } from '../types/inspector'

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

describe('sessionStorage, message validation, and permissions helpers', () => {
  let mockSession: ReturnType<typeof createMockSessionStorage>
  const sendMessageMock = vi.fn(
    (msg: unknown) =>
      new Promise((resolve) => {
        const handled = handleBackgroundMessage(
          msg,
          {} as chrome.runtime.MessageSender,
          resolve,
        )
        if (!handled) resolve({ items: [] })
      }),
  )

  beforeEach(() => {
    mockSession = createMockSessionStorage()
    sendMessageMock.mockClear()
    vi.stubGlobal('chrome', {
      storage: {
        session: mockSession,
      },
      runtime: {
        sendMessage: sendMessageMock,
        getManifest: () => ({ content_scripts: [{ js: ['inspector.js'] }] }),
      },
      tabs: {
        query: vi.fn(async () => [{ id: 7, url: 'https://example.com' }]),
        sendMessage: vi.fn(async () => ({
          ok: true,
          data: {
            page: {
              url: 'https://example.com',
              title: 'Example',
              inspectedAt: 123,
              frameworkHints: [],
            },
            nextData: null,
            jsonLd: [],
            embeddedJson: [],
            openGraph: [],
            twitterMeta: [],
            otherMeta: [],
            videosAndStreams: [],
            images: [],
            dynamicMedia: [],
          },
        })),
      },
    })
  })

  it('isolates dynamic media per tab and deduplicates URLs', async () => {
    const item1: MediaItem = {
      id: '1',
      kind: 'video',
      url: 'https://cdn.example.com/a.mp4',
      source: 'network',
      format: 'mp4',
    }
    const item1Updated: MediaItem = {
      ...item1,
      id: '2',
      sizeBytes: 1024,
    }
    const itemTab2: MediaItem = {
      id: '3',
      kind: 'image',
      url: 'https://cdn.example.com/b.webp',
      source: 'network',
      format: 'webp',
    }

    await enqueueTabMediaWrite(10, item1)
    await enqueueTabMediaWrite(10, item1Updated)
    await enqueueTabMediaWrite(20, itemTab2)

    const tab10 = await getTabMedia(10)
    const tab20 = await getTabMedia(20)

    expect(tab10).toHaveLength(1)
    expect(tab10[0].sizeBytes).toBe(1024)
    expect(tab20).toHaveLength(1)
    expect(tab20[0].url).toBe('https://cdn.example.com/b.webp')
  })

  it('clears only tab_media_<tabId> on clearTabMedia / clearDynamicMedia while preserving other keys', async () => {
    await enqueueTabMediaWrite(7, {
      id: 'm1',
      kind: 'video',
      url: 'https://cdn.example.com/v.mp4',
      source: 'network',
    })
    await mockSession.set({ unrelated_key: 'keep-me' })

    await clearTabMedia(7)
    expect(await getTabMedia(7)).toEqual([])
    expect(mockSession.store.get('unrelated_key')).toBe('keep-me')

    await enqueueTabMediaWrite(7, {
      id: 'm2',
      kind: 'image',
      url: 'https://cdn.example.com/i.png',
      source: 'network',
    })
    await clearDynamicMedia(7)
    expect(await getTabMedia(7)).toEqual([])
    expect(sendMessageMock).toHaveBeenCalledWith({
      type: 'CLEAR_DYNAMIC_MEDIA',
      tabId: 7,
    })
    expect(mockSession.store.get('unrelated_key')).toBe('keep-me')
  })

  it('clears tab session data on clearTabSessionData and clearAllTabData', async () => {
    await enqueueTabMediaWrite(7, {
      id: 'm1',
      kind: 'video',
      url: 'https://cdn.example.com/v.mp4',
      source: 'network',
    })

    await clearTabSessionData(7)
    expect(mockSession.store.has(getMediaStorageKey(7))).toBe(false)

    await enqueueTabMediaWrite(7, {
      id: 'm2',
      kind: 'video',
      url: 'https://cdn.example.com/v2.mp4',
      source: 'network',
    })
    await clearAllTabData(7)
    expect(await getTabMedia(7)).toEqual([])
    expect(sendMessageMock).toHaveBeenCalledWith({
      type: 'CLEAR_TAB_SESSION',
      tabId: 7,
    })
  })

  it('does not persist inspection results in chrome.storage.session during inspectActiveTab', async () => {
    await enqueueTabMediaWrite(7, {
      id: 'm1',
      kind: 'video',
      url: 'https://cdn.example.com/live.m3u8',
      source: 'network',
    })

    const { tabId, result } = await inspectActiveTab()
    expect(tabId).toBe(7)
    expect(result.dynamicMedia).toHaveLength(1)
    expect(mockSession.store.has('tab_inspection_7')).toBe(false)
    expect(mockSession.store.has(getMediaStorageKey(7))).toBe(true)
  })

  it('merges network and performance media without duplicates', () => {
    const merged = mergeDynamicMedia(
      [
        {
          id: 'n1',
          kind: 'video',
          url: 'https://cdn.example.com/v.mp4',
          source: 'network',
          sizeBytes: 5000,
        },
      ],
      [
        {
          id: 'p1',
          kind: 'video',
          url: 'https://cdn.example.com/v.mp4',
          source: 'performance',
        },
        {
          id: 'p2',
          kind: 'image',
          url: 'https://cdn.example.com/i.png',
          source: 'performance',
        },
      ],
    )

    expect(merged).toHaveLength(2)
    expect(merged[0].source).toBe('network')
    expect(merged[1].url).toBe('https://cdn.example.com/i.png')
  })

  it('validates background messages strictly', () => {
    expect(isValidBackgroundMessage({ type: 'GET_DYNAMIC_MEDIA', tabId: 5 })).toBe(true)
    expect(isValidBackgroundMessage({ type: 'CLEAR_DYNAMIC_MEDIA', tabId: 0 })).toBe(true)
    expect(isValidBackgroundMessage({ type: 'GET_DYNAMIC_MEDIA', tabId: -1 })).toBe(false)
    expect(isValidBackgroundMessage({ type: 'UNKNOWN', tabId: 1 })).toBe(false)
    expect(isValidBackgroundMessage(null)).toBe(false)
  })

  it('prevents stale async media writes from overwriting a newer clear or route change', async () => {
    // Queue a write, then immediately trigger clearTabMedia before the write resolves
    const writePromise = enqueueTabMediaWrite(9, {
      id: 'stale-1',
      kind: 'video',
      url: 'https://cdn.example.com/stale.mp4',
      source: 'network',
    })
    const clearPromise = clearTabMedia(9)

    await Promise.all([writePromise, clearPromise])
    expect(await getTabMedia(9)).toEqual([])

    // Verify route key normalization ignores #hash fragments
    expect(getMeaningfulRouteKey('https://example.com/a?x=1#top')).toBe(
      'https://example.com/a?x=1',
    )
    expect(getMeaningfulRouteKey('chrome://extensions')).toBeNull()

    await handleTabRouteChange(9, 'https://example.com/page-1')
    const staleRouteWrite = enqueueTabMediaWrite(9, {
      id: 'stale-2',
      kind: 'video',
      url: 'https://cdn.example.com/old-route.mp4',
      source: 'network',
    })
    const routeChange = handleTabRouteChange(9, 'https://example.com/page-2')
    await Promise.all([staleRouteWrite, routeChange])
    expect(await getTabMedia(9)).toEqual([])
  })

  it('retries clearDynamicMedia and clearAllTabData once and never mutates storage directly on failure', async () => {
    await enqueueTabMediaWrite(11, {
      id: 'm-11',
      kind: 'video',
      url: 'https://cdn.example.com/11.mp4',
      source: 'network',
    })
    mockSession.remove.mockClear()

    // 1. Successful first attempt
    await clearDynamicMedia(11)
    expect(sendMessageMock).toHaveBeenCalledTimes(1)
    expect(await getTabMedia(11)).toEqual([])

    // 2. Successful retry after transient failure
    await enqueueTabMediaWrite(12, {
      id: 'm-12',
      kind: 'video',
      url: 'https://cdn.example.com/12.mp4',
      source: 'network',
    })
    sendMessageMock.mockRejectedValueOnce(new Error('SW asleep'))
    await clearAllTabData(12)
    expect(sendMessageMock).toHaveBeenCalledTimes(3)
    expect(await getTabMedia(12)).toEqual([])

    // 3. Both attempts failing -> throws and does NOT directly mutate storage
    await enqueueTabMediaWrite(13, {
      id: 'm-13',
      kind: 'video',
      url: 'https://cdn.example.com/13.mp4',
      source: 'network',
    })
    mockSession.remove.mockClear()
    sendMessageMock
      .mockRejectedValueOnce(new Error('Attempt 1 failed'))
      .mockRejectedValueOnce(new Error('Attempt 2 failed'))

    await expect(clearDynamicMedia(13)).rejects.toThrow(
      /Failed to clear tab storage/,
    )
    expect(mockSession.remove).not.toHaveBeenCalled()
    expect(await getTabMedia(13)).toHaveLength(1)
  })

  it('normalizes query strings accurately for content params, tracking params, order, pathnames, and hashes', () => {
    // YouTube ?v= changes -> distinct routes
    expect(getMeaningfulRouteKey('https://www.youtube.com/watch?v=abc')).not.toBe(
      getMeaningfulRouteKey('https://www.youtube.com/watch?v=xyz'),
    )

    // Tracking-only parameter changes -> identical route
    expect(
      getMeaningfulRouteKey(
        'https://www.youtube.com/watch?v=abc&utm_source=twitter&utm_medium=social&gclid=123&fbclid=456',
      ),
    ).toBe(getMeaningfulRouteKey('https://www.youtube.com/watch?v=abc'))

    // Pathname changes -> distinct routes
    expect(getMeaningfulRouteKey('https://example.com/docs/a')).not.toBe(
      getMeaningfulRouteKey('https://example.com/docs/b'),
    )

    // Hash-only changes -> identical route
    expect(getMeaningfulRouteKey('https://example.com/docs/a#intro')).toBe(
      getMeaningfulRouteKey('https://example.com/docs/a#summary'),
    )

    // Query parameter order changes -> identical route
    expect(getMeaningfulRouteKey('https://example.com/search?q=react&page=2')).toBe(
      getMeaningfulRouteKey('https://example.com/search?page=2&q=react'),
    )
  })

  it('derives safe optional host permission origin patterns', () => {
    expect(getOriginPattern('https://news.example.com/article/1')).toBe(
      'https://news.example.com/*',
    )
    expect(getOriginPattern('chrome://extensions')).toBeNull()
    expect(getOriginPattern('not-a-url')).toBeNull()
  })
})
