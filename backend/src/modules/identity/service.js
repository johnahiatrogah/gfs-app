const { newId, now } = require('../../shared/ids');
const { unauthorized, badRequest, conflict, notFound } = require('../../shared/errors');

const ROLES = ['PUBLIC', 'RANGER', 'SUPERVISOR', 'ADMIN'];
const NEEDS_POST = ['RANGER', 'SUPERVISOR'];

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
      if (!user || !user.active || !hasher.verify(password, user.password_hash)) {
        throw unauthorized('Email or password is incorrect.');
      }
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

    createUser({ email, password, name, role, postId, contact = null }) {
      if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) throw badRequest('A valid email is required.');
      if (!password || password.length < 8) throw badRequest('Password must be at least 8 characters.');
      if (!name) throw badRequest('name is required.');
      if (!ROLES.includes(role)) throw badRequest(`role must be one of ${ROLES.join(', ')}.`);
      if (NEEDS_POST.includes(role) && (!postId || !users.postExists(postId))) {
        throw badRequest('Rangers and supervisors need a valid postId.');
      }
      if (users.findByEmail(email)) throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
      const user = {
        id: newId('usr'), email: email.toLowerCase(), password_hash: hasher.hash(password), name, role,
        post_id: NEEDS_POST.includes(role) ? postId : null, contact: role === 'PUBLIC' ? contact : null, created_at: now(),
      };
      users.insert(user);
      return { id: user.id, email: user.email, name, role, postId: user.post_id };
    },

    listUsers: () => users.list(),
    sectors: () => users.sectors(),

    setActive(id, active) {
      if (!users.findById(id)) throw notFound('User not found.');
      users.setActive(id, active);
      return { id, active: !!active };
    },
  };
}

module.exports = { identityService, ROLES };
