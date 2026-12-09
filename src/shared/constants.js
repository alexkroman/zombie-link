// Shared scalar constants, progression tables, and small pure helpers used by both server and client.

export const SPEED = 190;
export const RAIDER_R = 10;
// what every screen shows of the world, in world units: the short side always spans 800, the long side at most 1280 (the rest is cropped)
export const VIEW = { short: 800, long: 1280 };
export const SLOTS = ['weapon', 'armor', 'gadget'];

export const RELOAD_IDLE = 1.5;
// crits, the duel skill: a shot whose line passes within CRIT.core of a rig's (or sentry's) middle hits its core for
// CRIT.mult the damage. A still target in range takes a crit from about half of a steady pistol's shots; flinch, range,
// a bad lead or a strafe turn them into body shots. Pellets and blasts never crit (they're position guns), nor does
// the Seal. A pistol downs an unarmored rig in 3 crits (0.77 s) or 5 body shots (1.5 s)
export const CRIT = { mult: 1.6, core: 5 };
// flinch: a hit throws your aim off, up to FLINCH.spread more spread, gone FLINCH.time seconds later
export const FLINCH = { spread: 0.085, time: 0.45 };

// extraction: stand on an open pad and the lift is called; everyone is told, and every rig still on the pad EXTRACT
// seconds later leaves the city (a hit doesn't stop it: hold the pad)
export const PAD_R = 50;
export const EXTRACT = 12;

// the bag: BAG slots, each a stack of up to STACK salvage, one relic, or one rare named material. Full is full: time
// to get out. Going down, you keep one slot (the safe pocket): a relic first, else your best named material, else a stack of salvage
export const BAG = 8;
export const STACK = 50;
export const bagCap = rigMods => BAG + (Array.isArray(rigMods) && rigMods.includes('deep_pocket') ? 2 : 0);
export const bagUsed = (salvage, relics, mats = 0) => Math.ceil(Math.max(0, salvage) / STACK) + relics + mats;
export const bagRoom = (salvage, relics, mats = 0, cap = BAG) => Math.max(0, (cap - relics - mats) * STACK - salvage);   // salvage that still fits

// district-specific names for ordinary salvage stacks (LORE.md: copper, wire, filters, cells, panels, motors, catalyst)
export const SALVAGE_NAMES = {
  downtown: ['COPPER WIRE', 'RELAY CELLS', 'SOLAR PANELS', 'COPPER COIL'],
  ruins:    ['COPPER PIPE', 'WALL WIRE', 'PUMP SEALS', 'FILTER MESH'],
  yard:     ['SERVOMOTORS', 'ARMOR SCRAP', 'COMPACT CELLS', 'HYDRAULICS'],
  plaza:    ['EXHAUST CATALYST', 'COPPER WIRE', 'BATTERY PACK', 'LIGHT CELLS'],
  sentry:   ['SENTRY SERVOS'],
  rig:      ['RIG SALVAGE'],
};
// callsigns a new pilot starts with (they can change it on the join screen). None is a bot's name (the server turns those
// into 'Raider'), a crew or buyer name from LORE.md, or longer than the 12 a name may be.
export const PILOT_NAMES = ['Cinder', 'Flint', 'Brindle', 'Sparrow', 'Tamsin', 'Corvo', 'Marlow', 'Briar', 'Dace', 'Lark',
  'Nico', 'Rhett', 'Soren', 'Talon', 'Vesper', 'Yara', 'Zeke', 'Bram', 'Cass', 'Dune', 'Fenn', 'Holt', 'Iver', 'Jett',
  'Kestrel', 'Mako', 'Nyx', 'Onyx', 'Pax', 'Rue', 'Tarn', 'Vale', 'Wolfe', 'Petra', 'Linus', 'Odile', 'Calder', 'Remy',
  'Sasha', 'Tove', 'Bastian', 'Mira', 'Esko', 'Harlan', 'Juniper', 'Lio', 'Noor', 'Ossie', 'Rafe', 'Signe', 'Teo', 'Uma',
  'Vito', 'Wynn'];
