// The match rules, driven directly: shooting, loot, the gates, winning, late joiners.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import * as GMod from '../src/server/match/index.js';
import * as L from '../src/shared/lore.js';
import * as S from '../src/shared/sim.js';

await GMod.init();
const makeMatch = GMod.createMatch;
const G = { ...GMod, createMatch: (o = {}) => makeMatch({ withSeal: false, ...o }) };   // the rules, without the Seal's sentries (they have their own tests)
const g = G.createMatch();
const ok = (c, m) => test(m, () => assert.ok(c, m));   // checked now, reported in order
const a = g.addPlayer('A', false), b = g.addPlayer('B', false), c = g.addPlayer('C', false);
ok(g.phase === 'lobby' && a.state === 'spec', 'a new room starts with matchmaking');
for (const p of [a, b, c]) p.build = '';   // no build: the plain arm pistol, for the shooting tests
const park = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
const run = (s, f) => { for (let i = 0; i < 30 * s; i++) { f && f(); g.update(); } };
function fresh() { g.newMatch(); g.walls = []; g.crates = []; g.items = []; }
fresh();
ok([a, b, c].every(p => p.state === 'in' && p.kit.weapon === 'pistol' && p.ar === 0), 'a new match drops everyone in with a pistol');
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
for (const name of ['rook', 'THE STORM', 'the gates', 'A SENTRY']) {
  g.input(a, 'name', { name });
  ok(a.name === 'Raider', 'reserved name cannot impersonate a game actor');
}
g.input(a, 'name', { name: 'A' }); g.input(c, 'name', { name: 'C' });
fresh();
ok(b.killerId === 0, 'a new match clears the previous killer ID');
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
// going down
g.damageRaider(b, 999, c);
ok(b.state === 'dead' && b.killer === 'C' && b.place === 3, `going down places you by how many are still up (#${b.place})`);
// last one standing
const sv = a.salvage; g.damageRaider(c, 999, a); g.update();
ok(g.phase === 'live' && a.state === 'in' && a.salvage === sv + G.TUNE.LAST_BONUS && c.place === 2, 'a person left standing alone gets the bonus and plays on: they still have to get out');
g.pads.push({ x: 0, y: 0, open: true, at: 0 });
run(G.EXTRACT + G.TUNE.DONE_GRACE + 0.5, () => park(a, 0, 0));
ok(g.phase === 'over' && a.state === 'out' && a.place === 1 && a.banked >= sv + G.TUNE.LAST_BONUS && a.kills === 1, 'the last one standing wins by getting out');
// after the results comes matchmaking, then everyone drops in together with their build
run(G.BETWEEN + 0.5);
ok(g.phase === 'lobby' && [a, b, c].every(p => p.state === 'spec'), 'after the results, matchmaking: nobody is in the field');
g.input(a, 'build', { id: 'brawler' }); g.input(b, 'build', { id: 'scout' }); g.input(c, 'build', { id: 'nope' });
run(G.LOBBY + 0.5);
ok(g.phase === 'live' && a.state === 'in' && a.kit.weapon === 'scatter' && b.kit.weapon === 'smg' && b.ar === 0 && c.kit.weapon === 'pistol',
  'when the countdown ends everyone drops in with the build they picked');
const early = g.addPlayer('F', false);
ok(early.state === 'in' && g.phase === 'live', 'joining early in a match drops you straight in');
g.removePlayer(early);
run(G.JOIN_WINDOW + 1, () => { for (const p of [a, b, c]) { p.hp = 100; } });
const mid = g.addPlayer('D', false);
ok(mid.state === 'in' && g.phase === 'live', 'joining mid-match still drops you in');
g.removePlayer(mid);
run(G.LATE_JOIN - G.JOIN_WINDOW, () => { for (const p of [a, b, c]) { p.hp = 100; } });
const late = g.addPlayer('D', false);
ok(late.state === 'spec' && g.phase === 'live', 'joining near the end of a match means waiting for the next launch');
const bot = g.addPlayer('Y', true); g.deploy(bot); park(bot, 2000, 2000);
for (const p of [a, b, c]) g.damageRaider(p, 999, null);
run(6, () => park(bot, 0, 0));
ok(g.phase === 'over', 'with every human out, the match ends a few seconds later');
run(G.BETWEEN + G.LOBBY + 1); for (const p of [a, b, c, late]) g.damageRaider(p, 999, null);
const solo = g.addPlayer('E', false);
ok(g.phase === 'live' && solo.state === 'in', 'joining early in a match only bots are in drops you straight in');

