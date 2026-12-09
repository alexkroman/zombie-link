// 1-on-1 player duels (tools/duels.js): determinism, coverage of all gear and builds, and combat variety.
// Variety: no gun dominates or is useless, every gun has a range it's good at, Visitor twins match their human
// counterparts, armor, gadgets and mods each earn their slot, and paying for a build buys an edge, not a win.
// Two kinds of check, as in test/pacing.test.js: guardrails (plain tests, past these the game is broken and CI fails)
// and targets (TODO: where it should sit; a miss is listed with its numbers without failing CI. Take the todo off
// once tuning hits it). Run: npm test   (the full report: npm run duels)
import { test } from 'node:test';
import assert from 'node:assert';
import * as G from '../src/server/match/index.js';
import * as D from '../tools/duels.js';
import * as S from '../src/shared/sim.js';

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

// one full run, shared by the checks below (about a minute)
const res = D.runDuels({ rounds: 2, seed: 101 });
console.log(D.duelReport(res, '# ').join('\n'));

test('duelReport formats all weapons, armors, gadgets, mods, and starter builds', () => {
  const weapons = Object.keys(G.GEAR).filter(k => G.GEAR[k].slot === 'weapon');
  const armors = Object.keys(G.GEAR).filter(k => G.GEAR[k].slot === 'armor');
  for (const w of weapons) assert.ok(res.weapons[w]?.n > 0, `missing weapon ${w}`);
  for (const a of armors) assert.ok(res.armors[a]?.n > 0, `missing armor ${a}`);
  for (const b of Object.keys(G.BUILDS)) assert.ok(res.builds[b]?.n > 0, `missing build ${b}`);
  for (const m of S.MOD_IDS) assert.ok(res.mods[m]?.n > 0, `missing mod ${m}`);
  const lines = D.duelReport(res);
  assert.ok(lines.some(l => l.includes('weapons')) && lines.some(l => l.includes('mirror duels')) && lines.some(l => l.includes('plating')));
});

// ---------- combat variety ----------
const wr = s => s.w / s.n, pc = v => `${(100 * v).toFixed(0)}%`;
// a target: every miss is listed (as a TODO, so CI still passes); expect(ok, why) records one
const target = (name, fn) => test(name, { todo: 'a target the game does not hit yet' }, () => {
  const miss = []; fn((ok, why) => ok || miss.push(why)); assert.ok(!miss.length, miss.join('; '));
});
const within = (v, [lo, hi], what) => assert.ok(v >= lo && v <= hi, `${what}: ${pc(v)}, want ${pc(lo)}-${pc(hi)}`);
const band = (v, [lo, hi], what) => [v >= lo && v <= hi, `${what}: ${pc(v)}, want ${pc(lo)}-${pc(hi)}`];
const LOOT = Object.keys(res.weapons).filter(k => !S.SIDEARMS.includes(k) && !G.GEAR[k].boss);
const RANGES = Object.keys(res.weapons.pistol.byRange).map(Number);   // close, mid, long
const CLOSE = RANGES[0], LONG = RANGES[RANGES.length - 1];
const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const bestRange = k => Math.max(...RANGES.map(r => wr(res.weapons[k].byRange[r])));

test('no loot gun dominates or is useless against the others', () => {
  for (const k of LOOT) within(wr(res.weapons[k].vsLoot), [0.25, 0.75], `${k} vs the other loot guns`);
});
target('loot guns are close to even against each other (35%-65%)', expect => {
  for (const k of LOOT) expect(...band(wr(res.weapons[k].vsLoot), [0.35, 0.65], `${k} vs the other loot guns`));
});

test('every loot gun holds its own at some range', () => {
  for (const k of LOOT) assert.ok(bestRange(k) >= 0.4, `${k} wins at most ${pc(bestRange(k))} at any range`);
});
target('every loot gun has a range where it wins most duels', expect => {
  for (const k of LOOT) expect(bestRange(k) >= 0.5, `${k} wins at most ${pc(bestRange(k))} at any range`);
});

