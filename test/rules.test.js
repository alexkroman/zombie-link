// The world's rules, driven directly: shooting, loot, extraction, launching and relaunching, the city's lifecycles.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import * as G from '../src/server/world/index.js';
import * as L from '../src/shared/lore.js';
import * as S from '../src/shared/sim.js';

await G.init();
// a small world with no bots and (unless asked for) none of the Seal's sentries: they have their own tests
const world = (o = {}) => { const w = G.createWorld({ withSeal: false, bots: 0, size: 4000, ...o }); w.start(); return w; };
// an empty arena in a world: everyone given is (re)launched into the field, and the walls, crates, loot and pads are cleared
function arena(w, ...ps) { for (const p of ps) w.deploy(p); w.walls = []; w.crates = []; w.items = []; w.pads = []; w.contracts.quiet(); }
// an open extraction pad (it never shuts on its own)
const openPad = (x, y) => ({ x, y, open: true, at: 0, closeAt: 1e9, call: null, cool: 0, arm: 0 });
const g = world();
const ok = (c, m) => test(m, () => assert.ok(c, m));   // checked now, reported in order
const a = g.addPlayer('A', false), b = g.addPlayer('B', false), c = g.addPlayer('C', false);
ok([a, b, c].every(p => p.state === 'spec'), 'a person joins on the launch screen, not in the field');
for (const p of [a, b, c]) p.build = '';   // no build: the plain arm pistol, for the shooting tests
g.update();
ok([a, b, c].every(p => p.state === 'spec'), 'nobody is dropped in without launching');
for (const p of [a, b, c]) g.input(p, 'launch', {});
g.update();
ok([a, b, c].every(p => p.state === 'in' && p.kit.weapon === 'pistol' && p.ar === 0), 'launching drops you in with a pistol');
g.walls = []; g.crates = []; g.items = []; g.pads = [];
const park = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
const run = (s, f) => { for (let i = 0; i < 30 * s; i++) { f && f(); g.update(); } };
function fresh() { arena(g, a, b, c); }
fresh();
// shooting is manual
park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); a.hp = b.hp = 100;
run(1, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });
ok(b.hp === 100 && a.hp === 100, 'nobody fires without pulling the trigger');
a.aimA = Math.PI; a.trig = true; run(1, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });
ok(b.hp === 100 && g.bullets.length + 0 >= 0 && Math.cos(a.aim) < -0.9, 'aiming away from someone misses them');
a.aimA = 0; run(0.5, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });   // (short: crits could down B)
ok(b.hp < 100, `holding the trigger while aiming at someone hits them (B hp ${b.hp | 0})`);
a.trig = false; a.aimA = null; b.hp = 100; run(1, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });
const hp0 = b.hp; a.aim = 0; a.pull = true; run(0.5, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });
ok([1, S.CRIT.mult].some(m => Math.abs(b.hp - (hp0 - G.GEAR.pistol.dmg * G.TUNE.DMG * m)) < 1e-6), `a tap fires one shot the way you face (${hp0} -> ${b.hp | 0})`);
// Killer identity must survive duplicate display names, and reserved names cannot impersonate game actors.
fresh();
g.input(a, 'name', { name: 'same' }); g.input(c, 'name', { name: 'same' });
g.damageRaider(b, 999, c);
ok(b.killer === 'same' && b.killerId === c.id && b.killerId !== a.id, 'a death records the killer ID even when names match');
for (const name of ['rook', 'THE CITY', 'the city', 'A SENTRY']) {
  g.input(a, 'name', { name });
  ok(a.name === 'Raider', `reserved name cannot impersonate a game actor (${name})`);
}
g.input(a, 'name', { name: 'A' }); g.input(c, 'name', { name: 'C' });
fresh();
ok(b.killerId === 0 && b.killer === '', 'launching again clears the previous killer ID');
// loot
fresh(); park(a, 0, 0); park(b, 900, 900); park(c, -900, 900);
g.crates = [{ x: 0, y: 0, open: false, t: 0 }];
run(1.2, () => { park(a, 0, 0); park(b, 900, 900); park(c, -900, 900); });
ok(g.crates[0].open && a.salvage > 0, 'searching a crate for 1s opens it and pays salvage');
// ordinary crates drop gear rarely (~GEAR_CHANCE, ARC Raiders style) instead of flooding every crate
{
  let gearCrates = 0, hiTier = 0;
  for (let i = 0; i < 80; i++) {
    g.items = []; g.crates = [{ x: 0, y: 0, open: false, t: 0 }];
    run(1.2, () => { park(a, 0, 0); park(b, 900, 900); park(c, -900, 900); });
    const gs = g.items.filter(it => it.k === 'g');
    if (gs.length) gearCrates++;
    if (gs.some(it => it.t > 1)) hiTier++;
  }
  ok(gearCrates > 0 && gearCrates < 22 && hiTier === 0, `ordinary crates rarely drop Mk I gear (${gearCrates}/80, hiTier ${hiTier})`);
  g.items = []; g.crates = [{ x: 0, y: 0, open: false, t: 0, vault: true }];
  run(G.TUNE.VAULT_TIME + 0.5, () => { park(a, 0, 0); park(b, 900, 900); park(c, -900, 900); });
  ok(g.crates[0].open && g.items.some(it => it.k === 'g'), 'cracking a vault always drops gear');
}
g.items = [{ id: 9001, x: 0, y: 0, k: 'g', v: 'plate' }]; g.update();
ok(a.offer && a.offer.id === 9001 && a.kit.armor === '', 'standing on gear offers it without equipping it');
g.equip(a, g.items[0]);
ok(a.kit.armor === 'plate' && a.ar === G.GEAR.plate.ar, `equipping bulwark plating gives ${G.GEAR.plate.ar} armor`);
// going down ends your run; you launch again from the launch screen, with the build you picked there
g.damageRaider(b, 999, c);
ok(b.state === 'dead' && b.killer === 'C' && b.endT === g.time && a.state === 'in' && c.state === 'in', 'going down ends your run (and only yours): the world goes on');
g.damageRaider(a, 999, null); g.damageRaider(c, 999, null);
g.input(a, 'build', { id: 'brawler' }); g.input(b, 'build', { id: 'scout' }); g.input(c, 'build', { id: 'nope' });
for (const p of [a, b, c]) g.input(p, 'launch', {});
run(G.TUNE.RELAUNCH + 0.5);
ok([a, b, c].every(p => p.state === 'in') && a.kit.weapon === 'scatter' && b.kit.weapon === 'smg' && b.ar === 0 && c.kit.weapon === 'pistol',
  'launching again drops you in with the build you picked');

// aim assist (always on): a shot aimed close to a drone bends onto it; it never fires for you
{
  const g2 = world(), A = g2.addPlayer('A', false), B = g2.addPlayer('B', false);
  const setup = () => arena(g2, A, B);
  const hold = () => { Object.assign(A, { x: 0, y: 0, dx: 0, dy: 0, lx: 0, ly: 0 }); Object.assign(B, { x: 150, y: 0, dx: 0, dy: 0, lx: 150, ly: 0 }); };
  const shoot = (aim, f = 1) => { setup(); hold(); B.hp = 100; B.ar = 0; g2.input(A, 'aim', { a: aim, f }); for (let i = 0; i < 30; i++) { hold(); g2.update(); } g2.input(A, 'aim', { a: null, f: 0 }); for (let i = 0; i < 20; i++) { hold(); g2.update(); } return B.hp; };
  ok(shoot(0.18) < 100, 'aiming 10 degrees off a drone still hits');
  ok(shoot(1.2) === 100, 'aim assist does not reach a drone far off your aim');
  ok(shoot(0.05, 0) === 100, 'aim assist never fires for you');
  setup(); hold(); B.hp = 100; A.face = Math.PI;
  g2.input(A, 'aim', { a: Math.PI, f: 1 }); g2.input(A, 'aim', { a: null, f: 0 }); for (let i = 0; i < 20; i++) { hold(); g2.update(); }
  ok(B.hp === 100, 'a tap facing away from a drone misses it');
  // the gun follows a firm push on the move stick, ignores a thumb lifting off, and comes back after a shot
  setup(); hold(); A.dx = 0, A.dy = 1; g2.update(); hold(); A.dx = 0.1; A.dy = -0.1; g2.update();
  ok(Math.abs(A.aim - Math.PI / 2) < 1e-6, 'a light touch on the move stick does not swing the gun');
  g2.input(A, 'aim', { a: 0.05, f: 1 }); g2.input(A, 'aim', { a: null, f: 0 }); for (let i = 0; i < 5; i++) { hold(); g2.update(); }
  ok(Math.abs(A.aim - Math.PI / 2) < 1e-6, 'after a shot the gun points back the way you walked');
  // letting go of the aim stick keeps that aim a moment, then the gun turns back to your walk
  setup(); hold(); g2.input(A, 'aim', { a: 1, f: 0 }); g2.update(); g2.input(A, 'aim', { a: null, f: 0 });
  for (let i = 0; i < 30 * S.AIM_HOLD * 0.6; i++) { hold(); A.dx = 0; A.dy = -1; g2.update(); }
  ok(Math.abs(A.aim - 1) < 1e-6, 'just after you let go of the aim stick, the gun keeps that aim');
  for (let i = 0; i < 30 * S.AIM_HOLD; i++) { hold(); A.dx = 0; A.dy = -1; g2.update(); }
  ok(Math.abs(A.aim + Math.PI / 2) < 1e-6, 'a moment later it turns back to the way you walk');
  // firing slows you a little: a drone holding the trigger covers less ground than one that isn't
  const run = f => { setup(); Object.assign(A, { x: 0, y: -400, lx: 0, ly: -400 }); Object.assign(B, { x: 3000, y: 3000, lx: 3000, ly: 3000 }); g2.input(A, 'aim', { a: Math.PI / 2, f });
    for (let i = 0; i < 30; i++) { A.dx = 1; A.dy = 0; g2.update(); } g2.input(A, 'aim', { a: null, f: 0 }); return A.x; };
  const still = run(0), firing = run(1);
  ok(firing < still * 0.95 && firing > still * 0.6, `firing slows you, a little (${still | 0} vs ${firing | 0} px in a second)`);
  // a phone's step carries its aim and trigger: the shot goes on that very step
  setup(); hold(); A.cool = 0; const fired0 = g2.events.length;
  g2.input(A, 'input', { dx: 0, dy: 0, a: 0, aiming: true, f: true }); g2.update();
  ok(g2.events.some(e => e[0] === 'b' && e[6] === A.id) && A.recoilN === S.RECOIL, 'a step with the trigger held fires on that step, and starts the recoil');
  g2.input(A, 'input', { dx: 0, dy: 0, a: 0, aiming: true, f: false }); g2.update();
  ok(!A.trig, 'the next step without the trigger lets go');
  const blocked = (a, b) => S.lineBlocked(g2.phys, a, b);
  g2.walls = [{ x: 60, y: -40, w: 30, h: 80, k: 'w' }]; hold();
  ok(S.assistTarget(A, 0, 300, [B], blocked) === null, 'aim assist does not lock onto a drone behind a wall');
  const open = () => false, near = { x: 60, y: 0 }, far = { x: 290, y: 0 };
  ok(S.assistTarget(A, 0.4, 300, [near], open) === near && S.assistTarget(A, 0.4, 300, [far], open) === null,
    'aim assist is forgiving up close and needs a steadier aim far away');
  const one = { x: 200, y: 20 }, two = { x: 200, y: -20 };
  ok(S.assistTarget(A, -0.08, 300, [one, two], open, { prev: one }) === one, 'once locked on, the lock holds against a drone just as close to your aim');
  ok(S.assistTarget(A, 0.7, 300, [one], open, { tap: true }) === one, 'a tap fires at a drone you are roughly facing');
}

// extraction: salvage from crates and wrecks; stand on an open pad to get out with it
{
  const g3 = world(), A = g3.addPlayer('A', false), B = g3.addPlayer('B', false), C = g3.addPlayer('C', false);
  for (const p of [A, B, C]) p.build = '';
  arena(g3, A, B, C);
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const hold = () => { at(A, 0, 0); at(B, 600, 0); at(C, -600, 0); };
  const step = (s, f = hold) => { for (let i = 0; i < 30 * s; i++) { f(); g3.update(); } };
  g3.crates = [{ x: 0, y: 0, open: false, t: 0 }]; step(1.2);
  ok(A.salvage >= G.TUNE.CRATE_SALVAGE[0], `searching a crate gives salvage (A carries ${A.salvage})`);
  B.salvage = S.POCKET + 70; g3.damageRaider(B, 999, C); const kept = g3.events.find(e => e[0] === 'k' && e[1] === B.id); g3.update();
  ok(B.salvage === 0 && g3.items.some(i => i.k === 's' && i.v === 70), 'a downed drone drops the salvage it carried');
  ok(kept && kept[2] === S.POCKET, `but its safe pocket keeps ${S.POCKET} salvage, sent to the phone for the stash`);
  const s0 = C.salvage, drop = g3.items.find(i => i.k === 's'), dv = drop.v; step(0.2, () => { at(A, 0, 0); at(C, drop.x, drop.y); });
  ok(C.salvage === s0 + dv, 'walking over salvage picks it up');
  g3.pads.push(openPad(0, 0));
  // (news of a lift is told to the phones near it: an 'f' event)
  const told = (re, s, f) => { let heard = false; step(s, () => { (f || hold)(); heard = heard || g3.events.some(e => e[0] === 'f' && re.test(e[3])); }); return heard || g3.events.some(e => e[0] === 'f' && re.test(e[3])); };
  ok(!told(/CALLED THE LIFT/, 0.5), 'walking across a pad doesn\'t call the lift');
  ok(told(/CALLED THE LIFT/, G.CALL_ARM), 'standing on an open pad a moment calls the lift, and everyone near is told');
  step(G.EXTRACT / 2); g3.damageRaider(A, 1, C); step(1);
  ok(A.state === 'in' && A.ext > G.EXTRACT / 2, 'a hit doesn\'t stop a called lift: hold the pad');
  const carried = A.salvage + (A.mats || []).reduce((s, m) => s + S.matPay(m, A.side), 0); step(G.EXTRACT / 2);
  ok(A.state === 'out' && A.endT > 0 && A.endT <= g3.time && A.banked === carried && C.state === 'in', `still on the pad when the lift comes (${G.EXTRACT}s) gets you out with your salvage (and the world goes on for whoever's still in: ${A.state} banked ${A.banked} of ${carried}, C ${C.state})`);
  g3.dispose();
}

// a seed replays a world: the same city, the same loot, the same bots' choices
{
  const play = () => { const m = world({ seed: 7, bots: 6 }); for (let i = 0; i < 30 * 40; i++) m.update();
    const r = JSON.stringify([m.walls.length, m.walls[3], m.crates.map(c => [c.x | 0, c.y | 0, c.open]), m.pads.map(d => [d.x | 0, d.y | 0]), m.items.map(i => i.v), Object.values(m.players).map(p => [p.name, p.x | 0, p.y | 0, p.hp | 0, p.job && p.job.id])]); m.dispose(); return r; };
  ok(play() === play(), 'the same seed replays the same world');
}