// aim assist (always on): a shot aimed close to a drone bends onto it; it never fires for you
{
  const g2 = G.createMatch(), A = g2.addPlayer('A', false), B = g2.addPlayer('B', false);
  const setup = () => { g2.newMatch(); g2.walls = []; g2.crates = []; g2.items = []; };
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
  const g3 = G.createMatch(), A = g3.addPlayer('A', false), B = g3.addPlayer('B', false), C = g3.addPlayer('C', false);
  for (const p of [A, B, C]) p.build = '';
  g3.newMatch(); g3.walls = []; g3.items = [];
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const hold = () => { at(A, 0, 0); at(B, 600, 0); at(C, -600, 0); };
  const step = (s, f = hold) => { for (let i = 0; i < 30 * s; i++) { f(); g3.update(); } };
  g3.crates = [{ x: 0, y: 0, open: false, t: 0 }]; step(1.2);
  ok(A.salvage >= G.TUNE.CRATE_SALVAGE[0], `searching a crate gives salvage (A carries ${A.salvage})`);
  B.salvage = 120; g3.damageRaider(B, 999, C); const kept = g3.events.find(e => e[0] === 'k' && e[1] === B.id); g3.update();
  ok(B.salvage === 0 && g3.items.some(i => i.k === 's' && i.v === 70), 'a downed drone drops the salvage it carried');
  ok(kept && kept[2] === 50, 'but its safe pocket keeps one stack (50), sent to the phone for the stash');
  const s0 = C.salvage, drop = g3.items.find(i => i.k === 's'), dv = drop.v; step(0.2, () => { at(A, 0, 0); at(C, drop.x, drop.y); });
  ok(C.salvage === s0 + dv, 'walking over salvage picks it up');
  g3.pads.push({ x: 0, y: 0, open: true, at: 0 });
  step(0.5); ok(!g3.feed.some(f => /CALLED THE LIFT/.test(f.text)), 'walking across a pad doesn\'t call the lift');
  step(G.CALL_ARM); ok(g3.feed.some(f => /CALLED THE LIFT/.test(f.text)), 'standing on an open pad a moment calls the lift, and everyone is told');
  step(G.EXTRACT / 2); g3.damageRaider(A, 1, C); step(1);
  ok(A.state === 'in' && A.ext > G.EXTRACT / 2, 'a hit doesn\'t stop a called lift: hold the pad');
  const carried = A.salvage + (A.mats || []).reduce((s, m) => s + S.matPay(m, A.side), 0); step(G.EXTRACT / 2);
  ok(A.state === 'out' && A.banked === carried && g3.phase === 'live' && C.state === 'in', `still on the pad when the lift comes (${G.EXTRACT}s) gets you out with your salvage (and the match goes on for whoever's still in)`);
  ok(C.alone && C.salvage >= G.TUNE.LAST_BONUS, 'the last person left gets the bonus to carry');
  { const at2 = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y }); step(G.TUNE.GATES - g3.time + 0.5, () => at2(C, -600, 0)); }
  ok(g3.phase !== 'live' && C.state !== 'in' && C.place === 2 && C.banked === 0, `caught by the gates alone is still a loss: the carried salvage is gone, and no win (${g3.phase} ${C.state} place ${C.place} banked ${C.banked} t ${g3.time | 0})`);
}

// a seed replays a match: the same city, the same loot, the same bots' choices
{
  const play = () => { const m = G.createMatch({ seed: 7 }); m.syncBots(); m.newMatch(); for (let i = 0; i < 30 * 40; i++) m.update();
    const r = JSON.stringify([m.walls.length, m.walls[3], m.items.map(i => i.v), Object.values(m.players).map(p => [p.x | 0, p.y | 0, p.hp | 0])]); m.dispose(); return r; };
  ok(play() === play(), 'the same seed replays the same match');
}

