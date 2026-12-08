const USER_AGENT = 'HeadwayLondon/2.0 (bus headway monitor)'

export class UpstreamError extends Error {
  constructor(source, message, status = 502) {
    super(message)
    this.source = source
    this.status = status
  }
}

export async function fetchUpstream(source, url, { timeoutMs = 10000, headers = {}, as = 'json' } = {}) {
  let res
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? 'timed out' : 'unreachable'
    throw new UpstreamError(source, `${source} ${reason}`, 504)
  }
  if (!res.ok) {
    throw new UpstreamError(source, `${source} request failed (${res.status})`, res.status === 404 ? 404 : 502)
  }
  if (as === 'text') return res.text()
  try {
    return await res.json()
  } catch {
    throw new UpstreamError(source, `${source} returned an invalid response`)
  }
}
