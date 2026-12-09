// Colyseus BattleRoom: runs one match per room, syncs state views, filters events, and handles reconnects/drain.
import { createHistogram } from 'node:perf_hooks';
import { Room, validate, ServerError } from 'colyseus';
import { StateView } from '@colyseus/schema';
import { createMatch, createCityPool, TICK, RAIDERS } from './match/index.js';
import { navPool } from './nav-worker.js';
import {
  State, Wall, District, MoveInput, Equip, Name, Build, Side, Job, Mods, Have, Perf, Away, Plate, Bench, RigMods, Carry, JoinOptions,
  WALL, copy, mirror,
} from './schema.js';
import { stat, load } from './stats.js';

const NAV_WORKERS = process.env.NAV_WORKERS !== undefined ? +process.env.NAV_WORKERS : 1;
const buildNav = NAV_WORKERS > 0 ? navPool(NAV_WORKERS) : null;
const CITY_POOL = process.env.CITY_POOL !== undefined ? +process.env.CITY_POOL : (process.env.SEED ? 0 : 8);
const cityPool = CITY_POOL > 0 ? createCityPool({ maxPerSize: CITY_POOL, buildNav }) : null;
const PATCH_HZ = +process.env.PATCH_HZ || 20;
const MAX_GAMES = +process.env.MAX_GAMES || 36;
let games = 0;

const VIEW = 1100, VIEW_OUT = 1250;
const DRAIN = +process.env.DRAIN_SECS || 280;
const RECONNECT = 30;
const PLACED = new Set(['b', 'h', 'w', 'x', 'B', 'X', 'D']);
const involves = (e, id) => (e[0] === 'b' ? e[6] === id : e[0] === 'D' ? e[3] === id : (e[0] === 'h' || e[0] === 'x') && (e[3] === id || e[4] === id));
const halt = (m, p) => { if (p) { m.input(p, 'input', { dx: 0, dy: 0, a: 0, aiming: false, f: false, dash: false }); p.pull = false; } };
const eyeOf = (m, p) => (m.phase === 'live' && p && p.state === 'in' ? p : null);

export class BattleRoom extends Room {
  maxClients = Math.max(8, RAIDERS);

  inputs = this.defineInput(MoveInput);

  messages = {
    equip: validate(Equip, (client, d) => this.match.input(client.userData.p, 'equip', d)),
    name: validate(Name, (client, d) => this.match.input(client.userData.p, 'name', d)),
    build: validate(Build, (client, d) => this.match.input(client.userData.p, 'build', d)),
    side: validate(Side, (client, d) => this.match.input(client.userData.p, 'side', d)),
    job: validate(Job, (client, d) => this.match.input(client.userData.p, 'job', d)),
    mods: validate(Mods, (client, d) => this.match.input(client.userData.p, 'mods', d)),
    have: validate(Have, (client, d) => this.match.input(client.userData.p, 'have', d)),
    plate: validate(Plate, (client, d) => this.match.input(client.userData.p, 'plate', d)),
    bench: validate(Bench, (client, d) => this.match.input(client.userData.p, 'bench', d)),
    rigmods: validate(RigMods, (client, d) => this.match.input(client.userData.p, 'rigmods', d)),
    perf: validate(Perf, (client, d) => stat('perf', { room: this.roomId, anon: client.userData.p.anon || '', ...d })),
    carry: validate(Carry, (client, d) => this.match.input(client.userData.p, 'carry', d)),
    away: validate(Away, client => halt(this.match, client.userData && client.userData.p)),
    bye: validate(Away, client => { if (client.userData) client.userData.bye = true; }),
  };

  async onCreate() {
    if (games >= MAX_GAMES) { stat('full', { games }); throw new ServerError(503, 'FULL'); }
    games++; this.counted = true;
    this.state = new State();
    this.match = createMatch({
      seed: process.env.SEED ? +process.env.SEED >>> 0 : undefined,
      buildNav,
      cityPool,
      onWalls: (walls, districts = []) => {
        const sw = this.state.walls; sw.clear();
        for (const w of walls) { const s = new Wall(); copy(s, WALL, w); sw.push(s); }
        const sd = this.state.districts; sd.clear();
        for (const d of districts) { const s = new District(); s.x = Math.round(d.x); s.y = Math.round(d.y); s.k = d.k; sd.push(s); }
        this.state.match++;
        console.log(`room ${this.roomId} match ${this.state.match} seed ${this.match.seed}`);
      },
    });
    this.match.syncBots();
    await this.match.newMatchOffThread();
    this.match.startLobby();
    this.setPatchRate(1000 / PATCH_HZ);
    this.tickHist = createHistogram(); this.tickCount = 0; this.tickOver = 0;
    this.syncTick = 0; this.lastPhase = this.match.phase;
    const VIEW_OUT2 = VIEW_OUT * VIEW_OUT;
    this.setFixedTimestep(() => {
      const t0 = performance.now();
      for (const client of this.clients) {
        const inp = client.userData && this.inputs.get(client.sessionId).next();
        if (inp) this.match.input(client.userData.p, 'input', inp);
      }
      this.match.update();
      for (const l of this.match.takeLives()) if (!l.bot) stat('life', { room: this.roomId, ...l });
      for (const m of this.match.takeMatches()) {
        const h = this.tickHist, n = this.tickCount;
        const p = q => +(n ? h.percentile(q) / 100 : 0).toFixed(2);
        if (m.people) stat('match', { room: this.roomId, ...m, tick: { p50: p(50), p99: p(99), max: +(n ? h.max / 100 : 0).toFixed(2), over: +(this.tickOver / Math.max(1, n)).toFixed(4), budget: +TICK.toFixed(1) } });
        h.reset(); this.tickCount = 0; this.tickOver = 0;
      }
      for (const c of this.match.takeCalls()) if (c.people) stat('lift', { room: this.roomId, ...c });
      const stTick = ++this.syncTick, phaseChanged = this.match.phase !== this.lastPhase;
      this.lastPhase = this.match.phase;
      if (this.match.phase === 'live' || phaseChanged || stTick % 3 === 0) {
        mirror(this.match, this.state, this.clients);
      }
      if (phaseChanged || (this.match.phase === 'live' ? stTick % 3 === 0 : stTick % 15 === 0)) {
        this.views();
      }
      const evs = this.match.events;
      if (evs.length) for (const client of this.clients) {
        const p = client.userData && client.userData.p, eye = eyeOf(this.match, p); if (!p) continue;
        const mine = eye ? evs.filter(e => {
          if (!PLACED.has(e[0])) return e[1] === p.id;
          const dx = e[1] - eye.x, dy = e[2] - eye.y;
          return dx * dx + dy * dy < VIEW_OUT2 || involves(e, p.id);
        }) : evs.filter(e => PLACED.has(e[0]) || e[1] === p.id);
        if (mine.length) client.send('ev', mine);
      }
      const ms = performance.now() - t0, centi = Math.max(1, Math.round(ms * 100));
      this.tickHist.record(centi); this.tickCount++; if (ms > TICK) this.tickOver++;
      load.steps++; load.hist.record(centi); load.rooms.add(this);
      this.drain();
    }, 1000 / TICK);
  }

