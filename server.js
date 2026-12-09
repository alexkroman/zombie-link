// Braking Light — a tiny 8-bit multiplayer battle royale for phones.
// The server is a Colyseus app: each room runs one match (game.js) for up to 8 people, with bots
// filling the empty places, and Colyseus keeps every phone's copy of the room's state in sync.
// Each phone predicts its own drone's movement (Colyseus input prediction): it sends its stick as a
// stream of inputs, one per 30 Hz step, and the server runs the very same step (shared/sim.js).
// Run: npm install && node server.js   then open http://localhost:3000
const path = require('path');
const fs = require('fs');
const { createHistogram, monitorEventLoopDelay } = require('perf_hooks');
const { z } = require('zod');
const { Server, Room, validate, ServerError } = require('colyseus');
const { WebSocketTransport } = require('@colyseus/ws-transport');
const { schema, t, StateView } = require('@colyseus/schema');
const { init, createMatch, createCityPool, TICK, EXTRACT, armorOf, weaponOf, GEAR } = require('./game');
const { BUILDS, PLATING, BOUNTY_IDS, MOD_IDS, MOD_SLOTS, modKey, DASH, ENERGY_LEVELS, RIG_MOD_IDS, MAX_RIG_MODS } = require('./shared/sim');
const { navPool } = require('./navworker');
// every room's new cities get their navigation mesh from these workers, so building one doesn't stall the others
// (NAV_WORKERS=0 builds on the game's thread, as the tools and tests do). Workers auto-terminate after 15 s idle
// to reclaim their ~100 MB V8/WASM heap, and CITY_POOL shares read-only Recast navmeshes across rooms.
const NAV_WORKERS = process.env.NAV_WORKERS !== undefined ? +process.env.NAV_WORKERS : 1;
const buildNav = NAV_WORKERS > 0 ? navPool(NAV_WORKERS) : null;
const CITY_POOL = process.env.CITY_POOL !== undefined ? +process.env.CITY_POOL : (process.env.SEED ? 0 : 8);
const cityPool = CITY_POOL > 0 ? createCityPool({ maxPerSize: CITY_POOL, buildNav }) : null;
// PATCH_HZ: network state patch rate (simulation & client prediction stay at 30 Hz; client lerps with 80 ms buffer)
const PATCH_HZ = +process.env.PATCH_HZ || 20;
// MAX_GAMES: the most rooms one server runs. Past it a new room is refused, and the phone waits and tries again.
const MAX_GAMES = +process.env.MAX_GAMES || 36;
let games = 0;

const PORT = +process.env.PORT || 3000;

// ---------- what every phone sees, kept in sync by Colyseus (only changes are sent) ----------
const Player = schema({
  id: t.uint16().default(0), name: t.string().default(''), color: t.string().default(''), s: t.string().default('spec'),
  x: t.float32().default(0), y: t.float32().default(0), aim: t.float32().default(0), hurt: t.boolean().default(false), stim: t.boolean().default(false),
  dash: t.boolean().default(false), dashCd: t.uint8().default(0),   // currently dashing; dash cooldown progress (0 when ready, 1-100 while recharging)
  hp: t.uint8().default(100), ar: t.uint8().default(0), arMax: t.uint8().default(0),
  weapon: t.string().default(''), armor: t.string().default(''), gadget: t.string().default(''), mods: t.string().default(''), offer: t.uint32().default(0),
  wt: t.uint8().default(1), at: t.uint8().default(1), gt: t.uint8().default(1),
  kills: t.uint8().default(0), score: t.uint16().default(0), place: t.uint8().default(0), killer: t.string().default(''), killerId: t.uint16().default(0), build: t.string().default(''), side: t.string().default('human'), bot: t.boolean().default(false),
  ammo: t.uint8().default(0), rl: t.uint8().default(0),   // rounds left; reloading (0-100, 0 when not)
  salvage: t.uint16().default(0), cores: t.uint8().default(0), relics: t.uint8().default(0), mats: t.uint8().default(0), ext: t.uint8().default(0),   // what it carries; how far through extracting (0-100)
}, 'Player');
const Item = schema({ x: t.int16().default(0), y: t.int16().default(0), k: t.string().default('s'), v: t.string().default(''), t: t.uint8().default(1) }, 'Item');
const Pad = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), in: t.uint8().default(0),
  call: t.uint8().default(0), shut: t.boolean().default(false) }, 'Pad');   // in: seconds until it opens; call: seconds until a called lift comes (0: none); shut: too late for a lift
