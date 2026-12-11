// Braking Light server entrypoint: Colyseus WebSocket server + static asset serving for the phone client.
// Run: npm install && npm start   then open http://localhost:3000
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server, matchMaker } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { init } from './world/index.js';
import { WorldRoom } from './room.js';
import { startLoadMonitor } from './stats.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const PORT = +process.env.PORT || 3000;

function latestMtime(dir) {
  let max = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) max = Math.max(max, latestMtime(full));
    else max = Math.max(max, fs.statSync(full).mtimeMs);
  }
  return max;
}

// Load pre-built compressed assets from dist/ (built at deploy time by tools/build.js) so production
// never loads esbuild or runs level-9 Brotli at runtime; falls back to building in dev if dist/ is missing or stale.
async function loadAssets() {
  const distDir = path.join(ROOT, 'dist');
  const manifestPath = path.join(distDir, 'manifest.json');
  let fresh = fs.existsSync(manifestPath);
  if (fresh) {
    const mtime = fs.statSync(manifestPath).mtimeMs;
    const newest = Math.max(
      latestMtime(path.join(ROOT, 'src/client')),
      latestMtime(path.join(ROOT, 'src/shared')),
      fs.statSync(path.join(ROOT, 'public/styles.css')).mtimeMs,
      fs.statSync(path.join(ROOT, 'LORE.md')).mtimeMs,   // (the bundle carries the lore parsed out of it)
    );
    fresh = newest <= mtime;
  }
  const manifest = fresh
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : await (await import('../../tools/build.js')).buildAll();
  const assets = {};
  for (const [url, info] of Object.entries(manifest)) {
    assets[url] = {
      hash: info.hash,
      type: info.type || (url.endsWith('.css') ? 'css' : 'js'),
      rawPath: path.join(distDir, info.raw),
      br: fs.readFileSync(path.join(distDir, info.br)),
      gzip: fs.readFileSync(path.join(distDir, info.gz)),
    };
  }
  return assets;
}

async function main() {
  startLoadMonitor();
  const [, assets] = await Promise.all([init(), loadAssets()]);   // (Recast loads WebAssembly / ES modules meanwhile)
  const indexHtml = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8')
    .replace('href="/styles.css"', `href="/styles.css?v=${assets['/styles.css'].hash}"`)
    .replace('src="/bundle.js"', `src="/bundle.js?v=${assets['/bundle.js'].hash}"`);

  const gameServer = new Server({
    greet: false,
    transport: new WebSocketTransport(),
    express: app => {
      app.get('/', (req, res) => res.type('html').set('Cache-Control', 'no-cache').send(indexHtml));
      for (const [url, a] of Object.entries(assets)) {
        app.get(url, (req, res) => {
          const enc = req.acceptsEncodings('br', 'gzip');
          res.type(a.type).set('Vary', 'Accept-Encoding');
          res.set('Cache-Control', req.query.v === a.hash ? 'public, max-age=31536000, immutable' : 'no-cache');
          if (enc) { res.set('Content-Encoding', enc).send(a[enc]); }
          else res.sendFile(a.rawPath);
        });
      }
    },
  });
  // everyone joins the one world (a server runs WORLDS of them; past that it's full)
  gameServer.define('world', WorldRoom).sortBy({ clients: -1 });
  // the city is up before the port opens: Render sends phones here as soon as it is open, and a phone that came while
  // the world was still being built would make a second one (refused: FULL) or race this one
  await matchMaker.onReady;   // (the Server above set it up)
  for (let i = 0; i < (+process.env.WORLDS || 1); i++) await matchMaker.createRoom('world', {});
  await gameServer.listen(PORT);
  console.log(`Braking Light running on http://localhost:${PORT}`);
}

main();
