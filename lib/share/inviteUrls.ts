export function buildInviteUrls(origin: string, gameCode: string) {
  const code = encodeURIComponent(gameCode)
  const base = origin.replace(/\/$/, '')
  return {
    join: `${base}/game/join?code=${code}`,
    observer: `${base}/observer/${code}`,
  }
}

export async function copyInviteLink(text: string): Promise<boolean> {
  if (!text) return false
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}