// one of the Seal's sentries (or the sector's named Warden when e is true): a = aim, on = it has a rig in its sights
const Sentry = schema({ x: t.float32().default(0), y: t.float32().default(0), a: t.float32().default(0), on: t.boolean().default(false), hurt: t.boolean().default(false), hp: t.uint16().default(0), hpMax: t.uint16().default(280), e: t.boolean().default(false), name: t.string().default('') }, 'Sentry');
const District = schema({ x: t.int16().default(0), y: t.int16().default(0), k: t.string().default('') }, 'District');   // a district's centre: the ground looks its kind
const Wall = schema({ x: t.int16().default(0), y: t.int16().default(0), w: t.int16().default(0), h: t.int16().default(0), k: t.string().default('w') }, 'Wall');
const Crate = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), t: t.float32().default(0), v: t.boolean().default(false) }, 'Crate');   // t: how far through opening (0-1); v: a vault
const Vault = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), t: t.uint8().default(0) }, 'Vault');   // every vault, for the map (t: 0-100 cracked)
const State = schema({
  phase: t.string().default('live'), t: t.uint16().default(0), size: t.uint16().default(0), match: t.uint16().default(0), deal: t.uint16().default(0),
  alive: t.uint8().default(0), join: t.boolean().default(true), next: t.uint8().default(0), over: t.uint8().default(0),
  gates: t.uint16().default(0),   // seconds until the gates close (every pad shuts; anyone still in the city goes down)
  wx: t.int16().default(0), wy: t.int16().default(0), wup: t.boolean().default(false), wname: t.string().default(''), whot: t.boolean().default(false),   // the sector's named Warden (always shown on the map/edge while alive)
  pads: t.array(Pad), vaults: t.array(Vault), feed: t.array('string'),
  walls: t.array(Wall), districts: t.array(District),   // the city: set once a match (state.match changes with it)
  // each phone is sent only the drones, loot and crates near it (Colyseus state views, see views() below):
  // no seeing through the fog of the screen edge, and fewer bytes when the map is busy
  players: t.map(Player).view(), items: t.map(Item).view(), crates: t.map(Crate).view(), sentries: t.map(Sentry).view(),
}, 'State');
// one step of the move stick (length up to 1): what the phone sends 30 times a second
// one step of a phone's thumbs: the move stick, the aim (a, while aiming) and the trigger (f), sent together so the
// server fires on the same step the phone predicted. s: the phone's own guess that this step is slowed by recoil,
// which only its prediction uses (the server works the slowdown out itself)
const MoveInput = schema({ dx: t.float32().default(0), dy: t.float32().default(0), a: t.float32().default(0), aiming: t.boolean().default(false),
  f: t.boolean().default(false), s: t.boolean().default(false),
  dash: t.boolean().default(false), dashing: t.boolean().default(false), ddx: t.float32().default(0), ddy: t.float32().default(0) }, 'MoveInput');

// every other message is checked before it reaches the game (zod); Colyseus disconnects a phone that sends a malformed one
const Equip = z.object({ id: z.number().int().positive(), slot: z.number().int().min(0).max(MOD_SLOTS - 1).optional() });
const Name = z.object({ name: z.string().max(40) });
const Build = z.object({ id: z.enum(Object.keys(BUILDS)) });
const Side = z.object({ id: z.enum(['human', 'visitor']) });
const Job = z.object({ id: z.enum(BOUNTY_IDS) });   // the bounty picked for the next launch
const Mods = z.object({ mods: z.array(z.enum(MOD_IDS)).max(MOD_SLOTS) });   // bench-fitted gun mods for the next launch
const Have = z.object({ relics: z.array(z.string().max(40)).max(64) });   // the relics in the phone's archive
// who's playing, for the play log: a random id the phone made up and the day it first played. Nothing else about the person
const Anon = z.object({ anon: z.string().regex(/^[a-z0-9]{8,16}$/), first: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), touch: z.boolean() });
const Perf = z.object({ fps: z.number().min(0).max(1000), low: z.number().min(0).max(1000), long: z.number().min(0).max(1), ping: z.number().min(0).max(60000), w: z.number().int().min(0).max(10000), h: z.number().int().min(0).max(10000), secs: z.number().min(0).max(36000) });   // how a phone ran one life
const Away = z.object({}).strict();   // (nothing: the message is the news)
const Plate = z.object({ lvl: z.number().int().min(0).max(PLATING.length) });   // the plating it has bought
const Bench = z.object({ lvl: z.number().int().min(0).max(ENERGY_LEVELS.length - 1) });   // the rig energy bench level
const RigMods = z.object({ mods: z.array(z.enum(RIG_MOD_IDS)).max(MAX_RIG_MODS) });   // socketed rig combat mods
const Slot = z.string().max(20).optional();
const Tier = z.number().int().min(1).max(3).optional();
const Carry = z.object({
  kit: z.object({ weapon: Slot, armor: Slot, gadget: Slot, mods: z.array(z.string().max(24)).max(MOD_SLOTS).optional() }).nullable(),
  tiers: z.object({ weapon: Tier, armor: Tier, gadget: Tier }).nullable().optional(),
});   // gear, tiers & mods it got out with or equipped from Stash (the game checks it's real)
// join options: checked by the same schemas as the messages they stand for (one bad field never blocks a join)
const opt = s => s.optional().catch(undefined);
const JoinOptions = z.object({
  name: opt(Name.shape.name), build: opt(Build.shape.id), side: opt(Side.shape.id), job: opt(Job.shape.id),
  have: opt(Have.shape.relics), plate: opt(Plate.shape.lvl), bench: opt(Bench.shape.lvl),
  carry: opt(Carry.shape.kit), carryTiers: opt(Carry.shape.tiers), mods: opt(Mods.shape.mods), rigMods: opt(RigMods.shape.mods),
  anon: opt(Anon.shape.anon), first: opt(Anon.shape.first), touch: opt(Anon.shape.touch),
}).catch({});

