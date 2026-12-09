// Shared by the server (game.js) and the phone (client.js): the gear, and how a drone moves.
// The phone runs the same movement for your own drone so it moves the instant you push the
// stick (Colyseus prediction), and the server's copy has the final say.
// Collision is Rapier: walls are static boxes, drones are balls, and its character controller
// slides a drone along whatever it walks into. Rays and shape casts do shots and line of sight.
const RAPIER = require('@dimforge/rapier2d-compat');

const SPEED = 190, RAIDER_R = 10;
// what every screen shows of the world, in world units: the short side always spans 800, the long side at most 1280 (the rest is cropped)
const VIEW = { short: 800, long: 1280 };
const SLOTS = ['weapon', 'armor', 'gadget'];
// gear: three slots, and every piece is a trade-off (balanced with npm run balance: each gun's and each armor's
// average place within about 4-5 of 8, the rail slow so it can still down a rig in two)
const GEAR = {
  pistol:  { slot: 'weapon', name: 'ARM PISTOL', desc: 'RELIABLE SIDEARM', color: '#c8c0b0', range: 230, dmg: 7, rate: 2.6, spread: 0.05, speed: 700, kick: 0.85, score: 1 },
  rifle:   { slot: 'weapon', name: 'PULSE RIFLE', desc: 'RAPID FIRE, MID RANGE', color: '#8ce36a', range: 300, dmg: 6, rate: 5, spread: 0.05, speed: 1000, kick: 0.8, score: 3 },
  scatter: { slot: 'weapon', name: 'SCATTER CANNON', desc: 'DEVASTATING UP CLOSE', color: '#ff9f1c', range: 190, dmg: 7, rate: 1.5, spread: 0.16, speed: 700, pellets: 6, hold: 0.45, kick: 0.7, score: 3 },
  // guns with a trick of their own: bounce (off walls, this many times), blast (a radius that hurts everyone in it
  // who isn't behind a wall, the shooter spared), pierce (on through the first rig it hits)
  smg:     { slot: 'weapon', name: 'RIVET SMG', desc: 'SPRAYS FAST, LOOSE AIM', color: '#e8d05a', range: 240, dmg: 4.4, rate: 10, spread: 0.09, speed: 850, kick: 0.9, hold: 0.55, score: 3 },
  bouncer: { slot: 'weapon', name: 'RICOCHET GUN', desc: 'SHOTS BOUNCE OFF WALLS', color: '#5ad8a0', range: 360, dmg: 10, rate: 2.5, spread: 0.04, speed: 560, bounce: 2, kick: 0.85, hold: 0.6, score: 3 },
  frag:    { slot: 'weapon', name: 'FRAG TUBE', desc: 'SLOW SHELLS THAT BLAST AN AREA', color: '#ff5a3a', range: 320, dmg: 17, rate: 0.9, spread: 0.03, speed: 380, blast: 60, kick: 0.65, move: -0.05, hold: 0.75, score: 3 },
  nailer:  { slot: 'weapon', name: 'NAIL DRIVER', desc: 'PUNCHES THROUGH RIGS', color: '#b0b8c8', range: 340, dmg: 10, rate: 1.8, spread: 0.02, speed: 1100, pierce: true, kick: 0.75, hold: 0.7, score: 3 },
  rail:    { slot: 'weapon', name: 'RAIL LANCE', desc: 'LONG RANGE, HITS HARD, HEAVY', color: '#d08cff', range: 360, dmg: 18, rate: 0.55, spread: 0.01, speed: 1200, move: -0.1, kick: 0.6, score: 3 },
  vest:    { slot: 'armor', name: 'SCRAP PLATING', desc: '+55 ARMOR', color: '#b8b0a0', ar: 55, score: 3 },
  plate:   { slot: 'armor', name: 'BULWARK PLATING', desc: '+60 ARMOR, BUT SLOWER', color: '#4da6ff', ar: 60, move: -0.25, score: 3 },
  rig:     { slot: 'armor', name: 'LIGHT FRAME', desc: '+35 ARMOR, MUCH FASTER', color: '#3ddbd9', ar: 35, move: 0.2, score: 3 },
  medic:   { slot: 'gadget', name: 'REPAIR NANITES', desc: 'HEALTH COMES BACK SOONER AND FASTER', color: '#ff5c5c', score: 2 },
  stim:    { slot: 'gadget', name: 'OVERCLOCK', desc: 'SPEED BURST WHEN HIT', color: '#ffd23f', score: 2 },
  scanner: { slot: 'gadget', name: 'SENSOR SUITE', desc: 'SHOWS RIGS NEARBY', color: '#7fe0ff', score: 1 },

  // Visitor make (see LORE.md): the Ember was a colony ship and carried no weapons, so its rigs fight with what it
  // did carry, rebuilt in haste: hull-repair and cutting tools, seed stock and the planters for it. (Some ids are
  // older names, kept because phones save gear and builds by id: chorus, echo, greeting, choir, ear; chorister, herald.) Both makes lie in
  // the city, and anyone can carry either. Each piece fills the same role as a human one (like) with close stats and a
  // twist of its own: drain (heals the shooter by this share of the damage it does), shred (armor takes this many
  // times the damage), regrow (armor that grows back, this much a second, out of a fight), blastproof (this share
  // of a blast's damage shrugged off), does (a gadget that works like that human one), hear (the ear: rigs that fire)
  thorn:   { slot: 'weapon', make: 'visitor', like: 'pistol', name: 'THORN SPITTER', desc: 'SIDEARM, HEALS A LITTLE ON A HIT', color: '#a8d08a', range: 230, dmg: 6.5, rate: 2.6, spread: 0.05, speed: 700, drain: 0.25, kick: 0.85, score: 1 },
  chorus:  { slot: 'weapon', make: 'visitor', like: 'rifle', name: 'HULL STITCHER', desc: 'RAPID RIVETS THAT TEAR ARMOR', color: '#7ff0c8', range: 300, dmg: 5.5, rate: 5, spread: 0.05, speed: 1000, shred: 2, kick: 0.8, score: 3 },
  bloom:   { slot: 'weapon', make: 'visitor', like: 'scatter', name: 'SEED BLOOM', desc: 'CLOSE BURST, SEEDS SKIP OFF WALLS', color: '#ffb86a', range: 190, dmg: 6.5, rate: 1.5, spread: 0.16, speed: 700, pellets: 6, bounce: 1, hold: 0.45, kick: 0.7, score: 3 },
  swarm:   { slot: 'weapon', make: 'visitor', like: 'smg', name: 'NEEDLE SWARM', desc: 'SPRAYS NEEDLES THROUGH RIGS', color: '#f0e08a', range: 240, dmg: 4.3, rate: 10, spread: 0.1, speed: 850, pierce: true, kick: 0.9, hold: 0.55, score: 3 },
  echo:    { slot: 'weapon', make: 'visitor', like: 'bouncer', name: 'GRAFT SLING', desc: 'BOUNCES ONCE, HEALS ON A HIT', color: '#8ad8ff', range: 360, dmg: 10, rate: 2.5, spread: 0.04, speed: 560, bounce: 1, drain: 0.3, kick: 0.85, hold: 0.6, score: 3 },
  pod:     { slot: 'weapon', make: 'visitor', like: 'frag', name: 'SEED POD', desc: 'SLOW POD, WIDE BLAST', color: '#ff8a6a', range: 320, dmg: 17, rate: 1, spread: 0.03, speed: 340, blast: 80, kick: 0.65, move: -0.05, hold: 0.75, score: 3 },
  spear:   { slot: 'weapon', make: 'visitor', like: 'nailer', name: 'LIGHT SPEAR', desc: 'FAST BOLT THAT TEARS ARMOR', color: '#e0c8ff', range: 340, dmg: 10, rate: 1.8, spread: 0.02, speed: 1100, shred: 2, kick: 0.75, hold: 0.7, score: 3 },
  greeting:{ slot: 'weapon', make: 'visitor', like: 'rail', name: 'HULL CUTTER', desc: 'LONG RANGE, HITS HARD, HEALS YOU', color: '#ffe0f0', range: 360, dmg: 17, rate: 0.55, spread: 0.01, speed: 1200, drain: 0.3, move: -0.1, kick: 0.6, score: 3 },
  husk:    { slot: 'armor', make: 'visitor', like: 'vest', name: 'SEED HUSK', desc: '+50 ARMOR, REGROWS OUT OF A FIGHT', color: '#c8b88a', ar: 50, regrow: 3, score: 3 },
  carapace:{ slot: 'armor', make: 'visitor', like: 'plate', name: 'REEF CARAPACE', desc: '+60 ARMOR, SLOWER, SHRUGS OFF BLASTS', color: '#ff8ab8', ar: 60, move: -0.25, blastproof: 0.5, score: 3 },
  veil:    { slot: 'armor', make: 'visitor', like: 'rig', name: 'DRIFT VEIL', desc: '+30 ARMOR, FASTEST', color: '#b8f0ff', ar: 30, move: 0.25, score: 3 },
  choir:   { slot: 'gadget', make: 'visitor', like: 'medic', does: 'medic', name: 'MENDING MOSS', desc: 'HEALTH COMES BACK SOONER AND FASTER', color: '#ff9ac0', score: 2 },
  surge:   { slot: 'gadget', make: 'visitor', like: 'stim', does: 'stim', name: 'SURGE SAC', desc: 'SPEED BURST WHEN HIT', color: '#ffe08a', score: 2 },
  ear:     { slot: 'gadget', make: 'visitor', like: 'scanner', does: 'ear', name: 'HULL MIC', desc: 'SHOWS RIGS THAT FIRE, FAR OFF', color: '#a0f0ff', score: 1 },
};
for (const g of Object.values(GEAR)) g.make ||= 'human';
// magazines: rounds, then seconds to reload. No button: a gun reloads when it runs dry, or once you stop firing for
// RELOAD_IDLE with a part-used one. A gun you pick up comes loaded. A Visitor gun has its human counterpart's
const MAGS = { pistol: [12, 1.2], rifle: [30, 1.8], scatter: [4, 1.7], smg: [32, 1.6], bouncer: [10, 1.6], frag: [3, 2.0], nailer: [8, 1.6], rail: [3, 2.2] };
const RELOAD_IDLE = 1.5;
for (const [k, g] of Object.entries(GEAR)) if (g.slot === 'weapon') [g.mag, g.reload] = MAGS[k] || MAGS[g.like];
// flinch: a hit throws your aim off, up to FLINCH.spread more spread, gone FLINCH.time seconds later
const FLINCH = { spread: 0.12, time: 0.5 };
// what a gadget does (a Visitor one works like its human counterpart, or its own way)
const does = key => (GEAR[key] ? GEAR[key].does || key : '');
// each side's sidearm and empty slots: what a rig has with no build. Never loot, never kept, never spilled
const STARTERS = { human: { weapon: 'pistol', armor: '', gadget: '' }, visitor: { weapon: 'thorn', armor: '', gadget: '' } };
const SIDEARMS = ['pistol', 'thorn'];
// extraction: a pad's radius, and how long you stand on an open one to get out
// extraction: stand on an open pad and the lift is called; everyone is told, and every rig still on the pad EXTRACT
// seconds later leaves the city (a hit doesn't stop it: hold the pad)
const PAD_R = 50, EXTRACT = 12;
// the bag: BAG slots, each a stack of up to STACK salvage or one relic. Full is full: time to get out. Going down, you
// keep one slot (the safe pocket): a relic if you carry one, else a stack of salvage
const BAG = 8, STACK = 50;
const bagCap = mods => BAG + (Array.isArray(mods) && mods.includes('deep_pocket') ? 2 : 0);
const bagUsed = (salvage, relics) => Math.ceil(Math.max(0, salvage) / STACK) + relics;
const bagRoom = (salvage, relics, cap = BAG) => Math.max(0, (cap - relics) * STACK - salvage);   // salvage that still fits
// a kill pays this much salvage at once, kept even if you go down later: a downed rig is the richest salvage in the
// city (LORE.md). Your match score is your bounties plus what you extract
const KILL_BOUNTY = 100;
// bounties: the jobs Nine and the Visitors' camp post on the wall channel (LORE.md). Each side has its own pool; each
// match offers OFFER of them, a fresh draw every match, and you pick one before launching. Doing it pays salvage on
// top, at once. goal: what counts, n how much of it, min the salvage you need to get out with as well:
//   kills, sentries, vaults, crates: done the moment you reach n
//   banked (get out with n salvage), relics (with n relics), full (with a full bag), clean (with n salvage, having
//   downed no rig), unhurt (with n salvage, never hit), fast (out within n seconds of launching, with min salvage),
//   late (out in the last n seconds before the gates close, with min salvage), last (the last rig standing): checked
//   when you get out
// the buyers' jobs live in LORE.md (Bounties), synced into lore.js
const { BOUNTIES } = require('./lore.js');
const OFFER = 3;
// tiers, as in Warframe's bounty boards and Destiny's activity tiers: a job's pay sets its tier (100 easy, 200 medium,
// 400 hard, by how often rigs get it done: tools/balance.js), every match offers one of each, and a hard one also brings
// home a relic you're missing. A job pays half when it's done and the rest when you get out (go down first and you
// keep only the half)
// health recharges, like Destiny's: after `delay` seconds without taking damage it climbs back at `rate` a second.
// No pickups. Repair nanites and mending moss (does 'medic') start it sooner and run it faster. Armor doesn't come back.
const REGEN = { delay: 4, rate: 25 }, REGEN_MEDIC = { delay: 2, rate: 40 };
const REGEN_MEDIC_TIER = [REGEN_MEDIC, REGEN_MEDIC, { delay: 1.6, rate: 48 }, { delay: 1.2, rate: 55 }];
const regenOf = (kit, gadgetTier = 1, buildId = '') => {
  const base = does(kit.gadget) === 'medic' ? (REGEN_MEDIC_TIER[Math.max(1, Math.min(3, gadgetTier | 0))] || REGEN_MEDIC) : REGEN;
  const b = BUILDS[buildId];
  return b && b.regenDelay ? { delay: Math.max(0.6, base.delay + b.regenDelay), rate: base.rate } : base;
};
const TIERS = [{ name: 'EASY', pay: 100, cores: 0 }, { name: 'MEDIUM', pay: 200, cores: 1 }, { name: 'HARD', pay: 400, cores: 2, relic: true }];
for (const b of Object.values(BOUNTIES).flat()) b.tier = Math.max(0, TIERS.findIndex(t => t.pay === b.pay));
// the bounties offered in match n (the room's match number): one of each tier from the side's pool, easy first, the
// same on the server and every phone, different from match to match
function bountiesOn(n, side) {
  const ls = [...(BOUNTIES[side] || BOUNTIES.human)];
  let h = Math.imul((n >>> 0) + 1, 0x9e3779b1) ^ (side === 'visitor' ? 0x5bd1e995 : 0);
  for (let i = ls.length - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6b43a9b5 | 0; const k = (h >>> 0) % (i + 1); [ls[i], ls[k]] = [ls[k], ls[i]]; }
  return TIERS.map((t, i) => ls.find(b => b.tier === i)).filter(Boolean).slice(0, OFFER);
}
// your pick for match n: the offered one with that id, else the first offered
const bountyFor = (id, side, n) => { const ls = bountiesOn(n, side); return ls.find(b => b.id === id) || ls[0]; };
const BOUNTY_IDS = Object.values(BOUNTIES).flat().map(b => b.id);
const bountyById = id => Object.values(BOUNTIES).flat().find(b => b.id === id);
// relics: things from before the war, found only in vaults (a few per map, slow and loud to crack open). Each one you
// get out goes in your archive; a full set of four unlocks something for good. One you already have pays salvage.
const ARCHIVE = [   // each set: two human relics and their Visitor twins (LORE.md)
  { name: 'HOME', reward: 'scout', relics: ['A FAMILY PHOTO', 'A MUSIC BOX', 'A FAMILY CORD', 'A KNOTTED SONG'] },
  { name: 'SIGNALS', reward: 'mechanic', relics: ['A POCKET RADIO', 'A PAPER CRANE', 'A VISITOR LETTER', 'A THREAD CRANE'] },
  { name: 'THE SEA', reward: 'brawler', relics: ['A GLASS FEATHER', 'A MESSAGE BOTTLE', 'A HULL TILE', 'A MESSAGE FLOAT'] },
  { name: 'THE NIGHT', reward: 'assault', relics: ['A DOG TAG', 'A BENT MEDAL', 'A WOVEN NAME', 'A WATCH LOG'] },
  { name: 'THE CITY', reward: 'demolisher', relics: ['A BUS PASS', 'A DOOR KEY', 'A SHUTTLE LIST', 'A DECK THREE KEY'] },
  { name: 'THE ROAD', reward: 'trickshot', relics: ['A ROAD ATLAS', 'A FIELD NOTE', 'A VOYAGE MAP', 'A LANDING LAMP'] },
  { name: 'THE WAR', reward: 'quick', relics: ['A CEASEFIRE FLAG', 'A HEADSET', 'A WHITE RAG', 'A COLD STAR-LAMP'] },
  { name: 'THE SKY', reward: 'pockets', relics: ['A RED KITE', 'A WEATHER VANE', 'A SIGNAL MIRROR', 'A SEED CASE'] },
];
const RELICS = ARCHIVE.flatMap(s => s.relics);
// rewards that aren't builds: QUICK HANDS (crates and vaults open faster), DEEP POCKETS (extracting pays more)
const PERKS = { quick: { name: 'QUICK HANDS', desc: 'CRATES OPEN 30% FASTER', search: 0.7 }, pockets: { name: 'DEEP POCKETS', desc: '+25% SALVAGE WHEN YOU GET OUT', pay: 1.25 } };
const DUPE_PAY = 75, WANTED_PAY = 3;   // a relic you already have pays this much salvage; the day's wanted relic pays 3x that on top
// the sets you've finished, from the relics you have; and what they've unlocked
const setsDone = have => ARCHIVE.filter(s => s.relics.every(r => have.includes(r)));
const rewardsOf = have => new Set(setsDone(have).map(s => s.reward));
// one relic each day is wanted (the same for everyone: day is the local date, YYYY-MM-DD)
const wantedOn = day => { let h = 2166136261; for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return RELICS[(h >>> 0) % RELICS.length]; };
// plating: bought with salvage, for good. Each level is armor your rig always starts with (on top of any armor gear)
const PLATING = [{ cost: 300, ar: 10 }, { cost: 700, ar: 20 }, { cost: 1500, ar: 30 }];
const platingAr = lvl => lvl > 0 ? PLATING[Math.min(lvl, PLATING.length) - 1].ar : 0;
// starter builds (Rig Frames): unlocked for good by a set in the archive (set), then paid for in salvage from your stash
// each launch (cost) when using its starter kit. Every frame has a passive Aspect (trait) that applies even when carrying
// a custom Stash loadout. Bots don't pay. Scavenger / Gleaner is free, so a bad run never locks you out.
const BUILDS = {
  scavenger: { name: 'SCAVENGER', cost: 0, trait: 'SCROUNGER: +50% CRATE SALVAGE', scrounge: 1.5, kit: { weapon: 'pistol', armor: '', gadget: '' } },
  scout:     { name: 'SCOUT', cost: 100, trait: 'STRIDER: +8% SPEED, -15% RELOAD', move: 0.08, reload: 0.85, kit: { weapon: 'smg', armor: 'rig', gadget: '' } },
  mechanic:  { name: 'MECHANIC', cost: 150, trait: 'FIELD TECH: REGEN -0.8S, +15% SEARCH', regenDelay: -0.8, search: 0.85, kit: { weapon: 'pistol', armor: '', gadget: 'medic' } },
  brawler:   { name: 'BRAWLER', cost: 150, trait: 'VANGUARD: KILLS RESTORE 25 HP + 15 AR', killHeal: 25, killAr: 15, kit: { weapon: 'scatter', armor: 'vest', gadget: '' } },
  assault:   { name: 'ASSAULT', cost: 150, trait: 'DEADEYE: -30% FLINCH, +10% RANGE', flinch: 0.7, rangeMult: 1.1, kit: { weapon: 'rifle', armor: '', gadget: '' } },
  demolisher:{ name: 'DEMOLISHER', cost: 150, trait: 'ORDNANCE: +20% BLAST, +25% SHRED', blastMult: 1.2, shredBonus: 0.25, kit: { weapon: 'frag', armor: '', gadget: '' } },
  trickshot: { name: 'TRICKSHOT', cost: 125, trait: 'KINETIC: -35% KICK, +15% SHOT SPEED', kickBonus: 0.35, speedMult: 1.15, kit: { weapon: 'bouncer', armor: '', gadget: 'stim' } },
  // the Visitor fleet's builds: each the twin of a human one (same set unlocks both, same aspect), with Visitor kit
  gleaner:   { side: 'visitor', twin: 'scavenger', name: 'GLEANER', cost: 0, trait: 'SCROUNGER: +50% CRATE SALVAGE', scrounge: 1.5, kit: { weapon: 'thorn', armor: '', gadget: '' } },
  drifter:   { side: 'visitor', twin: 'scout', name: 'DRIFTER', cost: 100, trait: 'STRIDER: +8% SPEED, -15% RELOAD', move: 0.08, reload: 0.85, kit: { weapon: 'swarm', armor: 'veil', gadget: '' } },
  tender:    { side: 'visitor', twin: 'mechanic', name: 'TENDER', cost: 100, trait: 'FIELD TECH: REGEN -0.8S, +15% SEARCH', regenDelay: -0.8, search: 0.85, kit: { weapon: 'thorn', armor: '', gadget: 'choir' } },
  sower:     { side: 'visitor', twin: 'brawler', name: 'SOWER', cost: 100, trait: 'VANGUARD: KILLS RESTORE 25 HP + 15 AR', killHeal: 25, killAr: 15, kit: { weapon: 'bloom', armor: 'husk', gadget: '' } },
  chorister: { side: 'visitor', twin: 'assault', name: 'STITCHER', cost: 100, trait: 'DEADEYE: -30% FLINCH, +10% RANGE', flinch: 0.7, rangeMult: 1.1, kit: { weapon: 'chorus', armor: '', gadget: '' } },
  planter:   { side: 'visitor', twin: 'demolisher', name: 'PLANTER', cost: 125, trait: 'ORDNANCE: +20% BLAST, +25% SHRED', blastMult: 1.2, shredBonus: 0.25, kit: { weapon: 'pod', armor: '', gadget: '' } },
  herald:    { side: 'visitor', twin: 'trickshot', name: 'GRAFTER', cost: 125, trait: 'KINETIC: -35% KICK, +15% SHOT SPEED', kickBonus: 0.35, speedMult: 1.15, kit: { weapon: 'echo', armor: '', gadget: 'surge' } },
};
for (const b of Object.values(BUILDS)) b.side ||= 'human';
for (const [id, b] of Object.entries(BUILDS)) if (b.twin) BUILDS[b.twin].twin = id;
for (const s of ARCHIVE) for (const id of [s.reward, BUILDS[s.reward] && BUILDS[s.reward].twin]) if (BUILDS[id]) BUILDS[id].set = s.name;
// the build a side flies: a build picked on the other side swaps for its twin
const buildFor = (id, side) => { const b = BUILDS[id]; if (!b) return side === 'visitor' ? 'gleaner' : 'scavenger'; return b.side === side ? id : b.twin; };

