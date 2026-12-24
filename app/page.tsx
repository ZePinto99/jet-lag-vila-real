'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n/context'
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher'
import { VilaRealBanner } from '@/components/art/VilaRealBanner'
import { getLastGameCode } from '@/lib/device'

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface'

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M7.5 4.75L12.75 10L7.5 15.25"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function FlagIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M6 20V4.5M6 5.25C8.5 3.75 11.5 6.75 14 5.25C15.5 4.35 17 4.25 18.5 4.85V13.1C17 12.5 15.5 12.6 14 13.5C11.5 15 8.5 12 6 13.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function JoinTicketIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M15 4.5H17.5C18.6 4.5 19.5 5.4 19.5 6.5V17.5C19.5 18.6 18.6 19.5 17.5 19.5H15M10.5 16L14.5 12M14.5 12L10.5 8M14.5 12H4.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function GuideBookIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M4.5 6.5C4.5 5.4 5.4 4.5 6.5 4.5H10.5C11.33 4.5 12 5.17 12 6V19.5C12 18.67 11.33 18 10.5 18H6.5C5.4 18 4.5 17.1 4.5 16V6.5Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M19.5 6.5C19.5 5.4 18.6 4.5 17.5 4.5H13.5C12.67 4.5 12 5.17 12 6V19.5C12 18.67 12.67 18 13.5 18H17.5C18.6 18 19.5 17.1 19.5 16V6.5Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PlayersIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <circle cx="7.5" cy="6.5" r="2.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M3.25 15.25C3.7 12.95 5.4 11.5 7.5 11.5C9.6 11.5 11.3 12.95 11.75 15.25"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="13.5" cy="7.25" r="2" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M13.5 11.5C15.1 11.5 16.4 12.55 16.85 14.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

function CompassWalkIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <circle cx="10" cy="10" r="7.25" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M12.8 7.2L11.15 11.15L7.2 12.8L8.85 8.85L12.8 7.2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function HomePage() {
  const t = useT()
  // Read the last game code after mount to avoid an SSR/CSR hydration mismatch.
  const [lastCode, setLastCode] = useState<string | null>(null)
  useEffect(() => {
    setLastCode(getLastGameCode())
  }, [])

  return (
    <main className="relative mx-auto flex min-h-[100dvh] w-full max-w-md flex-col overflow-x-clip bg-surface pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      {/* Subtle warm sunlight glow behind the hero fold */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(251,191,36,0.16),transparent_70%)]"
      />

      {/* Illustrated Vila Real hero */}
      <header className="relative overflow-hidden rounded-b-[2rem] shadow-2xl shadow-black/70 ring-1 ring-white/10">
        <VilaRealBanner className="h-60 sm:h-64" />

        {/* Top bar: location pill + language toggle, safe-area aware */}
        <div className="absolute inset-x-0 top-[max(env(safe-area-inset-top),0.75rem)] flex items-center justify-between px-4">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-black/20 bg-neutral-950/75 px-3 py-1 text-[11px] font-semibold tracking-wide text-amber-100 shadow-md backdrop-blur-md">
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              <span className="h-2 w-2 rounded-full bg-team-west ring-1 ring-white/40" />
              <span className="h-2 w-2 rounded-full bg-team-east ring-1 ring-white/40" />
            </span>
            <span>Vila Real, PT</span>
          </span>
          <LanguageSwitcher className="border-black/30 bg-neutral-950/80 shadow-md backdrop-blur-md" />
        </div>

        {/* Bottom gradient scrim blending artwork into the dark surface */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-neutral-950 via-neutral-950/75 to-transparent"
        />
        <div className="absolute inset-x-0 bottom-0 px-5 pb-5">
          <h1 className="text-[1.875rem] font-extrabold leading-tight tracking-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
            Jet Lag: Vila Real
          </h1>
          <p className="mt-1 text-sm font-medium leading-snug text-amber-100/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
            {t('landing.tagline')}
          </p>
        </div>
      </header>

      {/* At-a-glance adventure strip */}
      <ul
        aria-label="Game highlights"
        className="relative z-10 grid grid-cols-3 gap-2 px-5 pt-4 text-xs font-medium text-neutral-200"
      >
        <li className="flex items-center justify-center gap-1.5 rounded-xl border border-neutral-800/90 bg-neutral-900/85 px-2 py-2 text-center shadow-sm">
          <PlayersIcon className="h-4 w-4 shrink-0 text-amber-300" />
          <span className="truncate">{t('landing.fact_players')}</span>
        </li>
        <li className="flex items-center justify-center gap-1.5 rounded-xl border border-neutral-800/90 bg-neutral-900/85 px-2 py-2 text-center shadow-sm">
          <CompassWalkIcon className="h-4 w-4 shrink-0 text-emerald-300" />
          <span className="truncate">{t('landing.fact_walking')}</span>
        </li>
        <li className="flex items-center justify-center gap-1.5 rounded-xl border border-neutral-800/90 bg-neutral-900/85 px-2 py-2 text-center shadow-sm">
          <span className="inline-flex shrink-0 items-center -space-x-0.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-team-west ring-1 ring-neutral-950" />
            <span className="h-2.5 w-2.5 rounded-full bg-team-east ring-1 ring-neutral-950" />
          </span>
          <span className="truncate">{t('landing.fact_teams')}</span>
        </li>
      </ul>

      {/* Action deck */}
      <nav
        aria-label="Main menu"
        className="relative z-10 flex flex-1 flex-col gap-3.5 px-5 pt-5"
      >
        {lastCode && (
          <Link
            href={`/game/${lastCode}`}
            className={`group flex min-h-[72px] items-center gap-3.5 rounded-2xl border border-emerald-500/60 bg-gradient-to-r from-emerald-950/90 via-emerald-900/45 to-neutral-900/90 px-4 py-3.5 shadow-lg shadow-emerald-950/40 transition active:scale-[0.98] hover:border-emerald-400 ${focusRing}`}
          >
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/30"
            >
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
              </span>
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-base font-bold leading-snug text-emerald-50">
                {t('landing.rejoin_game')}
              </span>
              <span className="mt-0.5 block truncate text-xs text-emerald-200/90">
                {t('landing.rejoin_game_desc', { code: lastCode })}
              </span>
            </span>
            <span className="shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-950/90 px-2.5 py-1 font-mono text-xs font-bold tracking-widest text-emerald-200">
              {lastCode}
            </span>
            <ChevronIcon className="h-5 w-5 shrink-0 text-emerald-300 transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}

        {/* Primary daylight CTA: Join game */}
        <Link
          href="/game/join"
          className={`group flex min-h-[76px] items-center gap-3.5 rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-orange-500 px-4 py-4 text-neutral-950 shadow-lg shadow-amber-900/35 ring-1 ring-amber-200/70 transition active:scale-[0.98] hover:from-amber-300 hover:via-amber-400 hover:to-orange-400 ${focusRing}`}
        >
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-950/15 text-neutral-950"
          >
            <JoinTicketIcon className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-lg font-extrabold leading-tight tracking-tight text-neutral-950">
              {t('landing.join_game')}
            </span>
            <span className="mt-0.5 block text-xs font-semibold leading-snug text-neutral-900/85">
              {t('landing.join_game_desc')}
            </span>
          </span>
          <ChevronIcon className="h-5 w-5 shrink-0 text-neutral-950/80 transition-transform group-hover:translate-x-0.5" />
        </Link>

        {/* Secondary play CTA: Create game */}
        <Link
          href="/game/new"
          className={`group flex min-h-[72px] items-center gap-3.5 rounded-2xl border border-neutral-700/90 bg-neutral-900/95 px-4 py-3.5 text-white shadow-md shadow-black/40 transition active:scale-[0.98] hover:border-amber-400/60 hover:bg-neutral-800/90 ${focusRing}`}
        >
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25"
          >
            <FlagIcon className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-base font-bold leading-snug text-white">
              {t('landing.create_game')}
            </span>
            <span className="mt-0.5 block text-xs leading-snug text-neutral-300">
              {t('landing.create_game_desc')}
            </span>
          </span>
          <ChevronIcon className="h-5 w-5 shrink-0 text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-amber-300" />
        </Link>

        {/* Compact companion reference: How to play */}
        <Link
          href="/guide"
          className={`group mt-auto flex min-h-[60px] items-center gap-3 rounded-2xl border border-sky-700/60 bg-sky-950/35 px-4 py-3 text-sky-100 transition active:scale-[0.98] hover:border-sky-500/70 hover:bg-sky-950/60 ${focusRing}`}
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/25"
          >
            <GuideBookIcon className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-sm font-semibold leading-snug text-sky-100">
              {t('landing.player_guide')}
            </span>
            <span className="mt-0.5 block text-xs leading-snug text-sky-200/85">
              {t('landing.player_guide_desc')}
            </span>
          </span>
          <ChevronIcon className="h-4 w-4 shrink-0 text-sky-300/80 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </nav>
    </main>
  )
}
