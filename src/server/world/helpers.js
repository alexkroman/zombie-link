// Pure loadout, kit, bag, and loot-bag helpers shared by the world's rules and room state syncing.
import * as S from '../../shared/sim.js';

const { SPEED, SLOTS, GEAR, BUILDS } = S;

export const STARTER = S.STARTERS.human;
export const starterOf = p => S.STARTERS[p.side] || STARTER;
export const sidearm = v => S.SIDEARMS.includes(v);

export const { keepable } = S;

export const keepableTiers = (kit, tiers) => {
  const k = {};
  for (const sl of SLOTS) { const v = kit && kit[sl]; if (GEAR[v] && GEAR[v].slot === sl && !sidearm(v)) k[sl] = S.clampTier(tiers && tiers[sl]); }
  return Object.keys(k).length ? k : null;
};

// what a rig starts every run with (deploy, and the duel tool's arena): a fresh object each call
export const freshRun = () => ({
  hp: 100, ar: 0, lastHurtBy: null, stimT: 0, stimCd: 0, offer: null, state: 'in', kills: 0, salvage: 0, cores: 0, relics: [], mats: [], ext: 0,
  banked: 0, bankedCores: 0, bankedRelics: 0, bankedMats: 0, bounty: 0, sentriesDowned: 0, wardensDowned: 0,
  cool: 0, acq: 0, tgt: null, foe: null, goal: null, path: null, hurtT: -9, hitT: -9, aimA: null, trig: false, pull: false,
  killer: '', killerId: 0, magOf: null, reloadT: 0, shotT: -9, hitBy: null,
});

export const LOOT = Object.keys(GEAR).filter(k => !sidearm(k) && !GEAR[k].boss);
export const PAID = Object.keys(BUILDS).filter(k => BUILDS[k].cost);

// what a rig's cached stats were worked out from, kept field by field (asked several times a rig a step: comparing
// these is free where building a key string each time wasn't); _wKey = '' still forces a fresh look
const FP = 14;
function changed(p, fp) {
  const k = p.kit, t = p.tiers, m = k.mods, rm = p.rigMods;
  let f = p[fp];
  const v0 = k.weapon, v1 = k.armor, v2 = k.gadget, v3 = (t && t.weapon) || 1, v4 = (t && t.armor) || 1, v5 = (t && t.gadget) || 1,
    v6 = p.build || '', v7 = p.plate || 0, v8 = p.rigModFx, v9 = S.REGEN.delay, ml = m ? m.length : 0, rl = rm ? rm.length : 0;
  let same = f && f[0] === v0 && f[1] === v1 && f[2] === v2 && f[3] === v3 && f[4] === v4 && f[5] === v5 && f[6] === v6 && f[7] === v7 && f[8] === v8 && f[9] === v9 && f[10] === ml && f[11] === rl;
  if (same) {
    for (let i = 0; i < ml && same; i++) if (f[FP + i] !== m[i]) same = false;
    for (let i = 0; i < rl && same; i++) if (f[FP + ml + i] !== rm[i]) same = false;
  }
  if (same) return false;
  if (!f) f = p[fp] = [];
  f.length = FP + ml + rl;
  f[0] = v0; f[1] = v1; f[2] = v2; f[3] = v3; f[4] = v4; f[5] = v5; f[6] = v6; f[7] = v7; f[8] = v8; f[9] = v9; f[10] = ml; f[11] = rl;
  for (let i = 0; i < ml; i++) f[FP + i] = m[i];
  for (let i = 0; i < rl; i++) f[FP + ml + i] = rm[i];
  return true;
}

export const weaponOf = p => {
  if (p.W) return p.W;
  const wt = (p.tiers && p.tiers.weapon) || 1;
  if (changed(p, '_wFp') || p._wKey !== 'ok') {
    p._wKey = 'ok';
    const tiered = S.gearStats(p.kit.weapon, wt) || GEAR[p.kit.weapon];
    const base = S.weaponStats(tiered, p.kit.mods);
    const b = BUILDS[p.build], me = p.rigModFx;
    if (!base || ((!b || (!b.rangeMult && !b.speedMult && !b.blastMult && !b.shredBonus && !b.reload)) && (!me || (me.mag === 1 && me.reload === 1 && !me.shred)))) {
      p._w = base;
    } else {
      p._w = {
        ...base,
        range: b && b.rangeMult ? Math.min(S.REACH, Math.round(base.range * b.rangeMult)) : base.range,
        speed: b && b.speedMult ? Math.round(base.speed * b.speedMult) : base.speed,
        blast: base.blast && b && b.blastMult ? Math.round(base.blast * b.blastMult) : base.blast,
        shred: (base.shred || 1) + ((b && b.shredBonus) || 0) + ((me && me.shred) || 0),
        mag: base.mag && me && me.mag !== 1 ? Math.max(1, Math.round(base.mag * me.mag)) : base.mag,
        reload: base.reload && ((b && b.reload) || (me && me.reload !== 1)) ? +(base.reload * ((b && b.reload) || 1) * ((me && me.reload) || 1)).toFixed(2) : base.reload,
      };
    }
  }
  return p._w;
};

