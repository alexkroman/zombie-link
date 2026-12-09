// Colyseus WorldRoom: runs the one open world, keeps each phone's view of it (what's near its drone), sends each
// phone the events near it, and handles reconnects and draining for a deploy.
import { createHistogram } from 'node:perf_hooks';
import { Room, validate, ServerError } from 'colyseus';
import { StateView, Encoder } from '@colyseus/schema';
import { createWorld, TICK, TUNE } from './world/index.js';
import { navPool } from './nav-worker.js';
import {
  State, Wall, District, MoveInput, Equip, Name, Build, Side, Job, Mods, Have, Perf, Away, Plate, Bench, RigMods, Carry, JoinOptions,
  WALL, copy, mirror,
} from './schema.js';
import { stat, load } from './stats.js';

Encoder.BUFFER_SIZE = 512 * 1024;   // the whole city (thousands of walls) goes out in a joining phone's first state
const NAV_WORKERS = process.env.NAV_WORKERS !== undefined ? +process.env.NAV_WORKERS : 1;
const buildNav = NAV_WORKERS > 0 ? navPool(NAV_WORKERS) : null;
const PATCH_HZ = +process.env.PATCH_HZ || 20;
export const WORLD_MAX = +process.env.WORLD_MAX || 200;   // people in one world (measured: tools/load.js)
const WORLDS = +process.env.WORLDS || 1;   // worlds one server runs
let worlds = 0;

const VIEW = 1100, VIEW_OUT = 1250, VIEW_OUT2 = VIEW_OUT * VIEW_OUT, FEED2 = TUNE.FEED_R * TUNE.FEED_R;
const DRAIN = +process.env.DRAIN_SECS || 280;
const RECONNECT = 30;
const EVAC_SPARE = 25;   // seconds between the pads shutting and the server going: a called lift lands, the phones move
const PLACED = new Set(['b', 'h', 'w', 'x', 'B', 'X', 'D', 'm']);
const halt = (m, p) => { if (p) { m.input(p, 'input', { dx: 0, dy: 0, a: 0, aiming: false, f: false, dash: false }); p.pull = false; } };
// the rigs an event is about (they get it wherever they are): a shot's shooter, a hit's or a downing's two sides
const involved = e => (e[0] === 'b' ? [e[6]] : e[0] === 'D' ? [e[3]] : e[0] === 'h' || e[0] === 'x' ? [e[3], e[4]] : []);
const CELL = 512, ckey = (cx, cy) => (cx + 4096) * 8192 + (cy + 4096);
function cellsAround(x, y, r, fn) {
  for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
    for (let cy = Math.floor((y - r) / CELL); cy <= Math.floor((y + r) / CELL); cy++) fn(ckey(cx, cy));
}
const bin = (map, k, v) => { let a = map.get(k); if (!a) map.set(k, a = []); a.push(v); };

export class WorldRoom extends Room {
  maxClients = WORLD_MAX;
  autoDispose = false;   // the city keeps going with nobody in it (index.js opens it at startup, so joins never race to make it)

  inputs = this.defineInput(MoveInput);

  messages = {
    equip: validate(Equip, (client, d) => this.world.input(client.userData.p, 'equip', d)),
    name: validate(Name, (client, d) => this.world.input(client.userData.p, 'name', d)),
    build: validate(Build, (client, d) => this.world.input(client.userData.p, 'build', d)),
    side: validate(Side, (client, d) => this.world.input(client.userData.p, 'side', d)),
    job: validate(Job, (client, d) => this.world.input(client.userData.p, 'job', d)),
    mods: validate(Mods, (client, d) => this.world.input(client.userData.p, 'mods', d)),
    have: validate(Have, (client, d) => this.world.input(client.userData.p, 'have', d)),
    plate: validate(Plate, (client, d) => this.world.input(client.userData.p, 'plate', d)),
    bench: validate(Bench, (client, d) => this.world.input(client.userData.p, 'bench', d)),
    rigmods: validate(RigMods, (client, d) => this.world.input(client.userData.p, 'rigmods', d)),
    perf: validate(Perf, (client, d) => stat('perf', { room: this.roomId, anon: client.userData.p.anon || '', ...d })),
    carry: validate(Carry, (client, d) => this.world.input(client.userData.p, 'carry', d)),
    launch: validate(Away, client => { if (!this.drainAt) this.world.input(client.userData.p, 'launch', {}); }),   // (the server's about to restart: no new launches)
    away: validate(Away, client => halt(this.world, client.userData && client.userData.p)),
    bye: validate(Away, client => { if (client.userData) client.userData.bye = true; }),
    watch: validate(Away, client => { if (client.userData) this.watch(client, true); }),   // the next rig to follow from the launch screen
  };