// relics: found in the ruins, dropped by downed drones, banked on extraction; launching with a build is announced so the phone pays
{
  const g4 = world({ seed: 3 }), A = g4.addPlayer('A', false), B = g4.addPlayer('B', false), C = g4.addPlayer('C', false);
  A.build = 'scout';
  arena(g4, A, B, C);
  const launched = g4.events.find(e => e[0] === 'l' && e[1] === A.id);
  ok(launched && launched[2] === 'scout' && A.kit.weapon === 'smg', 'launching with a build is announced to the phone, which pays for it from its salvage stash');
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g4.update(); } };
  g4.items = [{ id: 9100, x: 0, y: 0, k: 'r', v: 'A PAPER CRANE' }]; step(0.2, () => { at(A, 0, 0); at(B, 600, 0); at(C, -600, 0); });
  ok(A.relics.length === 1 && A.relics[0] === 'A PAPER CRANE' && !g4.items.length, 'walking over a relic picks it up');
  A.relics.unshift('A DOOR KEY');   // the first relic goes in the safe pocket
  g4.damageRaider(A, 999, B); const kept4 = g4.events.find(e => e[0] === 'k' && e[1] === A.id); g4.update();
  ok(kept4 && kept4[3][0] === 'A DOOR KEY' && kept4[2] === 0, 'the safe pocket keeps a relic first');
  ok(A.relics.length === 0 && g4.items.filter(i => i.k === 'r' && i.v === 'A PAPER CRANE').length === 1, 'a downed drone drops its relics, by name');
  const r = g4.items.find(i => i.k === 'r'); step(0.2, () => { at(B, r.x, r.y); at(C, -600, 0); });
  g4.pads.push(openPad(B.x, B.y)); const bx = B.x, by = B.y;
  step(G.EXTRACT + G.CALL_ARM + 0.5, () => { at(B, bx, by); at(C, -600, 0); });
  ok(B.state === 'out' && B.bankedRelics === 1, 'extracting banks the relics you carry');
  g4.dispose();
}
{ // vaults: the only relics; slow to crack, loud, and they hand out what you're missing; the archive's sets unlock things
  const g7 = world({ seed: 8, bots: 4 }), A = g7.addPlayer('A', false, [['have', { relics: S.RELICS.slice(0, -1) }]]), B = g7.addPlayer('B', false);
  g7.deploy(A); g7.deploy(B);
  const vaults = g7.crates.filter(c => c.vault);
  ok(vaults.length >= 2 && vaults.length === Math.max(1, Math.round(g7.crates.length * G.TUNE.VAULT_SHARE)), `a share of the city's crates are vaults (${vaults.length} of ${g7.crates.length})`);
  ok(Object.values(g7.players).every(p => p.relics.length === 0), 'nobody drops in carrying a relic');
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const others = Object.values(g7.players).filter(p => p !== A);
  const hold = () => others.forEach((p, i) => at(p, -1400 + i * 40, -1400));
  const crate = g7.crates.find(c => !c.vault && c !== vaults[0]);
  for (let i = 0; i < 30 * 1.2; i++) { at(A, crate.x, crate.y); hold(); g7.update(); }
  ok(crate.open && !g7.items.some(i => i.k === 'r'), 'an ordinary crate opens in about a second and holds no relic');
  const v = vaults[0]; let loud = false;
  for (let i = 0; i < 30 * 2; i++) { at(A, v.x, v.y); hold(); g7.update(); loud = loud || g7.events.some(e => e[0] === 'f' && /CRACKING A VAULT/.test(e[3])); }
  ok(!v.open && loud, 'a vault takes longer, and everyone near hears it being cracked');
  for (let i = 0; i < 30 * 2.5 && !v.open; i++) { at(A, v.x, v.y); hold(); g7.update(); }
  const r = g7.items.find(i => i.k === 'r');   // (it lands at the vault's foot: A may have picked it up already)
  if (r) for (let i = 0; i < 3; i++) { at(A, r.x, r.y); hold(); g7.update(); }
  ok(v.open && A.relics.length === 1 && S.RELICS.includes(A.relics[0]), `a cracked vault drops a relic, named when it's picked up (${A.relics[0]})`);
  // with all but one, the one still missing turns up far more often than chance
  let hits = 0; for (let i = 0; i < 200; i++) { A.relics = []; g7.items = [...g7.items, { id: 9900 + i, x: A.x, y: A.y, k: 'r', v: '?' }]; at(A, A.x, A.y); hold(); g7.update(); hits += A.relics[0] === S.RELICS.at(-1); }
  ok(hits > 60, `a vault relic is far more often one you're missing than chance (${hits}/200, chance ~${Math.round(200 / S.RELICS.length)}; about half are biased)`);
  ok(S.rewardsOf(S.RELICS.slice(0, 4)).has('scout') && !S.rewardsOf(S.RELICS.slice(0, 3)).size, 'a full set of four unlocks its reward');
  g7.input(A, 'have', { relics: S.ARCHIVE.find(a => a.reward === 'quick').relics });
  ok(A.perks.has('quick'), 'the VISITORS set gives QUICK HANDS');
  ok(S.rewardsOf(S.ARCHIVE.find(a => a.name === 'THE SHIFT').relics).has('steady') && S.PERKS.steady.search < 1, 'THE SHIFT gives STEADY HANDS, which stacks with QUICK HANDS');
  g7.input(A, 'plate', { lvl: 2 }); g7.deploy(A);
  ok(A.ar === S.PLATING[1].ar && G.armorOf(A) === S.PLATING[1].ar, `plating: the rig starts with armor (${A.ar})`);
  ok(S.wantedOn('2026-12-07') === S.wantedOn('2026-12-07') && S.RELICS.includes(S.wantedOn('2027-01-01')), 'each day has one wanted relic');
  g7.dispose();
}
{ // a kill pays a bounty at once, kept if the killer goes down; the score adds what you extract
  const g6 = world({ seed: 6 }), A = g6.addPlayer('A', false), B = g6.addPlayer('B', false), C = g6.addPlayer('C', false); arena(g6, A, B, C);
  g6.damageRaider(B, 999, A);
  ok(A.bounty === S.KILL_BOUNTY && g6.events.some(e => e[0] === 'p' && e[1] === A.id), 'a kill pays its bounty at once');
  g6.damageRaider(A, 999, C);
  ok(A.bounty === S.KILL_BOUNTY, 'the bounty is kept when the killer goes down');
  ok(S.EXTRACT <= 15, 'extraction: a called lift comes within 15 seconds');
  g6.dispose();
}
{ // revenge: the rig that downs a person is their rival, and downing it later (another run too) pays REVENGE_PAY on top
  const g = world({ seed: 6 }), A = g.addPlayer('A', false), B = g.addPlayer('B', false), C = g.addPlayer('C', false); arena(g, A, B, C);
  g.damageRaider(A, 999, B);
  ok(A.rival === B && !B.rival, 'whoever downs you is your rival (not the other way round)');
  arena(g, A); g.damageRaider(C, 999, A);
  ok(A.bounty === S.KILL_BOUNTY && A.rival === B, 'downing someone else is a plain kill');
  g.damageRaider(B, 999, A);
  const x = g.events.find(e => e[0] === 'x' && e[3] === A.id && e[4] === B.id);
  ok(A.bounty === 2 * S.KILL_BOUNTY + S.REVENGE_PAY && x && x[5] === 1 && g.events.some(e => e[0] === 'p' && e[1] === A.id && /REVENGE/.test(e[2])), 'downing your rival pays the bounty and REVENGE_PAY, and says so');
  ok(A.rival === null && B.rival === A, 'the score is settled: no rival left, and now you are theirs');
  g.removePlayer(A);
  ok(B.rival === null, 'a rig that leaves is nobody\'s rival');
  const H = g.addPlayer('H', false), bot = g.addPlayer('Bot', true); arena(g, H, bot);
  g.damageRaider(bot, 999, H);
  ok(!bot.rival, 'bots keep no rivals (the bot-only economy runs are unchanged)');
  g.dispose();
}
{ // bounties: each side has its own pool; every shift the buyers offer a fresh three of them, and doing yours pays at once
  ok(S.BOUNTIES.human.length >= 10 && S.BOUNTIES.visitor.length >= 10 && new Set(S.BOUNTY_IDS).size === S.BOUNTY_IDS.length, 'each side has a big pool of its own bounties');
  const offers = n => S.bountiesOn(n, 'human').map(b => b.id).join();
  ok(S.bountiesOn(7, 'human').length === S.OFFER && offers(7) === offers(7) && new Set([1, 2, 3, 4, 5, 6].map(offers)).size >= 5, 'each shift offers its own three (the same draw everywhere)');
  ok(S.bountiesOn(7, 'visitor').every(b => S.BOUNTIES.visitor.includes(b)), "a side is only offered its own side's bounties");
  ok(S.KILL_BOUNTY >= 100, `a downed rig pays a big bounty (${S.KILL_BOUNTY})`);
  ok(Object.values(S.BOUNTIES).flat().every(b => b.why && b.name && b.desc && b.pay > 0) && S.BOUNTIES === L.BOUNTIES, 'every bounty comes from LORE.md with a reason the buyer wants it');
  const kinds = new Set(Object.values(S.BOUNTIES).flat().map(b => b.goal));
  const g8 = world({ seed: 9 }), rig = (sd, n) => g8.addPlayer(n, false, [['side', { id: sd }]]);
  const A = rig('human', 'A'), B = rig('human', 'B'), C = rig('human', 'C'), V = rig('visitor', 'V');
  arena(g8, A, B, C, V);
  const on = sd => S.bountiesOn(g8.deal + g8.shift, sd);
  const give = (p, id) => { p.job = S.bountyById(id); p.jobDone = false; p.bounty = 0; };   // a bounty as if it were offered
  ok(A.job && on('human').includes(A.job) && V.job && on('visitor').includes(V.job), "everyone launches with one of this shift's offers for their side");
  ok(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(sd => S.bountiesOn(G.createWorld({ seed: sd }).deal, 'human').map(b => b.id).join())).size >= 6, "a new world doesn't offer the same bounties as the last one");
  give(A, 'clear'); g8.damageRaider(B, 999, A);
  ok(!A.jobDone && A.bounty === S.KILL_BOUNTY, 'one rig down is not yet CLEAR THE FIELD');
  g8.damageRaider(C, 999, A);
  const clear = S.bountyById('clear').pay;
  ok(A.jobDone && A.bounty === 2 * S.KILL_BOUNTY + clear / 2 && g8.events.some(e => e[0] === 'J' && e[1] === A.id && e[2] === clear / 2 && e[4] === 'half'), 'the second rig down pays half the bounty at once');
  A.salvage = 30; const had = A.relics.length; g8.extract(A);
  ok(A.bounty === 2 * S.KILL_BOUNTY + clear && g8.events.some(e => e[0] === 'J' && e[1] === A.id && e[2] === clear / 2 && e[4] === 'rest'), 'getting out pays the rest');
  ok(S.TIERS[S.bountyById('clear').tier].relic && A.relics.length === had + 1 && A.bankedRelics === A.relics.length, 'a hard bounty brings a relic home');
  give(V, 'rag'); V.salvage = 120; g8.extract(V);
  ok(V.jobDone && V.bounty === S.bountyById('rag').pay, 'WHITE RAG: getting out with salvage, having downed no rig, pays');
  const g9 = world({ seed: 10 }), P = g9.addPlayer('P', false), Q = g9.addPlayer('Q', false), R = g9.addPlayer('R', false); arena(g9, P, Q, R);
  give(P, 'scratch'); P.salvage = 150; P.log.taken = 5; g9.extract(P);
  ok(!P.jobDone && !P.bounty, 'a bounty not done pays nothing (NOT A SCRATCH, after a hit)');
  give(Q, 'truck'); Q.salvage = S.BAG * S.STACK; g9.extract(Q);
  ok(Q.jobDone, 'FULL TRUCK: getting out with a full bag pays');
  ok([1, 2, 3, 4, 5, 6].every(n => ['human', 'visitor'].every(sd => S.bountiesOn(n, sd).map(b => b.tier).join() === '0,1,2')), 'every shift offers an easy, a medium and a hard bounty');
  ok(Object.values(S.BOUNTIES).flat().every(b => S.TIERS[b.tier].pay === b.pay), "a bounty's pay is its tier's");
  { const g7 = world({ seed: 12, bots: 6 }); g7.addPlayer('H', false); for (let i = 0; i < 30 * 3.5; i++) g7.update();
    const bots = Object.values(g7.players).filter(p => p.bot && p.state === 'in');
    ok(bots.length && bots.every(b => b.job && (S.bountiesOn(g7.deal + g7.shift, b.side).includes(b.job) || S.forSide(b.job, b.side) && b.job.contract) && b.st), "bots take one of the shift's bounties (or a contract on their side's board) too, and play for it");
    g7.dispose(); }
  ok(['kills', 'sentries', 'vaults', 'crates', 'banked', 'relics', 'full', 'clean', 'unhurt', 'fast', 'warden'].every(k => kinds.has(k)) && kinds.size === 11, 'the pools use every kind of goal');
  g8.dispose(); g9.dispose();
}
{ // bots don't get stuck: none stands still for 3 s unless it's searching a crate, on a pad, in a fight, camping, or standing for a contract
  const stuck = [];
  for (const seed of [4, 10, 12, 23]) {
    const m = world({ seed, bots: 10 });
    const seen = {};
    for (let i = 0; m.time < 180; i++) {
      m.update();
      if (i % 15) continue;   // every half second; stuck: within 20 of where it was, the whole of the last 3 s
      for (const b of Object.values(m.players)) {
        if (b.state !== 'in') { delete seen[b.id]; continue; }
        const h = (seen[b.id] ??= []); h.push({ x: b.x, y: b.y, act: b.act }); if (h.length > 7) h.shift();
        const onPad = m.pads.some(d => Math.hypot(d.x - b.x, d.y - b.y) < G.PAD_R), busy = h.some(s => ['search', 'fight', 'camp'].includes(s.act)) || (h.slice(0, -1).every(s => s.act === 'contract') && b.job && b.job.contract && b.job.n > 0);   // (a contract to watch, hold, pull, tie or guard: standing there for its seconds is the job; the newest sample may be the tick it set off again)
        if (b.state === 'in' && h.length === 7 && !onPad && !busy && h.every(s => Math.hypot(s.x - b.x, s.y - b.y) < 20)) stuck.push(`seed ${seed} ${b.name} @${m.time | 0}s ${b.act}`);
      }
    }
    m.dispose();
  }
  ok(stuck.length === 0, `no bot stands still for 3 s with nothing to do (${stuck.slice(0, 3).join(', ') || 'none'})`);
}

{ // the guns with tricks: ricochets come off walls, nails go through a rig, frag shells blast an area (never the shooter)
  const g8 = world({ seed: 9 }), A = g8.addPlayer('A', false), B = g8.addPlayer('B', false), C = g8.addPlayer('C', false), D = g8.addPlayer('D', false);
  arena(g8, A, B, C, D);
  const wall = { x: 100, y: -200, w: 40, h: 400, k: 'w' };   // (a ricochet gun reaches 380: out 100, back 220)
  g8.walls = [wall];
 
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const kit = (p, w) => { p.kit.weapon = w; p.hp = 100; p.ar = 0; };
  const step = (sec, f) => { for (let i = 0; i < 30 * sec; i++) { f(); g8.update(); } };
  const place = () => { at(A, 0, 0); at(B, 100, 0); at(C, 160, 0); at(D, -900, 900); };
  // a ricochet off the wall to A's right comes back and hits B, standing behind A
  kit(A, 'bouncer');
  A.aimA = 0; A.trig = true; step(0.6, () => { at(A, 0, 0); at(B, -120, 0); at(C, -900, -900); at(D, -900, 900); }); A.trig = false;
  ok(B.hp < 100 && B.state === 'in', `a ricochet comes back off a wall (B hp ${B.hp | 0})`);
  // a nail goes through B and hits C behind (and with no pierce, C would be untouched)
  kit(A, 'nailer'); B.hp = C.hp = 100; B.ar = C.ar = 0; A.cool = 0; A.pull = true; A.aim = 0; A.aimA = null;
  step(0.5, () => { at(A, 0, 400); at(B, 60, 400); at(C, 120, 400); at(D, -900, 900); });   // (below the wall)
  ok(B.hp < 100 && C.hp < 100, `a nail goes through one rig into the next (B ${B.hp | 0}, C ${C.hp | 0})`);
  // a frag shell on B hurts C beside it, not A who fired it
  kit(A, 'frag'); for (const p of [A, B, C]) { p.hp = 100; p.ar = 0; } A.cool = 0; A.pull = true; A.aim = 0;
  step(0.8, () => { at(A, 0, 400); at(B, 100, 400); at(C, 100, 440); at(D, -900, 900); });
  ok(B.hp < 100 && C.hp < 100 && A.hp === 100, `a frag shell blasts everyone near it but the shooter (A ${A.hp | 0}, B ${B.hp | 0}, C ${C.hp | 0})`);
  // airburst: a frag shell locked on a rig detonates at its distance so a slight dodge still catches splash
  kit(A, 'frag'); for (const p of [A, B, C]) { p.hp = 100; p.ar = 0; } A.cool = 0; A.aimA = 0; A.trig = true;
  at(A, 0, 400); at(B, 200, 400); at(C, -900, -900); at(D, -900, 900);
  g8.update(); A.trig = false; A.aimA = null;
  step(0.7, () => { at(A, 0, 400); at(B, 200, 435); at(C, -900, -900); at(D, -900, 900); });
  ok(B.hp < 100, `a frag shell airbursts at the target's distance instead of flying past to 400 (B ${B.hp | 0})`);
  g8.dispose();
}

