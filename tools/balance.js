// Balance: runs the open world with bots only (no people) as fast as the CPU allows and reports how it plays once it has
// settled: how long a run lasts and how it ends, how full the city feels (rigs in the field, rigs on screen, time to the
// first rig and the first fight), how far the lifts are, how fights go, how the loot and the Seal play, which gear gets
// people out, and whether the action holds steady minute to minute (no rounds: it should never build up and die down).
// simulate() runs a world and hands each step to its hooks (tools/economy.js uses it too), measure() collects the
// numbers, pacing() boils them down to what test/balance.test.js checks, balanceReport() prints it all.
// Run: node tools/balance.js [minutes] [seed] [size] [rigs]      (npm run balance -- 30)
// Tune without editing code: TUNE='{"BOT_CALM":[90,120]}' node tools/balance.js; WORLD_SIZE / WORLD_RIGS as for the server.
import { pathToFileURL } from 'node:url';
import * as G from '../src/server/world/index.js';
import * as S from '../src/shared/sim.js';
import { liftReport, liftScores } from './lift.js';
import { runDuels, duelReport } from './duels.js';
const pct = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const avg = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
const top = (o, show, n = Infinity) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${show(v)}`).join(', ');
const fmt = s => { if (!isFinite(s)) return '-'; s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const share = (a, f) => a.filter(f).length / Math.max(1, a.length);
export const HZ = Math.round(1000 / G.TICK);   // steps a second (TICK is ms per step)
const NEAR = Math.min(S.VIEW.short, S.VIEW.long) / 2;   // a rig this close is on screen on every device
const REACH = Math.max(...Object.values(G.GEAR).filter(g => g.slot === 'weapon').map(g => g.range));   // the longest gun
export const WARMUP = 180;   // seconds before measuring: bots deploy over the first minutes, and the first runs all start together

// a bot-only world for `minutes` after the warmup: hooks.step(g, measuring) after every step
export async function simulate({ minutes = 20, seed = 1, size = G.TUNE.SIZE, rigs = G.TUNE.RIGS, warmup = WARMUP } = {}, hooks = {}) {
  await G.init();
  const g = G.createWorld({ seed, size, bots: rigs });
  const t0 = performance.now(); g.start(); const build = performance.now() - t0;
  hooks.start && hooks.start(g);
  const end = warmup + minutes * 60;
  while (g.time < end) {
    const t = performance.now(); g.update(); const ms = performance.now() - t;
    hooks.step && hooks.step(g, g.time >= warmup, ms);
  }
  hooks.end && hooks.end(g);
  g.dispose();   // frees the world's physics and navmesh
  return { build };
}

export async function measure({ minutes = 20, seed = 1, size = G.TUNE.SIZE, rigs = G.TUNE.RIGS } = {}) {
  const lives = [], lifts = [], stepMs = [], ttk = [], perMin = [], field = [], contact = [], padWalk = [], shutNear = [];
  const byWeapon = {}, sealDowns = { sentries: 0, wardens: 0 }, crates = { opened: 0, cv: 0, byDistrict: {}, shut: [] }, rays = [];
  const fight = {}, seenAt = {}, fought = {};   // fight: victim -> [first hit, last hit] of the current exchange
  let ticks = 0, total = 0, vaults = 0, warden = 0;
  const { build } = await simulate({ minutes, seed, size, rigs }, {
    start(g) {
      const half = g.size / 2, rand = S.seeded(seed), inW = (x, y) => g.walls.some(w => x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h);
      total = g.crates.length; vaults = g.crates.filter(c => c.vault).length;
      const K = 8, cells = new Array(K * K).fill(0);   // how evenly the crates are spread: an 8x8 grid (coefficient of variation: 0 is even)
      for (const c of g.crates) { cells[Math.min(K - 1, Math.floor((c.x + half) / g.size * K)) * K + Math.min(K - 1, Math.floor((c.y + half) / g.size * K))]++; inc(crates.byDistrict, g.districtAt(c)); }
      const mean = avg(cells); crates.cv = Math.sqrt(avg(cells.map(v => (v - mean) ** 2))) / mean;
      for (let i = 0; i < 200; i++) {   // sightlines: from open ground, 16 directions, to the first wall or the map edge
        const x = (rand() * 2 - 1) * half * 0.9, y = (rand() * 2 - 1) * half * 0.9; if (inW(x, y)) continue;
        for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; let d = 0; while (d < 1500) { d += 10; const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; if (Math.abs(px) > half || Math.abs(py) > half || inW(px, py)) break; } rays.push(d); }
      }
    },
    step(g, on, ms) {
      ticks++;
      const ls = g.takeLives(), cs = g.takeCalls();
      if (!on) { for (const k in fight) delete fight[k]; return; }
      stepMs.push(ms); lives.push(...ls.filter(l => l.outcome !== 'left')); lifts.push(...cs);
      const min = Math.floor((g.time - WARMUP) / 60), M = (perMin[min] ??= { hits: 0, downs: 0, sealHits: 0, out: 0, rigs: 0, n: 0 });
      for (const e of g.events) {
        if (e[0] === 'h' && e[3]) {   // a hit: a new exchange if nobody had hit this victim for 3 s
          const v = e[4], f = fight[v], src = g.players[e[3]];
          if (src) M.hits++; else M.sealHits++;
          if (!f || g.time - f[1] > 3) fight[v] = [g.time, g.time]; else f[1] = g.time;
          if (src && g.players[v]) fought[v] ??= g.time;
        } else if (e[0] === 'x') {
          M.downs++;
          if (e[3] && fight[e[4]]) ttk.push(g.time - fight[e[4]][0]);
          delete fight[e[4]];
          const killer = e[3] && g.players[e[3]]; if (killer) inc(byWeapon, killer.kit.weapon);
        } else if (e[0] === 'e') M.out++;
        else if (e[0] === 'X') { sealDowns.sentries++; if (e[5]) sealDowns.wardens++; }
      }
      if (ticks % HZ === 0) {   // once a second: who's in the field, who has company, how far the lifts are
        const rs = Object.values(g.players).filter(p => p.state === 'in'), open = g.pads.filter(d => d.open);
        M.rigs += rs.length; M.n++; field.push(rs.length);
        crates.shut.push(g.crates.filter(c => !c.open).length / Math.max(1, g.crates.length));
        if (g.warden) warden++;
        for (const p of rs) {
          const close = (x, y) => Math.abs(x - p.x) < NEAR && Math.abs(y - p.y) < NEAR;
          const rig = rs.some(o => o !== p && close(o.x, o.y));
          contact.push(rig ? 1 : 0);
          if (rig) seenAt[p.id] ??= g.time;
          if (open.length) padWalk.push(Math.min(...open.map(d => Math.hypot(d.x - p.x, d.y - p.y))) / S.SPEED);
          if (ticks % (HZ * 5) === 0) shutNear.push(g.crates.filter(c => !c.open && close(c.x, c.y)).length);
        }
        for (const p of Object.values(g.players)) if (p.state !== 'in') { delete seenAt[p.id]; delete fought[p.id]; }
      }
    },
    end(g) { crates.opened = g.crates.filter(c => c.open).length / Math.max(1, g.crates.length); },
  });
  return { minutes, seed, size, rigs, build, total, vaults, lives, lifts, stepMs, ttk, perMin, field, contact, padWalk, shutNear, byWeapon, sealDowns, crates, rays, warden: warden / Math.max(1, field.length) };
}

// the headline numbers, the ones the report marks against targets and test/balance.test.js checks
export function pacing(m) {
  const L = m.lives, out = L.filter(l => l.outcome === 'out'), down = L.filter(l => l.outcome === 'down');
  const med = a => { a = a.filter(v => v !== null && v !== undefined); return a.length ? pct(a, 0.5) : NaN; };
  const mins = m.perMin.filter(b => b && b.n >= 50), rate = k => mins.map(b => b[k] / Math.max(1, b.rigs / b.n) * 10);   // per minute, per 10 rigs in the field
  const steady = a => { const x = avg(a); return x ? Math.sqrt(avg(a.map(v => (v - x) ** 2))) / x : 0; };
  const byDistrict = {}; for (const l of L) (byDistrict[l.where] ??= []).push(l);
  const gunOut = {}; for (const l of L) { const r = (gunOut[l.weapon] ??= { n: 0, out: 0 }); r.n++; if (l.outcome === 'out') r.out++; }
  const kills = Object.values(m.byWeapon).reduce((s, v) => s + v, 0) || 1;
  return {
    runs: L.length, runsPerMin: L.length / m.minutes,
    run: { p10: pct(L.map(l => l.life), 0.1), p50: pct(L.map(l => l.life), 0.5), p90: pct(L.map(l => l.life), 0.9), out: med(out.map(l => l.life)), down: med(down.map(l => l.life)) },
    outcome: { out: out.length / Math.max(1, L.length), down: down.length / Math.max(1, L.length) },
    downedBy: Object.fromEntries(['bot', 'person', 'seal', 'city'].map(k => [k, share(down, l => l.by === k)])),
    sealKinds: Object.fromEntries([...S.SENTRY_KINDS, 'warden'].map(k => [k, share(down.filter(l => l.by === 'seal'), l => l.sealKind === k)])),
    banked: med(out.map(l => l.salvage)),
    field: { mean: avg(m.field), min: Math.min(...m.field), target: m.rigs },
    company: avg(m.contact),                                    // share of a rig's time with another rig on screen
    firstSeen: med(L.map(l => l.seen)),                         // seconds into a run until a bot first saw a foe
    firstFight: share(L, l => l.dealt > 0 || l.taken > 0),      // runs that saw any fight at all
    padWalk: { p50: pct(m.padWalk, 0.5), p90: pct(m.padWalk, 0.9) },
    ttk: { p10: pct(m.ttk, 0.1), p50: pct(m.ttk, 0.5), p90: pct(m.ttk, 0.9) },
    perMin: { hits: avg(rate('hits')), downs: avg(rate('downs')), sealHits: avg(rate('sealHits')), out: avg(rate('out')), steady: steady(rate('hits')), quiet: share(rate('hits'), v => v < 1) },
    loot: {
      spread: m.crates.cv, shut: avg(m.crates.shut), shutNear: avg(m.shutNear),
      firstCrate: med(L.map(l => l.firstCrate)), noCrate: share(L, l => !l.crates),
      firstUpgrade: med(L.map(l => l.firstEquip)), noUpgrade: share(L, l => !l.equips), fullBag: share(L, l => l.full !== null), vaults: share(L, l => l.vaults > 0),
    },
    seal: { hurt: share(L, l => l.sealTaken > 0), sentriesPerMin: m.sealDowns.sentries / m.minutes, wardensPerHour: m.sealDowns.wardens / m.minutes * 60, wardenUp: m.warden },
    topGunKills: Math.max(0, ...Object.values(m.byWeapon)) / kills, killingGuns: Object.keys(m.byWeapon).length,
    gunOut: Object.fromEntries(Object.entries(gunOut).map(([k, r]) => [k, { n: r.n, out: r.out / r.n }])),
    districts: Object.fromEntries(Object.entries(byDistrict).map(([k, a]) => [k, { share: a.length / L.length, gotOut: share(a, l => l.outcome === 'out') }])),
    calm: Object.fromEntries(['hunter', 'camper', 'looter'].map(st => { const a = L.filter(l => l.style === st && !l.pacifist), f = a.filter(l => l.calmAt !== null); return [st, { n: a.length, at: med(f.map(l => l.calmAt)), never: 1 - f.length / Math.max(1, a.length) }]; })),
    sightlines: { p50: pct(m.rays, 0.5), short: share(m.rays, v => v < 190), long: share(m.rays, v => v > REACH) },
    lift: liftScores(m.lifts), liftsPerMin: m.lifts.length / m.minutes,
    step: { p50: pct(m.stepMs, 0.5), p99: pct(m.stepMs, 0.99), max: pct(m.stepMs, 1), budget: G.TICK },
  };
}

// the report: every number, with its target where it has one
export function balanceReport(m) {
  const P = pacing(m), pc = v => `${(100 * v).toFixed(0)}%`, f1 = v => (isFinite(v) ? v.toFixed(1) : '-'), lines = [];
  const mark = (v, lo, hi) => (v < lo ? '  LOW' : v > hi ? '  HIGH' : '');
  lines.push(`a ${m.size}-unit world with ${m.rigs} bots, seed ${m.seed}: ${m.minutes} minutes after a ${WARMUP / 60}-minute warmup (built in ${(m.build / 1000).toFixed(1)} s: ${m.total} crates, ${m.vaults} vaults)${process.env.TUNE ? `, tune ${process.env.TUNE}` : ''}`);
  lines.push(`the field      ${f1(P.field.mean)} rigs in it on average (lowest ${P.field.min}, target ${m.rigs})${mark(P.field.mean, 0.85 * m.rigs, m.rigs + 1)}; ${P.runs} runs ended (${f1(P.runsPerMin)} a minute)`);
  lines.push(`a run          median ${fmt(P.run.p50)} (10% ${fmt(P.run.p10)}, 90% ${fmt(P.run.p90)}); extracted runs ${fmt(P.run.out)}, downed ${fmt(P.run.down)}   (target 4:00-10:00)${mark(P.run.p50, 240, 600)}`);
  lines.push(`how runs end   extracted ${pc(P.outcome.out)} (target 35%-60%)${mark(P.outcome.out, 0.35, 0.6)}, downed ${pc(P.outcome.down)}; salvage out median ${P.banked}`);
  lines.push(`downed by      ` + Object.entries(P.downedBy).map(([k, v]) => `${k === 'seal' ? "the Seal's sentries" : k === 'city' ? 'the city' : k + 's'} ${pc(v)}`).join(', '));
  lines.push(`  by the Seal    ` + Object.entries(P.sealKinds).map(([k, v]) => `${k}s ${pc(v)}`).join(', ') + ' (of its downs)');
  lines.push(`company        another rig on screen ${pc(P.company)} of the time (target 15%-45%)${mark(P.company, 0.15, 0.45)}; first foe seen median ${fmt(P.firstSeen)} into a run (target 0:20-1:30)${mark(P.firstSeen, 20, 90)}; ${pc(P.firstFight)} of runs saw a fight`);
  lines.push(`the lifts      nearest open pad ${fmt(P.padWalk.p50)} of walking away (90% ${fmt(P.padWalk.p90)}; target under 1:30)${mark(P.padWalk.p50, 0, 90)}; ${f1(P.liftsPerMin)} lifts called a minute`);
  for (const l of liftReport(m.lifts, '  ', true)) lines.push(l);
  lines.push(`the action     a minute, per 10 rigs in the field: ${f1(P.perMin.hits)} rig hits, ${f1(P.perMin.sealHits)} Seal hits, ${P.perMin.downs.toFixed(2)} downs, ${P.perMin.out.toFixed(2)} extractions`);
  { const bars = ' ▁▂▃▄▅▆▇█', mins = m.perMin.filter(b => b && b.n >= 50).map(b => b.hits / Math.max(1, b.rigs / b.n) * 10), hi = Math.max(1, ...mins);
    lines.push(`  minute by minute  ${mins.map(v => bars[Math.min(8, Math.round(v / hi * 8))]).join('')}   varies by ${pc(P.perMin.steady)} (target under 35%: no rounds, so no lulls)${mark(P.perMin.steady, 0, 0.35)}`); }
  lines.push(`  time to kill      median ${f1(P.ttk.p50)} s from the first hit of the exchange to downed (10% ${f1(P.ttk.p10)}, 90% ${f1(P.ttk.p90)})   (target 0.5-1.5)${mark(P.ttk.p50, 0.5, 1.5)}`);
  const paper = hp => Object.entries(G.GEAR).filter(([, w]) => w.slot === 'weapon').map(([k, w]) => { const per = w.dmg * G.TUNE.DMG * (w.pellets || 1); return `${k} ${((Math.ceil(hp / per) - 1) / w.rate).toFixed(1)}`; }).join(', ');
  lines.push(`  on paper (s)      no armor: ${paper(100)}`);
  lines.push(`                    +30 armor: ${paper(130)}`);
  lines.push(`  gun kills by      ` + top(m.byWeapon, v => pc(v / Math.max(1, Object.values(m.byWeapon).reduce((s, x) => s + x, 0)))));
  lines.push('  gets you out      ' + Object.entries(P.gunOut).sort((a, b) => b[1].out - a[1].out).map(([k, r]) => `${k} ${pc(r.out)} (${r.n})`).join(', '));
  lines.push('loot:');
  lines.push(`  spread            crates across an 8x8 grid vary by ${pc(P.loot.spread)} (target under 40%)${mark(P.loot.spread, 0, 0.4)}; by district ${top(m.crates.byDistrict, v => pc(v / m.total))}`);
  lines.push(`  stock             ${pc(P.loot.shut)} of crates shut at any moment (target over 50%: refills keep up)${mark(P.loot.shut, 0.5, 1)}; ${f1(P.loot.shutNear)} shut crates on screen`);
  lines.push(`  first crate       median ${fmt(P.loot.firstCrate)} into a run (target under 0:30)${mark(P.loot.firstCrate, 0, 30)}; never opened one ${pc(P.loot.noCrate)}`);
  lines.push(`  first upgrade     median ${fmt(P.loot.firstUpgrade)}; never swapped gear ${pc(P.loot.noUpgrade)}; filled the bag ${pc(P.loot.fullBag)}; cracked a vault ${pc(P.loot.vaults)}`);
  lines.push(`the Seal       hurt ${pc(P.seal.hurt)} of runs; ${f1(P.seal.sentriesPerMin)} sentries downed a minute; a Warden up ${pc(P.seal.wardenUp)} of the time, downed ${f1(P.seal.wardensPerHour)} an hour`);
  lines.push('by district (where runs ended):  ' + Object.entries(P.districts).sort((a, b) => b[1].share - a[1].share).map(([k, d]) => `${k} ${pc(d.share)} (got out ${pc(d.gotOut)})`).join(', '));
  lines.push('calm (bots heading out)  ' + Object.entries(P.calm).map(([k, c]) => `${k} ${fmt(c.at)} (${pc(c.never)} never)`).join(', '));
  lines.push(`space          crossing the map ${fmt(m.size / S.SPEED)} of walking; sightlines median ${P.sightlines.p50}, under 190 ${pc(P.sightlines.short)}, past the longest gun (${REACH}) ${pc(P.sightlines.long)}`);
  lines.push(`server step    median ${P.step.p50.toFixed(2)} ms, 99% ${P.step.p99.toFixed(2)} ms, slowest ${P.step.max.toFixed(1)} ms (budget ${G.TICK.toFixed(1)}; the world alone, without the network)`);
  return lines;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mins, seed, size, rigs] = process.argv.slice(2).map(Number);
  const m = await measure({ minutes: mins || 20, seed: seed || 1, size: size || G.TUNE.SIZE, rigs: rigs || G.TUNE.RIGS });
  for (const l of balanceReport(m)) console.log(l);
  if (!process.env.NO_DUELS) {
    console.log('1-on-1 player duels (two human rigs, real player aim/flinch/falloff/reloads):');
    for (const l of duelReport(runDuels({ rounds: +process.env.DUEL_ROUNDS || 1, seed: seed || 1 }), '  ')) console.log(l);
  }
  process.exit(0);
}
