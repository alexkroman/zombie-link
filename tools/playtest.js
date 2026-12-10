// Play test: scripted phones (iPhone 13, real touch on the move stick) play runs in the one open world, the way a
// person would: on the launch screen pick a mission and a rig and tap LAUNCH; in the field loot crates and what beats
// their kit, shoot the nearest rig or sentry in range, and once they've got enough (or they're hurt, or their time's
// up) walk to an open green lift pad and hold it until the lift takes them out. Then back to the launch screen and again.
// It starts its own server (so TUNE, SEED, WORLD_SIZE and WORLD_RIGS apply), prints one line per phone per run and a summary.
//
//   node tools/playtest.js [--phones 1] [--runs 1] [--build scavenger|assault|...|mix] [--side human|visitor|mix]
//                          [--stash 1000] [--seed n] [--tune '{"PADS":{...}}'] [--size 4000] [--rigs 10] [--port 3191]
//                          [--greed 150] [--runtime 240] [--verbose] [--keys] [--log file] [--shots dir] [--every n] [--shotphones n]
//
// --runs: runs each phone plays back to back (a run ends when the phone is downed or extracts).
// --size: the city's size (WORLD_SIZE; smaller is quicker to cross). --rigs: rigs bots keep in the city (WORLD_RIGS).
// --build mix / --side mix: phones (and their runs) take turns through the open builds and the sides.
// --greed: salvage the phone wants before it heads for a pad; it also goes when hurt or after --runtime seconds.
// --keys: walk with WASD instead of the touch stick (it switches by itself if the stick throws).
// --verbose: print each phone's state every couple of seconds (position, hp, goal, pad distance, extract progress).
// --log: write the server's whole output to a file (its play log can be read with node tools/logs.js --file <file>).
// --shots: save screenshots of the first phone on the launch screen, 30 s / 1 / 2 / 3 min into each run, on a pad,
//   and after the run.  --every n: also one every n seconds of a run.  --shotphones n: screenshot the first n phones.
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import * as S from '../src/shared/sim.js';
const { chromium, devices } = createRequire(import.meta.url)('playwright');   // (installed globally: found on NODE_PATH, which import doesn't look at)
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const { values: cli } = parseArgs({
  options: {
    phones: { type: 'string', default: '1' }, runs: { type: 'string', default: '1' }, port: { type: 'string' },
    build: { type: 'string', default: 'scavenger' }, side: { type: 'string', default: 'human' }, stash: { type: 'string', default: '1000' },
    greed: { type: 'string', default: '150' }, runtime: { type: 'string', default: '240' }, verbose: { type: 'boolean', default: false },
    shots: { type: 'string', default: '' }, seed: { type: 'string', default: '' }, tune: { type: 'string' }, every: { type: 'string', default: '0' },
    shotphones: { type: 'string', default: '1' }, keys: { type: 'boolean', default: false }, rigs: { type: 'string' }, size: { type: 'string' }, log: { type: 'string', default: '' },
  },
  strict: false,
});
const PHONES = +cli.phones, RUNS = +cli.runs, PORT = +(cli.port ?? (3150 + (process.pid % 400)));
const BUILD = cli.build, SIDE = cli.side, STASH = +cli.stash, GREED = +cli.greed, RUNTIME = +cli.runtime;
const VERBOSE = !!cli.verbose, SHOTS = cli.shots, SEED = cli.seed, TUNE = cli.tune ?? (process.env.TUNE || '');
const EVERY = +cli.every, SHOTPHONES = +cli.shotphones, KEYS = !!cli.keys;
const SIDES = ['human', 'visitor'], UNLOCKED = ['assault', 'brawler', 'scout', 'mechanic'];
const BUILDS = ['scavenger', ...UNLOCKED];   // (the human-side names: a visitor phone flies each one's twin)
if (BUILD !== 'mix' && !S.BUILDS[BUILD]) throw new Error(`unknown build ${BUILD}: ${Object.keys(S.BUILDS).join(' ')}`);
const k0 = n => n - 1;
const buildOf = (n, r) => (BUILD === 'mix' ? BUILDS[(k0(n) + r) % BUILDS.length] : BUILD);
const sideOf = n => (SIDE === 'mix' ? SIDES[k0(n) % 2] : SIDE);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const SCORE = Object.fromEntries(Object.entries(S.GEAR).map(([k, g]) => [k, g.score || 0]));
const SLOT = Object.fromEntries(Object.entries(S.GEAR).map(([k, g]) => [k, ['weapon', 'armor', 'gadget'].indexOf(g.slot)]));
const NAMES = Object.fromEntries(Object.entries(S.GEAR).map(([k, g]) => [g.name, k]));
const TIERS = Object.entries(S.GEAR_TIERS).map(([t, d]) => [+t, d && d.name]).filter(([t]) => t > 1).sort((a, b) => b[1].length - a[1].length);   // (MK III before MK II)
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer() {
  const env = { ...process.env, PORT };
  if (cli.rigs) env.WORLD_RIGS = cli.rigs;
  if (cli.size) env.WORLD_SIZE = cli.size;
  if (SEED) env.SEED = SEED; if (TUNE) env.TUNE = TUNE;
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'src/server/index.js')], { env });
  let log = '', up = false;
  return new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error('server did not start:\n' + log)), 60000);
    const on = d => { log += d; if (!up && /running on/.test(log)) { up = true; clearTimeout(t); ok({ srv, log: () => log }); } };
    srv.stdout.on('data', on); srv.stderr.on('data', on);
    srv.on('exit', c => { if (!up) fail(new Error(`server exited ${c}:\n${log}`)); else if (c) console.log(`server exited ${c}`); });
  });
}

