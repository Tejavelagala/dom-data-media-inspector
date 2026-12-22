import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mergeDynamicMedia } from './chromeInspector'
import { isValidBackgroundMessage } from './messageValidation'
import { getOriginPattern } from './permissions'
import {
  clearTabSessionData,
  enqueueTabMediaWrite,
  getTabInspection,
  getTabMedia,
  saveTabInspection,
} from './sessionStorage'
import type { InspectionResult, MediaItem } from '../types/inspector'

function createMockSessionStorage() {
  const store = new Map<string, unknown>()
  return {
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
  beforeEach(() => {
    const mockSession = createMockSessionStorage()
    vi.stubGlobal('chrome', {
      storage: {
        session: mockSession,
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

  it('saves, retrieves, and clears tab inspection data on navigation/close', async () => {
    const sample: InspectionResult = {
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
    }

    await saveTabInspection(7, sample)
    expect(await getTabInspection(7)).toEqual(sample)

    await clearTabSessionData(7)
    expect(await getTabInspection(7)).toBeNull()
    expect(await getTabMedia(7)).toEqual([])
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

  it('derives safe optional host permission origin patterns', () => {
    expect(getOriginPattern('https://news.example.com/article/1')).toBe(
      'https://news.example.com/*',
    )
    expect(getOriginPattern('chrome://extensions')).toBeNull()
    expect(getOriginPattern('not-a-url')).toBeNull()
  })
})
