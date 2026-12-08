// building a city's navigation mesh off the game's thread: Recast takes about 100 ms for a city, and on the
// game's thread that stalls every room on the server for three or four steps. A few workers (shared by every
// room) build it and send it back exported; game.js imports it in under a millisecond.
const { Worker, isMainThread, parentPort } = require('worker_threads');

if (!isMainThread) {
  const ready = (async () => {
    const rn = await import('recast-navigation'); await rn.init();
    return { rn, gen: await import('@recast-navigation/generators') };
  })();
  parentPort.on('message', async ({ id, pos, idx, cfg }) => {
    try {
      const { rn, gen } = await ready;
      const r = gen.generateSoloNavMesh(pos, idx, cfg);
      if (!r.success) return parentPort.postMessage({ id, error: String(r.error) });
      const bytes = rn.exportNavMesh(r.navMesh); r.navMesh.destroy();
      parentPort.postMessage({ id, bytes }, [bytes.buffer]);
    } catch (e) { parentPort.postMessage({ id, error: String(e && e.message || e) }); }
  });
}

// a pool of n workers (made the first time one is asked for); returns the buildNav that createMatch takes
function navPool(n) {
  const workers = [], waiting = new Map(); let next = 0, ids = 0;
  const spawn = i => {
    const w = new Worker(__filename);
    w.on('message', ({ id, bytes, error }) => { const k = waiting.get(id); if (!k) return; waiting.delete(id); error ? k.reject(new Error(error)) : k.resolve(bytes); });
    w.on('error', err => { for (const [id, k] of waiting) if (k.w === w) { waiting.delete(id); k.reject(err); } workers[i] = null; });
    w.unref();   // a worker doesn't keep the server (or a tool) running
    return (workers[i] = w);
  };
  return (pos, idx, cfg) => new Promise((resolve, reject) => {
    if (!workers.length) for (let i = 0; i < n; i++) spawn(i);
    const slot = next++ % n, w = workers[slot] || spawn(slot), id = ++ids;
    waiting.set(id, { resolve, reject, w });
    w.postMessage({ id, pos: new Float32Array(pos), idx: new Uint32Array(idx), cfg });
  });
}

module.exports = { navPool };
