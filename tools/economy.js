// Economy balance: what a run pays, what everything costs, and how long the loop lasts.
//
// Two halves:
//  - measure(): runs the open world with bots (tools/balance.js simulate()) and counts every source of income the way
//    the phone banks it (src/client/main.js bank(): extracted salvage and named materials, bounties, kill bounties, the
//    safe pocket, relics, Seal Cores, gear you could fence), per run and per hour of play, plus how scarce each drop is.
//  - progress() and cohort(): an "average operator" model on top of those numbers: start with the new-operator stash,
//    play run after run, buy the cheapest permanent upgrade you can afford, and see when each purchase lands. That gives
//    the reward cadence (how often something new happens), the first purchase (the hook) and how long it takes to
//    finish everything (the tail).
//
// Run: node tools/economy.js [minutes] [seed]      (npm run economy -- 30)
// The targets the report marks are the ones test/economy.test.js checks.
import { pathToFileURL } from 'node:url';
import * as G from '../src/server/world/index.js';
import { simulate } from './balance.js';
import * as S from '../src/shared/sim.js';
import * as stats from './stats.js';

export const START_STASH = 100;   // a new operator's stash (src/client/main.js)
export const PICK_S = 30;   // seconds on the launch screen between runs (picking a mission and a rig, the Workshop)

const avg = a => stats.avg(a, 0), pct = (a, p) => stats.pct(a, p, 0);   // (an empty list counts as 0 here)
export const gini = a => {   // 0: everyone gets the same; 1: one gets it all
  const s = [...a].sort((x, y) => x - y), n = s.length, tot = s.reduce((t, v) => t + v, 0);
  if (!n || !tot) return 0;
  return s.reduce((g, v, i) => g + (2 * (i + 1) - n - 1) * v, 0) / (n * tot);
};
const fenceOf = (kit, tiers) => S.SLOTS.reduce((t, sl) => t + (kit && kit[sl] ? S.fencePrice(kit[sl]) * (1 + 0.5 * (S.clampTier((tiers || {})[sl]) - 1)) : 0), 0);

