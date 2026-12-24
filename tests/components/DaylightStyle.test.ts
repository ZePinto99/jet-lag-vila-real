import type { StyleSpecification } from 'maplibre-gl'
import liberty from '@/public/maps/liberty.json'
import { daylightStyle } from '@/components/map/daylightStyle'

it('keeps walking detail and landmark labels while flattening the live basemap only', () => {
  const original = liberty as unknown as StyleSpecification
  const before = JSON.stringify(original)
  const style = daylightStyle(original)
  const layer = (id: string) => style.layers.find((entry) => entry.id === id)

  expect(JSON.stringify(original)).toBe(before)
  expect(style.sources).toEqual(original.sources)
  expect(layer('background')?.paint).toMatchObject({ 'background-color': '#f8fafc' })
  expect(layer('building-3d')).toBeUndefined()
  expect(layer('building')?.maxzoom).toBeUndefined()
  for (const id of ['road_path_pedestrian', 'bridge_path_pedestrian', 'tunnel_path_pedestrian']) {
    const source = original.layers.find((entry) => entry.id === id)
    if (source?.type !== 'line') throw new Error(`Missing pedestrian line: ${id}`)
    expect(layer(id)?.paint).toMatchObject({ 'line-color': '#334155' })
    expect(layer(id)).toMatchObject({ filter: source.filter })
  }
  for (const id of ['highway-name-path', 'highway-name-minor', 'poi_r1', 'poi_transit']) {
    expect(layer(id)?.paint).toMatchObject({
      'text-color': '#111827',
      'text-halo-color': '#ffffff',
    })
  }
})
