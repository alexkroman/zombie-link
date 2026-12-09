// Load test: how many games one server runs before the game slows down.
// Each game is a room with one scripted person in it (7 bots fill the rest, like most live matches): it walks about,
// aims and shoots, match after match. The games are added in steps, and each step is held a while.
//
// Locally (the default) it starts server.js capped like a Render plan: --cpu 0.5 (CPU-seconds a second, the same CFS
// quota Render uses) and --mem 512 (MB), on Linux with cgroup v1 (run as root). The server's own 'load' lines say how it
// held up: the steps each room ran a second (30 is full speed), step time, CPU used and memory.
// With --url it loads a server somewhere else instead, and judges it from the phones' side (how fast match time runs).
//
//   node tools/load.js                                   # 0.5 CPU, 512 MB; 2, 4, 6 ... games, 120 s each
//   node tools/load.js --cpu 1 --mem 2048 --games 4,8,12,16,20 --hold 90 --people 2
//   node tools/load.js --cpu 1 --mem 1024 --raiders 64 --map 12000 --people 64 --games 1 --hold 120   # one big world: 64 phones in a 12k map
//   node tools/load.js --url https://braking-light.onrender.com --games 2,4 --hold 120
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@colyseus/sdk';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { values: cli } = parseArgs({
  options: { cpu: { type: 'string', default: '0.5' }, mem: { type: 'string', default: '512' }, hold: { type: 'string', default: '120' },
    people: { type: 'string', default: '1' }, raiders: { type: 'string', default: '' }, map: { type: 'string', default: '' }, port: { type: 'string', default: '3471' }, games: { type: 'string', default: '2,4,6,8,10,12,14,16' }, url: { type: 'string', default: '' } },
  strict: false,
});
const CPU = +cli.cpu, MEM = +cli.mem, HOLD = +cli.hold, PEOPLE = +cli.people, PORT = +cli.port, RAIDERS = cli.raiders, MAP = cli.map;
const GAMES = cli.games.split(',').map(Number), URL = cli.url;
const cg = n => `/sys/fs/cgroup/${n}/brakinglight-load`;

function startServer() {
  for (const n of ['cpu', 'memory']) fs.mkdirSync(cg(n), { recursive: true });
  fs.writeFileSync(cg('cpu') + '/cpu.cfs_period_us', '100000');
  fs.writeFileSync(cg('cpu') + '/cpu.cfs_quota_us', String(Math.round(CPU * 100000)));
  fs.writeFileSync(cg('memory') + '/memory.limit_in_bytes', String(MEM * 1048576));
  const sh = `echo $$ > ${cg('cpu')}/cgroup.procs && echo $$ > ${cg('memory')}/cgroup.procs && exec node src/server/index.js`;
  const srv = spawn('sh', ['-c', sh], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, LOAD_SECS: 10, ...(RAIDERS && { RAIDERS }), ...(MAP && { MAP_SIZE: MAP }) } });
  return new Promise(ok => { let buf = '';
    srv.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); line(l); if (/running on|listening/i.test(l)) ok(srv); } });
    srv.stderr.on('data', d => process.stderr.write(d)); srv.on('exit', c => { console.log(`server exited (${c})${c === 137 || c === null ? ': out of memory?' : ''}`); });
  });
}
const loads = [];   // the server's 'load' lines
function line(l) { const i = l.indexOf('stat {'); if (i < 0) return; try { const s = JSON.parse(l.slice(i + 5)); if (s.t === 'load') loads.push({ ...s, wall: Date.now() }); } catch {} }

// a scripted phone: wanders, aims and shoots, 30 steps a second
const phones = [];
async function phone(url, roomId) {
  const c = new Client(url), opts = { name: 'LOAD', build: 'scavenger', side: Math.random() < 0.5 ? 'human' : 'visitor', job: 'sweep', anon: Math.random().toString(36).slice(2, 12).padEnd(10, '0'), first: '2026-01-01', touch: true };
  const room = roomId ? await c.joinById(roomId, opts) : await c.create('battle', opts);
  const ph = { room, t: [], walk: Math.random() * 7, aim: 0 };
  room.onMessage('*', () => {});
  room.onStateChange(st => { if (st.phase === 'live') ph.t.push([Date.now(), st.t]); if (ph.t.length > 400) ph.t.shift(); });
  const inp = room.input ? room.input({ mode: 'reliable' }) : null;
  ph.timer = setInterval(() => {
    if (Math.random() < 0.02) ph.walk += (Math.random() - 0.5) * 3;
    ph.aim += (Math.random() - 0.5) * 0.4;
    const d = { dx: Math.cos(ph.walk), dy: Math.sin(ph.walk), a: ph.aim, aiming: true, f: Math.random() < 0.3, s: false };
    if (inp) { Object.assign(inp.data, d); inp.send(); }
  }, 1000 / 30);
  phones.push(ph); return ph;
}
// match time against the wall clock, over the last 10 s of live play (1 is full speed)
const speedOf = ph => { const now = Date.now(), a = ph.t.filter(([w]) => now - w < 10e3); if (a.length < 2) return null; const [w0, t0] = a[0], [w1, t1] = a[a.length - 1]; return w1 - w0 > 4e3 ? (t1 - t0) / ((w1 - w0) / 1000) : null; };

(async () => {
  const srv = URL ? null : await startServer(), url = URL || `http://localhost:${PORT}`;
  console.log(URL ? `loading ${URL}` : `server capped at ${CPU} CPU, ${MEM} MB`, `; ${PEOPLE} person/game; ${HOLD} s a step`);
  console.log('games  steps/s per room (30 = full)  step ms p50/p99  cpu used  rss MB  loop lag p99  match speed');
  let games = 0;
  for (const want of GAMES) {
    while (games < want) { const first = await phone(url); for (let k = 1; k < PEOPLE; k++) await phone(url, first.room.roomId); games++; }
    const t0 = Date.now(); await new Promise(r => setTimeout(r, HOLD * 1000));
    const ls = loads.filter(l => l.wall > t0 + 20e3), md = (a, f) => { const v = a.map(f).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : NaN; }, mx = (a, f) => Math.max(...a.map(f));
    const sp = phones.map(speedOf).filter(v => v !== null);
    console.log(`${String(games).padStart(5)}  ${ls.length ? `${md(ls, l => l.stepsPerSec).toFixed(1).padStart(10)} (worst ${Math.min(...ls.map(l => l.stepsPerSec)).toFixed(1)})` : '        -'.padEnd(21)}       ${ls.length ? `${md(ls, l => l.stepMs.p50).toFixed(1)}/${mx(ls, l => l.stepMs.p99).toFixed(1)}`.padStart(9) : '        -'}   ${ls.length ? md(ls, l => l.cpu).toFixed(2).padStart(7) : '      -'}  ${ls.length ? String(mx(ls, l => l.rssMB)).padStart(6) : '     -'}  ${ls.length ? (mx(ls, l => l.lagMs.p99).toFixed(0) + ' ms').padStart(12) : '           -'}   ${sp.length ? (md(sp, v => v)).toFixed(2) + ` (worst ${Math.min(...sp).toFixed(2)})` : '-'}`);
    if (srv && srv.exitCode !== null) break;
  }
  for (const ph of phones) { clearInterval(ph.timer); try { await ph.room.leave(true); } catch {} }
  if (srv) srv.kill('SIGKILL');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