// copy the plain match objects into the synced state; Colyseus only sends what changed.
// Each synced type has a table: field -> how to read it from the match. Every schema field must have one
// (checked when the server starts), so a field added to a schema can't silently never sync.
const set = (o, k, v) => { if (o[k] !== v) o[k] = v; };
const copy = (s, table, src, m) => { for (const k in table) set(s, k, table[k](src, m)); };
const PLAYER = {
  id: p => p.id, name: p => p.name, color: p => p.color, s: p => p.state,
  x: p => p.x, y: p => p.y, aim: p => Math.round(p.aim * 50) / 50, hurt: (p, m) => m.time - p.hitT < 0.15, stim: p => p.stimT > 0,
  dash: p => (p.dashN || 0) > 0, dashCd: p => (p.dashCd || 0) > 0 ? Math.max(1, Math.round(100 * (1 - p.dashCd / DASH.cd))) : 0,
  hp: p => Math.max(0, Math.ceil(p.hp)), ar: p => Math.ceil(p.ar), arMax: p => armorOf(p),
  weapon: p => p.kit.weapon, armor: p => p.kit.armor, gadget: p => p.kit.gadget, mods: p => modKey(p.kit.mods), offer: p => (p.offer ? p.offer.id : 0),
  wt: p => (p.tiers && p.tiers.weapon) || 1, at: p => (p.tiers && p.tiers.armor) || 1, gt: p => (p.tiers && p.tiers.gadget) || 1,
  kills: p => p.kills, score: p => (p.bounty || 0) + (p.banked || 0), place: p => p.place,   // score: bounties plus what you got out
   killer: p => p.killer || '', killerId: p => p.killerId || 0, build: p => p.build, side: p => p.side, bot: p => !!p.bot,
  ammo: p => Math.max(0, p.ammo ?? 0), rl: p => { if (!(p.reloadT > 0)) return 0; const W = weaponOf(p); return W && W.reload ? Math.max(1, Math.min(100, Math.round(100 * (1 - p.reloadT / W.reload)))) : 0; },
  salvage: p => Math.min(65535, p.salvage || 0), cores: p => Math.min(255, p.cores || 0), relics: p => Math.min(255, (p.relics || []).length), mats: p => Math.min(255, (p.mats || []).length), ext: p => Math.min(100, Math.round(100 * (p.ext || 0) / EXTRACT)),
};
const ITEM = { x: it => it.x | 0, y: it => it.y | 0, k: it => it.k, v: it => String(it.v), t: it => it.t || 1 };   // loot never moves: set once
const CRATE = { x: c => c.x | 0, y: c => c.y | 0, open: c => c.open, t: c => Math.round(c.t * 20) / 20, v: c => !!c.vault };
const VAULT = { x: c => c.x | 0, y: c => c.y | 0, open: c => c.open, t: c => Math.min(100, Math.round(c.t * 100)) };
const PAD = { x: d => d.x | 0, y: d => d.y | 0, open: d => d.open, in: (d, m) => Math.max(0, Math.ceil(d.at - m.time)),
  call: (d, m) => (d.call ? Math.max(1, Math.ceil(EXTRACT - (m.time - d.call.t))) : 0), shut: d => !!d.shut };
const SENTRY = { x: q => q.x, y: q => q.y, a: q => Math.round(q.aim * 50) / 50, on: q => !!q.tgt, hurt: (q, m) => m.time - q.hitT < 0.15,
  hp: q => Math.min(65535, Math.max(0, Math.ceil(q.hp))), hpMax: q => q.hpMax || 280, e: q => !!q.elite, name: q => q.name || 'SENTRY' };