// ---------- gear tiers (Mk I / Mk II / Mk III Masterwork), Workshop crafting & Destiny-style Rig Mods ----------
const GEAR_TIERS = [
  null,
  { tier: 1, name: 'MK I', short: 'I', color: '#c8c0b0' },
  { tier: 2, name: 'MK II', short: 'II', color: '#4da6ff', up: { salvage: 120, cores: 1 } },
  { tier: 3, name: 'MK III', short: 'III', color: '#ffd23f', masterwork: true, up: { salvage: 250, cores: 3 } },
];
const clampTier = t => Math.max(1, Math.min(3, Math.floor(+t) || 1));
const TIER_CACHE = new Map();
function gearStats(id, tier = 1) {
  const g = GEAR[id]; if (!g) return null;
  const t = clampTier(tier);
  if (t === 1) return g;
  const key = id + ':' + t;
  if (TIER_CACHE.has(key)) return TIER_CACHE.get(key);
  let out = { ...g, tier: t, masterwork: t === 3 };
  if (g.slot === 'weapon') {
    if (t === 2) out = { ...out, dmg: +(g.dmg * 1.12).toFixed(2), mag: g.mag ? Math.max(g.mag + 1, Math.ceil(g.mag * 1.15)) : g.mag, reload: g.reload ? +(g.reload * 0.85).toFixed(2) : g.reload, range: Math.min(REACH, Math.round(g.range * 1.1)) };
    else out = { ...out, dmg: +(g.dmg * 1.22).toFixed(2), mag: g.mag ? Math.max(g.mag + 2, Math.ceil(g.mag * 1.3)) : g.mag, reload: g.reload ? +(g.reload * 0.75).toFixed(2) : g.reload, range: Math.min(REACH, Math.round(g.range * 1.18)), spread: +(g.spread * 0.8).toFixed(4), mwHeal: 15 };
  } else if (g.slot === 'armor') {
    if (t === 2) out = { ...out, ar: g.ar + 15, regrow: g.regrow ? g.regrow + 1 : g.regrow };
    else out = { ...out, ar: g.ar + 30, move: +((g.move || 0) + 0.05).toFixed(3), flinchResist: 0.2, regrow: g.regrow ? g.regrow + 2 : g.regrow };
  }
  TIER_CACHE.set(key, out);
  return out;
}
const STIM_TIER = [null, { dur: 2.5, cd: 12 }, { dur: 3.2, cd: 10 }, { dur: 4.0, cd: 8 }];
const stimOf = tier => STIM_TIER[clampTier(tier)];
const SENSOR_MULT = [1, 1, 1.25, 1.5];
const sensorMult = tier => SENSOR_MULT[clampTier(tier)];

