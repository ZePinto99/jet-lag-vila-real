import type { StyleSpecification } from 'maplibre-gl'
import liberty from '@/public/maps/liberty.json'
import { daylightStyle } from '@/components/map/daylightStyle'

it('strips OSM labels and driving detail while keeping pedestrian paths and muted land', () => {
  const original = liberty as unknown as StyleSpecification
  const before = JSON.stringify(original)
  const style = daylightStyle(original)
  const layer = (id: string) => style.layers.find((entry) => entry.id === id)
  const originalSymbols = original.layers.filter((entry) => entry.type === 'symbol')

  expect(JSON.stringify(original)).toBe(before)
  expect(style.sources).toEqual(original.sources)
  expect(style.layers.every((entry) => entry.type !== 'symbol')).toBe(true)
  expect(layer('background')?.paint).toMatchObject({ 'background-color': '#e8e2d6' })
  expect(layer('building-3d')).toBeUndefined()
  expect(layer('natural_earth')).toBeUndefined()
  expect(layer('building')?.maxzoom).toBeUndefined()

  for (const id of ['road_path_pedestrian', 'bridge_path_pedestrian', 'tunnel_path_pedestrian']) {
    const source = original.layers.find((entry) => entry.id === id)
    if (source?.type !== 'line') throw new Error(`Missing pedestrian line: ${id}`)
    expect(layer(id)?.paint).toMatchObject({ 'line-color': '#5c5346' })
    expect(layer(id)).toMatchObject({ filter: source.filter })
  }

  for (const id of ['highway-name-path', 'poi_r1', 'poi_transit', 'label_city', 'highway-shield-non-us']) {
    expect(layer(id)).toBeUndefined()
  }

  expect(layer('water')?.paint).toMatchObject({ 'fill-color': '#9bb8c9' })
  expect(layer('park')?.paint).toMatchObject({ 'fill-color': '#d9d2c4' })
  expect(layer('road_motorway')).toBeUndefined()
  expect(originalSymbols.length).toBeGreaterThan(10)
})