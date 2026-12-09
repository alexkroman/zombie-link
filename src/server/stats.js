// Play log JSON emitter (read by tools/logs.js) and periodic server load monitor.
import { createHistogram, monitorEventLoopDelay } from 'node:perf_hooks';

// v: the build (Render sets RENDER_GIT_COMMIT), so a change's effect can be read off before and after it
const VERSION = (process.env.RENDER_GIT_COMMIT || '').slice(0, 7);

export function stat(t, d) {
  if (!process.env.NO_STATS) console.log('stat ' + JSON.stringify({ t, at: new Date().toISOString(), v: VERSION, ...d }));
}

export const load = { steps: 0, hist: createHistogram(), rooms: new Set() };

export function startLoadMonitor() {
  const LOAD_SECS = +process.env.LOAD_SECS || 60;
  const loop = monitorEventLoopDelay({ resolution: 10 });
  loop.enable();
  let cpu0 = process.cpuUsage(), wall0 = performance.now();
  setInterval(() => {
    const cpu = process.cpuUsage(cpu0), wall = performance.now() - wall0;
    cpu0 = process.cpuUsage(); wall0 = performance.now();
    const rooms = [...load.rooms].filter(r => !r.disposed);
    const q = f => +(load.steps ? load.hist.percentile(f) / 100 : 0).toFixed(2);
    if (rooms.length) {
      stat('load', {
        rooms: rooms.length,
        people: rooms.reduce((n, r) => n + r.clients.length, 0),
        rigs: rooms.reduce((n, r) => n + r.world.info().alive, 0),
        stepsPerSec: +(load.steps / rooms.length / (wall / 1000)).toFixed(1),
        stepMs: { p50: q(50), p99: q(99), max: +(load.steps ? load.hist.max / 100 : 0).toFixed(2) },
        cpu: +((cpu.user + cpu.system) / 1000 / wall).toFixed(3),
        rssMB: Math.round(process.memoryUsage().rss / 1048576),
        heapMB: Math.round(process.memoryUsage().heapUsed / 1048576),
        lagMs: { p50: +(loop.percentile(50) / 1e6).toFixed(1), p99: +(loop.percentile(99) / 1e6).toFixed(1), max: +(loop.max / 1e6).toFixed(1) },
      });
    }
    load.steps = 0; load.hist.reset(); loop.reset();
  }, LOAD_SECS * 1000).unref();
}
