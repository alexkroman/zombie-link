// World fuzz: runs worlds over many seeds, sizes and rig counts as fast as the CPU allows, with scripted "people" in them,
// checks the world's invariants after every step, and reports what the run covered.
//
// People: each launch takes the next loadout off a coverage deck, so across a sweep every build on both sides, every
// weapon, armor and gadget at every tier, every gun mod, every rig mod, every plating level and every mission (the
// board's bounties and each contract step) gets launched. In the field an autopilot plays: it aims at and fires on the
// nearest rig or sentry, walks to its mission's goal (the same one bots use), loots crates, and heads for an open pad
// once it has enough or has been out a while. On top of that, now and then, random messages (schema-valid, as the
// room's zod checks let through, including mid-run loadout changes and NaN sticks), and people leaving and joining.
//
// Invariants: finite positions inside the city and out of walls, hp and armor in range, a known kit, sane salvage and
// bag, unique item ids, finite bullets, sentries and events, no slow steps, bots that don't stand still for no reason.
// Each kind of break is reported once with the seed and time it was first seen.
//
// Coverage (everyone: bots and people): per build, gear piece and tier, mod and rig mod how often it was launched;
// per weapon shots, hits and kills; per mission launched and done. Anything never launched, never fired, never
// landing a hit, or a mission never done is listed at the end.
//
//   node tools/worldfuzz.js [--seeds 1-8] [--minutes 3] [--size 4000,8000] [--rigs 10,30] [--people 12] [--jobs 4] [--strict]
//
// --jobs: worlds run at once, one per process. Exits 1 if anything broke (with --strict, also on a coverage gap).
import { parseArgs } from 'node:util';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const { values: cli } = parseArgs({
  options: {
    seeds: { type: 'string', default: '1-8' }, minutes: { type: 'string', default: '3' }, size: { type: 'string', default: '4000,8000' },
    rigs: { type: 'string', default: '10,30' }, people: { type: 'string', default: '12' }, jobs: { type: 'string', default: String(os.cpus().length) },
    strict: { type: 'boolean', default: false }, child: { type: 'string' },
  },
  strict: false,
});

if (cli.child) await child(JSON.parse(cli.child));
else await parent();