const WALL = { x: w => w.x, y: w => w.y, w: w => w.w, h: w => w.h, k: w => w.k };
const STATE = {   // the room's own fields (walls and the collections are filled below)
  phase: ({ m }) => m.phase, deal: ({ m }) => m.deal, t: ({ m }) => m.time | 0, size: ({ m }) => m.size,
  alive: ({ info }) => info.alive, join: ({ info }) => info.join, next: ({ info }) => Math.max(0, info.next), over: ({ info }) => info.over,
  gates: ({ m }) => Math.ceil(m.gates),
  wx: ({ warden }) => warden ? (warden.x | 0) : 0, wy: ({ warden }) => warden ? (warden.y | 0) : 0,
  wup: ({ warden }) => !!warden, wname: ({ warden }) => warden ? warden.name : '',
  whot: ({ m, warden }) => !!(warden && (warden.tgt || m.time - warden.hitT < 3)),
};
for (const [S, table, own] of [[Sentry, SENTRY], [Player, PLAYER], [Item, ITEM], [Crate, CRATE], [Vault, VAULT], [Pad, PAD], [Wall, WALL],
  [State, STATE, ['players', 'items', 'crates', 'sentries', 'pads', 'vaults', 'feed', 'walls', 'districts', 'match']]]) {
  const missing = Object.keys(new S().toJSON()).filter(k => !(k in table) && !(own || []).includes(k));
  if (missing.length) throw new Error(`server.js: no sync rule for ${S.name || 'a schema'} field(s) ${missing.join(', ')}`);
}
function unsee(clients, obj) {
  if (!clients || !obj) return;
  for (let i = 0; i < clients.length; i++) {
    const u = clients[i].userData;
    if (u && u.seen) u.seen.delete(obj);
  }
}
function mirror(m, st, clients) {
  const ctx = { m, info: m.info(), warden: m.warden };
  copy(st, STATE, ctx);

  const ps = m.players;
  st.players.forEach((s, key) => { if (!ps[key]) { st.players.delete(key); unsee(clients, s); } });
  for (const key in ps) {
    const p = ps[key];
    let s = st.players.get(key);
    if (!s) { s = new Player(); st.players.set(key, s); }
    copy(s, PLAYER, p, m);
  }

  const sents = m.sentries;
  let activeSents = 0;
  for (let i = 0; i < sents.length; i++) {
    const q = sents[i];
    const key = String(q.id);
    if (q.state !== 'in') {
      const old = st.sentries.get(key);
      if (old) { st.sentries.delete(key); unsee(clients, old); }
      continue;
    }
    activeSents++;
    let s = st.sentries.get(key);
    if (!s) { s = new Sentry(); st.sentries.set(key, s); }
    copy(s, SENTRY, q, m);
  }
  if (st.sentries.size !== activeSents) {
    const liveIds = new Set();
    for (let i = 0; i < sents.length; i++) if (sents[i].state === 'in') liveIds.add(String(sents[i].id));
    st.sentries.forEach((s, key) => { if (!liveIds.has(key)) { st.sentries.delete(key); unsee(clients, s); } });
  }

  const ver = m.ver;
  if (st._itemsVer !== ver.items || st.items.size !== m.items.length) {
    st._itemsVer = ver.items;
    const ids = new Set();
    for (let i = 0; i < m.items.length; i++) ids.add(String(m.items[i].id));
    st.items.forEach((s, key) => { if (!ids.has(key)) { st.items.delete(key); unsee(clients, s); } });
    for (let i = 0; i < m.items.length; i++) {
      const it = m.items[i], key = String(it.id);
      if (!st.items.has(key)) { const s = new Item(); copy(s, ITEM, it, m); st.items.set(key, s); }
    }
  }

  if (st._cratesVer !== ver.crates || st.crates.size !== m.crates.length) {
    st._cratesVer = ver.crates;
    if (st.crates.size !== m.crates.length) { st.crates.forEach(s => unsee(clients, s)); st.crates.clear(); }
    let vi = 0;
    for (let i = 0; i < m.crates.length; i++) {
      const c = m.crates[i], key = String(i);
      let s = st.crates.get(key);
      if (!s) { s = new Crate(); st.crates.set(key, s); }
      copy(s, CRATE, c, m);
      if (c.vault) {
        let vs = st.vaults[vi];
        if (!vs) { vs = new Vault(); st.vaults.push(vs); }
        copy(vs, VAULT, c, m);
        vi++;
      }
    }
    while (st.vaults.length > vi) st.vaults.pop();
  }

  const sec = m.time | 0;
  if (st.pads.length !== m.pads.length || st._padSec !== sec || st._padsVer !== ver.pads) {
    st._padSec = sec; st._padsVer = ver.pads;
    if (st.pads.length !== m.pads.length) st.pads.clear();
    for (let i = 0; i < m.pads.length; i++) {
      let s = st.pads[i];
      if (!s) { s = new Pad(); st.pads.push(s); }
      copy(s, PAD, m.pads[i], m);
    }
  }

  if (st._feedVer !== ver.feed) {
    st._feedVer = ver.feed;
    st.feed.clear();
    for (let i = 0; i < m.feed.length; i++) st.feed.push(m.feed[i].text);
  }
}

