import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'

// Keep Liberty's street network, pedestrian filters, POIs and label placement.
// Flatten buildings and remove driving aids, not landmarks used for orientation.
export function daylightStyle(style: StyleSpecification): StyleSpecification {
  const layers: LayerSpecification[] = []
  for (const layer of style.layers) {
    if (layer.id === 'building-3d' || layer.id.startsWith('road_one_way_arrow')) continue

    if (layer.type === 'background') {
      layers.push({ ...layer, paint: { ...layer.paint, 'background-color': '#f8fafc' } })
    } else if (layer.type === 'fill' && layer.id === 'building') {
      const flat = { ...layer, paint: { ...layer.paint, 'fill-color': '#e2e8f0' } }
      // Liberty normally replaces footprints with extrusions at zoom 14.
      delete flat.maxzoom
      layers.push(flat)
    } else if (layer.type === 'line' && layer.id.endsWith('_path_pedestrian')) {
      layers.push({ ...layer, paint: { ...layer.paint, 'line-color': '#334155' } })
    } else if (layer.type === 'symbol' && layer.layout?.['text-field']) {
      layers.push({
        ...layer,
        paint: {
          ...layer.paint,
          'text-color': '#111827',
          'text-halo-color': '#ffffff',
          'text-halo-width': 2,
          'text-halo-blur': 0,
        },
      })
    } else {
      layers.push(layer)
    }
  }
  return { ...style, layers }
}