// Workshop crafting & dismantling (ARC Raiders style): extract a piece of gear once to learn its blueprint, or craft starter blueprints
const STASH_MAX = 16;
const STARTER_BLUEPRINTS = ['rifle', 'vest', 'medic', 'chorus', 'husk', 'choir'];
const EXOTIC_GEAR = new Set(['rail', 'frag', 'nailer', 'bouncer', 'greeting', 'pod', 'spear', 'echo']);
const craftCost = id => {
  const g = GEAR[id]; if (!g || SIDEARMS.includes(id)) return null;
  if (g.slot === 'weapon') return EXOTIC_GEAR.has(id) ? { salvage: 180, cores: 2 } : { salvage: 140, cores: 1 };
  if (g.slot === 'armor') return { salvage: 120, cores: 1 };
  return { salvage: 110, cores: 1 };
};
const upgradeCost = tier => { const next = GEAR_TIERS[clampTier(tier) + 1]; return next ? next.up : null; };
const dismantleOf = (id, tier = 1) => {
  if (!GEAR[id] || SIDEARMS.includes(id)) return { salvage: 0, cores: 0 };
  const t = clampTier(tier);
  return t === 3 ? { salvage: 200, cores: 2 } : t === 2 ? { salvage: 110, cores: 1 } : { salvage: 50, cores: 0 };
};

