// Entry point: load settings, open the database, seed demo accounts, start listening.
const fs = require('fs');
const path = require('path');
const { loadConfig } = require('./config');
const { openDatabase } = require('./db/connection');
const { seed } = require('./db/seed');
const { createApp } = require('./app');

const config = loadConfig();
fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
const db = openDatabase(config.dbFile);
if (process.env.SEED !== 'false' && seed(db)) console.log('Seeded demo accounts (password Passw0rd!)');
createApp(db, config).listen(config.port, () => {
  console.log(`GFS API        http://localhost:${config.port}/api/v1`);
  console.log(`Dashboard      http://localhost:${config.port}/`);
});
