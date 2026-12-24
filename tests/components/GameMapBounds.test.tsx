import { screen } from '@testing-library/react'
import type { CSSProperties, ReactElement, ReactNode } from 'react'
import * as ReactLeaflet from 'react-leaflet'

import GameMap from '@/components/map/GameMap'
import landmarks from '@/data/landmarks.json'
import SetupMap from '@/components/map/SetupMap'
import ObserverMap from '@/app/observer/[code]/ObserverMap'
import { haversineMeters } from '@/lib/geo/haversine'
import {
  getPlayAreaNavigationBounds,
  PLAY_AREA_CENTRE,
  PLAY_AREA_MAP_MIN_ZOOM,
} from '@/lib/geo/playArea'
import type { GpsPosition } from '@/lib/types'
import { makeCard, makeLandmark, makeTeam, renderWithProviders } from '../test-utils'

jest.mock('leaflet', () => ({
  __esModule: true,
  default: {
    divIcon: jest.fn((options: unknown) => options),
  },
}))

jest.mock('@/components/map/LibertyBasemap', () => ({
  LibertyBasemap: ({ tactical = false, daylight = false }: { tactical?: boolean; daylight?: boolean }) => (
    <div data-testid={tactical || daylight ? 'tactical' : 'liberty'} />
  ),
}))

jest.mock('react-leaflet', () => {
  const React = jest.requireActual<typeof import('react')>('react')
  const { CRS, latLng } = jest.requireActual<typeof import('leaflet')>('leaflet')
  const map = {
    flyToBounds: jest.fn(),
    getContainer: () => document.body,
    invalidateSize: jest.fn(),
    setView: jest.fn(),
    getZoom: jest.fn(() => 13.5),
    project: (point: [number, number], zoom: number) => CRS.EPSG3857.latLngToPoint(latLng(point), zoom),
  }
  const passthrough = ({ children }: { children?: ReactNode }) =>
    React.createElement(React.Fragment, null, children)

  return {
    MapContainer: jest.fn(({ children }: { children?: ReactNode }) =>
      React.createElement('div', { 'data-testid': 'map-container' }, children),
    ),
    CircleMarker: jest.fn(({ children }: { children?: ReactNode }) =>
      React.createElement('div', { 'data-testid': 'circle-marker' }, children),
    ),
    Circle: jest.fn(passthrough),
    Pane: ({ children, name, style }: { children: ReactNode; name: string; style: CSSProperties }) =>
      React.createElement('div', { 'data-testid': name, style }, children),
    Marker: jest.fn(passthrough),
    Polygon: jest.fn(() => React.createElement('div', { 'data-testid': 'polygon' })),
    Tooltip: jest.fn(({ children }: { children?: ReactNode }) =>
      React.createElement('span', { 'data-testid': 'tooltip' }, children),
    ),
    Popup: jest.fn(passthrough),
    useMap: () => map,
    useMapEvents: () => map,
  }
})

interface MockMapContainerProps {
  maxBounds?: [[number, number], [number, number]]
  maxBoundsViscosity?: number
  minZoom?: number
  bounceAtZoomLimits?: boolean
  children?: ReactNode
}

interface MockCircleMarkerProps {
  center: [number, number]
  pathOptions?: {
    fillColor?: string
  }
  children?: ReactNode
}

interface MockPolygonProps {
  pathOptions?: {
    fillOpacity?: number
    stroke?: boolean
  }
  children?: ReactNode
}

const mapContainerMock = ReactLeaflet.MapContainer as unknown as jest.Mock<
  ReactElement,
  [MockMapContainerProps]
>
const circleMarkerMock = ReactLeaflet.CircleMarker as unknown as jest.Mock<
  ReactElement,
  [MockCircleMarkerProps]
>
const polygonMock = ReactLeaflet.Polygon as unknown as jest.Mock<
  ReactElement,
  [MockPolygonProps]
>