  async onCreate() {
    if (worlds >= WORLDS) { stat('full', { worlds }); throw new ServerError(503, 'FULL'); }
    worlds++; this.counted = true;
    this.state = new State();
    this.world = createWorld({
      seed: process.env.SEED ? +process.env.SEED >>> 0 : undefined,
      bots: process.env.WORLD_RIGS ? TUNE.RIGS : 0,   // the live city is people only; WORLD_RIGS fills it with bots (load and play tests)
      buildNav,
      onWalls: (walls, districts = []) => {
        const sw = this.state.walls; sw.clear();
        for (const w of walls) { const s = new Wall(); copy(s, WALL, w); sw.push(s); }
        const sd = this.state.districts; sd.clear();
        for (const d of districts) { const s = new District(); s.x = Math.round(d.x); s.y = Math.round(d.y); s.k = d.k; sd.push(s); }
        this.state.city++;
        console.log(`room ${this.roomId} world seed ${this.world.seed}: ${walls.length} walls, ${this.world.size} across`);
      },
    });
    await this.world.startOffThread();
    if (this.disposed) return;
    this.setPatchRate(1000 / PATCH_HZ);
    this.tickHist = createHistogram(); this.tickCount = 0; this.tickOver = 0; this.statT = Date.now();
    this.setFixedTimestep(() => this.step(), 1000 / TICK);
  }

  step() {
    const w = this.world, t0 = performance.now();
    for (const client of this.clients) {
      const inp = client.userData && this.inputs.get(client.sessionId).next();
      if (inp) w.input(client.userData.p, 'input', inp);
    }
    w.update();
    for (const client of this.clients) if (client.userData) client.userData.eye = this.watch(client);
    for (const l of w.takeLives()) if (!l.bot) stat('life', { room: this.roomId, ...l });
    for (const c of w.takeCalls()) if (c.people) stat('lift', { room: this.roomId, ...c });
    this.sendEvents(w.events);
    const ms = performance.now() - t0, centi = Math.max(1, Math.round(ms * 100));
    this.tickHist.record(centi); this.tickCount++; if (ms > TICK) this.tickOver++;
    load.steps++; load.hist.record(centi); load.rooms.add(this);
    if (Date.now() - this.statT > 60000) this.tickStat();
    this.drain();
  }

  // once a minute: how long the world's steps take, with how many people and rigs in it
  tickStat() {
    const h = this.tickHist, n = this.tickCount, p = q => +(n ? h.percentile(q) / 100 : 0).toFixed(2), info = this.world.info();
    if (info.people) stat('world', { room: this.roomId, people: info.people, rigs: info.alive, tick: { p50: p(50), p99: p(99), max: +(n ? h.max / 100 : 0).toFixed(2), over: +(this.tickOver / Math.max(1, n)).toFixed(4), budget: +TICK.toFixed(1) } });
    h.reset(); this.tickCount = 0; this.tickOver = 0; this.statT = Date.now();
  }

