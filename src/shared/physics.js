// Pure-JS 2D spatial grid collision, movement, ray/shape casts, and aim assist.
// Shared by the server and the phone so client prediction and server authority agree identically.
import { ASSIST, CRIT_AT, PRECISION, RAIDER_R } from './constants.js';

// a fence (k 'f', chain-link) stops a drone but not a shot or a look
export const seeThrough = w => w.k === 'f';   // shots and sight pass it

const GRID_CELL = 128, SKIN = 0.5, DRONE_SOLID_R = RAIDER_R + SKIN, SHOT_R = 2;

// a world holding the walls in a uniform 2D spatial grid (and, on the server, every drone)
export function makeWorld(walls) {
  const ws = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i], x0 = w.x, y0 = w.y, x1 = w.x + w.w, y1 = w.y + w.h;
    ws.push({ x0, y0, x1, y1, solid: !seeThrough(w), stamp: 0 });
    if (x0 < minX) minX = x0;
    if (y0 < minY) minY = y0;
    if (x1 > maxX) maxX = x1;
    if (y1 > maxY) maxY = y1;
  }
  let minCx = 0, minCy = 0, cols = 0, rows = 0, cells = null;
  if (ws.length) {
    minCx = Math.floor(minX / GRID_CELL);
    minCy = Math.floor(minY / GRID_CELL);
    cols = Math.floor(maxX / GRID_CELL) - minCx + 1;
    rows = Math.floor(maxY / GRID_CELL) - minCy + 1;
    cells = new Array(cols * rows);
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      const cx0 = Math.floor(w.x0 / GRID_CELL) - minCx, cx1 = Math.floor(w.x1 / GRID_CELL) - minCx;
      const cy0 = Math.floor(w.y0 / GRID_CELL) - minCy, cy1 = Math.floor(w.y1 / GRID_CELL) - minCy;
      for (let cy = cy0; cy <= cy1; cy++) {
        const rowOff = cy * cols;
        for (let cx = cx0; cx <= cx1; cx++) {
          const idx = rowOff + cx;
          let bucket = cells[idx];
          if (!bucket) cells[idx] = bucket = [];
          bucket.push(w);
        }
      }
    }
  }
  return {
    walls: ws, cells, minCx, minCy, cols, rows, stamp: 0,
    drones: [], nextHandle: 0, owner: new Map(),
  };
}

export function addDrone(phys, x, y, who) {
  const col = {
    handle: ++phys.nextHandle, x, y, r: RAIDER_R, who: who || null,
    setTranslation(p) { this.x = p.x; this.y = p.y; },
  };
  phys.drones.push(col);
  if (who) phys.owner.set(col.handle, who);
  return col;
}

export function removeDrone(phys, col) {
  col.gone = true;
  phys.owner.delete(col.handle);
  const idx = phys.drones.indexOf(col);
  if (idx >= 0) phys.drones.splice(idx, 1);
}