test('range counterplay: close-burst guns win up close and lose at long range', () => {
  for (const k of ['scatter', 'bloom']) {
    const b = res.weapons[k].byRange, c = wr(b[CLOSE]), l = wr(b[LONG]);
    assert.ok(c - l >= 0.2, `${k} wins ${pc(c)} close, ${pc(l)} long`);
  }
});
target('range counterplay: long guns are at their best at long range', expect => {
  for (const k of ['rail', 'greeting']) {
    const b = res.weapons[k].byRange, c = wr(b[CLOSE]), l = wr(b[LONG]);
    expect(l >= c, `${k} (${G.GEAR[k].name || k}) wins ${pc(c)} close, ${pc(l)} long`);
  }
});

test('every gun kills at a readable pace (median 0.8-2.0 s from the first hit)', () => {
  for (const [k, w] of Object.entries(res.weapons)) {
    const t = med(w.ttk);
    assert.ok(t >= 0.8 && t <= 2, `${k}: median time to kill ${t.toFixed(2)} s`);
  }
});

test('boss gear is worth the Warden fight, and the sidearms are a floor', () => {
  assert.ok(wr(res.weapons.seal_carbine) >= 0.4, `the Warden repeater wins ${pc(wr(res.weapons.seal_carbine))}`);
  for (const k of S.SIDEARMS) assert.ok(wr(res.weapons[k]) <= 0.55, `the ${k} sidearm wins ${pc(wr(res.weapons[k]))}`);
});
target('a found gun is an upgrade on the sidearm, and the boss gun beats most loot', expect => {
  for (const k of S.SIDEARMS) expect(wr(res.weapons[k]) <= 0.45, `the ${k} sidearm wins ${pc(wr(res.weapons[k]))}`);
  expect(wr(res.weapons.seal_carbine) >= 0.55, `the Warden repeater wins ${pc(wr(res.weapons.seal_carbine))}`);
});

// ---------- the two sides ----------
test('no Visitor twin is lopsided against its human gun', () => {
  for (const t of res.weaponTwins) within(t.hW / t.n, [0.15, 0.85], `${t.human} vs ${t.visitor} (human wins)`);
});
target('human and Visitor twins are even (40%-60%), so a side is a look, not an edge', expect => {
  for (const t of res.weaponTwins) expect(...band(t.hW / t.n, [0.4, 0.6], `${t.human} vs ${t.visitor} (human wins)`));
});

test('twin builds are close: a human build and its Visitor twin win about as often', () => {
  for (const [k, b] of Object.entries(G.BUILDS)) if (b.side === 'human') {
    const d = Math.abs(wr(res.builds[k]) - wr(res.builds[b.twin]));
    assert.ok(d <= 0.3, `${k} ${pc(wr(res.builds[k]))}, ${b.twin} ${pc(wr(res.builds[b.twin]))}`);
  }
});
target('twin builds are within 12 points of each other', expect => {
  for (const [k, b] of Object.entries(G.BUILDS)) if (b.side === 'human') {
    const d = Math.abs(wr(res.builds[k]) - wr(res.builds[b.twin]));
    expect(d <= 0.12, `${k} ${pc(wr(res.builds[k]))}, ${b.twin} ${pc(wr(res.builds[b.twin]))}`);
  }
});

// ---------- armor, gadgets, mods ----------
test('any armor beats none, and no armor is a must-have', () => {
  assert.ok(wr(res.armors.none) <= 0.25, `no armor wins ${pc(wr(res.armors.none))}`);
  const ord = Object.keys(res.armors).filter(k => k !== 'none' && !G.GEAR[k].boss);
  for (const k of ord) within(wr(res.armors[k]), [0.35, 0.75], `${k}`);
  for (const k of Object.keys(res.armors).filter(k => G.GEAR[k]?.boss))
    assert.ok(wr(res.armors[k]) >= med(ord.map(a => wr(res.armors[a]))), `boss armor ${k} wins ${pc(wr(res.armors[k]))}`);
});
target('the ordinary armors are within 20 points of each other', expect => {
  const ord = Object.keys(res.armors).filter(k => k !== 'none' && !G.GEAR[k].boss).map(k => [k, wr(res.armors[k])]).sort((a, b) => a[1] - b[1]);
  const [lo, hi] = [ord[0], ord[ord.length - 1]];
  expect(hi[1] - lo[1] <= 0.2, `${hi[0]} ${pc(hi[1])}, ${lo[0]} ${pc(lo[1])}`);
});

