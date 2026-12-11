// Colyseus synced state schemas, Zod message validators, and state mirroring from the world engine.
import { z } from 'zod';
import { schema, t } from '@colyseus/schema';
import { EXTRACT, armorOf, weaponOf } from './world/index.js';
import { BUILDS, PLATING, JOB_IDS, MOD_IDS, MOD_SLOTS, modKey, DASH, ENERGY_LEVELS, RIG_MOD_IDS, MAX_RIG_MODS, SENTRY_KINDS } from '../shared/sim.js';

// ---------- what every phone sees, kept in sync by Colyseus (only changes are sent) ----------
export const Player = schema({
  id: t.uint16().default(0), name: t.string().default(''), color: t.string().default(''), s: t.string().default('spec'),
  x: t.float32().default(0), y: t.float32().default(0), aim: t.float32().default(0), hurt: t.boolean().default(false), stim: t.boolean().default(false),
  dash: t.boolean().default(false), dashCd: t.uint8().default(0),
  hp: t.uint8().default(100), ar: t.uint8().default(0), arMax: t.uint8().default(0),
  weapon: t.string().default(''), armor: t.string().default(''), gadget: t.string().default(''), mods: t.string().default(''), offer: t.uint32().default(0),
  wt: t.uint8().default(1), at: t.uint8().default(1), gt: t.uint8().default(1),
  kills: t.uint8().default(0), score: t.uint16().default(0), killer: t.string().default(''), killerId: t.uint16().default(0), build: t.string().default(''), side: t.string().default('human'), bot: t.boolean().default(false),
  ammo: t.uint8().default(0), rl: t.uint8().default(0),
  salvage: t.uint16().default(0), cores: t.uint8().default(0), relics: t.uint8().default(0), mats: t.uint8().default(0), ext: t.uint8().default(0),
  team: t.uint16().default(0),   // a crew (everyone who came in on one invite link): 0 for none
  cargo: t.string().default(''), cp: t.uint8().default(0), cn: t.uint8().default(0),   // contracts: cargo carried (ids), how far along the step's action (0-100), relays held
}, 'Player');

export const Item = schema({ x: t.int16().default(0), y: t.int16().default(0), k: t.string().default('s'), v: t.string().default(''), t: t.uint8().default(1) }, 'Item');

export const Pad = schema({
  x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), in: t.uint8().default(0),
  call: t.uint8().default(0), out: t.uint8().default(0),
}, 'Pad');

export const Sentry = schema({
  x: t.float32().default(0), y: t.float32().default(0), a: t.float32().default(0), on: t.boolean().default(false), hurt: t.boolean().default(false),
  hp: t.uint16().default(0), hpMax: t.uint16().default(280), e: t.boolean().default(false), name: t.string().default(''),
  k: t.uint8().default(0), ch: t.uint8().default(0),   // k: its kind (SENTRY_KINDS); ch: a lancer's charge, 0-100
}, 'Sentry');

// what a contract is about (contracts.js marks): a relay room, the hauler, the Exit Four rig, a carrier of cargo...
export const Mark = schema({ x: t.int16().default(0), y: t.int16().default(0), k: t.string().default(''), n: t.string().default(''), v: t.uint16().default(0), on: t.boolean().default(false) }, 'Mark');

export const District = schema({ x: t.int16().default(0), y: t.int16().default(0), k: t.string().default('') }, 'District');
export const Wall = schema({ x: t.int16().default(0), y: t.int16().default(0), w: t.int16().default(0), h: t.int16().default(0), k: t.string().default('w') }, 'Wall');
export const Crate = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), t: t.float32().default(0), v: t.boolean().default(false) }, 'Crate');
export const Vault = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), t: t.uint8().default(0) }, 'Vault');

