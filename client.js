// Braking Light client: a Phaser scene drawing the match that Colyseus keeps in sync with the server.
// The 8-bit look: every sprite is built from strings of palette letters, and the world camera
// zooms in so one art pixel is PX screen pixels. A second camera draws the HUD at screen scale.
// Bundled by esbuild when the server starts (server.js); Phaser itself comes from its own script tag.
import { Client } from '@colyseus/sdk';
import { Predict } from '@colyseus/sdk/predict';
import { html, render, nothing } from 'lit-html';
import VirtualJoyStick from 'phaser4-rex-plugins/plugins/virtualjoystick.js';
import { zzfx, ZZFX } from 'zzfx';
import * as S from './shared/sim.js';
import * as L from './shared/lore.js';   // the world's words, from LORE.md
const PX = 3;                                    // screen px per art pixel
const MINI = 84, MINI_Y = 28;                     // the minimap: its side and top, in screen px (top right, under KILLS)
const { GEAR, SLOTS, PAD_R, EXTRACT } = S;   // the gear table and extraction sizes are shared with the server
let room = null, me = 0, walls = [], watchId = 0, wonMatch = -1;
let districts = [];   // the city's district centres ({x, y, k}): the ground and the ruins look their kind (a point belongs to the nearest)
const districtOf = (x, y) => (districts.length ? districts.reduce((m, c) => (Math.hypot(c.x - x, c.y - y) < Math.hypot(m.x - x, m.y - y) ? c : m)).k : '');
// the canvas's resolution: screen pixels per CSS pixel, at most RES. The art is PX CSS pixels a pixel, so a lower
// resolution still lands every art pixel on whole screen pixels (the browser scales the canvas up, pixelated), and the
// phone fills far fewer pixels a frame: a 3x phone at 3 fills 9 times as many as at 1, for the same picture.
const RES = (() => { try { return +localStorage.rres || 1; } catch { return 1; } })();   // (localStorage.rres overrides it, to compare)
const resOf = () => Math.min(window.devicePixelRatio || 1, RES);
let dpr = resOf();

// ---------- a tiny 3x5 pixel font (5 rows of 3) ----------
const GLYPHS = {
  A: '.#. #.# ### #.# #.#', B: '##. #.# ##. #.# ##.', C: '.## #.. #.. #.. .##', D: '##. #.# #.# #.# ##.', E: '### #.. ##. #.. ###',
  F: '### #.. ##. #.. #..', G: '.## #.. #.# #.# .##', H: '#.# #.# ### #.# #.#', I: '### .#. .#. .#. ###', J: '..# ..# ..# #.# .#.',
  K: '#.# #.# ##. #.# #.#', L: '#.. #.. #.. #.. ###', M: '#.# ### ### #.# #.#', N: '##. #.# #.# #.# #.#', O: '.#. #.# #.# #.# .#.',
  P: '##. #.# ##. #.. #..', Q: '.#. #.# #.# ##. .##', R: '##. #.# ##. #.# #.#', S: '.## #.. .#. ..# ##.', T: '### .#. .#. .#. .#.',
  U: '#.# #.# #.# #.# ###', V: '#.# #.# #.# #.# .#.', W: '#.# #.# ### ### #.#', X: '#.# #.# .#. #.# #.#', Y: '#.# #.# .#. .#. .#.',
  Z: '### ..# .#. #.. ###', 0: '### #.# #.# #.# ###', 1: '.#. ##. .#. .#. ###', 2: '##. ..# .#. #.. ###', 3: '##. ..# .#. ..# ##.',
  4: '#.# #.# ### ..# ..#', 5: '### #.. ##. ..# ##.', 6: '.## #.. ### #.# ###', 7: '### ..# .#. .#. .#.', 8: '### #.# ### #.# ###',
  9: '### #.# ### ..# ##.', '/': '..# ..# .#. #.. #..', '.': '... ... ... ... .#.', ',': '... ... ... .#. #..', '!': '.#. .#. .#. ... .#.',
  '?': '##. ..# .#. ... .#.', ':': '... .#. ... .#. ...', '+': '... .#. ### .#. ...', '-': '... ... ### ... ...', "'": '.#. .#. ... ... ...',
  '#': '#.# ### #.# ### #.#', '(': '.#. #.. #.. #.. .#.', ')': '.#. ..# ..# ..# .#.', ' ': '... ... ... ... ...',
};
for (const k in GLYPHS) GLYPHS[k] = GLYPHS[k].split(' ').join('');
const FONT_CHARS = Object.keys(GLYPHS).join('');
const cleanCache = new Map();
function clean(s) {
  const k = String(s);
  let v = cleanCache.get(k);
  if (v !== undefined) return v;
  v = k.replace(/[^\x20-\x7e]/g, '').trim().toUpperCase().split('').filter(c => GLYPHS[c]).join('');
  if (cleanCache.size > 512) cleanCache.clear();
  cleanCache.set(k, v);
  return v;
}
// in-place array compaction (avoids per-frame filter() allocations)
function compact(arr, keep) {
  let w = 0;
  for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[w++] = arr[i];
  arr.length = w;
}
// the canvas version, for the title on the join screen
function canvasText(c, s, x, y, sc, col, align = 'left', shadow = '#000') {
  s = clean(s);
  const w = s.length * 4 * sc - sc, x0 = Math.round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);
  for (const [color, off] of shadow ? [[shadow, sc], [col, 0]] : [[col, 0]]) {
    c.fillStyle = color;
    for (let i = 0; i < s.length; i++) for (let k = 0; k < 15; k++) if (GLYPHS[s[i]][k] === '#') c.fillRect(x0 + i * 4 * sc + (k % 3) * sc + off, y + ((k / 3) | 0) * sc + off, sc, sc);
  }
}
const hexCache = Object.create(null);
const hex = c => (hexCache[c] ??= parseInt(c.slice(1), 16));

// ---------- sprites: strings of palette letters, baked once into little canvases ----------
const cache = {};
// 1 when an effect starts at t0, easing to 0 over len ms
const fade = (now, t0, len) => Math.max(0, 1 - (now - t0) / len);
function sprite(key, rows, pal, flip) {
  const id = key + (flip ? '<' : '>');
  if (cache[id]) return cache[id];
  if (typeof pal === 'function') pal = pal();   // a palette can be built lazily, only when the sprite isn't cached yet
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((r, y) => [...(flip ? [...r].reverse().join('') : r)].forEach((ch, x) => {
    if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); }
  }));
  c.key = id;
  return (cache[id] = c);
}
const mix = (h1, h2, t) => { const a = hex(h1), b = hex(h2), f = s => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return '#' + ((f(16) << 16) | (f(8) << 8) | f(0)).toString(16).padStart(6, '0'); };
const white = rows => Object.fromEntries([...new Set(rows.join(''))].filter(c => c !== '.').map(c => [c, '#fff']));

// a raider drone (11x14): a humanoid frame in pale plating, a faceless helmet with a visor slit that
// glows in the operator's colour (bots too: nothing marks a rig as a bot), shoulder plates and a chest core.
// Drawn three-quarter, facing right (flipped for left); seen from behind (no visor, no core) when walking up.
const RAIDER = ['....kkk....', '...kaaak...', '..kaAeeek..', '...kAAAk...', '..kkkakkk..', 'kssaaaaassk', 'ksAaacaaAsk', '.kkAaaaAkk.', '...kAsAk...'];
// the legs: standing, then a four-step walk (stride, right foot lifted, stride, left foot lifted)
const RLEGS = [
  ['..kaakaak..', '..kAk.kAk..', '..kak.kak..', '..kAk.kAk..', '..kkk.kkk..'],
  ['..kaakaak..', '..kAk.kAk..', '.kak...kak.', '.kAk...kAk.', 'kkk.....kkk'],
  ['..kaakaak..', '..kAk.kAk..', '..kak.kkk..', '..kAk......', '..kkk......'],
  ['..kaakaak..', '..kAk.kAk..', '.kak...kak.', '.kAk...kAk.', 'kkk.....kkk'],
  ['..kaakaak..', '..kAk.kAk..', '..kkk.kak..', '......kAk..', '......kkk..'],
];
// the Visitors' drones: a hovering shell with one eye, trailing feelers that sway as it moves
const VISITOR = ['...kkkkk...', '..kAaaaAk..', '.kAaeeeaAk.', '.kaeEEEeak.', '.kAaeeeaAk.', '..kAaaaAk..', '.kskkkkksk.', 'ksAk.c.kAsk', 'k.sk...ks.k'];
const VTAIL = ['...kAsAk...', '....kak....', '....kAk....', '.....k.....', '....k.k....'];
const shift = (r, n) => (n > 0 ? '.'.repeat(n) + r.slice(0, r.length - n) : n < 0 ? r.slice(-n) + '.'.repeat(-n) : r);
const VSWAY = [[0, 0, 0, 0, 0], [0, 0, 1, 1, 2], [0, 0, 0, 0, 0], [0, 0, -1, -1, -2], [0, 0, 0, 0, 0]];   // per walk step, how far each tail row trails
const backOf = rows => rows.map(r => r.replace(/[eE]/g, 'A').replace(/c/g, 'a'));   // from behind: no visor or eye, no core
// the rows for each look (raider/visitor × front/back × walk frame), built once
const RROWS = {};
for (const visitor of [false, true]) for (const back of [false, true]) for (let f = 0; f < 5; f++) {
  const rows = visitor ? [...VISITOR, ...VTAIL.map((r, i) => shift(r, VSWAY[f][i]))] : [...RAIDER, ...RLEGS[f]];
  RROWS[(visitor ? 'v' : '') + (back ? 'b' : '') + f] = back ? backOf(rows) : rows;
}
// how hard your own shot jolts your view (art px), by gun: heavier guns harder
const SHAKE = { pistol: 2, rifle: 1.5, scatter: 4, rail: 5, smg: 1, bouncer: 2, frag: 6, nailer: 3, seal_carbine: 3 };
const SND = { seal_carbine: 'seal' };   // Visitor guns map to their sung twin ('v' + like)
for (const [k, g] of Object.entries(GEAR)) if (g.like && g.slot === 'weapon') { SHAKE[k] ??= SHAKE[g.like]; SND[k] = 'v' + g.like; }   // Visitor guns: their human twin's kick, a sung version of its sound
function raiderSpr(color, frame, flip, hurt, auto, visitor, back) {
  const v = (visitor ? 'v' : '') + (back ? 'b' : ''), rows = RROWS[v + frame];
  if (hurt) return sprite('rh' + v + frame, rows, () => white(rows), flip);
  return sprite('r' + v + color + frame + (auto ? 'a' : ''), rows, () => { const glow = auto ? '#ff3a2a' : mix(color, '#ffffff', 0.3); return visitor ? { k: '#0d0b09', a: '#3e5058', A: '#25323a', s: color, e: glow, E: '#ffffff', c: glow } : { k: '#0d0b09', a: '#c4c7cd', A: '#767b84', s: color, e: glow, c: glow }; }, flip);
}
// a Seal sentry: the city's old quarantine drone, hazard-yellow, one lens (amber on patrol, red with a rig in its sights)
const SENTRY_ROWS = ['..kkkkk..', '.kyykyyk.', 'kyyLELyyk', 'kkkLELkkk', 'kbbbbbbbk', '.kbkbkbk.', '..k...k..'];
const sentrySpr = (on, hurt) => sprite('sentry' + (hurt ? 'h' : on ? 'o' : 'i'), SENTRY_ROWS, hurt ? { k: '#ffffff', y: '#ffffff', b: '#ffffff', L: '#ffffff', E: '#ffffff' }
  : { k: '#0d0b09', y: '#e8b830', b: '#3a3530', L: '#5a1a10', E: on ? '#ff3a2a' : '#ff9f1c' });
// the Warden: heavy elite Seal enforcer (wider armored chassis, twin-bar hazard striping, crimson core)
const WARDEN_ROWS = ['...kkkkkkk...', '.kkyykkkyykk.', 'kyybbLLLbbbyk', 'kykLLEEELkykk', 'kkybbLLLbbkyk', 'kkbbbbbbbbbkk', '.kbykbbbkbyk.', '.kk.kbbbk.kk.', '....k...k....'];
const wardenSpr = (on, hurt) => sprite('warden' + (hurt ? 'h' : on ? 'o' : 'i'), WARDEN_ROWS, hurt ? { k: '#ffffff', y: '#ffffff', b: '#ffffff', L: '#ffffff', E: '#ffffff' }
  : { k: '#0d0b09', y: '#ffbf3f', b: '#2c2824', L: '#6a120a', E: on ? '#ff2a1a' : '#ff7a2a' });
const CRATE = ['kkkkkkkkk', 'kGGGGGGGk', 'kggyyyggk', 'kGGGGGGGk', 'kgggggggk', 'kgggggggk', 'kkkkkkkkk'];
const CRATE_OPEN = ['kkkkkkkkk', 'kdddddddk', 'kdddddddk', 'kgggggggk', 'kgggggggk', 'kgggggggk', 'kkkkkkkkk'];
const crateSpr = open => sprite('crate' + open, open ? CRATE_OPEN : CRATE, { k: '#141008', G: '#6e7a44', g: '#56603a', y: '#e8b830', d: '#1e1a12' });
const vaultSpr = open => sprite('vault' + open, open ? CRATE_OPEN : CRATE, { k: '#0a0e14', G: '#6a86a8', g: '#46607e', y: '#bfe8ff', d: '#121a24' });   // a vault: steel blue, a relic inside
const ITEMS = {
  r: () => sprite('relic', ['..w..', '.wbw.', 'wbBbw', '.wbw.', '..w..'], { w: '#f0f4ff', b: '#7fc8ff', B: '#ffffff' }),   // a relic: something from before
  s: () => sprite('salv', ['.kkk.', 'kyoyk', 'koyok', 'kyoyk', '.kkk.'], { k: '#141008', y: '#e8b830', o: '#a8641e' }),   // salvage
  c: () => sprite('core', ['.kkk.', 'kcyck', 'kyWyk', 'kcyck', '.kkk.'], { k: '#0a141c', c: '#3ddbd9', y: '#ffd23f', W: '#ffffff' }),   // Seal Core: rare crafting/upgrade component
  m: key => {   // rare named material (buyer-preferred hardware or Warden Core)
    const m = S.MATERIALS[key] || { color: '#ffae42' }, c = m.color, d = mix(c, '#000000', 0.45);
    return sprite('mat' + key, ['.kkkkk.', 'kdcCcdk', 'kcCCCck', 'kdcCcdk', '.kkkkk.'], { k: '#0d0b09', c, d, C: '#fff3cf' });
  },
  d: key => {   // weapon attachment (mod): clamped rail module with bright trait/tuning core
    const m = S.MODS[key] || { color: '#7ff0c8' }, c = m.color, d = mix(c, '#000000', 0.45);
    return sprite('mod' + key, ['.kkkkk.', 'kssCssk', 'kdcCcdk', 'kssCssk', '.kkkkk.'], { k: '#0d0b09', s: '#767b84', d, c, C: '#ffffff' });
  },
  g: key => {   // gear: an icon for its slot, in its colour
    const g = GEAR[key] || { slot: 'weapon', color: '#cccccc' }, c = g.color, d = mix(c, '#000000', 0.45);
    if (g.make === 'seal') {   // Seal boss gear: heavy hazard-gold silhouette
      if (g.slot === 'weapon') return sprite('gw' + key, ['kkkkkkkk', 'kykccckk', 'kkcCCck.', '..kkk...'], { k: '#0d0b09', y: '#e8b830', c, C: '#fff3cf' });
      if (g.slot === 'armor') return sprite('ga' + key, ['kkkkkkk', 'kycCcyk', 'kccCcck', '.kycyk.', '..kkk..'], { k: '#0d0b09', y: '#e8b830', c, C: '#fff3cf' });
      return sprite('gg' + key, ['.kkkkk.', 'kycCcyk', 'kcCCCck', '.kdddk.', '..kkk..'], { k: '#0d0b09', y: '#e8b830', c, C: '#fff3cf', d });
    }
    if (g.make === 'visitor') {   // Visitor make: grown, not machined (rounded, a bright core)
      if (g.slot === 'weapon') return sprite('gw' + key, ['.kkkkk..', 'kddcCck.', '.kkdckkk', '...kk...'], { k: '#0d0b09', d, c, C: '#ffffff' });
      if (g.slot === 'armor') return sprite('ga' + key, ['.kkkkk.', 'kdcCcdk', 'kcdcdck', '.kcdck.', '..kkk..'], { k: '#0d0b09', c, C: '#ffffff', d });
      return sprite('gg' + key, ['.kkk.', 'kcCck', 'kcdck', '.kdk.', '..k..'], { k: '#0d0b09', c, C: '#ffffff', d });
    }
    if (g.slot === 'weapon') return sprite('gw' + key, ['kkkkkkk.', 'kggggggk', 'kkcgkkk.', '..kk....'], { k: '#0d0b09', g: '#4a4744', c });
    if (g.slot === 'armor') return sprite('ga' + key, ['kkkkkkk', 'kdcccdk', 'kdcccdk', '.kdcdk.', '..kdk..'], { k: '#0d0b09', c, d });
    return sprite('gg' + key, ['..k..', '.kkk.', 'kcCck', 'kdddk', '.kkk.'], { k: '#0d0b09', c, C: '#ffffff', d });
  },
};

// ---------- the ruins, each pre-rendered once per zoom level ----------
const rng = S.seeded;
// ivy hanging down a ruin's face and moss along its top: the city is slowly going green
function vines(g, r, W, H) {
  for (let x = 1; x < W - 1; x++) {
    if (r() < 0.25) { g.fillStyle = r() < 0.5 ? '#4e6a30' : '#5e7a38'; g.fillRect(x, 0, 1, 1); }
    if (r() < 0.06) { const len = 2 + Math.floor(r() * Math.min(10, H - 2)); for (let y = 0; y < len; y++) { g.fillStyle = y % 3 ? '#4a6430' : '#6a8a40'; g.fillRect(x + (y % 4 === 3 ? 1 : 0), y, 1, 1); } }
  }
}
function wallCanvas(w, U) {
  const W = Math.max(3, Math.round(w.w / U)), H = Math.max(3, Math.round(w.h / U)), F = { b: 6, w: 4, t: 3, s: 2, f: 3 }[w.k] || 2;
  const c = document.createElement('canvas'); c.width = W; c.height = H + F; c.F = F;
  const g = c.getContext('2d'), r = rng(w.x * 7919 + w.y * 31), ri = (a, b) => Math.floor(a + r() * (b - a));
  const px = (x, y, col, ww = 1, hh = 1) => { g.fillStyle = col; g.fillRect(x, y, ww, hh); };
  const d = districtOf(w.x + w.w / 2, w.y + w.h / 2);
  if (w.k === 'b') {   // a gutted block: concrete, sandstone or slate (downtown is mostly concrete and slate, the ruins sandstone)
    const pals = [['#77716a', '#68625b', '#6a645d', '#837d74', '#4c4741'], ['#8a7a62', '#7a6b55', '#7c6d58', '#9a8a70', '#5a4e3e'], ['#62646a', '#55575d', '#585a60', '#6e7076', '#3e4046']];
    const pick = r(), [base, seam, dk, lt, face] = pals[d === 'ruins' ? (pick < 0.6 ? 1 : 0) : d === 'downtown' ? (pick < 0.55 ? 0 : 2) : pick < 0.5 ? 0 : pick < 0.75 ? 1 : 2];
    px(0, 0, '#1c1916', W, H); px(1, 1, base, W - 2, H - 2);
    for (let x = ri(4, 9); x < W - 2; x += ri(8, 14)) px(x, 1, seam, 1, H - 2);
    for (let i = 0; i < (W * H) / 60; i++) px(ri(1, W - 4), ri(1, H - 4), r() < 0.5 ? dk : lt, ri(1, 4), ri(1, 3));
    // the roof: vents and boxes, a puddle, a patch of moss
    for (let i = 0; i < (W * H) / 260; i++) { const x = ri(2, W - 6), y = ri(2, H - 6); if (r() < 0.6) { px(x, y, '#1c1916', 4, 3); px(x, y, lt, 3, 2); px(x + 1, y, '#9a948a', 1, 1); } else { px(x, y, '#2a3440', ri(3, 6), 2); px(x + 1, y, '#5a6a78'); } }
    for (let i = 0; i < 2; i++) if (r() < 0.6) { const x = ri(2, W - 6), y = ri(2, H - 5); for (let k = 0; k < 8; k++) px(x + ri(0, 5), y + ri(0, 3), r() < 0.5 ? '#4e6a30' : '#5e7a38'); }
    const holes = 1 + (W * H > 700 ? ri(1, 3) : 0);
    for (let i = 0; i < holes; i++) {
      const hw = ri(4, Math.max(5, W / 3)), hh = ri(3, Math.max(4, H / 3)), hx = ri(2, Math.max(3, W - hw - 2)), hy = ri(2, Math.max(3, H - hh - 2));
      px(hx - 1, hy - 1, '#4e4943', hw + 2, hh + 2); px(hx, hy, '#120f0d', hw, hh);
      for (let k = 0; k < 2; k++) px(hx - 1, hy + ri(0, hh), '#8a5434', hw + 2, 1);
    }
    for (let i = 0; i < 3; i++) { const cx = r() < 0.5 ? 0 : W - 3, cy = r() < 0.5 ? 0 : H - 3; g.clearRect(cx, cy, ri(2, 4), ri(1, 3)); }
    px(0, H, '#1c1916', W, F); px(1, H, face, W - 2, F - 1);
    vines(g, r, W, H + F);
    for (let x = 3; x < W - 4; x += 5) if (r() < 0.8) px(x, H + 1, r() < 0.15 ? '#6a4a30' : '#15120f', 2, 3);
    for (let i = 0; i < 2; i++) px(ri(1, W - 2), H, '#38342f', 1, ri(2, F));
  } else if (w.k === 'w') {   // a crumbling wall: red brick, or downtown's grey cinder block
    const cinder = d === 'downtown' ? r() < 0.5 : r() < 0.15, [base, mortar, face, line] = cinder ? ['#6e6a62', '#58544d', '#4a4640', '#3a3631'] : ['#7d5c46', '#5e4433', '#553e2f', '#43301f'];
    px(0, 0, '#1c1410', W, H); px(1, 1, base, W - 2, H - 2);
    if (cinder) { for (let y = 3; y < H - 1; y += 3) px(1, y, mortar, W - 2, 1); for (let y = 1; y < H - 1; y += 3) for (let x = 1 + ((y / 3) % 2) * 3; x < W - 1; x += 6) px(x, y, mortar, 1, 2); }
    else for (let y = 2; y < H - 1; y += 2) for (let x = 1 + ((y / 2) % 2) * 2; x < W - 1; x += 4) px(x, y, mortar);
    for (let i = 0; i < Math.max(W, H) / 24; i++) px(ri(1, W - 3), ri(1, H - 2), r() < 0.5 ? '#2e2420' : '#8a6a50', ri(1, 3), 1);   // scorch and chipped bricks
    for (let i = 0; i < Math.max(W, H) / 8; i++) g.clearRect(r() < 0.5 ? 0 : W - 2, ri(0, H), 2, ri(1, 3));
    px(0, H, '#1c1410', W, F); px(1, H, face, W - 2, F - 1);
    vines(g, r, W, H + F);
    for (let x = 2; x < W - 2; x += 4) px(x, H + 1, line, 2, 1);
  } else if (w.k === 's') {   // sandbags, stacked and sagging
    px(0, 0, '#1c160e', W, H); px(1, 1, '#a89060', W - 2, H - 2);
    const horiz = W >= H, L = horiz ? W : H, T = horiz ? H : W;
    for (let i = 1; i < L - 1; i += 4) for (let j = 1; j < T - 1; j += 3) { const o = (j / 3) % 2 ? 2 : 0;
      horiz ? px(i + o, j, '#7a6440', 1, 2) : px(j, i + o, '#7a6440', 2, 1); horiz ? px(i + o + 1, j, '#c4ac78') : px(j, i + o + 1, '#c4ac78'); }
    px(0, H, '#1c160e', W, F); px(1, H, '#6a5434', W - 2, F - 1);
  } else if (w.k === 't' && r() < 0.45) {   // a dead Visitor walker: a dark shell plated like a beetle, its eye gone dark, legs folded under
    const horiz = W > H, L = horiz ? W : H, T = horiz ? H : W, at = (i, j, col, a = 1, b = 1) => (horiz ? px(i, j, col, a, b) : px(j, i, col, b, a));
    px(0, 0, '#0b0f10', W, H); px(1, 1, '#34444a', W - 2, H - 2);
    for (let i = 3; i < L - 3; i += 6) at(i, 1, '#24303a', 1, T - 2);   // the plates
    for (let i = 2; i < L - 2; i += 5) { at(i, 0, '#161c1e', 2, 2); at(i + 1, T - 2, '#161c1e', 2, 2); }   // folded legs
    const ex = Math.floor(L * 0.7), ey = Math.floor(T / 2) - 2;
    at(ex - 1, ey - 1, '#161c1e', 6, 6); at(ex, ey, '#3a5a5e', 4, 4); at(ex + 1, ey + 1, '#0b0f10', 2, 2);   // the eye
    for (let i = 0; i < (W * H) / 40; i++) px(ri(1, W - 2), ri(1, H - 2), r() < 0.5 ? '#4a5a60' : '#1a2224', ri(1, 3), 1);
    px(0, H, '#0b0f10', W, F); px(1, H, '#24303a', W - 2, F - 1);
    vines(g, r, W, H + F);
  } else if (w.k === 't') {   // a dead tank: hull, tracks, the turret slewed off to one side
    const horiz = W > H;
    px(0, 0, '#10140c', W, H); px(1, 1, '#4a5a34', W - 2, H - 2);
    if (horiz) { px(1, 1, '#2a2e22', W - 2, 3); px(1, H - 4, '#2a2e22', W - 2, 3); for (let x = 2; x < W - 2; x += 3) { px(x, 2, '#5a5e50'); px(x, H - 3, '#5a5e50'); } }
    else { px(1, 1, '#2a2e22', 3, H - 2); px(W - 4, 1, '#2a2e22', 3, H - 2); for (let y = 2; y < H - 2; y += 3) { px(2, y, '#5a5e50'); px(W - 3, y, '#5a5e50'); } }
    const cx = Math.floor(W / 2), cy = Math.floor(H / 2), tr = Math.max(3, Math.floor(Math.min(W, H) / 4));
    px(cx - tr, cy - tr, '#1a2012', tr * 2, tr * 2); px(cx - tr + 1, cy - tr + 1, '#5e6e44', tr * 2 - 2, tr * 2 - 2);
    const len = Math.floor(Math.max(W, H) * 0.45), ang = r() * Math.PI * 2;
    for (let i = tr - 1; i < len; i++) { const x = Math.round(cx + Math.cos(ang) * i), y = Math.round(cy + Math.sin(ang) * i); if (x > 0 && y > 0 && x < W - 1 && y < H - 1) px(x, y, '#2e3826'); }
    for (let i = 0; i < (W * H) / 30; i++) px(ri(1, W - 2), ri(1, H - 2), r() < 0.5 ? '#8a4a24' : '#3a4628', ri(1, 3), 1);   // rust and scorch
    px(0, H, '#10140c', W, F); px(1, H, '#2e3826', W - 2, F - 1);
    vines(g, r, W, H + F);
  } else if (w.k === 'f') {   // chain-link: posts and a see-through mesh (you can see, and shoot, through it)
    const horiz = W >= H, L = horiz ? W : H;
    for (let i = 0; i < L; i++) for (let j = 0; j < (horiz ? H : W); j++) if ((i + j) % 3 === 0 || (i - j + 99) % 3 === 0) { if (r() < 0.75) horiz ? px(i, j, '#8a96a0') : px(j, i, '#8a96a0'); }
    for (let i = 0; i < L; i += 7) horiz ? px(i, 0, '#3a4048', 1, H + F) : px(0, i, '#3a4048', W, 1);
    horiz ? px(0, 0, '#a8b4bc', W, 1) : px(0, 0, '#a8b4bc', 1, H);
    c.see = true;
  } else {   // a burnt-out car, seen from above: a painted body with a tyre at each corner, a pale windscreen across
    // it, a dark back window, headlights at the front. Rust, red, white or grey, never a crate's olive or a vault's
    // steel blue, so it can't pass for loot
    const horiz = W > H, L = horiz ? W : H, T = horiz ? H : W, at = (i, j, col, a = 1, b = 1) => (horiz ? px(i, j, col, a, b) : px(j, i, col, b, a));
    const flip = r() < 0.5, x = i => (flip ? L - 1 - i : i), run = (i, n, j, m, col) => { for (let k = 0; k < n; k++) at(x(i + k), j, col, 1, m); };   // (facing either way)
    const [base, light, dark] = [['#9a5a30', '#b06e40', '#6a3a1e'], ['#9a5a30', '#b06e40', '#6a3a1e'], ['#963a2e', '#b04e3e', '#62241c'], ['#b8b4a6', '#d4d0c2', '#7e7a6e'], ['#74787e', '#8e9298', '#4c5056']][Math.floor(r() * 5)];
    const tl = Math.max(2, Math.round(L * 0.2));   // tyres, poking out at the corners
    for (const i of [Math.round(L * 0.1), L - Math.round(L * 0.1) - tl]) { run(i, tl, 0, 1, '#0c0a08'); run(i, tl, T - 1, 1, '#0c0a08'); }
    run(0, L, 1, T - 2, base); run(0, L, 1, 1, light); if (T > 5) run(0, L, T - 2, 1, dark);   // the body, lit from above
    for (let i = 0; i < (W * H) / 30; i++) at(ri(0, L), ri(1, T - 1), r() < 0.6 ? '#5c3018' : dark);   // rust and scorch (under the glass)
    const rw = Math.round(L * 0.22), ws = Math.round(L * 0.56), wsw = Math.max(1, Math.round(L * 0.12));
    run(rw, Math.max(1, Math.round(L * 0.1)), 1, T - 2, '#232a32');                 // back window
    run(rw + Math.max(1, Math.round(L * 0.1)), ws - rw - Math.max(1, Math.round(L * 0.1)), 1, T - 2, light);   // the roof
    run(ws, wsw, 1, T - 2, '#9cc0d0'); if (T > 4) run(ws, 1, 1, 1, '#e4f2f8');      // windscreen, catching the light
    run(L - 1, 1, 1, 1, '#f0e6b0'); run(L - 1, 1, T - 2, 1, '#f0e6b0');             // headlights
    px(0, H, '#0c0a08', W, F); px(1, H, '#2a1e16', W - 2, F - 1);
  }
  return c;
}
// dusty, cracked asphalt with weeds, tiled
function groundCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = rng(1234), ri = (a, b) => Math.floor(a + r() * (b - a));
  const px = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x & 63, y & 63, w, h); };
  px(0, 0, '#3f3a34', 64, 64);
  for (let i = 0; i < 300; i++) px(ri(0, 64), ri(0, 64), r() < 0.5 ? '#46403a' : '#37322d');
  for (let i = 0; i < 7; i++) { const x = ri(0, 60), y = ri(0, 60); for (let k = 0; k < 14; k++) px(x + ri(-4, 5), y + ri(-3, 4), r() < 0.5 ? '#5a4a38' : '#6a5640', ri(1, 3), 1); }
  for (let i = 0; i < 5; i++) { let x = ri(0, 64), y = ri(0, 64); for (let k = 0; k < ri(5, 14); k++) { px(x, y, '#25211d'); x += ri(-1, 2); y += r() < 0.5 ? 1 : 0; } }
  for (let i = 0; i < 6; i++) { const x = ri(0, 64), y = ri(0, 64); px(x, y, '#5a6630'); px(x + 1, y - 1, '#6e7a38'); if (r() < 0.5) px(x - 1, y, '#4a5428'); }
  for (let i = 0; i < 10; i++) px(ri(0, 64), ri(0, 64), '#6e665c');
  for (let x = 4; x < 60; x += 12) px(x, 31, '#7a6c48', 6, 1);   // faded road paint
  return c;
}
// the title on the join screen
(function drawTitle() {
  const t = document.getElementById('title'), g = t.getContext('2d');
  t.width = 96; t.height = 22; t.style.width = '288px'; t.style.height = '66px';
  g.drawImage(raiderSpr('#ff5c5c', 0, false), 2, 7); g.drawImage(raiderSpr('#3ddbd9', 0, true, false, false, true), 83, 7);   // a human drone and a Visitor's
  canvasText(g, 'BRAKING LIGHT', 48, 6, 1, '#e8b830', 'center', '#2a1004');
  g.fillStyle = '#c8641e'; g.fillRect(23, 14, 50, 1);
})();
// kept on the phone: your wins, salvage stash, Seal Cores, persistent gear Locker (Stash), Blueprints, Rig Energy Bench,
// Rig Combat Mods, Relic Archive, Plating, Buyer Standing, and your run of days with an extraction
let wins = 0, stash = 300, cores = 2, archive = [], plate = 0, bench = 0, streak = 0, lastDay = '', bonusDay = '', unlocked = new Set(['scavenger']);
// standing with each buyer (Hale for Nine, Ixil for the camp): independent per buyer
let standing = { human: 0, visitor: 0 };
// persistent gear stash & custom loadout (ARC Raiders style) + Rig Combat Mods (Destiny 2 style) + Bea's Bench gun mods
let locker = [];   // [{ uid, id, tier }] persistent gear stash (max S.STASH_MAX)
let loadout = { weapon: '', armor: '', gadget: '' };   // locker item UIDs equipped for a Stash Loadout run
let useStash = false;   // true: bring Stash Loadout (0 salvage launch, lost on death); false: use Frame starter kit
let blueprints = new Set(S.STARTER_BLUEPRINTS);   // craftable gear IDs (extracting with any gear learns its blueprint)
let ownedRigMods = new Set(S.STARTER_RIG_MODS);
let activeRigMods = ['loader', 'unflinching'];
let carry = null, modPick = [], keptGunMods = [];
const mkUid = () => Math.random().toString(36).slice(2, 9);
const keepable = kit => {
  const k = {};
  for (const sl of SLOTS) { const v = kit && kit[sl]; if (GEAR[v] && GEAR[v].slot === sl && !S.SIDEARMS.includes(v)) k[sl] = v; }
  const ms = S.cleanMods(kit && kit.mods);
  if (ms.length) k.mods = ms;
  return Object.keys(k).length ? k : null;
};
const lockerByUid = uid => locker.find(it => it.uid === uid) || null;
const cleanLoadout = () => { for (const sl of SLOTS) if (loadout[sl] && !lockerByUid(loadout[sl])) loadout[sl] = ''; };
const activeCarry = () => {
  cleanLoadout();
  const kit = {}, tiers = {};
  if (useStash) {
    for (const sl of SLOTS) { const it = lockerByUid(loadout[sl]); if (it && GEAR[it.id] && GEAR[it.id].slot === sl) { kit[sl] = it.id; tiers[sl] = S.clampTier(it.tier); } }
  }
  const ms = S.cleanMods(keptGunMods);
  if (ms.length) kit.mods = ms;
  const hasAny = Object.keys(kit).length > 0;
  carry = hasAny ? kit : null;
  return hasAny ? { kit, tiers: Object.keys(tiers).length ? tiers : null } : { kit: null, tiers: null };
};
const tierShort = t => (S.clampTier(t) > 1 ? ` ${S.GEAR_TIERS[S.clampTier(t)].name}${S.clampTier(t) === 3 ? '★' : ''}` : '');
const carriedGear = () => { const ac = activeCarry(); return !!(ac.kit && SLOTS.some(sl => ac.kit[sl])); };
const carriedMods = () => S.cleanMods(keptGunMods);
const carryNames = () => {
  const ac = activeCarry();
  if (!ac.kit) return '';
  return [...SLOTS.map(sl => ac.kit[sl] && (GEAR[ac.kit[sl]].name + tierShort(ac.tiers && ac.tiers[sl]))), ...(ac.kit.mods || []).map(id => S.MODS[id] && S.MODS[id].name)].filter(Boolean).join(' · ');
};
const dayOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => dayOf(new Date()), yesterday = () => dayOf(new Date(Date.now() - 864e5));
try {
  document.getElementById('name').value = localStorage.rname || ''; wins = +localStorage.rwins || 0;
  if (localStorage.rstash !== undefined) stash = +localStorage.rstash || 0;
  if (localStorage.rcores !== undefined) cores = Math.max(0, +localStorage.rcores || 0);
  archive = JSON.parse(localStorage.rarchive || '[]').filter(r => S.RELICS.includes(r));
  plate = Math.min(S.PLATING.length, +localStorage.rplate || 0);
  bench = Math.max(0, Math.min(S.ENERGY_LEVELS.length - 1, +localStorage.rbench || 0));
  if (localStorage.rlocker !== undefined) {
    locker = JSON.parse(localStorage.rlocker || '[]').filter(it => it && GEAR[it.id] && !S.SIDEARMS.includes(it.id))
      .slice(0, S.STASH_MAX).map(it => ({ uid: String(it.uid || mkUid()), id: it.id, tier: S.clampTier(it.tier) }));
    const ld = JSON.parse(localStorage.rloadout || '{}');
    for (const sl of SLOTS) loadout[sl] = typeof ld[sl] === 'string' ? ld[sl] : '';
    useStash = localStorage.rusestash === '1';
    cleanLoadout();
    const oldCarry = keepable(JSON.parse(localStorage.rcarry || 'null'));
    if (oldCarry && oldCarry.mods) keptGunMods = S.cleanMods(oldCarry.mods);
  } else if (localStorage.rcarry) {
    // migrate legacy single-run carry into the new persistent Stash Locker
    const oldCarry = keepable(JSON.parse(localStorage.rcarry || 'null'));
    if (oldCarry) {
      for (const sl of SLOTS) if (oldCarry[sl]) { const item = { uid: mkUid(), id: oldCarry[sl], tier: 1 }; locker.push(item); loadout[sl] = item.uid; }
      if (oldCarry.mods) keptGunMods = S.cleanMods(oldCarry.mods);
      useStash = SLOTS.some(sl => !!loadout[sl]);
    }
  }
  activeCarry();
  if (localStorage.rblueprints) { for (const id of JSON.parse(localStorage.rblueprints || '[]')) if (GEAR[id] && !S.SIDEARMS.includes(id)) blueprints.add(id); }
  if (localStorage.rrigmods_own) { for (const id of JSON.parse(localStorage.rrigmods_own || '[]')) if (S.RIG_MODS[id]) ownedRigMods.add(id); }
  if (localStorage.rrigmods !== undefined) activeRigMods = S.validRigMods(JSON.parse(localStorage.rrigmods || '[]').filter(id => ownedRigMods.has(id)), bench);
  { const st = JSON.parse(localStorage.rstanding || '{}'); standing.human = Math.max(0, +st.human || 0); standing.visitor = Math.max(0, +st.visitor || 0); }
  modPick = S.cleanMods(JSON.parse(localStorage.rmods || 'null') || carriedMods());
  streak = +localStorage.rstreak || 0; lastDay = localStorage.rday || ''; bonusDay = localStorage.rbonus || '';
  for (const id of JSON.parse(localStorage.runlocked || '[]')) if (S.BUILDS[id]) unlocked.add(id);   // unlocked with relics before the archive: kept
  if (+localStorage.rrelics > 0) stash += +localStorage.rrelics * S.DUPE_PAY;   // unnamed relics from before the archive: paid out as salvage, once
  delete localStorage.rrelics;
} catch {}
const rewards = () => S.rewardsOf(archive);
// each relic belongs to one side, and only they know its story (LORE.md): getting it out for them opens it
const read = new Set(); try { for (const r of JSON.parse(localStorage.rread || '[]')) if (S.RELICS.includes(r)) read.add(r); } catch {}
const ownerOf = r => L.RELIC_NOTES[r].side;
// archives from before relics had owners (sets of other relics): each set keeps as many relics as it had, with their stories open
const OLD_SETS = { scout: ['A FAMILY PHOTO', 'A WEDDING RING', "A CHILD'S DRAWING", 'A MUSIC BOX'], mechanic: ['A POCKET RADIO', 'A LIBRARY CARD', 'A PAPER CRANE', 'A SEED PACKET'],
  brawler: ['A SINGING SHELL', 'A GLASS FEATHER', 'A MESSAGE BOTTLE', 'A TIDE CLOCK'], assault: ['A DOG TAG', 'A CEASEFIRE FLAG', 'A BENT MEDAL', 'A FIELD RATION'],
  demolisher: ['A BUS PASS', 'A DOOR KEY', 'A NEON LETTER', 'A SUBWAY MAP'], trickshot: ['A ROAD ATLAS', 'A LICENSE PLATE', 'A CASSETTE TAPE', 'A MOTEL KEY'],
  quick: ['A VISITOR LETTER', 'A COLD STAR-LAMP', 'A WOVEN NAME', 'A WORN AIR FILTER', 'A SLEEPING EGG'], pockets: ['A STAR CHART', 'A MOON ROCK', 'A RED KITE', 'A WEATHER VANE'] };
