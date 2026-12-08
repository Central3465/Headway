import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alignReturnStops, layoutDiagram } from '../../src/lib/diagram.js'
import { analyseDirection, classify } from '../../src/lib/headway.js'

const settings = { bunchingPercent: 50, gapPercent: 150 }

test('classify uses thresholds relative to the target headway', () => {
  assert.equal(classify({ gapAheadSeconds: 200 }, 600, settings), 'bunched')
  assert.equal(classify({ gapAheadSeconds: 600 }, 600, settings), 'ok')
  assert.equal(classify({ gapAheadSeconds: 1000 }, 600, settings), 'gap')
  assert.equal(classify({ gapAheadSeconds: null }, 600, settings), 'lead')
  assert.equal(classify({ atStand: true, gapAheadSeconds: 10 }, 600, settings), 'stand')
})

test('analyseDirection falls back to the observed headway and places ideal positions', () => {
  const d = analyseDirection(
    {
      scheduledHeadwaySeconds: null,
      observedHeadwaySeconds: 600,
      segmentSeconds: 60,
      vehicles: [
        { key: 'a', position: 20, gapAheadSeconds: null, sources: ['countdown'] },
        { key: 'b', position: 19, gapAheadSeconds: 120, sources: ['countdown'] },
      ],
    },
    settings,
  )
  assert.equal(d.target, 600)
  assert.equal(d.vehicles[1].status, 'bunched')
  assert.equal(d.vehicles[1].idealPosition, 10)
  assert.equal(d.counts.bunched, 1)
})

test('alignReturnStops maps the return direction right-to-left and monotonically', () => {
  const axis = [0, 1, 2, 3, 4].map((i) => ({ lat: 51.5, lon: -0.1 + i * 0.01 }))
  // Return stops run east to west, with one noisy stop that would map backwards.
  const back = [4, 3, 3.9, 1, 0].map((i) => ({ lat: 51.5001, lon: -0.1 + i * 0.01 }))
  const xs = alignReturnStops(axis, back)
  assert.equal(xs[0], 4)
  assert.equal(xs.at(-1), 0)
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] <= xs[i - 1])
})

test('layoutDiagram groups buses at the stand and keeps labels from overlapping', () => {
  const stops = Array.from({ length: 6 }, (_, i) => ({ name: `S${i}`, code: `${i}`, atco: `A${i}`, lat: 51.5, lon: -0.1 + i * 0.01, interchanges: [] }))
  const v = (key, position, atStand = false) => ({ key, position, atStand, idealPosition: null })
  const layout = layoutDiagram([
    { stops, vehicles: [v('a', 3), v('b', 3.1), v('c', 0, true), v('d', 0, true)] },
    { stops: [...stops].reverse(), vehicles: [] },
  ])
  const top = layout.vehicles.filter((x) => x.track === 'top')
  assert.equal(top.length, 3)
  assert.equal(top.find((x) => x.key === 'c').standGroup.length, 2)
  const [a, b] = top.filter((x) => x.key === 'a' || x.key === 'b')
  assert.notEqual(a.lane, b.lane)
})
