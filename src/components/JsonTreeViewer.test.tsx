// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JsonTreeViewer } from './JsonTreeViewer'
import type { StructuredJsonEntry } from '../types/inspector'

const nextEntry: StructuredJsonEntry = {
  id: 'next-data',
  source: 'next-data',
  label: '__NEXT_DATA__',
  data: { props: { pageProps: { title: 'Initial' } } },
  rawSize: 48,
}

const jsonLdEntry: StructuredJsonEntry = {
  id: 'jsonld-1',
  source: 'json-ld',
  label: 'JSON-LD (Article)',
  schemaType: 'Article',
  data: { '@type': 'Article', headline: 'Breaking News' },
  rawSize: 52,
}

describe('JsonTreeViewer', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('preserves selection across refreshes and resets cleanly if selected entry disappears', () => {
    const onCopy = vi.fn()
    const { rerender } = render(
      <JsonTreeViewer
        nextData={nextEntry}
        jsonLd={[jsonLdEntry]}
        embeddedJson={[]}
        onCopy={onCopy}
      />,
    )

    // Select JSON-LD entry
    fireEvent.click(screen.getByText('JSON-LD (Article)'))
    expect(screen.getByText('"Breaking News"')).toBeTruthy()

    // Refresh where JSON-LD entry still exists -> selection preserved
    rerender(
      <JsonTreeViewer
        nextData={{
          ...nextEntry,
          data: { props: { pageProps: { title: 'Updated' } } },
        }}
        jsonLd={[
          {
            ...jsonLdEntry,
            data: { '@type': 'Article', headline: 'Updated News' },
          },
        ]}
        embeddedJson={[]}
        onCopy={onCopy}
      />,
    )
    expect(screen.getByText('"Updated News"')).toBeTruthy()

    // Refresh where JSON-LD entry disappears -> falls back to first entry (__NEXT_DATA__)
    rerender(
      <JsonTreeViewer
        nextData={nextEntry}
        jsonLd={[]}
        embeddedJson={[]}
        onCopy={onCopy}
      />,
    )
    expect(screen.getByText('"props":')).toBeTruthy()
  })

  it('renders empty state when no structured JSON entries exist', () => {
    render(
      <JsonTreeViewer
        nextData={null}
        jsonLd={[]}
        embeddedJson={[]}
        onCopy={vi.fn()}
      />,
    )
    expect(screen.getByText('No structured JSON payloads found')).toBeTruthy()
  })

  it('supports debounced search on large nested JSON, expand/collapse, and Raw mode', () => {
    vi.useFakeTimers()
    const largePayload: Record<string, unknown> = {
      items: Array.from({ length: 120 }, (_, i) => ({
        id: i,
        label: i === 77 ? 'target-needle-77' : `item-${i}`,
      })),
    }

    render(
      <JsonTreeViewer
        nextData={{
          id: 'large',
          source: 'next-data',
          label: 'Large Payload',
          data: largePayload,
          rawSize: 4096,
        }}
        jsonLd={[]}
        embeddedJson={[]}
        onCopy={vi.fn()}
      />,
    )

    // Filter with debounce
    const input = screen.getByLabelText('Filter JSON keys or values')
    fireEvent.change(input, { target: { value: 'target-needle-77' } })
    act(() => {
      vi.advanceTimersByTime(160)
    })

    // Expand items array node
    const itemsToggle = screen.getByText('"items":').closest('button')
    expect(itemsToggle?.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(/Object\(2\)/)).toBeTruthy()

    // Toggle Raw mode
    fireEvent.click(screen.getByRole('button', { name: /^Raw$/i }))
    expect(screen.getByText(/"target-needle-77"/)).toBeTruthy()
  })
})