export const State = schema({
  t: t.uint32().default(0), size: t.uint16().default(0), city: t.uint16().default(0), deal: t.uint16().default(0), shift: t.uint16().default(0),
  alive: t.uint16().default(0), people: t.uint16().default(0), evac: t.uint16().default(0), closed: t.boolean().default(false),
  wx: t.int16().default(0), wy: t.int16().default(0), wup: t.boolean().default(false), wback: t.uint16().default(0), wname: t.string().default(''), whot: t.boolean().default(false),
  pads: t.array(Pad), vaults: t.array(Vault), feed: t.array('string'), marks: t.array(Mark),
  pump: t.uint8().default(0), fans: t.uint8().default(0), pumpRuns: t.uint16().default(0), fansRuns: t.uint16().default(0),
  walls: t.array(Wall), districts: t.array(District),
  players: t.map(Player).view(), items: t.map(Item).view(), crates: t.map(Crate).view(), sentries: t.map(Sentry).view(),
}, 'State');

export const MoveInput = schema({
  dx: t.float32().default(0), dy: t.float32().default(0), a: t.float32().default(0), aiming: t.boolean().default(false),
  f: t.boolean().default(false), s: t.boolean().default(false),
  dash: t.boolean().default(false), dashing: t.boolean().default(false), ddx: t.float32().default(0), ddy: t.float32().default(0),
}, 'MoveInput');

// ---------- Zod validators for client messages ----------
export const Equip = z.object({ id: z.number().int().positive(), slot: z.number().int().min(0).max(MOD_SLOTS - 1).optional() });
export const Drop = z.object({ mod: z.number().int().min(0).max(MOD_SLOTS - 1) });   // take a gun mod off and put it down (undo an auto-fit)
export const Name = z.object({ name: z.string().max(40) });
export const Build = z.object({ id: z.enum(Object.keys(BUILDS)) });
export const Side = z.object({ id: z.enum(['human', 'visitor']) });
export const Job = z.object({ id: z.enum(JOB_IDS) });
export const Mods = z.object({ mods: z.array(z.enum(MOD_IDS)).max(MOD_SLOTS) });
export const Have = z.object({ relics: z.array(z.string().max(40)).max(64) });
export const Anon = z.object({ anon: z.string().regex(/^[a-z0-9]{8,16}$/), first: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), touch: z.boolean() });
export const Perf = z.object({ fps: z.number().min(0).max(1000), low: z.number().min(0).max(1000), long: z.number().min(0).max(1), ping: z.number().min(0).max(60000), w: z.number().int().min(0).max(10000), h: z.number().int().min(0).max(10000), secs: z.number().min(0).max(36000) });
export const Away = z.object({}).strict();
export const Crew = z.object({ code: z.string().regex(/^[a-z0-9]{4,12}$/) });
export const Plate = z.object({ lvl: z.number().int().min(0).max(PLATING.length) });
export const Bench = z.object({ lvl: z.number().int().min(0).max(ENERGY_LEVELS.length - 1) });
export const RigMods = z.object({ mods: z.array(z.enum(RIG_MOD_IDS)).max(MAX_RIG_MODS) });
const Slot = z.string().max(20).optional();
const Tier = z.number().int().min(1).max(3).optional();
export const Carry = z.object({
  kit: z.object({ weapon: Slot, armor: Slot, gadget: Slot, mods: z.array(z.string().max(24)).max(MOD_SLOTS).optional() }).nullable(),
  tiers: z.object({ weapon: Tier, armor: Tier, gadget: Tier }).nullable().optional(),
});
const opt = s => s.optional().catch(undefined);
export const JoinOptions = z.object({
  name: opt(Name.shape.name), build: opt(Build.shape.id), side: opt(Side.shape.id), job: opt(Job.shape.id),
  have: opt(Have.shape.relics), plate: opt(Plate.shape.lvl), bench: opt(Bench.shape.lvl),
  carry: opt(Carry.shape.kit), carryTiers: opt(Carry.shape.tiers), mods: opt(Mods.shape.mods), rigMods: opt(RigMods.shape.mods),
  anon: opt(Anon.shape.anon), first: opt(Anon.shape.first), touch: opt(Anon.shape.touch), crew: opt(Crew.shape.code),
}).catch({});

// ---------- world -> Colyseus state sync ----------
const set = (o, k, v) => { if (o[k] !== v) o[k] = v; };
export const copy = (s, table, src, m) => { for (const k in table) set(s, k, table[k](src, m)); };