// how far from its drone a screen can see: every screen shows the same 800 x 1280 world units (shared/sim.js
// VIEW), about 760 from its middle to a corner, plus up to 140 of camera lead; the scanner gadget reaches 700. A little farther before things drop out of
// view again, so a drone on the edge doesn't flicker in and out.
const VIEW = 1100, VIEW_OUT = 1250;
const DRAIN = +process.env.DRAIN_SECS || 280;   // seconds a deploy lets a match play on (inside Render's shutdown delay, at most 300)
const RECONNECT = 30;   // seconds a dropped phone has to come back to its rig (the phone retries about as long)
// the events that happen somewhere (shots, hits, sparks, wrecks) carry x, y at [1], [2]; the rest are
// about one drone, whose id is at [1]
const PLACED = new Set(['b', 'h', 'w', 'x', 'B', 'X', 'D']);
// a phone's eye: its drone while it's in the field. Out of it (waiting, watching, between matches) it sees everything.
// whether a shot, hit or wreck is your own (as shooter or target), wherever it is
const involves = (e, id) => (e[0] === 'b' ? e[6] === id : e[0] === 'D' ? e[3] === id : (e[0] === 'h' || e[0] === 'x') && (e[3] === id || e[4] === id));
// a rig whose phone has gone (put away, or dropped): it stops where it is, not firing, until the phone's next input
const halt = (m, p) => { if (p) { m.input(p, 'input', { dx: 0, dy: 0, a: 0, aiming: false, f: false, dash: false }); p.pull = false; } };
const eyeOf = (m, p) => (m.phase === 'live' && p && p.state === 'in' ? p : null);

class BattleRoom extends Room {
  maxClients = 8;   // people; bots fill the rest of the match

  inputs = this.defineInput(MoveInput);   // the thumbs (move, aim, trigger), one buffered step at a time per phone

  messages = {
    equip: validate(Equip, (client, d) => this.match.input(client.userData.p, 'equip', d)), // take the gear you're standing on
    name: validate(Name, (client, d) => this.match.input(client.userData.p, 'name', d)),
    build: validate(Build, (client, d) => this.match.input(client.userData.p, 'build', d)),   // the starter build for your next launch
    side: validate(Side, (client, d) => this.match.input(client.userData.p, 'side', d)),      // human or Visitor drone (its look)
    job: validate(Job, (client, d) => this.match.input(client.userData.p, 'job', d)),          // the bounty for your next launch
    mods: validate(Mods, (client, d) => this.match.input(client.userData.p, 'mods', d)),       // bench-fitted weapon mods for your next launch
    have: validate(Have, (client, d) => this.match.input(client.userData.p, 'have', d)),      // the archive, after it changes
    plate: validate(Plate, (client, d) => this.match.input(client.userData.p, 'plate', d)),   // plating, after buying more
    bench: validate(Bench, (client, d) => this.match.input(client.userData.p, 'bench', d)),   // rig energy capacity upgrade
    rigmods: validate(RigMods, (client, d) => this.match.input(client.userData.p, 'rigmods', d)),   // socketed rig combat mods
    perf: validate(Perf, (client, d) => stat('perf', { room: this.roomId, anon: client.userData.p.anon || '', ...d })),   // frame rate and ping over a life
    carry: validate(Carry, (client, d) => this.match.input(client.userData.p, 'carry', d)),   // the gear kept from extracting or equipped from Stash
    away: validate(Away, client => halt(this.match, client.userData && client.userData.p)),
    bye: validate(Away, client => { if (client.userData) client.userData.bye = true; }),   // the LEAVE button, just before the phone goes: the log tells it from a closed tab or a lost line   // the phone was put away: no stick or trigger left held
  };

