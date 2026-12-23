// `npm start`: the whole GFS backend in ONE Node.js process with ONE database (ADR-0009).
// Load settings, open the database, add demo data, start listening.
const { loadConfig } = require('./config');
const { openDatabase } = require('./shared/db');
const { createApp, seedAll, SCHEMAS } = require('./app');

const config = loadConfig();
const db = openDatabase(config.dbFile, SCHEMAS);
if (config.seed && seedAll(db)) console.log('Seeded demo data (password Passw0rd!)');
const { app } = createApp(db, config);
app.listen(config.port, () => {
  console.log(`GFS API        http://localhost:${config.port}/api/v1`);
  console.log(`Dashboard      http://localhost:${config.port}/`);
  console.log(`Database       ${config.dbFile}`);
});
