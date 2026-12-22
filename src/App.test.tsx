// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { InspectionResult } from './types/inspector'

const mockInspectionResult: InspectionResult = {
  page: {
    url: 'https://example.com/watch',
    title: 'Sample Video & Data Page',
    inspectedAt: 1700000000000,
    frameworkHints: ['Next.js', 'JSON-LD'],
  },
  nextData: {
    id: 'next-data',
    source: 'next-data',
    label: '__NEXT_DATA__',
    data: { props: { pageProps: { title: 'Hello Next' } } },
    rawSize: 54,
  },
  jsonLd: [
    {
      id: 'jsonld-1',
      source: 'json-ld',
      label: 'JSON-LD (VideoObject)',
      schemaType: 'VideoObject',
      data: { '@type': 'VideoObject', name: 'Demo Clip' },
      rawSize: 48,
    },
  ],
  embeddedJson: [],
  openGraph: [{ group: 'open-graph', key: 'og:title', value: 'OG Demo Title' }],
  twitterMeta: [{ group: 'twitter', key: 'twitter:card', value: 'player' }],
  otherMeta: [{ group: 'standard', key: 'canonical', value: 'https://example.com/watch' }],
  videosAndStreams: [
    {
      id: 'vid-1',
      kind: 'stream',
      url: 'https://cdn.example.com/live/master.m3u8',
      source: 'dom',
      format: 'm3u8',
    },
  ],
  images: [
    {
      id: 'img-1',
      kind: 'image',
      url: 'https://cdn.example.com/poster.jpg',
      source: 'dom',
      format: 'jpg',
      width: 1920,
      height: 1080,
      isHighRes: true,
    },
  ],
  dynamicMedia: [
    {
      id: 'net-1',
      kind: 'video',
      url: 'https://cdn.example.com/chunk.mp4',
      source: 'network',
      format: 'mp4',
      mimeType: 'video/mp4',
      sizeBytes: 204800,
    },
  ],
}

const mockInspectActiveTab = vi.fn()
const mockClearDynamicMedia = vi.fn()
const mockExportAsJsonFile = vi.fn()
const mockHasOriginPermission = vi.fn()
const mockRequestOriginPermission = vi.fn()

vi.mock('./services/chromeInspector', () => ({
  inspectActiveTab: (...args: unknown[]) => mockInspectActiveTab(...args),
  clearDynamicMedia: (...args: unknown[]) => mockClearDynamicMedia(...args),
  exportAsJsonFile: (...args: unknown[]) => mockExportAsJsonFile(...args),
  downloadMediaUrl: vi.fn(),
}))

vi.mock('./services/permissions', () => ({
  hasOriginPermission: (...args: unknown[]) => mockHasOriginPermission(...args),
  requestOriginPermission: (...args: unknown[]) =>
    mockRequestOriginPermission(...args),
}))

