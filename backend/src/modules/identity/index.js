const path = require('path');
const { identityRepository } = require('./repository');
const { identityService } = require('./service');
const { identityRoutes } = require('./routes');
const { bcryptPasswordHasher } = require('./security');
const { seed } = require('./seed');

/**
 * Identity module: accounts, sign-in, ranger posts and sectors.
 * It is the only module that reads password hashes and the only one that issues access tokens.
 *
 * Public API (for the other modules and the auth middleware):
 *   user(id)             -> { id, name, role, postId, contact, active, pending } | null
 *   sector(id)           -> { id, name, postId, postName } | null
 *   rangersAtPost(postId)-> [{ id, name }]   active rangers a supervisor can assign
 */
module.exports = {
  name: 'identity',
  schema: path.join(__dirname, 'schema.sql'),
  seed,
  create({ db, config, shared }) {
    const users = identityRepository(db);
    const identity = identityService({ users, hasher: bcryptPasswordHasher(), tokens: shared.tokens });
    const api = {
      user(id) {
        const u = users.findById(id);
        return u ? { id: u.id, name: u.name, role: u.role, postId: u.post_id, contact: u.contact,
          active: !!u.active, pending: !!u.pending } : null;
      },
      sector: (id) => users.sectors().find((s) => s.id === id) || null,
      rangersAtPost: (postId) => users.activeRangersAtPost(postId),
    };
    return { api, routes: identityRoutes({ identity, rateLimits: config.rateLimits }) };

  },
};
