const { newId, now } = require('../../shared/ids');
const { unauthorized, forbidden, badRequest, conflict, notFound } = require('../../shared/errors');

const ROLES = ['PUBLIC', 'RANGER', 'SUPERVISOR', 'ADMIN'];
const NEEDS_POST = ['RANGER', 'SUPERVISOR'];
// Words for each role, as the sign-in page shows them.
const ROLE_LABELS = { PUBLIC: 'Local user', RANGER: 'Ranger', SUPERVISOR: 'Supervisor', ADMIN: 'Admin' };
// Roles that can be requested on the sign-up page. Admins are never self-service.
const REQUESTABLE = ['RANGER', 'SUPERVISOR'];

/**
 * Identity and access: sign in, public registration, account management.
 *
 * Dependencies (all injected by index.js, so this file never imports bcrypt, jsonwebtoken or SQLite):
 *   users:  identity repository (findById, findByEmail, insert, list, setActive, postExists, sectors,
 *           activeSupervisorCount, setPost, rangerRequests)
 *   hasher: PasswordHasher { hash, verify }
 *   tokens: TokenIssuer { issue, ttlSeconds }
 */
function identityService({ users, hasher, tokens }) {
  return {
    /**
     * `role` is optional: the role the person picked on the sign-in page. If given, it must be the
     * account's real role. This is only a check: the token always carries the role stored here, so
     * picking another role on the page can never give more access (Q5).
     */
    login(email, password, role) {
      if (typeof email !== 'string' || typeof password !== 'string') throw badRequest('email and password are required.');
      if (role !== undefined && role !== null && !ROLES.includes(role)) throw badRequest(`role must be one of ${ROLES.join(', ')}.`);
      const user = users.findByEmail(email);
      // Same message for an unknown email and a wrong password, so nobody can tell which accounts exist.
      if (!user || !hasher.verify(password, user.password_hash)) throw unauthorized('Email or password is incorrect.');
      // Only after the password is right do we say why the account cannot be used.
      if (user.pending) throw forbidden('Your account request is waiting for an administrator to approve it.', 'ACCOUNT_PENDING');
      if (!user.active) throw unauthorized('Email or password is incorrect.');
      // Checked only after the password is right, so it tells nothing about accounts the caller cannot open.
      if (role && role !== user.role) {
        throw forbidden(`This is not a ${ROLE_LABELS[role]} account. Choose ${ROLE_LABELS[user.role]} and sign in again.`, 'ROLE_MISMATCH');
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

    /**
     * Sign-up page for staff (ADR-0005). The account is created locked (pending) and cannot sign in
     * until it is approved, so nobody reaches case data or reporter identities on their own (Q5).
     *   Supervisor: picks their post; an admin approves.
     *   Ranger: does NOT pick a post. A supervisor (into their own post) or an admin (into any post)
     *   chooses it when approving, so nobody places themselves at a post.
     */
    requestAccount({ email, password, name, role, postId }) {
      if (!REQUESTABLE.includes(role)) throw badRequest(`role must be one of ${REQUESTABLE.join(', ')}.`);
      if (role === 'RANGER' && postId !== undefined && postId !== null && postId !== '') {
        throw badRequest('Rangers do not choose a post. A supervisor or an administrator chooses it when approving the request.');
      }
      const created = this.createUser({ email, password, name, role, postId }, { pending: true });
      return { ...created, pending: true };
    },

    // Pending ranger requests with no post yet, oldest first: the supervisor's "Ranger requests" page.
    rangerRequests: () => ({ items: users.rangerRequests() }),

    /**
     * A supervisor approves a ranger request into THEIR OWN post. Safe to retry: approving a ranger
     * who is already active at this supervisor's post answers the same way.
     */
    approveRanger(supervisor, id) {
      const user = users.findById(id);
      if (!user || user.role !== 'RANGER') throw notFound('Ranger request not found.');
      if (!user.pending) {
        if (user.active && user.post_id === supervisor.postId) return { id, active: true, pending: false, postId: user.post_id };
        throw conflict('NOT_PENDING', 'This request was already handled.');
      }
      if (user.post_id) throw conflict('NOT_PENDING', 'This request was already placed at a post.');
      users.setPost(id, supervisor.postId);
      users.setActive(id, true);
      return { id, active: true, pending: false, postId: supervisor.postId };
    },

    // A supervisor turns down a ranger request that no one has placed at a post yet.
    rejectRangerRequest(id) {
      const user = users.findById(id);
      if (!user || user.role !== 'RANGER' || !user.pending || user.post_id) throw notFound('Ranger request not found.');
      users.removePending(id);
      return { id, rejected: true };
    },

    createUser({ email, password, name, role, postId, contact = null }, { pending = false } = {}) {
      if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) throw badRequest('A valid email is required.');
      if (!password || password.length < 8) throw badRequest('Password must be at least 8 characters.');
      if (!name || typeof name !== 'string' || name.trim().length > 100) throw badRequest('name is required (at most 100 characters).');
      if (!ROLES.includes(role)) throw badRequest(`role must be one of ${ROLES.join(', ')}.`);
      // A ranger's sign-up request has no post yet (approveRanger / setActive choose it).
      const postLater = pending && role === 'RANGER' && !postId;
      if (NEEDS_POST.includes(role) && !postLater && (!postId || !users.postExists(postId))) {
        throw badRequest('Rangers and supervisors need a valid postId.');
      }
      if (users.findByEmail(email)) throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
      const user = {
        id: newId('usr'), email: email.toLowerCase(), password_hash: hasher.hash(password), name, role,
        post_id: NEEDS_POST.includes(role) && postId ? postId : null, contact: role === 'PUBLIC' ? contact : null, created_at: now(),
        active: pending ? 0 : 1, pending: pending ? 1 : 0,
      };
      users.insert(user);
      return { id: user.id, email: user.email, name, role, postId: user.post_id };
    },

    /**
     * Every account, plus the ranger posts that have no active supervisor. Tips sent to such a post's
     * sectors are seen by nobody, so the admin page should warn about them.
     */
    listUsers() {
      return {
        items: users.list(),
        postsWithoutSupervisor: users.posts().filter((p) => users.activeSupervisorCount(p.id) === 0),
      };
    },

    // One account, as the admin's account list shows it (no password hash).
    getUser(id) {
      const account = users.list().find((u) => u.id === id);
      if (!account) throw notFound('User not found.');
      return account;
    },

    // The signed-in person's own profile. Contact is shown only to its owner (Act 843).
    profile(userId) {
      const u = users.findById(userId);
      if (!u) throw notFound('User not found.');
      const post = u.post_id ? users.posts().find((p) => p.id === u.post_id) : null;
      return { id: u.id, email: u.email, name: u.name, role: u.role, postId: u.post_id, postName: post ? post.name : null,
        contact: u.contact, createdAt: u.created_at };
    },

    /**
     * Change my own name, and for a local user their optional contact. Role, post and email are not
     * self-service: an admin decides those, so nobody can move themselves to another post (Q5).
     * Safe to repeat: the same body gives the same result (PATCH is idempotent here).
     */
    updateProfile(userId, body) {
      const u = users.findById(userId);
      if (!u) throw notFound('User not found.');
      const allowed = ['name', 'contact'];
      const unknown = Object.keys(body).filter((k) => !allowed.includes(k));
      if (unknown.length) throw badRequest(`Only name and contact can be changed here (not ${unknown.join(', ')}).`);
      const name = body.name === undefined ? u.name : body.name;
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) throw badRequest('name must be 1 to 100 characters.');
      let contact = u.contact;
      if (body.contact !== undefined) {
        if (u.role !== 'PUBLIC') throw badRequest('Only local users have a contact on their profile.');
        if (body.contact !== null && (typeof body.contact !== 'string' || body.contact.length > 100)) {
          throw badRequest('contact must be at most 100 characters, or null to remove it.');
        }
        contact = body.contact ? body.contact.trim() : null;
      }
      users.updateProfile(userId, { name: name.trim(), contact });
      return this.profile(userId);
    },

    /**
     * Change my own password. Needs the current one. A retry after the change already happened (the
     * phone lost the answer) succeeds too, because the new password is then already the current one.
     */
    changePassword(userId, { currentPassword, newPassword } = {}) {
      const u = users.findById(userId);
      if (!u) throw notFound('User not found.');
      if (typeof newPassword !== 'string' || newPassword.length < 8) throw badRequest('newPassword must be at least 8 characters.');
      if (typeof currentPassword !== 'string') throw badRequest('currentPassword is required.');
      if (hasher.verify(newPassword, u.password_hash)) return { changed: true };
      if (!hasher.verify(currentPassword, u.password_hash)) throw forbidden('The current password is not correct.', 'WRONG_PASSWORD');
      users.setPassword(userId, hasher.hash(newPassword));
      return { changed: true };
    },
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

    /**
     * Approve, activate or deactivate an account (admin). A post must keep at least one active
     * supervisor: without one, nobody sees or assigns the tips sent to that post (409 LAST_SUPERVISOR).
     * Approving a ranger who has no post yet needs `postId`: the admin chooses it.
     */
    setActive(id, active, postId) {
      const user = users.findById(id);
      if (!user) throw notFound('User not found.');
      if (typeof active !== 'boolean') throw badRequest('active must be true or false.');
      const needsPost = active && user.role === 'RANGER' && !user.post_id;
      if (postId !== undefined && postId !== null && !needsPost) {
        throw badRequest('postId can only be given when approving a ranger who has no post yet.');
      }
      if (needsPost) {
        if (!postId || !users.postExists(postId)) throw badRequest('Choose a valid postId for this ranger.');
        users.setPost(id, postId);
      }

      if (!active && user.active && user.role === 'SUPERVISOR' && users.activeSupervisorCount(user.post_id) <= 1) {
        throw conflict('LAST_SUPERVISOR',
          'This is the only active supervisor at this post. Approve or activate another supervisor there first.');
      }

      users.setActive(id, active); // approving a pending request is setActive(id, true)
      return { id, active, pending: false };
    },
  };
}

module.exports = { identityService, ROLES };
