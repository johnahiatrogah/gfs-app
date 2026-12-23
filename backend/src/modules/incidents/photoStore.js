const fs = require('fs');
const path = require('path');

/**
 * Where photo bytes live. The incidents module depends on this small interface:
 *   PhotoStore: { save(name, buffer), pathOf(name) }
 * Today it is a private folder on disk. For deployment, an object-storage version with the same two
 * methods can replace it in index.js without changing the service (Open/Closed, Dependency Inversion).
 */
function localDiskPhotoStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return {
    save: (name, buffer) => fs.writeFileSync(path.join(dir, name), buffer),
    pathOf: (name) => path.join(dir, name),
  };
}

module.exports = { localDiskPhotoStore };