// ---------- the sweep: worlds in parallel, issues and coverage merged ----------
async function parent() {
  const S = await import('../src/shared/sim.js');
  const [a, b = a] = cli.seeds.split('-').map(Number);
  const sizes = cli.size.split(',').map(Number), rigs = cli.rigs.split(',').map(Number);
  const cases = [];
  for (let s = a; s <= b; s++) cases.push({ seed: s, size: sizes[s % sizes.length], rigs: rigs[Math.floor(s / sizes.length) % rigs.length], people: +cli.people, minutes: +cli.minutes });
  const found = new Map(), cov = {}; let next = 0, bad = 0;
  const merge = (into, from) => { for (const k in from) { if (typeof from[k] === 'object') merge(into[k] ??= {}, from[k]); else into[k] = (into[k] || 0) + from[k]; } };
  const run = () => new Promise(done => {
    const c = cases[next++]; if (!c) return done();
    const p = fork(fileURLToPath(import.meta.url), ['--child', JSON.stringify(c)], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    p.on('message', m => {
      if (m.kind === 'issue') { const k = m.key; if (!found.has(k)) { found.set(k, m); console.log(`  ! [seed ${m.seed} t=${m.t}] ${m.msg}`); } else found.get(k).n = (found.get(k).n || 1) + 1; }
      if (m.kind === 'done') { merge(cov, m.cov); console.log(`seed ${c.seed} size ${c.size} rigs ${c.rigs}: ${m.steps} steps, ${m.lives} lives (${m.people} people's), ${m.ms.toFixed(2)} ms/step avg, ${m.max.toFixed(1)} max`); }
    });
    p.on('exit', code => { if (code) { bad++; console.log(`seed ${c.seed}: worker exited ${code}`); } run().then(done); });
  });
  await Promise.all(Array.from({ length: Math.min(+cli.jobs, cases.length) }, run));

  // coverage
  const n = (o, k) => (o && o[k]) || 0, gaps = [], warn = [];
  const line = (title, keys, show) => console.log(`\n${title}\n  ${keys.map(k => `${k} ${show(k)}`).join(', ')}`);
  const bySlot = sl => Object.keys(S.GEAR).filter(k => S.GEAR[k].slot === sl);
  line('builds launched (people / bots)', Object.keys(S.BUILDS), k => `${n(cov.buildP, k)}/${n(cov.buildB, k)}`);
  for (const k of Object.keys(S.BUILDS)) if (!n(cov.buildP, k) && !n(cov.buildB, k)) gaps.push(`build ${k} never launched`);
  for (const sl of S.SLOTS) {
    line(`${sl}s held in the field (lives; tiers 1/2/3 launched by people)`, bySlot(sl), k => `${n(cov.held, k)} (${[1, 2, 3].map(t => n(cov.tier, `${k}:${t}`)).join('/')})`);
    for (const k of bySlot(sl)) {
      if (!n(cov.held, k)) gaps.push(`${sl} ${k} never in the field`);
      if (!S.SIDEARMS.includes(k)) for (const t of [1, 2, 3]) if (!n(cov.tier, `${k}:${t}`)) gaps.push(`${sl} ${k} never launched at tier ${t}`);
    }
  }
  line('weapons: shots / hits / kills', bySlot('weapon'), k => `${n(cov.shots, k)}/${n(cov.hits, k)}/${n(cov.kills, k)}`);
  for (const k of bySlot('weapon')) {
    if (!n(cov.shots, k)) gaps.push(`weapon ${k} never fired`); else if (!n(cov.hits, k)) gaps.push(`weapon ${k} fired ${n(cov.shots, k)} times, never hit`);
    else if (!n(cov.kills, k)) warn.push(`weapon ${k} never downed anything`);
  }
  line('gun mods launched', S.MOD_IDS, k => n(cov.mod, k));
  for (const k of S.MOD_IDS) if (!n(cov.mod, k)) gaps.push(`gun mod ${k} never launched`);
  line('rig mods launched (people)', S.RIG_MOD_IDS, k => n(cov.rigmod, k));
  for (const k of S.RIG_MOD_IDS) if (!n(cov.rigmod, k)) gaps.push(`rig mod ${k} never launched`);
  line('plating launched (people)', [...Array(S.PLATING.length + 1).keys()], k => n(cov.plate, k));
  for (let k = 0; k <= S.PLATING.length; k++) if (!n(cov.plate, k)) gaps.push(`plating ${k} never launched`);
  line('missions: launched (people+bots) / done', S.JOB_IDS, k => `${n(cov.job, k)}/${n(cov.done, k)}`);
  for (const k of S.JOB_IDS) { if (!n(cov.job, k)) gaps.push(`mission ${k} never launched`); else if (!n(cov.done, k)) warn.push(`mission ${k} launched ${n(cov.job, k)} times, never done`); }
  line('outcomes', Object.keys(cov.outcome || {}), k => n(cov.outcome, k));

  console.log(`\n${cases.length} worlds, ${found.size} kinds of issue${bad ? `, ${bad} crashed` : ''}, ${gaps.length} coverage gaps, ${warn.length} warnings`);
  for (const m of found.values()) console.log(` ! ${m.msg} (seed ${m.seed}, x${m.n || 1})`);
  for (const gp of gaps) console.log(` - gap: ${gp}`);
  for (const w of warn) console.log(` ~ ${w}`);
  process.exit(found.size || bad || (cli.strict && gaps.length) ? 1 : 0);
}

// ---------- one world ----------
async function child({ seed, size, rigs, people, minutes }) {
  const G = await import('../src/server/world/index.js');
  const S = await import('../src/shared/sim.js');
  const Z = await import('../src/server/schema.js');
  await G.init();
  let rnd = seed * 2654435761 >>> 0;
  const r = () => ((rnd = Math.imul(rnd ^ (rnd >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32);
  const pick = a => a[Math.floor(r() * a.length)];
  const g = G.createWorld({ seed, size, bots: rigs + people });   // (people count toward the rigs bots keep up: rigs bots on top of them)
  g.start();
  const half = g.size / 2;
  const seen = new Set();
  const issue = (key, msg) => { if (seen.has(key)) return; seen.add(key); process.send({ kind: 'issue', key, msg, seed, t: g.time.toFixed(1) }); };
  const guard = (what, fn) => { try { return fn(); } catch (e) { issue(`throw:${what.split(' ').slice(0, 2).join(' ')}:${e.message}`, `${what} threw: ${e.stack.split('\n').slice(0, 4).join(' | ')}`); } };
  const send = (p, type, Schema, d) => { const ok = Schema.safeParse(d); if (ok.success) guard(`input ${type} ${JSON.stringify(d).slice(0, 80)}`, () => g.input(p, type, ok.data)); else issue(`schema:${type}`, `fuzz sent ${type} the schema refuses: ${JSON.stringify(d).slice(0, 120)}`); };

  // coverage counters (sent to the parent at the end)
  const cov = { buildP: {}, buildB: {}, held: {}, tier: {}, shots: {}, hits: {}, kills: {}, mod: {}, rigmod: {}, plate: {}, job: {}, done: {}, outcome: {} };
  const inc = (o, k, v = 1) => { o[k] = (o[k] || 0) + v; };

  // the deck: each list cycles on its own, from a different place in each world, so a sweep covers every combination's parts
  const RELICS = S.RELICS, MODS = S.MOD_IDS, RIGMODS = S.RIG_MOD_IDS;
  const ofSlot = sl => Object.keys(G.GEAR).filter(k => G.GEAR[k].slot === sl && !S.SIDEARMS.includes(k));
  const deck = {
    side: ['human', 'visitor'], build: Object.keys(G.BUILDS), weapon: ofSlot('weapon'), armor: [...ofSlot('armor'), ''], gadget: [...ofSlot('gadget'), ''],
    plate: [...Array(S.PLATING.length + 1).keys()], mods: MODS.map((m, i) => [m, MODS[(i + 3) % MODS.length]]).concat([[]]),
    rigmods: RIGMODS.map((m, i) => [m, RIGMODS[(i + 1) % RIGMODS.length], RIGMODS[(i + 5) % RIGMODS.length]]), carry: [true, true, false],
    have: [[], RELICS.slice(0, 8), RELICS],
  };
  const at = {}; for (const k in deck) at[k] = seed * 7 % deck[k].length;
  const deal = k => { const v = deck[k][at[k] % deck[k].length]; at[k]++; return v; };
  const tried = {};   // missions people have launched in this world: the least-tried one on offer goes next
  function loadout(p) {
    const side = deal('side'), build = deal('build'), carry = deal('carry');
    // each slot's tier moves on by one every pass through that slot's list, so every piece comes up at every tier
    const tierOf = sl => 1 + Math.floor(at[sl] / deck[sl].length) % 3;
    const tiers = carry ? { weapon: tierOf('weapon'), armor: tierOf('armor'), gadget: tierOf('gadget') } : null;
    const kit = carry ? { weapon: deal('weapon'), armor: deal('armor') || undefined, gadget: deal('gadget') || undefined, mods: deal('mods') } : null;
    send(p, 'side', Z.Side, { id: side });
    send(p, 'build', Z.Build, { id: build });
    send(p, 'have', Z.Have, { relics: deal('have') });
    send(p, 'plate', Z.Plate, { lvl: deal('plate') });
    send(p, 'bench', Z.Bench, { lvl: S.ENERGY_LEVELS.length - 1 });
    send(p, 'rigmods', Z.RigMods, { mods: deal('rigmods') });
    send(p, 'carry', Z.Carry, { kit, tiers });
    send(p, 'mods', Z.Mods, { mods: kit ? [] : deal('mods') });
    const offer = [...S.bountiesOn(g.deal + g.shift, side), ...S.CONTRACT_STEPS.filter(s => S.forSide(s, side))].map(b => b.id);
    const job = offer.sort((x, y) => (tried[x] || 0) - (tried[y] || 0) || r() - 0.5)[0];
    tried[job] = (tried[job] || 0) + 1;
    send(p, 'job', Z.Job, { id: job });
    p.fz = { plan: true };
  }

  const join = () => {
    const o = Z.JoinOptions.parse({ name: pick(['', 'Ana', 'WARDEN', 'x'.repeat(40), ' ', 'Raider']), crew: r() < 0.3 ? pick(['crew1', 'crew2']) : undefined });
    const j = [['name', { name: o.name ?? '' }]]; if (o.crew) j.push(['crew', { code: o.crew }]);
    const p = guard('addPlayer', () => g.addPlayer('Raider', false, j));
    if (p) loadout(p);
    return p;
  };
  let humans = [];
  for (let i = 0; i < people; i++) { const p = join(); if (p) humans.push(p); }

  // the autopilot: fire at what's near, walk to the mission's goal, loot, then a pad
  const LOS = (a, b) => !S.inWalls(g.phys, (a.x + b.x) / 2, (a.y + b.y) / 2, 0);   // (rough: the midpoint clear)
  function pilot(p, i) {
    const f = p.fz ||= {};
    let foe = null, fd = 400 * 400;
    g.near(p.x, p.y, 400, o => { if (o === p || o.state !== 'in' || (p.team && o.team === p.team)) return; const d = (o.x - p.x) ** 2 + (o.y - p.y) ** 2; if (d < fd && LOS(p, o)) { fd = d; foe = o; } });
    let goal = null, stand = false;
    const cg = guard('botGoal', () => g.contracts.botGoal(p));
    if (cg) { goal = cg; stand = cg.stand; }
    const out = g.time - (f.t0 ?? (f.t0 = g.time));
    if (!goal && (p.salvage >= 300 || p.relics.length || out > 150 || p.hp < 35 || (p.cargo && p.cargo.length))) {
      let best = null, bd = Infinity; for (const d of g.pads) if (d.open) { const dd = (d.x - p.x) ** 2 + (d.y - p.y) ** 2; if (dd < bd) { bd = dd; best = d; } }
      if (best) { goal = best; stand = bd < 20 * 20; }
    }
    if (!goal) {
      if (!f.crate || f.crate.open || i % 150 === 0) { let best = null, bd = Infinity; for (const c of g.crates) if (!c.open) { const dd = (c.x - p.x) ** 2 + (c.y - p.y) ** 2; if (dd < bd) { bd = dd; best = c; } } f.crate = best; }
      if (f.crate) { goal = f.crate; stand = Math.hypot(f.crate.x - p.x, f.crate.y - p.y) < 22; }
    }
    // unstick: barely moved in a second while walking somewhere -> a random heading for a second
    if (i % 30 === 0) { if (f.lx !== undefined && !stand && Math.hypot(p.x - f.lx, p.y - f.ly) < 15) f.wander = { a: r() * Math.PI * 2, until: g.time + 1 + r() }; f.lx = p.x; f.ly = p.y; }
    let dx = 0, dy = 0;
    if (f.wander && g.time < f.wander.until) { dx = Math.cos(f.wander.a); dy = Math.sin(f.wander.a); }
    else if (goal && !stand) { const l = Math.hypot(goal.x - p.x, goal.y - p.y) || 1; dx = (goal.x - p.x) / l; dy = (goal.y - p.y) / l; }
    const a = foe ? Math.atan2(foe.y - p.y, foe.x - p.x) : 0;
    guard('input move', () => g.input(p, 'input', { dx, dy, a, aiming: !!foe, f: !!foe, dash: !!foe && r() < 0.01 }));
    if (i % 15 === 0) {   // take what's at its feet when it's better, now and then
      const it = g.items.find(t => (t.k === 'g' || t.k === 'd') && Math.hypot(t.x - p.x, t.y - p.y) < 30);
      if (it && r() < 0.5) send(p, 'equip', Z.Equip, { id: it.id, slot: it.k === 'd' ? Math.floor(r() * S.MOD_SLOTS) : undefined });
    }
  }

  const HZ = Math.round(1000 / G.TICK), end = (60 + minutes * 60) * HZ;
  let steps = 0, total = 0, max = 0, lives = 0, peopleLives = 0;
  const last = {};
  for (let i = 0; i < end; i++) {
    for (const p of humans) {
      if (!g.players[p.id]) continue;
      if (p.state === 'in') {
        if (p.fz && p.fz.plan) {   // just launched: count what it took out
          p.fz.plan = false;
          inc(cov.buildP, p.build); for (const sl of S.SLOTS) if (p.kit[sl]) inc(cov.tier, `${p.kit[sl]}:${(p.tiers && p.tiers[sl]) || 1}`);
          for (const m of p.kit.mods || []) inc(cov.mod, m); for (const m of p.rigMods || []) inc(cov.rigmod, m); inc(cov.plate, p.plate || 0);
        }
        if (r() < 0.02) guard('input move', () => g.input(p, 'input', { dx: NaN, dy: Infinity, a: NaN, aiming: true, f: true }));   // (float32 lets these through)
        else pilot(p, i);
      } else if (!p.fz || !p.fz.plan) loadout(p);
      else if (r() < 0.05) guard('launch', () => g.input(p, 'launch', {}));
      const x = r();   // noise: what a buggy or hostile phone could send at any time (mid-run loadout changes included)
      if (x < 0.001) send(p, 'drop', Z.Drop, { mod: Math.floor(r() * S.MOD_SLOTS) });
      else if (x < 0.0015) send(p, 'equip', Z.Equip, { id: 1 + Math.floor(r() * 2000), slot: Math.floor(r() * S.MOD_SLOTS) });
      else if (x < 0.002) send(p, 'plate', Z.Plate, { lvl: Math.floor(r() * (S.PLATING.length + 1)) });
      else if (x < 0.0025) send(p, 'side', Z.Side, { id: pick(['human', 'visitor']) });
      else if (x < 0.003) send(p, 'rigmods', Z.RigMods, { mods: RIGMODS.filter(() => r() < 0.5).slice(0, 3) });
      else if (x < 0.0035) send(p, 'have', Z.Have, { relics: [...RELICS.filter(() => r() < 0.5), 'bogus'] });
      else if (x < 0.004) send(p, 'name', Z.Name, { name: pick(['', 'Kade', 'a'.repeat(40), '  hi  ']) });
      else if (x < 0.0045) send(p, 'crew', Z.Crew, { code: pick(['crew1', 'crew2', 'zzzz']) });
    }
    if (r() < 0.002 && humans.length) {   // someone leaves; someone new joins
      const p = pick(humans); guard('removePlayer', () => g.removePlayer(p)); humans = humans.filter(q => q !== p);
      const q = join(); if (q) humans.push(q);
    }
    if (i === Math.floor(end * 0.9) && seed % 2) guard('evacuate', () => g.evacuate(20));

    const t0 = performance.now();
    guard('update', () => g.update());
    const ms = performance.now() - t0; total += ms; steps++; if (ms > max) max = ms;
    if (ms > 250 && g.time > 30) issue('slow', `a step took ${ms.toFixed(0)} ms`);
    for (const l of g.takeLives()) {
      if (l.outcome === 'left') continue;
      lives++; if (!l.bot) peopleLives++;
      if (l.bot) inc(cov.buildB, l.build);
      for (const k of [l.weapon, l.armor, l.gadget]) if (k) inc(cov.held, k);
      inc(cov.shots, l.weapon, l.shots); inc(cov.hits, l.weapon, l.hits);
      if (l.bot) for (const m of (l.mods || '').split(/[+,]/).filter(Boolean)) inc(cov.mod, m);
      if (l.job) { inc(cov.job, l.job); if (l.jobDone) inc(cov.done, l.job); }
      inc(cov.outcome, `${l.bot ? 'bot' : 'person'} ${l.outcome}`);
    }
    g.takeCalls();
    for (const e of g.events) if (e[0] === 'x' && e[3]) { const k = g.players[e[3]]; if (k && k.kit) inc(cov.kills, k.kit.weapon); }

    // invariants
    for (const k in g.players) {
      const p = g.players[k];
      if (String(p.id) !== k) issue('idkey', `player keyed ${k} has id ${p.id}`);
      if (p.state !== 'in') continue;
      const who = p.bot ? 'bot' : 'person';
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { issue(`nan:${who}`, `${who} ${p.name} position not finite (${p.x}, ${p.y})`); continue; }
      if (Math.abs(p.x) > half + 1 || Math.abs(p.y) > half + 1) issue(`out:${who}`, `${who} ${p.name} outside the city at (${p.x | 0}, ${p.y | 0}), half ${half}`);
      if (S.inWalls(g.phys, p.x, p.y, -S.RAIDER_R + 2)) issue(`wall:${who}`, `${who} ${p.name} deep inside a wall at (${p.x | 0}, ${p.y | 0})`);
      if (!Number.isFinite(p.hp) || p.hp <= 0 || p.hp > 100.001) issue(`hp:${who}`, `${who} ${p.name} in the field with hp ${p.hp}`);
      const arMax = G.armorOf(p);
      if (!Number.isFinite(p.ar) || p.ar < -0.001 || p.ar > arMax + 0.01) issue(`ar:${who}`, `${who} ${p.name} armor ${p.ar} of ${arMax} (${p.kit.armor}, plate ${p.plate})`);
      for (const s of S.SLOTS) if (p.kit[s] && !G.GEAR[p.kit[s]]) issue(`kit:${s}`, `${who} ${p.name} has unknown ${s} ${p.kit[s]}`);
      if (!G.GEAR[p.kit.weapon]) issue('noweapon', `${who} ${p.name} has no weapon (${p.kit.weapon})`);
      for (const m of p.kit.mods || []) if (!MODS.includes(m)) issue('badmod', `${who} ${p.name} has unknown gun mod ${m}`);
      if ((p.kit.mods || []).length > S.MOD_SLOTS) issue('modslots', `${who} ${p.name} has ${p.kit.mods.length} gun mods`);
      if (!Number.isFinite(p.salvage) || p.salvage < 0) issue(`salv:${who}`, `${who} ${p.name} salvage ${p.salvage}`);
      if (!Number.isFinite(p.aim)) issue(`aim:${who}`, `${who} ${p.name} aim ${p.aim}`);
      if (Number.isFinite(p.salvage)) { const used = S.bagUsed(p.salvage, p.relics.length, (p.mats || []).length), cap = S.bagCap(p.rigMods); if (used > cap + 1) issue(`bag:${who}`, `${who} ${p.name} bag ${used} over cap ${cap}`); }
      if (i % 30 === 0) {   // stuck: a bot in the field that hasn't moved for 20 s (and isn't camping on purpose)
        const h = last[p.id];
        if (h && p.bot && p.act !== 'camp' && Math.hypot(p.x - h.x, p.y - h.y) < 4 && g.time - h.t > 20)
          issue(`stuck:${p.act}`, `bot ${p.name} (${p.style}) hasn't moved for 20 s at (${p.x | 0}, ${p.y | 0}), act ${p.act} job ${p.job && p.job.id} kills ${p.kills}, dx ${p.dx?.toFixed(2)},${p.dy?.toFixed(2)}, goal ${p.goal ? (p.goal.x | 0) + ',' + (p.goal.y | 0) : '-'}`);
        if (!h || p.act === 'camp' || Math.hypot(p.x - h.x, p.y - h.y) >= 4) last[p.id] = { x: p.x, y: p.y, t: g.time };   // (camping starts the clock over)
      }
    }
    const ids = new Set();
    for (const it of g.items) {
      if (ids.has(it.id)) issue('itemdup', `two items share id ${it.id}`); ids.add(it.id);
      if (!Number.isFinite(it.x) || !Number.isFinite(it.y)) issue('itemnan', `item ${it.k}:${it.v} at (${it.x}, ${it.y})`);
      else if (Math.abs(it.x) > half || Math.abs(it.y) > half) issue('itemout', `item ${it.k}:${it.v} outside the city at (${it.x | 0}, ${it.y | 0})`);
      if (it.k === 'g' && !G.GEAR[it.v]) issue('itemgear', `item of unknown gear ${it.v}`);
      if (it.k === 'd' && !MODS.includes(it.v)) issue('itemmod', `item of unknown mod ${it.v}`);
    }
    for (const b of g.bullets) if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.vx)) { issue('bulletnan', `bullet at (${b.x}, ${b.y}) v (${b.vx}, ${b.vy}) from ${b.own && b.own.name}`); break; }
    for (const q of g.sentries) if (q.state === 'in' && (!Number.isFinite(q.x) || !Number.isFinite(q.y) || !Number.isFinite(q.hp))) issue('sentrynan', `sentry ${q.kind} at (${q.x}, ${q.y}) hp ${q.hp}`);
    for (const e of g.events) for (let j = 1; j < e.length; j++) if (typeof e[j] === 'number' && !Number.isFinite(e[j])) { issue(`evnan:${e[0]}`, `event ${JSON.stringify(e)} has a non-finite number`); break; }
  }
  process.send({ kind: 'done', steps, lives, people: peopleLives, ms: total / steps, max, cov });
  g.dispose();
  process.exit(0);
}