const PLAYER = {
  id: p => p.id, name: p => p.name, color: p => p.color, s: p => p.state,
  x: p => p.x, y: p => p.y, aim: p => Math.round(p.aim * 50) / 50, hurt: (p, m) => m.time - p.hitT < 0.15, stim: p => p.stimT > 0,
  dash: p => (p.dashN || 0) > 0, dashCd: p => (p.dashCd || 0) > 0 ? Math.max(1, Math.round(100 * (1 - p.dashCd / DASH.cd))) : 0,
  hp: p => Math.max(0, Math.ceil(p.hp)), ar: p => Math.ceil(p.ar), arMax: p => armorOf(p),
  weapon: p => p.kit.weapon, armor: p => p.kit.armor, gadget: p => p.kit.gadget, mods: p => modKey(p.kit.mods), offer: p => (p.offer ? p.offer.id : 0),
  wt: p => (p.tiers && p.tiers.weapon) || 1, at: p => (p.tiers && p.tiers.armor) || 1, gt: p => (p.tiers && p.tiers.gadget) || 1,
  kills: p => Math.min(255, p.kills), score: p => Math.min(65535, (p.bounty || 0) + (p.banked || 0)),
  killer: p => p.killer || '', killerId: p => p.killerId || 0, build: p => p.build, side: p => p.side, bot: p => !!p.bot,
  ammo: p => Math.max(0, p.ammo ?? 0), rl: p => { if (!(p.reloadT > 0)) return 0; const W = weaponOf(p); return W && W.reload ? Math.max(1, Math.min(100, Math.round(100 * (1 - p.reloadT / W.reload)))) : 0; },
  salvage: p => Math.min(65535, p.salvage || 0), cores: p => Math.min(255, p.cores || 0), relics: p => Math.min(255, (p.relics || []).length), mats: p => Math.min(255, (p.mats || []).length), ext: p => Math.min(100, Math.round(100 * (p.ext || 0) / EXTRACT)),
  team: p => p.team || 0,
  cargo: p => (p.cargo || []).join(','), cp: p => Math.max(0, Math.min(100, p.cp || 0)), cn: p => Math.min(255, p.cn || 0),
};
const ITEM = { x: it => it.x | 0, y: it => it.y | 0, k: it => it.k, v: it => String(it.v), t: it => it.t || 1 };
const CRATE = { x: c => c.x | 0, y: c => c.y | 0, open: c => c.open, t: c => Math.round(c.t * 20) / 20, v: c => !!c.vault };
const VAULT = { x: c => c.x | 0, y: c => c.y | 0, open: c => c.open, t: c => Math.min(100, Math.round(c.t * 100)) };
const PAD = { x: d => d.x | 0, y: d => d.y | 0, open: d => d.open, in: (d, m) => Math.max(0, Math.ceil(d.at - m.time)),
  call: (d, m) => (d.call ? Math.max(1, Math.ceil(EXTRACT - (m.time - d.call.t))) : 0), out: (d, m) => Math.min(255, Math.max(0, Math.ceil(d.closeAt - m.time))) };
const SENTRY = { x: q => q.x, y: q => q.y, a: q => Math.round(q.aim * 50) / 50, on: q => !!q.tgt, hurt: (q, m) => m.time - q.hitT < 0.15,
  hp: q => Math.min(65535, Math.max(0, Math.ceil(q.hp))), hpMax: q => q.hpMax || 280, e: q => !!q.elite, name: q => q.name || 'SENTRY',
  k: q => Math.max(0, SENTRY_KINDS.indexOf(q.kind)), ch: (q, m) => (q.chargeT ? Math.max(1, Math.min(100, Math.round(100 * (m.time - q.chargeS) / Math.max(0.01, q.chargeT - q.chargeS)))) : 0) };