// ---------- the map: a walk grid from the city's walls (a person sees the streets; the phone plans along them) ----------
const CELL = 16, PAD = 13;   // grid cell, and how far a drone (radius 10) keeps off a wall
let mapOf = null;
function buildMap(city, size, walls) {
  if (mapOf && mapOf.city === city && mapOf.size === size) return mapOf;
  const half = size / 2, n = Math.ceil(size / CELL), solid = new Uint8Array(n * n);
  for (const w of walls) {
    const x0 = Math.max(0, Math.floor((w.x - PAD + half) / CELL)), x1 = Math.min(n - 1, Math.floor((w.x + w.w + PAD + half) / CELL));
    const y0 = Math.max(0, Math.floor((w.y - PAD + half) / CELL)), y1 = Math.min(n - 1, Math.floor((w.y + w.h + PAD + half) / CELL));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) solid[y * n + x] = 1;
  }
  for (let i = 0; i < n; i++) solid[i] = solid[(n - 1) * n + i] = solid[i * n] = solid[i * n + n - 1] = 1;
  return (mapOf = { city, size, half, n, solid });
}
const cellOf = (m, x, y) => [Math.max(0, Math.min(m.n - 1, Math.floor((x + m.half) / CELL))), Math.max(0, Math.min(m.n - 1, Math.floor((y + m.half) / CELL)))];
const centre = (m, cx, cy) => ({ x: (cx + 0.5) * CELL - m.half, y: (cy + 0.5) * CELL - m.half });
function freeNear(m, cx, cy) {   // the nearest open cell (a crate stands against a wall: its own cell is in the wall's margin)
  if (!m.solid[cy * m.n + cx]) return [cx, cy];
  for (let r = 1; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= m.n || y >= m.n) continue;
    if (!m.solid[y * m.n + x]) return [x, y];
  }
  return [cx, cy];
}
function lineFree(m, a, b) {   // a straight walk between two cells stays off the walls
  let [x0, y0] = a; const [x1, y1] = b, dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    if (m.solid[y0 * m.n + x0]) return false;
    if (x0 === x1 && y0 === y1) return true;
    const e2 = 2 * err;
    if (e2 > -dy && e2 < dx) { if (m.solid[y0 * m.n + x0 + sx] || m.solid[(y0 + sy) * m.n + x0]) return false; }   // (no cutting corners)
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
}
// A* over the grid (8 ways), then string-pulled to the corners; null when there's no way (or it's too far to search)
function findPath(m, from, to) {
  const n = m.n, s = freeNear(m, ...cellOf(m, from.x, from.y)), g = freeNear(m, ...cellOf(m, to.x, to.y));
  const si = s[1] * n + s[0], gi = g[1] * n + g[0];
  if (si === gi) return [to];
  const cost = new Float32Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n);
  const heap = [], h = i => { const x = i % n, y = (i / n) | 0, dx = Math.abs(x - g[0]), dy = Math.abs(y - g[1]); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  const push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let b = k; if (l < heap.length && heap[l][0] < heap[b][0]) b = l; if (r < heap.length && heap[r][0] < heap[b][0]) b = r; if (b === k) break; [heap[b], heap[k]] = [heap[k], heap[b]]; k = b; } } return top; };
  cost[si] = 0; push(h(si), si);
  let found = false, steps = 0;
  while (heap.length && steps++ < n * n) {
    const [, i] = pop(); if (done[i]) continue; done[i] = 1;
    if (i === gi) { found = true; break; }
    const x = i % n, y = (i / n) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const j = ny * n + nx; if (m.solid[j] || done[j]) continue;
      if (dx && dy && (m.solid[y * n + nx] || m.solid[ny * n + x])) continue;
      const c = cost[i] + (dx && dy ? 1.414 : 1);
      if (c < cost[j]) { cost[j] = c; prev[j] = i; push(c + h(j), j); }
    }
  }
  if (!found) return null;
  const cells = []; for (let i = gi; i !== -1; i = prev[i]) cells.push([i % n, (i / n) | 0]); cells.reverse();
  const out = []; let a = 0;
  while (a < cells.length - 1) { let b = cells.length - 1; while (b > a + 1 && !lineFree(m, cells[a], cells[b])) b--; out.push(centre(m, ...cells[b])); a = b; }
  out[out.length - 1] = to;
  return out;
}

