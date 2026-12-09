// 1-on-1 player duels: pits two human-controlled rigs (real playerFire, aim assist, lead, flinch,
// magazines, recoil, far-range falloff, drain, shred, blast, bounce, stim, armor) head-to-head
// across close, mid, and long range (open ground and with flanking walls).
// Run standalone: node tools/duels.js [rounds] [seed]
// test/duels.test.js checks the matchups stay balanced.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as G from '../src/server/world/index.js';
import * as S from '../src/shared/sim.js';

const WEAPONS = Object.keys(G.GEAR).filter(k => G.GEAR[k].slot === 'weapon');
const LOOT_WEAPONS = WEAPONS.filter(k => !S.SIDEARMS.includes(k) && !G.GEAR[k].boss);
const ARMORS = ['', ...Object.keys(G.GEAR).filter(k => G.GEAR[k].slot === 'armor')];
const GADGETS = ['', 'stim', 'medic'];
const BUILDS = Object.keys(G.BUILDS);
const RANGES = [130, 220, 320];   // close (scatter), mid (street), long (lane)
const MAX_TIME = 20;              // seconds before a stalemate is called a draw

const seeded = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pct = (a, p) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};

// Flanking walls: clear line of sight down the lane so duelists don't get stuck on opposite sides
// of a pillar, while keeping walls close enough for ricochet bounces, blast splash, and strafe pressure.
const COVER_WALLS = [
  { x: -340, y: -130, w: 680, h: 24, k: 'w' },
  { x: -340, y: 106, w: 680, h: 24, k: 'w' },
];

function makeArena(walls, seed) {
  // a small world with nobody in it but the two of them: no bots, no Seal, no crates or pads
  const g = G.createWorld({ withSeal: false, seed, bots: 0, size: 1600 });
  g.start();
  const a = g.addPlayer('A', false);
  const b = g.addPlayer('B', false);
  const resetWorld = () => {
    g.walls = walls.map(w => ({ ...w }));
    g.crates = [];
    g.items = [];
    g.pads = [];
  };
  resetWorld();
  return { g, a, b, walls, resetWorld };
}

function inWall(walls, x, y, pad) {
  return walls.some(w => x > w.x - pad && x < w.x + w.w + pad && y > w.y - pad && y < w.y + w.h + pad);
}

// Reset a fighter in place without rebuilding the physics world or scanning spawn points.
function placeFighter(g, p, kit, plate, x, y, aim) {
  Object.assign(p, {
    kit: { weapon: kit.weapon || 'pistol', armor: kit.armor || '', gadget: kit.gadget || '', mods: S.cleanMods(kit.mods) },
    build: kit.build || '',   // a build's aspect (Strider, Vanguard...) applies only with its name
    tiers: { weapon: S.clampTier(kit.tiers?.weapon), armor: S.clampTier(kit.tiers?.armor), gadget: S.clampTier(kit.tiers?.gadget) },   // Mk I-III
    rigMods: kit.rigMods || [], rigModFx: S.rigModEffects(kit.rigMods || []),   // Workshop combat mods
    plate: plate || kit.plate || 0,
    hp: 100, ar: 0, x, y, lx: x, ly: y, dx: 0, dy: 0,
    state: 'in', kills: 0, salvage: 0, relics: [], ext: 0, banked: 0, bankedRelics: 0,
    bounty: 0, sentriesDowned: 0, stimT: 0, stimCd: 0, offer: null,
    cool: 0, acq: 0, tgt: null, foe: null, goal: null, path: null,
    hurtT: -9, hitT: -9, shotT: -9, aim, face: aim, aimA: null, trig: false, pull: false,
    lock: null, recoilN: 0, dashN: 0, dashCd: 0, _wKey: '', hitBy: {}, killer: '', killerId: 0, magOf: null, reloadT: 0, log: null,
  });
  p.ar = G.armorOf(p);
  if (!p.col) p.col = S.addDrone(g.phys, x, y, p);
  else p.col.setTranslation({ x, y });
}

