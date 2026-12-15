const path = require('path');
const { serviceApp } = require('../../lib/serviceApp');
const { newsRepository } = require('./repository');
const { newsService } = require('./service');
const { newsRoutes } = require('./routes');
const { seed } = require('./seed');

/**
 * News service (ADR-0006, ADR-0008): public homepage news. It needs nothing from the other services,
 * so the homepage keeps working even when the incident or identity services are down.
 */
module.exports = {
  name: 'news',
  schema: path.join(__dirname, 'schema.sql'),
  seed,
  create({ db, config }) {
    const news = newsService({ news: newsRepository(db) });
    return { app: serviceApp({ name: 'news', internalSecret: config.internalSecret, publicRoutes: newsRoutes({ news }) }) };
  },
};
