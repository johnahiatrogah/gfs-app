/**
 * The four kinds of account and where each one goes after signing in. Pure data and functions, so
 * the sign-in page, the router and the top bar agree, and test/roles.test.js checks them.
 *
 * Picking a role on the sign-in page only asks the server to check it (POST /auth/login with `role`).
 * What a person may do always comes from the role stored on their account (Q5).
 */
export const ROLE_CHOICES = [
  { role: 'SUPERVISOR', label: 'Supervisor', hint: 'Review, assign and close reports for your ranger post' },
  { role: 'RANGER', label: 'Ranger', hint: 'See your assigned cases, report threats on patrol' },
  { role: 'PUBLIC', label: 'Local user', hint: 'Send a tip about mining, logging or fire near you' },
  { role: 'ADMIN', label: 'Admin', hint: 'Approve accounts and post homepage news' },
];

export const HOME_FOR_ROLE = {
  SUPERVISOR: '/incidents',
  RANGER: '/ranger',
  PUBLIC: '/my-tips',
  ADMIN: '/admin/users',
};

// The title next to the GFS logo says whose screens these are.
export const TITLE_FOR_ROLE = {
  SUPERVISOR: 'Supervisor Dashboard',
  RANGER: 'Ranger',
  PUBLIC: 'My Tips',
  ADMIN: 'Admin',
};

export const homeFor = (role) => HOME_FOR_ROLE[role] ?? '/';

// ?as=RANGER on the sign-in link preselects a role; anything unknown falls back to Supervisor.
export const roleChoice = (value) => (ROLE_CHOICES.some((c) => c.role === value) ? value : 'SUPERVISOR');

export const roleLabel = (role) => ROLE_CHOICES.find((c) => c.role === role)?.label ?? String(role ?? '');
