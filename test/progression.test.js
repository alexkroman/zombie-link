// Is the grind worth it? A player's power should climb steadily through the first month (every week brings a fight
// you'd have lost before), every permanent purchase should be felt, progress should pay in the city, and the
// gap should never turn into a stomp: a new player must still win some fights. Also checks that the bots, who stand
// in for players along the way (src/server/world/ladder.js), still own what the economy model says players own.
// Two kinds of check, as in test/pacing.test.js: guardrails fail CI; targets (TODO) list every miss without failing it.
// Run: npm test   (the full report: npm run progression)
import { test } from 'node:test';
import assert from 'node:assert';
import * as G from '../src/server/world/index.js';
import * as S from '../src/shared/sim.js';
import * as E from '../tools/economy.js';
import * as P from '../tools/progression.js';
import * as D from '../tools/duels.js';

const meas = await E.measure({ minutes: 60, seed: 1 });   // as npm run progression: fewer lives per stage is too noisy to compare
const cs = P.cohorts(meas), model = P.ladderFromModel(meas, cs), ladder = G.TUNE.BOT_LADDER;
const curve = P.powerCurve(ladder, { duels: 1000, seed: 11 }), looted = P.powerCurve(ladder, { duels: 1000, seed: 12, looted: true });   // 1000 duels a day: with 400, days 30 and 60 (identical holdings) still differed by 5-7 points from luck alone
const stages = P.byStage(meas);
console.log(P.progressionReport({ ladder: model, curve, looted, stages }, '# ').join('\n'));

const pc = v => `${(100 * v).toFixed(0)}%`;
const target = (name, fn) => test(name, { todo: 'a target the game does not hit yet' }, () => {
  const miss = []; fn((ok, why) => ok || miss.push(why)); assert.ok(!miss.length, miss.join('; '));
});
const avg = a => a.reduce((t, v) => t + v, 0) / a.length;
// the curve in four stretches: the first days, the first fortnight, the rest of the month, veterans
const BANDS = [['days 1-3', 1, 3], ['days 5-10', 5, 10], ['days 14-21', 14, 21], ['day 30+', 30, Infinity]];
const band = (c, k = 'field') => BANDS.map(([name, a, b]) => ({ name, v: avg(c.filter(r => r.day >= a && r.day <= b).map(r => r[k])) }));
const at = (c, day) => c.find(r => r.day === day);

// ---------- the bots stand in for real players ----------
test('the bot ladder still matches what the economy model says players own', () => {
  assert.strictEqual(ladder.length, model.length, 'the ladder has a row for every day the model reports (npm run progression)');
  for (const [i, row] of ladder.entries()) {
    const m = model[i], sp = P.spread(cs, row.day);
    assert.strictEqual(row.day, m.day);
    assert.ok(Math.abs(row.w - m.w) < 0.02, `day ${row.day}: ${pc(row.w)} of launches, the model says ${pc(m.w)}`);
    for (const f of P.FIELDS) {
      const [lo, hi] = sp[f];
      assert.ok(row[f] >= lo - 1 && row[f] <= hi + 1, `day ${row.day} ${f}: the ladder has ${row[f]}, players own ${lo}-${hi} (rerun npm run progression and paste BOT_LADDER)`);
    }
  }
});

// ---------- power climbs through the first month ----------
test('power climbs: each stretch of the first month wins more fights than the one before, and a month in holds the top', () => {
  for (const c of [looted, curve]) {
    const b = band(c), last = b.length - 1;   // past the month the climb levels off: day 30+ need only hold (3 points of noise)
    b.forEach((x, i) => i && assert.ok(i < last ? x.v > b[i - 1].v : x.v >= b[i - 1].v - 0.03, `${b.map(y => `${y.name} ${pc(y.v)}`).join(', ')}: power should rise every stretch`));
  }
  assert.ok(at(looted, 30).field - at(looted, 1).field >= 0.2, `a month in wins ${pc(at(looted, 30).field)} against the city, day 1 ${pc(at(looted, 1).field)}: the grind should be felt`);
});
test('power climbs week by week: no milestone day does worse than one a week or more before it (beyond 5 points of noise)', () => {
  for (const [a, b] of [[1, 7], [3, 10], [7, 14], [10, 21], [14, 30]])
    assert.ok(at(looted, b).field >= at(looted, a).field - 0.05, `day ${b} wins ${pc(at(looted, b).field)}, day ${a} ${pc(at(looted, a).field)}`);
});

