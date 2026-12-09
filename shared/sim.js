// Shared by the server (game.js) and the phone (client.js): the gear, and how a drone moves.
// The phone runs the same movement for your own drone so it moves the instant you push the
// stick (Colyseus prediction), and the server's copy has the final say.
// Collision is a pure-JS 2D spatial grid of axis-aligned walls and circular drones:
// no WebAssembly boundary overhead or per-room WASM heap, and identical on server and phone.

const SPEED = 190, RAIDER_R = 10;
// what every screen shows of the world, in world units: the short side always spans 800, the long side at most 1280 (the rest is cropped)
const VIEW = { short: 800, long: 1280 };
const SLOTS = ['weapon', 'armor', 'gadget'];
// gear: three slots, and every piece is a trade-off (balanced with npm run balance: each gun's and each armor's
// average place within about 4-5 of 8, the rail slow so it can still down a rig in two)
const GEAR = {
  pistol:  { slot: 'weapon', name: 'ARM PISTOL', desc: 'RELIABLE SIDEARM', color: '#c8c0b0', range: 230, dmg: 7, rate: 2.6, spread: 0.05, speed: 1800, kick: 0.85, score: 1, fence: 0 },
  rifle:   { slot: 'weapon', name: 'PULSE RIFLE', desc: 'RAPID FIRE, MID RANGE', color: '#8ce36a', range: 300, dmg: 5.2, rate: 5, spread: 0.05, speed: 1800, kick: 0.8, score: 3, fence: 65 },
  scatter: { slot: 'weapon', name: 'SCATTER CANNON', desc: 'DEVASTATING UP CLOSE', color: '#ff9f1c', range: 190, dmg: 5.8, rate: 1.3, spread: 0.16, speed: 700, pellets: 6, hold: 0.45, kick: 0.7, score: 3, fence: 65 },
  // guns with a trick of their own: bounce (off walls, this many times), blast (a radius that hurts everyone in it
  // who isn't behind a wall, the shooter spared), pierce (on through the first rig it hits)
  smg:     { slot: 'weapon', name: 'RIVET SMG', desc: 'SPRAYS FAST, LOOSE AIM', color: '#e8d05a', range: 240, dmg: 4.0, rate: 10, spread: 0.09, speed: 850, kick: 0.9, hold: 0.55, score: 3, fence: 55 },
  bouncer: { slot: 'weapon', name: 'RICOCHET GUN', desc: 'SHOTS BOUNCE OFF WALLS', color: '#5ad8a0', range: 360, dmg: 11, rate: 2.7, spread: 0.04, speed: 820, bounce: 2, kick: 0.85, hold: 0.6, score: 3, fence: 60 },
  frag:    { slot: 'weapon', name: 'FRAG TUBE', desc: 'SLOW SHELLS THAT BLAST AN AREA', color: '#ff5a3a', range: 320, dmg: 17.5, rate: 1.05, spread: 0.03, speed: 520, blast: 70, kick: 0.65, move: -0.05, hold: 0.75, score: 3, fence: 70 },
  nailer:  { slot: 'weapon', name: 'NAIL DRIVER', desc: 'PUNCHES THROUGH RIGS', color: '#b0b8c8', range: 340, dmg: 10, rate: 1.8, spread: 0.02, speed: 1100, pierce: true, kick: 0.75, hold: 0.7, score: 3, fence: 65 },
  rail:    { slot: 'weapon', name: 'RAIL LANCE', desc: 'LONG RANGE, HITS HARD, HEAVY', color: '#d08cff', range: 360, dmg: 21, rate: 0.78, spread: 0.01, speed: 1200, move: -0.1, kick: 0.6, score: 3, fence: 75 },
  vest:    { slot: 'armor', name: 'SCRAP PLATING', desc: '+55 ARMOR', color: '#b8b0a0', ar: 55, score: 3, fence: 50 },
  plate:   { slot: 'armor', name: 'BULWARK PLATING', desc: '+60 ARMOR, BUT SLOWER', color: '#4da6ff', ar: 60, move: -0.25, score: 3, fence: 60 },
  rig:     { slot: 'armor', name: 'LIGHT FRAME', desc: '+35 ARMOR, MUCH FASTER', color: '#3ddbd9', ar: 35, move: 0.2, score: 3, fence: 55 },
  medic:   { slot: 'gadget', name: 'REPAIR NANITES', desc: 'HEALTH COMES BACK SOONER AND FASTER', color: '#ff5c5c', score: 2, fence: 60 },
  stim:    { slot: 'gadget', name: 'OVERCLOCK', desc: 'SPEED BURST WHEN HIT', color: '#ffd23f', score: 2, fence: 55 },
  scanner: { slot: 'gadget', name: 'SENSOR SUITE', desc: 'SHOWS RIGS NEARBY', color: '#7fe0ff', score: 1, fence: 45 },

  // Visitor make (see LORE.md): the Ember was a colony ship and carried no weapons, so its rigs fight with what it
  // did carry, rebuilt in haste: hull-repair and cutting tools, seed stock and the planters for it. (Some ids are
  // older names, kept because phones save gear and builds by id: chorus, echo, greeting, choir, ear; chorister, herald.) Both makes lie in
  // the city, and anyone can carry either. Each piece fills the same role as a human one (like) with close stats and a
  // twist of its own: drain (heals the shooter by this share of the damage it does), shred (armor takes this many
  // times the damage), regrow (faster armor stage of two-stage regen: { stagger, rate }), blastproof (this share
  // of a blast's damage shrugged off), does (a gadget that works like that human one), hear (the ear: rigs that fire)
  thorn:   { slot: 'weapon', make: 'visitor', like: 'pistol', name: 'THORN SPITTER', desc: 'SIDEARM, HEALS A LITTLE ON A HIT', color: '#a8d08a', range: 230, dmg: 6.5, rate: 2.6, spread: 0.05, speed: 1800, drain: 0.25, kick: 0.85, score: 1, fence: 0 },
  chorus:  { slot: 'weapon', make: 'visitor', like: 'rifle', name: 'HULL STITCHER', desc: 'RAPID RIVETS THAT TEAR ARMOR', color: '#7ff0c8', range: 300, dmg: 4.7, rate: 5, spread: 0.05, speed: 1800, shred: 2, kick: 0.8, score: 3, fence: 65 },
  bloom:   { slot: 'weapon', make: 'visitor', like: 'scatter', name: 'SEED BLOOM', desc: 'CLOSE BURST, SEEDS SKIP OFF WALLS', color: '#ffb86a', range: 190, dmg: 5.5, rate: 1.3, spread: 0.16, speed: 700, pellets: 6, bounce: 1, hold: 0.45, kick: 0.7, score: 3, fence: 65 },
  swarm:   { slot: 'weapon', make: 'visitor', like: 'smg', name: 'NEEDLE SWARM', desc: 'SPRAYS NEEDLES THROUGH RIGS', color: '#f0e08a', range: 240, dmg: 3.9, rate: 10, spread: 0.1, speed: 850, pierce: true, kick: 0.9, hold: 0.55, score: 3, fence: 55 },
  echo:    { slot: 'weapon', make: 'visitor', like: 'bouncer', name: 'GRAFT SLING', desc: 'BOUNCES ONCE, HEALS ON A HIT', color: '#8ad8ff', range: 360, dmg: 10, rate: 2.7, spread: 0.04, speed: 820, bounce: 1, drain: 0.3, kick: 0.85, hold: 0.6, score: 3, fence: 60 },
  pod:     { slot: 'weapon', make: 'visitor', like: 'frag', name: 'SEED POD', desc: 'SLOW POD, WIDE BLAST', color: '#ff8a6a', range: 320, dmg: 17, rate: 1.1, spread: 0.03, speed: 460, blast: 85, kick: 0.65, move: -0.05, hold: 0.75, score: 3, fence: 70 },
  spear:   { slot: 'weapon', make: 'visitor', like: 'nailer', name: 'LIGHT SPEAR', desc: 'FAST BOLT THAT TEARS ARMOR', color: '#e0c8ff', range: 340, dmg: 9.5, rate: 1.8, spread: 0.02, speed: 1100, shred: 2, kick: 0.75, hold: 0.7, score: 3, fence: 65 },
  greeting:{ slot: 'weapon', make: 'visitor', like: 'rail', name: 'HULL CUTTER', desc: 'LONG RANGE, HITS HARD, HEALS YOU', color: '#ffe0f0', range: 360, dmg: 20, rate: 0.78, spread: 0.01, speed: 1200, drain: 0.3, move: -0.1, kick: 0.6, score: 3, fence: 75 },
  husk:    { slot: 'armor', make: 'visitor', like: 'vest', name: 'SEED HUSK', desc: '+50 ARMOR, REGROWS SOONER AND FASTER', color: '#c8b88a', ar: 50, regrow: { stagger: 1, rate: 18 }, score: 3, fence: 50 },
  carapace:{ slot: 'armor', make: 'visitor', like: 'plate', name: 'REEF CARAPACE', desc: '+60 ARMOR, SLOWER, SHRUGS OFF BLASTS', color: '#ff8ab8', ar: 60, move: -0.25, blastproof: 0.5, score: 3, fence: 60 },
  veil:    { slot: 'armor', make: 'visitor', like: 'rig', name: 'DRIFT VEIL', desc: '+30 ARMOR, FASTEST', color: '#b8f0ff', ar: 30, move: 0.25, score: 3, fence: 55 },
  choir:   { slot: 'gadget', make: 'visitor', like: 'medic', does: 'medic', name: 'MENDING MOSS', desc: 'HEALTH COMES BACK SOONER AND FASTER', color: '#ff9ac0', score: 2, fence: 60 },
  surge:   { slot: 'gadget', make: 'visitor', like: 'stim', does: 'stim', name: 'SURGE SAC', desc: 'SPEED BURST WHEN HIT', color: '#ffe08a', score: 2, fence: 55 },
  ear:     { slot: 'gadget', make: 'visitor', like: 'scanner', does: 'ear', name: 'HULL MIC', desc: 'SHOWS RIGS THAT FIRE, FAR OFF', color: '#a0f0ff', score: 1, fence: 45 },

  // Seal make (boss-only drops from a downed Warden: never in crates, prized on the field or fenced for salvage)
  seal_carbine: { slot: 'weapon', make: 'seal', boss: true, name: 'WARDEN REPEATER', desc: 'TWIN SEAL BOLTS THAT TEAR ARMOR', color: '#ffbf3f', range: 330, dmg: 7.5, pellets: 2, rate: 2.1, spread: 0.04, speed: 1400, shred: 1.5, kick: 0.8, hold: 0.65, score: 4, fence: 140 },
  seal_plate:   { slot: 'armor', make: 'seal', boss: true, name: 'WARDEN SHELL', desc: '+75 ARMOR, SHRUGS OFF BLASTS', color: '#ff9f2a', ar: 75, move: -0.08, blastproof: 0.4, score: 4, fence: 130 },
  seal_optic:   { slot: 'gadget', make: 'seal', boss: true, does: 'scanner', scan: 1000, name: 'WARDEN OPTIC', desc: 'WIDE SENSOR SUITE, SHOWS FAR RIGS', color: '#ffd866', score: 3, fence: 120 },
};
for (const g of Object.values(GEAR)) g.make ||= 'human';
const BOSS_GEAR = Object.keys(GEAR).filter(k => GEAR[k].boss);
// magazines: rounds, then seconds to reload. No button: a gun reloads when it runs dry, or once you stop firing for
// RELOAD_IDLE with a part-used one. A gun you pick up comes loaded. A Visitor gun has its human counterpart's
const MAGS = { pistol: [12, 1.2], rifle: [30, 1.8], scatter: [4, 1.7], smg: [32, 1.6], bouncer: [10, 1.6], frag: [4, 2.0], nailer: [8, 1.6], rail: [3, 2.2], seal_carbine: [16, 1.9] };
const RELOAD_IDLE = 1.5;
// damage falloff past a gun's range, by archetype: [floor, over]: a shot that has flown `over` units past the gun's
// range hits for `floor` of its damage, and less steeply on the way there. SMGs and scatter fall off a cliff, the
// pistol hits a hard wall, the pulse rifle and ricochet gun hold, the rail barely notices (a Visitor gun falls off
// like its human counterpart). Blasts don't fall off: a frag shell hits as hard wherever it lands
const FALLOFF = { pistol: [0.5, 30], rifle: [0.5, 100], scatter: [0.25, 40], smg: [0.25, 40], bouncer: [0.5, 40], frag: [1, 1], nailer: [0.65, 60], rail: [0.8, 40], seal_carbine: [0.6, 80] };
for (const [k, g] of Object.entries(GEAR)) if (g.slot === 'weapon') {
  [g.mag, g.reload] = MAGS[k] || MAGS[g.like];
  [g.floor, g.fall] = FALLOFF[k] || FALLOFF[g.like];
}

