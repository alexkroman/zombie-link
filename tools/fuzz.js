// Fuzz test of the client: phones and desktops in random sizes hammer the page with random taps on whatever button is
// showing, random touches and drags (two thumbs at once, off the edges), random keys, mouse moves and clicks, resizes
// and rotations, the page hidden and shown, reloads and lost connections, and odd things in localStorage. It watches
// for page errors, failed requests, console errors, things that spill off the screen and a page that stops drawing,
// and saves screenshots as it goes.
//
//   node tools/fuzz.js [--pages 3] [--steps 400] [--seed n] [--shots dir] [--every 40] [--port 3291] [--rigs 6] [--size 6000]
//
// --steps: random actions each page takes. --every: a screenshot every n actions (and one at each problem found).
// --seed: the fuzz's own random seed (the same seed takes the same actions). Exits 1 if any page found a problem.
// It also logs screens that don't look right (text over text, text cut off, tiny or faint text, small tap targets),
// apart from the problems, each with a screenshot, and with --shots writes them all to looks.md in that folder.
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const { values: cli } = parseArgs({
  options: {
    pages: { type: 'string', default: '3' }, steps: { type: 'string', default: '400' }, seed: { type: 'string', default: '' },
    shots: { type: 'string', default: '' }, every: { type: 'string', default: '40' }, port: { type: 'string' },
    rigs: { type: 'string', default: '6' }, size: { type: 'string', default: '6000' },
  },
  strict: false,
});
const PAGES = +cli.pages, STEPS = +cli.steps, EVERY = +cli.every, SHOTS = cli.shots, PORT = +(cli.port ?? (3500 + (process.pid % 400)));
const SEED = cli.seed ? +cli.seed : (Date.now() % 1e9);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

const DEVICES = [
  { name: 'iphone13', ...devices['iPhone 13'] },
  { name: 'iphoneSE', ...devices['iPhone SE'] },
  { name: 'iphone13-land', ...devices['iPhone 13 landscape'] },
  { name: 'pixel7', ...devices['Pixel 7'] },
  { name: 'galaxyS9', ...devices['Galaxy S9+'] },
  { name: 'ipad', ...devices['iPad Mini'] },
  { name: 'desktop', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  { name: 'tiny', viewport: { width: 320, height: 480 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { name: 'wide', viewport: { width: 1920, height: 600 }, deviceScaleFactor: 1 },
];
const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'Space', 'Enter', 'Escape', 'KeyE', 'KeyR', 'KeyQ', 'KeyH', 'KeyM', 'KeyB', 'KeyF', 'KeyT', 'Tab', 'ShiftLeft', 'Digit1', 'Digit2', 'Digit3', 'KeyX', 'KeyZ', 'KeyC', 'KeyV', 'KeyN', 'KeyL', 'KeyK', 'KeyJ', 'KeyI', 'KeyG', 'Backspace'];
const STORAGE = [
  {}, { rstash: '-50' }, { rstash: 'NaN' }, { rstash: '999999999' }, { rbuild: 'nope' }, { rside: 'alien' }, { runlocked: 'not json' },
  { rarchive: '{"a":1}' }, { rarchive: '[null,1,"x"]' }, { rname: '<img src=x onerror=alert(1)>' }, { rname: 'W'.repeat(80) },
];

function startServer() {
  const env = { ...process.env, PORT, WORLD_RIGS: cli.rigs, WORLD_SIZE: cli.size, NO_STATS: '1' };
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'src/server/index.js')], { env });
  let log = '', up = false;
  return new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error('server did not start:\n' + log)), 60000);
    const on = d => { log += d; if (!up && /running on/.test(log)) { up = true; clearTimeout(t); ok({ srv, log: () => log }); } };
    srv.stdout.on('data', on); srv.stderr.on('data', on);
    srv.on('exit', c => { if (!up) fail(new Error(`server exited ${c}:\n${log}`)); });
  });
}

