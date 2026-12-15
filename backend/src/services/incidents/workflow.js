// Case status rules (M1 slide 6, M2 section 8.2). Kept on the server so Android and web obey the same rules.
// The incidents service owns the case record, so it enforces these rules on every status change, whichever
// service asks for the change (ADR-0008). The investigations service decides WHEN to ask.
//
//   REPORTED --ASSIGN--> ASSIGNED --START--> IN_PROGRESS --SUBMIT_FINDINGS--> FINDINGS_SUBMITTED --CLOSE--> CLOSED
//      |  \                 ^  |  (reassign)
//      |   \--CLOSE (DISMISSED: false tip, after human review) --> CLOSED
//       \--MARK_DUPLICATE--> DUPLICATE
const TRANSITIONS = {
  ASSIGN: { from: ['REPORTED', 'ASSIGNED'], to: 'ASSIGNED', role: 'SUPERVISOR' },
  MARK_DUPLICATE: { from: ['REPORTED'], to: 'DUPLICATE', role: 'SUPERVISOR' },
  CLOSE: { from: ['REPORTED', 'FINDINGS_SUBMITTED'], to: 'CLOSED', role: 'SUPERVISOR' },
  START: { from: ['ASSIGNED'], to: 'IN_PROGRESS', role: 'RANGER' },
  SUBMIT_FINDINGS: { from: ['IN_PROGRESS'], to: 'FINDINGS_SUBMITTED', role: 'RANGER' },
};

// A tip that was never investigated can only be dismissed; an investigated one is confirmed or not.
const OUTCOMES_FROM = { REPORTED: ['DISMISSED'], FINDINGS_SUBMITTED: ['CONFIRMED', 'NOT_CONFIRMED'] };

function canTransition(action, fromStatus) {
  const t = TRANSITIONS[action];
  return !!t && t.from.includes(fromStatus);
}

module.exports = { TRANSITIONS, OUTCOMES_FROM, canTransition };
