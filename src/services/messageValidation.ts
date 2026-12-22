import type { BackgroundMessage } from '../types/inspector'

export function isValidBackgroundMessage(
  msg: unknown,
): msg is BackgroundMessage {
  if (!msg || typeof msg !== 'object') return false
  const record = msg as Record<string, unknown>
  return (
    (record.type === 'GET_DYNAMIC_MEDIA' ||
      record.type === 'CLEAR_DYNAMIC_MEDIA' ||
      record.type === 'CLEAR_TAB_SESSION') &&
    typeof record.tabId === 'number' &&
    Number.isInteger(record.tabId) &&
    record.tabId >= 0
  )
}
