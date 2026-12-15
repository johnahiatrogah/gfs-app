const { unauthorized, forbidden } = require('./errors');

/**
 * Stateless authentication (Lecture 4): every request carries a bearer token.
 * Depends on two abstractions: a TokenIssuer (to check the token) and a way to find the user
 * (to refuse deactivated accounts). Both are injected by the composition root.
 */
function authenticate(tokens, findUserById) {
  return (req, _res, next) => {
    const [scheme, token] = (req.get('Authorization') || '').split(' ');
    if (scheme !== 'Bearer' || !token) return next(unauthorized('Missing access token.'));
    let claims;
    try {
      claims = tokens.verify(token);
    } catch {
      return next(unauthorized('Access token is invalid or expired.'));
    }
    const user = findUserById(claims.sub);
    if (!user || !user.active) return next(unauthorized('Account is not active.'));
    req.user = { id: user.id, role: user.role, postId: user.post_id, name: user.name };
    return next();
  };
}

// Route guard: only the listed roles may continue (Q5). Everything else gets 403.
const requireRole = (...roles) => (req, _res, next) =>
  (roles.includes(req.user.role) ? next() : next(forbidden()));

module.exports = { authenticate, requireRole };
