// 1-on-1 player duels tool: determinism, sanity, and coverage of all gear/builds.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import * as G from '../src/server/match/index.js';
import * as D from '../tools/duels.js';

await G.init();

const seeded = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('1-on-1 player duels are deterministic for the same seed', () => {
  const a1 = D.makeArena([], 42), a2 = D.makeArena([], 42);
  const r1 = D.fightDuel(a1, { weapon: 'rifle', armor: 'vest' }, { weapon: 'smg', armor: 'rig' }, { range: 220, rand: seeded(7) });
  const r2 = D.fightDuel(a2, { weapon: 'rifle', armor: 'vest' }, { weapon: 'smg', armor: 'rig' }, { range: 220, rand: seeded(7) });
  a1.g.dispose(); a2.g.dispose();
  assert.deepStrictEqual(r1, r2);
  assert.ok(['A', 'B', 'draw'].includes(r1.winner));
});

test('1-on-1 player duels reflect real gear advantages (armor and upgraded gun)', () => {
  const arena = D.makeArena([], 99);
  const rand = seeded(123);
  let wins = 0;
  const n = 20;
  for (let i = 0; i < n; i++) {
    const res = D.fightDuel(arena, { weapon: 'rifle', armor: 'vest' }, { weapon: 'pistol' }, { range: 220, swap: i % 2 === 1, rand });
    if (res.winner === 'A') wins++;
  }
  arena.g.dispose();
  assert.ok(wins >= 15, `expected rifle+vest to dominate pistol in 1v1 (won ${wins}/${n})`);
});

test('duelReport formats all weapons, armors, gadgets, and starter builds', () => {
  const res = D.runDuels({ rounds: 1, seed: 7 });
  const weapons = Object.keys(G.GEAR).filter(k => G.GEAR[k].slot === 'weapon');
  const armors = Object.keys(G.GEAR).filter(k => G.GEAR[k].slot === 'armor');
  for (const w of weapons) assert.ok(res.weapons[w]?.n > 0, `missing weapon ${w}`);
  for (const a of armors) assert.ok(res.armors[a]?.n > 0, `missing armor ${a}`);
  for (const b of Object.keys(G.BUILDS)) assert.ok(res.builds[b]?.n > 0, `missing build ${b}`);
  const lines = D.duelReport(res);
  assert.ok(lines.some(l => l.includes('weapons')) && lines.some(l => l.includes('mirror duels')) && lines.some(l => l.includes('plating')));
});
