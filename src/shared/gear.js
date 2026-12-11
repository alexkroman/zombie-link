// Gear catalog, traits, weapon attachments (mods), builds, tiers, rig combat mods, materials, and bounties.
import { BOUNTIES, BUYERS, CONTRACTS, CARGO } from './lore.js';
import {
  ARCHIVE,
  CRIT,
  CRIT_AT,
  FAR,
  ENERGY_LEVELS,
  MAX_RIG_MODS,
  OFFER,
  PLATING,
  REACH,
  SPEED,
  TIERS,
  energyOf,
  standingRank,
  SLOTS,
} from './constants.js';

export { BOUNTIES, BUYERS, CONTRACTS, CARGO };

// gear: three slots, and every piece is a trade-off (balanced with npm run balance: each gun's and each armor's
// average place within about 4-5 of 8, the rail slow so it can still down a rig in two)
export const GEAR = {
  pistol:  { slot: 'weapon', name: 'ARM PISTOL', desc: 'RELIABLE SIDEARM', color: '#c8c0b0', range: 245, dmg: 9, rate: 2.33, spread: 0.05, speed: 1800, kick: 0.85, score: 1, fence: 0 },
  rifle:   { slot: 'weapon', name: 'PULSE RIFLE', desc: 'RAPID FIRE, MID RANGE', color: '#8ce36a', range: 300, dmg: 6.25, rate: 5, spread: 0.05, speed: 1800, kick: 0.8, score: 3, fence: 65 },
  scatter: { slot: 'weapon', name: 'SCATTER CANNON', desc: 'DEVASTATING UP CLOSE', color: '#ff9f1c', range: 190, dmg: 8.5, rate: 1.3, spread: 0.16, speed: 820, pellets: 6, hold: 0.45, kick: 0.7, score: 3, fence: 65 },
  // guns with a trick of their own: bounce (off walls, this many times), blast (a radius that hurts everyone in it
  // who isn't behind a wall, the shooter spared), pierce (on through the first rig it hits)
  smg:     { slot: 'weapon', name: 'RIVET SMG', desc: 'SPRAYS FAST, LOOSE AIM', color: '#e8d05a', range: 215, dmg: 5.25, rate: 10, spread: 0.09, speed: 850, kick: 0.9, hold: 0.55, score: 3, fence: 55 },
  bouncer: { slot: 'weapon', name: 'RICOCHET GUN', desc: 'SHOTS BOUNCE OFF WALLS', color: '#5ad8a0', range: 360, dmg: 13, rate: 3, spread: 0.04, speed: 820, bounce: 2, kick: 0.85, hold: 0.6, score: 3, fence: 60 },
  frag:    { slot: 'weapon', name: 'FRAG TUBE', desc: 'HEAVY SHELLS THAT BLAST AN AREA', color: '#ff5a3a', range: 320, dmg: 22.25, rate: 1.25, spread: 0.03, speed: 720, blast: 88, kick: 0.65, move: -0.05, hold: 0.75, score: 3, fence: 70 },
  nailer:  { slot: 'weapon', name: 'NAIL DRIVER', desc: 'PUNCHES THROUGH RIGS', color: '#b0b8c8', range: 340, dmg: 17, rate: 1.72, spread: 0.02, speed: 1100, pierce: true, kick: 0.75, hold: 0.7, score: 3, fence: 65 },
  rail:    { slot: 'weapon', name: 'RAIL LANCE', desc: 'LONG RANGE, HITS HARD, HEAVY', color: '#d08cff', range: 360, dmg: 21, rate: 1, spread: 0.01, speed: 2200, move: -0.1, kick: 0.6, hold: 0.85, score: 3, fence: 75 },
  vest:    { slot: 'armor', name: 'SCRAP PLATING', desc: '+73 ARMOR', color: '#b8b0a0', ar: 73, score: 3, fence: 50 },
  plate:   { slot: 'armor', name: 'BULWARK PLATING', desc: '+93 ARMOR, -25% FLINCH, SLOWER', color: '#4da6ff', ar: 93, move: -0.15, flinchResist: 0.25, score: 3, fence: 60 },
  rig:     { slot: 'armor', name: 'LIGHT FRAME', desc: '+47 ARMOR, MUCH FASTER', color: '#3ddbd9', ar: 47, move: 0.2, score: 3, fence: 55 },
  medic:   { slot: 'gadget', name: 'REPAIR NANITES', desc: 'HEALTH COMES BACK SOONER AND FASTER', color: '#ff5c5c', score: 2, fence: 60 },
  stim:    { slot: 'gadget', name: 'OVERCLOCK', desc: 'SPEED BURST WHEN HIT', color: '#ffd23f', score: 2, fence: 55 },
  scanner: { slot: 'gadget', name: 'SENSOR SUITE', desc: 'SHOWS RIGS NEARBY', color: '#7fe0ff', score: 1, fence: 45 },

  // Visitor make (see LORE.md): the Ember was a colony ship and carried no weapons, so its rigs fight with what it
  // did carry, rebuilt in haste: hull-repair and cutting tools, seed stock and the planters for it.
  thorn:   { slot: 'weapon', make: 'visitor', like: 'pistol', name: 'THORN SPITTER', desc: 'SIDEARM, HEALS A LITTLE ON A HIT', color: '#a8d08a', range: 245, dmg: 8.9, rate: 2.33, spread: 0.05, speed: 1800, drain: 0.15, kick: 0.85, score: 1, fence: 0 },
  chorus:  { slot: 'weapon', make: 'visitor', like: 'rifle', name: 'HULL STITCHER', desc: 'RAPID RIVETS THAT TEAR ARMOR', color: '#7ff0c8', range: 300, dmg: 6, rate: 5, spread: 0.05, speed: 1800, shred: 1.75, kick: 0.8, score: 3, fence: 65 },
  bloom:   { slot: 'weapon', make: 'visitor', like: 'scatter', name: 'SEED BLOOM', desc: 'CLOSE BURST, SEEDS SKIP OFF WALLS', color: '#ffb86a', range: 190, dmg: 8.5, rate: 1.3, spread: 0.16, speed: 820, pellets: 6, bounce: 1, hold: 0.45, kick: 0.7, score: 3, fence: 65 },
  swarm:   { slot: 'weapon', make: 'visitor', like: 'smg', name: 'NEEDLE SWARM', desc: 'SPRAYS NEEDLES THROUGH RIGS', color: '#f0e08a', range: 215, dmg: 5.45, rate: 10, spread: 0.1, speed: 850, pierce: true, kick: 0.9, hold: 0.55, score: 3, fence: 55 },
  echo:    { slot: 'weapon', make: 'visitor', like: 'bouncer', name: 'GRAFT SLING', desc: 'BOUNCES ONCE, HEALS ON A HIT', color: '#8ad8ff', range: 360, dmg: 12.7, rate: 3, spread: 0.04, speed: 820, bounce: 1, drain: 0.2, kick: 0.85, hold: 0.6, score: 3, fence: 60 },
  pod:     { slot: 'weapon', make: 'visitor', like: 'frag', name: 'SEED POD', desc: 'HEAVY POD, WIDE BLAST', color: '#ff8a6a', range: 320, dmg: 22.1, rate: 1.25, spread: 0.03, speed: 720, blast: 100, kick: 0.65, move: -0.05, hold: 0.75, score: 3, fence: 70 },
  spear:   { slot: 'weapon', make: 'visitor', like: 'nailer', name: 'LIGHT SPEAR', desc: 'FAST BOLT THAT TEARS ARMOR', color: '#e0c8ff', range: 340, dmg: 17, rate: 1.72, spread: 0.02, speed: 1100, shred: 2, kick: 0.75, hold: 0.7, score: 3, fence: 65 },
  greeting:{ slot: 'weapon', make: 'visitor', like: 'rail', name: 'HULL CUTTER', desc: 'LONG RANGE, HITS HARD, HEALS YOU', color: '#ffe0f0', range: 360, dmg: 21, rate: 1, spread: 0.01, speed: 2200, drain: 0.12, move: -0.1, kick: 0.6, hold: 0.85, score: 3, fence: 75 },
  husk:    { slot: 'armor', make: 'visitor', like: 'vest', name: 'SEED HUSK', desc: '+67 ARMOR, REGROWS SOONER AND FASTER', color: '#c8b88a', ar: 67, regrow: { stagger: 1, rate: 24 }, score: 3, fence: 50 },
  carapace:{ slot: 'armor', make: 'visitor', like: 'plate', name: 'REEF CARAPACE', desc: '+88 ARMOR, SLOWER, SHRUGS OFF BLASTS', color: '#ff8ab8', ar: 88, move: -0.15, blastproof: 0.35, score: 3, fence: 60 },
  veil:    { slot: 'armor', make: 'visitor', like: 'rig', name: 'DRIFT VEIL', desc: '+44 ARMOR, FASTEST', color: '#b8f0ff', ar: 44, move: 0.25, score: 3, fence: 55 },
  choir:   { slot: 'gadget', make: 'visitor', like: 'medic', does: 'medic', name: 'MENDING MOSS', desc: 'HEALTH COMES BACK SOONER AND FASTER', color: '#ff9ac0', score: 2, fence: 60 },
  surge:   { slot: 'gadget', make: 'visitor', like: 'stim', does: 'stim', name: 'SURGE SAC', desc: 'SPEED BURST WHEN HIT', color: '#ffe08a', score: 2, fence: 55 },
  ear:     { slot: 'gadget', make: 'visitor', like: 'scanner', does: 'ear', name: 'HULL MIC', desc: 'SHOWS RIGS THAT FIRE, FAR OFF', color: '#a0f0ff', score: 1, fence: 45 },

  // Seal make (boss-only drops from a downed Warden: never in crates, prized on the field or fenced for salvage)
  seal_carbine: { slot: 'weapon', make: 'seal', boss: true, name: 'WARDEN REPEATER', desc: 'TWIN SEAL BOLTS THAT TEAR ARMOR', color: '#ffbf3f', range: 330, dmg: 7.0, pellets: 2, rate: 2.1, spread: 0.04, speed: 1400, shred: 1.5, kick: 0.8, hold: 0.65, score: 4, fence: 140 },
  seal_plate:   { slot: 'armor', make: 'seal', boss: true, name: 'WARDEN SHELL', desc: '+100 ARMOR, SHRUGS OFF BLASTS', color: '#ff9f2a', ar: 100, move: -0.08, blastproof: 0.4, score: 4, fence: 130 },
  seal_optic:   { slot: 'gadget', make: 'seal', boss: true, does: 'scanner', scan: 1000, name: 'WARDEN OPTIC', desc: 'WIDE SENSOR SUITE, SHOWS FAR RIGS', color: '#ffd866', score: 3, fence: 120 },
};
for (const g of Object.values(GEAR)) g.make ||= 'human';
export const BOSS_GEAR = Object.keys(GEAR).filter(k => GEAR[k].boss);