async function fuzzPage(browser, n, problems, looks) {
  const R = rng(SEED + n * 7919), pick = a => a[Math.floor(R() * a.length)], chance = p => R() < p;
  const dev = DEVICES[(n - 1 + Math.floor(R() * DEVICES.length)) % DEVICES.length];
  const store = pick(STORAGE);
  const ctx = await browser.newContext({ ...dev, name: undefined });
  await ctx.addInitScript(s => { try { if (sessionStorage.fz) return; sessionStorage.fz = 1; Object.assign(localStorage, s); } catch (e) { return; } window.alert = () => { throw new Error('alert() ran'); }; }, store);
  await ctx.addInitScript(() => { window.__fzFrames = 0; const f = () => { window.__fzFrames++; requestAnimationFrame(f); }; requestAnimationFrame(f); });   // (counts frames drawn, across reloads)
  const p = await ctx.newPage(), tag = `p${n}-${dev.name}`;
  let step = 0, lastAct = '';
  const found = (kind, msg) => {
    const k = `${kind}: ${msg}`;
    if (problems.some(q => q.k === k)) return;
    problems.push({ k, page: tag, step, act: lastAct, store });
    console.log(`  ! ${tag} step ${step} after ${lastAct}: ${k}`);
    shot(`problem-${problems.length}`).catch(() => {});
  };
  // a screen that doesn't look right: logged (with its screenshot) apart from the errors, once per kind of thing
  const looksBad = async (msg, size) => {
    if (looks.some(q => q.k === msg)) return;
    const file = SHOTS ? `${tag}-look-${looks.length + 1}.png` : '';
    looks.push({ k: msg, page: tag, step, act: lastAct, size, file });
    console.log(`  ~ ${tag} step ${step} ${size}: ${msg}`);
    if (file) return p.screenshot({ path: path.join(SHOTS, file) }).catch(() => {});
  };
  p.on('pageerror', e => found('pageerror', (e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  p.on('response', q => { if (q.status() >= 400) found('http', `${q.status()} ${q.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  p.on('console', m => { if (m.type() === 'error' && !/WebSocket|ERR_CONNECTION|net::|GPU|WebGL/i.test(m.text())) found('console', m.text().slice(0, 200)); });
  p.on('dialog', d => { found('dialog', d.message()); d.dismiss().catch(() => {}); });
  const shot = async name => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${tag}-${name}.png`) }).catch(() => {}); };

  await p.goto(`http://localhost:${PORT}`);
  await p.waitForFunction(() => window.brakinglight && brakinglight.room?.state?.walls?.length, null, { timeout: 60000 }).catch(() => found('load', 'never joined the world'));
  await shot('start');
  const cdp = dev.hasTouch ? await ctx.newCDPSession(p) : null;
  const vp = () => p.viewportSize();
  const anywhere = () => { const v = vp(); return { x: Math.round(R() * v.width), y: Math.round(R() * v.height) }; };

  const actions = [
    [30, 'tap a button', async () => {
      const bs = await p.$$('button:visible, [role=button]:visible, #builds [data-k]:visible');
      if (!bs.length) return 'none';
      const b = pick(bs), txt = ((await b.textContent().catch(() => '')) || '').trim().slice(0, 30);
      if (chance(0.5)) await b.dispatchEvent('pointerdown').catch(() => {}); else await b.click({ timeout: 500, force: true }).catch(() => {});
      return txt;
    }],
    [10, 'tap anywhere', async () => { const q = anywhere(); if (dev.hasTouch) await p.touchscreen.tap(q.x, q.y); else await p.mouse.click(q.x, q.y); return `${q.x},${q.y}`; }],
    [14, 'drag', async () => {
      const a = anywhere(), b = anywhere(), k = 2 + Math.floor(R() * 6);
      if (cdp) {
        const two = chance(0.4), c = anywhere();
        const pts = t => [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, id: 1 }, ...(two ? [{ x: c.x, y: c.y, id: 2 }] : [])];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(0) });
        for (let i = 1; i <= k; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(i / k) }); await sleep(20); }
        if (!chance(0.15)) await cdp.send('Input.dispatchTouchEvent', { type: chance(0.1) ? 'touchCancel' : 'touchEnd', touchPoints: [] });
      } else {
        await p.mouse.move(a.x, a.y); await p.mouse.down({ button: chance(0.8) ? 'left' : 'right' });
        await p.mouse.move(b.x, b.y, { steps: k }); await p.mouse.up();
      }
      return `${a.x},${a.y}->${b.x},${b.y}`;
    }],
    [14, 'keys', async () => {
      const ks = Array.from({ length: 1 + Math.floor(R() * 4) }, () => pick(KEYS));
      for (const k of ks) await p.keyboard.down(k);
      await sleep(50 + R() * 600);
      for (const k of ks) await p.keyboard.up(k);
      return ks.join('+');
    }],
    [6, 'mouse move', async () => { const q = anywhere(); await p.mouse.move(q.x, q.y, { steps: 3 }); return `${q.x},${q.y}`; }],
    [5, 'wheel', async () => { const q = anywhere(); await p.mouse.move(q.x, q.y); await p.mouse.wheel(0, (R() - 0.5) * 2000); return ''; }],
    [4, 'resize', async () => {
      const v = vp(), rot = chance(0.5), w = rot ? v.height : Math.max(240, Math.round(240 + R() * 1700)), h = rot ? v.width : Math.max(240, Math.round(240 + R() * 1000));
      await p.setViewportSize({ width: w, height: h }); return `${w}x${h}`;
    }],
    [3, 'hide/show', async () => {
      await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('pagehide')); dispatchEvent(new Event('blur')); });
      await sleep(200 + R() * 1500);
      await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('pageshow')); dispatchEvent(new Event('focus')); });
      return '';
    }],
    [1, 'reload', async () => { await p.reload(); await p.waitForFunction(() => window.brakinglight && brakinglight.room, null, { timeout: 30000 }).catch(() => found('load', 'no room after reload')); return ''; }],
    [1, 'drop connection', async () => {
      await p.evaluate(() => { try { brakinglight.room.connection.close(); } catch (e) { } });
      await sleep(1500 + R() * 3000); return '';
    }],
    [6, 'wait', async () => { await sleep(300 + R() * 2500); return ''; }],
    [6, 'launch', async () => { const ok = await p.evaluate(() => { const b = document.querySelector('#builds button.launch'); if (!b || !b.offsetParent) return false; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return true; }); if (ok) await sleep(1500); return ok ? 'tapped' : 'none'; }],
  ];
  const total = actions.reduce((s, a) => s + a[0], 0);
  let frames0 = -1;
  for (step = 1; step <= STEPS; step++) {
    let r = R() * total, a = actions[0]; for (const x of actions) { if ((r -= x[0]) < 0) { a = x; break; } }
    let what = '';
    try { what = await Promise.race([a[2](), sleep(15000).then(() => { throw new Error('action took over 15 s'); })]); }
    catch (e) { if (!/Target closed|has been closed/.test(e.message)) found('fuzz', `${a[1]}: ${e.message.split('\n')[0]}`); }
    lastAct = `${a[1]}${what ? ` (${what})` : ''}`;
    // checks: the page still draws, nothing spills off the screen
    if (step % 10 === 0) {
      const c = await p.evaluate(() => {
        const out = [], W = innerWidth, H = innerHeight;
        for (const el of document.querySelectorAll('#hud *, #builds *, #offer *, #modbench *, #archive *, #workshop *, button')) {
          const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0 || !el.offsetParent) continue;
          const b = el.getBoundingClientRect(); if (b.width < 2 || b.height < 2) continue;
          let anc = el.parentElement, clipped = false;   // inside a scroller: the scroller's bounds matter, not the screen's
          while (anc && anc !== document.body) { const o = getComputedStyle(anc); if (/auto|scroll|hidden/.test(o.overflow + o.overflowX + o.overflowY)) { clipped = true; break; } anc = anc.parentElement; }
          if (clipped) continue;
          if (b.right > W + 2 || b.bottom > H + 2 || b.left < -2 || b.top < -2) out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} "${(el.textContent || '').trim().slice(0, 24)}" at ${b.left | 0},${b.top | 0} ${b.width | 0}x${b.height | 0} in ${W}x${H}`);
        }
        // looks: text over text, text cut off, text too small or too faint to read, buttons too small for a thumb
        const looks = [], seen = new Set(), name = el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : ''} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 20)}"`;
        const shown = el => { for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; } return true; };
        const rgb = c => (c.match(/[\d.]+/g) || []).map(Number);
        const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const bgOf = el => { for (let e = el; e; e = e.parentElement) { if (getComputedStyle(e).backgroundImage !== 'none') return null; const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.5)) return c; } return null; };
        const texts = [];
        // an open full-screen panel (workshop, archive, mod bench) covers the rest: only its own text is looked at then
        const modal = ['#modbench', '#workshop', '#archive'].map(s => document.querySelector(s)).find(e => e && getComputedStyle(e).display !== 'none');
        const roots = (modal ? [modal] : ['#hud', '#builds', '#offer', '#brand', '#sticks'].map(s => document.querySelector(s))).filter(Boolean);
        for (const root of roots) for (const el of root.querySelectorAll('*')) {
          if (!shown(el)) continue;
          const own = [...el.childNodes].some(t => t.nodeType === 3 && t.textContent.trim());
          const b = el.getBoundingClientRect(); if (b.width < 1 || b.height < 1 || b.bottom < 0 || b.top > H || b.right < 0 || b.left > W) continue;
          const s = getComputedStyle(el);
          if (own) {
            let vb = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };   // the part not clipped by a scroller around it
            for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
              const o = getComputedStyle(a); if (!/auto|scroll|hidden/.test(o.overflow + o.overflowX + o.overflowY)) continue;
              const r = a.getBoundingClientRect(); vb = { left: Math.max(vb.left, r.left), top: Math.max(vb.top, r.top), right: Math.min(vb.right, r.right), bottom: Math.min(vb.bottom, r.bottom) };
            }
            if (vb.right - vb.left < 2 || vb.bottom - vb.top < 2) continue;
            texts.push({ el, b: { ...vb, width: vb.right - vb.left, height: vb.bottom - vb.top } });
            const fs = parseFloat(s.fontSize); if (fs < 8) looks.push(`tiny text ${fs}px: ${name(el)}`);
            if (s.overflow !== 'visible' && s.textOverflow !== 'ellipsis' && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2) && el.clientWidth > 0) looks.push(`text cut off: ${name(el)}`);
            const fg = rgb(s.color), bg = bgOf(el);
            if (bg && fg.length >= 3 && (fg[3] === undefined || fg[3] > 0.5)) { const a = lum(fg), q = lum(bg), cr = (Math.max(a, q) + 0.05) / (Math.min(a, q) + 0.05); if (cr < 2.5) looks.push(`faint text (contrast ${cr.toFixed(1)}): ${name(el)}`); }
          }
          if (s.display === 'inline-block' && parseFloat(s.borderTopWidth) > 0 && el.parentElement) {   // a boxed tag in running text: its box mustn't crowd the line it wraps onto
            for (const t of el.parentElement.childNodes) {
              if (t.nodeType !== 3 || !t.textContent.trim()) continue;
              const rg = document.createRange(); rg.selectNodeContents(t);
              for (const l of rg.getClientRects()) {
                if (l.right < b.left - 400 || l.left > b.right + 400 || (l.top < b.bottom && l.bottom > b.top && Math.abs((l.top + l.bottom) / 2 - (b.top + b.bottom) / 2) < 3)) continue;   // (its own line)
                const gap = l.top >= (b.top + b.bottom) / 2 ? l.top - b.bottom : b.top - l.bottom;
                if (gap < 2.5) { looks.push(`tag crowds the next line (${gap.toFixed(1)}px): ${name(el)}`); break; }
              }
            }
          }
          if (el.tagName === 'BUTTON' && (b.width < 28 || b.height < 24) && matchMedia('(pointer: coarse)').matches) looks.push(`small tap target ${b.width | 0}x${b.height | 0}: ${name(el)}`);
        }
        for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {   // two pieces of text on top of each other
          const A = texts[i], B = texts[j]; if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
          const ox = Math.min(A.b.right, B.b.right) - Math.max(A.b.left, B.b.left), oy = Math.min(A.b.bottom, B.b.bottom) - Math.max(A.b.top, B.b.top);
          if (!(ox > 4 && oy > 4 && ox * oy > 0.25 * Math.min(A.b.width * A.b.height, B.b.width * B.b.height))) continue;
          const top = document.elementFromPoint(Math.max(A.b.left, B.b.left) + ox / 2, Math.max(A.b.top, B.b.top) + oy / 2);   // (under a modal: not seen, so not a problem)
          if (top && (A.el.contains(top) || B.el.contains(top) || top.contains(A.el) || top.contains(B.el))) looks.push(`text overlaps: ${name(A.el)} / ${name(B.el)}`);
        }
        for (const l of looks) seen.add(l);
        return { off: out.slice(0, 3), looks: [...seen].slice(0, 8), frames: window.__fzFrames, docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight, W, H };
      }).catch(() => null);
      if (c) {
        for (const o of c.off) found('offscreen', o.replace(/ at .*/, ''));
        for (const l of c.looks) await looksBad(l, `${c.W}x${c.H}`);
        if (c.docW > c.W + 2 || c.docH > c.H + 2) found('scroll', `page scrolls: ${c.docW}x${c.docH} in ${c.W}x${c.H}`);
        if (c.frames === frames0 && c.frames > 0) found('frozen', 'no animation frames for 10 steps');
        frames0 = c.frames;
      }
    }
    if (EVERY && step % EVERY === 0) await shot(`s${String(step).padStart(4, '0')}`);
  }
  await shot('end');
  await ctx.close();
}