  views() {
    const m = this.match, st = this.state, IN = VIEW * VIEW, OUT = VIEW_OUT * VIEW_OUT;
    const drones = [];
    for (const q of Object.values(m.players)) { const s = st.players.get(String(q.id)); if (s) drones.push(q, s); }
    for (const client of this.clients) {
      const p = client.userData && client.userData.p, v = client.view; if (!p || !v) continue;
      const eye = eyeOf(m, p), seen = client.userData.seen;
      const show = (obj, x, y) => {
        const dx = eye ? x - eye.x : 0, dy = eye ? y - eye.y : 0, d = dx * dx + dy * dy, has = seen.has(obj);
        if (!has && d < IN) { v.add(obj); seen.add(obj); } else if (has && d > OUT) { v.remove(obj); seen.delete(obj); }
      };
      for (let i = 0; i < drones.length; i += 2) { const q = drones[i]; if (q === p) show(drones[i + 1], eye ? eye.x : 0, eye ? eye.y : 0); else show(drones[i + 1], q.x, q.y); }
      st.items.forEach(s => show(s, s.x, s.y));
      st.crates.forEach(s => show(s, s.x, s.y));
      st.sentries.forEach(s => show(s, s.x, s.y));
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
    const p = this.match.addPlayer('Raider', false, join);
    if (o.anon !== undefined) p.anon = o.anon;
    stat('join', { room: this.roomId, anon: p.anon || '', first: o.first || '', touch: o.touch ?? null, people: this.clients.length, archive: (p.have || []).length, plate: p.plate || 0 });
    this.match.syncBots();
    client.userData = { p, seen: new Set(), at: Date.now() };
    client.view = new StateView();
    client.send('you', { id: p.id });
    mirror(this.match, this.state, this.clients);
    this.views();
  }

  onDrop(client) {
    const u = client.userData; if (!u) return;
    halt(this.match, u.p); u.p.dropped = true; u.dropped = true;
    stat('drop', { room: this.roomId, anon: u.p.anon || '', phase: this.match.phase });
    this.allowReconnection(client, RECONNECT);
  }

  onReconnect(client) {
    const u = client.userData; if (!u) return;
    u.p.dropped = false; u.dropped = false;
    client.send('you', { id: u.p.id });
    stat('back', { room: this.roomId, anon: u.p.anon || '', phase: this.match.phase });
  }

  onLeave(client) {
    if (!client.userData) return;
    const p = client.userData.p;
    this.match.removePlayer(p);
    for (const l of this.match.takeLives()) if (!l.bot) stat('life', { room: this.roomId, ...l });
    stat('leave', { room: this.roomId, anon: p.anon || '', mins: +((Date.now() - client.userData.at) / 60000).toFixed(1), phase: this.match.phase,
      how: this.moved ? 'deploy' : client.userData.bye ? 'button' : client.userData.dropped ? 'drop' : 'closed' });
  }

  onBeforeShutdown() {
    this.drainAt = Date.now() + DRAIN * 1000;
    stat('drain', { room: this.roomId, phase: this.match.phase, people: this.clients.length });
    this.broadcast('update', {});
    this.drain();
  }

  drain() {
    if (!this.drainAt || this.moved) return;
    const playing = this.match.phase === 'over' || (this.match.phase === 'live' && this.clients.some(c => c.userData && c.userData.p.state === 'in'));
    if (playing && Date.now() < this.drainAt) return;
    this.moved = true;
    this.broadcast('move', {});
    this.clock.setTimeout(() => this.disconnect().catch(() => {}), 500);
  }

  onDispose() {
    if (this.counted) { games--; this.counted = false; }
    this.disposed = true;
    load.rooms.delete(this);
    this.match.dispose();
  }
}