async function phone(browser, n, results, server) {
  const c = await browser.newContext({ ...devices['iPhone 13'] });
  const builds = BUILD === 'mix' ? BUILDS : [BUILD];
  await c.addInitScript(([b, s, r, name, unl]) => {
    if (sessionStorage.pt) return; sessionStorage.pt = 1;
    Object.assign(localStorage, { rbuild: b, rside: s, rstash: r, rname: name, runlocked: JSON.stringify(unl) });
  }, [buildOf(n, 0), sideOf(n), STASH, `TEST${n}`, [...new Set([...UNLOCKED, ...builds])]]);
  const p = await c.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('response', q => { if (q.status() >= 400) errors.push(`HTTP ${q.status()} ${q.request().method()} ${q.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  p.on('console', msg => { if (msg.type() === 'error' || (msg.type() === 'warning' && !/GPU|WebGL|AudioContext|GL Driver/i.test(msg.text()))) errors.push(`console ${msg.type()}: ${msg.text().slice(0, 200)}`); });
  await p.goto(`http://localhost:${PORT}`);
  await p.waitForFunction(() => window.brakinglight && brakinglight.room && brakinglight.me && brakinglight.room.state.players.get(String(brakinglight.me)) && brakinglight.room.state.walls.length, null, { timeout: 60000 });
  const cdp = await c.newCDPSession(p);
  // right thumb: every 50 ms aim at the nearest rig or sentry within 260 and hold it there (the gun fires on a lock, as for anyone)
  await p.evaluate(() => {
    window.pt = { shots: 0, aimOn: 0, ticks: 0, last: null, jobs: 0, jobPay: 0, said: [] };
    brakinglight.room.onMessage('ev', evs => {
      for (const e of evs) {
        if (e[0] === 'b' && e[6] === brakinglight.me) pt.shots++;
        else if (e[0] === 'L' && e[1] === brakinglight.me) pt.last = e[2];
        else if (e[0] === 'J' && e[1] === brakinglight.me) { pt.jobs++; pt.jobPay += e[2]; }
      }
    });
    setInterval(() => {
      const st = brakinglight.room.state, me = st.players.get(String(brakinglight.me)); if (!me || me.s !== 'in') return;
      const v = (o, k) => o[k], mx = v(me, 'x'), my = v(me, 'y'); let best = null, bd = 260;
      const consider = (o, x, y) => { const d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = { x, y }; } };
      st.players.forEach((o, k) => { if (k !== String(brakinglight.me) && o.s === 'in') consider(o, v(o, 'x'), v(o, 'y')); });
      st.sentries.forEach(q => consider(q, v(q, 'x'), v(q, 'y')));
      pt.ticks++; if (best) pt.aimOn++;
      brakinglight.setAim(best ? Math.atan2(best.y - my, best.x - mx) : null);
    }, 50);
  });
  const shot = async name => { if (SHOTS && n <= SHOTPHONES) await p.screenshot({ path: path.join(SHOTS, `p${n}-${name}.png`) }).catch(() => {}); };
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q.x, y: q.y, id: i + 1 })) });
  const press = sel => p.evaluate(sel => { const b = document.querySelector(sel); if (!b) return false; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return true; }, sel);
  const walls = await p.evaluate(() => ({ city: brakinglight.room.state.city, size: brakinglight.room.state.size, walls: brakinglight.room.state.walls.toArray().map(w => ({ x: w.x, y: w.y, w: w.w, h: w.h })) }));
  const map = buildMap(walls.city, walls.size, walls.walls);
  const read = () => p.evaluate(([SCORE, SLOT, NAMES, TIERS]) => {
    const st = brakinglight.room.state, me = st.players.get(String(brakinglight.me)), goals = [];
    const kit = [me.weapon, me.armor, me.gadget], tiers = [me.wt, me.at, me.gt];
    const better = (v, t) => SCORE[v] > (SCORE[kit[SLOT[v]]] || 0) || (v === kit[SLOT[v]] && t > tiers[SLOT[v]]);
    const mods = me.mods ? me.mods.split(/[+,]/).filter(Boolean) : [];
    st.crates.forEach((cr, id) => { if (!cr.open) goals.push({ id: 'c' + id, x: cr.x, y: cr.y, crate: 1, t: cr.t, vault: cr.v }); });
    st.items.forEach((it, id) => {
      if (it.k === 'g' ? better(it.v, it.t) : it.k === 'd' ? mods.length < 2 && !mods.includes(it.v) : true) goals.push({ id: 'i' + id, x: it.x, y: it.y, k: it.k });
    });
    // the loot card: take what beats the kit (gear) or fills a free mount (mod); with several things in reach, look
    // through the tabs for one worth taking (the card says what's what by name, as a person reads it)
    const off = document.getElementById('offer'), card = off && off.style.display === 'block';
    const gearIn = txt => { const k = Object.keys(NAMES).filter(nm => txt.startsWith(nm)).sort((a, b) => b.length - a.length)[0]; if (!k) return null;
      const rest = txt.slice(k.length), t = TIERS.find(([, nm]) => nm && rest.includes(nm)); return { v: NAMES[k], t: t ? t[0] : 1 }; };
    const tap = b => b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    let took = '';
    if (card) {
      const btn = off.querySelector('.acts button'), txt = btn ? btn.textContent.replace(/ \[[A-Z]\]$/, '') : '';
      const g = /^(EQUIP|TAKE) /.test(txt) ? gearIn(txt.replace(/^(EQUIP|TAKE) /, '')) : null;
      if (btn && (/^FIT /.test(txt) || (g && better(g.v, g.t)))) { tap(btn); took = txt; }
      else {
        const tab = [...off.querySelectorAll('.tabs button:not(.on)')].find(b => { const t = b.textContent; if (/^MOD: /.test(t)) return mods.length < 2; const q = gearIn(t); return q && better(q.v, q.t); });
        if (tab) tap(tab);
      }
    }
    let up = 0, foes = 0; st.players.forEach((o, k) => { if (o.s === 'in') { up++; if (k !== String(brakinglight.me) && Math.hypot(o.x - me.x, o.y - me.y) < 400) foes++; } });
    return { pads: [...st.pads].map(d => ({ x: d.x, y: d.y, open: d.open, call: d.call, in: d.in, out: d.out })), goals, took,
      kit: kit.filter(Boolean).join('+') + (me.mods ? `(${me.mods})` : ''), s: me.s, hp: me.hp, ar: me.ar, kills: me.kills, salvage: me.salvage,
      relics: me.relics, cores: me.cores, ext: me.ext, t: st.t, x: me.x, y: me.y, up, foes, sentries: st.sentries.size, build: me.build, side: me.side,
      killer: me.killer, stash: +localStorage.rstash || 0, bank: JSON.parse(localStorage.rarchive || '[]').length, perf: brakinglight.perf || null,
      shots: pt.shots, aimOn: pt.aimOn, ticks: pt.ticks, last: pt.last, jobs: pt.jobs, jobPay: pt.jobPay };
  }, [SCORE, SLOT, NAMES, TIERS]);

  let left = false, i = 0;
  // the left thumb: real touch on the move stick. If the stick throws (its handler gets no data: see the report it
  // prints), the phone walks with the keyboard instead (WASD, which a phone with a keyboard has too), so the run goes on
  let keysHeld = new Set(), useKeys = KEYS, L = null;
  const setKeys = async want => {
    for (const k of keysHeld) if (!want.has(k)) await p.keyboard.up(k);
    for (const k of want) if (!keysHeld.has(k)) await p.keyboard.down(k);
    keysHeld = want;
  };
  const steer = async (a, pp) => {
    if (useKeys) {   // 8 ways, the nearest to the angle
      const o = Math.round(a / (Math.PI / 4)), dx = Math.round(Math.cos(o * Math.PI / 4)), dy = Math.round(Math.sin(o * Math.PI / 4));
      return setKeys(new Set([dx > 0 && 'KeyD', dx < 0 && 'KeyA', dy > 0 && 'KeyS', dy < 0 && 'KeyW'].filter(Boolean)));
    }
    if (!left) { await touch('touchStart', [L]); left = true; }
    await touch('touchMove', [{ x: L.x + Math.cos(a) * pp, y: L.y + Math.sin(a) * pp }]);
    if (!KEYS && errors.some(e => /reading 'force'/.test(e))) {
      useKeys = true; await touch('touchEnd', []).catch(() => {}); left = false;
      console.log(`  p${n}: the move stick throws on touch (${errors.find(e => /force/.test(e))}): walking with the keyboard instead`);
    }
  };
  const lift = async () => { if (left) { await touch('touchEnd', []).catch(() => {}); left = false; } if (keysHeld.size) await setKeys(new Set()); };
  for (let run = 0; run < RUNS; run++) {
    // ---- the launch screen: wait for it, pick a rig and a mission, LAUNCH ----
    let r = await read(); const tw = Date.now();
    while (r.s === 'in' || !(await p.isVisible('#builds button.launch'))) { if (Date.now() - tw > 30000) throw new Error(`phone ${n}: no launch screen`); await sleep(300); r = await read(); }
    await sleep(2500);   // (RELAUNCH: a phone can go again a couple of seconds after its last run ended)
    if (run === 0) await shot('launch-screen');
    const want = S.BUILDS[S.buildFor(buildOf(n, run), sideOf(n))];
    await press('#builds .loadout-bar'); await sleep(150);
    const picked = await p.evaluate(name => {
      const b = [...document.querySelectorAll('#builds .lo-drawer button')].find(x => !x.classList.contains('side') && !x.classList.contains('mslot') && x.querySelector('b') && x.querySelector('b').textContent.replace(x.querySelector('b i')?.textContent || '', '').trim() === name);
      if (!b) return false; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return true;
    }, want.name);
    await sleep(150); await press('#builds .loadout-bar'); await sleep(150);
    await press('#builds button.mission'); await sleep(150);   // (the bounties fold into one line until opened)
    const jobs = await p.$$eval('#builds .jobs button.job', bs => bs.map(b => b.querySelector('b').textContent));
    const jobIx = (k0(n) + run) % Math.max(1, jobs.length);
    await press(`#builds .jobs button.job:nth-child(${jobIx + 1})`); await sleep(150);
    const label = await p.textContent('#builds button.launch span').catch(() => '');
    await p.evaluate(() => { pt.last = null; });   // (this run's end-of-run summary, when it comes)
    const before = await read();
    let tl = Date.now(), taps = 0;
    while (r.s !== 'in') {
      if (taps === 0 || Date.now() - tl > 6000) { await p.tap('#builds button.launch').catch(() => press('#builds button.launch')); taps++; tl = Date.now(); }
      if (taps > 4) throw new Error(`phone ${n}: LAUNCH did nothing (${label})`);
      await sleep(200); r = await read();
    }
    const sticks = await p.evaluate(() => brakinglight.sticks); L = sticks && sticks.move; const push = sticks ? Math.min(45, sticks.r * 0.8) : 45;
    if (!L) throw new Error(`phone ${n}: no move stick in the field`);
    const start = r, t0 = Date.now(), shots = {};
    const bad = new Set();   // goals given up on this run
    let goal = null, goalT = 0, pathTo = null, path_ = null, pathT = 0, trail = [], detour = 0, side = 1, waitT = 0, padSeen = false, tookLog = [];
    if (VERBOSE) console.log(`  p${n} run ${run + 1} launched ${r.build} (${label}) at ${r.x | 0},${r.y | 0}${picked ? '' : ' (rig not found in the drawer)'}`);
    // ---- the field ----
    while (r.s === 'in' && Date.now() - t0 < (RUNTIME + 180) * 1000) {
      const el = (Date.now() - t0) / 1000;
      for (const s of [30, 60, 120, 180]) if (el >= s && !shots[s]) { shots[s] = 1; await shot(`run${run + 1}-${s < 60 ? s + 's' : s / 60 + 'min'}`); }
      if (EVERY && el >= (shots.next || EVERY)) { shots.next = (Math.floor(el / EVERY) + 1) * EVERY; await shot(`run${run + 1}-t${String(Math.floor(el)).padStart(3, '0')}`); }
      if (r.took) tookLog.push(r.took.replace(/ \[E\]$/, ''));
      const leave = r.salvage >= GREED || r.hp < 45 || el > RUNTIME;
      const d2 = o => Math.hypot(o.x - r.x, o.y - r.y);
      // where to: an open pad (one that won't shut before the lift comes), else the pad that opens soonest; or loot
      let g = null, mode = 'wander';
      if (leave) {
        const ok = r.pads.filter(d => d.open && (d.call || d.out > 12 + d2(d) / 150));
        const pad = ok.sort((a, b) => d2(a) - d2(b))[0] || [...r.pads].filter(d => !d.open).sort((a, b) => (a.in + d2(a) / 150) - (b.in + d2(b) / 150))[0];
        if (pad) { g = { id: `pad${pad.x},${pad.y}`, x: pad.x, y: pad.y, pad }; mode = pad.open ? 'to pad' : `to pad (opens in ${pad.in}s)`; }
      }
      if (!g) {
        let gd = 900; for (const o of r.goals) { if (bad.has(o.id)) continue; const d = d2(o) * (o.crate ? 1 : 0.7); if (d < gd) { gd = d; g = o; } }
        if (g) mode = g.crate ? (g.vault ? 'to vault' : 'to crate') : `to loot ${g.k}`;
      }
      if (!g) {   // nothing in sight: a far point of the city (a new one now and then)
        if (!goal || !goal.wander || d2(goal) < 60 || Date.now() - goalT > 45000) {
          const lim = map.half * 0.85, a = Math.random() * Math.PI * 2, far = 500 + Math.random() * 1000, c = v => Math.max(-lim, Math.min(lim, v));
          goal = { id: 'w' + i, wander: 1, x: c(r.x + Math.cos(a) * far), y: c(r.y + Math.sin(a) * far) }; goalT = Date.now(); pathTo = null;
        }
        g = goal;
      }
      if (!goal || g.id !== goal.id) { goal = g; goalT = Date.now(); pathTo = null; }
      goal = Object.assign(goal, g);
      // given up on a crate or loot that it's been after for too long (behind a wall, under someone's feet)
      if (!goal.pad && !goal.wander && Date.now() - goalT > (goal.crate ? 25000 : 15000)) { bad.add(goal.id); goal = null; pathTo = null; await lift(); r = await read(); continue; }
      const dg = d2(goal);
      const onPad = goal.pad && goal.pad.open && dg < 26, atCrate = goal.crate && dg < 45, waitPad = goal.pad && !goal.pad.open && dg < 60;
      if (VERBOSE && i % 16 === 0) console.log(`  p${n} ${fmt(el)} at ${r.x | 0},${r.y | 0} hp ${r.hp}+${r.ar} salvage ${r.salvage} kills ${r.kills} ${mode} ${dg | 0} away${goal.pad ? ` (pad ${goal.pad.open ? 'open' : 'shut'}${goal.pad.call ? `, lift in ${goal.pad.call}s` : ''})` : ''} ext ${r.ext}% foes ${r.foes}${detour ? ' (unsticking)' : ''}`);
      if (onPad && !padSeen) { padSeen = true; await shot(`run${run + 1}-pad`); }
      // the way there: planned on the walk grid (again every few seconds, or when it changes)
      if (!pathTo || pathTo !== goal.id || Date.now() - pathT > 4000 || !path_ || !path_.length) {
        path_ = findPath(map, r, goal); pathTo = goal.id; pathT = Date.now();
        if (!path_) {   // no way found on the grid: give up on loot; for a pad or a walk, head straight for it and let the unsticking sort it out
          if (!goal.pad && !goal.wander) { bad.add(goal.id); pathTo = null; r = await read(); i++; continue; }
          path_ = [{ x: goal.x, y: goal.y }];
        }
      }
      while (path_.length > 1 && d2(path_[0]) < 20) path_.shift();
      const wp = path_[0];
      let mv = Math.atan2(wp.y - r.y, wp.x - r.x);
      // stuck (barely moved in the last second while pushing): sidestep for a moment
      trail.push({ x: r.x, y: r.y }); if (trail.length > 8) trail.shift();
      const still = onPad || atCrate || waitPad;
      if (!detour && !still && trail.length === 8 && Math.hypot(trail[0].x - r.x, trail[0].y - r.y) < 12) { detour = 8; side = -side; pathTo = null; }
      if (detour) { detour--; mv += side * 1.6; }
      if (still) { await lift(); waitT += 0.12; }
      else {
        const pp = detour ? 45 : goal.pad || goal.crate || !goal.wander ? Math.min(push, 12 + dg) : push;   // ease off at the end so it doesn't overshoot
        await steer(mv, pp);
      }
      await sleep(120); i++; r = await read();
    }
    await lift(); trail = [];
    const timedOut = r.s === 'in';
    await sleep(1500);   // (the stash and the end-of-run summary land a moment after)
    // the phone keeps what a run paid in memory and writes it out at the next change on the launch screen (or when the
    // page is put away), so tap the rig that's already picked, the way a person looking over their rigs would
    await press('#builds .loadout-bar'); await sleep(150); await press('#builds .lo-drawer button.on:not(.side)'); await sleep(150); await press('#builds .loadout-bar'); await sleep(150);
    const end = await read();
    await shot(`run${run + 1}-end`);
    const last = end.last;
    const how = timedOut ? 'still in (gave up)' : end.s === 'out' ? 'extracted' : 'downed';
    const res = { phone: n, run: run + 1, build: start.build, side: start.side, job: jobs[jobIx] || '?', how, life: (Date.now() - t0) / 1000, kills: end.kills,
      salvage: last ? last.salvage : end.salvage, stash: end.stash - before.stash, relics: end.bank - before.bank, kit: end.kit, by: end.killer || (last && last.by) || '',
      jobDone: last ? last.jobDone : end.jobs > before.jobs, aim: Math.round(100 * (end.aimOn - start.aimOn) / Math.max(1, end.ticks - start.ticks)), shots: end.shots - start.shots,
      took: tookLog, padSeen, perf: end.perf };
    results.push(res);
    console.log(`phone ${n} run ${res.run}  ${res.build.padEnd(10)} ${res.how.padEnd(9)} life ${fmt(res.life)}  kills ${res.kills}  salvage ${res.salvage}  stash ${res.stash >= 0 ? '+' : ''}${res.stash}`
      + `  relics ${res.relics >= 0 ? '+' : ''}${res.relics}  mission ${res.job}${res.jobDone ? ' DONE' : ''}  kit ${res.kit}${res.took.length ? ` (took ${res.took.length})` : ''}`
      + `  shots ${res.shots} aiming ${res.aim}%${res.how === 'downed' && res.by ? `  by ${res.by}` : ''}${res.perf ? `  ${res.perf.fps} fps (slowest 5% ${res.perf.low}), ping ${res.perf.ping} ms` : ''}`);
  }
  if (errors.length) console.log(`phone ${n} page errors:\n  ` + [...new Set(errors)].join('\n  '));
  await c.close();
}

