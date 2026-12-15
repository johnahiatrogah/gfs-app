/**
 * Low-level HTTP client. Knows about URLs, headers, JSON and error bodies; knows nothing about
 * incidents or rangers (that is gfsApi.js). Single Responsibility: one reason to change, the transport.
 *
 * Every dependency is passed in, so tests can give it a fake fetch and fake key generator.
 */
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status; // 0 means the server could not be reached
    this.code = code;     // the API's error code, e.g. VERSION_CONFLICT
  }
}

export function createHttpClient({
  baseUrl,
  fetchFn = (...args) => globalThis.fetch(...args),
  getToken = () => null,
  onUnauthorized = () => {},
  // Told after every answer whether it came from the server (null) or from the copy saved on this
  // device by the service worker while offline (the ISO time it was saved). See web/sw.js.
  onSource = () => {},
  newIdempotencyKey = () => globalThis.crypto.randomUUID(),
}) {
  function headersFor({ json, idempotent }) {
    const headers = {};
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (json) headers['Content-Type'] = 'application/json';
    // Q3: every write carries a key so a retried request is never applied twice.
    if (idempotent) headers['Idempotency-Key'] = newIdempotencyKey();
    return headers;
  }

  async function send(path, init) {
    try {
      return await fetchFn(baseUrl + path, init);
    } catch {
      onSource('none');
      throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server, so nothing was saved. Check your connection and try again.');
    }
  }

  function noteSource(res) {
    const savedAt = res.headers.get('x-gfs-offline');
    onSource(savedAt || null);
  }

  async function fail(res, hadToken) {
    const isJson = res.headers.get('content-type')?.includes('application/json');
    const data = isJson ? await res.json() : null;
    // An expired or revoked token: let the app sign the user out. A failed login (no token) is not this case.
    if (res.status === 401 && hadToken) onUnauthorized();
    throw new ApiError(res.status, data?.code ?? 'HTTP_ERROR', data?.message ?? `Request failed (${res.status}).`);
  }

  return {
    /** JSON request. Returns the parsed body, or throws ApiError. */
    async request(path, { method = 'GET', body, idempotent = false } = {}) {
      const hadToken = !!getToken();
      const json = body !== undefined;
      const res = await send(path, { method, headers: headersFor({ json, idempotent }), body: json ? JSON.stringify(body) : undefined });
      noteSource(res);
      if (!res.ok) return fail(res, hadToken);
      return res.status === 204 ? null : res.json();
    },

    /** Binary download (photos). Returns a Blob, or throws ApiError. */
    async blob(path) {
      const hadToken = !!getToken();
      const res = await send(path, { headers: headersFor({}) });
      if (!res.ok) return fail(res, hadToken);
      return res.blob();
    },
  };
}
