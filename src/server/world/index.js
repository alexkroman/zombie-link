// Braking Light game rules: one open world, always running. People launch into it from the launch screen (build
// and bounty picked there), loot, fight, and leave by riding a lift out (or go down). There are no rounds: the city
// keeps going, bots come and go to keep it busy, crates fill up again, and the lift pads move about.
// The Colyseus room (src/server/room.js) runs one of these; the tests and tools drive update() directly.
import * as S from '../../shared/sim.js';
import { LORE_SIDES } from '../../shared/lore.js';
import { T, CALL_ARM, SEARCH_TIME, SEARCH_R, PICKUP_R, GRAB, asBot, COLORS, BOT_NAMES, NAV } from './tuning.js';
import {
  STARTER, starterOf, sidearm, keepable, keepableTiers, LOOT, PAID,
  weaponOf, armorOf, moveStatsOf, better, betterMod,
  bagRoom, bagFull, noRoomFor, shuffleBag, makeGrid, bagCapOf, bagUsed,
} from './helpers.js';
import { init, getRecast, generateCityWalls, navGeometry } from './city.js';
import { botProfile } from './ladder.js';
import { makeCrowd } from './crowd.js';
import { plan, roles, goalOf } from './squad.js';
import { makeDirector } from './director.js';
import { makeNavAreas, filterFor } from './navareas.js';
import { makeContracts, CT } from './contracts.js';

const { TICK, STEP: DT, EXTRACT, PAD_R, STACK, POCKET, SPEED, RAIDER_R, SLOTS, GEAR, BUILDS, RELICS, PERKS, seeded } = S;
const {
  BOT_LEAD, BOT_ACQUIRE, BOT_SPREAD, BOT_CALM, CALM, HUNT, CALM_BREAK, VS_HUMAN, CRATE_SALVAGE, DMG, SEAL_DMG,
  SEAL, WARDEN, GEAR_CHANCE, MAT_CHANCE, MOD_CHANCE, VAULT_SHARE, VAULT_TIME, VAULT_SALVAGE, VAULT_BIAS, BOT_GREED,
  CRATE_AREA, STYLES, COVER_AT, PADS, DODGE, SQUAD, VIEW, DIRECTOR, AVOID, MEMORY, UTILITY,
} = T;

const HZ = Math.round(1 / DT);   // steps a second

// a pool of ids (players 1-59999, sentries 60000-65535): the phones key drones by id, so ids are reused only once freed
function idPool(lo, hi) {
  let next = lo; const free = [];
  return { take: () => (free.length ? free.pop() : next <= hi ? next++ : 0), give: id => { if (id) free.push(id); } };
}