// Rig Energy Capacity (upgraded permanently in Workshop) & Combat Mods (Destiny 2 style)
const ENERGY_LEVELS = [
  { cap: 6, salvage: 0, cores: 0 },
  { cap: 8, salvage: 250, cores: 2 },
  { cap: 10, salvage: 500, cores: 4 },
];
const energyOf = lvl => ENERGY_LEVELS[Math.max(0, Math.min(ENERGY_LEVELS.length - 1, Math.floor(+lvl) || 0))].cap;
const MAX_MODS = 3;
const MODS = {
  loader:      { name: 'FAST LOADER', cost: 2, desc: '-20% RELOAD TIME', reload: 0.8 },
  unflinching: { name: 'UNFLINCHING', cost: 2, desc: '-40% FLINCH WHEN HIT', flinch: 0.6 },
  scav_mod:    { name: 'SALVAGE FINDER', cost: 2, desc: '+25% CRATE & SENTRY SALVAGE', salvage: 1.25 },
  sprint_mod:  { name: 'SERVOMOTORS', cost: 2, desc: '+7% MOVE SPEED', move: 0.07 },
  siphon:      { name: 'SIPHON', cost: 3, unlock: { salvage: 200, cores: 1 }, desc: 'KILLS HEAL +20 HP & START REGEN', siphon: 20 },
  heavy_plate: { name: 'REINFORCED CHASSIS', cost: 3, unlock: { salvage: 200, cores: 1 }, desc: '+20 MAX ARMOR', ar: 20 },
  bandolier:   { name: 'EXTENDED MAG', cost: 3, unlock: { salvage: 220, cores: 1 }, desc: '+25% MAGAZINE SIZE', mag: 1.25 },
  demolition:  { name: 'SHRAPNEL CORE', cost: 3, unlock: { salvage: 250, cores: 2 }, desc: '+25% VS SENTRIES & +20% SHRED', sealDmg: 1.25, shred: 0.2 },
  deep_pocket: { name: 'SMUGGLER RIG', cost: 3, unlock: { salvage: 300, cores: 2 }, desc: '+2 BAG SLOTS & +20% SEARCH SPEED', bag: 2, search: 0.8 },
  surge_mod:   { name: 'ADRENALINE SURGE', cost: 4, unlock: { salvage: 350, cores: 3 }, desc: 'KILLS GIVE SPEED BURST & +35% MAG', surge: true },
};
const MOD_IDS = Object.keys(MODS);
const STARTER_MODS = MOD_IDS.filter(k => !MODS[k].unlock);
function validMods(list, benchLvl = 0) {
  if (!Array.isArray(list)) return [];
  const cap = energyOf(benchLvl), out = []; let used = 0;
  for (const id of list) {
    if (!MODS[id] || out.includes(id)) continue;
    if (out.length >= MAX_MODS || used + MODS[id].cost > cap) continue;
    out.push(id); used += MODS[id].cost;
  }
  return out;
}
function modEffects(mods) {
  const e = { reload: 1, flinch: 1, salvage: 1, move: 0, siphon: 0, ar: 0, mag: 1, sealDmg: 1, shred: 0, bag: 0, search: 1, surge: false };
  if (!Array.isArray(mods)) return e;
  for (const id of mods) {
    const m = MODS[id]; if (!m) continue;
    if (m.reload) e.reload *= m.reload;
    if (m.flinch) e.flinch *= m.flinch;
    if (m.salvage) e.salvage *= m.salvage;
    if (m.move) e.move += m.move;
    if (m.siphon) e.siphon += m.siphon;
    if (m.ar) e.ar += m.ar;
    if (m.mag) e.mag *= m.mag;
    if (m.sealDmg) e.sealDmg *= m.sealDmg;
    if (m.shred) e.shred += m.shred;
    if (m.bag) e.bag += m.bag;
    if (m.search) e.search *= m.search;
    if (m.surge) e.surge = true;
  }
  return e;
}