try { if (localStorage.rrelicv !== '2') {
  const old = JSON.parse(localStorage.rarchive || '[]'); archive = [];
  for (const set of S.ARCHIVE) {
    const n = Math.min(4, new Set(old.filter(r => OLD_SETS[set.reward].includes(r))).size);
    archive.push(...[...set.relics].sort((a, b) => old.includes(b) - old.includes(a)).slice(0, n));
  }
  read.clear(); for (const r of archive) read.add(r);
  localStorage.rrelicv = '2'; localStorage.rarchive = JSON.stringify(archive); localStorage.rread = JSON.stringify([...read]);
} } catch {}
const isOpen = id => { const b = S.BUILDS[id], ids = b && b.twin ? [id, b.twin] : [id]; return (b && !b.cost) || ids.some(i => unlocked.has(i) || rewards().has(i)); };   // a build and its twin open together
const hasBlueprint = id => {
  if (blueprints.has(id)) return true;
  // any gear bundled in an unlocked build is also craftable
  return Object.entries(S.BUILDS).some(([bid, b]) => isOpen(bid) && SLOTS.some(sl => b.kit[sl] === id));
};
const streakNow = () => (lastDay === today() || lastDay === yesterday() ? streak : 0);
let stashDirty = false;
const markStashDirty = () => {
  if (meState()?.s === 'in') stashDirty = true;
  else { stashDirty = false; saveStash(); pickBuild(build); }
};
const flushStash = () => {
  if (!stashDirty) return;
  stashDirty = false; saveStash(); pickBuild(build);
};
addEventListener('pagehide', flushStash);
const saveStash = () => {
  cleanLoadout();
  const ac = activeCarry();
  try {
    Object.assign(localStorage, {
      rstash: stash, rcores: cores, rarchive: JSON.stringify(archive), rplate: plate, rbench: bench,
      rlocker: JSON.stringify(locker), rloadout: JSON.stringify(loadout), rusestash: useStash ? '1' : '0',
      rblueprints: JSON.stringify([...blueprints]), rrigmods_own: JSON.stringify([...ownedRigMods]), rrigmods: JSON.stringify(activeRigMods),
      rstreak: streak, rday: lastDay, rbonus: bonusDay, runlocked: JSON.stringify([...unlocked]),
      rcarry: JSON.stringify(ac.kit), rmods: JSON.stringify(modPick), rread: JSON.stringify([...read]), rstanding: JSON.stringify(standing),
    });
  } catch {}
};
const syncRigToRoom = () => {
  if (!room) return;
  const ac = activeCarry();
  room.send('bench', { lvl: bench });
  room.send('rigmods', { mods: activeRigMods });
  room.send('carry', { kit: ac.kit, tiers: ac.tiers });
};
function addStanding(sd, pts) {
  if (!pts || !S.BUYERS[sd]) return null;
  const before = S.standingRank(standing[sd]);
  standing[sd] = (standing[sd] || 0) + pts;
  const after = S.standingRank(standing[sd]);
  return { pts, rankedUp: after.level > before.level, rank: after, buyer: S.BUYERS[sd] };
}
const renderStash = () => {
  const el = document.getElementById('stash');
  if (el) {
    const hr = S.standingRank(standing.human), ir = S.standingRank(standing.visitor);
    const cn = carryNames();
    render(html`
      <span class="pill gold">${stash} SALVAGE</span>
      <span class="pill blue">${cores} CORES</span>
      <span class="pill">LOCKER ${locker.length}/${S.STASH_MAX}</span>
      <span class="pill blue">ARCHIVE ${archive.length}/${S.RELICS.length}</span>
      ${cn ? html`<span class="pill green">LOADOUT: ${cn}</span>` : nothing}
      ${(hr.level > 1 || ir.level > 1) ? html`<span class="pill">HALE R${hr.level} · IXIL R${ir.level}</span>` : nothing}
      ${streakNow() ? html`<span class="pill gold">${streakNow()}-DAY STREAK</span>` : nothing}
      ${wins ? html`<span class="pill">${wins} ${wins === 1 ? 'WIN' : 'WINS'}</span>` : nothing}
    `, el);
  }
  const ab = document.getElementById('open-archive');
  if (ab) ab.textContent = `ARMOR & ARCHIVE (${archive.length}/${S.RELICS.length})`;
  const wb = document.getElementById('open-workshop');
  if (wb) wb.textContent = `WORKSHOP (${cores}C · ${locker.length}/${S.STASH_MAX})`;
};
renderStash();
saveStash();

// operator logs, one shown while waiting for each launch: the world the drones fight over
// keyed to how your last life ended (endLife -> 'L' event -> localStorage.rlast), skipping lines shown recently
// a brand-new keeper's first launch shows each list's first line (the first minute of the story); localStorage.rheard is set once a life ends
let lastLife = null, seenLogs = [], shownReactive = '';
try {
  const rl = JSON.parse(localStorage.rlast || 'null'); if (rl && typeof rl === 'object' && rl.outcome) lastLife = rl;
  const rs = JSON.parse(localStorage.rseen || '[]'); if (Array.isArray(rs)) seenLogs = rs.filter(x => typeof x === 'string').slice(-24);
} catch {}
const saveReactive = () => { try { Object.assign(localStorage, { rlast: JSON.stringify(lastLife), rseen: JSON.stringify(seenLogs) }); } catch {} };
const noteSeen = line => { if (!line) return; seenLogs = [...seenLogs.filter(x => x !== line), line].slice(-24); saveReactive(); };
const firstRun = () => !localStorage.rheard;
const logFor = (n, sd) => { const p = L.pickLog(n, sd, lastLife, { first: firstRun(), seen: seenLogs, relics: archive.length }); shownReactive = p.reactive ? p.text : ''; return p; };
// the voice on the link (Hale for Nine, Ixil for the camp) and, every third run, the north mast crew (Oren, Bea, Tomas, Sef): k is launch, home or down
const voiceFor = (n, sd, k) => {
  const ls = (L.VOICES[sd] || L.VOICES.human)[k];
  if (k === 'launch' && firstRun()) return ls[0];
  if (!firstRun() && n % 3 === 2 && L.CREW && L.CREW[k] && L.CREW[k].length) return L.CREW[k][Math.floor(n / 3) % L.CREW[k].length];
  return k === 'launch' ? ls[1 + (n % (ls.length - 1))] : ls[n % ls.length];
};

const NUM_LIFE = 700;   // ms a damage number stays up

// ---------- sound: ZzFX, tiny synthesized effects, no audio files ----------
const SFX = {   // ZzFX parameter lists: volume, randomness, frequency, attack, sustain, release, shape, curve, slide, ...
  pistol: [0.5, 0.05, 900, 0, 0.01, 0.07, 2, 1, -9, 0, 0, 0, 0, 0, 0, 0.1],
  rifle: [0.42, 0.04, 1250, 0, 0.005, 0.055, 2, 1.2, -14, 0, 0, 0, 0, 0, 0, 0.1],
  smg: [0.34, 0.08, 1650, 0, 0, 0.032, 3, 1.4, -22, 0, 0, 0, 0, 0.2],   // crisp high-cadence rivet chatter
  scatter: [0.7, 0.1, 380, 0, 0.02, 0.15, 4, 1, -3, 0, 0, 0, 0, 0.6],
  bouncer: [0.48, 0.04, 720, 0, 0.015, 0.09, 1, 1.3, 12, -25, 0, 0, 0, 0, 4],   // elastic metallic twang
  frag: [0.75, 0.06, 210, 0.005, 0.03, 0.14, 0, 1.8, -6, 0, 0, 0, 0, 0.3],   // hollow grenade-launcher thump
  nailer: [0.52, 0.03, 1550, 0, 0.008, 0.065, 3, 2, -28, 0, 0, 0, 0, 0.4, 0, 0.05],   // pneumatic nail drive
  rail: [0.6, 0, 2200, 0.01, 0.05, 0.25, 1, 2, -40, 0, 0, 0, 0, 0, 2],
  hit: [0.4, 0, 1800, 0, 0, 0.05, 0],
  hitAr: [0.42, 0.02, 2400, 0, 0.005, 0.055, 2, 1.5, 4],   // metallic clink on armor
  reloadDone: [0.38, 0, 950, 0, 0.005, 0.04, 2, 1.2, 8, 0, 500, 0.025],   // mechanical click on reload finish
  hurt: [0.7, 0, 170, 0, 0.03, 0.12, 2, 1, -5],
  wreck: [1, 0.1, 90, 0, 0.1, 0.45, 4, 1, 0, 0, 0, 0, 0, 1.2],
  pickup: [0.5, 0, 660, 0, 0.05, 0.12, 1, 1, 0, 0, 440, 0.05],
  lost: [0.9, 0, 120, 0, 0.25, 0.6, 4, 1, -2, 0, 0, 0, 0, 0.8],
  seal: [0.35, 0.02, 700, 0, 0.01, 0.07, 2, 2, -30],   // a sentry's shot: a dry electric snap
  lift: [0.5, 0, 330, 0.02, 0.2, 0.3, 1, 1, 0, 0, 220, 0.12, 0.25],   // a lift called: a rising two-tone
  dash: [0.55, 0.05, 280, 0.01, 0.04, 0.14, 4, 1.5, -12, 0, 0, 0, 0, 0.4],   // a crisp thruster burst
  vdash: [0.45, 0.03, 520, 0.01, 0.05, 0.14, 0, 1.2, -16, 0, 0, 0, 0, 0, 8],   // Visitor dash: a soft descending hum
  crit: [0.45, 0, 2600, 0, 0.01, 0.08, 1, 1, 0, 0, 900, 0.02],   // your shot hit a core: a bright ping a step up
  crack: [0.8, 0.1, 1500, 0, 0.02, 0.22, 4, 2, 0, 0, -600, 0.03, 0, 0.9],   // armor broken: a glassy shatter
  kill: [1, 0.05, 70, 0, 0.06, 0.3, 2, 2, -2, 0, 0, 0, 0, 0.4],   // you downed it: a low thunk
};
// Visitor tools hum: the same shot as a soft sine, higher, with a little warble (cutters and riveters, not guns)
for (const k of ['pistol', 'rifle', 'smg', 'scatter', 'bouncer', 'frag', 'nailer', 'rail']) { const p = [...SFX[k]]; p[0] *= 0.8; p[2] *= 1.5; p[6] = 0; p[13] = 0; p[10] = 0; p[11] = 0; p[14] = 6; SFX['v' + k] = p; }
function sfx(name, vol = 1, pitch = 1) {
  if (ZZFX.audioContext.state !== 'running' || !SFX[name]) return;
  const p = [...SFX[name]]; p[0] *= vol; if (pitch !== 1 && p[2]) p[2] *= pitch; zzfx(...p);
}

// ---------- input: left thumb moves, right thumb aims and shoots (mouse aims, WASD moves; the gun fires on a lock) ----------
// On touch screens the sticks are Rex virtual joysticks in the bottom corners (the Sticks scene below).
let aimA = null, aiming = false, mouseAim = false;
const mousePos = { x: 0, y: 0, has: false };
const selfAt = { x: 0, y: 0 };   // where your rig is on screen (CSS px): the camera leans ahead of it, so the mouse aims from here
// past DEAD (of its reach) the aim stick aims and shows the line
const DEAD = 0.15;
// your trigger, sent with each step (a tap is one step's pull); the phone runs the server's cooldown on the same
// steps, so it knows which steps a shot's recoil slows (see S.RECOIL)
let pull = false, cool = 0, recoilN = 0;
let dashQueued = false, dashN = 0, dashCd = 0, dashDx = 0, dashDy = 0;   // step-counted dash prediction, mirroring game.js
const mag = { of: '', ammo: 0, rl: 0, idle: 0 };   // the magazine, kept as the server's loaded() keeps it (so a reload predicts no shots)
// there's no trigger, on a phone or with a mouse: the gun fires on its own while your aim is locked on a rig or a
// sentry (in range, in sight: the brackets on the aim line, the same lock the server bends the shot onto). You aim;
// it shoots. Firing at nothing would only tell the bots and the Seal where you are, so it doesn't
let autoFire = false;
const keys = {}, mv = { dx: 0, dy: 0 };   // the move stick, sent every step through the prediction input
const meState = () => room && me ? room.state.players.get(String(me)) : null;
// which way you face when not aiming: your own last firm push on the move stick, known here at once
// (and for a moment after you let go of the aim stick, where you last aimed: as the server does)
let face = null, aimHeldT = -1e9;
const facing = () => {
  const m = meState(), now = performance.now();
  if (aimA !== null) { face = aimA; aimHeldT = now; }
  else if (now - aimHeldT >= S.AIM_HOLD * 1000) face = S.faceOf(mv.dx, mv.dy, face ?? (m ? m.aim : 0));
  return face ?? (m ? m.aim : 0);
};
const TOUCH = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches;   // any touch screen gets the sticks
const isMobile = () => TOUCH || document.documentElement.clientWidth <= 768;
if (TOUCH) document.body.classList.add('touch');
const syncHints = () => {
  const ch = document.getElementById('ctrl-hint');
  if (ch) ch.textContent = TOUCH ? 'Left thumb moves. Right thumb aims & dashes — auto-fires when locked on.' : 'WASD / Arrows move, Space/Shift dashes. Mouse aims — auto-fires when locked on.';
  const lh = document.getElementById('loot-hint');
  if (lh) lh.textContent = TOUCH ? 'Stand by crates & blue vaults to open them. Tap gear to equip.' : 'Stand by crates & blue vaults to open them. Press E to equip (Q cycles).';
  const lb = document.getElementById('leave');
  if (lb) lb.textContent = TOUCH ? '✕ EXIT' : '✕ EXIT [ESC]';
};
syncHints();
addEventListener('resize', syncHints);
{
  const nm = document.getElementById('name');
  if (nm) nm.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('go').click(); } });
}
function bindInput(canvas) {
  // with a mouse: aim from your drone, wherever the pointer is; there's no button to fire, as there's none on a phone
  // (the gun fires while the aim is locked on something). The right-click menu never opens over the game.
  if (!TOUCH) {
    canvas.style.cursor = 'crosshair';
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('pointermove', e => {
      if (!room) return;
      mouseAim = true; mousePos.x = e.clientX; mousePos.y = e.clientY; mousePos.has = true;
      aimA = Math.atan2(e.clientY - selfAt.y, e.clientX - selfAt.x);
    });
  }
  // keys by where they are on the keyboard (e.code), so a modifier (shift, option) or another layout never leaves one
  // stuck down: WASD or the arrows walk, Space / Shift dashes
  const DIRS = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  const keyInput = () => { mv.dx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0); mv.dy = (keys.d ? 1 : 0) - (keys.u ? 1 : 0); };
  const releaseAll = () => { for (const k in keys) keys[k] = 0; dashQueued = false; keyInput(); };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.metaKey) return;   // ⌘-shortcuts are the browser's (and a Mac sends no key-up under ⌘)
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { e.preventDefault(); if (!e.repeat) dashQueued = true; return; }
    const d = DIRS[e.code]; if (!d) return;
    e.preventDefault(); keys[e.code] = 1; keys[d] = 1; keyInput();
  });
  addEventListener('keyup', e => {
    if (e.key === 'Meta') { releaseAll(); return; }   // after a ⌘-shortcut, start clean
    const d = DIRS[e.code]; if (!d) return;
    keys[e.code] = 0; keys[d] = Object.keys(DIRS).some(c => DIRS[c] === d && keys[c]) ? 1 : 0; keyInput();   // W and ↑ both held: still up
  });
  // switching away (⌘-tab, another window, a hidden tab) lets go of everything, so you don't come back walking or firing
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
}
// ---------- prediction: your own drone moves the moment you push the stick ----------
// Colyseus runs the same movement step as the server (shared/sim.js, Rapier against the walls) on
// every stick input, then checks it against the server's answer; everyone else is smoothed between updates.
let predict = null, moveInput = null, myDrone = null, phys = null, myCol = null;
const DEBUG = /[?&]debug\b/.test(location.search), corrections = [];
function buildPhysics(ws) { if (phys) phys.world.free(); phys = S.makeWorld(ws || []); myCol = S.addDrone(phys, 0, 0, null); }
function startPrediction() {
  predict = Predict.get(room, { mode: 'lerp', delay: 80 });
  predict.attachAll('players', { fields: ['x', 'y'], snap: 150 });
  predict.attachAll('sentries', { fields: ['x', 'y'], snap: 150 });
  moveInput = room.input({ mode: 'reliable' });
}
function predictSelf() {   // once your drone is in the state, its movement runs here too
  const self = meState();
  if (!self || myDrone) return;
  myDrone = predict.reconciler(self, {
    input: moveInput, fields: ['x', 'y'], snap: 150, smoothMs: 80,
    // with ?debug in the address, every reconcile's correction (how far the server's answer moved your
    // drone from where the phone had it) is kept in brakinglight.corrections, for play tests
    ...(DEBUG ? { warnOnDivergence: 8, onReconcile: () => corrections.push(myDrone.lastCorrectionMag) } : {}),
    step: (ctx, state, cmd) => {
      const p = meState(); if (!p || p.s !== 'in' || !phys) return;
      const half = room.state.size / 2;
      let r = cmd.dashing
        ? S.moveDrone(phys, myCol, state.x, state.y, cmd.ddx, cmd.ddy, S.DASH.speed, ctx.dt, half)
        : S.moveDrone(phys, myCol, state.x, state.y, cmd.dx, cmd.dy, S.speedOf(p, p.stim, cmd.s, { tiers: { weapon: p.wt, armor: p.at, gadget: p.gt }, rigMods: activeRigMods, build: p.build }), ctx.dt, half);
      // then out of any drone it now overlaps, as the server does (other drones at their latest server positions)
      room.state.players.forEach(o => { if (o !== p && o.s === 'in') r = S.pushApart(phys, myCol, r, o, ctx.dt, half); });
      state.x = r.x; state.y = r.y;
    },
  });
}
let stepWKey = '', stepWVal = null;
function stepWeaponFor(self) {
  if (!self || self.s !== 'in') return null;
  const k = `${self.weapon}:${self.wt || 1}|${self.mods || ''}|${self.build || ''}|${activeRigMods.join(',')}`;
  if (k === stepWKey) return stepWVal;
  stepWKey = k;
  const W0 = S.weaponStats(S.gearStats(self.weapon, self.wt) || self.weapon, self.mods);
  const meFx = S.rigModEffects(activeRigMods), bFx = S.BUILDS[self.build];
  stepWVal = W0 ? { ...W0, range: bFx && bFx.rangeMult ? Math.min(S.REACH, Math.round(W0.range * bFx.rangeMult)) : W0.range, mag: W0.mag ? Math.max(1, Math.round(W0.mag * meFx.mag)) : W0.mag, reload: W0.reload ? +(W0.reload * ((bFx && bFx.reload) || 1) * meFx.reload).toFixed(2) : W0.reload } : null;
  return stepWVal;
}
function sendSteps(scene) {   // one input per fixed step that's due
  predictSelf();
  const n = predict.tick(performance.now()), self = meState();
  const W = stepWeaponFor(self);
  const mk = self ? `${self.weapon}:${self.wt || 1}|${self.mods || ''}` : '';
  if (!self || self.s !== 'in') { dashQueued = false; dashN = 0; dashCd = 0; }
  for (let i = 0; i < n; i++) {
    const f = autoFire, slowed = recoilN > 0; recoilN--;
    const wantDash = dashQueued; dashQueued = false;
    if (self && self.s === 'in' && wantDash && dashN <= 0 && dashCd <= 0) {
      const dir = S.dashDir(mv.dx, mv.dy, facing());
      dashDx = dir.x; dashDy = dir.y; dashN = S.DASH.steps; dashCd = S.DASH.cd;
      if (scene && scene.U) scene.onLocalDash(self, dashDx, dashDy);
    }
    const dashing = dashN > 0;
    if (W) {   // as the server's playerFire (and loaded)
      pull = pull || f; cool -= S.STEP; mag.idle += S.STEP;
      if (mag.of !== mk) Object.assign(mag, { of: mk, ammo: W.mag, rl: 0 });
      let ready = true;
      if (mag.rl > 0) { mag.rl -= S.STEP; if (mag.rl <= 0) { mag.rl = 0; mag.ammo = W.mag; } ready = false; }
      else if (mag.ammo < W.mag && mag.idle > S.RELOAD_IDLE) { mag.rl = W.reload; ready = false; }
      if (pull && cool <= 0 && ready && mag.ammo > 0) {
        cool = 1 / W.rate; recoilN = S.RECOIL; pull = false; mag.ammo--; mag.idle = 0; if (mag.ammo <= 0) mag.rl = W.reload;
        if (scene && scene.U) scene.onLocalShot(self, W, mag.ammo);
      }
    }
    Object.assign(moveInput.data, { dx: mv.dx, dy: mv.dy, a: aimA ?? 0, aiming: aimA !== null, f, s: slowed, dash: wantDash, dashing, ddx: dashDx, ddy: dashDy });
    moveInput.send();
    if (dashN > 0) dashN--;
    if (dashCd > 0) dashCd--;
  }
}
// the screen's size in CSS pixels: the layout viewport, which a pinch zoom doesn't change (innerWidth does, on iPhone)
const screenW = () => document.documentElement.clientWidth, screenH = () => document.documentElement.clientHeight;
// no zooming the game: iPhone Safari ignores the page's no-zoom setting, so outside the join screen
// every touch's default (pinch, double-tap zoom, the magnifier) is cancelled before anything else sees it.
// The sticks and the Equip button run on pointer events, which still fire.
// Touches on the game's canvas are left to Phaser, which cancels them itself (and skips any touch already cancelled).
const noDefault = e => { if (!e.target.closest || !(e.target.closest('#join,#archive,#modbench,#workshop') || e.target.tagName === 'CANVAS')) e.preventDefault(); };
for (const ev of ['touchstart', 'touchmove', 'touchend', 'dblclick', 'gesturestart', 'gesturechange', 'gestureend']) addEventListener(ev, noDefault, { passive: false, capture: true });
// and if the phone zooms anyway, setting the viewport again snaps it back to 1x
const viewport = document.querySelector('meta[name=viewport]'), VIEW = viewport.content;
if (window.visualViewport) visualViewport.addEventListener('resize', () => {
  if (visualViewport.scale > 1.01) { viewport.content = VIEW + ',minimum-scale=1'; requestAnimationFrame(() => { viewport.content = VIEW; }); }
});