// Human-like duel movement and aim: strafe with periodic jukes (so slow projectiles can be dodged
// and speed/stim matter), close in when outranged or hold preferred weapon range, and auto-fire
// whenever locked on within REACH (matching the real phone controls).
function steer(g, walls, p, foe, st, rand, delay) {
  const dx0 = foe.x - p.x, dy0 = foe.y - p.y, d = Math.hypot(dx0, dy0) || 1;
  const ux = dx0 / d, uy = dy0 / d;
  const W = G.GEAR[p.kit.weapon], FW = G.GEAR[foe.kit.weapon];
  st.jukeT -= S.STEP;
  if (st.jukeT <= 0) {
    st.strafe = -st.strafe;
    st.jukeT = 0.45 + rand() * 0.45;
  }
  const outgunned = FW.range > W.range;
  const want = outgunned ? Math.min(W.range * 0.5, 110) : W.range * (W.hold || 0.72);
  const radial = clamp((d - want) / 60, -1, 1);
  let mx = ux * radial - uy * st.strafe * 0.85;
  let my = uy * radial + ux * st.strafe * 0.85;
  const l = Math.hypot(mx, my) || 1;
  mx /= l; my /= l;
  if (inWall(walls, p.x + mx * 24, p.y + my * 24, S.RAIDER_R + 2)) {
    st.strafe = -st.strafe;
    mx = ux * radial - uy * st.strafe * 0.85;
    my = uy * radial + ux * st.strafe * 0.85;
    const l2 = Math.hypot(mx, my) || 1;
    mx /= l2; my /= l2;
  }
  const seen = d <= S.REACH + S.RAIDER_R && !S.lineBlocked(g.phys, p, foe);
  const ready = g.time >= delay;
  const a = Math.atan2(dy0, dx0) + (rand() - 0.5) * 0.08;
  g.input(p, 'input', { dx: mx, dy: my, a, aiming: ready && seen, f: ready && seen });
}

// Run one 1-on-1 duel between kitA and kitB.
// Returns { winner: 'A'|'B'|'draw', ttk, duration, hpLeft }
function fightDuel(arena, kitA, kitB, { range = 220, plateA = 0, plateB = 0, delayA = 0, delayB = 0, swap = false, rand }) {
  const { g, a, b, walls } = arena;
  // Drain any stray bullets and spilled loot from the previous duel before placing fighters.
  g.items = [];
  g.takeLives();
  g.time = 0;
  if (g.bullets.length) {
    a.state = 'spec'; b.state = 'spec';
    if (a.col) { S.removeDrone(g.phys, a.col); a.col = null; }
    if (b.col) { S.removeDrone(g.phys, b.col); b.col = null; }
    for (let i = 0; i < 60 && g.bullets.length; i++) { g.time = 0; g.update(); }
  }

  g.time = 0;
  const half = range / 2;
  const ax = swap ? half : -half, bx = -ax;
  placeFighter(g, a, kitA, plateA, ax, 0, swap ? Math.PI : 0);
  placeFighter(g, b, kitB, plateB, bx, 0, swap ? 0 : Math.PI);
  S.syncQueries(g.phys);

  const stA = { strafe: rand() < 0.5 ? 1 : -1, jukeT: 0.35 + rand() * 0.45 };
  const stB = { strafe: rand() < 0.5 ? 1 : -1, jukeT: 0.35 + rand() * 0.45 };
  let firstHit = null;
  const maxTicks = Math.round(MAX_TIME / S.STEP);

  for (let i = 0; i < maxTicks && a.state === 'in' && b.state === 'in'; i++) {
    steer(g, walls, a, b, stA, rand, delayA);
    steer(g, walls, b, a, stB, rand, delayB);
    g.update();
    if (firstHit === null && g.events.some(e => e[0] === 'h')) firstHit = g.time;
  }

  const aUp = a.state === 'in', bUp = b.state === 'in';
  const winner = aUp && !bUp ? 'A' : bUp && !aUp ? 'B' : 'draw';
  const survivor = winner === 'A' ? a : winner === 'B' ? b : null;
  return {
    winner,
    duration: g.time,
    ttk: firstHit !== null && winner !== 'draw' ? Math.max(0, g.time - firstHit) : null,
    hpLeft: survivor ? survivor.hp + survivor.ar : 0,
  };
}