export const randomPilotName = (not = '', rnd = Math.random) => {
  const pool = PILOT_NAMES.filter(n => n.toUpperCase() !== String(not).trim().toUpperCase());
  return pool[Math.floor(rnd() * pool.length)];
};
// named elite Seal targets (one per sector, guards a vault, drops WARDEN CORE + boss-only Seal gear)
export const WARDEN_NAMES = ['WARDEN-04', 'WARDEN-07', 'WARDEN-11', 'WARDEN-14'];
// a kill pays this much salvage at once, kept even if you go down later: a downed rig is the richest salvage in the
// city (LORE.md). Your match score is your bounties plus what you extract
export const KILL_BOUNTY = 100;

// standing with each buyer (Hale for Nine, Ixil for the camp): independent per buyer ("nobody asks who you fly for").
// Extracting, finishing bounties, and delivering buyer-wanted materials raise standing; higher ranks pay more and cut build costs
export const STANDING_RANKS = [
  { level: 1, name: 'NEW',        need: 0,    pay: 1,    discount: 0 },
  { level: 2, name: 'KNOWN',      need: 150,  pay: 1.05, discount: 0.05 },
  { level: 3, name: 'TRUSTED',    need: 450,  pay: 1.1,  discount: 0.12 },
  { level: 4, name: 'FAVORED',    need: 1000, pay: 1.18, discount: 0.22 },
  { level: 5, name: 'FIRST CALL', need: 2000, pay: 1.25, discount: 0.35 },
];
export const STANDING_REP = { extract: 10, bounty: [15, 25, 40] };
export function standingRank(pts = 0) {
  pts = Math.max(0, pts || 0);
  let cur = STANDING_RANKS[0];
  for (const r of STANDING_RANKS) if (pts >= r.need) cur = r;
  const next = STANDING_RANKS[cur.level] || null;
  return { ...cur, pts, next: next ? next.need : null, nextName: next ? next.name : null };
}

export const OFFER = 3;
export const TIERS = [
  { name: 'EASY', pay: 100, cores: 0 },
  { name: 'MEDIUM', pay: 200, cores: 1 },
  { name: 'HARD', pay: 400, cores: 2, relic: true },
];

// relics: things from before the war, found only in vaults (a few per map, slow and loud to crack open). Each one you
// get out goes in your archive; a full set of four unlocks something for good. One you already have pays salvage.
export const ARCHIVE = [   // each set: two human relics and their Visitor twins, listed in pairs (LORE.md)
  { name: 'HOME', reward: 'scout', relics: ['A FAMILY PHOTO', 'A FAMILY CORD', 'A MUSIC BOX', 'A KNOTTED SONG'] },
  { name: 'SIGNALS', reward: 'mechanic', relics: ['A POCKET RADIO', 'A VISITOR LETTER', 'A PAPER CRANE', 'A THREAD CRANE'] },
  { name: 'THE SEA', reward: 'brawler', relics: ['A GLASS FEATHER', 'A HULL TILE', 'A MESSAGE BOTTLE', 'A MESSAGE FLOAT'] },
  { name: 'THE NIGHT', reward: 'assault', relics: ['A DOG TAG', 'A WOVEN NAME', 'A BENT MEDAL', 'A WATCH LOG'] },
  { name: 'THE CITY', reward: 'demolisher', relics: ['A BUS PASS', 'A SHUTTLE LIST', 'A DOOR KEY', 'A DECK THREE KEY'] },
  { name: 'THE ROAD', reward: 'trickshot', relics: ['A ROAD ATLAS', 'A VOYAGE MAP', 'A FIELD NOTE', 'A LANDING LAMP'] },
  { name: 'THE WAR', reward: 'quick', relics: ['A CEASEFIRE FLAG', 'A WHITE RAG', 'A HEADSET', 'A COLD STAR-LAMP'] },
  { name: 'THE SKY', reward: 'pockets', relics: ['A RED KITE', 'A SIGNAL MIRROR', 'A WEATHER VANE', 'A SEED CASE'] },
];
export const RELICS = ARCHIVE.flatMap(s => s.relics);
// rewards that aren't builds: QUICK HANDS (crates and vaults open faster), DEEP POCKETS (extracting pays more)
export const PERKS = {
  quick: { name: 'QUICK HANDS', desc: 'CRATES OPEN 30% FASTER', search: 0.7 },
  pockets: { name: 'DEEP POCKETS', desc: '+25% SALVAGE WHEN YOU GET OUT', pay: 1.25 },
};
export const DUPE_PAY = 75;
export const WANTED_PAY = 3;   // a relic you already have pays this much salvage; the day's wanted relic pays 3x that on top
// the sets you've finished, from the relics you have; and what they've unlocked
export const setsDone = have => ARCHIVE.filter(s => s.relics.every(r => have.includes(r)));
export const rewardsOf = have => new Set(setsDone(have).map(s => s.reward));
// one relic each day is wanted (the same for everyone: day is the local date, YYYY-MM-DD)
export const wantedOn = day => {
  let h = 2166136261;
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return RELICS[(h >>> 0) % RELICS.length];
};