// magazines: rounds, then seconds to reload. No button: a gun reloads when it runs dry, or once you stop firing for
// RELOAD_IDLE with a part-used one. A gun you pick up comes loaded. A Visitor gun has its human counterpart's
const MAGS = { pistol: [12, 1.2], rifle: [30, 1.8], scatter: [4, 1.7], smg: [32, 1.6], bouncer: [14, 1.6], frag: [5, 2.0], nailer: [8, 1.6], rail: [3, 2.2], seal_carbine: [16, 1.9] };
// aim assistance (0-100), by archetype, after Destiny's: hand cannons and SMGs forgiving, scouts and pulses in the
// middle, bows, snipers and grenade launchers asking the thumb to be close (see aaWin, aaBend in constants.js)
export const AIM_ASSIST = { pistol: 75, rifle: 60, scatter: 60, smg: 70, bouncer: 55, frag: 25, nailer: 40, rail: 30, seal_carbine: 65 };
// damage falloff past a gun's range, by archetype: [floor, over]
export const FALLOFF = { pistol: [0.5, 30], rifle: [0.5, 100], scatter: [0.25, 40], smg: [0.25, 40], bouncer: [0.5, 40], frag: [1, 1], nailer: [0.65, 60], rail: [0.8, 40], seal_carbine: [0.6, 80] };
// crits: every gun crits its own way, so each asks something different of whoever holds it (a Visitor gun crits as its
// human counterpart does). The numbers behind the rules are CRIT_AT (constants.js); a crit multiplies the hit by mult
export const CRIT_RULES = {
  core:    { name: 'CORE',        desc: 'A SHOT THROUGH THE MIDDLE OF A RIG' },
  sustain: { name: 'SUSTAIN',     desc: `THE ${CRIT_AT.sustain.hits}TH HIT IN A ROW ON ONE TARGET, AND EACH ONE AFTER` },
  close:   { name: 'POINT BLANK', desc: `A HIT FROM WITHIN ${CRIT_AT.close}` },
  flank:   { name: 'BACKSTAB',    desc: 'A HIT FROM BEHIND' },
  bank:    { name: 'BANK SHOT',   desc: 'A HIT AFTER A BOUNCE OFF A WALL' },
  direct:  { name: 'DIRECT HIT',  desc: 'A SHELL THAT STRIKES A RIG ITSELF' },
  pinned:  { name: 'PINNED',      desc: 'A HIT ON A RIG UP AGAINST A WALL' },
  far:     { name: 'LONG SHOT',   desc: `A HIT FROM ${CRIT_AT.far} OR FARTHER` },
  exposed: { name: 'EXPOSED',     desc: 'A HIT ON A TARGET WITH NO ARMOR LEFT' },
};
const CRITS = { pistol: ['core', CRIT.mult], rifle: ['sustain', 1.4], scatter: ['flank', 1.35], smg: ['close', 1.5], bouncer: ['bank', 1.4], frag: ['direct', 1.15], nailer: ['pinned', 1.6], rail: ['far', 1.6], seal_carbine: ['exposed', 1.1] };
for (const [k, g] of Object.entries(GEAR)) if (g.slot === 'weapon') {
  [g.mag, g.reload] = MAGS[k] || MAGS[g.like];
  [g.floor, g.fall] = FALLOFF[k] || FALLOFF[g.like];
  g.aa ??= AIM_ASSIST[k] ?? AIM_ASSIST[g.like];
  const [on, mult] = CRITS[k] || CRITS[g.like];
  g.crit = { on, mult };
}
// a gun's crit rule, for the loot card and the HUD: { on, mult, name, desc, tag }
export function critRule(keyOrObj) {
  const g = typeof keyOrObj === 'string' ? GEAR[keyOrObj] : keyOrObj;
  if (!g || !g.crit) return null;
  const r = CRIT_RULES[g.crit.on];
  return { ...g.crit, name: r.name, desc: r.desc, tag: `CRIT: ${r.name}` };
}