// ---------- measuring: the open world, bots only ----------
// every run (deploy to downed or out) of every bot, with what it brought home
export async function measure({ minutes = 20, seed = 1, size, rigs } = {}) {
  const lives = [], jobs = { 0: { took: 0, done: 0 }, 1: { took: 0, done: 0 }, 2: { took: 0, done: 0 } };
  const drops = { crates: 0, cratesOpened: 0, vaults: 0, vaultsOpened: 0, sentries: 0, wardens: 0, relicsOut: 0, coresOut: 0, matsOut: 0, gearOut: 0 };
  const run = {}, was = {};   // each rig's run in progress, and its state last step
  const start = p => (run[p.id] = { salvage: 0, mats: 0, bounty: 0, kills: 0, relics: 0, cores: 0, gear: 0, pocket: 0, outcome: 'down', side: p.side, build: p.build, day: p.day ?? 0, t0: 0, job: p.job ? p.job.tier : null });
  let measured = 0;
  await simulate({ minutes, seed, size, rigs }, {
    start(g) { drops.crates = g.crates.filter(c => !c.vault).length; drops.vaults = g.crates.filter(c => c.vault).length; },
    step(g, on) {
      for (const p of Object.values(g.players)) {   // a run starts when a rig drops into the field
        if (p.state === 'in' && was[p.id] !== 'in') { const r = start(p); r.on = on; r.t0 = g.time; }
        was[p.id] = p.state;
      }
      for (const e of g.events) {
        if (e[0] === 'e') {   // extracted: salvage, relics, carry, mats, tiers, cores
          const l = run[e[1]], p = g.players[e[1]]; if (!l) continue;
          l.outcome = 'out'; l.salvage += e[2]; l.relics += (e[3] || []).length; l.cores += +e[7] || 0;
          l.mats += (e[5] || []).reduce((t, id) => t + S.matPay(id, p.side), 0);
          l.gear += fenceOf(e[4], e[6]);
          l.carry = S.SLOTS.map(sl => e[4] && e[4][sl]).filter(id => id && S.patternNeed(id));   // gear that counts toward a blueprint
          if (on) { drops.relicsOut += (e[3] || []).length; drops.matsOut += (e[5] || []).length; drops.coresOut += +e[7] || 0;
            drops.gearOut += S.SLOTS.filter(sl => e[4] && e[4][sl] && !S.SIDEARMS.includes(e[4][sl])).length; }
        } else if (e[0] === 'k') {   // the safe pocket, going down
          const l = run[e[1]], p = g.players[e[1]]; if (!l) continue;
          l.pocket += (e[2] || 0) + (e[4] || []).reduce((t, id) => t + S.matPay(id, p.side), 0); l.relics += (e[3] || []).length;
        } else if (e[0] === 'J') { if (run[e[1]]) { run[e[1]].bounty += e[2]; run[e[1]].jobDone = true; } }
        else if (e[0] === 'x' && e[3] && run[e[3]]) run[e[3]].kills++;
        else if (e[0] === 'X' && on) { drops.sentries++; if (e[5]) drops.wardens++; }
      }
      for (const p of Object.values(g.players)) {   // a run ends when its rig leaves the field; only runs that started after the warmup count
        const l = run[p.id];
        if (!l || p.state === 'in') continue;
        delete run[p.id];
        if (!l.on) continue;
        l.life = g.time - l.t0;
        l.income = l.salvage + l.mats + l.bounty + l.kills * S.KILL_BOUNTY + l.pocket;   // salvage into the stash (before standing, perks, daily x2)
        if (l.job !== null) { jobs[l.job].took++; if (l.jobDone) { jobs[l.job].done++; l.jobTier = l.job; } }
        lives.push(l);
      }
      if (on) measured = g.time;
    },
    end(g) { drops.cratesOpened = g.crates.filter(c => c.open && !c.vault).length; drops.vaultsOpened = g.crates.filter(c => c.open && c.vault).length; },
  });
  const inc = lives.map(l => l.income), out = lives.filter(l => l.outcome === 'out');
  const runMin = (avg(lives.map(l => l.life)) + PICK_S) / 60;   // minutes of real time a run takes, the launch screen included
  return {
    minutes, lives, runMin, perHour: avg(inc) * 60 / runMin,
    income: { mean: avg(inc), median: pct(inc, 0.5), p90: pct(inc, 0.9), gini: gini(inc), zero: lives.filter(l => l.income === 0).length / lives.length,
      top10: (() => { const s = [...inc].sort((a, b) => b - a); return s.slice(0, Math.ceil(s.length / 10)).reduce((t, v) => t + v, 0) / Math.max(1, s.reduce((t, v) => t + v, 0)); })(),
      extracted: out.length / lives.length, outMean: avg(out.map(l => l.income)), downMean: avg(lives.filter(l => l.outcome !== 'out').map(l => l.income)) },
    perLife: {   // what an average life brings home, by currency
      salvage: avg(inc), cores: avg(lives.map(l => l.cores)), relics: avg(lives.map(l => l.relics)), gear: avg(lives.map(l => l.gear)),
      bySource: Object.fromEntries(['salvage', 'mats', 'bounty', 'pocket'].map(k => [k, avg(lives.map(l => l[k]))]).concat([['kills', avg(lives.map(l => l.kills * S.KILL_BOUNTY))]])),
    },
    jobs: Object.fromEntries(Object.entries(jobs).map(([t, j]) => [t, { ...j, rate: j.took ? j.done / j.took : 0, pay: S.TIERS[t].pay }])),
    drops: { ...drops, perMin: Object.fromEntries(Object.entries(drops).map(([k, v]) => [k, v / minutes])) },
  };
}

