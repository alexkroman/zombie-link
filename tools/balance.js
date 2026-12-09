// Balance: plays whole matches of bots (no people) as fast as the CPU allows and reports how long
// matches last, how many drones are still up over time, how drones go down, and which gear wins.
// measure() plays the matches, pacing() boils them down to the numbers test/pacing.test.js checks, balanceReport() prints it all.
// Run: node tools/balance.js [matches] [first seed]   (match m uses seed + m, so any match can be replayed)
// Tune without editing code: TUNE='{"BOT_CALM":[90,120]}' node tools/balance.js; '{"PEOPLE":true}' approximates a room of people.
import { pathToFileURL } from 'node:url';
import * as G from '../src/server/match/index.js';
import * as S from '../src/shared/sim.js';
import { liftReport, liftScores } from './lift.js';
import { runDuels, duelReport } from './duels.js';
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
const inc = (o, k) => { o[k] = (o[k] || 0) + 1; };
const top = (o, show, n = Infinity) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${show(v)}`).join(', ');
const fmt = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const HZ = Math.round(1000 / G.TICK);   // steps a second (TICK is ms per step)
const NEAR = Math.min(S.VIEW.short, S.VIEW.long) / 2;   // a rig this close is on screen on every device
const REACH = Math.max(...Object.values(G.GEAR).filter(g => g.slot === 'weapon').map(g => g.range));   // the longest gun
const GATES = G.TUNE.GATES;   // seconds until the gates close and the match is over


export async function measure({ matches: N = 40, seed: SEED = 1 } = {}) {
  await G.init();
  const checks = [30, 60, 90, 120, 150, 180], lens = [], firstKill = [];
  const aliveAt = Object.fromEntries(checks.map(t => [t, []]));
  const lifts = [], stepMs = [], paceStats = { bins: [], peaks: [], maxAtk: [], atkSamples: 0, atk2: 0, atk3: 0, phases: {} };   // every called lift (tools/lift.js); how long each step took; intensity curve & pacing
  const card = { rays: [], first: [], contact: [], crates: 0, samples: 0, cross: [], ttk: [] }, loot = { cv: [], byDistrict: {}, opened: [], left: [], lives: [] };   // the loot scorecard   // the space scorecard
  const atPad = { downed: 0, out: 0 }, out = { extracted: 0, won: 0, downed: 0 }, banked = [], how = { gun: 0, gates: 0, seal: 0 }, seal = { downed: 0, full: 0, lives: 0 }, byWeapon = {}, wins = {}, held = {}, placeBy = {};   // placeBy: gear -> places of drones that had it
  for (let m = 0; m < N; m++) {
    const g = G.createMatch({ seed: SEED + m }); g.syncBots(); g.newMatch();
    let fk = null, ticks = 0;
    { // sightlines: from open ground, 16 directions, to the first wall or the map edge
      const half = g.size / 2, inW = (x, y) => g.walls.some(w => x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h);
      const rand = S.seeded(SEED + m);
      card.cross.push(g.size / S.SPEED);
      // how evenly the crates are spread: crates in each of a 4x4 grid of the map (coefficient of variation: 0 is perfectly even)
      const cells = new Array(16).fill(0);
      for (const c of g.crates) { cells[Math.min(3, Math.floor((c.x + half) / g.size * 4)) * 4 + Math.min(3, Math.floor((c.y + half) / g.size * 4))]++; inc(loot.byDistrict, g.districtAt(c)); }
      const mean = cells.reduce((a, v) => a + v, 0) / 16; loot.cv.push(Math.sqrt(cells.reduce((a, v) => a + (v - mean) ** 2, 0) / 16) / mean);
      for (let i = 0; i < 200; i++) {
        const x = (rand() * 2 - 1) * half * 0.9, y = (rand() * 2 - 1) * half * 0.9; if (inW(x, y)) continue;
        for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; let d = 0; while (d < 1500) { d += 10; const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; if (Math.abs(px) > half || Math.abs(py) > half || inW(px, py)) break; } card.rays.push(d); }
      }
    }
    const met = {}, near = {}, fight = {};   // fight: victim -> [first hit, last hit] of the current exchange, by anyone
    while (g.phase === 'live' && g.time < GATES + 5) {
      const t0 = performance.now(); g.update(); stepMs.push(performance.now() - t0); ticks++; loot.lives.push(...g.takeLives()); lifts.push(...g.takeCalls());
      for (const e of g.events) if (e[0] === 'h' && e[3]) {   // a hit: a new exchange if nobody had hit this victim for 3 s
        const k = e[4], f = fight[k];
        if (!f || g.time - f[1] > 3) fight[k] = [g.time, g.time]; else f[1] = g.time;
      }
      for (const e of g.events) if (e[0] === 'X') seal.downed++;
      for (const e of g.events) if (e[0] === 'x') {
        if (e[3] && fight[e[4]]) card.ttk.push(g.time - fight[e[4]][0]);   // first hit to downed   // a drone went down: e[3] is who shot it (0 for the gates)
        const killer = e[3] && g.players[e[3]];
        if (g.pads.some(d => d.open && Math.hypot(d.x - e[1], d.y - e[2]) < G.PAD_R * 2)) atPad.downed++;   // on or next to an open pad
        if (killer) { how.gun++; inc(byWeapon, killer.kit.weapon); fk ??= g.time; } else if (e[3]) how.seal++; else how.gates++;
      }
      if (ticks % 6 === 0) {   // every 6 steps: who has company, and who has nothing to do
        const rs = Object.values(g.players).filter(p => p.state === 'in');
        for (const p of rs) {
          const close = (x, y) => Math.abs(x - p.x) < NEAR && Math.abs(y - p.y) < NEAR;
          const rig = rs.some(o => o !== p && close(o.x, o.y));
          if (rig) { near[p.id] = (near[p.id] || 0) + 6 / HZ; met[p.id] ??= g.time; }
          card.samples++;
          card.crates += g.crates.filter(c => !c.open && close(c.x, c.y)).length;
        }
      }
      if (ticks % HZ === 0 && aliveAt[ticks / HZ]) aliveAt[ticks / HZ].push(g.info().alive);
    }
    for (const t of checks) if (aliveAt[t].length <= m) aliveAt[t].push(t <= g.time ? g.info().alive : 0);   // the match ended before then
    for (const id in g.players) { card.first.push(met[id] ?? g.time); card.contact.push(near[id] || 0); }
    loot.opened.push(g.crates.filter(c => c.open).length / g.crates.length); loot.left.push(g.items.filter(it => it.k === 'g').length);
    lens.push(g.time); firstKill.push(fk ?? g.time);
    for (const p of Object.values(g.players)) if (p.place) {
      for (const k of [p.kit.weapon, p.kit.armor || 'no armor', p.kit.gadget || 'no gadget']) (placeBy[k] ??= []).push(p.place);
      for (const m of p.kit.mods || []) (placeBy['mod:' + m] ??= []).push(p.place);
    }
    for (const mRec of g.takeMatches()) if (mRec.curve) paceStats.peaks.push(mRec.peaks || 0);
    { const pc = g.pace;
      paceStats.maxAtk.push(pc.maxAtk); paceStats.atkSamples += pc.atkSamples; paceStats.atk2 += pc.atk2; paceStats.atk3 += pc.atk3;
      pc.bins.forEach((b, i) => {
        const t = (paceStats.bins[i] ??= { sum: 0, n: 0, hits: 0, rigHits: 0, sealHits: 0, downs: 0, combat: 0, activeM: 0 });
        if (b.n) { t.sum += b.sum / b.n; t.n++; t.activeM++; }
        t.hits += b.hits; t.rigHits += b.rigHits || 0; t.sealHits += b.sealHits; t.downs += b.downs; t.combat += b.n ? b.combat / b.n : 0;
        for (const [ph, cnt] of Object.entries(b.phases)) paceStats.phases[ph] = (paceStats.phases[ph] || 0) + cnt;
      });
    }
    for (const p of Object.values(g.players)) {   // how each drone's match ended
      if (p.state === 'out' && p.place !== 1) atPad.out++;
      if (p.place === 1) out.won++; else if (p.state === 'out') out.extracted++; else out.downed++;
      if (p.state === 'out') banked.push(p.banked);
    }
    const w = Object.values(g.players).find(p => p.place === 1);
    if (w) { inc(wins, `${w.kit.weapon}${w.kit.armor ? '+' + w.kit.armor : ''}`); inc(held, w.kit.weapon); }
    g.dispose();   // frees the match's physics world and navmesh
  }
  return { N, SEED, checks, lens, firstKill, aliveAt, lifts, stepMs, paceStats, card, loot, atPad, out, banked, how, seal, byWeapon, wins, held, placeBy };
}

// the report: every number, with its target where it has one
export function balanceReport(meas) {
  const { N, SEED, checks, lens, firstKill, aliveAt, lifts, stepMs, paceStats, card, loot, atPad, out, banked, how, seal, byWeapon, wins, held, placeBy } = meas;
  const lines = [];
  lines.push(`${N} matches of ${G.RAIDERS} bots, seeds ${SEED}-${SEED + N - 1}${process.env.TUNE ? `, tune ${process.env.TUNE}` : ''}`);
  lines.push(`match length   median ${fmt(pct(lens, 0.5))}  (10% ${fmt(pct(lens, 0.1))}, 90% ${fmt(pct(lens, 0.9))})`);
  const drones = out.extracted + out.won + out.downed;
  lines.push(`drones         extracted ${(100 * out.extracted / drones).toFixed(0)}%, last standing ${(100 * out.won / drones).toFixed(0)}%, downed ${(100 * out.downed / drones).toFixed(0)}%   salvage out: median ${pct(banked, 0.5)}`);
  lines.push(`at the pads     ${atPad.out} drones got out, ${atPad.downed} went down on or next to an open pad`);
  lines.push(`first kill     median ${fmt(pct(firstKill, 0.5))}`);
  lines.push(`still up       ` + checks.map(t => `${fmt(t)}: ${avg(aliveAt[t]).toFixed(1)}`).join('   '));
  const downs = how.gun + how.gates + how.seal;
  lines.push(`downed by      rigs ${(100 * how.gun / downs).toFixed(0)}%, the Seal's sentries ${(100 * how.seal / downs).toFixed(0)}%, caught when the gates closed ${(100 * how.gates / downs).toFixed(0)}%`);
  lines.push('the lift'); for (const l of liftReport(lifts, '  ', true)) lines.push(l);
  lines.push(`the Seal       ${(seal.downed / N).toFixed(1)} sentries downed a match; lives ending with a full bag ${(100 * loot.lives.filter(l => S.bagUsed(l.salvage, l.relics) >= S.BAG).length / Math.max(1, loot.lives.length)).toFixed(0)}%`);
  { const L = loot.lives, full = L.filter(l => l.full !== null), pc = f => `${(100 * L.filter(f).length / Math.max(1, L.length)).toFixed(0)}%`;
    lines.push(`the bag        filled ${pc(l => l.full !== null)} of lives, at median ${fmt(pct(full.map(l => l.full), 0.5) || 0)}; left salvage in a crate ${pc(l => l.spilled > 0)}; vaults opened ${pc(l => l.vaults > 0)} of lives`);
    lines.push(`               hurt by the Seal ${pc(l => l.sealTaken > 0)} of lives; called a lift ${pc(l => l.called > 0)}; downed kept a relic ${pc(l => l.pocket === 'relic')}, salvage ${pc(l => l.pocket > 0)}`); }
  lines.push(`gun kills by   ` + top(byWeapon, v => `${(100 * v / how.gun).toFixed(0)}%`));
  lines.push(`winner's gun   ` + top(held, v => v));
  lines.push(`winner's kit   ` + top(wins, v => v, 6));
  lines.push('gear, by the average place of drones that had it when they went down or won (1 is best):');
  for (const [k, a, place] of Object.entries(placeBy).map(([k, a]) => [k, a, avg(a)]).sort((x, y) => x[2] - y[2]))
    lines.push(`  ${k.padEnd(10)} place ${place.toFixed(1)}   wins ${(100 * a.filter(v => v === 1).length / a.length).toFixed(0).padStart(3)}%   (${a.length} drones)`);
  const share = (a, f) => (100 * a.filter(f).length / a.length).toFixed(0);
  lines.push(`space (on screen = within ${NEAR} on both axes, longest gun ${REACH}):`);
  lines.push(`  crossing the map   ${pct(card.cross, 0.5).toFixed(0)} s of walking`);
  // how fast a rig feels: speed against what you see and against the shots. For comparison, surviv.io (its open
  // recreation, survev: shared/gameConfig.ts) walks 12 units/s with a radius of 1, a phone seeing ~32 units each side, and
  // bullets at 85-120 units/s: ~5.3 s to cross the short side of the screen, 6 body widths a second, shots 7-10x as fast as you
  const spd = S.SPEED, shots = Object.values(S.GEAR).filter(g => g.slot === 'weapon').map(g => g.speed / spd).sort((a, b) => a - b);
  lines.push(`  rig speed          ${spd} units/s: crosses the screen's short side in ${(S.VIEW.short / spd).toFixed(1)} s (surviv.io on a phone ~5.3), ${(spd / (2 * S.RAIDER_R)).toFixed(1)} body widths a second (~6); shots ${shots[0].toFixed(1)}-${shots[shots.length - 1].toFixed(1)}x as fast as a rig (~7-10)`);
  lines.push(`  first rig seen     median ${fmt(pct(card.first, 0.5))}   (target 0:15-0:30)`);
  lines.push(`  rigs on screen     median ${pct(card.contact, 0.5).toFixed(0)} s a match`);
  lines.push(`  shut crates        ${(card.crates / card.samples).toFixed(1)} on screen on average`);
  lines.push(`  time to kill      median ${pct(card.ttk, 0.5).toFixed(1)} s from the first hit of the exchange to downed (10% ${pct(card.ttk, 0.1).toFixed(1)}, 90% ${pct(card.ttk, 0.9).toFixed(1)})   (target 0.5-1.5)`);
  const paper = hp => Object.entries(G.GEAR).filter(([, w]) => w.slot === 'weapon').map(([k, w]) => {   // every shot lands, every pellet too
    const per = w.dmg * G.TUNE.DMG * (w.pellets || 1); return `${k} ${((Math.ceil(hp / per) - 1) / w.rate).toFixed(1)}`; }).join(', ');
  lines.push(`  on paper (s)      no armor: ${paper(100)}`);
  lines.push(`                    +30 armor: ${paper(130)}`);
  lines.push(`  sightlines         median ${pct(card.rays, 0.5)}; under 190: ${share(card.rays, v => v < 190)}%; past the longest gun: ${share(card.rays, v => v > REACH)}%`);
  const L = loot.lives, got = l => l.outcome === 'out' || l.outcome === 'won', pctOf = (a, f) => `${(100 * a.filter(f).length / Math.max(1, a.length)).toFixed(0)}%`;
  const med = a => { a = a.filter(v => v !== null && v !== undefined); return a.length ? pct(a, 0.5) : NaN; };
  lines.push('loot:');
  lines.push(`  spread            crates across a 4x4 grid vary by ${(100 * avg(loot.cv)).toFixed(0)}% (0 is perfectly even; target under 40%); by district ${top(loot.byDistrict, v => `${(100 * v / Object.values(loot.byDistrict).reduce((a, b) => a + b, 0)).toFixed(0)}%`)}`);
  lines.push(`  first crate       median ${fmt(med(L.map(l => l.firstCrate)))} into a life (target under 0:20); never opened one ${pctOf(L, l => !l.crates)}`);
  lines.push(`  first upgrade     median ${fmt(med(L.map(l => l.firstEquip)))}; never swapped gear ${pctOf(L, l => !l.equips)}; fitted a mod ${pctOf(L, l => (l.modEquips || 0) > 0)}`);
  lines.push(`  used up           ${(100 * avg(loot.opened)).toFixed(0)}% of crates opened by the end; ${avg(loot.left).toFixed(1)} pieces of gear left lying`);
  const where = {}; for (const l of L) (where[l.where] ??= []).push(l);
  lines.push('  by district (where lives ended):  ' + Object.entries(where).sort((a, b) => b[1].length - a[1].length)
    .map(([k, a]) => `${k} ${pctOf(L, l => l.where === k)} (got out ${pctOf(a, got)})`).join(', '));
  // pacing: 10s intensity curve, calm flips by style, concurrent attackers, director phases, and Seal activity
  { const bars = ' ▁▂▃▄▅▆▇█', B = paceStats.bins, stepS = Math.round(GATES / Math.max(1, B.length));
    const vals = B.map(b => (b.n ? b.sum / b.n : 0)), hi = Math.max(1, ...vals);
    const spark = vals.map(v => bars[Math.min(8, Math.round(v / hi * 8))]).join('');
    lines.push(`pacing (${stepS}s bins 0:00-${fmt(GATES)}):`);
    lines.push(`  intensity curve   ${spark}   ` + vals.map((v, i) => `${fmt(i * stepS)}:${Math.round(v)}`).join(' '));
    lines.push(`  rig hits / bin    ` + B.map((b, i) => `${fmt(i * stepS)}:${(b.rigHits / Math.max(1, b.activeM)).toFixed(1)}`).join(' '));
    lines.push(`  seal hits / bin   ` + B.map((b, i) => `${fmt(i * stepS)}:${(b.sealHits / Math.max(1, b.activeM)).toFixed(1)}`).join(' '));
    lines.push(`  downs / bin       ` + B.map((b, i) => `${fmt(i * stepS)}:${(b.downs / Math.max(1, b.activeM)).toFixed(2)}`).join(' '));
    const band = (a, b) => { const s = B.slice(Math.floor(a / stepS), Math.floor(b / stepS)).filter(x => x.n).map(x => x.sum / x.n); return s.length ? avg(s).toFixed(1) : '-'; };
    lines.push(`  bands (0-1m/1-2m/2-2:30/2:30-3m)  ${band(0, 60)} / ${band(60, 120)} / ${band(120, 150)} / ${band(150, 180)}   waves/match ${paceStats.peaks.length ? avg(paceStats.peaks).toFixed(1) : '-'}`);
    const nonPac = L.filter(l => l.style && !l.pacifist);
    const byStyle = ['hunter', 'camper', 'looter'].map(st => {
      const a = nonPac.filter(l => l.style === st), flipped = a.filter(l => l.calmAt !== null);
      const medFlip = flipped.length ? fmt(pct(flipped.map(l => l.calmAt), 0.5)) : 'never';
      const never = a.length ? `${(100 * (a.length - flipped.length) / a.length).toFixed(0)}% never` : '-';
      const byProg = flipped.length ? `${(100 * flipped.filter(l => l.calmBy === 'progress').length / flipped.length).toFixed(0)}% prog` : '';
      return `${st} ${medFlip} (${never}${byProg ? `, ${byProg}` : ''})`;
    }).join(', ');
    lines.push(`  calm flips        ${byStyle}`);
    const as = Math.max(1, paceStats.atkSamples);
    lines.push(`  attackers / rig   2+ ${(100 * paceStats.atk2 / as).toFixed(1)}%, 3+ ${(100 * paceStats.atk3 / as).toFixed(1)}% of combat; max ${Math.max(0, ...paceStats.maxAtk)} (median ${pct(paceStats.maxAtk, 0.5)})`);
    const phTot = Object.values(paceStats.phases).reduce((s, v) => s + v, 0) || 1;
    lines.push(`  director phases   ` + Object.entries(paceStats.phases).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v / phTot).toFixed(0)}%`).join(', '));
  }
  lines.push(`server step     median ${pct(stepMs, 0.5).toFixed(2)} ms, 99% ${pct(stepMs, 0.99).toFixed(2)} ms, slowest ${pct(stepMs, 1).toFixed(1)} ms (budget ${G.TICK.toFixed(1)}; the game alone, without the network)`);
  return lines;
}

// the headline numbers of a run, the ones the report marks against targets and test/pacing.test.js checks
export function pacing(meas) {
  const { lens, firstKill, aliveAt, checks, lifts, stepMs, paceStats: P, card, loot, out, how, byWeapon, wins } = meas;
  const share = (a, f) => a.filter(f).length / Math.max(1, a.length);
  const med = a => { a = a.filter(v => v !== null && v !== undefined); return a.length ? pct(a, 0.5) : NaN; };
  const drones = out.extracted + out.won + out.downed, downs = how.gun + how.gates + how.seal;
  const B = P.bins, stepS = Math.round(GATES / Math.max(1, B.length));
  const intensity = B.map(b => (b.n ? b.sum / b.n : 0));
  const band = (a, b) => { const s = B.slice(Math.floor(a / stepS), Math.floor(b / stepS)).filter(x => x.n).map(x => x.sum / x.n); return s.length ? avg(s) : NaN; };
  // the action while most matches are still going: shots landing (on rigs or sentries) per match, bin by bin
  const live = B.map((b, i) => ({ t: i * stepS, active: b.activeM / meas.N, hits: (b.rigHits + b.sealHits) / Math.max(1, b.activeM) }));
  const gunKills = Object.values(byWeapon).reduce((s, v) => s + v, 0) || 1;
  const L = loot.lives, got = l => l.outcome === 'out' || l.outcome === 'won', byDistrict = {};
  for (const l of L) (byDistrict[l.where] ??= []).push(l);
  return {
    length: { p10: pct(lens, 0.1), p50: pct(lens, 0.5), p90: pct(lens, 0.9) },
    firstKill: pct(firstKill, 0.5), firstSeen: pct(card.first, 0.5), onScreen: pct(card.contact, 0.5),
    alive: Object.fromEntries(checks.map(t => [t, avg(aliveAt[t])])),
    outcome: { extracted: out.extracted / drones, won: out.won / drones, downed: out.downed / drones },
    downedBy: { rigs: how.gun / downs, seal: how.seal / downs, gates: how.gates / downs },
    ttk: { p10: pct(card.ttk, 0.1), p50: pct(card.ttk, 0.5), p90: pct(card.ttk, 0.9) },
    attackers: { two: P.atk2 / Math.max(1, P.atkSamples), three: P.atk3 / Math.max(1, P.atkSamples) },
    intensity, live, stepS, bands: { early: band(0, 60), mid: band(60, 120) }, waves: P.peaks.length ? avg(P.peaks) : 0,
    phases: P.phases,
    topGunKills: Math.max(...Object.values(byWeapon)) / gunKills, killingGuns: Object.keys(byWeapon).length,
    winningKits: Object.keys(wins).length,
    sightlines: { p50: pct(card.rays, 0.5), short: share(card.rays, v => v < 190), long: share(card.rays, v => v > REACH) },
    loot: {
      spread: avg(loot.cv), opened: avg(loot.opened), firstCrate: med(L.map(l => l.firstCrate)), noCrate: share(L, l => !l.crates),
      firstUpgrade: med(L.map(l => l.firstEquip)), noUpgrade: share(L, l => !l.equips),
      fullBag: share(L, l => l.full !== null), vaults: share(L, l => l.vaults > 0),
    },
    districts: Object.fromEntries(Object.entries(byDistrict).map(([k, a]) => [k, { share: a.length / L.length, gotOut: share(a, got) }])),
    lift: liftScores(lifts),
    step: { p99: pct(stepMs, 0.99), budget: G.TICK },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const N = +process.argv[2] || 40, SEED = +process.argv[3] || 1;
  for (const l of balanceReport(await measure({ matches: N, seed: SEED }))) console.log(l);
  if (!process.env.NO_DUELS) {
    const rounds = +process.env.DUEL_ROUNDS || 1;
    console.log('1-on-1 player duels (two human rigs, real player aim/flinch/falloff/reloads):');
    for (const l of duelReport(runDuels({ rounds, seed: SEED }), '  ')) console.log(l);
  }
  process.exit(0);
}
