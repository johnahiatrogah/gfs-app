const http = require('http');
const { loadConfig, SERVICE_NAMES } = require('./config');
const { openDatabase } = require('./lib/db');
const { serviceClient } = require('./lib/serviceClient');
const { createGateway } = require('./gateway/app');

const definitionOf = (name) => require(`./services/${name}`);

// Clients for every other service, as seen from inside one service.
const clientsFor = (config) => Object.fromEntries(SERVICE_NAMES.map((n) => [n, serviceClient(n, config.urls[n], config.internalSecret)]));

/**
 * Builds one service: opens ITS database, seeds demo data, creates its Express app.
 * Used by run-service.js (one process per service) and by startSystem() below.
 */
function buildService(name, config) {
  const definition = definitionOf(name);
  const db = openDatabase(config.dbFile(name), definition.schema);
  const seeded = config.seed && definition.seed ? definition.seed(db) : false;
  const built = definition.create({ db, config, clients: clientsFor(config) });
  return { name, db, seeded, ...built };
}

const listen = (server, port, host) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(port, host, () => resolve(server.address().port));
});

/**
 * The whole system inside ONE Node process, every service on its own free port, with in-memory
 * databases. Used by the tests: they talk to the real gateway over real HTTP, so they test the same
 * routing, token check and service-to-service calls as `npm start`, just faster.
 *
 * `npm start` uses start.js instead, which runs each service as its own process.
 */
async function startSystem(overrides = {}) {
  const servers = {};
  const ports = {};
  // 1. Reserve a port for every service first, so each one can be told where the others are.
  for (const name of [...SERVICE_NAMES, 'gateway']) {
    servers[name] = http.createServer();
    ports[name] = await listen(servers[name], 0, '127.0.0.1');
  }
  const urls = Object.fromEntries(SERVICE_NAMES.map((n) => [n, `http://127.0.0.1:${ports[n]}`]));
  const config = loadConfig({ inMemory: true, outboxRetryMs: 200, ...overrides, urls });

  // 2. Build each service and attach it to its server.
  const services = {};
  for (const name of SERVICE_NAMES) {
    services[name] = buildService(name, config);
    servers[name].on('request', services[name].app);
  }
  servers.gateway.on('request', createGateway({ config, clients: clientsFor(config) }));

  const closeServer = (server) => new Promise((resolve) => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
    server.closeAllConnections();
  });

  return {
    config,
    services,
    url: `http://127.0.0.1:${ports.gateway}`,
    urls,
    // Stop one service and start it again on the same port: for tests of "what if sync is down?".
    stop: (name) => closeServer(servers[name]),
    restart: (name) => listen(servers[name], ports[name], '127.0.0.1'),
    async close() {
      for (const s of Object.values(services)) if (s.stop) s.stop();
      await Promise.all(Object.values(servers).map(closeServer));
      for (const s of Object.values(services)) s.db.close();
    },
  };
}

module.exports = { startSystem, buildService, clientsFor };
