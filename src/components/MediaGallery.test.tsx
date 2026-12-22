// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MediaGallery } from './MediaGallery'
import type { MediaItem } from '../types/inspector'

describe('MediaGallery', () => {
  afterEach(() => {
    cleanup()
  })

  it('shows broken-image fallback on image load error and for missing URLs', () => {
    const images: MediaItem[] = [
      {
        id: 'img-1',
        kind: 'image',
        url: 'https://cdn.example.com/broken.jpg',
        source: 'dom',
        alt: 'Broken Photo',
      },
      {
        id: 'img-2',
        kind: 'image',
        url: '',
        source: 'dom',
        alt: 'Missing URL Photo',
      },
    ]

    render(
      <MediaGallery
        videosAndStreams={[]}
        images={images}
        pageUrl="https://example.com"
        searchQuery=""
        onCopy={vi.fn()}
      />,
    )

    // img-2 already has empty URL -> 1 fallback initially
    expect(screen.getAllByText('Preview unavailable')).toHaveLength(1)

    // Trigger onError on img-1 -> now 2 fallbacks
    const imgEl = screen.getByAltText('Broken Photo')
    fireEvent.error(imgEl)
    expect(screen.getAllByText('Preview unavailable')).toHaveLength(2)
  })

  it('displays accurate truncation count when images exceed 90 and updates on search', () => {
    const manyImages: MediaItem[] = Array.from({ length: 105 }, (_, i) => ({
      id: `img-${i}`,
      kind: 'image',
      url: `https://cdn.example.com/pic-${i}.jpg`,
      source: 'dom',
      alt: i < 5 ? 'Featured' : `Item ${i}`,
    }))

    const { rerender } = render(
      <MediaGallery
        videosAndStreams={[]}
        images={manyImages}
        pageUrl="https://example.com"
        searchQuery=""
        onCopy={vi.fn()}
      />,
    )

    expect(screen.getByText('Showing 90 of 105 images')).toBeTruthy()

    // Filtering down to 5 matches hides truncation notice
    rerender(
      <MediaGallery
        videosAndStreams={[]}
        images={manyImages}
        pageUrl="https://example.com"
        searchQuery="Featured"
        onCopy={vi.fn()}
      />,
    )
    expect(screen.queryByText(/Showing 90 of/)).toBeNull()
  })

  it('renders empty state when no media matches and blocks unsafe external link schemes', () => {
    const unsafeVideo: MediaItem = {
      id: 'v-blob',
      kind: 'video',
      url: 'blob:https://example.com/1234',
      source: 'dom',
      format: 'mp4',
    }

    const { rerender } = render(
      <MediaGallery
        videosAndStreams={[unsafeVideo]}
        images={[]}
        pageUrl="https://example.com"
        searchQuery=""
        onCopy={vi.fn()}
      />,
    )

    // blob: URL must NOT render an external <a href> link
    expect(screen.queryByTitle('Open in new tab')).toBeNull()

    rerender(
      <MediaGallery
        videosAndStreams={[]}
        images={[]}
        pageUrl="https://example.com"
        searchQuery="nothing"
        onCopy={vi.fn()}
      />,
    )
    expect(screen.getByText('No media items match your filter')).toBeTruthy()
  })
})