(async () => {
  const { srv, log } = await startServer();
  const browser = await chromium.launch(), results = [];
  try {
    console.log(`${PHONES} phone(s), ${RUNS} run(s) each, build ${BUILD}, side ${SIDE}, greed ${GREED}, runtime ${RUNTIME}s${cli.size ? `, size ${cli.size}` : ''}${cli.rigs ? `, rigs ${cli.rigs}` : ''}${SEED ? `, seed ${SEED}` : ''}${TUNE ? `, tune ${TUNE}` : ''}, port ${PORT}`);
    const out = await Promise.allSettled(Array.from({ length: PHONES }, (_, k) => phone(browser, k + 1, results)));
    for (const o of out) if (o.status === 'rejected') console.log('phone failed: ' + (o.reason && o.reason.stack || o.reason));
    if (results.length) {
      const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
      const count = k => results.filter(r => r.how === k).length;
      console.log(`summary  ${results.length} run(s)  extracted ${count('extracted')}  downed ${count('downed')}  gave up ${count('still in (gave up)')}`
        + `  median life ${fmt(med(results.map(r => r.life)))}  median salvage ${med(results.map(r => r.salvage))}  median stash ${med(results.map(r => r.stash))}`
        + `  kills ${results.reduce((s, r) => s + r.kills, 0)}  missions done ${results.filter(r => r.jobDone).length}  reached a pad ${results.filter(r => r.padSeen).length}`);
    }
    const errs = log().split('\n').filter(l => /seed|rror|warn/i.test(l));
    console.log('server:\n  ' + errs.slice(0, 20).join('\n  '));
    if (cli.log) fs.writeFileSync(cli.log, log());
  } finally { await browser.close(); srv.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
