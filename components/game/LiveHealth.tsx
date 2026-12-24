'use client'

import { useT } from '@/lib/i18n/context'
import { isPositionFresh } from '@/lib/geo/positionFreshness'
import type { PlayAreaState } from '@/lib/geo/playArea'
import type { GpsPosition } from '@/lib/types'

export function gpsHealth(
  enabled: boolean, position: GpsPosition | null, error: string | null, now: number,
  area: PlayAreaState | null,
) {
  if (!enabled) return 'off'
  if (error === 'gps_permission_denied') return 'denied'
  if (error === 'gps_unsupported') return 'unsupported'
  if (error) return 'unavailable'
  if (!position) return 'acquiring'
  if (!isPositionFresh(position.updated_at, now)) return 'stale'
  if (!area) return 'uncertain'
  return 'fresh'
}

export function LiveHealth({
  health, position, connection, positionsConnected = true, retryGps, refresh,
}: {
  health: ReturnType<typeof gpsHealth>
  position: GpsPosition | null
  connection: 'online' | 'reconnecting' | 'offline'
  positionsConnected?: boolean
  retryGps: () => void
  refresh: () => void
}) {
  const t = useT()
  const retryable = ['denied', 'stale', 'unavailable', 'uncertain'].includes(health)
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 bg-neutral-900 px-3 py-1 text-xs">
      <span role="status" className={health === 'fresh' ? 'sr-only' : 'text-amber-200'}>
        {t(`recovery.gps_${health}`)}
      </span>
      {health === 'fresh' && position && (
        // Avoid announcing every small accuracy change while walking.
        <span className="text-emerald-200">GPS · {t('settings.gps_accuracy', { m: Math.round(position.accuracy) })}</span>
      )}
      {retryable && (
        <button type="button" className="min-h-12 px-2 font-medium underline" onClick={retryGps}>
          {t('recovery.retry_gps')}
        </button>
      )}
      {connection === 'online' && !positionsConnected && (
        <span role="status" className="text-amber-200">{t('recovery.positions')}</span>
      )}
      {connection !== 'online' && (
        <span role="status" className="text-amber-200">
          {t(`recovery.${connection}`)}{' '}
          {connection === 'reconnecting' && (
            <button type="button" className="min-h-12 px-2 underline" onClick={refresh}>{t('recovery.retry')}</button>
          )}
        </span>
      )}
    </div>
  )
}
