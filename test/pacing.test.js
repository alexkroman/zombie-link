// Match pacing: does a match play well minute to minute? Plays whole bot matches (tools/balance.js) and checks the
// shape of a match: how fast the action starts, that it builds and never goes quiet, who downs whom, how fights go,
// how the loot and the lifts play, and that the city's space suits the guns.
// Two kinds of check:
//  - guardrails (plain tests): past these the game is broken, and CI fails.
//  - targets (marked TODO): where a good match should sit. One that misses is listed as a TODO with its numbers,
//    without failing CI; once tuning brings it inside, take the todo off so it stays there.
// Bots only: a bot match ends when one rig is left, so most never reach the gates (people play longer).
// Run: npm test   (the full report: npm run balance)
import { test } from 'node:test';
import assert from 'node:assert';
import * as B from '../tools/balance.js';
import { TARGETS } from '../tools/lift.js';
import * as G from '../src/server/match/index.js';

const meas = await B.measure({ matches: 20, seed: 1 });
const P = B.pacing(meas);
console.log(B.balanceReport(meas).map(l => '# ' + l).join('\n'));

const GATES = G.TUNE.GATES, REACH = Math.max(...Object.values(G.GEAR).filter(g => g.slot === 'weapon').map(g => g.range));
const s = v => `${Math.round(v)} s`, pc = v => `${(100 * v).toFixed(0)}%`;
const within = (v, [lo, hi], what, show = pc) => assert.ok(v >= lo && v <= hi, `${what}: ${show(v)}, want ${show(lo)}-${show(hi)}`);
const band = (v, [lo, hi], what, show = pc) => [v >= lo && v <= hi, `${what}: ${show(v)}, want ${show(lo)}-${show(hi)}`];
// a target: every miss is listed (as a TODO, so CI still passes); expect(ok, why) records one
const target = (name, fn) => test(name, { todo: 'a target the game does not hit yet' }, () => {
  const miss = []; fn((ok, why) => ok || miss.push(why)); assert.ok(!miss.length, miss.join('; '));
});

// ---------- the opening ----------
test('the action starts fast but nobody is wiped on the drop', () => {
  assert.ok(P.alive[30] >= 6.5, `only ${P.alive[30].toFixed(1)} of ${G.RAIDERS} rigs still up at 0:30`);
  assert.ok(P.alive[60] >= 4, `only ${P.alive[60].toFixed(1)} rigs still up at 1:00`);
  within(P.firstSeen, [5, 30], 'first rig seen (median)', s);
  within(P.firstKill, [20, 60], 'first kill (median)', s);
  within(P.loot.firstCrate, [0, 20], 'first crate opened (median, into a life)', s);
  assert.ok(P.loot.noCrate <= 0.1, `${pc(P.loot.noCrate)} of lives never opened a crate`);
});

target('first contact comes after a moment to loot (first rig seen 0:15-0:30)', expect => {
  expect(...band(P.firstSeen, [15, 30], 'first rig seen (median)', s));
});

// ---------- the shape of a match ----------
test('a match lasts long enough to loot, fight and get out, and ends by the gates', () => {
  assert.ok(P.length.p10 >= 60, `10% of matches are over by ${s(P.length.p10)}`);
  within(P.length.p50, [75, GATES], 'match length (median)', s);
  assert.ok(P.length.p90 <= GATES + 5, `matches run to ${s(P.length.p90)}, past the gates at ${GATES}`);
  const up = meas.checks.map(t => P.alive[t]);
  up.forEach((v, i) => i && assert.ok(v <= up[i - 1] + 1e-9, `rigs up should only fall: ${up.map(v => v.toFixed(1)).join(', ')}`));
});

test('intensity builds: the middle of a match is hotter than the start, in waves', () => {
  assert.ok(P.bands.mid >= 1.3 * P.bands.early, `intensity 0-1m ${P.bands.early.toFixed(0)}, 1-2m ${P.bands.mid.toFixed(0)}: should build`);
  assert.ok(P.waves >= 2, `${P.waves.toFixed(1)} intensity waves a match: it should rise and fall more than once`);
  const tot = Object.values(P.phases).reduce((a, v) => a + v, 0);
  for (const ph of ['buildup', 'peak', 'sustain', 'relax']) assert.ok((P.phases[ph] || 0) / tot >= 0.05, `the director spends ${pc((P.phases[ph] || 0) / tot)} in ${ph}`);
});

