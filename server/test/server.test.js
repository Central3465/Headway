import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv } from '../lib/csv.js'
import { osgbToWgs84 } from '../lib/osgb.js'
import { parseUra } from '../sources/countdown.js'
import { parseVehicleName, parseTimetableHtml } from '../sources/bustimes.js'
import { buildIndex, cleanStopName, compareRouteIds } from '../sources/ibus.js'
import { fuseLine, headwayFromTimes, median } from '../live/fuse.js'
import { TtlCache } from '../lib/cache.js'

test('parseCsv handles BOM, quotes and CRLF', () => {
  const rows = parseCsv('﻿A,B\r\n1,"x, ""y"""\r\n2,z\r\n')
  assert.deepEqual(rows, [
    { A: '1', B: 'x, "y"' },
    { A: '2', B: 'z' },
  ])
})

test('osgbToWgs84 matches Countdown coordinates for Warwick Way', () => {
  const { lat, lon } = osgbToWgs84(529185, 178735)
  assert.ok(Math.abs(lat - 51.492809) < 0.0001)
  assert.ok(Math.abs(lon - -0.140553) < 0.0001)
})

test('cleanStopName strips interchange markers', () => {
  assert.deepEqual(cleanStopName('Belsize Park Station <>'), { name: 'Belsize Park Station', interchanges: ['underground'] })
  assert.deepEqual(cleanStopName('Tooting Station #'), { name: 'Tooting Station', interchanges: ['rail'] })
})

test('compareRouteIds sorts naturally', () => {
  assert.deepEqual(['N29', '25', 'B14', '3', '100', 'SL6'].sort(compareRouteIds), ['3', '25', '100', 'B14', 'N29', 'SL6'])
})

test('buildIndex keeps runs 1 and 2, ordered, without virtual stops', () => {
  const csv = [
    'Route,Run,Sequence,Stop_Code_LBSL,Bus_Stop_Code,Naptan_Atco,Stop_Name,Location_Easting,Location_Northing,Heading,Virtual_Bus_Stop',
    '24,1,2,B,2,A2,Second,529185,178735,0,0',
    '24,1,1,A,1,A1,First <>,529185,178735,0,0',
    '24,1,3,V,,,Virtual,529185,178735,0,1',
    '24,3,1,C,3,A3,Variant,529185,178735,0,0',
  ].join('\n')
  const route = buildIndex(csv).get('24')
  assert.deepEqual(route.runs[1].map((s) => s.name), ['First', 'Second'])
  assert.equal(route.runs[2].length, 0)
})

test('parseUra maps fields using the canonical order', () => {
  const text = '[4,"1.0",1000]\n[1,"Warwick Way","50977",2,16780,552985,"LTZ1630",1796737351000]\n'
  const { predictions, serverTime } = parseUra(text, ['EstimatedTime', 'RegistrationNumber', 'StopPointName', 'StopCode1', 'DirectionID', 'TripID', 'VehicleID'])
  assert.equal(serverTime, 1000)
  assert.deepEqual(predictions[0], {
    StopPointName: 'Warwick Way',
    StopCode1: '50977',
    DirectionID: 2,
    VehicleID: 16780,
    TripID: 552985,
    RegistrationNumber: 'LTZ1630',
    EstimatedTime: 1796737351000,
  })
})

test('parseVehicleName splits fleet code and registration', () => {
  assert.deepEqual(parseVehicleName('LT22 - LTZ 1022'), { fleetCode: 'LT22', reg: 'LTZ1022' })
  assert.deepEqual(parseVehicleName('', '/vehicles/ablo-ltz1022'), { fleetCode: null, reg: 'LTZ1022' })
})

test('parseTimetableHtml reads the origin row of each table', () => {
  const html = `
    <table class="timetable"><tbody><tr><th class="stop-name" scope="row"><a href="/stops/490015832E">A</a></th>
    <td>05:30</td><td>05:45</td></tr><tr><th class="stop-name"><a href="/stops/X">B</a></th><td>05:35</td></tr></tbody></table>
    <table class="timetable"><tbody><tr><th class="stop-name" scope="row"><a href="/stops/490012280A">C</a></th>
    <td>06:00</td></tr></tbody></table>`
  assert.deepEqual(parseTimetableHtml(html), [
    { originAtco: '490015832E', times: ['05:30', '05:45'] },
    { originAtco: '490012280A', times: ['06:00'] },
  ])
})

test('headwayFromTimes uses departures around the current time', () => {
  const times = ['06:00', '06:20', '06:40', '07:00', '07:10', '07:20', '07:30', '07:40', '07:50', '08:00']
  assert.equal(headwayFromTimes(times, 7 * 60 + 30), 600)
  assert.equal(headwayFromTimes(times, 6 * 60 + 10), 1200)
  assert.equal(headwayFromTimes(['10:00'], 600), null)
})

test('median', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 2, 3]), 2.5)
  assert.equal(median([]), null)
})

function stops(n, prefix = 'S') {
  return Array.from({ length: n }, (_, i) => ({ code: `${prefix}${i}`, atco: `ATCO${prefix}${i}`, name: `Stop ${prefix}${i}`, interchanges: [] }))
}