  // what a phone looks at: its own rig in the field; on the launch screen, some other rig in the field (a bot or a person),
  // kept until it's down or out (or the phone asks for the next one), or the Warden while nobody is out there. The phone
  // hears which one with 'watch'.
  watch(client, next = false) {
    const u = client.userData, p = u.p, ps = this.world.players;
    if (p.state === 'in' || this.world.time - p.endT < 4) { if (u.watch) { u.watch = 0; client.send('watch', { id: 0 }); } return p; }   // (your own wreck or lift-off, a moment)
    const cur = u.watch && ps[u.watch];
    if (cur && !next) {   // (a rig that just went down or out stays on screen a moment)
      if (cur.state === 'in') { u.lost = 0; return cur; }
      if (!u.lost) u.lost = Date.now();
      if (Date.now() - u.lost < 2500) return cur;
    }
    u.lost = 0;
    const live = []; for (const k in ps) { const q = ps[k]; if (q.state === 'in' && q !== cur) live.push(q); }
    const people = live.filter(q => !q.bot), pool = people.length && Math.random() < 0.5 ? people : live;
    const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : cur && cur.state === 'in' ? cur : null;
    const eye = pick || this.world.warden;   // (nobody in the field: the Warden on its rounds)
    const id = eye ? eye.id : 0;
    if (id !== u.watch) { u.watch = id; client.send('watch', { id }); }
    if (eye) { u.ex = eye.x; u.ey = eye.y; }
    return eye || { x: u.ex ?? 0, y: u.ey ?? 0 };   // (the city is centred on 0, 0)
  }

  // state goes out at the patch rate: copy the world into it, and work out each phone's view, just before
  onBeforePatch() {
    if (!this.world || !this.world.phys) return;
    mirror(this.world, this.state, this.clients);
    if ((this.patches = (this.patches || 0) + 1) % 2 === 0) this.views();
  }