const shown = p => ({ x: predict.value(p, 'x'), y: predict.value(p, 'y') });   // where to draw a drone

// the starter builds, side, and bounties: configured calmly on the Join screen, with a focused Mission + quick-swap drawer in Lobby/Results
let build = 'scavenger'; try { if (S.BUILDS[localStorage.rbuild]) build = localStorage.rbuild; } catch {}
const buildBar = document.getElementById('builds');
let side = 'human'; try { if (localStorage.rside === 'visitor') side = 'visitor'; } catch {}
const SIDE_META = [['human', 'NINE', 'HUMAN RIGS'], ['visitor', 'THE CAMP', 'VISITOR RIGS']];
const sideLabel = id => (id === 'visitor' ? 'THE CAMP' : 'NINE');
let drawerOpen = false;
const jobs = { human: '', visitor: '' }; try { Object.assign(jobs, JSON.parse(localStorage.rjobs || '{}')); } catch {}
let jobsOf = 1;   // the match the offer is for: the next one to launch (the room's number, plus one between matches)
let deal = 0;   // the room's start in the bounty draw (state.deal): offers are for match deal + jobsOf
const job = () => S.bountyFor(jobs[side], side, deal + jobsOf);
let jobDone = false, launchedJob = null;   // this life's bounty (as the server set it at launch), and whether it's done
const buildLaunchCost = id => (carriedGear() ? 0 : S.buildCost(id, standing[side]));
const modLaunchCost = (ms = modPick) => S.cleanMods(ms).reduce((s, id) => s + (carriedMods().includes(id) ? 0 : (S.MODS[id]?.cost || 0)), 0);
const launchWeapon = () => (carry && carry.weapon) || (S.BUILDS[build] ? S.BUILDS[build].kit.weapon : S.STARTERS[side].weapon);
const canLaunch = id => isOpen(id) && (buildLaunchCost(id) <= stash);   // carrying gear in, any open build is free
function trimMods() {
  modPick = S.cleanMods(modPick);
  const avail = Math.max(0, stash - buildLaunchCost(build));
  while (modLaunchCost(modPick) > avail) {
    const idx = [...modPick].reverse().findIndex(id => !carriedMods().includes(id));
    if (idx < 0) break;
    modPick.splice(modPick.length - 1 - idx, 1);
  }
}
function sendMods() { if (room) room.send('mods', { mods: modPick }); }
function fenceCarry(sl) {
  const ac = activeCarry();
  if (!ac.kit) return;
  let gained = 0;
  const sellSlot = s => {
    const uid = loadout[s], it = lockerByUid(uid);
    if (!it) return;
    gained += S.fencePrice(it.id, standing[side]);
    locker = locker.filter(x => x.uid !== uid);
    loadout[s] = '';
  };
  if (sl === 'all') { for (const s of SLOTS) sellSlot(s); }
  else sellSlot(sl);
  if (!SLOTS.some(s => loadout[s])) useStash = false;
  if (!gained) return;
  stash += gained; saveStash(); sfx('pickup');
  syncRigToRoom();
  pickBuild(build);
}
const buildDesc = b => {
  const arm = GEAR[S.STARTERS[b.side].weapon].name;
  const extra = SLOTS.map(sl => b.kit[sl]).filter(k => k && !S.SIDEARMS.includes(k)).map(k => GEAR[k].name);
  return extra.length ? (S.SIDEARMS.includes(b.kit.weapon) ? arm + ' + ' : '') + extra.join(' + ') : arm;
};
const tap = fn => e => { e.preventDefault(); e.stopPropagation(); fn(); };
function renderJoinLoadout(openBuilds, lockedN) {
  const joinSidesEl = document.getElementById('join-sides');
  const joinRigsEl = document.getElementById('join-rigs');
  const joinCarryEl = document.getElementById('join-carry');
  const joinRigHintEl = document.getElementById('join-rig-hint');
  if (joinSidesEl) {
    render(html`${SIDE_META.map(([id, label, rigs]) => html`
      <button type="button" class="${id === 'visitor' ? 'visitor' : ''} ${side === id ? 'on' : ''}" @click=${() => pickSide(id)}>
        <b>${label}</b><i>${rigs}</i>
      </button>
    `)}`, joinSidesEl);
  }
  if (joinRigsEl) {
    const hasGear = carriedGear(), stPts = standing[side];
    render(html`${openBuilds.map(([id, d]) => {
      const cost = S.buildCost(id, stPts), costTxt = !cost || hasGear ? 'FREE' : `${cost} SALVAGE`;
      const cls = [(openBuilds.length === 1 || !d.cost) && 'full', id === build && 'on', !hasGear && cost > stash && 'poor'].filter(Boolean).join(' ');
      return html`<button type="button" class=${cls} @click=${() => pickBuild(id)}>
        <b><span>${d.name}</span><i>${costTxt}</i></b>
        <span>${buildDesc(d)}</span>
        ${d.trait ? html`<span class="trait">${d.trait}</span>` : nothing}
      </button>`;
    })}`, joinRigsEl);
  }
  if (joinCarryEl) {
    joinCarryEl.style.display = carry ? 'block' : 'none';
    if (carry) render(html`<b>KEEPING LAST GEAR:</b> ${carryNames()} (free launch)`, joinCarryEl);
  }
  if (joinRigHintEl) joinRigHintEl.textContent = lockedN ? `Unlock ${lockedN} more in Archive` : 'All rigs unlocked';
}
function renderBuilds() {
  const offered = S.bountiesOn(deal + jobsOf, side), pickedJob = job();
  const sideBuilds = Object.entries(S.BUILDS).filter(([, d]) => d.side === side);
  const openBuilds = sideBuilds.filter(([id]) => isOpen(id));
  const lockedN = sideBuilds.length - openBuilds.length;
  const hasGear = carriedGear(), stPts = standing[side], cm = carriedMods();
  const held = carry ? SLOTS.filter(sl => carry[sl]) : [];
  const totalFence = held.reduce((s, sl) => s + S.fencePrice(carry[sl], stPts), 0);
  const cur = S.BUILDS[build] || openBuilds[0][1];
  const curCost = S.buildCost(build, stPts), curCostTxt = !curCost || hasGear ? 'FREE' : `${curCost} SALVAGE`;
  render(html`
    ${carry ? html`<div class="carry">
      <b>KEEPING LAST GEAR:</b> ${carryNames()}<br>
      <i>${hasGear ? 'Free launch · lost if downed — or sell for salvage:' : 'Carried mods stay free'}</i>
      ${held.length ? html`<div class="chips">
        ${held.map(sl => html`<button class="fence" @pointerdown=${tap(() => fenceCarry(sl))}>SELL ${GEAR[carry[sl]].name} +${S.fencePrice(carry[sl], stPts)}</button>`)}
        ${held.length > 1 ? html`<button class="fence" @pointerdown=${tap(() => fenceCarry('all'))}>SELL ALL +${totalFence}</button>` : nothing}
      </div>` : nothing}
    </div>` : nothing}
    <div class="sec-lbl">PICK MATCH MISSION<span>Bonus salvage · auto-launches at 0</span></div>
    <div class="jobs">
      ${offered.map(b => {
        const t = S.TIERS[b.tier] || S.TIERS[0];
        return html`<button class="job ${pickedJob.id === b.id ? 'on' : ''}" @pointerdown=${tap(() => pickJob(b.id))}>
          <b>${b.name}</b>
          <span class="tier"><span class="t${b.tier}">${t.name} +${b.pay}${t.cores ? ` +${t.cores}C` : ''}</span>${t.relic ? html`<span class="relic-tag">+RELIC</span>` : nothing}</span>
          <span>${b.desc}</span>
        </button>`;
      })}
    </div>
    <button class="loadout-bar" @pointerdown=${tap(() => { drawerOpen = !drawerOpen; renderBuilds(); })}>
      <div class="lo-info">
        <b>RIG: ${sideLabel(side)} · ${cur.name} (${curCostTxt})</b>
        <span>${carry ? 'CARRYING: ' + carryNames() : buildDesc(cur)}</span>
      </div>
      <span class="lo-act">${drawerOpen ? 'DONE ▴' : 'CHANGE ▾'}</span>
    </button>
    <div class="lo-drawer ${drawerOpen ? 'open' : ''}">
      ${SIDE_META.map(([id, label, rigs]) => html`
        <button class="side ${id === 'visitor' ? 'visitor' : ''} ${side === id ? 'on' : ''}" @pointerdown=${tap(() => pickSide(id))}>
          <b>${label}<i>${rigs}</i></b>
        </button>
      `)}
      ${openBuilds.map(([id, d]) => {
        const cost = S.buildCost(id, stPts), price = !cost || hasGear ? 'FREE' : `${cost} SALVAGE`;
        const cls = [!d.cost && 'scav', id === build && 'on', !hasGear && cost > stash && 'poor'].filter(Boolean).join(' ');
        return html`<button class=${cls} @pointerdown=${tap(() => pickBuild(id))}>
          <b>${d.name}<i>${price}</i></b><span>${buildDesc(d)}</span>${d.trait ? html`<span class="trait">${d.trait}</span>` : nothing}
        </button>`;
      })}
      <div class="modrow">
        ${[0, 1].map(i => {
          const id = modPick[i], m = id && S.MODS[id], kept = id && cm.includes(id);
          return html`<button class="mslot ${kept ? 'kept' : ''}" @pointerdown=${tap(() => openModBench(i))}>
            ${m ? html`<b style="color:${m.color}">GUN MOD ${i + 1}: ${m.name}<i>${kept ? 'KEPT' : `${m.cost}S`}</i></b>${m.trait ? S.TRAITS[m.trait].name : m.desc.split(',')[0]}`
              : html`<b>GUN MOD ${i + 1}<i>EMPTY</i></b>TAP FOR BEA'S BENCH`}
          </button>`;
        })}
      </div>
    </div>
    <button class="ws-btn" @pointerdown=${tap(() => openWorkshop('loadout'))}>
      <b>WORKSHOP (${cores}C · LOCKER ${locker.length}/${S.STASH_MAX})</b>
      <span class="wanted">RIG MODS ${activeRigMods.reduce((s, m) => s + (S.RIG_MODS[m] ? S.RIG_MODS[m].cost : 0), 0)}/${S.energyOf(bench)}E ›</span>
    </button>
    <button class="arch-btn" @pointerdown=${tap(openArchive)}>
      <b>ARMOR &amp; ARCHIVE (${archive.length}/${S.RELICS.length})</b>
      <span class="wanted">${lockedN ? `UNLOCK ${lockedN} MORE RIGS ›` : `BONUS: ${S.wantedOn(today())} ›`}</span>
    </button>
  `, buildBar);
  renderJoinLoadout(openBuilds, lockedN);
  renderStash();
}
function pickSide(id) {
  side = id; try { localStorage.rside = id; } catch {}
  if (room) room.send('side', { id });
  pickBuild(S.buildFor(build, id), true);   // each side has its own builds: the twin of your pick
  pickJob(jobs[id]);   // and its own bounties (renders once for both)
}
function pickJob(id) {
  const b = S.bountyFor(id, side, deal + jobsOf); jobs[side] = b.id; try { localStorage.rjobs = JSON.stringify(jobs); } catch {}
  renderBuilds();
  if (room) room.send('job', { id: b.id });
}
function pickBuild(id, silent = false) {
  id = S.buildFor(id, side); const mine = S.buildFor(build, side);
  if (!canLaunch(id)) id = canLaunch(mine) ? mine : S.buildFor('scavenger', side);
  build = id; try { localStorage.rbuild = id; } catch {}
  trimMods(); saveStash();
  if (!silent) renderBuilds();
  if (room) { room.send('build', { id }); sendMods(); }
}
pickSide(side);

// ---------- the loot card ----------
// Every piece of gear or weapon mod within reach gets a tab; the picked one is shown against what you have, stat by
// stat, with visible trait pills, bars (scaled to the best of that slot's gear) and an arrow where the new one is better or worse.
const card = document.getElementById('offer');
let lootIds = [], lootPick = 0, cardKey = '', lootCurKind = 'g';
// closed (✕, Esc, or after you equip): the card stays away from the gear in reach then, and from what a swap puts
// down in the next moment, until you walk off or something new comes into reach
let hushed = null;   // { ids: Set, until: time a swap's drop still counts as part of it }
let fightT = -1e9;   // the last time you aimed or fired: the card stays out of the way in a fight, and a moment after
const REACH = 70;   // a little inside the server's 72 (GRAB in game.js), so the button never offers what the server would refuse
const statsOf = g => !g ? [] : g.slot === 'weapon'
  ? [['HIT', g.dmg * (g.pellets || 1) + (g.blast ? g.dmg * 0.5 : 0)], ['RATE', g.rate], ['RANGE', g.range], ['AIM', 1 - g.spread * 4], ['MAG', g.mag || 0], ['SPEED', 1 + (g.move || 0)]]   // HIT: one shot, every pellet (a blast counts a bit more: it hits a crowd)
  : g.slot === 'armor' ? [['ARMOR', g.ar], ['SPEED', 1 + (g.move || 0)]] : [];
const TOP = {};   // the best of each stat in each slot, for the bars
for (const g of Object.values(GEAR)) for (const [k, v] of statsOf(g)) TOP[g.slot + k] = Math.max(TOP[g.slot + k] || 0, v);
function traitPills(keyOrObj, mods) {
  const ts = S.traitsOf(keyOrObj, mods);
  return html`<div class="traits">${ts.map(t => html`<span class="tr" style="color:${t.color};border-color:${t.color}">${t.tag}</span>`)}</div>`;
}
function statRows(g, other, showMarks) {
  if (!g) return nothing;
  const st = statsOf(g), ot = Object.fromEntries(statsOf(other));
  return st.map(([k, v]) => {
    const top = TOP[g.slot + k] || 1, w = Math.max(4, Math.min(100, Math.round(100 * Math.max(0, v) / top))), o = ot[k] ?? (k === 'SPEED' ? 1 : 0);
    const diff = showMarks && Math.abs(v - o) > top * 0.02;
    return html`<div class="st">${k}<div class="bar"><i style="width:${w}%;background:${g.color}"></i></div>${diff ? (v > o ? html`<b class="up">▲</b>` : html`<b class="dn">▼</b>`) : html`<b></b>`}</div>`;
  });
}
function gearCol(k, otherK, head, mods = [], slotHint = '', tier = 1, otherTier = 1) {
  const g = S.gearStats(k, tier), other = S.gearStats(otherK, otherTier);
  if (!g) {
    return html`
      <div class="hd">${head}</div>
      <div class="nm" style="color:#6a6052">NOTHING</div>
      <div class="empty-slot">${(slotHint || '').toUpperCase()} SLOT EMPTY</div>
    `;
  }
  const eff = g.slot === 'weapon' ? S.weaponStats(g, mods) : g;
  const oEff = other && other.slot === 'weapon' ? S.weaponStats(other, mods) : other;
  const makeBadge = g.make === 'visitor' ? html`<span class="mk">VISITOR</span>` : g.make === 'seal' ? html`<span class="mk">SEAL</span>` : nothing;
  const tInfo = S.GEAR_TIERS[S.clampTier(tier)];
  const mwNote = tier === 3 && g.slot === 'weapon' ? ' · MASTERWORK: +15 HP ON KILL' : tier === 3 && g.slot === 'armor' ? ' · MASTERWORK: -20% FLINCH' : '';
  const fp = S.fencePrice(k, standing[side]);
  return html`
    <div class="hd">${head}</div>
    <div class="nm" style="color:${tier === 3 ? '#ffd23f' : g.color}">${g.name}${tier > 1 ? html` <span style="color:${tInfo.color};font-size:10px">${tInfo.name}${tier === 3 ? '★' : ''}</span>` : nothing}</div>
    <div class="ds">${makeBadge}${g.desc}${mwNote}</div>
    ${fp ? html`<div class="fc">SELL VALUE ${fp} SALVAGE</div>` : nothing}
    ${traitPills(eff)}
    ${g.slot === 'weapon' && mods.length ? html`<div class="ms">MODS: ${mods.map(id => S.MODS[id]?.name).filter(Boolean).join(' + ')}</div>` : nothing}
    ${statRows(eff, oEff, head === 'ON GROUND')}
  `;
}
function modColNow(weaponKey, mods) {
  const base = GEAR[weaponKey], eff = S.weaponStats(weaponKey, mods);
  const slotTxt = [0, 1].map(i => `${i + 1}:${mods[i] ? S.MODS[mods[i]].name : 'EMPTY'}`).join(' · ');
  return html`
    <div class="hd">YOU HAVE</div>
    <div class="nm" style="color:${base ? base.color : '#6a6052'}">${base ? base.name : 'NOTHING'}</div>
    <div class="ms">${slotTxt}</div>
    ${traitPills(eff)}
    ${statRows(eff, eff, false)}
  `;
}
function modColNew(weaponKey, mods, modId) {
  const m = S.MODS[modId], curEff = S.weaponStats(weaponKey, mods);
  const nextMods = mods.length < S.MOD_SLOTS ? [...mods, modId] : [modId, mods[1]].filter(Boolean);
  const nextEff = S.weaponStats(weaponKey, nextMods);
  return html`
    <div class="hd">ON GROUND (MOD)</div>
    <div class="nm" style="color:${m.color}">${m.name}</div>
    <div class="ds">${m.make === 'visitor' ? html`<span class="mk">VISITOR</span>` : nothing}${m.desc}</div>
    ${traitPills(nextEff)}
    ${statRows(nextEff, curEff, true)}
  `;
}
function pickLoot(i) { lootPick = lootIds[(i + lootIds.length) % lootIds.length] || 0; cardKey = ''; }
function hush(swap) { hushed = { ids: new Set(lootIds), until: swap ? performance.now() + 800 : 0 }; card.style.display = 'none'; cardKey = ''; }
function equipLoot(slot) { if (room && lootPick) { room.send('equip', slot === undefined ? { id: lootPick } : { id: lootPick, slot }); hush(true); } }
addEventListener('keydown', e => {   // on a keyboard: E takes it (or swaps mod slot 1), R swaps mod slot 2, Q looks at the next one
  if (e.target.tagName === 'INPUT' || e.metaKey || !lootIds.length || hushed) return;
  if (e.code === 'KeyE') { e.preventDefault(); equipLoot(lootCurKind === 'd' ? 0 : undefined); }
  if (e.code === 'KeyR' && lootCurKind === 'd') { e.preventDefault(); equipLoot(1); }
  if (e.code === 'KeyQ') { e.preventDefault(); pickLoot(lootIds.indexOf(lootPick) + 1); }
  if (e.code === 'Escape') { e.preventDefault(); hush(false); }
});
// what's in reach, and the card for it (re-rendered only when something on it changes)
let lootScanAt = { x: 1e9, y: 1e9, t: -1e9, n: -1, near: [], sig: '' };
function updateLoot(self, st, at) {
  const now = performance.now();
  if (aiming || autoFire) fightT = now;
  if (self.s !== 'in') {
    if (lootIds.length) { lootIds = []; lootPick = 0; }
    if (card.style.display !== 'none') { card.style.display = 'none'; cardKey = ''; }
    return;
  }
  const kit = [self.weapon, self.armor, self.gadget], tiers = [self.wt || 1, self.at || 1, self.gt || 1];
  const modsStr = self.mods || '', sig = `${kit.join()}|${tiers.join()}|${modsStr}`;
  const moved = Math.hypot(at.x - lootScanAt.x, at.y - lootScanAt.y);
  let near = lootScanAt.near;
  const myMods = S.cleanMods(modsStr);
  if (moved > 4 || st.items.size !== lootScanAt.n || sig !== lootScanAt.sig || now - lootScanAt.t > 100) {
    near = [];
    st.items.forEach((it, id) => {
      const g = it.k === 'g' ? GEAR[it.v] : null;
      const slIdx = g ? SLOTS.indexOf(g.slot) : -1;
      const betterOrDiff = g && (it.v !== kit[slIdx] || S.clampTier(it.t) > tiers[slIdx]);
      const ok = betterOrDiff || (it.k === 'd' && S.MODS[it.v] && !myMods.includes(it.v));
      if (!ok) return;
      const d = Math.hypot(it.x - at.x, it.y - at.y);
      if (d < REACH && !(phys && S.lineBlocked(phys, at, it))) near.push({ id: +id, k: it.k, v: it.v, t: it.t || 1, d });
    });
    near.sort((a, b) => a.d - b.d);
    lootScanAt = { x: at.x, y: at.y, t: now, n: st.items.size, near, sig };
  }
  const ids = near.map(n => n.id);
  if (ids.join() !== lootIds.join()) {   // the pick stays while it's in reach; else the server's offer (never what you just put down), else the nearest
    lootIds = ids;
    if (!ids.includes(lootPick)) lootPick = ids.includes(self.offer) ? self.offer : ids[0] || 0;
  }
  if (hushed) {
    if (!ids.length) hushed = null;   // walked off: next time, the card's back
    else if (now < hushed.until) ids.forEach(id => hushed.ids.add(id));   // what the swap just put down
    else if (ids.some(id => !hushed.ids.has(id))) hushed = null;   // something new in reach
  }
  if (!lootIds.length || hushed || now - fightT < 600) { if (card.style.display !== 'none') { card.style.display = 'none'; cardKey = ''; } return; }
  const it = near.find(n => n.id === lootPick);
  const key = [lootIds.join(), lootPick, kit.join(), tiers.join(), self.mods || '', standing[side]].join('|');
  if (key === cardKey) return;
  cardKey = key;
  lootCurKind = it.k;
  const isMod = it.k === 'd', m = isMod ? S.MODS[it.v] : null, g = isMod ? null : GEAR[it.v];
  const slIdx = g ? SLOTS.indexOf(g.slot) : 0, curK = g ? kit[slIdx] : '', curT = g ? tiers[slIdx] : 1, cur = GEAR[curK];
  card.style.display = 'block';
  card.style.borderColor = !isMod && it.t === 3 ? '#ffd23f' : !isMod && it.t === 2 ? '#4da6ff' : (m || g).color;
  render(html`
    <button class="x" aria-label="Close" @pointerdown=${tap(() => hush(false))}>✕</button>
    <div class="tabs">${near.length > 1 ? html`${near.map(n => {
      const obj = n.k === 'd' ? S.MODS[n.v] : GEAR[n.v];
      return html`<button class=${n.id === lootPick ? 'on' : ''} style="color:${n.k === 'g' && n.t === 3 ? '#ffd23f' : obj.color}" @pointerdown=${tap(() => { lootPick = n.id; cardKey = ''; })}>${n.k === 'd' ? 'MOD: ' : ''}${obj.name}${n.k === 'g' ? tierShort(n.t) : ''}</button>`;
    })}${TOUCH ? nothing : html`<span class="hint">[Q]</span>`}` : nothing}</div>
    <div class="cmp">
      <div class="now">${isMod ? modColNow(self.weapon, myMods) : gearCol(curK, it.v, 'YOU HAVE', myMods, g.slot, curT, it.t)}</div>
      <div class="new">${isMod ? modColNew(self.weapon, myMods, it.v) : gearCol(it.v, curK, 'ON GROUND', myMods, g.slot, it.t, curT)}</div>
    </div>
    <div class="acts">${isMod
      ? (myMods.length < S.MOD_SLOTS
        ? html`<button @pointerdown=${tap(() => equipLoot())}>FIT ${m.name}${TOUCH ? '' : ' [E]'}</button>`
        : html`<button @pointerdown=${tap(() => equipLoot(0))}>SWAP 1: ${S.MODS[myMods[0]].name}${TOUCH ? '' : ' [E]'}</button><button @pointerdown=${tap(() => equipLoot(1))}>SWAP 2: ${S.MODS[myMods[1]].name}${TOUCH ? '' : ' [R]'}</button>`)
      : html`<button @pointerdown=${tap(() => equipLoot())}>${(cur ? 'SWAP FOR ' : 'EQUIP ') + g.name + tierShort(it.t) + (TOUCH ? '' : ' [E]')}</button>`}</div>
  `, card);
}

// ---------- Bea's mod bench: fit up to 2 attachments onto your launch gun ----------
const benchEl = document.getElementById('modbench');
let benchSlot = 0;
function openModBench(slotIdx = 0) {
  benchSlot = Math.max(0, Math.min(S.MOD_SLOTS - 1, slotIdx));
  const wKey = launchWeapon(), base = GEAR[wKey], eff = S.weaponStats(wKey, modPick), cm = carriedMods();
  const availForSlot = Math.max(0, stash - buildLaunchCost(build) - modLaunchCost(modPick.filter((_, i) => i !== benchSlot)));
  const pickMod = id => {
    if (!S.MODS[id]) return;
    if (modPick[benchSlot] === id) modPick.splice(benchSlot, 1);
    else {
      const next = [...modPick];
      if (benchSlot < next.length) next[benchSlot] = id; else next.push(id);
      modPick = S.cleanMods(next);
    }
    trimMods(); saveStash(); pickBuild(build); openModBench(benchSlot);
  };
  const clearSlot = () => {
    modPick.splice(benchSlot, 1); modPick = S.cleanMods(modPick); saveStash(); pickBuild(build); openModBench(benchSlot);
  };
  render(html`
    <button class="x" @pointerdown=${tap(() => { benchEl.style.display = 'none'; })}>✕</button>
    <h2>BEA'S BENCH</h2>
    <p>Every gun carries two standard mounts. Fit salvage attachments from the post's rack before launching, or strip loose ones inside Carrow. Stash: ${stash} salvage (launch cost: ${buildLaunchCost(build) + modLaunchCost(modPick)}).</p>
    <div class="gunbox">
      <div class="nm" style="color:${base.color}">${base.name} (${base.make === 'seal' ? 'SEAL MAKE' : base.make === 'visitor' ? 'VISITOR MAKE' : 'HUMAN MAKE'})</div>
      <div class="lore">${L.GUN_NOTES[wKey] || ''}</div>
      ${traitPills(eff)}
      ${statsOf(eff).map(([k, v]) => {
        const top = TOP['weapon' + k] || 1, pct = Math.max(4, Math.min(100, Math.round(100 * Math.max(0, v) / top)));
        const val = k === 'AIM' || k === 'SPEED' ? `${Math.round(v * 100)}%` : Number(v.toFixed(1));
        return html`<div class="st">${k}<div class="bar"><i style="width:${pct}%;background:${base.color}"></i></div><span>${val}</span></div>`;
      })}
    </div>
    <div class="slots">
      ${[0, 1].map(i => {
        const id = modPick[i], m = id && S.MODS[id], kept = id && cm.includes(id);
        return html`<button class=${i === benchSlot ? 'on' : ''} @pointerdown=${tap(() => openModBench(i))}>
          <b style="color:${m ? m.color : '#8a8070'}">SLOT ${i + 1}: ${m ? m.name : 'EMPTY'}</b>${m ? (kept ? 'KEPT (FREE)' : `${m.cost} SALVAGE`) : 'TAP A MOD BELOW'}
        </button>`;
      })}
    </div>
    ${modPick[benchSlot] ? html`<button class="clear" @pointerdown=${tap(clearSlot)}>CLEAR SLOT ${benchSlot + 1} (${S.MODS[modPick[benchSlot]].name})</button>` : nothing}
    <div class="grid">
      ${S.MOD_IDS.map(id => {
        const m = S.MODS[id], inThis = modPick[benchSlot] === id, inOther = modPick.includes(id) && !inThis;
        const kept = cm.includes(id), cost = kept ? 0 : m.cost, poor = !inThis && !inOther && cost > availForSlot;
        const status = inThis ? 'FITTED IN THIS SLOT' : inOther ? 'IN OTHER SLOT' : kept ? 'CARRIED IN (FREE)' : `${cost} SALVAGE`;
        return html`<button class="mcard ${inThis ? 'on' : ''} ${inOther || poor ? 'dim' : ''}" ?disabled=${inOther || poor} @pointerdown=${tap(() => pickMod(id))}>
          <b style="color:${m.color}">${m.name}</b>
          ${m.trait ? html`<div class="traits"><span class="tr" style="color:${S.TRAITS[m.trait].color};border-color:${S.TRAITS[m.trait].color}">${S.TRAITS[m.trait].name}</span></div>` : nothing}
          <div>${m.desc}</div><div class="pr">${status}</div><div class="ml">${L.MOD_NOTES[id] || ''}</div>
        </button>`;
      })}
    </div>
  `, benchEl);
  benchEl.style.display = 'block';
}

