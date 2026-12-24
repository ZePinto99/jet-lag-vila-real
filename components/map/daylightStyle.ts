import type { FillLayerSpecification, LayerSpecification, LineLayerSpecification, StyleSpecification } from 'maplibre-gl'

// Tactical parchment basemap for live + setup: game labels live in Leaflet overlays only.
// Strip OSM text/POI/transit; warm paper tones for readability outdoors without clinical white.
const TACTICAL_BACKGROUND = '#e8e2d6'
const PEDESTRIAN_LINE = '#5c5346'
const BUILDING_FILL = '#cfc6b8'
const WATER_FILL = '#9bb8c9'

const FILL_PALETTE: Record<string, string> = {
  park: '#d9d2c4',
  landuse_residential: '#ddd6c8',
  landcover_wood: '#cfc4b0',
  landcover_grass: '#d5cdbd',
  landcover_ice: '#ddd6c8',
  landcover_wetland: '#c5d4c9',
  landcover_sand: '#ddd0bd',
  landuse_pitch: '#d4cdbf',
  landuse_track: '#d8d0c2',
  landuse_cemetery: '#d2cbbf',
  landuse_hospital: '#ddd6ca',
  landuse_school: '#d8d0c2',
  water: WATER_FILL,
  aeroway_fill: '#ddd6c8',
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