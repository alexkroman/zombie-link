// The Seal's squad planner (src/server/world/squad.js): plans from facts to a goal with what the squad has, and roles
// from the plan. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import { plan, roles, goalOf } from '../src/server/world/squad.js';

const names = steps => steps && steps.map(a => a.name);
const crew = (o = {}) => ({ size: 3, gunners: 1, hounds: 2, mortars: 0, runner: false, hurt: false, ...o });

test('a squad pins, flanks, then presses in', () => {
  assert.deepStrictEqual(names(plan({}, goalOf(crew()), crew())), ['pin', 'flank', 'press-flanked']);
  assert.deepStrictEqual(names(plan({ pinned: true }, goalOf(crew()), crew())), ['flank', 'press-flanked'], 'with the rig already pinned');
  assert.deepStrictEqual(names(plan({ pinned: true, flanked: true }, goalOf(crew()), crew())), ['press-flanked'], 'pinned and flanked: in');
});

test('a mortar makes shelling the cheaper way to pressure', () => {
  const c = crew({ mortars: 1, size: 3 });
  assert.deepStrictEqual(names(plan({}, goalOf(c), c)), ['pin', 'shell', 'press-shelled']);
});

test('a rig making for a lift gets its way out cut off', () => {
  const c = crew({ runner: true });
  assert.ok(names(plan({}, goalOf(c), c)).includes('cut'));
});

test('no gun to pin with: a pack just rushes; badly hurt: it falls back', () => {
  const pack = crew({ gunners: 0, hounds: 2, size: 2 });
  assert.deepStrictEqual(names(plan({}, goalOf(pack), pack)), ['rush']);
  const hurt = crew({ hurt: true });
  assert.deepStrictEqual(names(plan({}, goalOf(hurt), hurt)), ['fall']);
});

test('roles: the nearest gun with sight pins, the rest flank, mortars shell; pressing, all guns close in', () => {
  const ms = [{ id: 1, kind: 'watcher', sight: 1, d: 200 }, { id: 2, kind: 'hound', sight: 1, d: 120 }, { id: 3, kind: 'mortar', sight: 0, d: 400 }];
  const c = crew({ mortars: 1 });
  let r = roles(plan({}, { down: true }, { ...c, mortars: 0 }), ms);
  assert.strictEqual(r.get(1), 'pin'); assert.strictEqual(r.get(2), 'flank'); assert.strictEqual(r.get(3), 'shell');
  r = roles(plan({ pinned: true, flanked: true }, { down: true }, c), ms);
  assert.strictEqual(r.get(1), 'press'); assert.strictEqual(r.get(2), 'press'); assert.strictEqual(r.get(3), 'shell');
  r = roles(plan({}, { safe: true }, crew({ hurt: true })), ms);
  assert.strictEqual(r.get(1), 'fall'); assert.strictEqual(r.get(3), 'shell');
});