// resolve a circle of radius DRONE_SOLID_R against walls in the spatial grid (slides along walls & corners). The
// answer is written into _res (one shared object: moveDrone reads it at once, every substep of every drone)
const _res = { x: 0, y: 0 };
function resolveWalls(phys, x, y) {
  const cols = phys.cols, rows = phys.rows;
  if (!cols) { _res.x = x; _res.y = y; return _res; }
  const cells = phys.cells, minCx = phys.minCx, minCy = phys.minCy, R = DRONE_SOLID_R, R2 = R * R;
  for (let iter = 0; iter < 2; iter++) {
    const cx0 = Math.max(0, Math.floor((x - R) / GRID_CELL) - minCx);
    const cx1 = Math.min(cols - 1, Math.floor((x + R) / GRID_CELL) - minCx);
    const cy0 = Math.max(0, Math.floor((y - R) / GRID_CELL) - minCy);
    const cy1 = Math.min(rows - 1, Math.floor((y + R) / GRID_CELL) - minCy);
    if (cx0 > cx1 || cy0 > cy1) break;
    const stamp = ++phys.stamp;
    let moved = false;
    for (let cy = cy0; cy <= cy1; cy++) {
      const rowOff = cy * cols;
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = cells[rowOff + cx];
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const w = bucket[k];
          if (w.stamp === stamp) continue;
          w.stamp = stamp;
          const px = x < w.x0 ? w.x0 : (x > w.x1 ? w.x1 : x);
          const py = y < w.y0 ? w.y0 : (y > w.y1 ? w.y1 : y);
          const vx = x - px, vy = y - py, d2 = vx * vx + vy * vy;
          if (d2 >= R2) continue;
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2), push = R - d;
            x += (vx / d) * push; y += (vy / d) * push;
          } else {
            const dl = x - w.x0, dr = w.x1 - x, dt = y - w.y0, db = w.y1 - y;
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) x = w.x0 - R;
            else if (m === dr) x = w.x1 + R;
            else if (m === dt) y = w.y0 - R;
            else y = w.y1 + R;
          }
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  _res.x = x; _res.y = y;
  return _res;
}

// one step of movement: the stick (dx, dy, length up to 1) at this speed, sliding along walls,
// kept inside the map. The phone and the server both run exactly this.
export function moveDrone(phys, col, x, y, dx, dy, speed, dt, half) {
  const l = Math.hypot(dx, dy);
  if (l > 1) { dx /= l; dy /= l; }
  const mx = dx * speed * dt, my = dy * speed * dt;
  const dist = Math.hypot(mx, my);
  if (dist > 0) {
    const steps = dist > 8 ? Math.ceil(dist / 8) : 1;
    const sx = mx / steps, sy = my / steps;
    for (let s = 0; s < steps; s++) {
      const r = resolveWalls(phys, x + sx, y + sy);
      x = r.x; y = r.y;
    }
  }
  const lim = half - RAIDER_R;
  x = Math.max(-lim, Math.min(lim, x)); y = Math.max(-lim, Math.min(lim, y));
  if (col) { col.x = x; col.y = y; }
  return { x, y };
}

// drones don't overlap: a drone overlapping another is nudged half the overlap away, still sliding on walls.
export function pushApart(phys, col, me, other, dt, half) {
  const d = Math.hypot(other.x - me.x, other.y - me.y);
  if (d >= RAIDER_R * 2 || d <= 0) return { x: me.x, y: me.y };
  return moveDrone(phys, col, me.x, me.y, (me.x - other.x) / d, (me.y - other.y) / d, (RAIDER_R * 2 - d) / 2 / dt, dt, half);
}

