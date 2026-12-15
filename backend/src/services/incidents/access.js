// Access rules for one case (AR6, Q5). Out-of-scope records look like missing ones (404),
// so nobody can probe which incident ids exist.
function canViewCase(user, incident, activeAssignment) {
  if (!incident) return false;
  if (user.role === 'SUPERVISOR') return incident.post_id === user.postId;
  if (user.role === 'RANGER') {
    return incident.reporter_id === user.id || (activeAssignment && activeAssignment.ranger_id === user.id);
  }
  return false; // PUBLIC uses /me/reports (redacted); ADMIN manages accounts, not case content
}

// Reporter identity of a public tip is visible to supervisors only (M1 slide 10, Q5).
const canSeeReporterIdentity = (user) => user.role === 'SUPERVISOR';

// What a member of the public is told about their own tip: progress, not investigation details.
const PUBLIC_STATUS = {
  REPORTED: 'RECEIVED', ASSIGNED: 'UNDER_INVESTIGATION', IN_PROGRESS: 'UNDER_INVESTIGATION',
  FINDINGS_SUBMITTED: 'UNDER_INVESTIGATION', DUPLICATE: 'CLOSED', CLOSED: 'CLOSED',
};

module.exports = { canViewCase, canSeeReporterIdentity, PUBLIC_STATUS };
