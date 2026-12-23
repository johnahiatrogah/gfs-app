const path = require('path');
const { newsRepository } = require('./repository');
const { newsService } = require('./service');
const { newsRoutes } = require('./routes');
const { seed } = require('./seed');

/**
 * News module (ADR-0006): public homepage news, written by admins. It uses no other module.
 * Public API: none (nothing else needs news).
 */
module.exports = {
  name: 'news',
  schema: path.join(__dirname, 'schema.sql'),
  seed,
  create({ db }) {
    const news = newsService({ news: newsRepository(db) });
    return { api: {}, routes: newsRoutes({ news }) };
  },
};
