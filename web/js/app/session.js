/**
 * Who is signed in. Stored in sessionStorage, so closing the tab signs the supervisor out
 * (shared computers at ranger posts). The storage is injected so tests can use a plain object.
 */
const TOKEN_KEY = 'gfs.token';
const USER_KEY = 'gfs.user';

export function createSession(storage, now = () => Date.now()) {
  const readUser = () => {
    try {
      return JSON.parse(storage.getItem(USER_KEY)) ?? null;
    } catch {
      return null;
    }
  };

  return {
    token: () => storage.getItem(TOKEN_KEY),
    user: readUser,
    role: () => readUser()?.role ?? null,

    isSignedIn() {
      if (!storage.getItem(TOKEN_KEY)) return false;
      const user = readUser();
      return !user?.expiresAt || user.expiresAt > now();
    },

    start(login) {
      storage.setItem(TOKEN_KEY, login.accessToken);
      storage.setItem(USER_KEY, JSON.stringify({
        name: login.name, role: login.role, expiresAt: now() + login.expiresIn * 1000,
      }));
    },

    end() {
      storage.removeItem(TOKEN_KEY);
      storage.removeItem(USER_KEY);
    },
  };
}
