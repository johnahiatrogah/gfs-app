const crypto = require('crypto');
const newId = (prefix) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
const now = () => new Date().toISOString();
module.exports = { newId, now };