  async onCreate() {
    if (games >= MAX_GAMES) { stat('full', { games }); throw new ServerError(503, 'FULL'); }
    games++; this.counted = true;
    this.state = new State();
    // SEED=<n> starts the room on that seed: a match the log names replays, as far as bots go (people never play the same twice)
    this.match = createMatch({ seed: process.env.SEED ? +process.env.SEED >>> 0 : undefined, buildNav, cityPool, onWalls: (walls, districts = []) => {
      const sw = this.state.walls; sw.clear();
      for (const w of walls) { const s = new Wall(); copy(s, WALL, w); sw.push(s); }
      const sd = this.state.districts; sd.clear();
      for (const d of districts) { const s = new District(); s.x = Math.round(d.x); s.y = Math.round(d.y); s.k = d.k; sd.push(s); }
      this.state.match++;
      console.log(`room ${this.roomId} match ${this.state.match} seed ${this.match.seed}`);   // to replay a match someone reports
    } });
    this.match.syncBots();
    await this.match.newMatchOffThread();     // a city to show behind the first matchmaking countdown (built off the game's thread: a room opening doesn't stall the others)
    this.match.startLobby();
    this.setPatchRate(1000 / PATCH_HZ);
    this.tickHist = createHistogram(); this.tickCount = 0; this.tickOver = 0;   // step duration in 0.01 ms units (O(1) memory)
    this.syncTick = 0; this.lastPhase = this.match.phase;
    const VIEW_OUT2 = VIEW_OUT * VIEW_OUT;
    this.setFixedTimestep(() => {
      const t0 = performance.now();
      // one buffered stick input per phone per step (if one is late, the drone keeps its last heading)
      for (const client of this.clients) {
        const inp = client.userData && this.inputs.get(client.sessionId).next();
        if (inp) this.match.input(client.userData.p, 'input', inp);
      }
      this.match.update();
      for (const l of this.match.takeLives()) if (!l.bot) stat('life', { room: this.roomId, ...l });
      for (const m of this.match.takeMatches()) {   // a match with people in it: was its loot found, and did the server keep up?
        const h = this.tickHist, n = this.tickCount;
        const p = q => +(n ? h.percentile(q) / 100 : 0).toFixed(2);
        if (m.people) stat('match', { room: this.roomId, ...m, tick: { p50: p(50), p99: p(99), max: +(n ? h.max / 100 : 0).toFixed(2), over: +(this.tickOver / Math.max(1, n)).toFixed(4), budget: +TICK.toFixed(1) } });
        h.reset(); this.tickCount = 0; this.tickOver = 0;
      }   // a match with people in it: was its loot found?
      for (const c of this.match.takeCalls()) if (c.people) stat('lift', { room: this.roomId, ...c });   // a lift a person held: was it a fight?
      const stTick = ++this.syncTick, phaseChanged = this.match.phase !== this.lastPhase;
      this.lastPhase = this.match.phase;
      if (this.match.phase === 'live' || phaseChanged || stTick % 3 === 0) {
        mirror(this.match, this.state, this.clients);
      }
      // views: 10 Hz in live play (VIEW/VIEW_OUT has a 150-unit hysteresis buffer), immediate on phase change
      if (phaseChanged || (this.match.phase === 'live' ? stTick % 3 === 0 : stTick % 15 === 0)) {
        this.views();
      }
      // shots, hits and deaths go out as one-off events: each phone draws its own tracers and sparks.
      // Like the state, each phone only hears about what happens near it (and everything about its own drone).
      const evs = this.match.events;
      if (evs.length) for (const client of this.clients) {
        const p = client.userData && client.userData.p, eye = eyeOf(this.match, p); if (!p) continue;
        const mine = eye ? evs.filter(e => {
          if (!PLACED.has(e[0])) return e[1] === p.id;
          const dx = e[1] - eye.x, dy = e[2] - eye.y;
          return dx * dx + dy * dy < VIEW_OUT2 || involves(e, p.id);
        }) : evs.filter(e => PLACED.has(e[0]) || e[1] === p.id);
        if (mine.length) client.send('ev', mine);
      }
      const ms = performance.now() - t0, centi = Math.max(1, Math.round(ms * 100));
      this.tickHist.record(centi); this.tickCount++; if (ms > TICK) this.tickOver++;
      load.steps++; load.hist.record(centi); load.rooms.add(this);
      this.drain();
    }, 1000 / TICK);
  }

  // what each phone can see: drones, loot and crates within VIEW of its drone (dropping out past VIEW_OUT),
  // its own drone always, and everything while it isn't in the field
  views() {
    const m = this.match, st = this.state, IN = VIEW * VIEW, OUT = VIEW_OUT * VIEW_OUT;
    const drones = [];   // [the game's drone, its schema], once a step for every phone
    for (const q of Object.values(m.players)) { const s = st.players.get(String(q.id)); if (s) drones.push(q, s); }
    for (const client of this.clients) {
      const p = client.userData && client.userData.p, v = client.view; if (!p || !v) continue;
      const eye = eyeOf(m, p), seen = client.userData.seen;   // what this phone is sent (StateView's own has() can't be trusted
      const show = (obj, x, y) => {                          // for a drone that's in more than one phone's view)
        const dx = eye ? x - eye.x : 0, dy = eye ? y - eye.y : 0, d = dx * dx + dy * dy, has = seen.has(obj);   // (squared)
        if (!has && d < IN) { v.add(obj); seen.add(obj); } else if (has && d > OUT) { v.remove(obj); seen.delete(obj); }
      };
      for (let i = 0; i < drones.length; i += 2) { const q = drones[i]; if (q === p) show(drones[i + 1], eye ? eye.x : 0, eye ? eye.y : 0); else show(drones[i + 1], q.x, q.y); }
      st.items.forEach(s => show(s, s.x, s.y));
      st.crates.forEach(s => show(s, s.x, s.y));
      st.sentries.forEach(s => show(s, s.x, s.y));
    }
  }