// visible combat traits: promotes the existing gear twists (drain, shred, pierce, bounce, blast, regrow, blastproof)
// into a first-class, inspectable trait layer shared across innate gear and weapon attachments (mods).
const TRAITS = {
  drain:      { id: 'drain',      name: 'DRAIN',      color: '#8ce36a', slot: 'weapon', desc: 'HEALS YOU ON A HIT' },
  shred:      { id: 'shred',      name: 'SHRED',      color: '#7ff0c8', slot: 'weapon', desc: 'TEARS ARMOR FASTER' },
  pierce:     { id: 'pierce',     name: 'PIERCE',     color: '#b8c8ff', slot: 'weapon', desc: 'PUNCHES THROUGH RIGS' },
  bounce:     { id: 'bounce',     name: 'RICOCHET',   color: '#5ad8a0', slot: 'weapon', desc: 'SHOTS SKIP OFF WALLS' },
  blast:      { id: 'blast',      name: 'BLAST',      color: '#ff7a4a', slot: 'weapon', desc: 'BLASTS AN AREA ON HIT' },
  regrow:     { id: 'regrow',     name: 'REGROW',     color: '#c8e08a', slot: 'armor',  desc: 'ARMOR REGROWS FASTER' },
  blastproof: { id: 'blastproof', name: 'BLASTPROOF', color: '#ff9ac0', slot: 'armor',  desc: 'SHRUGS OFF BLAST DAMAGE' },
};

