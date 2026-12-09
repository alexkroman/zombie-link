// Server match tuning table (overridable via TUNE='{"LOBBY":3}' env var) and match-level constants.
import { z } from 'zod';

export const T = {
  BETWEEN: 6,           // seconds of results after a match
  LOBBY: 18,            // then this many seconds of matchmaking (pick a build) before everyone drops in together
  DONE_GRACE: 4,        // once every human is out of the match, it ends this many seconds later
  JOIN_WINDOW: 20,      // a person who arrives this early in a match drops straight in, and a bot makes room
  LATE_JOIN: 100,       // up to this far in they still drop in (as an extra drone); later, they wait
  BOT_LEAD: 0.5, BOT_ACQUIRE: 0.4, BOT_SPREAD: 0.06,   // bots aim like a decent human, not a machine
  BOT_CALM: [100, 130], CALM: { sight: 140, reach: 120, flee: 70 }, HUNT: { sight: 300, flee: 45 },
  CALM_BREAK: { min: 22, crate: 3, equip: 4, vault: 25, padOpen: 15, salvage: { hunter: 100, camper: 180, looter: 260 } },
  PACE: {
    peakAt: 36, peakMax: 3, sustain: 6, sustainMin: 16, relax: [9, 13], relaxFloor: 5, maxBuildup: 24,
    budget: { buildup: 2, peak: 2, sustain: 2, relax: 1, crescendo: 3 },
    sight:  { buildup: 1.0, peak: 1.05, sustain: 1.0, relax: 0.55, crescendo: 1.15 },
    hear:   { buildup: 1.2, peak: 1.1,  sustain: 1.0, relax: 0.3,  crescendo: 1.5 },
  },
  CRESCENDO: { at: 30, fleeMul: 0.65 },
  SEAL_SURGE: { at: 95, extra: 3, respawn: 0.35, speed: 1.22, hear: 1.4, leash: 1.8, crescendoSpeed: 1.3, crescendoAcq: 0.75 },
  STYLES: {
    hunter: { w: 3, calm: 0.5, flee: 35, chase: 6, hear: 600, greed: 1.4 },
    looter: { w: 4, calm: 1, flee: 60, chase: 0, hear: 0 },
    camper: { w: 2, calm: 0.8, flee: 45, chase: 2, hear: 350, camp: true },
  },
  COVER_AT: 60,
  VS_HUMAN: { acquire: 0.75, spread: 0.1, calmSight: 90, crit: 0.6 },
  PADS: [[38, 60], [88, 110], [128, 150]],
  GATES: 180, GATE_WARN: [60, 30, 10],
  LAST_BONUS: 100, CRATE_SALVAGE: [12, 28],
  CRATE_AREA: 75000,
  FILL: 0.16,
  COVER: [240, 5],
  VAULTS: [3, 4], VAULT_TIME: 4, VAULT_SALVAGE: [40, 80], VAULT_BIAS: 0.9,
  DMG: 3,
  BOT_GREED: [150, 300],
  PEOPLE: false,
  SEAL: { per: 0.45, hp: 280, speed: 0.62, patrol: 0.6, sight: 300, hear: 650, vault: 900, call: 1300, respond: 0.3, acquire: 0.5, guard: 140, leash: 450,
    W: { range: 280, dmg: 6, rate: 1.6, spread: 0.06, speed: 650, hold: 0.6, mag: 8, reload: 2.2 }, salvage: [45, 75], respawn: 45, coreChance: 0.5 },
  WARDEN: { hp: 520, speed: 0.48, patrol: 0.55, sight: 340, hear: 750, vault: 1100, call: 1000, acquire: 0.45, guard: 160, leash: 520,
    W: { range: 310, dmg: 7, pellets: 2, rate: 1.15, spread: 0.08, speed: 620, hold: 0.65, mag: 6, reload: 2.5 }, salvage: [60, 90] },
  BOT_LADDER: [   // bots launch as players some days in, with what they'd own (ladder.js); w: share of launches. npm run progression
    {day: 1, w: 0.125, plate: 0, energy: 0, rig: 0, mk: 0, builds: 0, sets: 0, carry: 0.15, mods: 0},
    {day: 2, w: 0.05, plate: 3, energy: 1, rig: 1, mk: 0, builds: 0, sets: 0, carry: 0.35, mods: 0.5},
    {day: 3, w: 0.064, plate: 4, energy: 1, rig: 2, mk: 0, builds: 0, sets: 0, carry: 0.35, mods: 0.5},
    {day: 5, w: 0.047, plate: 5, energy: 1, rig: 3, mk: 1, builds: 1, sets: 1, carry: 0.7, mods: 1},
    {day: 7, w: 0.057, plate: 7, energy: 2, rig: 3, mk: 2, builds: 1, sets: 2, carry: 0.7, mods: 1},
    {day: 10, w: 0.062, plate: 8, energy: 2, rig: 4, mk: 3, builds: 2, sets: 3, carry: 0.7, mods: 1},
    {day: 14, w: 0.088, plate: 9, energy: 3, rig: 6, mk: 3, builds: 3, sets: 4, carry: 0.7, mods: 1.5},
    {day: 21, w: 0.092, plate: 10, energy: 4, rig: 8, mk: 3, builds: 5, sets: 7, carry: 0.7, mods: 1.5},
    {day: 30, w: 0.231, plate: 10, energy: 5, rig: 8, mk: 5, builds: 6, sets: 8, carry: 0.7, mods: 1.5},
    {day: 60, w: 0.182, plate: 10, energy: 5, rig: 8, mk: 6, builds: 6, sets: 8, carry: 0.7, mods: 1.5},
  ],
  GEAR_CHANCE: 0.10,
  MAT_CHANCE: 0.18,
  MOD_CHANCE: 0.06,
};

