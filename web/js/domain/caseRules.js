/**
 * Which review actions the dashboard offers for a case, from its status.
 *
 * This only decides which buttons to SHOW. The backend's workflow table
 * (backend/src/modules/investigations/workflow.js) is the authority and rejects anything else with
 * 409 INVALID_TRANSITION, so a stale page can never break the rules.
 */
export function availableActions(caseView) {
  const s = caseView.status;
  return {
    assign: s === 'REPORTED' || s === 'ASSIGNED',
    markDuplicate: s === 'REPORTED',
    dismiss: s === 'REPORTED',
    recordOutcome: s === 'FINDINGS_SUBMITTED',
  };
}

export const isFinal = (status) => status === 'CLOSED' || status === 'DUPLICATE';

/** Friendly text for the API errors a supervisor can actually cause. */
export function explainError(err) {
  switch (err?.code) {
    case 'VERSION_CONFLICT': return 'Someone else updated this case first. The latest version is shown below; check it and try again.';
    case 'INVALID_TRANSITION': return 'This action is no longer possible for the case in its current status.';
    case 'NETWORK_ERROR': return err.message;
    case 'OFFLINE': return "You're offline and this hasn't been saved on this device yet. Open it once while online.";
    default: return err?.message || 'Something went wrong.';
  }
}
