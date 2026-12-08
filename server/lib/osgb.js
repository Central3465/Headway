// Converts Ordnance Survey National Grid (OSGB36) easting/northing, as used in
// the iBus static data, to WGS84 latitude/longitude. Inverse Transverse
// Mercator followed by a 7-parameter Helmert datum shift; accurate to ~5 m,
// which is plenty for snapping buses to stops.

const AIRY = { a: 6377563.396, b: 6356256.909 }
const GRS80 = { a: 6378137.0, b: 6356752.3141 }

const F0 = 0.9996012717
const LAT0 = (49 * Math.PI) / 180
const LON0 = (-2 * Math.PI) / 180
const N0 = -100000
const E0 = 400000

// OSGB36 -> WGS84 Helmert parameters.
const HELMERT = { tx: 446.448, ty: -125.157, tz: 542.06, s: -20.4894e-6, rx: 0.1502, ry: 0.247, rz: 0.8421 }

function gridToOsgbLatLon(E, N) {
  const { a, b } = AIRY
  const e2 = 1 - (b * b) / (a * a)
  const n = (a - b) / (a + b)
  const n2 = n * n
  const n3 = n2 * n

  let lat = LAT0
  let M = 0
  do {
    lat = (N - N0 - M) / (a * F0) + lat
    const Ma = (1 + n + (5 / 4) * n2 + (5 / 4) * n3) * (lat - LAT0)
    const Mb = (3 * n + 3 * n2 + (21 / 8) * n3) * Math.sin(lat - LAT0) * Math.cos(lat + LAT0)
    const Mc = ((15 / 8) * n2 + (15 / 8) * n3) * Math.sin(2 * (lat - LAT0)) * Math.cos(2 * (lat + LAT0))
    const Md = (35 / 24) * n3 * Math.sin(3 * (lat - LAT0)) * Math.cos(3 * (lat + LAT0))
    M = b * F0 * (Ma - Mb + Mc - Md)
  } while (Math.abs(N - N0 - M) >= 0.00001)

  const sinLat = Math.sin(lat)
  const cosLat = Math.cos(lat)
  const nu = (a * F0) / Math.sqrt(1 - e2 * sinLat * sinLat)
  const rho = (a * F0 * (1 - e2)) / Math.pow(1 - e2 * sinLat * sinLat, 1.5)
  const eta2 = nu / rho - 1
  const tanLat = Math.tan(lat)
  const tan2 = tanLat * tanLat
  const tan4 = tan2 * tan2
  const tan6 = tan4 * tan2
  const secLat = 1 / cosLat
  const nu3 = nu * nu * nu
  const nu5 = nu3 * nu * nu
  const nu7 = nu5 * nu * nu

  const VII = tanLat / (2 * rho * nu)
  const VIII = (tanLat / (24 * rho * nu3)) * (5 + 3 * tan2 + eta2 - 9 * tan2 * eta2)
  const IX = (tanLat / (720 * rho * nu5)) * (61 + 90 * tan2 + 45 * tan4)
  const X = secLat / nu
  const XI = (secLat / (6 * nu3)) * (nu / rho + 2 * tan2)
  const XII = (secLat / (120 * nu5)) * (5 + 28 * tan2 + 24 * tan4)
  const XIIA = (secLat / (5040 * nu7)) * (61 + 662 * tan2 + 1320 * tan4 + 720 * tan6)

  const dE = E - E0
  const dE2 = dE * dE
  const dE3 = dE2 * dE
  const dE4 = dE2 * dE2
  const dE5 = dE3 * dE2
  const dE6 = dE3 * dE3
  const dE7 = dE5 * dE2

  return {
    lat: lat - VII * dE2 + VIII * dE4 - IX * dE6,
    lon: LON0 + X * dE - XI * dE3 + XII * dE5 - XIIA * dE7,
  }
}

function toCartesian(lat, lon, { a, b }) {
  const e2 = 1 - (b * b) / (a * a)
  const sinLat = Math.sin(lat)
  const nu = a / Math.sqrt(1 - e2 * sinLat * sinLat)
  return {
    x: nu * Math.cos(lat) * Math.cos(lon),
    y: nu * Math.cos(lat) * Math.sin(lon),
    z: nu * (1 - e2) * sinLat,
  }
}

function toLatLon({ x, y, z }, { a, b }) {
  const e2 = 1 - (b * b) / (a * a)
  const p = Math.sqrt(x * x + y * y)
  let lat = Math.atan2(z, p * (1 - e2))
  let prev
  do {
    prev = lat
    const nu = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2)
    lat = Math.atan2(z + e2 * nu * Math.sin(lat), p)
  } while (Math.abs(lat - prev) > 1e-12)
  return { lat, lon: Math.atan2(y, x) }
}

function helmert({ x, y, z }) {
  const { tx, ty, tz, s } = HELMERT
  const sec = Math.PI / (180 * 3600)
  const rx = HELMERT.rx * sec
  const ry = HELMERT.ry * sec
  const rz = HELMERT.rz * sec
  const s1 = 1 + s
  return {
    x: tx + s1 * x - rz * y + ry * z,
    y: ty + rz * x + s1 * y - rx * z,
    z: tz - ry * x + rx * y + s1 * z,
  }
}

const round = (v) => Math.round(v * 1e6) / 1e6

export function osgbToWgs84(easting, northing) {
  const E = Number(easting)
  const N = Number(northing)
  if (!Number.isFinite(E) || !Number.isFinite(N) || (E === 0 && N === 0)) return null
  const osgb = gridToOsgbLatLon(E, N)
  const wgs = toLatLon(helmert(toCartesian(osgb.lat, osgb.lon, AIRY)), GRS80)
  return { lat: round((wgs.lat * 180) / Math.PI), lon: round((wgs.lon * 180) / Math.PI) }
}