// ---------- the price list: every permanent sink, in the order a player meets it ----------
export function sinks() {
  const list = [];
  S.PLATING.forEach((p, i) => list.push({ kind: 'plating', id: `plating ${i + 1}`, salvage: p.cost, cores: 0, power: p.ar - (i ? S.PLATING[i - 1].ar : 0), after: i ? `plating ${i}` : null }));
  S.ENERGY_LEVELS.slice(1).forEach((e, i) => list.push({ kind: 'energy', id: `energy ${e.cap}`, salvage: e.salvage, cores: e.cores, after: i ? `energy ${e.cap - 1}` : null }));
  for (const [id, m] of Object.entries(S.RIG_MODS)) if (m.unlock) list.push({ kind: 'rigmod', id: `mod ${id}`, salvage: m.unlock.salvage, cores: m.unlock.cores, energy: m.cost });
  for (const sl of S.SLOTS) for (const t of [2, 3]) {   // a Mk III loadout: each slot upgraded twice
    const up = S.upgradeCost(t - 1); list.push({ kind: 'upgrade', id: `${sl} mk ${t}`, salvage: up.salvage, cores: up.cores, after: t === 3 ? `${sl} mk 2` : null });
  }
  return list;
}

// ---------- the average operator ----------
// income per run: what an average life banks, times standing pay (rank goes up with extractions and bounties), the
// daily first-out double once per `perDay` runs; cores and relics as measured. Each run the player buys
// the cheapest upgrade it can afford whose prerequisite it has. A relic is new with the chance VAULT_BIAS gives it.
export function progress(meas, { perDay = 8, cap = 5000 } = {}) {
  const left = sinks(), have = new Set(), buys = [];
  let stash = START_STASH, cores = 0, rep = 0, relics = 0, m = 0;
  const pl = meas.perLife, ext = meas.income.extracted;
  const repPer = ext * S.STANDING_REP.extract + Object.values(meas.jobs).reduce((t, j, i) => t + j.rate * (j.took / Math.max(1, meas.lives.length)) * S.STANDING_REP.bounty[i], 0);
  let archiveDone = null;
  let done = null;
  while ((left.length || archiveDone === null) && m < cap) {   // until everything is bought and the archive is full
    m++;
    const rk = S.standingRank(rep), pockets = archiveDone !== null ? S.PERKS.pockets.pay : 1;   // DEEP POCKETS: counted once the archive is full (its set could finish sooner)
    let pay = pl.salvage * rk.pay * pockets;
    if (m % perDay === 1) pay += pl.salvage * ext * rk.pay;   // the day's first extraction doubles (an average life gets out `ext` of the time)
    {   // the expected relics: each is new (VAULT_BIAS picks a missing one, else any of them) or a duplicate that pays salvage
      const missing = S.RELICS.length - relics, pNew = missing <= 0 ? 0 : Math.min(1, missing, G.TUNE.VAULT_BIAS + (1 - G.TUNE.VAULT_BIAS) * missing / S.RELICS.length);
      relics = Math.min(S.RELICS.length, relics + pl.relics * pNew); pay += pl.relics * (1 - pNew) * S.DUPE_PAY;
    }
    if (archiveDone === null && relics >= S.RELICS.length - 0.5) archiveDone = m;
    stash += pay; cores += pl.cores; rep += repPer;
    for (;;) {
      const ok = left.filter(s => (!s.after || have.has(s.after)) && s.salvage <= stash && s.cores <= cores).sort((a, b) => a.salvage - b.salvage);
      if (!ok.length) break;
      const s = ok[0]; stash -= s.salvage; cores -= s.cores; have.add(s.id); left.splice(left.indexOf(s), 1); buys.push({ ...s, run: m });
    }
    if (!left.length && done === null) done = m;
  }
  const gaps = buys.map((b, i) => b.run - (i ? buys[i - 1].run : 0));
  return { buys, gaps, done, left: left.map(s => s.id), rank: S.standingRank(rep), archiveDone, relics };
}

