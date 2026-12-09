// Economy balance: what a match pays, what everything costs, and how long the loop lasts.
//
// Two halves:
//  - measure(): plays whole bot matches (as tools/balance.js does) and counts every source of income the way the phone
//    banks it (src/client/main.js bank(): extracted salvage and named materials, bounties, kill bounties, the safe
//    pocket, relics, Seal Cores, gear you could fence), per life and per match, plus how scarce each drop is.
//  - progress(): an "average operator" model on top of those numbers: start with the new-operator stash, play match
//    after match at the measured average income, buy the cheapest permanent upgrade you can afford, and see when each
//    purchase lands. That gives the reward cadence (how often something new happens), the first purchase (the hook) and
//    how long it takes to finish everything (the tail).
//
// Run: node tools/economy.js [matches] [first seed]      (npm run economy -- 30)
// The targets the report marks are the ones test/economy.test.js checks.
import { pathToFileURL } from 'node:url';
import * as G from '../src/server/match/index.js';
import * as S from '../src/shared/sim.js';

export const START_STASH = 100;   // a new operator's stash (src/client/main.js)
export const MATCH_MIN = (G.LOBBY + G.GATES + G.BETWEEN) / 60;   // minutes of real time per match, lobby and results included

const avg = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
export const gini = a => {   // 0: everyone gets the same; 1: one gets it all
  const s = [...a].sort((x, y) => x - y), n = s.length, tot = s.reduce((t, v) => t + v, 0);
  if (!n || !tot) return 0;
  return s.reduce((g, v, i) => g + (2 * (i + 1) - n - 1) * v, 0) / (n * tot);
};
const fenceOf = (kit, tiers) => S.SLOTS.reduce((t, sl) => t + (kit && kit[sl] ? S.fencePrice(kit[sl]) * (1 + 0.5 * (S.clampTier((tiers || {})[sl]) - 1)) : 0), 0);

