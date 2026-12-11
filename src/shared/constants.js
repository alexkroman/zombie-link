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
// every gun crits its own way (its rule is in gear.js, CRIT_RULES); these are the rules' numbers. sustain: that many hits
// in a row on one target, no longer than gap apart; close and far: how far the shot flew; pinned: the target is that
// near a wall; flank: the shot comes from the rear arc (the cosine of half of it)
export const CRIT_AT = { sustain: { hits: 4, gap: 0.6 }, close: 160, far: 250, pinned: 20, flank: 0.5 };
// flinch: a hit throws your aim off, up to FLINCH.spread more spread, gone FLINCH.time seconds later
export const FLINCH = { spread: 0.13, time: 0.45 };

// extraction: stand on an open pad and the lift is called; everyone is told, and every rig still on the pad EXTRACT
// seconds later leaves the city (a hit doesn't stop it: hold the pad)
export const PAD_R = 50;
export const EXTRACT = 12;

// the bag: BAG slots, each a stack of up to STACK salvage, one relic, or one rare named material. Full is full: time
// to get out. Going down, you keep one slot (the safe pocket): a relic first, else your best named material, else a stack of salvage
export const BAG = 18;
export const STACK = 100;
export const POCKET = 2.5 * STACK;   // what the safe pocket keeps of your salvage when you go down (when it holds no relic or material)
export const bagCap = rigMods => BAG + (Array.isArray(rigMods) && rigMods.includes('deep_pocket') ? 2 : 0);
export const bagUsed = (salvage, relics, mats = 0) => Math.ceil(Math.max(0, salvage) / STACK) + relics + mats;
export const bagRoom = (salvage, relics, mats, cap) => Math.max(0, (cap - relics - mats) * STACK - salvage);   // salvage that still fits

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
// the Seal's sentry kinds, in the order the state sends them (Sentry.k): a watcher holds at range with a carbine, hounds
// hunt in packs and flank with scatter blasts, a lancer charges one long, hard shot (its beam shows while it charges),
// a mortar lobs shells at where it last saw you (the landing spot shows first) and needs no line of sight
export const SENTRY_KINDS = ['watcher', 'hound', 'lancer', 'mortar'];
export const SENTRY_LABEL = { watcher: 'SENTRY', hound: 'HOUND', lancer: 'LANCER', mortar: 'MORTAR' };
export const WARDEN_NAMES = ['WARDEN-04', 'WARDEN-07', 'WARDEN-11', 'WARDEN-14'];
// a kill pays this much salvage at once, kept even if you go down later: a downed rig is the richest salvage in the
// city (LORE.md). Your match score is your bounties plus what you extract
export const KILL_BOUNTY = 100;
// whoever downs a person becomes their rival: downing that rig later (in this run or a later one) pays this on top
export const REVENGE_PAY = 150;
// loot left on the ground is gone after this long (the server's ITEM_LIFE; your wreck shows on your next run until then)
export const ITEM_LIFE = 150;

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
  { name: 'THE SHIFT', reward: 'steady', relics: ['A BIRTH SCALE', 'A COLD COUNT', 'A PATROL CARD', 'A WATCHER TALLY'] },
];
export const RELICS = ARCHIVE.flatMap(s => s.relics);
// rewards that aren't builds: QUICK HANDS and STEADY HANDS (crates and vaults open faster; the two stack), DEEP POCKETS (extracting pays more)
export const PERKS = {
  quick: { name: 'QUICK HANDS', desc: 'CRATES OPEN 30% FASTER', search: 0.7 },
  steady: { name: 'STEADY HANDS', desc: 'CRATES OPEN 20% FASTER, STACKS WITH QUICK HANDS', search: 0.8 },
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
export const PLATING = [   // ten small steps (each +3), the later ones dear, so plating keeps arriving through the first month
  { cost: 250,  ar: 3 },  { cost: 400,  ar: 6 },
  { cost: 600,  ar: 9 },  { cost: 900,  ar: 12 },
  { cost: 1300, ar: 15 }, { cost: 1800, ar: 18 },
  { cost: 2800, ar: 21 }, { cost: 3800, ar: 24 },
  { cost: 5000, ar: 27 }, { cost: 6400, ar: 30 },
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
  { cap: 9,  salvage: 3200, cores: 12 },
  { cap: 10, salvage: 5600, cores: 18 },
];
export const energyOf = lvl => ENERGY_LEVELS[Math.max(0, Math.min(ENERGY_LEVELS.length - 1, Math.floor(+lvl) || 0))].cap;
export const MAX_RIG_MODS = 3;

export const TICK = 1000 / 30;
export const STEP = TICK / 1000;   // the server's step, which the phone's prediction also runs at
export const RECOIL = 6;           // steps (0.2 s): counted in whole steps so the phone and the server agree exactly
// dash: a short burst of speed in your move direction (or facing direction when still), counted in whole steps
// so phone prediction and the server stay in lockstep
export const DASH = { steps: 5, cd: 45, speed: 540 };   // ~0.17 s (~90 units), 1.5 s cooldown; a kill gives it back at once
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
// aim assistance, per gun (gear.js AIM_ASSIST, 0-100, as Destiny's stat): how wide the lock window is (aaWin: 1 at 50,
// today's window) and how much of the aim's error a lock bends away (aaBend: all of it from 70 up). A low-assist gun
// (the rail, the frag tube) needs the thumb close to the target; a high-assist one (a sidearm, an SMG) forgives it
export const aaWin = W => 0.5 + (W && W.aa != null ? W.aa : 50) / 100;
export const aaBend = W => Math.min(1, 0.4 + 0.86 * (W && W.aa != null ? W.aa : 50) / 100);
export const THUMB = 0.1;   // radians: a thumb's typical aim error on glass, either way (bots and the duel tool aim this loosely)
export const ASSIST = { width: 85, cone: 0.9, sticky: { width: 110, cone: 1.1 }, tap: { width: 140, cone: 0.9 } };
// precision lock (Destiny-style sweet spot): actively tracking dead-center within your gun's range tightens spread and crits
export const PRECISION = { width: 13, cone: 0.16, spread: 0.6 };
// hit event flags (bitmask on 'h' event index 6): crit, broke armor, hit health (no armor left), downed it
export const HIT = { CRIT: 1, BREAK: 2, HEALTH: 4, KILL: 8 };

// the district a point is in: the nearest of the city's district centres ({x, y, k}). A match city has a handful; the
// open world has a hundred or more, so they're bucketed in a grid and only the rings of cells around the point are read
export function districtLookup(centres) {
  if (!centres || !centres.length) return () => '';
  if (centres.length <= 8) return (x, y) => centres.reduce((m, c) => (Math.hypot(c.x - x, c.y - y) < Math.hypot(m.x - x, m.y - y) ? c : m)).k;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of centres) { x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x); y1 = Math.max(y1, c.y); }
  const cell = Math.max(64, Math.sqrt(((x1 - x0) * (y1 - y0) || 1) / centres.length));
  const cols = Math.floor((x1 - x0) / cell) + 1, rows = Math.floor((y1 - y0) / cell) + 1, b = new Array(cols * rows);
  for (const c of centres) { const i = Math.floor((c.y - y0) / cell) * cols + Math.floor((c.x - x0) / cell); (b[i] ||= []).push(c); }
  return (x, y) => {
    const ci = Math.min(cols - 1, Math.max(0, Math.floor((x - x0) / cell))), cj = Math.min(rows - 1, Math.max(0, Math.floor((y - y0) / cell)));
        let best = null, bd = Infinity;
    for (let r = 0; r <= cols + rows; r++) {
      for (let j = cj - r; j <= cj + r; j++) {
        if (j < 0 || j >= rows) continue;
        const step = j === cj - r || j === cj + r ? 1 : 2 * r || 1;
        for (let i = ci - r; i <= ci + r; i += step) {
          if (i < 0 || i >= cols) continue;
          const bucket = b[j * cols + i]; if (!bucket) continue;
          for (const c of bucket) { const d = (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y); if (d < bd) { bd = d; best = c; } }
        }
      }
      if (best && Math.sqrt(bd) <= r * cell) return best.k;   // nothing unread can be nearer (a point off the grid: nearer still to the grid's edge)
    }
    return best ? best.k : '';
  };
}
