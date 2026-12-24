/**
 * The GFS API as the dashboard sees it: one function per endpoint it uses (see docs/api/README.md).
 * Views call these functions and never build URLs or headers themselves.
 *
 * Depends on an HTTP client with { request, blob } (Dependency Inversion): tests pass a fake one.
 */
const id = encodeURIComponent;

export function createGfsApi(http) {
  const patchCase = (incidentId, body) =>
    http.request(`/incidents/${id(incidentId)}`, { method: 'PATCH', body, idempotent: true });

  return {
    // role: what the person picked on the sign-in page. The server checks it against the account (403 ROLE_MISMATCH).
    login: (email, password, role) => http.request('/auth/login', { method: 'POST', body: { email, password, role } }),
    // Local users (the public) create their own account and are signed in at once.
    register: (form) => http.request('/auth/register', { method: 'POST', body: form }),

    sectors: () => http.request('/sectors'),

    // Staff sign-up (ADR-0005). No token needed.
    posts: () => http.request('/posts'),
    requestAccount: (form) => http.request('/auth/account-requests', { method: 'POST', body: form }),

    // Homepage news (public) and admin news editing (ADR-0006).
    latestNews: ({ cursor, limit = 6 } = {}) => {
      const q = new URLSearchParams({ limit: String(limit) });
      if (cursor) q.set('cursor', cursor);
      return http.request(`/news?${q}`);
    },
    createNews: (article) => http.request('/admin/news', { method: 'POST', body: article }),
    updateNews: (newsId, article) => http.request(`/admin/news/${id(newsId)}`, { method: 'PUT', body: article }),
    deleteNews: (newsId) => http.request(`/admin/news/${id(newsId)}`, { method: 'DELETE' }),

    // Admin: account requests and accounts.
    users: () => http.request('/admin/users'),
    // postId: only when approving a ranger who has no post yet (the admin chooses it).
    setUserActive: (userId, active, postId) =>
      http.request(`/admin/users/${id(userId)}`, { method: 'PATCH', body: postId ? { active, postId } : { active } }),
    rejectRequest: (userId) => http.request(`/admin/users/${id(userId)}`, { method: 'DELETE' }),

    // Supervisor: ranger sign-up requests. Approving places the ranger at the supervisor's own post.
    rangerRequests: () => http.request('/ranger-requests'),
    approveRanger: (userId) => http.request(`/ranger-requests/${id(userId)}/approve`, { method: 'POST' }),
    rejectRangerRequest: (userId) => http.request(`/ranger-requests/${id(userId)}`, { method: 'DELETE' }),

    listIncidents({ status,
 threatType, locationFlag, cursor, limit = 20 } = {}) {
      const q = new URLSearchParams({ limit: String(limit) });
      if (status) q.set('status', status);
      if (threatType) q.set('threatType', threatType);
      if (locationFlag) q.set('locationFlag', locationFlag);
      if (cursor) q.set('cursor', cursor);
      return http.request(`/incidents?${q}`);
    },

    getIncident: (incidentId) => http.request(`/incidents/${id(incidentId)}`),
    possibleDuplicates: (incidentId) => http.request(`/incidents/${id(incidentId)}/possible-duplicates`),
    rangers: () => http.request('/rangers'),
    photo: (incidentId, photoId) => http.blob(`/incidents/${id(incidentId)}/photos/${id(photoId)}`),

    // Ranger and local user pages.
    myReports: () => http.request('/me/reports?limit=50'),
    myAssignments: () => http.request('/me/assignments'),
    createReport: (report) => http.request('/incidents', { method: 'POST', body: report, idempotent: true }),
    updateAssignment: (assignmentId, change) =>
      http.request(`/assignments/${id(assignmentId)}`, { method: 'PATCH', body: change, idempotent: true }),

    // Every case change sends the version the supervisor was looking at (409 VERSION_CONFLICT if stale).
    assign: (incidentId, rangerId, expectedVersion) =>
      http.request(`/incidents/${id(incidentId)}/assignments`, { method: 'POST', body: { rangerId, expectedVersion }, idempotent: true }),

    markDuplicate: (incidentId, duplicateOf, expectedVersion) =>
      patchCase(incidentId, { status: 'DUPLICATE', duplicateOf, expectedVersion }),

    close: (incidentId, outcome, note, expectedVersion) =>
      patchCase(incidentId, { status: 'CLOSED', outcome, note: note || undefined, expectedVersion }),
  };
}
