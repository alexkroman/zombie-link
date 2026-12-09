// Progression: is the grind worth it? What a player owns day by day, and what it does for them in a fight and a run.
//  - ladderFromModel(): from the economy model (tools/economy.js: the bot world, then a cohort of regular and casual
//    players day by day), what a player owns on each day of play (plating, rig energy and combat mods, Mk II/III gear,
//    builds unlocked), and how many of the launches into the city come from players at that stage (RETENTION). These
//    are the rows bots launch from (T.BOT_LADDER, src/server/world/ladder.js).
//  - powerCurve(): what each stage's loadout is worth in a 1-on-1 against rigs drawn the same way (tools/duels.js).
//  - byStage(): what each stage's bots earn and how often they get out of the city (economy runs).
// Run: node tools/progression.js [minutes] [seed]     (npm run progression)
import { pathToFileURL } from 'node:url';
import * as G from '../src/server/world/index.js';
import * as S from '../src/shared/sim.js';
import * as E from './economy.js';
import * as D from './duels.js';
import { profileFor, pickRow, tiersFor } from '../src/server/world/ladder.js';

// how many of a day's new players still play d days later: an assumed mobile curve (D1 40%, D7 ~16%, D30 ~7%) until
// the play log (npm run logs) can measure it
export const RETENTION = d => (d <= 1 ? 1 : 0.4 / Math.sqrt(d - 1));
export const ROW_DAYS = [1, 2, 3, 5, 7, 10, 14, 21, 30, 60];
export const HORIZON = 90;   // the last row stands for days 60-90
export const KINDS = [{ who: 'regular', share: 0.5 }, { who: 'casual', share: 0.5 }];   // regular and casual players (tools/economy.js SESSIONS)
// launch habits the model doesn't buy: carrying stash gear in (always, once it's been upgraded) and gun mods at the bench
export const carryAt = (day, mk) => (mk > 0 ? 0.7 : day <= 1 ? 0.15 : 0.35);
export const modsAt = day => (day <= 1 ? 0 : day <= 3 ? 0.5 : day <= 10 ? 1 : 1.5);

const pctOf = (xs, p) => { const s = [...xs].sort((a, b) => a.v - b.v), tot = s.reduce((t, x) => t + x.w, 0); let acc = 0; for (const x of s) { acc += x.w; if (acc >= p * tot) return x.v; } return s.length ? s[s.length - 1].v : 0; };

// what each simulated player owns by the end of day d
export function holdings(player, d) {
  const b = player.log.filter(e => e.kind === 'buy' && e.d <= d).map(e => e.id), sets = player.log.filter(e => e.kind === 'set' && e.d <= d).map(e => e.id);
  return { plate: b.filter(x => x.startsWith('plating')).length, energy: b.filter(x => x.startsWith('energy')).length, rig: b.filter(x => x.startsWith('mod ')).length,
    mk: b.filter(x => / mk /.test(x)).length, builds: sets.filter(s => S.BUILDS[s]).length, sets: sets.length };
}
export const FIELDS = ['plate', 'energy', 'rig', 'mk', 'builds', 'sets'];

// everyone's holdings as day d starts (what they launch with that day), each weighted by its share of launches (a regular plays twice as many runs)
export function cohorts(meas, { days = ROW_DAYS[ROW_DAYS.length - 1], players = 200 } = {}) {
  return KINDS.map(k => { const perDay = E.runsIn(meas, E.SESSIONS[k.who]); return { ...k, perDay, roster: E.cohort(meas, { perDay, days, players }).roster }; });
}
export function snapshot(cs, d) {
  return cs.flatMap(k => k.roster.map(p => ({ h: holdings(p, d - 1), w: k.share * k.perDay })));
}

export function ladderFromModel(meas, cs = cohorts(meas)) {
  const ret = ROW_DAYS.map((d, i) => { let w = 0; for (let x = d; x < (ROW_DAYS[i + 1] || HORIZON + 1); x++) w += RETENTION(x); return w; });
  const tot = ret.reduce((a, v) => a + v, 0);
  return ROW_DAYS.map((day, i) => {
    const snap = snapshot(cs, day), row = { day, w: +(ret[i] / tot).toFixed(3) };
    for (const f of FIELDS) row[f] = pctOf(snap.map(s => ({ v: s.h[f], w: s.w })), 0.5);
    row.carry = carryAt(day, row.mk); row.mods = modsAt(day);
    return row;
  });
}
// the spread the model gives on day d: [25%, 75%] of each holding
export function spread(cs, d) {
  const snap = snapshot(cs, d);
  return Object.fromEntries(FIELDS.map(f => [f, [0.25, 0.75].map(p => pctOf(snap.map(s => ({ v: s.h[f], w: s.w })), p))]));
}

