// Simple first, depth a tap away: the shared rules behind the loot card's verdict (POWER) and the launch screen's
// one-button NEXT UPGRADE. Both must agree with the rest of the game: POWER with how bots judge gear, the upgrade
// order with the average operator in tools/economy.js
import { test } from 'node:test';
import assert from 'node:assert';
import * as S from '../src/shared/sim.js';
import { worth, modWorth } from '../src/server/world/helpers.js';
import { sinks } from '../tools/economy.js';

const ids = Object.keys(S.GEAR);

test("POWER is how bots value gear and mods, so the loot card's verdict and a bot's choice agree", () => {
  for (const id of ids) for (const t of [1, 2, 3]) assert.strictEqual(S.gearPower(id, t) / 100, worth({}, id, t), `${id} mk ${t}`);
  for (const id of S.MOD_IDS) assert.strictEqual(S.modPower(id) / 100, modWorth({}, id), id);
  assert.strictEqual(S.gearPower('', 1), 0, 'an empty slot has no power');
});

test('POWER: a sidearm is the weakest gun, each Mk up is stronger, and found guns are sidegrades of each other', () => {
  const guns = ids.filter(id => S.GEAR[id].slot === 'weapon');
  for (const sa of S.SIDEARMS) for (const g of guns) if (!S.SIDEARMS.includes(g)) assert.ok(S.gearPower(sa) < S.gearPower(g), `${sa} < ${g}`);
  for (const id of ids) assert.ok(S.gearPower(id, 1) < S.gearPower(id, 2) && S.gearPower(id, 2) < S.gearPower(id, 3), `${id}: Mk I < Mk II < Mk III`);
  const crate = guns.filter(g => !S.SIDEARMS.includes(g) && !S.GEAR[g].boss);
  assert.strictEqual(new Set(crate.map(g => S.gearPower(g))).size, 1, 'every crate gun has the same POWER (the duels keep them even)');
  for (const b of S.BOSS_GEAR) assert.ok(S.gearPower(b) > Math.max(...ids.filter(i => S.GEAR[i].slot === S.GEAR[b].slot && !S.GEAR[i].boss).map(i => S.gearPower(i))), `${b} outranks the crate pieces of its slot`);
});

test('NEXT UPGRADE suggests the cheapest you can afford, else the cheapest to save for', () => {
  const fresh = { plate: 0, bench: 0, owned: [...S.STARTER_RIG_MODS], items: [] };
  assert.deepStrictEqual(S.nextUpgrade(fresh, 100, 0), { kind: 'plating', salvage: S.PLATING[0].cost, cores: 0, ar: S.PLATING[0].ar }, 'a new operator saves for the first plating');
  const up = S.nextUpgrade({ ...fresh, plate: 1 }, 10000, 0);
  assert.ok(up.cores === 0 && up.kind === 'plating', 'with no cores, only a salvage-only upgrade is affordable');
  assert.strictEqual(S.nextUpgrade({ plate: S.PLATING.length, bench: S.ENERGY_LEVELS.length - 1, owned: S.RIG_MOD_IDS, items: [] }, 1e6, 1e6), null, 'nothing left to buy: no suggestion');
  const mk = S.upgradeOptions({ ...fresh, plate: S.PLATING.length, items: [{ uid: 'x', id: 'rifle', tier: 1 }, { uid: 'y', id: 'vest', tier: 3 }] }).filter(u => u.kind === 'upgrade');
  assert.deepStrictEqual(mk.map(u => [u.uid, u.tier]), [['x', 2]], 'a Mk up is offered for gear below Mk III only');
});

test("NEXT UPGRADE buys in the order tools/economy.js's average operator does", () => {
  // the operator: each run, the cheapest permanent sink it can afford whose step before is bought (gear Mk ups aside:
  // on the phone those belong to gear in the Locker)
  const left = sinks().filter(s => s.kind !== 'upgrade'), have = new Set(), econ = [];
  const st = { plate: 0, bench: 0, owned: [...S.STARTER_RIG_MODS], items: [] }, phone = [];
  let stash = 0, cores = 0, pStash = 0, pCores = 0;
  const key = u => (u.kind === 'plating' ? `plating ${st.plate + 1}` : u.kind === 'energy' ? `energy ${u.cap}` : `mod ${u.id}`);
  for (let run = 0; run < 400; run++) {
    stash += 250; cores += 1; pStash += 250; pCores += 1;
    for (;;) {
      const ok = left.filter(s => (!s.after || have.has(s.after)) && s.salvage <= stash && s.cores <= cores).sort((a, b) => a.salvage - b.salvage);
      if (!ok.length) break;
      const s = ok[0]; stash -= s.salvage; cores -= s.cores; have.add(s.id); left.splice(left.indexOf(s), 1); econ.push(s.id);
    }
    for (;;) {
      const u = S.nextUpgrade(st, pStash, pCores);
      if (!u || u.salvage > pStash || u.cores > pCores) break;
      phone.push(key(u)); pStash -= u.salvage; pCores -= u.cores;
      if (u.kind === 'plating') st.plate++; else if (u.kind === 'energy') st.bench++; else st.owned.push(u.id);
    }
  }
  assert.deepStrictEqual(phone, econ);
});
