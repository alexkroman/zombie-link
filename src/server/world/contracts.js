// Contracts (LORE.md: Contracts): the places and things in the city that a contract is about, and each rig's progress
// on the one it took. The world (index.js) owns the rigs, the items and the clock; this keeps
//   the marked places: three relay rooms, the old frame, the crate at the east door, Carrow Savings (a vault),
//     the pump houses (ruins) and motor sheds (yard), where impellers and fan motors lie
//   the Exit Four rig: walks the south run with its radio dead, never fires, can't be stopped
//   the hauler: crosses the city every few minutes, slow and loud; downing it spills salvage and costs the rig that
//     did it standing with both buyers. While a rig on SEE IT THROUGH stands by it, the Seal sends packs at it
//   the shared totals (PURIFIER 4, DECK FOUR'S FANS): every load anyone gets out counts
// and, for every rig in the field on a contract, how far along its step is (p.cprog, p.cmet, p.cheld, p.cargo).
import * as S from '../../shared/sim.js';

export const CT = {
  SCAN_R: 320,          // how near a scan has to be (in sight, too)
  NEAR: 60,             // how near a fetch, hold or leave has to stand
  HOLD: 6,              // seconds a relay room has to be held
  CRATE: { time: 3, r: 46, keep: 3 },   // standing still at the crate this long leaves or takes one thing; it holds 3
  GHOST: { speed: 60, wait: [2, 6] },   // the Exit Four rig: its pace, and how long it stands between walks
  HAULER: { speed: 62, hp: 900, gap: [150, 240], first: [20, 60], escort: 450, spill: 300, r: 18, loud: 2,
    wave: [3, 14], pack: [2, 3], hurry: [8, 20], sealHit: 3 },   // the Seal's first pack once a guard shows, then one every 14 s; a guard taken on calls the next run this soon
  SPOTS: { relay: 3, pumps: 3, sheds: 3, respawn: 40 },
  UNHURT: 0.08,
  BOT_GIVE_UP: 120,     // a bot that hasn't finished its step's errand in this long gives it up and loots instead         // a scan that must go unhurt starts over if a hit landed this recently
};

