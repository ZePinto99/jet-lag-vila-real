import type { FillLayerSpecification, LayerSpecification, LineLayerSpecification, StyleSpecification } from 'maplibre-gl'

// Tactical basemap for live + setup: game labels live in Leaflet overlays only.
// Strip OSM text/POI/transit and mute landuse so pins read as the map content.
const TACTICAL_BACKGROUND = '#f1f5f9'
const PEDESTRIAN_LINE = '#475569'
const BUILDING_FILL = '#cbd5e1'
const WATER_FILL = '#a8cce8'

const FILL_PALETTE: Record<string, string> = {
  park: '#dce5ef',
  landuse_residential: '#e2e8f0',
  landcover_wood: '#c8d3df',
  landcover_grass: '#d5dde8',
  landcover_ice: '#e2e8f0',
  landcover_wetland: '#c9d9e8',
  landcover_sand: '#e2e8f0',
  landuse_pitch: '#d8e2ec',
  landuse_track: '#dde4ec',
  landuse_cemetery: '#d8dfe8',
  landuse_hospital: '#e0e7ef',
  landuse_school: '#dde4ec',
  water: WATER_FILL,
  aeroway_fill: '#e2e8f0',
}

function isPedestrianPathLayer(id: string): boolean {
  return id.includes('path_pedestrian')
}

function shouldOmitTacticalLayer(layer: LayerSpecification): boolean {
  const { id, type } = layer

  if (id === 'building-3d' || id.startsWith('road_one_way_arrow')) return true
  if (id === 'natural_earth') return true
  if (type === 'symbol') return true

  if (id.startsWith('aeroway_') && id !== 'aeroway_fill') return true
  if (id.includes('rail') || id.includes('transit')) return true

  if (type === 'line' && !isPedestrianPathLayer(id)) {
    if (
      id.startsWith('road_') ||
      id.startsWith('bridge_') ||
      id.startsWith('tunnel_') ||
      id.startsWith('boundary_') ||
      id === 'park_outline' ||
      id === 'waterway_river' ||
      id === 'waterway_other' ||
      id === 'waterway_tunnel'
    ) {
      return true
    }
  }

  return false
}

function paintTacticalFill(layer: FillLayerSpecification): FillLayerSpecification {
  const fillColor = FILL_PALETTE[layer.id]
  if (!fillColor) return layer
  return {
    ...layer,
    paint: {
      ...layer.paint,
      'fill-color': fillColor,
      ...(layer.id === 'park' ? { 'fill-outline-color': fillColor } : {}),
    },
  }
}

function paintTacticalLine(layer: LineLayerSpecification): LineLayerSpecification {
  if (!isPedestrianPathLayer(layer.id)) return layer
  return { ...layer, paint: { ...layer.paint, 'line-color': PEDESTRIAN_LINE } }
}

export function daylightStyle(style: StyleSpecification): StyleSpecification {
  const layers: LayerSpecification[] = []
  for (const layer of style.layers) {
    if (shouldOmitTacticalLayer(layer)) continue

    if (layer.type === 'background') {
      layers.push({ ...layer, paint: { ...layer.paint, 'background-color': TACTICAL_BACKGROUND } })
    } else if (layer.type === 'fill' && layer.id === 'building') {
      const flat: FillLayerSpecification = {
        ...(layer as FillLayerSpecification),
        paint: { ...(layer as FillLayerSpecification).paint, 'fill-color': BUILDING_FILL },
      }
      delete flat.maxzoom
      layers.push(flat)
    } else if (layer.type === 'fill') {
      layers.push(paintTacticalFill(layer as FillLayerSpecification))
    } else if (layer.type === 'line') {
      layers.push(paintTacticalLine(layer as LineLayerSpecification))
    } else {
      layers.push(layer)
    }
  }
  return { ...style, layers }
}