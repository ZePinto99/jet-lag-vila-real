'use client'

// Leaflet game map for the live phase.
//
// Round own candidates and numbered enemy pins keep the same shapes for
// both teams. Colour identifies West/East, never a hidden flag assignment.
//
// MUST be dynamic-imported by the parent with `ssr: false` — Leaflet touches
// `window` during module init.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import styles from './GameMap.module.css'
import {
  MapContainer,
  CircleMarker,
  Circle,
  Marker,
  Pane,
  Polygon,
  Tooltip,
  Popup,
  useMap,
  useMapEvents,
} from 'react-leaflet'

import seedLandmarks from '@/data/landmarks.json'
import { LibertyBasemap } from '@/components/map/LibertyBasemap'
import { MapNavigationBarrier } from '@/components/map/MapNavigationBarrier'
import { useI18n } from '@/lib/i18n/context'
import { localizeCatalogField } from '@/lib/i18n/gameCatalog'
import { DEFENSE_ZONE_RADIUS_M, isInDefenseZone } from '@/lib/geo/zones'
import { radarPingVisible } from '@/lib/geo/radar'
import { isPositionFresh } from '@/lib/geo/positionFreshness'
import type { ChallengeMarker } from '@/lib/hooks/useActiveChallenges'
import type { EnemyLandmarkLock } from '@/lib/hooks/useEnemyLandmarkLocks'
import {
  getOutOfBoundsOverlay,
  getIntelOverlays,
  type MapOverlay,
} from '@/lib/intel/overlays'
import {
  getMapDisplayPosition,
  getPlayAreaBounds,
  getPlayAreaNavigationBounds,
  getPlayAreaStateForGps,
  PLAY_AREA_CENTRE,
  PLAY_AREA_MAP_MIN_ZOOM,
  PLAY_AREA_RADIUS_M,
  type MapDisplayPosition,
  type PlayAreaState,
} from '@/lib/geo/playArea'
import type { Card as IntelCard } from '@/lib/types'
import type {
  EnemyLandmark,
  GpsPosition,
  Landmark,
  LandmarkKind,
  PresencePayload,
  SeedLandmark,
  Team,
  TeamSide,
} from '@/lib/types'

const SEED_LANDMARKS = seedLandmarks as SeedLandmark[]

// Team-keyed landmark fill colour. This is the primary visual cue ("which
// team's pool is this landmark in"). Kind is revealed via popup.
const TEAM_COLOR: Record<TeamSide, string> = {
  west: '#3b82f6', // blue-500
  east: '#ec4899', // pink-500
}
const NEUTRAL_COLOR = '#737373' // neutral-500
const ME_COLOR = '#22d3ee' // cyan-400 — high-contrast vs both team colours
const TINT_OPACITY = 0.3

const RADIUS = {
  neutral: 8,
  home: 16,
  candidate: 12,
  other: 8,
  me: 11,
} as const

interface GameMapProps {
  myTeamLandmarks: Landmark[]
  enemyLandmarks: EnemyLandmark[]
  myTeam: Team
  enemyTeam: Team
  myGps: GpsPosition | null
  presence: Record<string, PresencePayload>
  myPlayerId: string | null
  /**
   * Enemy landmark refs whose kind has been confirmed by your team via a
   * flag attempt. Keyed by landmark.ref.
   */
  discoveredEnemyKinds?: Record<string, LandmarkKind>
  /**
   * Enemy landmark refs known NOT to be the real flag, derived from intel
   * cards. When `intelFilterEnabled` is true these are rendered in muted grey.
   */
  narrowedOutRefs?: Set<string>
  intelFilterEnabled?: boolean
  mapCommand?: { type: 'fit' | 'recenter'; requestId: number } | null
  /**
   * My team's intel cards (kind='intel'). Used to compute geographic
   * overlays — half-planes for N/S + E/W, ring complements for hot-cold.
   */
  myIntelCards?: IntelCard[]
  /** Caller's home base longitude — required for the E/W overlay. */
  myTeamHomeLng?: number | null
  /** During the 30-min protection window, enemy candidates render "locked". */
  attemptsLocked?: boolean
  /**
   * Per-landmark lockout state for enemy candidates my team has attempted
   * (decoy/empty → 15-min lockout). Drives the grey-out + countdown.
   */
  enemyLocks?: Record<string, EnemyLandmarkLock>
  /** Ticking clock (ms) so the lockout countdown + radar pulse update. */
  nowMs?: number
  /** Wall clock for rejecting stale GPS before showing boundary alarms. */
  wallNowMs?: number
  /** Stabilized boundary state from the live screen; computed locally in tests/other callers. */
  boundaryState?: PlayAreaState | null
  /** Active challenges (with resolved coords) → gold star markers. */
  challenges?: ChallengeMarker[]
}

