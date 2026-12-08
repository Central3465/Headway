// TfL Countdown (URA "instant" interface). Unlike the Unified API this returns
// every prediction for every vehicle on a line in one compact response, along
// with the iBus vehicle id, registration, direction (run) and visit number
// needed to place buses on the iBus stop sequences.
//
// Response: newline-delimited JSON arrays. The first element is a type code
// (0 = stop, 1 = prediction, 3 = base version, 4 = URA version). Fields come
// back in a fixed canonical order regardless of the ReturnList order.

import { fetchUpstream } from '../lib/http.js'

const BASE = 'https://countdown.api.tfl.gov.uk/interfaces/ura/instant_V1'

const CANONICAL_ORDER = [
  'StopPointName',
  'StopID',
  'StopCode1',
  'StopCode2',
  'StopPointType',
  'Towards',
  'Bearing',
  'StopPointIndicator',
  'StopPointState',
  'Latitude',
  'Longitude',
  'VisitNumber',
  'LineID',
  'LineName',
  'DirectionID',
  'DestinationText',
  'DestinationName',
  'VehicleID',
  'TripID',
  'RegistrationNumber',
  'EstimatedTime',
  'ExpireTime',
]

export function parseUra(text, fields) {
  const ordered = CANONICAL_ORDER.filter((f) => fields.includes(f))
  const predictions = []
  let baseVersion = null
  let serverTime = null

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    let arr
    try {
      arr = JSON.parse(line)
    } catch {
      continue
    }
    const [type, ...values] = arr
    if (type === 4) serverTime = values[1] ?? null
    else if (type === 3) baseVersion = values[0] ?? null
    else if (type === 1) {
      const row = {}
      ordered.forEach((f, i) => {
        row[f] = values[i]
      })
      predictions.push(row)
    }
  }
  return { predictions, baseVersion, serverTime }
}

async function query(params, fields) {
  const url = new URL(BASE)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  url.searchParams.set('ReturnList', fields.join(','))
  const text = await fetchUpstream('TfL Countdown', url, { as: 'text', timeoutMs: 12000 })
  return parseUra(text, fields)
}

const LINE_FIELDS = [
  'StopPointName',
  'StopCode1',
  'StopCode2',
  'StopPointIndicator',
  'VisitNumber',
  'LineName',
  'DirectionID',
  'DestinationText',
  'VehicleID',
  'TripID',
  'RegistrationNumber',
  'EstimatedTime',
]

export async function fetchLinePredictions(lineId) {
  const { predictions, serverTime } = await query({ LineName: lineId }, LINE_FIELDS)
  return {
    serverTime,
    predictions: predictions
      .filter((p) => String(p.LineName).toUpperCase() === lineId.toUpperCase())
      .map((p) => ({
        stopCode: p.StopCode1 != null ? String(p.StopCode1) : null,
        atco: p.StopCode2 ?? null,
        stopName: p.StopPointName,
        indicator: p.StopPointIndicator || null,
        visit: Number(p.VisitNumber) || 1,
        direction: Number(p.DirectionID),
        destination: p.DestinationText,
        vehicleId: String(p.VehicleID),
        tripId: p.TripID != null ? String(p.TripID) : null,
        reg: p.RegistrationNumber ? String(p.RegistrationNumber).replace(/\s+/g, '').toUpperCase() : null,
        time: Number(p.EstimatedTime),
      })),
  }
}

const STOP_FIELDS = ['StopPointName', 'StopCode1', 'StopPointIndicator', 'LineName', 'DestinationText', 'RegistrationNumber', 'EstimatedTime']

export async function fetchStopPredictions(stopCode) {
  const { predictions, serverTime } = await query({ StopCode1: stopCode }, STOP_FIELDS)
  const now = serverTime ?? Date.now()
  return {
    stopCode,
    stopName: predictions[0]?.StopPointName ?? null,
    indicator: predictions[0]?.StopPointIndicator ?? null,
    serverTime: now,
    arrivals: predictions
      .map((p) => ({
        line: p.LineName,
        destination: p.DestinationText,
        reg: p.RegistrationNumber ?? null,
        time: Number(p.EstimatedTime),
        seconds: Math.max(0, Math.round((Number(p.EstimatedTime) - now) / 1000)),
      }))
      .sort((a, b) => a.time - b.time),
  }
}
