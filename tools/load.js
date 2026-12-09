// Load test: how many people one world holds before it slows down.
// Each person is a scripted phone in the one world: it picks a mission, launches, walks about, aims and shoots, and
// launches again whenever its run ends. People are added in steps, and each step is held a while.
//
// Locally (the default) it starts the server capped like a Render plan: --cpu 0.5 (CPU-seconds a second, the same CFS
// quota Render uses) and --mem 512 (MB), on Linux with cgroup v1 (run as root). The server's own 'load' lines say how it
// held up: the steps the world ran a second (30 is full speed), step time, CPU used and memory. The phones say how
// much state and events came down to each of them.
// With --url it loads a server somewhere else instead, and judges it from the phones' side (how fast world time runs).
//
//   node tools/load.js                                   # 0.5 CPU, 512 MB; 20, 40 ... 160 people, 90 s each
//   node tools/load.js --cpu 1 --mem 2048 --people 50,100,200,300 --hold 60
//   node tools/load.js --url https://braking-light.onrender.com --people 10,20 --hold 120
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@colyseus/sdk';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { values: cli } = parseArgs({
  options: { cpu: { type: 'string', default: '0.5' }, mem: { type: 'string', default: '512' }, hold: { type: 'string', default: '90' },
    port: { type: 'string', default: '3471' }, people: { type: 'string', default: '20,40,60,80,100,120,140,160' }, url: { type: 'string', default: '' },
    rigs: { type: 'string', default: '' }, size: { type: 'string', default: '' } },
  strict: false,
});
const CPU = +cli.cpu, MEM = +cli.mem, HOLD = +cli.hold, PORT = +cli.port;
const STEPS = cli.people.split(',').map(Number), URL = cli.url;
const cg = n => `/sys/fs/cgroup/${n}/brakinglight-load`;

function startServer() {
  for (const n of ['cpu', 'memory']) fs.mkdirSync(cg(n), { recursive: true });
  fs.writeFileSync(cg('cpu') + '/cpu.cfs_period_us', '100000');
  fs.writeFileSync(cg('cpu') + '/cpu.cfs_quota_us', String(Math.round(CPU * 100000)));
  fs.writeFileSync(cg('memory') + '/memory.limit_in_bytes', String(MEM * 1048576));
  const sh = `echo $$ > ${cg('cpu')}/cgroup.procs && echo $$ > ${cg('memory')}/cgroup.procs && exec node src/server/index.js`;
  const env = { ...process.env, PORT, LOAD_SECS: 10, WORLD_MAX: Math.max(...STEPS) + 10 };
  if (cli.rigs) env.WORLD_RIGS = cli.rigs;
  if (cli.size) env.WORLD_SIZE = cli.size;
  const srv = spawn('sh', ['-c', sh], { cwd: path.join(__dirname, '..'), env });
  return new Promise(ok => { let buf = '';
    srv.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); line(l); if (/running on|listening/i.test(l)) ok(srv); } });
    srv.stderr.on('data', d => process.stderr.write(d)); srv.on('exit', c => { console.log(`server exited (${c})${c === 137 || c === null ? ': out of memory?' : ''}`); });
  });
}
const loads = [];   // the server's 'load' lines
function line(l) { const i = l.indexOf('stat {'); if (i < 0) return; try { const s = JSON.parse(l.slice(i + 5)); if (s.t === 'load') loads.push({ ...s, wall: Date.now() }); } catch {} }