  // each phone gets the events near its drone (news within FEED_R), the ones about its own rig wherever it is, and its own
  sendEvents(evs) {
    if (!evs.length || !this.clients.length) return;
    const near = new Map(), about = new Map(), own = new Map(), feed = [];
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (e[0] === 'f') feed.push(i);
      else if (PLACED.has(e[0])) { bin(near, ckey(Math.floor(e[1] / CELL), Math.floor(e[2] / CELL)), i); for (const id of involved(e)) bin(about, id, i); }
      else bin(own, e[1], i);
    }
    for (const client of this.clients) {
      const u = client.userData; if (!u) continue;
      const me = u.p, p = u.eye || me, got = new Set(own.get(me.id) || []);
      for (const i of about.get(p.id) || []) got.add(i);
      if (p !== me) for (const i of about.get(me.id) || []) got.add(i);
      cellsAround(p.x, p.y, VIEW_OUT, k => { const a = near.get(k); if (a) for (const i of a) { const e = evs[i], dx = e[1] - p.x, dy = e[2] - p.y; if (dx * dx + dy * dy < VIEW_OUT2) got.add(i); } });
      for (const i of feed) { const e = evs[i], dx = e[1] - p.x, dy = e[2] - p.y; if (dx * dx + dy * dy < FEED2) got.add(i); }
      if (got.size) client.send('ev', [...got].sort((a, b) => a - b).map(i => evs[i]));
    }
  }

  // what each phone sees of the world: what's near its drone (where it was last, when it's not in the field)
  views() {
    const st = this.state, IN = VIEW * VIEW, OUT = VIEW_OUT2, grid = new Map();
    const put = s => bin(grid, ckey(Math.floor(s.x / CELL), Math.floor(s.y / CELL)), s);
    st.players.forEach(put); st.items.forEach(put); st.crates.forEach(put); st.sentries.forEach(put);
    for (const client of this.clients) {
      const u = client.userData, v = client.view; if (!u || !v) continue;
      const p = u.eye || u.p, seen = u.seen, mine = st.players.get(String(u.p.id));
      if (mine && !seen.has(mine)) { v.add(mine); seen.add(mine); }
      for (const s of seen) {
        if (s === mine) continue;
        const dx = s.x - p.x, dy = s.y - p.y;
        if (dx * dx + dy * dy > OUT) { v.remove(s); seen.delete(s); }
      }
      cellsAround(p.x, p.y, VIEW, k => {
        const a = grid.get(k); if (!a) return;
        for (const s of a) { if (seen.has(s)) continue; const dx = s.x - p.x, dy = s.y - p.y; if (dx * dx + dy * dy < IN) { v.add(s); seen.add(s); } }
      });
    }
  }

  onJoin(client, options) {
    const o = JoinOptions.parse(options ?? {});
    const join = [
      o.name !== undefined && ['name', { name: o.name }],
      o.build !== undefined && ['build', { id: o.build }],
      o.side !== undefined && ['side', { id: o.side }],
      o.job !== undefined && ['job', { id: o.job }],
      o.have !== undefined && ['have', { relics: o.have }],
      o.plate !== undefined && ['plate', { lvl: o.plate }],
      o.bench !== undefined && ['bench', { lvl: o.bench }],
      ['carry', { kit: o.carry ?? null, tiers: o.carryTiers ?? null }],
      o.mods !== undefined && ['mods', { mods: o.mods }],
      o.rigMods !== undefined && ['rigmods', { mods: o.rigMods }],
    ].filter(Boolean);
    const p = this.world.addPlayer('Raider', false, join);
    if (!p) throw new ServerError(503, 'FULL');
    if (o.anon !== undefined) p.anon = o.anon;
    stat('join', { room: this.roomId, anon: p.anon || '', first: o.first || '', touch: o.touch ?? null, people: this.clients.length, archive: (p.have || []).length, plate: p.plate || 0 });
    client.userData = { p, seen: new Set(), at: Date.now() };
    client.view = new StateView();
    client.send('you', { id: p.id });
    mirror(this.world, this.state, this.clients);
    this.views();
  }

  onDrop(client) {
    const u = client.userData; if (!u) return;
    halt(this.world, u.p); u.dropped = true;
    stat('drop', { room: this.roomId, anon: u.p.anon || '', state: u.p.state });
    this.allowReconnection(client, RECONNECT);
  }

  onReconnect(client) {
    const u = client.userData; if (!u) return;
    u.dropped = false;
    client.send('you', { id: u.p.id });
    stat('back', { room: this.roomId, anon: u.p.anon || '', state: u.p.state });
  }

  onLeave(client) {
    if (!client.userData) return;
    const p = client.userData.p, state = p.state;
    this.world.removePlayer(p);
    for (const l of this.world.takeLives()) if (!l.bot) stat('life', { room: this.roomId, ...l });
    stat('leave', { room: this.roomId, anon: p.anon || '', mins: +((Date.now() - client.userData.at) / 60000).toFixed(1), state,
      how: this.moved ? 'deploy' : client.userData.bye ? 'button' : client.userData.dropped ? 'drop' : 'closed' });
  }

  // a deploy: people in the field get DRAIN seconds to get out; anyone on the launch screen moves now
  onBeforeShutdown() {
    // the city evacuates like it would in play: every pad opens and they all shut together, with time left
    // for the last lift to come before the server stops (a pad's countdown tops out at 255s)
    const evac = this.world ? this.world.evacuate(Math.min(255, DRAIN - EVAC_SPARE)) : 0;
    // (a short DRAIN can't cut the evacuation off: evacuate() never shuts the pads sooner than a lift takes)
    this.drainAt = Date.now() + Math.max(DRAIN, evac + EVAC_SPARE) * 1000;
    stat('drain', { room: this.roomId, people: this.clients.length, evac: Math.round(evac) });
    this.broadcast('update', {});
    this.drain();
  }

  drain() {
    if (!this.drainAt || this.moved) return;
    const playing = this.clients.some(c => c.userData && c.userData.p.state === 'in');
    if (playing && Date.now() < this.drainAt) return;
    this.moved = true;
    this.broadcast('move', {});
    this.clock.setTimeout(() => this.disconnect().catch(() => {}), 500);
  }

  onDispose() {
    if (this.counted) { worlds--; this.counted = false; }
    this.disposed = true;
    load.rooms.delete(this);
    if (this.world) this.world.dispose();
  }
}