// visible combat traits: promotes the existing gear twists into a first-class, inspectable trait layer
export const TRAITS = {
  drain:      { id: 'drain',      name: 'DRAIN',      color: '#8ce36a', slot: 'weapon', desc: 'HEALS YOU ON A HIT' },
  shred:      { id: 'shred',      name: 'SHRED',      color: '#7ff0c8', slot: 'weapon', desc: 'TEARS ARMOR FASTER' },
  pierce:     { id: 'pierce',     name: 'PIERCE',     color: '#b8c8ff', slot: 'weapon', desc: 'PUNCHES THROUGH RIGS' },
  bounce:     { id: 'bounce',     name: 'RICOCHET',   color: '#5ad8a0', slot: 'weapon', desc: 'SHOTS SKIP OFF WALLS' },
  blast:      { id: 'blast',      name: 'BLAST',      color: '#ff7a4a', slot: 'weapon', desc: 'BLASTS AN AREA ON HIT' },
  regrow:     { id: 'regrow',     name: 'REGROW',     color: '#c8e08a', slot: 'armor',  desc: 'ARMOR REGROWS FASTER' },
  blastproof: { id: 'blastproof', name: 'BLASTPROOF', color: '#ff9ac0', slot: 'armor',  desc: 'SHRUGS OFF BLAST DAMAGE' },
};