// weapon attachments (mods): every gun carries MOD_SLOTS (2) standard mounts (LORE.md: the two-clamp standard from the
// quiet wars and east-wall refits). Up to two distinct mods fit any weapon—human or Visitor—turning 16 fixed guns
// into a build space. Four trait mods graft or deepen combat traits; six tuning mods reshape handling and cadence.
const MOD_SLOTS = 2;
const MODS = {
  shred_tip:    { id: 'shred_tip',    name: 'CARBIDE FEED',    make: 'human',   trait: 'shred',  color: '#7ff0c8', cost: 55, score: 1.4, desc: '+SHRED (TEARS ARMOR), SLIGHTLY SLOWER',
    shredAdd: 0.7, rateMul: 0.94 },
  siphon_tap:   { id: 'siphon_tap',   name: 'SIPHON LINE',     make: 'visitor', trait: 'drain',  color: '#8ce36a', cost: 55, score: 1.4, desc: '+DRAIN (20% HEAL ON HIT), -5% DMG',
    drainAdd: 0.2, dmgMul: 0.95 },
  bank_choke:   { id: 'bank_choke',   name: 'DEFLECTOR CHOKE', make: 'human',   trait: 'bounce', color: '#5ad8a0', cost: 50, score: 1.1, desc: '+1 RICOCHET OFF WALLS, +10% RANGE',
    bounceAdd: 1, rangeMul: 1.1 },
  bore_rail:    { id: 'bore_rail',    name: 'OVERDRIVE RAIL',  make: 'human',   trait: 'pierce', color: '#b8c8ff', cost: 55, score: 1.2, desc: '+1 PIERCE THROUGH RIGS, +15% SPEED, -8% RATE',
    pierceAdd: 1, speedMul: 1.15, rateMul: 0.92 },
  long_barrel:  { id: 'long_barrel',  name: 'LONG BARREL',     make: 'human',   color: '#9ad0ff', cost: 50, score: 1.3, desc: '+22% RANGE, -30% SPREAD, -5% MOVE',
    rangeMul: 1.22, spreadMul: 0.7, moveAdd: -0.05 },
  drum_mag:     { id: 'drum_mag',     name: 'EXTENDED MAG',    make: 'human',   color: '#ffd27a', cost: 45, score: 1.1, desc: '+50% MAG SIZE, +15% RELOAD TIME',
    magMul: 1.5, reloadMul: 1.15 },
  quick_feed:   { id: 'quick_feed',   name: 'QUICK FEED',      make: 'human',   color: '#f0b86a', cost: 50, score: 1.2, desc: '-35% RELOAD TIME, +12% FIRE RATE',
    reloadMul: 0.65, rateMul: 1.12 },
  hair_trigger: { id: 'hair_trigger', name: 'CYCLER',          make: 'visitor', color: '#ff9f6a', cost: 55, score: 1.3, desc: '+25% FIRE RATE, +25% SPREAD',
    rateMul: 1.25, spreadMul: 1.25 },
  gyro_mount:   { id: 'gyro_mount',   name: 'GYRO MOUNT',      make: 'visitor', color: '#80e8ff', cost: 50, score: 1.2, desc: '-40% SPREAD, +6% MOVE, LESS KICK',
    spreadMul: 0.6, moveAdd: 0.06, kickKeep: 0.5 },
  heavy_charge: { id: 'heavy_charge', name: 'HOT LOAD',        make: 'human',   color: '#ff6a4a', cost: 60, score: 1.4, desc: '+20% DMG (+15 BLAST), -20% MAG',
    dmgMul: 1.2, blastAdd: 15, magMul: 0.8, kickMul: 0.94 },
};
const MOD_IDS = Object.keys(MODS);
function cleanMods(mods) {
  const arr = typeof mods === 'string' ? (mods ? mods.split(',') : []) : Array.isArray(mods) ? mods : [];
  const out = [];
  for (const id of arr) {
    if (typeof id === 'string' && MODS[id] && !out.includes(id)) {
      out.push(id);
      if (out.length >= MOD_SLOTS) break;
    }
  }
  return out;
}
const modKey = mods => cleanMods(mods).join(',');
function weaponStats(weaponKey, mods) {
  const base = typeof weaponKey === 'string' ? GEAR[weaponKey] : weaponKey;
  if (!base) return null;
  const ms = cleanMods(mods).map(id => MODS[id]);
  if (!ms.length) return base;
  const w = { ...base, mods: ms.map(m => m.id) };
  let dmg = base.dmg, rate = base.rate, range = base.range, spread = base.spread, speed = base.speed;
  let mag = base.mag || 0, reload = base.reload || 0, move = base.move || 0, kick = base.kick ?? 1;
  let bounce = base.bounce || 0, blast = base.blast || 0, drain = base.drain || 0, shred = base.shred || 1;
  let pierce = typeof base.pierce === 'number' ? base.pierce : (base.pierce ? 1 : 0);
  for (const m of ms) {
    if (m.dmgMul) dmg *= m.dmgMul;
    if (m.rateMul) rate *= m.rateMul;
    if (m.rangeMul) range *= m.rangeMul;
    if (m.spreadMul) spread *= m.spreadMul;
    if (m.speedMul) speed *= m.speedMul;
    if (m.magMul && mag) mag = Math.max(2, m.magMul > 1 ? Math.ceil(mag * m.magMul) : Math.floor(mag * m.magMul));
    if (m.reloadMul && reload) reload *= m.reloadMul;
    if (m.moveAdd) move += m.moveAdd;
    if (m.kickMul) kick *= m.kickMul;
    if (m.kickKeep) kick += (1 - kick) * m.kickKeep;
    if (m.bounceAdd) bounce += m.bounceAdd;
    if (m.blastAdd && blast > 0) blast += m.blastAdd;
    if (m.drainAdd) drain += m.drainAdd;
    if (m.shredAdd) shred += m.shredAdd;
    if (m.pierceAdd) pierce += m.pierceAdd;
  }
  w.dmg = +dmg.toFixed(2);
  w.rate = +rate.toFixed(2);
  w.range = Math.min(REACH, Math.round(range));
  w.spread = Math.max(0.005, +spread.toFixed(4));
  w.speed = Math.round(speed);
  if (mag) w.mag = mag;
  if (reload) w.reload = Math.max(0.5, +reload.toFixed(2));
  w.move = +move.toFixed(3);
  w.kick = Math.max(0.45, Math.min(1, +kick.toFixed(3)));
  w.bounce = bounce;
  w.blast = blast;
  w.drain = Math.min(0.65, +drain.toFixed(2));
  w.shred = +shred.toFixed(2);
  w.pierce = pierce;
  return w;
}
function traitsOf(keyOrObj, mods) {
  const g = typeof keyOrObj === 'string' ? GEAR[keyOrObj] : keyOrObj;
  if (!g) return [];
  const w = g.slot === 'weapon' ? weaponStats(g, mods) : g;
  const out = [];
  if (w.drain > 0) out.push({ ...TRAITS.drain, tag: `DRAIN ${Math.round(w.drain * 100)}%`, val: w.drain });
  if (w.shred > 1) out.push({ ...TRAITS.shred, tag: `SHRED ${Number(w.shred.toFixed(1))}X`, val: w.shred });
  const pc = typeof w.pierce === 'number' ? w.pierce : (w.pierce ? 1 : 0);
  if (pc > 0) out.push({ ...TRAITS.pierce, tag: pc > 1 ? `PIERCE X${pc}` : 'PIERCE', val: pc });
  if (w.bounce > 0) out.push({ ...TRAITS.bounce, tag: w.bounce > 1 ? `RICOCHET X${w.bounce}` : 'RICOCHET', val: w.bounce });
  if (w.blast > 0) out.push({ ...TRAITS.blast, tag: `BLAST ${w.blast}`, val: w.blast });
  if (w.regrow) out.push({ ...TRAITS.regrow, tag: 'REGROW', val: 1 });
  if (w.blastproof > 0) out.push({ ...TRAITS.blastproof, tag: `BLASTPROOF ${Math.round(w.blastproof * 100)}%`, val: w.blastproof });
  return out;
}
// crits, the duel skill: a shot whose line passes within CRIT.core of a rig's (or sentry's) middle hits its core for
// CRIT.mult the damage. A still target in range takes a crit from about half of a steady pistol's shots; flinch, range,
// a bad lead or a strafe turn them into body shots. Pellets and blasts never crit (they're position guns), nor does
// the Seal. A pistol downs an unarmored rig in 3 crits (0.77 s) or 5 body shots (1.5 s)
const CRIT = { mult: 1.6, core: 5 };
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
// the bag: BAG slots, each a stack of up to STACK salvage, one relic, or one rare named material. Full is full: time
// to get out. Going down, you keep one slot (the safe pocket): a relic first, else your best named material, else a stack of salvage
const BAG = 8, STACK = 50;
const bagCap = rigMods => BAG + (Array.isArray(rigMods) && rigMods.includes('deep_pocket') ? 2 : 0);
const bagUsed = (salvage, relics, mats = 0) => Math.ceil(Math.max(0, salvage) / STACK) + relics + mats;
const bagRoom = (salvage, relics, mats = 0, cap = BAG) => Math.max(0, (cap - relics - mats) * STACK - salvage);   // salvage that still fits
// rare named materials: each takes 1 bag slot and pays salvage (plus a bonus and standing when delivered to the buyer who needs it)
const MATERIALS = {
  purifier_pump: { id: 'purifier_pump', name: 'PURIFIER PUMP',     value: 75,  buyer: 'human',   bonus: 45, rep: 10, color: '#ffae42', desc: 'HALE PAYS EXTRA' },
  copper_spool:  { id: 'copper_spool',  name: 'HIGH-GRADE COPPER', value: 65,  buyer: 'human',   bonus: 40, rep: 10, color: '#e8904a', desc: 'HALE PAYS EXTRA' },
  air_filter:    { id: 'air_filter',    name: 'HEPA FILTER CORE',  value: 75,  buyer: 'visitor', bonus: 45, rep: 10, color: '#5ad8c8', desc: 'IXIL PAYS EXTRA' },
  catalyst_cell: { id: 'catalyst_cell', name: 'PLATINUM CATALYST', value: 65,  buyer: 'visitor', bonus: 40, rep: 10, color: '#8ad8ff', desc: 'IXIL PAYS EXTRA' },
  warden_core:   { id: 'warden_core',   name: 'WARDEN CORE',       value: 175, buyer: 'both',    bonus: 0,  rep: 20, color: '#ff6a4a', boss: true, desc: 'UNIQUE SEAL CORE' },
};
const CRATE_MATS = Object.keys(MATERIALS).filter(k => !MATERIALS[k].boss);
const MAT_IDS = Object.keys(MATERIALS);
const matPay = (id, side) => { const m = MATERIALS[id]; return m ? m.value + (m.buyer === side ? m.bonus : 0) : 0; };
const matRep = (id, side) => { const m = MATERIALS[id]; return m && (m.buyer === 'both' || m.buyer === side) ? m.rep : 0; };
// district-specific names for ordinary salvage stacks (LORE.md: copper, wire, filters, cells, panels, motors, catalyst)
const SALVAGE_NAMES = {
  downtown: ['COPPER WIRE', 'RELAY CELLS', 'SOLAR PANELS', 'COPPER COIL'],
  ruins:    ['COPPER PIPE', 'WALL WIRE', 'PUMP SEALS', 'FILTER MESH'],
  yard:     ['SERVOMOTORS', 'ARMOR SCRAP', 'COMPACT CELLS', 'HYDRAULICS'],
  plaza:    ['EXHAUST CATALYST', 'COPPER WIRE', 'BATTERY PACK', 'LIGHT CELLS'],
  sentry:   ['SENTRY SERVOS'],
  rig:      ['RIG SALVAGE'],
};
// named elite Seal targets (one per sector, guards a vault, drops WARDEN CORE + boss-only Seal gear)
const WARDEN_NAMES = ['WARDEN-04', 'WARDEN-07', 'WARDEN-11', 'WARDEN-14'];
// a kill pays this much salvage at once, kept even if you go down later: a downed rig is the richest salvage in the
// city (LORE.md). Your match score is your bounties plus what you extract
const KILL_BOUNTY = 100;
// bounties: the jobs Nine and the Visitors' camp post on the wall channel (LORE.md). Each side has its own pool; each
// match offers OFFER of them, a fresh draw every match, and you pick one before launching. Doing it pays salvage on
// top, at once. goal: what counts, n how much of it, min the salvage you need to get out with as well:
//   kills, sentries, warden, vaults, crates: done the moment you reach n
//   banked (get out with n salvage), relics (with n relics), full (with a full bag), clean (with n salvage, having
//   downed no rig), unhurt (with n salvage, never hit), fast (out within n seconds of launching, with min salvage),
//   late (out in the last n seconds before the gates close, with min salvage), last (the last rig standing): checked
//   when you get out
// the buyers' jobs live in LORE.md (Bounties), synced into lore.js
const { BOUNTIES, BUYERS } = require('./lore.js');
// standing with each buyer (Hale for Nine, Ixil for the camp): independent per buyer ("nobody asks who you fly for").
// Extracting, finishing bounties, and delivering buyer-wanted materials raise standing; higher ranks pay more and cut build costs
const STANDING_RANKS = [
  { level: 1, name: 'NEW',        need: 0,   pay: 1,    discount: 0 },
  { level: 2, name: 'KNOWN',      need: 40,  pay: 1.1,  discount: 0 },
  { level: 3, name: 'TRUSTED',    need: 120, pay: 1.15, discount: 0.15 },
  { level: 4, name: 'FAVORED',    need: 250, pay: 1.2,  discount: 0.25 },
  { level: 5, name: 'FIRST CALL', need: 450, pay: 1.25, discount: 0.35 },
];
const STANDING_REP = { extract: 10, bounty: [15, 25, 40] };
function standingRank(pts = 0) {
  pts = Math.max(0, pts || 0);
  let cur = STANDING_RANKS[0];
  for (const r of STANDING_RANKS) if (pts >= r.need) cur = r;
  const next = STANDING_RANKS[cur.level] || null;
  return { ...cur, pts, next: next ? next.need : null, nextName: next ? next.name : null };
}
function buildCost(id, pts = 0) {
  const b = BUILDS[id]; if (!b || !b.cost) return 0;
  return Math.round((b.cost * (1 - standingRank(pts).discount)) / 5) * 5;
}
function fencePrice(key, pts = 0) {
  const g = GEAR[key]; if (!g || !g.fence) return 0;
  return Math.round((g.fence * standingRank(pts).pay) / 5) * 5;
}
const OFFER = 3;
// tiers, as in Warframe's bounty boards and Destiny's activity tiers: a job's pay sets its tier (100 easy, 200 medium,
// 400 hard, by how often rigs get it done: tools/balance.js), every match offers one of each, and a hard one also brings
// home a relic you're missing. A job pays half when it's done and the rest when you get out (go down first and you
// keep only the half)
// two-stage regen, like Destiny 2's: after `delay` seconds without taking damage, health climbs back at `rate` a
// second; once health is full and a +`arStagger` shield stagger has passed (`delay + arStagger`), armor trickles back
// at `arRate` a second. Repair nanites and mending moss (does 'medic') start sooner and heal faster; a seed husk
// (`regrow`) is the fast version of the armor stage.
const REGEN = { delay: 4, rate: 25, arStagger: 2.25, arRate: 9 }, REGEN_MEDIC = { delay: 2, rate: 40, arStagger: 2.25, arRate: 9 };
const REGEN_MEDIC_TIER = [REGEN_MEDIC, REGEN_MEDIC, { delay: 1.6, rate: 48, arStagger: 2.0, arRate: 11 }, { delay: 1.2, rate: 55, arStagger: 1.75, arRate: 13 }];
function regenOf(kit, gadgetTier = 1, buildId = '', armorTier = 1) {
  const base = does(kit.gadget) === 'medic' ? (REGEN_MEDIC_TIER[clampTier(gadgetTier)] || REGEN_MEDIC) : REGEN;
  const r = (gearStats(kit.armor, armorTier) || {}).regrow;
  const b = BUILDS[buildId];
  const delay = b && b.regenDelay ? Math.max(0.6, base.delay + b.regenDelay) : base.delay;
  return r ? { delay, rate: base.rate, arStagger: r.stagger ?? base.arStagger, arRate: r.rate ?? base.arRate } : { delay, rate: base.rate, arStagger: base.arStagger, arRate: base.arRate };
}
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
const ARCHIVE = [   // each set: two human relics and their Visitor twins, listed in pairs (LORE.md)
  { name: 'HOME', reward: 'scout', relics: ['A FAMILY PHOTO', 'A FAMILY CORD', 'A MUSIC BOX', 'A KNOTTED SONG'] },
  { name: 'SIGNALS', reward: 'mechanic', relics: ['A POCKET RADIO', 'A VISITOR LETTER', 'A PAPER CRANE', 'A THREAD CRANE'] },
  { name: 'THE SEA', reward: 'brawler', relics: ['A GLASS FEATHER', 'A HULL TILE', 'A MESSAGE BOTTLE', 'A MESSAGE FLOAT'] },
  { name: 'THE NIGHT', reward: 'assault', relics: ['A DOG TAG', 'A WOVEN NAME', 'A BENT MEDAL', 'A WATCH LOG'] },
  { name: 'THE CITY', reward: 'demolisher', relics: ['A BUS PASS', 'A SHUTTLE LIST', 'A DOOR KEY', 'A DECK THREE KEY'] },
  { name: 'THE ROAD', reward: 'trickshot', relics: ['A ROAD ATLAS', 'A VOYAGE MAP', 'A FIELD NOTE', 'A LANDING LAMP'] },
  { name: 'THE WAR', reward: 'quick', relics: ['A CEASEFIRE FLAG', 'A WHITE RAG', 'A HEADSET', 'A COLD STAR-LAMP'] },
  { name: 'THE SKY', reward: 'pockets', relics: ['A RED KITE', 'A SIGNAL MIRROR', 'A WEATHER VANE', 'A SEED CASE'] },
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
    const bumpRegrow = (rg, add) => !rg ? rg : (typeof rg === 'object' ? { ...rg, rate: (rg.rate || 9) + add } : rg + add);
    if (t === 2) out = { ...out, ar: g.ar + 15, regrow: bumpRegrow(g.regrow, 2) };
    else out = { ...out, ar: g.ar + 30, move: +((g.move || 0) + 0.05).toFixed(3), flinchResist: 0.2, regrow: bumpRegrow(g.regrow, 4) };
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
const MAX_RIG_MODS = 3;
const RIG_MODS = {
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
const RIG_MOD_IDS = Object.keys(RIG_MODS);
const STARTER_RIG_MODS = RIG_MOD_IDS.filter(k => !RIG_MODS[k].unlock);
function validRigMods(list, benchLvl = 0) {
  if (!Array.isArray(list)) return [];
  const cap = energyOf(benchLvl), out = []; let used = 0;
  for (const id of list) {
    if (!RIG_MODS[id] || out.includes(id)) continue;
    if (out.length >= MAX_RIG_MODS || used + RIG_MODS[id].cost > cap) continue;
    out.push(id); used += RIG_MODS[id].cost;
  }
  return out;
}
function rigModEffects(mods) {
  const e = { reload: 1, flinch: 1, salvage: 1, move: 0, siphon: 0, ar: 0, mag: 1, sealDmg: 1, shred: 0, bag: 0, search: 1, surge: false };
  if (!Array.isArray(mods)) return e;
  for (const id of mods) {
    const m = RIG_MODS[id]; if (!m) continue;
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
// dash: a short burst of speed in your move direction (or facing direction when still), counted in whole steps
// so phone prediction and the server stay in lockstep
const DASH = { steps: 5, cd: 90, speed: 540 };   // ~0.17 s (~90 units), 3 s cooldown
const dashDir = (dx, dy, face) => {
  const l = Math.hypot(dx, dy);
  return l > 0.01 ? { x: dx / l, y: dy / l } : { x: Math.cos(face || 0), y: Math.sin(face || 0) };
};
const speedOf = (kit, stim, recoil, extra = null) => {
  const tiers = extra && extra.tiers, b = extra && BUILDS[extra.build], me = extra && extra.rigMods ? rigModEffects(extra.rigMods) : null;
  const W = weaponStats(gearStats(kit.weapon, tiers && tiers.weapon) || kit.weapon, kit.mods);
  const move = ((W || {}).move || 0) + ((gearStats(kit.armor, tiers && tiers.armor) || {}).move || 0) + ((GEAR[kit.gadget] || {}).move || 0)
    + (b && b.move ? b.move : 0) + (me ? me.move : 0);
  let kick = (W || {}).kick || 1;
  if (b && b.kickBonus) kick = Math.min(1, kick + (1 - kick) * b.kickBonus);
  return SPEED * (1 + move) * (stim ? 1.5 : 1) * (recoil ? kick : 1);
};

// a small seeded PRNG (mulberry32), shared by the server, client, and balance tool
const seeded = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// collision groups: what a query or a collider is, and what it touches
// a fence (k 'f', chain-link) stops a drone but not a shot or a look: it's in its own group, which only movement checks
const WALL = 1, DRONE = 2, FENCE = 4;
const groups = (member, filter) => (member << 16) | filter;
const WALLS_ONLY = groups(0xffff, WALL), WALLS_AND_DRONES = groups(0xffff, WALL | DRONE), SOLID = groups(0xffff, WALL | FENCE);
const seeThrough = w => w.k === 'f';   // shots and sight pass it

const RAPIER = null;
const initPhysics = () => Promise.resolve();

const GRID_CELL = 128, SKIN = 0.5, DRONE_SOLID_R = RAIDER_R + SKIN, SHOT_R = 2;

// a world holding the walls in a uniform 2D spatial grid (and, on the server, every drone)
function makeWorld(walls) {
  const ws = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i], x0 = w.x, y0 = w.y, x1 = w.x + w.w, y1 = w.y + w.h;
    ws.push({ x0, y0, x1, y1, solid: !seeThrough(w), stamp: 0 });
    if (x0 < minX) minX = x0;
    if (y0 < minY) minY = y0;
    if (x1 > maxX) maxX = x1;
    if (y1 > maxY) maxY = y1;
  }
  let minCx = 0, minCy = 0, cols = 0, rows = 0, cells = null;
  if (ws.length) {
    minCx = Math.floor(minX / GRID_CELL);
    minCy = Math.floor(minY / GRID_CELL);
    cols = Math.floor(maxX / GRID_CELL) - minCx + 1;
    rows = Math.floor(maxY / GRID_CELL) - minCy + 1;
    cells = new Array(cols * rows);
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      const cx0 = Math.floor(w.x0 / GRID_CELL) - minCx, cx1 = Math.floor(w.x1 / GRID_CELL) - minCx;
      const cy0 = Math.floor(w.y0 / GRID_CELL) - minCy, cy1 = Math.floor(w.y1 / GRID_CELL) - minCy;
      for (let cy = cy0; cy <= cy1; cy++) {
        const rowOff = cy * cols;
        for (let cx = cx0; cx <= cx1; cx++) {
          const idx = rowOff + cx;
          let bucket = cells[idx];
          if (!bucket) cells[idx] = bucket = [];
          bucket.push(w);
        }
      }
    }
  }
  return {
    walls: ws, cells, minCx, minCy, cols, rows, stamp: 0,
    drones: [], nextHandle: 0, owner: new Map(),
    world: { free() {} },
  };
}
function addDrone(phys, x, y, who) {
  const col = {
    handle: ++phys.nextHandle, x, y, r: RAIDER_R, who: who || null,
    setTranslation(p) { this.x = p.x; this.y = p.y; },
  };
  phys.drones.push(col);
  if (who) phys.owner.set(col.handle, who);
  return col;
}
function removeDrone(phys, col) {
  phys.owner.delete(col.handle);
  const idx = phys.drones.indexOf(col);
  if (idx >= 0) phys.drones.splice(idx, 1);
}

// resolve a circle of radius DRONE_SOLID_R against walls in the spatial grid (slides along walls & corners)
function resolveWalls(phys, x, y) {
  const cols = phys.cols, rows = phys.rows;
  if (!cols) return { x, y };
  const cells = phys.cells, minCx = phys.minCx, minCy = phys.minCy, R = DRONE_SOLID_R, R2 = R * R;
  for (let iter = 0; iter < 2; iter++) {
    const cx0 = Math.max(0, Math.floor((x - R) / GRID_CELL) - minCx);
    const cx1 = Math.min(cols - 1, Math.floor((x + R) / GRID_CELL) - minCx);
    const cy0 = Math.max(0, Math.floor((y - R) / GRID_CELL) - minCy);
    const cy1 = Math.min(rows - 1, Math.floor((y + R) / GRID_CELL) - minCy);
    if (cx0 > cx1 || cy0 > cy1) break;
    const stamp = ++phys.stamp;
    let moved = false;
    for (let cy = cy0; cy <= cy1; cy++) {
      const rowOff = cy * cols;
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = cells[rowOff + cx];
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const w = bucket[k];
          if (w.stamp === stamp) continue;
          w.stamp = stamp;
          const px = x < w.x0 ? w.x0 : (x > w.x1 ? w.x1 : x);
          const py = y < w.y0 ? w.y0 : (y > w.y1 ? w.y1 : y);
          const vx = x - px, vy = y - py, d2 = vx * vx + vy * vy;
          if (d2 >= R2) continue;
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2), push = R - d;
            x += (vx / d) * push; y += (vy / d) * push;
          } else {
            // center inside wall: push out along nearest edge
            const dl = x - w.x0, dr = w.x1 - x, dt = y - w.y0, db = w.y1 - y;
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) x = w.x0 - R;
            else if (m === dr) x = w.x1 + R;
            else if (m === dt) y = w.y0 - R;
            else y = w.y1 + R;
          }
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return { x, y };
}

