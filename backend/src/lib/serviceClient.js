const { ApiError } = require('./errors');
const { HEADERS } = require('./userContext');

/**
 * Small HTTP client one service uses to call another service's /internal API.
 *
 * - Sends the internal secret, so the other service knows the call is from inside the system.
 * - Turns an error answer back into the same ApiError, so a 409 VERSION_CONFLICT from the incidents
 *   service reaches the client unchanged when the investigations service called it.
 * - Gives up after `timeoutMs` and reports 503, so one slow service cannot hang the others
 *   (fail fast instead of piling up waiting requests).
 */
function serviceClient(name, baseUrl, secret, { timeoutMs = 5000 } = {}) {
  async function call(method, path, body) {
    let res;
    try {
      res = await fetch(new URL(path, baseUrl), {
        method,
        headers: { [HEADERS.internal]: secret, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ApiError(503, 'TEMPORARILY_UNAVAILABLE', `The ${name} service is not responding. Try again shortly.`);
    }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      throw new ApiError(res.status, data?.code || 'UPSTREAM_ERROR', data?.message || `The ${name} service failed.`);
    }
    return data;
  }
  return {
    name,
    baseUrl,
    get: (path) => call('GET', path),
    post: (path, body) => call('POST', path, body ?? {}),
  };
}

module.exports = { serviceClient };