// ---------- one texture for the world's sprites ----------
// Drones, guns, crates, loot and walls are all painted on canvases. Each used to be its own texture, and on a
// phone Phaser batches only sprites that share one (render.autoMobileTextures: one texture a draw), so a city
// cost ~450 draw calls a frame. They're packed into shared 2048-pixel Phaser DynamicTexture pages instead: a
// whole street of walls and the drones between them is a handful of draws, and each new sprite stamps directly
// onto the GPU page through Phaser's public API without re-uploading the whole 2048x2048 page.
const ATLAS = 2048, ATLAS_PAD = 2;   // (transparent pixels around each sprite, so a neighbour never bleeds in)
let atlasPages = 0;   // texture keys stay unique if the scene starts again
class Atlas {
  constructor(scene) { this.scene = scene; this.pages = []; this.frames = new Map(); this.pendingTmp = []; this.tmpN = 0; }
  // the texture key and frame for a canvas, packed the first time its key is asked for
  // pass defer=true when packing a batch (like buildWalls) and call flush() once at the end to avoid a GPU flush per sprite
  get(key, canvas, defer = false) {
    let f = this.frames.get(key); if (f) return f;
    const w = canvas.width + 2 * ATLAS_PAD, h = canvas.height + 2 * ATLAS_PAD;
    if (w > ATLAS || h > ATLAS || !canvas.width || !canvas.height) {   // too big to pack (or empty): a texture of its own
      if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, canvas);
      f = { tex: key, frame: undefined }; this.frames.set(key, f); return f;
    }
    let pg = this.pages[this.pages.length - 1];
    if (pg && pg.x + w > ATLAS) { pg.x = 0; pg.y += pg.row; pg.row = 0; }   // the next shelf
    if (!pg || pg.y + h > ATLAS) pg = this.page();
    const x = pg.x + ATLAS_PAD, y = pg.y + ATLAS_PAD;
    if (defer) {
      const tmp = `__atlas_stamp_${++this.tmpN}`;
      this.scene.textures.addCanvas(tmp, canvas);
      pg.dt.stamp(tmp, undefined, x, y, { originX: 0, originY: 0 });
      pg.dirty = true;
      this.pendingTmp.push(tmp);
    } else {
      const tmp = '__atlas_stamp';
      if (this.scene.textures.exists(tmp)) this.scene.textures.remove(tmp);
      this.scene.textures.addCanvas(tmp, canvas);
      pg.dt.stamp(tmp, undefined, x, y, { originX: 0, originY: 0 }).render();
      this.scene.textures.remove(tmp);
    }
    pg.dt.add(key, 0, x, y, canvas.width, canvas.height);
    pg.x += w; pg.row = Math.max(pg.row, h); pg.used += w * h;
    f = { tex: pg.key, frame: key }; this.frames.set(key, f); return f;
  }
  flush() {
    for (const pg of this.pages) if (pg.dirty) { pg.dt.render(); pg.dirty = false; }
    for (const k of this.pendingTmp) if (this.scene.textures.exists(k)) this.scene.textures.remove(k);
    this.pendingTmp.length = 0;
  }
  page() {
    const key = `atlas${++atlasPages}`, dt = this.scene.textures.addDynamicTexture(key, ATLAS, ATLAS);
    dt.clear().render();
    const pg = { key, dt, x: 0, y: 0, row: 0, used: 0, dirty: false }; this.pages.push(pg); return pg;
  }
  // how full the pages are (0..n): a new city starts the atlas again once it's past a page or so of old walls
  get fill() { return this.pages.reduce((a, pg) => a + pg.used / (ATLAS * ATLAS), 0); }
  reset() {
    for (const k of this.pendingTmp) if (this.scene.textures.exists(k)) this.scene.textures.remove(k);
    this.pendingTmp.length = 0;
    for (const pg of this.pages) this.scene.textures.remove(pg.key);
    for (const [k, f] of this.frames) if (f.frame === undefined) this.scene.textures.remove(k);
    this.pages = []; this.frames.clear();
  }
}

// ---------- the scene ----------
class Battle extends Phaser.Scene {
  constructor() { super('battle'); }