// buildNav: (pos, idx, NAV) => Promise<Uint8Array>, the navigation mesh built off this thread (nav-worker.js); without it, here
// withSeal: false, a city with no sentries (the rules tests); size: the city's side; bots: how many rigs bots keep in it
function createWorld({ onWalls = () => {}, seed = (Math.random() * 2 ** 32) >>> 0, withSeal = true, buildNav = null, size = T.SIZE, bots = T.RIGS } = {}) {
  const random = seeded(seed);
  const deal = Math.imul(seed, 0x85ebca6b) >>> 16;   // where this world starts in the bounty draw: worlds differ
  const lootBag = shuffleBag(LOOT, 2, random), modBag = shuffleBag(S.MOD_IDS, 2, random);   // every piece turns up before any repeats
  const half = size / 2;
  let nextItem = 1;
  const ver = { items: 0, crates: 0, pads: 0, feed: 0 };   // dirty counters so schema.js mirror() skips unchanged collections
  let players = {}, bullets = [], items = [], crates = [], walls = [], pads = [], sentries = [];
  let noise = [];   // recent gunshots and other loud things ({x, y, t, who, loud}): bots and sentries hear them
  let lives = [], calls = [], events = [], feed = [];
  let districtsOf = [], districtAt = () => '';
  let time = 0, tick = 0, wardens = 0, wardenT = null;
  let evac = null;   // a deploy is coming: { closeAt, shut } — every pad open until closeAt, then the city closes
  const ids = idPool(1, 59999), sentryIds = idPool(60000, 65535);
  // each sentry kind's numbers: SEAL's, with the kind's own on top (its gun's too)
  const KINDS = Object.fromEntries(S.SENTRY_KINDS.map(k => { const o = T.SENTRIES[k] || {}; return [k, { ...SEAL, ...o, W: { ...SEAL.W, ...(o.W || {}) } }]; }));
  for (const c of Object.values(KINDS)) if (c.double) c.double = { ...c.double, W: { ...c.W, dmg: c.W.dmg * c.double.dmg } };   // a lancer's second shot
  const cfgOf = t => (t.elite ? WARDEN : KINDS[t.kind] || KINDS.watcher);
  const pickKind = (only = null) => { const ks = only || S.SENTRY_KINDS, tot = ks.reduce((a, k) => a + (KINDS[k].w || 0), 0); let x = random() * tot; for (const k of ks) if ((x -= KINDS[k].w || 0) < 0) return k; return ks[0]; };
  let strikes = [], strikeN = 0;
  let flares = [], drops = [], dropN = 0;   // flares fired lately ({x, y, t}), and drops on their way down ({x, y, at, to, pack})
  const FLARE = KINDS.watcher.flare;
  const director = makeDirector(DIRECTOR);   // pacing (director.js)   // mortar shells on their way down: {x, y, t, r, dmg, own}
  const units = makeGrid(), crateGrid = makeGrid(), itemGrid = makeGrid(), noiseGrid = makeGrid();
  let itemGridVer = -1;
  const shift = () => Math.floor(time / T.SHIFT);   // the buyers' bounties change every SHIFT seconds
  const offerAt = () => deal + shift();

  const rand = (a, b) => a + random() * (b - a);
  const dist2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pick = a => a[Math.floor(random() * a.length)];
  // news: told to the phones near where it happened (the room sends 'f' events within FEED_R); global: everyone (the Warden)
  const say = (text, at = null) => {
    if (at) events.push(['f', at.x | 0, at.y | 0, text]);
    else { feed.push({ text, t: time }); ver.feed++; }
  };
  const inWall = (x, y, pad = 0) => S.inWalls(phys, x, y, pad);

  // loot lands on open ground: anything that would fall inside a wall is moved just clear of it
  const addItem = (x, y, k, v, srcOrTier = '', tierArg = 1) => {
    const lim = half - 12, s = inWall(x, y, 12) || Math.abs(x) > lim || Math.abs(y) > lim ? freeSpot(x, y, 12) : { x, y };   // (and inside the city's edge)
    const src = typeof srcOrTier === 'string' ? srcOrTier : '';
    const t = k === 'g' ? S.clampTier(typeof srcOrTier === 'number' ? srcOrTier : tierArg) : 1;
    items.push({ id: nextItem++, x: s.x, y: s.y, k, v, t, born: time, ...(src ? { src } : {}) });
    ver.items++;
  };
  const salvageLabel = (pt, src) => pick(S.SALVAGE_NAMES[src] || S.SALVAGE_NAMES[districtAt(pt)] || S.SALVAGE_NAMES.downtown);

  // a bot's calm: early in its life it only fights back. Milestones pull the end of it forward, never before its floor
  const calmFloor = b => b.born + CALM_BREAK.min * (0.3 + 1.4 * ((STYLES[b.style] || STYLES.looter).calm || 1));
  const calmSalvage = b => (typeof CALM_BREAK.salvage === 'object' ? (CALM_BREAK.salvage[b.style] ?? 180) : CALM_BREAK.salvage);
  function shaveCalm(b, secs, force = false) {
    if (!b || !b.bot || b.sentry || b.st?.pacifist || !isFinite(b.calm) || b.calmAt !== null) return;
    const floor = Math.max(time, calmFloor(b));
    const next = force ? floor : Math.max(floor, b.calm - secs);
    if (next < b.calm) {
      b.calm = next; b.calmProg = true;
      if (time >= b.calm) { b.calmAt = +(time - b.born).toFixed(1); b.calmBy = 'progress'; }
    }
  }

  // ---------- who's where: rebuilt every step ----------
  let rs = [];   // the rigs in the field this step
  const CROWD_NEAR = 700;   // a still sentry joins the crowd once a rig is this close (crowd.js)
  function indexUnits() {
    units.clear();
    for (let i = 0; i < rs.length; i++) if (rs[i].state === 'in') units.add(rs[i]);
    for (let i = 0; i < sentries.length; i++) if (sentries[i].state === 'in') units.add(sentries[i]);
  }
  const near = (x, y, r, fn) => units.each(x, y, r, fn);
  // the nearest rig to pt within r (or null)
  function nearestRig(pt, r, skip = null) {
    let best = null, bd = r * r;
    near(pt.x, pt.y, r, o => { if (!o.sentry && o !== skip && o.state === 'in') { const d = dist2(o, pt); if (d < bd) { bd = d; best = o; } } });
    return best;
  }
  const rigWithin = (pt, r) => near(pt.x, pt.y, r, o => !o.sentry && o.state === 'in' && dist2(o, pt) < r * r);
  const refreshItems = () => {
    if (itemGridVer === ver.items) return;
    itemGridVer = ver.items; itemGrid.clear();
    for (let i = 0; i < items.length; i++) itemGrid.add(items[i]);
  };

  // at most ATTACKERS bots and sentries go after the same rig at once; one that's shooting back always may (and
  // takes a slot from a bystander: pruneAttackers)
  let attackers = new Map();
  const isRetaliating = (u, target) => time - (u.hurtT ?? -9) < 3 && u.lastHurtBy === target;
  const aimsAt = u => (u.sentry ? u.tgt : u.foe || u.tgt);
  function countAttackers() {
    attackers = new Map();
    const add = (u, t) => { if (t && t.state === 'in' && !t.sentry) { let a = attackers.get(t); if (!a) attackers.set(t, a = []); if (!a.includes(u)) a.push(u); } };
    for (let i = 0; i < rs.length; i++) { const b = rs[i]; if (b.bot && b.state === 'in') { add(b, b.foe); add(b, b.tgt); } }
    for (let i = 0; i < sentries.length; i++) { const q = sentries[i]; if (q.state === 'in') add(q, q.tgt); }
  }
  function slotOpen(attacker, target) {
    if (!target || target.sentry) return true;
    if (isRetaliating(attacker, target)) return true;
    const a = attackers.get(target); if (!a) return true;
    return a.length - (a.includes(attacker) ? 1 : 0) < T.ATTACKERS;
  }
  function pruneAttackers() {
    countAttackers();
    for (const [target, atk] of attackers) {
      if (atk.length <= T.ATTACKERS) continue;
      atk.sort((a, b) => (isRetaliating(b, target) - isRetaliating(a, target)) || dist2(a, target) - dist2(b, target));
      for (let i = T.ATTACKERS; i < atk.length; i++) {
        const u = atk[i];
        if (u.foe === target) u.foe = null;
        if (u.tgt === target) { u.tgt = null; u.acq = 0; }
      }
      atk.length = T.ATTACKERS;
    }
  }

  // ---------- collision (pure-JS spatial grid) and navigation (Recast, tiled so any size of city builds) ----------
  let phys = null, nav = null, navMesh = null, crowd = null, areas = null, filters = [], building = null;
  // the search filters, by index: 0 the Seal's (a sentry doesn't mind its own posts), then one per way of playing, and
  // one for a bot out to down sentries for its bounty (posts are where it's going)
  const FILTERS = [{ post: 1, hot: 1 }, ...Object.keys(STYLES).map(k => AVOID.costs[k] || AVOID.costs.looter), AVOID.costs.job];
  const STYLE_FILTER = Object.fromEntries(Object.keys(STYLES).map((k, i) => [k, i + 1])), JOB_FILTER = FILTERS.length - 1;
  // (a bot making for a vault has chosen to go where its sentry is: it takes the way there that a sentry-hunter would)
  const filterOf = b => b.sentry ? 0 : !b.bot ? 0 : (b.st?.sentries || b.st?.warden) && !b.jobDone || b.goal?.vault && b.goal.open === false ? JOB_FILTER : STYLE_FILTER[b.style] || 0;   // building: the city waiting for its navigation mesh
  const blocked = (a, b) => S.lineBlocked(phys, a, b);   // can a see b, or is a wall in the way?
  // is o in u's view: close by, all round; further off, only in a cone about the way it faces (its aim). Walls apart
  const viewOf = u => u.sentry ? VIEW[u.elite ? 'warden' : u.kind] || VIEW.watcher : VIEW.bot;
  function inView(u, o, V = viewOf(u)) {
    const dx = o.x - u.x, dy = o.y - u.y;
    if (dx * dx + dy * dy < V.near * V.near) return true;
    const a = Math.atan2(dy, dx) - (u.aim || 0);
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < V.cone;
  }
  function buildWorld(bytes) {
    const Recast = getRecast();
    phys = S.makeWorld(walls);
    for (const p of [...Object.values(players), ...sentries]) p.col = p.state === 'in' ? S.addDrone(phys, p.x, p.y, p) : null;
    if (crowd) { crowd.destroy(); crowd = null; }
    areas = null;
    if (C) for (const h of C.bodies()) { h.col = S.addDrone(phys, h.x, h.y, h); h.col.r = h.ward ? CT.WARD.r : CT.HAULER.r; }
    if (nav) { nav.destroy(); navMesh.destroy(); }
    if (bytes) navMesh = Recast.importNavMesh(bytes).navMesh;
    else {
      const { pos, idx } = navGeometry(walls, size), r = Recast.generateTiledNavMesh(pos, idx, NAV);
      if (!r.success) throw new Error('navmesh: ' + r.error);
      navMesh = r.navMesh;
    }
    nav = new Recast.NavMeshQuery(navMesh);
    if (crowd) crowd.destroy();
    crowd = makeCrowd(Recast, navMesh, { radius: RAIDER_R, speed: SPEED, filters: FILTERS, filterFor });
    filters = FILTERS.map(c => filterFor(Recast, c));
    areas = makeNavAreas(navMesh, nav, AVOID);
  }
  // the corners of a walkable path from a to b (empty if there's none)
  function pathTo(a, b) {   // (the cheapest way for a's way of playing: round the danger it minds, navareas.js)
    const r = nav.computePath({ x: a.x, y: 0, z: a.y }, { x: b.x, y: 0, z: b.y }, { halfExtents: { x: 80, y: 10, z: 80 }, maxPathPolys: 1024, filter: filters[filterOf(a)] });
    return r.success ? r.path.map(c => ({ x: c.x, y: c.z })) : [];
  }
  function dropDrone(p) { if (p.col) { S.removeDrone(phys, p.col); p.col = null; } }
  // a spot near (x, y) clear of walls by pad, inside the map
  // a random spot that can be walked to, about r round (x, y): a point on the navigation mesh, picked by the world's own
  // random numbers (Recast's generator is reseeded from them, so a seed still replays)
  function randomNear(x, y, r) {
    if (nav) {
      getRecast().setRandomSeed(1 + Math.floor(random() * 2147483646));
      const p = nav.findRandomPointAroundCircle({ x, y: 0, z: y }, r, { halfExtents: { x: 300, y: 10, z: 300 } });
      if (p.success && Math.abs(p.randomPoint.x) < half - 20 && Math.abs(p.randomPoint.z) < half - 20 && !inWall(p.randomPoint.x, p.randomPoint.z, RAIDER_R + 2)) return { x: p.randomPoint.x, y: p.randomPoint.z };
    }
    return freeSpot(x + rand(-r, r), y + rand(-r, r), 20);
  }
  function freeSpot(x, y, pad, rnd = random) {
    const lim = half - pad, cx = clamp(x, -lim, lim), cy = clamp(y, -lim, lim);
    if (!inWall(cx, cy, pad)) return { x: cx, y: cy };
    if (nav && pad <= 24) {
      const r = nav.findClosestPoint({ x: cx, y: 0, z: cy }, { halfExtents: { x: 180, y: 10, z: 180 } });
      if (r.success) {
        const px = clamp(r.point.x, -lim, lim), py = clamp(r.point.z, -lim, lim);
        if (!inWall(px, py, pad)) return { x: px, y: py };
      }
    }
    // a spiral out from there: the first clear point (the city is never solid for long)
    for (let ring = 1; ring < 60; ring++) {
      const r = ring * 20, n = 6 + ring * 2, a0 = rnd() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const a = a0 + i / n * Math.PI * 2, px = clamp(cx + Math.cos(a) * r, -lim, lim), py = clamp(cy + Math.sin(a) * r, -lim, lim);
        if (!inWall(px, py, pad)) return { x: px, y: py };
      }
    }
    return { x: 0, y: 0 };
  }

  // ---------- raiders ----------
  const humans = () => Object.values(players).filter(p => !p.bot);
  const raiders = () => Object.values(players).filter(p => p.state === 'in');
  const seal = () => sentries.filter(s => s.state === 'in');
  // ---------- crews: everyone who came in on one invite link (a code the phone sends with its join) ----------
  // They drop in next to each other, their shots and blasts pass through each other, and what one picks up lands in
  // every crewmate's bag in the field too. A code gets a small number while anyone in this world has it
  const crewIds = new Map(); let lastCrew = 0;
  function crewOf(code) {
    if (crewIds.has(code)) return crewIds.get(code);
    const used = new Set(crewIds.values());
    do lastCrew = lastCrew % 65535 + 1; while (used.has(lastCrew));
    crewIds.set(code, lastCrew); return lastCrew;
  }
  const sameCrew = (a, b) => !!(a && b && a !== b && a.team && a.team === b.team);
  const crewIn = p => { const out = []; if (p.team) for (const k in players) { const o = players[k]; if (o.state === 'in' && sameCrew(p, o)) out.push(o); } return out; };
  // a copy of what p just picked up, for each crewmate in the field with room for it (k: 's' salvage, 'r' a relic, 'm' a material, 'c' cores)
  function shareLoot(p, k, v) {
    for (const m of crewIn(p)) {
      if (noRoomFor(m, k)) continue;
      if (k === 's') {
        const take = Math.min(v, bagRoom(m)); if (!take) continue;
        m.salvage += take; if (m.log) m.log.looted += take; filled(m);
        events.push(['p', m.id, `CREW +${take} SALVAGE`, '#e8b830']);
      } else if (k === 'r') {
        const name = v === '?' ? relicFor(m) : v, fresh = m.have && !m.have.includes(name) && !m.relics.includes(name);
        m.relics.push(name); filled(m); events.push(['p', m.id, `CREW RELIC: ${name}${fresh ? ' (NEW)' : ''}`, '#bfe8ff']);
      } else if (k === 'm') {
        const mat = S.MATERIALS[v];
        (m.mats ||= []).push(v); filled(m); events.push(['p', m.id, `CREW: ${mat ? mat.name : v}`, mat ? mat.color : '#ffae42']);
      } else if (k === 'c') {
        m.cores = (m.cores || 0) + v; events.push(['p', m.id, `CREW +${v} SEAL CORE${v > 1 ? 'S' : ''}`, '#7fe0ff']);
      }
    }
  }
  // a person's name, build, side and bounty come with their join (opts); they launch when they're ready ('launch')
  // join: the person's opening messages ([type, data] pairs, already checked)
  function addPlayer(name, bot, join = []) {
    const id = ids.take(); if (!id) return null;
    const p = { id, name, bot, color: pick(COLORS), kills: 0,
      x: 0, y: 0, dx: 0, dy: 0, hp: 100, ar: 0, kit: { ...STARTER, mods: [] }, modPick: null, build: bot ? pick(PAID) : 'scavenger', side: bot && random() < 0.5 ? 'visitor' : 'human', state: 'spec', endT: -1e9, aim: 0, aimA: null, trig: false, pull: false, cool: 0, acq: 0, tgt: null, hurtT: -9, hitT: -9,
      dashN: 0, dashCd: 0, dashDx: 0, dashDy: 0, dashReq: false, relics: [], mats: [], salvage: 0 };
    if (bot && LORE_SIDES[name]) p.side = LORE_SIDES[name];   // Kade and Juno fly as humans, Ixil, Thessa and Hesh as Visitors
    if (bot) Object.assign(p, { strafe: 1, think: 0, backAt: time + rand(0, 3), likes: Object.fromEntries(Object.keys(GEAR).map(k => [k, rand(0, 1.5)])), modLikes: Object.fromEntries(S.MOD_IDS.map(k => [k, rand(0, 1.0)])) });
    players[p.id] = p;
    for (const [type, d] of join) input(p, type, d);
    return p;
  }
  // bots keep the field at `bots` rigs (counting the people in it: someone on the launch screen doesn't keep a bot out):
  // they come back a while after going down or getting out, and the spare ones leave once they're out of the field
  function population() {
    const people = humans().filter(p => p.state === 'in').length, want = Math.max(0, bots - people);
    const bs = Object.values(players).filter(p => p.bot);
    let spare = bs.length - want;
    for (const b of bs) if (spare > 0 && b.state !== 'in') { removePlayer(b); spare--; }
    const taken = bs.length < want ? new Set(Object.values(players).map(p => p.name)) : null;
    for (let i = bs.length; i < want; i++) {
      const pool = BOT_NAMES.filter(n => !taken.has(n));
      const b = addPlayer(pool.length ? pick(pool) : `${pick(BOT_NAMES)}-${1 + Math.floor(random() * 99)}`.slice(0, 12), true);
      if (b) taken.add(b.name);
    }
    if (!phys) return;
    for (const b of Object.values(players)) if (b.bot && b.state !== 'in' && time >= b.backAt && !evac) deploy(b);
  }
  // drop in somewhere in the city, away from everyone else and out of the Seal's sight
  function deploy(p) {
    if (p.later) { const later = p.later; p.later = null; for (const [type, d] of later) input(p, type, d, true); }
    const lim = half * 0.92, CLEAR = p.bot ? 900 : Math.min(T.SPAWN_CLEAR, size / 4);   // (bots keep the spacing the balance tools were tuned on; a small test city can't keep the full distance)
    let best = null, bestD = -1;
    const mates = crewIn(p);
    if (mates.length) {   // a crew drops in together: next to a crewmate already in the field
      const m = pick(mates), a = random() * Math.PI * 2;
      best = freeSpot(m.x + Math.cos(a) * 44, m.y + Math.sin(a) * 44, 20);
    }
    for (let i = 0; !mates.length && i < (p.bot ? 24 : 40); i++) {
      const s = freeSpot(rand(-lim, lim), rand(-lim, lim), 20);
      let d = CLEAR;
      near(s.x, s.y, CLEAR, o => {
        if (o === p) return false;
        const r = o.sentry ? cfgOf(o).sight + 150 : 0, od = dist(o, s);
        if (o.sentry ? od < r : true) d = Math.min(d, o.sentry ? od - 1e5 : od);
        return false;
      });
      if (!best || d > bestD) { bestD = d; best = s; }   // (the least bad spot, if every one is in a sentry's sight)
      if (d >= CLEAR) break;   // nobody near: good enough
    }
    if (p.bot) {   // a bot stands in for a player some days into the game, with what they'd own (ladder.js)
      const pr = botProfile(random);
      Object.assign(p, { day: pr.day, build: pr.build, plate: pr.plate, bench: pr.bench, rigMods: pr.rigMods, perks: pr.perks, carry: pr.carry, carryTiers: pr.carryTiers, modPick: pr.modPick });
      const ws = Object.entries(STYLES); let r = random() * ws.reduce((t, [, st]) => t + st.w, 0);
      p.style = ws.find(([, st]) => (r -= st.w) < 0)?.[0] || ws[0][0];
      const st = STYLES[p.style];
      p.born = time;
      p.calm = time + rand(...BOT_CALM) * st.calm; p.calmAt = null; p.calmBy = null; p.calmProg = false; p.greed = rand(...BOT_GREED) * (st.greed || 1) * (0.6 + 0.4 * Math.min(1, (pr.day - 1) / 29));   // a new player leaves with less; a veteran trusts its kit to carry a full bag
      p.life = rand(...T.BOT_LIFE); const sk = Math.min(1, (pr.day - 1) / 29); p.react = rand(0.25, 0.6) + 0.25 * (1 - sk); p.miss = DODGE.miss * (1.5 - sk); p.steerI = -1; p.beamDash = null; p.drift = null; p.mem = null; p.actT = time; p.pad = null; p.hot = null; p.fleeTo = null;   // life: after this long in the city it heads for a pad, whatever it carries; react: how long before it notices a shell's ring or a wind-up
      Object.assign(p, { seen: null, hold: null, cover: null, camp: null, roam: null });
    }
    // your build's kit, with the gear you got out with last time in place of it (carried in: lost if you go down)
    const bid = BUILDS[p.build] ? S.buildFor(p.build, p.side) : '';
    if (bid) p.build = bid;
    const kit = { ...(BUILDS[bid] ? BUILDS[bid].kit : starterOf(p)), mods: [] }, carried = keepable(p.carry);
    const carriedGear = !!(carried && SLOTS.some(sl => carried[sl]));
    const carriedMods = carried && carried.mods ? carried.mods : [];
    const tiers = { weapon: 1, armor: 1, gadget: 1 };
    if (carried) {
      for (const sl of SLOTS) if (carried[sl]) {
        kit[sl] = carried[sl];
        if (p.carryTiers && p.carryTiers[sl]) tiers[sl] = S.clampTier(p.carryTiers[sl]);
      }
    }
    kit.mods = S.cleanMods(p.modPick !== null && p.modPick !== undefined ? p.modPick : carriedMods);
    const paidMods = p.bot ? [] : kit.mods.filter(id => !carriedMods.includes(id));
    p.carry = null; p.carryTiers = null; p._wKey = '';
    p.rigMods = S.validRigMods(p.rigMods || [], p.bench || 0);
    p.rigModFx = S.rigModEffects(p.rigMods);
    p.job = p.bot ? botJob(p) : jobOf(p); p.jobDone = false; p.jobPaid = 0;   // the bounty picked on the launch screen
    if (!p.bot) events.push(['l', p.id, p.build, carriedGear ? 1 : 0, p.job.id, paidMods]);   // launched: the phone pays for the build (gear or not) and bench-fitted mods
    Object.assign(p, best, { kit, tiers, lx: best.x, ly: best.y, hp: 100, ar: 0, lastHurtBy: null, stimT: 0, stimCd: 0, offer: null, state: 'in', kills: 0, salvage: 0, cores: 0, relics: [], mats: [], ext: 0, banked: 0, bankedCores: 0, bankedRelics: 0, bankedMats: 0, bounty: 0, sentriesDowned: 0, wardensDowned: 0,
      cool: 0, acq: 0, tgt: null, foe: null, goal: null, path: null, hurtT: -9, hitT: -9, aimA: null, trig: false, pull: false, killer: '', killerId: 0, magOf: null, reloadT: 0, shotT: -9, hitBy: null,
      dashN: 0, dashCd: 0, dashDx: 0, dashDy: 0, dashReq: false });
    p.ar = armorOf(p);
    C.launch(p);
    if (p.bot) planFor(p);
    p.log = { t0: time, carried: carried ? [...SLOTS.map(sl => carried[sl]).filter(Boolean), ...(carried.mods || [])].join('+') : '', shots: 0, hits: 0, dealt: 0, taken: 0, crates: 0, equips: 0, modEquips: 0, walked: 0, seen: null, low: 100, people: humans().length, rigs: rs.length,
      vaults: 0, full: null, spilled: 0, looted: 0, sealTaken: 0, sentries: 0, called: 0, held: 0, reloads: 0, reloadS: 0, farShots: 0, farHits: 0, flinchShots: 0, crits: 0, dashes: 0 };
    dropDrone(p); if (phys) p.col = S.addDrone(phys, p.x, p.y, p);
    if (!rs.includes(p)) rs.push(p);
    units.add(p);
  }
  // the bounty a person launches with: the one they picked, if it's on offer now (or was, a shift ago: they picked it
  // on the launch screen before the buyers changed theirs), else the first on offer
  // (a mission about the Warden while it's down is no mission: the first other one on offer instead)
  function jobOf(p) {
    const doable = j => j && (!S.needsWarden(j) || wardenOut());
    const step = S.stepFor(p.jobPick, p.side); if (doable(step)) return step;   // a contract step (the phone keeps how far along its chains are)
    for (const n of [offerAt(), offerAt() - 1]) { const b = S.bountiesOn(n, p.side).find(o => o.id === p.jobPick); if (doable(b)) return b; }
    const ls = S.bountiesOn(offerAt(), p.side);
    return ls.find(doable) || ls[0];
  }
  const wardenOut = () => sentries.some(t => t.elite && t.state === 'in');
  // shred: armor takes that many times the damage (a Visitor gun that tears armor). Returns the damage done
  function damageRaider(p, d, src, shred = 1) {
    if (p.state !== 'in') return 0;
    const soak = Math.min(p.ar / shred, d); p.ar -= soak * shred; p.hp -= d - soak;
    if (p.log) { p.log.taken += d; p.log.low = Math.min(p.log.low, Math.max(0, p.hp)); if (src && src.sentry) p.log.sealTaken += d; }
    if (src && src.log && src !== p) { src.log.dealt += d; src.log.hits++; }
    if (src && src !== p) p.lastHurtBy = src;
    if (src !== p) director.hurt(p, d, time);
    if (p.holding) { p.holding.hits++; p.holding.firstHit ??= +(time - p.holding.t).toFixed(1); p.holding.hurt.add(p); }   // shot while holding a called pad
    if (src && src !== p) { const e = (p.hitBy ||= {})[src.id]; if (!e || time - e.last > 5) p.hitBy[src.id] = { t0: time, last: time }; else e.last = time; }   // an exchange: when src started hitting p (5 s quiet ends it)
    p.hurtT = p.hitT = time;
    if (S.does(p.kit.gadget) === 'stim' && p.stimCd <= 0) { const st = S.stimOf(p.tiers && p.tiers.gadget); p.stimT = st.dur; p.stimCd = st.cd; }
    if (p.bot && src && src.state === 'in') { p.tgt = p.tgt || src; p.foe = p.foe || src; }   // shoot back
    if (p.bot && src && src.sentry) burnt(p, src.kind === 'mortar' ? p : src);   // the Seal hurt it here: somewhere to keep away from
    if (p.hp <= 0) killRaider(p, src);
    return d;
  }
  const filled = p => { if (p.log && p.log.full === null && bagFull(p)) p.log.full = +(time - p.log.t0).toFixed(1); };   // when the bag first filled
  // on-kill combat loops: Vanguard aspect, Masterwork weapon heal, Siphon mod, Adrenaline Surge mod
  function onKillPerks(src) {
    if (!src || src.sentry || src.state !== 'in') return;
    const b = BUILDS[src.build], me = src.rigModFx, W = weaponOf(src);
    src.dashCd = 0;   // a kill gives your dash back: keep moving, keep killing
    const heal = (b && b.killHeal ? b.killHeal : 0) + (W && W.mwHeal ? W.mwHeal : 0) + (me && me.siphon ? me.siphon : 0);
    if (heal > 0) src.hp = Math.min(100, src.hp + heal);
    if (b && b.killAr) src.ar = Math.min(armorOf(src), src.ar + b.killAr);
    if (me && me.siphon) src.hurtT = -9;
    if (me && me.surge) {
      src.stimT = Math.max(src.stimT || 0, 2.5);
      if (W && W.mag) { src.ammo = Math.min(W.mag, (src.ammo || 0) + Math.ceil(W.mag * 0.35)); src.reloadT = 0; }
    }
  }
  const hurt = (r, d, src, shred) => (r.hauler || r.ward ? C.hurtHauler(r, d, src) : r.sentry ? damageSentry(r, d, src) : damageRaider(r, d, src, shred));
  // drain: a hit heals its shooter. TRANSFUSE (drain and shred on one gun): what's left once health is full mends armor
  const drainTo = (src, b, d) => {
    if (!src || !b.drain || src.state !== 'in') return;
    const heal = d * b.drain, room = 100 - src.hp;
    if (room > 0) src.hp += Math.min(room, heal);
    if (heal > room && b.cx && b.cx.transfuse && !src.sentry) src.ar = Math.min(armorOf(src), src.ar + (heal - Math.max(0, room)) * S.COMBO.mend);
  };
  // a rig's life in the field is over: a record for the server's log (people only; nothing about who they are but a
  // random id) and the tools (everyone)
  function endLife(p, outcome, by = '', src = null) {
    const l = p.log; if (!l) return; p.log = null;
    const rec = { bot: !!p.bot, anon: p.anon || '', outcome, by, rigs: l.rigs, people: l.people, build: p.build, carried: l.carried, weapon: p.kit.weapon, mods: S.modKey(p.kit.mods), armor: p.kit.armor, gadget: p.kit.gadget,
      plate: p.plate || 0, day: p.bot ? (p.day || 0) : null, tiers: Object.values(p.tiers || {}).join(''), archive: (p.have || []).length, life: +(time - l.t0).toFixed(1), kills: p.kills, salvage: p.salvage, relics: p.relics.length, mats: (p.mats || []).length,
      shots: l.shots, hits: l.hits, dealt: Math.round(l.dealt), taken: Math.round(l.taken), low: Math.round(l.low), crates: l.crates, equips: l.equips, modEquips: l.modEquips || 0, walked: Math.round(l.walked),
      seen: l.seen === null ? null : +l.seen.toFixed(1),
      firstCrate: l.firstCrate ?? null, firstEquip: l.firstEquip ?? null, vaults: l.vaults, full: l.full, spilled: l.spilled, looted: l.looted,
      sealTaken: Math.round(l.sealTaken), sentries: l.sentries, called: l.called, held: +l.held.toFixed(1),
      pocket: outcome === 'down' ? (p.relics.length ? 'relic' : (p.mats && p.mats.length ? 'mat' : Math.min(POCKET, p.salvage))) : null,
      where: districtAt(p),
      sealKind: src && src.sentry ? (src.elite ? 'warden' : src.kind) : '',
      foeGun: src ? (src.sentry ? 'seal' : src.kit.weapon) : '', range: src ? Math.round(dist(src, p)) : null, foeHp: src ? Math.round(src.hp + src.ar) : null,
      struck: outcome === 'down' && src && !src.sentry ? firstStrike(p, src) : null, reloading: outcome === 'down' ? (p.reloadT || 0) > 0 : null,
      reloads: l.reloads, reloadS: +l.reloadS.toFixed(1), farShots: l.farShots, farHits: l.farHits, flinchShots: l.flinchShots, crits: l.crits, dashes: l.dashes,
      style: p.bot ? p.style || '' : '', calmAt: p.bot ? (p.calmAt ?? null) : null, calmBy: p.bot ? (p.calmBy || '') : '', pacifist: p.bot ? !!p.st?.pacifist : false,
      job: p.job ? p.job.id : '', jobDone: !!p.jobDone, offered: S.bountiesOn(offerAt(), p.side).map(b => b.id).join(' ') };
    lives.push(rec);
    // a compact end-of-life summary to the phone, so the next launch's operator log reacts to how this one ended
    if (!p.bot && outcome !== 'left') events.push(['L', p.id, {
      outcome: rec.outcome, by: rec.by, side: p.side, where: rec.where, life: rec.life,
      kills: rec.kills, salvage: rec.salvage, relics: rec.relics, mats: rec.mats,
      taken: rec.taken, low: rec.low, vaults: rec.vaults, sentries: rec.sentries, wardens: p.wardensDowned || 0,
      pocket: rec.pocket, foeHp: rec.foeHp, reloading: rec.reloading,
      holding: !!p.holding, sealKind: rec.sealKind, foe: src && !src.sentry ? src.name : '', foeSide: src && !src.sentry ? src.side : '',
      jobDone: rec.jobDone,
    }]);
  }
  // your bounty for this launch: done when its goal is met (kills and sentries the moment they happen; the rest only
  // when you get out). Half pays at once, the rest when you get out
  function bountyCheck(p, when) {
    const j = p.job; if (!j || p.jobDone) return;
    const l = p.log || {}, out = when === 'out', got = n => p.banked >= (n || 0);
    const met = {
      kills: () => p.kills >= j.n, sentries: () => (p.sentriesDowned || 0) >= j.n, warden: () => (p.wardensDowned || 0) >= j.n, vaults: () => (l.vaults || 0) >= j.n, crates: () => (l.crates || 0) >= j.n,
      banked: () => out && got(j.n), relics: () => out && p.bankedRelics >= j.n, full: () => out && bagFull(p),
      clean: () => out && !p.kills && got(j.n), unhurt: () => out && !l.taken && got(j.n),
      fast: () => out && time - (l.t0 ?? 0) <= j.n && got(j.min),
      scan: () => p.cmet, hold: () => p.cmet, leave: () => p.cmet, escort: () => p.cmet,   // (contracts: done when contracts.js says so)
      fetch: () => out && C.carrying(p, j.cargo),
    }[j.goal];
    if (!met || !met()) return;
    p.jobDone = true; p.jobPaid = out ? j.pay : Math.round(j.pay / 2); p.bounty += p.jobPaid;
    events.push(['J', p.id, p.jobPaid, j.name, out ? 'paid' : 'half', j.tier]);
  }
  // a bot takes one of the offers too, the one that suits how it plays, then plays for it (planFor)
  const FIT = { hunter: { kills: 4, sentries: 3, warden: 3 }, looter: { crates: 3, banked: 2, full: 2, vaults: 2, relics: 2, fast: 2, unhurt: 2, clean: 2 }, camper: { kills: 2, banked: 2, warden: 1 } };
  const tierPull = day => (!day ? [1, 1, 1] : day <= 3 ? [3, 2, 0.25] : day <= 10 ? [2, 2, 0.5] : [1, 1.25, 2.5]);
  function botJob(b) {
    const steps = S.CONTRACT_STEPS.filter(s => S.forSide(s, b.side) && (b.day || 0) >= ((S.contractById(s.contract) || {}).from || 0) / 2);
    const all = [...S.bountiesOn(offerAt(), b.side), ...steps], fit = FIT[b.style] || {}, pull = tierPull(b.day);
    const offers = wardenOut() ? all : all.filter(o => !S.needsWarden(o));   // (nothing about the Warden while it's down)
    const w = offers.map(o => (o.contract ? T.BOT_CONTRACT : 1) * (fit[o.goal] || 1) * (pull[o.tier] ?? 1));
    let r = random() * w.reduce((t, v) => t + v, 0);
    return offers.find((o, i) => (r -= w[i]) < 0) || offers[0];
  }
  function planFor(b) {
    const j = b.job, st = b.st = { ...(STYLES[b.style] || STYLES.looter) };
    if (!j) return;
    switch (j.goal) {
      case 'kills': b.calm = b.born + (b.calm - b.born) * 0.4; st.chase = Math.max(st.chase, 6); st.hear = Math.max(st.hear, 600); break;
      case 'sentries': st.sentries = true; break;
      case 'warden': st.warden = true; break;
      case 'vaults': st.vault = 600; break;
      case 'relics': st.vault = 600; st.relicOut = true; break;
      case 'banked': b.greed = Math.max(b.greed, j.n + 20); break;
      case 'full': b.greed = Infinity; break;
      case 'fast': b.greed = j.min; break;
      case 'clean': b.greed = j.n + 20; b.calm = Infinity; st.pacifist = true; break;
      case 'unhurt': b.greed = j.n + 20; st.shy = true; b.calm = Infinity; st.pacifist = true; break;
      case 'leave': if (j.clean) { b.calm = Infinity; st.pacifist = true; } break;
      case 'scan': if (j.unhurt) st.shy = true; break;
      case 'fetch': b.greed = Math.max(b.greed, 150); break;
    }
  }
  function offField(p, state) {
    Object.assign(p, { state, endT: time, ext: 0, trig: false, pull: false, dashN: 0, dashReq: false, holding: null, foe: null, tgt: null });
    if (p.bot) p.backAt = time + rand(...T.BOT_BACK);
    if (areas) areas.hot(p.x, p.y, AVOID.downed, time);   // somebody went down here: a bad spot for a while
    dropDrone(p);
  }
  function killRaider(p, src) {
    if (p.holding) p.holding.downed++;
    const by = src ? src.name : 'THE CITY';
    endLife(p, 'down', src ? (src.sentry ? 'seal' : src.bot ? 'bot' : 'person') : 'city', src);
    // the safe pocket: one slot of the bag is kept (a relic first, else your best named material, else a stack of salvage)
    const keptR = p.relics.slice(0, 1);
    const mats = p.mats || [];
    let keptM = [];
    if (!keptR.length && mats.length) {
      let bi = 0; for (let i = 1; i < mats.length; i++) if (S.matPay(mats[i], p.side) > S.matPay(mats[bi], p.side)) bi = i;
      keptM = [mats.splice(bi, 1)[0]];
    }
    const keptS = keptR.length || keptM.length ? 0 : Math.min(POCKET, p.salvage);
    p.relics = p.relics.slice(keptR.length); p.salvage -= keptS;
    if (keptR.length || keptM.length || keptS) events.push(['k', p.id, keptS, keptR, keptM]);
    const before = items.length;
    C.dropped(p);
    for (const sl of SLOTS) if (p.kit[sl] && !sidearm(p.kit[sl])) addItem(p.x + rand(-34, 34), p.y + rand(-34, 34), 'g', p.kit[sl], p.tiers && p.tiers[sl]);
    for (const m of p.kit.mods || []) addItem(p.x + rand(-34, 34), p.y + rand(-34, 34), 'd', m);
    if (p.salvage > 0) addItem(p.x + rand(-20, 20), p.y + rand(-20, 20), 's', p.salvage, 'rig');
    if (p.cores > 0) addItem(p.x + rand(-22, 22), p.y + rand(-22, 22), 'c', p.cores);
    for (const r of p.relics) addItem(p.x + rand(-24, 24), p.y + rand(-24, 24), 'r', r);
    for (const m of mats) addItem(p.x + rand(-24, 24), p.y + rand(-24, 24), 'm', m);
    p.salvage = 0; p.cores = 0; p.relics = []; p.mats = [];
    // revenge: a person downing the rig that last downed them (their rival) gets REVENGE_PAY on top of the bounty
    const revenge = !!(src && !src.sentry && !src.bot && src.rival === p);
    events.push(['x', p.x | 0, p.y | 0, src ? src.id : 0, p.id, revenge ? 1 : 0, items.length - before]);   // (the last: how much it dropped, for the wreck marker)
    say(`${by} DOWNED ${p.name}`, p);
    if (src && !src.sentry) { src.kills++; src.bounty += S.KILL_BOUNTY; events.push(['p', src.id, `+${S.KILL_BOUNTY} BOUNTY`, '#e8b830']); bountyCheck(src, 'kill'); shaveCalm(src, 0, true); onKillPerks(src); }
    if (revenge) { src.rival = null; src.bounty += S.REVENGE_PAY; events.push(['p', src.id, `REVENGE +${S.REVENGE_PAY}`, '#ff5a3a']); }
    if (!p.bot && src && !src.sentry) p.rival = src;   // the rig that downed a person is theirs to get back at (until they do)
    Object.assign(p, { killer: by, killerId: src && !src.sentry ? src.id : 0, ar: 0, hp: 0 });
    offField(p, 'dead');
  }

  // a frag shell going off at (x, y): everyone within its radius who isn't behind a wall is hurt, less toward the edge
  // direct: the rig the shell itself struck (a frag tube's crit)
  function blast(b, x, y, src, direct = null) {
    events.push(['B', x | 0, y | 0, b.blast, b.own.id]);
    const hit = [];
    near(x, y, b.blast + RAIDER_R, r => { hit.push(r); });
    for (const r of hit) {
      const d = Math.hypot(r.x - x, r.y - y);
      if (r === b.own || r.state !== 'in' || d > b.blast + RAIDER_R || (b.own.sentry && r.sentry) || sameCrew(b.own, r) || blocked({ x, y }, r)) continue;
      const crit = r === direct && critOf(b, r, true);
      drainTo(src, b, landed(r, b.own, b.dmg * (1 - 0.5 * Math.min(1, d / b.blast)) * (1 - ((GEAR[r.kit.armor] || {}).blastproof || 0)) * (crit ? b.W.crit.mult : 1), src, b.shred || 1, crit));
    }
  }
  // a shot or blast landing on r: [h, x, y, shooter, victim, damage, flags], flags: 1 a crit, 2 it broke the rig's
  // armor, 4 it hit health, 8 it downed r. Returns the damage done
  function landed(r, own, d, src, shred, crit) {
    const ev = ['h', r.x | 0, r.y | 0, own.id, r.id, 0, 0]; events.push(ev);
    const ar0 = r.sentry ? 0 : r.ar, done = hurt(r, d, src, shred);
    ev[5] = Math.max(1, Math.round(done));
    ev[6] = (crit ? 1 : 0) | (ar0 > 0 && r.ar <= 0 ? 2 : 0) | (!r.sentry && ar0 < done * shred ? 4 : 0) | (r.state !== 'in' ? 8 : 0);
    if (crit && own.log) own.log.crits++;
    return done;
  }
  // is this hit a crit? Every gun has its own rule (CRIT_RULES in gear.js): the pistol's is a shot through the core
  // (or fired on a precision lock), the others' are about where you stand, what the shot did on its way, or the state
  // the target is in. The Seal never crits; a bot's crit on a person lands only some of the time
  function critOf(b, r, direct = false) {
    if (b.own.sentry) return false;
    const on = b.W.crit ? b.W.crit.on : 'core', A = S.CRIT_AT;
    let hit = false;
    if (on === 'core') {
      if (b.W.pellets || b.blast) return false;
      if (b.crit) return true;
      const sp = Math.hypot(b.vx, b.vy) || 1;
      hit = Math.abs((r.x - b.x) * b.vy - (r.y - b.y) * b.vx) / sp <= S.CRIT.core;
    } else if (on === 'sustain') {   // counted on the shooter: hits in a row on the same target
      const st = b.own.streak;
      if (st && st.id === r.id && time - st.t <= A.sustain.gap) { st.n++; st.t = time; } else b.own.streak = { id: r.id, n: 1, t: time };
      hit = b.own.streak.n >= A.sustain.hits;
    } else if (on === 'close') hit = flown(b) <= A.close;
    else if (on === 'far') hit = flown(b) >= A.far;
    else if (on === 'bank') hit = b.banked > 0;
    else if (on === 'direct') hit = direct;
    else if (on === 'pinned') hit = inWall(r.x, r.y, RAIDER_R + A.pinned);
    else if (on === 'exposed') hit = !(r.ar > 0);
    else if (on === 'flank') { const sp = Math.hypot(b.vx, b.vy) || 1; hit = (b.vx * Math.cos(r.aim) + b.vy * Math.sin(r.aim)) / sp > A.flank; }
    return hit && (!b.own.bot || r.sentry || asBot(r) || random() < VS_HUMAN.crit);
  }
  const flown = b => (b.far ?? S.REACH) + 12 - b.life * b.W.speed;   // how far a shot has come from its shooter (along its path)
  // combos (COMBOS in gear.js): a shot that banks off a wall or goes through a rig lands harder, the first time of each
  function charge(b, bank) {
    const c = b.cx;
    if (bank) {
      if ((b.banked = (b.banked || 0) + 1) > 1 || !c) return;
      if (c.spall) b.shred *= S.COMBO.boost;
      if (c.backwash) b.drain *= S.COMBO.boost;
      if (c.airburst) b.blast = Math.round(b.blast * S.COMBO.blast);
      if (c.pinball) b.pierce++;
    } else {
      if ((b.thru = (b.thru || 0) + 1) > 1 || !c) return;
      if (c.breach) b.shred *= S.COMBO.boost;
      if (c.thread) b.drain *= S.COMBO.boost;
      if (c.pinball) b.bounce++;
    }
  }
  // a fresh relic out of a vault: usually one this person is still missing, from the set they're closest to finishing
  function relicFor(p, sure = false) {
    const owned = r => p.have.includes(r) || p.relics.includes(r);
    const missing = p.have ? RELICS.filter(r => !owned(r)) : [];
    if (!missing.length || !(sure || random() < VAULT_BIAS)) return pick(RELICS);
    const got = set => set.relics.filter(owned).length, open = S.ARCHIVE.filter(set => got(set) < set.relics.length);
    const best = Math.max(...open.map(got));
    return pick(open.filter(set => got(set) === best).flatMap(set => set.relics.filter(r => !owned(r))));
  }

  // ---------- the city: built once ----------
  function makeCity() {
    const city = generateCityWalls(half, random);
    walls = city.walls; districtsOf = city.districts;
    const at = S.districtLookup(districtsOf); districtAt = pt => at(pt.x, pt.y);
  }
  // build the city here (the tests, the tools)
  function start() { makeCity(); finish(null); }
  // build it with the navigation mesh made on another thread (the server: a big city's mesh takes a while)
  async function startOffThread() {
    makeCity();
    if (!buildNav) return finish(null);
    const { pos, idx } = navGeometry(walls, size);
    const b = building = {};
    let bytes = null;
    try { bytes = await buildNav(pos, idx, NAV); } catch (err) { console.error('navmesh worker:', err.message || err); }
    if (building !== b) return;   // (disposed meanwhile)
    building = null; finish(bytes);
  }
  function finish(bytes) {
    buildWorld(bytes);
    placeCrates();
    sentries = [];
    const nS = withSeal ? Math.round(size * size / 1e6 * SEAL.per) : 0;
    const posts = postsFor(nS);
    strikes = []; flares = []; drops = [];
    for (let i = 0, made = 0; made < nS; i++) {   // a post gets one kind; hounds come in a pack
      const kind = pickKind(), cfg = KINDS[kind], n = Math.min(nS - made, Math.round(rand(...(cfg.pack || [1, 1]))));
      for (let j = 0; j < n; j++) { const t = makeSentry(posts[i] || null, null, false, kind); if (t) { t.pack = i; sentries.push(t); } }
      made += Math.max(1, n);
    }
    if (withSeal) spawnWarden();
    C.place();
    pads = []; const nP = Math.max(4, Math.round(size * size / PADS.area));
    for (let i = 0; i < nP; i++) placePad(i, true);
    ver.items++; ver.crates++; ver.pads++; ver.feed++;
    onWalls(walls, districtsOf);
    indexUnits();   // (deploy looks for the sentries in the grid)
    population();
  }
  // crates stand against anything solid (most often a block); a share of them are vaults, spread over the city
  function placeCrates() {
    crates = []; crateGrid.clear();
    const nC = Math.round((half * half) / CRATE_AREA), bs = walls.filter(w => !S.seeThrough(w) || w.k === 'b');
    for (let i = 0; i < nC * 6 && crates.length < nC; i++) {
      const b = pick(bs), side = Math.floor(rand(0, 4));
      const c = b ? [{ x: b.x + rand(0, b.w), y: b.y - 20 }, { x: b.x + rand(0, b.w), y: b.y + b.h + 20 }, { x: b.x - 20, y: b.y + rand(0, b.h) }, { x: b.x + b.w + 20, y: b.y + rand(0, b.h) }][side]
        : { x: rand(-half, half), y: rand(-half, half) };
      if (inWall(c.x, c.y, 14) || Math.abs(c.x) > half - 30 || Math.abs(c.y) > half - 30 || crateGrid.each(c.x, c.y, 100, o => dist2(o, c) < 100 * 100)) continue;
      const cr = { id: crates.length, x: c.x, y: c.y, open: false, t: 0, claim: 0, claimT: 0, openT: 0, back: 0 };
      crates.push(cr); crateGrid.add(cr);
    }
    const nV = Math.max(crates.length ? 1 : 0, Math.round(crates.length * VAULT_SHARE)), apart = size / Math.sqrt(Math.max(1, nV)) * 0.6;
    const vs = [];
    for (const c of [...crates].sort(() => random() - 0.5)) {
      if (vs.length >= nV) break;
      if (vs.every(v => dist(v, c) > apart)) vs.push(c);
    }
    for (const c of crates) if (vs.length < nV && !c.vault && !vs.includes(c)) vs.push(c);
    for (const v of vs) v.vault = true;
  }
  // a few crates fill up again a while after they're opened, once nobody's there to see it
  function refillCrates() {
    for (const c of crates) {
      if (!c.open || time - c.openT < c.back || rigWithin(c, 400)) continue;
      Object.assign(c, { open: false, t: 0, claim: 0, by: null, loud: false }); c.dirty = true; ver.crates++;
    }
  }

  // ---------- extraction pads: each announced, open a while, then shut and somewhere else in the city ----------
  function placePad(i, first) {
    const n = Math.max(4, Math.round(size * size / PADS.area)), apart = size / Math.sqrt(n) * 0.6, lim = half * 0.92;
    let spot = null;
    for (let k = 0; k < 24 && !spot; k++) {
      const s = freeSpot(rand(-lim, lim), rand(-lim, lim), PAD_R);
      if (pads.every((d, j) => !d || j === i || dist(d, s) > apart) || k === 23) spot = s;
    }
    const at = first ? time + rand(-PADS.open[0], PADS.warn) : time + PADS.warn + rand(...PADS.gap);
    pads[i] = { x: spot.x, y: spot.y, open: false, at, closeAt: Math.max(at, time) + rand(...PADS.open), call: null, cool: 0, arm: 0 };
    ver.pads++;
  }
  function updatePads() {
    for (let i = 0; i < pads.length; i++) {
      const d = pads[i];
      if (!d.open && time >= d.at && time < d.closeAt) {
        d.open = true; ver.pads++; say('EXTRACTION PAD OPEN', d);
        near(d.x, d.y, T.FEED_R, b => { if (b.bot && !b.sentry && !sidearm(b.kit.weapon)) shaveCalm(b, CALM_BREAK.padOpen); });
      }
      if (time >= d.closeAt && !d.call) {   // (a lift on its way still comes)
        endCall(d, []);
        if (evac) { if (d.open) { d.open = false; ver.pads++; } } else placePad(i, false);
      }
    }
    if (evac && !evac.shut && time >= evac.closeAt && !pads.some(d => d.call)) {
      // the last lift has gone: whoever is still in the city is left there
      evac.shut = true; say('THE CITY IS CLOSED');
      for (const p of raiders()) killRaider(p, null);
    }
  }
  // a deploy: the city evacuates. Every pad opens now (at most `secs` from now they all shut, together) and no
  // pad moves again; no new drones go in. A rig still in the field when the pads shut is lost to the city.
  function evacuate(secs) {
    if (evac) return evac.closeAt - time;
    evac = { closeAt: time + clamp(secs, EXTRACT + 5, 255), shut: false };   // (a lift's worth at least; at most what a pad's countdown shows)
    for (const d of pads) {
      if (d.call) continue;   // a lift already called keeps its own clock
      d.at = Math.min(d.at, time); d.closeAt = evac.closeAt; d.cool = 0;
      if (!d.open) { d.open = true; ver.pads++; }
    }
    ver.pads++;
    say(`EVACUATION: EVERY PAD CLOSES IN ${Math.round(evac.closeAt - time)}S`);
    return evac.closeAt - time;
  }
  // the lift: a rig on an open pad calls it (rigs and the Seal nearby hear it), and every rig still on the pad
  // EXTRACT seconds later leaves with what it carries
  function updateCalls() {
    for (const p of rs) { p.ext = 0; p.holding = null; }
    for (const d of pads) {
      if (!d.open) continue;
      const on = [];
      near(d.x, d.y, PAD_R, p => { if (!p.sentry && p.state === 'in' && dist(p, d) < PAD_R) on.push(p); });
      if (!d.call) {
        if (d.closeAt - time < EXTRACT + 0.5) continue;   // too late for a lift here: it's about to shut
        d.arm = on.length ? (d.arm || 0) + DT : 0;   // a rig has to stand on it a moment: walking across doesn't call it
        if (on.length && d.arm >= CALL_ARM && time >= (d.cool || 0)) {
          d.call = { t: time, n: 0, held: new Set(), hits: 0, downed: 0, seal: null, firstHit: null, hurt: new Set(), on: new Map() };
          ver.pads++;
          say(`${on[0].name} CALLED THE LIFT`, d); if (on[0].log) on[0].log.called++;
          // the Seal answers some lifts: a sentry sent to the pad, for a while
          if (withSeal && director.intensity(on[0]) <= DIRECTOR.hush && !near(d.x, d.y, 480, q => q.sentry && q.state === 'in') && random() < SEAL.respond) {   // (not for a rig that's just been through a fight: the Director's call)
            const s = makeSentry(null, answerSpawn(d), false, pickKind(['watcher', 'hound', 'lancer']));
            if (s) { s.home = { x: d.x, y: d.y }; s.alert = { x: d.x, y: d.y, t: time }; s.lift = true; s.until = time + SEAL.answer; sentries.push(s); units.add(s); }
          }
        }
      }
      if (!d.call) continue;
      const c = d.call, left = time - c.t;
      if (left >= c.n) {   // the lift's coming: loud, the Seal hears it far off; for a rig just through a fight the Director hushes it to
        c.n++;           // an ordinary noise (only sentries near their own posts hear it, and don't come running as for a lift)
        const hush = on.some(p => director.intensity(p) > DIRECTOR.hush);
        noise.push(hush ? { x: d.x, y: d.y, t: time, who: on[0] || null } : { x: d.x, y: d.y, t: time, who: on[0] || null, loud: SEAL.call, lift: true });
      }
      for (const p of on) { p.ext = left; p.holding = c; c.held.add(p); c.on.set(p, left); if (p.log) p.log.held += DT; }
      if (c.seal === null && near(d.x, d.y, SEAL.W.range, q => q.sentry && q.state === 'in' && dist(q, d) < SEAL.W.range)) c.seal = +left.toFixed(1);
      if (left >= EXTRACT) { for (const p of on) extract(p); endCall(d, on); d.cool = time + 3; d.arm = 0; ver.pads++; }
    }
  }
  function endCall(d, rode) {
    const c = d.call; d.call = null; if (!c) return;
    const held = [...c.held];
    calls.push({ callT: +c.t.toFixed(1), held: held.length, people: held.filter(p => !p.bot).length, rode: rode.length, peopleRode: rode.filter(p => !p.bot).length,
      hits: c.hits, firstHit: c.firstHit, downed: c.downed, seal: c.seal, gaveUp: held.filter(p => p.state === 'in' && !rode.includes(p)).length,
      quits: held.filter(p => !p.bot && p.state === 'in' && !rode.includes(p)).map(p => ({ waited: +(c.on.get(p) || 0).toFixed(1), hurt: c.hurt.has(p), salvage: p.salvage })) });
  }
  // a drone leaves the city with what it carries
  function extract(p, bonus = 0) {
    const mats = p.mats || [], matVal = mats.reduce((sum, id) => sum + S.matPay(id, p.side), 0);
    p.salvage += bonus; const rawSalvage = p.salvage; p.banked = rawSalvage + matVal; p.bankedRelics = p.relics.length; p.bankedMats = mats.length; p.bankedCores = p.cores || 0;
    p.carry = keepable(p.kit); p.carryTiers = keepableTiers(p.kit, p.tiers); p.modPick = null;
    bountyCheck(p, 'out');
    C.out(p);
    const j = p.job;
    if (j && p.jobDone && p.jobPaid < j.pay) { const rest = j.pay - p.jobPaid; p.jobPaid = j.pay; p.bounty += rest; events.push(['J', p.id, rest, j.name, 'rest', j.tier]); }
    if (j && p.jobDone && S.TIERS[j.tier]?.cores) { p.bankedCores += S.TIERS[j.tier].cores; }
    if (j && p.jobDone && S.TIERS[j.tier]?.relic) {
      const r = relicFor(p, true); p.relics.push(r); p.bankedRelics = p.relics.length;
      events.push(['p', p.id, `BOUNTY RELIC: ${r}`, '#bfe8ff']);
    }
    p.cargo = [];
    events.push(['e', p.id, rawSalvage, p.relics, p.carry, mats, p.carryTiers, p.bankedCores]);
    endLife(p, 'out');
    say(`${p.name} EXTRACTED${p.banked ? ' WITH ' + p.banked + ' SALVAGE' : ''}`, p);
    offField(p, 'out');
  }

  // ---------- the Seal's sentries ----------
  // Slow quarantine drones guarding the loot: each keeps watch over a post (a vault, else a crate), goes to look at what
  // it hears (a gunshot, a vault being cracked, a called lift), and fires on any rig it sees. With no rig anywhere near
  // it stands still. One of them is the Warden, who's back a while after going down, at another vault.
  function postsFor(n) {
    const vaults = crates.filter(c => c.vault).sort(() => random() - 0.5), rest = crates.filter(c => !c.vault).sort(() => random() - 0.5);
    const out = [...vaults];
    for (const c of rest) { if (out.length >= n) break; if (out.every(o => dist2(o, c) > 500 * 500)) out.push(c); }
    for (const c of rest) { if (out.length >= n) break; if (!out.includes(c)) out.push(c); }
    return out.slice(0, n);
  }
  function makeSentry(post, atSpot = null, elite = false, kind = 'watcher') {
    const id = sentryIds.take(); if (!id) return null;
    const cfg = elite ? WARDEN : KINDS[kind], lim = half * 0.8;
    const at = atSpot || (post ? roomAt(post, elite) : freeSpot(rand(-lim, lim), rand(-lim, lim), 20));
    const name = elite ? S.WARDEN_NAMES[(seed + wardens) % S.WARDEN_NAMES.length] : 'A SENTRY';
    const t = { id, sentry: true, elite, kind: elite ? 'watcher' : kind, flank: random() < 0.5 ? 1 : -1, chargeT: 0, lobT: 0, rallyT: -9, bot: true, name, state: 'in', x: at.x, y: at.y, lx: at.x, ly: at.y, home: { x: at.x, y: at.y }, post,
      hp: cfg.hp, hpMax: cfg.hp, ar: 0, kit: { weapon: '', armor: '', gadget: '' }, W: cfg.W, aim: random() * 6.28, cool: 0, acq: 0, tgt: null, alert: null, goal: null, goalT: 0,
      path: null, think: 0, strafe: 1, hurtT: -9, hitT: -9, lastHurtBy: null, kills: 0, bounty: 0, dx: 0, dy: 0, deadT: 0, awake: false };
    if (phys) t.col = S.addDrone(phys, t.x, t.y, t);
    return t;
  }
  // a spot by a post with room: the first at least SPACE.sentry from every sentry (else the roomiest), looking a little
  // wider each try, so a lone sentry stands where it always did and a second one (a pack, the Warden) steps aside
  const packMate = (o, post, elite) => !elite && !o.elite && o.post === post;   // a pack holds a post together: closer, but not on top of each other
  function roomAt(post, elite = false) {
    let best = null, bd = -1;
    for (let i = 0; i < 14; i++) {
      const w = 60 + i * 6, s = freeSpot(post.x + rand(-w, w), post.y + rand(-w, w), 20);
      let m = Infinity; for (const o of sentries) if (o.state === 'in') m = Math.min(m, dist(o, s) * (packMate(o, post, elite) ? T.SPACE.sentry / T.SPACE.pack : 1));
      if (m >= T.SPACE.sentry) return s;
      if (m > bd) { bd = m; best = s; }
    }
    return best;
  }
  // personal space: a way out from the units within r that `from` says to keep clear of, stronger the closer they are
  function spread(u, r, from) {
    let sx = 0, sy = 0;
    near(u.x, u.y, r, o => {
      if (o === u || o.state !== 'in' || !from(o)) return;
      const ox = u.x - o.x, oy = u.y - o.y, d = Math.hypot(ox, oy);
      if (d >= r) return;
      if (d < 0.01) { const a = (u.id * 2.4) % 6.28; sx += Math.cos(a); sy += Math.sin(a); return; }
      const f = 1 - d / r; sx += ox / d * f; sy += oy / d * f;
    });
    return [sx, sy];
  }
  function spawnWarden() {
    const vs = crates.filter(c => c.vault && !rigWithin(c, WARDEN.sight + 400));
    const post = pick(vs.length ? vs : crates.filter(c => c.vault));
    if (!post) return;
    const t = makeSentry(post, null, true); if (!t) return;
    sentries.push(t); units.add(t); wardens++; wardenT = null;
    say(`${t.name} IS GUARDING A VAULT`);
  }
  // where a sentry answering a lift comes from: a few hundred units off the pad, out of every rig's sight
  function answerSpawn(d) {
    let best = null, bs = -Infinity;
    for (let i = 0; i < 16; i++) {
      const s = freeSpot(d.x + rand(-420, 420), d.y + rand(-420, 420), 20), r = nearestRig(s, 700), m = r ? dist(r, s) : 700;
      const score = (m < SEAL.sight + 150 ? -1e5 : 0) + m - dist(d, s) * 0.5;
      if (score > bs) { bs = score; best = s; }
    }
    return best;
  }
  function removeSentry(t) {
    dropDrone(t); t.state = 'gone';
    sentries.splice(sentries.indexOf(t), 1); sentryIds.give(t.id);
  }
  // once a second: the Seal sends a new sentry to a post that lost one (out of sight of every rig), the lift answers go
  // home, and the Warden is back when it's time
  function sealUpkeep() {
    if (!withSeal) return;
    for (const t of [...sentries]) {
      if (t.until && time > t.until && (t.state !== 'in' || !t.tgt)) { removeSentry(t); continue; }
      if (t.state === 'in' || t.elite || t.until) continue;
      if (time - t.deadT < SEAL.respawn || rigWithin(t.home, SEAL.sight + 250)) continue;
      Object.assign(t, { x: t.home.x, y: t.home.y, lx: t.home.x, ly: t.home.y, hp: cfgOf(t).hp, hpMax: cfgOf(t).hp, state: 'in', tgt: null, alert: null, goal: null, path: null, chargeT: 0, act: null, lungeN: 0, mx: 0, my: 0 });
      t.col = S.addDrone(phys, t.x, t.y, t);
    }
    if (wardenT !== null && time >= wardenT) {
      for (const t of [...sentries]) if (t.elite && t.state !== 'in') removeSentry(t);
      spawnWarden();
    }
  }
  function damageSentry(t, d, src) {
    if (t.state !== 'in') return 0;
    if (src && src.rigModFx && src.rigModFx.sealDmg > 1) d *= src.rigModFx.sealDmg;
    t.hp -= d; t.hurtT = t.hitT = time; t.awake = true;
    if (t.act === 'flare' && (t.flareHurt += d) >= FLARE.stagger && t.hp > 0) { calmDown(t); t.flareT = time + 4; events.push(['F', t.x | 0, t.y | 0, 3, t.id, 0]); }   // shot off its flare
    if (src && src.log) { src.log.dealt += d; src.log.hits++; }
    if (src && src.state === 'in' && !src.sentry) { if (!t.tgt) t.acq = 0; t.tgt = src; t.lastHurtBy = src; t.alert = { x: src.x, y: src.y, t: time }; }
    if (t.hp <= 0) {
      t.state = 'dead'; t.deadT = time; t.tgt = null; t.chargeT = 0; t.act = null; t.lungeN = 0; dropDrone(t); if (src && src.log) src.log.sentries++;
      if (src && !src.sentry) {
        src.sentriesDowned = (src.sentriesDowned || 0) + 1;
        if (t.elite) src.wardensDowned = (src.wardensDowned || 0) + 1;
        bountyCheck(src, 'sentry'); shaveCalm(src, 0, true); onKillPerks(src);
      }
      const svMul = (src && src.rigModFx && src.rigModFx.salvage) || 1;
      if (t.elite) {   // the Warden: its core, boss-only Seal gear, heavy salvage and 2 Seal Cores, told to the whole city
        say(`${src ? src.name : 'THE CITY'} DOWNED ${t.name}`);
        addItem(t.x - 16, t.y, 'm', 'warden_core');
        addItem(t.x + 16, t.y, 'g', pick(S.BOSS_GEAR), '', 2);
        addItem(t.x, t.y + 16, 's', Math.round(rand(...WARDEN.salvage) * svMul), 'sentry');
        addItem(t.x, t.y - 16, 'c', 2);
        events.push(['X', t.x | 0, t.y | 0, src ? src.id : 0, t.id, t.name]);
        wardenT = time + T.WARDEN_BACK;
      } else {
        const cfg = cfgOf(t);
        addItem(t.x, t.y, 's', Math.round(rand(...cfg.salvage) * svMul * (t.dropped ? FLARE.pay : 1)), 'sentry');
        if (!t.dropped && random() < (cfg.coreChance ?? 0.4)) addItem(t.x + rand(-14, 14), t.y + rand(-14, 14), 'c', 1);
        events.push(['X', t.x | 0, t.y | 0, src ? src.id : 0, t.id]);
      }
    }
    return d;
  }
  // a sentry that sees a rig calls the ones near it (a pack always hears its own)
  function rally(t, f) {
    if (time - t.rallyT < SEAL.rally) return;
    t.rallyT = time;
    near(t.x, t.y, SEAL.link, o => {
      if (!o.sentry || o === t || o.state !== 'in' || o.tgt) return;
      if (o.pack !== t.pack && dist(o, t) > SEAL.link) return;
      o.alert = { x: f.x, y: f.y, t: time }; o.awake = true; o.seen = { x: f.x, y: f.y, t: time };
    });
  }
  // the flare: a watcher on its post that spots a rig (not one already answering a call, or a dropped one), when no
  // flare has gone up near here lately
  const canFlare = t => !t.elite && !t.dropped && !t.lift && time >= (t.flareT || 0) && !flares.some(f => time - f.t < FLARE.every && dist2(f, t) < FLARE.area * FLARE.area);
  function flare(t) {
    const f = t.tgt && t.tgt.state === 'in' ? t.tgt : null; if (!f) return;
    t.flareT = time + FLARE.every;
    flares = flares.filter(o => time - o.t < FLARE.every); flares.push({ x: t.x, y: t.y, t: time });
    events.push(['F', t.x | 0, t.y | 0, 1, t.id, FLARE.lit]);
    let came = 0;   // every sentry in reach comes (not the Warden: it keeps its vault)
    near(t.x, t.y, FLARE.r, o => {
      if (!o.sentry || o === t || o.elite || o.state !== 'in') return;
      if (o.tgt) { if (o.tgt === f) came++; return; }
      o.alert = { x: f.x, y: f.y, t: time }; o.seen = { x: f.x, y: f.y, t: time }; o.awake = true; o.lift = true; came++;   // (lift: answering a call, out past its leash)
    });
    const live = sentries.filter(o => o.dropped && o.state === 'in').length + drops.length;
    const n = came < FLARE.few ? Math.min(FLARE.drop, FLARE.max - live) : 0, pack = 'drop' + ++dropN;
    for (let i = 0; i < n; i++) {   // not enough came: a drop, round the rig
      const a = random() * 6.283, r = rand(...FLARE.near), s = freeSpot(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, 20);
      drops.push({ x: s.x, y: s.y, at: time + FLARE.land, to: f, pack });
      events.push(['F', s.x | 0, s.y | 0, 2, Math.round(FLARE.land * 10), 60]);
    }
    if (areas) areas.hot(f.x, f.y, FLARE.lit, time, FLARE.hot);   // looters path round it
    near(t.x, t.y, FLARE.seen, b => { if (b.bot && !b.sentry && b !== f && b.state === 'in') remember(b, f, f.x, f.y, 'heard'); });   // and every bot that saw it go up knows who it's on
  }
  function landDrops() {
    if (!drops.length) return;
    drops = drops.filter(d => {
      if (time < d.at) return true;
      const s = makeSentry(null, { x: d.x, y: d.y }, false, pickKind(['watcher', 'hound']));
      if (s) {
        const to = d.to.state === 'in' ? d.to : null, at = to ? { x: to.x, y: to.y } : { x: d.x, y: d.y };
        Object.assign(s, { dropped: true, pack: d.pack, home: { x: d.x, y: d.y }, until: time + FLARE.stay, awake: true, lift: true, alert: { ...at, t: time }, seen: { ...at, t: time } });
        sentries.push(s); units.add(s);
      }
      return false;
    });
  }
  // a mortar's shell: the spot shows to the phones near it, then it lands
  // a shell on its way to (x, y): the spot shows to the phones near it (a ring closing in), then it lands
  function strike(own, x, y, delay, r, dmg) {
    if (areas && own.sentry) areas.hot(x, y, delay + AVOID.shelled, time, r + 20);
    strikes.push({ id: ++strikeN, x, y, t0: time, t: time + delay, r, dmg: dmg * (own.sentry ? SEAL_DMG : DMG), own });
    events.push(['m', x | 0, y | 0, Math.round(delay * 10), r, own.id]);
  }
  // a line of n shells from one step short of `at`, walking on away from `from`, each landing gap after the last
  function shellLine(own, from, at, L) {
    const d = Math.hypot(at.x - from.x, at.y - from.y) || 1, ux = (at.x - from.x) / d, uy = (at.y - from.y) / d;
    for (let i = 0; i < L.n; i++) strike(own, at.x + ux * (i - 1) * L.step, at.y + uy * (i - 1) * L.step, L.delay + i * L.gap, L.r, L.dmg);
  }
  // a mortar's salvos go round: a bracket (one on the spot, one either side across the way the rig is going, a beat
  // later, so stepping aside isn't enough); one on the spot and one where the rig is heading; a line walking through it.
  // A rig it (or a sentry spotting for it) can see, it leads: the first shell lands about where the rig will be
  function lob(t, at) {
    const L = cfgOf(t).lob, a = random() * 6.28, m = random() * L.scatter, f = t.tgt || t.spotted;
    const vx = f ? (f.x - (f.lx ?? f.x)) / DT : 0, vy = f ? (f.y - (f.ly ?? f.y)) / DT : 0;
    const x = at.x + vx * L.delay * L.lead + Math.cos(a) * m, y = at.y + vy * L.delay * L.lead + Math.sin(a) * m;
    const k = L.salvo ? (t.salvo = (t.salvo || 0) + 1) % 3 : 1;
    if (k === 0) shellLine(t, t, { x, y }, { ...L, ...L.line });
    else if (k === 1 && L.bracket) {
      strike(t, x, y, L.delay, L.r, L.dmg);
      const sp = Math.hypot(vx, vy), B = L.bracket;   // across its way; standing still, across the line from the mortar
      let px = -vy / sp, py = vx / sp;
      if (!(sp > 20)) { const d = Math.hypot(x - t.x, y - t.y) || 1; px = -(y - t.y) / d; py = (x - t.x) / d; }
      for (const sg of [1, -1]) strike(t, x + px * sg * L.r * B.spread, y + py * sg * L.r * B.spread, L.delay + B.after, L.r * B.r, L.dmg);
    } else {
      strike(t, x, y, L.delay, L.r, L.dmg);
      const a2 = random() * 6.28;   // the second: where the rig it sees will be by then, or (shelling blind) off to one side
      if (k === 2 && f) strike(t, f.x + vx * (L.delay + L.pair), f.y + vy * (L.delay + L.pair), L.delay + L.pair, L.r, L.dmg);
      else if (k === 2) strike(t, x + Math.cos(a2) * L.r * 1.3, y + Math.sin(a2) * L.r * 1.3, L.delay + L.pair, L.r, L.dmg);
    }
    noise.push({ x: t.x, y: t.y, t: time, who: t }); t.lobAt = time;
    t.lobT = time + L.every * rand(0.85, 1.15) * (k !== 1 ? L.salvo || 1 : 1);
  }
  // ---------- the Seal's moves ----------
  // A big move is wound up where everyone can see it (the phones draw it from Sentry.ch): the sentry stands still, its aim
  // swinging after the target only as fast as `turn`, and then lets go down the line it showed
  function windUp(t, act, secs, turn) { t.act = act; t.chargeT = time + secs; t.chargeS = time; t.turn = turn; }
  const calmDown = t => { t.chargeT = 0; t.act = null; };
  function release(t, cfg) {
    const k = t.act; calmDown(t);
    if (k === 'shot') {   // a lancer's shot; it moves off to a new angle after, and sometimes a quick second one follows first
      fire(t, cfg.W, t.aim); t.shiftT = time + (cfg.shift || 0);
      if (cfg.double && t.tgt && random() < cfg.double.p) windUp(t, 'tap', cfg.double.charge, cfg.turn);
    } else if (k === 'tap') { fire(t, cfg.double.W, t.aim); t.cool += cfg.double.rest; }
    else if (k === 'fan') { const F = cfg.fan; for (let i = 0; i < F.n; i++) fire(t, F.W, t.aim + (i - (F.n - 1) / 2) * F.gap); t.cool = F.rest; }
    else if (k === 'lance') fire(t, cfg.pattern.lance.W, t.aim);
    else if (k === 'flare') flare(t);
    else if (k === 'pounce') { t.lungeN = cfg.pounce.steps; t.lungeX = Math.cos(t.aim); t.lungeY = Math.sin(t.aim); }
  }
  // the Warden's fight (WARDEN.pattern): its phase from its health, a slam for whoever comes close, and a pattern in turn
  function wardenAct(t, cfg, f, d) {
    const P = cfg.pattern; if (!P) return;
    const ph = t.hp > t.hpMax * P.phases[0] ? 1 : t.hp > t.hpMax * P.phases[1] ? 2 : 3;
    if (ph > (t.phase || 1)) {
      t.phase = ph; t.patT = Math.min(t.patT || 0, time + 1);
      say(ph === 2 ? `${t.name}: BARRAGE ARMED` : `${t.name}: LOCKDOWN`, t);
      if (ph === 3 && !t.called) {   // its hounds, once: they go home (or away) when it's over
        t.called = true;
        for (let i = 0; i < P.hounds.n; i++) {
          const h = makeSentry(t.post, freeSpot(t.x + rand(-90, 90), t.y + rand(-90, 90), 20), false, 'hound'); if (!h) break;
          Object.assign(h, { pack: t, home: { x: t.home.x, y: t.home.y }, until: time + P.hounds.life, awake: true, alert: { x: f.x, y: f.y, t: time } });
          sentries.push(h); units.add(h);
        }
      }
    }
    if (d < P.slam.within && time >= (t.slamT || 0)) {   // too close: the ground round it goes up
      strike(t, t.x, t.y, P.slam.delay, P.slam.r, P.slam.dmg);
      t.slamT = time + P.slam.cd; t.holdT = time + P.slam.delay;
    }
    if (!(t.patT > time - 5)) t.patT = time + P.first;   // a new fight: a moment before the first
    if (time < t.patT || time < (t.holdT || 0)) return;
    const turns = ph === 1 ? ['lance'] : ph === 2 ? ['lance', 'barrage'] : ['lance', 'barrage', 'cage'];
    const k = turns[(t.patN = (t.patN || 0) + 1) % turns.length];
    if (k === 'lance') windUp(t, 'lance', P.lance.charge, P.lance.turn);
    else if (k === 'barrage') shellLine(t, t, f, P.barrage);
    else {
      const C = P.cage, a0 = random() * 6.28;
      for (let i = 0; i < C.n; i++) strike(t, f.x + Math.cos(a0 + i * 6.283 / C.n) * C.ring, f.y + Math.sin(a0 + i * 6.283 / C.n) * C.ring, C.delay, C.r, C.dmg);
      strike(t, f.x, f.y, C.delay + C.mid.after, C.mid.r, C.mid.dmg);
    }
    if (k !== 'lance') noise.push({ x: t.x, y: t.y, t: time, who: t });
    t.patT = time + rand(...P.every) * (ph === 3 ? P.rage : 1);
  }
  function landStrikes() {
    if (!strikes.length) return;
    strikes = strikes.filter(k => {
      if (time < k.t) return true;
      blast({ blast: k.r, dmg: k.dmg, own: k.own, shred: 1, W: {} }, k.x, k.y, k.own);
      if (k.own.sentry) near(k.x, k.y, k.r + 160, r => { if (r.bot && !r.sentry && r.state === 'in') burnt(r, k); });
      noise.push({ x: k.x, y: k.y, t: time, who: k.own });
      return false;
    });
  }
  // a sentry steering by hand (in a fight it doesn't follow a path): if the way it wants runs into a wall it takes the
  // nearest way round that's clear, its strafe side first, and keeps to that side, so it never grinds along a wall
  const wayClear = (t, x, y) => !inWall(t.x + x * 24, t.y + y * 24, RAIDER_R + 2);
  function clearWay(t) {
    const l = Math.hypot(t.dx, t.dy); if (l < 0.05) return;
    const x = t.dx / l, y = t.dy / l;
    if (wayClear(t, x, y)) return;
    for (const a of [0.8, 1.57, 2.36]) for (const sg of [t.strafe, -t.strafe]) {
      const c = Math.cos(a * sg), sn = Math.sin(a * sg), rx = x * c - y * sn, ry = x * sn + y * c;
      if (wayClear(t, rx, ry)) { if (sg !== t.strafe) { t.strafe = sg; t.strafeT = time + 1.5; } t.dx = rx * l; t.dy = ry * l; return; }
    }
    t.dx = t.dy = 0;
  }
  // ---------- the Seal's squads (squad.js) ----------
  // every half second: the sentries on each rig are a squad; read the facts, plan, hand out roles
  function flankSpot(t, f, sq, cfg) {   // round the rig from where the squad's pinning gun stands, on this one's side
    const a = sq.pinA + t.flank * SQUAD.flankA, r = cfg.W.range * 0.7;
    const at = { x: f.x + Math.cos(a) * r, y: f.y + Math.sin(a) * r };
    return inWall(at.x, at.y, RAIDER_R + 4) ? freeSpot(at.x, at.y, 20) : at;
  }
  function planSquads() {
    const by = new Map();
    for (const t of sentries) {
      t.role = null;
      if (t.state !== 'in' || !t.awake) continue;
      const r = t.tgt && t.tgt.state === 'in' ? t.tgt : t.spotted && t.spotted.state === 'in' ? t.spotted : null;
      if (r) { if (!by.has(r)) by.set(r, []); by.get(r).push(t); }
      else t.squad = null;
    }
    for (const [r, ms] of by) {
      if (ms.length < 2) { ms[0].squad = null; continue; }
      const kindOf = t => t.elite ? 'warden' : t.kind;
      const guns = ms.filter(t => t.kind !== 'mortar'), sight = t => t.tgt === r && !blocked(t, r) && dist(t, r) < cfgOf(t).W.range * 1.1;
      const pins = guns.filter(t => t.kind !== 'hound' && sight(t));
      const pin = pins.sort((a, b) => dist(a, r) - dist(b, r))[0] || guns.filter(sight)[0];
      const pinA = pin ? Math.atan2(pin.y - r.y, pin.x - r.x) : Math.atan2(ms[0].y - r.y, ms[0].x - r.x);
      const flanked = guns.some(t => t !== pin && sight(t) && Math.abs(Math.atan2(Math.sin(Math.atan2(t.y - r.y, t.x - r.x) - pinA), Math.cos(Math.atan2(t.y - r.y, t.x - r.x) - pinA))) > SQUAD.flanked);
      const shelled = strikes.some(k => ms.includes(k.own) && dist2(k, r) < 200 * 200) || ms.some(t => t.kind === 'mortar' && time - (t.lobAt ?? -9) < 3);
      const pad = r.salvage > 0 ? nearPad(r) : null;
      const runner = !!pad && (r.bot ? r.act === 'extract' : dist(r, pad) < SQUAD.runner);
      const cutAt = pad ? (() => { const d = dist(r, pad) || 1, k = Math.min(SQUAD.cut, d * 0.5); return freeSpot(r.x + (pad.x - r.x) / d * k, r.y + (pad.y - r.y) / d * k, 20); })() : null;
      const prev = ms.find(t => t.squad?.rig === r)?.squad;
      const cut = !!cutAt && ms.some(t => prev?.roles?.get(t.id) === 'cut' && dist(t, cutAt) < 60);
      let hp = 0, hpMax = 0; for (const t of ms) { hp += t.hp; hpMax += t.hpMax; }
      const crew = { size: ms.length, gunners: guns.filter(t => t.kind !== 'hound').length, hounds: guns.filter(t => t.kind === 'hound').length,
        mortars: ms.length - guns.length, runner, hurt: !ms.some(t => t.elite) && hp < hpMax * SQUAD.hurt };
      const facts = { pinned: !!pin, flanked, shelled, cut };
      const steps = plan(facts, goalOf(crew), crew) || [];
      const rs = roles(steps, ms.map(t => ({ id: t.id, kind: kindOf(t), sight: sight(t) ? 1 : 0, d: dist(t, r), cutD: cutAt ? dist(t, cutAt) : undefined })));
      const sq = { rig: r, pinA, cutAt, roles: rs, plan: steps.map(a => a.name), facts };
      for (const t of ms) { t.squad = sq; t.role = rs.get(t.id) || null; }
    }
  }
  const turnTo = (from, to, step) => from + clamp(Math.atan2(Math.sin(to - from), Math.cos(to - from)), -step, step);
  function sentryThink(t) {
    if (t.state !== 'in') return;
    const cfg = cfgOf(t);
    if ((tick + t.id) % 15 === 0) t.awake = !!(t.tgt || t.alert || t.lift || t.chargeT || rigWithin(t, T.SLEEP));
    if (!t.awake) { t.dx = t.dy = 0; return; }   // nobody's near: it stands where it is
    const ready = loaded(t, cfg.W);
    const leashed = pt => dist(pt, t.home) < cfg.leash;
    if (time > t.think) {   // a few times a second: anything in sight? anything to hear?
      t.think = time + 0.25;
      const keep = t.tgt && t.tgt.state === 'in' && dist(t, t.tgt) < cfg.sight * 1.3 && !blocked(t, t.tgt) && (leashed(t.tgt) || time - t.hurtT < 3 || t.lift) && slotOpen(t, t.tgt) ? t.tgt : null;
      let best = keep, bd = keep ? dist(t, keep) * 0.8 : cfg.sight;
      near(t.x, t.y, cfg.sight, r => { if (r.sentry || r.state !== 'in') return; const d = dist(t, r); if (d < bd && slotOpen(t, r) && inView(t, r) && !blocked(t, r)) { best = r; bd = d; } });
      const h = t.raid, hOn = h && h.on && h.state === 'in';   // a pack sent at the hauler goes for it before any rig that isn't shooting back
      if (hOn && dist(t, h) * 0.5 < bd && time - t.hurtT > 3 && !blocked(t, h)) { best = h; bd = dist(t, h) * 0.5; }
      if (best !== t.tgt) { t.acq = 0; if (t.chargeT && !best) calmDown(t); }
      if (best && !t.tgt) rally(t, best);
      t.tgt = best;
      if (best) { t.alert = { x: best.x, y: best.y, t: time }; t.seen = { x: best.x, y: best.y, t: time }; }
      else if (hOn) t.alert = { x: h.x, y: h.y, t: time };
      else if (!t.alert || time - t.alert.t > 1) {
        let n = null, nd = Infinity;
        noiseGrid.each(t.x, t.y, Math.max(cfg.hear, SEAL.call, SEAL.vault), o => {
          if (o.who && o.who.sentry) return;
          const d = dist(o, t);
          if (d < (o.loud || cfg.hear) && (o.lift || leashed(o)) && d < nd) { nd = d; n = o; }
        });
        if (n) { t.alert = { x: n.x, y: n.y, t: time }; t.lift = !!n.lift; if (cfg.lob) t.seen = { x: n.x, y: n.y, t: time }; }
      }
      if (random() < 0.1 && time > (t.strafeT || 0)) { t.strafe = -t.strafe; t.strafeT = time + 0.8; }   // it changes sides now and then, not twice in a breath
    }
    let paceMul = 1;
    const hurtBad = t.hp < t.hpMax * SEAL.retreat && !t.elite;
    const lunging = t.lungeN > 0;
    if (lunging) { t.dx = t.mx = t.lungeX; t.dy = t.my = t.lungeY; paceMul = cfg.pounce.speed; t.path = null; }   // a hound's lunge: straight down the line it showed
    else if (t.tgt) {
      const f = t.tgt, d = dist(t, f) || 1, ux = (f.x - t.x) / d, uy = (f.y - t.y) / d;
      const role = t.elite ? null : t.role, sq = t.squad;
      if (t.chargeT || time < (t.holdT || 0)) { t.dx = t.dy = 0; }   // winding up a move: it stands still
      else if (role === 'fall') {   // the squad's badly hurt: back off toward the post, still shooting
        const hx = t.home.x - t.x, hy = t.home.y - t.y, hd = Math.hypot(hx, hy);
        if (hd > 40) { t.dx = hx / hd * 0.8 - uy * t.strafe * 0.3; t.dy = hy / hd * 0.8 + ux * t.strafe * 0.3; } else { t.dx = -ux; t.dy = -uy; }
        t.path = null; clearWay(t);
      } else if (sq && ((role === 'flank' && !cfg.flank) || role === 'cut')) {   // round to its side, or across its way out
        const at = role === 'cut' ? sq.cutAt : flankSpot(t, f, sq, cfg);
        if (at && dist(t, at) > 24) { if (S.walkBlocked(phys, t, at)) navTo(t, at); else { const gd = dist(t, at); t.dx = (at.x - t.x) / gd; t.dy = (at.y - t.y) / gd; t.path = null; clearWay(t); } }
        else { t.dx = -uy * t.strafe * 0.3; t.dy = ux * t.strafe * 0.3; t.path = null; clearWay(t); }   // there: hold it, drifting a little
      }
      else if (cfg.flank && !hurtBad) {   // hounds: close in from the side, each of a pack its own way round
        const a = Math.atan2(t.y - f.y, t.x - f.x) + t.flank * 0.9, gx = f.x + Math.cos(a) * cfg.flank, gy = f.y + Math.sin(a) * cfg.flank;
        const gd = Math.hypot(gx - t.x, gy - t.y) || 1;
        if (gd < 14) { t.dx = -uy * t.flank * 0.6; t.dy = ux * t.flank * 0.6; }   // there: keep circling, don't dither on the spot
        else if (S.walkBlocked(phys, t, { x: gx, y: gy })) { t.dx = ux; t.dy = uy; }   // a wall's in the way round: straight in
        else { t.dx = (gx - t.x) / gd; t.dy = (gy - t.y) / gd; }
        t.path = null; clearWay(t);
        if (random() < 0.01) t.flank = -t.flank;
      } else {   // hold off at range and drift sideways; badly hurt or too close for a lancer, back away toward the post
        const press = role === 'press' && !cfg.keep && !cfg.lob;   // (a lancer or a mortar presses by holding where it is)
        const want = hurtBad ? cfg.W.range * 1.1 : cfg.keep && d < cfg.keep ? cfg.keep + 60 : cfg.W.range * (press ? SQUAD.press : cfg.W.hold);
        const radial = clamp((d - want) / 60, -1, 1), side = cfg.keep ? (time < (t.shiftT || 0) ? 0.9 : 0.25) : 0.6;   // (a lancer that just fired moves off to a new angle)
        t.dx = ux * radial - uy * t.strafe * side; t.dy = uy * radial + ux * t.strafe * side; t.path = null;
        if (radial < 0 && hurtBad) { const hx = t.home.x - t.x, hy = t.home.y - t.y, hd = Math.hypot(hx, hy); if (hd > 40) { t.dx = t.dx * 0.5 + hx / hd * 0.5; t.dy = t.dy * 0.5 + hy / hd * 0.5; } }
        clearWay(t);
      }
    } else if (t.alert && time - t.alert.t < (t.lift ? 12 : 6) && !(cfg.lob && t.seen && dist(t, t.seen) < cfg.lob.range)) { navTo(t, t.alert); if (dist(t, t.alert) < 30) t.alert = null; }
    else if (cfg.lob && t.seen && time - t.seen.t < cfg.lob.memory) { t.dx = t.dy = 0; }   // a mortar stays put and shells the spot
    else {   // back to its post, and round it, slowly
      // a round of its post: on to the next stop a part-turn round it, a look about there, then on again
      paceMul = cfg.patrol; t.lift = false; t.alert = null;
      if (t.goal && time < t.waitT) { t.dx = t.dy = 0; t.aim = turnTo(t.aim, t.lookA, 1.2 * DT); }
      else {
        if (t.goal && (dist(t, t.goal) < 20 || time > t.goalT)) { t.goal = null; t.waitT = time + rand(1.2, 3); t.lookA = t.aim + rand(0.8, 2) * t.strafe; t.path = null; }
        if (!t.goal && time >= (t.waitT || 0)) {
          const r = cfg.guard * rand(0.55, 1);
          t.round = (t.round ?? random() * 6.28) + rand(0.9, 1.9) * t.flank;
          t.goal = freeSpot(t.home.x + Math.cos(t.round) * r, t.home.y + Math.sin(t.round) * r, 20); t.goalT = time + 10;
        }
        if (t.goal) navTo(t, t.goal); else t.dx = t.dy = 0;
      }
    }
    if (!lunging && !t.chargeT) {   // room from the others: the crowd's bend round them (worked out on last tick's way, so
      // turned onto this tick's), and a pack spread out about its post
      const w = t.want, v = t.avoid;
      if (v && w && (w.x || w.y) && (t.dx || t.dy)) {
        const da = Math.atan2(v.y, v.x) - Math.atan2(w.y, w.x), c = Math.cos(da), sn = Math.sin(da), k = Math.hypot(v.x, v.y) / (Math.hypot(w.x, w.y) || 1);
        const x = t.dx, y = t.dy; t.dx = (x * c - y * sn) * k; t.dy = (x * sn + y * c) * k;
      }
      let sx = 0, sy = 0;
      if (t.post && !t.elite) { const [px, py] = spread(t, T.SPACE.pack, o => o.sentry && packMate(o, t.post, false)); sx += px; sy += py; }
      if (sx || sy) { const l0 = Math.hypot(t.dx, t.dy); t.dx += sx * T.SPACE.w; t.dy += sy * T.SPACE.w; const l = Math.hypot(t.dx, t.dy), cap = Math.max(1, l0); if (l > cap) { t.dx *= cap / l; t.dy *= cap / l; } }
    }
    // it turns into its way a little at a time: no twitch when the path or its mind changes
    t.mx = (t.mx || 0) + (t.dx - (t.mx || 0)) * 0.3; t.my = (t.my || 0) + (t.dy - (t.my || 0)) * 0.3;
    if (!t.dx && !t.dy && Math.hypot(t.mx, t.my) < 0.05) t.mx = t.my = 0;
    Object.assign(t, S.moveDrone(phys, t.col, t.x, t.y, t.mx, t.my, SPEED * cfg.speed * paceMul, DT, half));
    t.cool -= DT;
    if (lunging && --t.lungeN === 0) {   // the lunge ends: the blast, if there's a rig to give it to
      const f = t.tgt;
      if (f && ready && dist(t, f) < cfg.W.range + RAIDER_R) { t.aim = Math.atan2(f.y - t.y, f.x - t.x); fire(t, cfg.W, t.aim); }
      t.pounceT = time + rand(...cfg.pounce.cd);
    }
    // a mortar shells where it last saw or heard a rig, over walls, out past its gun's range; with no rig of its own in
    // sight, one another sentry near it is fighting (its spotter) will do
    if (cfg.lob && !t.tgt && (tick + t.id) % 8 === 0) {
      t.spotted = null; let sd = Infinity;
      for (const o of sentries) {
        const r = o.tgt;
        if (o === t || o.state !== 'in' || !r || r.state !== 'in' || dist(o, t) > SEAL.link) continue;
        const d = dist(t, r); if (d > cfg.lob.min && d < cfg.lob.range && d < sd) { sd = d; t.spotted = r; }
      }
      if (t.spotted) { t.seen = { x: t.spotted.x, y: t.spotted.y, t: time }; t.awake = true; }
    } else if (t.tgt) t.spotted = null;
    if (cfg.lob && t.seen && time - t.seen.t < cfg.lob.memory && time >= t.lobT) {
      const spot = t.tgt || (t.spotted?.state === 'in' ? t.spotted : null) || t.seen, d = dist(t, spot);
      if (d > cfg.lob.min && d < cfg.lob.range) lob(t, spot);
    }
    if (t.tgt) {
      t.acq += DT;
      const f = t.tgt, lead = 0.5 * dist(t, f) / cfg.W.speed;
      const want = Math.atan2(f.y + (f.y - (f.ly ?? f.y)) / DT * lead - t.y, f.x + (f.x - (f.lx ?? f.x)) / DT * lead - t.x);
      if (t.chargeT) {   // winding up: what's coming shows, swinging slowly after the target; then it goes down that line
        t.aim = turnTo(t.aim, want, (t.turn || 1.6) * DT);
        if (time >= t.chargeT) release(t, cfg);
      } else if (!t.lungeN) {
        t.aim = want;
        const d = dist(t, f), can = t.acq >= cfg.acquire && time >= (t.holdT || 0);
        if (t.elite && can) wardenAct(t, cfg, f, d);
        if (t.chargeT || !can) { /* a pattern took this step */ }
        else if (cfg.flare && canFlare(t)) { windUp(t, 'flare', FLARE.charge, 0); t.flareHurt = 0; events.push(['F', t.x | 0, t.y | 0, 0, t.id, Math.round(FLARE.charge * 10)]); }
        else if (cfg.pounce && !hurtBad && d > cfg.pounce.min && d < cfg.pounce.within && time >= (t.pounceT ??= time + rand(1, 3)) && ready
          && !(t.pack !== undefined && sentries.some(o => o !== t && o.pack === t.pack && o.state === 'in' && (o.act === 'pounce' || o.lungeN > 0)))) windUp(t, 'pounce', cfg.pounce.charge, cfg.pounce.turn);
        else if (t.cool <= 0 && d < cfg.W.range + RAIDER_R && ready) {
          if (cfg.charge) windUp(t, 'shot', cfg.charge, cfg.turn);   // a lancer: one hard shot down its beam
          else {
            fire(t, cfg.W, t.aim);
            const B = cfg.burst;   // a watcher: bursts with a rest between, and now and then a fan of slow bolts across your way
            if (B) {
              if ((t.burstN = (t.burstN || 0) + 1) < B.n) t.cool = B.gap;
              else { t.burstN = 0; t.cool = B.rest; if (cfg.fan && (t.bursts = (t.bursts || 0) + 1) % cfg.fan.every === 0) windUp(t, 'fan', cfg.fan.charge, cfg.fan.turn); }
            }
          }
        }
      }
    } else if (t.chargeT) calmDown(t);
    else if (t.dx || t.dy) t.aim = turnTo(t.aim, Math.atan2(t.dy, t.dx), 5 * DT);   // it looks where it's going, turning to it
  }

  // ---------- the Director (director.js) ----------
  // once a second: people first (in a city of only bots, the bots); a rig left alone too long gets a bot drawn its way
  const COMPANY = Math.min(S.VIEW.short, S.VIEW.long) / 2;   // on screen on every device
  const drifting = b => b.drift && time < b.drift.until && b.drift.to.state === 'in';
  const spared = (o, by) => director.relaxing(o) && o.tgt !== by && o.foe !== by && by.lastHurtBy !== o;   // a rig having a breather: no new fights
  function direct() {
    const live = rs.filter(p => p.state === 'in'), people = live.filter(p => !p.bot);
    const who = people.length ? people : DIRECTOR.bots ? live : [];
    const lonely = director.tick(who, r => near(r.x, r.y, COMPANY * 1.5, o => !o.sentry && o !== r && o.state === 'in' && Math.abs(o.x - r.x) < COMPANY && Math.abs(o.y - r.y) < COMPANY), time, 1, people.length ? DIRECTOR.lonely : DIRECTOR.bots);
    for (const r of lonely) {
      let best = null, bd = Infinity;
      for (const b of live) {
        if (!b.bot || b === r || drifting(b) || (b.foe && b.foe.state === 'in') || b.act === 'extract' || b.act === 'flee' || b.act === 'camp') continue;
        const d = dist(b, r); if (d < DIRECTOR.send[0] || d > DIRECTOR.send[1]) continue;
        const sc = d * (calm(b) ? 0.7 : 1);   // (a calm one rather: company first, not a fight)
        if (sc < bd) { bd = sc; best = b; }
      }
      if (best) { best.drift = { to: r, until: time + DIRECTOR.drift }; director.sent(r, best); best.goalT = 0; }
    }
  }

  // ---------- bot raiders ----------
  // Each bot loots crates and gear near it, fights what it sees (keeping at range and strafing, running when badly
  // hurt), and after a while (or with a full bag) gets to a pad. A behavior tree picks which each tick; walking
  // anywhere follows a Recast path around the ruins.
  function navTo(b, goal) {
    b.navGoal = null;
    if (!goal) { b.dx = b.dy = 0; return; }
    let tgt = goal;
    const far = dist2(b, goal) > 900 || S.walkBlocked(phys, b, goal);
    // a bot hands where it's going to the crowd, and heads for the next corner of the crowd's path; it falls back to a
    // path of its own while the crowd has none, or has stopped getting it anywhere
    if (far && b.bot && crowd && time > (b.ownPathT ?? 0)) {
      b.navGoal = goal;
      const d = dist(b, goal);
      if (!b.navProg || dist2(b.navProg.goal, goal) > 1600) b.navProg = { goal: { x: goal.x, y: goal.y }, best: d, t: time };
      else if (d < b.navProg.best - 3) { b.navProg.best = d; b.navProg.t = time; }
      if (time - b.navProg.t > 1.5) { b.ownPathT = time + 3; b.navProg = null; b.navGoal = null; b.path = null; }   // getting nowhere: its own path a while
      else if (b.corner && b.cornerFor === b.navGoal) {
        const dx = b.corner.x - b.x, dy = b.corner.y - b.y, l = Math.hypot(dx, dy);
        if (l > 1) { b.dx = dx / l; b.dy = dy / l; b.path = null; return; }
        b.ownPathT = time + 1.5; b.navGoal = null;   // on the crowd's corner and it hasn't moved on (a stale corridor): its own path a moment, not back and forth between the two
      }
    }
    if (far) {
      const stuck = b.path && time - b.progT > 0.6;
      if (!b.path || dist2(b.pathGoal, goal) > 1600 || (time - b.pathT > 4 && !b.path.length) || stuck) {
        b.path = pathTo(b, goal); b.pathGoal = { x: goal.x, y: goal.y }; b.pathT = time; b.progT = time; b.best = Infinity;
        if (stuck) b.path.unshift({ x: b.x + rand(-30, 30), y: b.y + rand(-30, 30) });
      }
      while (b.path.length && dist2(b, b.path[0]) < 144) { b.path.shift(); b.best = Infinity; b.progT = time; }
      tgt = b.path[0] || goal;
      const d = dist(b, tgt);
      if (d < b.best - 3) { b.best = d; b.progT = time; }
    } else b.path = null;
    if (!b.navGoal) b.navProg = null;
    const dx = tgt.x - b.x, dy = tgt.y - b.y, d = Math.hypot(dx, dy) || 1;
    b.dx = dx / d; b.dy = dy / d;
  }

  // the bot's brain is utility scoring: each act says how much it wants to be done now (0-1, from smooth curves over
  // what the bot knows and remembers, not hard thresholds), the act it's already doing gets a little loyalty on top
  // (more while it's fresh: UTILITY.commit), and the best that can be done is done
  //   flee -> back off when losing, hurt  extract -> get to a pad        fight -> keep at range, strafe, duck into cover
  //   hunt -> go where a rig it remembers was                            camp -> wait in cover near an open pad
  //   search -> wait at a crate             loot -> go get something
  const sat = v => v < 0 ? 0 : v > 1 ? 1 : v;   // a consideration, clamped to 0-1
  const foeIn = b => b.foe && b.foe.state === 'in' ? b.foe : null;
  const SCORES = {
    flee(b) {
      const f = foeIn(b); if (!f) return 0;
      if (b.holding && time - b.holding.t > EXTRACT * 0.5) return 0;   // the lift is half way here: hold on
      const mine = b.hp + b.ar, fleeAt = (b.st || HUNT).flee, theirs = f.hp + f.ar, d = dist(b, f);
      const losing = sat((fleeAt + 10 - mine) / 12) * sat((theirs - mine) / 40 + 0.5);
      const early = calm(b) ? sat((CALM.flee + 10 - mine) / 12) : 0;
      const shy = b.st?.shy && !b.jobDone && !f.sentry ? sat((330 - d) / 80) : 0;
      const outnumbered = sat((threatsNear(b) - 1.5) / 2) * sat((70 - mine) / 40);   // two or more on it, and hurt
      const stay = b.holding ? 0.8 * (1 - (time - b.holding.t) / (EXTRACT * 0.5)) : 1;   // holding a pad it'd rather fight from it
      return 1.2 * stay * Math.max(losing, early, shy, outnumbered);   // (about where the old hard lines were it beats a fight it's set on)
    },
    extract(b) {
      const pad = b.pad = nearPad(b, d => !(b.fled && time - b.fled.t < 10 && dist(d, b.fled) < dist(d, b)));
      if (!pad) return 0;
      const f = foeIn(b), close = f ? sat((200 - dist(b, f)) / 60) : 0;   // a foe on top of it: fight first
      const hit = time - b.hurtT < 1 ? close : 0;   // (once going, only being shot turns it round)
      if (pad.call && dist(b, pad) < PAD_R) return 1 - 0.4 * hit;   // the lift is coming and it's on the pad: hold it
      if (pad.call && b.salvage > 0 && dist(b, pad) < 350 && dist(b, pad) / SPEED < EXTRACT - (time - pad.call.t) - 1) return 0.9 - 0.3 * hit;   // ride a lift that's coming
      const fetched = b.job && b.job.goal === 'fetch' && C.carrying(b, b.job.cargo);   // (a contract's cargo, to get out)
      const want = Math.max(b.salvage / b.greed, bagFull(b) || fetched ? 1 : 0, b.st?.relicOut && b.relics.length ? 1 : 0, age(b) / b.life, b.salvage > 0 ? sat((70 - b.hp - b.ar) / 20) : 0);
      return (want >= 1 ? 0.8 : 0.28 * want * want * want) * (1 - 0.6 * close) + (want >= 0.6 ? 0.1 * sat(threatsNear(b)) : 0);
    },
    fight: b => foeIn(b) ? 0.7 + (b.st?.chase ? 0.05 : 0) : 0,
    hunt: b => { const s = b.seen; return s && !foeIn(b) && s.who.state === 'in' ? 0.5 * (1 - sat((time - s.t) / Math.max(1, (b.st || STYLES.looter).chase))) + 0.05 : 0; },
    camp: b => b.st?.camp && age(b) >= 60 && age(b) <= b.life - 15 && nearPad(b, d => d.open && dist(b, d) <= 1500) ? 0.45 : 0,
    contract: b => C.botGoal(b) ? 0.55 : 0,   // a contract step to do (below a fight; above hunting, camping and looting)
    search: b => b.goal && b.goal.open === false && dist(b, b.goal) < 18 ? 0.6 : 0,
    loot: () => 0.3,
  };
  const BOT_ACTS = [['flee', flee], ['extract', goExtract], ['fight', fight], ['contract', errand], ['hunt', hunt], ['camp', camp], ['search', search], ['loot', loot]];
  const calm = b => time < b.calm;
  // ---------- a bot's memory ----------
  // What it has seen or heard lately: one record per unit, with where and when it was last sensed, how (seen or heard),
  // and whether it's in sight right now. A record fades (MEMORY.rig s for a rig, MEMORY.sentry for a sentry) and goes
  // when its unit leaves the field. The bot hunts the freshest lead, runs from everything it remembers close by, and
  // keeps its looting clear of sentries it has seen.
  function remember(b, o, x, y, how) {
    const m = b.mem ||= new Map();
    let r = m.get(o);
    if (!r) m.set(o, r = { who: o, x, y, t: time, how, checked: -1 });
    else { r.x = x; r.y = y; r.t = time; r.how = how; }
    if (how === 'seen') r.seenT = time;
    return r;
  }
  function forget(b) {
    if (!b.mem) return;
    for (const [o, r] of b.mem) if (o.state !== 'in' || time - r.t > (o.sentry ? MEMORY.sentry : MEMORY.rig)) b.mem.delete(o);
  }
  // the rigs and sentries it remembers within r that would hurt it (a sentry, or a rig it isn't calm with), weighted by
  // how fresh the memory is: 1 for one in sight now, fading to 0 over MEMORY.wary s
  function threatsNear(b, r = MEMORY.near) {
    let n = 0; if (!b.mem) return 0;
    for (const m of b.mem.values()) {
      const age = time - m.t; if (age > MEMORY.wary || dist2(m, b) > r * r) continue;
      if (!m.who.sentry && calm(b) && !asBot(m.who) && m.who.lastHurtBy !== b) continue;
      if (m.who.sentry && !m.who.awake && m.who.tgt !== b) continue;
      n += 1 - age / MEMORY.wary;
    }
    return n;
  }
  function look(b) {   // a few times a second: what's about, and who's the threat?
    if (time <= b.think) return;
    b.think = time + 0.25;
    forget(b);
    const keep = b.foe && b.foe.state === 'in' && (time - b.hurtT < 3 || b.mem?.get(b.foe)?.seenT > time - 1.5) && slotOpen(b, b.foe) ? b.foe : null;
    const sight = calm(b) ? CALM.sight : HUNT.sight;
    const sight2 = sight * sight, calmHuman2 = VS_HUMAN.calmSight * VS_HUMAN.calmSight, calmBot2 = (CALM.bots ?? CALM.sight) ** 2;
    const hunting = (b.st?.sentries || b.st?.warden) && !b.jobDone;
    b.foe = keep; let fd2 = keep ? dist2(b, keep) : Infinity, sawFoe = false;
    // perception: everything in view (or that just shot it) within sight is remembered, whether it fights it or not
    const see = Math.max(HUNT.sight, SEAL.sight + 60), see2 = see * see;
    near(b.x, b.y, see, o => {
      if (o.state !== 'in' || o === b) return;
      const d2 = dist2(b, o), shotMe = o === b.lastHurtBy && time - b.hurtT < 3;
      if (d2 >= see2 || !(shotMe || inView(b, o)) || blocked(b, o)) return;
      remember(b, o, o.x, o.y, 'seen');
      if (o === keep) sawFoe = true;
      if (d2 >= fd2) return;
      if (o.sentry) {
        const sLim = (b.st?.sentries || (b.st?.warden && o.elite)) && hunting ? sight : 200;
        if (o.tgt === b || d2 < sLim * sLim) { b.foe = o; fd2 = d2; sawFoe = true; }
      } else {
        const lim2 = !calm(b) ? sight2 : asBot(o) ? Math.min(sight2, calmBot2) : calmHuman2;
        if (d2 < lim2 && slotOpen(b, o) && !spared(o, b)) { b.foe = o; fd2 = d2; sawFoe = true; }
      }
    });
    if (random() < 0.15) b.strafe = -b.strafe;
    // hearing: a gunshot within earshot is remembered as where its shooter was (for a bot with an ear for it)
    const st = b.st || STYLES.looter;
    if (st.hear || S.does(b.kit.gadget) === 'ear') {
      const ear = S.does(b.kit.gadget) === 'ear' ? Math.max(500, st.hear * 2) : st.hear;
      noiseGrid.each(b.x, b.y, ear, n => {
        if (!n.who || n.who === b || n.who.sentry || n.who.state !== 'in' || dist2(n, b) > ear * ear) return;
        const r = b.mem?.get(n.who);
        if (!r || r.t < n.t) remember(b, n.who, n.x, n.y, 'heard');
      });
    }
    // the lead it would follow: the foe's own record, or the freshest rig it remembers and hasn't checked since
    if (b.foe) { b.seen = b.mem?.get(b.foe) || remember(b, b.foe, b.foe.x, b.foe.y, 'seen'); b.seen.foeT = time; }
    else b.seen = lead(b);
  }
  // (only a rig it was fighting, or gunfire it heard: one it just glimpsed going about its business it lets go)
  function lead(b) {
    const st = b.st || STYLES.looter; let best = null, bs = -Infinity;
    if (!st.chase || !b.mem) return null;
    for (const r of b.mem.values()) {
      const o = r.who, age = time - r.t;
      if (o.sentry || age > st.chase || r.checked >= r.t || !(r.how === 'heard' || r.foeT >= r.t - st.chase) || !slotOpen(b, o) || spared(o, b) || calm(b) && !asBot(o) && time - b.hurtT > 3) continue;
      const s = -age * 100 - dist(b, r) * 0.3 + (r.how === 'seen' ? 60 : 0);
      if (s > bs) { bs = s; best = r; }
    }
    return best;
  }
  function hunt(b) {   // no one in sight, but it remembers where someone was (seen or heard): go there, for a while
    const s = b.seen;
    if (!s || s.who.state !== 'in') return false;
    if (dist(b, s) < 30) { s.checked = s.t; b.seen = lead(b); return false; }   // nobody here now: the next lead, if any
    navTo(b, s); return true;
  }
  const age = b => time - b.born;
  // the nearest pad (open, or about to) within reach of us
  function nearPad(b, ok = () => true) {
    let best = null, bd = Infinity;
    for (const d of pads) { if (!(d.open || d.at - time < 8) || d.closeAt - time < EXTRACT + 2 || !ok(d)) continue; const dd = dist2(b, d); if (dd < bd) { bd = dd; best = d; } }
    return best;
  }
  function camp(b) {   // a camper, with a pad open nearby and nothing to do: wait behind something near it
    if (!b.st?.camp || age(b) < 60 || age(b) > b.life - 15) return false;
    const d = nearPad(b, d => d.open);
    if (!d || dist(b, d) > 1500) { b.camp = null; return false; }
    if (!b.camp || b.camp.pad !== d) {
      let best = null;
      for (let i = 0; i < 16; i++) {
        const a = random() * Math.PI * 2, r = rand(110, 200), pt = { x: d.x + Math.cos(a) * r, y: d.y + Math.sin(a) * r };
        if (inWall(pt.x, pt.y, RAIDER_R + 4) || blocked(pt, d) || !inWall(pt.x, pt.y, 40)) continue;
        if (!best || dist(b, pt) < dist(b, best)) best = pt;
      }
      b.camp = { pad: d, at: best || freeSpot(d.x + 150, d.y, 20) };
    }
    if (dist(b, b.camp.at) > 12) navTo(b, b.camp.at); else { b.dx = b.dy = 0; b.path = null; b.aim = Math.atan2(d.y - b.y, d.x - b.x); }
    return true;
  }
  function coverFrom(b, f) {
    if (b.cover && time < b.cover.t + 0.5 && b.cover.from === f) return b.cover.at;
    let best = null;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, r = 45 + (i % 3) * 30, pt = { x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r };
      if (inWall(pt.x, pt.y, RAIDER_R + 2) || !blocked(pt, f) || S.walkBlocked(phys, b, pt)) continue;
      if (!best || dist(b, pt) < dist(b, best)) best = pt;
    }
    b.cover = { at: best, from: f, t: time };
    return best;
  }
  // the shells coming down near b that it has noticed (a beat after the ring shows) and that would catch a rig at pt
  // (a wall between the shell and pt keeps it off, as in blast())
  const SHELL_PAD = RAIDER_R + 8;
  // a bot is no better at watching the ground than a person: it sees a ring a beat late (later in a fight), and some it
  // never sees at all (more in a fight, more for a new player)
  const busy = b => b.act === 'fight' || b.act === 'flee';
  const noticed = (b, k) => time - k.t0 >= b.react + (busy(b) ? DODGE.fightReact : 0) && ((k.id * 7919 + b.id * 104729) % 1000) / 1000 >= b.miss * (busy(b) ? DODGE.fightMiss : 1);
  function shellsOver(b, pt, ks) { return ks.filter(k => dist(pt, k) < k.r + SHELL_PAD && !blocked(k, pt)); }
  // a sentry winding up a shot shows its line (a lancer's beam, a watcher's fan, a hound's crouch, the Warden's lance).
  // Its aim follows slowly, so walking out isn't enough: step off the line (or behind a wall close by) and dash just
  // before it lets go, each bot with its own timing, so some are early or late
  const BEAM_PAD = RAIDER_R + 10;
  let winding = [];
  function laneOf(t) {
    const cfg = cfgOf(t);
    switch (t.act) {
      case 'shot': case 'tap': return { len: cfg.W.range, w: BEAM_PAD };
      case 'fan': return { len: cfg.fan.W.range, w: BEAM_PAD, fan: cfg.fan.gap * (cfg.fan.n - 1) / 2 };
      case 'lance': return { len: cfg.pattern.lance.W.range, w: BEAM_PAD };
      case 'pounce': return { len: cfg.pounce.within + 40, w: BEAM_PAD + 6 };
    }
    return null;
  }
  function inLane(t, L, pt) {
    const ux = Math.cos(t.aim), uy = Math.sin(t.aim), rx = pt.x - t.x, ry = pt.y - t.y, along = rx * ux + ry * uy;
    if (along < 0 || along > L.len + RAIDER_R) return 0;
    const off = rx * uy - ry * ux;   // which side of the line pt is on, and how far
    return Math.abs(off) < L.w + (L.fan ? along * Math.sin(L.fan) : 0) ? (off >= 0 ? 1 : -1) : 0;
  }
  // ---------- context steering ----------
  // The last word on which way a bot moves. Its act says where it wants to go and the crowd bends that round everyone
  // else (crowd.js): that's its interest. Danger is what would hurt it, per way, over STEER_N ways round: a shell coming
  // down where that way would take it by then, the line of a shot being wound up (where it'd be when it goes), a wall
  // right there (when not on a path). While its wish is safe it goes just that way; otherwise the most interesting of
  // the least dangerous ways, a little loyal to the way it went last (no flicking). Standing under a shell or in a beam,
  // every way counts for something (the ones nearer its wish more), so it steps out even when it meant to stand still;
  // and when walking can't get it out in time it dashes (for a beam, just before it goes, each bot with its own timing).
  // In a fight it keeps shooting: the gun doesn't care which way the legs go (botFire)
  const STEER_N = 16, DIRS = Array.from({ length: STEER_N }, (_, i) => ({ x: Math.cos(i / STEER_N * 2 * Math.PI), y: Math.sin(i / STEER_N * 2 * Math.PI) }));
  const interest = new Float32Array(STEER_N), danger = new Float32Array(STEER_N), NONE = [];
  function hazardAt(b, ks, beam, L, soon, pace, ux, uy, walls) {
    let dz = 0;
    for (const k of ks) {
      const tt = clamp(k.t - time, 0.15, 0.9), p = { x: b.x + ux * pace * tt, y: b.y + uy * pace * tt };
      if (dist2(p, k) < (k.r + SHELL_PAD) ** 2 && !blocked(k, p)) dz += 1;
    }
    if (beam) { const tt = clamp(soon, 0.15, 0.6); if (inLane(beam, L, { x: b.x + ux * pace * tt, y: b.y + uy * pace * tt })) dz += 1; }
    if (walls && inWall(b.x + ux * 26, b.y + uy * 26, RAIDER_R)) dz += 0.5;
    return dz;
  }
  function steer(b) {
    const w = b.avoid || { x: b.dx, y: b.dy }, wm = Math.hypot(w.x, w.y);
    const ks = strikes.length ? strikes.filter(k => k.own !== b && !sameCrew(k.own, b) && noticed(b, k) && k.t - time < 2.5 && dist2(b, k) < (k.r + 300) ** 2) : NONE;
    let beam = null, L = null, soon = Infinity;
    for (const t of winding) {
      if (t.state !== 'in' || time - t.chargeS < b.react * 0.6 + (busy(b) ? 0 : 0.15) || t.chargeT - time > soon || dist2(t, b) > 230400) continue;
      const l = laneOf(t); if (!l || !inLane(t, l, b) || blocked(t, b)) continue;
      beam = t; L = l; soon = t.chargeT - time;
    }
    const under = ks.length ? shellsOver(b, b, ks) : NONE, escape = under.length > 0 || !!beam;
    if (!escape && wm < 0.01) { b.sdx = b.sdy = null; b.steerI = -1; return; }   // nothing wanted, nothing coming
    const pace = moveStatsOf(b).base, walls = !b.path;
    if (wm >= 0.01 && !hazardAt(b, ks, beam, L, soon, pace, w.x / wm, w.y / wm, walls)) { b.sdx = w.x; b.sdy = w.y; b.steerI = -1; return; }   // its wish is safe: just that
    let minD = Infinity;
    for (let i = 0; i < STEER_N; i++) {
      const d = DIRS[i];
      interest[i] = wm >= 0.01 ? Math.max(0, (d.x * w.x + d.y * w.y) / wm) : 0;
      if (escape) interest[i] = 0.25 + 0.75 * interest[i];
      danger[i] = hazardAt(b, ks, beam, L, soon, pace, d.x, d.y, walls || escape);
      if (danger[i] < minD) minD = danger[i];
    }
    let best = -1, bv = 0;
    for (let i = 0; i < STEER_N; i++) {
      if (danger[i] > minD + 0.01) continue;
      const off = b.steerI >= 0 ? Math.abs(((i - b.steerI + STEER_N * 1.5) % STEER_N) - STEER_N / 2) : 9;
      const v = interest[i] + (off === 0 ? 0.08 : off === 1 ? 0.04 : 0);
      if (v > bv) { bv = v; best = i; }
    }
    if (best < 0) { b.sdx = b.sdy = 0; b.steerI = -1; return; }   // the only safe ways lead back: hold here
    const m = escape ? 1 : wm;
    b.sdx = DIRS[best].x * m; b.sdy = DIRS[best].y * m; b.steerI = best;
    if (under.length && minD > 0 && Math.min(...under.map(k => k.t)) - time < 0.5) b.dashReq = true;   // no way out on foot in time
    if (beam) {
      if (!b.beamDash || b.beamDash.at !== beam.chargeS) b.beamDash = { at: beam.chargeS, v: rand(0.05, 0.3) };
      if (soon < b.beamDash.v) b.dashReq = true;
    }
  }
  function flee(b) {
    const f = foeIn(b);
    if (!f) return false;
    // away from what it's running from: the foe, and anything else it remembers close by (fresher counts more)
    let ax = f.x - b.x, ay = f.y - b.y; const fd = Math.hypot(ax, ay) || 1; ax /= fd; ay /= fd;
    if (b.mem) for (const r of b.mem.values()) {
      if (r.who === f || time - r.t > MEMORY.wary || dist2(r, b) > MEMORY.near * MEMORY.near || (r.who.sentry && !r.who.awake)) continue;
      const rd = dist(r, b) || 1, w = (1 - (time - r.t) / MEMORY.wary) * 0.7; ax += (r.x - b.x) / rd * w; ay += (r.y - b.y) / rd * w;
    }
    const al = Math.hypot(ax, ay) || 1, away = { x: b.x - ax / al * 200, y: b.y - ay / al * 200 };
    b.fled = { x: f.x, y: f.y, t: time };
    if (b.goal) { b.shun = b.goal; b.shunT = time + 10; b.goal = null; }
    // one way out, kept while it still leads away (a fresh spot every tick had it wobbling between two paths)
    const to = b.fleeTo;
    if (!to || to.from !== f || time > to.t || dist(b, to) < 30 || dist(to, f) < dist(b, f)) b.fleeTo = { ...freeSpot(away.x, away.y, 20), from: f, t: time + 1.5 };
    navTo(b, b.fleeTo);
    if (time - b.hurtT < 0.6) b.dashReq = true;
    return true;
  }
  function goExtract(b) {   // carrying enough (or been out long enough, or hurt and carrying something): get to a pad
    const pad = b.pad;   // (picked by its score: the nearest pad not back toward what it last ran from)
    if (!pad) return false;
    if (pad.call && dist(b, pad) < PAD_R) {   // the lift is coming: hold the pad, near the middle
      const d = dist(b, pad) || 1; b.path = null;
      if (d > PAD_R * 0.5) { b.dx = (pad.x - b.x) / d; b.dy = (pad.y - b.y) / d; } else { b.dx = b.dy = 0; }
      return true;
    }
    if (dist(b, pad) > PAD_R * 0.5) navTo(b, pad); else { b.dx = b.dy = 0; b.path = null; }
    return true;
  }
  function fight(b) {
    const f = b.foe;
    if (!f || f.state !== 'in') return false;
    const W = weaponOf(b), d = dist(b, f), ux = (f.x - b.x) / (d || 1), uy = (f.y - b.y) / (d || 1);
    // lost sight of it: go where it was seen. With some give both ways, so a bot at a corner doesn't flick between
    // stepping out to look and backing off to keep its range
    const lost = blocked(b, f), v = b.vis?.f === f ? b.vis : (b.vis = { f, lostT: null, sawT: null });
    if (lost) { v.sawT = null; v.lostT ??= time; } else { v.lostT = null; v.sawT ??= time; }
    const chasing = b.chase === f && (lost || time - v.sawT < 0.4);   // once out, look a moment longer before backing off
    // holding a pad with the lift coming: it fights from the pad (strafes about it, shoots back) rather than leave it
    const pad = b.holding && b.pad && dist(b, b.pad) < PAD_R ? b.pad : null;
    if (pad) {
      const cx = pad.x - b.x, cy = pad.y - b.y, cd = Math.hypot(cx, cy) || 1, out = clamp((cd - PAD_R * 0.45) / (PAD_R * 0.3), 0, 1);
      const sx = -uy * b.strafe, sy = ux * b.strafe;
      if (inWall(b.x + sx * 24, b.y + sy * 24, RAIDER_R) && time - (b.flipT ?? -9) > 0.6) { b.strafe = -b.strafe; b.flipT = time; }
      const mx = sx * (1 - out) + cx / cd * out, my = sy * (1 - out) + cy / cd * out, l = Math.hypot(mx, my) || 1;
      b.dx = mx / l * 0.7; b.dy = my / l * 0.7; b.path = null; b.chase = null;
      return true;
    }
    if ((chasing || lost && time - v.lostT > 0.25) && b.seen?.who === f && time - b.hurtT > 0.5) { b.chase = f; navTo(b, b.seen); return true; }
    b.chase = null;
    if ((b.hp + b.ar < COVER_AT || (W.rate < 1.5 && b.cool > 0.3)) && d < W.range * 1.2) {
      const c = coverFrom(b, f);
      if (c) { navTo(b, c); if (b.hp + b.ar < COVER_AT) b.dashReq = true; return true; }
    }
    const outgunned = weaponOf(f).range > W.range;
    const shy = b.st?.shy && !b.jobDone && !f.sentry;   // (one that won't fight keeps out past where it would run: flee())
    const want = shy ? Math.max(340, W.range * 0.7) : W.range * (outgunned ? 0.4 : W.hold || 0.7);
    let radial = clamp((d - want) / 60, -1, 1);
    if (radial < 0 && blocked({ x: b.x - ux * 40, y: b.y - uy * 40 }, f)) radial = 0;   // backing off would put a wall in the way: hold here
    const mx = ux * radial - uy * b.strafe * 0.8, my = uy * radial + ux * b.strafe * 0.8;
    const l = Math.hypot(mx, my) || 1; b.dx = mx / l; b.dy = my / l;
    if (inWall(b.x + b.dx * 24, b.y + b.dy * 24, RAIDER_R) && time - (b.flipT ?? -9) > 0.6) { b.strafe = -b.strafe; b.flipT = time; }   // (not every tick in a corner)
    b.path = null;
    return true;
  }
  function errand(b) {   // its contract's step: go where it says, and stand there if that's the job
    const g = C.botGoal(b); if (!g) return false;
    if (g.stand) { b.dx = b.dy = 0; b.path = null; } else navTo(b, g);
    return true;
  }
  function search(b) {
    if (!b.goal || b.goal.open !== false || dist(b, b.goal) >= 18) return false;
    b.dx = b.dy = 0; b.path = null; return true;
  }
  // a bot's memory of where the Seal hurt it or shelled near it (a few spots, fading over a minute): it would rather loot
  // somewhere else for a while than walk back into it (a little like an influence map, kept per bot)
  function burnt(b, at) {
    const hot = b.hot ||= [], old = hot.find(h => dist(h, at) < 150);
    if (old) { old.t = time; old.x = at.x; old.y = at.y; return; }
    hot.push({ x: at.x, y: at.y, t: time }); if (hot.length > 6) hot.shift();
  }
  function heat(b, pt) {
    let h = 0;
    if (b.hot) for (const s of b.hot) { const age = time - s.t; if (age < DODGE.memory && dist2(s, pt) < DODGE.wide * DODGE.wide) h += 1 - age / DODGE.memory; }
    if (b.mem && !(b.st?.sentries && !b.jobDone)) for (const r of b.mem.values()) if (r.who.sentry && dist2(r, pt) < MEMORY.post * MEMORY.post) h += MEMORY.postShun;   // a sentry it has seen about there
    return h * DODGE.shun;
  }
  const LOOK = 1100;   // how far a bot looks for loot
  function loot(b) {   // the nearest worthwhile thing, or a wander about its patch of the city
    const ok = t => t !== b.shun || time > b.shunT;
    const pull = drifting(b) ? b.drift.to : null;   // the Director wants it near a rig that's been alone a while
    if (pull && dist(b, pull) < DIRECTOR.met) b.drift = null;
    const there = b.goal && b.goal.open === undefined && !b.goal.k && !b.goal.sentry && dist(b, b.goal) < 16;
    const nofit = b.goal && (noRoomFor(b, b.goal.k) || (b.goal.k === 'g' && !better(b, b.goal.v)) || (b.goal.k === 'd' && !betterMod(b, b.goal.v).ok));
    if (!b.goal || there || nofit || time > b.goalT || b.goal.open || (b.goal.k && b.goal._gone) || (b.goal.sentry && b.goal.state !== 'in')) {
      let best = null, bs = LOOK;
      refreshItems();
      itemGrid.each(b.x, b.y, LOOK + 300, it => {
        if (it._gone || !ok(it) || (it.k === 'q' && !C.wants(b, it.v)) || (it.k === 'g' && !better(b, it.v)) || (it.k === 'd' && !betterMod(b, it.v).ok) || noRoomFor(b, it.k)) return;
        const s = dist(b, it) - (it.k === 'g' ? 220 : it.k === 'm' ? 300 : it.k === 'd' ? 190 : it.k === 's' || it.k === 'r' ? 260 : 40) + heat(b, it) + (pull ? dist(it, pull) * DIRECTOR.pull : 0);
        if (s < bs) { bs = s; best = it; }
      });
      crateGrid.each(b.x, b.y, LOOK + 600, c => {
        if (c.open || !ok(c) || (c.claim && c.claim !== b.id && time < c.claimT)) return;
        const s = dist(b, c) - (c.vault ? b.st?.vault || 250 : 0) + heat(b, c) + (pull ? dist(c, pull) * DIRECTOR.pull : 0); if (s < bs) { bs = s; best = c; }
      });
      if ((b.st?.sentries || b.st?.warden) && !b.jobDone) near(b.x, b.y, LOOK + 600, t => {
        if (!t.sentry || t.state !== 'in' || (b.st.warden && !b.st.sentries && !t.elite)) return;
        const s = dist(b, t) - (t.elite ? 600 : 300); if (s < bs) { bs = s; best = t; }
      });
      if (best && best.open === false) { best.claim = b.id; best.claimT = time + 8; }
      if (!best) {   // nothing near: wander, about where it is (and drifting, so it finds a new patch)
        if (pull) b.roam = { x: pull.x, y: pull.y };
        b.roam ||= { x: b.x, y: b.y };
        const R = 900; b.roam = { x: clamp(b.roam.x + rand(-300, 300), -half * 0.9, half * 0.9), y: clamp(b.roam.y + rand(-300, 300), -half * 0.9, half * 0.9) };
        best = randomNear(b.roam.x, b.roam.y, R);
        if (heat(b, best)) { const alt = randomNear(b.roam.x, b.roam.y, R); if (heat(b, alt) < heat(b, best)) best = alt; }
      }
      b.goal = best;
      b.goalT = time + (best.k || best.open !== undefined || best.sentry ? 8 : 5);
    }
    navTo(b, b.goal); return true;
  }
  function botThink(b) {
    if (b.calmAt === null && time >= b.calm) { b.calmAt = +age(b).toFixed(1); b.calmBy = b.calmBy || (b.calmProg ? 'progress' : 'timer'); }
    look(b);
    b.navGoal = null;   // (navTo sets it again if this think walks somewhere)
    const fresh = time - (b.actT ?? -9) < (UTILITY.commit[b.act] || 0);
    const ranked = BOT_ACTS.map(([name, fn]) => [SCORES[name](b) + (name === b.act ? UTILITY.loyal + (fresh ? UTILITY.fresh : 0) : 0), name, fn]).filter(a => a[0] > 0).sort((x, y) => y[0] - x[0]);
    for (const [, name, fn] of ranked) {
      if (!fn(b)) continue;   // (it wanted to but can't just now: the next best)
      if (name !== b.act) { b.act = name; b.actT = time; }
      return;
    }
  }

  // ---------- shooting ----------
  function loaded(p, W) {
    if (!W.mag) return true;
    const k = p.sentry ? 'seal' : `${p.kit.weapon}|${S.modKey(p.kit.mods)}`;
    if (p.magOf !== k) { p.magOf = k; p.ammo = W.mag; p.reloadT = 0; }
    if (p.reloadT > 0) { p.reloadT -= DT; if (p.log) p.log.reloadS += DT; if (p.reloadT <= 0) { p.reloadT = 0; p.ammo = W.mag; } return false; }
    const idle = Math.max(S.RELOAD_IDLE, 1 / W.rate + 0.5);
    if (p.ammo < W.mag && p.cool <= 0 && time - (p.shotT ?? -9) > idle) { p.reloadT = W.reload; if (p.log) p.log.reloads++; return false; }
    return p.ammo > 0;
  }
  const firstStrike = (p, src) => { const theirs = p.hitBy && p.hitBy[src.id], mine = src.hitBy && src.hitBy[p.id], live = e => e && time - e.last <= 5;
    return live(theirs) && live(mine) ? (theirs.t0 <= mine.t0 ? 'killer' : 'me') : null; };
  const flinch = p => {
    const base = S.FLINCH.spread * Math.max(0, 1 - (time - (p.hurtT ?? -9)) / S.FLINCH.time);
    if (base <= 0 || p.sentry) return base;
    const b = BUILDS[p.build], me = p.rigModFx, A = S.gearStats(p.kit.armor, p.tiers && p.tiers.armor);
    return base * ((b && b.flinch) || 1) * ((me && me.flinch) || 1) * (1 - ((A && A.flinchResist) || 0));
  };
  // crit: fired on a precision lock (steadier, and for a gun whose crit rule is the core, a sure crit)
  function fire(p, W, a, d = 0, crit = false) {
    const sure = crit && (!W.crit || W.crit.on === 'core'), cx = S.comboSet(W);
    if (W.mag) { p.ammo--; p.shotT = time; if (p.ammo <= 0) { p.reloadT = W.reload; if (p.log) p.log.reloads++; } }
    if (p.log) { if (d > W.range + RAIDER_R) p.log.farShots++; if (flinch(p) > 0) p.log.flinchShots++; }
    const spread = (W.spread * (crit ? S.PRECISION.spread : 1)) + S.farSpread(W, d) + flinch(p) + (p.bot ? (p.tgt && !asBot(p.tgt) ? VS_HUMAN.spread : BOT_SPREAD) : 0);
    const fly = W.blast && d > 0 ? Math.max(12, Math.min(S.REACH, d + 4)) : (W.blast ? W.range : S.REACH);
    for (let i = 0; i < (W.pellets || 1); i++) {
      const aa = a + rand(-spread, spread);
      events.push(['b', (p.x + Math.cos(aa) * 12) | 0, (p.y + Math.sin(aa) * 12) | 0, +aa.toFixed(3), W.speed, fly, p.id, sure ? 1 : 0]);
      bullets.push({ x: p.x + Math.cos(aa) * 12, y: p.y + Math.sin(aa) * 12, vx: Math.cos(aa) * W.speed, vy: Math.sin(aa) * W.speed, dmg: W.dmg * (p.sentry ? SEAL_DMG : DMG), own: p, life: fly / W.speed, W,
        bounce: W.bounce || 0, blast: W.blast || 0, pierce: typeof W.pierce === 'number' ? W.pierce : (W.pierce ? 1 : 0), drain: W.drain || 0, shred: W.shred || 1, crit: !!sure, hit: null, far: fly, banked: 0, thru: 0, cx });
    }
    p.cool = 1 / W.rate; p.fired = true; p.recoilN = S.RECOIL;
    noise.push({ x: p.x, y: p.y, t: time, who: p });
    if (p.log) p.log.shots++;
  }
  function foesNear(p, r) { const out = []; near(p.x, p.y, r, o => { if (o !== p && o.state === 'in' && !sameCrew(p, o)) out.push(o); }); return out; }
  function playerFire(p) {
    const W = weaponOf(p);
    p.cool -= DT; p.fired = false;
    if (!p.trig) p.lock = null;
    const now = tick * DT;
    if (p.aimA !== null) { p.face = p.aimA; p.aimT = now; }
    else if (now - (p.aimT ?? -1e9) >= S.AIM_HOLD) p.face = S.faceOf(p.dx, p.dy, p.face ?? p.aim);
    p.aim = p.aimA !== null ? p.aimA : p.face;
    const ready = loaded(p, W);
    if ((p.trig || p.pull) && p.cool <= 0 && ready) {
      const tap = p.pull && p.aimA === null;
      const t = S.assistTarget(p, p.aim, S.REACH + RAIDER_R, foesNear(p, S.REACH + RAIDER_R), blocked, { prev: p.lock && p.lock.state === 'in' ? p.lock : null, tap, scale: S.aaWin(W) });
      p.lock = t;
      const crit = p.aimA !== null && !!t && S.isCritLock(p, p.aimA, W, t);
      if (t) {
        const lead = dist(p, t) / W.speed;
        const on = Math.atan2(t.y + (t.y - (t.ly ?? t.y)) / DT * lead - p.y, t.x + (t.x - (t.lx ?? t.x)) / DT * lead - p.x);
        // the lock bends the shot onto the target by the gun's aim assistance; a tap (no aim) takes it all
        const bend = tap ? 1 : S.aaBend(W);
        p.aim += Math.atan2(Math.sin(on - p.aim), Math.cos(on - p.aim)) * bend;
      }
      fire(p, W, p.aim, t ? dist(p, t) : 0, crit); p.pull = false;
    }
  }
  function botFire(p) {
    const W = weaponOf(p);
    p.cool -= DT; p.fired = false;
    const ready = loaded(p, W);
    const reach = calm(p) && time - p.hurtT > 3 ? CALM.reach : W.range + RAIDER_R;
    const hunting = (p.st?.sentries || p.st?.warden) && !p.jobDone;
    const ok = t => t && t.state === 'in' && t !== p && (!t.sentry || t.tgt === p || dist(p, t) < 200 || (hunting && (p.st.sentries || t.elite))) && dist(p, t) < (asBot(t) || !calm(p) || t === p.foe ? reach : VS_HUMAN.calmSight) && slotOpen(p, t);
    if (!ok(p.tgt) || (tick + p.id) % 6 === 0) {
      let best = ok(p.tgt) && !blocked(p, p.tgt) ? p.tgt : null, bd = best ? dist(p, best) * 0.8 : Infinity;
      const cands = [];   // [how far, rig], nearest first
      for (const t of foesNear(p, reach)) if (ok(t)) cands.push([dist(p, t), t]);
      cands.sort((a, b) => a[0] - b[0]);
      for (const [d, t] of cands) { if (d >= bd) break; if (!t.sentry && t !== p.foe && spared(t, p)) continue; if ((t === p.foe || t === p.lastHurtBy && time - p.hurtT < 3 || inView(p, t)) && !blocked(p, t)) { best = t; break; } }
      if (best !== p.tgt) p.acq = 0;
      p.tgt = best;
    }
    if (!p.tgt) {   // nothing to shoot: it looks where it's going, or (standing) glances about now and then
      if (p.sdx || p.sdy || p.dx || p.dy) p.aim = turnTo(p.aim || 0, Math.atan2(p.sdy ?? p.dy, p.sdx ?? p.dx), 8 * DT);
      else { if (time > (p.glanceT ?? 0)) { p.glanceA = (p.aim || 0) + rand(1.2, 3.2) * (random() < 0.5 ? 1 : -1); p.glanceT = time + rand(0.8, 2); } p.aim = turnTo(p.aim || 0, p.glanceA ?? p.aim ?? 0, 4 * DT); }
      return;
    }
    p.acq += DT;
    const t = p.tgt, lead = BOT_LEAD * dist(p, t) / W.speed;
    p.aim = Math.atan2(t.y + (t.y - (t.ly ?? t.y)) / DT * lead - p.y, t.x + (t.x - (t.lx ?? t.x)) / DT * lead - p.x);
    p.aim += rand(-S.THUMB, S.THUMB) * (1 - S.aaBend(W));   // a bot aims like a thumb, and its gun's assist takes some of the error away
    if (p.acq >= (asBot(t) ? BOT_ACQUIRE : VS_HUMAN.acquire) && p.cool <= 0 && ready) fire(p, W, p.aim, dist(p, t));
  }
  const removeItem = it => { const idx = items.indexOf(it); if (idx >= 0) items.splice(idx, 1); it._gone = true; ver.items++; };
  function equip(p, it, slot) {
    if (it.k === 'd') {
      const m = S.MODS[it.v]; if (!m) return;
      const cur = p.kit.mods || (p.kit.mods = []);
      if (cur.includes(it.v)) return;
      removeItem(it);
      let old = '';
      if (Number.isInteger(slot) && slot >= 0 && slot < cur.length) { old = cur[slot]; cur[slot] = it.v; }
      else if (cur.length < S.MOD_SLOTS) { cur.push(it.v); }
      else { const i = Number.isInteger(slot) && slot >= 0 && slot < S.MOD_SLOTS ? slot : 0; old = cur[i]; cur[i] = it.v; }
      p._wKey = '';
      if (p.log) { p.log.equips++; p.log.modEquips = (p.log.modEquips || 0) + 1; p.log.firstEquip ??= +(time - p.log.t0).toFixed(1); }
      if (old) { addItem(it.x, it.y, 'd', old); p.ignore = items[items.length - 1]; }
      events.push(['p', p.id, `MOD: ${m.name}`, m.color]);
      if (p.bot) shaveCalm(p, CALM_BREAK.equip);
      return;
    }
    const g = GEAR[it.v], old = p.kit[g.slot], oldT = (p.tiers && p.tiers[g.slot]) || 1, newT = S.clampTier(it.t);
    p.kit[g.slot] = it.v; (p.tiers ||= { weapon: 1, armor: 1, gadget: 1 })[g.slot] = newT; p._wKey = '';
    if (p.log) { p.log.equips++; p.log.firstEquip ??= +(time - p.log.t0).toFixed(1); }
    removeItem(it);
    if (old) { addItem(it.x, it.y, 'g', old, oldT); p.ignore = items[items.length - 1]; }
    if (g.slot === 'armor') p.ar = armorOf(p);
    if (g.slot === 'weapon') { p.tgt = null; p.cool = 0.3; p.magOf = null; }
    if (g.slot === 'gadget') p.stimCd = 0;
    const tag = newT > 1 ? ` ${S.GEAR_TIERS[newT].name}` : '';
    events.push(['p', p.id, g.name + tag, newT === 3 ? '#ffd23f' : g.color]);
    if (p.bot) {
      shaveCalm(p, CALM_BREAK.equip);
      if (!sidearm(p.kit.weapon) && p.kit.armor && p.salvage >= calmSalvage(p)) shaveCalm(p, 0, true);
    }
  }
  function startDash(p) {
    if (p.state !== 'in' || p.dashN > 0 || p.dashCd > 0) return false;
    const face = p.aimA !== null && p.aimA !== undefined ? p.aimA : (p.face ?? p.aim);
    const dir = p.dashTo || S.dashDir(p.sdx ?? p.dx, p.sdy ?? p.dy, face); p.dashTo = null;
    p.dashDx = dir.x; p.dashDy = dir.y;
    p.dashN = S.DASH.steps; p.dashCd = S.DASH.cd;
    events.push(['D', p.x | 0, p.y | 0, p.id]);
    if (p.log) p.log.dashes++;
    return true;
  }

  // ---------- crates and loot on the ground ----------
  function searchCrates() {
    // a rig searches only its nearest crate in reach (t: how far through, 0 to 1; a vault takes longer)
    const searchedBy = new Map(), searchR2 = SEARCH_R * SEARCH_R;
    for (const p of rs) {
      let best = null, bd2 = searchR2;
      crateGrid.each(p.x, p.y, SEARCH_R, c => { if (c.open) return; const d2 = dist2(p, c); if (d2 < bd2 && !blocked(p, c)) { bd2 = d2; best = c; } });
      if (best && !searchedBy.has(best)) searchedBy.set(best, p);
    }
    for (const c of searching) if (!searchedBy.has(c)) searchedBy.set(c, null);
    searching = new Set();
    for (const [c, by] of searchedBy) {
      if (c.open) continue;
      const base = c.vault ? VAULT_TIME : SEARCH_TIME;
      if (!by && c.t === 0) { c.loud = false; continue; }
      const prevT = c.t;
      const searchMult = by ? (by.perks && by.perks.has('quick') ? PERKS.quick.search : 1) * (by.perks && by.perks.has('steady') ? PERKS.steady.search : 1) * ((BUILDS[by.build] && BUILDS[by.build].search) || 1) * ((by.rigModFx && by.rigModFx.search) || 1) : 1;
      c.t = by ? c.t + DT / (base * searchMult) : Math.max(0, c.t - DT / base);
      if (c.t > 0) searching.add(c);
      if (c.t !== prevT) { c.dirty = true; ver.crates++; }
      if (by && c.vault && !c.loud) { c.loud = true; if (time - (c.saidT ?? -99) > 10) { c.saidT = time; say(`${by.name} IS CRACKING A VAULT`, c); } }
      if (by && c.vault && tick % 15 === 0) noise.push({ x: c.x, y: c.y, t: time, who: by, loud: SEAL.vault });
      if (!by) c.loud = false;
      if (by && c.t >= 1) openCrate(c, by);
    }
  }
  let searching = new Set();   // crates part way searched (they count back down when nobody's at them)
  function openCrate(c, by) {
    c.open = true; c.by = by; c.openT = time; c.back = rand(...(c.vault ? T.VAULT_BACK : T.CRATE_BACK)); c.dirty = true; ver.crates++; searching.delete(c);
    const sv = Math.round(rand(...(c.vault ? VAULT_SALVAGE : CRATE_SALVAGE)) * ((BUILDS[by.build] || {}).scrounge || 1) * ((by.rigModFx && by.rigModFx.salvage) || 1)), fit = Math.min(sv, bagRoom(by)); by.salvage += fit;
    if (by.log) { by.log.crates++; by.log.firstCrate ??= +(time - by.log.t0).toFixed(1); if (c.vault) by.log.vaults++; by.log.spilled += sv - fit; filled(by); }
    bountyCheck(by, 'loot');
    C.opened(c, by);
    if (by.bot) {
      if (by.salvage >= calmSalvage(by) && !sidearm(by.kit.weapon) && by.kit.armor) shaveCalm(by, 0, true);
      else shaveCalm(by, c.vault ? CALM_BREAK.vault : CALM_BREAK.crate);
    }
    const lbl = salvageLabel(c);
    events.push(['p', by.id, fit ? `+${fit} ${lbl}${fit < sv ? ' (BAG FULL)' : ''}` : 'BAG FULL', fit ? '#e8b830' : '#ff9f1c']);
    if (sv) shareLoot(by, 's', sv);
    const rollTier = () => c.vault ? (random() < 0.18 ? 2 : 1) : 1;
    const got = [];
    if (c.vault || random() < GEAR_CHANCE) got.push(['g', lootBag.next(), rollTier()]);
    if (fit < sv) got.push(['s', sv - fit, 1]);
    if (c.vault) { got.push(['r', '?', 1]); got.push(['c', 1, 1]); }
    if (c.vault || random() < MAT_CHANCE) got.push(['m', pick(S.CRATE_MATS), 1]);
    if (c.vault || random() < MOD_CHANCE) got.push(['d', modBag.next(), 1]);
    const nearWall = S.projectWall(phys, c.x, c.y);
    let ux = 0, uy = 1;
    if (nearWall && !nearWall.inside) {
      const nx = c.x - nearWall.x, ny = c.y - nearWall.y, l = Math.hypot(nx, ny);
      if (l > 1e-3 && l < 40) { ux = nx / l; uy = ny / l; }
    }
    got.forEach(([k, val, t], i) => { const o = (i - (got.length - 1) / 2) * 18; addItem(c.x + ux * 22 - uy * o, c.y + uy * 22 + ux * o, k, val, '', t); });
  }
  // walk over salvage, relics and named materials to take them. Gear is a choice: people get an offer to equip it,
  // bots take it if it's better than what they have
  function pickUp() {
    refreshItems();
    const grabOut2 = (GRAB + 10) * (GRAB + 10), grab2 = GRAB * GRAB, pick2 = PICKUP_R * PICKUP_R, R = Math.max(GRAB, PICKUP_R);
    let removed = false;
    for (const p of rs) {
      p.offer = null;
      if (p.ignore && (p.ignore._gone || dist2(p, p.ignore) > grabOut2)) p.ignore = null;
      const here = [];
      itemGrid.each(p.x, p.y, R, it => { if (!it._gone && dist2(p, it) <= (it.k === 'g' || it.k === 'd' ? grab2 : pick2)) here.push(it); });
      for (const it of here) {
        if (it._gone || p.state !== 'in' || blocked(p, it)) continue;
        if (it.k === 'q') {   // contract cargo: only for a rig on that contract, with room for it
          if (!C.wants(p, it.v)) continue;
          if (!C.roomFor(p, it.v)) { if (!p.bot && time - (p.fullT || -9) > 2) { p.fullT = time; events.push(['p', p.id, 'BAG FULL', '#ff9f1c']); } continue; }
          C.take(p, it.v); it._gone = true; removed = true; continue;
        }
        if (noRoomFor(p, it.k)) {
          if (!p.bot && time - (p.fullT || -9) > 2) { p.fullT = time; events.push(['p', p.id, 'BAG FULL', '#ff9f1c']); }
          continue;
        }
        if (it.k === 'r') {
          const name = it.v === '?' ? relicFor(p) : it.v, fresh = p.have && !p.have.includes(name) && !p.relics.includes(name);
          p.relics.push(name); filled(p); shaveCalm(p, 0, true); events.push(['p', p.id, `RELIC: ${name}${fresh ? ' (NEW)' : ''}`, '#bfe8ff']); it._gone = true; removed = true;
          shareLoot(p, 'r', it.v);
        } else if (it.k === 'm') {
          const mat = S.MATERIALS[it.v];
          (p.mats ||= []).push(it.v); filled(p);
          const bonus = mat && mat.buyer === p.side ? ` (+${mat.bonus} ${S.BUYERS[p.side].name})` : '';
          events.push(['p', p.id, `${mat ? mat.name : it.v}${bonus}`, mat ? mat.color : '#ffae42']); it._gone = true; removed = true;
          shareLoot(p, 'm', it.v);
        } else if (it.k === 'c') {
          const n = Math.max(1, +it.v || 1);
          p.cores = (p.cores || 0) + n;
          events.push(['p', p.id, `+${n} SEAL CORE${n > 1 ? 'S' : ''}`, '#7fe0ff']); shareLoot(p, 'c', n);
          it._gone = true; removed = true;
        } else if (it.k === 's') {
          const take = Math.min(it.v, bagRoom(p)); p.salvage += take; if (p.log) p.log.looted += take; filled(p);
          events.push(['p', p.id, `+${take} ${salvageLabel(it, it.src)}${take < it.v ? ' (BAG FULL)' : ''}`, '#e8b830']);
          if (take) shareLoot(p, 's', take);
          if (take < it.v) { it.v -= take; it.id = nextItem++; ver.items++; } else { it._gone = true; removed = true; }
        } else if (it.k === 'g' && (it.v !== p.kit[GEAR[it.v].slot] || S.clampTier(it.t) > ((p.tiers && p.tiers[GEAR[it.v].slot]) || 1))) {
          if (!p.bot) { if (it !== p.ignore) p.offer = p.offer || it; }
          else if (better(p, it.v, it.t)) equip(p, it);
        } else if (it.k === 'd' && S.MODS[it.v] && !(p.kit.mods || []).includes(it.v)) {
          if (!p.bot) { if (it !== p.ignore) p.offer = p.offer || it; }
          else { const bm = betterMod(p, it.v); if (bm.ok) equip(p, it, bm.slot); }
        }
      }
    }
    if (removed) { items = items.filter(x => !x._gone); ver.items++; }
  }
  // loot nobody takes is gone after a while (the city would fill up with it)
  function expireItems() {
    const n = items.length;
    items = items.filter(it => { if (!(time - (it.born ??= time) >= T.ITEM_LIFE)) return true; it._gone = true; return false; });
    if (items.length !== n) ver.items++;
  }

  // ---------- contracts (contracts.js): the places and things a contract is about, and each rig's progress ----------
  const crand = seeded(seed ^ 0x5eed1e55);   // the contracts' own draw, so the rest of the world's stays as it was
  const C = makeContracts({
    random: crand, time: () => time, get half() { return half; }, districts: () => districtsOf, crates: () => crates, items: () => items,
    field: () => rs, sentries: () => sentries, warden: () => sentries.find(t => t.elite && t.state === 'in') || null, closing: () => !!evac,
    freeSpot: (x, y, pad, rnd) => freeSpot(x, y, pad, rnd || crand), pathTo, blocked: (a, b) => blocked(a, b), say, event: e => events.push(e), bountyCheck,
    addItem: (x, y, k, v, src) => addItem(x, y, k, v, src || ''), takeId: () => sentryIds.take(),
    noise: (at, who = null) => noise.push({ x: at.x, y: at.y, t: time, who, loud: SEAL.call }),
    addDrone: h => (phys ? S.addDrone(phys, h.x, h.y, h) : null), removeDrone: col => { if (phys) S.removeDrone(phys, col); },
    moveDrone: (h, dx, dy, speed, dt) => (phys && h.col ? S.moveDrone(phys, h.col, h.x, h.y, dx, dy, speed, dt, half) : { x: h.x + dx * speed * dt, y: h.y + dy * speed * dt }),
    bagFree: p => bagCapOf(p) - bagUsed(p),
    // the Seal sends n sentries at the hauler (or a ward), from out of every rig's sight; they go home a while after it's gone
    ambush: (h, n) => {
      if (!withSeal) return 0;
      let k = 0;
      for (; k < n; k++) {
        const s = makeSentry(null, answerSpawn(h), false, pickKind(['watcher', 'hound', 'lancer'])); if (!s) break;
        Object.assign(s, { home: { x: h.x, y: h.y }, alert: { x: h.x, y: h.y, t: time }, lift: true, awake: true, raid: h, pack: h, until: time + SEAL.answer });
        sentries.push(s); units.add(s);
      }
      return k;
    },
    repostWarden: t => {   // watched long enough, the Warden walks another way: to another vault, far off
      const vs = crates.filter(c => c.vault && c !== t.post).sort((a, b) => dist(b, t) - dist(a, t)).slice(0, 4);
      if (!vs.length) return;
      t.post = pick(vs); t.home = roomAt(t.post, true); t.goal = null; t.path = null;
      say(`${t.name} CHANGED ITS PATROL`);
    },
  });

  // ---------- the game loop ----------
  function update() {
    events = [];
    if (!phys) return;   // the city's still being built
    tick++; time += DT;
    if (noise.length) noise = noise.filter(n => time - n.t < 1);
    noiseGrid.clear(); for (const n of noise) noiseGrid.add(n);
    if (tick % HZ === 0) { population(); refillCrates(); expireItems(); sealUpkeep(); direct(); if (areas) { areas.tick(time); if (tick % (HZ * 2) === 0) areas.posts(sentries); } }
    rs = raiders(); indexUnits();   // (before launches: deploy keeps away from the sentries in the grid)
    let dropped = false;
    for (const k in players) { const p = players[k]; if (p.launch && evac) p.launch = false; if (p.launch && time - p.endT >= T.RELAUNCH) { p.launch = false; if (p.state !== 'in') { deploy(p); dropped = true; } } }
    if (dropped) { rs = raiders(); indexUnits(); }
    pruneAttackers();
    winding = sentries.filter(t => t.chargeT && t.state === 'in');   // sentries showing a shot's line (dodge)
    for (const b of rs) if (b.bot && ((tick + b.id) % 2 === 0 || !b.act)) botThink(b);
    // everyone's way, bent round everyone else (crowd.js); then each bot's last word on it (steer)
    if (crowd) {
      const us = [];
      for (const p of rs) { p.want = { x: p.dx || 0, y: p.dy || 0, s: moveStatsOf(p).base }; p.filter = filterOf(p); if (!p.bot) p.navGoal = null; us.push(p); }
      // (a sentry standing about with no rig near has nothing to steer round: it stays out of the crowd, which costs
      // by the agent, until it moves, wakes or a rig comes within CROWD_NEAR, and a few seconds after)
      for (const t of sentries) {
        if (t.state !== 'in') continue;
        if (t.dx || t.dy || t.awake || ((tick + t.id) % 10 === 0 && rigWithin(t, CROWD_NEAR))) t.crowdT = time;
        if (!(time - (t.crowdT ?? -9) < 3)) { t.avoid = null; continue; }
        t.want = { x: t.dx || 0, y: t.dy || 0, s: SPEED * cfgOf(t).speed }; us.push(t);
      }
      crowd.step(us, DT);
      for (const p of rs) if (p.bot) p.cornerFor = p.corner ? p.navGoal : null;
    }
    for (const b of rs) if (b.bot) steer(b);
    for (const p of rs) {   // the same step the phone predicts for its own drone (shared/sim.js)
      const x0 = p.x, y0 = p.y;
      if (p.dashReq) { startDash(p); p.dashReq = false; }
      const dashing = p.dashN > 0, ms = moveStatsOf(p);
      const r = dashing
        ? S.moveDrone(phys, p.col, p.x, p.y, p.dashDx, p.dashDy, S.DASH.speed, DT, half)
        : S.moveDrone(phys, p.col, p.x, p.y, p.sdx ?? p.dx, p.sdy ?? p.dy, ms.base * (p.stimT > 0 ? 1.5 : 1) * (p.recoilN > 0 ? ms.kick : 1), DT, half);
      p.x = r.x; p.y = r.y;
      if (p.dashN > 0) p.dashN--;
      if (p.dashCd > 0) p.dashCd--;
      p.stimT -= DT; p.stimCd -= DT; p.recoilN--;
      if (p.log) {
        p.log.walked += Math.hypot(p.x - x0, p.y - y0);
        if (p.log.seen === null && tick % 6 === 0 && near(p.x, p.y, S.VIEW.short / 2, o => !o.sentry && o !== p && o.state === 'in' && Math.abs(o.x - p.x) < S.VIEW.short / 2 && Math.abs(o.y - p.y) < S.VIEW.short / 2)) p.log.seen = time - p.log.t0;
      }
      if (p.hp < 100 || p.ar < ms.arMax) {
        const R = ms.regen, dt = time - p.hurtT;
        if (p.hp < 100) { if (dt > R.delay) p.hp = Math.min(100, p.hp + R.rate * DT); }
        else if (p.ar < ms.arMax && dt > R.delay + R.arStagger) p.ar = Math.min(ms.arMax, p.ar + R.arRate * DT);
      }
    }
    if (tick % 15 === 0) planSquads();
    for (let i = 0; i < sentries.length; i++) sentryThink(sentries[i]);
    landStrikes(); landDrops();
    indexUnits();
    // drones don't overlap: nudge apart, still sliding on walls
    const pushR = RAIDER_R * 2, pushR2 = pushR * pushR;
    for (let i = 0; i < rs.length; i++) rs[i]._i = i;
    for (const a of rs) near(a.x, a.y, pushR, b => {
      if (b.sentry || b._i <= a._i || b.state !== 'in' || dist2(a, b) >= pushR2) return;
      const a0 = { x: a.x, y: a.y };
      const ra = S.pushApart(phys, a.col, a, b, DT, half), rb = S.pushApart(phys, b.col, b, a0, DT, half);
      a.x = ra.x; a.y = ra.y; b.x = rb.x; b.y = rb.y;
    });
    S.syncQueries(phys);
    indexUnits();
    pruneAttackers();
    for (const p of rs) (p.bot ? botFire : playerFire)(p);
    for (const p of rs) { p.lx = p.x; p.ly = p.y; }
    for (const q of sentries) { q.lx = q.x; q.ly = q.y; }

    bullets = bullets.filter(b => {
      const nx = b.x + b.vx * DT, ny = b.y + b.vy * DT, src = b.own.state === 'in' ? b.own : null;
      b.life -= DT;
      if (b.life <= 0) { if (b.blast) blast(b, b.x, b.y, src); return false; }
      const hit = S.castShot(phys, b.x, b.y, b.vx, b.vy, DT, b.own.col, b.own.team ? d => sameCrew(b.own, d) : null);   // (a crew's shots fly through each other)
      if (hit && hit.drone && hit.drone.state === 'in' && !(b.hit && b.hit.includes(hit.drone))) {
        const r = hit.drone;
        if (b.own.sentry && r.sentry) return false;   // the Seal's shots don't hurt its own
        if (b.blast) { blast(b, b.x + b.vx * hit.t, b.y + b.vy * hit.t, src, r); return false; }
        const crit = critOf(b, r);
        drainTo(src, b, landed(r, b.own, b.dmg * S.farDmg(b.W, S.REACH - b.life * b.W.speed) * (crit ? (b.W.crit ? b.W.crit.mult : S.CRIT.mult) : 1), src, b.shred, crit));
        if (b.own.log && S.REACH - b.life * b.W.speed > b.W.range + RAIDER_R) b.own.log.farHits++;
        if (!(b.pierce > 0)) return false;
        b.pierce--; (b.hit ||= []).push(r); charge(b, false);
      } else if (hit && !hit.drone) {
        const ix = b.x + b.vx * hit.t, iy = b.y + b.vy * hit.t;
        if (b.bounce > 0) {
          b.bounce--; charge(b, true);
          const dot = b.vx * hit.nx + b.vy * hit.ny;
          if (dot < 0) { b.vx -= 2 * dot * hit.nx; b.vy -= 2 * dot * hit.ny; } else { b.vx = -b.vx; b.vy = -b.vy; }
          b.x = ix + hit.nx * 0.5; b.y = iy + hit.ny * 0.5;
          events.push(['w', ix | 0, iy | 0]);
          return true;
        }
        if (b.blast) { blast(b, ix - b.vx * 0.01, iy - b.vy * 0.01, src); return false; }
        events.push(['w', ix | 0, iy | 0]); return false;
      }
      if (Math.abs(nx) > half || Math.abs(ny) > half) {
        if (b.bounce > 0) { b.bounce--; charge(b, true); if (Math.abs(nx) > half) b.vx = -b.vx; if (Math.abs(ny) > half) b.vy = -b.vy; return true; }
        events.push(['w', nx | 0, ny | 0]); return false;
      }
      b.x = nx; b.y = ny;
      return true;
    });

    rs = rs.filter(p => p.state === 'in');   // anyone downed this step can't loot
    searchCrates();
    pickUp();
    C.update(DT);
    updatePads();
    updateCalls();

    if (feed.length) {
      const before = feed.length;
      feed = feed.filter(f => time - f.t < 6);
      if (feed.length !== before) ver.feed++;
    }
  }

  // what a player sends: the move stick, the aim stick and trigger, taking gear, their loadout, launching
  // the launch screen's choices (build, side, plating, mods...) shape the next run, not the one under way: sent from
  // the field they wait for the next launch
  const LOADOUT = new Set(['mods', 'build', 'side', 'job', 'have', 'carry', 'plate', 'bench', 'rigmods']);
  function input(p, type, d, now = false) {
    if (!p || !d || typeof d !== 'object') return;
    if (LOADOUT.has(type) && p.state === 'in' && !p.bot && !now) { (p.later ||= new Map()).delete(type); p.later.set(type, d); return; }
    if (type === 'input') {
      let dx = Number.isFinite(+d.dx) ? +d.dx : 0, dy = Number.isFinite(+d.dy) ? +d.dy : 0; const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      p.dx = dx; p.dy = dy;
      if (d.dash) {
        p.dashReq = true;
        // the phone says which way (a flick's way, or toward the mouse); without one it goes as startDash picks
        const ddx = +d.ddx, ddy = +d.ddy, dl = Math.hypot(ddx, ddy);
        p.dashTo = Number.isFinite(dl) && dl > 0.5 ? { x: ddx / dl, y: ddy / dl } : null;
      }
      if (d.f !== undefined) input(p, 'aim', { a: d.aiming ? d.a : null, f: d.f });
    }
    if (type === 'aim') {
      const a = +d.a;
      p.aimA = d.a === null || !Number.isFinite(a) ? null : a;
      p.trig = !!d.f;
      if (d.f) p.pull = true;
    }
    if (type === 'equip') {
      const it = items.find(i => i.id === d.id && (i.k === 'g' || i.k === 'd'));
      if (it && p.state === 'in' && dist(p, it) < GRAB && !blocked(p, it)) equip(p, it, d.slot);
    }
    if (type === 'drop' && p.state === 'in') {   // a gun mod off the rig, onto the ground at its feet (undoing an auto-fit)
      const cur = p.kit.mods || [], id = cur[d.mod];
      if (id) { cur.splice(d.mod, 1); p._wKey = ''; addItem(p.x, p.y, 'd', id); p.ignore = items[items.length - 1]; }
    }
    // into the city, with the build and bounty picked on the launch screen (no sooner than RELAUNCH after the last life ended)
    if (type === 'launch' && !p.bot && p.state !== 'in') p.launch = true;
    if (type === 'mods') p.modPick = S.cleanMods(d.mods);
    if (type === 'crew' && !p.bot && typeof d.code === 'string' && /^[a-z0-9]{4,12}$/.test(d.code)) p.team = crewOf(d.code);
    if (type === 'build' && BUILDS[d.id]) p.build = d.id;
    if (type === 'side' && (d.id === 'human' || d.id === 'visitor')) p.side = d.id;
    if (type === 'job' && S.JOB_IDS.includes(d.id)) p.jobPick = d.id;
    if (type === 'have') { p.have = d.relics.filter(r => RELICS.includes(r)); p.perks = S.rewardsOf(p.have); }
    if (type === 'carry') { p.carry = keepable(d.kit); p.carryTiers = keepableTiers(d.kit, d.tiers); }
    if (type === 'plate') p.plate = d.lvl;
    if (type === 'bench') { p.bench = Math.max(0, Math.min(S.ENERGY_LEVELS.length - 1, +d.lvl || 0)); p.rigMods = S.validRigMods(p.rigMods || [], p.bench); }
    if (type === 'rigmods') p.rigMods = S.validRigMods(d.mods, p.bench || 0);
    if (type === 'name') { const name = String(d.name).trim().slice(0, 12); const reserved = ['THE CITY', 'A SENTRY', 'WARDEN', 'THE WARDEN', ...S.WARDEN_NAMES, ...BOT_NAMES].some(n => n.slice(0, 12).toUpperCase() === name.toUpperCase()); p.name = name && !reserved ? name : 'Raider'; }
  }
  function dispose() { building = null; if (crowd) crowd.destroy(); if (nav) { nav.destroy(); navMesh.destroy(); } phys = nav = navMesh = crowd = null; }
  function removePlayer(p) {
    if (!players[p.id]) return;
    if (p.state === 'in') endLife(p, 'left');
    dropDrone(p); p.state = 'gone';
    const i = rs.indexOf(p); if (i >= 0) rs.splice(i, 1);
    delete players[p.id]; ids.give(p.id);
    for (const k in players) if (players[k].rival === p) players[k].rival = null;   // (a rig that's gone is nobody's rival)
    if (p.team && !Object.values(players).some(o => o.team === p.team)) for (const [code, n] of crewIds) if (n === p.team) crewIds.delete(code);
  }
  // the numbers the HUD needs that aren't stored anywhere
  const info = () => { let alive = 0, people = 0; for (const k in players) { const p = players[k]; if (p.state === 'in') alive++; if (!p.bot) people++; } return { alive, people }; };

  return {
    get players() { return players; }, get items() { return items; }, set items(v) { for (const it of v) it.born ??= time; items = v; ver.items++; }, get crates() { return crates; },
    set crates(v) { crates = v; crateGrid.clear(); v.forEach((c, i) => { c.id ??= i; c.openT ??= 0; c.back ??= 0; crateGrid.add(c); }); ver.crates++; },
    get pads() { return pads; }, get evac() { return evac ? Math.max(0, Math.ceil(evac.closeAt - time)) : 0; }, get wardenBack() { return wardenT === null ? 0 : Math.max(0, Math.ceil(wardenT - time)); }, get closed() { return !!(evac && evac.shut); }, set pads(v) { pads = v; ver.pads++; }, get ver() { return ver; }, get sentries() { return sentries; },
    set sentries(v) { for (const t of sentries) if (!v.includes(t)) dropDrone(t); sentries = v; },
    get warden() { return sentries.find(t => t.elite && t.state === 'in') || null; }, get walls() { return walls; }, set walls(w) { walls = w; buildWorld(); },
    districtAt: pt => districtAt(pt), get bullets() { return bullets; },
    get seed() { return seed; }, get deal() { return deal; }, get shift() { return shift(); }, get time() { return time; }, set time(t) { time = t; }, get feed() { return feed; }, get size() { return size; },
    get contracts() { return C; }, get marks() { return C.marks(); },
    get events() { return events; }, takeLives() { const l = lives; lives = []; return l; }, takeCalls() { const c = calls; calls = []; return c; }, get phys() { return phys; }, humans,
    near, nearestRig, population, evacuate, addPlayer, removePlayer, dispose, start, startOffThread, update, deploy, damageRaider, damageSentry, openCrate, equip, input, info, extract,
  };
}

export { init, createWorld, T as TUNE, EXTRACT, CALL_ARM, PAD_R, GEAR, BUILDS, LOOT, PAID, TICK, armorOf, weaponOf };