// ---------- measuring: whole bot matches ----------
export async function measure({ matches = 20, seed = 1 } = {}) {
  await G.init();
  const lives = [], perMatch = [], jobs = { 0: { took: 0, done: 0 }, 1: { took: 0, done: 0 }, 2: { took: 0, done: 0 } };
  const drops = { crates: 0, cratesOpened: 0, vaults: 0, vaultsOpened: 0, sentries: 0, wardens: 0, relicsOut: 0, coresOut: 0, matsOut: 0, gearOut: 0 };
  for (let m = 0; m < matches; m++) {
    const g = G.createMatch({ seed: seed + m }); g.syncBots(); g.newMatch();
    const life = {}, L = id => (life[id] ??= { salvage: 0, mats: 0, bounty: 0, kills: 0, relics: 0, cores: 0, gear: 0, pocket: 0, outcome: 'down', side: g.players[id]?.side, build: g.players[id]?.build });
    for (const p of Object.values(g.players)) { L(p.id); if (p.job) jobs[p.job.tier].took++; }
    drops.crates += g.crates.filter(c => !c.vault).length; drops.vaults += g.crates.filter(c => c.vault).length;
    while (g.phase === 'live' && g.time < G.GATES + 5) {
      g.update();
      for (const e of g.events) {
        if (e[0] === 'e') {   // extracted: salvage, relics, carry, mats, tiers, cores
          const l = L(e[1]), p = g.players[e[1]];
          l.outcome = 'out'; l.salvage += e[2]; l.relics += (e[3] || []).length; l.cores += +e[7] || 0;
          l.mats += (e[5] || []).reduce((t, id) => t + S.matPay(id, p.side), 0);
          l.gear += fenceOf(e[4], e[6]);
          drops.relicsOut += (e[3] || []).length; drops.matsOut += (e[5] || []).length; drops.coresOut += +e[7] || 0;
          drops.gearOut += S.SLOTS.filter(sl => e[4] && e[4][sl] && !S.SIDEARMS.includes(e[4][sl])).length;
        } else if (e[0] === 'k') {   // the safe pocket, going down
          const l = L(e[1]), p = g.players[e[1]];
          l.pocket += (e[2] || 0) + (e[4] || []).reduce((t, id) => t + S.matPay(id, p.side), 0); l.relics += (e[3] || []).length;
        } else if (e[0] === 'J') L(e[1]).bounty += e[2];
        else if (e[0] === 'x' && e[3] && g.players[e[3]]) L(e[3]).kills++;
        else if (e[0] === 'X') { drops.sentries++; if (e[5]) drops.wardens++; }
      }
    }
    drops.cratesOpened += g.crates.filter(c => c.open && !c.vault).length; drops.vaultsOpened += g.crates.filter(c => c.open && c.vault).length;
    for (const p of Object.values(g.players)) if (p.job && p.jobDone) jobs[p.job.tier].done++;
    let tot = 0;
    for (const l of Object.values(life)) {
      l.income = l.salvage + l.mats + l.bounty + l.kills * S.KILL_BOUNTY + l.pocket;   // salvage into the stash (before standing, perks, daily x2)
      tot += l.income; lives.push(l);
    }
    perMatch.push(tot);
    g.dispose();
  }
  const inc = lives.map(l => l.income), out = lives.filter(l => l.outcome === 'out');
  return {
    matches, lives,
    income: { mean: avg(inc), median: pct(inc, 0.5), p90: pct(inc, 0.9), gini: gini(inc), zero: lives.filter(l => l.income === 0).length / lives.length,
      top10: (() => { const s = [...inc].sort((a, b) => b - a); return s.slice(0, Math.ceil(s.length / 10)).reduce((t, v) => t + v, 0) / Math.max(1, s.reduce((t, v) => t + v, 0)); })(),
      extracted: out.length / lives.length, outMean: avg(out.map(l => l.income)), downMean: avg(lives.filter(l => l.outcome !== 'out').map(l => l.income)) },
    perLife: {   // what an average life brings home, by currency
      salvage: avg(inc), cores: avg(lives.map(l => l.cores)), relics: avg(lives.map(l => l.relics)), gear: avg(lives.map(l => l.gear)),
      bySource: Object.fromEntries(['salvage', 'mats', 'bounty', 'pocket'].map(k => [k, avg(lives.map(l => l[k]))]).concat([['kills', avg(lives.map(l => l.kills * S.KILL_BOUNTY))]])),
    },
    jobs: Object.fromEntries(Object.entries(jobs).map(([t, j]) => [t, { ...j, rate: j.took ? j.done / j.took : 0, pay: S.TIERS[t].pay }])),
    drops: { ...drops, perMatch: Object.fromEntries(Object.entries(drops).map(([k, v]) => [k, v / matches])) },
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
// income per match: what an average life banks, times standing pay (rank goes up with extractions and bounties), the
// daily first-out double once per `perDay` matches; cores and relics as measured. Each match the player buys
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
      const s = ok[0]; stash -= s.salvage; cores -= s.cores; have.add(s.id); left.splice(left.indexOf(s), 1); buys.push({ ...s, match: m });
    }
    if (!left.length && done === null) done = m;
  }
  const gaps = buys.map((b, i) => b.match - (i ? buys[i - 1].match : 0));
  return { buys, gaps, done, left: left.map(s => s.id), rank: S.standingRank(rep), archiveDone, relics };
}

// how many matches of average income each sink costs, by its scarcer currency
export const matchesFor = (s, pl) => Math.max(s.salvage / Math.max(1e-9, pl.salvage), s.cores ? s.cores / Math.max(1e-9, pl.cores) : 0);

// the two currencies: matches of average income to pay every sink's salvage, and every sink's Seal Cores. Far apart,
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
  const loot = Object.keys(S.GEAR).filter(k => !S.SIDEARMS.includes(k) && !S.GEAR[k].boss);
  const gear = loot.reduce((t, k) => t + S.fencePrice(k), 0) / loot.length;
  const mods = Object.values(S.MODS), mod = mods.reduce((t, m) => t + m.cost, 0) / mods.length;   // what a mod saves you at Bea's Bench
  const mat = S.CRATE_MATS.reduce((t, id) => t + S.MATERIALS[id].value, 0) / S.CRATE_MATS.length;
  const crate = mid(T.CRATE_SALVAGE) + T.GEAR_CHANCE * gear + T.MAT_CHANCE * mat + T.MOD_CHANCE * mod;
  const vault = mid(T.VAULT_SALVAGE) + gear + mat + mod + coreValue() + S.DUPE_PAY;
  return { crate, vault, crateRate: crate / 1, vaultRate: vault / T.VAULT_TIME, gear, mat, mod };
}