  create() {
    // the pixel font, as a Phaser retro font laid out from the glyphs above
    const fc = document.createElement('canvas'); fc.width = FONT_CHARS.length * 4; fc.height = 5;
    const fg = fc.getContext('2d'); fg.fillStyle = '#fff';
    [...FONT_CHARS].forEach((ch, i) => { for (let k = 0; k < 15; k++) if (GLYPHS[ch][k] === '#') fg.fillRect(i * 4 + (k % 3), (k / 3) | 0, 1, 1); });
    this.textures.addCanvas('font', fc);
    this.cache.bitmapFont.add('px', Phaser.GameObjects.RetroFont.Parse(this, { image: 'font', width: 4, height: 5, chars: FONT_CHARS, charsPerRow: FONT_CHARS.length }));
    const dot = document.createElement('canvas'); dot.width = dot.height = 1; const dg = dot.getContext('2d'); dg.fillStyle = '#fff'; dg.fillRect(0, 0, 1, 1);
    this.textures.addCanvas('dot', dot);
    this.textures.addCanvas('ground', groundCanvas());
    // pre-baked static noise tile (replaces hundreds of per-frame fillRect calls during feed cuts)
    const nc = document.createElement('canvas'); nc.width = nc.height = 128;
    const ng = nc.getContext('2d'), nr = rng(9001);
    for (let i = 0; i < 420; i++) {
      const v = 60 + ((nr() * 170) | 0);
      ng.fillStyle = `rgba(${v},${v},${v},${0.35 + nr() * 0.55})`;
      ng.fillRect((nr() * 124) | 0, (nr() * 128) | 0, 1 + ((nr() * 5) | 0), 1);
    }
    this.textures.addCanvas('noise', nc);

    // two layers: the world (art pixels, zoomed by the main camera) and the HUD (screen pixels)
    this.world = this.add.layer(); this.hud = this.add.layer();
    this.hudCam = this.cameras.add(0, 0, this.scale.width, this.scale.height).setOrigin(0, 0);
    this.cameras.main.ignore(this.hud); this.hudCam.ignore(this.world);

    this.ground = this.add.tileSprite(0, 0, 4, 4, 'ground').setOrigin(0, 0).setDepth(-1e7); this.world.add(this.ground);
    this.edge = this.add.graphics().setDepth(-9e6); this.world.add(this.edge);
    this.decor = null;   // grass, flowers and old wrecks: an image, painted once per city (buildDecor)
    this.low = this.add.graphics().setDepth(-5e6); this.world.add(this.low);     // shadows on the ground
    this.top = this.add.graphics().setDepth(1e6); this.world.add(this.top);      // tracers, bars
    this.screenStatic = this.add.graphics().setDepth(-1.5); this.hud.add(this.screenStatic);   // cached crop bars + dusk haze
    this.screen = this.add.graphics().setDepth(-1); this.hud.add(this.screen);    // screen-space dust, markers (art px)
    this.noiseSprite = this.add.tileSprite(0, 0, 128, 128, 'noise').setOrigin(0, 0).setScale(PX).setDepth(-0.5).setVisible(false); this.hud.add(this.noiseSprite);
    this.ui = this.add.graphics().setDepth(1); this.hud.add(this.ui);             // HUD bars, panels and sticks
    this.feedTxt = this.add.bitmapText(0, 0, 'px', '').setOrigin(1, 0).setRightAlign().setLineSpacing(4).setTint(hex('#d8c8a8')).setDropShadow(1, 1, 0x000000, 1).setDepth(1e6 + 1).setVisible(false);
    this.hud.add(this.feedTxt);
    this.vignette = null;

    // object pools, refilled every frame: images and text in each layer
    this.pools = { wimg: [], wtxt: [], htxt: [], wgfx: [] };
    this.wallImgs = []; this.wallU = 0; this.mapKey = '';
    this.atlas = new Atlas(this);
    this.camX = 0; this.camY = 0; this.camSet = false;
    this.seen = {}; this.shots = []; this.rings = []; this.decals = []; this.casings = []; this.ghosts = []; this.lastGhost = {}; this.flashT = {}; this.leadX = 0; this.leadY = 0; this.lastShot = {}; this.lastShotEv = {}; this.predShots = []; this.localDashT = -1e9; this.marks = []; this.wasRl = false; this.rlWep = ''; this.cutT = -1e9; this.cutLen = 1; this.cutLabel = ''; this.cutPow = 0; this.prevS = ''; this.kickT = -1e9; this.kickX = 0; this.kickY = 0; this.kickLen = 1; this.hurtT = -1e9; this.nums = []; this.stopT = -1e9; this.crackT = -1e9;

    // sparks, dust and blood: Phaser particle emitters, fired in bursts
    const em = (tints, speed, life, scale = 1) => { const e = this.add.particles(0, 0, 'dot', { speed: { min: speed * 0.3, max: speed }, angle: { min: 0, max: 360 },
      lifespan: { min: life * 500, max: life * 1000 }, tint: tints.map(hex), scale, alpha: { start: 1, end: 0.3 }, emitting: false }); e.setDepth(1e6 - 1); this.world.add(e); return e; };
    this.fx = {
      h: em(['#fff4c0', '#ffb030', '#ff6a2a'], 40, 0.25), w: em(['#8a8278', '#5a544c'], 20, 0.3),
      ar: em(['#e0f4ff', '#7ab8ff', '#3da0ff'], 48, 0.28), cr: em(['#ffffff', '#ffe870', '#ffb830'], 52, 0.3),
      c: em(['#ffffff', '#bfe0ff', '#7ab8ff'], 90, 0.35),   // armor shards: the crack
      x: em(['#c03028', '#6a1a14', '#3a2a20', '#8a7a5c'], 30, 0.7, 2), stim: em(['#ffd23f'], 2, 0.3),
      dash: em(['#7fe0ff', '#bfe8ff', '#d8d0c0'], 35, 0.22),
    };


    const g = this.sys.game;
    bindInput(g.canvas);
    addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        this.barTop = buildBar.style.display === 'grid' ? buildBar.getBoundingClientRect().top : screenH();
      }).observe(buildBar);
    }
    this.resize();
  }

  resize() {
    dpr = resOf();
    this.barTop = buildBar.style.display === 'grid' ? buildBar.getBoundingClientRect().top : screenH();
    const w = screenW(), h = screenH();
    this.scale.resize(Math.round(w * dpr), Math.round(h * dpr)); this.scale.setZoom(1 / dpr);
    this.cameras.main.setSize(this.scale.width, this.scale.height);
    this.hudCam.setSize(this.scale.width, this.scale.height).setZoom(dpr);
    // every screen sees the same: the short side spans S.VIEW.short world units, the long side at most S.VIEW.long
    // (anything past that is covered by dark bands), so a bigger screen never sees a rig a phone can't
    const zoom = Math.min(w, h) / S.VIEW.short;            // css px per world unit
    this.U = PX / zoom;                                    // world units per art pixel
    this.cameras.main.setZoom(PX * dpr);
    // the vignette, baked for this screen size
    const LW = Math.ceil(w / PX), LH = Math.ceil(h / PX), vc = document.createElement('canvas'); vc.width = LW; vc.height = LH;
    const vx = vc.getContext('2d'), vg = vx.createRadialGradient(LW / 2, LH / 2, Math.min(LW, LH) * 0.35, LW / 2, LH / 2, Math.max(LW, LH) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,5,0,0.55)'); vx.fillStyle = vg; vx.fillRect(0, 0, LW, LH);
    if (this.vignette) { this.vignette.destroy(); this.textures.remove('vignette'); }
    this.textures.addCanvas('vignette', vc);
    this.vignette = this.add.image(0, 0, 'vignette').setOrigin(0, 0).setScale(PX).setDepth(-2); this.hud.add(this.vignette);
    // bake static screen crop bars + dusk haze once per resize instead of redrawing every frame
    const bx = Math.max(0, Math.floor((LW - S.VIEW.long / this.U) / 2)), by = Math.max(0, Math.floor((LH - S.VIEW.long / this.U) / 2));
    this.cropBx = bx; this.cropBy = by;
    const ss = this.screenStatic.clear();
    const srect = (x, y, ww, hh, col, a = 1) => { ss.fillStyle(col, a); ss.fillRect(x * PX, y * PX, ww * PX, hh * PX); };
    if (bx) { srect(0, 0, bx, LH, 0x0b0a08); srect(LW - bx, 0, bx, LH, 0x0b0a08); srect(bx, 0, 1, LH, 0x3a342a); srect(LW - bx - 1, 0, 1, LH, 0x3a342a); }
    if (by) { srect(0, 0, LW, by, 0x0b0a08); srect(0, LH - by, LW, by, 0x0b0a08); srect(0, by, LW, 1, 0x3a342a); srect(0, LH - by - 1, LW, 1, 0x3a342a); }
    srect(0, 0, LW, LH, 0xff8c3c, 0.07);
    if (this.noiseSprite) this.noiseSprite.setSize(LW, LH);
  }

  // ---- pooled drawing helpers ----
  img(key, canvas, x, y, depth) {
    const f = this.atlas.get(key, canvas);
    const pool = this.pools.wimg; let o = pool[this.ni++];
    if (!o) { o = this.add.image(0, 0, f.tex, f.frame); this.world.add(o); pool.push(o); }
    if (o.texture.key !== f.tex || (f.frame !== undefined && o.frame.name !== f.frame)) o.setTexture(f.tex, f.frame);
    return o.setPosition(x, y).setOrigin(Math.round(canvas.width / 2) / canvas.width, 1).setDepth(depth).setAlpha(1).clearTint().setVisible(true);
  }
  text(layer, s, x, y, sc, col, align = 'left', depth = 1e6 + 1, alpha = 1) {
    const pool = layer === 'w' ? this.pools.wtxt : this.pools.htxt, i = layer === 'w' ? this.nw++ : this.nh++;
    let o = pool[i];
    if (!o) {
      o = this.add.bitmapText(0, 0, 'px', '').setDropShadow(1, 1, 0x000000, 1);
      (layer === 'w' ? this.world : this.hud).add(o); pool.push(o);
    }
    s = clean(s);
    const w = s.length * 4 * sc - sc, x0 = Math.round(x - (align === 'center' ? w / 2 : align === 'right' ? w : 0));
    if (o.text !== s) o.setText(s);
    o.setScale(sc).setOrigin(0, 0).setPosition(x0, Math.round(y)).setDepth(depth).setTint(hex(col)).setAlpha(alpha).setVisible(true);
    return w;
  }
  gfx(depth) {   // a graphics object drawn in the world at a depth (guns sort with their raider)
    let o = this.pools.wgfx[this.ng++];
    if (!o) { o = this.add.graphics(); this.world.add(o); this.pools.wgfx.push(o); }
    return o.clear().setDepth(depth).setVisible(true);
  }

  // immediate local feedback for predicted shots and dashes (deduplicated when the server echo arrives)
  onLocalShot(self, W, ammoLeft) {
    const now = this.time.now, a = facing(), sp = shown(self);
    this.lastShot[me] = now;
    this.predShots.push(now);
    let pitch = 1;
    if (W && W.mag >= 4) {
      const lowN = Math.max(1, Math.ceil(W.mag * 0.25));
      if (ammoLeft <= lowN) pitch = 1.08 + 0.22 * (1 - Math.max(0, ammoLeft - 1) / lowN);
    }
    sfx(SFX[self.weapon] ? self.weapon : SND[self.weapon] || 'pistol', 1, pitch);
    this.kick(-Math.cos(a), -Math.sin(a), SHAKE[self.weapon] || 1, 110);
    if (W && W.make !== 'visitor') {
      const sideDir = Math.random() < 0.5 ? -1 : 1, v = 40 + Math.random() * 40;
      this.casings.push({ x: sp.x, y: sp.y, vx: -Math.sin(a) * sideDir * v - Math.cos(a) * 15, vy: Math.cos(a) * sideDir * v - Math.sin(a) * 15, z: 6, vz: 50 + Math.random() * 30, t: 0 });
    }
  }
  onLocalDash(self, dx, dy) {
    const sp = shown(self);
    this.localDashT = this.time.now;
    this.fx.dash.explode(8, sp.x / this.U, sp.y / this.U - 2);
    sfx(self.side === 'visitor' ? 'vdash' : 'dash', 0.7);
    this.kick(-dx, -dy, 1.5, 110);
  }
  // evaluate aim angle (from live mouse pos) and target lock BEFORE sendSteps() so autoFire never lags a frame
  updateLock() {
    if (!room || !room.state || !room.state.players || !me || !predict) { autoFire = false; this.lock = null; return; }
    const st = room.state, self = st.players.get(String(me));
    if (!self || self.s !== 'in' || !GEAR[self.weapon]) { autoFire = false; this.lock = null; return; }
    const sp = shown(self);
    if (this.camSet && this.U) {
      selfAt.x = screenW() / 2 + (sp.x - this.camX) / this.U * PX;
      selfAt.y = screenH() / 2 + (sp.y - this.camY) / this.U * PX;
    }
    if (!TOUCH && mouseAim && mousePos.has) aimA = Math.atan2(mousePos.y - selfAt.y, mousePos.x - selfAt.x);
    if (aimA === null) { autoFire = false; this.lock = null; return; }
    const others = this.lockTargets || (this.lockTargets = []);
    others.length = 0;
    st.players.forEach(p => { if (p.s === 'in' && p.id !== me) others.push(p); });
    const sobj = this.sobj || (this.sobj = {});
    st.sentries.forEach((q, id) => {
      const k = 's' + id, o = sobj[k] || (sobj[k] = { id: k, x: 0, y: 0, s: 'in' });
      o.x = q.x; o.y = q.y; o.s = 'in';
      others.push(o);
    });
    const prev = this.lock && this.lock.s === 'in' ? this.lock : null;
    this.lock = phys ? S.assistTarget(sp, aimA, S.REACH + S.RAIDER_R, others, (a, b) => S.lineBlocked(phys, a, b), { prev }) : null;
    autoFire = !!this.lock;
  }

  // ---- messages from the room ----
  onWalls(ws) {
    walls = ws || [];
    this.wallU = 0; this.shots = []; this.decals = []; this.casings = []; this.ghosts = [];   // a new city: last match's oil and shells are gone
  }
  onEvents(evs) {
    const U = this.U, near = (x, y) => Math.hypot(x - this.camX, y - this.camY) < 700;
    for (const e of evs || []) {
      const [k, x, y] = e;
      if (k === 'b') {   // a shot: [b, x, y, angle, speed, range, shooter, crit]
        const [, , , a, speed, range, who, crit] = e;
        const sh = room.state.players.get(String(who)), seal = !sh && room.state.sentries.has(String(who));   // a rig's shot, or a Seal sentry's
        const W = sh && S.weaponStats(sh.weapon, sh.mods);
        const pc = W ? (typeof W.pierce === 'number' ? W.pierce : (W.pierce ? 1 : 0)) : 0;
        this.shots.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: range / speed, beam: !!W && W.make === 'visitor', k: seal ? 'seal' : sh && sh.weapon, bounce: (W && W.bounce) || 0, pierce: pc, blast: (W && W.blast) || 0, crit: !!crit });
        if (this.lastShotEv[who] !== this.time.now) {   // once a shot (a scatter blast is several pellets)
          this.lastShotEv[who] = this.time.now;
          let already = false;
          if (who === me && this.predShots.length) {
            const cut = this.time.now - 500;
            while (this.predShots.length && this.predShots[0] < cut) this.predShots.shift();
            if (this.predShots.length) { this.predShots.shift(); already = true; }
          }
          if (!already) this.lastShot[who] = this.time.now;
          if (seal && near(x, y)) sfx('seal', 0.5);
          if (seal && !near(x, y) && Math.hypot(x - this.camX, y - this.camY) < 1000) (this.heard ||= []).push({ x, y, t: this.time.now, seal: true });
          if (sh && !already && near(x, y)) {
            let pitch = 1;
            // low-ammo pitch ramp (Destiny/ARC cue): hear the last 25% of your magazine running dry
            if (who === me && W && W.mag >= 4) {
              const lowN = Math.max(1, Math.ceil(W.mag * 0.25));
              if (sh.ammo <= lowN) pitch = 1.08 + 0.22 * (1 - Math.max(0, sh.ammo - 1) / lowN);
            }
            sfx(SFX[sh.weapon] ? sh.weapon : SND[sh.weapon] || 'pistol', who === me ? 1 : 0.4, pitch);
          }
          // what you can hear you can see: a shot out of view flashes at the screen edge, toward it (the bots hear them too)
          if (sh && who !== me && (near(x, y) || (meState()?.gadget && S.does(meState().gadget) === 'ear' && Math.hypot(x - this.camX, y - this.camY) < 1400))) (this.heard ||= []).push({ x, y, t: this.time.now });   // a hull mic hears twice as far
          // your own shot jolts your view back, harder for heavier guns (only your screen: nobody else's view moves)
          if (who === me && sh && !already) this.kick(-Math.cos(a), -Math.sin(a), SHAKE[sh.weapon] || 1, 110);
          // a spent shell flips out of the side of the gun and stays where it lands (Visitor guns fire beams: no shells)
          if (W && W.make !== 'visitor' && !already && near(x, y)) {
            const side = Math.random() < 0.5 ? -1 : 1, v = 40 + Math.random() * 40;
            this.casings.push({ x, y, vx: -Math.sin(a) * side * v - Math.cos(a) * 15, vy: Math.cos(a) * side * v - Math.sin(a) * 15, z: 6, vz: 50 + Math.random() * 30, t: 0 });
          }
        }
      } else if (k === 'h') {   // a hit: [h, x, y, shooter, victim, damage, flags] (flags: 1 crit, 2 broke armor, 4 on health, 8 downed it)
        const [, , , by, vic, dmg = 0, fl = 0] = e, crit = fl & S.HIT.CRIT, crack = fl & S.HIT.BREAK, armorHit = !(fl & S.HIT.HEALTH), mine = by === me;
        if (armorHit && !crack) this.fx.ar.explode(6, x / U, y / U - 4);
        else this.fx.h.explode(crit ? 10 : 6, x / U, y / U - 4);
        if (crit) this.fx.cr.explode(7, x / U, y / U - 4);
        const i = this.shots.findIndex(s => Math.hypot(s.x - x, s.y - y) < 40);
        if (i >= 0) { if (this.shots[i].pierce > 0) this.shots[i].pierce--; else this.shots.splice(i, 1); }   // piercing shots fly on
        this.flashT[vic] = this.time.now;   // the rig hit flashes white
        this.splat(x, y, 2 + ((Math.random() * 2) | 0), 10);   // oil spatters the ground
        // damage numbers, Destiny's way: the shooter's own (or, watching, the feed's): white on armor, red once it's
        // gone, yellow and bigger for a crit. They tell you you're winning before the kill lands
        if (dmg && (mine || (meState()?.s !== 'in' && by === watchId))) {
          const st = this.nums.filter(n => n.vic === vic && this.time.now - n.t0 < 350).length % 4;   // a burst fans up and out to the right of the rig, clear of its name (in art px)
          this.nums.push({ x: x + U * (12 + st * 3 + Math.random() * 3), y: y - U * (4 + st * 6), v: dmg, vic, t0: this.time.now, crit, red: fl & S.HIT.HEALTH, big: crit });
          if (this.nums.length > 40) this.nums.splice(0, this.nums.length - 40);
        }
        if (mine) {
          this.marks.push({ x, y, t: this.time.now, hf: fl });
          if (this.marks.length > 8) this.marks.shift();
          sfx(crit ? 'crit' : armorHit ? 'hitAr' : 'hit');
          if (fl & S.HIT.KILL) sfx('kill', 0.85);
        }
        if (crack) {   // the armor broke: a burst of shards, a shatter, and the numbers go red from here on
          this.fx.c.explode(16, x / U, y / U - 6); this.shockwave(x, y, 0x7ab8ff, 22);
          if (mine || vic === me || near(x, y)) sfx('crack', mine || vic === me ? 1 : 0.5);
          if (mine) this.kick(Math.random() - 0.5, Math.random() - 0.5, 2, 130);
          if (vic === me) { this.crackT = this.time.now; this.floater('ARMOR BROKEN', '#ff5a3a'); }
        }
        if (vic === me) {   // you were hit: a red flash at the edges and a small recoil away from the shooter (no random shake: on a phone it jitters)
          sfx('hurt'); this.hurtT = this.time.now;
          this.kickFrom(by, 2, 160, false);
        }
        if ((fl & 8) && (mine || (meState()?.s !== 'in' && by === watchId))) {   // a kill: the world stops a beat (longer on a crit) and thunks
          this.stopT = this.time.now + (crit ? 75 : 50); sfx('kill');
        }
      } else if (k === 'B') {   // a frag shell or seed pod going off: [B, x, y, radius, shooter]
        const i = this.shots.findIndex(s => s.blast > 0 && Math.hypot(s.x - x, s.y - y) < 60); if (i >= 0) this.shots.splice(i, 1);
        this.fx.x.explode(18, x / U, y / U - 4); this.fx.h.explode(10, x / U, y / U - 4); this.shockwave(x, y); this.splat(x, y, 8, e[3] * 0.6);
        if (near(x, y)) { sfx('wreck', 0.7); const m = meState(); if (m && m.s === 'in' && Math.hypot(m.x - x, m.y - y) < 400) this.kick(m.x - x, m.y - y, 3, 220); }
      } else if (k === 'w') this.fx.w.explode(2, x / U, y / U - 4);
      else if (k === 'D') {   // a dash: [D, x, y, who]
        const who = e[3], p = room.state.players.get(String(who));
        if (who === me && this.time.now - this.localDashT < 400) continue;   // already played locally on predicted step
        this.fx.dash.explode(8, x / U, y / U - 2);
        if (near(x, y)) sfx(p && p.side === 'visitor' ? 'vdash' : 'dash', who === me ? 0.7 : 0.35);
        if (who === me) this.kick(-dashDx, -dashDy, 1.5, 110);
      }
      else if (k === 'X') {   // a Seal sentry (or Warden, e[5]) downed: [X, x, y, by, sentry, wardenName?]
        const boss = !!e[5];
        this.fx.x.explode(boss ? 28 : 16, x / U, y / U - 4); this.splat(x, y, boss ? 12 : 6, boss ? 24 : 16); this.decals.push({ x, y, k: 'w' });
        if (near(x, y)) { sfx('wreck', boss ? 0.9 : 0.6); this.shockwave(x, y); }
        if (e[3] === me) this.floater(boss ? `${e[5]} DOWN` : 'SENTRY DOWN', boss ? '#ffbf3f' : '#e8b830');
      }
      else if (k === 'k' && e[1] === me) {   // going down, the safe pocket kept one slot: [k, who, salvage, relics, mats]
        const km = e[4] || [], pk = bank(e[2], e[3] || [], km, (meState() || {}).side || side, true);
        const kept = e[2] ? `SAFE POCKET KEPT ${e[2]} SALVAGE` : km.length ? `SAFE POCKET KEPT ${(S.MATERIALS[km[0]] || {}).name || km[0]}` : `SAFE POCKET KEPT ${(e[3] || [])[0]}`;
        this.pocket = [kept, ...pk.notes.map(n => n[0])].join(' · ');
      }
      else if (k === 'x') {   // a death: [x, x, y, killer, victim]
        this.fx.x.explode(22, x / U, y / U - 4);
        this.splat(x, y, 10, 22); this.decals.push({ x, y, k: 'w' });   // a pool of oil and the wreck stay till the match ends
        if (e[3] === me) this.kick(Math.random() - 0.5, Math.random() - 0.5, 3, 200);   // you got it: a thump
        if (near(x, y)) { sfx('wreck', 0.8); this.shockwave(x, y); }
        if (e[3] === me) { this.floater('RIG DOWN', '#ff5a3a'); stash += S.KILL_BOUNTY; markStashDirty(); }   // the bounty is yours at once
        if (e[4] === me) this.kickFrom(e[3], 4, 320);
      } else if (k === 'J' && e[1] === me) {   // your bounty: [J, who, pay, its name, half | rest | paid, tier]: half when it's done, the rest when you get out
        const flew = (meState() || {}).side || side, pay = Math.round(e[2] * S.standingRank(standing[flew]).pay);
        jobDone = e[4] === 'half' ? 'half' : true; stash += pay;
        const rep = e[4] !== 'rest' ? addStanding(flew, S.STANDING_REP.bounty[e[5] ?? 0] || 15) : null;
        markStashDirty();
        this.floater(e[4] === 'half' ? `BOUNTY DONE +${pay}: GET OUT FOR MORE` : e[4] === 'rest' ? `BOUNTY PAID IN FULL: +${pay}` : `BOUNTY DONE: ${e[3]} +${pay}`, '#ffd27a'); sfx('pickup');
        if (rep && rep.rankedUp) this.floater(`STANDING UP: ${rep.buyer.name} R${rep.rank.level} ${rep.rank.name}`, '#ffbf3f');
      } else if (k === 'p' && e[1] === me) { this.floater(e[2], e[3]); sfx('pickup'); }
      else if (k === 'l' && e[1] === me) {
        if (shownReactive) { noteSeen(shownReactive); shownReactive = ''; }
        jobDone = false; launchedJob = S.bountyById(e[4]) || null; if (launchedJob) this.floater(`BOUNTY: ${launchedJob.desc}`, '#ffd27a');
        if (e[3]) {
          const used = new Set(SLOTS.map(sl => loadout[sl]).filter(Boolean));
          locker = locker.filter(it => !used.has(it.uid));
          loadout = { weapon: '', armor: '', gadget: '' };
          useStash = false;
        } else {
          stash = Math.max(0, stash - S.buildCost(e[2], standing[side]));
        }
        for (const mId of e[5] || []) stash = Math.max(0, stash - (S.MODS[mId]?.cost || 0));
        keptGunMods = []; carry = null; benchEl.style.display = 'none'; workshopEl.style.display = 'none';
        saveStash(); syncRigToRoom(); pickBuild(build);
      }   // launched: pay for the build (discounted by buyer standing; free when carrying gear in) and any bench-fitted mods
      else if (k === 'L' && e[1] === me) { lastLife = e[2] || null; saveReactive(); }   // life ended: keep its summary so the next launch's operator log reacts to it
      else if (k === 'e' && e[1] === me) {   // you got out: [e, who, salvage, relics by name, extracted kit & mods, named materials, extracted tiers, banked cores]
        const extKit = keepable(e[4]), extMats = e[5] || [], extTiers = e[6] || {}, extCores = +e[7] || 0;
        const storedNames = [], newBps = [];
        keptGunMods = extKit && extKit.mods ? [...extKit.mods] : [];
        modPick = [...keptGunMods];
        if (extKit) {
          loadout = { weapon: '', armor: '', gadget: '' };
          for (const sl of SLOTS) {
            const id = extKit[sl]; if (!id) continue;
            const tier = S.clampTier(extTiers[sl]);
            if (!hasBlueprint(id)) { blueprints.add(id); newBps.push(GEAR[id].name); }
            if (locker.length < S.STASH_MAX) {
              const item = { uid: mkUid(), id, tier };
              locker.push(item); loadout[sl] = item.uid;
              storedNames.push(GEAR[id].name + tierShort(tier));
            } else {
              const rec = S.dismantleOf(id, tier);
              stash += rec.salvage; cores += rec.cores;
              this.floater(`LOCKER FULL · DISMANTLED +${rec.salvage}S${rec.cores ? ` +${rec.cores}C` : ''}`, '#ff9f1c');
            }
          }
          useStash = SLOTS.some(sl => !!loadout[sl]);
        }
        saveStash(); syncRigToRoom();
        if (storedNames.length) this.floater(`STASHED: ${storedNames.join(' · ')}`, '#8ce36a');
        for (const bp of newBps) this.floater(`BLUEPRINT LEARNED: ${bp}`, '#7fe0ff');
        payout = bank(e[2], e[3] || [], extMats, (meState() || {}).side || side, false, extCores);
        for (const [t, c] of payout.notes) this.floater(t, c);
        this.cut(0.6, 'EXTRACTED', 0.6); sfx('pickup');
      }
    }
  }
  // a burst of static across the feed: hits, death, and switching between drones' feeds
  // the camera recoils up to px art pixels in direction (dx, dy) and eases back over ms; a new kick only
  // replaces a weaker or older one, so steady fire doesn't keep the view moving
  kick(dx, dy, px, ms) {
    const now = this.time.now, d = Math.hypot(dx, dy) || 1;
    if (fade(now, this.kickT, this.kickLen) * Math.hypot(this.kickX, this.kickY) > px * 0.5) return;
    this.kickT = now; this.kickLen = ms; this.kickX = (dx / d) * px; this.kickY = (dy / d) * px;
  }
  // a kick away from the drone that shot you; if it's gone from view, straight down, or none (orDown false)
  kickFrom(shooter, px, ms, orDown = true) {
    const sh = room.state.players.get(String(shooter)) || room.state.sentries.get(String(shooter)), m = meState();
    if (sh && m) this.kick(m.x - sh.x, m.y - sh.y, px, ms); else if (orDown) this.kick(0, 1, px, ms);
  }
  cut(len, label = '', pow = 1) { this.cutT = this.time.now; this.cutLen = len * 1000; this.cutLabel = label; this.cutPow = pow; }
  // a blast ring out from a wreck or armor break at world (x, y), drawn with the tracers (no camera filter: on iPhone those
  // could leave the view zoomed in and stuck)
  shockwave(x, y, col = null, maxR = 36) { this.rings.push({ x, y, t0: this.time.now, col, maxR }); }
  // n drops of oil around (x, y), spread up to r world units; they stay on the ground (the oldest go past a few hundred)
  splat(x, y, n, r) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; this.decals.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, k: 'o', s: 1 + (Math.random() < 0.3) }); }
    if (this.decals.length > 600) this.decals.splice(0, this.decals.length - 600);
  }
  // floating text over you that rises and fades: a Phaser tween
  floater(s, col) {
    const U = this.U, x = Math.round(this.camX / U), y = Math.round(this.camY / U) - 30;
    const t = this.add.bitmapText(x, y, 'px', clean(s)).setOrigin(0.5, 0).setTint(hex(col)).setDropShadow(1, 1, 0x000000, 1).setDepth(1e6 + 2);
    this.world.add(t);
    this.tweens.add({ targets: t, y: '-=22', alpha: 0, duration: 1300, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  // the floor and the barrier around the map, rebuilt when the map or zoom changes
  buildMap(size, U) {
    const key = size + '@' + U;
    if (key === this.mapKey) return; this.mapKey = key;
    const half = size / 2, P = v => Math.round(v / U), M0 = P(-half), M1 = P(half), LW = Math.ceil(screenW() / PX) + 8, LH = Math.ceil(screenH() / PX) + 8;
    this.ground.setPosition(M0 - LW, M0 - LH).setSize(M1 - M0 + 2 * LW, M1 - M0 + 2 * LH);
    this.ground.tilePositionX = M0 - LW; this.ground.tilePositionY = M0 - LH;
    const e = this.edge.clear();
    e.fillStyle(0x0c0804, 0.62);   // the wasteland beyond is darker
    e.fillRect(M0 - LW, M0 - LH, M1 - M0 + 2 * LW, LH); e.fillRect(M0 - LW, M1, M1 - M0 + 2 * LW, LH);
    e.fillRect(M0 - LW, M0, LW, M1 - M0); e.fillRect(M1, M0, LW, M1 - M0);
    e.fillStyle(0x2a1e12, 1);
    e.fillRect(M0 - 3, M0 - 3, M1 - M0 + 6, 3); e.fillRect(M0 - 3, M1, M1 - M0 + 6, 3); e.fillRect(M0 - 3, M0, 3, M1 - M0); e.fillRect(M1, M0, 3, M1 - M0);
  }
  buildWalls(U) {
    if (this.wallU === U && this.wallImgs.length === walls.length) return;
    for (const o of this.wallImgs) o.destroy();
    if (this.atlas.fill > 0.6) {   // last cities' walls fill the pages: start them again (the pooled sprites pick theirs up again as they're drawn)
      for (const o of this.pools.wimg) o.setTexture('__DEFAULT').setVisible(false);
      this.atlas.reset();
    }
    this.wallN = (this.wallN || 0) + 1;   // (each build's walls are packed afresh: their colours follow the city's districts)
    this.wallImgs = walls.map((wl, i) => {
      const c = wallCanvas(wl, U), f = this.atlas.get(`wall${this.wallN}:${i}`, c, true);
      const o = this.add.image(Math.round(wl.x / U), Math.round(wl.y / U) - c.F, f.tex, f.frame).setOrigin(0, 0).setDepth((wl.y + wl.h) / U);
      this.world.add(o); return o;
    });
    this.atlas.flush();
    this.wallU = U;
    this.buildDecor(U);
    this.buildMini();
  }
  // the minimap: the city's walls on a small image, painted once a city (what's on it moving is drawn each frame in draw)
  buildMini() {
    const size = room ? room.state.size : 3000, half = size / 2, M = MINI, cv = document.createElement('canvas'); cv.width = cv.height = M;
    const g = cv.getContext('2d'), m = v => (v + half) / size * M;
    g.fillStyle = '#0b0a08'; g.fillRect(0, 0, M, M);
    const WASH = { downtown: '#1e2024', ruins: '#2a1f18', yard: '#22231e', plaza: '#2c2618' };   // each district a shade
    for (let y = 0; y < M; y += 3) for (let x = 0; x < M; x += 3) { const c = WASH[districtOf((x + 1.5) / M * size - half, (y + 1.5) / M * size - half)]; if (c) { g.fillStyle = c; g.fillRect(x, y, 3, 3); } }
    g.fillStyle = '#4e463c';   // dim: the markers on top are what matter
    for (const w of walls) { const x = Math.floor(m(w.x)), y = Math.floor(m(w.y)); g.fillRect(x, y, Math.max(1, Math.ceil(m(w.x + w.w)) - x), Math.max(1, Math.ceil(m(w.y + w.h)) - y)); }
    g.fillStyle = '#6a3a14'; g.fillRect(0, 0, M, 1); g.fillRect(0, M - 1, M, 1); g.fillRect(0, 0, 1, M); g.fillRect(M - 1, 0, 1, M);
    if (this.mini) { const k = this.mini.texture.key; this.mini.destroy(); this.textures.remove(k); }
    const key = `mini${++this.miniN || (this.miniN = 1)}`; this.textures.addCanvas(key, cv);
    this.mini = this.add.image(0, 0, key).setOrigin(0, 0).setDepth(0.5).setVisible(false); this.hud.add(this.mini);
  }
  // what the war left and what grew back: grass, pale flowers, and the wrecks of human and Visitor drones.
  // Seeded from the city's walls, so every phone draws the same ruins.
  buildDecor(U) {
    const size = room ? room.state.size : 3000, half = size / 2;
    const r = rng(walls.reduce((h, w) => (h * 31 + w.x * 7 + w.y) | 0, 17)), P = v => Math.round(v / U);
    // painted on a canvas once, then shown as one image: thousands of little rectangles redrawn every frame cost a phone
    const M0 = P(-half) - 4, side = P(half) - M0 + 8, cv = document.createElement('canvas'); cv.width = cv.height = side;
    const cx = cv.getContext('2d'), g = {
      fillStyle(c, a = 1) { cx.fillStyle = `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`; },
      fillRect(x, y, w, h) { cx.fillRect(x - M0, y - M0, w, h); },
    };
    const open = (x, y, m) => !walls.some(w => x > w.x - m && x < w.x + w.w + m && y > w.y - m && y < w.y + w.h + m);
    const dots = (rows, pal, X, Y) => rows.forEach((row, j) => [...row].forEach((ch, i) => { if (pal[ch] !== undefined) { g.fillStyle(pal[ch], 1); g.fillRect(X + i, Y + j, 1, 1); } }));
    // each district's ground, under everything else: a wash of its colour (the edges frayed), then what it's paved with
    //   downtown: patched asphalt, manholes, faded lane paint     ruins: brick dust and rubble
    //   yard: concrete slabs, oil stains, tyre tracks              plaza: flagstones, weeds in the cracks
    // and everywhere: shell craters and rain puddles. Flat things only: nothing here looks like cover that isn't.
    const near = (x, y) => districtOf(x + (r() - 0.5) * 160, y + (r() - 0.5) * 160);
    const WASH = { downtown: [0x262a30, 0.22], ruins: [0x6a4a36, 0.16], yard: [0x4a4c42, 0.2], plaza: [0x7a6a4c, 0.16] };
    const C = Math.max(4, Math.round(36 / U));   // art pixels a wash cell
    for (let y = P(-half); y < P(half); y += C) for (let x = P(-half); x < P(half); x += C) {
      const k = near(x * U, y * U), w = WASH[k]; if (w) { g.fillStyle(w[0], w[1]); g.fillRect(x, y, C, C); }
    }
    const spots = n => Array.from({ length: Math.round(n) }, () => ({ x: (r() - 0.5) * size * 0.96, y: (r() - 0.5) * size * 0.96 }));
    for (const s of spots(size * size / 40000)) {
      const k = districtOf(s.x, s.y), X = P(s.x), Y = P(s.y);
      if (k === 'downtown') {
        if (r() < 0.5) { const w = 4 + Math.floor(r() * 10), h = 3 + Math.floor(r() * 6); g.fillStyle(0x24221f, 0.8); g.fillRect(X, Y, w, h); g.fillStyle(0x18161a, 0.9); for (let i = 0; i < w; i += 2) g.fillRect(X + i, Y + ((i * 7) % h), 1, 1); }   // a patch, cracking
        else if (r() < 0.4) { g.fillStyle(0x1a1816, 1); g.fillRect(X - 2, Y - 1, 5, 3); g.fillRect(X - 1, Y - 2, 3, 5); g.fillStyle(0x3a3631, 1); g.fillRect(X - 1, Y - 1, 3, 3); g.fillStyle(0x24211e, 1); g.fillRect(X - 1, Y, 3, 1); }   // a manhole
        else { g.fillStyle(0x8a7a52, 0.55); for (let i = 0; i < 3; i++) g.fillRect(X + i * 8, Y, 5, 1); }   // lane paint
      } else if (k === 'ruins') {
        g.fillStyle(0x5e5248, 0.5); g.fillRect(X - 3, Y - 2, 7, 5);   // dust
        for (let i = 0; i < 9; i++) { g.fillStyle([0x7d5c46, 0x5e4433, 0x9a7a5e, 0x77716a][Math.floor(r() * 4)], 1); g.fillRect(X + Math.round((r() - 0.5) * 9), Y + Math.round((r() - 0.5) * 6), 1 + (r() < 0.3), 1); }   // brick bits
      } else if (k === 'yard') {
        if (r() < 0.55) { const S2 = 10; g.fillStyle(0x56524a, 0.5); g.fillRect(X, Y, S2 * 2, S2 * 2); g.fillStyle(0x2a2724, 0.4); g.fillRect(X, Y + S2, S2 * 2, 1); g.fillRect(X + S2, Y, 1, S2 * 2); g.fillRect(X, Y, S2 * 2, 1); g.fillRect(X, Y, 1, S2 * 2); }   // concrete slabs
        else if (r() < 0.5) { g.fillStyle(0x110e0c, 0.7); g.fillRect(X - 2, Y - 1, 5, 3); g.fillRect(X - 1, Y - 2, 3, 5); g.fillStyle(0x2a3a4a, 0.5); g.fillRect(X, Y - 1, 1, 1); }   // an oil stain
        else { g.fillStyle(0x24201c, 0.6); for (let i = 0; i < 16; i += 2) { g.fillRect(X + i, Y, 1, 1); g.fillRect(X + i, Y + 4, 1, 1); } }   // tyre tracks
      } else if (k === 'plaza') {
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (r() < 0.8) { g.fillStyle(r() < 0.5 ? 0x5e5446 : 0x544a3e, 0.85); g.fillRect(X + i * 5, Y + j * 4, 4, 3); }   // flagstones
        g.fillStyle(0x5a6e34, 1); for (let i = 0; i < 4; i++) g.fillRect(X + 4 + Math.floor(r() * 3) * 5, Y + 3 + Math.floor(r() * 2) * 4, 1, 1);   // weeds in the cracks
      }
    }
    for (const s of spots(size * size / 450000)) {   // shell craters: scorched, a lip of thrown earth
      const X = P(s.x), Y = P(s.y), R2 = 3 + Math.floor(r() * 3);
      g.fillStyle(0x5a4a38, 0.6); g.fillRect(X - R2 - 1, Y - R2 + 1, R2 * 2 + 3, R2 * 2 - 1); g.fillRect(X - R2 + 1, Y - R2 - 1, R2 * 2 - 1, R2 * 2 + 3);
      g.fillStyle(0x1e1a16, 0.9); g.fillRect(X - R2, Y - R2 + 1, R2 * 2 + 1, R2 * 2 - 1); g.fillRect(X - R2 + 1, Y - R2, R2 * 2 - 1, R2 * 2 + 1);
      g.fillStyle(0x2c2620, 1); g.fillRect(X - R2 + 2, Y - R2 + 2, R2 * 2 - 3, R2 * 2 - 3);
    }
    for (const s of spots(size * size / 300000)) {   // rain puddles, the sky in them
      if (!open(s.x, s.y, 8)) continue;
      const X = P(s.x), Y = P(s.y), w = 4 + Math.floor(r() * 6);
      g.fillStyle(0x24303a, 0.9); g.fillRect(X, Y, w, 2); g.fillRect(X + 1, Y - 1, w - 2, 4);
      g.fillStyle(0x6a8aa0, 0.8); g.fillRect(X + 1, Y, 2, 1); if (w > 6) g.fillRect(X + w - 3, Y + 1, 1, 1);
    }
    for (let i = 0; i < (size * size) / 9000; i++) {   // tufts of grass, some by the walls where it's sheltered
      const x = (r() - 0.5) * size, y = (r() - 0.5) * size; if (!open(x, y, 4)) continue;
      if (districtOf(x, y) === 'downtown' && r() < 0.55) continue;   // paved: less grows downtown
      g.fillStyle(r() < 0.5 ? 0x5a6e34 : 0x6e8040, 1); const X = P(x), Y = P(y);
      g.fillRect(X, Y, 1, 2); g.fillRect(X + 1, Y - 1, 1, 3); if (r() < 0.5) g.fillRect(X + 2, Y, 1, 2);
    }
    for (let i = 0; i < (size * size) / 60000; i++) {   // small clusters of pale flowers
      const x = (r() - 0.5) * size, y = (r() - 0.5) * size; if (!open(x, y, 10)) continue;
      const col = [0xe8e0f0, 0xb8c8ff, 0xf0d8a0][Math.floor(r() * 3)];
      for (let k = 0; k < 4; k++) { const X = P(x) + Math.round((r() - 0.5) * 6), Y = P(y) + Math.round((r() - 0.5) * 4); g.fillStyle(0x4e6a30, 1); g.fillRect(X, Y + 1, 1, 1); g.fillStyle(col, 1); g.fillRect(X, Y, 1, 1); }
    }
    const HUSK = ['..kkk.......', '.kaaakkk....', 'kaeAakaak.kk', '.kaaakAAkkak', '..kkk.kkk.kk'];   // a fallen walker, on its side
    const SHELL = ['..kkkkk..', '.kAaaaAk.', 'kAaedeaAk', '.kAaaaAk.', 'k.kk.kk.k'];   // a Visitor shell, eye gone dark
    for (let i = 0; i < Math.round(size / 300); i++) {
      const x = (r() - 0.6) * size * 0.9, y = (r() - 0.5) * size * 0.9; if (!open(x, y, 24) || Math.abs(x) > half - 40 || Math.abs(y) > half - 40) continue;
      const X = P(x), Y = P(y), vis = r() < 0.5;
      g.fillStyle(0x000000, 0.25); g.fillRect(X - 1, Y + 4, vis ? 11 : 14, 2);
      dots(vis ? SHELL : HUSK, vis ? { k: 0x161c1e, a: 0x34444a, A: 0x24303a, e: 0x3a5a5e, d: 0x0b0f10 } : { k: 0x1a1816, a: 0x7c7a76, A: 0x5a5854, e: 0x4a3028 }, X, Y);
      g.fillStyle(0x5a6e34, 1); g.fillRect(X + 2, Y + 4, 2, 1); g.fillRect(X + 6, Y + 3, 1, 2);   // grass grows through it
    }
    if (this.decor) { const k = this.decor.texture.key; this.decor.destroy(); this.textures.remove(k); }
    const key = `decor${++this.decorN || (this.decorN = 1)}`; this.textures.addCanvas(key, cv);
    this.decor = this.add.image(M0, M0, key).setOrigin(0, 0).setDepth(-8e6); this.world.add(this.decor);
  }

  update(now, delta) {
    if (now < this.stopT) {   // hitstop: a kill freezes the picture a beat (the thumbs still go to the room)
      if (room && predict) { this.updateLock(); sendSteps(this); }
      this.tweens.timeScale = 0; for (const e of Object.values(this.fx)) e.timeScale = 0;
      return;
    }
    if (!this.tweens.timeScale) { this.tweens.timeScale = 1; for (const e of Object.values(this.fx)) e.timeScale = 1; }
    const dt = Math.min(0.05, delta / 1000);
    this.ni = this.nw = this.nh = this.ng = 0;
    this.low.clear(); this.top.clear(); this.screen.clear(); this.ui.clear();
    if (room && predict) { this.updateLock(); sendSteps(this); }
    if (room && room.state && room.state.pads && me) this.draw(now, dt);
    this.perf(delta);
    const { wimg, wtxt, htxt, wgfx } = this.pools;
    for (let i = this.ni; i < wimg.length; i++) if (wimg[i].visible) wimg[i].setVisible(false);
    for (let i = this.nw; i < wtxt.length; i++) if (wtxt[i].visible) wtxt[i].setVisible(false);
    for (let i = this.nh; i < htxt.length; i++) if (htxt[i].visible) htxt[i].setVisible(false);
    for (let i = this.ng; i < wgfx.length; i++) if (wgfx[i].visible) wgfx[i].setVisible(false);
  }

  // how the phone ran over one life in the field: frame rate (median and the slowest 5%), long frames, ping.
  // Sent when the life ends, for the server's log (tools/logs.js); window.brakinglight.perf has the running numbers.
  perf(delta) {
    const self = room && room.state && room.state.players && room.state.players.get(String(me)), inField = !!self && self.s === 'in';
    const P = this.pf ||= { frames: [], pings: [], at: 0 };
    if (inField) {
      P.frames.length < 20000 && P.frames.push(delta);
      if (this.time.now - P.at > 5000) { P.at = this.time.now; room.ping(ms => P.pings.length < 500 && P.pings.push(ms)); }
      return;
    }
    if (!P.frames.length) return;
    const f = [...P.frames].sort((a, b) => a - b), q = (a, k) => a[Math.min(a.length - 1, Math.floor(k * a.length))] || 0;
    const pg = [...P.pings].sort((a, b) => a - b), secs = f.reduce((a, v) => a + v, 0) / 1000;
    const d = { fps: +(1000 / Math.max(1, q(f, 0.5))).toFixed(1), low: +(1000 / Math.max(1, q(f, 0.95))).toFixed(1), long: +(f.filter(v => v > 50).length / f.length).toFixed(3),
      ping: Math.round(q(pg, 0.5)), w: innerWidth | 0, h: innerHeight | 0, secs: +secs.toFixed(1) };
    window.brakinglight && (window.brakinglight.perf = d);
    if (secs > 5) room.send('perf', d);
    P.frames = []; P.pings = [];
  }

  draw(now, dt) {
    const st = room.state, w = screenW(), h = screenH(), U = this.U, P = v => Math.round(v / U);
    const LW = Math.ceil(w / PX), LH = Math.ceil(h / PX);
    const players = [...st.players.values()], self = st.players.get(String(me)) || { x: 0, y: 0, s: 'spec', hp: 100 };
    const kitOf = p => [p.weapon, p.armor, p.gadget];
    const half = st.size / 2;
    this.buildMap(st.size, U); this.buildWalls(U);

    for (const p of players) {   // where each drone shows: predicted (you) or smoothed (everyone else)
      const s = this.seen[p.id] || (this.seen[p.id] = { rx: p.x, ry: p.y, moving: 0, walk: 0, vx: 0, vy: 1 }), r = shown(p);
      const mx = r.x - s.rx, my = r.y - s.ry, md = Math.hypot(mx, my);
      if (md > 0.3 && md < 60) { s.moving = now; s.walk += md; s.vx = s.vx * 0.7 + mx * 0.3; s.vy = s.vy * 0.7 + my * 0.3; }   // which way it's heading, smoothed
      s.rx = r.x; s.ry = r.y;
      if (p.id === me && st.phase === 'over' && p.place === 1 && wonMatch < 0) { wonMatch = 1; wins++; try { localStorage.rwins = wins; } catch {} }
    }
    if (st.phase === 'live') wonMatch = -1;
    const pos = p => this.seen[p.id] || p;
    // the camera follows you, or once you're out, whoever got you
    if (self.s === 'in' || !this.camSet) {   // on you, leaning ahead the way you aim (never past what the room sends: see VIEW in server.js)
      const s = pos(self), L = Math.min(140, Math.min(w, h) * 0.16 * U / PX), on = self.s === 'in' && aimA !== null;
      const k = Math.min(1, dt * 6);
      this.leadX += ((on ? Math.cos(aimA) * L : 0) - this.leadX) * k; this.leadY += ((on ? Math.sin(aimA) * L : 0) - this.leadY) * k;
      this.camX = s.rx + this.leadX; this.camY = s.ry + this.leadY; this.camSet = true;
    }
    else {
      const live = players.filter(p => p.s === 'in');
      const f = live.find(p => self.killerId && p.id === self.killerId) || live.find(p => p.id === watchId) || live.find(p => !p.bot) || live[0];
      if (f && f.id !== watchId) {   // cut to another drone's feed
        if (watchId && this.time.now - this.cutT > this.cutLen) this.cut(0.35, 'SWITCHING FEED', 0.8);
        watchId = f.id; this.camX = pos(f).rx; this.camY = pos(f).ry;
      }
      if (f) { this.camX += (pos(f).rx - this.camX) * Math.min(1, dt * 8); this.camY += (pos(f).ry - this.camY) * Math.min(1, dt * 8); }
    }
    if (this.prevS === 'in' && self.s !== 'in') { this.leftT = now; flushStash(); }   // downed or extracted: the big message shows a moment, then gets out of the way
    if (this.prevS === 'in' && self.s === 'dead') { this.cut(0.9, '', 1); sfx('lost'); }
    if (this.prevS && this.prevS !== 'in' && self.s === 'in') { this.cut(0.45, 'FEED ONLINE', 0.8); watchId = 0; mag.of = ''; dashN = 0; dashCd = 0; dashQueued = false; payout = null; this.pocket = ''; this.wasRl = false; this.rlWep = self.weapon; }
    this.prevS = self.s;
    if (self.s === 'in') {   // crisp mechanical click when a reload finishes
      if (this.wasRl && !self.rl && this.rlWep === self.weapon) sfx('reloadDone', 0.7);
      this.wasRl = self.rl > 0; this.rlWep = self.weapon;
    } else this.wasRl = false;
    const kk = fade(now, this.kickT, this.kickLen) ** 2;   // the recoil, easing out
    this.cameras.main.centerOn(Math.round(this.camX / U + this.kickX * kk), Math.round(this.camY / U + this.kickY * kk));
    { const s = pos(self); selfAt.x = w / 2 + (s.rx - this.camX) / U * PX; selfAt.y = h / 2 + (s.ry - this.camY) / U * PX; }
    const blink = Math.floor(now / 250) % 2 === 0;
    const lo = this.low, top = this.top;

    // what fights leave on the ground: oil, wrecks, spent shells (only what's near the screen is drawn)
    const vx0 = this.camX - (w / 2 + 40) * U / PX, vx1 = this.camX + (w / 2 + 40) * U / PX, vy0 = this.camY - (h / 2 + 40) * U / PX, vy1 = this.camY + (h / 2 + 40) * U / PX;
    for (const d of this.decals) {
      if (d.x < vx0 || d.x > vx1 || d.y < vy0 || d.y > vy1) continue;
      const X = P(d.x), Y = P(d.y);
      if (d.k === 'o') { lo.fillStyle(0x0e0b08, 0.8); lo.fillRect(X, Y, d.s, d.s); }
      else if (d.k === 'c') { lo.fillStyle(0xc8a040, 1); lo.fillRect(X, Y, 1, 1); }
      else { lo.fillStyle(0x1a1714, 1); lo.fillRect(X - 4, Y - 1, 9, 4); lo.fillStyle(0x4a4440, 1); lo.fillRect(X - 3, Y - 2, 3, 2); lo.fillRect(X + 1, Y, 3, 2); lo.fillStyle(0x7a2a1a, 1); lo.fillRect(X, Y - 1, 1, 1); }
    }
    compact(this.casings, c => {   // in the air: a little arc, then it lands and stays
      c.t += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vz -= 320 * dt; c.z += c.vz * dt;
      if (c.z > 0) { top.fillStyle(0xe8c060, 1); top.fillRect(P(c.x), P(c.y) - Math.round(c.z / U) - 3, 1, 1); return true; }
      if (this.decals.length < 600) this.decals.push({ x: c.x, y: c.y, k: 'c' }); return false;   // (shells stop piling up past the cap; oil and wrecks still trim the oldest)
    });

    // loot on the ground
    let near = null, nd = 130;   // only the nearest piece of gear or mod shows its name (items in reach are named on the loot card instead)
    const sp = pos(self);
    st.items.forEach((it, id) => { const d = Math.hypot(it.x - sp.rx, it.y - sp.ry); if ((it.k === 'g' || it.k === 'd') && d > REACH && d < nd) { nd = d; near = id; } });
    st.items.forEach((it, id) => {
      const X = P(it.x), Y = P(it.y) + Math.round(Math.sin(now / 250 + it.x) * 0.8);
      lo.fillStyle(0, 0.45); lo.fillRect(X - 3, P(it.y) + 1, 7, 1);
      const c = ITEMS[it.k](it.v); this.img(c.key, c, X, Y, -4e6);
      if (it.k === 'g') {
        const ti = it.t || 1;
        if (ti > 1) { lo.fillStyle(ti === 3 ? 0xffd23f : 0x4da6ff, 0.75); lo.fillRect(X - 4, P(it.y) + 2, 9, 1); }
        if ((now + it.x * 7) % (ti === 3 ? 600 : 1400) < 140) { top.fillStyle(ti === 3 ? 0xffd23f : ti === 2 ? 0x7fc8ff : 0xffffff, 1); top.fillRect(X + 2, Y - 6, 1, 1); }   // a glint draws the eye
        if (near === id && GEAR[it.v]) this.text('w', GEAR[it.v].name + tierShort(ti), X, Y + 5, 1, ti === 3 ? '#ffd23f' : GEAR[it.v].color, 'center');
      } else if (it.k === 'c') {
        if ((now + it.x * 5) % 800 < 160) { top.fillStyle(0x7fe0ff, 1); top.fillRect(X + 1, Y - 5, 1, 1); }
      } else if (it.k === 'm') {
        const mat = S.MATERIALS[it.v];
        if ((now + it.x * 5) % 900 < 150) { top.fillStyle(0xfff3cf, 1); top.fillRect(X + 2, Y - 5, 1, 1); }
        if (mat && (mat.boss || Math.hypot(it.x - sp.rx, it.y - sp.ry) < 180)) this.text('w', mat.name, X, Y + 5, 1, mat.color, 'center');
      } else if (it.k === 'd') {
        if ((now + it.x * 5) % 1100 < 140) { top.fillStyle(0xffffff, 1); top.fillRect(X + 2, Y - 5, 1, 1); }
        if (near === id && S.MODS[it.v]) this.text('w', `MOD: ${S.MODS[it.v].name}`, X, Y + 5, 1, S.MODS[it.v].color, 'center');
      }
    });
    // wall shadows
    lo.fillStyle(0, 0.3);
    for (const wl of walls) if (wl.x < vx1 && wl.x + wl.w > vx0 && wl.y < vy1 && wl.y + wl.h > vy0) lo.fillRect(P(wl.x) + 2, P(wl.y) + 2, Math.round(wl.w / U), Math.round(wl.h / U));   // (on screen only)

    // extraction pads: a dotted ring, grey until it opens, then pulsing green
    // (a called lift: bright and fast, counting down; a shut pad: dark red)
    st.pads.forEach((d, i) => {
      const X = P(d.x), Y = P(d.y), r = PAD_R / U, n = Math.round(r * 3), on = d.open && !d.shut, col = d.call ? 0xbff8ff : d.shut ? 0x7a2a1a : on ? 0x8ce36a : 0x8a8070;
      if (d.call && !(this.calls ||= {})[i]) { this.calls[i] = 1; if (Math.hypot(d.x - this.camX, d.y - this.camY) < 1400) sfx('lift', 0.6); } else if (!d.call && this.calls) this.calls[i] = 0;
      lo.fillStyle(col, d.call ? 0.25 + 0.12 * Math.sin(now / 90) : on ? 0.18 + 0.06 * Math.sin(now / 200) : 0.1); lo.fillCircle(X, Y, r);
      lo.fillStyle(col, on ? 0.6 + 0.3 * Math.sin(now / 200) : 0.6);
      for (let i = 0; i < n; i += 2) { const a = (i / n) * Math.PI * 2 + (on ? now / (d.call ? 300 : 1500) : 0); lo.fillRect(Math.round(X + Math.cos(a) * r), Math.round(Y + Math.sin(a) * r), 1, 1); }
      lo.fillStyle(col, 0.8); lo.fillRect(X - 2, Y, 5, 1); lo.fillRect(X, Y - 2, 1, 5);
      const mine = d.call && self.s === 'in' && self.ext > 0 && Math.hypot(d.x - self.x, d.y - self.y) < PAD_R + 10;   // the one you're holding: the HUD counts it
      if (!mine) this.text('w', d.call ? `LIFT IN ${d.call}: STAND HERE` : d.shut ? 'PAD CLOSED' : d.open ? 'STAND HERE TO EXTRACT' : `EXTRACT PAD OPENS IN ${d.in}`, X, Y + Math.round(r) + 3, 1, d.call ? '#bff8ff' : d.shut ? '#c86a4a' : d.open ? '#8ce36a' : '#c8bca0', 'center');
    });

    // crates and raiders sort by depth with the walls, so nearer things overlap farther ones
    st.crates.forEach(c => {
      const cs = (c.v ? vaultSpr : crateSpr)(c.open); this.img(cs.key, cs, P(c.x), P(c.y) + 3, c.y / U);
      if (!c.open && c.t > 0) { top.fillStyle(0x0b0a08, 1); top.fillRect(P(c.x) - 5, P(c.y) - 8, 11, 3); top.fillStyle(c.v ? 0xbfe8ff : 0xe8b830, 1); top.fillRect(P(c.x) - 4, P(c.y) - 7, Math.round(9 * Math.min(1, c.t)), 1); }
      const close = self.s === 'in' && !c.open && Math.hypot(c.x - self.x, c.y - self.y) < 140;
      if (!c.open && c.t > 0) this.text('w', c.v ? 'CRACKING VAULT...' : 'SEARCHING...', P(c.x), P(c.y) + 6, 1, c.v ? '#bfe8ff' : '#e8b830', 'center');
      else if (c.v && !c.open) this.text('w', close ? 'VAULT: STAND CLOSE' : 'VAULT', P(c.x), P(c.y) + 6, 1, '#bfe8ff', 'center');
      else if (close) this.text('w', 'STAND CLOSE TO SEARCH', P(c.x), P(c.y) + 6, 1, '#e8b830', 'center');
    });
    // dash afterimages: fading cyan silhouettes behind a dashing rig
    compact(this.ghosts, g => now - g.t0 < 160);
    for (const g of this.ghosts) {
      this.img(g.key, g.spr, g.X, g.Y, g.depth - 0.05).setAlpha(0.45 * (1 - (now - g.t0) / 160)).setTint(0x7fe0ff);
    }
    for (const p of players) if (p.s === 'in') {
      const s = pos(p), X = Math.round(s.rx / U), Y = Math.round(s.ry / U);
      if (p.stim && Math.random() < 0.6) this.fx.stim.explode(1, X + (Math.random() - 0.5) * 4, Y - 2);
      const isDashing = p.id === me ? dashN > 0 : p.dash;
      const aim = p.id === me ? facing() : p.aim;   // your own aim shows instantly
      // a moving drone faces the way it's going (legs stepping with the ground it covers); a still one faces its aim
      const moving = now - s.moving < 150, frame = isDashing ? 1 : moving ? 1 + (Math.floor(s.walk / 9) % 4) : 0;
      const flip = moving ? (Math.abs(s.vx) > 0.05 ? s.vx < 0 : !!s.flip) : Math.cos(aim) < 0; s.flip = flip;
      const back = moving && s.vy < 0 && Math.abs(s.vy) > Math.abs(s.vx) * 1.2, gunBehind = back ? Math.sin(aim) > 0 : Math.sin(aim) < 0;
      const bob = p.side !== 'visitor' && (frame === 2 || frame === 4) ? 1 : 0;   // the body rises as a foot lifts (Visitors hover)
      lo.fillStyle(0, 0.5); lo.fillRect(X - 4, Y + 3, 9, 2);
      if (p.ext > 0) {   // extracting: everyone sees a ring fill around the drone
        top.fillStyle(0x8ce36a, 1);
        for (let i = 0; i < 24 * p.ext / 100; i++) { const a = -Math.PI / 2 + (i / 24) * Math.PI * 2; top.fillRect(Math.round(X + Math.cos(a) * 9), Math.round(Y - 2 + Math.sin(a) * 9), 1, 1); }
      }
      const spr = raiderSpr(p.color, frame, flip, p.hurt || now - (this.flashT[p.id] ?? -1e9) < 90, false, p.side === 'visitor', back);   // a bot looks like anyone else
      if (isDashing && now - (this.lastGhost[p.id] || 0) >= 25) { this.lastGhost[p.id] = now; this.ghosts.push({ key: spr.key, spr, X, Y: Y + 4 - bob, depth: s.ry / U, t0: now }); }
      this.img(spr.key, spr, X, Y + 4 - bob, s.ry / U);
      const gg = this.gfx(s.ry / U + (gunBehind ? -0.01 : 0.01));   // the gun, pointing where they aim
      const shotAgo = now - (this.lastShot[p.id] ?? -1e9), rk = shotAgo < 50 ? 2 : shotAgo < 100 ? 1 : 0;   // the gun kicks back after a shot
      const ca = Math.cos(aim), sa = Math.sin(aim), gx = X + (ca < 0 ? -2 : 2) - Math.round(ca * rk), gy = Y - 3 - bob - Math.round(sa * rk);
      gg.fillStyle(0x1e1c1a, 1);
      for (let i = 2; i < 7; i++) gg.fillRect(Math.round(gx + ca * i), Math.round(gy + sa * i), 1, 1);
      gg.fillStyle(hex((GEAR[p.weapon] || {}).color || '#cccccc'), 1);
      gg.fillRect(Math.round(gx + ca * 7), Math.round(gy + sa * 7), 1, 1);
      if (shotAgo < 60) {   // muzzle flash: a hot core and a burst ahead of the barrel
        const fx = Math.round(gx + ca * 10), fy = Math.round(gy + sa * 10), big = p.weapon === 'scatter' || p.weapon === 'rail';
        gg.fillStyle(0xffb030, 1); for (const j of [-1, 0, 1]) gg.fillRect(Math.round(fx + Math.cos(aim + j * 0.6) * (big ? 4 : 3)), Math.round(fy + Math.sin(aim + j * 0.6) * (big ? 4 : 3)), 1, 1);
        gg.fillStyle(0xfff4c0, 1); gg.fillRect(fx - 1, fy - 1, big ? 3 : 2, big ? 3 : 2);
      }
    }

    // the Seal's sentries (and the sector's named Warden): hovering, smoothed by Colyseus Predict, a lens sweeping the way it looks
    st.sentries.forEach((q, id) => {
      const k = 's' + id, r = shown(q), s = this.seen[k] || (this.seen[k] = { rx: r.x, ry: r.y });
      s.rx = r.x; s.ry = r.y;
      const X = Math.round(r.x / U), Y = Math.round(r.y / U), bob = Math.round(Math.sin(now / 300 + X) * 1), boss = !!q.e;
      lo.fillStyle(0, 0.45); lo.fillRect(X - (boss ? 6 : 4), Y + 3, boss ? 13 : 9, 2);
      const hurt = q.hurt || now - (this.flashT[+id] ?? -1e9) < 90;
      const spr = boss ? wardenSpr(q.on, hurt) : sentrySpr(q.on, hurt); this.img(spr.key, spr, X, Y - 1 + bob, r.y / U);
      top.fillStyle(q.on ? 0xff3a2a : boss ? 0xff9f2a : 0xffc040, q.on ? 0.7 : 0.35);   // its lens sweeping
      const sw = q.on ? 0 : Math.sin(now / 700 + X) * 0.6;
      for (let i = 6; i < (q.on ? (boss ? 48 : 40) : (boss ? 32 : 26)); i += 3) top.fillRect(Math.round(X + Math.cos(q.a + sw) * i), Math.round(Y - 5 + bob + Math.sin(q.a + sw) * i), 1, 1);
      this.text('w', boss ? (q.name || 'WARDEN') : 'SENTRY', X, Y - (boss ? 21 : 17) + bob, 1, boss ? (q.on ? '#ff5a3a' : '#ffbf3f') : (q.on ? '#ff7a5a' : '#e8b830'), 'center');
      const hpMax = q.hpMax || 280;
      if (boss || q.hp < hpMax) {
        const bw = boss ? 17 : 11, bx = X - Math.floor(bw / 2), by = Y - (boss ? 15 : 12);
        top.fillStyle(0x0b0a08, 1); top.fillRect(bx, by, bw, 3);
        top.fillStyle(boss ? 0xff6a3a : 0xe8b830, 1); top.fillRect(bx + 1, by + 1, Math.max(1, Math.round((bw - 2) * Math.min(1, q.hp / hpMax))), 1);
      }
    });
    // your aim line while you aim: a dotted line out to S.REACH, as far as any shot flies; past your gun's range it thins
    // out (shots there go wide and hit for less)
    // with aim assist, the line bends onto the drone your shots will lock to, and brackets mark it
    // (this.lock and autoFire were already computed before sendSteps() in updateLock())
    if (self.s === 'in' && aimA !== null && GEAR[self.weapon]) {
      const s = pos(self), X = Math.round(s.rx / U), Y = Math.round(s.ry / U) - 3;
      const W = stepWeaponFor(self) || S.weaponStats(S.gearStats(self.weapon, self.wt) || self.weapon, self.mods);
      const lock = this.lock;
      const crit = lock && S.isCritLock({ x: s.rx, y: s.ry }, aimA, W, lock);   // dead-center inside gun range: gold precision lock
      let a = aimA, rr = S.REACH / U;
      const rg = W.range / U;   // where it stops shooting true
      if (lock) {
        const t = pos(lock), TX = Math.round(t.rx / U), TY = Math.round(t.ry / U) - 3;
        a = Math.atan2(TY - Y, TX - X); rr = Math.hypot(TX - X, TY - Y) - 6;
        const k = (crit ? 6 : 7) + (Math.floor(now / 120) % 2), col = crit ? 0xffd23f : 0xff5a3a;   // corner brackets tighten & turn gold on precision lock
        top.fillStyle(col, 1);
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { top.fillRect(TX + sx * k - (sx > 0 ? 2 : 0), TY + sy * k - (sy > 0 ? 0 : 0), 3, 1); top.fillRect(TX + sx * k - (sx > 0 ? 0 : 0), TY + sy * k - (sy > 0 ? 2 : 0), 1, 3); }
      }
      const al = lock ? 0.85 : 0.55;   // faint while you only aim, solid while it fires (on a lock)
      top.fillStyle(crit ? 0xffe880 : lock ? 0xffb090 : 0xfff0c8, al);
      for (let i = 8; i < Math.min(rr, rg); i += 4) top.fillRect(Math.round(X + Math.cos(a) * i), Math.round(Y + Math.sin(a) * i), 1, 1);
      if (rr > rg) {   // past its range: a tick across the line, then sparse dots
        const c = Math.cos(a), sn = Math.sin(a), ex = X + c * rg, ey = Y + sn * rg;
        for (let k = -2; k <= 2; k++) top.fillRect(Math.round(ex - sn * k), Math.round(ey + c * k), 1, 1);
        top.fillStyle(lock ? 0xffb090 : 0xfff0c8, al);
        for (let i = Math.ceil(rg / 8) * 8 + 8; i < rr; i += 8) top.fillRect(Math.round(X + c * i), Math.round(Y + sn * i), 1, 1);
      }
    }
    // blast & armor-break rings: a pixel ring that grows and fades
    compact(this.rings, r => now - r.t0 < (r.col ? 300 : 450));
    for (const r of this.rings) {
      const dur = r.col ? 300 : 450, k = (now - r.t0) / dur, rad = 4 + (r.maxR || 36) * (1 - (1 - k) * (1 - k)), cx = P(r.x), cy = P(r.y) - 4, n = Math.ceil(rad * 2);
      top.fillStyle(r.col ? (k < 0.35 ? 0xffffff : r.col) : (k < 0.4 ? 0xfff0c0 : 0xff8a3a), 0.9 * (1 - k));
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; top.fillRect(Math.round(cx + Math.cos(a) * rad), Math.round(cy + Math.sin(a) * rad), 1, 1); }
    }
    // target-anchored hitmarkers in world space: colored by hit type (kill, armor break, crit, armor, hull)
    compact(this.marks, m => now - m.t < ((m.hf & (S.HIT.KILL | S.HIT.BREAK)) ? 280 : 190));
    for (const m of this.marks) {
      const dur = (m.hf & (S.HIT.KILL | S.HIT.BREAK)) ? 280 : 190, k = (now - m.t) / dur;
      const mx = P(m.x), my = P(m.y) - 4, big = !!(m.hf & (S.HIT.KILL | S.HIT.BREAK));
      const col = (m.hf & S.HIT.KILL) ? 0xff3a2a : (m.hf & S.HIT.BREAK) ? 0x9ee8ff : (m.hf & S.HIT.CRIT) ? 0xffd23f : !(m.hf & S.HIT.HEALTH) ? 0x7ab8ff : 0xffffff;
      const r0 = Math.round((big ? 3 : 2) + k * 2), r1 = r0 + (big ? 4 : (m.hf & S.HIT.CRIT) ? 3 : 2);
      top.fillStyle(col, Math.min(1, 1.2 * (1 - k)));
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let j = r0; j <= r1; j++) top.fillRect(mx + dx * j, my + dy * j, 1, 1);
    }
    // shots: tracers moved along from the shot events, stopped or bounced by solid walls (Rapier ignores chain-link fences)
    compact(this.shots, b => {
      b.life -= dt;
      if (b.life <= 0) return false;
      const hit = phys && S.castWallRay(phys, b.x, b.y, b.vx, b.vy, dt);
      if (hit) {
        if (!(b.bounce > 0)) return false;
        b.bounce--;
        const ix = b.x + b.vx * hit.t, iy = b.y + b.vy * hit.t, dot = b.vx * hit.nx + b.vy * hit.ny;
        if (dot < 0) { b.vx -= 2 * dot * hit.nx; b.vy -= 2 * dot * hit.ny; } else { b.vx = -b.vx; b.vy = -b.vy; }
        b.x = ix + hit.nx * 0.5; b.y = iy + hit.ny * 0.5;
        return true;
      }
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      if (Math.abs(nx) > half || Math.abs(ny) > half) {
        if (!(b.bounce > 0)) return false;
        b.bounce--; if (Math.abs(nx) > half) b.vx = -b.vx; if (Math.abs(ny) > half) b.vy = -b.vy;
        return true;
      }
      b.x = nx; b.y = ny; return true;
    });
    for (const b of this.shots) {
      const X = P(b.x), Y = P(b.y) - 3, l = Math.hypot(b.vx, b.vy) || 1;
      if (b.k === 'frag') { top.fillStyle(0x1a1410, 1); top.fillRect(X - 1, Y - 1, 3, 3); top.fillStyle(Math.floor(now / 80) % 2 ? 0xff5a3a : 0xffd27a, 1); top.fillRect(X, Y, 1, 1); continue; }   // a frag shell, its fuse blinking
      const tc = b.k === 'seal' ? [0x701010, 0xff3a2a, 0xffd0c0] : b.k === 'nailer' ? [0x50586a, 0xb0b8c8, 0xf0f4ff] : b.k === 'bouncer' ? [0x1a6a4a, 0x5ad8a0, 0xd8ffe8] : b.beam ? [0x1a6a70, 0x3ddbd9, 0xd8ffff] : [0xa05a1a, 0xe8a040, 0xffe27a];   // Visitor guns fire teal beams
      for (let i = 3; i > 0; i--) { top.fillStyle(tc[3 - i], 1); top.fillRect(Math.round(X - (b.vx / l) * (i - 1) * 2), Math.round(Y - (b.vy / l) * (i - 1) * 2), 1, 1); }
      top.fillStyle(b.crit ? 0xfff4a0 : tc[2], 1); top.fillRect(X, Y, 2, 2);   // a chunky bright head (gold-white on precision crit)
    }
    // damage numbers: pop up off the hit, drift up and fade (crits bigger and yellow, white on armor, red on health)
    compact(this.nums, n => now - n.t0 < NUM_LIFE);
    for (const n of this.nums) {
      const k = (now - n.t0) / NUM_LIFE, rise = 12 * (1 - (1 - k) ** 3);
      this.text('w', String(n.v), P(n.x), P(n.y) - rise, n.big ? 2 : 1, n.crit ? '#ffd23f' : n.red ? '#ff6a4a' : '#f4f0e6', 'center', 1e6 + 3 + k, k < 0.6 ? 1 : (1 - k) / 0.4);
    }
    // names and health above raiders
    for (const p of players) if (p.s === 'in') {
      const s = pos(p), X = Math.round(s.rx / U), Y = Math.round(s.ry / U);
      this.text('w', p.name, X, Y - 22, 1, p.id === me ? '#ffffff' : p.color, 'center');
      top.fillStyle(0x0b0a08, 1); top.fillRect(X - 7, Y - 16, 15, 4); top.fillStyle(0x3a0c10, 1); top.fillRect(X - 6, Y - 15, 13, 2);
      top.fillStyle(p.hp < 30 && blink ? 0xff8a8a : 0xd8232e, 1); top.fillRect(X - 6, Y - 15, Math.max(1, Math.round(13 * p.hp / 100)), 2);
      if (p.ar) { top.fillStyle(0x7ab8ff, 1); top.fillRect(X - 6, Y - 15, Math.max(1, Math.round(13 * p.ar / 100)), 1); }
      if (p.id === me && p.rl) {   // your reload: a bar under your feet filling up
        top.fillStyle(0x0b0a08, 1); top.fillRect(X - 7, Y + 2, 15, 3); top.fillStyle(0xe8dcc0, 1); top.fillRect(X - 6, Y + 3, Math.max(1, Math.round(13 * p.rl / 100)), 1);
      }
      const myDashPct = p.id === me ? (dashCd > 0 ? Math.max(1, Math.round(100 * (1 - dashCd / S.DASH.cd))) : p.dashCd) : 0;
      if (myDashPct) {   // dash recharging: a slim cyan bar under your feet
        const dy = p.rl ? Y + 6 : Y + 2;
        top.fillStyle(0x0b0a08, 1); top.fillRect(X - 7, dy, 15, 3); top.fillStyle(0x3ddbd9, 1); top.fillRect(X - 6, dy + 1, Math.max(1, Math.round(13 * myDashPct / 100)), 1);
      }
    }
    // ---------- screen space, in art pixels (drawn PX times bigger on the HUD camera) ----------
    const sc = this.screen, rect = (x, y, ww, hh, col, a = 1) => { sc.fillStyle(col, a); sc.fillRect(x * PX, y * PX, ww * PX, hh * PX); };
    // crop bars and dusk haze are baked once per resize into this.screenStatic
    const bx = this.cropBx || 0, by = this.cropBy || 0;
    for (let i = 0; i < 24; i++) { const sx = ((i * 97 + now / (40 + i)) % (LW + 20)) - 10, sy = (i * 53 + Math.sin(now / 900 + i) * 6 + now / 300) % LH; rect(Math.round(sx), Math.round(sy), 1, 1, 0xe8c896, 0.35); }
    // the last seconds before the gates close: the feed starts to break up
    const closing = st.phase === 'live' && self.s === 'in' && st.gates <= 10;
    if (closing) for (let i = 0; i < 60; i++) rect(Math.round((i * 131 + now / 3) % LW), Math.round((i * 71 + now / 5 + i * i) % LH), 2, 1, i % 2 ? 0xff7832 : 0x78280f, i % 2 ? 0.5 : 0.6);
    { // hit: a red glow at the screen's edges that fades in a quarter second
      const hk = fade(now, this.hurtT, 260);
      if (hk > 0) for (let i = 0; i < 4; i++) { const t = 2 + i * 2, a = 0.22 * hk * (1 - i / 4);
        rect(0, 0, LW, t, 0xd8232e, a); rect(0, LH - t, LW, t, 0xd8232e, a); rect(0, t, t, LH - 2 * t, 0xd8232e, a); rect(LW - t, t, t, LH - 2 * t, 0xd8232e, a); }
    }
    // static: a little as the gates close, a lot when the feed cuts (drawn with pre-baked noise tileSprite)
    const cutK = fade(now, this.cutT, this.cutLen), amt = Math.max(closing ? 0.22 : 0, cutK * this.cutPow, linkDown ? 0.75 : 0);   // the signal lost: mostly static
    if (amt > 0) {
      if (amt > 0.5) rect(0, 0, LW, LH, 0x0b0a08, (amt - 0.5) * 1.4);
      if (this.noiseSprite) {
        this.noiseSprite.setVisible(true).setAlpha(Math.min(1, 0.25 + 0.65 * amt));
        this.noiseSprite.tilePositionX = (Math.random() * 128) | 0;
        this.noiseSprite.tilePositionY = (Math.random() * 128) | 0;
      }
      for (let i = 0; i < 3; i++) rect(0, (Math.random() * LH) | 0, LW, 1 + ((Math.random() * 2) | 0), 0xd8d0c0, 0.2 * amt);
    } else if (this.noiseSprite && this.noiseSprite.visible) {
      this.noiseSprite.setVisible(false);
    }
    const X0 = bx, X1 = LW - bx, Y1 = LH - by;   // what's in view
    const ox = LW / 2 - this.camX / U, oy = LH / 2 - this.camY / U;   // world (art px) to screen (art px)
    const BOT = Math.min(Y1, TOUCH ? Math.floor((stickAt(w, h).top - 12) / PX) : LH);   // edge markers stay above the thumb sticks
    const ui = this.ui, live = self.s === 'in';
    const hudSc = w >= 620 ? 2 : 1, feedSc = w >= 920 ? 2 : 1;
    const ctrW = w >= 620 ? 210 : 162, ctrH = w >= 620 ? 62 : 56;
    const STRIP_Y = ctrH + 10, STRIP_H = 36;   // the watching strip under the HUD; clears the top-center plate
    const wrapPx = (str, maxChars) => {
      const out = []; let cur = '';
      for (const word of String(str).split(' ')) {
        if (cur && (cur + ' ' + word).length > maxChars) { out.push(cur); cur = word; }
        else cur = cur ? cur + ' ' + word : word;
      }
      if (cur) out.push(cur);
      return out;
    };
    const feedCol = s => /EXTRACTED/i.test(s) ? '#8ce36a' : /LIFT|PAD/i.test(s) ? '#bff8ff' : /VAULT/i.test(s) ? '#7fe0ff' : /DOWNED/i.test(s) ? '#ff8a6a' : /GATES/i.test(s) ? '#ff9a5a' : '#d8c8a8';
    // pre-compute feed & corner HUD safe bounds so off-screen edge markers never collide with HUD panels (cached until feed/width changes)
    const feedFit = Math.max(14, Math.floor((w / 2 - ctrW / 2 - 14) / (4 * feedSc)));
    const feedArr = st.phase !== 'over' ? st.feed.toArray() : [];
    const feedKey = st.phase === 'over' ? '' : `${feedFit}|${feedSc}|${feedArr.slice(-4).join('\n')}`;
    if (feedKey !== this._feedKey) {
      this._feedKey = feedKey;
      const lines = [];
      if (st.phase !== 'over') {
        for (const f of feedArr.slice(-4)) {
          const col = feedCol(f);
          for (const ln of wrapPx(f, feedFit)) lines.push([ln, col]);
        }
      }
      this._shownFeed = lines.slice(-5);
      this._feedMaxW = this._shownFeed.reduce((m, [t]) => Math.max(m, clean(t).length * 4 * feedSc), 0);
    }
    const shownFeed = this._shownFeed || [], feedLineH = feedSc === 2 ? 14 : 9;
    const feedY0 = st.phase === 'live' && self.s !== 'in' ? STRIP_Y + STRIP_H + 8 : st.phase === 'live' ? MINI_Y + MINI + 8 : 28;
    const feedMaxW = this._feedMaxW || 0;
    const rightSafeW = st.phase === 'live' ? Math.max(MINI + 16, feedMaxW + 22) : 0;
    const rightSafeH = st.phase === 'live' ? Math.max(MINI_Y + MINI + 8, shownFeed.length ? feedY0 + shownFeed.length * feedLineH + 10 : MINI_Y + MINI + 8) : 0;

    // pre-compute top-left live HUD dimensions (cached by gear/tiers/mods/rigMods)
    const hudGearKey = live ? `${self.weapon}:${self.wt || 1}|${self.armor}|${self.gadget}|${self.mods || ''}|${activeRigMods.join(',')}` : '';
    if (hudGearKey !== this._hudGearKey) {
      this._hudGearKey = hudGearKey;
      this._kitRows = live ? kitOf(self).filter(v => GEAR[v]) : [];
      this._myMods = live ? S.cleanMods(self.mods) : [];
      this._curW = live ? S.weaponStats(S.gearStats(self.weapon, self.wt) || self.weapon, this._myMods) : null;
      this._activeTraits = live ? [...S.traitsOf(self.weapon, this._myMods), ...S.traitsOf(self.armor)] : [];
      this._meFx = S.rigModEffects(activeRigMods);
    }
    const kitRows = this._kitRows || [], myMods = this._myMods || [], curW = this._curW || null, activeTraits = this._activeTraits || [], meFx = this._meFx || S.rigModEffects(activeRigMods);
    const kitLH = hudSc === 2 ? 13 : 9, slotSz = hudSc === 2 ? 12 : 9, slotStep = slotSz + 2;
    const barW = hudSc === 2 ? 116 : 68, barH = hudSc === 2 ? 10 : 8, arH = self.ar ? (hudSc === 2 ? 4 : 3) : 0, dashH = 3;
    const matsN = live ? (self.mats || 0) : 0, cap = S.bagCap(activeRigMods);
    const usedBag = live ? S.bagUsed(self.salvage, self.relics, matsN) : 0, bagFull = usedBag >= cap;
    const bountyRaw = launchedJob ? (jobDone === 'half' ? 'MISSION DONE: EXTRACT' : jobDone ? 'MISSION DONE' : `MISSION: ${launchedJob.desc}`) : '';
    const maxLeft = Math.max(96, Math.floor(w / 2 - ctrW / 2 - 12));
    const bountyMaxW = Math.max(100, Math.min(maxLeft, hudSc === 2 ? 250 : 120));
    const bountyKey = `${bountyRaw}|${bountyMaxW}|${hudSc}`;
    if (bountyKey !== this._bountyKey) {
      this._bountyKey = bountyKey;
      this._bountyLines = bountyRaw ? wrapPx(bountyRaw, Math.max(14, Math.floor((bountyMaxW - 12) / (4 * hudSc)))).slice(0, hudSc === 1 ? 3 : 2) : [];
    }
    const bountyLines = this._bountyLines || [];
    const hpRowH = barH + 4 + (arH ? arH + 2 : 0) + dashH + 2;
    const kitTop = 11 + hpRowH + 5;
    const extraKitRows = (myMods.length ? 1 : 0) + (activeTraits.length ? 1 : 0);
    const bagLblTop = kitTop + (kitRows.length + extraKitRows) * kitLH + 3;
    const bagTop = bagLblTop + (hudSc === 2 ? 12 : 8);
    const infoTop = bagTop + slotSz + 6;
    const leftHudH = live ? infoTop + (1 + bountyLines.length) * kitLH + 6 : 0;
    const tierMap = live ? { [self.weapon]: self.wt || 1, [self.armor]: self.at || 1, [self.gadget]: self.gt || 1 } : {};
    const hpTextLen = String(self.hp).length + (self.ar ? String(self.ar).length + 2 : 0);
    const leftHudW = live ? Math.min(maxLeft, Math.max(
      barW + hpTextLen * 4 * hudSc + 20,
      cap * slotStep + 16,
      ...kitRows.map(v => (clean(GEAR[v].name + tierShort(tierMap[v] || 1)).length + (v === self.weapon && curW && curW.mag ? 8 : 0)) * 4 * hudSc + 20),
      ...bountyLines.map(ln => clean(ln).length * 4 * hudSc + 18),
      13 * 4 * hudSc + 18
    )) : 0;

    // a point off screen gets a marker at the edge: where (or null when it's in view); avoids corner HUD panels
    const edge = (X, Y, lo, hi, padLab = 0) => {
      if (X > X0 + 3 && X < X1 - 3 && Y > Math.max(20, by + 3) && Y < Y1 - 3) return null;
      let mx = Math.round(Math.max(X0 + lo, Math.min(X1 - hi, X)));
      let my = Math.round(Math.max(Math.max(20, by) + lo, Math.min(BOT - hi, Y)));
      const xPx = mx * PX, yPx = my * PX;
      const topCenterClear = Math.ceil((ctrH + 18) / PX);
      if (st.phase === 'live' && Math.abs(xPx - w / 2) < ctrW / 2 + 16 + padLab && yPx < ctrH + 18) my = Math.max(my, topCenterClear);
      if (rightSafeW && xPx > w - rightSafeW - 14 - padLab && yPx < rightSafeH + 22) {
        const pushDown = Math.ceil((rightSafeH + 24) / PX);
        if (pushDown <= BOT - hi) my = Math.max(my, pushDown);
        else mx = Math.min(mx, Math.floor((w - rightSafeW - 18 - padLab) / PX));
      }
      if (leftHudW && xPx < leftHudW + 16 + padLab && yPx < leftHudH + 22) {
        const pushDown = Math.ceil((leftHudH + 24) / PX);
        if (pushDown <= BOT - hi) my = Math.max(my, pushDown);
        else mx = Math.max(mx, Math.ceil((leftHudW + 20 + padLab) / PX));
      }
      return [Math.max(X0 + lo, Math.min(X1 - hi, mx)), Math.max(Math.max(18, by) + lo, Math.min(BOT - hi, my))];
    };
    const lab = (mx, m) => Math.max(X0 + m, Math.min(X1 - m, mx)) * PX;   // a marker's label, kept in view
    const edgeLabel = (str, cx, yPx, col) => {
      const tw = clean(str).length * 4 * PX;
      ui.fillStyle(0x0b0a08, 0.76); ui.fillRect(Math.round(cx - tw / 2 - 4), Math.round(yPx - 3), tw + 8, 5 * PX + 6);
      this.text('h', str, cx, yPx, PX, col, 'center');
    };
    { // the nearest extraction pad (announced or open), when it's out of view
      const d = self.s === 'in' && [...st.pads].filter(p => !p.shut).sort((a, b) => (b.call ? 1 : 0) - (a.call ? 1 : 0) || Math.hypot(a.x - self.x, a.y - self.y) - Math.hypot(b.x - self.x, b.y - self.y))[0];   // a called lift first
      const X = d && P(d.x) + ox, Y = d && P(d.y) + oy;
      const at = d && edge(X, Y, 6, 7, 34);
      if (at) {
        const [mx, my] = at;
        rect(mx - 4, my - 4, 9, 9, 0x0b0a08); rect(mx - 3, my - 3, 7, 7, d.call ? (blink ? 0xbff8ff : 0x3ddbd9) : d.open ? 0x8ce36a : 0x8a8070); rect(mx - 1, my - 3, 1, 7, 0x0b0a08); rect(mx - 3, my - 1, 7, 1, 0x0b0a08);
        edgeLabel(d.call ? `LIFT ${d.call}S` : d.open ? 'LIFT OPEN' : `PAD IN ${d.in}S`, lab(mx, 22), (my < LH / 2 ? my + 7 : my - 12) * PX, d.call ? '#bff8ff' : d.open ? '#8ce36a' : '#c8bca0');
      }
    }
    if (self.s === 'in') st.vaults.forEach(v => {   // vaults not yet cracked, at the screen edge; one being cracked blinks
      if (v.open) return;
      const hot = v.t > 0;
      const at = edge(P(v.x) + ox, P(v.y) + oy, 5, 6, hot ? 24 : 0); if (!at) return;
      const [mx, my] = at;
      rect(mx - 3, my - 3, 7, 7, 0x0b0a08); rect(mx - 2, my - 2, 5, 5, hot && blink ? 0xff5a3a : 0x6a86a8); rect(mx, my - 1, 1, 3, 0xbfe8ff);
      if (hot) edgeLabel('VAULT!', lab(mx, 14), (my < LH / 2 ? my + 6 : my - 11) * PX, '#ff7a5a');   // the label only while someone's at it
    });
    if (self.s === 'in' && st.wup) {   // the sector's named Warden, at the screen edge while alive
      const at = edge(P(st.wx) + ox, P(st.wy) + oy, 6, 7);
      if (at) {
        const [mx, my] = at;
        rect(mx - 4, my - 4, 9, 9, 0x0b0a08); rect(mx - 3, my - 3, 7, 7, st.whot && blink ? 0xff3a2a : 0xff9f2a); rect(mx - 1, my - 1, 3, 3, 0x0b0a08); rect(mx, my, 1, 1, 0xff3a2a);
        this.text('h', st.wname || 'WARDEN', lab(mx, 18), (my < LH / 2 ? my + 7 : my - 12) * PX, PX, st.whot ? '#ff7a5a' : '#ffbf3f', 'center');
      }
    }
    const scanR = (GEAR[self.gadget] || {}).scan || 700;
    if (self.s === 'in' && S.does(self.gadget) === 'scanner') for (const p of players) {   // scanner: raiders nearby but out of view show at the edge
      if (p.s !== 'in' || p.id === me || Math.hypot(p.x - self.x, p.y - self.y) > scanR * S.sensorMult(self.gt)) continue;
      const X = P(p.x) + ox, Y = P(p.y) + oy;
      const at = edge(X, Y, 4, 5); if (!at) continue;
      const [mx, my] = at;
      rect(mx - 3, my - 3, 7, 7, blink ? 0xff3a2a : 0x7a1a10); rect(mx - 1, my - 1, 3, 3, hex(p.color));
    }

    if (self.s === 'in' && this.heard?.length) {   // gunshots heard out of view: a flash at the edge, fading
      compact(this.heard, n => now - n.t < 900);
      for (const n of this.heard) {
        const at = edge(P(n.x) + ox, P(n.y) + oy, 4, 5); if (!at) continue;
        const [mx, my] = at, k = 1 - (now - n.t) / 900, a = Math.atan2(P(n.y) + oy - my, P(n.x) + ox - mx);
        const c = Math.cos(a), s = Math.sin(a);
        for (let i = -2; i <= 2; i++) rect(Math.round(mx + c * 2 - s * i * 1.5), Math.round(my + s * 2 + c * i * 1.5), 2, 2, n.seal ? 0xff3a2a : 0xffb03a, 0.9 * k);   // an arc facing the shot (red: a sentry)
        rect(Math.round(mx + c * 4) - 1, Math.round(my + s * 4) - 1, 3, 3, 0xfff3cf, k);
      }
    }

    // the loot card: every piece of gear in reach, against what you have (from where your rig shows: it's predicted)
    { const sp = pos(self); updateLoot(self, st, { x: sp.rx, y: sp.ry }); }

    const waiting = st.phase !== 'live';   // the build picker: before a launch and on the results, not over a feed you're watching
    if ((buildBar.style.display === 'grid') !== waiting) { buildBar.style.display = waiting ? 'grid' : 'none'; this.barTop = waiting ? buildBar.getBoundingClientRect().top : h; }
    const canLeave = self.s !== 'in';   // never mid-fight: only watching, on the results, or waiting for a launch
    if ((leaveBtn.style.display === 'block') !== canLeave) leaveBtn.style.display = canLeave ? 'block' : 'none';

    // ---------- HUD (screen pixels) ----------
    if (st.phase === 'live') {
      ui.fillStyle(0x0b0a08, 0.72); ui.fillRect(w / 2 - ctrW / 2, 6, ctrW, ctrH);
      ui.lineStyle(1, 0x3a2c1c, 1); ui.strokeRect(w / 2 - ctrW / 2, 6, ctrW, ctrH);
      this.text('h', `${st.alive} ${st.alive === 1 ? 'RIG' : 'RIGS'} LEFT`, w / 2, 10, 3, '#e8dcc0', 'center');
      // the gates: always counting down; orange in the last minute, flashing red in the last 30 s
      const g = st.gates, late = g <= 30;
      this.text('h', g > 0 ? `GATES CLOSE ${Math.floor(g / 60)}:${String(g % 60).padStart(2, '0')}` : 'GATES CLOSED', w / 2, 30, 2,
        late ? (blink ? '#ff5a3a' : '#ffd27a') : g <= 60 ? '#ff9a5a' : '#c8bca0', 'center');
      // clear, live action directive telling the player what to do right now
      const padsArr = [...st.pads];
      const anyCall = padsArr.some(d => d.call && !d.shut), anyOpen = padsArr.some(d => d.open && !d.shut);
      const [dirTxt, dirCol] = !live ? ['SPECTATING MATCH', '#a89f8e']
        : self.ext > 0 ? ['HOLD PAD TO EXTRACT!', '#8ce36a']
        : late ? ['EXTRACT NOW!', blink ? '#ff5a3a' : '#ffd27a']
        : bagFull ? ['BAG FULL: GO TO LIFT', blink ? '#ff9f1c' : '#ffd27a']
        : anyCall ? ['LIFT CALLED: EXTRACT', '#bff8ff']
        : anyOpen ? ['LIFT OPEN: EXTRACT', '#8ce36a']
        : ['LOOT CRATES + VAULTS', '#d8c8a8'];
      this.text('h', dirTxt, w / 2, 46, w >= 620 ? 2 : 1, dirCol, 'center');
    }
    if (live) {
      // framed dark HUD plate behind top-left rig status
      ui.fillStyle(0x0b0a08, 0.72); ui.fillRect(6, 6, leftHudW, leftHudH - 4);
      ui.lineStyle(1, 0x3a2c1c, 1); ui.strokeRect(6, 6, leftHudW, leftHudH - 4);
      // health, armor & dash readiness bars
      ui.fillStyle(0x0b0a08, 1); ui.fillRect(11, 11, barW + 4, hpRowH);
      ui.fillStyle(0x3a0c10, 1); ui.fillRect(13, 13, barW, barH);
      ui.fillStyle(self.hp < 30 && blink ? 0xff8a8a : 0xd8232e, 1); ui.fillRect(13, 13, Math.round(barW * self.hp / 100), barH);
      if (now - this.crackT < 500 && blink) { ui.fillStyle(0xffffff, 0.85); ui.fillRect(13, 11, barW, 1); ui.fillRect(13, 13 + barH, barW, 1); }
      const hpTx = 13 + barW + 5, hpTy = 13 + Math.floor((barH - 5 * hudSc) / 2);
      const hpTw = this.text('h', String(self.hp), hpTx, hpTy, hudSc, self.hp < 30 && blink ? '#ff8a8a' : '#f0ece0');
      let subBarY = 13 + barH + 2;
      if (self.ar) {
        ui.fillStyle(0x102234, 1); ui.fillRect(13, subBarY, barW, arH);
        ui.fillStyle(0x7ab8ff, 1); ui.fillRect(13, subBarY, Math.round(barW * Math.min(100, self.ar) / 100), arH);
        this.text('h', `+${self.ar}`, hpTx + hpTw + (hudSc === 2 ? 4 : 2), hpTy, hudSc, '#7ab8ff');
        subBarY += arH + 2;
      }
      { // dash readiness bar
        const f = dashCd > 0 ? 1 - dashCd / S.DASH.cd : (self.dashCd ? self.dashCd / 100 : 1);
        ui.fillStyle(0x0d1b1e, 1); ui.fillRect(13, subBarY, barW, dashH);
        ui.fillStyle(f >= 1 ? 0x7fe0ff : 0x2a7a80, 1); ui.fillRect(13, subBarY, Math.max(1, Math.round(barW * f)), dashH);
      }
      let ky = kitTop;
      const tierMap = { [self.weapon]: self.wt || 1, [self.armor]: self.at || 1, [self.gadget]: self.gt || 1 };
      kitRows.forEach(v => {
        const ti = tierMap[v] || 1;
        const tw = this.text('h', GEAR[v].name + tierShort(ti), 12, ky, hudSc, ti === 3 ? '#ffd23f' : GEAR[v].color);
        if (v === self.weapon && curW && curW.mag) {   // rounds left, or RELOAD while it reloads
          const maxMag = Math.max(1, Math.round(curW.mag * meFx.mag));
          const empty = !self.rl && self.ammo <= Math.ceil(maxMag / 4);
          this.text('h', self.rl ? 'RELOAD' : `${self.ammo}/${maxMag}`, 12 + tw + (hudSc === 2 ? 8 : 5), ky, hudSc, self.rl ? (blink ? '#ffd27a' : '#a89f8e') : empty ? '#ff9a5a' : '#e8dcc0');
        }
        ky += kitLH;
        if (v === self.weapon && myMods.length) {
          this.text('h', `MOD: ${myMods.map(id => S.MODS[id].name).join(' + ')}`, 12, ky, hudSc, '#bfe8ff');
          ky += kitLH;
        }
      });
      if (activeTraits.length) {
        this.text('h', activeTraits.map(t => t.tag).join('  '), 12, ky, hudSc, '#7ff0c8');
        ky += kitLH;
      }
      // the bag: clearly labeled, first green slot is safe pocket (relics, then named materials, then salvage)
      this.text('h', `BAG ${usedBag}/${cap}`, 12, bagLblTop, hudSc, bagFull ? '#ff9f1c' : '#a89f8e');
      for (let i = 0; i < cap; i++) {
        const x = 12 + i * slotStep;
        ui.fillStyle(i === 0 ? 0x8ce36a : 0x5a5248, 1); ui.fillRect(x, bagTop, slotSz, slotSz);
        ui.fillStyle(0x0b0a08, 1); ui.fillRect(x + 1, bagTop + 1, slotSz - 2, slotSz - 2);
        const inn = slotSz - 4;
        if (i < self.relics) { ui.fillStyle(0xbfe8ff, 1); ui.fillRect(x + 3, bagTop + 2, inn - 2, inn); ui.fillRect(x + 2, bagTop + 3, inn, inn - 2); }
        else if (i < self.relics + matsN) { ui.fillStyle(0xff8c42, 1); ui.fillRect(x + 2, bagTop + 2, inn, inn); ui.fillStyle(0xfff3cf, 1); ui.fillRect(x + 3, bagTop + 3, Math.max(1, inn - 2), Math.max(1, inn - 2)); }
        else if (i < usedBag) { const left = self.salvage - (i - self.relics - matsN) * S.STACK, f = Math.min(1, left / S.STACK); ui.fillStyle(0xe8b830, 1); ui.fillRect(x + 2, bagTop + 2 + Math.round(inn * (1 - f)), inn, Math.max(1, Math.round(inn * f))); }
      }
      const svW = this.text('h', bagFull ? 'BAG FULL: EXTRACT!' : `SALVAGE ${self.salvage}`, 12, infoTop, hudSc, bagFull ? (blink ? '#ff9f1c' : '#ffd27a') : '#e8b830');
      if (self.cores > 0) this.text('h', `CORES ${self.cores}`, 12 + svW + 10, infoTop, hudSc, '#7fe0ff');
      bountyLines.forEach((ln, i) => this.text('h', ln, 12, infoTop + (1 + i) * kitLH, hudSc, jobDone ? '#8ce36a' : '#ffd27a'));
      if (self.ext > 0) {   // on a called lift: the countdown, once, and what to do
        ui.fillStyle(0x0b0a08, 0.82); ui.fillRect(w / 2 - 80, Math.round(h * 0.3) - 6, 160, 48);
        ui.lineStyle(1, 0x3ddbd9, 1); ui.strokeRect(w / 2 - 80, Math.round(h * 0.3) - 6, 160, 48);
        this.text('h', `LIFT IN ${Math.ceil(EXTRACT * (1 - self.ext / 100))}`, w / 2, Math.round(h * 0.3), 3, '#bff8ff', 'center', 2);
        this.text('h', 'STAY ON THE PAD', w / 2, Math.round(h * 0.3) + 26, 2, '#8ce36a', 'center');
      }
    }
    if (st.phase === 'live') {
      const kTxt = `KILLS ${self.kills || 0}`, kW = Math.max(MINI, clean(kTxt).length * 8 + 12);
      ui.fillStyle(0x0b0a08, 0.72); ui.fillRect(w - 10 - kW, 6, kW, 18);
      ui.lineStyle(1, 0x3a2c1c, 1); ui.strokeRect(w - 10 - kW, 6, kW, 18);
      this.text('h', kTxt, w - 15, 10, 2, '#e8dcc0', 'right');
    }
    const miniOn = live && st.phase === 'live' && !!this.mini;
    if (this.mini) this.mini.setVisible(miniOn);
    if (miniOn) {   // the minimap, top right: you, the lifts, vaults not yet cracked; rigs only with a scanner, and shots you heard (never more than the edge markers show)
      const M = MINI, x0 = Math.round(w - 10 - M), y0 = MINI_Y, mm = (x, y) => [x0 + Math.round((x + half) / st.size * M), y0 + Math.round((y + half) / st.size * M)];
      this.mini.setPosition(x0, y0);
      ui.lineStyle(1, 0x6a4a24, 1); ui.strokeRect(x0 - 1, y0 - 1, M + 2, M + 2);
      const dot = (x, y, r, c, a = 1) => { const [X, Y] = mm(x, y); ui.fillStyle(c, a); ui.fillRect(X - r, Y - r, r * 2 + 1, r * 2 + 1); };
      { const vw = (w / 2) * U / PX, vh = (h / 2) * U / PX, [ax, ay] = mm(this.camX - vw, this.camY - vh), [bx2, by2] = mm(this.camX + vw, this.camY + vh);   // what's on screen
        const cx0 = Math.max(x0, ax), cy0 = Math.max(y0, ay), cx1 = Math.min(x0 + M, bx2), cy1 = Math.min(y0 + M, by2);
        ui.fillStyle(0xe8dcc0, 0.35); ui.fillRect(cx0, cy0, cx1 - cx0, 1); ui.fillRect(cx0, cy1, cx1 - cx0, 1); ui.fillRect(cx0, cy0, 1, cy1 - cy0); ui.fillRect(cx1, cy0, 1, cy1 - cy0 + 1); }
      st.vaults.forEach(v => { if (!v.open) { dot(v.x, v.y, 2, 0x0b0a08); dot(v.x, v.y, 1, v.t > 0 && blink ? 0xff5a3a : 0x7aa0d0); } });
      if (st.wup) { dot(st.wx, st.wy, 3, 0x0b0a08); dot(st.wx, st.wy, 2, st.whot && blink ? 0xff3a2a : 0xff9f2a); dot(st.wx, st.wy, 0, 0xfff3cf); }
      for (const d of st.pads) if (!d.shut) { dot(d.x, d.y, 3, 0x0b0a08); dot(d.x, d.y, 2, d.call ? (blink ? 0xbff8ff : 0x3ddbd9) : d.open ? 0x8ce36a : 0xa89f8e); }   // lifts: grey until they open
      for (const n of this.heard || []) if (now - n.t < 900) dot(n.x, n.y, 1, n.seal ? 0xff3a2a : 0xffb03a, 1 - (now - n.t) / 900);
      if (S.does(self.gadget) === 'scanner') for (const p of players) if (p.s === 'in' && p.id !== me && Math.hypot(p.x - self.x, p.y - self.y) <= scanR * S.sensorMult(self.gt)) dot(p.x, p.y, 1, blink ? 0xff3a2a : 0x7a1a10);
      const sp = pos(self); dot(sp.rx, sp.ry, 2, 0x0b0a08); dot(sp.rx, sp.ry, 1, 0xffffff);
      if (aimA !== null) { const [X, Y] = mm(sp.rx, sp.ry); ui.fillStyle(0xffffff, 0.8); ui.fillRect(X + Math.round(Math.cos(aimA) * 3), Y + Math.round(Math.sin(aimA) * 3), 1, 1); }
    }
    if (updating && !linkDown) this.text('h', st.phase === 'live' && self.s === 'in' ? 'UPDATE READY: AFTER THIS MATCH' : 'UPDATING...', w / 2, h - 22, 1, '#bff8ff', 'center');
    if (linkDown) { this.text('h', 'SIGNAL LOST', w / 2, Math.round(h * 0.42), 4, '#f0ece0', 'center', 3); this.text('h', 'RECONNECTING', w / 2, Math.round(h * 0.42) + 30, 2, blink ? '#c8bca0' : '#8a8070', 'center', 3); }
    else if (now - this.cutT < this.cutLen && this.cutLabel) this.text('h', this.cutLabel, w / 2, Math.round(h * 0.62), 3, '#f0ece0', 'center', 3);
    if (this.feedTxt) this.feedTxt.setVisible(false);
    if (st.phase !== 'over' && shownFeed.length) {   // color-coded event feed on a clean translucent plate
      const fpW = feedMaxW + 12, fpH = shownFeed.length * feedLineH + 6;
      ui.fillStyle(0x0b0a08, 0.66); ui.fillRect(w - 10 - fpW, feedY0 - 3, fpW, fpH);
      ui.lineStyle(1, 0x2c2218, 1); ui.strokeRect(w - 10 - fpW, feedY0 - 3, fpW, fpH);
      shownFeed.forEach(([t, col], i) => this.text('h', t, w - 15, feedY0 + i * feedLineH + 1, feedSc, col, 'right'));
    }

    // big messages on a dark band (this.barTop is kept fresh by resize + ResizeObserver + display toggle)
    const bandY = st.phase === 'over' ? 48 : Math.max(48, Math.min(h / 2 - 170, (this.barTop ?? h) - 18 - (26 + 3 * 24)));
    const msg = (lines, hiIdx = -1) => {
      const flat = [];
      let hiFlat = -1;
      lines.forEach(([s, size, c], idx) => {
        const maxCh = Math.max(18, Math.floor((w - 28) / (4 * size)));
        if (clean(s).length > maxCh && size === 1) {
          for (const ln of wrapPx(s, maxCh).slice(0, 2)) flat.push([ln, size, c]);
        } else {
          if (idx === hiIdx) hiFlat = flat.length;
          flat.push([s, size, c]);
        }
      });
      const y0 = bandY, hh = 26 + flat.length * 24;
      ui.fillStyle(0x0e0a06, 0.88); ui.fillRect(0, y0, w, hh); ui.fillStyle(0x6a3a14, 1); ui.fillRect(0, y0, w, 2); ui.fillRect(0, y0 + hh - 2, w, 2);
      flat.forEach(([s, size, c], i) => {
        const ly = y0 + 12 + i * 24 + (i ? 6 : 0);
        if (i === hiFlat) { ui.fillStyle(0xe8b830, 0.16); ui.fillRect(w / 2 - Math.min(180, w / 2 - 16), ly - 4, Math.min(360, w - 32), 18); }
        this.text('h', s, w / 2, ly, size, c, 'center', 2);
      });
    };
    // while you watch a match you're out of: one small strip under the HUD, so the feed stays visible
    const strip = (head, col) => {
      const fp = players.find(p => p.id === watchId && p.s === 'in'), y0 = STRIP_Y;
      ui.fillStyle(0x0e0a06, 0.82); ui.fillRect(0, y0, w, STRIP_H); ui.fillStyle(0x6a3a14, 1); ui.fillRect(0, y0, w, 1); ui.fillRect(0, y0 + STRIP_H - 2, w, 2);
      const sSc = w >= 540 ? 2 : 1;
      this.text('h', head + (fp ? `  WATCHING ${clean(fp.name)}` : ''), w / 2, y0 + (sSc === 2 ? 6 : 8), sSc, col, 'center', 2);
      this.text('h', st.next > 0 ? `NEXT MATCH IN ${st.next}S` : 'WATCHING UNTIL NEXT MATCH', w / 2, y0 + (sSc === 2 ? 22 : 20), 1, '#a89f8e', 'center', 2);
    };
    const settled = st.phase === 'live' && self.s !== 'in' && (self.s === 'spec' || now - (this.leftT ?? -1e9) > 2500);
    const soon = st.next > 0 ? [[`NEXT MATCH IN ${st.next}S`, 2, '#a89f8e']] : [['WATCHING UNTIL NEXT MATCH', 1, '#a89f8e']];
    if (st.phase === 'lobby') {
      const ls = [['PICK YOUR MISSION', 3, '#e8b830'], [`AUTO-LAUNCH IN ${st.next}S`, 2, '#ffd27a'], [`STASH: ${stash} SALVAGE   ARCHIVE: ${archive.length}/${S.RELICS.length}`, 1, '#bfe8ff']];
      msg(ls);
    }
    else if (st.phase === 'over') {
      // as many rows as fit comfortably above the build picker with breathing room; you're always on it
      const lines = Math.floor(((this.barTop ?? h) - bandY - 42) / 24), fit = Math.max(2, Math.min(7, lines - 3));   // title, header, footer
      const ranked = players.filter(p => p.place).sort((a, b) => b.score - a.score || a.place - b.place);   // by score: bounties plus salvage got out
      let shownRows = ranked.slice(0, fit);
      if (!shownRows.some(p => p.id === me) && ranked.some(p => p.id === me)) shownRows = [...ranked.slice(0, fit - 1), ranked.find(p => p.id === me)];
      const rows = shownRows
        .map(p => [`${ranked.indexOf(p) + 1}. ${clean(p.name)}  ${p.score} PTS  ${p.kills}K`, 2, p.id === me ? '#ffffff' : p.color]);
      const meIdx = shownRows.findIndex(p => p.id === me);
      const top = ranked[0] && ranked[0].score > 0 ? ranked[0] : null;
      msg([
        [top && top.id === me ? 'YOU WON THE MATCH!' : top ? `${clean(top.name)} WINS` : 'MATCH OVER', 3, top && top.id === me ? '#8ce36a' : '#e8b830'],
        ['RANK   PILOT   SCORE   KILLS', 1, '#8a8070'],
        ...rows,
        [`NEXT LAUNCH IN ${st.over}S - PICK LOADOUT BELOW`, 1, '#ffd27a'],
      ], meIdx >= 0 ? meIdx + 2 : -1);
    } else if (settled) strip(self.s === 'dead' ? `RIG DOWN  SCORE ${self.score}` : self.s === 'out' ? `EXTRACTED  +${self.salvage}` : 'MATCH IN PROGRESS', self.s === 'dead' ? '#ff5a3a' : self.s === 'out' ? '#8ce36a' : '#e8b830');
    else if (self.s === 'dead') msg([['RIG DESTROYED', 4, '#ff5a3a'], [`SCORE ${self.score}  ${self.kills} ${self.kills === 1 ? 'KILL' : 'KILLS'}`, 2, '#ffd27a'], [`DOWNED BY ${clean(self.killer)}`, 2, '#e8dcc0'], ['DROPPED SALVAGE LOST (SAFE POCKET KEPT)', 1, '#a89f8e'], ...(this.pocket ? [[this.pocket, 1, '#8ce36a']] : []), ...soon]);
    else if (self.s === 'out') msg([['EXTRACTED!', 4, '#8ce36a'], [`+${payout ? payout.pay : self.salvage} SALVAGE BANKED`, 2, '#e8b830'],
      ...(payout ? payout.notes.map(([t, c]) => [t, 1, c]) : []),
      ...soon]);
    else if (self.s === 'spec') msg([['MATCH IN PROGRESS', 3, '#e8b830'], ...soon]);
    if ((self.s === 'dead' || self.s === 'out') && !localStorage.rheard) localStorage.rheard = '1';   // (after this frame: the first life's lines still show)

    // clear thumb-stick labels on mobile when sticks are at rest
    if (live && TOUCH) {
      const { lx, rx, y: sy } = stickAt(w, h);
      if (!mv.dx && !mv.dy) this.text('h', 'MOVE', lx, sy + 28, 2, '#e8c896', 'center');
      if (!aiming && aimA === null) {
        ui.fillStyle(0xfff3cf, 1); ui.fillRect(rx - 9, sy - 1, 7, 2); ui.fillRect(rx + 3, sy - 1, 7, 2); ui.fillRect(rx - 1, sy - 9, 2, 7); ui.fillRect(rx - 1, sy + 3, 2, 7);
        this.text('h', 'AIM', rx, sy + 28, 2, '#ffd27a', 'center');
      }
    }
  }
}

