// World balance: does the open world play well once it has settled? Runs the bot world (tools/balance.js) and checks
// that the city stays full, runs end both ways, the action holds steady with no lulls, the loot keeps up, and the lifts
// are in reach.
// Two kinds of check:
//  - guardrails (plain tests): past these the game is broken, and CI fails.
//  - targets (marked TODO): where a good world should sit. One that misses is listed as a TODO with its numbers,
//    without failing CI; once tuning brings it inside, take the todo off so it stays there.
// Run: npm test   (the full report: npm run balance)
import { test } from 'node:test';
import assert from 'node:assert';
import * as B from '../tools/balance.js';
import { TARGETS } from '../tools/lift.js';

const meas = await B.measure({ minutes: 10, seed: 1 });
const P = B.pacing(meas);
console.log(B.balanceReport(meas).map(l => '# ' + l).join('\n'));

const s = v => `${Math.round(v)} s`, pc = v => `${(100 * v).toFixed(0)}%`;
const within = (v, [lo, hi], what, show = pc) => assert.ok(v >= lo && v <= hi, `${what}: ${show(v)}, want ${show(lo)}-${show(hi)}`);
const band = (v, [lo, hi], what, show = pc) => [v >= lo && v <= hi, `${what}: ${show(v)}, want ${show(lo)}-${show(hi)}`];
const target = (name, fn) => test(name, { todo: 'a target the game does not hit yet' }, () => {
  const miss = []; fn((ok, why) => ok || miss.push(why)); assert.ok(!miss.length, miss.join('; '));
});

test('the city stays full: bots keep the field near its target', () => {
  assert.ok(P.field.mean >= 0.75 * meas.rigs, `${P.field.mean.toFixed(1)} rigs in the field on average, target ${meas.rigs}`);
  assert.ok(P.field.min >= 0.5 * meas.rigs, `the field fell to ${P.field.min} rigs`);
});

test('runs end both ways: plenty get out, plenty go down', () => {
  within(P.outcome.out, [0.25, 0.75], 'runs extracted');
  assert.ok(P.downedBy.bot + P.downedBy.person >= 0.5, `rigs down only ${pc(P.downedBy.bot + P.downedBy.person)} of the downed: the fight should be other rigs`);
  assert.ok(P.downedBy.city <= 0.1, `${pc(P.downedBy.city)} of downs come from the city itself`);
});

test('no rounds, no lulls: every minute has fighting, and it holds steady', () => {
  assert.ok(P.perMin.quiet === 0, `${pc(P.perMin.quiet)} of minutes had almost no hits`);
  assert.ok(P.perMin.steady <= 0.35, `hits a minute vary by ${pc(P.perMin.steady)}`);
  assert.ok(P.firstFight >= 0.8, `only ${pc(P.firstFight)} of runs saw a fight`);
});

test('the loot keeps up: crates refill, a run finds one fast', () => {
  assert.ok(P.loot.shut >= 0.2, `only ${pc(P.loot.shut)} of crates are shut at any moment: refills don't keep up`);
  assert.ok(P.loot.firstCrate <= 30, `first crate at ${s(P.loot.firstCrate)} into a run`);
  assert.ok(P.loot.noCrate <= 0.25, `${pc(P.loot.noCrate)} of runs never opened a crate`);
  assert.ok(P.loot.spread <= 0.5, `crates vary by ${pc(P.loot.spread)} across the city`);
});

test('a lift is always in reach, and lifts mostly work', () => {
  assert.ok(P.padWalk.p50 <= 90, `the nearest open pad is ${s(P.padWalk.p50)} of walking away`);
  assert.ok(P.padWalk.p90 <= 180, `for 10% of rigs the nearest open pad is ${s(P.padWalk.p90)} away`);
  assert.ok(P.lift.success >= 0.4, `only ${pc(P.lift.success)} of lifts took anyone out`);
});

test('the world keeps up on one core', () => {
  assert.ok(P.step.p99 < P.step.budget / 4, `99% of steps take ${P.step.p99.toFixed(2)} ms (budget ${P.step.budget.toFixed(1)})`);
});

target('a run lasts long enough to loot, fight and get out (median 4-10 minutes)', expect => {
  expect(...band(P.run.p50, [240, 600], 'run length (median)', s));
});
target('fights are quick: 0.5-1.5 s from the first hit to downed', expect => {
  expect(...band(P.ttk.p50, [0.5, 1.5], 'time to kill (median)', v => `${v.toFixed(1)} s`));
});
target('company without crowding: another rig on screen 15-45% of the time, the first foe after a moment to loot', expect => {
  expect(...band(P.company, [0.15, 0.45], 'another rig on screen'));
  expect(...band(P.firstSeen, [20, 90], 'first foe seen (median)', s));
});
target('crates mostly stocked (over half shut at any moment)', expect => {
  expect(...band(P.loot.shut, [0.5, 1], 'crates shut'));
});
target('lifts are a fight, not a death trap', expect => {
  for (const k of ['success', 'contested', 'downed', 'seal', 'gaveUp']) expect(...band(P.lift[k], TARGETS[k], `lift ${k}`));
});
