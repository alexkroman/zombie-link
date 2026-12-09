// Pre-builds the phone bundle (client.js) and compresses both JS assets with Brotli + Gzip into dist/.
// Run at deploy build time (npm run build) so server.js never needs to load esbuild or run level-9 compression at runtime.
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function hashOf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
}

async function buildBundle() {
  const esbuild = require('esbuild');
  const res = await esbuild.build({
    entryPoints: [path.join(ROOT, 'client.js')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    sourcemap: false,
    logLevel: 'warning',
    alias: { phaser: path.join(ROOT, 'shared/phaser-global.js') },
  });
  return Buffer.from(res.outputFiles[0].contents);
}

function packTo(name, buf) {
  fs.mkdirSync(DIST, { recursive: true });
  const rawPath = path.join(DIST, name);
  const brPath = rawPath + '.br';
  const gzPath = rawPath + '.gz';
  fs.writeFileSync(rawPath, buf);
  const br = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
  const gz = zlib.gzipSync(buf, { level: 9 });
  fs.writeFileSync(brPath, br);
  fs.writeFileSync(gzPath, gz);
  return { hash: hashOf(buf), raw: name, br: name + '.br', gz: name + '.gz', bytes: { raw: buf.length, br: br.length, gz: gz.length } };
}

async function buildAll() {
  const bundleBuf = await buildBundle();
  const phaserBuf = fs.readFileSync(path.join(ROOT, 'node_modules/phaser/dist/phaser.min.js'));
  const manifest = {
    '/bundle.js': packTo('bundle.js', bundleBuf),
    '/phaser.min.js': packTo('phaser.min.js', phaserBuf),
  };
  fs.writeFileSync(path.join(DIST, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

if (require.main === module) {
  buildAll().then(m => {
    for (const [url, info] of Object.entries(m)) {
      console.log(`built ${url} (${info.hash}): raw ${(info.bytes.raw / 1024).toFixed(1)} KB, br ${(info.bytes.br / 1024).toFixed(1)} KB, gz ${(info.bytes.gz / 1024).toFixed(1)} KB`);
    }
  }).catch(e => { console.error(e); process.exit(1); });
}

module.exports = { buildBundle, buildAll, DIST };
