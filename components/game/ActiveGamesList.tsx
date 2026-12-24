'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { apiGet } from '@/lib/api'
import { cn } from '@/lib/cn'
import { getLastGameCode, peekDeviceId } from '@/lib/device'
import { useT } from '@/lib/i18n/context'
import type {
  ActiveGameStatus,
  ActiveGameSummary,
  ActiveGamesResponse,
} from '@/lib/types'

const DEFAULT_VISIBLE = 2

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface'

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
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

function statusStyle(status: ActiveGameStatus): {
  labelKey: string
  dot: string
  pulse: boolean
  badge: string
  cardBorder: string
} {
  switch (status) {
    case 'flag_found':
      return {
        labelKey: 'landing.status_flag_found',
        dot: 'bg-rose-400',
        pulse: true,
        badge: 'border-rose-400/50 bg-rose-950/80 text-rose-100',
        cardBorder:
          'border-rose-500/60 bg-gradient-to-r from-rose-950/80 via-neutral-900/95 to-neutral-900/95 hover:border-rose-400',
      }
    case 'live':
      return {
        labelKey: 'landing.status_live',
        dot: 'bg-emerald-400',
        pulse: true,
        badge: 'border-emerald-400/50 bg-emerald-950/80 text-emerald-100',
        cardBorder:
          'border-emerald-500/60 bg-gradient-to-r from-emerald-950/85 via-emerald-900/35 to-neutral-900/95 hover:border-emerald-400',
      }
    case 'paused':
      return {
        labelKey: 'landing.status_paused',
        dot: 'bg-amber-400',
        pulse: false,
        badge: 'border-amber-400/50 bg-amber-950/80 text-amber-100',
        cardBorder:
          'border-amber-500/55 bg-gradient-to-r from-amber-950/70 via-neutral-900/95 to-neutral-900/95 hover:border-amber-400',
      }
    case 'setup':
      return {
        labelKey: 'landing.status_setup',
        dot: 'bg-sky-400',
        pulse: false,
        badge: 'border-sky-400/45 bg-sky-950/80 text-sky-100',
        cardBorder:
          'border-sky-500/50 bg-gradient-to-r from-sky-950/70 via-neutral-900/95 to-neutral-900/95 hover:border-sky-400',
      }
    case 'lobby':
    default:
      return {
        labelKey: 'landing.status_lobby',
        dot: 'bg-neutral-300',
        pulse: false,
        badge: 'border-neutral-600/80 bg-neutral-800/90 text-neutral-100',
        cardBorder:
          'border-neutral-700/90 bg-neutral-900/95 hover:border-neutral-500',
      }
  }
}

function formatAge(
  iso: string,
  t: (key: string, tokens?: Record<string, string | number>) => string,
): string {
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return ''
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000))
  if (diffMin < 1) return t('landing.time_just_now')
  if (diffMin < 60) return t('landing.time_minutes_ago', { n: diffMin })
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return t('landing.time_hours_ago', { n: diffHr })
  const diffDays = Math.floor(diffHr / 24)
  return t('landing.time_days_ago', { n: diffDays })
}

