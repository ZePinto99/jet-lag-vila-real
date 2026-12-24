'use client'

import { useState } from 'react'
import { useT } from '@/lib/i18n/context'
import { buildInviteUrls, copyInviteLink } from '@/lib/share/inviteUrls'

export function LobbyInvitePanel({ gameCode }: { gameCode: string }) {
  const t = useT()
  const [copied, setCopied] = useState<'join' | 'observer' | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)

  async function onCopy(kind: 'join' | 'observer') {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const urls = buildInviteUrls(origin, gameCode)
    const text = kind === 'join' ? urls.join : urls.observer
    const ok = await copyInviteLink(text)
    setCopyFailed(!ok)
    if (ok) {
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 2500)
    }
  }

  return (
    <section
      aria-label={t('lobby.invite_heading')}
      className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/50 p-4"
    >
      <div>
        <h2 className="text-sm font-semibold text-neutral-100">{t('lobby.invite_heading')}</h2>
        <p className="mt-1 text-xs leading-relaxed text-neutral-400">{t('lobby.invite_body')}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => onCopy('join')}
          aria-live="polite"
          className="flex-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-left text-sm font-medium text-amber-100 transition hover:bg-amber-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {copied === 'join' ? t('lobby.invite_copied') : t('lobby.invite_copy_join')}
        </button>
        <button
          type="button"
          onClick={() => onCopy('observer')}
          aria-live="polite"
          className="flex-1 rounded-lg border border-sky-600/40 bg-sky-950/40 px-3 py-2.5 text-left text-sm font-medium text-sky-100 transition hover:bg-sky-950/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {copied === 'observer' ? t('lobby.invite_copied') : t('lobby.invite_copy_observer')}
        </button>
      </div>
      {copyFailed && (
        <p role="status" className="text-xs text-amber-300">
          {t('lobby.invite_copy_failed')}
        </p>
      )}
      <p className="text-xs text-neutral-500">
        <a href="/guide#prep" className="underline-offset-2 hover:text-neutral-300 hover:underline">
          {t('lobby.invite_guide_link')}
        </a>
      </p>
    </section>
  )
}