// ---------- the sticks: two Rex virtual joysticks, fixed in the bottom corners, drawn over the game ----------
// Their own scene, whose camera shows screen (CSS) pixels, so a thumb's position needs no converting.
// Left: move (how far you push is how fast). Right: drag to aim; the gun fires while the aim is locked on something.
const STICK_R = 56, STICK_IN = 24, STICK_UP = 40, DASH_R = 26;   // stick radius; its gap from the side and from the bottom; dash button radius
// dash sits tucked up-left of the right stick (~89 px away, top at h - 162 so it clears #offer at 168 px)
const stickAt = (w, h) => {
  const lx = STICK_IN + STICK_R, rx = w - STICK_IN - STICK_R, y = h - STICK_UP - STICK_R;
  return { lx, rx, y, top: h - STICK_UP - 2 * STICK_R, dx: Math.max(lx + 80, rx - 80), dy: y - 40 };
};
// a circle (filled or not) with a stroke centred on its edge, baked once into a Phaser texture via Graphics.generateTexture
function ring(scene, r, fill, fa, lw, stroke, sa) {
  const key = `ring${r}-${fill}-${fa}-${lw}-${stroke}-${sa}`;
  if (!scene.textures.exists(key)) {
    const S = 2 * Math.ceil(r + lw) + 2, c = S / 2;
    const g = scene.make.graphics({ add: false });
    if (fill !== null) g.fillStyle(fill, fa).fillCircle(c, c, r);
    g.lineStyle(lw, stroke, sa).strokeCircle(c, c, r);
    g.generateTexture(key, S, S);
    g.destroy();
  }
  return scene.add.image(0, 0, key);
}

