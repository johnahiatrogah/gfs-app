const { unauthorized, forbidden } = require('./errors');

/**
 * Stateless authentication (Lecture 4): every request carries a bearer token.
 *
 * identify() runs once for every /api/v1 request. It checks the token and asks the identity module
 * (an in-process call) whether the account is still active, so an admin who deactivates an account
 * locks it out at once (Q5), not when its token expires. It never refuses a request by itself:
 * public endpoints (news, sign-in) work without a token. Protected routes add `authenticate`.
 *
 * Depends on two abstractions, injected by the composition root (app.js):
 *   tokens: TokenIssuer { verify(token) -> claims }
 *   users:  { user(id) -> { id, role, postId, name, active } | null }  (identity module's public API)
 */
function identify({ tokens, users }) {
  return (req, _res, next) => {
    const [scheme, token] = (req.get('Authorization') || '').split(' ');
    if (scheme !== 'Bearer' || !token) return next();
    let claims;
    try {
      claims = tokens.verify(token);
    } catch {
      req.authError = 'Access token is invalid or expired.';
      return next();
    }
    const user = users.user(claims.sub);
    if (!user || !user.active) {
      req.authError = 'Account is not active.';
      return next();
    }
    req.user = { id: user.id, role: user.role, postId: user.postId, name: user.name };
    return next();
  };
}

// Route guard: the caller must be signed in.
const authenticate = (req, _res, next) => (req.user ? next() : next(unauthorized(req.authError || 'Missing access token.')));

// Route guard: only the listed roles may continue (Q5). Everything else gets 403.
const requireRole = (...roles) => (req, _res, next) =>
  (roles.includes(req.user.role) ? next() : next(forbidden()));

module.exports = { identify, authenticate, requireRole };
