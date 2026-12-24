'use client'

// Flag-attempt button (rulebook §5.2).
//
// Companion to TagButton — same UX shape, big amber button when enabled. The
// useFlagAttemptButton hook does all the proximity / state checks; this
// component renders the result, asks for confirmation, POSTs to
// /api/games/[id]/attempt-flag, and surfaces a short status line summarising
// the outcome (real / decoy / empty).
//
// On 'real', the realtime games update will flip status to 'flag_found' and
// the parent will swap in the FlagCarrierBanner.
// On 'decoy', the team pays a fixed coin fine, which can put its shared
// balance in debt. Intel cards remain visible.

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import seedLandmarks from '@/data/landmarks.json'
import { apiPost } from '@/lib/api'
import { cn } from '@/lib/cn'
import { getDeviceId } from '@/lib/device'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/context'
import { localizeCatalogField } from '@/lib/i18n/gameCatalog'
import { getFlagAttemptText } from '@/lib/flagChallenges'
import { DECOY_COIN_PENALTY } from '@/lib/gameConstants'
import { useGameStore } from '@/store/gameStore'
import type {
  AttemptFlagRequest,
  AttemptFlagResponse,
  EnemyLandmark,
  FlagAttemptResult,
  GameEvent,
  GpsPosition,
  LandmarkKind,
  SeedLandmark,
} from '@/lib/types'
import { FLAG_ATTEMPT_RADIUS_M, type FlagAttemptDisabledReason } from '@/lib/hooks/useFlagAttemptButton'

const SEED = seedLandmarks as SeedLandmark[]

function landmarkName(ref: string, locale: 'en' | 'pt'): string {
  const fallback = SEED.find((s) => s.id === ref)?.name ?? ref
  return localizeCatalogField(ref, 'name', fallback, locale)
}

interface FlagAttemptButtonProps {
  gameId: string
  myPlayerId: string
  myGpsPos: GpsPosition | null
  meState: {
    enabled: boolean
    visible: boolean
    target: EnemyLandmark | null
    distance_m: number | null
    reason: FlagAttemptDisabledReason
  }
  /** When set (e.g. Full Stop curse active), the button is forced off and this
   *  label is shown as the reason. */
  lockedLabel?: string | null
  onResult?: (result: AttemptFlagResponse) => void
  onPanelOpenChange?: (open: boolean) => void
  showControl?: boolean
  gpsReady?: boolean
  offline?: boolean
  events?: GameEvent[]
  discoveredEnemyKinds?: Record<string, LandmarkKind>
  refresh?: () => void
}

function reasonLabel(reason: FlagAttemptDisabledReason, t: Translate): string {
  switch (reason) {
    case 'no_gps':
      return t('flag_attempt.reason_no_gps')
    case 'respawning':
      return t('flag_attempt.reason_respawning')
    case 'not_live':
      return t('flag_attempt.reason_not_live')
    case 'no_landmark_in_range':
      return t('flag_attempt.reason_out_of_range', {
        m: FLAG_ATTEMPT_RADIUS_M,
      })
    case 'already_discovered':
      return t('flag_attempt.reason_discovered')
    case 'enabled':
    default:
      return ''
  }
}

type ResultTone = 'real' | 'decoy' | 'empty'

type Translate = (key: string, tokens?: Record<string, string | number>) => string

function resultMessage(
  result: FlagAttemptResult,
  t: Translate,
): {
  text: string
  tone: ResultTone
} {
  switch (result) {
    case 'real':
      return { text: t('flag_attempt.toast_real'), tone: 'real' }
    case 'decoy':
      return {
        text: t('flag_attempt.toast_decoy', { c: DECOY_COIN_PENALTY }),
        tone: 'decoy',
      }
    case 'empty':
      return { text: t('flag_attempt.toast_empty'), tone: 'empty' }
  }
}

// Map known server/client error codes to friendly, translated text.
function friendlyAttemptError(
  code: string,
  t: (key: string, tokens?: Record<string, string | number>) => string,
): string {
  const known = new Set([
    'attempts_locked',
    'landmark_locked_out',
    'out_of_geofence',
    'photo_required',
    'photo_upload_failed',
    'receipt_not_found',
  ])
  return known.has(code) ? t(`attempt.err_${code}`) : t('attempt.err_generic')
}