// a profile (ladder.js) as a duel kit (tools/duels.js), the way the server launches it. looted: a while into a run,
// when a rig that launched without its own gear has found an ordinary gun (and usually armor) in the crates
const LOOT_W = Object.keys(S.GEAR).filter(k => S.GEAR[k].slot === 'weapon' && !S.SIDEARMS.includes(k) && !S.GEAR[k].boss);
const LOOT_A = Object.keys(S.GEAR).filter(k => S.GEAR[k].slot === 'armor' && !S.GEAR[k].boss);
export function duelKit(pr, side = 'human', looted = null) {
  const b = S.buildFor(pr.build, side), kit = { ...S.BUILDS[b].kit, build: b, tiers: { weapon: 1, armor: 1, gadget: 1 } };
  if (pr.carry) for (const sl of S.SLOTS) if (pr.carry[sl]) { kit[sl] = pr.carry[sl]; kit.tiers[sl] = pr.carryTiers[sl]; }
  if (looted) {
    if (!pr.carry?.weapon && S.SIDEARMS.includes(kit.weapon)) kit.weapon = LOOT_W[Math.floor(looted() * LOOT_W.length)];
    if (!kit.armor && looted() < 0.6) kit.armor = LOOT_A[Math.floor(looted() * LOOT_A.length)];
  }
  return { ...kit, mods: pr.modPick, rigMods: pr.rigMods, plate: pr.plate };
}

// each stage's loadout against opponents drawn like the rigs in the city (and against day-1 players). looted: both sides have
// had time to loot (see duelKit); otherwise their launch kits
export function powerCurve(ladder = G.TUNE.BOT_LADDER, { duels = 120, seed = 11, looted = false } = {}) {
  const rand = S.seeded(seed), arena = D.makeArena(D.COVER_WALLS, seed), ranges = [130, 220, 320], out = [];
  const day1 = ladder[0];
  for (const row of ladder) {
    const rec = { day: row.day, w: row.w, field: 0, n: 0, vsNew: 0, nNew: 0 };
    for (let i = 0; i < duels; i++) {
      const vsNew = i % 3 === 2, me = profileFor(row, rand), foe = profileFor(vsNew ? day1 : pickRow(rand, ladder), rand);
      const lt = looted ? rand : null, r = D.fightDuel(arena, duelKit(me, rand() < 0.5 ? 'human' : 'visitor', lt), duelKit(foe, rand() < 0.5 ? 'human' : 'visitor', lt), { range: ranges[i % 3], swap: i % 2 === 1, rand });
      const pt = r.winner === 'A' ? 1 : r.winner === 'draw' ? 0.5 : 0;
      if (vsNew) { rec.vsNew += pt; rec.nNew++; } else { rec.field += pt; rec.n++; }
    }
    out.push({ ...rec, field: rec.field / rec.n, vsNew: rec.vsNew / rec.nNew });
  }
  arena.g.dispose();
  return out;
}

// the city: what bots at each stage earn and how often they get out (runs from tools/economy.js measure())
export function byStage(meas) {
  const rows = {};
  for (const l of meas.lives) {
    const r = (rows[l.day] ??= { day: l.day, n: 0, income: 0, out: 0, kills: 0 });
    r.n++; r.income += l.income; r.out += l.outcome === 'out' ? 1 : 0; r.kills += l.kills;
  }
  return Object.values(rows).sort((a, b) => a.day - b.day).map(r => ({ day: r.day, n: r.n, income: r.income / r.n, out: r.out / r.n, kills: r.kills / r.n }));
}

export function progressionReport({ ladder, curve, looted, stages }, pad = '') {
  const pc = v => `${(100 * v).toFixed(0)}%`, L = [];
  if (ladder) {
    L.push(`${pad}what a player owns by day (economy model, launch share by RETENTION):`);
    for (const r of ladder) {
      const t = tiersFor(r.mk);
      L.push(`${pad}  day ${String(r.day).padStart(2)}  ${pc(r.w).padStart(4)} of launches   plating ${r.plate}  energy ${S.energyOf(r.energy)}E  rig mods unlocked ${r.rig}  Mk ${t.weapon}/${t.armor}/${t.gadget}  builds ${r.builds}  sets ${r.sets}`);
    }
  }
  if (curve) {
    L.push(`${pad}power: each stage's launch loadout, 1-on-1 (target: rises day after day, under 80% at the top):`);
    for (const r of curve) L.push(`${pad}  day ${String(r.day).padStart(2)}  vs the city ${pc(r.field).padStart(4)}   vs day-1 players ${pc(r.vsNew).padStart(4)}   ${'█'.repeat(Math.round(r.field * 30))}`);
  }
  if (looted) {
    L.push(`${pad}power after looting: the same, once rigs without their own gear have found some (most fights):`);
    for (const r of looted) L.push(`${pad}  day ${String(r.day).padStart(2)}  vs the city ${pc(r.field).padStart(4)}   vs day-1 players ${pc(r.vsNew).padStart(4)}   ${'█'.repeat(Math.round(r.field * 30))}`);
  }
  if (stages) {
    L.push(`${pad}in the city, by stage (bots):`);
    for (const r of stages) L.push(`${pad}  day ${String(r.day).padStart(2)}  ${String(r.n).padStart(3)} runs   income ${r.income.toFixed(0).padStart(4)}   got out ${pc(r.out).padStart(4)}   kills ${r.kills.toFixed(2)}`);
  }
  return L;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const meas = await E.measure({ minutes: +process.argv[2] || 30, seed: +process.argv[3] || 1 });
  const ladder = ladderFromModel(meas);
  for (const l of progressionReport({ ladder, curve: powerCurve(ladder), looted: powerCurve(ladder, { looted: true }), stages: byStage(meas) })) console.log(l);
  console.log('\nBOT_LADDER for src/server/world/tuning.js:');
  console.log('  BOT_LADDER: [\n' + ladder.map(r => '    ' + JSON.stringify(r).replace(/"(\w+)":/g, '$1: ').replace(/,/g, ', ')).join(',\n') + ',\n  ],');
  process.exit(0);
}