// once everything permanent is bought: what a launch still costs (a paid build at the best discount reached, two
// gun mods at Bea's Bench) against what a match brings in at the best pay. Without a sink left, salvage piles up
// and stops meaning anything
export function endgame(meas, rank = S.STANDING_RANKS[S.STANDING_RANKS.length - 2]) {
  const paid = Object.keys(S.BUILDS).filter(k => S.BUILDS[k].cost), pts = rank.need;
  const build = paid.reduce((t, k) => t + S.buildCost(k, pts), 0) / paid.length;
  const mods = Object.values(S.MODS), mod = mods.reduce((t, m) => t + m.cost, 0) / mods.length;
  const cost = build + 2 * mod, income = meas.perLife.salvage * rank.pay * S.PERKS.pockets.pay + meas.perLife.relics * S.DUPE_PAY;
  return { cost, income, share: cost / income, build, mod };
}

// ---------- the report ----------
export function economyReport(meas, pad = '') {
  const r = [], I = meas.income, pl = meas.perLife, d = meas.drops.perMatch, f = v => Math.round(v);
  r.push(`income a life  mean ${f(I.mean)}, median ${f(I.median)}, 90% ${f(I.p90)} salvage; got out ${(100 * I.extracted).toFixed(0)}% (those brought ${f(I.outMean)}, the downed ${f(I.downMean)})`);
  r.push(`  from         ` + Object.entries(pl.bySource).map(([k, v]) => `${k} ${f(v)}`).join(', ') + `; gear worth ${f(pl.gear)} if fenced`);
  r.push(`  spread       gini ${I.gini.toFixed(2)} (target 0.35-0.80), top 10% of lives take ${(100 * I.top10).toFixed(0)}% (target under 55%), nothing at all ${(100 * I.zero).toFixed(0)}% (target under 60%)`);
  r.push(`scarcity       a life brings ${pl.cores.toFixed(2)} Seal Cores, ${pl.relics.toFixed(2)} relics; a match has ${d.crates.toFixed(1)} crates, ${d.vaults.toFixed(1)} vaults (${(100 * meas.drops.vaultsOpened / Math.max(1, meas.drops.vaults)).toFixed(0)}% cracked), ${d.sentries.toFixed(1)} sentries downed, a Warden ${(100 * d.wardens).toFixed(0)}% of matches`);
  r.push(`bounties       ` + Object.values(meas.jobs).map((j, i) => `${S.TIERS[i].name} ${j.pay}: done ${(100 * j.rate).toFixed(0)}% of ${j.took} (worth ${f(j.pay * j.rate)})`).join(', '));
  const P = progress(meas);
  r.push(`the loop       first buy at match ${P.buys[0]?.match ?? '-'} (${P.buys[0]?.id ?? '-'}), everything at match ${P.done ?? `>${5000} (left: ${P.left.join(', ')})`} (~${P.done ? (P.done * MATCH_MIN / 60).toFixed(0) : '?'} h), archive full at ${P.archiveDone ?? '-'}, standing ${P.rank.name}`);
  r.push(`  cadence      gaps between buys (matches): ${P.gaps.join(' ')}`);
  const pp = poles(pl), eg = endgame(meas), cv = cacheValue();
  r.push(`  currencies   every sink's salvage (${pp.salvageTotal}) takes ${pp.salvage.toFixed(0)} matches, its Seal Cores (${pp.coresTotal}) ${pp.cores.toFixed(0)} (target: within 2.5x of each other); a core is worth ~${f(coreValue())} salvage`);
  r.push(`  endgame      a launch still costs ${f(eg.cost)} of a match's ${f(eg.income)} (${(100 * eg.share).toFixed(0)}%, target 20%-80%)`);
  r.push(`  caches       a crate is worth ~${f(cv.crate)} (${f(cv.crateRate)}/s searching), a vault ~${f(cv.vault)} (${f(cv.vaultRate)}/s, target at least 1.5x a crate's rate)`);
  r.push(`  each sink    matches of average income: ` + sinks().map(s => `${s.id} ${matchesFor(s, pl).toFixed(1)}`).join(', '));
  return r.map(l => pad + l);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const meas = await measure({ matches: +process.argv[2] || 30, seed: +process.argv[3] || 1 });
  console.log(`${meas.matches} matches of ${G.RAIDERS} bots${process.env.TUNE ? `, tune ${process.env.TUNE}` : ''}`);
  for (const l of economyReport(meas)) console.log(l);
  process.exit(0);
}
