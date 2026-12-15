// Production build (ADR-0003, Q1). Bundles the ES modules into one minified file so a 3G browser makes
// 3 requests (page, CSS, script) instead of 16. Development still uses the source files directly.
//
//   npm run build   ->  web/dist/{index.html, app.js, style.css}
//
// The backend serves web/dist when NODE_ENV=production, and web/ (the sources) otherwise.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, rm, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const result = await build({
  entryPoints: [path.join(root, 'js', 'main.js')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  outfile: path.join(dist, 'app.js'),
  metafile: true,
});
await copyFile(path.join(root, 'css', 'style.css'), path.join(dist, 'style.css'));
await copyFile(path.join(root, 'sw.js'), path.join(dist, 'sw.js'));
await mkdir(path.join(dist, 'img'), { recursive: true });
await copyFile(path.join(root, 'img', 'logo.svg'), path.join(dist, 'img', 'logo.svg'));

// Same page, pointing at the bundle instead of the separate modules.
const page = (await readFile(path.join(root, 'index.html'), 'utf8'))
  .replace(/\s*<!--[\s\S]*?-->/, '')
  .replace(/\s*<link rel="modulepreload"[^>]*>/g, '')
  .replace('href="css/style.css"', 'href="style.css"')
  .replace('src="js/main.js"', 'src="app.js"');
await writeFile(path.join(dist, 'index.html'), page);

const bytes = Object.values(result.metafile.outputs).reduce((n, o) => n + o.bytes, 0);
console.log(`Built web/dist: app.js ${(bytes / 1024).toFixed(1)} KB from ${Object.keys(result.metafile.inputs).length} modules.`);
