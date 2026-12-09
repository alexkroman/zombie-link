// A city's navigation mesh built on a worker thread (as the server does) plays out exactly like one built in place.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import * as G from '../src/server/world/index.js';
import * as N from '../src/server/nav-worker.js';

await G.init();
test('a city built with the navmesh worker plays the same as one built in place', async () => {
  const pool = N.navPool(1);
  const play = async buildNav => {
    const m = G.createWorld({ seed: 11, buildNav, size: 4000, bots: 12 });
    await m.startOffThread();
    const seen = [];
    for (let i = 0; i < 30 * 8; i++) {
      m.update();
      const s = JSON.stringify(Object.values(m.players).map(p => [p.id, Math.round(p.x), Math.round(p.y), p.hp, p.state]));
      if (s !== seen[seen.length - 1]) seen.push(s);
    }
    m.dispose();
    return seen;
  };
  const keep = setInterval(() => {}, 1000);   // (the worker doesn't keep the process up on its own)
  const here = await play(null), there = await play(pool);
  clearInterval(keep);
  assert.ok(there.length > 30, 'the bots moved');
  assert.deepStrictEqual(there, here);
});