// relics: found in the ruins, dropped by downed drones, banked on extraction; launching with a build is announced so the phone pays
{
  const g4 = G.createMatch({ seed: 3 }), A = g4.addPlayer('A', false), B = g4.addPlayer('B', false), C = g4.addPlayer('C', false);
  A.build = 'scout';
  g4.newMatch();
  const launched = g4.events.find(e => e[0] === 'l' && e[1] === A.id);
  ok(launched && launched[2] === 'scout' && A.kit.weapon === 'smg', 'launching with a build is announced to the phone, which pays for it from its salvage stash');
  g4.walls = []; g4.crates = []; g4.items = [];
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g4.update(); } };
  g4.items.push({ id: 9100, x: 0, y: 0, k: 'r', v: 'A PAPER CRANE' }); step(0.2, () => { at(A, 0, 0); at(B, 600, 0); at(C, -600, 0); });
  ok(A.relics.length === 1 && A.relics[0] === 'A PAPER CRANE' && !g4.items.length, 'walking over a relic picks it up');
  A.relics.unshift('A DOOR KEY');   // the first relic goes in the safe pocket
  g4.damageRaider(A, 999, B); const kept4 = g4.events.find(e => e[0] === 'k' && e[1] === A.id); g4.update();
  ok(kept4 && kept4[3][0] === 'A DOOR KEY' && kept4[2] === 0, 'the safe pocket keeps a relic first');
  ok(A.relics.length === 0 && g4.items.filter(i => i.k === 'r' && i.v === 'A PAPER CRANE').length === 1, 'a downed drone drops its relics, by name');
  const r = g4.items.find(i => i.k === 'r'); step(0.2, () => { at(B, r.x, r.y); at(C, -600, 0); });
  g4.pads.push({ x: B.x, y: B.y, open: true, at: 0 }); const bx = B.x, by = B.y;
  step(G.EXTRACT + G.CALL_ARM + 0.5, () => { at(B, bx, by); at(C, -600, 0); });
  ok(B.state === 'out' && B.bankedRelics === 1, 'extracting banks the relics you carry');
}
{ // vaults: the only relics; slow to crack, loud, and they hand out what you're missing; the archive's sets unlock things
  const g7 = G.createMatch({ seed: 8 }), A = g7.addPlayer('A', false, [['have', { relics: S.RELICS.slice(0, -1) }]]), B = g7.addPlayer('B', false);
  g7.syncBots(); g7.newMatch();
  const vaults = g7.crates.filter(c => c.vault);
  ok(vaults.length >= 3 && vaults.length <= 4, `each map has 3 or 4 vaults (${vaults.length})`);
  ok(Object.values(g7.players).every(p => p.relics.length === 0), 'nobody drops in carrying a relic');
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const others = Object.values(g7.players).filter(p => p !== A);
  const hold = () => others.forEach((p, i) => at(p, -1400 + i * 40, -1400));
  const crate = g7.crates.find(c => !c.vault && c !== vaults[0]);
  for (let i = 0; i < 30 * 1.2; i++) { at(A, crate.x, crate.y); hold(); g7.update(); }
  ok(crate.open && !g7.items.some(i => i.k === 'r'), 'an ordinary crate opens in about a second and holds no relic');
  const v = vaults[0]; let loud = false;
  for (let i = 0; i < 30 * 2; i++) { at(A, v.x, v.y); hold(); g7.update(); loud = loud || g7.feed.some(f => /CRACKING A VAULT/.test(f.text)); }
  ok(!v.open && loud, 'a vault takes longer, and everyone hears it being cracked');
  for (let i = 0; i < 30 * 2.5 && !v.open; i++) { at(A, v.x, v.y); hold(); g7.update(); }
  const r = g7.items.find(i => i.k === 'r');   // (it lands at the vault's foot: A may have picked it up already)
  if (r) for (let i = 0; i < 3; i++) { at(A, r.x, r.y); hold(); g7.update(); }
  ok(v.open && A.relics.length === 1 && S.RELICS.includes(A.relics[0]), `a cracked vault drops a relic, named when it's picked up (${A.relics[0]})`);
  // with all but one, the one still missing turns up far more often than chance
  let hits = 0; for (let i = 0; i < 200; i++) { A.relics = []; g7.items.push({ id: 9900 + i, x: A.x, y: A.y, k: 'r', v: '?' }); g7.update(); hits += A.relics[0] === S.RELICS.at(-1); }
  ok(hits > 100, `a vault relic is usually one you're missing (${hits}/200)`);
  ok(S.rewardsOf(S.RELICS.slice(0, 4)).has('scout') && !S.rewardsOf(S.RELICS.slice(0, 3)).size, 'a full set of four unlocks its reward');
  g7.input(A, 'have', { relics: S.ARCHIVE.find(a => a.reward === 'quick').relics });
  ok(A.perks.has('quick'), 'the VISITORS set gives QUICK HANDS');
  g7.input(A, 'plate', { lvl: 2 }); g7.deploy(A);
  ok(A.ar === S.PLATING[1].ar && G.armorOf(A) === S.PLATING[1].ar, `plating: the rig starts with armor (${A.ar})`);
  ok(S.wantedOn('2026-12-07') === S.wantedOn('2026-12-07') && S.RELICS.includes(S.wantedOn('2027-01-01')), 'each day has one wanted relic');
  g7.dispose();
}
{ // a kill pays a bounty at once, kept if the killer goes down; the score adds what you extract
  const g6 = G.createMatch({ seed: 6 }), A = g6.addPlayer('A', false), B = g6.addPlayer('B', false), C = g6.addPlayer('C', false); g6.newMatch();
  g6.damageRaider(B, 999, A);
  ok(A.bounty === S.KILL_BOUNTY && g6.events.some(e => e[0] === 'p' && e[1] === A.id), 'a kill pays its bounty at once');
  g6.damageRaider(A, 999, C);
  ok(A.bounty === S.KILL_BOUNTY, 'the bounty is kept when the killer goes down');
  ok(S.EXTRACT <= 15 && G.TUNE.PADS[0][1] <= 60, 'extraction: the first pad opens by 1:00, and a called lift comes within 15 seconds');
  g6.dispose();
}
{ // bounties: each side has its own pool; every match offers a fresh three of them, and doing yours pays at once
  ok(S.BOUNTIES.human.length >= 10 && S.BOUNTIES.visitor.length >= 10 && new Set(S.BOUNTY_IDS).size === S.BOUNTY_IDS.length, 'each side has a big pool of its own bounties');
  const offers = n => S.bountiesOn(n, 'human').map(b => b.id).join();
  ok(S.bountiesOn(7, 'human').length === S.OFFER && offers(7) === offers(7) && new Set([1, 2, 3, 4, 5, 6].map(offers)).size >= 5, 'each match offers its own three (the same draw everywhere)');
  ok(S.bountiesOn(7, 'visitor').every(b => S.BOUNTIES.visitor.includes(b)), "a side is only offered its own side's bounties");
  ok(S.KILL_BOUNTY >= 100, `a downed rig pays a big bounty (${S.KILL_BOUNTY})`);
  ok(Object.values(S.BOUNTIES).flat().every(b => b.why && b.name && b.desc && b.pay > 0) && S.BOUNTIES === L.BOUNTIES, 'every bounty comes from LORE.md with a reason the buyer wants it');
  const kinds = new Set(Object.values(S.BOUNTIES).flat().map(b => b.goal));
  const g8 = G.createMatch({ seed: 9 }), rig = (sd, n) => g8.addPlayer(n, false, [['side', { id: sd }]]);
  const A = rig('human', 'A'), B = rig('human', 'B'), C = rig('human', 'C'), V = rig('visitor', 'V');
  g8.newMatch();
  const give = (p, id) => { p.job = S.bountyById(id); p.jobDone = false; p.bounty = 0; };   // a bounty as if it were offered
  ok(A.job && S.bountiesOn(g8.deal + 1, 'human').includes(A.job) && V.job && S.bountiesOn(g8.deal + 1, 'visitor').includes(V.job), "everyone launches with one of this match's offers for their side");
  ok(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(sd => S.bountiesOn(G.createMatch({ seed: sd }).deal + 1, 'human').map(b => b.id).join())).size >= 6, "a new room's first match doesn't offer the same bounties as the last room's");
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
  const g9 = G.createMatch({ seed: 10 }), P = g9.addPlayer('P', false), Q = g9.addPlayer('Q', false), R = g9.addPlayer('R', false); g9.newMatch();
  give(P, 'scratch'); P.salvage = 150; P.log.taken = 5; g9.extract(P);
  ok(!P.jobDone && !P.bounty, 'a bounty not done pays nothing (NOT A SCRATCH, after a hit)');
  give(Q, 'truck'); Q.salvage = S.BAG * S.STACK; g9.extract(Q);
  ok(Q.jobDone, 'FULL TRUCK: getting out with a full bag pays');
  ok([1, 2, 3, 4, 5, 6].every(n => ['human', 'visitor'].every(sd => S.bountiesOn(n, sd).map(b => b.tier).join() === '0,1,2')), 'every match offers an easy, a medium and a hard bounty');
  ok(Object.values(S.BOUNTIES).flat().every(b => S.TIERS[b.tier].pay === b.pay), "a bounty's pay is its tier's");
  { const g7 = G.createMatch({ seed: 12 }); g7.addPlayer('H', false); g7.syncBots(); g7.newMatch();
    const bots = Object.values(g7.players).filter(p => p.bot && p.state === 'in');
    ok(bots.length && bots.every(b => b.job && S.bountiesOn(g7.deal + 1, b.side).includes(b.job) && b.st), "bots take one of the match's bounties too, and play for it");
    g7.dispose(); }
  ok(['kills', 'sentries', 'vaults', 'crates', 'banked', 'relics', 'full', 'clean', 'unhurt', 'fast', 'late', 'last'].every(k => kinds.has(k)), 'the pools use every kind of goal');
  g8.dispose(); g9.dispose();
}
{ // every person out, bots still fighting: the match ends, and the bots left standing leave together, tied
  const g5 = G.createMatch({ seed: 5 }); const h = g5.addPlayer('H', false); g5.syncBots(); g5.newMatch();
  for (let i = 0; i < 30 && g5.phase === 'live'; i++) g5.update();
  g5.damageRaider(h, 999, null);
  for (let i = 0; i < 30 * 6 && g5.phase === 'live'; i++) g5.update();
  const rest = Object.values(g5.players).filter(p => p !== h);
  const places = new Set(rest.filter(p => p.state === 'out').map(p => p.place));
  ok(g5.phase === 'over' && rest.every(p => p.state !== 'in') && places.size === 1 && !places.has(1),
    `with no person left the match ends and the bots still up leave tied (places ${[...places]})`);
  g5.dispose();
}
{ // bots don't get stuck: none stands still for 3 s unless it's searching a crate, on a pad, in a fight or camping
  const stuck = [];
  for (const seed of [4, 10, 12, 23]) {
    const m = G.createMatch({ seed }); m.syncBots(); m.newMatch();
    const seen = {};
    for (let i = 0; m.phase === 'live' && m.time < 300; i++) {
      m.update();
      if (i % 15) continue;   // every half second; stuck: within 20 of where it was, the whole of the last 3 s
      for (const b of Object.values(m.players)) {
        const h = (seen[b.id] ??= []); h.push({ x: b.x, y: b.y, act: b.act }); if (h.length > 7) h.shift();
        const onPad = m.pads.some(d => Math.hypot(d.x - b.x, d.y - b.y) < G.PAD_R), busy = h.some(s => ['search', 'fight', 'camp'].includes(s.act));
        if (b.state === 'in' && h.length === 7 && !onPad && !busy && h.every(s => Math.hypot(s.x - b.x, s.y - b.y) < 20)) stuck.push(`seed ${seed} ${b.name} @${m.time | 0}s ${b.act}`);
      }
    }
    m.dispose();
  }
  ok(stuck.length === 0, `no bot stands still for 3 s with nothing to do (${stuck.slice(0, 3).join(', ') || 'none'})`);
}