// slab test: does segment (ax, ay) -> (ax + dx, ay + dy) intersect AABB [x0, y0, x1, y1]?
function segHitsRect(ax, ay, dx, dy, x0, y0, x1, y1) {
  let tmin = 0, tmax = 1;
  if (dx === 0) { if (ax < x0 || ax > x1) return false; }
  else {
    const inv = 1 / dx;
    let t1 = (x0 - ax) * inv, t2 = (x1 - ax) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  if (dy === 0) { if (ay < y0 || ay > y1) return false; }
  else {
    const inv = 1 / dy;
    let t1 = (y0 - ay) * inv, t2 = (y1 - ay) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  return true;
}

// 2D DDA grid traversal for fast boolean line-of-sight checks
function rayBlocked(phys, ax, ay, bx, by, solidOnly) {
  const cols = phys.cols, rows = phys.rows;
  if (!cols) return false;
  const dx = bx - ax, dy = by - ay;
  if (dx * dx + dy * dy < 1e-12) return false;
  const cells = phys.cells, minCx = phys.minCx, minCy = phys.minCy;
  const stamp = ++phys.stamp;
  let cx = Math.floor(ax / GRID_CELL) - minCx, cy = Math.floor(ay / GRID_CELL) - minCy;
  const endCx = Math.floor(bx / GRID_CELL) - minCx, endCy = Math.floor(by / GRID_CELL) - minCy;
  const stepX = dx > 0 ? 1 : (dx < 0 ? -1 : 0);
  const stepY = dy > 0 ? 1 : (dy < 0 ? -1 : 0);
  const tDeltaX = stepX ? Math.abs(GRID_CELL / dx) : Infinity;
  const tDeltaY = stepY ? Math.abs(GRID_CELL / dy) : Infinity;
  let tMaxX = stepX > 0 ? (((cx + minCx + 1) * GRID_CELL - ax) / dx) : (stepX < 0 ? (((cx + minCx) * GRID_CELL - ax) / dx) : Infinity);
  let tMaxY = stepY > 0 ? (((cy + minCy + 1) * GRID_CELL - ay) / dy) : (stepY < 0 ? (((cy + minCy) * GRID_CELL - ay) / dy) : Infinity);
  const maxSteps = Math.abs(endCx - cx) + Math.abs(endCy - cy) + 2;
  for (let s = 0; s < maxSteps; s++) {
    if (cx >= 0 && cx < cols && cy >= 0 && cy < rows) {
      const bucket = cells[cy * cols + cx];
      if (bucket) {
        for (let k = 0; k < bucket.length; k++) {
          const w = bucket[k];
          if (w.stamp === stamp || (solidOnly && !w.solid)) continue;
          w.stamp = stamp;
          if (segHitsRect(ax, ay, dx, dy, w.x0, w.y0, w.x1, w.y1)) return true;
        }
      }
    }
    if (cx === endCx && cy === endCy) break;
    if (tMaxX < tMaxY) { tMaxX += tDeltaX; cx += stepX; }
    else { tMaxY += tDeltaY; cy += stepY; }
  }
  return false;
}

// can you see from a to b, or is a wall in the way?
export function lineBlocked(phys, a, b) { return rayBlocked(phys, a.x, a.y, b.x, b.y, true); }
// can a drone walk straight from a to b? Like lineBlocked, but a fence blocks it too
export function walkBlocked(phys, a, b) { return rayBlocked(phys, a.x, a.y, b.x, b.y, false); }

// segment-vs-AABB hit time t in [0, 1] and outward normal (written into out)
function segRectHit(ax, ay, dx, dy, x0, y0, x1, y1, out) {
  let tmin = 0, tmax = 1, nx = 0, ny = 0;
  if (dx === 0) { if (ax < x0 || ax > x1) return false; }
  else {
    const inv = 1 / dx;
    let t1 = (x0 - ax) * inv, t2 = (x1 - ax) * inv, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tmin) { tmin = t1; nx = s; ny = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  if (dy === 0) { if (ay < y0 || ay > y1) return false; }
  else {
    const inv = 1 / dy;
    let t1 = (y0 - ay) * inv, t2 = (y1 - ay) * inv, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  out.t = tmin; out.nx = nx; out.ny = ny;
  return true;
}
const _hit = { t: 0, nx: 0, ny: 0 };

// a shot travelling (vx, vy) for dt: the first wall or drone it touches (with outward surface normal), or null
// pass: a rig the shot flies through (a crewmate), or null
export function castShot(phys, x, y, vx, vy, dt, shooter, pass = null) {
  const dx = vx * dt, dy = vy * dt;
  let bestT = 2, bestDrone = null, bestNx = 0, bestNy = 0;
  // 1. Solid walls (expanded by SHOT_R for swept ball of radius 2)
  const cols = phys.cols, rows = phys.rows;
  if (cols) {
    const minX = (dx < 0 ? x + dx : x) - SHOT_R, maxX = (dx > 0 ? x + dx : x) + SHOT_R;
    const minY = (dy < 0 ? y + dy : y) - SHOT_R, maxY = (dy > 0 ? y + dy : y) + SHOT_R;
    const cx0 = Math.max(0, Math.floor(minX / GRID_CELL) - phys.minCx);
    const cx1 = Math.min(cols - 1, Math.floor(maxX / GRID_CELL) - phys.minCx);
    const cy0 = Math.max(0, Math.floor(minY / GRID_CELL) - phys.minCy);
    const cy1 = Math.min(rows - 1, Math.floor(maxY / GRID_CELL) - phys.minCy);
    if (cx0 <= cx1 && cy0 <= cy1) {
      const cells = phys.cells, stamp = ++phys.stamp;
      for (let cy = cy0; cy <= cy1; cy++) {
        const rowOff = cy * cols;
        for (let cx = cx0; cx <= cx1; cx++) {
          const bucket = cells[rowOff + cx];
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const w = bucket[k];
            if (w.stamp === stamp || !w.solid) continue;
            w.stamp = stamp;
            if (segRectHit(x, y, dx, dy, w.x0 - SHOT_R, w.y0 - SHOT_R, w.x1 + SHOT_R, w.y1 + SHOT_R, _hit) && _hit.t < bestT) {
              bestT = _hit.t; bestNx = _hit.nx; bestNy = _hit.ny;
            }
          }
        }
      }
    }
  }
  // 2. Drones (swept ball SHOT_R vs ball RAIDER_R -> ray vs circle of radius RAIDER_R + SHOT_R): only those in the
  // drone grid's cells around the shot's path (syncQueries builds it once a step)
  const a = dx * dx + dy * dy;
  const drones = phys.dgrid ? nearDrones(phys, Math.min(x, x + dx), Math.min(y, y + dy), Math.max(x, x + dx), Math.max(y, y + dy), RAIDER_R + SHOT_R + 1) : phys.drones;
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (d === shooter || d.gone || (pass && pass(d.who))) continue;
    const R = d.r + SHOT_R, fx = x - d.x, fy = y - d.y, c = fx * fx + fy * fy - R * R;
    let t = -1;
    if (c <= 0) {
      t = 0;
    } else if (a > 1e-12) {
      const b = fx * dx + fy * dy;
      if (b < 0) {
        const disc = b * b - a * c;
        if (disc >= 0) t = (-b - Math.sqrt(disc)) / a;
      }
    }
    if (t >= 0 && t < bestT && t <= 1) {
      bestT = t; bestDrone = d.who;
      const hx = x + dx * t - d.x, hy = y + dy * t - d.y, hl = Math.hypot(hx, hy) || 1;
      bestNx = hx / hl; bestNy = hy / hl;
    }
  }
  if (bestT > 1) return null;
  return { t: bestT * dt, drone: bestDrone, nx: bestNx, ny: bestNy };
}

// a ray along (vx, vy) for dt against solid walls (ignoring chain-link fences): hit time and outward surface normal, or null
export function castWallRay(phys, x, y, vx, vy, dt) {
  const cols = phys.cols, rows = phys.rows;
  if (!cols) return null;
  const dx = vx * dt, dy = vy * dt;
  if (dx * dx + dy * dy < 1e-12) return null;
  const minX = dx < 0 ? x + dx : x, maxX = dx > 0 ? x + dx : x;
  const minY = dy < 0 ? y + dy : y, maxY = dy > 0 ? y + dy : y;
  const cx0 = Math.max(0, Math.floor(minX / GRID_CELL) - phys.minCx);
  const cx1 = Math.min(cols - 1, Math.floor(maxX / GRID_CELL) - phys.minCx);
  const cy0 = Math.max(0, Math.floor(minY / GRID_CELL) - phys.minCy);
  const cy1 = Math.min(rows - 1, Math.floor(maxY / GRID_CELL) - phys.minCy);
  if (cx0 > cx1 || cy0 > cy1) return null;
  const cells = phys.cells, stamp = ++phys.stamp;
  let bestT = 2, bestNx = 0, bestNy = 0;
  for (let cy = cy0; cy <= cy1; cy++) {
    const rowOff = cy * cols;
    for (let cx = cx0; cx <= cx1; cx++) {
      const bucket = cells[rowOff + cx];
      if (!bucket) continue;
      for (let k = 0; k < bucket.length; k++) {
        const w = bucket[k];
        if (w.stamp === stamp || !w.solid) continue;
        w.stamp = stamp;
        if (segRectHit(x, y, dx, dy, w.x0, w.y0, w.x1, w.y1, _hit) && _hit.t < bestT) {
          bestT = _hit.t; bestNx = _hit.nx; bestNy = _hit.ny;
        }
      }
    }
  }
  return bestT <= 1 ? { t: bestT * dt, nx: bestNx, ny: bestNy } : null;
}

// closest point on any solid wall collider, or null
export function projectWall(phys, x, y) {
  if (!phys || !phys.walls.length) return null;
  let ws = phys.walls;
  if (phys.cols) {   // the walls within a few cells (the closest is almost always there); the whole city only if none is
    const near = new Set(), R = 2;
    const cx = Math.floor(x / GRID_CELL) - phys.minCx, cy = Math.floor(y / GRID_CELL) - phys.minCy;
    for (let j = Math.max(0, cy - R); j <= Math.min(phys.rows - 1, cy + R); j++) for (let i = Math.max(0, cx - R); i <= Math.min(phys.cols - 1, cx + R); i++) {
      const b = phys.cells[j * phys.cols + i]; if (b) for (const w of b) near.add(w);
    }
    if (near.size) ws = [...near];
  }
  let bestD2 = Infinity, bestX = 0, bestY = 0, bestInside = false;
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    if (!w.solid) continue;
    const inside = x >= w.x0 && x <= w.x1 && y >= w.y0 && y <= w.y1;
    let px, py, d2;
    if (inside) {
      const dl = x - w.x0, dr = w.x1 - x, dt = y - w.y0, db = w.y1 - y;
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) { px = w.x0; py = y; }
      else if (m === dr) { px = w.x1; py = y; }
      else if (m === dt) { px = x; py = w.y0; }
      else { px = x; py = w.y1; }
      d2 = 0;
    } else {
      px = x < w.x0 ? w.x0 : (x > w.x1 ? w.x1 : x);
      py = y < w.y0 ? w.y0 : (y > w.y1 ? w.y1 : y);
      const vx = x - px, vy = y - py;
      d2 = vx * vx + vy * vy;
    }
    if (d2 < bestD2) { bestD2 = d2; bestX = px; bestY = py; bestInside = inside; if (d2 === 0) break; }
  }
  return bestD2 < Infinity ? { x: bestX, y: bestY, inside: bestInside } : null;
}