function predictionsFor(vehicleId, reg, direction, fromIndex, firstTime, segSeconds, count, prefix = 'S') {
  return Array.from({ length: count }, (_, k) => ({
    vehicleId,
    reg,
    direction,
    atco: `ATCO${prefix}${fromIndex + k}`,
    code: `${prefix}${fromIndex + k}`,
    visit: 1,
    destination: 'End',
    time: firstTime + k * segSeconds * 1000,
  }))
}

test('fuseLine places buses and measures headways from predicted times', () => {
  const now = 1_000_000_000
  const sequence = { runs: { 1: stops(10), 2: stops(10, 'R') } }
  const predictions = [
    // Bus A: next stop 6 in 30s. Bus B: next stop 2 in 60s.
    ...predictionsFor('1', 'AAA1', 1, 6, now + 30_000, 60, 4),
    ...predictionsFor('2', 'BBB2', 1, 2, now + 60_000, 60, 8),
  ]
  const { directions } = fuseLine({ sequence, predictions, now })
  const [run1, run2] = directions
  assert.equal(run2.vehicles.length, 0)
  assert.deepEqual(run1.vehicles.map((v) => v.reg), ['AAA1', 'BBB2'])
  const [a, b] = run1.vehicles
  assert.equal(a.nextIndex, 6)
  assert.equal(a.position, 5.5)
  assert.equal(a.gapAheadSeconds, null)
  // At stop 6: A arrives at now+30s, B at now+60s+4*60s => 270s behind.
  assert.equal(b.gapAheadSeconds, 270)
  assert.equal(b.gapMethod, 'predicted')
  assert.equal(a.gapBehindSeconds, 270)
  assert.equal(run1.segmentSeconds, 60)
})

test('fuseLine picks the current trip when a bus has predictions in both directions', () => {
  const now = 0
  const sequence = { runs: { 1: stops(5), 2: stops(5, 'R') } }
  const predictions = [
    ...predictionsFor('1', 'AAA1', 1, 4, now + 20_000, 60, 1),
    ...predictionsFor('1', 'AAA1', 2, 0, now + 600_000, 60, 3, 'R'),
  ]
  const { directions } = fuseLine({ sequence, predictions, now })
  assert.equal(directions[0].vehicles.length, 1)
  assert.equal(directions[1].vehicles.length, 0)
})

test('fuseLine merges bustimes.org GPS by registration and adds GPS-only buses', () => {
  const now = 10_000_000
  const sequence = { runs: { 1: stops(10), 2: stops(10, 'R') } }
  const predictions = predictionsFor('1', 'AAA1', 1, 5, now + 30_000, 60, 3)
  const gpsVehicles = [
    { id: 1, reg: 'AAA1', fleetCode: 'LT1', seenAt: now - 20_000, prevStop: 'ATCOS4', nextStop: 'ATCOS5', progress: 0.25, delaySeconds: 60 },
    { id: 2, reg: 'ZZZ9', fleetCode: 'LT9', seenAt: now - 20_000, prevStop: 'ATCOR2', nextStop: 'ATCOR3', progress: 0.5, destination: 'End' },
    { id: 3, reg: 'OLD1', seenAt: now - 3_600_000, prevStop: 'ATCOS1', nextStop: 'ATCOS2', progress: 0.5 },
  ]
  const { directions } = fuseLine({ sequence, predictions, gpsVehicles, now })
  const [a] = directions[0].vehicles
  assert.equal(directions[0].vehicles.length, 1)
  assert.equal(a.fleetCode, 'LT1')
  assert.equal(a.position, 4.25)
  assert.deepEqual(a.sources, ['countdown', 'bustimes'])
  const [gpsOnly] = directions[1].vehicles
  assert.equal(gpsOnly.reg, 'ZZZ9')
  assert.equal(gpsOnly.position, 2.5)
  assert.deepEqual(gpsOnly.sources, ['bustimes'])
})

test('fuseLine handles loop routes using the visit number', () => {
  const now = 0
  const loop = [...stops(4), { code: 'S1', atco: 'ATCOS1', name: 'Stop S1', interchanges: [] }]
  const sequence = { runs: { 1: loop, 2: [] } }
  const predictions = [{ vehicleId: '1', reg: 'A', direction: 1, atco: 'ATCOS1', visit: 2, time: 30_000 }]
  const { directions } = fuseLine({ sequence, predictions, now })
  assert.equal(directions[0].vehicles[0].nextIndex, 4)
})

test('TtlCache de-duplicates concurrent loads and serves stale on error', async () => {
  const cache = new TtlCache()
  let calls = 0
  const loader = async () => {
    calls++
    return 'v'
  }
  const [a, b] = await Promise.all([cache.wrap('k', 1, loader), cache.wrap('k', 1, loader)])
  assert.equal(a, 'v')
  assert.equal(b, 'v')
  assert.equal(calls, 1)
  await new Promise((r) => setTimeout(r, 5))
  const stale = await cache.wrap('k', 1, async () => Promise.reject(new Error('down')), { staleOnError: true })
  assert.equal(stale, 'v')
})