  onJoin(client, options) {
    // the join's options are the phone's name, build and side: the messages they stand for, checked by one Zod schema
    const o = JoinOptions.parse(options ?? {});
    const join = [
      o.name !== undefined && ['name', { name: o.name }],
      o.build !== undefined && ['build', { id: o.build }],
      o.side !== undefined && ['side', { id: o.side }],
      o.job !== undefined && ['job', { id: o.job }],
      o.have !== undefined && ['have', { relics: o.have }],
      o.plate !== undefined && ['plate', { lvl: o.plate }],
      o.bench !== undefined && ['bench', { lvl: o.bench }],
      ['carry', { kit: o.carry ?? null, tiers: o.carryTiers ?? null }],
      o.mods !== undefined && ['mods', { mods: o.mods }],
      o.rigMods !== undefined && ['rigmods', { mods: o.rigMods }],
    ].filter(Boolean);
    const p = this.match.addPlayer('Raider', false, join);
    if (o.anon !== undefined) p.anon = o.anon;
    stat('join', { room: this.roomId, anon: p.anon || '', first: o.first || '', touch: o.touch ?? null, people: this.clients.length, archive: (p.have || []).length, plate: p.plate || 0 });
    this.match.syncBots();
    client.userData = { p, seen: new Set(), at: Date.now() };
    client.view = new StateView();
    client.send('you', { id: p.id });
    mirror(this.match, this.state, this.clients);
    this.views();
  }

  // a phone that drops without leaving (put away mid-match, a tunnel, a switch of network) has RECONNECT seconds to
  // come back to its rig. The rig stops where it is (no stick, no trigger) and can still be shot meanwhile, so
  // dropping is no way out of a fight. After that the phone has left (onLeave).
  onDrop(client) {
    const u = client.userData; if (!u) return;
    halt(this.match, u.p); u.p.dropped = true; u.dropped = true;   // (not deployed into a new match until it's back)
    stat('drop', { room: this.roomId, anon: u.p.anon || '', phase: this.match.phase });
    this.allowReconnection(client, RECONNECT);
  }
  onReconnect(client) {
    const u = client.userData; if (!u) return;
    u.p.dropped = false; u.dropped = false;
    client.send('you', { id: u.p.id });
    stat('back', { room: this.roomId, anon: u.p.anon || '', phase: this.match.phase });
  }

  onLeave(client) {
    if (!client.userData) return;
    const p = client.userData.p;
    this.match.removePlayer(p);
    for (const l of this.match.takeLives()) if (!l.bot) stat('life', { room: this.roomId, ...l });   // walked away mid-match
    stat('leave', { room: this.roomId, anon: p.anon || '', mins: +((Date.now() - client.userData.at) / 60000).toFixed(1), phase: this.match.phase,
      how: this.moved ? 'deploy' : client.userData.bye ? 'button' : client.userData.dropped ? 'drop' : 'closed' });   // why the phone went
  }

  // a deploy: the new server takes new phones while this one finishes what's in hand. A match being played goes on to
  // its end (or until DRAIN runs out); then the room tells its phones to move, and they rejoin on the new server by themselves.
  onBeforeShutdown() {
    this.drainAt = Date.now() + DRAIN * 1000;
    stat('drain', { room: this.roomId, phase: this.match.phase, people: this.clients.length });
    this.broadcast('update', {});
    this.drain();
  }
  drain() {
    if (!this.drainAt || this.moved) return;
    const playing = this.match.phase === 'over' || (this.match.phase === 'live' && this.clients.some(c => c.userData && c.userData.p.state === 'in'));   // someone's still in the field, or the results show
    if (playing && Date.now() < this.drainAt) return;
    this.moved = true;
    this.broadcast('move', {});
    this.clock.setTimeout(() => this.disconnect().catch(() => {}), 500);   // (the message first)
  }

  onDispose() { if (this.counted) { games--; this.counted = false; } this.disposed = true; load.rooms.delete(this); this.match.dispose(); }
}

