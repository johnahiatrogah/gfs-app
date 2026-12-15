const { HEADERS } = require('../lib/userContext');

/**
 * Token check at the gateway (ADR-0008, "gateway offloading").
 * The gateway checks the access token once, then tells the service who the user is. The services
 * never see or check tokens, so the rule is written once and cannot drift between services.
 *
 * Returns the headers to forward:
 *   { user }         signed in: the user's id, role, post and name
 *   { authError }    a token was sent but is invalid/expired ('invalid') or the account is off ('inactive')
 *   {}               no token: public endpoints still work, protected ones answer 401 in the service
 *
 * Every signed-in request asks the identity service whether the account is still active, so an admin
 * who deactivates an account locks it out at once (Q5), not when its token expires.
 */
function gatewayAuthentication({ tokens, identity }) {
  return async function identify(authorization) {
    const [scheme, token] = (authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) return {};
    let claims;
    try {
      claims = tokens.verify(token);
    } catch {
      return { authError: 'invalid' };
    }
    const user = await identity.user(claims.sub); // throws 503 if identity is down
    if (!user || !user.active) return { authError: 'inactive' };
    return { user: { id: user.id, role: user.role, postId: user.postId, name: user.name } };
  };
}

module.exports = { gatewayAuthentication, HEADERS };