{ // the guns with tricks: ricochets come off walls, nails go through a rig, frag shells blast an area (never the shooter)
  const g8 = G.createMatch({ seed: 9 }), A = g8.addPlayer('A', false), B = g8.addPlayer('B', false), C = g8.addPlayer('C', false), D = g8.addPlayer('D', false);
  g8.newMatch();
  const wall = { x: 100, y: -200, w: 40, h: 400, k: 'w' };   // (a ricochet gun reaches 380: out 100, back 220)
  g8.walls = [wall]; g8.crates = []; g8.items = [];
 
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

{ // the gates: every pad opens before they close; when they close every pad shuts and anyone still in the city goes down
  const g9 = G.createMatch({ seed: 3 }), A = g9.addPlayer('A', false), B = g9.addPlayer('B', false);
  g9.newMatch(); g9.crates = []; g9.items = [];
  const hold = () => { for (const [p, x] of [[A, -300], [B, 300]]) Object.assign(p, { x, y: 0, dx: 0, dy: 0, lx: x, ly: 0 }); };
  for (let i = 0; i < 30 * (G.PADS[G.PADS.length - 1][1] + 1); i++) { hold(); A.hp = B.hp = 100; g9.update(); }
  ok(g9.pads.length === G.PADS.length && g9.pads.every(d => d.open), 'every pad is open before the gates close');
  ok(g9.gates > 0 && g9.gates <= G.GATES - G.PADS[G.PADS.length - 1][1], `the gates count down (${g9.gates | 0} s left)`);
  for (let i = 0; g9.phase === 'live' && i < 30 * G.GATES; i++) { hold(); A.hp = B.hp = 100; g9.update(); }
  ok(A.state === 'dead' && B.state === 'dead' && A.killer === 'THE GATES' && A.place === B.place, 'when the gates close everyone still in the city goes down, tied');
  ok(g9.pads.every(d => !d.open) && g9.phase === 'over', 'and every pad shuts');
  g9.dispose();
}

{ // the play log: each match's end says how much of its loot was found
  const m = G.createMatch({ seed: 5 }); m.syncBots(); m.newMatch();
  while (m.phase === 'live' && m.time < 400) m.update();
  const [r] = m.takeMatches();
  ok(r && r.crates > 0 && r.opened > 0 && r.opened <= r.crates && r.byPeople === 0 && m.takeMatches().length === 0,
    `a match's end records the crates opened (${r && r.opened} of ${r && r.crates}, gear left ${r && r.gearLeft})`);
  m.dispose();
}

{ // reach: you search, scoop up and equip things a step away, but never through a wall
  const g = G.createMatch(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  for (const p of [A, B]) p.build = '';
  g.newMatch(); g.walls = []; g.items = [];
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
  const g = G.createMatch(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  A.build = 'brawler'; B.build = '';
  g.newMatch(); g.walls = []; g.items = []; g.crates = [];
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  A.kit.weapon = 'rail'; A.kit.gadget = 'stim'; A.kit.armor = ''; g.pads.push({ x: 0, y: 0, open: true, at: 0 });
  const seen = []; step(G.EXTRACT + G.CALL_ARM + 0.5, () => { seen.push(...g.events); at(A, 0, 0); at(B, 900, 900); }); seen.push(...g.events);
  const ev = seen.find(e => e[0] === 'e' && e[1] === A.id);
  ok(A.state === 'out' && A.carry && A.carry.weapon === 'rail' && A.carry.gadget === 'stim' && A.carry.armor === undefined && ev && ev[4] && ev[4].weapon === 'rail',
    'extracting keeps the gear you got out with (and tells the phone)');
  g.newMatch();
  const l = g.events.find(e => e[0] === 'l' && e[1] === A.id);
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
  const g = G.createMatch(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  g.input(A, 'side', { id: 'visitor' }); A.build = 'scout'; B.build = '';
  g.newMatch(); g.walls = []; g.items = []; g.crates = [];
  ok(A.build === 'drifter' && A.kit.weapon === 'swarm' && A.kit.armor === '', 'a Visitor who picks a human build launches with its Visitor twin');
  ok(B.kit.weapon === 'pistol', 'a human with no build has the arm pistol');
  A.build = ''; g.newMatch(); g.walls = []; g.items = []; g.crates = [];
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
  ok(A.ar === 55, `and fills back to max armor (ar ${A.ar})`);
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
  const g = G.createMatch();
  for (const n of ['Kade', 'Juno', 'Ixil', 'Thessa', 'Hesh']) { const p = g.addPlayer(n, true); ok(p.side === L.LORE_SIDES[n], `${n} flies for ${p.side}s`); }
  g.dispose();
}

{ // the Seal's sentries: patrol, come to what they hear, shoot any rig, drop salvage when downed
  const g = makeMatch({ seed: 5 }), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  g.newMatch();
  ok(g.sentries.length >= 3 && g.sentries.every(t => t.state === 'in'), `the city has the Seal's sentries (${g.sentries.length})`);
  { const vs = g.crates.filter(c => c.vault); ok(vs.every(v => g.sentries.some(t => t.post === v && Math.hypot(t.x - v.x, t.y - v.y) < 120)), 'every vault has a sentry on guard beside it'); }
  ok(g.sentries.every(t => t.post && !t.post.open), 'the rest guard crates');
  g.walls = []; g.crates = []; g.items = [];
  const [t] = g.sentries; g.sentries = [t];   // one, to watch
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  Object.assign(t, { x: 0, y: 0, lx: 0, ly: 0, home: { x: 0, y: 0 } }); t.col.setTranslation({ x: 0, y: 0 });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  A.hp = 100; A.ar = 0;
  step(3, () => { at(A, 180, 0); at(B, -1500, -1500); });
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
    const g = makeMatch({ seed }); g.syncBots(); g.newMatch();
    for (const p of Object.values(g.players)) for (const t of g.sentries) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < G.TUNE.SEAL.sight) near.push(`seed ${seed} ${p.name} ${d | 0}`); }
    g.dispose();
  }
  ok(!near.length, `no rig starts within a sentry's sight (${near.join(', ') || 'none'})`);
}
{ // a called lift is loud: a sentry a long way off comes to see
  const g = makeMatch({ seed: 9 }), A = g.addPlayer('A', false);
  g.newMatch(); g.walls = []; g.crates = []; g.items = [];
  const [t] = g.sentries; g.sentries = [t];
  Object.assign(t, { x: 850, y: 0, lx: 850, ly: 0, home: { x: 850, y: 0 }, tgt: null, alert: null }); t.col.setTranslation({ x: 850, y: 0 });
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  g.pads.push({ x: 0, y: 0, open: true, at: 0 });
  for (let i = 0; i < 45; i++) { at(A, 0, 0); g.update(); }
  ok(t.alert && Math.hypot(t.alert.x, t.alert.y) < 30 && t.x < 850, `the Seal hears a called lift from far off, and comes (sentry at ${t.x | 0})`);
  g.dispose();
}
{ // the bag: slots of 50 salvage or one relic. Full is full
  const g = G.createMatch(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  g.newMatch(); g.walls = []; g.crates = []; g.items = [];
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  A.salvage = (S.BAG - 1) * S.STACK - 20; A.relics = ['A DOOR KEY'];
  g.items = [{ id: 9500, x: 0, y: 0, k: 's', v: 60 }, { id: 9501, x: 0, y: 10, k: 'r', v: 'A BUS PASS' }];
  step(0.3, () => { at(A, 0, 5); at(B, 900, 900); });
  ok(A.salvage === (S.BAG - 1) * S.STACK, `salvage fills the bag and no more (${A.salvage}: a relic and the rest salvage)`);
  ok(g.items.some(i => i.k === 's' && i.v === 40) && g.items.some(i => i.k === 'r') && A.relics.length === 1, 'what doesn\'t fit stays on the ground (and a relic needs a free slot)');
  g.dispose();
}

// a phone that has dropped (server.js onDrop) isn't deployed into a new match: no rig without a phone
{
  const m = G.createMatch({ seed: 9 }), A = m.addPlayer('A', false), B = m.addPlayer('B', false);
  m.syncBots(); B.dropped = true; m.newMatch();
  ok(A.state === 'in' && B.state !== 'in', 'a dropped phone sits out the next match');
  B.dropped = false; m.startLobby(); m.newMatch();
  ok(B.state === 'in', 'and is deployed again once it is back');
}

// magazines and flinch
{
  const gm = G.createMatch({ seed: 5 }), x = gm.addPlayer('X', false), y = gm.addPlayer('Y', false);
  for (const p of [x, y]) p.build = '';
  gm.newMatch(); gm.walls = []; gm.crates = []; gm.items = [];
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
  phys.world.free();
  gm.dispose();
}

// dash: burst of speed in move (or facing) direction, locked during burst, cooldown, wall collision, reset on deploy
{
  const gd = G.createMatch({ seed: 11 }), p = gd.addPlayer('P', false), q = gd.addPlayer('Q', false);
  for (const r of [p, q]) r.build = '';
  gd.newMatch(); gd.walls = []; gd.crates = []; gd.items = [];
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
  gd.newMatch(); gd.walls = [{ x: 30, y: -100, w: 20, h: 200, k: 'w' }]; gd.crates = []; gd.items = [];
  place(p, 0, 0); place(q, 900, 900);
  ok(p.dashCd === 0 && p.dashN === 0, 'new match resets dash state and cooldown');
  gd.input(p, 'input', { dx: 1, dy: 0, a: 0, aiming: false, f: false, dash: true });
  for (let i = 0; i < S.DASH.steps; i++) { gd.update(); gd.input(p, 'input', { dx: 1, dy: 0, a: 0, aiming: false, f: false, dash: false }); }
  ok(p.x < 30 - S.RAIDER_R + 1, `a wall stops a dash cleanly (x=${p.x.toFixed(1)})`);
  gd.dispose();
}

// pacing: calm math + progress-triggered calm breaks, concurrent-attacker budget, L4D phase machine, Seal surge, final-30s crescendo
{
  const maxStyleCalm = Math.max(...Object.values(G.TUNE.STYLES).map(st => G.TUNE.BOT_CALM[1] * st.calm));
  ok(maxStyleCalm < G.GATES, `no bot style has a calm timer past the gates (${maxStyleCalm}s < ${G.GATES}s)`);

  // progress-triggered calm breaks: equipping gear and opening crates pull calm forward, while pacifist bounties stay calm
  const gp = G.createMatch({ seed: 17 });
  const b1 = gp.addPlayer('B1', true), b2 = gp.addPlayer('B2', true);
  gp.newMatch(); gp.walls = []; gp.crates = []; gp.items = [];
  b1.style = 'looter'; b1.st = { ...G.TUNE.STYLES.looter }; b1.calm = b1.calm0 = 110; b1.calmAt = null; b1.calmProg = false;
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

  // concurrent-attacker budget: at most pace.budget bots lock onto a target; shooting a non-slotted bot gives it priority
  const gb = G.createMatch({ seed: 19 });
  const target = gb.addPlayer('T', false);
  const bots = [1, 2, 3, 4].map(i => gb.addPlayer(`Bot${i}`, true));
  gb.newMatch(); gb.walls = []; gb.crates = []; gb.items = [];
  for (const b of bots) { b.calm = 0; b.calmAt = 0; b.st = { ...G.TUNE.STYLES.hunter }; b.kit.weapon = 'pistol'; b.hp = 100; b.ar = 0; }
  target.hp = 100; target.ar = 0; target.build = '';
  const ring = () => {
    at(target, 0, 0); target.hp = 100; target.ar = 0;
    bots.forEach((b, i) => { const a = i * Math.PI / 2; at(b, Math.cos(a) * 230, Math.sin(a) * 230); b.hp = 100; b.ar = 0; });
  };
  for (let i = 0; i < 30; i++) { ring(); gb.update(); }
  const countTargeting = () => bots.filter(b => b.foe === target || b.tgt === target).length;
  ok(countTargeting() <= gb.pace.budget && countTargeting() > 0, `concurrent attackers stay within budget (${countTargeting()} <= ${gb.pace.budget} in ${gb.pace.phase})`);
  const bystander = bots.find(b => b.foe !== target && b.tgt !== target);
  if (bystander) {
    gb.damageRaider(bystander, 10, target);
    ring(); gb.update();
    ok((bystander.foe === target || bystander.tgt === target) && countTargeting() <= gb.pace.budget,
      `a bot you shoot retaliates while total attackers stay capped (${countTargeting()} <= ${gb.pace.budget})`);
  }
  gb.dispose();

  // lightweight phase machine: buildup -> peak -> sustain -> relax -> buildup, plus intensity curve in match log
  const gd = G.createMatch({ seed: 23 });
  const h = gd.addPlayer('H', false), f = gd.addPlayer('F', false);
  gd.newMatch(); gd.walls = []; gd.crates = []; gd.items = [];
  const seenPhases = new Set([gd.pace.phase]);
  const park2 = () => { at(h, -400, 0); at(f, 400, 0); h.hp = 100; f.hp = 100; };
  // spike intensity to trigger buildup -> peak -> sustain -> relax
  gd.damageRaider(h, 80, f); h.hp = 100;
  for (let i = 0; i < 30 * 35; i++) {
    park2();
    if (gd.pace.phase === 'peak' || (gd.pace.phase === 'sustain' && i < 30 * 10)) h.stress = 70;
    gd.update();
    seenPhases.add(gd.pace.phase);
    if (seenPhases.has('relax') && gd.pace.phase === 'buildup') break;
  }
  ok(['buildup', 'peak', 'sustain', 'relax'].every(ph => seenPhases.has(ph)) && gd.pace.phase === 'buildup',
    `phase machine cycles buildup -> peak -> sustain -> relax -> buildup (saw ${[...seenPhases].join(' -> ')})`);
  gd.endMatch(h);
  const [mRec] = gd.takeMatches();
  ok(Array.isArray(mRec.curve) && mRec.curve.length >= 12 && mRec.peaks >= 1, `match log records intensity curve (${mRec.curve.length} bins, ${mRec.peaks} waves)`);
  gd.dispose();

  // final-minute Seal surge (60s left) and scheduled final-30s crescendo (30s left)
  const gf = makeMatch({ seed: 29 });
  const H = gf.addPlayer('H', false), L = gf.addPlayer('L', true);
  gf.newMatch(); gf.walls = []; gf.crates = []; gf.items = [];
  L.style = 'looter'; L.st = { ...G.TUNE.STYLES.looter }; L.calm = 175; L.calmAt = null;
  const s0 = gf.sentries.length;
  gf.time = G.GATES - G.TUNE.SEAL_SURGE.at + 0.1;
  at(H, 0, 0); at(L, 800, 800); H.hp = L.hp = 100;
  gf.update();
  const surgedNear = gf.sentries.slice(s0).some(t => Math.hypot(t.x - H.x, t.y - H.y) < G.TUNE.SEAL.sight);
  ok(gf.pace.surge && gf.sentries.length === s0 + G.TUNE.SEAL_SURGE.extra && !surgedNear && gf.feed.some(x => /SURGING/.test(x.text)),
    `final-minute Seal surge reinforces safely (${s0} -> ${gf.sentries.length} sentries)`);
  gf.time = G.GATES - G.TUNE.CRESCENDO.at + 0.1;
  at(H, 0, 0); at(L, 800, 800); H.hp = L.hp = 100;
  gf.update();
  ok(gf.pace.crescendo && gf.pace.phase === 'crescendo' && gf.pace.budget === G.TUNE.PACE.budget.crescendo && L.calmAt !== null && L.calmBy === 'crescendo',
    `final-30s crescendo locks phase, opens budget (${gf.pace.budget}), and breaks remaining calm (${L.calmBy})`);
  gf.dispose();
}

// crits, the armor crack and falloff (Destiny's duel feel): a shot through a rig's core hits for CRIT.mult; a hit says
// how much it did and whether it broke armor; each archetype falls off to its own floor past its range
{
  const gm = G.createMatch({ seed: 6 }), x = gm.addPlayer('X', false), y = gm.addPlayer('Y', false);
  for (const p of [x, y]) p.build = '';
  gm.newMatch(); gm.walls = []; gm.crates = []; gm.items = [];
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
  const gw = makeMatch({ seed: 11 }), A = gw.addPlayer('A', false), B = gw.addPlayer('B', false);
  gw.newMatch();
  const wardens = gw.sentries.filter(t => t.elite);
  ok(wardens.length === 1 && S.WARDEN_NAMES.includes(wardens[0].name) && gw.warden === wardens[0] && wardens[0].hp === G.TUNE.WARDEN.hp,
    `each sector spawns one named Warden elite (${wardens[0] && wardens[0].name}, ${wardens[0] && wardens[0].hp} hp)`);
  ok(wardens[0].post && wardens[0].post.vault, 'the Warden guards a vault');
  ok(S.BOSS_GEAR.length === 3 && S.BOSS_GEAR.every(k => !G.LOOT.includes(k) && G.GEAR[k].make === 'seal'), 'boss-only Seal gear never spawns in ordinary crates');
  for (const nm of ['WARDEN', 'THE WARDEN', 'WARDEN-04']) { gw.input(A, 'name', { name: nm }); ok(A.name === 'Raider', `reserved Warden name blocked (${nm})`); }
  gw.input(A, 'name', { name: 'A' });
  gw.walls = []; gw.crates = []; gw.items = [];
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
  ok(w.state === 'dead' && gw.warden === null, 'a downed Warden never respawns in the same window');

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

  // 3. In-match fitting, slot swapping, duplicate rejection, weapon swap preservation, vault drops, and death spill
  const gm = G.createMatch({ seed: 31 }), A = gm.addPlayer('A', false), B = gm.addPlayer('B', false);
  for (const p of [A, B]) p.build = '';
  gm.newMatch(); gm.walls = []; gm.crates = []; gm.items = [];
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
  ok(L.DOCUMENTS.length === 19 && L.DOCUMENTS.every(d => d.id && (d.minRelics ? d.set === null : setNames.has(d.set)) && ['human', 'visitor', 'seal'].includes(d.side) && d.title && d.body.length > 0),
    `all 19 long documents map to valid archive sets or milestones (${L.DOCUMENTS.length})`);
  ok(S.ARCHIVE.every(a => L.docsForSet(a.name).length >= 2), 'every relic set unlocks at least two long archive documents');
  ok(L.DOCUMENTS.every(d => loreMd.includes(`**${d.title}**`) && d.body.every(p => loreMd.includes(p))),
    'every archive document title and paragraph matches LORE.md verbatim');
  const doneOne = S.setsDone(S.ARCHIVE[0].relics);
  ok(doneOne.length === 1 && L.docsForSet(doneOne[0].name).length === 2 && S.setsDone(S.ARCHIVE[0].relics.slice(0, 3)).length === 0,
    'completing all four relics in a set unlocks its archive documents');

  // every reactive log matches LORE.md verbatim, starts with LOG:, fits on a phone screen, and uses only pixel-font glyphs
  const allowedGlyph = /^[A-Z0-9/.,!?:+\-'#() ]+$/;
  const allReactive = Object.values(L.REACTIVE_LOGS).flatMap(b => [...(b.human || []), ...(b.visitor || []), ...(b.either || [])]);
  ok(allReactive.length >= 90 && allReactive.every(l => l.startsWith('LOG: ') && l.length <= 80 && allowedGlyph.test(l)),
    `all reactive operator logs fit the pixel font and phone line width (${allReactive.length} lines)`);
  ok(allReactive.every(l => loreMd.includes(l)), 'every reactive operator log matches LORE.md verbatim');

  // endLife emits a compact 'L' summary event for people (never bots) with the fields reactive logs key on
  const gl = makeMatch({ seed: 13 }), H = gl.addPlayer('H', false), K = gl.addPlayer('Kade', true), V = gl.addPlayer('V', false, [['side', { id: 'visitor' }]]);
  gl.newMatch(); gl.walls = []; gl.crates = []; gl.items = []; gl.events.length = 0;
  const sentry = gl.sentries[0];
  gl.damageRaider(H, 999, sentry);
  const sEv = gl.events.find(e => e[0] === 'L' && e[1] === H.id);
  ok(sEv && sEv[2].outcome === 'down' && sEv[2].by === 'seal' && sEv[2].side === 'human',
    'downed by a Seal sentry emits an endLife summary keyed to seal');
  ok(!gl.events.some(e => e[0] === 'L' && e[1] === K.id), 'bots never emit per-player endLife summary events');

  // downed by a named lore rig + safe pocket relic + mid-reload
  gl.newMatch(); gl.walls = []; gl.crates = []; gl.items = []; gl.events.length = 0;
  H.relics = ['A FAMILY PHOTO']; H.reloadT = 0.5;
  gl.damageRaider(H, 999, K);
  const kEv = gl.events.find(e => e[0] === 'L' && e[1] === H.id);
  ok(kEv && kEv[2].foe === 'Kade' && kEv[2].pocket === 'relic' && kEv[2].reloading === true,
    'endLife summary captures named foe, safe-pocket relic, and mid-reload state');
  const kTrigs = L.reactiveTriggers(kEv[2], 'human');
  ok(kTrigs[0] === 'by_kade' && kTrigs.includes('pocket_relic') && kTrigs.includes('reloading'),
    `reactiveTriggers orders named rig ahead of secondary triggers (${kTrigs.slice(0, 4).join(', ')})`);

  // extracted unhurt & clean with a relic
  gl.newMatch(); gl.walls = []; gl.crates = []; gl.items = []; gl.events.length = 0;
  V.salvage = 150; V.relics = ['A WATCH LOG'];
  gl.extract(V);
  const eEv = gl.events.find(e => e[0] === 'L' && e[1] === V.id);
  ok(eEv && (eEv[2].outcome === 'out' || eEv[2].outcome === 'won') && eEv[2].taken === 0 && eEv[2].relics === 1,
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
  const pSwitch = L.pickLog(0, 'visitor', { outcome: 'out', side: 'human', salvage: 50, taken: 30, kills: 1, gates: 90, low: 70 });
  ok(pSwitch.reactive && pSwitch.trigger === 'switched' && L.REACTIVE_LOGS.switched.visitor.includes(pSwitch.text),
    'switching buyers between launches triggers a buyer-switch reactive log');
  gl.dispose();
}

// precision inner-cone crits and hit event flags (armor, armor break, crit, kill)
{
  const gm = G.createMatch({ seed: 7 }), A = gm.addPlayer('A', false), B = gm.addPlayer('B', false);
  for (const p of [A, B]) p.build = '';
  gm.newMatch(); gm.walls = []; gm.crates = []; gm.items = [];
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
  ok(S.craftCost('rail').cores === 6 && S.upgradeCost(1).cores === 5 && S.upgradeCost(2).cores === 14 && !S.upgradeCost(3), 'workshop craft and upgrade costs scale steeply by tier');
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
  const g = G.createMatch({ seed: 11, withSeal: true });
  const A = g.addPlayer('A', false, [
    ['build', { id: 'brawler' }],
    ['bench', { lvl: 5 }],
    ['rigmods', { mods: ['heavy_plate', 'siphon', 'deep_pocket'] }],
    ['carry', { kit: { weapon: 'rifle', armor: 'vest' }, tiers: { weapon: 3, armor: 2 } }],
  ]);
  const B = g.addPlayer('B', false);
  g.newMatch(); g.walls = []; g.crates = []; g.items = [];
  ok(A.kit.weapon === 'rifle' && A.tiers.weapon === 3 && A.kit.armor === 'vest' && A.tiers.armor === 2, 'custom stash loadout carries gear and tiers into the match');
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

test('starting callsigns: none is reserved, all fit, and a reroll never repeats the current one', async () => {
  const { BOT_NAMES } = await import('../src/server/match/tuning.js');
  const reserved = new Set(['THE STORM', 'THE GATES', 'A SENTRY', 'WARDEN', 'THE WARDEN', 'RAIDER', ...S.WARDEN_NAMES, ...BOT_NAMES].map(n => n.toUpperCase()));
  assert.equal(new Set(S.PILOT_NAMES.map(n => n.toUpperCase())).size, S.PILOT_NAMES.length, 'no duplicates');
  for (const n of S.PILOT_NAMES) {
    assert.ok(n.length <= 12, `${n} fits the 12-character limit`);
    assert.ok(!reserved.has(n.toUpperCase()), `${n} is not a reserved/bot name`);
  }
  for (const n of S.PILOT_NAMES) for (let i = 0; i < 5; i++) assert.notEqual(S.randomPilotName(n).toUpperCase(), n.toUpperCase());
});