// how fast a drone with this gear moves (kit: { weapon, armor, gadget })
// firing slows you for RECOIL steps after each shot, by the gun's kick (heavier guns more), so standing
// your ground and running away are different choices
const TICK = 1000 / 30, STEP = TICK / 1000;   // the server's step, which the phone's prediction also runs at
const RECOIL = 6;   // steps (0.2 s): counted in whole steps so the phone and the server agree exactly
const speedOf = (kit, stim, recoil, extra = null) => {
  const tiers = extra && extra.tiers, b = extra && BUILDS[extra.build], me = extra && extra.mods ? modEffects(extra.mods) : null;
  const gearMove = SLOTS.reduce((m, k) => m + ((gearStats(kit[k], tiers && tiers[k]) || {}).move || 0), 0);
  const bonusMove = (b && b.move ? b.move : 0) + (me ? me.move : 0);
  let kick = (GEAR[kit.weapon] || {}).kick || 1;
  if (b && b.kickBonus) kick = Math.min(1, kick + (1 - kick) * b.kickBonus);
  return SPEED * (1 + gearMove + bonusMove) * (stim ? 1.5 : 1) * (recoil ? kick : 1);
};

// collision groups: what a query or a collider is, and what it touches
// a fence (k 'f', chain-link) stops a drone but not a shot or a look: it's in its own group, which only movement checks
const WALL = 1, DRONE = 2, FENCE = 4;
const groups = (member, filter) => (member << 16) | filter;
const WALLS_ONLY = groups(0xffff, WALL), WALLS_AND_DRONES = groups(0xffff, WALL | DRONE), SOLID = groups(0xffff, WALL | FENCE);
const seeThrough = w => w.k === 'f';   // shots and sight pass it

