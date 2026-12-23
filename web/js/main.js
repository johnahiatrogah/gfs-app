/**
 * Composition root of the dashboard: the only file that creates objects and connects them,
 * just like backend/src/app.js does for the server. Every other module receives what it needs.
 */
import { createHttpClient } from './api/httpClient.js';
import { createGfsApi } from './api/gfsApi.js';
import { createSession } from './app/session.js';
import { createRouter } from './app/router.js';
import { createSectorDirectory } from './app/sectorDirectory.js';
import { createLoginView } from './views/loginView.js';
import { createIncidentListView } from './views/incidentListView.js';
import { createCaseView } from './views/caseView.js';
import { createRegisterView } from './views/registerView.js';
import { createAdminUsersView } from './views/adminUsersView.js';
import { createHomeView } from './views/homeView.js';
import { createAdminNewsView } from './views/adminNewsView.js';
import { createRangerView } from './views/rangerView.js';
import { createLocalUserView } from './views/localUserView.js';
import { createRangerRequestsView } from './views/rangerRequestsView.js';
import { homeFor, TITLE_FOR_ROLE } from './app/roles.js';
import { createConnectivity } from './app/connectivity.js';
import { formatDateTime } from './ui/format.js';

const root = document.querySelector('#app');
const userBox = document.querySelector('#user-box');
const guestNav = document.querySelector('#guest-nav');
const adminNav = document.querySelector('#admin-nav');
const supervisorNav = document.querySelector('#supervisor-nav');

const session = createSession(window.sessionStorage);
const connectivity = createConnectivity({ banner: document.querySelector('#offline-banner'), window, formatTime: formatDateTime });
let router; // created below; the HTTP client needs it to send expired sessions to sign-in

const http = createHttpClient({
  baseUrl: '/api/v1',
  getToken: session.token,
  onUnauthorized: () => signOut('expired'),
  onSource: connectivity.report,
});

// Offline-first (ADR-0007): the service worker keeps a copy of the app and of what was last seen.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// Shared computers: forget saved case data when someone signs out or a new person signs in.
function clearSavedData() {
  navigator.serviceWorker?.controller?.postMessage('clear-data');
}
const api = createGfsApi(http);
const sectors = createSectorDirectory(api);

const PUBLIC_TITLE = 'Ghana Forest Security';

// Top bar: Sign in / Sign up for visitors; name, admin links and Sign out for signed-in users.
function showUser() {
  const user = session.user();
  const signedIn = session.isSignedIn();
  const title = (signedIn && TITLE_FOR_ROLE[user?.role]) || PUBLIC_TITLE;
  document.querySelector('.brand-title').textContent = title;
  document.title = `GFS: ${title}`;
  userBox.hidden = !signedIn;
  guestNav.hidden = signedIn;
  adminNav.hidden = !(signedIn && user?.role === 'ADMIN');
  supervisorNav.hidden = !(signedIn && user?.role === 'SUPERVISOR');
  userBox.querySelector('#user-name').textContent = user?.name ?? '';
}

function signOut(reason) {
  session.end();
  clearSavedData();
  sectors.reset();
  showUser();
  router.go('/login', { reason });
}

// After sign-in (or a local user's sign-up), each role goes to its own page (app/roles.js).
function signedIn() {
  clearSavedData();
  showUser();
  router.go(router.home());
}
const loginView = createLoginView({ root, api, session, onSignedIn: signedIn });

router = createRouter({
  window,
  canEnter: session.isSignedIn,
  loginPath: '/login',
  currentRole: session.role,
  homePath: homeFor,
  // Each screen says who may see it. The server checks again on every request (Q5).
  routes: [
    { path: '/', view: createHomeView({ root, api, session, dashboardPath: () => router.home() }), public: true },
    { path: '/login', view: loginView, public: true },
    { path: '/register', view: createRegisterView({ root, api, onRegistered: (login) => { session.start(login); signedIn(); } }), public: true },
    { path: '/incidents', view: createIncidentListView({ root, api, sectors, router: { go: (...a) => router.go(...a) } }), roles: ['SUPERVISOR'] },
    { path: '/incidents/:id', view: createCaseView({ root, api, sectors }), roles: ['SUPERVISOR'] },
    { path: '/ranger-requests', view: createRangerRequestsView({ root, api }), roles: ['SUPERVISOR'] },

    { path: '/ranger', view: createRangerView({ root, api }), roles: ['RANGER'] },
    { path: '/my-tips', view: createLocalUserView({ root, api }), roles: ['PUBLIC'] },
    { path: '/admin/users', view: createAdminUsersView({ root, api }), roles: ['ADMIN'] },
    { path: '/admin/news', view: createAdminNewsView({ root, api }), roles: ['ADMIN'] },
  ],
});

document.querySelector('#logout').addEventListener('click', () => signOut());
showUser();
connectivity.render();
router.start();