// ---------- aim assist (always on): a shot aimed close to a drone bends onto it; the phone marks that drone ----------
// a - b, wrapped into (-PI, PI]: the signed turn from b to a
export const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const angleOff = (a, b) => Math.abs(angleDiff(a, b));
export function isCritLock(me, a, W, target) {
  if (!target || !W || W.pellets || W.blast) return false;
  const d = Math.hypot(target.x - me.x, target.y - me.y);
  if (d > W.range + RAIDER_R || d < 1) return false;
  const off = angleOff(Math.atan2(target.y - me.y, target.x - me.x), a);
  const side = d * Math.sin(Math.min(off, Math.PI / 2));
  return off <= PRECISION.cone && side <= PRECISION.width;
}

// does the gun's own crit rule hold right now, as far as its holder can tell? (the HUD's yellow brackets.) A core gun's
// is the precision lock; a rule that's only settled when the shot lands (a bank, a wall behind the target) reads false
export function critReady(me, a, W, target) {
  const on = W && W.crit ? W.crit.on : 'core';
  if (on === 'core') return isCritLock(me, a, W, target);
  if (!target || !W) return false;
  const d = Math.hypot(target.x - me.x, target.y - me.y);
  if (on === 'close') return d <= CRIT_AT.close;
  if (on === 'far') return d >= CRIT_AT.far;
  if (on === 'exposed') return target.ar !== undefined && target.ar <= 0;
  if (on === 'flank') { const ta = target.aim ?? target.a; return ta !== undefined && d > 1 && ((target.x - me.x) * Math.cos(ta) + (target.y - me.y) * Math.sin(ta)) / d > CRIT_AT.flank; }
  return false;
}