// ---------- retention: a cohort of players, day by day ----------
// A session is play time, not a number of runs: runs get longer or shorter as the world is tuned
export const SESSIONS = { regular: 15, casual: 11 };   // minutes of play a day (5 and 4 runs of about 3 minutes)
export const runsIn = (meas, minutes) => Math.max(1, Math.round(minutes / meas.runMin));
// Each simulated player plays `perDay` runs a day (runsIn(meas, SESSIONS[who])). Every run is a real life drawn from the
// bot runs, with its luck: a big haul, a wipe, a relic. Salvage is banked as the phone does (standing pay, the
// day's first extraction doubled, duplicates paid), relics are named the way the server names them (usually one
// you're missing) so sets really finish, and each run the player buys the cheapest permanent upgrade it can
// afford. What comes out is what a player feels: when the first reward lands, whether every day of the first week
// brings one, how close the next one is when a session ends (the "one more run" pull), and how often a whole
// session brings nothing new.
// the server's relicFor (src/server/world/index.js): with VAULT_BIAS, one you're missing from the set you're closest to
// finishing; otherwise any relic
export function nameRelic(archive, rnd, bias = G.TUNE.VAULT_BIAS) {
  const missing = S.RELICS.filter(x => !archive.has(x)), any = a => a[Math.floor(rnd() * a.length)];
  if (!missing.length || rnd() >= bias) return any(S.RELICS);
  const got = set => set.relics.filter(r => archive.has(r)).length, open = S.ARCHIVE.filter(set => got(set) < set.relics.length);
  const best = Math.max(...open.map(got));
  return any(open.filter(set => got(set) === best).flatMap(set => set.relics.filter(r => !archive.has(r))));
}
const PRINTABLE = Object.keys(S.GEAR).filter(id => S.patternNeed(id)).length;
export function cohort(meas, { players = 300, perDay = 6, days = 30, seed = 7 } = {}) {
  const rnd = S.seeded(seed), lives = meas.lives, bias = G.TUNE.VAULT_BIAS, out = [];
  for (let n = 0; n < players; n++) {
    const left = sinks(), have = new Set(), archive = new Set(), sets = new Set(), setsDone = new Set(), log = [], patterns = {}, prints = new Set(S.STARTER_BLUEPRINTS);
    let stash = START_STASH, cores = 0, rep = 0, m = 0;
    const afford = () => left.filter(s => (!s.after || have.has(s.after)) && s.salvage <= stash && s.cores <= cores);
    // how many runs of this player's average income the next purchase is away (0: affordable now)
    const nextAway = () => {
      const open = left.filter(s => !s.after || have.has(s.after)); if (!open.length) return Infinity;
      return Math.min(...open.map(s => Math.max(0, (s.salvage - stash) / meas.perLife.salvage, s.cores ? (s.cores - cores) / Math.max(1e-9, meas.perLife.cores) : 0)));
    };
    for (let d = 1; d <= days; d++) {
      const day = { buys: 0, relicsNew: 0, sets: 0, prints: 0, income: 0, firstBuy: null };
      let doubled = false;
      for (let k = 0; k < perDay; k++) {
        m++;
        const l = lives[Math.floor(rnd() * lives.length)], rk = S.standingRank(rep), pockets = sets.has('pockets') ? S.PERKS.pockets.pay : 1;
        let pay = Math.round((l.income - l.bounty - l.kills * S.KILL_BOUNTY) * rk.pay * pockets) + Math.round((l.bounty) * rk.pay) + l.kills * S.KILL_BOUNTY;
        if (l.outcome === 'out' && !doubled && pay) { doubled = true; pay += Math.round((l.salvage + l.mats) * rk.pay * pockets); }
        for (let r = 0; r < l.relics; r++) {
          const name = nameRelic(archive, rnd, bias);
          if (archive.has(name)) pay += S.DUPE_PAY;
          else {
            archive.add(name); day.relicsNew++;
            for (const set of S.ARCHIVE) if (!setsDone.has(set.name) && set.relics.every(x => archive.has(x))) { setsDone.add(set.name); sets.add(set.reward); day.sets++; log.push({ m, d, kind: 'set', id: set.reward }); }
          }
        }
        if (l.outcome === 'out') for (const id of l.carry || []) {   // extracting gear you can't craft yet adds a pattern
          if (prints.has(id)) continue;
          patterns[id] = (patterns[id] || 0) + 1;
          if (patterns[id] >= S.patternNeed(id)) { prints.add(id); day.prints++; log.push({ m, d, kind: 'print', id }); }
        }
        stash += pay; cores += l.cores; day.income += pay;
        rep += (l.outcome === 'out' ? S.STANDING_REP.extract : 0) + (l.jobTier !== undefined ? S.STANDING_REP.bounty[l.jobTier] : 0);
        for (let ok = afford(); ok.length; ok = afford()) {
          const s = ok.sort((a, b) => a.salvage - b.salvage)[0];
          stash -= s.salvage; cores -= s.cores; have.add(s.id); left.splice(left.indexOf(s), 1);
          day.buys++; day.firstBuy ??= k + 1; log.push({ m, d, kind: 'buy', id: s.id });
        }
      }
      day.away = nextAway();   // at the end of the session
      log.push({ d, kind: 'day', ...day });
    }
    out.push({ log, days: log.filter(e => e.kind === 'day'), sets: setsDone.size, archive: archive.size, bought: have.size, prints: prints.size });
  }
  const P = out, frac = f => P.filter(f).length / P.length, med = a => pct(a, 0.5);
  const firstOf = (p, f) => { const e = p.log.find(f); return e ? e.m : Infinity; };
  const dayRange = (a, b) => P.flatMap(p => p.days.slice(a - 1, b));
  const rewarded = dy => dy.buys > 0 || dy.sets > 0 || dy.prints > 0;   // a permanent upgrade, a finished set (a new build or perk) or a new blueprint
  return {
    players: P.length, perDay, days, roster: P,   // roster: every player's log (buys, sets, blueprints, day by day)
    firstBuy: P.map(p => firstOf(p, e => e.kind === 'buy')),                       // runs until the first permanent upgrade
    session1Buys: med(P.map(p => p.days[0].buys)),                                   // upgrades in the first session
    firstSetDay: med(P.map(p => { const e = p.log.find(e => e.kind === 'set'); return e ? e.d : Infinity; })),   // the first new build
    week1Rewarded: avg(dayRange(1, 7).map(dy => rewarded(dy) ? 1 : 0)),             // share of first-week days that bring an upgrade, set or blueprint
    weekly: Array.from({ length: Math.floor(days / 7) }, (_, w) => avg(dayRange(w * 7 + 1, w * 7 + 7).map(dy => rewarded(dy) ? 1 : 0))),   // the same, week by week
    week1Days: med(P.map(p => p.days.slice(0, 7).filter(rewarded).length)),
    dry: avg(dayRange(1, days).map(dy => (rewarded(dy) || dy.relicsNew) ? 0 : 1)),  // whole sessions with nothing new at all
    pull: avg(dayRange(1, 14).map(dy => dy.away <= perDay / 2 ? 1 : 0)),            // sessions that end with the next upgrade within half a session
    awayMed: med(dayRange(1, 14).map(dy => dy.away)),
    bust: (() => { const inc = dayRange(1, days).map(dy => dy.income), a = avg(inc); return inc.filter(v => v < 0.25 * a).length / inc.length; })(),   // sessions that pay under a quarter of the usual
    setsBy: d => med(P.map(p => p.log.filter(e => e.kind === 'set' && e.d <= d).length)),
    boughtBy: d => med(P.map(p => p.log.filter(e => e.kind === 'buy' && e.d <= d).length)),
    stillGoing: frac(p => p.bought < sinks().length || p.archive < S.RELICS.length || p.prints < PRINTABLE),
    printsBy: d => med(P.map(p => p.log.filter(e => e.kind === 'print' && e.d <= d).length)),   // after `days`, most players still have something to chase
    // lives that pay twice the average life: the big win that brings people back. Against the average, not the median:
    // about half of lives are downed for next to nothing, so the median sits on the cliff between a wipe and a haul and
    // "3x the median" only counted extractions
    jackpot: (() => { const a = avg(meas.lives.map(l => l.income)); return meas.lives.filter(l => l.income >= 2 * a).length / meas.lives.length; })(),
  };
}