const initPhysics = () => RAPIER.init();

// a world holding the walls (and, on the server, every drone)
function makeWorld(walls) {
  const world = new RAPIER.World({ x: 0, y: 0 });
  for (const w of walls) world.createCollider(RAPIER.ColliderDesc.cuboid(w.w / 2, w.h / 2).setTranslation(w.x + w.w / 2, w.y + w.h / 2).setCollisionGroups(groups(seeThrough(w) ? FENCE : WALL, 0xffff)));
  const cc = world.createCharacterController(0.5);   // keep half a unit off walls
  cc.setSlideEnabled(true);
  cc.setUp({ x: 0, y: 0 });   // top-down: no direction is "up" (by default it's +y, as in a side-view game, and drones wouldn't slide when heading -y)
  world.step();   // build the query structures
  return { world, cc, owner: new Map() };   // owner: collider handle -> drone
}
function addDrone(phys, x, y, who) {
  const col = phys.world.createCollider(RAPIER.ColliderDesc.ball(RAIDER_R).setTranslation(x, y).setCollisionGroups(groups(DRONE, 0xffff)));
  if (who) phys.owner.set(col.handle, who);
  return col;
}
function removeDrone(phys, col) { phys.owner.delete(col.handle); phys.world.removeCollider(col, false); }

