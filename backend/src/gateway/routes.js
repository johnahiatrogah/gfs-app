/**
 * The gateway's routing table (ADR-0008): which service answers each part of the /api/v1 contract.
 * The contract itself (docs/api/openapi.yaml) did not change, so the Android app and the dashboard
 * still call one address and do not know how many services are behind it.
 *
 * Rules are checked top to bottom; the first match wins. `*` means any method.
 * /internal/... is never listed, so nobody outside can reach the services' internal APIs.
 */
const ROUTES = [
  // Investigations: assignments, supervisor review, ranger progress
  ['*', /^\/incidents\/[^/]+\/assignments$/, 'investigations'],
  ['PATCH', /^\/incidents\/[^/]+$/, 'investigations'],
  ['*', /^\/assignments(\/|$)/, 'investigations'],
  ['*', /^\/rangers$/, 'investigations'],
  ['*', /^\/me\/assignments$/, 'investigations'],
  // Incidents: reports, case detail, duplicates, photos
  ['*', /^\/incidents(\/|$)/, 'incidents'],
  ['*', /^\/me\/reports(\/|$)/, 'incidents'],
  // Sync: the rangers' change feed
  ['*', /^\/sync$/, 'sync'],
  // News: public homepage, admin editing
  ['*', /^\/news(\/|$)/, 'news'],
  ['*', /^\/admin\/news(\/|$)/, 'news'],
  // Identity: sign-in, sign-up, accounts, posts and sectors
  ['*', /^\/auth\//, 'identity'],
  ['*', /^\/me(\/password)?$/, 'identity'],
  ['*', /^\/admin\/users(\/|$)/, 'identity'],
  ['*', /^\/(sectors|posts)$/, 'identity'],
];

// Which service handles this request? `path` is the part after /api/v1, without the query string.
function serviceFor(method, path) {
  const hit = ROUTES.find(([m, pattern]) => (m === '*' || m === method) && pattern.test(path));
  return hit ? hit[2] : null;
}

module.exports = { ROUTES, serviceFor };