// a scripted phone: launches, wanders, aims and shoots, 30 steps a second; launches again when its run ends
const phones = [];
async function phone(url) {
  const c = new Client(url), opts = { name: 'LOAD', build: 'scavenger', side: Math.random() < 0.5 ? 'human' : 'visitor', anon: Math.random().toString(36).slice(2, 12).padEnd(10, '0'), first: '2026-01-01', touch: true };
  const room = await c.joinOrCreate('world', opts);
  const ph = { room, t: [], walk: Math.random() * 7, aim: 0, me: 0, bytes: 0 };
  room.onMessage('you', d => { ph.me = d.id; });
  room.onMessage('*', () => {});
  room.onStateChange(st => { ph.t.push([Date.now(), st.t]); if (ph.t.length > 400) ph.t.shift(); });
  const ws = room.connection && room.connection.transport && room.connection.transport.ws;
  if (ws) ws.addEventListener('message', e => { ph.bytes += e.data.byteLength || e.data.length || 0; });
  const inp = room.input ? room.input({ mode: 'reliable' }) : null;
  let tick = 0;
  ph.timer = setInterval(() => {
    if (++tick % 60 === 0) { const p = room.state.players && room.state.players.get(String(ph.me)); if (!p || p.s !== 'in') room.send('launch', {}); }
    if (Math.random() < 0.02) ph.walk += (Math.random() - 0.5) * 3;
    ph.aim += (Math.random() - 0.5) * 0.4;
    const d = { dx: Math.cos(ph.walk), dy: Math.sin(ph.walk), a: ph.aim, aiming: true, f: Math.random() < 0.3, dash: false };
    if (inp) { Object.assign(inp.data, d); inp.send(); }
  }, 1000 / 30);
  room.send('launch', {});
  phones.push(ph); return ph;
}
// world time against the wall clock, over the last 10 s (1 is full speed)
const speedOf = ph => { const now = Date.now(), a = ph.t.filter(([w]) => now - w < 10e3); if (a.length < 2) return null; const [w0, t0] = a[0], [w1, t1] = a[a.length - 1]; return w1 - w0 > 4e3 ? (t1 - t0) / ((w1 - w0) / 1000) : null; };

(async () => {
  const srv = URL ? null : await startServer(), url = URL || `http://localhost:${PORT}`;
  console.log(URL ? `loading ${URL}` : `server capped at ${CPU} CPU, ${MEM} MB`, `; ${HOLD} s a step`);
  console.log('people  rigs  steps/s (30 = full)  step ms p50/p99  cpu used  rss MB  loop lag p99  down KB/s each  world speed');
  for (const want of STEPS) {
    while (phones.length < want) await phone(url);
    const t0 = Date.now(), b0 = phones.reduce((n, p) => n + p.bytes, 0);
    await new Promise(r => setTimeout(r, HOLD * 1000));
    const kbs = (phones.reduce((n, p) => n + p.bytes, 0) - b0) / phones.length / ((Date.now() - t0) / 1000) / 1024;
    const ls = loads.filter(l => l.wall > t0 + 20e3), md = (a, f) => { const v = a.map(f).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : NaN; }, mx = (a, f) => Math.max(...a.map(f));
    const sp = phones.map(speedOf).filter(v => v !== null);
    console.log(`${String(phones.length).padStart(6)}  ${ls.length ? String(md(ls, l => l.rigs)).padStart(4) : '   -'}  ${ls.length ? `${md(ls, l => l.stepsPerSec).toFixed(1).padStart(6)} (worst ${Math.min(...ls.map(l => l.stepsPerSec)).toFixed(1).padStart(4)})` : '                 -'}  ${ls.length ? `${md(ls, l => l.stepMs.p50).toFixed(1)}/${mx(ls, l => l.stepMs.p99).toFixed(1)}`.padStart(15) : '              -'}  ${ls.length ? md(ls, l => l.cpu).toFixed(2).padStart(8) : '       -'}  ${ls.length ? String(mx(ls, l => l.rssMB)).padStart(6) : '     -'}  ${ls.length ? (mx(ls, l => l.lagMs.p99).toFixed(0) + ' ms').padStart(12) : '           -'}  ${kbs.toFixed(1).padStart(14)}  ${sp.length ? md(sp, v => v).toFixed(2) + ` (worst ${Math.min(...sp).toFixed(2)})` : '-'}`);
    if (srv && srv.exitCode !== null) break;
  }
  for (const ph of phones) { clearInterval(ph.timer); try { await ph.room.leave(true); } catch {} }
  if (srv) srv.kill('SIGKILL');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
