// Bots launch like people do: each launch, a bot stands in for a player some days into the game, drawn the way the
// people in a match are spread (most launches come from players who stayed: retention), and brings what that player
// would own by then. That covers builds unlocked (archive sets), plating, rig energy and combat mods, Mk II/III gear
// carried in from the stash, and bench-fitted gun mods.
// The rows (T.BOT_LADDER, src/server/match/tuning.js) come from the economy model: `npm run progression` works them out
// from bot matches and the 30-day cohort (tools/economy.js), and test/progression.test.js checks they still match it.
// TUNE='{"BOT_LADDER":[]}' turns it off: every bot then launches a random paid build and nothing else, as before.
import * as S from '../../shared/sim.js';
import { T } from './tuning.js';
import { LOOT, PAID } from './helpers.js';

const { GEAR, RIG_MODS, STARTER_RIG_MODS } = S;
// rig mods a player unlocks, in the order the economy model buys them (cheapest first)
export const RIG_UNLOCKS = Object.keys(RIG_MODS).filter(k => RIG_MODS[k].unlock).sort((a, b) => RIG_MODS[a].unlock.salvage - RIG_MODS[b].unlock.salvage);
// Workshop upgrades, in the order the model buys them: every slot to Mk II, then to Mk III (all cost the same per step)
export const tiersFor = mk => ({ weapon: 1 + (mk >= 1) + (mk >= 4), armor: 1 + (mk >= 2) + (mk >= 5), gadget: 1 + (mk >= 3) + (mk >= 6) });
const HUMAN_PAID = PAID.filter(k => S.BUILDS[k].side === 'human');   // each with its Visitor twin (S.buildFor picks the side)
const lootOf = sl => LOOT.filter(k => GEAR[k].slot === sl);

// which row: weighted by w (the share of launches that come from players at that stage)
export function pickRow(rand, ladder = T.BOT_LADDER) {
  let r = rand() * ladder.reduce((t, row) => t + row.w, 0);
  return ladder.find(row => (r -= row.w) < 0) || ladder[ladder.length - 1];
}

// what a bot launches with, standing in for a player at `row` (rand: the match's seeded random)
export function profileFor(row, rand) {
  const pick = a => a[Math.floor(rand() * a.length)];
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const jit = (v, max) => Math.max(0, Math.min(max, v + (rand() < 1 / 3 ? -1 : rand() < 0.5 ? 1 : 0)));   // players a little ahead or behind
  const plate = row.plate ? jit(row.plate, S.PLATING.length) : 0, bench = row.energy || 0;
  // rig mods: the starters and what's unlocked, fitted in any order the energy allows (up to 3)
  const owned = [...STARTER_RIG_MODS, ...RIG_UNLOCKS.slice(0, row.rig || 0)];
  const rigMods = S.validRigMods(shuffle(owned), bench);
  // build: one of those the player's finished sets unlock; a paid build costs salvage each launch, so not every launch
  const builds = shuffle(HUMAN_PAID).slice(0, row.builds || 0);
  const build = builds.length && rand() < 0.65 ? pick(builds) : 'scavenger';
  const perks = new Set((row.sets || 0) >= 7 ? ['quick'] : []); if ((row.sets || 0) >= 8) perks.add('pockets');
  // the stash loadout: gear got out with before (upgraded at the Workshop), carried in at the risk of losing it
  let carry = null, carryTiers = null;
  if (rand() < (row.carry || 0)) {
    const t = tiersFor(row.mk || 0);
    carry = { weapon: pick(lootOf('weapon')) }; carryTiers = { weapon: t.weapon };
    if (rand() < 0.7) { carry.armor = pick(lootOf('armor')); carryTiers.armor = t.armor; }
    if (rand() < 0.5) { carry.gadget = pick(lootOf('gadget')); carryTiers.gadget = t.gadget; }
  }
  // gun mods fitted at Bea's Bench (salvage each launch): `mods` is how many on average
  const n = Math.floor(row.mods || 0) + (rand() < (row.mods || 0) % 1 ? 1 : 0);
  const modPick = shuffle(S.MOD_IDS).slice(0, Math.min(S.MOD_SLOTS, n));
  return { day: row.day, build, plate, bench, rigMods, perks, carry, carryTiers, modPick };
}

// a bot's launch: a row drawn by the retention weights, then its profile; with no ladder, the old way
export function botProfile(rand) {
  if (!T.BOT_LADDER || !T.BOT_LADDER.length)
    return { day: 0, build: PAID[Math.floor(rand() * PAID.length)], plate: 0, bench: 0, rigMods: [], perks: new Set(), carry: null, carryTiers: null, modPick: [] };
  return profileFor(pickRow(rand), rand);
}