export const WALL = { x: w => w.x, y: w => w.y, w: w => w.w, h: w => w.h, k: w => w.k };
const MARK = { x: k => k.x | 0, y: k => k.y | 0, k: k => k.k, n: k => k.n, v: k => Math.max(0, Math.min(65535, k.v | 0)), on: k => !!k.on };
const STATE = {
  deal: ({ m }) => m.deal, shift: ({ m }) => m.shift & 0xffff, t: ({ m }) => m.time | 0, size: ({ m }) => m.size,
  alive: ({ info }) => info.alive, people: ({ info }) => info.people, evac: ({ m }) => m.evac, closed: ({ m }) => m.closed,
  wx: ({ warden }) => warden ? (warden.x | 0) : 0, wy: ({ warden }) => warden ? (warden.y | 0) : 0,
  wup: ({ warden }) => !!warden, wback: ({ m }) => Math.min(65535, m.wardenBack), wname: ({ warden }) => warden ? warden.name : '',
  whot: ({ m, warden }) => !!(warden && (warden.tgt || m.time - warden.hitT < 3)),
  pump: ({ m }) => m.contracts.shared.pump, fans: ({ m }) => m.contracts.shared.fans,
  pumpRuns: ({ m }) => m.contracts.shared.pumpRuns & 0xffff, fansRuns: ({ m }) => m.contracts.shared.fansRuns & 0xffff,
};

// Verify every schema field has a sync rule at startup
for (const [S, table, own] of [[Sentry, SENTRY], [Player, PLAYER], [Item, ITEM], [Crate, CRATE], [Vault, VAULT], [Pad, PAD], [Wall, WALL], [Mark, MARK],
  [State, STATE, ['players', 'items', 'crates', 'sentries', 'pads', 'vaults', 'feed', 'walls', 'districts', 'city', 'marks']]]) {
  const missing = Object.keys(new S().toJSON()).filter(k => !(k in table) && !(own || []).includes(k));
  if (missing.length) throw new Error(`schema.js: no sync rule for ${S.name || 'a schema'} field(s) ${missing.join(', ')}`);
}

function unsee(clients, obj) {
  if (!clients || !obj) return;
  for (let i = 0; i < clients.length; i++) {
    const u = clients[i].userData;
    if (u && u.seen) u.seen.delete(obj);
  }
}

export function mirror(m, st, clients) {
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

  // the sentries in the field, as players above: any other (down, or gone from the world) leaves the state
  const sents = m.sentries, liveIds = new Set();
  for (let i = 0; i < sents.length; i++) {
    const q = sents[i]; if (q.state !== 'in') continue;
    const key = String(q.id); liveIds.add(key);
    let s = st.sentries.get(key);
    if (!s) { s = new Sentry(); st.sentries.set(key, s); }
    copy(s, SENTRY, q, m);
  }
  st.sentries.forEach((s, key) => { if (!liveIds.has(key)) { st.sentries.delete(key); unsee(clients, s); } });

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

  if (st._cratesVer !== ver.crates) {   // only the crates that changed (dirty), and the vaults for the map
    const first = st._cratesVer === undefined; st._cratesVer = ver.crates;
    let vaultsDirty = first;
    for (let i = 0; i < m.crates.length; i++) {
      const c = m.crates[i]; if (!first && !c.dirty) continue;
      c.dirty = false;
      const key = String(c.id);
      let s = st.crates.get(key);
      if (!s) { s = new Crate(); st.crates.set(key, s); }
      copy(s, CRATE, c, m);
      if (c.vault) vaultsDirty = true;
    }
    if (vaultsDirty) {
      let vi = 0;
      for (const c of m.crates) if (c.vault) { let vs = st.vaults[vi]; if (!vs) { vs = new Vault(); st.vaults.push(vs); } copy(vs, VAULT, c, m); vi++; }
      while (st.vaults.length > vi) st.vaults.pop();
    }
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

  const mk = m.marks;   // (a handful, and the moving ones move every step)
  for (let i = 0; i < mk.length; i++) { let s = st.marks[i]; if (!s) { s = new Mark(); st.marks.push(s); } copy(s, MARK, mk[i], m); }
  while (st.marks.length > mk.length) st.marks.pop();

  if (st._feedVer !== ver.feed) {
    st._feedVer = ver.feed;
    st.feed.clear();
    for (let i = 0; i < m.feed.length; i++) st.feed.push(m.feed[i].text);
  }
}
