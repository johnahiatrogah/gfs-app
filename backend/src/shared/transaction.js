/**
 * Unit of work: run several repository calls as one all-or-nothing step.
 *
 * Services receive this function instead of the database object (Dependency Inversion):
 * they say "do these steps together" without knowing that SQLite is underneath.
 * A PostgreSQL version would offer the same `inTransaction(fn)` shape.
 */
function sqliteTransactions(db) {
  return {
    // Returns a function with the same parameters as `fn`, which runs `fn` inside BEGIN ... COMMIT.
    // If `fn` throws, everything it wrote is rolled back.
    inTransaction: (fn) => db.transaction(fn),
  };
}

// For unit tests: runs the function directly. Substitutable for the SQLite version (Liskov).
const noTransactions = { inTransaction: (fn) => fn };

module.exports = { sqliteTransactions, noTransactions };
