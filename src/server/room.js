// Colyseus WorldRoom: runs the one open world, keeps each phone's view of it (what's near its drone), sends each
// phone the events near it, and handles reconnects and draining for a deploy.
import { createHistogram } from 'node:perf_hooks';
import { Room, validate, ServerError } from 'colyseus';
import { StateView, Encoder } from '@colyseus/schema';
import { createWorld, TICK, TUNE } from './world/index.js';
import { navPool } from './nav-worker.js';
import { makeGrid } from './world/helpers.js';
import {
  State, Wall, District, MoveInput, Equip, Drop, Name, Build, Side, Job, Mods, Have, Perf, Away, Plate, Bench, RigMods, Carry, JoinOptions,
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
const bin = (map, k, v) => { let a = map.get(k); if (!a) map.set(k, a = []); a.push(v); };
// the rigs an event is about (they get it wherever they are): a shot's shooter, a hit's or a downing's two sides
function binInvolved(about, e, i) {
  const k = e[0];
  if (k === 'b') bin(about, e[6], i);
  else if (k === 'D') bin(about, e[3], i);
  else if (k === 'h' || k === 'x') { bin(about, e[3], i); bin(about, e[4], i); }
}
const NONE = [];
const JOIN = [['name', 'name', 'name'], ['build', 'build', 'id'], ['side', 'side', 'id'], ['job', 'job', 'id'], ['have', 'have', 'relics'],
  ['plate', 'plate', 'lvl'], ['bench', 'bench', 'lvl'], ['carry'], ['mods', 'mods', 'mods'], ['rigMods', 'rigmods', 'mods'], ['crew', 'crew', 'code']];

export class WorldRoom extends Room {
  maxClients = WORLD_MAX;
  autoDispose = false;   // the city keeps going with nobody in it (index.js opens it at startup, so joins never race to make it)

  inputs = this.defineInput(MoveInput);

  // (a message is only taken from a client that has joined, so client.userData is always there in these)
  forward = (Schema, type) => validate(Schema, (client, d) => this.world.input(client.userData.p, type, d));
  messages = {
    equip: this.forward(Equip, 'equip'), drop: this.forward(Drop, 'drop'), name: this.forward(Name, 'name'), build: this.forward(Build, 'build'),
    side: this.forward(Side, 'side'), job: this.forward(Job, 'job'), mods: this.forward(Mods, 'mods'), have: this.forward(Have, 'have'),
    plate: this.forward(Plate, 'plate'), bench: this.forward(Bench, 'bench'), rigmods: this.forward(RigMods, 'rigmods'), carry: this.forward(Carry, 'carry'),
    perf: validate(Perf, (client, d) => stat('perf', { room: this.roomId, anon: client.userData.p.anon || '', ...d })),
    launch: validate(Away, client => { if (!this.drainAt) this.world.input(client.userData.p, 'launch', {}); }),   // (the server's about to restart: no new launches)
    away: validate(Away, client => halt(this.world, client.userData.p)),
    bye: validate(Away, client => { client.userData.bye = true; }),
    watch: validate(Away, client => { this.watch(client, true); }),   // the next rig to follow from the launch screen
  };
  evGrid = makeGrid(); viewGrid = makeGrid(); crateGrid = makeGrid(); crateGridN = -1;

  async onCreate() {
    if (worlds >= WORLDS) { stat('full', { worlds }); throw new ServerError(503, 'FULL'); }
    worlds++; this.counted = true;
    this.state = new State();
    this.world = createWorld({
      seed: process.env.SEED ? +process.env.SEED >>> 0 : undefined,
      bots: process.env.WORLD_RIGS ? TUNE.RIGS : TUNE.LIVE_RIGS,   // bots keep the live city from running empty; WORLD_RIGS sets the count (load and play tests)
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
    this.logLives();
    for (const c of w.takeCalls()) if (c.people) stat('lift', { room: this.roomId, ...c });
    this.sendEvents(w.events);
    const ms = performance.now() - t0, centi = Math.max(1, Math.round(ms * 100));
    this.tickHist.record(centi); this.tickCount++; if (ms > TICK) this.tickOver++;
    load.steps++; load.hist.record(centi); load.rooms.add(this);
    if (Date.now() - this.statT > 60000) this.tickStat();
    this.drain();
  }

  logLives() { for (const l of this.world.takeLives()) if (!l.bot) stat('life', { room: this.roomId, ...l }); }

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
    // downed: follow whoever did it (your rival) while they're still out there, until NEXT RIG skips them
    const riv = p.state === 'dead' && p.rival && ps[p.rival.id] === p.rival && p.rival.state === 'in' ? p.rival : null;
    if (next && riv && u.watch === riv.id) { u.skip = riv; u.skipEnd = p.endT; }
    if (riv && (u.skip !== riv || u.skipEnd !== p.endT)) {   // (skipped for that downing only)
      u.lost = 0;
      if (u.watch !== riv.id) { u.watch = riv.id; client.send('watch', { id: riv.id, rival: 1 }); }
      u.ex = riv.x; u.ey = riv.y; return riv;
    }
    const cur = u.watch && ps[u.watch];
    if (cur && !next) {   // (a rig that just went down or out stays on screen a moment)
      if (cur.state === 'in') { u.lost = 0; return cur; }
      if (!u.lost) u.lost = Date.now();
      if (Date.now() - u.lost < 2500) return cur;
    }
    u.lost = 0;
    let { live, people } = this.inField();
    if (cur && cur.state === 'in') { live = live.filter(q => q !== cur); people = people.filter(q => q !== cur); }   // ('next': another one)
    const pool = people.length && Math.random() < 0.5 ? people : live;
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

  // the rigs in the field (and the people among them), worked out once a step for every phone on the launch screen
  inField() {
    const t = this.world.time;
    if (this.field && this.field.t === t) return this.field;
    const ps = this.world.players, live = [];
    for (const k in ps) if (ps[k].state === 'in') live.push(ps[k]);
    return (this.field = { t, live, people: live.filter(q => !q.bot) });
  }

  // each phone gets the events near its drone (news within FEED_R), the ones about its own rig wherever it is, and its own
  sendEvents(evs) {
    if (!evs.length || !this.clients.length) return;
    const near = this.evGrid, about = new Map(), own = new Map(), feed = [];
    near.clear();
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (e[0] === 'f') feed.push(i);
      else if (PLACED.has(e[0])) { near.addAt(e[1], e[2], i); binInvolved(about, e, i); }
      else bin(own, e[1], i);
    }
    // each phone's events, once each: marked with the phone's turn instead of a Set per phone
    const mark = new Int32Array(evs.length), got = [];
    let turn = 0, p = null;
    const take = i => { if (mark[i] !== turn) { mark[i] = turn; got.push(i); } };
    const takeNear = i => { const e = evs[i], dx = e[1] - p.x, dy = e[2] - p.y; if (dx * dx + dy * dy < VIEW_OUT2) take(i); };
    for (const client of this.clients) {
      const u = client.userData; if (!u) continue;
      const me = u.p; p = u.eye || me; turn++; got.length = 0;
      for (const i of own.get(me.id) || NONE) take(i);
      for (const i of about.get(p.id) || NONE) take(i);
      if (p !== me) for (const i of about.get(me.id) || NONE) take(i);
      near.each(p.x, p.y, VIEW_OUT, takeNear);
      for (const i of feed) { const e = evs[i], dx = e[1] - p.x, dy = e[2] - p.y; if (dx * dx + dy * dy < FEED2) take(i); }
      if (got.length) client.send('ev', got.sort((a, b) => a - b).map(i => evs[i]));
    }
  }

  // what each phone sees of the world: what's near its drone (where it was last, when it's not in the field)
  views() {
    const st = this.state, IN = VIEW * VIEW, OUT = VIEW_OUT2, grid = this.viewGrid, crates = this.crateGrid;
    const put = s => grid.add(s);
    grid.clear(); st.players.forEach(put); st.items.forEach(put); st.sentries.forEach(put);
    if (this.crateGridN !== st.crates.size) {   // (crates stand still: filed again only when there are new ones)
      this.crateGridN = st.crates.size; crates.clear(); st.crates.forEach(s => crates.add(s));
    }
    // crews: a phone sees its crewmates wherever they are in the city (they're on its map)
    const crews = new Map(), ps = this.world.players;
    for (const k in ps) if (ps[k].team) { const s = st.players.get(k); if (s) bin(crews, ps[k].team, s); }
    let p = null, v = null, seen = null;
    const look = s => { if (seen.has(s)) return; const dx = s.x - p.x, dy = s.y - p.y; if (dx * dx + dy * dy < IN) { v.add(s); seen.add(s); } };
    for (const client of this.clients) {
      const u = client.userData; v = client.view; if (!u || !v) continue;
      p = u.eye || u.p; seen = u.seen;
      const mine = st.players.get(String(u.p.id)), crew = (u.p.team && crews.get(u.p.team)) || NONE;
      if (mine && !seen.has(mine)) { v.add(mine); seen.add(mine); }
      for (const s of crew) if (!seen.has(s)) { v.add(s); seen.add(s); }
      for (const s of seen) {
        if (s === mine || crew.includes(s)) continue;
        const dx = s.x - p.x, dy = s.y - p.y;
        if (dx * dx + dy * dy > OUT) { v.remove(s); seen.delete(s); }
      }
      grid.each(p.x, p.y, VIEW, look); crates.each(p.x, p.y, VIEW, look);
    }
  }

  onJoin(client, options) {
    const o = JoinOptions.parse(options ?? {});
    // the join's picks, as the messages they'd otherwise come in: [option, message, its field] (the carry always comes)
    const join = [];
    for (const [opt, type, key] of JOIN) {
      if (opt === 'carry') join.push(['carry', { kit: o.carry ?? null, tiers: o.carryTiers ?? null }]);
      else if (o[opt] !== undefined) join.push([type, { [key]: o[opt] }]);
    }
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
    this.logLives();
    stat('leave', { room: this.roomId, anon: p.anon || '', mins: +((Date.now() - client.userData.at) / 60000).toFixed(1), state,
      how: this.moved ? 'deploy' : client.userData.bye ? 'button' : client.userData.dropped ? 'drop' : 'closed' });
  }

  // a deploy: people in the field get DRAIN seconds to get out; anyone on the launch screen moves now
  onBeforeShutdown() {
    // the city evacuates like it would in play: every pad opens and they all shut together, with time left for the
    // last lift to come before the server stops (evacuate() keeps that time between a lift's length and a pad's 255s
    // countdown, so with a short DRAIN the server waits for the pads)
    const evac = this.world ? this.world.evacuate(DRAIN - EVAC_SPARE) : 0;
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
