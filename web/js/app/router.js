/**
 * Hash router: #/login, #/incidents?status=REPORTED, #/incidents/inc_123.
 * Using the URL for the current screen means the browser Back button, refresh and shared links work.
 *
 * Open/Closed: a new screen is a new entry in the routes list given to createRouter; this file does not change.
 */

/** Turns '/incidents/:id' into a matcher. Pure, so it is unit tested. */
export function compileRoute(path) {
  const names = [];
  const pattern = path.replace(/:([a-zA-Z]+)/g, (_m, name) => {
    names.push(name);
    return '([^/]+)';
  });
  const regex = new RegExp(`^${pattern}$`);
  return (pathname) => {
    const m = regex.exec(pathname);
    if (!m) return null;
    return Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
  };
}

/** Splits '#/incidents?status=X' into { pathname: '/incidents', query: { status: 'X' } }. */
export function parseHash(hash) {
  const value = (hash || '').replace(/^#/, '') || '/';
  const [pathname, search = ''] = value.split('?');
  return { pathname, query: Object.fromEntries(new URLSearchParams(search)) };
}

export function toHash(pathname, query = {}) {
  const clean = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const search = new URLSearchParams(clean).toString();
  return `#${pathname}${search ? `?${search}` : ''}`;
}

/**
 * routes: [{ path, view, public?, roles? }]. Each view has show({ params, query }).
 * canEnter(): false sends non-public routes to loginPath.
 * currentRole(): a route with `roles` is only shown to those roles; others go to their home page.
 * homePath: a path, or a function of the role (supervisors and admins have different home pages).
 */
export function createRouter({ routes, window, canEnter, loginPath, homePath, currentRole = () => null }) {
  const home = () => (typeof homePath === 'function' ? homePath(currentRole()) : homePath);
  const table = routes.map((r) => ({ ...r, match: compileRoute(r.path) }));

  function resolve() {
    const { pathname, query } = parseHash(window.location.hash);
    for (const route of table) {
      const params = route.match(pathname);
      if (!params) continue;
      if (!route.public && !canEnter()) return go(loginPath);
      if (route.roles && !route.roles.includes(currentRole())) return go(home());
      return route.view.show({ params, query });
    }
    return go(canEnter() ? home() : loginPath);
  }

  function go(pathname, query, { replace = false } = {}) {
    const hash = toHash(pathname, query);
    if (window.location.hash === hash) return resolve();
    if (replace) window.history.replaceState(null, '', hash);
    else window.location.hash = hash;
    if (replace) return resolve();
    return undefined; // the hashchange event calls resolve()
  }

  return {
    start() {
      window.addEventListener('hashchange', resolve);
      resolve();
    },
    go,
    home,
    reload: resolve,
  };
}