// how many runs of average income each sink costs, by its scarcer currency
export const runsFor = (s, pl) => Math.max(s.salvage / Math.max(1e-9, pl.salvage), s.cores ? s.cores / Math.max(1e-9, pl.cores) : 0);

// the two currencies: runs of average income to pay every sink's salvage, and every sink's Seal Cores. Far apart,
// one currency stops mattering (piles up unspent) while the other is the whole grind
export function poles(pl) {
  const all = sinks(), salvage = all.reduce((t, s) => t + s.salvage, 0), cores = all.reduce((t, s) => t + s.cores, 0);
  return { salvage: salvage / pl.salvage, cores: cores / Math.max(1e-9, pl.cores), salvageTotal: salvage, coresTotal: cores };
}

// what a Seal Core is worth in salvage, by the Workshop's own prices: the mean exchange rate of the sinks that ask for both
export const coreValue = () => { const r = sinks().filter(s => s.cores).map(s => s.salvage / s.cores); return r.reduce((a, v) => a + v, 0) / r.length; };

// what opening a crate and cracking a vault is worth on average (salvage, fenced gear and mods, named materials, cores,
// relics as duplicates): a vault takes VAULT_TIME to crack instead of SEARCH_TIME, is loud, and is guarded
export function cacheValue() {
  const T = G.TUNE, mid = ([a, b]) => (a + b) / 2;
  const loot = G.LOOT;
  const gear = loot.reduce((t, k) => t + S.fencePrice(k), 0) / loot.length;
  const mods = Object.values(S.MODS), mod = mods.reduce((t, m) => t + m.cost, 0) / mods.length;   // what a mod saves you at Bea's Bench
  const mat = S.CRATE_MATS.reduce((t, id) => t + S.MATERIALS[id].value, 0) / S.CRATE_MATS.length;
  const crate = mid(T.CRATE_SALVAGE) + T.GEAR_CHANCE * gear + T.MAT_CHANCE * mat + T.MOD_CHANCE * mod;
  const vault = mid(T.VAULT_SALVAGE) + gear + mat + mod + coreValue() + S.DUPE_PAY;
  return { crate, vault, crateRate: crate / 1, vaultRate: vault / T.VAULT_TIME, gear, mat, mod };
}

