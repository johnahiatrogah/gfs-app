const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

/**
 * Security adapters. The identity module and the auth middleware depend on these two small
 * interfaces, not on bcrypt or jsonwebtoken directly (Dependency Inversion), so either library
 * can be replaced here without touching any business rule.
 *
 *   PasswordHasher: { hash(plain) -> string, verify(plain, hash) -> boolean }
 *   TokenIssuer:    { issue(claims) -> string, verify(token) -> claims (throws if invalid) }
 */
function bcryptPasswordHasher(rounds = 10) {
  return {
    hash: (plain) => bcrypt.hashSync(plain, rounds),
    verify: (plain, hash) => bcrypt.compareSync(plain, hash),
  };
}

function jwtTokenIssuer(secret, ttlSeconds) {
  return {
    ttlSeconds,
    issue: (claims) => jwt.sign(claims, secret, { expiresIn: ttlSeconds }),
    verify: (token) => jwt.verify(token, secret),
  };
}

module.exports = { bcryptPasswordHasher, jwtTokenIssuer };