describe('App popup UI', () => {
  const writeTextMock = vi.fn(async () => undefined)

  beforeEach(() => {
    vi.clearAllMocks()
    mockInspectActiveTab.mockResolvedValue({
      tabId: 1,
      result: mockInspectionResult,
    })
    mockClearDynamicMedia.mockResolvedValue(undefined)
    mockHasOriginPermission.mockResolvedValue(false)
    mockRequestOriginPermission.mockResolvedValue(true)
    Object.assign(navigator, {
      clipboard: {
        writeText: writeTextMock,
      },
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('renders overview, navigates tabs, copies JSON and yt-dlp command, and exports', async () => {
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText('Sample Video & Data Page')).toBeTruthy()
    })

    // Export button
    fireEvent.click(screen.getByTitle('Export complete JSON report'))
    expect(mockExportAsJsonFile).toHaveBeenCalledTimes(1)

    // Navigate to JSON & Data tab
    fireEvent.click(screen.getByRole('button', { name: /JSON & Data/i }))
    expect(screen.getByText('__NEXT_DATA__')).toBeTruthy()

    // Copy JSON
    fireEvent.click(screen.getByRole('button', { name: /^Copy$/i }))
    expect(writeTextMock).toHaveBeenCalledWith(
      JSON.stringify(mockInspectionResult.nextData?.data, null, 2),
    )

    // Filter JSON & expand nested node
    const filterInput = screen.getByPlaceholderText('Filter keys or values...')
    fireEvent.change(filterInput, { target: { value: 'Hello Next' } })
    fireEvent.click(screen.getByText('"pageProps":'))
    expect(screen.getByText('"Hello Next"')).toBeTruthy()

    // Navigate to Metadata tab
    fireEvent.click(screen.getByRole('button', { name: /^Metadata/i }))
    expect(screen.getAllByText('OG Demo Title').length).toBeGreaterThanOrEqual(1)

    // Navigate to Media tab and copy yt-dlp command
    fireEvent.click(screen.getByRole('button', { name: /^Media/i }))
    fireEvent.click(screen.getByTitle('Copy yt-dlp command'))
    expect(writeTextMock).toHaveBeenCalledWith(
      'yt-dlp --referer "https://example.com/watch" "https://cdn.example.com/live/master.m3u8"',
    )

    // Filter High-Res Images
    fireEvent.click(screen.getByRole('button', { name: /High-Res Images/i }))
    expect(screen.getByText('1920×1080')).toBeTruthy()

    // Navigate to Dynamic tab and authorize site
    fireEvent.click(screen.getByRole('button', { name: /^Dynamic/i }))
    expect(screen.getByText(/Authorize Site/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Authorize Site/i }))
    await waitFor(() => {
      expect(mockRequestOriginPermission).toHaveBeenCalledWith(
        'https://example.com/watch',
      )
    })

    // Clear inspection data
    fireEvent.click(screen.getByTitle('Clear inspection data'))
    await waitFor(() => {
      expect(screen.getByText('Inspection data cleared')).toBeTruthy()
    })
  })

  it('displays error state cleanly when inspection fails', async () => {
    mockInspectActiveTab.mockRejectedValueOnce(
      new Error('Cannot inspect restricted page (chrome://).'),
    )
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText('Inspection Unavailable')).toBeTruthy()
      expect(
        screen.getByText('Cannot inspect restricted page (chrome://).'),
      ).toBeTruthy()
    })
  })

  it('supports Raw JSON toggle, metadata search empty state, and Dynamic kind filters + Clear', async () => {
    mockHasOriginPermission.mockResolvedValueOnce(true)
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText('Sample Video & Data Page')).toBeTruthy()
    })

    // Raw JSON toggle
    fireEvent.click(screen.getByRole('button', { name: /JSON & Data/i }))
    fireEvent.click(screen.getByRole('button', { name: /^Raw$/i }))
    expect(screen.getByText(/"Hello Next"/)).toBeTruthy()

    // Metadata search empty state
    fireEvent.click(screen.getByRole('button', { name: /^Metadata/i }))
    const searchInput = screen.getByPlaceholderText('Search...')
    fireEvent.change(searchInput, { target: { value: 'nonexistent-xyz' } })
    expect(screen.getByText('No matching metadata tags')).toBeTruthy()
    fireEvent.change(searchInput, { target: { value: '' } })

    // Dynamic tab filters & Clear
    fireEvent.click(screen.getByRole('button', { name: /^Dynamic/i }))
    expect(screen.getByText('https://cdn.example.com/chunk.mp4')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^image$/i }))
    expect(
      screen.getByText('No dynamic media requests captured'),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^all$/i }))
    const clearButtons = screen.getAllByRole('button', { name: /^Clear$/i })
    fireEvent.click(clearButtons[1])
    await waitFor(() => {
      expect(mockClearDynamicMedia).toHaveBeenCalledWith(1)
    })
  })
})