(async () => {
  const { srv, log } = await startServer(), browser = await chromium.launch(), problems = [], looks = [];
  console.log(`fuzz: ${PAGES} page(s), ${STEPS} steps each, seed ${SEED}, port ${PORT}`);
  try {
    const out = await Promise.allSettled(Array.from({ length: PAGES }, (_, k) => fuzzPage(browser, k + 1, problems, looks)));
    for (const o of out) if (o.status === 'rejected') problems.push({ k: 'crash: ' + (o.reason && o.reason.stack || o.reason) });
    const errs = log().split('\n').filter(l => /rror|warn|unhandled/i.test(l));
    for (const e of errs.slice(0, 20)) problems.push({ k: 'server: ' + e });
  } finally { await browser.close(); srv.kill(); }
  if (looks.length) {
    console.log(`${looks.length} screen(s) that don't look right:\n` + looks.map(q => `  ${q.k}  [${q.page} ${q.size} step ${q.step} after ${q.act}]${q.file ? ' ' + q.file : ''}`).join('\n'));
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'looks.md'), `# Screens that don't look right (seed ${SEED})\n\n` + looks.map(q => `- **${q.k}** — ${q.page} ${q.size}, step ${q.step} after ${q.act}${q.file ? ` — ![](${q.file})` : ''}`).join('\n') + '\n');
  }
  console.log(problems.length ? `${problems.length} problem(s):\n` + problems.map(q => `  ${q.k}${q.page ? `  [${q.page} step ${q.step} after ${q.act}; storage ${JSON.stringify(q.store)}]` : ''}`).join('\n') : 'no problems found');
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