// plating: bought with salvage, for good. Each level is armor your rig always starts with (on top of any armor gear)
export const PLATING = [   // ten small steps (each +3), so the late game keeps handing out something to buy; every other step lands where the old five did
  { cost: 200,  ar: 3 },  { cost: 300,  ar: 6 },
  { cost: 500,  ar: 9 },  { cost: 600,  ar: 12 },
  { cost: 900,  ar: 15 }, { cost: 1100, ar: 18 },
  { cost: 1600, ar: 21 }, { cost: 2000, ar: 24 },
  { cost: 2700, ar: 27 }, { cost: 3300, ar: 30 },
];
export const PLATING_V = 2;   // the save format of a phone's plating level: v1 had five steps of +6, so a v1 level doubles
export const platingAr = lvl => lvl > 0 ? PLATING[Math.min(lvl, PLATING.length) - 1].ar : 0;

export const STASH_MAX = 16;
// Rig Energy Capacity (upgraded permanently in Workshop, 5E -> 10E step-by-step like Destiny 2 armor energy) & Combat Mods
export const ENERGY_LEVELS = [
  { cap: 5,  salvage: 0,    cores: 0 },
  { cap: 6,  salvage: 400,  cores: 2 },
  { cap: 7,  salvage: 800,  cores: 4 },
  { cap: 8,  salvage: 1500, cores: 7 },
  { cap: 9,  salvage: 2500, cores: 10 },
  { cap: 10, salvage: 4000, cores: 13 },
];
export const energyOf = lvl => ENERGY_LEVELS[Math.max(0, Math.min(ENERGY_LEVELS.length - 1, Math.floor(+lvl) || 0))].cap;
export const MAX_RIG_MODS = 3;

export const TICK = 1000 / 30;
export const STEP = TICK / 1000;   // the server's step, which the phone's prediction also runs at
export const RECOIL = 6;           // steps (0.2 s): counted in whole steps so the phone and the server agree exactly
// dash: a short burst of speed in your move direction (or facing direction when still), counted in whole steps
// so phone prediction and the server stay in lockstep
export const DASH = { steps: 5, cd: 90, speed: 540 };   // ~0.17 s (~90 units), 3 s cooldown
export const dashDir = (dx, dy, face) => {
  const l = Math.hypot(dx, dy);
  return l > 0.01 ? { x: dx / l, y: dy / l } : { x: Math.cos(face || 0), y: Math.sin(face || 0) };
};

// a small seeded PRNG (mulberry32), shared by the server, client, and balance tool
export const seeded = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// aim & hit constants shared between physics, gear, and client HUD
export const FACE_MIN = 0.35;
export const AIM_HOLD = 0.5;   // after you let go of the aim stick, the gun keeps that aim this long before turning back to your walk
export const faceOf = (dx, dy, prev) => (Math.hypot(dx, dy) >= FACE_MIN ? Math.atan2(dy, dx) : prev);
export const REACH = 400;
export const FAR = { spread: 0.22, dmg: 0.5 };   // (dmg: the falloff floor of a gun with none of its own)
export const ASSIST = { width: 85, cone: 0.9, sticky: { width: 110, cone: 1.1 }, tap: { width: 140, cone: 0.9 } };
// precision lock (Destiny-style sweet spot): actively tracking dead-center within your gun's range tightens spread and crits
export const PRECISION = { width: 13, cone: 0.16, spread: 0.6 };
// hit event flags (bitmask on 'h' event index 6): crit, broke armor, hit health (no armor left), downed it
export const HIT = { CRIT: 1, BREAK: 2, HEALTH: 4, KILL: 8 };