// once everything permanent is bought: what a launch still costs (a paid build at the best discount reached, two
// gun mods at Bea's Bench) against what a run brings in at the best pay. Without a sink left, salvage piles up
// and stops meaning anything
export function endgame(meas, rank = S.STANDING_RANKS[S.STANDING_RANKS.length - 2]) {
  const paid = G.PAID, pts = rank.need;
  const build = paid.reduce((t, k) => t + S.buildCost(k, pts), 0) / paid.length;
  const mods = Object.values(S.MODS), mod = mods.reduce((t, m) => t + m.cost, 0) / mods.length;
  const cost = build + 2 * mod, income = meas.perLife.salvage * rank.pay * S.PERKS.pockets.pay + meas.perLife.relics * S.DUPE_PAY;
  return { cost, income, share: cost / income, build, mod };
}

// ---------- the report ----------
export function economyReport(meas, pad = '') {
  const r = [], I = meas.income, pl = meas.perLife, d = meas.drops.perMin, f = v => Math.round(v);
  r.push(`income a run   mean ${f(I.mean)}, median ${f(I.median)}, 90% ${f(I.p90)} salvage; got out ${(100 * I.extracted).toFixed(0)}% (those brought ${f(I.outMean)}, the downed ${f(I.downMean)})`);
  r.push(`  from         ` + Object.entries(pl.bySource).map(([k, v]) => `${k} ${f(v)}`).join(', ') + `; gear worth ${f(pl.gear)} if fenced`);
  r.push(`  spread       gini ${I.gini.toFixed(2)} (target 0.35-0.80), top 10% of runs take ${(100 * I.top10).toFixed(0)}% (target under 55%), nothing at all ${(100 * I.zero).toFixed(0)}% (target under 60%)`);
  r.push(`scarcity       a run brings ${pl.cores.toFixed(2)} Seal Cores, ${pl.relics.toFixed(2)} relics; the city has ${meas.drops.crates} crates and ${meas.drops.vaults} vaults; a minute, ${d.sentries.toFixed(1)} sentries go down, a Warden ${(60 * d.wardens).toFixed(1)} an hour`);
  r.push(`a run          ${meas.runMin.toFixed(1)} minutes with the launch screen; ${f(meas.perHour)} salvage an hour of play`);
  r.push(`bounties       ` + Object.values(meas.jobs).map((j, i) => `${S.TIERS[i].name} ${j.pay}: done ${(100 * j.rate).toFixed(0)}% of ${j.took} (worth ${f(j.pay * j.rate)})`).join(', '));
  const P = progress(meas);
  r.push(`the loop       first buy at run ${P.buys[0]?.run ?? '-'} (${P.buys[0]?.id ?? '-'}), everything at run ${P.done ?? `>${5000} (left: ${P.left.join(', ')})`} (~${P.done ? (P.done * meas.runMin / 60).toFixed(0) : '?'} h), archive full at ${P.archiveDone ?? '-'}, standing ${P.rank.name}`);
  r.push(`  cadence      gaps between buys (runs): ${P.gaps.join(' ')}`);
  const pp = poles(pl), eg = endgame(meas), cv = cacheValue();
  r.push(`  currencies   every sink's salvage (${pp.salvageTotal}) takes ${pp.salvage.toFixed(0)} runs, its Seal Cores (${pp.coresTotal}) ${pp.cores.toFixed(0)} (target: within 2.5x of each other); a core is worth ~${f(coreValue())} salvage`);
  r.push(`  endgame      a launch still costs ${f(eg.cost)} of a run's ${f(eg.income)} (${(100 * eg.share).toFixed(0)}%, target 20%-80%)`);
  r.push(`  caches       a crate is worth ~${f(cv.crate)} (${f(cv.crateRate)}/s searching), a vault ~${f(cv.vault)} (${f(cv.vaultRate)}/s, target at least 1.5x a crate's rate)`);
  for (const [who, mins] of Object.entries(SESSIONS)) {
    const perDay = runsIn(meas, mins);
    const c = cohort(meas, { perDay }), fb = [...c.firstBuy].sort((x, y) => x - y);
    r.push(`retention      ${who} (${mins} minutes a day: ${perDay} runs, ${c.players} players): first upgrade at run ${fb[fb.length >> 1]} (90% by ${fb[Math.floor(fb.length * 0.9)]}), ${c.session1Buys} in the first session; first new build on day ${c.firstSetDay}`);
    r.push(`  days         with a reward (upgrade, set or blueprint) by week: ${c.weekly.map(v => `${(100 * v).toFixed(0)}%`).join(' ')}; sessions ending within half a session of the next upgrade ${(100 * c.pull).toFixed(0)}%`);
    r.push(`  dry & bust   sessions with nothing new ${(100 * c.dry).toFixed(0)}%, paying under a quarter of the usual ${(100 * c.bust).toFixed(0)}%; by day 7/14/30: ${[7, 14, 30].map(d => `${c.boughtBy(d)} upgrades, ${c.setsBy(d)} sets, ${c.printsBy(d)} blueprints`).join(' / ')}`);
  }
  r.push(`  big wins     ${(100 * cohort(meas, { players: 1 }).jackpot).toFixed(0)}% of runs pay 2x the average run (target 10%-35%)`);
  r.push(`  each sink    runs of average income: ` + sinks().map(s => `${s.id} ${runsFor(s, pl).toFixed(1)}`).join(', '));
  return r.map(l => pad + l);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mins, seed, size, rigs] = process.argv.slice(2).map(Number);
  const meas = await measure({ minutes: mins || 30, seed: seed || 1, size: size || undefined, rigs: rigs || undefined });
  console.log(`${meas.lives.length} bot runs in ${meas.minutes} minutes of the world${process.env.TUNE ? `, tune ${process.env.TUNE}` : ''}`);
  for (const l of economyReport(meas)) console.log(l);
  process.exit(0);
}