function runDuels({ rounds = 2, seed = 101 } = {}) {
  const rand = seeded(seed);
  const open = makeArena([], seed);
  const cover = makeArena(COVER_WALLS, seed + 1);
  const arenas = [open, cover];

  const tally = (rec, win, draw, ttk) => {
    rec.n++;
    if (draw) { rec.w += 0.5; rec.d = (rec.d || 0) + 1; }
    else if (win) rec.w++;
    if (ttk !== null) rec.ttk.push(ttk);
  };

  // 1. Weapons round-robin: every gun vs every other gun, across 3 ranges x open/cover x unarmored/vest
  const wStats = Object.fromEntries(WEAPONS.map(w => [w, {
    w: 0, n: 0, ttk: [],
    byRange: Object.fromEntries(RANGES.map(r => [r, { w: 0, n: 0, ttk: [] }])),
    noAr: { w: 0, n: 0, ttk: [] }, withAr: { w: 0, n: 0, ttk: [] },
    vsLoot: { w: 0, n: 0, ttk: [] },
  }]));
  const armorsForWeapons = ['', 'vest'];
  for (let i = 0; i < WEAPONS.length; i++) {
    for (let j = i + 1; j < WEAPONS.length; j++) {
      const wa = WEAPONS[i], wb = WEAPONS[j];
      const bothLoot = !S.SIDEARMS.includes(wa) && !S.SIDEARMS.includes(wb) && !G.GEAR[wa].boss && !G.GEAR[wb].boss;
      for (const range of RANGES) {
        for (const armor of armorsForWeapons) {
          for (let r = 0; r < rounds; r++) {
            const arena = arenas[(r + i + j) % arenas.length];
            const res = fightDuel(arena, { weapon: wa, armor }, { weapon: wb, armor }, { range, swap: (r + i + j) % 2 === 1, rand });
            const aWin = res.winner === 'A', draw = res.winner === 'draw';
            tally(wStats[wa], aWin, draw, res.ttk);
            tally(wStats[wb], !aWin, draw, res.ttk);
            tally(wStats[wa].byRange[range], aWin, draw, res.ttk);
            tally(wStats[wb].byRange[range], !aWin, draw, res.ttk);
            tally(armor ? wStats[wa].withAr : wStats[wa].noAr, aWin, draw, res.ttk);
            tally(armor ? wStats[wb].withAr : wStats[wb].noAr, !aWin, draw, res.ttk);
            if (bothLoot) {
              tally(wStats[wa].vsLoot, aWin, draw, res.ttk);
              tally(wStats[wb].vsLoot, !aWin, draw, res.ttk);
            }
          }
        }
      }
    }
  }

  // 2. Human vs Visitor weapon twins (head-to-head)
  const twinRounds = Math.max(4, rounds * 2);
  const weaponTwins = WEAPONS.filter(k => G.GEAR[k].make === 'visitor' && G.GEAR[k].like).map(v => {
    const h = G.GEAR[v].like;
    const rec = { human: h, visitor: v, hW: 0, n: 0, noArH: 0, noArN: 0, arH: 0, arN: 0 };
    for (const range of RANGES) {
      for (const armor of armorsForWeapons) {
        for (let r = 0; r < twinRounds; r++) {
          const res = fightDuel(arenas[r % 2], { weapon: h, armor }, { weapon: v, armor }, { range, swap: r % 2 === 1, rand });
          const pt = res.winner === 'A' ? 1 : res.winner === 'draw' ? 0.5 : 0;
          rec.hW += pt; rec.n++;
          if (armor) { rec.arH += pt; rec.arN++; } else { rec.noArH += pt; rec.noArN++; }
        }
      }
    }
    return rec;
  });

  // 3. Armors round-robin (across a mix of guns including blast & shred so every trait is tested)
  const armorGuns = ['rifle', 'scatter', 'smg', 'frag', 'rail', 'chorus', 'pod'];
  const armorRounds = Math.max(2, rounds * 2);
  const aStats = Object.fromEntries(ARMORS.map(a => [a || 'none', { w: 0, n: 0, ttk: [] }]));
  for (let i = 0; i < ARMORS.length; i++) {
    for (let j = i + 1; j < ARMORS.length; j++) {
      const aa = ARMORS[i], ab = ARMORS[j];
      for (const weapon of armorGuns) {
        for (let r = 0; r < armorRounds; r++) {
          const range = RANGES[(r + i + j) % RANGES.length];
          const res = fightDuel(arenas[r % 2], { weapon, armor: aa }, { weapon, armor: ab }, { range, swap: r % 2 === 1, rand });
          const aWin = res.winner === 'A', draw = res.winner === 'draw';
          tally(aStats[aa || 'none'], aWin, draw, res.ttk);
          tally(aStats[ab || 'none'], !aWin, draw, res.ttk);
        }
      }
    }
  }

  // 4. Combat gadgets (stim vs medic vs none, same gun + vest)
  const gadgetRounds = Math.max(4, rounds * 2);
  const gStats = Object.fromEntries(GADGETS.map(g => [g || 'none', { w: 0, n: 0, ttk: [], vsNone: { w: 0, n: 0, ttk: [] } }]));
  for (let i = 0; i < GADGETS.length; i++) {
    for (let j = i + 1; j < GADGETS.length; j++) {
      const ga = GADGETS[i], gb = GADGETS[j];
      for (const weapon of ['rifle', 'smg', 'bouncer', 'frag', 'rail']) {
        for (const range of RANGES) {
          for (let r = 0; r < gadgetRounds; r++) {
            const res = fightDuel(arenas[r % 2], { weapon, armor: 'vest', gadget: ga }, { weapon, armor: 'vest', gadget: gb }, { range, swap: r % 2 === 1, rand });
            const aWin = res.winner === 'A', draw = res.winner === 'draw';
            tally(gStats[ga || 'none'], aWin, draw, res.ttk);
            tally(gStats[gb || 'none'], !aWin, draw, res.ttk);
            if (!ga) tally(gStats[gb].vsNone, !aWin, draw, res.ttk);   // head to head with no gadget
            if (!gb) tally(gStats[ga].vsNone, aWin, draw, res.ttk);
          }
        }
      }
    }
  }

  // 5. Starter builds round-robin (right off the drop)
  const bStats = Object.fromEntries(BUILDS.map(b => [b, { w: 0, n: 0, ttk: [] }]));
  for (let i = 0; i < BUILDS.length; i++) {
    for (let j = i + 1; j < BUILDS.length; j++) {
      const ba = BUILDS[i], bb = BUILDS[j];
      for (const range of RANGES) {
        for (let r = 0; r < rounds; r++) {
          const res = fightDuel(arenas[(r + i) % 2], { ...G.BUILDS[ba].kit, build: ba }, { ...G.BUILDS[bb].kit, build: bb }, { range, swap: (r + i + j) % 2 === 1, rand });
          const aWin = res.winner === 'A', draw = res.winner === 'draw';
          tally(bStats[ba], aWin, draw, res.ttk);
          tally(bStats[bb], !aWin, draw, res.ttk);
        }
      }
    }
  }

  // 6. Mirror duels: TTK, first-strike advantage (0.3s jump), and permanent plating (levels 4/7/10 vs 0)
  const mirrorNoAr = [], mirrorAr = [];
  let firstStrikeW = 0, firstStrikeN = 0;
  const plating = [4, 7, 10].map(lvl => ({ lvl, ar: S.platingAr(lvl), w: 0, n: 0 }));   // a third, two thirds and all of it
  const mirrorRounds = Math.max(2, rounds);
  for (const weapon of LOOT_WEAPONS) {
    for (const range of RANGES) {
      for (let r = 0; r < mirrorRounds; r++) {
        const m0 = fightDuel(arenas[r % 2], { weapon }, { weapon }, { range, swap: r % 2 === 1, rand });
        if (m0.ttk !== null) mirrorNoAr.push(m0.ttk);
        const m1 = fightDuel(arenas[r % 2], { weapon, armor: 'vest' }, { weapon, armor: 'vest' }, { range, swap: r % 2 === 1, rand });
        if (m1.ttk !== null) mirrorAr.push(m1.ttk);
        const fs = fightDuel(arenas[r % 2], { weapon }, { weapon }, { range, delayB: 0.3, swap: r % 2 === 1, rand });
        firstStrikeW += fs.winner === 'A' ? 1 : fs.winner === 'draw' ? 0.5 : 0;
        firstStrikeN++;
      }
    }
  }
  const plateRounds = Math.max(4, rounds * 2);
  for (const pl of plating) {
    for (const weapon of ['pistol', 'rifle', 'smg', 'scatter', 'rail']) {
      for (const range of RANGES) {
        for (let r = 0; r < plateRounds; r++) {
          const res = fightDuel(arenas[r % 2], { weapon }, { weapon }, { range, plateA: pl.lvl, plateB: 0, swap: r % 2 === 1, rand });
          pl.w += res.winner === 'A' ? 1 : res.winner === 'draw' ? 0.5 : 0;
          pl.n++;
        }
      }
    }
  }

  // 7. Weapon mods: a gun with one mod against the same gun bare, across ranges, open and cover (cover gives ricochet walls), with and without armor
  const modGuns = ['pistol', 'rifle', 'smg', 'scatter', 'rail', 'bouncer'];
  const modRounds = Math.max(2, rounds * 2);
  const mStats = Object.fromEntries(S.MOD_IDS.map(m => [m, { w: 0, n: 0, ttk: [], byGun: Object.fromEntries(modGuns.map(w => [w, { w: 0, n: 0, ttk: [] }])) }]));
  for (const mod of S.MOD_IDS) {
    for (const weapon of modGuns) {
      for (const range of RANGES) {
        for (let r = 0; r < modRounds; r++) {
          const armor = r % 2 ? 'vest' : '';   // with and without armor: shred and magazine mods only show against armor
          const res = fightDuel(arenas[(r >> 1) % 2], { weapon, armor, mods: [mod] }, { weapon, armor }, { range, swap: (r >> 1) % 2 === 1, rand });
          const aWin = res.winner === 'A', draw = res.winner === 'draw';
          tally(mStats[mod], aWin, draw, res.ttk);
          tally(mStats[mod].byGun[weapon], aWin, draw, res.ttk);
        }
      }
    }
  }

  open.g.dispose();
  cover.g.dispose();

  return {
    weapons: wStats,
    weaponTwins,
    armors: aStats,
    gadgets: gStats,
    mods: mStats,
    builds: bStats,
    mirror: { noAr: mirrorNoAr, withAr: mirrorAr },
    firstStrike: { w: firstStrikeW, n: firstStrikeN },
    plating,
  };
}