const tuneShape = Object.fromEntries(Object.entries(T).map(([k, v]) => [k,
  typeof v === 'number' ? z.number().finite() : typeof v === 'boolean' ? z.boolean() : Array.isArray(v) ? z.array(z.any()) : z.record(z.string(), z.any())]));
const tune = z.object(tuneShape).partial().strict().parse(JSON.parse(process.env.TUNE || '{}'));
Object.assign(T, tune);

export const CALL_ARM = 1;
export const SEARCH_TIME = 1;
export const SEARCH_R = 80;
export const PICKUP_R = 64;
export const GRAB = 72;
export const RAIDERS = +process.env.RAIDERS || 8;
export const asBot = t => t.bot && !T.PEOPLE;
export const MAP_SIZE = +process.env.MAP_SIZE || 0;   // a fixed map size for every match (load tests of one big world); 0: by player count
export const sizeFor = n => MAP_SIZE || Math.min(4100, 1900 + 250 * Math.max(RAIDERS, n));
export const COLORS = ['#4da6ff', '#ff5c5c', '#ffd23f', '#c77dff', '#3ddbd9', '#ff9f1c', '#ff6fb5', '#8ce36a', '#e8e0c8'];
export const BOT_NAMES = ['Rook', 'Vex', 'Kade', 'Juno', 'Pike', 'Moss', 'Wren', 'Sable', 'Ash', 'Ixil', 'Oro', 'Thessa', 'Quill', 'Ume', 'Hesh'];
// the navigation mesh's settings (nav-worker.js builds with the same ones)
export const NAV = {
  cs: 6, ch: 2, walkableRadius: 2, walkableHeight: 5, walkableClimb: 1, walkableSlopeAngle: 45,
  maxEdgeLen: 200, maxSimplificationError: 1.3, minRegionArea: 4, mergeRegionArea: 20, maxVertsPerPoly: 6, detailSampleDist: 6, detailSampleMaxError: 1,
};
