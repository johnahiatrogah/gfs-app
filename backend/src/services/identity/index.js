const path = require('path');
const express = require('express');
const { serviceApp } = require('../../lib/serviceApp');
const { identityRepository } = require('./repository');
const { identityService } = require('./service');
const { identityRoutes } = require('./routes');
const { identityInternalRoutes } = require('./internalRoutes');
const { bcryptPasswordHasher, jwtTokenIssuer } = require('./security');
const { seed } = require('./seed');

/**
 * Identity service (ADR-0008): accounts, sign-in, ranger posts and sectors.
 * It is the only service that knows password hashes and the only one that issues access tokens.
 *
 * Composition root for this service (ADR-0004): the one place that creates its objects and wires them.
 */
module.exports = {
  name: 'identity',
  schema: path.join(__dirname, 'schema.sql'),
  seed,
  create({ db, config }) {
    const users = identityRepository(db);
    const identity = identityService({
      users,
      hasher: bcryptPasswordHasher(),
      tokens: jwtTokenIssuer(config.jwtSecret, config.tokenTtlSeconds),
    });
    const publicRoutes = express.Router().use(identityRoutes({ identity }));
    return {
      app: serviceApp({ name: 'identity', internalSecret: config.internalSecret, publicRoutes,
        internalRoutes: identityInternalRoutes({ users }) }),
    };
  },
};
