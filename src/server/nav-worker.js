// Building a city's navigation mesh off the game's thread: Recast takes a few seconds for the open world, and on the
// game's thread that would stall the server. A few workers (shared by every
// room) build it and send it back exported; the world imports it in under a millisecond.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

if (!isMainThread) {
  const ready = (async () => {
    const rn = await import('recast-navigation');
    await rn.init();
    return { rn, gen: await import('@recast-navigation/generators') };
  })();
  parentPort.on('message', async ({ id, pos, idx, cfg }) => {
    try {
      const { rn, gen } = await ready;
      const r = gen.generateTiledNavMesh(pos, idx, cfg);
      if (!r.success) return parentPort.postMessage({ id, error: String(r.error) });
      const bytes = rn.exportNavMesh(r.navMesh);
      r.navMesh.destroy();
      parentPort.postMessage({ id, bytes }, [bytes.buffer]);
    } catch (e) {
      parentPort.postMessage({ id, error: String((e && e.message) || e) });
    }
  });
}

// a pool of n workers (made the first time one is asked for); returns the buildNav that createWorld takes.
// Idle workers terminate after idleMs (default 15 s) to reclaim their ~100 MB V8/WASM heap between bursts.
export function navPool(n, idleMs = 15000) {
  const workers = [], busy = [], timers = [], waiting = new Map();
  let next = 0, ids = 0;
  const disarm = i => { if (timers[i]) { clearTimeout(timers[i]); timers[i] = null; } };
  const armIdle = i => {
    disarm(i);
    if (idleMs > 0 && busy[i] === 0 && workers[i]) {
      timers[i] = setTimeout(() => {
        timers[i] = null;
        if (busy[i] === 0 && workers[i]) { const w = workers[i]; workers[i] = null; w.terminate().catch(() => {}); }
      }, idleMs);
      timers[i].unref();
    }
  };
  const spawn = i => {
    const w = new Worker(new URL(import.meta.url));
    busy[i] = 0;
    w.on('message', ({ id, bytes, error }) => {
      const k = waiting.get(id); if (!k) return;
      waiting.delete(id);
      busy[k.slot] = Math.max(0, (busy[k.slot] || 1) - 1);
      armIdle(k.slot);
      error ? k.reject(new Error(error)) : k.resolve(bytes);
    });
    // a worker that fails, or exits without an 'error' (process.exit in the WASM, a resource limit), fails its builds,
    // so the world falls back to building the mesh itself instead of waiting forever ('exit' follows 'error': a no-op then)
    const retire = err => {
      for (const [id, k] of waiting) if (k.w === w) { waiting.delete(id); k.reject(err); }
      if (workers[i] === w) { disarm(i); busy[i] = 0; workers[i] = null; }
    };
    w.on('error', retire);
    w.on('exit', code => retire(new Error(`navmesh worker exited (${code})`)));
    w.unref();   // a worker doesn't keep the server (or a tool) running
    return (workers[i] = w);
  };
  return (pos, idx, cfg) => new Promise((resolve, reject) => {
    const slot = next++ % n;
    disarm(slot);
    const w = workers[slot] || spawn(slot), id = ++ids;
    busy[slot] = (busy[slot] || 0) + 1;
    waiting.set(id, { resolve, reject, w, slot });
    w.postMessage({ id, pos: new Float32Array(pos), idx: new Uint32Array(idx), cfg });
  });
}