// Upload the attempt photo to the public `flag-attempts` Storage bucket
// (migration 0009) and return its public URL.
async function uploadAttemptPhoto(gameId: string, playerId: string, file: File): Promise<string> {
  const supabase = createClient()
  const ext = (file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `${gameId}/${playerId}-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('flag-attempts').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || 'image/jpeg',
  })
  if (error) throw error
  const { data } = supabase.storage.from('flag-attempts').getPublicUrl(path)
  return data.publicUrl
}

export function FlagAttemptButton({
  gameId,
  myPlayerId,
  myGpsPos,
  meState,
  lockedLabel,
  onResult,
  onPanelOpenChange,
  showControl = true,
  gpsReady = true,
  offline = false,
  events,
  discoveredEnemyKinds,
  refresh,
}: FlagAttemptButtonProps) {
  const { locale, t } = useI18n()
  const eligibilityId = useId()
  const [busy, setBusy] = useState(false)
  const draft = useGameStore((s) =>
    s.flagDraft?.gameId === gameId && s.flagDraft.playerId === myPlayerId ? s.flagDraft : null,
  )
  const setFlagDraft = useGameStore((s) => s.setFlagDraft)
  const finished = useGameStore((s) => s.game?.id === gameId && s.game.status === 'finished')
  const [error, setError] = useState<string | null>(() => (draft?.uploaded ? 'unconfirmed' : null))
  const [lastResult, setLastResult] = useState<{ ref: string; outcome: FlagAttemptResult } | null>(null)
  const inFlight = useRef<number | null>(null)
  const confirming = !!draft
  const pinnedTarget = draft?.target
  const photoFile = draft?.photo
  const answer = draft?.answer ?? ''
  const uploaded = draft?.uploaded
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const locked = Boolean(lockedLabel)
  const { target, distance_m, reason } = meState
  const enabled = meState.enabled && !locked && gpsReady && !offline
  const activeTarget = confirming ? pinnedTarget : target
  const activeDistanceM = !gpsReady || (confirming && target?.ref !== pinnedTarget?.ref) ? null : distance_m
  const targetName = activeTarget ? landmarkName(activeTarget.ref, locale) : ''
  const targetDistanceLabel = activeDistanceM != null ? `${Math.round(activeDistanceM)} m` : ''
  const challenge = activeTarget ? getFlagAttemptText(activeTarget.ref, locale) : null
  const discovered = pinnedTarget && discoveredEnemyKinds?.[pinnedTarget.ref]
  const panelEligible = Boolean(enabled && pinnedTarget && !discovered && target?.ref === pinnedTarget.ref)
  const currentFix = useRef<GpsPosition | null>(null)
  useEffect(() => {
    currentFix.current = panelEligible ? myGpsPos : null
    return () => {
      currentFix.current = null
    }
  }, [panelEligible, myGpsPos])

  useEffect(() => {
    onPanelOpenChange?.(confirming)
  }, [confirming, onPanelOpenChange])

  useEffect(() => {
    if (!confirming) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [confirming])

  const stopRequest = useCallback(() => {
    if (inFlight.current !== null) window.clearTimeout(inFlight.current)
    inFlight.current = null
    setBusy(false)
  }, [])

  useEffect(
    () => () => {
      if (inFlight.current !== null) window.clearTimeout(inFlight.current)
      inFlight.current = null
    },
    [],
  )

  const closePanel = useCallback(() => {
    stopRequest()
    setError(null)
    setFlagDraft(null)
  }, [setFlagDraft, stopRequest])

  useEffect(() => {
    if (finished && confirming) closePanel()
  }, [finished, confirming, closePanel])

  // A successful commit can outlive its HTTP response. Only the same player's
  // exact uploaded proof at this landmark can close this particular draft.
  useEffect(() => {
    if (!uploaded || !pinnedTarget) return
    const receipt = events?.find(
      (e) =>
        e.game_id === gameId &&
        e.type === 'flag_attempt' &&
        e.actor_player_id === myPlayerId &&
        e.payload.landmark_ref === pinnedTarget.ref &&
        e.payload.photo_url === uploaded,
    )
    const outcome = receipt?.payload.result
    if (outcome !== 'real' && outcome !== 'decoy' && outcome !== 'empty') return
    setLastResult({ outcome, ref: pinnedTarget.ref })
    closePanel()
    refresh?.()
  }, [events, uploaded, pinnedTarget, gameId, myPlayerId, closePanel, refresh])

  function openPanel() {
    if (!enabled || busy || !target) return
    setError(null)
    setLastResult(null)
    setFlagDraft({ gameId, playerId: myPlayerId, target, photo: null, answer: '', uploaded: null })
    // Fire-and-forget: signal the start so the defending team + attacker's
    // team-mates get a toast (P2-5). A cancelled panel is a feint — fine.
    apiPost(`/api/games/${gameId}/attempt-start`, {
      device_id: getDeviceId(),
      player_id: myPlayerId,
      landmark_ref: target.ref,
      pos: myGpsPos,
    }).catch(() => {})
  }

  // After an interrupted response the original result may be older than
  // live-state's 50 events. This lookup cannot create an attempt.
  const checkReceipt = Boolean(uploaded && !panelEligible)
  async function doAttempt() {
    if (!draft || !pinnedTarget || offline || inFlight.current !== null) return
    if (!checkReceipt && (!panelEligible || !myGpsPos)) return
    if (!photoFile) {
      setError('photo_required')
      return
    }
    setBusy(true)
    setError(null)
    setLastResult(null)

    let photoUrl = uploaded
    // Mobile fetches can remain pending indefinitely after a network switch.
    // Ignore late responses once this request times out or its ledger event wins.
    const request = window.setTimeout(() => {
      stopRequest()
      setError(photoUrl ? 'unconfirmed' : 'photo_upload_failed')
      if (photoUrl) refresh?.()
    }, 45_000)
    inFlight.current = request
    try {
      if (!photoUrl) {
        photoUrl = await uploadAttemptPhoto(gameId, myPlayerId, photoFile)
        if (inFlight.current !== request) return
        setFlagDraft({ ...draft, uploaded: photoUrl })
      }
      // The player may have moved or lost GPS while the camera file uploaded.
      const proof = {
        device_id: getDeviceId(),
        player_id: myPlayerId,
        landmark_ref: pinnedTarget.ref,
        photo_url: photoUrl,
      }
      const fix = currentFix.current
      if (!checkReceipt && !fix) {
        setError('unconfirmed')
        return
      }
      const body =
        checkReceipt || !fix
          ? { ...proof, receipt_only: true }
          : ({
              ...proof,
              pos: fix,
              ...(answer.trim() ? { answer: answer.trim() } : {}),
            } satisfies AttemptFlagRequest)
      const res = await apiPost<AttemptFlagResponse>(`/api/games/${gameId}/attempt-flag`, body)
      if (inFlight.current !== request) return
      if (!['real', 'empty', 'decoy'].includes(res.result)) throw new Error('unconfirmed')
      if (res.receipt) {
        // Restore discovery and the original lockout, not a new notification.
        useGameStore.getState().appendEvent(res.receipt)
      }
      setLastResult({ outcome: res.result, ref: pinnedTarget.ref })
      closePanel()
      // A receipt proves the attempt, not current possession, coins or respawn.
      refresh?.()
      onResult?.(res)
    } catch (err) {
      if (inFlight.current !== request) return
      if (photoUrl) refresh?.()
      setError(!photoUrl ? 'photo_upload_failed' : err instanceof Error ? err.message : 'unknown_error')
    } finally {
      if (inFlight.current === request) stopRequest()
    }
  }

  const result = lastResult
    ? {
        ...resultMessage(lastResult.outcome, t),
        name: landmarkName(lastResult.ref, locale),
      }
    : null
  const approaching =
    !confirming &&
    meState.visible &&
    !meState.enabled &&
    reason === 'no_landmark_in_range' &&
    target != null &&
    distance_m != null

  return (
    <div className="pointer-events-none flex w-full max-w-sm shrink-0 flex-col items-center gap-1.5">
      <div hidden={!showControl} className="w-full text-center">
        {approaching ? (
          <div className="rounded-full border border-amber-500/40 bg-neutral-950/90 px-4 py-2 text-center text-xs font-medium text-amber-100 shadow-lg backdrop-blur">
            {lockedLabel
              ? lockedLabel
              : t('flag_attempt.approaching', {
                  name: targetName,
                  m: Math.round(distance_m),
                })}
          </div>
        ) : draft && pinnedTarget && challenge ? (
          <div className="pointer-events-auto flex w-full flex-col gap-2 rounded-2xl bg-neutral-950/95 p-3 shadow-lg ring-1 ring-amber-500/40">
            <div>
              <p className="text-sm font-semibold text-amber-100">{challenge.title}</p>
              <p className="mt-0.5 text-xs uppercase tracking-wider text-neutral-200">
                {targetName}
                {targetDistanceLabel && ` · ${targetDistanceLabel}`}
              </p>
            </div>
            <p className="text-xs leading-snug text-neutral-200">{challenge.task}</p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (!file) return
                setError(null)
                setFlagDraft({ ...draft, photo: file, uploaded: null })
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
              className={cn(
                'w-full rounded-xl border px-3 py-2 text-xs font-medium transition disabled:opacity-50',
                photoFile
                  ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-200'
                  : 'border-neutral-700 bg-neutral-900 text-neutral-200 hover:border-neutral-600',
              )}
            >
              {photoFile ? `✓ ${photoFile.name.slice(0, 28)}` : t('flag_attempt.take_photo')}
            </button>

            {challenge.question && (
              <input
                type="text"
                value={answer}
                onChange={(e) => setFlagDraft({ ...draft, answer: e.target.value })}
                placeholder={challenge.question}
                disabled={busy}
                aria-label={challenge.question}
                className="min-h-12 w-full rounded-xl border border-neutral-500 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-200 focus:border-amber-500 focus:outline-none"
              />
            )}

            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={closePanel}
                disabled={busy}
                className="flex-1 rounded-xl bg-neutral-800 px-4 py-3 text-sm font-semibold uppercase tracking-wider text-neutral-300 transition hover:bg-neutral-700 disabled:opacity-50"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={doAttempt}
                aria-describedby={eligibilityId}
                disabled={busy || offline || !photoFile || (!panelEligible && !checkReceipt)}
                className="min-h-12 flex-1 rounded-xl bg-amber-500 px-2 py-3 text-sm font-semibold text-neutral-950 shadow-lg shadow-amber-900/40 transition hover:bg-amber-400 disabled:bg-neutral-700 disabled:text-white"
              >
                {busy
                  ? t('common.submitting')
                  : checkReceipt
                    ? t('recovery.check_photo')
                    : error
                      ? t('recovery.retry')
                      : t('common.submit')}
              </button>
            </div>
            <p id={eligibilityId} aria-live="polite" className="text-center text-xs text-amber-200 empty:sr-only">
              {panelEligible
                ? null
                : offline
                  ? t('recovery.offline')
                  : locked
                    ? lockedLabel
                    : discovered
                      ? t('flag_attempt.reason_discovered')
                      : !gpsReady || reason === 'no_gps'
                        ? t('flag_attempt.reacquiring')
                        : target && target.ref !== pinnedTarget.ref
                          ? t('recovery.return_target', { name: targetName })
                          : reasonLabel(reason, t)}
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={openPanel}
            disabled={!enabled || busy}
            className={cn(
              'pointer-events-auto w-full rounded-2xl px-6 py-4 text-base font-semibold uppercase tracking-wider shadow-lg transition focus:outline-none',
              enabled
                ? 'bg-amber-500 text-neutral-950 shadow-amber-900/40 hover:bg-amber-400 focus-visible:ring-2 focus-visible:ring-amber-200'
                : 'cursor-not-allowed bg-neutral-800 text-neutral-200 shadow-none',
            )}
            aria-label={
              enabled
                ? t('flag_attempt.aria_target', {
                    name: targetName,
                    distance: targetDistanceLabel,
                  })
                : t('flag_attempt.aria_disabled')
            }
          >
            {enabled
              ? t('flag_attempt.button_enabled', {
                  name: targetName,
                  m: Math.round(distance_m ?? 0),
                })
              : t('flag_attempt.button_disabled')}
          </button>
        )}
        {!enabled && !approaching && !confirming && (
          <p className="rounded bg-neutral-950 px-2 py-0.5 text-xs text-neutral-200">
            {offline ? t('recovery.offline') : locked ? lockedLabel : reasonLabel(reason, t)}
          </p>
        )}
      </div>
      <div
        className={cn(
          result ? 'pointer-events-auto rounded px-3 py-2 text-sm font-medium' : 'sr-only',
          result?.tone === 'real' && 'bg-emerald-950 text-emerald-100',
          result?.tone === 'decoy' && 'bg-red-950 text-red-200',
          result?.tone === 'empty' && 'bg-neutral-900 text-neutral-100',
        )}
      >
        <span role="status">{result && `${result.name} · ${result.text}`}</span>
        {result && (
          <button type="button" className="ml-2 min-h-12 px-2 underline" onClick={() => setLastResult(null)}>
            {t('common.dismiss')}
          </button>
        )}
      </div>
      {error && confirming && (
        <p role="alert" className="rounded bg-red-950/95 px-2 py-1 text-xs text-red-200">
          {showControl ? friendlyAttemptError(error, t) : t('recovery.retry_map')}
        </p>
      )}
    </div>
  )
}