// one step of movement: the stick (dx, dy, length up to 1) at this speed, sliding along walls,
// kept inside the map. The phone and the server both run exactly this.
function moveDrone(phys, col, x, y, dx, dy, speed, dt, half) {
  const l = Math.hypot(dx, dy);
  if (l > 1) { dx /= l; dy /= l; }
  col.setTranslation({ x, y });
  phys.cc.computeColliderMovement(col, { x: dx * speed * dt, y: dy * speed * dt }, undefined, SOLID);
  const m = phys.cc.computedMovement(), lim = half - RAIDER_R;
  x = Math.max(-lim, Math.min(lim, x + m.x)); y = Math.max(-lim, Math.min(lim, y + m.y));
  col.setTranslation({ x, y });
  return { x, y };
}
// drones don't overlap: a drone (at me, collider col) overlapping another (at other) is nudged half the overlap
// away from it, still sliding on walls. The server does this for both drones of every overlapping pair; the
// phone does it for its own drone against everyone else, so pushing into a drone doesn't jitter.
function pushApart(phys, col, me, other, dt, half) {
  const d = Math.hypot(other.x - me.x, other.y - me.y);
  if (d >= RAIDER_R * 2 || d <= 0) return { x: me.x, y: me.y };
  return moveDrone(phys, col, me.x, me.y, (me.x - other.x) / d, (me.y - other.y) / d, (RAIDER_R * 2 - d) / 2 / dt, dt, half);
}
// can you see from a to b, or is a wall in the way?
function lineBlocked(phys, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d < 1e-6) return false;
  return !!phys.world.castRay(new RAPIER.Ray({ x: a.x, y: a.y }, { x: dx / d, y: dy / d }), d, true, undefined, WALLS_ONLY);
}
// can a drone walk straight from a to b? Like lineBlocked, but a fence blocks it too (it stops a drone, not a look)
function walkBlocked(phys, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d < 1e-6) return false;
  return !!phys.world.castRay(new RAPIER.Ray({ x: a.x, y: a.y }, { x: dx / d, y: dy / d }), d, true, undefined, SOLID);
}
let SHOT = null;   // made after Rapier has loaded
// a shot travelling (vx, vy) for dt: the first wall or drone it touches, or null
function castShot(phys, x, y, vx, vy, dt, shooter) {
  SHOT = SHOT || new RAPIER.Ball(2);
  const hit = phys.world.castShape({ x, y }, 0, { x: vx, y: vy }, SHOT, 0, dt, true, undefined, WALLS_AND_DRONES, shooter || undefined);
  if (!hit) return null;
  return { t: hit.time_of_impact ?? hit.timeOfImpact, drone: phys.owner.get(hit.collider.handle) || null };
}
// ---------- aim assist (always on): a shot aimed close to a drone bends onto it; the phone marks that drone ----------
// A drone counts when it's near your aim line: within `width` of it (and no more than `cone` radians off), so a
// near drone, which covers a wide angle, is easy to hit and a far one still needs a steady thumb. Once locked
// on (prev), you stay on that drone in a wider window, so the lock doesn't flick between two drones; a tap
// (no drag) picks the drone you're roughly facing.
// a move stick pushed at least this far (of its reach) sets which way you face; a lighter touch, like a thumb
// lifting off, doesn't swing the gun
const FACE_MIN = 0.35;
const AIM_HOLD = 0.5;   // after you let go of the aim stick, the gun keeps that aim this long before turning back to your walk
const faceOf = (dx, dy, prev) => (Math.hypot(dx, dy) >= FACE_MIN ? Math.atan2(dy, dx) : prev);
// (widened twice after the play log showed people hitting 8-9% of shots, and once the gun fired by itself on a lock: within
// about 85 units of the aim line and 52 degrees of it; a far rig still needs a steadier aim, since width is in world units)
// how far you aim and every shot flies: the edge of what any screen shows (VIEW.short / 2). A gun's range is how far
// it shoots true; past it, the farther the target the wider the shot goes (FAR.spread more, at REACH), and a shot that
// has flown past its range hits for less (down to 1 - FAR.dmg at REACH). Any gun can reach; few hit from there
const REACH = 400, FAR = { spread: 0.22, dmg: 0.5 };
const past = (W, d) => Math.max(0, Math.min(1, (d - W.range) / Math.max(1, REACH - W.range)));   // 0 in range, 1 at REACH
const farSpread = (W, d) => FAR.spread * past(W, d), farDmg = (W, d) => 1 - FAR.dmg * past(W, d);
const ASSIST = { width: 85, cone: 0.9, sticky: { width: 110, cone: 1.1 }, tap: { width: 140, cone: 0.9 } };
const angleOff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
// the drone to lock onto: in range, close to the aim line at angle a, not behind a wall
function assistTarget(me, a, range, others, blocked, { prev = null, tap = false } = {}) {
  const fits = (t, win) => {   // how far t is from the aim line, if it's inside the window (else -1)
    const d = Math.hypot(t.x - me.x, t.y - me.y);
    if (d > range || d < 1) return -1;
    const off = angleOff(Math.atan2(t.y - me.y, t.x - me.x), a), side = d * Math.sin(Math.min(off, Math.PI / 2));
    return off > win.cone || side > win.width ? -1 : side + 0.1 * d;   // nearest to the line wins; a nearer drone wins a close call
  };
  if (prev && others.includes(prev) && fits(prev, ASSIST.sticky) >= 0 && !blocked(me, prev)) return prev;   // the lock holds
  let best = null, bs = Infinity;
  for (const t of others) { const s = fits(t, tap ? ASSIST.tap : ASSIST); if (s >= 0 && s < bs && !blocked(me, t)) { bs = s; best = t; } }
  return best;
}