describe('Live daylight candidates', () => {
  const markers = ReactLeaflet.Marker as unknown as jest.Mock<
    ReactElement, [{ position: [number, number]; icon: { html: HTMLElement; iconAnchor: [number, number] } }]
  >
  const candidates = ['c', 'e', 'a', 'd', 'b'].map((ref, i) => ({
    ref, id: `row-${i}`, lat: 41.29 + i / 1000, lng: -7.74, team_id: 'east',
  }))
  const props = {
    myTeam: makeTeam(), enemyTeam: makeTeam({ id: 'east', side: 'east' }),
    myTeamLandmarks: [makeLandmark()], enemyLandmarks: candidates,
    myGps: null, presence: {}, myPlayerId: 'me',
    narrowedOutRefs: new Set(['b']),
  }
  function pins() {
    return markers.mock.calls.slice(-5).map(([{ position, icon }]) => ({
      lat: position[0], text: icon.html.firstChild?.textContent, excluded: icon.html.dataset.excluded,
    }))
  }

  function candidate(slug: string) {
    const { id, lat, lng } = landmarks.find((lm) => lm.id === `landmark.${slug}`)!
    return { id, ref: id, lat, lng, team_id: 'east' }
  }

  function facesAt(zoom: number) {
    const { CRS, latLng } = jest.requireActual<typeof import('leaflet')>('leaflet')
    return markers.mock.calls.map(([{ position, icon }]) => {
      const point = CRS.EPSG3857.latLngToPoint(latLng(position), zoom).round()
      return { x: point.x + 16 - icon.iconAnchor[0], y: point.y + 16 - icon.iconAnchor[1] }
    })
  }

  it('keeps a fresh fix visible 26 m north of Câmara at zoom 17', () => {
    const lm = candidate('camara-municipal')
    const myGps = { lat: lm.lat + 26 / 111195, lng: lm.lng, accuracy: 4, updated_at: Date.now() }
    const map = ReactLeaflet.useMap()
    jest.mocked(map.getZoom).mockReturnValueOnce(15.5).mockReturnValueOnce(17)
    markers.mockClear()
    renderWithProviders(<GameMap {...props} enemyLandmarks={[lm]} myGps={myGps} />)
    const point = map.project([myGps.lat, myGps.lng], 17).round()
    const face = facesAt(17).at(-1)!
    expect(Math.max(Math.abs(face.x - point.x), Math.abs(face.y - point.y))).toBeGreaterThanOrEqual(29)
    expect(jest.mocked(map.getZoom)).toHaveReturnedWith(17)
  })

  it('puts the legend outside the interactive map so it cannot obscure a pin', () => {
    renderWithProviders(<GameMap {...props} />)
    expect(screen.getByTestId('map-container')).not.toContainElement(screen.getByLabelText('Legend'))
  })

  it('keeps the Meia Laranja timer clear of Ponte Metálica at overview zoom', () => {
    const west = ['camara-municipal', 'estacao-ferroviaria', 'mercado-municipal',
      'miradouro-meia-laranja', 'ponte-metalica-do-corgo'].map(candidate)
    const ref = west[3].ref
    markers.mockClear()
    renderWithProviders(<GameMap {...props} enemyLandmarks={west}
      discoveredEnemyKinds={{ [ref]: 'flag_empty' }}
      enemyLocks={{ [ref]: { result: 'empty', attemptedAtMs: 0, unlocksAtMs: 60_000 } }}
      nowMs={1000} />)
    const faces = facesAt(13.5)
    expect(screen.getByText('⏳ 0:59')).toBeVisible()
    for (const face of faces.filter((_, i) => i !== 3)) {
      const timer = { x: faces[3].x, y: faces[3].y - 37 }
      expect(Math.abs(face.x - timer.x) >= 56 || Math.abs(face.y - timer.y) >= 29).toBe(true)
    }
  })

  it('separates crowded East pins at overview zoom without moving their coordinates', () => {
    const refs = ['igreja-sao-pedro', 'jardim-da-carreira', 'capela-sao-lazaro', 'se-catedral', 'escola-sao-pedro']
    const east = refs.map((slug) => {
      const { id, lat, lng } = landmarks.find((lm) => lm.id === `landmark.${slug}`)!
      return { id, ref: id, lat, lng, team_id: 'east' }
    })
    const { CRS, latLng } = jest.requireActual<typeof import('leaflet')>('leaflet')
    markers.mockClear()
    renderWithProviders(<GameMap {...props} enemyLandmarks={east} />)
    const faces = markers.mock.calls.map(([{ position, icon }]) => {
      expect(east.some((lm) => lm.lat === position[0] && lm.lng === position[1])).toBe(true)
      const point = CRS.EPSG3857.latLngToPoint(latLng(position), PLAY_AREA_MAP_MIN_ZOOM).round()
      return { x: point.x - icon.iconAnchor[0], y: point.y - icon.iconAnchor[1] }
    })
    expect(faces).toHaveLength(5)
    for (const [i, face] of faces.entries()) {
      for (const other of faces.slice(i + 1)) {
        expect(Math.max(Math.abs(face.x - other.x), Math.abs(face.y - other.y))).toBeGreaterThanOrEqual(32)
      }
    }
  })

  it('caps cumulative shading even when North/South and Hot/Cold overlap', () => {
    const cards = [
      makeCard({ ref: 'intel.north-south', payload: { intel_ref: 'intel.north-south', direction: 'north' } }),
      makeCard({ ref: 'intel.hot-cold', payload: {
        intel_ref: 'intel.hot-cold', bucket: 'under_200m', buy_position: PLAY_AREA_CENTRE,
      } }),
    ]
    renderWithProviders(<GameMap {...props} intelFilterEnabled myIntelCards={cards} />)
    const pane = screen.getByTestId('daylight-tints')
    expect(pane).toHaveStyle({ opacity: '0.3', mixBlendMode: 'multiply' })
    // Recovery belt and both intel polygons share a single compositing group.
    expect(pane.querySelectorAll('[data-testid="polygon"]')).toHaveLength(3)
    expect(screen.getAllByTestId('polygon')).toHaveLength(4) // hard barrier stays opaque
  })

  it('keeps 1–5 stable after reordering, filtering, discovery and lockout', () => {
    markers.mockClear()
    const { rerender } = renderWithProviders(<GameMap {...props} />)
    const initial = pins()
    expect(initial.map((pin) => pin.text).sort()).toEqual(['1', '2', '3', '4', '5'])
    expect(initial.some((pin) => pin.excluded === 'true')).toBe(false)

    const reversed = [...candidates].reverse()
    rerender(<GameMap {...props} enemyLandmarks={reversed} intelFilterEnabled
      discoveredEnemyKinds={{ a: 'flag_decoy', c: 'flag_real', d: 'flag_empty' }}
      enemyLocks={{ a: { result: 'decoy', attemptedAtMs: 0, unlocksAtMs: 60_000 } }}
      nowMs={1000}
    />)
    for (const { lat, ref } of candidates) {
      const pin = pins().find((item) => item.lat === lat)
      expect(pin?.text).toBe(initial.find((item) => item.lat === lat)?.text)
      expect(pin?.excluded === 'true').toBe(['a', 'b', 'd'].includes(ref))
    }
    expect(screen.getByText('⏳ 0:59')).toBeVisible()

    rerender(<GameMap {...props} attemptsLocked intelFilterEnabled={false}
      discoveredEnemyKinds={{ a: 'flag_decoy' }} />)
    expect(pins().filter((pin) => pin.excluded === 'true').map((pin) => pin.lat))
      .toEqual([candidates.find((lm) => lm.ref === 'a')!.lat])
  })
})