function findSeed(ref: string): SeedLandmark | null {
  return SEED_LANDMARKS.find((s) => s.id === ref) ?? null
}

// Gold star marker for a challenge location (playtest item C10). A divIcon so
// it can be a real ★ glyph with a dark halo for legibility on the basemap.
function challengeStarIcon(): L.DivIcon {
  return L.divIcon({
    className: 'challenge-star-icon',
    html: '<div class="challenge-star">★</div>',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

// Radar blip for a revealed enemy: a pulsing dot + expanding sweep ring,
// animated purely in CSS so it stays smooth between the 1 Hz clock ticks.
function radarBlipIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'radar-blip-icon',
    html:
      `<div class="radar-blip">` +
      `<span class="radar-blip__ring" style="border-color:${color}"></span>` +
      `<span class="radar-blip__dot" style="background:${color}"></span>` +
      `</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

// Start in a street-level game view. The previous full 3 km play-disk fit made
// the player feel detached from the immediate hunt. If GPS arrives after the
// map mounts, focus it once; subsequent fixes never fight manual panning.
function InitialViewport({ myPosition }: { myPosition: MapDisplayPosition | null }) {
  const focusedOnPlayerRef = useRef(false)
  const userMovedMapRef = useRef(false)
  const map = useMapEvents({
    dragstart() {
      userMovedMapRef.current = true
    },
    zoomstart() {
      userMovedMapRef.current = true
    },
  })
  useEffect(() => {
    if (!myPosition || focusedOnPlayerRef.current || userMovedMapRef.current)
      return
    focusedOnPlayerRef.current = true
    // setView avoids an animated excursion beyond maxBounds when the real GPS
    // point has been projected onto the recovery edge.
    map.setView([myPosition.lat, myPosition.lng], 16, { animate: false })
  }, [map, myPosition])
  return null
}

// m:ss for the lockout countdown above a numbered pin.
function fmtCountdown(ms: number): string {
  const rem = Math.max(0, ms)
  const m = Math.floor(rem / 60_000)
  const s = Math.floor((rem % 60_000) / 1000)
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

type PinObstacle = { lat: number; lng: number; radius: number }

// Reserve the full footprint of each visible symbol, in Leaflet layer pixels.
// Slide a face and its timer together; the geographic anchor never moves.
function CandidatePins({ landmarks, obstacles, timers, children }: {
  landmarks: EnemyLandmark[]
  obstacles: PinObstacle[]
  timers: Map<string, number>
  children: (landmark: EnemyLandmark, number: number, offset: number) => ReactNode
}) {
  const map = useMap()
  const [zoom, setZoom] = useState(() => map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  // InitialViewport may have synchronously recentered before the listener
  // above was installed (notably when returning from another live tab).
  useEffect(() => { setZoom(map.getZoom()) }, [map])
  const placed = obstacles.map(({ lat, lng, radius }) => {
    const { x, y } = map.project([lat, lng], zoom).round()
    return { x, y, halfWidth: radius, halfHeight: radius }
  })
  return landmarks.map((lm, i) => {
    const { x, y } = map.project([lm.lat, lm.lng], zoom).round()
    const boxes = [{ y: y - 29, halfWidth: 20, halfHeight: 20 }] // includes locked outline
    // 80×26 tooltip, 18px offset plus Leaflet's 6px top margin.
    if (timers.has(lm.ref)) boxes.push({ y: y - 66, halfWidth: 40, halfHeight: 13 })
    const blocked = boxes.flatMap((box) => placed
      .filter((p) => Math.abs(p.y - box.y) < p.halfHeight + box.halfHeight + 2)
      .map((p) => {
        const gap = p.halfWidth + box.halfWidth + 2
        return { left: p.x - gap, right: p.x + gap }
      }))
    const slots = [x, ...blocked.flatMap(({ left, right }) => [left, right])]
    const centre = slots
      .sort((a, b) => Math.abs(a - x) - Math.abs(b - x))
      .find((slot) => blocked.every(({ left, right }) => slot <= left || slot >= right))!
    for (const box of boxes) placed.push({ ...box, x: centre })
    return children(lm, i + 1, centre - x)
  })
}

function EnemyPin({
  landmark, number, offset, name, color, excluded, locked, status, children,
}: {
  landmark: EnemyLandmark
  number: number
  offset: number
  name: string
  color: string
  excluded: boolean
  locked: boolean
  status: string
  children: ReactNode
}) {
  // Don't rebuild the Leaflet icon for every tick of a lockout countdown.
  const icon = useMemo(() => {
    const face = document.createElement('span')
    face.textContent = String(number)
    face.dataset.excluded = String(excluded)
    face.dataset.locked = String(locked)
    face.style.setProperty('--team-color', color)
    face.style.setProperty('--pointer-angle', `${Math.atan2(offset, 13)}rad`)
    face.style.setProperty('--pointer-length', `${Math.hypot(offset, 13)}px`)
    const description = document.createElement('span')
    description.className = 'sr-only'
    description.textContent = ` · ${name} · ${status}`
    face.append(description)
    return L.divIcon({
      className: styles.pin,
      html: face,
      iconSize: [32, 32],
      // Leave the actual coordinate visible for the player or a challenge star.
      iconAnchor: [16 - offset, 45],
      popupAnchor: [offset, -45],
      tooltipAnchor: [offset, -29],
    })
  }, [number, offset, name, color, excluded, locked, status])

  return (
    <Marker position={[landmark.lat, landmark.lng]} icon={icon}>
      {children}
    </Marker>
  )
}

function walkingDirectionsUrl(lat: number, lng: number, label?: string): string {
  const dest = label ? `${lat},${lng}(${encodeURIComponent(label)})` : `${lat},${lng}`
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=walking`
}

type Translate = (key: string, tokens?: Record<string, string | number>) => string

function kindHumanLabel(kind: LandmarkKind, t: Translate): string {
  switch (kind) {
    case 'flag_real':
      return t('map.real_flag')
    case 'flag_decoy':
      return t('map.decoy')
    case 'flag_empty':
      return t('map.empty')
    case 'home':
      return t('map.home_base')
    case 'neutral':
      return t('map.legend_neutral')
  }
}

function LandmarkPopupBody({
  name,
  lat,
  lng,
  teamLabel,
  status,
  statusTone,
}: {
  name: string
  lat: number
  lng: number
  teamLabel: string
  status: string
  statusTone: 'own' | 'enemy' | 'neutral'
}) {
  const { t } = useI18n()
  const statusClass =
    statusTone === 'own'
      ? 'text-emerald-900'
      : statusTone === 'enemy'
        ? 'text-rose-900'
        : 'text-neutral-800'
  return (
    <div className="min-w-[180px] text-sm">
      <div className="font-medium text-neutral-900">{name}</div>
      <div className="mt-0.5 text-xs uppercase tracking-wider text-neutral-800">{teamLabel}</div>
      <div className={`mt-1.5 text-xs font-semibold ${statusClass}`}>{status}</div>
      <a
        href={walkingDirectionsUrl(lat, lng, name)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-flex items-center rounded border-2 border-black bg-white px-2.5 py-1 text-xs font-semibold underline"
      >
        {t('map.walking_directions')}
      </a>
    </div>
  )
}

function MapCommandController({
  command,
  myPosition,
}: {
  command: GameMapProps['mapCommand']
  myPosition: MapDisplayPosition | null
}) {
  const map = useMap()
  const handledRequestRef = useRef<number | null>(null)
  useEffect(() => {
    // Tag and GPS recovery resize the map without a window resize event.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }))
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  useEffect(() => {
    if (!command || handledRequestRef.current === command.requestId) return
    handledRequestRef.current = command.requestId
    if (command.type === 'fit') {
      map.flyToBounds(getPlayAreaBounds(), { padding: [24, 24] })
    } else if (myPosition) {
      map.setView([myPosition.lat, myPosition.lng], 16)
    }
  }, [command, map, myPosition])
  return null
}

function MapLegend({
  myTeamSide,
  enemyTeamSide,
}: {
  myTeamSide: TeamSide
  enemyTeamSide: TeamSide
}) {
  const { t } = useI18n()
  const mySide = t(myTeamSide === 'west' ? 'common.west' : 'common.east')
  const enemySide = t(enemyTeamSide === 'west' ? 'common.west' : 'common.east')
  return (
    <div
      aria-label={t('map.legend_title')}
      className="grid shrink-0 grid-cols-2 gap-x-2 gap-y-1 bg-white px-2 py-1 text-xs font-semibold text-black sm:grid-cols-4"
    >
      <div className="flex items-center gap-2">
        <span
          className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 border-black"
          style={{ background: TEAM_COLOR[myTeamSide] }}
        />
        <span>
          {t('map.legend_your_team')} ({mySide})
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span
          className="inline-block h-3.5 w-3.5 shrink-0 rounded-sm border-2 border-black bg-white"
          style={{ boxShadow: `inset 0 0 0 3px ${TEAM_COLOR[enemyTeamSide]}` }}
        />
        <span>
          {t('map.legend_enemy_team')} ({enemySide})
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span
          className="inline-block h-3 w-3 shrink-0 rounded-full border border-black"
          style={{ background: NEUTRAL_COLOR }}
        />
        <span>{t('map.legend_neutral')}</span>
      </div>
      <div className="flex items-center gap-2">
        <span
          className="inline-block h-3 w-3 shrink-0 rounded-full border border-black"
          style={{ background: ME_COLOR }}
        />
        <span>{t('map.legend_you')}</span>
      </div>
    </div>
  )
}

function GameMap({
  myTeamLandmarks,
  enemyLandmarks,
  myTeam,
  enemyTeam,
  myGps,
  presence,
  myPlayerId,
  discoveredEnemyKinds = {},
  narrowedOutRefs,
  intelFilterEnabled = false,
  mapCommand = null,
  myIntelCards = [],
  myTeamHomeLng = null,
  attemptsLocked = false,
  enemyLocks = {},
  nowMs,
  wallNowMs,
  boundaryState,
  challenges = [],
}: GameMapProps) {
  const { locale, t } = useI18n()
  const outOfBoundsOverlay: MapOverlay = useMemo(() => getOutOfBoundsOverlay(), [])
  const navigationBounds = useMemo(() => getPlayAreaNavigationBounds(), [])
  const intelOverlays: MapOverlay[] = useMemo(
    () => (intelFilterEnabled ? getIntelOverlays(myIntelCards, myTeamHomeLng) : []),
    [intelFilterEnabled, myIntelCards, myTeamHomeLng],
  )
  const filterActive = intelFilterEnabled && narrowedOutRefs != null && narrowedOutRefs.size > 0
  // Sort the full public set by immutable ref, not response order, translated
  // name or evidence. Discovery and filtering never remove or renumber pins.
  const numberedCandidates = useMemo(
    () => [...enemyLandmarks].sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0)),
    [enemyLandmarks],
  )
  const myHomeSeed = myTeam.home_landmark_id ? findSeed(myTeam.home_landmark_id) : null
  const enemyHomeSeed = enemyTeam.home_landmark_id ? findSeed(enemyTeam.home_landmark_id) : null
  const myHomeName = myHomeSeed
    ? localizeCatalogField(myHomeSeed.id, 'name', myHomeSeed.name, locale)
    : null
  const enemyHomeName = enemyHomeSeed
    ? localizeCatalogField(enemyHomeSeed.id, 'name', enemyHomeSeed.name, locale)
    : null

  const neutralSeeds = useMemo(() => SEED_LANDMARKS.filter((s) => s.team_pool === 'neutral'), [])

  const otherPlayers = useMemo(
    () => Object.values(presence).filter((p) => p.player_id !== myPlayerId),
    [presence, myPlayerId],
  )

  // My candidate landmarks as bare points — the union of 200 m circles around
  // these is my defense zone, which gates which enemies the radar reveals.
  const myZonePoints = useMemo(
    () => myTeamLandmarks.map((lm) => ({ lat: lm.lat, lng: lm.lng })),
    [myTeamLandmarks],
  )
  const radarOn = nowMs != null && radarPingVisible(nowMs)

  const freshMyGps =
    myGps &&
    (wallNowMs == null || isPositionFresh(myGps.updated_at, wallNowMs))
      ? myGps
      : null
  const computedPlayAreaState = useMemo(
    () => (freshMyGps ? getPlayAreaStateForGps(freshMyGps) : null),
    [freshMyGps],
  )
  const myPlayAreaState = boundaryState === undefined ? computedPlayAreaState : boundaryState
  const usableMyGps = myPlayAreaState ? freshMyGps : null
  const myDisplayPosition = useMemo(
    () => (usableMyGps ? getMapDisplayPosition(usableMyGps) : null),
    [usableMyGps],
  )
  const myAccuracyM = usableMyGps ? Math.min(50, Math.max(5, usableMyGps.accuracy)) : 0

  const myColor = TEAM_COLOR[myTeam.side]
  const enemyColor = TEAM_COLOR[enemyTeam.side]
  const obstacles: PinObstacle[] = [
    ...myTeamLandmarks.map((lm) => ({ ...lm, radius: RADIUS.candidate + 1 })),
    ...neutralSeeds.map((lm) => ({ ...lm, radius: RADIUS.neutral + 1 })),
    ...challenges.map((c) => ({ ...c, radius: 13 })),
  ]
  for (const home of [myHomeSeed, enemyHomeSeed]) {
    if (home) obstacles.push({ ...home, radius: RADIUS.home + 2 })
  }
  if (myDisplayPosition) obstacles.push({ ...myDisplayPosition, radius: RADIUS.me + 2 })
  for (const p of otherPlayers) {
    if (p.team_id === myTeam.id || (radarOn && isInDefenseZone(p, myZonePoints))) {
      obstacles.push({ ...p, radius: RADIUS.other + 1 })
    }
  }
  const timers = new Map<string, number>()
  for (const [ref, lock] of Object.entries(enemyLocks)) {
    const kind = discoveredEnemyKinds[ref]
    if ((kind === 'flag_decoy' || kind === 'flag_empty') && nowMs != null && lock.unlocksAtMs > nowMs) {
      timers.set(ref, lock.unlocksAtMs - nowMs)
    }
  }

  return (
    <div className={`${styles.daylight} relative flex h-full w-full flex-col`}>
      <MapLegend myTeamSide={myTeam.side} enemyTeamSide={enemyTeam.side} />
      <MapContainer
        center={[PLAY_AREA_CENTRE.lat, PLAY_AREA_CENTRE.lng]}
        zoom={15.5}
        zoomSnap={0.5}
        minZoom={PLAY_AREA_MAP_MIN_ZOOM}
        maxBounds={navigationBounds}
        maxBoundsViscosity={1}
        bounceAtZoomLimits={false}
        zoomControl={false}
        scrollWheelZoom
        className="min-h-0 w-full flex-1"
        style={{ background: '#f1f5f9' }}
      >
        <InitialViewport myPosition={myDisplayPosition} />
        <LibertyBasemap tactical />

        {/* Composite the tints once. Even overlapping clues cannot darken
            a white label halo below 70%; multiply never lightens the text. */}
        <Pane
          name="daylight-tints"
          style={{ zIndex: 390, opacity: TINT_OPACITY, mixBlendMode: 'multiply', pointerEvents: 'none' }}
        >
          <Polygon
            positions={outOfBoundsOverlay.rings}
            pathOptions={{ fillColor: '#000000', fillOpacity: 0.95, stroke: false, interactive: false }}
          />
          {intelOverlays.map((o, i) => (
            <Polygon
              key={`intel-overlay-${i}`}
              positions={o.rings}
              pathOptions={{
                fillColor: o.fillColor ?? '#000000',
                fillOpacity: o.fillOpacity == null ? 0.65 : o.fillOpacity / TINT_OPACITY,
                stroke: o.strokeColor != null,
                color: o.strokeColor,
                opacity: o.strokeColor ? 1 : 0,
                weight: o.strokeColor ? 2 : 0,
                interactive: false,
              }}
            />
          ))}
          {myTeamLandmarks.map((lm) => (
            <Circle
              key={`zone-${lm.id}`}
              center={[lm.lat, lm.lng]}
              radius={DEFENSE_ZONE_RADIUS_M}
              pathOptions={{
                color: myColor,
                fillColor: myColor,
                fillOpacity: 0.1 / TINT_OPACITY,
                weight: 1,
                opacity: 1,
                dashArray: '4 4',
                interactive: false,
              }}
            />
          ))}
          {usableMyGps && myDisplayPosition && !myDisplayPosition.isClamped && (
            <Circle
              center={[myDisplayPosition.lat, myDisplayPosition.lng]}
              radius={myAccuracyM}
              pathOptions={{
                color: ME_COLOR,
                fillColor: ME_COLOR,
                fillOpacity: 0.15 / TINT_OPACITY,
                weight: 1,
                interactive: false,
              }}
            />
          )}
        </Pane>

        {/* The 300 m recovery belt ends here. Keep this after every shaded
            overlay so no intel tint can reveal the basemap past the barrier. */}
        <MapNavigationBarrier />

        <Circle
          center={[PLAY_AREA_CENTRE.lat, PLAY_AREA_CENTRE.lng]}
          radius={PLAY_AREA_RADIUS_M}
          pathOptions={{
            color: '#f87171',
            opacity: 0.9,
            weight: 2,
            dashArray: '8 6',
            fill: false,
            interactive: false,
          }}
        />

        <MapCommandController command={mapCommand} myPosition={myDisplayPosition} />

        {/* Neutral landmarks. */}
        {neutralSeeds.map((seed) => (
          <CircleMarker
            key={`neutral-${seed.id}`}
            center={[seed.lat, seed.lng]}
            radius={RADIUS.neutral}
            pathOptions={{
              color: '#000000',
              fillColor: NEUTRAL_COLOR,
              fillOpacity: 0.85,
              weight: 2,
            }}
          >
            <Tooltip direction="right" offset={[8, 0]} className="map-label">
              {localizeCatalogField(seed.id, 'name', seed.name, locale)}
            </Tooltip>
            <Popup>
              <LandmarkPopupBody
                name={localizeCatalogField(seed.id, 'name', seed.name, locale)}
                lat={seed.lat}
                lng={seed.lng}
                teamLabel={t('map.neutral_landmark')}
                status={t('map.safe_respawn')}
                statusTone="neutral"
              />
            </Popup>
          </CircleMarker>
        ))}

        {/* My team home base. */}
        {myHomeSeed && myHomeName && (
          <CircleMarker
            center={[myHomeSeed.lat, myHomeSeed.lng]}
            radius={RADIUS.home}
            pathOptions={{
              color: '#ffffff',
              fillColor: myColor,
              fillOpacity: 0.95,
              weight: 4,
            }}
          >
            <Tooltip direction="top" offset={[0, -10]} className="map-label map-label--strong">
              {myHomeName} ({t('map.home_base').toLocaleLowerCase(locale)})
            </Tooltip>
            <Popup>
              <LandmarkPopupBody
                name={myHomeName}
                lat={myHomeSeed.lat}
                lng={myHomeSeed.lng}
                teamLabel={`${t('common.team')} ${t(myTeam.side === 'west' ? 'common.west' : 'common.east')} — ${t('map.your_home')}`}
                status={t('map.your_home_status')}
                statusTone="own"
              />
            </Popup>
          </CircleMarker>
        )}

        {/* Enemy team home base. */}
        {enemyHomeSeed && enemyHomeName && (
          <CircleMarker
            center={[enemyHomeSeed.lat, enemyHomeSeed.lng]}
            radius={RADIUS.home}
            pathOptions={{
              color: '#ffffff',
              fillColor: enemyColor,
              fillOpacity: 0.75,
              weight: 3,
              dashArray: '4 3',
            }}
          >
            <Tooltip direction="top" offset={[0, -10]} className="map-label map-label--strong">
              {enemyHomeName} ({t('map.enemy_home')})
            </Tooltip>
            <Popup>
              <LandmarkPopupBody
                name={enemyHomeName}
                lat={enemyHomeSeed.lat}
                lng={enemyHomeSeed.lng}
                teamLabel={`${t('common.team')} ${t(enemyTeam.side === 'west' ? 'common.west' : 'common.east')} — ${t('map.enemy_home')}`}
                status={t('map.enemy_home_status')}
                statusTone="enemy"
              />
            </Popup>
          </CircleMarker>
        )}

        {/* My team candidate landmarks — coloured by my team's side. */}
        {myTeamLandmarks.map((lm) => {
          const seed = findSeed(lm.ref)
          const name = seed ? localizeCatalogField(seed.id, 'name', seed.name, locale) : lm.ref
          return (
            <CircleMarker
              key={`mine-${lm.id}`}
              center={[lm.lat, lm.lng]}
              radius={RADIUS.candidate}
              pathOptions={{
                color: '#000000',
                fillColor: myColor,
                fillOpacity: 1,
                weight: 2,
              }}
            >
              <Tooltip direction="right" offset={[8, 0]} className="map-label">
                {name}
              </Tooltip>
              <Popup>
                <LandmarkPopupBody
                  name={name}
                  lat={lm.lat}
                  lng={lm.lng}
                  teamLabel={`${t('common.team')} ${t(myTeam.side === 'west' ? 'common.west' : 'common.east')} — ${t('map.your_candidate')}`}
                  status={kindHumanLabel(lm.kind, t)}
                  statusTone="own"
                />
              </Popup>
            </CircleMarker>
          )
        })}

        <CandidatePins landmarks={numberedCandidates} obstacles={obstacles} timers={timers}>{(lm, number, offset) => {
          const seed = findSeed(lm.ref)
          const name = seed ? localizeCatalogField(seed.id, 'name', seed.name, locale) : lm.ref
          const discovered = discoveredEnemyKinds[lm.ref]
          // Eliminated = we attempted it and it was a decoy/empty (a dead end).
          const eliminated = discovered === 'flag_decoy' || discovered === 'flag_empty'
          // Remaining 15-min lockout on this landmark (only meaningful for an
          // eliminated one we just attempted).
          const lockRemaining = timers.get(lm.ref) ?? 0
          const isNarrowedOut = filterActive && narrowedOutRefs!.has(lm.ref)
          // During the 30-min protection window, undiscovered enemy candidates
          // render "locked" (amber dashed ring).
          const locked = attemptsLocked && !discovered && !isNarrowedOut
          const status = eliminated
            ? t('map.eliminated', { kind: kindHumanLabel(discovered, t) })
            : discovered
              ? t('map.confirmed', { kind: kindHumanLabel(discovered, t) })
              : isNarrowedOut
                ? t('map.ruled_out')
                : locked
                  ? t('map.attempts_locked')
                  : t('map.unknown_attempt')
          return (
            <EnemyPin
              key={`enemy-${lm.id}`}
              landmark={lm}
              number={number}
              offset={offset}
              name={name}
              color={enemyColor}
              excluded={eliminated || isNarrowedOut}
              locked={locked}
              status={status}
            >
              {lockRemaining > 0 ? (
                <Tooltip key={`timer-${offset}`} permanent direction="top" offset={[0, -18]} className="map-countdown">
                  ⏳ {fmtCountdown(lockRemaining)}
                </Tooltip>
              ) : (
                <Tooltip key="name" direction="right" offset={[16, 0]} className="map-label">
                  {name}
                </Tooltip>
              )}
              <Popup>
                <LandmarkPopupBody
                  name={name}
                  lat={lm.lat}
                  lng={lm.lng}
                  teamLabel={`${t('common.team')} ${t(enemyTeam.side === 'west' ? 'common.west' : 'common.east')} — ${t('map.enemy_candidate')}`}
                  status={
                    eliminated && lockRemaining > 0
                      ? t('map.eliminated_locked', {
                          kind: kindHumanLabel(discovered, t),
                          time: fmtCountdown(lockRemaining),
                        })
                      : status
                  }
                  statusTone="enemy"
                />
              </Popup>
            </EnemyPin>
          )
        }}</CandidatePins>

        {/* Challenge locations — gold star markers (playtest item C10). */}
        {challenges.map((c) => {
          const name = localizeCatalogField(c.ref, 'location_name', c.name, locale)
          const task = localizeCatalogField(c.ref, 'task', c.task, locale)
          return (
            <Marker key={`challenge-${c.ref}`} position={[c.lat, c.lng]} icon={challengeStarIcon()}>
              <Tooltip direction="top" offset={[0, -12]} className="map-label">
                ⭐ {name} · +{c.reward}
              </Tooltip>
              <Popup>
                <div className="min-w-[180px] text-sm">
                  <div className="font-medium text-neutral-900">⭐ {name}</div>
                  <div className="mt-1 text-xs text-neutral-700">{task}</div>
                  <div className="mt-1 text-xs font-semibold text-amber-900">
                    {t('challenge.reward', { n: c.reward })}
                  </div>
                </div>
              </Popup>
            </Marker>
          )
        })}

        {/* Players from presence. Team-mates are always visible. Enemies are
            radar-gated: revealed only while inside one of my own defense zones
            AND during a radar ping (5 s on / 15 s off — see lib/geo/radar.ts).
            The rule is identical for every player on every device. */}
        {otherPlayers.map((p) => {
          const isMine = p.team_id === myTeam.id
          if (isMine) {
            return (
              <CircleMarker
                key={`p-${p.player_id}`}
                center={[p.lat, p.lng]}
                radius={RADIUS.other}
                pathOptions={{
                  color: '#ffffff',
                  fillColor: myColor,
                  fillOpacity: 0.95,
                  weight: 2,
                }}
              >
                <Tooltip>{t('map.teammate')}</Tooltip>
              </CircleMarker>
            )
          }
          const inMyZone = isInDefenseZone({ lat: p.lat, lng: p.lng }, myZonePoints)
          if (!inMyZone || !radarOn) return null
          return (
            <Marker
              key={`radar-${p.player_id}`}
              position={[p.lat, p.lng]}
              icon={radarBlipIcon(enemyColor)}
              zIndexOffset={500}
            >
              <Tooltip direction="top" offset={[0, -12]} className="map-label map-label--strong">
                {t('map.enemy_raider')}
              </Tooltip>
            </Marker>
          )
        })}

        {/* Me. */}
        {usableMyGps && myDisplayPosition && (
          <CircleMarker
            center={[myDisplayPosition.lat, myDisplayPosition.lng]}
            radius={RADIUS.me}
            pathOptions={{
              color: myPlayAreaState?.status === 'outside' ? '#fecaca' : '#ffffff',
              fillColor: myPlayAreaState?.status === 'outside' ? '#ef4444' : ME_COLOR,
              fillOpacity: 1,
              weight: 3,
              dashArray: myDisplayPosition.isClamped ? '3 3' : undefined,
            }}
          >
            <Tooltip
              permanent={myPlayAreaState?.status === 'outside'}
              direction="top"
              offset={[0, -8]}
              className="map-label map-label--strong"
            >
              {myPlayAreaState?.status === 'outside'
                ? t('map.you_outside', { m: Math.round(myPlayAreaState.overshootM) })
                : t('map.legend_you')}
            </Tooltip>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  )
}

export default GameMap