test('no dead air: while most matches are still going, every 10 seconds has shots landing', () => {
  for (const b of P.live) if (b.active >= 0.5)
    assert.ok(b.hits >= 4, `${b.hits.toFixed(1)} hits a match at ${s(b.t)}-${s(b.t + P.stepS)}, with ${pc(b.active)} of matches still going`);
});

// ---------- who downs whom, and how ----------
test('other rigs are the main threat; the Seal and the gates are pressure, not the killers', () => {
  assert.ok(P.downedBy.rigs >= 0.6, `rigs down only ${pc(P.downedBy.rigs)} of rigs`);
  assert.ok(P.downedBy.seal <= 0.25, `the Seal downs ${pc(P.downedBy.seal)} of rigs`);
  assert.ok(P.downedBy.gates <= 0.15, `the gates catch ${pc(P.downedBy.gates)} of rigs`);
});

test('getting out is a real chance, not a lottery', () => {
  const home = P.outcome.extracted + P.outcome.won;
  within(home, [0.2, 0.6], 'rigs that get out (extracted or last standing)');
});

test('fights are quick but readable, and nobody is dogpiled', () => {
  within(P.ttk.p50, [0.5, 2], 'time to kill, first hit to downed (median)', v => `${v.toFixed(1)} s`);
  assert.ok(P.ttk.p90 <= 6, `the slowest 10% of fights take ${P.ttk.p90.toFixed(1)} s or more`);
  assert.ok(P.attackers.three <= 0.03, `3+ rigs on one target ${pc(P.attackers.three)} of combat`);
  assert.ok(P.attackers.two <= 0.2, `2+ rigs on one target ${pc(P.attackers.two)} of combat`);
});

test('many guns win fights: no gun takes most of the kills', () => {
  assert.ok(P.topGunKills <= 0.25, `one gun makes ${pc(P.topGunKills)} of the kills`);
  assert.ok(P.killingGuns >= 12, `only ${P.killingGuns} guns ever down a rig`);
  assert.ok(P.winningKits >= 8, `only ${P.winningKits} different kits ever win a match`);
});

// ---------- space and loot ----------
test('the city mixes close quarters and long lanes, mostly inside gun range', () => {
  within(P.sightlines.short, [0.25, 0.55], 'sightlines under 190 (close quarters)');
  within(P.sightlines.long, [0.2, 0.5], `sightlines past the longest gun (${REACH})`);
  within(P.sightlines.p50, [190, REACH], 'median sightline', v => `${v}`);
});

test('every district is worth going to and none is a death trap', () => {
  for (const [k, d] of Object.entries(P.districts)) {
    assert.ok(d.share >= 0.05, `only ${pc(d.share)} of lives end in the ${k}`);
    assert.ok(d.gotOut >= 0.1, `only ${pc(d.gotOut)} of the lives that end in the ${k} get out`);
  }
});

test('loot is used up, upgrades come early, and the bag decides when to leave', () => {
  within(P.loot.opened, [0.7, 0.98], 'crates opened by the end');
  within(P.loot.firstUpgrade, [0, 45], 'first gear swap (median, into a life)', s);
  assert.ok(P.loot.noUpgrade <= 0.3, `${pc(P.loot.noUpgrade)} of lives never swap gear`);
  within(P.loot.fullBag, [0.3, 0.8], 'lives that fill the bag');
  assert.ok(P.loot.vaults >= 0.15, `only ${pc(P.loot.vaults)} of lives crack a vault`);
});

target('crates are spread evenly over the map (4x4 grid varies under 40%)', expect => {
  expect(P.loot.spread < 0.4, `crate counts across a 4x4 grid vary by ${pc(P.loot.spread)}`);
});

// ---------- the lift ----------
test('calling a lift usually works and holding a pad is risky, not a death trap', () => {
  within(P.lift.success, [0.5, 0.95], 'lifts that take someone out');
  within(P.lift.downed, TARGETS.downed, 'rigs holding a pad that go down on it');
  assert.ok(meas.lifts.length >= meas.N, `only ${meas.lifts.length} lifts called in ${meas.N} matches`);
});

for (const k of ['success', 'contested', 'seal', 'gaveUp'])   // riders: bots never share a lift, so it's judged on people
  target(`the lift: ${k} on target (tools/lift.js)`, expect => expect(...band(P.lift[k], TARGETS[k], `lift ${k}`)));

// ---------- the server ----------
test('a full match steps well inside the tick budget', () => {
  assert.ok(P.step.p99 <= P.step.budget / 10, `99% of steps take up to ${P.step.p99.toFixed(2)} ms (budget ${P.step.budget.toFixed(1)})`);
});
