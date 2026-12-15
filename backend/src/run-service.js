// Runs ONE service as its own process: node src/run-service.js <name>
// `npm start` (start.js) runs this once per service. You can also run one by hand, for example to
// restart only the news service: npm run service -- news
const { loadConfig, SERVICE_NAMES } = require('./config');
const { buildService, clientsFor } = require('./system');
const { createGateway } = require('./gateway/app');

const name = process.argv[2];
const config = loadConfig();

if (name === 'gateway') {
  createGateway({ config, clients: clientsFor(config) }).listen(config.gatewayPort, () => {
    console.log(`API gateway    http://localhost:${config.gatewayPort}/api/v1`);
    console.log(`Dashboard      http://localhost:${config.gatewayPort}/`);
  });
} else if (SERVICE_NAMES.includes(name)) {
  const service = buildService(name, config);
  if (service.seeded) console.log('seeded demo data (password Passw0rd!)');
  // Services listen on 127.0.0.1 only: reachable from this computer (the gateway), not from the network.
  service.app.listen(config.ports[name], config.serviceHost, () => {
    console.log(`listening on http://${config.serviceHost}:${config.ports[name]} (database ${config.dbFile(name)})`);
  });
} else {
  console.error(`Usage: node src/run-service.js <${[...SERVICE_NAMES, 'gateway'].join('|')}>`);
  process.exit(1);
}