// move the server's drone colliders to where the drones now are, for the shot and sight queries
function syncQueries(phys) { phys.world.step(); }

module.exports = { REGEN, REGEN_MEDIC, regenOf, TIERS, RELOAD_IDLE, FLINCH, REACH, FAR, farSpread, farDmg, BAG, STACK, bagCap, bagUsed, bagRoom, does, STARTERS, SIDEARMS, buildFor, ASSIST, seeThrough, VIEW, TICK, STEP, PAD_R, EXTRACT, KILL_BOUNTY, BOUNTIES, OFFER, bountiesOn, bountyFor, bountyById, BOUNTY_IDS, BUILDS, RELICS, ARCHIVE, PERKS, DUPE_PAY, WANTED_PAY, PLATING, platingAr, setsDone, rewardsOf, wantedOn, RECOIL, AIM_HOLD, faceOf, assistTarget, RAPIER, SPEED, RAIDER_R, SLOTS, GEAR, GEAR_TIERS, clampTier, gearStats, stimOf, sensorMult, STASH_MAX, STARTER_BLUEPRINTS, craftCost, upgradeCost, dismantleOf, ENERGY_LEVELS, energyOf, MAX_MODS, MODS, MOD_IDS, STARTER_MODS, validMods, modEffects, speedOf, initPhysics, makeWorld, addDrone, removeDrone, moveDrone, pushApart, lineBlocked, walkBlocked, castShot, syncQueries };
