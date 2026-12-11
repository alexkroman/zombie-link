// Pre-builds the phone bundle (src/client/main.js) and stylesheet (public/styles.css) and compresses them
// with Brotli + Gzip into dist/. Run at deploy build time (npm run build) so the server never needs to load
// esbuild or run level-9 compression at runtime.
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
export const DIST = path.join(ROOT, 'dist');

function hashOf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
}

// the phone gets LORE.md already parsed: lore-data.js (which reads the file with node:fs) becomes the parse's result
const loreInline = {
  name: 'lore-inline',
  setup(b) {
    b.onLoad({ filter: /[\\/]shared[\\/]lore-data\.js$/ }, async () => {
      const { parseLore } = await import('../src/shared/lore-md.js');
      return { contents: `export default ${JSON.stringify(parseLore(fs.readFileSync(path.join(ROOT, 'LORE.md'), 'utf8')))};`, loader: 'js' };
    });
  },
};

export async function buildBundle() {
  const esbuild = await import('esbuild');
  const res = await esbuild.build({
    plugins: [loreInline],
    entryPoints: [path.join(ROOT, 'src/client/main.js')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    sourcemap: false,
    logLevel: 'warning',
  });
  return Buffer.from(res.outputFiles[0].contents);
}

export async function buildStyles() {
  const esbuild = await import('esbuild');
  const res = await esbuild.build({
    entryPoints: [path.join(ROOT, 'public/styles.css')],
    bundle: true,
    write: false,
    minify: true,
    logLevel: 'warning',
  });
  return Buffer.from(res.outputFiles[0].contents);
}

function packTo(name, buf, type) {
  fs.mkdirSync(DIST, { recursive: true });
  const rawPath = path.join(DIST, name);
  const brPath = rawPath + '.br';
  const gzPath = rawPath + '.gz';
  fs.writeFileSync(rawPath, buf);
  const br = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
  const gz = zlib.gzipSync(buf, { level: 9 });
  fs.writeFileSync(brPath, br);
  fs.writeFileSync(gzPath, gz);
  return { hash: hashOf(buf), type, raw: name, br: name + '.br', gz: name + '.gz', bytes: { raw: buf.length, br: br.length, gz: gz.length } };
}

export async function buildAll() {
  const [bundleBuf, cssBuf] = await Promise.all([buildBundle(), buildStyles()]);
  const manifest = {
    '/bundle.js': packTo('bundle.js', bundleBuf, 'js'),
    '/styles.css': packTo('styles.css', cssBuf, 'css'),
  };
  fs.writeFileSync(path.join(DIST, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  buildAll().then(m => {
    for (const [url, info] of Object.entries(m)) {
      console.log(`built ${url} (${info.hash}): raw ${(info.bytes.raw / 1024).toFixed(1)} KB, br ${(info.bytes.br / 1024).toFixed(1)} KB, gz ${(info.bytes.gz / 1024).toFixed(1)} KB`);
    }
  }).catch(e => { console.error(e); process.exit(1); });
}