class Sticks extends Phaser.Scene {
  constructor() { super({ key: 'sticks', active: true }); }
  create() {
    if (!TOUCH) return;
    const stick = (fill, thumb, forceMin = 0) => new VirtualJoyStick(this, { radius: STICK_R, forceMin,
      base: ring(this, STICK_R, fill, 0.16, 3, fill, 0.4), thumb: ring(this, 24, thumb, 0.4, 3, thumb, 0.9) });   // see-through: a sentry or rig under your thumb still shows
    this.move = stick(0xe8c896, 0xe8b830);
    this.move.on('update', () => {
      const s = Math.max(STICK_R, this.move.force);
      mv.dx = this.move.force ? this.move.forceX / s : 0; mv.dy = this.move.force ? this.move.forceY / s : 0;
    });
    this.aim = stick(0xff7850, 0xff5a3a, STICK_R * DEAD);
    this.aim.on('pointerdown', () => { aiming = false; });
    this.aim.on('update', () => {
      // a drag past forceMin aims (and the gun fires while that aim is locked on something)
      if (this.aim.pointer && !this.aim.noKey) { aiming = true; aimA = this.aim.rotation; }
    });
    this.aim.on('pointerup', () => {   // letting go: the gun holds that way a moment (facing() notes when)
      if (aiming) facing();
      aiming = false; aimA = null;
    });
    // dedicated dash button tucked up-left of the right stick: fires immediately on pointerdown, with a generous hit circle
    this.dash = ring(this, DASH_R, 0x3ddbd9, 0.22, 3, 0x7fe0ff, 0.85);
    const hr = this.dash.width / 2;
    this.dash.setInteractive(new Phaser.Geom.Circle(hr, hr, DASH_R + 6), Phaser.Geom.Circle.Contains);
    this.dash.on('pointerdown', () => { const self = meState(); if (self && self.s === 'in') dashQueued = true; });
    this.dashGfx = this.add.graphics(); this.dashKey = '';
    this.rlGfx = this.add.graphics().setDepth(10); this.rlKey = '';
    this.place(); this.scale.on('resize', () => this.place());
  }
  place() {   // after the game's own resize: the camera shows CSS pixels, the sticks sit in the corners
    const w = screenW(), h = screenH(), dpr = resOf();
    this.cameras.main.setSize(this.scale.width, this.scale.height).setOrigin(0, 0).setZoom(dpr).setScroll(0, 0);
    const at = stickAt(w, h); this.move.setPosition(at.lx, at.y); this.aim.setPosition(at.rx, at.y); this.dash.setPosition(at.dx, at.dy); this.at = at; this.rlKey = ''; this.dashKey = '';
  }
  update() {   // only while your drone is in the field (the build picker and results need the screen)
    if (!this.move) return;
    const self = meState(), on = !!(self && self.s === 'in');
    if (this.move.visible !== on) {
      this.move.visible = on; this.aim.visible = on; this.dash.visible = on; this.dashGfx.setVisible(on);
      if (!on) { mv.dx = mv.dy = 0; aimA = null; aiming = false; autoFire = false; dashQueued = false; this.rlGfx.clear(); this.rlKey = ''; this.dashGfx.clear(); this.dashKey = ''; }
    }
    if (!on) return;
    const f = dashCd > 0 ? 1 - dashCd / S.DASH.cd : (self.dashCd ? self.dashCd / 100 : 1), ready = f >= 1;
    const dKey = ready ? 'ok' : String(Math.round(f * 36));
    if (dKey !== this.dashKey) {
      this.dashKey = dKey;
      this.dash.setAlpha(ready ? 1 : 0.35);
      const g = this.dashGfx.clear(), cx = this.dash.x, cy = this.dash.y;
      // crisp double-chevron (>>) icon inside the button
      g.fillStyle(ready ? 0xe8ffff : 0x7fe0ff, ready ? 0.95 : 0.45);
      for (const ox of [-6, 2]) for (let i = -5; i <= 5; i++) g.fillRect(Math.round(cx + ox + (5 - Math.abs(i))), Math.round(cy + i), 2, 1);
      // cooldown arc sweeping clockwise from 12 o'clock while recharging
      if (!ready) {
        g.lineStyle(3, 0x7fe0ff, 0.9);
        g.beginPath(); g.arc(cx, cy, DASH_R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f, false); g.strokePath();
      }
    }
    if (!this.at) return;
    const rl = self.rl || 0, W = GEAR[self.weapon], low = !rl && W && W.mag && self.ammo <= Math.max(1, Math.ceil(W.mag / 4));
    const key = rl ? `r${rl}` : low ? 'low' : '';
    if (key === this.rlKey) return;
    this.rlKey = key; this.rlGfx.clear();
    const { rx, y } = this.at;
    if (rl > 0) {   // reload progress arc around the aim stick
      this.rlGfx.lineStyle(4, 0x0b0a08, 0.55); this.rlGfx.strokeCircle(rx, y, STICK_R + 6);
      this.rlGfx.lineStyle(3, 0xffd27a, 0.95); this.rlGfx.beginPath();
      this.rlGfx.arc(rx, y, STICK_R + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (rl / 100), false);
      this.rlGfx.strokePath();
    } else if (low) {   // low-ammo warning ring around the aim stick
      this.rlGfx.lineStyle(2.5, 0xff8a3a, 0.65); this.rlGfx.strokeCircle(rx, y, STICK_R + 5);
    }
  }
}