{ // reach: you search, scoop up and equip things a step away, but never through a wall
  const g = world(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  for (const p of [A, B]) p.build = '';
  arena(g, A, B);
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  const hold = () => { at(A, 0, 0); at(B, 900, 900); };
  g.crates = [{ x: 40, y: 0, open: false, t: 0 }]; step(1.2, hold);
  ok(g.crates[0].open, 'a crate 40 away gets searched');
  g.crates = []; g.items = [{ id: 9101, x: 0, y: 36, k: 's', v: 20 }, { id: 9102, x: -65, y: 0, k: 'g', v: 'rifle' }]; const s0 = A.salvage; step(0.2, hold);
  ok(A.salvage === s0 + 20 && A.offer && A.offer.id === 9102, 'salvage 36 away is scooped up, and gear 65 away is offered');
  g.input(A, 'equip', { id: 9102 }); step(0.1, hold);
  ok(A.kit.weapon === 'rifle', 'and gear 65 away can be equipped');
  g.walls = [{ x: 20, y: -40, w: 12, h: 80, k: 'w' }]; g.items = [{ id: 9103, x: 50, y: 0, k: 'g', v: 'smg' }]; g.crates = [{ x: 42, y: 30, open: false, t: 0 }]; step(1.5, hold);
  ok(!A.offer && !g.crates[0].open, 'nothing is reached through a wall');
  g.dispose();
}

{ // carrying gear in: what you got out with is your next launch's kit (the build fills the rest, free); going down loses it
  const g = world(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  A.build = 'brawler'; B.build = '';
  arena(g, A, B);
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  A.kit.weapon = 'rail'; A.kit.gadget = 'stim'; A.kit.armor = ''; g.pads.push(openPad(0, 0));
  const seen = []; step(G.EXTRACT + G.CALL_ARM + 0.5, () => { seen.push(...g.events); at(A, 0, 0); at(B, 900, 900); }); seen.push(...g.events);
  const ev = seen.find(e => e[0] === 'e' && e[1] === A.id);
  ok(A.state === 'out' && A.carry && A.carry.weapon === 'rail' && A.carry.gadget === 'stim' && A.carry.armor === undefined && ev && ev[4] && ev[4].weapon === 'rail',
    'extracting keeps the gear you got out with (and tells the phone)');
  const seen2 = []; g.input(A, 'launch', {}); step(G.TUNE.RELAUNCH + 0.2, () => { seen2.push(...g.events); at(B, 900, 900); }); seen2.push(...g.events);
  const l = seen2.find(e => e[0] === 'l' && e[1] === A.id);
  ok(A.kit.weapon === 'rail' && A.kit.gadget === 'stim' && A.kit.armor === 'vest' && l && l[3] === 1 && !A.carry,
    'the next launch carries it in, the build fills the empty slot, and the launch is free');
  g.damageRaider(A, 999, B); g.update();
  ok(!A.carry, 'going down loses it: nothing is kept for the launch after');
  g.input(A, 'carry', { kit: { weapon: 'nope', armor: 'rail', gadget: 'medic' } });
  ok(A.carry && A.carry.gadget === 'medic' && !A.carry.weapon && !A.carry.armor, 'gear the phone says it kept is checked: only real gear, in its own slot');
  g.input(A, 'carry', { kit: { weapon: 'pistol' } });
  ok(A.carry === null, 'the arm pistol is never "kept": everyone has it');
  g.dispose();
}

{ // the Visitors' own arsenal: same roles as the human gear, each with a twist; both makes lie on the ground
  const g = world(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  g.input(A, 'side', { id: 'visitor' }); A.build = 'scout'; B.build = '';
  arena(g, A, B);
  ok(A.build === 'drifter' && A.kit.weapon === 'swarm' && A.kit.armor === '', 'a Visitor who picks a human build launches with its Visitor twin');
  ok(B.kit.weapon === 'pistol', 'a human with no build has the arm pistol');
  A.build = ''; arena(g, A, B);
  ok(A.kit.weapon === 'thorn', 'a Visitor with no build has the thorn spitter');
  const kinds = new Set(); for (let i = 0; i < 400; i++) kinds.add(G.GEAR[G.LOOT[Math.floor(Math.random() * G.LOOT.length)]].make);
  ok(kinds.has('visitor') && kinds.has('human') && !G.LOOT.includes('thorn') && !G.LOOT.includes('pistol'), 'crates hold both makes (never a sidearm)');
  ok(Object.values(G.BUILDS).every(b => b.twin && G.BUILDS[b.twin].twin === Object.keys(G.BUILDS).find(k => G.BUILDS[k] === b) && G.BUILDS[b.twin].side !== b.side), 'every build has a twin on the other side');
  // shred: the hull stitcher tears armor twice as fast
  B.ar = 40; B.hp = 100; g.damageRaider(B, 10, A, 2);
  ok(B.ar === 20 && B.hp === 100, `shred: a 10 hit strips 20 armor (ar ${B.ar}, hp ${B.hp})`);
  // drain: a thorn hit heals the shooter a little
  const delay0 = S.REGEN.delay; S.REGEN.delay = 99;   // (health recharging would hide the drain)
  A.hp = 50; B.ar = 0; B.hp = 100; A.kit.weapon = 'thorn';
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  A.aim = 0; A.pull = true;
  for (let i = 0; i < 15; i++) { at(A, 0, 0); at(B, 150, 0); g.update(); }
  ok(B.hp < 100 && A.hp > 50, `drain: hitting with the thorn spitter heals you (A ${A.hp.toFixed(1)}, B ${B.hp | 0})`);
  S.REGEN.delay = delay0;
  // health recharges out of a fight, sooner and faster with nanites; no pickups
  A.kit.weapon = 'thorn'; A.kit.gadget = ''; A.pull = false; A.hp = 40; g.damageRaider(A, 1, null);
  for (let i = 0; i < Math.floor(30 * (S.REGEN.delay - 0.3)); i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.hp === 39, `health waits ${S.REGEN.delay} s after a hit (hp ${A.hp})`);
  for (let i = 0; i < 30 * 3; i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.hp === 100, `then recharges in about ${Math.ceil(60 / S.REGEN.rate)} s (hp ${A.hp | 0})`);
  A.kit.gadget = 'medic'; A.hp = 40; g.damageRaider(A, 1, null);
  for (let i = 0; i < 30 * 3.7; i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.hp === 100, `repair nanites bring it back sooner and faster (hp ${A.hp | 0})`);
  A.kit.gadget = '';
  ok(!g.items.some(it => it.k === 'm'), 'nothing drops health to pick up');
  // two-stage regen: armor trickles back only after HP is full and the shield stagger
  A.kit.armor = 'vest'; A.hp = 100; A.ar = 20; g.damageRaider(A, 1, null);
  for (let i = 0; i < Math.floor(30 * (S.REGEN.delay + S.REGEN.arStagger - 0.2)); i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.ar === 19, `armor waits ${S.REGEN.delay + S.REGEN.arStagger} s after a hit even at full health (ar ${A.ar})`);
  for (let i = 0; i < 30 * 1.5; i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.ar > 30 && A.ar < 55, `then armor trickles back at ${S.REGEN.arRate}/s (ar ${A.ar.toFixed(1)})`);
  for (let i = 0; i < 30 * 3; i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.ar === S.GEAR.vest.ar, `and fills back to max armor (ar ${A.ar})`);
  // armor waits until health is full even past the stagger
  A.hp = 20; A.ar = 0; g.damageRaider(A, 1, null);
  for (let i = 0; i < Math.floor(30 * (S.REGEN.delay + 2.0)); i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.hp > 19 && A.hp < 100 && A.ar === 0, `armor holds while health is still refilling (hp ${A.hp | 0}, ar ${A.ar})`);
  for (let i = 0; i < 30 * 1.5; i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.hp === 100 && A.ar > 0, `then armor starts once health hits full (hp ${A.hp}, ar ${A.ar.toFixed(1)})`);
  // repair nanites shift the stagger earlier along with health delay
  A.kit.gadget = 'medic'; A.hp = 100; A.ar = 20; g.damageRaider(A, 1, null);
  for (let i = 0; i < Math.floor(30 * (S.REGEN_MEDIC.delay + S.REGEN_MEDIC.arStagger - 0.2)); i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.ar === 19, `with nanites armor still waits ${S.REGEN_MEDIC.delay + S.REGEN_MEDIC.arStagger} s (ar ${A.ar})`);
  for (let i = 0; i < 30 * 1; i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.ar > 19, `then nanites start armor trickle sooner (ar ${A.ar.toFixed(1)})`);
  A.kit.gadget = '';
  // regrow: a seed husk is the fast version of the universal rule (waits for full HP, starts sooner, climbs faster)
  A.kit.armor = 'husk'; A.hp = 20; A.ar = 10; g.damageRaider(A, 1, null);
  for (let i = 0; i < Math.floor(30 * (S.REGEN.delay + 2.0)); i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.hp < 100 && A.ar === 9, `husk regrow still waits for full health (hp ${A.hp | 0}, ar ${A.ar})`);
  A.hp = 100; A.ar = 10; g.damageRaider(A, 1, null);
  for (let i = 0; i < 30 * 5.5; i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  const huskAt55 = A.ar;
  ok(huskAt55 > 15, `husk starts sooner and regrows faster than ordinary armor (ar ${huskAt55.toFixed(1)} at 5.5 s)`);
  // plating-only armor also regens up to plating cap
  A.kit.armor = ''; A.plate = 2; A.hp = 100; A.ar = 5; g.damageRaider(A, 1, null);
  for (let i = 0; i < 30 * 8.5; i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.ar === S.platingAr(2), `plating armor also regenerates up to its cap (ar ${A.ar})`);
  A.plate = 0;
  g.input(A, 'carry', { kit: { weapon: 'thorn' } });
  ok(A.carry === null, 'the thorn spitter is a sidearm: never "kept" either');
  g.dispose();
}

{ // the lore (LORE.md, through src/shared/lore.js): every relic has one story and one owner side, each set two human things and their Visitor twins, documents and lines stay in sync with LORE.md, and the named operators fly for their own side
  const md = fs.readFileSync(new URL('../LORE.md', import.meta.url), 'utf8');
  ok(S.RELICS.every(r => L.RELIC_NOTES[r] && L.RELIC_NOTES[r].story && ['human', 'visitor'].includes(L.RELIC_NOTES[r].side)), 'every relic has one story and belongs to one side');
  ok(S.ARCHIVE.every(a => a.relics.filter(r => L.RELIC_NOTES[r].side === 'visitor').length === 2) && Object.keys(L.RELIC_NOTES).length === S.RELICS.length, 'each set holds two human relics and two Visitor relics');
  const logs = [...L.LOGS.human, ...L.LOGS.visitor, ...L.LOGS.either,
    ...L.MILESTONE_LOGS.flatMap(m => [m.clocks.human, m.clocks.visitor, ...m.human, ...m.visitor, ...m.either])];
  const voices = [...Object.values(L.VOICES.human).flat(), ...Object.values(L.VOICES.visitor).flat(), ...Object.values(L.CREW).flat()];
  const glyphOk = s => /^[A-Z0-9/.,!?:+\-'#() ]+$/.test(s) && s.length <= 80;
  ok(L.LOGS.human.length && L.LOGS.visitor.length && L.MILESTONE_LOGS.length === 3 && logs.every(l => l.startsWith('LOG: ') && glyphOk(l)), 'each side has its own operator and milestone logs that fit the HUD font');
  ok(voices.every(glyphOk) && L.CREW.launch.length >= 4 && L.CREW.home.length >= 4 && L.CREW.down.length >= 4, 'every Hale, Ixil and north-mast crew line fits the HUD font');
  const setNames = new Set(S.ARCHIVE.map(a => a.name));
  ok(L.DOCUMENTS.filter(d => d.minRelics).length >= 1
    && S.ARCHIVE.every(a => L.docsForSet(a.name).length >= 2)
    && L.DOCUMENTS.every(d => d.id && d.title && Array.isArray(d.body) && d.body.length > 0 && ['human', 'visitor', 'seal'].includes(d.side) && (d.minRelics ? d.set === null : setNames.has(d.set))),
    'the archive has set-unlocked documents for every set and milestone mast files');
  ok(S.RELICS.every(r => md.includes(L.RELIC_NOTES[r].story)) && logs.every(l => md.includes(l)) && voices.every(v => md.includes(v))
    && Object.values(L.BOUNTIES).flat().every(b => md.includes(b.why))
    && L.DOCUMENTS.every(d => d.body.every(p => md.includes(p))), 'everything in shared/lore.js comes word for word from LORE.md');
  // what the city kept: each thing has a line for each side, word for word from LORE.md, that fits the HUD, in a district there is
  ok(L.REMNANTS.length >= 16 && new Set(L.REMNANTS.map(r => r.id)).size === L.REMNANTS.length
    && L.REMNANTS.every(r => ['downtown', 'ruins', 'yard', 'plaza'].includes(r.at) && md.includes(`**${r.name}.**`) && glyphOk(r.name)
      && ['human', 'visitor'].every(sd => glyphOk(r[sd]) && md.includes('`' + r[sd] + '`')) && r.human !== r.visitor)
    && ['downtown', 'ruins', 'yard', 'plaza'].every(k => L.REMNANTS.filter(r => r.at === k).length >= 4),
    'every thing the city kept has a human and a Visitor line from LORE.md, and every district has its own');
  ok(L.ACTS.every(a => md.includes(`| ${a.n}. ${a.name[0]}${a.name.slice(1).toLowerCase()} |`) && md.includes(`| ${a.ask} |`)) && L.actOf(0) === L.ACTS[0] && L.actOf(15) === L.ACTS[0] && L.actOf(16) === L.ACTS[1],
    'the acts come from LORE.md, and the archive count says which one the story is in');
  const g = world();
  for (const n of ['Kade', 'Juno', 'Ixil', 'Thessa', 'Hesh']) { const p = g.addPlayer(n, true); ok(p.side === L.LORE_SIDES[n], `${n} flies for ${p.side}s`); }
  g.dispose();
}

{ // the Seal's sentries: patrol, come to what they hear, shoot any rig, drop salvage when downed
  const g = world({ seed: 5, withSeal: true }), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  g.deploy(A); g.deploy(B);
  ok(g.sentries.length >= 3 && g.sentries.every(t => t.state === 'in'), `the city has the Seal's sentries (${g.sentries.length})`);
  { const vs = g.crates.filter(c => c.vault); ok(vs.every(v => g.sentries.some(t => t.post === v && Math.hypot(t.x - v.x, t.y - v.y) < 120)), 'every vault has a sentry on guard beside it'); }
  ok(g.sentries.every(t => t.post && !t.post.open), 'the rest guard crates');
  g.walls = []; g.crates = []; g.items = []; g.pads = [];
  const [t] = g.sentries; g.sentries = [t];   // one, to watch
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  Object.assign(t, { x: 0, y: 0, lx: 0, ly: 0, home: { x: 0, y: 0 }, aim: Math.PI }); t.col.setTranslation({ x: 0, y: 0 });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  A.hp = 100; A.ar = 0;
  { // it sees ahead of it, and all round only up close: a rig at its back, out past that, goes unseen
    const V = G.TUNE.VIEW[t.kind] || G.TUNE.VIEW.watcher, far = Math.min(V.near + 80, G.TUNE.SENTRIES[t.kind]?.sight || 250);
    step(1.5, () => { at(A, far, 0); at(B, -1500, -1500); t.aim = Math.PI; t.dx = t.dy = 0; });
    ok(A.hp === 100 && t.tgt !== A, `a sentry doesn't see a rig behind it (${far | 0} off, its view all round ${V.near})`);
    t.alert = null; t.seen = null;
  }
  step(3, () => { at(A, 180, 0); at(B, -1500, -1500); if (!t.tgt) t.aim = 0; });
  ok(A.hp < 100, `a sentry fires on a rig it sees (A hp ${A.hp | 0})`);
  at(A, 1500, 1500); t.tgt = null; t.alert = null; step(0.5, () => { at(A, 1500, 1500); at(B, -1500, -1500); });
  B.aimA = 0; B.trig = true; at(B, 320, 200);
  step(0.5, () => at(B, 320, 200)); B.trig = false; at(B, -1500, -1500);
  ok(t.alert && Math.hypot(t.alert.x - 320, t.alert.y - 200) < 40, 'a sentry goes to look at a gunshot it hears near its post');
  step(1.2, () => at(B, -1500, -1500)); t.alert = null; t.tgt = null; B.trig = true; at(B, 900, 0); step(0.5, () => at(B, 900, 0)); B.trig = false; at(B, -1500, -1500);
  ok(!t.alert, 'but not one far from its post: it stays on guard');
  g.items = [];
  t.hp = 1; const bx = t.x + 100, by = t.y; B.trig = true;
  step(1.5, () => { at(B, bx, by); B.aimA = Math.atan2(t.y - by, t.x - bx); });
  B.trig = false;
  ok(t.state === 'dead' && g.items.some(i => i.k === 's'), 'a downed sentry drops salvage');
  ok(!B.kills, 'downing a sentry is not a kill (no bounty)');
  g.dispose();
}
{ // nobody launches into a sentry's sights: a launch can't end before you can move
  const near = [];
  for (const seed of [1, 2, 3, 4, 5]) {
    const g = world({ seed, withSeal: true, bots: 8 }), h = g.addPlayer('H', false);
    g.update(); g.input(h, 'launch', {});
    for (let i = 0; i < 30 * 4; i++) {   // each rig checked the step it lands (bots drop in over the first few seconds)
      g.update();
      for (const p of Object.values(g.players)) if (p.state === 'in' && p.log && p.log.t0 === g.time)
        for (const t of g.sentries) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (t.state === 'in' && d < G.TUNE.SEAL.sight) near.push(`seed ${seed} ${p.name} ${d | 0}`); }
    }
    if (h.state !== 'in') near.push(`seed ${seed}: H never launched`);
    g.dispose();
  }
  ok(!near.length, `no rig starts within a sentry's sight (${near.join(', ') || 'none'})`);
}
{ // a called lift is loud: a sentry a long way off comes to see
  const g = world({ seed: 9, withSeal: true }), A = g.addPlayer('A', false);
  arena(g, A);
  const [t] = g.sentries; g.sentries = [t];
  Object.assign(t, { x: 850, y: 0, lx: 850, ly: 0, home: { x: 850, y: 0 }, tgt: null, alert: null }); t.col.setTranslation({ x: 850, y: 0 });
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  g.pads.push(openPad(0, 0));
  for (let i = 0; i < 60; i++) { at(A, 0, 0); g.update(); }   // (a second to call it, then the walk back from wherever its round had it)
  ok(t.alert && Math.hypot(t.alert.x, t.alert.y) < 30 && t.x < 850, `the Seal hears a called lift from far off, and comes (sentry at ${t.x | 0})`);
  g.dispose();
}
{ // the bag: slots of 50 salvage or one relic. Full is full
  const g = world(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  arena(g, A, B);
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  A.salvage = (S.BAG - 1) * S.STACK - 20; A.relics = ['A DOOR KEY'];
  g.items = [{ id: 9500, x: 0, y: 0, k: 's', v: 60 }, { id: 9501, x: 0, y: 10, k: 'r', v: 'A BUS PASS' }];
  step(0.3, () => { at(A, 0, 5); at(B, 900, 900); });
  ok(A.salvage === (S.BAG - 1) * S.STACK, `salvage fills the bag and no more (${A.salvage}: a relic and the rest salvage)`);
  ok(g.items.some(i => i.k === 's' && i.v === 40) && g.items.some(i => i.k === 'r') && A.relics.length === 1, 'what doesn\'t fit stays on the ground (and a relic needs a free slot)');
  g.dispose();
}

// magazines and flinch
{
  const gm = world({ seed: 5 }), x = gm.addPlayer('X', false), y = gm.addPlayer('Y', false);
  for (const p of [x, y]) p.build = '';
  arena(gm, x, y);
  const hold = () => { Object.assign(x, { x: 0, y: 0, dx: 0, dy: 0, lx: 0, ly: 0, hp: 100 }); Object.assign(y, { x: 900, y: 900, dx: 0, dy: 0, lx: 900, ly: 900, hp: 100 }); };
  const steps = (s, f) => { for (let i = 0; i < 30 * s; i++) { hold(); f && f(); gm.update(); } };
  const P = G.GEAR.pistol;
  let shots = 0; x.aimA = 0; x.trig = true;
  steps(P.mag / P.rate + 0.3, () => { shots += gm.events.filter(e => e[0] === 'b' && e[6] === x.id).length; });
  ok(shots === P.mag && x.ammo === 0 && x.reloadT > 0, `a magazine runs dry after ${P.mag} shots, then it reloads (${shots} fired)`);
  x.trig = false; steps(P.reload + 0.1); ok(x.ammo === P.mag && !(x.reloadT > 0), 'a reload fills the magazine');
  x.trig = false; steps(0.5); x.trig = true; steps(0.4); x.trig = false; const left = x.ammo; steps(G.GEAR.pistol.reload + 1.8);
  ok(left < P.mag && x.ammo === P.mag, `a part-used magazine tops up once you stop firing a moment (${left} -> ${x.ammo})`);
  // a slow-cycling gun (rail) fires its whole magazine without idle-reloading between shots
  x.kit.weapon = 'rail'; x.magOf = null; x.cool = 0; x.reloadT = 0;
  const R = G.GEAR.rail; let railShots = 0; x.aimA = 0; x.trig = true;
  steps(R.mag / R.rate + 0.2, () => { railShots += gm.events.filter(e => e[0] === 'b' && e[6] === x.id).length; });
  ok(railShots === R.mag && x.ammo === 0 && x.reloadT > 0, `a slow gun fires all ${R.mag} rounds before reloading (${railShots} fired)`);
  x.kit.weapon = 'pistol'; x.magOf = null; x.trig = false;
  // flinch: shots fired just after a hit spread wider
  const spreadOf = hit => { let sum = 0, n = 0; for (let k = 0; k < 40; k++) { x.ammo = P.mag; x.reloadT = 0; x.cool = 0; x.hurtT = hit ? gm.time : -9; x.trig = true; hold(); gm.update(); for (const e of gm.events) if (e[0] === 'b' && e[6] === x.id) { sum += Math.abs(e[3]); n++; } } return sum / Math.max(1, n); };
  const calm = spreadOf(false), shaken = spreadOf(true);
  ok(shaken > calm * 1.8, `a hit throws your aim off: shots spread wider right after one (${calm.toFixed(3)} -> ${shaken.toFixed(3)} rad)`);
  // Rapier helpers: castWallRay ignores chain-link fences and returns wall normals; projectWall finds the closest wall face
  const phys = S.makeWorld([{ x: 40, y: -20, w: 10, h: 40, k: 'f' }, { x: 100, y: -20, w: 20, h: 40, k: 'w' }]);
  const ray = S.castWallRay(phys, 0, 0, 200, 0, 1);
  ok(ray && Math.abs(ray.t - 0.5) < 0.02 && ray.nx < -0.9 && Math.abs(ray.ny) < 0.1, 'castWallRay passes chain-link fences and returns the solid wall normal');
  const proj = S.projectWall(phys, 85, 0);
  ok(proj && !proj.inside && Math.abs(proj.x - 100) < 0.5 && Math.abs(proj.y) < 0.5, 'projectWall projects onto the nearest solid wall face');
  gm.dispose();
}

// dash: burst of speed in move (or facing) direction, locked during burst, cooldown, wall collision, reset on deploy
{
  const gd = world({ seed: 11 }), p = gd.addPlayer('P', false), q = gd.addPlayer('Q', false);
  for (const r of [p, q]) r.build = '';
  arena(gd, p, q);
  const place = (r, x, y) => { Object.assign(r, { x, y, dx: 0, dy: 0, lx: x, ly: y }); r.col.setTranslation({ x, y }); };
  place(p, 0, 0); place(q, 900, 900);
  // dash right while moving right; even if stick changes mid-dash, direction stays locked
  gd.input(p, 'input', { dx: 1, dy: 0, a: 0, aiming: false, f: false, dash: true });
  gd.update();
  const dashEv = gd.events.some(e => e[0] === 'D' && e[3] === p.id);
  gd.input(p, 'input', { dx: 0, dy: 1, a: 0, aiming: false, f: false, dash: false });
  for (let i = 1; i < S.DASH.steps; i++) gd.update();
  const expected = S.DASH.steps * S.DASH.speed * S.STEP;
  ok(dashEv && Math.abs(p.x - expected) < 1 && Math.abs(p.y) < 1, `dash bursts ${expected} units in locked move direction (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  // cooldown blocks an immediate second dash
  const xBefore = p.x;
  gd.input(p, 'input', { dx: 1, dy: 0, a: 0, aiming: false, f: false, dash: true });
  gd.update();
  ok(p.dashN === 0 && p.x - xBefore < S.DASH.speed * S.STEP * 0.6, 'dash cannot re-trigger during cooldown');
  // after cooldown expires, dash works again (and falls back to facing/aim when still)
  for (let i = 0; i < S.DASH.cd; i++) { gd.input(p, 'input', { dx: 0, dy: 0, a: Math.PI / 2, aiming: true, f: false, dash: false }); gd.update(); }
  place(p, 0, 0);
  gd.input(p, 'input', { dx: 0, dy: 0, a: Math.PI / 2, aiming: true, f: false, dash: true });
  for (let i = 0; i < S.DASH.steps; i++) { gd.update(); gd.input(p, 'input', { dx: 0, dy: 0, a: Math.PI / 2, aiming: true, f: false, dash: false }); }
  ok(Math.abs(p.y - expected) < 1 && Math.abs(p.x) < 1, `standing still dashes along aim direction (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  // wall stops a dash cleanly instead of tunneling through
  const cd0 = p.dashCd;
  arena(gd, p, q); gd.walls = [{ x: 30, y: -100, w: 20, h: 200, k: 'w' }];
  place(p, 0, 0); place(q, 900, 900);
  ok(cd0 > 0 && p.dashCd === 0 && p.dashN === 0, 'a new launch resets dash state and cooldown');
  gd.input(p, 'input', { dx: 1, dy: 0, a: 0, aiming: false, f: false, dash: true });
  for (let i = 0; i < S.DASH.steps; i++) { gd.update(); gd.input(p, 'input', { dx: 1, dy: 0, a: 0, aiming: false, f: false, dash: false }); }
  ok(p.x < 30 - S.RAIDER_R + 1, `a wall stops a dash cleanly (x=${p.x.toFixed(1)})`);
  // a dash the phone gives a way to (a flick) goes that way, whatever the stick says
  p.dashCd = 0; place(p, 0, 0); gd.walls = [];
  gd.input(p, 'input', { dx: 1, dy: 0, a: 0, aiming: false, f: false, dash: true, ddx: 0, ddy: -1 });
  for (let i = 0; i < S.DASH.steps; i++) { gd.update(); gd.input(p, 'input', { dx: 0, dy: 0, a: 0, aiming: false, f: false, dash: false }); }
  ok(Math.abs(p.y + expected) < 1 && Math.abs(p.x) < 1, `a dash goes the way the phone sent (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  // a kill gives the dash back at once
  ok(p.dashCd > 0, 'the dash is cooling down after use');
  q.build = ''; gd.damageRaider(q, 999, p);
  ok(q.state !== 'in' && p.dashCd === 0, 'downing a rig gives your dash back');
  gd.dispose();
}

// pacing: calm math + progress-triggered calm breaks, and the concurrent-attacker budget
{
  const maxStyleCalm = Math.max(...Object.values(G.TUNE.STYLES).map(st => G.TUNE.BOT_CALM[1] * st.calm));
  ok(maxStyleCalm < G.TUNE.BOT_LIFE[0], `no bot style stays calm its whole time in the city (${maxStyleCalm}s < ${G.TUNE.BOT_LIFE[0]}s)`);

  // progress-triggered calm breaks: equipping gear and opening crates pull calm forward, while pacifist bounties stay calm
  const gp = world({ seed: 17 });
  const b1 = gp.addPlayer('B1', true), b2 = gp.addPlayer('B2', true);
  arena(gp, b1, b2);
  b1.style = 'looter'; b1.st = { ...G.TUNE.STYLES.looter }; b1.born = gp.time - 1e4; b1.calm = b1.calm0 = gp.time + 110; b1.calmAt = null; b1.calmProg = false;
  b2.style = 'looter'; b2.st = { ...G.TUNE.STYLES.looter, pacifist: true }; b2.calm = b2.calm0 = Infinity; b2.calmAt = null;
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  gp.items = [{ id: 9701, x: 0, y: 0, k: 'g', v: 'rifle' }];
  gp.equip(b1, gp.items[0]);
  ok(b1.calm < b1.calm0 && b1.calmProg, `equipping gear pulls bot calm forward (${b1.calm0} -> ${b1.calm})`);
  gp.crates = [{ x: 0, y: 0, open: false, t: 0 }];
  const calmBeforeCrate = b1.calm;
  for (let i = 0; i < 36; i++) { at(b1, 0, 0); at(b2, 1200, 1200); gp.update(); }
  ok(gp.crates[0].open && b1.calm < calmBeforeCrate, `opening a crate shaves more calm (${calmBeforeCrate} -> ${b1.calm})`);
  ok(b2.calm === Infinity, 'a pacifist bounty bot stays calm');
  gp.dispose();

  // concurrent-attacker budget: at most ATTACKERS bots lock onto a target; shooting a non-slotted bot gives it priority
  const gb = world({ seed: 19 });
  const target = gb.addPlayer('T', false);
  const bots = [1, 2, 3, 4].map(i => gb.addPlayer(`Bot${i}`, true));
  arena(gb, target, ...bots);
  for (const b of bots) { b.calm = 0; b.calmAt = 0; b.st = { ...G.TUNE.STYLES.hunter }; b.kit.weapon = 'pistol'; b.hp = 100; b.ar = 0; }
  target.hp = 100; target.ar = 0; target.build = '';
  const ring = () => {
    at(target, 0, 0); target.hp = 100; target.ar = 0;
    bots.forEach((b, i) => { const a = i * Math.PI / 2; at(b, Math.cos(a) * 230, Math.sin(a) * 230); b.hp = 100; b.ar = 0; });
  };
  for (let i = 0; i < 30; i++) { ring(); gb.update(); }
  const countTargeting = () => bots.filter(b => b.foe === target || b.tgt === target).length;
  const budget = G.TUNE.ATTACKERS;
  ok(countTargeting() <= budget && countTargeting() > 0, `concurrent attackers stay within budget (${countTargeting()} <= ${budget})`);
  const bystander = bots.find(b => b.foe !== target && b.tgt !== target);
  if (bystander) {
    gb.damageRaider(bystander, 10, target);
    ring(); gb.update();
    ok((bystander.foe === target || bystander.tgt === target) && countTargeting() <= budget,
      `a bot you shoot retaliates while total attackers stay capped (${countTargeting()} <= ${budget})`);
  }
  gb.dispose();
}

// crits, the armor crack and falloff (Destiny's duel feel): a shot through a rig's core hits for CRIT.mult; a hit says
// how much it did and whether it broke armor; each archetype falls off to its own floor past its range
{
  const gm = world({ seed: 6 }), x = gm.addPlayer('X', false), y = gm.addPlayer('Y', false);
  for (const p of [x, y]) p.build = '';
  arena(gm, x, y);
  const hold = () => { Object.assign(x, { x: 0, y: 0, dx: 0, dy: 0, lx: 0, ly: 0, trig: false, pull: false, aimA: null }); Object.assign(y, { x: 100, y: 0, dx: 0, dy: 0, lx: 100, ly: 0 }); };
  const P = G.GEAR.pistol, body = P.dmg * G.TUNE.DMG;
  const shoot = (off, ar = 0) => {   // one pistol round from just left of Y, passing `off` from its middle
    hold(); y.hp = 100; y.ar = ar; gm.update(); hold();
    gm.bullets.push({ x: 60, y: off, vx: P.speed, vy: 0, dmg: body, own: x, life: 0.2, W: P, bounce: 0, blast: 0, pierce: false, drain: 0, shred: 1, hit: null });
    for (let i = 0; i < 3; i++) { hold(); gm.update(); const h = gm.events.find(e => e[0] === 'h' && e[4] === y.id); if (h) return h; }
    return null;
  };
  const core = shoot(0), edge = shoot(S.CRIT.core + 3);
  ok(core && core[6] & 1 && core[5] === Math.round(body * S.CRIT.mult) && edge && !(edge[6] & 1) && edge[5] === Math.round(body),
    `a shot through the core crits for x${S.CRIT.mult} (${core && core[5]}), one off-center is a body shot (${edge && edge[5]})`);
  const crack = shoot(S.CRIT.core + 3, 10), soaked = shoot(S.CRIT.core + 3, 50);
  ok(crack && crack[6] & 2 && crack[6] & 4 && soaked && !(soaked[6] & 2) && !(soaked[6] & 4), 'a hit that empties armor says so (the crack); one armor soaks whole does not');
  ok(Math.abs(S.farDmg(G.GEAR.smg, G.GEAR.smg.range + 100) - 0.25) < 1e-9 && Math.abs(S.farDmg(G.GEAR.rail, 400) - 0.8) < 1e-9 && Math.abs(S.farDmg(G.GEAR.pistol, 400) - 0.5) < 1e-9 && S.farDmg(G.GEAR.rifle, G.GEAR.rifle.range) === 1,
    'falloff by archetype: SMG down to a quarter, pistol half, rail 80%, nothing inside range');
  ok(G.GEAR.pistol.speed >= 1600 && G.GEAR.rifle.speed >= 1600 && G.GEAR.thorn.speed === G.GEAR.pistol.speed && G.GEAR.smg.speed < 1000, 'precision guns fly fast enough to land where you aimed; position guns stay slower');
}

// named things: elite Warden target with unique drops, named materials with buyer preference, named buyers with standing, and fence prices on gear
{
  const gw = world({ seed: 11, withSeal: true }), A = gw.addPlayer('A', false), B = gw.addPlayer('B', false);
  gw.deploy(A); gw.deploy(B);
  const wardens = gw.sentries.filter(t => t.elite);
  ok(wardens.length === 1 && S.WARDEN_NAMES.includes(wardens[0].name) && gw.warden === wardens[0] && wardens[0].hp === G.TUNE.WARDEN.hp,
    `each city has one named Warden elite (${wardens[0] && wardens[0].name}, ${wardens[0] && wardens[0].hp} hp)`);
  ok(wardens[0].post && wardens[0].post.vault, 'the Warden guards a vault');
  ok(S.BOSS_GEAR.length === 3 && S.BOSS_GEAR.every(k => !G.LOOT.includes(k) && G.GEAR[k].make === 'seal'), 'boss-only Seal gear never spawns in ordinary crates');
  for (const nm of ['WARDEN', 'THE WARDEN', 'WARDEN-04']) { gw.input(A, 'name', { name: nm }); ok(A.name === 'Raider', `reserved Warden name blocked (${nm})`); }
  gw.input(A, 'name', { name: 'A' });
  gw.walls = []; gw.crates = []; gw.items = []; gw.pads = [];
  const w = wardens[0]; gw.sentries = [w];
  A.job = S.bountyById('warden'); A.jobDone = false; A.bounty = 0;
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  Object.assign(w, { x: 0, y: 0, lx: 0, ly: 0, home: { x: 0, y: 0 }, hp: 1 }); w.col.setTranslation({ x: 0, y: 0 });
  A.trig = true;
  for (let i = 0; i < 30; i++) { at(A, 100, 0); at(B, -1500, -1500); A.aimA = Math.PI; gw.update(); if (w.state === 'dead') break; }
  A.trig = false;
  ok(w.state === 'dead' && gw.warden === null && gw.feed.some(f => f.text.includes(`DOWNED ${w.name}`)), 'downing the Warden announces it to the city');
  ok(gw.items.some(i => i.k === 'm' && i.v === 'warden_core'), 'a downed Warden drops its unique WARDEN CORE');
  ok(gw.items.some(i => i.k === 'g' && S.BOSS_GEAR.includes(i.v)), 'a downed Warden drops boss-only Seal gear');
  ok(A.wardensDowned === 1 && A.jobDone && A.bounty === S.bountyById('warden').pay / 2, 'downing the Warden completes the Warden bounty');
  gw.time += G.TUNE.SEAL.respawn + 10; gw.update();
  ok(w.state === 'dead' && gw.warden === null && G.TUNE.WARDEN_BACK > G.TUNE.SEAL.respawn + 10, 'a downed Warden is not back for a long while (WARDEN_BACK)');

  // named materials: bag slots, buyer bonuses, extraction payout, safe pocket priority
  const core = gw.items.find(i => i.k === 'm' && i.v === 'warden_core');
  const bossG = gw.items.find(i => i.k === 'g' && S.BOSS_GEAR.includes(i.v));
  gw.items = [core, { id: 9801, x: 50, y: 0, k: 'm', v: 'purifier_pump' }, { id: 9802, x: 60, y: 0, k: 'm', v: 'copper_spool' }];
  A.salvage = 0; A.relics = []; A.mats = [];
  for (let i = 0; i < 10; i++) { at(A, core.x, core.y); at(B, -1500, -1500); gw.update(); }
  ok(A.mats.includes('warden_core') && S.bagUsed(A.salvage, A.relics.length, A.mats.length) === 1, 'walking over a named material puts it in the bag (1 slot)');
  // safe pocket keeps highest-value named material when carrying no relic, and spills the rest
  A.mats = ['copper_spool', 'warden_core']; A.salvage = 80; A.relics = [];
  gw.damageRaider(A, 999, B);
  const keptM = gw.events.find(e => e[0] === 'k' && e[1] === A.id);
  ok(keptM && keptM[2] === 0 && keptM[4]?.[0] === 'warden_core' && gw.items.some(i => i.k === 'm' && i.v === 'copper_spool'),
    'safe pocket keeps the highest-value named material (before salvage) and spills the rest');
  // extraction adds material value to banked and emits mats in event e; boss gear is keepable in carry
  B.side = 'human'; B.salvage = 50; B.mats = ['purifier_pump']; B.kit[G.GEAR[bossG.v].slot] = bossG.v;
  gw.extract(B);
  const extEv = gw.events.find(e => e[0] === 'e' && e[1] === B.id);
  ok(B.banked === 50 + S.matPay('purifier_pump', 'human') && extEv && extEv[2] === 50 && extEv[5]?.[0] === 'purifier_pump' && B.carry[G.GEAR[bossG.v].slot] === bossG.v,
    'extracting banks named materials with buyer bonus and keeps Seal boss gear');
  ok(S.matPay('purifier_pump', 'human') > S.matPay('purifier_pump', 'visitor') && S.matPay('air_filter', 'visitor') > S.matPay('air_filter', 'human'),
    'Hale and Ixil pay extra for the named materials their side needs');
  ok(S.matPay('warden_core', 'human') === S.matPay('warden_core', 'visitor') && S.matRep('warden_core', 'human') === 20,
    'both buyers prize the WARDEN CORE equally');

  // named buyers, standing ranks, build discounts, and fence prices
  ok(S.BUYERS.human.name === 'HALE' && S.BUYERS.visitor.name === 'IXIL', 'both buyers are named (Hale for Nine, Ixil for the camp)');
  const r1 = S.standingRank(0), r3 = S.standingRank(450), r5 = S.standingRank(2000);
  ok(r1.level === 1 && r1.name === 'NEW' && r3.level === 3 && r3.discount > 0 && r5.level === 5 && r5.pay > r3.pay,
    'standing ranks scale pay multiplier and build discounts');
  ok(S.buildCost('assault', 2000) < S.buildCost('assault', 0) && S.buildCost('scavenger', 0) === 0,
    'higher buyer standing discounts paid builds while free builds stay free');
  ok(S.fencePrice('pistol') === 0 && S.fencePrice('thorn') === 0 && S.fencePrice('rifle') > 0 && S.fencePrice('seal_carbine') > S.fencePrice('rail') && S.fencePrice('rifle', 2000) > S.fencePrice('rifle', 0),
    'found gear carries a fence price (0 for sidearms, highest for Seal boss gear, scaled by standing)');
  gw.dispose();
}

// gun build layer: visible trait system, 2 mod slots, stat/trait stacking, field fitting, carry-in & bench mods, and gun/mod lore
{
  const weapons = Object.keys(S.GEAR).filter(k => S.GEAR[k].slot === 'weapon');

  // 1. Visible traits promote existing gear twists and stack cleanly with mods
  ok(Object.keys(S.TRAITS).length === 7 && ['drain', 'shred', 'pierce', 'bounce', 'blast', 'regrow', 'blastproof'].every(k => S.TRAITS[k]), 'all seven gear twists are visible traits');
  ok(S.traitsOf('thorn').some(t => t.id === 'drain' && t.tag === 'DRAIN 15%'), 'thorn spitter exposes DRAIN trait');
  ok(S.traitsOf('chorus').some(t => t.id === 'shred' && t.val === S.GEAR.chorus.shred), 'hull stitcher exposes SHRED trait');
  ok(S.traitsOf('echo').map(t => t.id).sort().join(',') === 'bounce,drain', 'graft sling exposes both RICOCHET and DRAIN');
  ok(S.traitsOf('husk').some(t => t.id === 'regrow') && S.traitsOf('carapace').some(t => t.id === 'blastproof'), 'Visitor armor exposes REGROW and BLASTPROOF traits');
  ok(S.traitsOf('rifle', ['shred_tip', 'siphon_tap']).map(t => t.id).sort().join(',') === 'drain,shred', 'trait mods graft SHRED and DRAIN onto a plain pulse rifle');
  ok(S.traitsOf('thorn', ['siphon_tap']).find(t => t.id === 'drain').tag === 'DRAIN 35%', 'SIPHON LINE stacks drain on thorn spitter (15% -> 35%)');
  ok(S.traitsOf('nailer', ['bore_rail']).find(t => t.id === 'pierce').tag === 'PIERCE X2', 'OVERDRIVE RAIL stacks pierce on nail driver (x1 -> x2)');
  ok(S.traitsOf('bouncer', ['bank_choke']).find(t => t.id === 'bounce').tag === 'RICOCHET X3', 'DEFLECTOR CHOKE stacks ricochet on ricochet gun (x2 -> x3)');

  // 2. cleanMods deduplication, 2-slot cap, weaponStats and speedOf integration
  ok(S.cleanMods(['shred_tip', 'shred_tip', 'drum_mag', 'long_barrel', 'bogus']).join(',') === 'shred_tip,drum_mag', 'cleanMods deduplicates, drops invalid ids, and caps at 2 slots');
  const modRifle = S.weaponStats('rifle', ['long_barrel', 'drum_mag']);
  ok(modRifle.range > S.GEAR.rifle.range && modRifle.spread < S.GEAR.rifle.spread && modRifle.mag === Math.round(30 * S.MODS.drum_mag.magMul) && modRifle.reload === S.GEAR.rifle.reload, 'LONG BARREL + EXTENDED MAG reshape range, spread and magazine');
  const modFrag = S.weaponStats('frag', ['heavy_charge', 'bank_choke']);
  ok(modFrag.dmg > S.GEAR.frag.dmg && modFrag.blast === S.GEAR.frag.blast + 15 && modFrag.bounce === 1, 'HOT LOAD + DEFLECTOR CHOKE boost frag damage, blast radius, and wall bounce');
  const baseSpd = S.speedOf({ weapon: 'rail', armor: '', gadget: '', mods: [] }, false, true);
  const gyroSpd = S.speedOf({ weapon: 'rail', armor: '', gadget: '', mods: ['gyro_mount'] }, false, true);
  ok(gyroSpd > baseSpd, `GYRO MOUNT raises move speed and softens recoil slowdown (${baseSpd.toFixed(1)} -> ${gyroSpd.toFixed(1)})`);

  // 3. In-the-field fitting, slot swapping, duplicate rejection, weapon swap preservation, vault drops, and death spill
  const gm = world({ seed: 31 }), A = gm.addPlayer('A', false), B = gm.addPlayer('B', false);
  for (const p of [A, B]) p.build = '';
  arena(gm, A, B);
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  gm.items = [
    { id: 9101, x: 0, y: 0, k: 'd', v: 'shred_tip' },
    { id: 9102, x: 5, y: 0, k: 'd', v: 'drum_mag' },
    { id: 9103, x: 10, y: 0, k: 'd', v: 'shred_tip' },
    { id: 9104, x: 15, y: 0, k: 'd', v: 'quick_feed' },
    { id: 9105, x: 20, y: 0, k: 'g', v: 'rifle' },
  ];
  at(A, 0, 0); at(B, 900, 900);
  gm.input(A, 'equip', { id: 9101 });
  gm.input(A, 'equip', { id: 9102 });
  ok(A.kit.mods.join(',') === 'shred_tip,drum_mag', 'fitting two mods fills both slots');
  gm.input(A, 'equip', { id: 9103 });   // duplicate rejected
  ok(A.kit.mods.join(',') === 'shred_tip,drum_mag' && gm.items.some(i => i.id === 9103), 'cannot fit a duplicate mod');
  gm.input(A, 'equip', { id: 9104, slot: 1 });   // swap slot 2
  ok(A.kit.mods.join(',') === 'shred_tip,quick_feed' && gm.items.some(i => i.k === 'd' && i.v === 'drum_mag'), 'swapping slot 2 drops the old mod on the ground');
  gm.input(A, 'equip', { id: 9105 });   // swap gun from pistol to rifle
  ok(A.kit.weapon === 'rifle' && A.kit.mods.join(',') === 'shred_tip,quick_feed', 'swapping guns in the city keeps your fitted mods');
  gm.input(A, 'drop', { mod: 0 });   // the phone's UNDO, after it fits a mod onto an empty mount by itself
  ok(A.kit.mods.join(',') === 'quick_feed' && gm.items.some(i => i.k === 'd' && i.v === 'shred_tip' && Math.hypot(i.x - A.x, i.y - A.y) < 80), 'taking a mod off puts it down at your feet');
  gm.input(A, 'drop', { mod: 1 });
  ok(A.kit.mods.join(',') === 'quick_feed', 'taking a mod off an empty mount does nothing');

  // vaults always drop a mod when cracked
  gm.crates = [{ x: 100, y: 0, open: false, t: 0, vault: true }];
  gm.items = [];
  for (let i = 0; i < 30 * 4.5; i++) { at(A, 100, 0); at(B, 900, 900); gm.update(); }
  ok(gm.crates[0].open && gm.items.some(i => i.k === 'd' && S.MODS[i.v]), 'cracking a vault always drops a weapon mod');

  // 4. Combat effects: modded shred + drain on a plain rifle, double pierce on nailer, bank-shot frag
  gm.walls = []; gm.crates = []; gm.items = [];
  A.kit.weapon = 'rifle'; A.kit.mods = ['shred_tip', 'siphon_tap']; A._wKey = '';
  A.hp = 60; B.hp = 100; B.ar = 55;
  const Wmod = S.weaponStats('rifle', A.kit.mods);
  gm.bullets.push({ x: 60, y: 0, vx: Wmod.speed, vy: 0, dmg: Wmod.dmg * G.TUNE.DMG, own: A, life: 0.2, W: Wmod, bounce: 0, blast: 0, pierce: 0, drain: Wmod.drain, shred: Wmod.shred, hit: null });
  for (let i = 0; i < 3; i++) { at(A, 0, 0); at(B, 100, 0); gm.update(); }
  ok(B.ar < 55 - Wmod.dmg * G.TUNE.DMG * 1.4 && A.hp > 60, `modded rifle shreds armor (ar ${B.ar.toFixed(1)}) and heals shooter via DRAIN (hp ${A.hp.toFixed(1)})`);

  // double pierce (nailer + OVERDRIVE RAIL) passes through two rigs
  const C = gm.addPlayer('C', false); C.build = ''; gm.deploy(C);
  A.kit.weapon = 'nailer'; A.kit.mods = ['bore_rail']; A._wKey = '';
  const Wn = S.weaponStats('nailer', A.kit.mods);
  B.hp = 100; B.ar = 0; C.hp = 100; C.ar = 0;
  gm.bullets.push({ x: 60, y: 0, vx: Wn.speed, vy: 0, dmg: Wn.dmg * G.TUNE.DMG, own: A, life: 0.5, W: Wn, bounce: 0, blast: 0, pierce: Wn.pierce, drain: 0, shred: 1, hit: null });
  for (let i = 0; i < 12; i++) { at(A, 0, 0); at(B, 100, 0); at(C, 180, 0); gm.update(); }
  ok(B.hp < 100 && C.hp < 100, `OVERDRIVE RAIL pierces through multiple rigs (B ${B.hp.toFixed(0)}, C ${C.hp.toFixed(0)})`);

  // bank-shot frag (frag + DEFLECTOR CHOKE): bounces off a wall once before detonating
  gm.walls = [{ x: 120, y: -100, w: 30, h: 200, k: 'w' }];
  A.kit.weapon = 'frag'; A.kit.mods = ['bank_choke']; A._wKey = '';
  const Wf = S.weaponStats('frag', A.kit.mods);
  gm.bullets.push({ x: 90, y: 0, vx: Wf.speed, vy: 0, dmg: Wf.dmg * G.TUNE.DMG, own: A, life: 1.0, W: Wf, bounce: Wf.bounce, blast: Wf.blast, pierce: 0, drain: 0, shred: 1, hit: null });
  let bounced = false, blastedEarly = false;
  for (let i = 0; i < 8; i++) {
    at(A, -500, -500); at(B, 900, 900); at(C, 900, -900); gm.update();
    if (gm.events.some(e => e[0] === 'w')) bounced = true;
    if (gm.events.some(e => e[0] === 'B')) blastedEarly = true;
  }
  ok(bounced && !blastedEarly && gm.bullets.length === 1 && gm.bullets[0].vx < 0, 'DEFLECTOR CHOKE lets a frag shell bounce off a wall once before detonating');

  // 5. Death spills mods; extraction carries mods forward; bench mods charge only non-carried mods
  gm.walls = []; gm.items = [];
  A.kit.weapon = 'rifle'; A.kit.mods = ['shred_tip', 'quick_feed'];
  gm.damageRaider(A, 999, B);
  ok(gm.items.some(i => i.k === 'd' && i.v === 'shred_tip') && gm.items.some(i => i.k === 'd' && i.v === 'quick_feed'), 'going down spills fitted weapon mods');
  B.kit.weapon = 'pistol'; B.kit.armor = ''; B.kit.gadget = ''; B.kit.mods = ['siphon_tap'];
  gm.extract(B);
  ok(B.carry && !B.carry.weapon && B.carry.mods?.join(',') === 'siphon_tap', 'extracting with a modded sidearm keeps the mods (never the sidearm)');
  B.build = 'assault';
  gm.input(B, 'mods', { mods: ['siphon_tap', 'drum_mag'] });
  gm.events.length = 0;
  gm.deploy(B);
  const lev = gm.events.find(e => e[0] === 'l' && e[1] === B.id);
  ok(B.kit.mods.join(',') === 'siphon_tap,drum_mag' && lev && lev[3] === 0 && lev[5]?.join(',') === 'drum_mag',
    'launching with 1 carried mod + 1 bench mod keeps the carried mod free and charges only the bench mod (and charges the build when no gear was carried)');

  // 6. Lore coverage: every gun and every mod has a lore note synced from LORE.md
  ok(weapons.length === 17 && weapons.every(k => L.GUN_NOTES[k] && L.GUN_NOTES[k].length > 20), `all ${weapons.length} guns have lore notes in shared/lore.js`);
  ok(S.MOD_IDS.length === 10 && S.MOD_IDS.every(k => L.MOD_NOTES[k] && L.MOD_NOTES[k].length > 20), `all ${S.MOD_IDS.length} gun mods have lore notes in shared/lore.js`);
  gm.dispose();
}

// reactive lore: endLife summary event, priority-ordered per-launch reactive logs, anti-repetition, and set-unlocked LORE.md documents
{
  const loreMd = fs.readFileSync(new URL('../LORE.md', import.meta.url), 'utf8');
  const setNames = new Set(S.ARCHIVE.map(a => a.name));

  // every long document in shared/lore.js maps to a valid set (or relic milestone), every set unlocks >= 2 files, and every paragraph matches LORE.md verbatim
  ok(L.DOCUMENTS.length === 29 && L.DOCUMENTS.every(d => d.id && (d.minRelics ? d.set === null : setNames.has(d.set)) && ['human', 'visitor', 'seal'].includes(d.side) && d.title && d.body.length > 0),
    `all 29 long documents map to valid archive sets or milestones (${L.DOCUMENTS.length})`);
  ok(S.ARCHIVE.every(a => L.docsForSet(a.name).length >= 2), 'every relic set unlocks at least two long archive documents');
  ok(L.DOCUMENTS.every(d => loreMd.includes(`**${d.title}**`) && d.body.every(p => loreMd.includes(p))),
    'every archive document title and paragraph matches LORE.md verbatim');
  const doneOne = S.setsDone(S.ARCHIVE[0].relics);
  ok(doneOne.length === 1 && L.docsForSet(doneOne[0].name).length === 2 && S.setsDone(S.ARCHIVE[0].relics.slice(0, 3)).length === 0,
    'completing all four relics in a set unlocks its archive documents');

  // every reactive log matches LORE.md verbatim, starts with LOG:, fits on a phone screen, and uses only pixel-font glyphs
  const allowedGlyph = /^[A-Z0-9/.,!?:+\-'#() ]+$/;
  const allReactive = Object.values(L.REACTIVE_LOGS).flatMap(b => [...(b.human || []), ...(b.visitor || []), ...(b.either || [])]);
  ok(allReactive.length >= 80 && !['by_gates', 'won', 'late_out'].some(k => L.REACTIVE_LOGS[k]) && allReactive.every(l => l.startsWith('LOG: ') && l.length <= 80 && allowedGlyph.test(l)),
    `all reactive operator logs fit the pixel font and phone line width (${allReactive.length} lines)`);
  ok(allReactive.every(l => loreMd.includes(l)), 'every reactive operator log matches LORE.md verbatim');

  // endLife emits a compact 'L' summary event for people (never bots) with the fields reactive logs key on
  const gl = world({ seed: 13, withSeal: true }), H = gl.addPlayer('H', false), K = gl.addPlayer('Kade', true), V = gl.addPlayer('V', false, [['side', { id: 'visitor' }]]);
  arena(gl, H, K, V); gl.events.length = 0;
  const sentry = gl.sentries[0];
  gl.damageRaider(H, 999, sentry);
  const sEv = gl.events.find(e => e[0] === 'L' && e[1] === H.id);
  ok(sEv && sEv[2].outcome === 'down' && sEv[2].by === 'seal' && sEv[2].side === 'human',
    'downed by a Seal sentry emits an endLife summary keyed to seal');
  ok(!gl.events.some(e => e[0] === 'L' && e[1] === K.id), 'bots never emit per-player endLife summary events');

  // downed by a named lore rig + safe pocket relic + mid-reload
  arena(gl, H, K, V); gl.events.length = 0;
  H.relics = ['A FAMILY PHOTO']; H.reloadT = 0.5;
  gl.damageRaider(H, 999, K);
  const kEv = gl.events.find(e => e[0] === 'L' && e[1] === H.id);
  ok(kEv && kEv[2].foe === 'Kade' && kEv[2].pocket === 'relic' && kEv[2].reloading === true,
    'endLife summary captures named foe, safe-pocket relic, and mid-reload state');
  const kTrigs = L.reactiveTriggers(kEv[2], 'human');
  ok(kTrigs[0] === 'by_kade' && kTrigs.includes('pocket_relic') && kTrigs.includes('reloading'),
    `reactiveTriggers orders named rig ahead of secondary triggers (${kTrigs.slice(0, 4).join(', ')})`);

  // extracted unhurt & clean with a relic
  arena(gl, H, K, V); gl.events.length = 0;
  V.salvage = 150; V.relics = ['A WATCH LOG'];
  gl.extract(V);
  const eEv = gl.events.find(e => e[0] === 'L' && e[1] === V.id);
  ok(eEv && eEv[2].outcome === 'out' && eEv[2].taken === 0 && eEv[2].relics === 1,
    'extracting emits an endLife summary with taken damage and relics');

  // pickLog: first run stays on the opening line; subsequent runs pick reactive lines, skip seen ones, switch sides, and fall back to LOGS
  const firstPick = L.pickLog(5, 'human', sEv[2], { first: true });
  ok(!firstPick.reactive && firstPick.text === L.LOGS.human[0], 'a brand-new keeper still sees the first-minute opening log');
  const p1 = L.pickLog(0, 'human', sEv[2]);
  const p2 = L.pickLog(0, 'human', sEv[2], { seen: [p1.text] });
  ok(p1.reactive && p1.trigger === 'by_seal' && p2.reactive && p2.trigger === 'by_seal' && p2.text !== p1.text,
    'pickLog rotates through unseen reactive lines for the same trigger');
  const pFall = L.pickLog(0, 'human', { outcome: 'down', by: 'seal', side: 'human', life: 60 }, { seen: L.REACTIVE_LOGS.by_seal.human });
  ok(!pFall.reactive && (L.LOGS.human.includes(pFall.text) || L.LOGS.either.includes(pFall.text)),
    'when all matching reactive lines have been seen recently, pickLog falls back to the general operator logs');
  const pSwitch = L.pickLog(0, 'visitor', { outcome: 'out', side: 'human', salvage: 50, taken: 30, kills: 1, low: 70 });
  ok(pSwitch.reactive && pSwitch.trigger === 'switched' && L.REACTIVE_LOGS.switched.visitor.includes(pSwitch.text),
    'switching buyers between launches triggers a buyer-switch reactive log');
  gl.dispose();
}

// precision inner-cone crits and hit event flags (armor, armor break, crit, kill)
{
  const gm = world({ seed: 7 }), A = gm.addPlayer('A', false), B = gm.addPlayer('B', false);
  for (const p of [A, B]) p.build = '';
  arena(gm, A, B);
  const W = G.GEAR.pistol;
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  at(A, 0, 0); at(B, 140, 0);
  ok(S.isCritLock(A, 0, W, B), 'dead-center aim within gun range triggers precision lock');
  ok(!S.isCritLock(A, 0, G.GEAR.scatter, B), 'pellet weapons never trigger precision lock');
  ok(!S.isCritLock(A, 0, G.GEAR.frag, B), 'blast weapons never trigger precision lock');
  ok(!S.isCritLock(A, 0.35, W, B), 'off-center aim inside outer assist cone is not a precision lock');
  ok(!S.isCritLock(A, 0, W, { x: W.range + 60, y: 0 }), 'past gun range there is no precision lock');
  // active centered aim deals crit damage and emits HIT.CRIT + HIT.BREAK + HIT.HEALTH
  B.hp = 100; B.ar = 20; A.cool = 0; A.aimA = 0; A.trig = true;
  const hs = [];
  for (let i = 0; i < 15; i++) { at(A, 0, 0); at(B, 140, 0); gm.update(); A.trig = false; for (const e of gm.events) if (e[0] === 'h' && e[3] === A.id) hs.push(e); }
  const critDmg = W.dmg * G.TUNE.DMG * S.CRIT.mult;
  ok(hs.length === 1 && (hs[0][6] & S.HIT.CRIT) && (hs[0][6] & S.HIT.BREAK) && (hs[0][6] & S.HIT.HEALTH),
    `precision shot breaking armor emits CRIT|BREAK|HEALTH flags (flags ${hs[0]?.[6]})`);
  ok(Math.abs((100 - B.hp) - (critDmg - 20)) < 0.01 && B.ar === 0, `precision shot deals ${S.CRIT.mult}x damage (${critDmg})`);
  // killing blow emits HIT.KILL
  B.hp = 10; B.ar = 0; A.cool = 0; A.aimA = 0; A.trig = true;
  const ks = [];
  for (let i = 0; i < 15; i++) { at(A, 0, 0); at(B, 140, 0); gm.update(); A.trig = false; for (const e of gm.events) if (e[0] === 'h' && e[3] === A.id) ks.push(e); }
  ok(ks.some(e => e[6] & S.HIT.KILL) && B.state === 'dead', 'a killing shot emits HIT.KILL');
  gm.dispose();
}

// Destiny 2 + ARC Raiders build crafting & economy: gear tiers, Seal Cores, Rig Mods, Energy cap, Frame Aspects, Workshop costs
{
  const mk1 = S.gearStats('rifle', 1), mk2 = S.gearStats('rifle', 2), mk3 = S.gearStats('rifle', 3);
  ok(mk2.dmg > mk1.dmg && mk3.dmg > mk2.dmg && mk3.mag > mk1.mag && mk3.reload < mk1.reload && mk3.masterwork, 'gear tiers (Mk I / II / III Masterwork) scale weapon stats');
  ok(S.gearStats('vest', 3).ar === S.GEAR.vest.ar + S.TIER_FX[3].armor.ar && S.gearStats('vest', 3).flinchResist === S.TIER_FX[3].armor.flinch, `Masterwork armor grants +${S.TIER_FX[3].armor.ar} armor and flinch resistance`);
  ok(S.craftCost('rail').cores === 6 && S.upgradeCost(1).cores === 5 && S.upgradeCost(2).cores === 22 && !S.upgradeCost(3), 'workshop craft and upgrade costs scale steeply by tier');
  ok(S.patternNeed('rifle') === 3 && S.patternNeed('rail') === 5 && S.patternNeed('seal_carbine') === 5, 'blueprint patterns require multiple extractions (3 normal, 5 exotic/boss)');
  ok(S.dismantleOf('rifle', 3).salvage === 350 && S.dismantleOf('rifle', 3).cores === 3, 'dismantling upgraded gear refunds partial salvage and Seal Cores');
  ok(Object.values(S.BUILDS).every(b => !!b.trait), 'every rig frame build has a distinct passive Aspect trait');

  // Mod Energy cap validation: 6-step Destiny 2-style ladder (5E -> 10E), max 3 rig mods
  ok(S.energyOf(0) === 5 && S.energyOf(1) === 6 && S.energyOf(3) === 8 && S.energyOf(5) === 10, 'rig energy scales step-by-step from 5 -> 10');
  const over5 = S.validRigMods(['siphon', 'heavy_plate', 'surge_mod'], 0);
  ok(over5.length === 1 && over5.includes('siphon'), '5E base cap rejects rig mods that exceed energy budget');
  const fit10 = S.validRigMods(['siphon', 'heavy_plate', 'surge_mod'], 5);
  ok(fit10.length === 3, '10E max cap fits three high-cost rig mods (3+3+4)');
  ok(S.validRigMods(['loader', 'unflinching', 'scav_mod', 'sprint_mod'], 5).length === 3, 'at most 3 rig combat mods can be socketed at once');

  // In-field mechanics: tiered carry-in, Seal Cores from Warden/sentries, Siphon + Vanguard + Masterwork kill perks, Smuggler Rig bag cap
  const g = world({ seed: 11, withSeal: true });
  const A = g.addPlayer('A', false, [
    ['build', { id: 'brawler' }],
    ['bench', { lvl: 5 }],
    ['rigmods', { mods: ['heavy_plate', 'siphon', 'deep_pocket'] }],
    ['carry', { kit: { weapon: 'rifle', armor: 'vest' }, tiers: { weapon: 3, armor: 2 } }],
  ]);
  const B = g.addPlayer('B', false);
  arena(g, A, B);
  ok(A.kit.weapon === 'rifle' && A.tiers.weapon === 3 && A.kit.armor === 'vest' && A.tiers.armor === 2, 'custom stash loadout carries gear and tiers into the city');
  ok(G.armorOf(A) === S.GEAR.vest.ar + S.TIER_FX[2].armor.ar + S.RIG_MODS.heavy_plate.ar, `Mk II armor + Reinforced Chassis mod combine (${G.armorOf(A)})`);
  ok(S.bagCap(A.rigMods) === S.BAG + 2, 'Smuggler Rig mod expands bag capacity to 10 slots');

  // Killing the Warden drops Seal Cores and triggers on-kill perks (Vanguard + Masterwork + Siphon)
  const t = g.warden || g.sentries[0]; t.elite = true; g.sentries = [t];
  Object.assign(A, { x: 0, y: 0, dx: 0, dy: 0, lx: 0, ly: 0, hp: 40, ar: 10, hurtT: g.time });
  Object.assign(t, { x: 80, y: 0, hp: 5 });
  A.aimA = 0; A.trig = true; A.cool = 0;
  for (let i = 0; i < 10 && t.state === 'in'; i++) { Object.assign(A, { x: 0, y: 0, lx: 0, ly: 0 }); g.update(); }
  ok(t.state === 'dead' && g.items.some(it => it.k === 'c'), 'a downed Warden drops Seal Cores');
  ok(A.hp > 40 && A.ar > 10 && A.hurtT < 0, `kill perks (Vanguard + Masterwork + Siphon) restore HP (${A.hp}), armor (${A.ar}), and kickstart regen`);

  // Walk over Seal Core to pick it up, then extract to bank cores and preserve gear tiers
  const coreIt = g.items.find(it => it.k === 'c');
  Object.assign(A, { x: coreIt.x, y: coreIt.y, lx: coreIt.x, ly: coreIt.y, trig: false });
  g.update();
  ok(A.cores === 2 && !g.items.includes(coreIt), 'walking over a Warden Seal Core drop picks up 2 cores');
  A.kit.mods = ['drum_mag']; A.rigMods = ['loader', 'bandolier']; A.rigModFx = S.rigModEffects(A.rigMods); A._wKey = '';
  const effW = G.weaponOf(A), mk3W = S.weaponStats(S.gearStats('rifle', 3), ['drum_mag']);
  ok(effW.mag === Math.round(mk3W.mag * 1.25) && effW.reload < mk3W.reload, 'weaponOf combines tier, gun mods, and rig mods for effective mag and reload');
  g.extract(A);
  const extEv = g.events.find(e => e[0] === 'e' && e[1] === A.id);
  ok(extEv && extEv[6] && extEv[6].weapon === 3 && extEv[7] === 2, 'extracting banks Seal Cores and preserves gear tiers for the Stash');
  g.dispose();
}

// ---------- the open world: launching, relaunching, and the city's own lifecycles ----------
{ // the launch screen: join, pick a bounty, launch; go down, and launch again once RELAUNCH has passed
  const w = world({ seed: 41 }), P = w.addPlayer('P', false), Q = w.addPlayer('Q', false);
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  ok(P.state === 'spec' && !P.job, 'a person who joins is on the launch screen');
  const offers = S.bountiesOn(w.deal + w.shift, 'human').filter(o => !S.needsWarden(o)), pick = offers[offers.length - 1];   // (a city without the Seal has no Warden to hunt)
  w.input(P, 'job', { id: pick.id }); w.input(P, 'launch', {}); w.update();
  ok(P.state === 'in' && P.job && P.job.id === pick.id && !P.jobDone && Q.state === 'spec', `launching drops you in with the bounty you picked (${pick.id}), and nobody else`);
  w.input(P, 'job', { id: 'not-a-bounty' });
  ok(P.jobPick === pick.id, 'a bounty that does not exist cannot be picked');
  w.deploy(Q); w.walls = []; w.crates = []; w.items = []; w.pads = [];
  w.damageRaider(P, 999, Q); const downT = w.time;
  ok(P.state === 'dead' && P.endT === downT && Q.kills === 1, 'going down ends your run: you are back on the launch screen');
  w.input(P, 'launch', {}); w.update();
  ok(P.state === 'dead', `you can't launch again straight away (RELAUNCH ${G.TUNE.RELAUNCH}s)`);
  for (let i = 0; i < 30 * G.TUNE.RELAUNCH + 2 && P.state !== 'in'; i++) { at(Q, 900, 900); w.update(); }
  ok(P.state === 'in' && w.time - downT >= G.TUNE.RELAUNCH && P.hp === 100 && P.killer === '' && P.kills === 0, `a launch asked for early goes once RELAUNCH has passed (${(w.time - downT).toFixed(2)}s)`);
  w.pads.push(openPad(P.x, P.y)); const px = P.x, py = P.y;
  for (let i = 0; i < 30 * (G.EXTRACT + G.CALL_ARM + 0.5) && P.state === 'in'; i++) { at(P, px, py); at(Q, 900, 900); w.update(); }
  ok(P.state === 'out' && P.endT === w.time, 'extracting ends the run too (outcome out)');
  const lives = w.takeLives();
  ok(lives.some(l => !l.bot && l.outcome === 'down') && lives.some(l => !l.bot && l.outcome === 'out') && lives.every(l => l.outcome !== 'won'), 'each life ends as down or out: nobody "wins"');
  w.input(P, 'launch', {}); for (let i = 0; i < 30 * (G.TUNE.RELAUNCH + 0.2); i++) { at(Q, 900, 900); w.update(); }
  ok(P.state === 'in', 'and you can launch again after getting out');
  w.dispose();
}
{ // an opened crate fills up again CRATE_BACK after, once no rig is near it
  const w = world({ seed: 42 }), P = w.addPlayer('P', false);
  arena(w, P);
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  w.crates = [{ x: 0, y: 0, open: false, t: 0 }];
  for (let i = 0; i < 36; i++) { at(P, 0, 0); w.update(); }
  const cr = w.crates[0];
  ok(cr.open && cr.back >= G.TUNE.CRATE_BACK[0] && cr.back <= G.TUNE.CRATE_BACK[1], `an opened crate is due back in CRATE_BACK (${cr.back | 0}s)`);
  w.time = cr.openT + cr.back + 1;
  for (let i = 0; i < 45; i++) { at(P, 150, 0); w.update(); }
  ok(cr.open, 'it stays open while a rig is near it');
  for (let i = 0; i < 45; i++) { at(P, 1500, 1500); w.update(); }
  ok(!cr.open && cr.t === 0, 'once nobody is near it fills up again');
  for (let i = 0; i < 36; i++) { at(P, 0, 0); w.update(); }
  ok(cr.open, 'and can be searched again');
  w.dispose();
}
{ // loot left on the ground is gone after ITEM_LIFE
  const w = world({ seed: 43 }), P = w.addPlayer('P', false);
  arena(w, P);
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  w.items = [{ id: 9990, x: 500, y: 500, k: 's', v: 20 }, { id: 9991, x: 520, y: 500, k: 'g', v: 'rifle' }];
  w.time += G.TUNE.ITEM_LIFE - 2;
  for (let i = 0; i < 30; i++) { at(P, -1500, -1500); w.update(); }
  ok(w.items.length === 2, 'loot on the ground lasts a while');
  for (let i = 0; i < 60; i++) { at(P, -1500, -1500); w.update(); }
  ok(w.items.length === 0, `and is gone ITEM_LIFE (${G.TUNE.ITEM_LIFE}s) after it was dropped`);
  w.items = [{ id: 9992, x: 500, y: 500, k: 's', v: 20 }];
  for (let i = 0; i < 45; i++) { at(P, -1500, -1500); w.update(); }
  ok(w.items.length === 1, 'loot dropped later lasts its own ITEM_LIFE');
  w.dispose();
}
{ // the lift pads: open a while, shut, and open again somewhere else
  const w = world({ seed: 44 });
  ok(w.pads.length >= 4 && w.pads.every(d => d.at <= G.TUNE.PADS.warn && d.closeAt > d.at), `the city has its pads (${w.pads.length}), each open within ${G.TUNE.PADS.warn}s`);
  const d0 = w.pads[0];
  w.time = Math.max(w.time, d0.at); w.update();
  ok(d0.open && w.events.some(e => e[0] === 'f' && /PAD OPEN/.test(e[3])), 'a pad opens when its time comes (told to the rigs near it)');
  w.time = d0.closeAt; w.update();
  const d1 = w.pads[0];
  ok(d1 !== d0 && !d1.open && Math.hypot(d1.x - d0.x, d1.y - d0.y) > 1 && d1.at >= w.time + G.TUNE.PADS.warn, `then it shuts and moves (${d0.x | 0},${d0.y | 0} -> ${d1.x | 0},${d1.y | 0})`);
  w.time = d1.at; w.update();
  ok(d1.open && w.pads[0] === d1, 'and opens again in its new place');
  w.dispose();
}
{ // bots keep the field at its count: a downed bot comes back, and a person in the field takes a bot's place
  const w = world({ seed: 45, bots: 4 });
  const bots = () => Object.values(w.players).filter(p => p.bot);
  for (let i = 0; i < 30 * 3.5; i++) w.update();   // (they drop in over the first few seconds)
  ok(bots().length === 4 && bots().every(b => b.state === 'in'), 'a new world is filled with its bots');
  const [b0, b1] = bots();
  w.damageRaider(b0, 999, null); w.extract(b1);
  ok(b0.state === 'dead' && b1.state === 'out', 'bots go down and get out like anyone');
  for (let i = 0; i < 30 * (G.TUNE.BOT_BACK[1] + 2); i++) w.update();
  ok(bots().length === 4 && bots().filter(b => b.state === 'in').length === 4, `bots that left the field are back within BOT_BACK (${bots().filter(b => b.state === 'in').length} of 4 in)`);
  const H = w.addPlayer('H', false); w.update();
  w.damageRaider(bots()[0], 999, null);
  for (let i = 0; i < 40; i++) w.update();
  ok(bots().length === 4, 'a person on the launch screen does not keep a bot out (only people in the field count)');
  for (let i = 0; i < 30 * (G.TUNE.BOT_BACK[1] + 2); i++) w.update();
  w.deploy(H); w.update();
  ok(H.state === 'in' && bots().length === 4, 'a person launching does not pull a bot out of the field');
  w.damageRaider(bots().find(b => b.state === 'in'), 999, null);
  for (let i = 0; i < 40; i++) w.update();
  ok(bots().length === 3, 'but the next bot out of the field makes room for them');
  const had = new Set(bots());
  w.removePlayer(H);
  for (let i = 0; i < 30 * 5; i++) w.update();
  const fresh = bots().filter(b => !had.has(b));
  ok(bots().length === 4 && fresh.length === 1 && fresh[0].state === 'in', 'when the person leaves, a bot takes their place again');
  w.dispose();
}

// every gun crits its own way (CRIT_RULES), and a Visitor gun the way its human counterpart does
{
  const gm = world({ seed: 21 }), x = gm.addPlayer('X', false), y = gm.addPlayer('Y', false);
  for (const p of [x, y]) p.build = '';
  arena(gm, x, y);
  const guns = Object.values(G.GEAR).filter(g => g.slot === 'weapon');
  ok(guns.every(g => g.crit && S.CRIT_RULES[g.crit.on] && g.crit.mult > 1 && S.critRule(g).tag.startsWith('CRIT: ')), 'every gun has a crit rule of its own');
  ok(guns.filter(g => g.like).every(g => g.crit.on === G.GEAR[g.like].crit.on), 'a Visitor gun crits the way its human counterpart does');
  ok(new Set(guns.filter(g => !g.like).map(g => g.crit.on)).size === guns.filter(g => !g.like).length, 'no two human guns crit the same way');
  const hold = (tx = 100, ty = 0, aim = Math.PI) => { Object.assign(x, { x: 0, y: 0, dx: 0, dy: 0, lx: 0, ly: 0, trig: false, pull: false, aimA: null }); Object.assign(y, { x: tx, y: ty, dx: 0, dy: 0, lx: tx, ly: ty, aim, aimA: aim, face: aim }); };
  // one round of gun k, fired by X from `from` units short of Y (who stands at (tx, ty), looking back at X unless told otherwise)
  const shoot = (k, { from = 40, o = {}, tx = 100, ty = 0, aim = Math.PI, ar = 0 } = {}) => {
    const W = G.GEAR[k];
    hold(tx, ty, aim); y.hp = 100; y.ar = ar; x.streak = o.streak || null; gm.update(); hold(tx, ty, aim);
    gm.bullets.push({ x: tx - from, y: ty, vx: W.speed, vy: 0, dmg: 1, own: x, life: (from + 40) / W.speed, far: from + 40, W, bounce: 0, blast: W.blast || 0, pierce: 0, drain: 0, shred: 1, hit: null, banked: 0, thru: 0, ...o });
    for (let i = 0; i < 4; i++) { hold(tx, ty, aim); gm.update(); const h = gm.events.find(e => e[0] === 'h' && e[4] === y.id); if (h) return !!(h[6] & S.HIT.CRIT); }
    return null;
  };
  ok(shoot('scatter', { aim: 0 }) === true && shoot('scatter', { aim: Math.PI }) === false && shoot('scatter', { aim: Math.PI / 2 }) === false,
    'scatter cannon: a hit from behind crits, one from the front or the side does not');
  ok(shoot('smg', { from: 60 }) === true && shoot('smg', { from: 60, o: { far: 400, life: 100 / G.GEAR.smg.speed } }) === false, 'rivet SMG: a hit from point blank crits, one that flew far does not');
  ok(shoot('rail', { from: 60, o: { far: 400, life: 100 / G.GEAR.rail.speed } }) === true && shoot('rail', { from: 60 }) === false, 'rail lance: a long shot crits, a close one does not');
  ok(shoot('bouncer', { o: { banked: 1 } }) === true && shoot('bouncer') === false, 'ricochet gun: a shot that has banked off a wall crits');
  ok(shoot('seal_carbine') === true && shoot('seal_carbine', { ar: 50 }) === false, 'Warden repeater: crits a target with no armor left');
  ok(shoot('frag') === true, 'frag tube: a shell that strikes a rig itself crits it');
  { // (the blast alone, landing beside the rig, does not)
    hold(); y.hp = 100; gm.update(); hold();
    gm.bullets.push({ x: 60, y: 30, vx: 0, vy: 0.001, dmg: 1, own: x, life: 0.01, far: 40, W: G.GEAR.frag, bounce: 0, blast: 88, pierce: 0, drain: 0, shred: 1, hit: null });
    let h = null; for (let i = 0; i < 3 && !h; i++) { hold(); gm.update(); h = gm.events.find(e => e[0] === 'h' && e[4] === y.id); }
    ok(h && !(h[6] & S.HIT.CRIT), 'frag tube: a blast beside a rig is no crit');
  }
  ok(shoot('rifle', { o: { streak: { id: y.id, n: S.CRIT_AT.sustain.hits - 1, t: gm.time } } }) === true && shoot('rifle') === false
    && shoot('rifle', { o: { streak: { id: y.id, n: 9, t: gm.time - 5 } } }) === false, 'pulse rifle: the 4th hit in a row on one target crits; a gap starts the count again');
  ok(shoot('nailer') === false, 'nail driver: a rig in the open is not pinned');
  gm.walls = [{ x: 115, y: -60, w: 30, h: 120, k: 'w' }];   // a wall just behind Y
  ok(shoot('nailer') === true, 'nail driver: a rig up against a wall is pinned, and the hit crits');
  gm.walls = [];
  // what the HUD can tell before the shot (the yellow brackets)
  const me = { x: 0, y: 0 };
  ok(S.critReady(me, 0, G.GEAR.smg, { x: 100, y: 0 }) && !S.critReady(me, 0, G.GEAR.smg, { x: 300, y: 0 }) && S.critReady(me, 0, G.GEAR.rail, { x: 300, y: 0 })
    && S.critReady(me, 0, G.GEAR.scatter, { x: 100, y: 0, aim: 0 }) && !S.critReady(me, 0, G.GEAR.scatter, { x: 100, y: 0, aim: Math.PI })
    && S.critReady(me, 0, G.GEAR.pistol, { x: 100, y: 0 }) && !S.critReady(me, 0, G.GEAR.bouncer, { x: 100, y: 0 }),
    'the HUD shows a crit is on when the gun\'s rule already holds (range, the target\'s back, a precision lock)');
  gm.dispose();
}
// combos: two traits on one gun work on each other
{
  const names = (k, mods) => S.combosOf(k, mods || []).map(c => c.id).sort().join(',');
  ok(names('echo') === 'backwash' && names('rifle') === '' && names('rifle', ['shred_tip', 'siphon_tap']) === 'transfuse' && names('swarm', ['bank_choke']) === 'pinball'
    && names('frag', ['bank_choke']) === 'airburst' && names('chorus', ['bore_rail']) === 'breach' && names('bouncer', ['shred_tip']) === 'spall' && names('thorn', ['bore_rail']) === 'thread',
    'a gun with two traits (its own, and its mods\') has their combo');
  ok(Object.values(S.COMBOS).every(c => c.needs.length === 2 && c.needs.every(t => S.TRAITS[t]) && c.desc), 'every combo is two traits and says what it does');
  const gm = world({ seed: 22 }), x = gm.addPlayer('X', false), y = gm.addPlayer('Y', false);
  for (const p of [x, y]) p.build = '';
  arena(gm, x, y);
  const hold = () => { Object.assign(x, { x: 0, y: 0, dx: 0, dy: 0, lx: 0, ly: 0, trig: false, pull: false, aimA: null }); Object.assign(y, { x: 100, y: 0, dx: 0, dy: 0, lx: 100, ly: 0 }); };
  const W = G.GEAR.pistol;
  const round = o => ({ x: 60, y: 9, vx: W.speed, vy: 0, dmg: 20, own: x, life: 0.2, far: 400, W, bounce: 0, blast: 0, pierce: 0, drain: 0, shred: 1, hit: null, banked: 0, thru: 0, ...o });
  const land = (o, pre) => { hold(); y.hp = 100; y.ar = 0; pre && pre(); gm.update(); hold(); pre && pre(); const b = round(o); gm.bullets.push(b); for (let i = 0; i < 3; i++) { hold(); gm.update(); } return b; };
  // TRANSFUSE: drain past full health mends armor
  x.kit.armor = 'vest'; x.hp = 100; x.ar = 10;
  land({ drain: 0.5, cx: { transfuse: true } }, () => { x.hp = 100; x.ar = 10; x.hurtT = gm.time; });
  ok(Math.abs(x.ar - (10 + 20 * 0.5 * S.COMBO.mend)) < 0.5, `TRANSFUSE: healing past full health mends armor (armor ${x.ar.toFixed(1)})`);
  land({ drain: 0.5 }, () => { x.hp = 100; x.ar = 10; x.hurtT = gm.time; });
  ok(Math.abs(x.ar - 10) < 0.5, 'without it, drain at full health is wasted');
  x.kit.armor = '';
  // a banked shot is charged: with SPALL it tears armor faster, with PINBALL it picks up a pierce
  gm.walls = [{ x: 200, y: -100, w: 30, h: 200, k: 'w' }];
  const bank = cx => { hold(); Object.assign(y, { x: 900, y: 900, lx: 900, ly: 900 }); gm.update(); const b = round({ x: 150, y: 0, bounce: 1, shred: 2, cx, life: 0.1 }); gm.bullets.push(b); for (let i = 0; i < 2; i++) { Object.assign(y, { x: 900, y: 900 }); gm.update(); } return b; };
  const b1 = bank({ spall: true, pinball: true }), b2 = bank(null);
  ok(b1.banked === 1 && b1.shred === 2 * S.COMBO.boost && b1.pierce === 1 && b2.banked === 1 && b2.shred === 2 && b2.pierce === 0, 'a shot that banks off a wall is charged by its combos (SPALL: more shred; PINBALL: a pierce), once');
  gm.dispose();
}
// the Seal's patterns: every kind fights its own way, and the Warden's fight has three phases
{
  const g = world({ seed: 5, withSeal: true }), A = g.addPlayer('A', false);
  g.deploy(A); g.walls = []; g.crates = []; g.items = []; g.pads = []; g.contracts.quiet();
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const proto = g.sentries[0];
  // one sentry of a kind at the middle, awake, and A standing `d` off: step the world and gather what the sentry did
  const one = (kind, elite = false) => {
    const t = g.sentries.find(q => (elite ? q.elite : q.kind === kind && !q.elite)) || proto;
    g.sentries = [t];
    Object.assign(t, { kind: elite ? 'watcher' : kind, elite, state: 'in', x: 0, y: 0, lx: 0, ly: 0, home: { x: 0, y: 0 }, tgt: null, alert: null, awake: true, cool: 0, acq: 0, chargeT: 0, act: null, lungeN: 0,
      pounceT: undefined, patT: 0, patN: 0, phase: 1, called: false, slamT: 0, holdT: 0, burstN: 0, bursts: 0, salvo: 0, lobT: 0, magOf: null, think: 0, aim: 0 });   // (facing A)
    const cfg = elite ? G.TUNE.WARDEN : { ...G.TUNE.SEAL, ...G.TUNE.SENTRIES[kind] };
    t.hp = t.hpMax = cfg.hp; t.W = elite ? cfg.W : { ...G.TUNE.SEAL.W, ...(cfg.W || {}) };
    if (!t.col) t.col = S.addDrone(g.phys, 0, 0, t); t.col.setTranslation({ x: 0, y: 0 });
    return t;
  };
  const watch = (t, d, secs, each) => {
    const log = { shots: [], shells: [], acts: new Set(), feed: [] };
    for (let i = 0; i < 30 * secs; i++) {
      at(A, d, 0); A.hp = 100; A.ar = 0; A.state = 'in';
      each && each(i);
      g.update();
      for (const e of g.events) { if (e[0] === 'b' && e[6] === t.id) log.shots.push(g.time); if (e[0] === 'm') log.shells.push({ t: g.time, x: e[1], y: e[2], r: e[4], by: e[5] }); if (e[0] === 'f') log.feed.push(e[3]); }
      if (t.act) log.acts.add(t.act); if (t.lungeN > 0) log.acts.add('lunge');
    }
    return log;
  };
  { // watcher: bursts with a rest between, and a fan of bolts now and then
    const t = one('watcher'), B = G.TUNE.SENTRIES.watcher.burst, F = G.TUNE.SENTRIES.watcher.fan, L = watch(t, 180, 12);
    const gaps = L.shots.slice(1).map((v, i) => v - L.shots[i]).filter(v => v > 0.01);
    ok(gaps.some(v => v < B.gap + 0.08) && gaps.some(v => v > 0.8), `a watcher fires in bursts with a rest between (${gaps.slice(0, 6).map(v => v.toFixed(2)).join(' ')})`);
    const volleys = Object.values(L.shots.reduce((m, v) => { m[v.toFixed(3)] = (m[v.toFixed(3)] || 0) + 1; return m; }, {}));
    ok(L.acts.has('fan') && volleys.includes(F.n), `after a few bursts it winds up and sweeps a fan of ${F.n} bolts`);
  }
  { // hound: it shows its lunge, then takes it
    const t = one('hound'); t.pack = 77;
    const x0 = [];
    const L = watch(t, 150, 8, () => { if (t.lungeN > 0 && !x0.length) x0.push(Math.hypot(t.x - 150, t.y)); });
    ok(L.acts.has('pounce') && L.acts.has('lunge'), 'a hound crouches (its line shows), then lunges down it');
    const t2 = one('hound'), mate = { ...t2, id: 1, pack: 78, col: null, x: 5000, y: 5000, home: { x: 5000, y: 5000 } };   // its packmate, far off and mid-lunge
    t2.pack = 78; g.sentries = [t2, mate];
    const L2 = watch(t2, 150, 4, () => Object.assign(mate, { state: 'in', awake: false, act: 'pounce', tgt: null }));
    ok(!L2.acts.has('pounce'), 'only one of a pack lunges at a time');
  }
  { // lancer: a wound-up shot down its beam
    const t = one('lancer'), L = watch(t, 300, 6);
    ok(L.acts.has('shot') && L.shots.length >= 1, 'a lancer winds up its shot where you can see it, then fires');
  }
  { // mortar: its salvos go round: a bracket of three across the way, two, a line of three along it
    const t = one('mortar'), L = watch(t, 400, 16, () => { t.seen = { x: 400, y: 0, t: g.time }; });   // (it heard A, out past its sight)
    const groups = Object.values(L.shells.reduce((m, v) => { (m[v.t.toFixed(3)] ||= []).push(v); return m; }, {}));
    const sizes = groups.map(s => s.length);
    // a three's spread from the mortar's line (it stands at the origin, shelling out along x): across it (a bracket) or along it (a line)
    const across = s => { const xs = s.map(v => v.x), ys = s.map(v => v.y); return Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs); };
    const threes = groups.filter(s => s.length === 3);
    ok(sizes.includes(2) && threes.some(across) && threes.some(s => !across(s)), `a mortar's salvos go round: a bracket across the way, two, a line along it (${sizes.join(' ')})`);
  }
  { // the Warden: the lance, then (hurt) the barrage, then the cage and its hounds; and a slam for whoever comes close
    const P = G.TUNE.WARDEN.pattern;
    let t = one('watcher', true), L = watch(t, 260, 10);
    ok(L.acts.has('lance') && !L.shells.length && !L.feed.length, 'the Warden, unhurt, takes turns at its lance (a beam that shows first) between bursts of its gun');
    t = one('watcher', true); t.hp = t.hpMax * (P.phases[0] - 0.05); L = watch(t, 260, 12);
    const line = L.shells.filter(k => k.r === P.barrage.r);
    ok(L.feed.some(f => /BARRAGE/.test(f)) && line.length >= P.barrage.n && line.length % P.barrage.n === 0 && g.sentries.length === 1,
      `hurt past its first third, it says so and walks a barrage of ${P.barrage.n} shells through you (${line.length})`);
    t = one('watcher', true); t.hp = t.hpMax * (P.phases[1] - 0.05); L = watch(t, 260, 24);
    const hounds = g.sentries.filter(q => q !== t && q.kind === 'hound');
    ok(L.feed.some(f => /LOCKDOWN/.test(f)) && hounds.length === P.hounds.n && hounds.every(h => h.until > g.time), `in its last third it locks down and calls ${P.hounds.n} hounds, once`);
    ok(L.shells.filter(k => k.r === P.cage.r).length >= P.cage.n && L.shells.some(k => k.r === P.cage.mid.r), 'and cages you: a ring of shells round you, then one in the middle');
    for (const h of hounds) h.state = 'gone';
    t = one('watcher', true); L = watch(t, 60, 3);
    ok(L.shells.some(k => k.r === P.slam.r && k.by === t.id) && t.hp === t.hpMax, 'come close and it slams the ground round itself (which never hurts the Seal)');
  }
  { // sentries don't grind along a wall in a fight: with a wall on its strafe side it goes the other way
    const t = one('watcher');
    g.walls = [{ x: -400, y: 14, w: 800, h: 40, k: 'w' }];   // a long wall just south of it
    t.strafe = 1;
    let want = 0, stuck = 0;
    for (let i = 0; i < 30 * 5; i++) {
      at(A, 200, -20); A.hp = 100; A.state = 'in';
      const x0 = t.x, y0 = t.y; g.update();
      if (Math.hypot(t.mx || 0, t.my || 0) > 0.3) { want++; if (Math.hypot(t.x - x0, t.y - y0) < 0.5) stuck++; }
    }
    ok(want > 20 && stuck / want < 0.1, `a sentry fighting beside a wall keeps moving, it doesn't push into it (${stuck}/${want} steps stuck)`);
    g.walls = [];
  }
  g.dispose();
}

// the watcher's flare (after Helldivers 2): it winds up where you can see it, calls the Seal from far off, and a drop
// comes if too few answer; hurt it enough while it winds up and the flare never goes up
{
  const g = world({ seed: 5, withSeal: true }), A = g.addPlayer('A', false);
  g.deploy(A); g.walls = []; g.crates = []; g.items = []; g.pads = []; g.contracts.quiet();
  const F = G.TUNE.SENTRIES.watcher.flare, at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const [t, o] = g.sentries.filter(q => !q.elite && q.kind === 'watcher');
  const place = (q, x, y, aim) => { Object.assign(q, { state: 'in', x, y, lx: x, ly: y, home: { x, y }, tgt: null, alert: null, seen: null, awake: true, acq: 0, cool: 0, chargeT: 0, act: null, think: 0, aim, lift: false, flareT: 0, hp: q.hpMax }); q.col.setTranslation({ x, y }); };
  const watch = (secs, each) => { const evs = []; for (let i = 0; i < 30 * secs; i++) { at(A, 180, 0); A.hp = 100; A.ar = 100; A.state = 'in'; each && each(); g.update(); for (const e of g.events) if (e[0] === 'F') evs.push({ sub: e[3], t: g.time, x: e[1], y: e[2] }); } return evs; };
  g.sentries = [t, o]; place(t, 0, 0, 0); place(o, -1000, 0, Math.PI);   // o: out past SEAL.link, facing away
  const t0 = g.time, evs = watch(F.charge + 1);
  const up = evs.find(e => e.sub === 1), wind = evs.find(e => e.sub === 0);
  ok(wind && up && up.t - wind.t >= F.charge - 0.05, `a watcher that spots a rig winds up a flare first (${wind && (wind.t - t0).toFixed(2)}s), then fires it (${up && (up.t - t0).toFixed(2)}s)`);
  ok(o.alert && Math.hypot(o.alert.x - 180, o.alert.y) < 60 && o.lift, `the flare calls a sentry 1000 off, past SEAL.link (${G.TUNE.SEAL.link})`);
  const rings = evs.filter(e => e.sub === 2);
  ok(rings.length === F.drop && rings.every(e => Math.hypot(e.x - 180, e.y) < F.near[1] + 40), `too few came: a drop of ${F.drop} is marked round the rig (${rings.length})`);
  watch(F.land + 0.5);
  const dropped = g.sentries.filter(q => q.dropped && q.state === 'in');
  ok(dropped.length === F.drop && dropped.every(q => q.until > g.time), `the drop lands, and leaves again after a while (${dropped.length})`);
  ok(!watch(2).some(e => e.sub === 0), 'no second flare from the same spot so soon');
  // shot during its wind-up: no flare
  g.time += F.every + 1; g.sentries = [t]; place(t, 0, 0, 0);
  A.kit.weapon = 'rail'; A.ammo = 99; A.aimA = Math.PI;
  const shot = watch(F.charge + 0.5, () => { A.trig = t.act === 'flare'; A.aimA = Math.PI; });
  A.trig = false;
  ok(shot.some(e => e.sub === 0) && shot.some(e => e.sub === 3) && !shot.some(e => e.sub === 1), `hurt enough while it winds up, the flare never goes up (${shot.map(e => e.sub).join(' ')})`);
}

test('starting callsigns: none is reserved, all fit, and a reroll never repeats the current one', async () => {
  const { BOT_NAMES } = await import('../src/server/world/tuning.js');
  const reserved = new Set(['THE CITY', 'THE STORM', 'THE GATES', 'A SENTRY', 'WARDEN', 'THE WARDEN', 'RAIDER', ...S.WARDEN_NAMES, ...BOT_NAMES].map(n => n.toUpperCase()));
  assert.equal(new Set(S.PILOT_NAMES.map(n => n.toUpperCase())).size, S.PILOT_NAMES.length, 'no duplicates');
  for (const n of S.PILOT_NAMES) {
    assert.ok(n.length <= 12, `${n} fits the 12-character limit`);
    assert.ok(!reserved.has(n.toUpperCase()), `${n} is not a reserved/bot name`);
  }
  for (const n of S.PILOT_NAMES) for (let i = 0; i < 5; i++) assert.notEqual(S.randomPilotName(n).toUpperCase(), n.toUpperCase());
});

test('a deploy evacuates the city: every pad opens and shuts together, no one new goes in, and whoever is still out is lost', () => {
  const g = world({ seed: 21 }), A = g.addPlayer('A', false), B = g.addPlayer('B', false), C = g.addPlayer('C', false);
  g.deploy(A); g.deploy(B);
  const left = g.evacuate(60);
  assert.ok(Math.abs(left - 60) < 0.01 && g.evac === 60, 'the pads close in the time given');
  assert.ok(g.pads.length > 0 && g.pads.every(d => d.open && Math.abs(d.closeAt - g.time - 60) < 0.01), 'every pad opens now, closing at the same moment');
  assert.equal(g.evacuate(200), left, 'a second evacuation keeps the first clock');
  g.input(C, 'launch', {});
  for (let i = 0; i < 30 * 2; i++) g.update();
  assert.equal(C.state, 'spec', 'nobody launches into an evacuating city');
  const pad = g.pads[0], spot = [...g.pads.map(d => [d.x, d.y])];
  Object.assign(A, { x: pad.x, y: pad.y, lx: pad.x, ly: pad.y, dx: 0, dy: 0 });
  for (let i = 0; i < 30 * 61; i++) { A.x = pad.x; A.y = pad.y; g.update(); }
  assert.equal(A.state, 'out', 'a rig that reaches a pad in time extracts');
  assert.ok(B.state !== 'in' && g.closed && g.evac === 0, 'a rig still in the field when the pads shut is lost to the city');
  assert.deepEqual(g.pads.map(d => [d.x, d.y]), spot, "the pads don't move while the city evacuates");
  assert.ok(g.pads.every(d => !d.open), 'every pad is shut once the city is closed');
  g.dispose();
});

// contracts (LORE.md: Contracts): longer work about one thing in one place, a step a launch, on the same board as the bounties
test('contracts: every step comes from LORE.md, pays like a bounty of its tier, and fits the HUD', () => {
  const md = fs.readFileSync(new URL('../LORE.md', import.meta.url), 'utf8');
  const glyphOk = s => /^[A-Z0-9/.,!?:+\-'#() ]+$/.test(s) && s.length <= 80;
  const lines = S.CONTRACT_STEPS.flatMap(s => [s.brief, ...s.after, ...(s.choice ? s.choice.opts.flatMap(o => o.after) : [])]);
  assert.ok(S.CONTRACT_STEPS.every(s => s.why && md.includes(s.why) && S.TIERS[s.tier].pay === s.pay && ['scan', 'fetch', 'hold', 'leave', 'escort'].includes(s.goal)), 'every step has an honest reason from LORE.md and a tier');
  assert.ok(lines.every(l => md.includes(l) && glyphOk(l)) && md.includes(L.HAULER_DOWN) && L.CONTRACTS.filter(c => c.shared).every(c => md.includes(c.shared.done)), 'every contract line is in LORE.md word for word and fits the HUD font');
  assert.ok(new Set(S.JOB_IDS).size === S.JOB_IDS.length, 'contract steps and bounties never share an id');
  assert.ok(S.CONTRACT_STEPS.filter(s => s.cargo).every(s => S.CARGO[s.cargo]), 'every cargo has a name and a size');
  const h = S.contractsOn('human', {}, 0), v = S.contractsOn('visitor', {}, 30);
  assert.ok(h.every(x => S.forSide(x.c, 'human')) && h.find(x => x.c.id === 'exit4').locked && !v.some(x => x.locked) && v.some(x => x.c.side === 'both'), "a side's board holds its own and the mast's contracts, the deeper ones shut until the archive is far enough along");
  assert.ok(S.contractsOn('human', { exit4: 1 }, 9).find(x => x.c.id === 'exit4').step.id === 'exit4_2' && S.contractsOn('human', { exit4: 2 }, 9).find(x => x.c.id === 'exit4').done
    && S.contractsOn('human', { carrow: 5 }, 0).find(x => x.c.id === 'carrow').step.id === 'carrow', 'a chain moves a step a time and ends; a repeatable one comes round again');
});
test('contracts: scan, fetch, hold, leave and escort each get done in the city', () => {
  const w = world({ seed: 31, withSeal: false }), C = w.contracts;
  const go = (name, id, side = 'human') => { const p = w.addPlayer(name, false, [['side', { id: side }], ['job', { id }]]); w.input(p, 'launch', {}); w.update(); return p; };
  const run = (secs, f) => { for (let i = 0; i < 30 * secs; i++) { f && f(); w.update(); } };
  const put = (p, at, dx = 0) => Object.assign(p, { x: at.x + dx, y: at.y, lx: at.x + dx, ly: at.y, dx: 0, dy: 0, hp: 100 });
  const marks = new Set(w.marks.map(m => m.k));
  assert.ok(['ghost', 'relay', 'wreck', 'crate', 'pump', 'shed', 'vault'].every(k => marks.has(k)), `the city has every place a contract is about (${[...marks].join(' ')})`);
  const kept = w.marks.filter(m => m.k === 'remnant');
  assert.ok(kept.length >= 4 && kept.length <= 6 && new Set(kept.map(m => m.n)).size === kept.length && kept.every(m => L.REMNANTS[m.v] && L.REMNANTS[m.v].id === m.n),
    `a few different things the city kept stand in it (${kept.map(m => m.n).join(' ')})`);
  assert.ok(kept.every(m => kept.every(o => o === m || Math.hypot(o.x - m.x, o.y - m.y) > 220)), 'they stand apart');

  const a = go('A', 'exit4_1');
  assert.ok(a.job.id === 'exit4_1' && a.cargo.length === 0, 'a person launches on the contract step they picked');
  run(5, () => put(a, C.ghost, 40));
  assert.ok(!a.cmet && a.cp > 0, 'watching the Exit Four rig counts up');
  run(4, () => put(a, C.ghost, 40));
  assert.ok(a.cmet && a.jobDone && a.bounty === a.job.pay / 2, 'THE DEAD RADIO: 8 s beside it does it, and pays half at once');

  const b = go('B', 'exit4_2');
  run(6, () => put(b, C.ghost, 20));
  assert.ok(b.cargo.includes('recorder') && !b.jobDone, 'THE RECORDER: 5 s beside the rig pulls it into the bag');
  const used = 4;
  b.salvage = 0; assert.ok(S.cargoSlots(b.cargo) === used, 'the recorder takes four slots');
  const B2 = go('B2', 'exit4_2'), x0 = b.x, y0 = b.y;
  w.damageRaider(b, 999, B2);
  const fell = w.items.find(it => it.k === 'q' && it.v === 'recorder');
  assert.ok(fell && b.cargo.length === 0, 'going down, the recorder falls with the rest of the load');
  run(0.5, () => { put(B2, fell); });
  assert.ok(B2.cargo.includes('recorder'), 'another rig on the same contract can take it from the wreck');
  const D = go('D', 'clear'); run(0.5, () => { put(D, { x: x0, y: y0 }); });
  w.extract(B2);
  assert.ok(B2.jobDone && B2.bounty >= B2.job.pay, 'getting out with it pays the whole step');

  const c = go('Cc', 'cut_2');
  for (const r of C.spots.relay) run(6.3, () => put(c, r));
  assert.ok(c.cmet && c.cn === 3, 'ALL THREE: hold each relay room 6 s in one run');

  const d = go('Dd', 'cord', 'visitor');
  assert.ok(d.cargo.includes('cord'), "a leave step goes in carrying what it leaves (Thessa's cord)");
  d.kills = 1; run(5, () => put(d, C.spots.wreck));
  assert.ok(!d.cmet, 'THE CORD: not with a rig down');
  d.kills = 0; run(5, () => put(d, C.spots.wreck));
  assert.ok(d.cmet && C.spots.wreck.cords === 1 && !d.cargo.length, 'downing no rigs, the cord is tied on the old frame');

  const e = go('E', 'pump'), pump = C.spots.pumps[0];
  run(2, () => put(e, pump));
  assert.ok(e.cargo.includes('impeller'), 'an impeller lies at a pump house for a rig after one');
  const before = C.shared.pump; w.extract(e);
  assert.ok(e.jobDone && C.shared.pump === before + 1, 'getting one out counts toward the shared total');

  const t = go('T', 'thread');
  run(4, () => put(t, C.spots.crate));
  assert.ok(t.cmet && C.spots.crate.held.length === 1, "Kade's thread goes in the crate at the east door");
  const u = go('U', 'clear'); u.relics = ['A DOG TAG'];
  const away = { x: C.spots.crate.x - 900, y: C.spots.crate.y };
  run(3.5, () => { put(u, C.spots.crate); put(t, away); });
  assert.ok(C.spots.crate.held.length === 0, 'anyone standing still at the crate takes what is in it');
  run(3.5, () => { put(u, C.spots.crate); put(t, away); });
  assert.ok(C.spots.crate.held.length === 1 && C.spots.crate.held[0].v === 'A DOG TAG' && !u.relics.length, 'and leaves something of theirs when it is empty');
  w.dispose();
});
test('contracts: the hauler crosses the city; seeing it through pays, downing it costs both buyers', () => {
  const w = world({ seed: 32, withSeal: false }), C = w.contracts;
  const p = w.addPlayer('P', false, [['job', { id: 'haul' }]]); w.input(p, 'launch', {}); w.update();
  const q = w.addPlayer('Q', false); w.input(q, 'launch', {}); w.update();
  C.hauler.nextT = w.time; w.update();
  assert.ok(C.hauler.on && w.marks.some(m => m.k === 'hauler'), 'a hauler sets off across the city');
  const by = () => { Object.assign(p, { x: C.hauler.x + 60, y: C.hauler.y, dx: 0, dy: 0, hp: 100 }); Object.assign(q, { x: 1900, y: 1900, hp: 100 }); w.update(); };
  for (let i = 0; i < 30 * 20; i++) by();
  assert.ok(C.hauler.on && !p.cmet && p.cp > 60 && p.cp < 70, 'guarding it counts toward the 30 seconds');
  for (let i = 0; i < 30 * 11; i++) by();
  assert.ok(p.cmet && p.jobDone, 'thirty seconds by it sees it through');
  C.hauler.nextT = w.time; w.update();
  const n = w.items.length;
  C.hurtHauler(C.hauler, 1e4, q);
  assert.ok(!C.hauler.on && w.items.length === n + 1 && w.events.some(e => e[0] === 'T' && e[1] === q.id), 'downing it spills salvage and tells the phone that did it (both buyers heard)');
  w.dispose();
});
test('contracts: a guard by the hauler brings the Seal down on it, and a downed hauler starts the count over', () => {
  const w = world({ seed: 33, withSeal: true }), C = w.contracts;
  const p = w.addPlayer('P', false, [['job', { id: 'haul' }]]); w.input(p, 'launch', {}); w.update();
  assert.ok(C.hauler.nextT - w.time <= 20, 'taking the job calls the next run soon');
  C.hauler.nextT = w.time; w.update();
  const h = C.hauler;
  for (let i = 0; i < 30 * 25 && h.on; i++) { Object.assign(p, { x: h.x + 300, y: h.y, dx: 0, dy: 0, hp: 100, ar: 100 }); w.update(); }
  assert.ok(w.sentries.some(s => s.raid === h), 'the Seal sends a pack at it');
  assert.ok(h.hp < h.hpMax || !h.on, 'and the pack fires on it');
  const was = p.cprog;
  if (h.on) C.hurtHauler(h, 1e4, w.sentries.find(s => s.raid === h));
  w.update();
  assert.ok(!h.on && p.cprog === 0 && was > 0 && !p.cmet, 'it went down: the count starts over');
  w.dispose();
});
