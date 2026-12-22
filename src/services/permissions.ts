export function getOriginPattern(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return `${parsed.origin}/*`
  } catch {
    return null
  }
}

export async function hasOriginPermission(url: string): Promise<boolean> {
  const pattern = getOriginPattern(url)
  if (!pattern || !chrome.permissions?.contains) return false
  return chrome.permissions.contains({ origins: [pattern] })
}

export async function requestOriginPermission(url: string): Promise<boolean> {
  const pattern = getOriginPattern(url)
  if (!pattern || !chrome.permissions?.request) return false
  return chrome.permissions.request({ origins: [pattern] })
}