// ctx: what the world lends (see index.js, contracts section)
export function makeContracts(ctx) {
  const { random } = ctx;
  const rand = (a, b) => a + random() * (b - a);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let spots = null, ghost = null, hauler = null;
  const shared = { pump: 0, fans: 0, pumpRuns: 0, fansRuns: 0 };
  const needOf = id => (S.contractById(id)?.shared?.need) || 8;

  // ---------- the places: chosen once the city is built ----------
  function districtSpots(kind, n, apart) {
    const half = ctx.half, ds = ctx.districts().filter(d => d.k === kind), out = [];
    for (let i = 0; i < 80 && out.length < n; i++) {
      const d = ds.length ? ds[Math.floor(random() * ds.length)] : { x: rand(-half * 0.8, half * 0.8), y: rand(-half * 0.8, half * 0.8) };
      const s = ctx.freeSpot(d.x + rand(-160, 160), d.y + rand(-160, 160), 30);
      if (Math.abs(s.x) > half * 0.92 || Math.abs(s.y) > half * 0.92) continue;
      if (out.every(o => dist(o, s) > apart) || i > 60) out.push(s);
    }
    return out;
  }
  // n spots spread over the whole city (each the farthest of a few tries from the ones already picked)
  function spread(n) {
    const half = ctx.half * 0.85, out = [];
    for (let k = 0; k < n; k++) {
      let best = null, bd = -1;
      for (let i = 0; i < 16; i++) {
        const s = ctx.freeSpot(rand(-half, half), rand(-half, half), 30);
        const d = out.length ? Math.min(...out.map(o => dist(o, s))) : random();
        if (d > bd) { bd = d; best = s; }
      }
      out.push(best);
    }
    return out;
  }
  function place() {
    const half = ctx.half;
    const vaults = ctx.crates().filter(c => c.vault);
    spots = {
      relay: spread(CT.SPOTS.relay).map((s, i) => ({ ...s, id: i, by: null })),
      wreck: { ...districtSpots('yard', 1, 0)[0] || ctx.freeSpot(-half * 0.4, half * 0.3, 30), cords: 0 },
      crate: { ...ctx.freeSpot(half * 0.88, rand(-half * 0.3, half * 0.3), 30), held: [], by: null },
      pumps: districtSpots('ruins', CT.SPOTS.pumps, 400).map(s => ({ ...s, cargo: 'impeller', t: -99 })),
      sheds: districtSpots('yard', CT.SPOTS.sheds, 400).map(s => ({ ...s, cargo: 'motor', t: -99 })),
      vault: vaults.length ? vaults[Math.floor(random() * vaults.length)] : null,
    };
    const g = ctx.freeSpot(rand(-half * 0.5, half * 0.5), rand(half * 0.3, half * 0.8), 20);
    ghost = { x: g.x, y: g.y, path: [], waitT: 0, aim: 0 };
    hauler = { on: false, nextT: ctx.time() + rand(...CT.HAULER.first), runs: 0 };
  }

  // ---------- the Exit Four rig ----------
  function walkGhost(dt) {
    const g = ghost, t = ctx.time();
    if (!g.path.length) {
      if (t < g.waitT) return;
      const half = ctx.half, to = ctx.freeSpot(g.x + rand(-700, 700), Math.max(half * 0.2, Math.min(half * 0.88, g.y + rand(-500, 500))), 20);
      g.path = ctx.pathTo(g, to).slice(0, 40); g.waitT = t + rand(...CT.GHOST.wait);
      return;
    }
    const n = g.path[0], d = dist(g, n), step = CT.GHOST.speed * dt;
    if (d <= step) { g.x = n.x; g.y = n.y; g.path.shift(); if (!g.path.length) g.waitT = t + rand(...CT.GHOST.wait); }
    else { g.aim = Math.atan2(n.y - g.y, n.x - g.x); g.x += (n.x - g.x) / d * step; g.y += (n.y - g.y) / d * step; }
  }

  // ---------- the hauler ----------
  function startHauler() {
    const half = ctx.half, y0 = rand(-half * 0.6, half * 0.6), y1 = rand(-half * 0.6, half * 0.6), west = random() < 0.5;
    const a = ctx.freeSpot((west ? -1 : 1) * half * 0.9, y0, 24), b = ctx.freeSpot((west ? 1 : -1) * half * 0.9, y1, 24);
    const path = ctx.pathTo(a, b);
    if (path.length < 2) { hauler.nextT = ctx.time() + 10; return; }
    const water = hauler.runs % 2 === 0;
    Object.assign(hauler, { on: true, x: a.x, y: a.y, end: b, path, hp: CT.HAULER.hp, hpMax: CT.HAULER.hp, water, name: water ? 'WATER TRUCK' : 'COPPER CART',
      hauler: true, state: 'in', ar: 0, aim: 0, hitT: -9, guardT: -9, waveT: 0, id: hauler.id || ctx.takeId(), noiseT: 0, t0: ctx.time() });
    hauler.col = ctx.addDrone(hauler); if (hauler.col) hauler.col.r = CT.HAULER.r;
    ctx.say(`THE ${hauler.name} IS ON THE ROAD`);
  }
  function stopHauler() {
    if (hauler.col) ctx.removeDrone(hauler.col);
    Object.assign(hauler, { on: false, col: null, state: 'gone', nextT: ctx.time() + rand(...CT.HAULER.gap), runs: hauler.runs + 1 });
  }
  function driveHauler(dt) {
    const h = hauler, t = ctx.time();
    if (!h.on) { if (t >= h.nextT && !ctx.closing()) startHauler(); return; }
    if (t >= h.noiseT) { h.noiseT = t + CT.HAULER.loud; ctx.noise(h); }
    // a guard by it: the Seal comes for it, a pack at a time
    if (t - h.guardT < 1) {
      if (!h.waveT) h.waveT = t + CT.HAULER.wave[0];
      else if (t >= h.waveT) {
        h.waveT = t + CT.HAULER.wave[1];
        if (ctx.ambush(h, Math.round(rand(...CT.HAULER.pack)))) ctx.say(`THE SEAL IS COMING FOR THE ${h.name}`, h);
      }
    }
    while (h.path.length && dist(h, h.path[0]) < 8) h.path.shift();
    if (!h.path.length) { arrive(); return; }
    const n = h.path[0], d = dist(h, n) || 1;
    h.aim = Math.atan2(n.y - h.y, n.x - h.x);
    const r = ctx.moveDrone(h, (n.x - h.x) / d, (n.y - h.y) / d, CT.HAULER.speed, dt);
    if (dist(r, h) < CT.HAULER.speed * dt * 0.1) { h.x += (n.x - h.x) / d * CT.HAULER.speed * dt; h.y += (n.y - h.y) / d * CT.HAULER.speed * dt; }   // (squeezed by a wall corner: slide on)
    else { h.x = r.x; h.y = r.y; }
    if (h.col) h.col.setTranslation({ x: h.x, y: h.y });
  }
  function arrive() {
    ctx.say(`THE ${hauler.name} MADE THE FAR GATE`);
    for (const p of ctx.field()) if (p.job && p.job.goal === 'escort' && !p.cmet && dist(p, hauler) < CT.HAULER.escort) met(p);
    stopHauler();
  }
  // a hit on the hauler: d damage from src. Returns the damage done
  function hurtHauler(h, d, src) {
    if (!h.on || h.state !== 'in') return 0;
    if (src && src.sentry && ctx.time() - h.guardT < 1) d *= CT.HAULER.sealHit;
    h.hp -= d; h.hitT = ctx.time();
    if (h.hp > 0) return d;
    ctx.addItem(h.x, h.y, 's', CT.HAULER.spill, 'rig');
    ctx.say(`${src ? (src.sentry ? 'THE SEAL' : src.name) : 'THE CITY'} DOWNED THE ${h.name}`);
    if (src && !src.sentry && !src.bot) ctx.event(['T', src.id, h.name]);
    h.state = 'down';
    stopHauler();
    return d;
  }

  // ---------- the pump houses and motor sheds: while a rig is after its part, a part lies at each, and another turns up a
  // while after it's taken ----------
  function stock() {
    const t = ctx.time(), items = ctx.items(), after = new Set(ctx.field().map(p => p.job && p.job.goal === 'fetch' && p.job.cargo).filter(Boolean));
    for (const s of [...spots.pumps, ...spots.sheds]) {
      if (!after.has(s.cargo)) continue;
      if (t - s.t < CT.SPOTS.respawn) continue;
      if (items.some(it => it.k === 'q' && it.v === s.cargo && Math.abs(it.x - s.x) < 80 && Math.abs(it.y - s.y) < 80)) continue;
      ctx.addItem(s.x, s.y, 'q', s.cargo); s.t = t;
    }
  }

  // ---------- each rig's step ----------
  const stepOf = p => (p.job && p.job.contract ? p.job : null);
  // launching on a contract step: nothing done yet; a leave step goes in carrying what it leaves
  function launch(p) {
    p.cmet = false; p.cprog = 0; p.cheld = new Set(); p.cp = 0; p.cn = 0; p.crateT = 0; p.cargo = [];
    const j = stepOf(p);
    if (j && j.goal === 'leave') p.cargo.push(j.cargo);
    if (j && j.goal === 'escort' && !hauler.on && !hauler.quiet && !ctx.closing()) hauler.nextT = Math.min(hauler.nextT, ctx.time() + rand(...CT.HAULER.hurry));
  }
  function met(p) {
    if (p.cmet) return;
    p.cmet = true; p.cp = 0;
    ctx.event(['p', p.id, `${p.job.name}: DONE`, '#ffd27a']);
    ctx.bountyCheck(p, 'contract');
  }
  // is this contract cargo item one p is after (and has room for)?
  const wants = (p, v) => { const j = stepOf(p); return !!(j && j.goal === 'fetch' && j.cargo === v && !p.cargo.includes(v)); };
  const roomFor = (p, v) => ctx.bagFree(p) >= ((S.CARGO[v] || {}).slots || 1);
  function take(p, v) {
    p.cargo.push(v);
    const c = S.CARGO[v] || {};
    ctx.event(['p', p.id, `${c.name || v} (${c.slots || 1} SLOTS)`, c.color || '#f0e0b0']);
    for (const s of [...spots.pumps, ...spots.sheds]) if (s.cargo === v && dist(s, p) < 120) s.t = ctx.time();
  }
  const targetOf = j => (j.at === 'ghost' ? ghost : j.at === 'warden' ? ctx.warden() : j.at === 'hauler' ? (hauler.on ? hauler : null) : null);
  function work(p, dt) {
    const j = stepOf(p); if (!j) return;
    if (j.goal === 'scan' && !p.cmet) {
      const t = targetOf(j);
      if (j.unhurt && ctx.time() - p.hurtT < CT.UNHURT) p.cprog = 0;
      else if (t && dist(p, t) < CT.SCAN_R && !ctx.blocked(p, t)) p.cprog += dt;
      p.cp = Math.min(100, Math.round(100 * p.cprog / j.n));
      if (p.cprog >= j.n) { met(p); if (j.at === 'warden' && t) ctx.repostWarden(t); }
    } else if (j.goal === 'escort' && !p.cmet) {   // n seconds near this run of the hauler; it goes down or gets in, and the count starts over
      const h = hauler, up = h.on && h.state === 'in';
      if (!up || p.cRun !== h.t0) { p.cprog = 0; p.cRun = up ? h.t0 : null; }
      if (up && dist(p, h) < CT.HAULER.escort) { p.cprog += dt; h.guardT = ctx.time(); }
      p.cp = Math.min(100, Math.round(100 * p.cprog / j.n));
      if (p.cprog >= j.n) met(p);
    } else if (j.goal === 'fetch' && j.at === 'ghost' && !p.cargo.includes(j.cargo)) {
      if (dist(p, ghost) < CT.NEAR + 10) p.cprog += dt; else p.cprog = Math.max(0, p.cprog - dt);
      p.cp = Math.min(100, Math.round(100 * p.cprog / j.n));
      if (p.cprog >= j.n) {
        if (roomFor(p, j.cargo)) { take(p, j.cargo); p.cprog = 0; p.cp = 0; }
        else if (ctx.time() - (p.fullT || -9) > 2) { p.fullT = ctx.time(); ctx.event(['p', p.id, 'BAG FULL: MAKE ROOM FOR THE RECORDER', '#ff9f1c']); }
      }
    } else if (j.goal === 'hold' && !p.cmet) {
      const r = spots.relay.find(s => !p.cheld.has(s.id) && dist(p, s) < CT.NEAR);
      if (r) {
        if (p.holdAt !== r.id) { p.holdAt = r.id; p.cprog = 0; ctx.say(`${p.name} IS ON A RELAY`); }
        r.by = p; r.byT = ctx.time(); p.cprog += dt;
        if (Math.floor(p.cprog) !== Math.floor(p.cprog - dt)) ctx.noise(r, p);
        if (p.cprog >= CT.HOLD) { p.cheld.add(r.id); p.cn = p.cheld.size; p.cprog = 0; p.holdAt = null; ctx.event(['p', p.id, `RELAY ${p.cheld.size}/${j.n}`, '#7fe0ff']); }
      } else { p.cprog = 0; p.holdAt = null; }
      p.cp = r ? Math.min(100, Math.round(100 * p.cprog / CT.HOLD)) : 0;
      if (p.cheld.size >= j.n) met(p);
    } else if (j.goal === 'leave' && !p.cmet && p.cargo.includes(j.cargo)) {
      const at = j.at === 'crate' ? spots.crate : spots.wreck;
      if (dist(p, at) < CT.NEAR) {
        if (j.clean && p.kills) { if (ctx.time() - (p.cleanT || -9) > 3) { p.cleanT = ctx.time(); ctx.event(['p', p.id, 'NOT WITH A RIG DOWN: THESSA ASKED', '#ff9a5a']); } }
        else p.cprog += dt;
      } else p.cprog = Math.max(0, p.cprog - dt);
      p.cp = Math.min(100, Math.round(100 * p.cprog / j.n));
      if (p.cprog >= j.n) {
        p.cargo.splice(p.cargo.indexOf(j.cargo), 1);
        if (j.at === 'crate') put({ k: 'thread' }); else spots.wreck.cords++;
        ctx.say(j.at === 'crate' ? 'SOMEONE LEFT A THREAD IN THE CRATE' : 'A CORD WAS TIED ON THE OLD FRAME', at);
        met(p);
      }
    }
  }
  // the crate at the east door: stand still beside it and you take what's in it (the last thing left), or, if it's
  // empty, leave one thing of yours (a named material, else a relic). People only: a bot has nothing to say to Kade
  function put(thing) { const c = spots.crate; c.held.push(thing); while (c.held.length > CT.CRATE.keep) c.held.shift(); }
  function useCrate(p, dt) {
    const c = spots.crate, j = stepOf(p);
    if (p.bot || (j && j.goal === 'leave' && j.at === 'crate' && p.cargo.includes(j.cargo))) return;
    const still = Math.hypot(p.dx || 0, p.dy || 0) < 0.15;
    if (dist(p, c) > CT.CRATE.r || !still) { p.crateT = 0; return; }
    const top = c.held[c.held.length - 1];
    if (!top && !(p.mats || []).length && !p.relics.length) { p.crateT = 0; return; }
    if (top && top.k !== 'thread' && ctx.bagFree(p) < 1) { p.crateT = 0; return; }
    p.crateT += dt; if (!j || p.cmet) p.cp = Math.min(100, Math.round(100 * p.crateT / CT.CRATE.time));
    if (p.crateT < CT.CRATE.time) return;
    p.crateT = 0; p.cp = 0;
    if (top) {
      c.held.pop();
      if (top.k === 'r') { p.relics.push(top.v); ctx.event(['p', p.id, `FROM THE CRATE: ${top.v}`, '#bfe8ff']); }
      else if (top.k === 'm') { (p.mats ||= []).push(top.v); ctx.event(['p', p.id, `FROM THE CRATE: ${(S.MATERIALS[top.v] || {}).name || top.v}`, '#ffae42']); }
      else ctx.event(['p', p.id, "FROM THE CRATE: KADE'S THREAD", '#ff9a5a']);
      ctx.say('THE CRATE WAS OPENED', c);
    } else {
      const left = (p.mats || []).length ? { k: 'm', v: p.mats.shift() } : { k: 'r', v: p.relics.shift() };
      put(left);
      ctx.event(['p', p.id, `LEFT IN THE CRATE: ${left.k === 'm' ? (S.MATERIALS[left.v] || {}).name || left.v : left.v}`, '#c8bca0']);
    }
  }

  // ---------- the world's hooks ----------
  function update(dt) {
    if (!spots) return;
    walkGhost(dt); driveHauler(dt);
    if (Math.floor(ctx.time()) !== Math.floor(ctx.time() - dt)) stock();
    for (const r of spots.relay) if (r.by && (r.by.state !== 'in' || ctx.time() - r.byT > 0.25)) r.by = null;
    for (const p of ctx.field()) {
      if (!p.cargo) launch(p);
      if (!stepOf(p) || p.cmet) p.cp = 0;
      work(p, dt); useCrate(p, dt);
    }
  }
  // a crate opened: Carrow Savings shakes out the manifest for a rig on that contract (once at a time)
  function opened(c, by) {
    if (!spots || c !== spots.vault || !by.job || by.job.cargo !== 'manifest') return;
    if (ctx.items().some(it => it.k === 'q' && it.v === 'manifest') || ctx.field().some(p => p.cargo && p.cargo.includes('manifest'))) return;
    ctx.addItem(c.x, c.y + 26, 'q', 'manifest');
  }
  // the rig went down: its contract cargo falls with the rest of its load (what it carried in, too)
  function dropped(p) {
    for (const v of p.cargo || []) ctx.addItem(p.x + rand(-24, 24), p.y + rand(-24, 24), 'q', v);
    p.cargo = [];
  }
  // the rig got out: a fetch is done if it carried the cargo out; a shared load counts toward the total
  function out(p) {
    for (const v of p.cargo || []) {
      const id = v === 'impeller' ? 'pump' : v === 'motor' ? 'fans' : null;
      if (!id) continue;
      if (++shared[id] >= needOf(id)) { shared[id] = 0; shared[id + 'Runs'] = (shared[id + 'Runs'] || 0) + 1; ctx.say(id === 'pump' ? 'PURIFIER 4 IS RUNNING' : "DECK FOUR'S FANS ARE TURNING"); }
    }
  }
  const carrying = (p, v) => !!(p.cargo && p.cargo.includes(v));
  // what every phone sees of it all (state.marks): k the kind, n the name, v a number (the hauler's health, what the
  // crate holds, the cords on the frame, a carrier's id), on: busy (a relay held, the hauler under fire, the vault open)
  function marks() {
    if (!spots) return [];
    const t = ctx.time(), out = [{ k: 'ghost', x: ghost.x, y: ghost.y, n: 'EXIT FOUR', v: Math.round(((ghost.aim % 6.283) + 6.283) % 6.283 * 10), on: ghost.path.length > 0 }];
    if (hauler.on) out.push({ k: 'hauler', x: hauler.x, y: hauler.y, n: hauler.name, v: Math.max(1, Math.round(100 * hauler.hp / hauler.hpMax)), on: t - hauler.hitT < 2 });
    for (const r of spots.relay) out.push({ k: 'relay', x: r.x, y: r.y, n: 'RELAY ROOM', v: r.id, on: !!r.by });
    out.push({ k: 'wreck', x: spots.wreck.x, y: spots.wreck.y, n: 'THE OLD FRAME', v: spots.wreck.cords, on: false });
    out.push({ k: 'crate', x: spots.crate.x, y: spots.crate.y, n: 'THE CRATE', v: spots.crate.held.length, on: false });
    for (const s of spots.pumps) out.push({ k: 'pump', x: s.x, y: s.y, n: 'PUMP HOUSE', v: 0, on: false });
    for (const s of spots.sheds) out.push({ k: 'shed', x: s.x, y: s.y, n: 'MOTOR SHED', v: 0, on: false });
    if (spots.vault) out.push({ k: 'vault', x: spots.vault.x, y: spots.vault.y, n: 'CARROW SAVINGS', v: 0, on: !!spots.vault.open });
    for (const p of ctx.field()) for (const v of p.cargo || []) if (v !== 'cord' && v !== 'thread') out.push({ k: 'cargo', x: p.x, y: p.y, n: (S.CARGO[v] || {}).name || v, v: p.id, on: true });
    return out;
  }
  return {
    place, update, opened, dropped, out, marks, wants, roomFor, take, launch, hurtHauler, carrying,
    // no hauler on the road (the tests' bare arenas: a truck driving through a duel isn't what they measure)
    quiet() { if (hauler) { if (hauler.on) stopHauler(); hauler.nextT = Infinity; hauler.quiet = true; } },
    get ghost() { return ghost; }, get hauler() { return hauler; }, get spots() { return spots; }, get shared() { return shared; },
    // a bot's errand for its contract: where to go, and whether to stand there (null: nothing to do for it now)
    botGoal(b) {
      const j = stepOf(b); if (!j || b.cmet || !spots) return null;
      if (b.cStart === undefined || b.cFor !== j) { b.cStart = ctx.time(); b.cFor = j; }
      if (ctx.time() - b.cStart > CT.BOT_GIVE_UP) return null;   // (couldn't get it done: back to looting)
      if (j.goal === 'scan') { const t = targetOf(j); return t ? { x: t.x, y: t.y, stand: dist(b, t) < CT.SCAN_R * 0.7 && !ctx.blocked(b, t) } : null; }
      if (j.goal === 'fetch') {
        if (b.cargo.includes(j.cargo)) return null;   // (now it's a run for a pad: goExtract)
        if (j.at === 'ghost') return { x: ghost.x, y: ghost.y, stand: dist(b, ghost) < CT.NEAR * 0.6 };
        const lying = ctx.items().filter(it => it.k === 'q' && it.v === j.cargo).sort((a, c) => dist(b, a) - dist(b, c))[0];
        if (lying) return { x: lying.x, y: lying.y, stand: false };
        if (j.at === 'vault' && spots.vault && !spots.vault.open) return { x: spots.vault.x, y: spots.vault.y, stand: dist(b, spots.vault) < 18, crate: spots.vault };
        return null;
      }
      if (j.goal === 'hold') { const r = spots.relay.filter(s => !b.cheld.has(s.id)).sort((a, c) => dist(b, a) - dist(b, c))[0]; return r ? { x: r.x, y: r.y, stand: dist(b, r) < CT.NEAR * 0.5 } : null; }
      if (j.goal === 'leave') { if (!b.cargo.includes(j.cargo)) return null; const at = j.at === 'crate' ? spots.crate : spots.wreck; return { x: at.x, y: at.y, stand: dist(b, at) < CT.NEAR * 0.5 }; }
      if (j.goal === 'escort') return hauler.on ? { x: hauler.x + Math.cos(hauler.aim + 2.4) * 90, y: hauler.y + Math.sin(hauler.aim + 2.4) * 90, stand: false } : null;
      return null;
    },
  };
}