// the drone to lock onto: in range, close to the aim line at angle a, not behind a wall
export function assistTarget(me, a, range, others, blocked, { prev = null, tap = false, scale = 1 } = {}) {
  const fits = (t, win) => {
    const d = Math.hypot(t.x - me.x, t.y - me.y);
    if (d > range || d < 1) return -1;
    const off = angleOff(Math.atan2(t.y - me.y, t.x - me.x), a), side = d * Math.sin(Math.min(off, Math.PI / 2));
    return off > win.cone * scale || side > win.width * scale ? -1 : side + 0.1 * d;
  };
  if (prev && others.includes(prev) && fits(prev, ASSIST.sticky) >= 0 && !blocked(me, prev)) return prev;
  let best = null, bs = Infinity;
  for (const t of others) { const s = fits(t, tap ? ASSIST.tap : ASSIST); if (s >= 0 && s < bs && !blocked(me, t)) { bs = s; best = t; } }
  return best;
}

// the drone grid shots are cast against: built once a step, after everyone has moved (a drone moves a few units a
// step, and a drone added since is found from the next step on)
const DCELL = 256, dkey = (cx, cy) => (cx + 4096) * 8192 + (cy + 4096);
export function syncQueries(phys) {
  if (!phys) return;
  const g = phys.dgrid || (phys.dgrid = new Map()), used = phys.dused || (phys.dused = []);   // (only the cells in use are cleared)
  for (let i = 0; i < used.length; i++) used[i].length = 0;
  used.length = 0;
  for (let i = 0; i < phys.drones.length; i++) {
    const d = phys.drones[i], k = dkey(Math.floor(d.x / DCELL), Math.floor(d.y / DCELL));
    let b = g.get(k); if (!b) g.set(k, b = []); if (!b.length) used.push(b); b.push(d);
  }
}
const _near = [];
function nearDrones(phys, x0, y0, x1, y1, pad) {
  _near.length = 0;
  const g = phys.dgrid;
  for (let cx = Math.floor((x0 - pad) / DCELL); cx <= Math.floor((x1 + pad) / DCELL); cx++)
    for (let cy = Math.floor((y0 - pad) / DCELL); cy <= Math.floor((y1 + pad) / DCELL); cy++) {
      const b = g.get(dkey(cx, cy)); if (b) for (let i = 0; i < b.length; i++) _near.push(b[i]);
    }
  return _near;
}

// is (x, y) inside any wall (fences too), grown by pad on every side?
export function inWalls(phys, x, y, pad = 0) {
  if (!phys || !phys.cols) return false;
  const cx0 = Math.max(0, Math.floor((x - pad) / GRID_CELL) - phys.minCx), cx1 = Math.min(phys.cols - 1, Math.floor((x + pad) / GRID_CELL) - phys.minCx);
  const cy0 = Math.max(0, Math.floor((y - pad) / GRID_CELL) - phys.minCy), cy1 = Math.min(phys.rows - 1, Math.floor((y + pad) / GRID_CELL) - phys.minCy);
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const b = phys.cells[cy * phys.cols + cx]; if (!b) continue;
    for (let k = 0; k < b.length; k++) { const w = b[k]; if (x > w.x0 - pad && x < w.x1 + pad && y > w.y0 - pad && y < w.y1 + pad) return true; }
  }
  return false;
}