export function ActiveGamesList() {
  const t = useT()
  const [games, setGames] = useState<ActiveGameSummary[]>([])
  const [offlineFallbackCode, setOfflineFallbackCode] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [loading, setLoading] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)

  const load = useCallback(() => {
    const deviceId = peekDeviceId()
    if (!deviceId) {
      setGames([])
      setOfflineFallbackCode(null)
      return
    }

    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setLoading(true)

    apiGet<ActiveGamesResponse>(
      `/api/games/active?device_id=${encodeURIComponent(deviceId)}`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (controller.signal.aborted) return
        setGames(res.games)
        setOfflineFallbackCode(null)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setGames([])
        setOfflineFallbackCode(getLastGameCode())
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
  }, [])

  useEffect(() => {
    load()
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) load()
    }
    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      controllerRef.current?.abort()
    }
  }, [load])

  // Offline fallback: if the active-games lookup failed but we have a cached
  // last code, still offer one-tap rejoin plus a retry button.
  if (games.length === 0 && offlineFallbackCode) {
    return (
      <section aria-labelledby="active-games-heading" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2
            id="active-games-heading"
            className="text-xs font-bold uppercase tracking-wider text-amber-200/90"
          >
            {t('landing.active_games_offline')}
          </h2>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className={`min-h-[36px] rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-xs font-semibold text-neutral-100 transition hover:border-neutral-500 disabled:opacity-50 ${focusRing}`}
          >
            {t('landing.active_games_retry')}
          </button>
        </div>
        <Link
          href={`/game/${offlineFallbackCode}`}
          className={`group flex min-h-[72px] items-center gap-3.5 rounded-2xl border border-emerald-500/60 bg-gradient-to-r from-emerald-950/85 via-emerald-900/40 to-neutral-900/95 px-4 py-3.5 shadow-lg shadow-emerald-950/40 transition active:scale-[0.98] hover:border-emerald-400 ${focusRing}`}
        >
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-base font-bold leading-snug text-emerald-50">
              {t('landing.rejoin_game')}
            </span>
            <span className="mt-0.5 block truncate text-xs text-emerald-200/90">
              {t('landing.rejoin_game_desc', { code: offlineFallbackCode })}
            </span>
          </span>
          <span className="shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-950/90 px-2.5 py-1 font-mono text-xs font-bold tracking-widest text-emerald-200">
            {offlineFallbackCode}
          </span>
          <ChevronIcon className="h-5 w-5 shrink-0 text-emerald-300 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </section>
    )
  }

  if (games.length === 0) return null

  const visibleGames = expanded ? games : games.slice(0, DEFAULT_VISIBLE)
  const hiddenCount = Math.max(0, games.length - visibleGames.length)

  return (
    <section aria-labelledby="active-games-heading" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-2">
          <h2
            id="active-games-heading"
            className="text-xs font-bold uppercase tracking-wider text-neutral-300"
          >
            {t('landing.active_games_title')}
          </h2>
          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-emerald-500/20 px-1.5 text-[11px] font-bold tabular-nums text-emerald-200 ring-1 ring-emerald-400/35">
            {games.length}
          </span>
        </div>
      </div>

      <ul className="flex flex-col gap-2.5">
        {visibleGames.map((game) => {
          const style = statusStyle(game.status)
          const age = formatAge(game.started_at ?? game.created_at, t)
          const playersLabel =
            game.player_count === 1
              ? t('landing.active_games_player_one')
              : t('landing.active_games_players', { n: game.player_count })
          const sideLabel =
            game.my_team_side === 'east'
              ? t('landing.side_east')
              : t('landing.side_west')

          return (
            <li key={game.id}>
              <Link
                href={`/game/${game.code}`}
                className={cn(
                  'group flex min-h-[76px] items-center gap-3 rounded-2xl border px-4 py-3.5 shadow-lg shadow-black/40 transition active:scale-[0.98]',
                  style.cardBorder,
                  focusRing,
                )}
              >
                <span className="min-w-0 flex-1 text-left">
                  <span className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-bold tracking-wide',
                        style.badge,
                      )}
                    >
                      <span className="relative flex h-2 w-2" aria-hidden="true">
                        {style.pulse && (
                          <span
                            className={cn(
                              'absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping',
                              style.dot,
                            )}
                          />
                        )}
                        <span className={cn('relative inline-flex h-2 w-2 rounded-full', style.dot)} />
                      </span>
                      <span>{t(style.labelKey)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-100">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'h-2 w-2 rounded-full ring-1 ring-white/30',
                          game.my_team_side === 'east' ? 'bg-team-east' : 'bg-team-west',
                        )}
                      />
                      <span>{sideLabel}</span>
                    </span>
                  </span>

                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-300">
                    <span className="max-w-[11rem] truncate font-medium text-neutral-100">
                      {game.my_player_name}
                    </span>
                    <span aria-hidden="true" className="text-neutral-600">
                      ·
                    </span>
                    <span>{playersLabel}</span>
                    {age && (
                      <>
                        <span aria-hidden="true" className="text-neutral-600">
                          ·
                        </span>
                        <span className="text-neutral-400">{age}</span>
                      </>
                    )}
                  </span>
                </span>

                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-lg border border-white/15 bg-neutral-950/90 px-2.5 py-1 font-mono text-xs font-bold tracking-widest text-white">
                    {game.code}
                  </span>
                  <ChevronIcon className="h-5 w-5 text-neutral-300 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
                </span>
              </Link>
            </li>
          )
        })}
      </ul>

      {games.length > DEFAULT_VISIBLE && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className={`min-h-[44px] w-full rounded-xl border border-neutral-800 bg-neutral-900/70 px-3 py-2 text-xs font-semibold text-neutral-200 transition hover:border-neutral-600 hover:bg-neutral-800/80 ${focusRing}`}
        >
          {expanded
            ? t('landing.active_games_show_less')
            : t('landing.active_games_show_more', { n: hiddenCount })}
        </button>
      )}
    </section>
  )
}