// one step of movement: the stick (dx, dy, length up to 1) at this speed, sliding along walls,
// kept inside the map. The phone and the server both run exactly this.
function moveDrone(phys, col, x, y, dx, dy, speed, dt, half) {
  const l = Math.hypot(dx, dy);
  if (l > 1) { dx /= l; dy /= l; }
  const mx = dx * speed * dt, my = dy * speed * dt;
  const dist = Math.hypot(mx, my);
  if (dist > 0) {
    const steps = dist > 8 ? Math.ceil(dist / 8) : 1;
    const sx = mx / steps, sy = my / steps;
    for (let s = 0; s < steps; s++) {
      const r = resolveWalls(phys, x + sx, y + sy);
      x = r.x; y = r.y;
    }
  }
  const lim = half - RAIDER_R;
  x = Math.max(-lim, Math.min(lim, x)); y = Math.max(-lim, Math.min(lim, y));
  if (col) { col.x = x; col.y = y; }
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

// slab test: does segment (ax, ay) -> (ax + dx, ay + dy) intersect AABB [x0, y0, x1, y1]?
function segHitsRect(ax, ay, dx, dy, x0, y0, x1, y1) {
  let tmin = 0, tmax = 1;
  if (dx === 0) { if (ax < x0 || ax > x1) return false; }
  else {
    const inv = 1 / dx;
    let t1 = (x0 - ax) * inv, t2 = (x1 - ax) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  if (dy === 0) { if (ay < y0 || ay > y1) return false; }
  else {
    const inv = 1 / dy;
    let t1 = (y0 - ay) * inv, t2 = (y1 - ay) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  return true;
}

// 2D DDA grid traversal for fast boolean line-of-sight checks
function rayBlocked(phys, ax, ay, bx, by, solidOnly) {
  const cols = phys.cols, rows = phys.rows;
  if (!cols) return false;
  const dx = bx - ax, dy = by - ay;
  if (dx * dx + dy * dy < 1e-12) return false;
  const cells = phys.cells, minCx = phys.minCx, minCy = phys.minCy;
  const stamp = ++phys.stamp;
  let cx = Math.floor(ax / GRID_CELL) - minCx, cy = Math.floor(ay / GRID_CELL) - minCy;
  const endCx = Math.floor(bx / GRID_CELL) - minCx, endCy = Math.floor(by / GRID_CELL) - minCy;
  const stepX = dx > 0 ? 1 : (dx < 0 ? -1 : 0);
  const stepY = dy > 0 ? 1 : (dy < 0 ? -1 : 0);
  const tDeltaX = stepX ? Math.abs(GRID_CELL / dx) : Infinity;
  const tDeltaY = stepY ? Math.abs(GRID_CELL / dy) : Infinity;
  let tMaxX = stepX > 0 ? (((cx + minCx + 1) * GRID_CELL - ax) / dx) : (stepX < 0 ? (((cx + minCx) * GRID_CELL - ax) / dx) : Infinity);
  let tMaxY = stepY > 0 ? (((cy + minCy + 1) * GRID_CELL - ay) / dy) : (stepY < 0 ? (((cy + minCy) * GRID_CELL - ay) / dy) : Infinity);
  const maxSteps = Math.abs(endCx - cx) + Math.abs(endCy - cy) + 2;
  for (let s = 0; s < maxSteps; s++) {
    if (cx >= 0 && cx < cols && cy >= 0 && cy < rows) {
      const bucket = cells[cy * cols + cx];
      if (bucket) {
        for (let k = 0; k < bucket.length; k++) {
          const w = bucket[k];
          if (w.stamp === stamp || (solidOnly && !w.solid)) continue;
          w.stamp = stamp;
          if (segHitsRect(ax, ay, dx, dy, w.x0, w.y0, w.x1, w.y1)) return true;
        }
      }
    }
    if (cx === endCx && cy === endCy) break;
    if (tMaxX < tMaxY) { tMaxX += tDeltaX; cx += stepX; }
    else { tMaxY += tDeltaY; cy += stepY; }
  }
  return false;
}

// can you see from a to b, or is a wall in the way?
function lineBlocked(phys, a, b) { return rayBlocked(phys, a.x, a.y, b.x, b.y, true); }
// can a drone walk straight from a to b? Like lineBlocked, but a fence blocks it too (it stops a drone, not a look)
function walkBlocked(phys, a, b) { return rayBlocked(phys, a.x, a.y, b.x, b.y, false); }

// segment-vs-AABB hit time t in [0, 1] and outward normal (written into out)
function segRectHit(ax, ay, dx, dy, x0, y0, x1, y1, out) {
  let tmin = 0, tmax = 1, nx = 0, ny = 0;
  if (dx === 0) { if (ax < x0 || ax > x1) return false; }
  else {
    const inv = 1 / dx;
    let t1 = (x0 - ax) * inv, t2 = (x1 - ax) * inv, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tmin) { tmin = t1; nx = s; ny = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  if (dy === 0) { if (ay < y0 || ay > y1) return false; }
  else {
    const inv = 1 / dy;
    let t1 = (y0 - ay) * inv, t2 = (y1 - ay) * inv, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  out.t = tmin; out.nx = nx; out.ny = ny;
  return true;
}
const _hit = { t: 0, nx: 0, ny: 0 };

// a shot travelling (vx, vy) for dt: the first wall or drone it touches (with outward surface normal), or null
function castShot(phys, x, y, vx, vy, dt, shooter) {
  const dx = vx * dt, dy = vy * dt;
  let bestT = 2, bestDrone = null, bestNx = 0, bestNy = 0;
  // 1. Solid walls (expanded by SHOT_R for swept ball of radius 2)
  const cols = phys.cols, rows = phys.rows;
  if (cols) {
    const minX = (dx < 0 ? x + dx : x) - SHOT_R, maxX = (dx > 0 ? x + dx : x) + SHOT_R;
    const minY = (dy < 0 ? y + dy : y) - SHOT_R, maxY = (dy > 0 ? y + dy : y) + SHOT_R;
    const cx0 = Math.max(0, Math.floor(minX / GRID_CELL) - phys.minCx);
    const cx1 = Math.min(cols - 1, Math.floor(maxX / GRID_CELL) - phys.minCx);
    const cy0 = Math.max(0, Math.floor(minY / GRID_CELL) - phys.minCy);
    const cy1 = Math.min(rows - 1, Math.floor(maxY / GRID_CELL) - phys.minCy);
    if (cx0 <= cx1 && cy0 <= cy1) {
      const cells = phys.cells, stamp = ++phys.stamp;
      for (let cy = cy0; cy <= cy1; cy++) {
        const rowOff = cy * cols;
        for (let cx = cx0; cx <= cx1; cx++) {
          const bucket = cells[rowOff + cx];
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const w = bucket[k];
            if (w.stamp === stamp || !w.solid) continue;
            w.stamp = stamp;
            if (segRectHit(x, y, dx, dy, w.x0 - SHOT_R, w.y0 - SHOT_R, w.x1 + SHOT_R, w.y1 + SHOT_R, _hit) && _hit.t < bestT) {
              bestT = _hit.t; bestNx = _hit.nx; bestNy = _hit.ny;
            }
          }
        }
      }
    }
  }
  // 2. Drones (swept ball SHOT_R vs ball RAIDER_R -> ray vs circle of radius RAIDER_R + SHOT_R)
  const drones = phys.drones, a = dx * dx + dy * dy;
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (d === shooter) continue;
    const R = d.r + SHOT_R, fx = x - d.x, fy = y - d.y, c = fx * fx + fy * fy - R * R;
    let t = -1;
    if (c <= 0) {
      t = 0;
    } else if (a > 1e-12) {
      const b = fx * dx + fy * dy;
      if (b < 0) {
        const disc = b * b - a * c;
        if (disc >= 0) t = (-b - Math.sqrt(disc)) / a;
      }
    }
    if (t >= 0 && t < bestT && t <= 1) {
      bestT = t; bestDrone = d.who;
      const hx = x + dx * t - d.x, hy = y + dy * t - d.y, hl = Math.hypot(hx, hy) || 1;
      bestNx = hx / hl; bestNy = hy / hl;
    }
  }
  if (bestT > 1) return null;
  return { t: bestT * dt, drone: bestDrone, nx: bestNx, ny: bestNy };
}
// a ray along (vx, vy) for dt against solid walls (ignoring chain-link fences): hit time and outward surface normal, or null
function castWallRay(phys, x, y, vx, vy, dt) {
  const cols = phys.cols, rows = phys.rows;
  if (!cols) return null;
  const dx = vx * dt, dy = vy * dt;
  if (dx * dx + dy * dy < 1e-12) return null;
  const minX = dx < 0 ? x + dx : x, maxX = dx > 0 ? x + dx : x;
  const minY = dy < 0 ? y + dy : y, maxY = dy > 0 ? y + dy : y;
  const cx0 = Math.max(0, Math.floor(minX / GRID_CELL) - phys.minCx);
  const cx1 = Math.min(cols - 1, Math.floor(maxX / GRID_CELL) - phys.minCx);
  const cy0 = Math.max(0, Math.floor(minY / GRID_CELL) - phys.minCy);
  const cy1 = Math.min(rows - 1, Math.floor(maxY / GRID_CELL) - phys.minCy);
  if (cx0 > cx1 || cy0 > cy1) return null;
  const cells = phys.cells, stamp = ++phys.stamp;
  let bestT = 2, bestNx = 0, bestNy = 0;
  for (let cy = cy0; cy <= cy1; cy++) {
    const rowOff = cy * cols;
    for (let cx = cx0; cx <= cx1; cx++) {
      const bucket = cells[rowOff + cx];
      if (!bucket) continue;
      for (let k = 0; k < bucket.length; k++) {
        const w = bucket[k];
        if (w.stamp === stamp || !w.solid) continue;
        w.stamp = stamp;
        if (segRectHit(x, y, dx, dy, w.x0, w.y0, w.x1, w.y1, _hit) && _hit.t < bestT) {
          bestT = _hit.t; bestNx = _hit.nx; bestNy = _hit.ny;
        }
      }
    }
  }
  return bestT <= 1 ? { t: bestT * dt, nx: bestNx, ny: bestNy } : null;
}
// closest point on any solid wall collider, or null
function projectWall(phys, x, y, filter = WALLS_ONLY) {
  if (!phys || !phys.walls.length) return null;
  const solidOnly = filter === WALLS_ONLY, ws = phys.walls;
  let bestD2 = Infinity, bestX = 0, bestY = 0, bestInside = false;
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    if (solidOnly && !w.solid) continue;
    const inside = x >= w.x0 && x <= w.x1 && y >= w.y0 && y <= w.y1;
    let px, py, d2;
    if (inside) {
      const dl = x - w.x0, dr = w.x1 - x, dt = y - w.y0, db = w.y1 - y;
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) { px = w.x0; py = y; }
      else if (m === dr) { px = w.x1; py = y; }
      else if (m === dt) { px = x; py = w.y0; }
      else { px = x; py = w.y1; }
      d2 = 0;
    } else {
      px = x < w.x0 ? w.x0 : (x > w.x1 ? w.x1 : x);
      py = y < w.y0 ? w.y0 : (y > w.y1 ? w.y1 : y);
      const vx = x - px, vy = y - py;
      d2 = vx * vx + vy * vy;
    }
    if (d2 < bestD2) { bestD2 = d2; bestX = px; bestY = py; bestInside = inside; if (d2 === 0) break; }
  }
  return bestD2 < Infinity ? { x: bestX, y: bestY, inside: bestInside } : null;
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
// has flown past its range hits for less (down to its archetype's floor: FALLOFF). Any gun can reach; few hit from there
const REACH = 400, FAR = { spread: 0.22, dmg: 0.5 };   // (dmg: the falloff floor of a gun with none of its own)
const past = (W, d) => Math.max(0, Math.min(1, (d - W.range) / Math.max(1, REACH - W.range)));   // 0 in range, 1 at REACH
// damage falloff: down to the gun's floor `fall` units past its range (FALLOFF), eased so the drop comes late
const farDmg = (W, d) => { const k = Math.max(0, Math.min(1, (d - W.range) / Math.max(1, W.fall || REACH - W.range))), fl = W.floor ?? 1 - FAR.dmg; return 1 - (1 - fl) * k * k * (3 - 2 * k); };
const farSpread = (W, d) => FAR.spread * past(W, d);
const ASSIST = { width: 85, cone: 0.9, sticky: { width: 110, cone: 1.1 }, tap: { width: 140, cone: 0.9 } };
// precision lock (Destiny-style sweet spot): actively tracking dead-center within your gun's range tightens spread and crits
const PRECISION = { width: 22, cone: 0.24, spread: 0.6 };
// hit event flags (bitmask on 'h' event index 6): crit, broke armor, hit health (no armor left), downed it
const HIT = { CRIT: 1, BREAK: 2, HEALTH: 4, KILL: 8 };
const angleOff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
function isCritLock(me, a, W, target) {
  if (!target || !W) return false;
  const d = Math.hypot(target.x - me.x, target.y - me.y);
  if (d > W.range + RAIDER_R || d < 1) return false;
  const off = angleOff(Math.atan2(target.y - me.y, target.x - me.x), a);
  const side = d * Math.sin(Math.min(off, Math.PI / 2));
  return off <= PRECISION.cone && side <= PRECISION.width;
}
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

// positions are updated in place by moveDrone / setTranslation, so queries are always in sync
function syncQueries() {}

module.exports = { seeded, CRIT, PRECISION, HIT, isCritLock, FALLOFF, REGEN, REGEN_MEDIC, regenOf, TIERS, RELOAD_IDLE, FLINCH, REACH, FAR, farSpread, farDmg, BAG, STACK, bagCap, bagUsed, bagRoom, MATERIALS, CRATE_MATS, MAT_IDS, matPay, matRep, SALVAGE_NAMES, WARDEN_NAMES, BUYERS, STANDING_RANKS, STANDING_REP, standingRank, buildCost, fencePrice, BOSS_GEAR, TRAITS, MOD_SLOTS, MODS, MOD_IDS, cleanMods, modKey, weaponStats, traitsOf, does, STARTERS, SIDEARMS, buildFor, ASSIST, seeThrough, VIEW, TICK, STEP, PAD_R, EXTRACT, KILL_BOUNTY, BOUNTIES, OFFER, bountiesOn, bountyFor, bountyById, BOUNTY_IDS, BUILDS, RELICS, ARCHIVE, PERKS, DUPE_PAY, WANTED_PAY, PLATING, platingAr, setsDone, rewardsOf, wantedOn, RECOIL, DASH, dashDir, AIM_HOLD, faceOf, assistTarget, RAPIER, SPEED, RAIDER_R, SLOTS, GEAR, GEAR_TIERS, clampTier, gearStats, stimOf, sensorMult, STASH_MAX, STARTER_BLUEPRINTS, craftCost, upgradeCost, dismantleOf, ENERGY_LEVELS, energyOf, MAX_RIG_MODS, RIG_MODS, RIG_MOD_IDS, STARTER_RIG_MODS, validRigMods, rigModEffects, speedOf, initPhysics, makeWorld, addDrone, removeDrone, moveDrone, pushApart, lineBlocked, walkBlocked, castShot, castWallRay, projectWall, syncQueries };
