export type JsonSourceType =
  | 'next-data'
  | 'json-ld'
  | 'embedded-json'
  | 'nuxt-data'
  | 'inline-state'

export interface StructuredJsonEntry {
  id: string
  source: JsonSourceType
  label: string
  scriptId?: string
  mimeType?: string
  schemaType?: string
  data: unknown
  rawSize: number
}

export type MetaGroup = 'open-graph' | 'twitter' | 'standard'

export interface MetaTagEntry {
  group: MetaGroup
  key: string
  value: string
}

export type MediaKind = 'video' | 'stream' | 'image'

export type MediaSource =
  | 'dom'
  | 'srcset'
  | 'css'
  | 'meta'
  | 'network'
  | 'performance'
  | 'structured-data'

export interface MediaItem {
  id: string
  kind: MediaKind
  url: string
  source: MediaSource
  format?: string
  width?: number
  height?: number
  alt?: string
  poster?: string
  isHighRes?: boolean
  mimeType?: string
  sizeBytes?: number
  timestamp?: number
}

export interface PageMetadataSummary {
  url: string
  title: string
  favicon?: string
  inspectedAt: number
  frameworkHints: string[]
}

export interface InspectionResult {
  page: PageMetadataSummary
  nextData: StructuredJsonEntry | null
  jsonLd: StructuredJsonEntry[]
  embeddedJson: StructuredJsonEntry[]
  openGraph: MetaTagEntry[]
  twitterMeta: MetaTagEntry[]
  otherMeta: MetaTagEntry[]
  videosAndStreams: MediaItem[]
  images: MediaItem[]
  dynamicMedia: MediaItem[]
}

export type TabKey =
  | 'overview'
  | 'json'
  | 'metadata'
  | 'media'
  | 'network'

export interface BackgroundMessage {
  type: 'GET_DYNAMIC_MEDIA' | 'CLEAR_DYNAMIC_MEDIA' | 'CLEAR_TAB_SESSION'
  tabId: number
}

export interface DynamicMediaResponse {
  items: MediaItem[]
}