test('combat gadgets matter without deciding the fight', () => {
  for (const [k, g] of Object.entries(res.gadgets)) if (k !== 'none') within(wr(g), [0.35, 0.65], `${k}`);
});
target('every combat gadget does better in a fight than no gadget', expect => {
  for (const [k, g] of Object.entries(res.gadgets)) if (k !== 'none')
    expect(wr(g) >= wr(res.gadgets.none), `${k} ${pc(wr(g))}, no gadget ${pc(wr(res.gadgets.none))}`);
});

test('no weapon mod is a must-have or a dud, and each has a gun it suits', () => {
  for (const [k, m] of Object.entries(res.mods)) {
    within(wr(m), [0.3, 0.8], `${S.MODS[k].name} vs the same gun bare`);
    const best = Math.max(...Object.values(m.byGun).map(wr));
    assert.ok(best >= 0.45, `${S.MODS[k].name} wins at most ${pc(best)} on any gun`);
  }
});
target('every weapon mod helps (50%-70% vs the same gun bare)', expect => {
  for (const [k, m] of Object.entries(res.mods)) expect(...band(wr(m), [0.5, 0.7], `${S.MODS[k].name} vs the same gun bare`));
});
target('every weapon mod has a gun it clearly suits (60%+)', expect => {
  for (const [k, m] of Object.entries(res.mods)) {
    const best = Math.max(...Object.values(m.byGun).map(wr));
    expect(best >= 0.6, `${S.MODS[k].name} wins at most ${pc(best)} on any gun`);
  }
});
target('no weapon mod badly hurts a gun (30%+ vs it bare)', expect => {
  for (const [k, m] of Object.entries(res.mods)) for (const [g, b] of Object.entries(m.byGun))
    expect(wr(b) >= 0.3, `${S.MODS[k].name} on the ${g} wins ${pc(wr(b))} against the bare ${g}`);
});

// ---------- builds and progression ----------
test('paying for a build buys an edge, not a win', () => {
  const paid = Object.keys(G.BUILDS).filter(k => G.BUILDS[k].cost), free = Object.keys(G.BUILDS).filter(k => !G.BUILDS[k].cost);
  for (const k of Object.keys(G.BUILDS)) within(wr(res.builds[k]), [0.15, 0.85], `${k}`);
  const m = med(paid.map(k => wr(res.builds[k])));
  for (const k of free) assert.ok(wr(res.builds[k]) <= m, `free ${k} wins ${pc(wr(res.builds[k]))}, the paid builds' median ${pc(m)}`);
});
target('every paid build is competitive (35%-70%)', expect => {
  for (const k of Object.keys(G.BUILDS).filter(k => G.BUILDS[k].cost)) expect(...band(wr(res.builds[k]), [0.35, 0.7], `${k}`));
});

test('mirror fights: quick without armor, longer with it, and the first shot helps without deciding it', () => {
  const t0 = med(res.mirror.noAr), t1 = med(res.mirror.withAr), fs = res.firstStrike.w / res.firstStrike.n;
  assert.ok(t0 >= 0.6 && t0 <= 1.6, `mirror time to kill without armor ${t0.toFixed(2)} s`);
  assert.ok(t1 > t0, `armor should make a fight last longer: ${t0.toFixed(2)} s bare, ${t1.toFixed(2)} s with a vest`);
  within(fs, [0.55, 0.9], 'a 0.3 s head start');
});

test('plating helps, and even all of it is not a sure win', () => {
  for (const p of res.plating) within(p.w / p.n, [0.45, 0.85], `+${p.ar} plating vs +0`);
  const top = res.plating[res.plating.length - 1];
  assert.ok(top.w / top.n >= 0.55, `all the plating (+${top.ar}) wins only ${pc(top.w / top.n)} against none`);
});
target('more plating never does worse than less (beyond the noise of 60 duels: 5 points)', expect => {
  res.plating.forEach((p, i) => i && expect(p.w / p.n >= res.plating[i - 1].w / res.plating[i - 1].n - 0.05,
    `+${p.ar} wins ${pc(p.w / p.n)}, +${res.plating[i - 1].ar} wins ${pc(res.plating[i - 1].w / res.plating[i - 1].n)}`));
});
