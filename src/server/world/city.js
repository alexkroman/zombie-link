// Procedural city generation (districts & cover), Recast WASM initialization, and navmesh geometry.
import * as S from '../../shared/sim.js';
import { T } from './tuning.js';

let Recast = null;
export async function init() {
  if (Recast) return;
  const rn = await import('recast-navigation');
  await rn.init();
  Recast = { NavMeshQuery: rn.NavMeshQuery, Crowd: rn.Crowd, QueryFilter: rn.QueryFilter, setRandomSeed: rn.setRandomSeed, importNavMesh: rn.importNavMesh, ...(await import('@recast-navigation/generators')) };
}
export function getRecast() {
  return Recast;
}

const DISTRICTS = {
  downtown: { b: 5, c: 2, w: 1, corner: 1, shell: 0.5 },
  ruins:    { shell: 4, corner: 3, w: 2, b: 1, c: 1 },
  yard:     { bunker: 3, fence: 2.5, t: 2, c: 1.5, w: 1 },
  plaza:    { c: 2, bunker: 2, w: 1.5, t: 1.5, corner: 1 },
};
const COVER_BY = { downtown: ['w', 'c'], ruins: ['w', 'c'], yard: ['s', 't'], plaza: ['s', 'c'] };

// a bucket grid over rectangles (city generation): what's placed near a point, without scanning every rect placed
function rectGrid(cell = 256) {
  const m = new Map(), key = (cx, cy) => cx * 73856093 ^ cy * 19349663;
  return {
    add(r) {
      for (let cx = Math.floor(r.x / cell); cx <= Math.floor((r.x + r.w) / cell); cx++)
        for (let cy = Math.floor(r.y / cell); cy <= Math.floor((r.y + r.h) / cell); cy++) {
          const k = key(cx, cy); let b = m.get(k); if (!b) m.set(k, b = []); b.push(r);
        }
    },
    some(x0, y0, x1, y1, fn) {   // any rect in the cells overlapping [x0, x1] x [y0, y1] for which fn is true
      for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++)
        for (let cy = Math.floor(y0 / cell); cy <= Math.floor(y1 / cell); cy++) {
          const b = m.get(key(cx, cy)); if (b) for (let i = 0; i < b.length; i++) if (fn(b[i])) return true;
        }
      return false;
    },
  };
}
// the city's districts: a jittered grid of DISTRICT-sized cells (at least 2 by 2), the kinds dealt at random (more
// blocks and ruins than yards and plazas)
const DISTRICT = 1300, KINDS = { downtown: 3, ruins: 3, yard: 2, plaza: 1.5 };
function districtsFor(lim, random) {
  const rand = (a, b) => a + random() * (b - a);
  const n = Math.max(2, Math.round((2 * lim) / DISTRICT)), cell = (2 * lim) / n, out = [];
  const total = Object.values(KINDS).reduce((s, v) => s + v, 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let r = random() * total, k = 'downtown';
    for (const [kk, w] of Object.entries(KINDS)) if ((r -= w) < 0) { k = kk; break; }
    out.push({ x: -lim + cell * (i + rand(0.3, 0.7)), y: -lim + cell * (j + rand(0.3, 0.7)), k });
  }
  return out;
}
// Generate a procedural city's walls and district centres deterministically using `random`.
export function generateCityWalls(half, random) {
  const rand = (a, b) => a + random() * (b - a);
  const out = [], lim = half - 60, placed = rectGrid();
  const fits = (x, y, w, h, gap) => !placed.some(x - gap, y - gap, x + w + gap, y + h + gap, o => x < o.x + o.w + gap && x + w + gap > o.x && y < o.y + o.h + gap && y + h + gap > o.y);
  const inside = r => r.x > -lim && r.y > -lim && r.x + r.w < lim && r.y + r.h < lim;
  const centres = districtsFor(lim, random);
  const districtAt = S.districtLookup(centres);
  const weighted = o => { let r = random() * Object.values(o).reduce((s, v) => s + v, 0); for (const [k, v] of Object.entries(o)) if ((r -= v) < 0) return k; return Object.keys(o)[0]; };
  const flip = (vert, L, T_) => (vert ? [T_, L] : [L, T_]);
  const piece = (kind, x, y) => {
    const v = random() < 0.5;
    switch (kind) {
      case 'b': return [{ x, y, w: rand(110, 240), h: rand(90, 200), k: 'b' }];
      case 'w': { const [w, h] = flip(v, rand(140, 320), 26); return [{ x, y, w, h, k: 'w' }]; }
      case 'c': { const [w, h] = flip(random() < 0.4, 54, 30); return [{ x, y, w, h, k: 'c' }]; }
      case 't': { const [w, h] = flip(v, 96, 56); return [{ x, y, w, h, k: 't' }]; }
      case 'corner': {
        const L1 = rand(90, 150), L2 = rand(90, 150), Th = 24, sx = random() < 0.5, sy = random() < 0.5;
        return [{ x, y: sy ? y : y + L2 - Th, w: L1, h: Th, k: 'w' }, { x: sx ? x : x + L1 - Th, y, w: Th, h: L2, k: 'w' }];
      }
      case 'shell': {
        const W = rand(150, 230), H = rand(140, 210), Th = 22, door = 48, res = [];
        const side = (horiz, x0, y0, len) => {
          if (random() < 0.25) { const g = rand(0.3, 0.7) * len; res.push(horiz ? { x: x0, y: y0, w: g - door / 2, h: Th } : { x: x0, y: y0, w: Th, h: g - door / 2 }); return; }
          const d = rand(Th + 10, len - Th - 10 - door);
          res.push(horiz ? { x: x0, y: y0, w: d, h: Th } : { x: x0, y: y0, w: Th, h: d });
          res.push(horiz ? { x: x0 + d + door, y: y0, w: len - d - door, h: Th } : { x: x0, y: y0 + d + door, w: Th, h: len - d - door });
        };
        side(true, x, y, W); side(true, x, y + H - Th, W); side(false, x, y + Th, H - 2 * Th); side(false, x + W - Th, y + Th, H - 2 * Th);
        return res.filter(r => r.w > 8 && r.h > 8).map(r => ({ ...r, k: 'w' }));
      }
      case 'bunker': {
        const Sz = rand(70, 100), Th = 18, open = Math.floor(random() * 4), sides = [
          { x, y, w: Sz, h: Th }, { x, y: y + Sz - Th, w: Sz, h: Th }, { x, y: y + Th, w: Th, h: Sz - 2 * Th }, { x: x + Sz - Th, y: y + Th, w: Th, h: Sz - 2 * Th }];
        sides.splice(open, 1); return sides.map(r => ({ ...r, k: 's' }));
      }
      case 'fence': {
        const L = rand(180, 320), gap = 50, at = rand(30, L - 30 - gap), Th = 10;
        return [[0, at], [at + gap, L - at - gap]].filter(([, l]) => l > 20).map(([o, l]) => (v ? { x, y: y + o, w: Th, h: l } : { x: x + o, y, w: l, h: Th })).map(r => ({ ...r, k: 'f' }));
      }
    }
  };
  const GAP = { b: 90, w: 80, c: 60, t: 70, s: 60, f: 60 };
  const add = r => { out.push(r); placed.add(r); };
  const place = rs => {
    rs = rs.map(r => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), k: r.k }));
    if (!rs.every(inside) || !rs.every(r => fits(r.x, r.y, r.w, r.h, GAP[r.k]))) return false;
    for (const r of rs) add(r); return true;
  };
  // a bigger city gets proportionally more tries
  const scale = Math.max(1, (2 * lim) * (2 * lim) / (3980 * 3980));
  const want = T.FILL * (2 * lim) * (2 * lim);
  for (let tries = 0, area = 0; area < want && tries < 12000 * scale; tries++) {
    const x = rand(-lim, lim - 120), y = rand(-lim, lim - 120), d = districtAt(x, y);
    if (d === 'plaza' && random() < 0.6) continue;
    const rs = piece(weighted(DISTRICTS[d]), x, y);
    if (!place(rs)) continue;
    const x0 = Math.min(...rs.map(r => r.x)), y0 = Math.min(...rs.map(r => r.y));
    area += Math.max(7000, (Math.max(...rs.map(r => r.x + r.w)) - x0) * (Math.max(...rs.map(r => r.y + r.h)) - y0));
  }
  const solid = (x, y) => placed.some(x - 1, y - 1, x + 1, y + 1, o => o.k !== 'f' && x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h);
  const [run, per] = T.COVER, cap = out.length + Math.round(per * (2 * half) * (2 * half) / 1e6);
  for (let tries = 0; out.length < cap && tries < 4000 * scale; tries++) {
    const x0 = rand(-lim, lim), y0 = rand(-lim, lim), a = rand(0, Math.PI * 2), dx = Math.cos(a), dy = Math.sin(a);
    if (solid(x0, y0)) continue;
    let d = 0; while (d < run && !solid(x0 + dx * d, y0 + dy * d) && Math.abs(x0 + dx * d) < lim && Math.abs(y0 + dy * d) < lim) d += 10;
    if (d < run) continue;
    const at = rand(run * 0.35, run * 0.75), cx = x0 + dx * at, cy = y0 + dy * at, across = Math.abs(dx) > Math.abs(dy);
    const k = random() < 0.65 ? COVER_BY[districtAt(cx, cy)][0] : COVER_BY[districtAt(cx, cy)][1];
    const [w, h] = k === 'c' ? (across ? [30, 54] : [54, 30]) : k === 't' ? (across ? [56, 96] : [96, 56]) : k === 's' ? (across ? [18, rand(60, 100)] : [rand(60, 100), 18])
      : (across ? [26, rand(90, 160)] : [rand(90, 160), 26]);
    const r = { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h), k };
    if (inside(r) && fits(r.x, r.y, r.w, r.h, 55)) add(r);
  }
  return { walls: out, districts: centres };
}

// the navigation mesh's input: the city as 3D boxes standing on a floor (map x, y is Recast's x, z)
export function navGeometry(ws, mapSize) {
  const half = Math.max(mapSize / 2, ...ws.map(w => Math.max(Math.abs(w.x), Math.abs(w.y), Math.abs(w.x + w.w), Math.abs(w.y + w.h))));
  const pos = [], idx = [], H = 40;
  pos.push(-half, 0, -half, half, 0, -half, half, 0, half, -half, 0, half); idx.push(0, 2, 1, 0, 3, 2);
  for (const w of ws) {
    const x0 = w.x, z0 = w.y, x1 = w.x + w.w, z1 = w.y + w.h, b = pos.length / 3;
    pos.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1, x0, H, z0, x1, H, z0, x1, H, z1, x0, H, z1);
    idx.push(b + 4, b + 6, b + 5, b + 4, b + 7, b + 6, b, b + 1, b + 5, b, b + 5, b + 4, b + 1, b + 2, b + 6, b + 1, b + 6, b + 5,
      b + 2, b + 3, b + 7, b + 2, b + 7, b + 6, b + 3, b, b + 4, b + 3, b + 4, b + 7);
  }
  return { pos, idx };
}