function duelReport(res, indent = '  ') {
  const pc = (w, n) => `${(100 * w / Math.max(1, n)).toFixed(0)}%`;
  const lines = [];

  lines.push(`${indent}weapons (1v1 win %, loot guns target 35%-65% vs other loot guns):`);
  const sortedW = Object.entries(res.weapons)
    .map(([k, s]) => {
      const sidearm = S.SIDEARMS.includes(k), boss = !!G.GEAR[k].boss;
      const rate = sidearm || boss ? s.w / s.n : s.vsLoot.w / s.vsLoot.n;
      return [k, s, rate, sidearm, boss];
    })
    .sort((a, b) => b[2] - a[2]);
  for (const [k, s, rate, sidearm, boss] of sortedW) {
    const mark = sidearm ? '  (sidearm)' : boss ? '  (boss)' : rate < 0.35 ? '  LOW' : rate > 0.65 ? '  HIGH' : '';
    const byR = RANGES.map(r => pc(s.byRange[r].w, s.byRange[r].n).padStart(4)).join('/');
    const draws = s.d && s.d / s.n >= 0.05 ? `  (${pc(s.d, s.n)} draws)` : '';
    lines.push(
      `${indent}  ${k.padEnd(10)} ${`${(100 * rate).toFixed(0)}%`.padStart(4)}   ` +
      `close/mid/long ${byR}   no-ar ${pc(s.noAr.w, s.noAr.n).padStart(4)}  +vest ${pc(s.withAr.w, s.withAr.n).padStart(4)}   ` +
      `ttk ${pct(s.ttk, 0.5).toFixed(1)}s${draws}${mark}`
    );
  }

  lines.push(`${indent}human vs Visitor weapon twins (human win %, target 40%-60%):`);
  for (const t of res.weaponTwins) {
    const r = t.hW / t.n;
    const mark = r < 0.4 ? '  VISITOR HIGH' : r > 0.6 ? '  HUMAN HIGH' : '';
    lines.push(
      `${indent}  ${`${t.human} vs ${t.visitor}`.padEnd(20)} ${pc(t.hW, t.n).padStart(4)}   ` +
      `(no-ar ${pc(t.noArH, t.noArN).padStart(4)}, +vest ${pc(t.arH, t.arN).padStart(4)})${mark}`
    );
  }

  lines.push(`${indent}armors (1v1 win % across mixed guns):`);
  for (const [k, s] of Object.entries(res.armors).sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n)) {
    const boss = !!(G.GEAR[k] && G.GEAR[k].boss);
    const mark = boss ? '  (boss)' : k !== 'none' && s.w / s.n < 0.35 ? '  LOW' : k !== 'none' && s.w / s.n > 0.72 ? '  HIGH' : '';
    lines.push(`${indent}  ${k.padEnd(10)} ${pc(s.w, s.n).padStart(4)}   (${s.n} duels)${mark}`);
  }

  lines.push(`${indent}combat gadgets (1v1 win % with vest):`);
  for (const [k, s] of Object.entries(res.gadgets).sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n)) {
    lines.push(`${indent}  ${k.padEnd(10)} ${pc(s.w, s.n).padStart(4)}   (${s.n} duels)${k !== 'none' ? `   vs no gadget ${pc(s.vsNone.w, s.vsNone.n)}` : ''}`);
  }

  lines.push(`${indent}weapon mods (1v1 win % of gun+mod vs the same gun bare, target 50%-70%; best gun):`);
  for (const [k, s] of Object.entries(res.mods).sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n)) {
    const r = s.w / s.n, [bg, bs] = Object.entries(s.byGun).sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n)[0];
    const mark = r < 0.5 ? '  LOW' : r > 0.7 ? '  HIGH' : '';
    lines.push(`${indent}  ${S.MODS[k].name.padEnd(16)} ${pc(s.w, s.n).padStart(4)}   best on ${bg} ${pc(bs.w, bs.n)}   (${s.n} duels)${mark}`);
  }

  lines.push(`${indent}starter builds (1v1 win % right off the drop):`);
  for (const [k, s] of Object.entries(res.builds).sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n)) {
    const cost = G.BUILDS[k].cost;
    const tag = cost ? `${cost}s` : 'free';
    lines.push(`${indent}  ${k.padEnd(12)} ${pc(s.w, s.n).padStart(4)}   (${tag.padStart(4)}, ${s.n} duels)`);
  }

  lines.push(
    `${indent}mirror duels   ttk no-ar median ${pct(res.mirror.noAr, 0.5).toFixed(1)}s ` +
    `(10% ${pct(res.mirror.noAr, 0.1).toFixed(1)}, 90% ${pct(res.mirror.noAr, 0.9).toFixed(1)})   ` +
    `+vest median ${pct(res.mirror.withAr, 0.5).toFixed(1)}s`
  );
  lines.push(
    `${indent}first strike   0.3s jump wins ${pc(res.firstStrike.w, res.firstStrike.n)} of mirror duels (${res.firstStrike.n} duels)`
  );
  lines.push(
    `${indent}plating        vs +0: ` +
    res.plating.map(p => `+${p.ar} wins ${pc(p.w, p.n)}`).join(', ')
  );

  return lines;
}

export { runDuels, duelReport, fightDuel, makeArena, COVER_WALLS };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rounds = +process.argv[2] || 4, seed = +process.argv[3] || 101;
  G.init().then(() => {
    const t0 = performance.now();
    const res = runDuels({ rounds, seed });
    const ms = performance.now() - t0;
    console.log(`1-on-1 player duels (rounds=${rounds}, seed=${seed}, ${(ms / 1000).toFixed(2)}s)${process.env.TUNE ? `, tune ${process.env.TUNE}` : ''}`);
    for (const line of duelReport(res, '  ')) console.log(line);
    process.exit(0);
  });
}