function renderMap(
  myGps: GpsPosition | null,
  language: 'en' | 'pt' = 'en',
  wallNowMs: number = Date.now(),
) {
  const myTeam = makeTeam({ home_landmark_id: null })
  const enemyTeam = makeTeam({
    id: 'team-east',
    name: 'Team East',
    side: 'east',
    home_landmark_id: null,
  })

  return renderWithProviders(
    <GameMap
      myTeamLandmarks={[]}
      enemyLandmarks={[]}
      myTeam={myTeam}
      enemyTeam={enemyTeam}
      myGps={myGps}
      presence={{}}
      myPlayerId="player-west"
      wallNowMs={wallNowMs}
    />,
    { language },
  )
}

describe('GameMap navigation barrier', () => {
  it('recalculates the Leaflet viewport when the action area changes height', () => {
    const original = window.ResizeObserver
    let resize: ResizeObserverCallback | undefined
    const disconnect = jest.fn()
    window.ResizeObserver = jest.fn((callback: ResizeObserverCallback) => {
      resize = callback
      return { observe: jest.fn(), unobserve: jest.fn(), disconnect }
    })
    try {
      const view = renderMap(null)
      expect(resize).toBeDefined()
      resize?.([], {} as ResizeObserver)
      expect(ReactLeaflet.useMap().invalidateSize).toHaveBeenCalled()
      view.unmount()
      expect(disconnect).toHaveBeenCalled()
    } finally {
      window.ResizeObserver = original
    }
  })

  beforeEach(() => {
    mapContainerMock.mockClear()
    circleMarkerMock.mockClear()
    polygonMock.mockClear()
  })

  it('gives Leaflet fixed, fully viscous bounds and a minimum zoom', () => {
    renderMap(null)

    const props = mapContainerMock.mock.calls[0][0]
    expect(props.maxBounds).toEqual(getPlayAreaNavigationBounds())
    expect(props.maxBoundsViscosity).toBe(1)
    expect(props.minZoom).toBe(PLAY_AREA_MAP_MIN_ZOOM)
    expect(props.bounceAtZoomLimits).toBe(false)
  })

  it('renders the same opaque navigation mask on live, setup and observer maps', () => {
    const hasOpaqueBarrier = () =>
      polygonMock.mock.calls.some(
        ([props]) => props.pathOptions?.fillOpacity === 1 && props.pathOptions?.stroke === false,
      )

    const live = renderMap(null)
    expect(hasOpaqueBarrier()).toBe(true)
    expect(screen.getByTestId('tactical')).toBeInTheDocument()
    live.unmount()

    polygonMock.mockClear()
    const setup = renderWithProviders(
      <SetupMap
        mySide="west"
        myHomeRef={null}
        selections={new Map()}
        poolIds={[]}
        selectedRef={null}
        onSelectLandmark={jest.fn()}
      />,
    )
    expect(hasOpaqueBarrier()).toBe(true)
    expect(screen.getByTestId('tactical')).toBeInTheDocument()
    setup.unmount()

    polygonMock.mockClear()
    const observer = renderWithProviders(<ObserverMap landmarks={[]} teams={[]} />)
    expect(hasOpaqueBarrier()).toBe(true)
    expect(screen.getByTestId('liberty')).toBeInTheDocument()
    observer.unmount()
  })

  it('projects a far-away player onto the red recovery-edge marker', async () => {
    const realGps: GpsPosition = {
      lat: PLAY_AREA_CENTRE.lat + 5_000 / 111_320,
      lng: PLAY_AREA_CENTRE.lng,
      accuracy: 8,
      updated_at: Date.now(),
    }
    renderMap(realGps, 'pt')

    const marker = circleMarkerMock.mock.calls
      .map(([props]) => props)
      .find((props) => props.pathOptions?.fillColor === '#ef4444')

    expect(marker).toBeDefined()
    const [lat, lng] = marker!.center
    const displayedDistanceM = haversineMeters(PLAY_AREA_CENTRE, { lat, lng })
    expect(displayedDistanceM).toBeGreaterThan(1_740)
    expect(displayedDistanceM).toBeLessThan(1_780)
    expect(haversineMeters(PLAY_AREA_CENTRE, realGps)).toBeGreaterThan(4_900)
    expect(lat).not.toBeCloseTo(realGps.lat, 4)
    expect(lng).toBeCloseTo(realGps.lng, 8)
    expect(await screen.findByText(/^Tu · 3\d{3} m fora$/)).toBeVisible()
  })

  it('does not turn a stale far-away fix into an out-of-bounds alarm', () => {
    const nowMs = Date.now()
    renderMap(
      {
        lat: PLAY_AREA_CENTRE.lat + 5_000 / 111_320,
        lng: PLAY_AREA_CENTRE.lng,
        accuracy: 8,
        updated_at: nowMs - 31_000,
      },
      'en',
      nowMs,
    )

    const selfMarkers = circleMarkerMock.mock.calls
      .map(([props]) => props)
      .filter((props) => ['#ef4444', '#22d3ee'].includes(props.pathOptions?.fillColor ?? ''))
    const redMarker = selfMarkers.find((props) => props.pathOptions?.fillColor === '#ef4444')
    expect(redMarker).toBeUndefined()
    expect(selfMarkers).toHaveLength(0)
    expect(screen.queryByText(/outside/i)).not.toBeInTheDocument()
  })

  it('hides a fresh but unusably imprecise fix near the play area', () => {
    renderMap({
      ...PLAY_AREA_CENTRE,
      accuracy: 500,
      updated_at: Date.now(),
    })

    const selfMarkers = circleMarkerMock.mock.calls
      .map(([props]) => props)
      .filter((props) => ['#ef4444', '#22d3ee'].includes(props.pathOptions?.fillColor ?? ''))
    expect(selfMarkers).toHaveLength(0)
  })
})