test('no stomp: a new player still wins some fights, and a veteran never wins them all', () => {
  assert.ok(at(looted, 1).field >= 0.2, `a day-1 player wins ${pc(at(looted, 1).field)} of fights against the city`);
  for (const r of looted) assert.ok(r.vsNew <= 0.92, `a day-${r.day} player beats day-1 players ${pc(r.vsNew)} of the time`);
});
target('new players hold their own (a third of fights in the city) and veterans win under 85% against them', expect => {
  expect(at(looted, 1).field >= 0.33, `a day-1 player wins ${pc(at(looted, 1).field)} of fights against the city`);
  for (const r of looted) expect(r.vsNew <= 0.85, `a day-${r.day} player beats day-1 players ${pc(r.vsNew)} of the time`);
});

// ---------- every purchase is felt ----------
const pt = r => (r.winner === 'A' ? 1 : r.winner === 'draw' ? 0.5 : 0);
const rand = S.seeded(21), arenas = [D.makeArena([], 21), D.makeArena(D.COVER_WALLS, 22)];
function duel(a, b, n = 60) {   // a and b: kits for the same gun across guns, ranges and arenas
  let w = 0; const guns = ['rifle', 'smg', 'scatter', 'rail', 'chorus', 'pod'];
  for (let i = 0; i < n; i++) {
    const weapon = guns[i % guns.length], range = [130, 220, 320][i % 3];
    w += pt(D.fightDuel(arenas[i % 2], { weapon, armor: 'vest', ...a }, { weapon, armor: 'vest', ...b }, { range, swap: i % 2 === 1, rand }));
  }
  return w / n;
}
const T = (w, a) => ({ tiers: { weapon: w, armor: a, gadget: 1 } });
const felt = [
  ['a Mk II gun over Mk I', duel(T(2, 1), T(1, 1))],
  ['a Mk III gun over Mk II', duel(T(3, 1), T(2, 1))],
  ['Mk II armor over Mk I', duel(T(1, 2), T(1, 1))],
  ['Mk III armor over Mk II', duel(T(1, 3), T(1, 2))],
  ['full plating over none', duel({ plate: S.PLATING.length }, {})],
  ['a full rig of combat mods (10E) over none', duel({ rigMods: S.validRigMods(['heavy_plate', 'loader', 'unflinching', 'bandolier'], S.ENERGY_LEVELS.length - 1) }, {})],
  ['a Mk III loadout over Mk I', duel(T(3, 3), T(1, 1))],
];
arenas.forEach(a => a.g.dispose());
console.log(felt.map(([k, v]) => `# ${k}: ${pc(v)}`).join('\n'));

test('every permanent purchase is felt in a fight, and none decides it alone', () => {
  for (const [k, v] of felt) assert.ok(v >= 0.5 && v <= 0.9, `${k} wins ${pc(v)}`);
});
target('every permanent purchase wins at least 55% of fights against going without it', expect => {
  for (const [k, v] of felt) expect(v >= 0.55, `${k} wins ${pc(v)}`);
});

// ---------- progress pays in the city ----------
test('in the city, progress pays: veterans bring more home, and new players still get out', () => {
  const pool = (a, b) => { const rs = stages.filter(r => r.day >= a && r.day <= b), n = rs.reduce((t, r) => t + r.n, 0);
    return { n, income: rs.reduce((t, r) => t + r.income * r.n, 0) / n, out: rs.reduce((t, r) => t + r.out * r.n, 0) / n }; };
  const fresh = pool(1, 3), vet = pool(30, Infinity);
  assert.ok(fresh.n >= 15 && vet.n >= 15, `too few lives to tell (${fresh.n} new, ${vet.n} veteran)`);
  assert.ok(vet.income >= 1.15 * fresh.income, `veterans bring home ${vet.income.toFixed(0)} a life, new players ${fresh.income.toFixed(0)}`);
  // (not who gets out more: new bots take the easy get-out bounties, veterans the kill and last-standing ones)
  assert.ok(fresh.out >= 0.1, `new players get out only ${pc(fresh.out)} of the time`);
});

// ---------- the climb lasts a month ----------
test('the power climb lasts about a month: a regular finishes it between weeks 2 and 6', () => {
  const reg = cs.find(k => k.who === 'regular').roster;
  const done = reg.map(p => { for (let d = 1; d <= 60; d++) { const h = P.holdings(p, d); if (h.plate >= S.PLATING.length && h.mk >= 6) return d; } return 61; }).sort((a, b) => a - b);
  const med = done[done.length >> 1];
  assert.ok(med >= 14 && med <= 42, `a regular owns full plating and a Mk III loadout on day ${med}`);
});
