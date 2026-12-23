const { newId, now } = require('../../shared/ids');
const { unauthorized, forbidden, badRequest, conflict, notFound } = require('../../shared/errors');

const ROLES = ['PUBLIC', 'RANGER', 'SUPERVISOR', 'ADMIN'];
const NEEDS_POST = ['RANGER', 'SUPERVISOR'];
// Roles that can be requested on the sign-up page. Admins are never self-service.
const REQUESTABLE = ['RANGER', 'SUPERVISOR'];

/**
 * Identity and access: sign in, public registration, account management.
 *
 * Dependencies (all injected by app.js, so this file never imports bcrypt, jsonwebtoken or SQLite):
 *   users:  identity repository (findById, findByEmail, insert, list, setActive, postExists, sectors)
 *   hasher: PasswordHasher { hash, verify }
 *   tokens: TokenIssuer { issue, ttlSeconds }
 */
function identityService({ users, hasher, tokens }) {
  return {
    login(email, password) {
      if (typeof email !== 'string' || typeof password !== 'string') throw badRequest('email and password are required.');
      const user = users.findByEmail(email);
      // Same message for an unknown email and a wrong password, so nobody can tell which accounts exist.
      if (!user || !hasher.verify(password, user.password_hash)) throw unauthorized('Email or password is incorrect.');
      // Only after the password is right do we say why the account cannot be used.
      if (user.pending) throw forbidden('Your account request is waiting for an administrator to approve it.', 'ACCOUNT_PENDING');
      if (!user.active) throw unauthorized('Email or password is incorrect.');
      const accessToken = tokens.issue({ sub: user.id, role: user.role });
      return { accessToken, expiresIn: tokens.ttlSeconds, role: user.role, userId: user.id, name: user.name };
    },

    // Self-registration for members of the public (M1: public tips). Contact is optional (Act 843: collect less).
    register({ email, password, name, contact }) {
      if (contact !== undefined && contact !== null && (typeof contact !== 'string' || contact.length > 100)) {
        throw badRequest('contact must be at most 100 characters.');
      }
      return this.createUser({ email, password, name, role: 'PUBLIC', contact: contact || null });
    },

    /**
     * Sign-up page for staff (ADR-0005). The account is created locked (pending) and cannot sign in
     * until an admin approves it, so nobody reaches case data or reporter identities on their own (Q5).
     */
    requestAccount({ email, password, name, role, postId }) {
      if (!REQUESTABLE.includes(role)) throw badRequest(`role must be one of ${REQUESTABLE.join(', ')}.`);
      const created = this.createUser({ email, password, name, role, postId }, { pending: true });
      return { ...created, pending: true };
    },

    createUser({ email, password, name, role, postId, contact = null }, { pending = false } = {}) {
      if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) throw badRequest('A valid email is required.');
      if (!password || password.length < 8) throw badRequest('Password must be at least 8 characters.');
      if (!name || typeof name !== 'string' || name.trim().length > 100) throw badRequest('name is required (at most 100 characters).');
      if (!ROLES.includes(role)) throw badRequest(`role must be one of ${ROLES.join(', ')}.`);
      if (NEEDS_POST.includes(role) && (!postId || !users.postExists(postId))) {
        throw badRequest('Rangers and supervisors need a valid postId.');
      }
      if (users.findByEmail(email)) throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
      const user = {
        id: newId('usr'), email: email.toLowerCase(), password_hash: hasher.hash(password), name, role,
        post_id: NEEDS_POST.includes(role) ? postId : null, contact: role === 'PUBLIC' ? contact : null, created_at: now(),
        active: pending ? 0 : 1, pending: pending ? 1 : 0,
      };
      users.insert(user);
      return { id: user.id, email: user.email, name, role, postId: user.post_id };
    },

    listUsers: () => users.list(),
    sectors: () => users.sectors(),
    posts: () => users.posts(),

    // Admin turns down a request: the pending account is deleted (it never had any activity).
    rejectRequest(id) {
      const user = users.findById(id);
      if (!user) throw notFound('User not found.');
      if (!user.pending) throw conflict('NOT_PENDING', 'Only pending requests can be rejected. Deactivate the account instead.');
      users.removePending(id);
      return { id, rejected: true };
    },

    setActive(id, active) {
      if (!users.findById(id)) throw notFound('User not found.');
      if (typeof active !== 'boolean') throw badRequest('active must be true or false.');
      users.setActive(id, active); // approving a pending request is setActive(id, true)
      return { id, active, pending: false };
    },
  };
}

module.exports = { identityService, ROLES };