// the play log: one JSON line per event, which tools/logs.js reads back from the host's logs
// v: the build (Render sets RENDER_GIT_COMMIT), so a change's effect can be read off before and after it
const VERSION = (process.env.RENDER_GIT_COMMIT || '').slice(0, 7);
function stat(t, d) { if (!process.env.NO_STATS) console.log('stat ' + JSON.stringify({ t, at: new Date().toISOString(), v: VERSION, ...d })); }
// how hard the server is working, every LOAD_SECS (default 60) while any room is open: rooms and people; the steps each room
// actually ran a second (30 is full speed: fewer means the game is running in slow motion); how long a step took; the CPU
// used (1 is one whole core: the plan's share is the limit, 0.5 on a half-CPU plan); memory; and how late the event loop ran
const LOAD_SECS = +process.env.LOAD_SECS || 60, load = { steps: 0, hist: createHistogram(), rooms: new Set() };
const loop = monitorEventLoopDelay({ resolution: 10 }); loop.enable();
let cpu0 = process.cpuUsage(), wall0 = performance.now();
setInterval(() => {
  const cpu = process.cpuUsage(cpu0), wall = performance.now() - wall0; cpu0 = process.cpuUsage(); wall0 = performance.now();
  const rooms = [...load.rooms].filter(r => !r.disposed), q = f => +(load.steps ? load.hist.percentile(f) / 100 : 0).toFixed(2);
  if (rooms.length) stat('load', { rooms: rooms.length, people: rooms.reduce((n, r) => n + r.clients.length, 0), live: rooms.filter(r => r.match.phase === 'live').length,
    stepsPerSec: +(load.steps / rooms.length / (wall / 1000)).toFixed(1), stepMs: { p50: q(50), p99: q(99), max: +(load.steps ? load.hist.max / 100 : 0).toFixed(2) },
    cpu: +((cpu.user + cpu.system) / 1000 / wall).toFixed(3), rssMB: Math.round(process.memoryUsage().rss / 1048576), heapMB: Math.round(process.memoryUsage().heapUsed / 1048576),
    lagMs: { p50: +(loop.percentile(50) / 1e6).toFixed(1), p99: +(loop.percentile(99) / 1e6).toFixed(1), max: +(loop.max / 1e6).toFixed(1) } });
  load.steps = 0; load.hist.reset(); loop.reset();
}, LOAD_SECS * 1000).unref();

// Load pre-built compressed scripts from dist/ (built at deploy time by tools/build.js) so production
// never loads esbuild or runs level-9 Brotli at runtime; falls back to building in dev if dist/ is missing or stale.
async function loadScripts() {
  const distDir = path.join(__dirname, 'dist');
  const manifestPath = path.join(distDir, 'manifest.json');
  const srcFiles = ['client.js', 'shared/sim.js', 'shared/lore.js'].map(f => path.join(__dirname, f));
  let fresh = fs.existsSync(manifestPath);
  if (fresh) {
    const mtime = fs.statSync(manifestPath).mtimeMs;
    fresh = srcFiles.every(f => fs.statSync(f).mtimeMs <= mtime);
  }
  const manifest = fresh ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : await require('./tools/build').buildAll();
  const scripts = {};
  for (const [url, info] of Object.entries(manifest)) {
    scripts[url] = {
      hash: info.hash,
      rawPath: path.join(distDir, info.raw),
      br: fs.readFileSync(path.join(distDir, info.br)),
      gzip: fs.readFileSync(path.join(distDir, info.gz)),
    };
  }
  return scripts;
}

async function main() {
  await init();   // Recast and the behavior tree load WebAssembly / ES modules
  const scripts = await loadScripts();
  const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
    .replace('src="/phaser.min.js"', `src="/phaser.min.js?v=${scripts['/phaser.min.js'].hash}"`)
    .replace('src="/bundle.js"', `src="/bundle.js?v=${scripts['/bundle.js'].hash}"`);
  const gameServer = new Server({
    greet: false,
    transport: new WebSocketTransport(),
    express: app => {
      app.get('/', (req, res) => res.type('html').set('Cache-Control', 'no-cache').send(indexHtml));
      for (const [url, s] of Object.entries(scripts)) app.get(url, (req, res) => {
        const enc = req.acceptsEncodings('br', 'gzip');
        res.type('js').set('Vary', 'Accept-Encoding');
        res.set('Cache-Control', req.query.v === s.hash ? 'public, max-age=31536000, immutable' : 'no-cache');
        if (enc) { res.set('Content-Encoding', enc).send(s[enc]); }
        else res.sendFile(s.rawPath);
      });
    },
  });
  // a phone joins the fullest room with space, so people end up in the same matches (not one each, with bots)
  gameServer.define('battle', BattleRoom).sortBy({ clients: -1 });
  await gameServer.listen(PORT);
  console.log(`Braking Light running on http://localhost:${PORT}`);
}
main();
