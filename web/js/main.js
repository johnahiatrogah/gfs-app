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

const root = document.querySelector('#app');
const userBox = document.querySelector('#user-box');

const session = createSession(window.sessionStorage);
let router; // created below; the HTTP client needs it to send expired sessions to sign-in

const http = createHttpClient({
  baseUrl: '/api/v1',
  getToken: session.token,
  onUnauthorized: () => signOut('expired'),
});
const api = createGfsApi(http);
const sectors = createSectorDirectory(api);

function showUser() {
  const user = session.user();
  userBox.hidden = !session.isSignedIn();
  userBox.querySelector('#user-name').textContent = user?.name ?? '';
}

function signOut(reason) {
  session.end();
  sectors.reset();
  showUser();
  router.go('/login', { reason });
}

const loginView = createLoginView({
  root, api, session,
  onSignedIn: () => { showUser(); router.go('/incidents'); },
});

router = createRouter({
  window,
  canEnter: session.isSignedIn,
  loginPath: '/login',
  homePath: '/incidents',
  routes: [
    { path: '/login', view: loginView, public: true },
    { path: '/incidents', view: createIncidentListView({ root, api, sectors, router: { go: (...a) => router.go(...a) } }) },
    { path: '/incidents/:id', view: createCaseView({ root, api, sectors }) },
  ],
});

document.querySelector('#logout').addEventListener('click', () => signOut());
showUser();
router.start();