// weapon attachments (mods)
export const MOD_SLOTS = 2;
export const MODS = {
  shred_tip:    { id: 'shred_tip',    name: 'CARBIDE FEED',    make: 'human',   trait: 'shred',  color: '#7ff0c8', cost: 70, score: 1.4, desc: '+SHRED (TEARS ARMOR), -15% MAG',
    shredAdd: 0.7, magMul: 0.85 },
  siphon_tap:   { id: 'siphon_tap',   name: 'SIPHON LINE',     make: 'visitor', trait: 'drain',  color: '#8ce36a', cost: 70, score: 1.4, desc: '+DRAIN (20% HEAL ON HIT), -5% DMG',
    drainAdd: 0.2, dmgMul: 0.95 },
  bank_choke:   { id: 'bank_choke',   name: 'DEFLECTOR CHOKE', make: 'human',   trait: 'bounce', color: '#5ad8a0', cost: 60, score: 1.1, desc: '+1 RICOCHET OFF WALLS, +10% RANGE',
    bounceAdd: 1, rangeMul: 1.1 },
  bore_rail:    { id: 'bore_rail',    name: 'OVERDRIVE RAIL',  make: 'human',   trait: 'pierce', color: '#b8c8ff', cost: 70, score: 1.2, desc: '+1 PIERCE THROUGH RIGS, +15% SPEED, +15% SPREAD',
    pierceAdd: 1, speedMul: 1.15, spreadMul: 1.15 },
  long_barrel:  { id: 'long_barrel',  name: 'LONG BARREL',     make: 'human',   color: '#9ad0ff', cost: 60, score: 1.3, desc: '+22% RANGE, -30% SPREAD, -3% MOVE',
    rangeMul: 1.22, spreadMul: 0.7, moveAdd: -0.03 },
  drum_mag:     { id: 'drum_mag',     name: 'EXTENDED MAG',    make: 'human',   color: '#ffd27a', cost: 55, score: 1.1, desc: '+75% MAG SIZE',
    magMul: 1.75 },
  quick_feed:   { id: 'quick_feed',   name: 'QUICK FEED',      make: 'human',   color: '#f0b86a', cost: 60, score: 1.2, desc: '-35% RELOAD TIME, +6% FIRE RATE',
    reloadMul: 0.65, rateMul: 1.06 },
  hair_trigger: { id: 'hair_trigger', name: 'CYCLER',          make: 'visitor', color: '#ff9f6a', cost: 70, score: 1.3, desc: '+14% FIRE RATE, +30% SPREAD',
    rateMul: 1.14, spreadMul: 1.3 },
  gyro_mount:   { id: 'gyro_mount',   name: 'GYRO MOUNT',      make: 'visitor', color: '#80e8ff', cost: 60, score: 1.2, desc: '-50% SPREAD, +12% RANGE, +6% MOVE, LESS KICK',
    spreadMul: 0.5, rangeMul: 1.12, moveAdd: 0.06, kickKeep: 0.5 },
  heavy_charge: { id: 'heavy_charge', name: 'HOT LOAD',        make: 'human',   color: '#ff6a4a', cost: 75, score: 1.4, desc: '+14% DMG (+15 BLAST), -20% MAG',
    dmgMul: 1.14, blastAdd: 15, magMul: 0.8, kickMul: 0.94 },
};
export const MOD_IDS = Object.keys(MODS);
export function cleanMods(mods) {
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
export const modKey = mods => cleanMods(mods).join(',');
export function weaponStats(weaponKey, mods) {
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
export function traitsOf(keyOrObj, mods) {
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

// combos: two traits on one gun (its own, and what its mods add) work on each other. Ricochet and pierce are things
// that happen to a shot on its way (it banks off a wall, it goes through a rig); shred, drain and blast are what it does
// when it lands. A shot that has banked or gone through lands harder (once for each); the two together feed each other
export const COMBO = { boost: 1.5, blast: 1.2, mend: 0.5 };
export const COMBOS = {
  spall:     { id: 'spall',     name: 'SPALL',     needs: ['bounce', 'shred'],  color: '#7ff0c8', desc: 'A BANKED SHOT TEARS ARMOR 50% FASTER' },
  backwash:  { id: 'backwash',  name: 'BACKWASH',  needs: ['bounce', 'drain'],  color: '#8ce36a', desc: 'A BANKED SHOT HEALS YOU 50% MORE' },
  airburst:  { id: 'airburst',  name: 'AIRBURST',  needs: ['bounce', 'blast'],  color: '#ff7a4a', desc: 'A BANKED SHELL BLASTS 20% WIDER' },
  pinball:   { id: 'pinball',   name: 'PINBALL',   needs: ['bounce', 'pierce'], color: '#b8c8ff', desc: 'A BANK ADDS A PIERCE, A PIERCE ADDS A BANK' },
  breach:    { id: 'breach',    name: 'BREACH',    needs: ['pierce', 'shred'],  color: '#7ff0c8', desc: 'THROUGH ONE RIG, IT TEARS THE NEXT ONE\'S ARMOR 50% FASTER' },
  thread:    { id: 'thread',    name: 'THREAD',    needs: ['pierce', 'drain'],  color: '#8ce36a', desc: 'THROUGH ONE RIG, IT HEALS YOU 50% MORE FROM THE NEXT' },
  transfuse: { id: 'transfuse', name: 'TRANSFUSE', needs: ['shred', 'drain'],   color: '#ffd27a', desc: 'HEALING PAST FULL HEALTH MENDS YOUR ARMOR' },
};
const hasTrait = (w, t) => t === 'shred' ? w.shred > 1 : t === 'pierce' ? (typeof w.pierce === 'number' ? w.pierce > 0 : !!w.pierce) : w[t] > 0;
// the combos a gun has, from its final numbers (a weapon's stats, or a key and its mods)
export function combosOf(keyOrObj, mods) {
  const g = typeof keyOrObj === 'string' ? GEAR[keyOrObj] : keyOrObj;
  if (!g || g.slot !== 'weapon') return [];
  const w = mods ? weaponStats(g, mods) : g;
  return Object.values(COMBOS).filter(c => c.needs.every(t => hasTrait(w, t)));
}
const COMBO_SETS = new WeakMap();
// the same as a set of flags ({ spall: true, ... } or null), kept per weapon object: what the world reads on every shot
export function comboSet(W) {
  if (!W || typeof W !== 'object') return null;
  let s = COMBO_SETS.get(W);
  if (s === undefined) { const cs = combosOf(W); s = cs.length ? Object.fromEntries(cs.map(c => [c.id, true])) : null; COMBO_SETS.set(W, s); }
  return s;
}

// what a gadget does (a Visitor one works like its human counterpart, or its own way)
export const does = key => (GEAR[key] ? GEAR[key].does || key : '');
// each side's sidearm and empty slots: what a rig has with no build. Never loot, never kept, never spilled
export const STARTERS = { human: { weapon: 'pistol', armor: '', gadget: '' }, visitor: { weapon: 'thorn', armor: '', gadget: '' } };
export const SIDEARMS = ['pistol', 'thorn'];
// what of a kit a run keeps (the stash carry): real gear in its own slot, never a sidearm, and the gun mods that are real
export const keepable = kit => {
  const k = {};
  for (const sl of SLOTS) { const v = kit && kit[sl]; if (GEAR[v] && GEAR[v].slot === sl && !SIDEARMS.includes(v)) k[sl] = v; }
  const ms = cleanMods(kit && kit.mods);
  if (ms.length) k.mods = ms;
  return Object.keys(k).length ? k : null;
};

// rare named materials: each takes 1 bag slot and pays salvage (plus a bonus and standing when delivered to the buyer who needs it)
export const MATERIALS = {
  purifier_pump: { id: 'purifier_pump', name: 'PURIFIER PUMP',     value: 75,  buyer: 'human',   bonus: 45, rep: 10, color: '#ffae42', desc: 'HALE PAYS EXTRA' },
  copper_spool:  { id: 'copper_spool',  name: 'HIGH-GRADE COPPER', value: 65,  buyer: 'human',   bonus: 40, rep: 10, color: '#e8904a', desc: 'HALE PAYS EXTRA' },
  air_filter:    { id: 'air_filter',    name: 'HEPA FILTER CORE',  value: 75,  buyer: 'visitor', bonus: 45, rep: 10, color: '#5ad8c8', desc: 'IXIL PAYS EXTRA' },
  catalyst_cell: { id: 'catalyst_cell', name: 'PLATINUM CATALYST', value: 65,  buyer: 'visitor', bonus: 40, rep: 10, color: '#8ad8ff', desc: 'IXIL PAYS EXTRA' },
  warden_core:   { id: 'warden_core',   name: 'WARDEN CORE',       value: 175, buyer: 'both',    bonus: 0,  rep: 20, color: '#ff6a4a', boss: true, desc: 'UNIQUE SEAL CORE' },
};
export const CRATE_MATS = Object.keys(MATERIALS).filter(k => !MATERIALS[k].boss);
export const matPay = (id, side) => { const m = MATERIALS[id]; return m ? m.value + (m.buyer === side ? m.bonus : 0) : 0; };
export const matRep = (id, side) => { const m = MATERIALS[id]; return m && (m.buyer === 'both' || m.buyer === side) ? m.rep : 0; };

// starter builds (Rig Frames)
export const BUILDS = {
  scavenger: { name: 'SCAVENGER', cost: 0, trait: 'SCROUNGER: +50% CRATE SALVAGE', scrounge: 1.5, kit: { weapon: 'pistol', armor: '', gadget: '' } },
  scout:     { name: 'SCOUT', cost: 125, trait: 'STRIDER: +12% SPEED, -15% RELOAD', move: 0.12, reload: 0.85, kit: { weapon: 'smg', armor: '', gadget: '' } },
  mechanic:  { name: 'MECHANIC', cost: 190, trait: 'FIELD TECH: REGEN -0.8S, +15% SEARCH', regenDelay: -0.8, search: 0.85, kit: { weapon: 'pistol', armor: '', gadget: 'medic' } },
  brawler:   { name: 'BRAWLER', cost: 190, trait: 'VANGUARD: KILLS RESTORE 25 HP + 20 AR', killHeal: 25, killAr: 20, kit: { weapon: 'scatter', armor: 'vest', gadget: '' } },
  assault:   { name: 'ASSAULT', cost: 190, trait: 'DEADEYE: -30% FLINCH, +10% RANGE', flinch: 0.7, rangeMult: 1.1, kit: { weapon: 'rifle', armor: '', gadget: '' } },
  demolisher:{ name: 'DEMOLISHER', cost: 190, trait: 'ORDNANCE: +35% BLAST, +25% SHRED', blastMult: 1.35, shredBonus: 0.25, kit: { weapon: 'frag', armor: '', gadget: '' } },
  trickshot: { name: 'TRICKSHOT', cost: 155, trait: 'KINETIC: -35% KICK, +15% SHOT SPEED', kickBonus: 0.35, speedMult: 1.15, kit: { weapon: 'bouncer', armor: '', gadget: 'stim' } },
  // the Visitor fleet's builds: each the twin of a human one (same set unlocks both, same aspect), with Visitor kit
  gleaner:   { side: 'visitor', twin: 'scavenger', name: 'GLEANER', cost: 0, trait: 'SCROUNGER: +50% CRATE SALVAGE', scrounge: 1.5, kit: { weapon: 'thorn', armor: '', gadget: '' } },
  drifter:   { side: 'visitor', twin: 'scout', name: 'DRIFTER', cost: 125, trait: 'STRIDER: +12% SPEED, -15% RELOAD', move: 0.12, reload: 0.85, kit: { weapon: 'swarm', armor: '', gadget: '' } },
  tender:    { side: 'visitor', twin: 'mechanic', name: 'TENDER', cost: 125, trait: 'FIELD TECH: REGEN -0.8S, +15% SEARCH', regenDelay: -0.8, search: 0.85, kit: { weapon: 'thorn', armor: '', gadget: 'choir' } },
  sower:     { side: 'visitor', twin: 'brawler', name: 'SOWER', cost: 155, trait: 'VANGUARD: KILLS RESTORE 25 HP + 20 AR', killHeal: 25, killAr: 20, kit: { weapon: 'bloom', armor: 'husk', gadget: '' } },
  chorister: { side: 'visitor', twin: 'assault', name: 'STITCHER', cost: 125, trait: 'DEADEYE: -30% FLINCH, +10% RANGE', flinch: 0.7, rangeMult: 1.1, kit: { weapon: 'chorus', armor: '', gadget: '' } },
  planter:   { side: 'visitor', twin: 'demolisher', name: 'PLANTER', cost: 155, trait: 'ORDNANCE: +35% BLAST, +25% SHRED', blastMult: 1.35, shredBonus: 0.25, kit: { weapon: 'pod', armor: '', gadget: '' } },
  herald:    { side: 'visitor', twin: 'trickshot', name: 'GRAFTER', cost: 155, trait: 'KINETIC: -35% KICK, +15% SHOT SPEED', kickBonus: 0.35, speedMult: 1.15, kit: { weapon: 'echo', armor: '', gadget: 'surge' } },
};
for (const b of Object.values(BUILDS)) b.side ||= 'human';
for (const [id, b] of Object.entries(BUILDS)) if (b.twin) BUILDS[b.twin].twin = id;
for (const s of ARCHIVE) for (const id of [s.reward, BUILDS[s.reward] && BUILDS[s.reward].twin]) if (BUILDS[id]) BUILDS[id].set = s.name;
export const buildFor = (id, side) => { const b = BUILDS[id]; if (!b) return side === 'visitor' ? 'gleaner' : 'scavenger'; return b.side === side ? id : b.twin; };

export function buildCost(id, pts = 0) {
  const b = BUILDS[id]; if (!b || !b.cost) return 0;
  return Math.round((b.cost * (1 - standingRank(pts).discount)) / 5) * 5;
}
export function fencePrice(key, pts = 0) {
  const g = GEAR[key]; if (!g || !g.fence) return 0;
  return Math.round((g.fence * standingRank(pts).pay) / 5) * 5;
}

// ---------- gear tiers (Mk I / Mk II / Mk III Masterwork), Workshop crafting & Destiny-style Rig Mods ----------
export const GEAR_TIERS = [
  null,
  { tier: 1, name: 'MK I', short: 'I', color: '#c8c0b0' },
  { tier: 2, name: 'MK II', short: 'II', color: '#4da6ff', up: { salvage: 700, cores: 5 } },
  { tier: 3, name: 'MK III', short: 'III', color: '#ffd23f', masterwork: true, up: { salvage: 3600, cores: 22 } },
];
export const clampTier = t => Math.max(1, Math.min(3, Math.floor(+t) || 1));
// what Mk II and Mk III do to gear (Mk III is the masterwork: its perks on top)
export const TIER_FX = {
  2: { weapon: { dmg: 1.1, mag: 1.15, magAdd: 1, reload: 0.9, range: 1.1, spread: 1 },
       armor: { ar: 18, regrow: 3 } },
  3: { weapon: { dmg: 1.2, mag: 1.3, magAdd: 2, reload: 0.8, range: 1.18, spread: 0.85, mwHeal: 15 },
       armor: { ar: 32, regrow: 5, move: 0.05, flinch: 0.15 } },
};
const TIER_CACHE = new Map();
export function gearStats(id, tier = 1) {
  const g = GEAR[id]; if (!g) return null;
  const t = clampTier(tier);
  if (t === 1) return g;
  const key = id + ':' + t;
  if (TIER_CACHE.has(key)) return TIER_CACHE.get(key);
  let out = { ...g, tier: t, masterwork: t === 3 };
  const fx = TIER_FX[t];
  if (g.slot === 'weapon') {
    const w = fx.weapon;
    out = { ...out, dmg: +(g.dmg * w.dmg).toFixed(2), mag: g.mag ? Math.max(g.mag + w.magAdd, Math.ceil(g.mag * w.mag)) : g.mag, reload: g.reload ? +(g.reload * w.reload).toFixed(2) : g.reload, range: Math.min(REACH, Math.round(g.range * w.range)) };
    if (w.spread !== 1) out.spread = +(g.spread * w.spread).toFixed(4);
    if (w.mwHeal) out.mwHeal = w.mwHeal;
  } else if (g.slot === 'armor') {
    const a = fx.armor, bumpRegrow = (rg, add) => !rg ? rg : (typeof rg === 'object' ? { ...rg, rate: (rg.rate || 12) + add } : rg + add);
    out = { ...out, ar: g.ar + a.ar, regrow: bumpRegrow(g.regrow, a.regrow) };
    if (a.move) out.move = +((g.move || 0) + a.move).toFixed(3);
    if (a.flinch) out.flinchResist = Math.min(0.5, (g.flinchResist || 0) + a.flinch);
  }
  TIER_CACHE.set(key, out);
  return out;
}
const STIM_TIER = [null, { dur: 1.25, cd: 14 }, { dur: 2.0, cd: 12 }, { dur: 2.6, cd: 10 }];
export const stimOf = tier => STIM_TIER[clampTier(tier)];
const SENSOR_MULT = [1, 1, 1.25, 1.5];
export const sensorMult = tier => SENSOR_MULT[clampTier(tier)];

// two-stage regen, like Destiny 2's (tuned for 3-minute extraction matches)
export const REGEN = { delay: 3.2, rate: 28, arStagger: 1.5, arRate: 17 };
export const REGEN_MEDIC = { delay: 1.8, rate: 42, arStagger: 1.5, arRate: 17 };
const REGEN_MEDIC_TIER = [REGEN_MEDIC, REGEN_MEDIC, { delay: 1.5, rate: 50, arStagger: 1.35, arRate: 20 }, { delay: 1.2, rate: 58, arStagger: 1.2, arRate: 23 }];
export function regenOf(kit, gadgetTier = 1, buildId = '', armorTier = 1) {
  const base = does(kit.gadget) === 'medic' ? (REGEN_MEDIC_TIER[clampTier(gadgetTier)] || REGEN_MEDIC) : REGEN;
  const r = (gearStats(kit.armor, armorTier) || {}).regrow;
  const b = BUILDS[buildId];
  const delay = b && b.regenDelay ? Math.max(0.6, base.delay + b.regenDelay) : base.delay;
  return r ? { delay, rate: base.rate, arStagger: r.stagger ?? base.arStagger, arRate: r.rate ?? base.arRate } : { delay, rate: base.rate, arStagger: base.arStagger, arRate: base.arRate };
}

for (const b of Object.values(BOUNTIES).flat()) b.tier = Math.max(0, TIERS.findIndex(t => t.pay === b.pay));
export function bountiesOn(n, side) {
  const ls = [...(BOUNTIES[side] || BOUNTIES.human)];
  let h = Math.imul((n >>> 0) + 1, 0x9e3779b1) ^ (side === 'visitor' ? 0x5bd1e995 : 0);
  for (let i = ls.length - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6b43a9b5 | 0; const k = (h >>> 0) % (i + 1); [ls[i], ls[k]] = [ls[k], ls[i]]; }
  return TIERS.map((t, i) => ls.find(b => b.tier === i)).filter(Boolean).slice(0, OFFER);
}
export const bountyFor = (id, side, n) => { const ls = bountiesOn(n, side); return ls.find(b => b.id === id) || ls[0]; };
export const BOUNTY_IDS = Object.values(BOUNTIES).flat().map(b => b.id);
// contracts (LORE.md: Contracts): each step is taken like a bounty (and pays like one of its tier), one step a launch
for (const c of CONTRACTS) c.steps.forEach((s, i) => Object.assign(s, { tier: Math.max(0, TIERS.findIndex(t => t.pay === s.pay)), contract: c.id, step: i, of: c.steps.length, side: c.side, giver: c.giver, cname: c.name }));
export const CONTRACT_STEPS = CONTRACTS.flatMap(c => c.steps);
export const contractStep = id => CONTRACT_STEPS.find(s => s.id === id) || null;
export const contractById = id => CONTRACTS.find(c => c.id === id) || null;
export const forSide = (s, side) => s.side === 'both' || s.side === side;
// a step a person on that side may take: the phone keeps how far along each chain they are (as it keeps the archive)
export const stepFor = (id, side) => { const s = contractStep(id); return s && forSide(s, side) ? s : null; };
// the board's contracts for a side: each one's next step (done: a chain finished; locked: the archive isn't far enough along)
export function contractsOn(side, prog = {}, relics = 0) {
  return CONTRACTS.filter(c => forSide(c, side)).map(c => {
    const done = Math.max(0, Math.floor(+prog[c.id] || 0)), step = c.repeat ? c.steps[done % c.steps.length] : c.steps[done] || null;
    return { c, step, done: !step, locked: relics < (c.from || 0) };
  });
}
export const cargoSlots = cargo => (Array.isArray(cargo) ? cargo.reduce((n, k) => n + ((CARGO[k] && CARGO[k].slots) || 1), 0) : 0);
export const JOB_IDS = [...Object.values(BOUNTIES).flat().map(b => b.id), ...CONTRACT_STEPS.map(s => s.id)];
export const bountyById = id => Object.values(BOUNTIES).flat().find(b => b.id === id) || contractStep(id);

// Mission types (LORE.md: Mission types): every bounty and contract step is one of seven, named by the verb its
// description opens with. A goal says how the server checks it; the type is what the player is asked to do
export const MISSION_TYPES = ['retrieve', 'record', 'hold', 'deliver', 'guard', 'hunt', 'haul'];
export const MISSION_VERB = { retrieve: 'RETRIEVE', record: 'RECORD', hold: 'HOLD', deliver: 'DELIVER', guard: 'GUARD', hunt: 'HUNT', haul: 'HAUL' };
const GOAL_TYPE = { fetch: 'retrieve', scan: 'record', hold: 'hold', leave: 'deliver', escort: 'guard', kills: 'hunt', sentries: 'hunt', warden: 'hunt',
  banked: 'haul', full: 'haul', relics: 'haul', vaults: 'haul', crates: 'haul', fast: 'haul', unhurt: 'haul', clean: 'haul' };
export const typeOf = j => (j && GOAL_TYPE[j.goal]) || 'haul';
// a mission about the Warden: only on offer while it's in the city (for WARDEN_BACK after it goes down, it isn't)
export const needsWarden = j => !!j && (j.goal === 'warden' || j.at === 'warden');
for (const j of [...Object.values(BOUNTIES).flat(), ...CONTRACT_STEPS]) j.type = typeOf(j);
export const MISSIONS = [...Object.values(BOUNTIES).flat(), ...CONTRACT_STEPS];
// AUTO's pick for a launch: the next type after the last one it picked that has something on offer (the types take
// turns), and of that type the one nearest the tier that suits the rig
export function autoPick(offers, lastType = '', tier = 0) {
  if (!offers.length) return null;
  const i0 = MISSION_TYPES.indexOf(lastType) + 1;
  for (let k = 0; k < MISSION_TYPES.length; k++) {
    const ty = MISSION_TYPES[(i0 + k) % MISSION_TYPES.length], pool = offers.filter(o => typeOf(o) === ty);
    if (pool.length) return pool.reduce((a, b) => (Math.abs(b.tier - tier) < Math.abs(a.tier - tier) ? b : a));
  }
  return offers[0];
}

// Workshop crafting & dismantling (Destiny 2 pattern resonance + ARC Raiders stash)
export const STARTER_BLUEPRINTS = ['rifle', 'chorus'];
const EXOTIC_GEAR = new Set(['rail', 'frag', 'nailer', 'bouncer', 'greeting', 'pod', 'spear', 'echo']);
export const patternNeed = id => {
  const g = GEAR[id]; if (!g || SIDEARMS.includes(id)) return 0;
  return (g.boss || EXOTIC_GEAR.has(id)) ? 5 : 3;
};
export const craftCost = id => {
  const g = GEAR[id]; if (!g || SIDEARMS.includes(id)) return null;
  if (g.boss) return { salvage: 1000, cores: 10 };
  if (g.slot === 'weapon') return EXOTIC_GEAR.has(id) ? { salvage: 700, cores: 6 } : { salvage: 450, cores: 3 };
  if (g.slot === 'armor') return { salvage: 400, cores: 3 };
  return { salvage: 350, cores: 2 };
};
export const upgradeCost = tier => { const next = GEAR_TIERS[clampTier(tier) + 1]; return next ? next.up : null; };
export const dismantleOf = (id, tier = 1) => {
  if (!GEAR[id] || SIDEARMS.includes(id)) return { salvage: 0, cores: 0 };
  const t = clampTier(tier);
  return t === 3 ? { salvage: 350, cores: 3 } : t === 2 ? { salvage: 140, cores: 1 } : { salvage: 40, cores: 0 };
};

export const RIG_MODS = {
  loader:      { name: 'FAST LOADER', cost: 2, desc: '-20% RELOAD TIME', reload: 0.8 },
  unflinching: { name: 'UNFLINCHING', cost: 2, desc: '-40% FLINCH WHEN HIT', flinch: 0.6 },
  scav_mod:    { name: 'SALVAGE FINDER', cost: 2, unlock: { salvage: 350, cores: 1 }, desc: '+25% CRATE & SENTRY SALVAGE', salvage: 1.25 },
  sprint_mod:  { name: 'SERVOMOTORS', cost: 2, unlock: { salvage: 400, cores: 2 }, desc: '+7% MOVE SPEED', move: 0.07 },
  siphon:      { name: 'SIPHON', cost: 3, unlock: { salvage: 750, cores: 4 }, desc: 'KILLS HEAL +20 HP & START REGEN', siphon: 20 },
  heavy_plate: { name: 'REINFORCED CHASSIS', cost: 3, unlock: { salvage: 850, cores: 4 }, desc: '+16 MAX ARMOR', ar: 16 },
  bandolier:   { name: 'EXTENDED MAG', cost: 3, unlock: { salvage: 900, cores: 5 }, desc: '+25% MAGAZINE SIZE', mag: 1.25 },
  demolition:  { name: 'SHRAPNEL CORE', cost: 3, unlock: { salvage: 1100, cores: 6 }, desc: '+25% VS SENTRIES & +20% SHRED', sealDmg: 1.25, shred: 0.2 },
  deep_pocket: { name: 'SMUGGLER RIG', cost: 3, unlock: { salvage: 1600, cores: 7 }, desc: '+2 BAG SLOTS & +20% SEARCH SPEED', bag: 2, search: 0.8 },
  surge_mod:   { name: 'ADRENALINE SURGE', cost: 4, unlock: { salvage: 3200, cores: 14 }, desc: 'KILLS GIVE SPEED BURST & +35% MAG', surge: true },
};
export const RIG_MOD_IDS = Object.keys(RIG_MODS);
export const STARTER_RIG_MODS = RIG_MOD_IDS.filter(k => !RIG_MODS[k].unlock);
export function validRigMods(list, benchLvl = 0) {
  if (!Array.isArray(list)) return [];
  const cap = energyOf(benchLvl), out = []; let used = 0;
  for (const id of list) {
    if (!RIG_MODS[id] || out.includes(id)) continue;
    if (out.length >= MAX_RIG_MODS || used + RIG_MODS[id].cost > cap) continue;
    out.push(id); used += RIG_MODS[id].cost;
  }
  return out;
}
export function rigModEffects(mods) {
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

// ---------- one number per piece, and the next thing to buy ----------
// POWER: how much a piece is worth having, as one number: its score, +1.5 for each Mk past Mk I, x100. Bots weigh gear
// by the same number (worth in server/world/helpers.js), so the loot card's verdict and a bot's choice agree. Crate guns
// and armor are tuned to be even with each other (npm run duels), so a found piece is a sidegrade of another found
// piece: a sidearm is the weakest, a Mk up or a Warden piece stronger
export const gearPower = (id, tier = 1) => (GEAR[id] ? Math.round((GEAR[id].score + (clampTier(tier) - 1) * 1.5) * 100) : 0);
export const modPower = id => (MODS[id] ? Math.round(MODS[id].score * 100) : 0);
// the permanent upgrades open to a player, cheapest first: the order tools/economy.js has its average operator buy in
// (each run, the cheapest it can afford whose step before it is bought). items: the locker gear worth a Mk up (the
// launch screen passes what's in the loadout, so it doesn't suggest spending on a spare)
export function upgradeOptions({ plate = 0, bench = 0, owned = [], items = [] } = {}) {
  const out = [];
  const p = PLATING[plate];
  if (p) out.push({ kind: 'plating', salvage: p.cost, cores: 0, ar: p.ar - (plate ? PLATING[plate - 1].ar : 0) });
  const e = ENERGY_LEVELS[bench + 1];
  if (e) out.push({ kind: 'energy', salvage: e.salvage, cores: e.cores, cap: e.cap });
  for (const [id, m] of Object.entries(RIG_MODS)) if (m.unlock && !owned.includes(id)) out.push({ kind: 'rigmod', id, salvage: m.unlock.salvage, cores: m.unlock.cores });
  for (const it of items) {
    const up = it && GEAR[it.id] && upgradeCost(it.tier);
    if (up) out.push({ kind: 'upgrade', uid: it.uid, id: it.id, tier: clampTier(it.tier) + 1, salvage: up.salvage, cores: up.cores });
  }
  return out.sort((a, b) => a.salvage - b.salvage || a.cores - b.cores);
}
// the one to suggest: the cheapest you can afford now, else the cheapest to save for
export function nextUpgrade(opts, stash = 0, cores = 0) {
  const ls = upgradeOptions(opts);
  return ls.find(s => s.salvage <= stash && s.cores <= cores) || ls[0] || null;
}

export const speedOf = (kit, stim, recoil, extra = null) => {
  const tiers = extra && extra.tiers, b = extra && BUILDS[extra.build], me = extra && extra.rigMods ? rigModEffects(extra.rigMods) : null;
  const W = weaponStats(gearStats(kit.weapon, tiers && tiers.weapon) || kit.weapon, kit.mods);
  const move = ((W || {}).move || 0) + ((gearStats(kit.armor, tiers && tiers.armor) || {}).move || 0) + ((GEAR[kit.gadget] || {}).move || 0)
    + (b && b.move ? b.move : 0) + (me ? me.move : 0);
  let kick = (W || {}).kick || 1;
  if (b && b.kickBonus) kick = Math.min(1, kick + (1 - kick) * b.kickBonus);
  return SPEED * (1 + move) * (stim ? 1.5 : 1) * (recoil ? kick : 1);
};

// damage falloff and spread past a gun's range
const past = (W, d) => Math.max(0, Math.min(1, (d - W.range) / Math.max(1, REACH - W.range)));
export const farDmg = (W, d) => {
  const k = Math.max(0, Math.min(1, (d - W.range) / Math.max(1, W.fall || REACH - W.range)));
  const fl = W.floor ?? 1 - FAR.dmg;
  return 1 - (1 - fl) * k * k * (3 - 2 * k);
};
export const farSpread = (W, d) => FAR.spread * past(W, d);