// ---------- the archive: what you got out, what it pays, what it unlocks ----------
let payout = null;   // what your last extraction paid, for the EXTRACTED screen
// you got out with salvage, relics, named materials, and Seal Cores: into the stash, archive, and buyer standing.
// Buyer standing raises payouts; named materials pay a bonus (and standing) to the buyer who wants them
function bank(salvage, got, gotMats = [], flew = side, pocket = false, gotCores = 0) {   // pocket: kept by the safe pocket going down (no daily double, no streak)
  const notes = [], had = rewards(), before = archive.length, rk = S.standingRank(standing[flew]), buyer = S.BUYERS[flew] || S.BUYERS.human;
  let pay = Math.round(salvage * rk.pay);
  if (had.has('pockets')) pay = Math.round(pay * S.PERKS.pockets.pay);
  if (!pocket && bonusDay !== today() && pay) { bonusDay = today(); pay *= 2; notes.push(['FIRST OUT TODAY: SALVAGE X2', '#ffd27a']); }
  if (gotCores > 0) { cores += gotCores; notes.push([`+${gotCores} SEAL CORE${gotCores > 1 ? 'S' : ''}`, '#7fe0ff']); }
  let repGain = pocket ? 0 : S.STANDING_REP.extract;
  for (const mId of gotMats || []) {
    const m = S.MATERIALS[mId]; if (!m) continue;
    const val = Math.round(S.matPay(mId, flew) * rk.pay * (had.has('pockets') ? S.PERKS.pockets.pay : 1));
    pay += val;
    const bonus = m.buyer === flew ? ` (${buyer.name} BONUS)` : '';
    notes.push([`${m.name}: +${val}${bonus}`, m.color]);
    repGain += S.matRep(mId, flew);
  }
  for (const r of got) {
    const theirs = ownerOf(r) === flew, opens = theirs && !read.has(r); if (theirs) read.add(r);
    if (archive.includes(r)) { pay += S.DUPE_PAY; notes.push([opens ? `${r}: STORY OPENED, +${S.DUPE_PAY}` : `${r}: HAVE IT, +${S.DUPE_PAY}`, '#bfe8ff']); }
    else {
      archive.push(r); notes.push([theirs ? `NEW IN ARCHIVE: ${r}` : `NEW IN ARCHIVE: ${r} (A ${ownerOf(r) === 'visitor' ? 'VISITOR' : 'HUMAN'} THING)`, '#bfe8ff']);
      const set = S.ARCHIVE.find(a => a.relics.includes(r));
      if (set.relics.every(x => archive.includes(x))) { const dn = L.docsForSet(set.name).length; notes.push([`SET ${set.name} DONE: ${rewardName(set.reward)} + ${dn} FILES UNLOCKED`, '#8ce36a']); }
    }
    if (r === S.wantedOn(today())) { pay += S.DUPE_PAY * S.WANTED_PAY; notes.push([`WANTED TODAY! +${S.DUPE_PAY * S.WANTED_PAY}`, '#ffd27a']); }
  }
  if (L.DOCUMENTS.some(d => d.minRelics && before < d.minRelics && archive.length >= d.minRelics)) notes.push(['MAST FILE OPENED IN ARCHIVE', '#ffd27a']);
  if (repGain > 0) {
    const rep = addStanding(flew, repGain);
    if (rep && rep.rankedUp) notes.push([`STANDING UP: ${buyer.name} R${rep.rank.level} ${rep.rank.name}`, '#ffbf3f']);
  }
  if (!pocket && lastDay !== today()) { streak = lastDay === yesterday() ? streak + 1 : 1; lastDay = today(); if (streak > 1) notes.push([`${streak}-DAY STREAK`, '#e8b830']); }
  stash += pay; saveStash(); pickBuild(build);
  if (room && got.length) room.send('have', { relics: archive });
  return { pay, cores: gotCores, notes };
}
const rewardName = id => { const b = S.BUILDS[id]; return b ? (b.twin ? `${b.name} / ${S.BUILDS[b.twin].name}` : b.name) : S.PERKS[id].name; };   // a build unlocks with its twin
const archiveEl = document.getElementById('archive');
// a relic you have: its name, and under it its story (tap to read), if you've got it out for the side it belongs to
const relicNote = r => {
  const v = ownerOf(r) === 'visitor', who = v ? 'VISITOR' : 'HUMAN';
  return html`<details><summary><span>${r}</span><span class="side-tag${v ? ' v' : ''}">${who}</span></summary>${read.has(r)
    ? html`<p class="rd"><b>${who}:</b> ${L.RELIC_NOTES[r].story}</p>`
    : html`<p class="rd no"><b>${who}:</b> ? ? ? Only the ${v ? 'Visitors' : 'humans'} know what this is. Get one out for them to hear its story.</p>`}</details>`;
};
// a long lore document unlocked by completing its relic set of four (or reaching its relic milestone)
const docNote = d => {
  const tag = d.side === 'visitor' ? 'VISITOR' : d.side === 'seal' ? 'SEAL' : 'HUMAN';
  return html`<details class="doc">
    <summary><span><em class="tag ${d.side}">${tag}</em>${d.title}</span></summary>
    ${d.note ? html`<p class="dnote">${d.note}</p>` : nothing}
    ${d.body.map(p => html`<p class="dbody">${p}</p>`)}
  </details>`;
};
function buyPlate() {
  const next = S.PLATING[plate];
  if (!next || stash < next.cost) return;
  stash -= next.cost; plate++; saveStash(); pickBuild(build);
  if (room) room.send('plate', { lvl: plate });
  openArchive();
}
function openArchive() {
  const scroll = archiveEl.scrollTop;
  const want = S.wantedOn(today()), next = S.PLATING[plate];
  const pct = Math.round(100 * archive.length / S.RELICS.length);
  const mastDocs = L.DOCUMENTS.filter(d => d.minRelics);
  const openDocs = S.setsDone(archive).reduce((sum, s) => sum + L.docsForSet(s.name).length, 0) + mastDocs.filter(d => archive.length >= d.minRelics).length;
  render(html`<div class="arch-inner">
    <div class="arch-head">
      <div class="arch-title">
        <h2>ARMOR &amp; ARCHIVE <small>${archive.length}/${S.RELICS.length} RELICS · ${openDocs}/${L.DOCUMENTS.length} FILES</small></h2>
        <div class="arch-prog"><i style="width:${pct}%"></i></div>
      </div>
      <button class="x" aria-label="Close" @pointerdown=${tap(() => { archiveEl.style.display = 'none'; })}>✕ DONE</button>
    </div>
    <div class="arch-top">
      <div class="arch-card plate-card">
        <div class="plate-head"><b>1. PERMANENT ARMOR (${plate}/${S.PLATING.length})</b><span>+${S.platingAr(plate)} START</span></div>
        <p>Start every match with extra armor. Bought permanently with salvage.</p>
        <div class="plate-pips">${S.PLATING.map((pl, idx) => html`<div class="plate-pip ${idx < plate ? 'on' : ''}">+${pl.ar} ARMOR</div>`)}</div>
        ${next ? html`<button class="buy" ?disabled=${stash < next.cost} @pointerdown=${tap(buyPlate)}>BUY +${next.ar - S.platingAr(plate)} ARMOR · ${next.cost} SALVAGE</button>` : html`<span class="stat-pill green" style="text-align:center">MAX ARMOR UNLOCKED</span>`}
      </div>
      <div class="arch-card">
        <div class="want-bar">DAILY BONUS RELIC: ${want} (+${S.DUPE_PAY * S.WANTED_PAY})</div>
        <p>Crack blue vaults in a match and extract relics to unlock new rigs, perks, and sealed files forever. Duplicates pay ${S.DUPE_PAY} salvage.</p>
        <div class="stats-row">
          <span class="stat-pill gold">STASH: ${stash} SALVAGE</span>
          ${streakNow() ? html`<span class="stat-pill gold">${streakNow()}-DAY STREAK</span>` : nothing}
          ${bonusDay !== today() ? html`<span class="stat-pill green">FIRST EXTRACT TODAY: 2× SALVAGE</span>` : nothing}
        </div>
      </div>
    </div>
    <div class="sec-hd">2. RELIC SETS <span>Collect 4 in a set to unlock its rig or perk</span></div>
    <div class="arch-grid">
      ${S.ARCHIVE.map(a => {
        const n = a.relics.filter(r => archive.includes(r)).length, done = n === 4, docs = L.docsForSet(a.name);
        return html`<div class="set ${done ? 'done' : ''}">
          <div class="set-head"><b>${a.name}</b><span class="cnt">${n}/4</span></div>
          <div class="pips">${[0, 1, 2, 3].map(i => html`<i class=${i < n ? 'on' : ''}></i>`)}</div>
          <i class="rew">${done ? '✓ UNLOCKED' : 'UNLOCKS'}: ${rewardName(a.reward)}${S.PERKS[a.reward] ? ` (${S.PERKS[a.reward].desc})` : ''}</i>
          <div class="relics-wrap">${a.relics.map(r => (archive.includes(r) ? relicNote(r) : html`<span class="no">? ? ?</span>`))}</div>
          ${done ? html`<div class="docs">${docs.map(docNote)}</div>` : html`<span class="doc-lock">SEALED FILES (${docs.length}): COMPLETE ${a.name} TO OPEN</span>`}
        </div>`;
      })}
      <div class="set">
        <div class="set-head"><b>BUYER STANDING</b></div>
        <i class="rew">HIGHER RANKS RAISE PAY &amp; CUT RIG COSTS</i>
        ${['human', 'visitor'].map(sd => {
          const b = S.BUYERS[sd], r = S.standingRank(standing[sd]);
          const perks = [r.pay > 1 && `+${Math.round((r.pay - 1) * 100)}% PAY`, r.discount > 0 && `-${Math.round(r.discount * 100)}% BUILDS`].filter(Boolean).join(', ') || 'BASE TERMS';
          const prog = r.next ? `${r.pts}/${r.next} TO ${r.nextName}` : 'MAX RANK';
          return html`<div style="font-size:11px;color:#bfe8ff">${b.name} (${b.org}): R${r.level} ${r.name} · ${perks} · ${prog}</div>`;
        })}
      </div>
      ${mastDocs.length ? html`<div class="set">
        <div class="set-head"><b>NORTH MAST FILES</b></div>
        <i class="rew">UNLOCKED BY TOTAL RELICS COLLECTED</i>
        ${mastDocs.map(d => (archive.length >= d.minRelics ? docNote(d) : html`<span class="doc-lock">SEALED FILE: REACH ${d.minRelics} RELICS TO OPEN</span>`))}
      </div>` : nothing}
      <div class="set" style="grid-column:1/-1">
        <div class="set-head"><b>GUNS &amp; ATTACHMENTS</b></div>
        <i class="rew">TAP ANY GUN OR MOD FOR DETAILS</i>
        ${Object.entries(GEAR).filter(([, g]) => g.slot === 'weapon').map(([k, g]) => {
          const ts = S.traitsOf(k).map(t => t.tag).join(', ');
          return html`<details><summary style="color:${g.color}"><span>${g.name} (${g.make === 'visitor' ? 'VISITOR' : 'HUMAN'}${ts ? ` · ${ts}` : ''})</span></summary><p class="rd">${L.GUN_NOTES[k] || g.desc}</p></details>`;
        })}
        ${S.MOD_IDS.map(id => {
          const m = S.MODS[id];
          return html`<details><summary style="color:${m.color}"><span>MOD: ${m.name} (${m.cost}S)</span></summary><p class="rd"><b>${m.desc}.</b> ${L.MOD_NOTES[id] || ''}</p></details>`;
        })}
      </div>
    </div>
  </div>`, archiveEl);
  archiveEl.style.display = 'block';
  archiveEl.scrollTop = scroll;
}
document.getElementById('open-archive').addEventListener('click', openArchive);

// ---------- the Workshop (ARC Raiders Stash/Crafting + Destiny 2 Mod Energy & Masterworking) ----------
const workshopEl = document.getElementById('workshop');
let wsTab = 'loadout';
const gearBrief = (id, tier) => {
  const g = S.gearStats(id, tier); if (!g) return '';
  if (g.slot === 'weapon') return `DMG ${g.dmg}${g.pellets ? `x${g.pellets}` : ''} · MAG ${g.mag} · RNG ${g.range} · ${g.desc}${tier === 3 ? ' · +15 HP/KILL' : ''}`;
  if (g.slot === 'armor') {
    const extra = g.desc.replace(/^\+\d+\s+ARMOR(?:[,\s]+(?:BUT\s+)?)?/i, '').trim();
    const parts = [`+${g.ar} ARMOR`];
    if (g.move) parts.push(`${g.move > 0 ? '+' : ''}${Math.round(g.move * 100)}% SPD`);
    if (extra && !/^(?:SLOWER|MUCH FASTER|FASTEST)$/i.test(extra)) parts.push(extra);
    if (tier === 3) parts.push('-20% FLINCH');
    return parts.join(' · ');
  }
  return `${g.desc}${tier > 1 ? ` (${S.GEAR_TIERS[tier].name} BOOST)` : ''}`;
};
function openWorkshop(tab = wsTab) {
  const prevTab = wsTab, prevScroll = workshopEl.style.display === 'block' && tab === prevTab ? workshopEl.scrollTop : 0;
  wsTab = tab; cleanLoadout();
  const capE = S.energyOf(bench), usedE = activeRigMods.reduce((s, m) => s + (S.RIG_MODS[m] ? S.RIG_MODS[m].cost : 0), 0);
  const nextBench = S.ENERGY_LEVELS[bench + 1], nextPlate = S.PLATING[plate];
  const commit = () => { saveStash(); syncRigToRoom(); pickBuild(build); openWorkshop(wsTab); };
  const actMode = on => () => { useStash = on; commit(); };
  const actUnequip = sl => () => { loadout[sl] = ''; if (!SLOTS.some(s => loadout[s])) useStash = false; commit(); };
  const actEquip = uid => () => {
    const it = lockerByUid(uid); if (!it) return;
    const sl = GEAR[it.id].slot;
    if (loadout[sl] === it.uid) { loadout[sl] = ''; if (!SLOTS.some(s => loadout[s])) useStash = false; }
    else { loadout[sl] = it.uid; useStash = true; }
    commit();
  };
  const actUp = uid => () => {
    const it = lockerByUid(uid), up = it && S.upgradeCost(it.tier);
    if (!up || stash < up.salvage || cores < up.cores) return;
    stash -= up.salvage; cores -= up.cores; it.tier++; sfx('pickup'); commit();
  };
  const actDismantle = uid => () => {
    const idx = locker.findIndex(x => x.uid === uid); if (idx < 0) return;
    const it = locker[idx], rec = S.dismantleOf(it.id, it.tier);
    locker.splice(idx, 1); stash += rec.salvage; cores += rec.cores;
    for (const sl of SLOTS) if (loadout[sl] === it.uid) loadout[sl] = '';
    if (!SLOTS.some(sl => loadout[sl])) useStash = false;
    sfx('pickup', 0.7); commit();
  };
  const actCraft = id => () => {
    const cost = S.craftCost(id);
    if (!cost || !hasBlueprint(id) || locker.length >= S.STASH_MAX || stash < cost.salvage || cores < cost.cores) return;
    stash -= cost.salvage; cores -= cost.cores;
    locker.push({ uid: mkUid(), id, tier: 1 }); sfx('pickup'); commit();
  };
  const actMod = id => () => {
    if (!ownedRigMods.has(id)) return;
    if (activeRigMods.includes(id)) activeRigMods = activeRigMods.filter(m => m !== id);
    else activeRigMods = S.validRigMods([...activeRigMods, id], bench);
    commit();
  };
  const actBuyMod = id => () => {
    const m = S.RIG_MODS[id]; if (!m || !m.unlock || ownedRigMods.has(id) || stash < m.unlock.salvage || cores < m.unlock.cores) return;
    stash -= m.unlock.salvage; cores -= m.unlock.cores; ownedRigMods.add(id); sfx('pickup'); commit();
  };
  const actBench = () => {
    const nb = S.ENERGY_LEVELS[bench + 1]; if (!nb || stash < nb.salvage || cores < nb.cores) return;
    stash -= nb.salvage; cores -= nb.cores; bench++; sfx('pickup'); commit();
  };
  const actPlate = () => {
    const np = S.PLATING[plate]; if (!np || stash < np.cost) return;
    stash -= np.cost; plate++; if (room) room.send('plate', { lvl: plate }); sfx('pickup'); commit();
  };

  let body;
  if (wsTab === 'loadout') {
    const ac = activeCarry();
    body = html`
      <div class="sec">LAUNCH LOADOUT</div>
      <div class="card${useStash && ac.kit ? ' on' : ''}">
        <b>${useStash && ac.kit ? 'STASH LOADOUT ACTIVE (0 SALVAGE LAUNCH)' : 'FRAME BUILD KIT ACTIVE'}</b>
        <i>${useStash && ac.kit ? 'Bringing Locker gear in. Lost on death; returned to Locker on extraction. Your Frame Aspect still applies.' : 'Using your selected Frame starter kit. Equip items from your Stash to risk custom/upgraded gear.'}</i>
        <div class="row">
          <button class="${!useStash || !ac.kit ? 'ok' : 'alt'}" @click=${actMode(false)}>BUILD KIT</button>
          <button class="${useStash && ac.kit ? 'ok' : 'alt'}" ?disabled=${!SLOTS.some(sl => loadout[sl])} @click=${actMode(true)}>STASH LOADOUT</button>
        </div>
        ${SLOTS.map(sl => {
          const it = lockerByUid(loadout[sl]), g = it && GEAR[it.id];
          return html`<div class="row" style="justify-content:space-between;border-top:1px solid #2a2018;padding-top:4px">
            <span><b style="display:inline;color:#a89f8e">${sl.toUpperCase()}:</b> ${g ? html`<span style="color:${it.tier === 3 ? '#ffd23f' : g.color}">${g.name}${tierShort(it.tier)}</span>` : html`<span style="color:#6a6052">FRAME DEFAULT</span>`}</span>
            ${it ? html`<button class="alt" @click=${actUnequip(sl)}>REMOVE</button>` : html`<button class="alt" @click=${() => openWorkshop('stash')}>PICK</button>`}
          </div>`;
        })}
      </div>
      <div class="sec">RIG COMBAT MODS (${activeRigMods.length}/${S.MAX_RIG_MODS} SLOTS · ${usedE}/${capE} ENERGY)</div>
      <div class="ebar">${Array.from({ length: capE }, (_, i) => html`<span class="${i < usedE ? 'on' : ''}"></span>`)}</div>
      ${S.RIG_MOD_IDS.map(id => {
        const m = S.RIG_MODS[id], owned = ownedRigMods.has(id), on = activeRigMods.includes(id);
        const fits = on || (activeRigMods.length < S.MAX_RIG_MODS && usedE + m.cost <= capE);
        const canBuy = m.unlock && stash >= m.unlock.salvage && cores >= m.unlock.cores;
        return html`<div class="card${on ? ' on' : ''}">
          <b>${m.name}<span class="tag" style="color:#7fe0ff">${m.cost}E</span></b>
          <i>${m.desc}</i>
          <div class="row">${owned
            ? html`<button class="${on ? 'ok' : 'alt'}" ?disabled=${!fits} @click=${actMod(id)}>${on ? 'SOCKETED (TAP TO REMOVE)' : fits ? 'SOCKET MOD' : 'NEED ENERGY / SLOT'}</button>`
            : html`<button ?disabled=${!canBuy} @click=${actBuyMod(id)}>UNLOCK: ${m.unlock.salvage}S + ${m.unlock.cores}C</button>`}
          </div>
        </div>`;
      })}
      <div class="sec">PERMANENT RIG UPGRADES</div>
      <div class="card"><b>RIG ENERGY CORE (${capE} ENERGY)</b><i>PERMANENT MOD CAPACITY (NEVER LOST ON DEATH)</i>
        <div class="row">${nextBench ? html`<button ?disabled=${stash < nextBench.salvage || cores < nextBench.cores} @click=${actBench}>UPGRADE TO ${nextBench.cap}E: ${nextBench.salvage}S + ${nextBench.cores}C</button>` : html`<span style="color:#8ce36a">MAX ENERGY (10E)</span>`}</div>
      </div>
      <div class="card"><b>CHASSIS PLATING (${plate}/${S.PLATING.length})</b><i>PERMANENT STARTING ARMOR: +${S.platingAr(plate)}</i>
        <div class="row">${nextPlate ? html`<button ?disabled=${stash < nextPlate.cost} @click=${actPlate}>+${nextPlate.ar - S.platingAr(plate)} ARMOR: ${nextPlate.cost}S</button>` : html`<span style="color:#8ce36a">MAX PLATING (+30)</span>`}</div>
      </div>
    `;
  } else if (wsTab === 'stash') {
    const sorted = [...locker].sort((a, b) => SLOTS.indexOf(GEAR[a.id].slot) - SLOTS.indexOf(GEAR[b.id].slot) || b.tier - a.tier || a.id.localeCompare(b.id));
    body = html`
      <p>Extracted &amp; crafted gear lives here (${locker.length}/${S.STASH_MAX}). Upgrade favorites to Mk II or Mk III Masterwork, or dismantle spares for Salvage &amp; Seal Cores.</p>
      ${!sorted.length ? html`<div class="card"><b>LOCKER EMPTY</b><i>Extract with gear from the city, or craft Mk I gear in the CRAFT tab.</i></div>` : sorted.map(it => {
        const g = GEAR[it.id], eq = loadout[g.slot] === it.uid, up = S.upgradeCost(it.tier), rec = S.dismantleOf(it.id, it.tier);
        const tInfo = S.GEAR_TIERS[it.tier], cls = it.tier === 3 ? ' mw' : it.tier === 2 ? ' mk2' : '';
        return html`<div class="card${cls}${eq ? ' on' : ''}">
          <b style="color:${it.tier === 3 ? '#ffd23f' : g.color}">${g.name}<span class="tag" style="color:${tInfo.color}">${tInfo.name}${it.tier === 3 ? ' ★' : ''}</span><span class="tag" style="color:#a89f8e">${g.slot.toUpperCase()}</span></b>
          <i>${gearBrief(it.id, it.tier)}</i>
          <div class="row">
            <button class="${eq ? 'ok' : 'alt'}" @click=${actEquip(it.uid)}>${eq ? 'EQUIPPED' : 'EQUIP'}</button>
            ${up ? html`<button ?disabled=${stash < up.salvage || cores < up.cores} @click=${actUp(it.uid)}>UPGRADE ${S.GEAR_TIERS[it.tier + 1].name}: ${up.salvage}S+${up.cores}C</button>` : html`<span style="color:#ffd23f;font-size:11px">★ MASTERWORKED</span>`}
            <button class="danger" @click=${actDismantle(it.uid)}>DISMANTLE (+${rec.salvage}S${rec.cores ? `+${rec.cores}C` : ''})</button>
          </div>
        </div>`;
      })}
    `;
  } else {
    body = html`
      <p>Craft Mk I gear into your Locker using Salvage &amp; Seal Cores (dropped by Seal sentries &amp; vaults). Extract with any piece of gear once to learn its Blueprint permanently.</p>
      ${SLOTS.map(sl => {
        const list = Object.keys(GEAR).filter(id => GEAR[id].slot === sl && !S.SIDEARMS.includes(id));
        return html`
          <div class="sec">${sl.toUpperCase()} BLUEPRINTS</div>
          ${list.map(id => {
            const g = GEAR[id], known = hasBlueprint(id), cost = S.craftCost(id), full = locker.length >= S.STASH_MAX;
            const can = known && !full && stash >= cost.salvage && cores >= cost.cores;
            return html`<div class="card" style="${known ? '' : 'opacity:0.5;border-style:dashed'}">
              <b style="color:${g.color}">${g.name}${g.make === 'visitor' ? html`<span class="tag" style="color:#7ff0c8">VISITOR</span>` : nothing}</b>
              <i>${gearBrief(id, 1)}</i>
              <div class="row">${known
                ? html`<button ?disabled=${!can} @click=${actCraft(id)}>${full ? 'LOCKER FULL' : `CRAFT MK I: ${cost.salvage}S + ${cost.cores}C`}</button>`
                : html`<span style="color:#8a8070;font-size:11px">EXTRACT ONCE TO LEARN BLUEPRINT</span>`}
              </div>
            </div>`;
          })}
        `;
      })}
    `;
  }

  render(html`<div class="ws-inner">
    <div class="ws-head"><h2>WORKSHOP</h2><button class="x" aria-label="Close" @click=${() => { workshopEl.style.display = 'none'; }}>✕</button></div>
    <div class="res">SALVAGE <b>${stash}</b> · SEAL CORES <b class="c">${cores}</b> · LOCKER <b>${locker.length}/${S.STASH_MAX}</b> · ENERGY <b class="c">${usedE}/${capE}E</b></div>
    <div class="tabs">
      <button class="${wsTab === 'loadout' ? 'on' : ''}" @click=${() => openWorkshop('loadout')}>LOADOUT &amp; MODS</button>
      <button class="${wsTab === 'stash' ? 'on' : ''}" @click=${() => openWorkshop('stash')}>STASH (${locker.length})</button>
      <button class="${wsTab === 'craft' ? 'on' : ''}" @click=${() => openWorkshop('craft')}>CRAFT</button>
    </div>
    ${body}
  </div>`, workshopEl);
  workshopEl.style.display = 'block';
  workshopEl.scrollTop = prevScroll;
}
document.getElementById('open-workshop').addEventListener('click', () => openWorkshop('loadout'));

// leaving: out of the room and back to the join screen (the page reloads when the room is gone)
const leaveBtn = document.getElementById('leave');
leaveBtn.textContent = isMobile() ? '✕ EXIT' : '✕ EXIT [ESC]';
let leaving = false;
const leave = () => { leaving = true; leaveBtn.style.display = 'none'; if (room) { room.send('bye', {}); room.leave(true); } else location.reload(); };
leaveBtn.addEventListener('pointerdown', e => { e.preventDefault(); leave(); });
addEventListener('keydown', e => {
  if (e.code !== 'Escape') return;
  if (benchEl.style.display === 'block') { e.preventDefault(); benchEl.style.display = 'none'; return; }
  if (workshopEl.style.display === 'block') { e.preventDefault(); workshopEl.style.display = 'none'; return; }
  if (archiveEl.style.display === 'block') { e.preventDefault(); archiveEl.style.display = 'none'; return; }
  if (leaveBtn.style.display === 'block') leave();
});

// preload Rapier WASM while the user is on the join screen so clicking Play joins immediately
const physicsReady = S.initPhysics();

// ---------- joining: Colyseus finds (or makes) a room with space and keeps its state in sync ----------
document.getElementById('go').onclick = async () => {
  const name = document.getElementById('name').value.trim() || 'Raider';
  try { localStorage.rname = name; } catch {}
  document.getElementById('join').remove();
  const game = phaserGame = new Phaser.Game({
    type: Phaser.AUTO, parent: 'game', backgroundColor: '#16130f', pixelArt: true, roundPixels: true, banner: false,
    scale: { mode: Phaser.Scale.NONE, width: Math.round(screenW() * dpr), height: Math.round(screenH() * dpr), zoom: 1 / dpr },
    input: { keyboard: false, mouse: false, touch: TOUCH, gamepad: false, activePointers: 3 },   // touch: the Rex sticks
    scene: [Battle, Sticks],
  });
  try {
    ZZFX.audioContext.resume();   // sound can start now: this is a tap
    const client = new Client(location.origin);
    let anon = '', first = '';   // for the play log: a random id made up on this phone and the day it first played, nothing else
    try { anon = localStorage.ranon || (localStorage.ranon = Math.random().toString(36).slice(2, 14).padEnd(10, '0')); first = localStorage.rfirst || (localStorage.rfirst = today()); } catch {}
    const ac = activeCarry();
    const [, joined] = await Promise.all([
      physicsReady,
      client.joinOrCreate('battle', { name, build, side, job: job().id, have: archive, plate, bench, carry: ac.kit, carryTiers: ac.tiers, mods: modPick, rigMods: activeRigMods, anon, first, touch: TOUCH }),   // your picks come with you, in case you drop straight in
    ]);
    room = joined;
    startPrediction();
  } catch (e) {
    console.error(e);
    if (/FULL/.test(e && e.message)) {   // every game on this server is running and full: wait, then try again by itself
      const d = document.createElement('div'); d.textContent = 'EVERY LIFT IS BUSY. TRYING AGAIN...';
      d.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#e8d8a8;font:16px monospace;text-align:center;padding:24px;z-index:9';
      document.body.appendChild(d);
      try { sessionStorage.rjoin = '1'; } catch {}
      setTimeout(() => location.reload(), 8000); return;
    }
    setTimeout(() => location.reload(), 2000); return;
  }
  const scene = () => game.scene.getScene('battle');
  room.onMessage('you', d => { me = d.id; });
  // a deploy: this match plays on, then the room sends 'move' and the phone rejoins the new server by itself
  room.onMessage('update', () => { updating = true; });
  room.onMessage('move', () => { leaving = true; try { sessionStorage.rjoin = '1'; } catch {} location.reload(); });
  pickBuild(build); pickSide(side);   // tell the room the build and side you picked last time
  let wallsOf = -1;   // the city comes with the state: a new match number means new walls
  room.onStateChange(st => {
    const next = st.phase === 'live' ? st.match : st.match + 1;   // the match your next launch is in: its bounties
    if (next !== jobsOf || st.deal !== deal) { jobsOf = next; deal = st.deal; pickJob(jobs[side]); }
    if (st.match === wallsOf) return;
    wallsOf = st.match;
    const ws = st.walls.toArray().map(w => ({ x: w.x, y: w.y, w: w.w, h: w.h, k: w.k }));
    districts = st.districts ? st.districts.toArray().map(d => ({ x: d.x, y: d.y, k: d.k })) : [];
    buildPhysics(ws); const s = scene(); if (s && s.U) s.onWalls(ws); else walls = ws;
  });
  room.onMessage('ev', evs => { const s = scene(); if (s && s.U) s.onEvents(evs); });
  // you left (or the connection couldn't be got back): straight back to the join screen, once there's a network to load it from
  room.onLeave(() => {
    if (updating && !leaving) try { sessionStorage.rjoin = '1'; } catch {}   // the old server went before 'move' came: rejoin all the same
    setTimeout(() => { if (navigator.onLine === false) addEventListener('online', () => location.reload(), { once: true }); else location.reload(); }, leaving ? 0 : updating ? 1500 : 1000);
  });
  // the connection dropped (the phone put away, a tunnel): the SDK tries again for about as long as the server keeps
  // your rig (RECONNECT in server.js), and the feed shows the signal lost meanwhile. If it can't, onLeave above.
  room.reconnection.maxRetries = 10;
  room.onDrop(() => { linkDown = true; });
  room.onReconnect(() => { linkDown = false; heard = performance.now(); });
  room.onStateChange(() => { heard = performance.now(); });
};

// iOS freezes a page that's put away, and it can come back to a connection that's dead without having said so:
// nothing arrives and nothing works. While the page shows, the room is pinged every second; with no answer for a few
// seconds the connection is treated as dropped, the same way the SDK treats the phone going offline (it reconnects)
let heard = performance.now(), linkDown = false, updating = false;
// back from a move to the new server (see 'move' above): in again with the same name and picks, no tap needed
try { if (sessionStorage.rjoin && localStorage.rname) { delete sessionStorage.rjoin; setTimeout(() => document.getElementById('go').click()); addEventListener('pointerdown', () => ZZFX.audioContext.resume(), { once: true }); } } catch {}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { heard = performance.now(); return; }   // (a grace period on coming back)
  // put away: let go of the sticks here, and tell the room, or your rig would keep walking (and firing) the last way you pushed
  mv.dx = mv.dy = 0; aimA = null; aiming = false; autoFire = false;
  if (room && !linkDown) try { room.send('away', {}); } catch {}
  flushStash();
});
setInterval(() => {
  if (!room || document.hidden || linkDown || leaving || !room.connection) return;
  if (performance.now() - heard > 4000) { linkDown = true; room.connection.close(4010); return; }   // 4010: CloseCode.MAY_TRY_RECONNECT
  room.ping(() => { heard = performance.now(); });
}, 1000);

// for tests and the console: the room, which drone is yours, and where you're aiming
let phaserGame = null;
window.brakinglight = { get scene() { return phaserGame && phaserGame.scene.getScene('battle'); }, get room() { return room; }, get me() { return me; }, get aim() { return aimA; }, setAim(a) { mouseAim = false; mousePos.has = false; aimA = a; },   // play tests hold the aim stick this way (the gun fires on a lock, as for anyone)
   get predict() { return predict; }, corrections,
  get sticks() { const s = phaserGame && phaserGame.scene.getScene('sticks'); return s && s.move ? { r: STICK_R, move: { x: s.move.x, y: s.move.y }, aim: { x: s.aim.x, y: s.aim.y } } : null; } };