export const armorOf = p => ((S.gearStats(p.kit.armor, p.tiers && p.tiers.armor) || {}).ar || 0) + S.platingAr(p.plate || 0) + ((p.rigModFx && p.rigModFx.ar) || 0);

// per-player cached movement speed, recoil kick, and regen stats (invalidated when kit/tiers/build/mods change)
export function moveStatsOf(p) {
  const at = (p.tiers && p.tiers.armor) || 1, gt = (p.tiers && p.tiers.gadget) || 1;
  if (changed(p, '_msFp') || p._msKey !== 'ok' || p._wKey !== 'ok') {
    p._msKey = 'ok';
    const W = weaponOf(p);
    const b = BUILDS[p.build], me = p.rigModFx;
    const move = ((W || {}).move || 0) + ((S.gearStats(p.kit.armor, at) || {}).move || 0) + ((GEAR[p.kit.gadget] || {}).move || 0)
      + (b && b.move ? b.move : 0) + (me ? me.move : 0);
    let kick = (W || {}).kick || 1;
    if (b && b.kickBonus) kick = Math.min(1, kick + (1 - kick) * b.kickBonus);
    p._ms = { base: SPEED * (1 + move), kick, regen: S.regenOf(p.kit, gt, p.build, at), arMax: armorOf(p) };
  }
  return p._ms;
}

export const worth = (p, key, tier = 1) => (key ? S.gearPower(key, tier) / 100 + ((p.likes && p.likes[key]) || 0) : 0);   // (the loot card's POWER)
export const better = (p, key, tier = 1) => worth(p, key, tier) > worth(p, p.kit[GEAR[key].slot], p.tiers && p.tiers[GEAR[key].slot]);
export const modWorth = (p, id) => (S.MODS[id] ? S.modPower(id) / 100 + ((p.modLikes && p.modLikes[id]) || 0) : 0);
export function betterMod(p, id) {
  if (!S.MODS[id]) return { ok: false, slot: 0 };
  const cur = p.kit.mods || [];
  if (cur.includes(id)) return { ok: false, slot: 0 };
  if (cur.length < S.MOD_SLOTS) return { ok: true, slot: cur.length };
  let wi = 0, wv = modWorth(p, cur[0]);
  for (let i = 1; i < cur.length; i++) { const v = modWorth(p, cur[i]); if (v < wv) { wv = v; wi = i; } }
  return { ok: modWorth(p, id) > wv, slot: wi };
}

export const bagCapOf = p => S.bagCap(p.rigMods);
// contract cargo (an Exit Four recorder, a manifest, an impeller...) takes whole slots too
export const bagUsed = p => S.bagUsed(p.salvage, p.relics.length, (p.mats || []).length) + S.cargoSlots(p.cargo);
export const bagRoom = p => S.bagRoom(p.salvage, p.relics.length, (p.mats || []).length + S.cargoSlots(p.cargo), bagCapOf(p));
export const bagFull = p => bagUsed(p) >= bagCapOf(p);
// a relic or a named material takes a whole slot; salvage stacks into whatever room is left
export const noRoomFor = (p, k) => ((k === 'r' || k === 'm') && bagFull(p)) || (k === 's' && !bagRoom(p));

// Fisher-Yates, in place
export function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// shuffled loot bag: every piece turns up `copies` times before the bag refills and reshuffles
export function shuffleBag(items, copies, rnd) {
  let bag = [];
  return {
    next() {
      if (!bag.length) bag = shuffle(Array.from({ length: copies }, () => items).flat(), rnd);
      return bag.pop();
    },
  };
}

// a uniform grid of anything with x, y (rigs, sentries, crates, loot, gunshots; the room's view and event bins): asks
// about "what's near here" touch a few cells instead of the whole city
const GC = 512, gkey = (cx, cy) => (cx + 4096) * 8192 + (cy + 4096);
export function makeGrid() {
  const cells = new Map(), used = [];   // (used: the cells holding anything, so a clear touches only those)
  const addAt = (x, y, v) => { const k = gkey(Math.floor(x / GC), Math.floor(y / GC)); let a = cells.get(k); if (!a) cells.set(k, a = []); if (!a.length) used.push(a); a.push(v); };
  return {
    clear() { for (let i = 0; i < used.length; i++) used[i].length = 0; used.length = 0; },
    add(o) { addAt(o.x, o.y, o); },
    addAt,   // v filed at (x, y) (when v isn't itself a point: an event's index)
    // fn(v) for each value in the cells covering the square of radius r around (x, y); fn returning true stops it
    each(x, y, r, fn) {
      const x0 = Math.floor((x - r) / GC), x1 = Math.floor((x + r) / GC), y0 = Math.floor((y - r) / GC), y1 = Math.floor((y + r) / GC);
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
        const a = cells.get(gkey(cx, cy)); if (!a) continue;
        for (let i = 0; i < a.length; i++) if (fn(a[i])) return true;
      }
      return false;
    },
  };
}
