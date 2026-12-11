// Braking Light client: a Canvas 2D renderer drawing the open world that Colyseus keeps in sync with the server,
// with a lit-html HUD/UI and nipplejs touch sticks. Every sprite is built from strings of palette letters
// at 1/PX resolution, scaled up pixelated so one art pixel is PX screen pixels.
import { Client } from '@colyseus/sdk';
import { Predict } from '@colyseus/sdk/predict';
import { html, render, nothing } from 'lit-html';
import nipplejs from 'nipplejs';
import * as S from '../shared/sim.js';
import * as L from '../shared/lore.js';   // the world's words, from LORE.md
import { clean, compact, canvasText, fade, layText } from './render/font.js';
import { SHAKE, SND, raiderSpr, sentrySpr, wardenSpr, crateSpr, vaultSpr, ITEMS, haulerSpr, relaySpr, frameSpr, remnantSpr } from './render/sprites.js';
import { wallCanvas, groundCanvas } from './render/ruins.js';
import { ZZFX, SFX, sfx } from './audio.js';
const PX = 3;                                    // screen px per art pixel
const CREW_COL = '#5cf08a';                      // your crewmates: name tags, map dots and edge markers
const MINI = 84;                                  // the minimap: its side in screen px (top right, under KILLS: #mini in styles.css)
const MINI_BG = 600, MINI_WIN = 3000;             // the whole city small (px), and how much of it the minimap shows (units across)
const WCELL = 512, DECOR = 1024, VAULT_NEAR = 2000;                  // the wall grid's cell, and a decor chunk's side (units)
const { GEAR, SLOTS, PAD_R, EXTRACT } = S;   // the gear table and extraction sizes are shared with the server
let room = null, me = 0, walls = [];
const JOURNAL_MAX = 80, REMNANT_NEAR = 56;   // the cards the archive keeps; how near a rig walks to a thing the city kept to log it
let districts = [];   // the city's district centres ({x, y, k}): the ground and the ruins look their kind (a point belongs to the nearest)
let districtOf = S.districtLookup(districts);
// the canvas's resolution: screen pixels per CSS pixel, at most RES. The art is PX CSS pixels a pixel, so a lower
// resolution still lands every art pixel on whole screen pixels (the browser scales the canvas up, pixelated), and the
// phone fills far fewer pixels a frame: a 3x phone at 3 fills 9 times as many as at 1, for the same picture.
const RES = (() => { try { return +localStorage.rres || 1; } catch { return 1; } })();   // (localStorage.rres overrides it, to compare)
const resOf = () => Math.min(window.devicePixelRatio || 1, RES);
let dpr = resOf();

const rng = S.seeded;
// the title on the join screen
(function drawTitle() {
  const t = document.getElementById('title'), g = t.getContext('2d');
  t.width = 96; t.height = 22; t.style.width = '192px'; t.style.height = '44px';
  g.drawImage(raiderSpr('#ff5c5c', 0, false), 2, 7); g.drawImage(raiderSpr('#3ddbd9', 0, true, false, false, true), 83, 7);   // a human drone and a Visitor's
  canvasText(g, 'BRAKING LIGHT', 48, 6, 1, '#e8b830', 'center', '#2a1004');
  g.fillStyle = '#c8641e'; g.fillRect(23, 14, 50, 1);
})();
// kept on the phone: your salvage stash, Seal Cores, persistent gear Locker (Stash), Blueprints, Rig Energy Bench,
// Rig Combat Mods, Relic Archive, Plating, Buyer Standing, and your run of days with an extraction
let stash = 100, cores = 0, archive = [], plate = 0, bench = 0, streak = 0, lastDay = '', bonusDay = '', unlocked = new Set(['scavenger']);
// standing with each buyer (Hale for Nine, Ixil for the camp): independent per buyer
let standing = { human: 0, visitor: 0 };
// contracts (LORE.md: Contracts): how far along each chain you are ({ contract: steps done }), who got what a finished one
// brought out ({ contract: choice }), and what came of the steps you finished (cards on the launch screen, read once)
let cprog = {}, cchoices = {}, story = [], sharedSeen = null;
// the story kept: every card the contracts told (journal: newest last, read again in the archive's ON THE WIRE), and
// what the city kept that your camera has logged ({ remnant id: the side whose line you logged it in, or both })
let journal = [], cityLog = {};
// persistent gear stash & custom loadout (ARC Raiders style) + Rig Combat Mods (Destiny 2 style) + Bea's Bench gun mods
let locker = [];   // [{ uid, id, tier }] persistent gear stash (max S.STASH_MAX)
let loadout = { weapon: '', armor: '', gadget: '' };   // locker item UIDs equipped for a Stash Loadout run
let useStash = false;   // true: bring Stash Loadout (0 salvage launch, lost on death); false: use Frame starter kit
let blueprints = new Set(S.STARTER_BLUEPRINTS);   // craftable gear IDs (unlocked by completing a gear's extraction pattern)
let patterns = {};   // { [gearId]: extractions } Destiny 2-style weapon/armor pattern progress toward Blueprint unlock
let ownedRigMods = new Set(S.STARTER_RIG_MODS);
let activeRigMods = ['loader', 'unflinching'];
let carry = null, modPick = [], keptGunMods = [];
const mkUid = () => Math.random().toString(36).slice(2, 9);
const { keepable } = S;
const lockerByUid = uid => locker.find(it => it.uid === uid) || null;
const cleanLoadout = () => { for (const sl of SLOTS) if (loadout[sl] && !lockerByUid(loadout[sl])) loadout[sl] = ''; };
const activeCarry = () => {
  cleanLoadout();
  const kit = {}, tiers = {};
  if (useStash) {
    for (const sl of SLOTS) { const it = lockerByUid(loadout[sl]); if (it && GEAR[it.id] && GEAR[it.id].slot === sl) { kit[sl] = it.id; tiers[sl] = S.clampTier(it.tier); } }
  }
  const ms = S.cleanMods(keptGunMods);
  if (ms.length) kit.mods = ms;
  const hasAny = Object.keys(kit).length > 0;
  carry = hasAny ? kit : null;
  return hasAny ? { kit, tiers: Object.keys(tiers).length ? tiers : null } : { kit: null, tiers: null };
};
const tierShort = t => (S.clampTier(t) > 1 ? ` ${S.GEAR_TIERS[S.clampTier(t)].name}${S.clampTier(t) === 3 ? '★' : ''}` : '');
const hasStashLoadout = () => { cleanLoadout(); return SLOTS.some(sl => !!lockerByUid(loadout[sl])); };
const stashLoadoutNames = () => SLOTS.map(sl => {
  const it = lockerByUid(loadout[sl]);
  return it && GEAR[it.id] ? GEAR[it.id].name + tierShort(it.tier) : '';
}).filter(Boolean).join(' · ');
const carriedMods = () => S.cleanMods(keptGunMods);
const carryNames = () => {
  const ac = activeCarry();
  if (!ac.kit) return '';
  return [...SLOTS.map(sl => ac.kit[sl] && (GEAR[ac.kit[sl]].name + tierShort(ac.tiers && ac.tiers[sl]))), ...(ac.kit.mods || []).map(id => S.MODS[id] && S.MODS[id].name)].filter(Boolean).join(' · ');
};
const dayOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const clockOf = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const today = () => dayOf(new Date()), yesterday = () => dayOf(new Date(Date.now() - 864e5));
// each saved value is read on its own: one that won't parse (or isn't the shape it should be) falls back alone, so it
// can't leave the rest at their defaults for the next save to write over the real ones
const parsed = (s, d) => { if (s === undefined || s === null || s === '') return d; try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const arr = (s, d = []) => { const v = parsed(s, d); return Array.isArray(v) ? v : d; };
const obj = (s, d = {}) => { const v = parsed(s, d); return v && typeof v === 'object' && !Array.isArray(v) ? v : d; };
// preferences, set under your callsign on the launch screen (kept on the phone): the loot card's full side-by-side
// comparison (else just its verdict), taking stronger gear by itself, and the feed's news (all of it, or what's near
// you and about you)
const pref = { details: false, autoTake: false, feedAll: false };
try { const pv = obj(localStorage.rpref); for (const k of Object.keys(pref)) if (typeof pv[k] === 'boolean') pref[k] = pv[k]; } catch {}
const setPref = (k, v) => { pref[k] = v; try { localStorage.rpref = JSON.stringify(pref); } catch {} };
try {
  // a new pilot gets a callsign from the list, kept from then on; they can type their own or roll another
  if (!localStorage.rname) localStorage.rname = S.randomPilotName();
  const count = v => { const n = Math.floor(+v); return Number.isFinite(n) && n > 0 ? n : 0; };   // (a whole number, 0 or more, whatever the save holds)
  if (localStorage.rstash !== undefined) stash = count(localStorage.rstash);
  if (localStorage.rcores !== undefined) cores = count(localStorage.rcores);
  archive = arr(localStorage.rarchive).filter(r => S.RELICS.includes(r));
  plate = count(localStorage.rplate);
  if (plate && +localStorage.rplateV !== S.PLATING_V) plate *= 2;   // a save from the five-step plating: same armor, twice the steps
  plate = Math.min(S.PLATING.length, plate);
  bench = Math.min(S.ENERGY_LEVELS.length - 1, count(localStorage.rbench));
  if (localStorage.rlocker !== undefined) {
    locker = arr(localStorage.rlocker).filter(it => it && GEAR[it.id] && !S.SIDEARMS.includes(it.id))
      .slice(0, S.STASH_MAX).map(it => ({ uid: String(it.uid || mkUid()), id: it.id, tier: S.clampTier(it.tier) }));
    const ld = obj(localStorage.rloadout);
    for (const sl of SLOTS) loadout[sl] = typeof ld[sl] === 'string' ? ld[sl] : '';
    useStash = localStorage.rusestash === '1';
    cleanLoadout();
    const oldCarry = keepable(parsed(localStorage.rcarry, null));
    if (oldCarry && oldCarry.mods) keptGunMods = S.cleanMods(oldCarry.mods);
  } else if (localStorage.rcarry) {
    // migrate legacy single-run carry into the new persistent Stash Locker
    const oldCarry = keepable(parsed(localStorage.rcarry, null));
    if (oldCarry) {
      for (const sl of SLOTS) if (oldCarry[sl]) { const item = { uid: mkUid(), id: oldCarry[sl], tier: 1 }; locker.push(item); loadout[sl] = item.uid; }
      if (oldCarry.mods) keptGunMods = S.cleanMods(oldCarry.mods);
      useStash = SLOTS.some(sl => !!loadout[sl]);
    }
  }
  activeCarry();
  for (const id of arr(localStorage.rblueprints)) if (GEAR[id] && !S.SIDEARMS.includes(id)) blueprints.add(id);
  for (const [id, n] of Object.entries(obj(localStorage.rpatterns))) if (GEAR[id] && !S.SIDEARMS.includes(id)) patterns[id] = Math.max(0, Math.floor(+n) || 0);
  for (const id of arr(localStorage.rrigmods_own)) if (S.RIG_MODS[id]) ownedRigMods.add(id);
  if (localStorage.rrigmods !== undefined) activeRigMods = S.validRigMods(arr(localStorage.rrigmods).filter(id => ownedRigMods.has(id)), bench);
  { const st = obj(localStorage.rstanding); standing.human = Math.max(0, +st.human || 0); standing.visitor = Math.max(0, +st.visitor || 0); }
  modPick = S.cleanMods(arr(localStorage.rmods, null) || carriedMods());
  streak = +localStorage.rstreak || 0; lastDay = localStorage.rday || ''; bonusDay = localStorage.rbonus || '';
  for (const id of arr(localStorage.runlocked)) if (S.BUILDS[id]) unlocked.add(id);   // unlocked with relics before the archive: kept
  for (const [k, v] of Object.entries(obj(localStorage.rcontracts))) if (S.contractById(k)) cprog[k] = Math.max(0, Math.floor(+v) || 0);
  for (const [k, v] of Object.entries(obj(localStorage.rchoices))) if (S.contractById(k) && typeof v === 'string') cchoices[k] = v;
  story = arr(localStorage.rstory).filter(x => x && typeof x.title === 'string' && Array.isArray(x.lines)).slice(-4);
  journal = arr(localStorage.rjournal).filter(x => x && typeof x.title === 'string' && Array.isArray(x.lines)).slice(-JOURNAL_MAX);
  for (const [k, v] of Object.entries(obj(localStorage.rcity))) if (L.REMNANTS.some(r => r.id === k) && ['human', 'visitor', 'both'].includes(v)) cityLog[k] = v;
} catch {}
const saveContracts = () => { try { Object.assign(localStorage, { rcontracts: JSON.stringify(cprog), rchoices: JSON.stringify(cchoices), rstory: JSON.stringify(story), rjournal: JSON.stringify(journal) }); } catch {} };
const tell = (title, lines, choice = null) => {
  lines = lines.filter(Boolean); story = [...story, { title, lines, choice }].slice(-4);
  const key = title + '|' + lines.join('|');
  if (lines.length && !journal.some(x => x.title + '|' + x.lines.join('|') === key)) journal = [...journal, { title, lines, act: L.actOf(archive.length).n }].slice(-JOURNAL_MAX);
  saveContracts();
};
// a thing the city kept, walked up to: your camera logs it, in the line of the side you fly for (once a side: flying
// for the other buyer later logs their line beside it; the archive keeps both)
const cityHas = (id, sd) => cityLog[id] === 'both' || cityLog[id] === sd;
const logRemnant = (id, sd) => {
  sd = sd === 'visitor' ? 'visitor' : 'human';
  const r = L.REMNANTS.find(x => x.id === id); if (!r || cityHas(id, sd)) return null;
  cityLog[id] = cityLog[id] ? 'both' : sd;
  try { localStorage.rcity = JSON.stringify(cityLog); } catch {}
  return r[sd];
};
// a contract step done and got out with: the chain moves on, and its people say what came of it
function finishStep(step) {
  cprog[step.contract] = (cprog[step.contract] || 0) + 1;
  tell(`${step.cname}: ${step.name}`, step.after, step.choice && !cchoices[step.contract] ? step.contract : null);
}
// the choice at the end of a contract (who gets the Exit Four recorder): made once, for good
function choose(cid, opt) {
  const step = S.CONTRACT_STEPS.find(st => st.contract === cid && st.choice); if (!step || cchoices[cid]) return;
  const o = step.choice.opts.find(x => x.id === opt); if (!o) return;
  cchoices[cid] = o.id;
  for (const [sd, pts] of Object.entries(o.standing || {})) addStanding(sd, pts);
  if (o.salvage) stash += o.salvage;
  story = story.filter(x => x.choice !== cid);
  tell(`${step.cname}: ${o.name}`, o.after);
  saveStash(); renderBuilds();
}
const contractReady = st => S.contractsOn(side, cprog, archive.length).some(x => x.step === st && !x.locked);
const rewards = () => S.rewardsOf(archive);
// each relic belongs to one side, and only they know its story (LORE.md): getting it out for them opens it
const read = new Set(); try { for (const r of arr(localStorage.rread)) if (S.RELICS.includes(r)) read.add(r); } catch {}
const ownerOf = r => L.RELIC_NOTES[r].side;
const isOpen = id => { const b = S.BUILDS[id], ids = b && b.twin ? [id, b.twin] : [id]; return (b && !b.cost) || ids.some(i => unlocked.has(i) || rewards().has(i)); };   // a build and its twin open together
const hasBlueprint = id => {
  if (blueprints.has(id)) return true;
  // any gear bundled in an unlocked build is also craftable
  return Object.entries(S.BUILDS).some(([bid, b]) => isOpen(bid) && SLOTS.some(sl => b.kit[sl] === id));
};
const streakNow = () => (lastDay === today() || lastDay === yesterday() ? streak : 0);
let stashDirty = false;
const markStashDirty = () => {
  if (meState()?.s === 'in') stashDirty = true;
  else { stashDirty = false; saveStash(); pickBuild(build); }
};
const flushStash = () => {
  if (!stashDirty) return;
  stashDirty = false; saveStash(); pickBuild(build);
};
addEventListener('pagehide', flushStash);
const saveStash = () => {
  cleanLoadout();
  const ac = activeCarry();
  try {
    Object.assign(localStorage, {
      rstash: stash, rcores: cores, rarchive: JSON.stringify(archive), rplate: plate, rplateV: S.PLATING_V, rbench: bench,
      rlocker: JSON.stringify(locker), rloadout: JSON.stringify(loadout), rusestash: useStash ? '1' : '0',
      rblueprints: JSON.stringify([...blueprints]), rpatterns: JSON.stringify(patterns), rrigmods_own: JSON.stringify([...ownedRigMods]), rrigmods: JSON.stringify(activeRigMods),
      rstreak: streak, rday: lastDay, rbonus: bonusDay, runlocked: JSON.stringify([...unlocked]),
      rcarry: JSON.stringify(ac.kit), rmods: JSON.stringify(modPick), rread: JSON.stringify([...read]), rstanding: JSON.stringify(standing),
    });
  } catch {}
};
const syncRigToRoom = () => {
  if (!room) return;
  const ac = activeCarry();
  room.send('bench', { lvl: bench });
  room.send('rigmods', { mods: activeRigMods });
  room.send('carry', { kit: ac.kit, tiers: ac.tiers });
};
function addStanding(sd, pts) {
  if (!pts || !S.BUYERS[sd]) return null;
  const before = S.standingRank(standing[sd]);
  standing[sd] = (standing[sd] || 0) + pts;
  const after = S.standingRank(standing[sd]);
  return { pts, rankedUp: after.level > before.level, rank: after, buyer: S.BUYERS[sd] };
}
const renderStash = () => {
  const el = document.getElementById('stash');
  if (el) {
    const hr = S.standingRank(standing.human), ir = S.standingRank(standing.visitor);
    render(html`
      <span class="pill gold">${stash} SALVAGE</span>
      ${cores ? html`<span class="pill blue">${cores} CORES</span>` : nothing}
      ${locker.length ? html`<span class="pill">LOCKER ${locker.length}/${S.STASH_MAX}</span>` : nothing}
      ${archive.length ? html`<span class="pill blue">ARCHIVE ${archive.length}/${S.RELICS.length}</span>` : nothing}
      ${(hr.level > 1 || ir.level > 1) ? html`<span class="pill">HALE R${hr.level} · IXIL R${ir.level}</span>` : nothing}
      ${streakNow() ? html`<span class="pill gold">${streakNow()}-DAY STREAK</span>` : nothing}
    `, el);
  }
};
renderStash();
saveStash();

// operator logs, one shown while waiting for each launch: the world the drones fight over
// keyed to how your last life ended (endLife -> 'L' event -> localStorage.rlast), skipping lines shown recently
// a brand-new keeper's first launch shows each list's first line (the first minute of the story); localStorage.rheard is set once a life ends
let lastLife = null, seenLogs = [], shownReactive = '';
try {
  const rl = parsed(localStorage.rlast, null); if (rl && typeof rl === 'object' && rl.outcome) lastLife = rl;
  const rs = arr(localStorage.rseen); seenLogs = rs.filter(x => typeof x === 'string').slice(-24);
} catch {}
const saveReactive = () => { try { Object.assign(localStorage, { rlast: JSON.stringify(lastLife), rseen: JSON.stringify(seenLogs) }); } catch {} };
const noteSeen = line => { if (!line) return; seenLogs = [...seenLogs.filter(x => x !== line), line].slice(-24); saveReactive(); };
const firstRun = () => !localStorage.rheard;
const logFor = (n, sd) => { const p = L.pickLog(n, sd, lastLife, { first: firstRun(), seen: seenLogs, relics: archive.length }); shownReactive = p.reactive ? p.text : ''; return p; };
// the voice on the link (Hale for Nine, Ixil for the camp) and, every third run, the north mast crew (Oren, Bea, Tomas, Sef): k is launch, home or down
const voiceFor = (n, sd, k) => {
  const ls = (L.VOICES[sd] || L.VOICES.human)[k];
  if (k === 'launch' && firstRun()) return ls[0];
  if (!firstRun() && n % 3 === 2 && L.CREW && L.CREW[k] && L.CREW[k].length) return L.CREW[k][Math.floor(n / 3) % L.CREW[k].length];
  return k === 'launch' ? ls[1 + (n % (ls.length - 1))] : ls[n % ls.length];
};

const NUM_LIFE = 700;   // ms a damage number stays up

// ---------- input: left thumb moves, right thumb aims and shoots (mouse aims, WASD moves; the gun fires on a lock) ----------
// On touch screens the sticks are Rex virtual joysticks in the bottom corners (the Sticks scene below).
let aimA = null, aiming = false, mouseAim = false;
const mousePos = { x: 0, y: 0, has: false };
const selfAt = { x: 0, y: 0 };   // where your rig is on screen (CSS px): the camera leans ahead of it, so the mouse aims from here
// past DEAD (of its reach) the aim stick aims and shows the line
const DEAD = 0.15;
// your trigger, sent with each step (a tap is one step's pull); the phone runs the server's cooldown on the same
// steps, so it knows which steps a shot's recoil slows (see S.RECOIL)
let pull = false, cool = 0, recoilN = 0;
let dashQueued = 0, dashN = 0, dashCd = 0, dashDx = 0, dashDy = 0;   // step-counted dash prediction, mirroring game.js
// a dash pressed a moment too early (still cooling down, mid-dash) isn't lost: it's kept this long (ms) and goes the
// step it can. dashQueued is when it was pressed (0: not pressed)
const DASH_BUFFER = 150;
let dashAim = null;   // which way the queued dash goes, if it was given one (a flick, toward the mouse): {x, y}, or null for the stick's way
// the move stick isn't sent raw: what's sent ramps toward it a few steps, so a rig gets going, turns and stops with a
// little weight. It's the sent input that ramps, so the server and the phone's prediction move it alike
const MOVE_RAMP = { up: 0.4, stop: 0.5, turn: 0.3 };   // most the sent stick changes in a step: starting, stopping, plus this much more turning hard
const mvS = { x: 0, y: 0 };
let skidT = 0;
const mag = { of: '', ammo: 0, rl: 0, idle: 0 };   // the magazine, kept as the server's loaded() keeps it (so a reload predicts no shots)
// there's no trigger, on a phone or with a mouse: the gun fires on its own while your aim is locked on a rig or a
// sentry (in range, in sight: the brackets on the aim line, the same lock the server bends the shot onto). You aim;
// it shoots. Firing at nothing would only tell the bots and the Seal where you are, so it doesn't
let autoFire = false, mouseFire = false;
const keys = {}, mv = { dx: 0, dy: 0 };   // the move stick, sent every step through the prediction input
const meState = () => room && me ? room.state.players.get(String(me)) : null;
// which way you face when not aiming: your own last firm push on the move stick, known here at once
// (and for a moment after you let go of the aim stick, where you last aimed: as the server does)
let face = null, aimHeldT = -1e9;
const facing = () => {
  const m = meState(), now = performance.now();
  if (aimA !== null) { face = aimA; aimHeldT = now; }
  else if (now - aimHeldT >= S.AIM_HOLD * 1000) face = S.faceOf(mv.dx, mv.dy, face ?? (m ? m.aim : 0));
  return face ?? (m ? m.aim : 0);
};
const TOUCH = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches;   // any touch screen gets the sticks
// a buzz in the hand on the big moments (phones that can: Android; iPhone Safari has no vibrate). Small ones are kept
// apart so a spray doesn't turn into one long hum; a pattern (an array) always goes
let buzzT = 0;
const buzz = ms => {
  if (!TOUCH || typeof navigator.vibrate !== 'function') return;
  const t = performance.now(); if (!Array.isArray(ms) && t - buzzT < 70) return; buzzT = t;
  try { navigator.vibrate(ms); } catch {}
};
const isMobile = () => TOUCH || document.documentElement.clientWidth <= 768;
if (TOUCH) document.body.classList.add('touch');
const syncHints = () => {
  const ch = document.getElementById('ctrl-hint');
  if (ch) ch.textContent = TOUCH ? 'Left thumb moves: flick it to dash. Right thumb aims, and the gun fires on a lock. Stand by crates to loot, hold a green pad to get out.' : 'WASD moves, Space dashes (right-click dashes toward the mouse), the mouse aims. Stand by crates to loot (E equips), hold a green pad to get out.';
};
syncHints();
addEventListener('resize', syncHints);
function bindInput(canvas) {
  // with a mouse: aim from your drone, wherever the pointer is; there's no button to fire, as there's none on a phone
  // (the gun fires while the aim is locked on something). The right-click menu never opens over the game.
  if (!TOUCH) {
    canvas.style.cursor = 'crosshair';
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('pointermove', e => {
      if (!room) return;
      mouseAim = true; mousePos.x = e.clientX; mousePos.y = e.clientY; mousePos.has = true;
      aimA = Math.atan2(e.clientY - selfAt.y, e.clientX - selfAt.x);
    });
    canvas.addEventListener('pointerdown', e => {
      if (room && e.button === 2) {   // right-click: dash toward the mouse
        const dx = e.clientX - selfAt.x, dy = e.clientY - selfAt.y, l = Math.hypot(dx, dy);
        dashQueued = performance.now(); dashAim = l > 4 ? { x: dx / l, y: dy / l } : null; return;
      }
      if (!room || e.button !== 0) return;
      mouseAim = true; mousePos.x = e.clientX; mousePos.y = e.clientY; mousePos.has = true;
      aimA = Math.atan2(e.clientY - selfAt.y, e.clientX - selfAt.x);
      mouseFire = true; pull = true;
    });
    addEventListener('pointerup', e => { if (e.button === 0) mouseFire = false; });
  }
  // keys by where they are on the keyboard (e.code), so a modifier (shift, option) or another layout never leaves one
  // stuck down: WASD or the arrows walk, Space / Shift dashes
  const DIRS = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  const keyInput = () => { mv.dx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0); mv.dy = (keys.d ? 1 : 0) - (keys.u ? 1 : 0); };
  const releaseAll = () => { for (const k in keys) keys[k] = 0; dashQueued = false; mouseFire = false; keyInput(); };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.metaKey) return;   // ⌘-shortcuts are the browser's (and a Mac sends no key-up under ⌘)
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { e.preventDefault(); if (!e.repeat) { dashQueued = performance.now(); dashAim = null; } return; }
    const d = DIRS[e.code]; if (!d) return;
    e.preventDefault(); keys[e.code] = 1; keys[d] = 1; keyInput();
  });
  addEventListener('keyup', e => {
    if (e.key === 'Meta') { releaseAll(); return; }   // after a ⌘-shortcut, start clean
    const d = DIRS[e.code]; if (!d) return;
    keys[e.code] = 0; keys[d] = Object.keys(DIRS).some(c => DIRS[c] === d && keys[c]) ? 1 : 0; keyInput();   // W and ↑ both held: still up
  });
  // switching away (⌘-tab, another window, a hidden tab) lets go of everything, so you don't come back walking or firing
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
}
// ---------- prediction: your own drone moves the moment you push the stick ----------
// Colyseus runs the same movement step as the server (shared/sim.js, Rapier against the walls) on
// every stick input, then checks it against the server's answer; everyone else is smoothed between updates.
let predict = null, moveInput = null, myDrone = null, phys = null, myCol = null;
const DEBUG = /[?&]debug\b/.test(location.search), corrections = [];
function buildPhysics(ws) { phys = S.makeWorld(ws || []); myCol = S.addDrone(phys, 0, 0, null); }
function startPrediction() {
  predict = Predict.get(room, { mode: 'lerp', delay: 80 });
  predict.attachAll('players', { fields: ['x', 'y'], snap: 150 });
  predict.attachAll('sentries', { fields: ['x', 'y'], snap: 150 });
  moveInput = room.input({ mode: 'reliable' });
}
function predictSelf() {   // once your drone is in the state, its movement runs here too
  const self = meState();
  if (!self || myDrone) return;
  myDrone = predict.reconciler(self, {
    input: moveInput, fields: ['x', 'y'], snap: 150, smoothMs: 80,
    // with ?debug in the address, every reconcile's correction (how far the server's answer moved your
    // drone from where the phone had it) is kept in brakinglight.corrections, for play tests
    ...(DEBUG ? { warnOnDivergence: 8, onReconcile: () => corrections.push(myDrone.lastCorrectionMag) } : {}),
    step: (ctx, state, cmd) => {
      const p = meState(); if (!p || p.s !== 'in' || !phys) return;
      const half = room.state.size / 2;
      let r = cmd.dashing
        ? S.moveDrone(phys, myCol, state.x, state.y, cmd.ddx, cmd.ddy, S.DASH.speed, ctx.dt, half)
        : S.moveDrone(phys, myCol, state.x, state.y, cmd.dx, cmd.dy, S.speedOf(p, p.stim, cmd.s, { tiers: { weapon: p.wt, armor: p.at, gadget: p.gt }, rigMods: activeRigMods, build: p.build }), ctx.dt, half);
      // then out of any drone it now overlaps, as the server does (other drones at their latest server positions)
      room.state.players.forEach(o => { if (o !== p && o.s === 'in') r = S.pushApart(phys, myCol, r, o, ctx.dt, half); });
      state.x = r.x; state.y = r.y;
    },
  });
}
let stepWKey = '', stepWVal = null;
function stepWeaponFor(self) {
  if (!self || self.s !== 'in') return null;
  const k = `${self.weapon}:${self.wt || 1}|${self.mods || ''}|${self.build || ''}|${activeRigMods.join(',')}`;
  if (k === stepWKey) return stepWVal;
  stepWKey = k;
  const W0 = S.weaponStats(S.gearStats(self.weapon, self.wt) || self.weapon, self.mods);
  const meFx = S.rigModEffects(activeRigMods), bFx = S.BUILDS[self.build];
  stepWVal = W0 ? { ...W0, range: bFx && bFx.rangeMult ? Math.min(S.REACH, Math.round(W0.range * bFx.rangeMult)) : W0.range, mag: W0.mag ? Math.max(1, Math.round(W0.mag * meFx.mag)) : W0.mag, reload: W0.reload ? +(W0.reload * ((bFx && bFx.reload) || 1) * meFx.reload).toFixed(2) : W0.reload } : null;
  return stepWVal;
}
function sendSteps(scene) {   // one input per fixed step that's due
  predictSelf();
  const n = predict.tick(performance.now()), self = meState();
  const W = stepWeaponFor(self);
  const mk = self ? `${self.weapon}:${self.wt || 1}|${self.mods || ''}` : '';
  if (!self || self.s !== 'in') { dashQueued = 0; dashN = 0; dashCd = 0; mvS.x = mvS.y = 0; }
  // a shot's or dash's effects draw from where your drone is shown, so they wait until the frame's inputs are sent:
  // a shown position read between predict.tick() and the sends is one step stale (Colyseus warns about it)
  const fx = [];
  for (let i = 0; i < n; i++) {
    const f = autoFire || mouseFire, slowed = recoilN > 0; recoilN--;
    if (dashQueued && performance.now() - dashQueued > DASH_BUFFER) { dashQueued = 0; dashAim = null; }
    const wantDash = !!dashQueued && !!self && self.s === 'in' && dashN <= 0 && dashCd <= 0;
    if (wantDash) {
      dashQueued = 0;
      const dir = dashAim || S.dashDir(mv.dx, mv.dy, facing()); dashAim = null;
      dashDx = dir.x; dashDy = dir.y; dashN = S.DASH.steps; dashCd = S.DASH.cd;
      if (scene && scene.U) { const dx = dashDx, dy = dashDy; fx.push(() => scene.onLocalDash(self, dx, dy)); }
    }
    const dashing = dashN > 0;
    {   // ramp the sent stick toward the real one
      const tl = Math.hypot(mv.dx, mv.dy), cl = Math.hypot(mvS.x, mvS.y);
      const turn = tl > 0.01 && cl > 0.01 ? (1 - (mv.dx * mvS.x + mv.dy * mvS.y) / (tl * cl)) / 2 : 0;   // 0 the same way, 1 straight back
      const maxD = tl < 0.01 ? MOVE_RAMP.stop : MOVE_RAMP.up + MOVE_RAMP.turn * turn;
      let ddx = mv.dx - mvS.x, ddy = mv.dy - mvS.y; const dl = Math.hypot(ddx, ddy);
      if (dl > maxD) { ddx *= maxD / dl; ddy *= maxD / dl; }
      if (scene && scene.U && self && self.s === 'in' && !dashing && cl > 0.7 && (tl < 0.01 || turn > 0.6) && performance.now() - skidT > 220) {   // a hard stop or turn kicks up dust
        skidT = performance.now(); fx.push(() => scene.skid(self, mvS.x, mvS.y));
      }
      mvS.x += ddx; mvS.y += ddy; if (Math.hypot(mvS.x, mvS.y) < 0.02) mvS.x = mvS.y = 0;
    }
    if (W) {   // as the server's playerFire (and loaded)
      pull = pull || f; cool -= S.STEP; mag.idle += S.STEP;
      if (mag.of !== mk) Object.assign(mag, { of: mk, ammo: W.mag, rl: 0 });
      let ready = true;
      if (mag.rl > 0) { mag.rl -= S.STEP; if (mag.rl <= 0) { mag.rl = 0; mag.ammo = W.mag; } ready = false; }
      else if (mag.ammo < W.mag && mag.idle > S.RELOAD_IDLE) { mag.rl = W.reload; ready = false; }
      if (pull && cool <= 0 && ready && mag.ammo > 0) {
        cool = 1 / W.rate; recoilN = S.RECOIL; pull = false; mag.ammo--; mag.idle = 0; if (mag.ammo <= 0) mag.rl = W.reload;
        if (scene && scene.U) { const left = mag.ammo; fx.push(() => scene.onLocalShot(self, W, left)); }
      }
    }
    Object.assign(moveInput.data, { dx: mvS.x, dy: mvS.y, a: aimA ?? 0, aiming: aimA !== null, f, s: slowed, dash: wantDash, dashing, ddx: dashDx, ddy: dashDy });
    moveInput.send();
    if (dashN > 0) dashN--;
    if (dashCd > 0) dashCd--;
  }
  for (const f of fx) f();
}
// the screen's size in CSS pixels: the layout viewport, which a pinch zoom doesn't change (innerWidth does, on iPhone)
const screenW = () => document.documentElement.clientWidth, screenH = () => document.documentElement.clientHeight;
// no zooming the game: iPhone Safari ignores the page's no-zoom setting, so outside the join screen
// every touch's default (pinch, double-tap zoom, the magnifier) is cancelled before anything else sees it.
// The sticks and the Equip button run on pointer events, which still fire.
// Touches on the game's canvas and touch sticks are left to their own handlers.
// (the launch panel and the full-screen panels scroll, so their touches keep their default: a drag scrolls them)
const noDefault = e => { if (e.cancelable && (!e.target.closest || !(e.target.closest('#builds,#archive,#modbench,#workshop,#sticks') || e.target.tagName === 'CANVAS'))) e.preventDefault(); };
for (const ev of ['touchstart', 'touchmove', 'touchend', 'dblclick', 'gesturestart', 'gesturechange', 'gestureend']) addEventListener(ev, noDefault, { passive: false, capture: true });
// buttons fire on pointerdown (quick, in a fight), but in a list that scrolls a thumb that lands on a button to drag the
// list would press it: there, a touch on a button only counts when the finger lifts without having scrolled (the browser
// cancels the touch once it turns into a scroll). Mouse clicks and scripted taps go straight through.
const SCROLLS = '#builds,#archive,#modbench,#workshop';
let heldTap = null, replaying = false;
addEventListener('pointerdown', e => {
  if (replaying || e.pointerType !== 'touch' || !e.target.closest) return;
  const btn = e.target.closest('button'); if (!btn || !btn.closest(SCROLLS)) return;
  e.stopImmediatePropagation(); heldTap = { btn, id: e.pointerId, x: e.clientX, y: e.clientY };
}, { capture: true });
addEventListener('pointerup', e => {
  const h = heldTap; if (!h || e.pointerId !== h.id) return; heldTap = null;
  if (Math.hypot(e.clientX - h.x, e.clientY - h.y) > 12 || !h.btn.isConnected) return;
  replaying = true; try { h.btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', clientX: e.clientX, clientY: e.clientY })); } finally { replaying = false; }
}, { capture: true });
addEventListener('pointercancel', e => { if (heldTap && e.pointerId === heldTap.id) heldTap = null; }, { capture: true });
// and if the phone zooms anyway, setting the viewport again snaps it back to 1x
const viewport = document.querySelector('meta[name=viewport]'), VIEW = viewport.content;
if (window.visualViewport) visualViewport.addEventListener('resize', () => {
  if (visualViewport.scale > 1.01) { viewport.content = VIEW + ',minimum-scale=1'; requestAnimationFrame(() => { viewport.content = VIEW; }); }
});

const shown = p => ({ x: predict.value(p, 'x'), y: predict.value(p, 'y') });   // where to draw a drone
// the pad to head for: a lift called near you, else the nearest open one, else the nearest about to open
function nearestPad(st, self) {
  let best = null, bs = Infinity;
  for (const d of st.pads) {
    const dist = Math.hypot(d.x - self.x, d.y - self.y), s = dist * (d.call && dist < 900 ? 0.3 : d.open ? 1 : 1.6);
    if (s < bs) { bs = s; best = d; }
  }
  return best;
}

// the starter builds, side, and bounties: configured calmly on the Join screen, with a focused Mission + quick-swap drawer on the launch screen
let build = 'scavenger'; try { if (S.BUILDS[localStorage.rbuild]) build = localStorage.rbuild; } catch {}
const buildBar = document.getElementById('builds'), brandEl = document.getElementById('brand');
let side = 'human'; try { if (localStorage.rside === 'visitor') side = 'visitor'; } catch {}
const SIDE_META = [['human', 'NINE', 'HUMAN RIGS'], ['visitor', 'THE CAMP', 'VISITOR RIGS']];
const sideLabel = id => (id === 'visitor' ? 'THE CAMP' : 'NINE');
let drawerOpen = false;
const jobs = { human: '', visitor: '' }; try { Object.assign(jobs, obj(localStorage.rjobs)); } catch {}
let jobsOf = 0;   // the buyers' shift (state.shift): their offers change every few minutes
let deal = 0;   // the world's start in the bounty draw (state.deal): offers are for deal + jobsOf
// AUTO (the default): each launch takes the next mission type in turn (S.autoPick: RETRIEVE, RECORD, HOLD, DELIVER, GUARD,
// HUNT, HAUL), of what's on offer, at the tier that suits where you are, as bots do by their stage: easy for a new
// operator, medium a few days in, hard for a veteran. Picking one yourself turns it off; AUTO-PICK turns it back on
let jobAuto = true; try { if (localStorage.rjobauto === '0') jobAuto = false; } catch {}
let autoType = ''; try { autoType = localStorage.rautotype || ''; } catch {}   // the type AUTO last launched on: the next launch takes the next type
let missionOpen = false;
const autoTier = () => (plate >= 6 || archive.length >= 16 ? 2 : plate >= 2 || archive.length >= 4 ? 1 : 0);
// the Warden's missions are only on offer while it's in the city (the server holds to that too); wback: when it's back
const wardenOut = () => !(room && room.state) || !!room.state.wup;
const doable = j => !S.needsWarden(j) || wardenOut();
const wardenBack = () => { const s = (room && room.state && room.state.wback) || 0; return s ? `BACK IN ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'BACK SOON'; };
const job = () => {
  const st = !jobAuto && S.stepFor(jobs[side], side);
  if (st && contractReady(st) && doable(st)) return st;   // a contract step (only ever picked by hand)
  const own = !jobAuto && !st && S.bountyFor(jobs[side], side, deal + jobsOf);
  if (own && doable(own)) return own;   // (picked by hand, but about the Warden while it's down: AUTO's pick meanwhile)
  const ls = S.bountiesOn(deal + jobsOf, side), steps = S.contractsOn(side, cprog, archive.length).filter(x => x.step && !x.locked).map(x => x.step);
  return S.autoPick([...ls, ...steps].filter(doable), autoType, autoTier()) || ls.find(doable) || ls[0];
};
const setJobAuto = on => { jobAuto = on; try { localStorage.rjobauto = on ? '1' : '0'; } catch {} };
// your rival (the rig that last downed you: down it for REVENGE_PAY) and your wreck (where you went down: your dropped
// loot lies there for ITEM_LIFE, and your next run marks it)
let rival = null, wreck = null, watchRival = false;
const isRival = p => !!(rival && p && p.id === rival.id && p.name === rival.name);
// seconds your wreck's loot has left while you're out on another run (0: none, gone, or you've reached it)
const wreckLeft = self => {
  if (!wreck || self.s !== 'in') return 0;
  const left = S.ITEM_LIFE - (performance.now() - wreck.t) / 1000;
  if (left <= 0 || Math.hypot(wreck.x - self.x, wreck.y - self.y) < 70) { wreck = null; return 0; }
  return left;
};
let jobDone = false, launchedJob = null;   // this life's bounty (as the server set it at launch), and whether it's done
const buildLaunchCost = id => S.buildCost(id, standing[side]);   // a rig costs the same whether or not you bring gear
const modLaunchCost = (ms = modPick) => S.cleanMods(ms).reduce((s, id) => s + (carriedMods().includes(id) ? 0 : (S.MODS[id]?.cost || 0)), 0);
const launchWeapon = () => (carry && carry.weapon) || (S.BUILDS[build] ? S.BUILDS[build].kit.weapon : S.STARTERS[side].weapon);
const canLaunch = id => isOpen(id) && (buildLaunchCost(id) <= stash);
function trimMods() {
  modPick = S.cleanMods(modPick);
  const avail = Math.max(0, stash - buildLaunchCost(build));
  while (modLaunchCost(modPick) > avail) {
    const idx = [...modPick].reverse().findIndex(id => !carriedMods().includes(id));
    if (idx < 0) break;
    modPick.splice(modPick.length - 1 - idx, 1);
  }
}
function sendMods() { if (room) room.send('mods', { mods: modPick }); }
function setUseStash(on) {
  useStash = !!on && hasStashLoadout();
  saveStash();
  syncRigToRoom();
  pickBuild(build);
}
const buildDesc = b => {
  const arm = GEAR[S.STARTERS[b.side].weapon].name;
  const extra = SLOTS.map(sl => b.kit[sl]).filter(k => k && !S.SIDEARMS.includes(k)).map(k => GEAR[k].name);
  return extra.length ? (S.SIDEARMS.includes(b.kit.weapon) ? arm + ' + ' : '') + extra.join(' + ') : arm;
};
const tap = fn => e => { e.preventDefault(); e.stopPropagation(); fn(); };
// the next permanent upgrade (S.nextUpgrade: the cheapest you can afford, else the cheapest to save for), what it's
// called, what it does and what it costs; the launch screen offers it as one button, the Workshop lists the rest
const upOpts = () => ({ plate, bench, owned: [...ownedRigMods], items: SLOTS.map(sl => lockerByUid(loadout[sl])).filter(Boolean) });
const upName = u => u.kind === 'plating' ? `+${u.ar} ARMOR, FOR GOOD` : u.kind === 'energy' ? `RIG ENERGY ${u.cap - 1}→${u.cap}`
  : u.kind === 'rigmod' ? `RIG MOD: ${S.RIG_MODS[u.id].name}` : `${GEAR[u.id].name} → ${S.GEAR_TIERS[u.tier].name}`;
const upWhy = u => u.kind === 'plating' ? 'EVERY LAUNCH STARTS WITH MORE ARMOR' : u.kind === 'energy' ? 'ROOM FOR ANOTHER RIG MOD'
  : u.kind === 'rigmod' ? S.RIG_MODS[u.id].desc
  : GEAR[u.id].slot === 'weapon' ? 'MORE DAMAGE, MAG AND RANGE' : GEAR[u.id].slot === 'armor' ? 'MORE ARMOR' : 'A STRONGER GADGET';
const costTxt = c => `${c.salvage}S${c.cores ? ` + ${c.cores}C` : ''}`;
const canPay = c => stash >= c.salvage && cores >= c.cores;
const shortTxt = c => [stash < c.salvage && `${c.salvage - stash}S`, cores < c.cores && `${c.cores - cores}C`].filter(Boolean).join(' + ');
function buyUpgrade(u) {
  if (!u || !canPay(u)) return false;
  if (u.kind === 'plating') { if (!S.PLATING[plate]) return false; plate++; if (room) room.send('plate', { lvl: plate }); }
  else if (u.kind === 'energy') { if (!S.ENERGY_LEVELS[bench + 1]) return false; bench++; }
  else if (u.kind === 'rigmod') {
    if (ownedRigMods.has(u.id)) return false;
    ownedRigMods.add(u.id);
    activeRigMods = S.validRigMods([...activeRigMods, u.id], bench);   // socketed at once if it fits
  } else { const it = lockerByUid(u.uid); if (!it || it.tier >= 3) return false; it.tier++; }
  stash -= u.salvage; cores -= u.cores; sfx('pickup');
  saveStash(); syncRigToRoom(); pickBuild(build);
  return true;
}
// what the Workshop has for you right now: upgrades you can afford, and gear you can craft
const readyUps = () => S.upgradeOptions(upOpts()).filter(canPay);
const readyCrafts = () => (locker.length >= S.STASH_MAX ? [] : Object.keys(GEAR).filter(id => !S.SIDEARMS.includes(id) && hasBlueprint(id) && canPay(S.craftCost(id))));
let prefsOpen = false;
const togLbl = (on, a, b) => html`<i class=${on ? 'on' : ''}>${on ? a : b}</i>`;
function renderBuilds() {
  const offered = S.bountiesOn(deal + jobsOf, side), pickedJob = job(), pt = S.TIERS[pickedJob.tier] || S.TIERS[0];
  // the contracts on your side's board: open ones, and the next one still shut (the archive isn't far enough along)
  const onBoard = S.contractsOn(side, cprog, archive.length).filter(x => !x.done), shut = onBoard.filter(x => x.locked).sort((a, b) => a.c.from - b.c.from)[0];
  const board = [...onBoard.filter(x => !x.locked), ...(shut ? [shut] : [])];
  const st0 = room && room.state, sharedLine = c => (c.shared && st0 ? html`<span class="shared">${c.id === 'pump' ? 'PURIFIER 4' : "DECK FOUR'S FANS"}: ${st0[c.id] || 0}/${c.shared.need} BROUGHT IN BY EVERY CREW</span>` : nothing);
  const card = story[0];
  const sideBuilds = Object.entries(S.BUILDS).filter(([, d]) => d.side === side);
  const openBuilds = sideBuilds.filter(([id]) => isOpen(id));
  const lockedN = sideBuilds.length - openBuilds.length;
  const hasStash = hasStashLoadout(), stashOn = useStash && hasStash, stPts = standing[side], cm = carriedMods();
  const cur = S.BUILDS[build] || openBuilds[0][1];
  const curCost = S.buildCost(build, stPts), curCostTxt = curCost ? `${curCost} SALVAGE` : 'STARTER';
  const up = S.nextUpgrade(upOpts(), stash, cores), upReady = up && canPay(up);
  const veteran = !firstRun();   // (the Workshop and Archive show once your first run is over)
  const nUps = readyUps().length, nCraft = readyCrafts().length;
  const wsSub = nUps ? `${nUps} UPGRADE${nUps > 1 ? 'S' : ''} READY ›` : nCraft ? `${nCraft} READY TO CRAFT ›` : locker.length ? `LOCKER ${locker.length}/${S.STASH_MAX} ›` : 'GEAR, CRAFTING, RIG MODS ›';
  // a mission's job, its type as a coloured chip ahead of the rest ("HUNT" · "DOWN A SENTRY")
  const jobLine = j => { const v = S.MISSION_VERB[j.type], rest = v && j.desc.startsWith(v + ': ') ? j.desc.slice(v.length + 2) : j.desc; return html`<span class="verb v-${j.type}">${v || 'MISSION'}</span>${rest}`; };
  const tierTag = b => { const t = S.TIERS[b.tier] || S.TIERS[0]; return html`<span class="tier"><span class="t${b.tier}">${t.name} +${b.pay}${t.cores ? ` +${t.cores}C` : ''}</span>${t.relic ? html`<span class="relic-tag">+RELIC</span>` : nothing}</span>`; };
  render(html`
    ${hasStash || carry ? html`<div class="carry ${hasStash && !stashOn ? 'off' : ''}">
      ${hasStash ? html`
        <div class="crow">
          <span class="what"><b>YOUR GEAR:</b> ${stashLoadoutNames()}${stashOn ? nothing : html`<i>STAYS IN THE LOCKER</i>`}</span>
          ${stashOn ? html`<i class="warn">LOST IF DOWNED</i>` : nothing}
          <button class="mode ${stashOn ? 'on' : ''}" @pointerdown=${tap(() => setUseStash(true))}>BRING IT</button>
          <button class="mode ${!stashOn ? 'on' : ''}" @pointerdown=${tap(() => setUseStash(false))}>LEAVE IT</button>
        </div>
      ` : html`
        <span class="what"><b>KEEPING GUN MODS:</b> ${carryNames()}<i>FREE</i></span>
      `}
    </div>` : nothing}
    ${card ? html`<div class="story">
      <b>${card.title}</b>
      ${card.lines.map(l => html`<p>${l}</p>`)}
      ${card.choice && !cchoices[card.choice] ? html`<div class="ask">${S.CONTRACT_STEPS.find(x => x.contract === card.choice && x.choice).choice.ask}</div>
        ${S.CONTRACT_STEPS.find(x => x.contract === card.choice && x.choice).choice.opts.map(o => html`<button class="opt" @pointerdown=${tap(() => choose(card.choice, o.id))}><b>${o.name}</b><span>${o.desc}</span></button>`)}`
        : html`<button class="ok" @pointerdown=${tap(() => { story = story.slice(1); saveContracts(); renderBuilds(); })}>${story.length > 1 ? 'NEXT ›' : 'OK'}</button>`}
    </div>` : nothing}
    <div class="front">
      <button class="who ${prefsOpen ? 'on' : ''}" aria-label="Callsign and settings" @pointerdown=${tap(() => { prefsOpen = !prefsOpen; renderBuilds(); })}><b>${pilotName()}</b><span>${prefsOpen ? '▴' : '⚙'}</span></button>
      <button class="watch" @pointerdown=${tap(nextWatch)}><b>${watchName() ? `${watchRival ? 'YOUR KILLER:' : 'WATCHING'} ${watchName()}` : 'WATCHING THE CITY'}</b><span>NEXT RIG ›</span></button>
      <button class="hide" aria-label="Hide the menus and just watch" title="Hide UI (H)" @pointerdown=${tap(() => setUiOff(true))}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 8h2V6h2V5h6v1h2v2h2v1h-2v2h-2v1H5v-1H3V9H1z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6.5 6.5h3v3h-3z" fill="currentColor"/></svg></button>
    </div>
    ${prefsOpen ? html`<div class="prefs">
      <div class="nrow">
        <input .value=${pilotName()} maxlength="12" placeholder="Callsign" aria-label="Your callsign" spellcheck="false" autocomplete="off"
          @focus=${e => e.target.select()} @change=${e => setName(e.target.value)} @keydown=${e => { if (e.key === 'Enter') e.target.blur(); }}>
        <button class="roll" aria-label="Pick another random callsign" @pointerdown=${tap(() => setName(S.randomPilotName(pilotName())))}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h12v12H2z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.5 4.5h2v2h-2zM9.5 4.5h2v2h-2zM7 7h2v2H7zM4.5 9.5h2v2h-2zM9.5 9.5h2v2h-2z" fill="currentColor"/></svg></button>
      </div>
      <button class="tog" @pointerdown=${tap(() => { setPref('details', !pref.details); renderBuilds(); })}>LOOT CARD ${togLbl(pref.details, 'FULL STATS', 'SIMPLE')}</button>
      <button class="tog" @pointerdown=${tap(() => { setPref('autoTake', !pref.autoTake); renderBuilds(); })}>TAKE STRONGER GEAR BY ITSELF ${togLbl(pref.autoTake, 'ON', 'OFF')}</button>
      <button class="tog" @pointerdown=${tap(() => { setPref('feedAll', !pref.feedAll); renderBuilds(); })}>NEWS FEED ${togLbl(pref.feedAll, 'EVERYTHING', 'NEAR YOU')}</button>
    </div>` : nothing}
    <button class="arch-btn crew-btn" @pointerdown=${tap(shareCrew)}>
      <b>${Date.now() - crewCopied < 2000 ? 'LINK COPIED: SEND IT!' : 'INVITE FRIENDS'}</b>
      <span class="wanted">${crewSize() > 1 ? `CREW: ${crewSize()} ONLINE` : 'PLAY AS A CREW ›'}</span>
    </button>
    <button class="launch" @pointerdown=${tap(launch)}>${launching ? 'LAUNCHING...' : 'LAUNCH INTO THE CITY'}<span>${cur.name} · ${curCostTxt}</span></button>
    <button class="mission ${missionOpen ? 'on' : ''}" @pointerdown=${tap(() => { missionOpen = !missionOpen; renderBuilds(); })}>
      <div class="lo-info"><b>${jobLine(pickedJob)}</b><span class="mission-sub">${tierTag(pickedJob)}${pickedJob.contract ? html`<i>${pickedJob.cname} · ${pickedJob.giver}</i>` : nothing}</span></div>
      <span class="lo-act">${missionOpen ? 'DONE ▴' : jobAuto ? 'AUTO ▾' : 'CHANGE ▾'}</span>
    </button>
    ${missionOpen ? html`<div class="jobs">
      ${offered.map(b => !doable(b)
        ? html`<div class="job locked"><b>${b.name}</b>${tierTag(b)}<span>THE WARDEN IS DOWN: ${wardenBack()}</span></div>`
        : html`<button class="job ${!jobAuto && pickedJob.id === b.id ? 'on' : ''}" @pointerdown=${tap(() => { setJobAuto(false); missionOpen = false; pickJob(b.id); })}>
          <b>${b.name}</b>${tierTag(b)}<span>${jobLine(b)}</span>
        </button>`)}
      <button class="job-auto ${jobAuto ? 'on' : ''}" @pointerdown=${tap(() => { setJobAuto(true); missionOpen = false; pickJob(jobs[side]); })}>AUTO-PICK: A NEW KIND OF MISSION EACH LAUNCH, AT YOUR RIG'S TIER</button>
      ${board.length ? html`<div class="jobs-head">CONTRACTS</div>` : nothing}
      ${board.map(({ c, step, locked }) => locked
        ? html`<div class="job contract locked"><b>${c.name}<i>${c.giver}</i></b><span>OPENS AT ${c.from} RELICS</span></div>`
        : !doable(step) ? html`<div class="job contract locked"><b>${c.name}<i>${c.giver}</i></b><span>THE WARDEN IS DOWN: ${wardenBack()}</span></div>`
        : html`<button class="job contract ${!jobAuto && pickedJob === step ? 'on' : ''}" @pointerdown=${tap(() => { setJobAuto(false); missionOpen = false; pickJob(step.id); })}>
          <b>${c.name}<i>${c.giver}${step.of > 1 ? ` · STEP ${step.step + 1}/${step.of}` : ''}</i></b>${tierTag(step)}<span>${jobLine(step)}</span>${sharedLine(c)}
        </button>`)}
    </div>` : nothing}
    <button class="loadout-bar" @pointerdown=${tap(() => { drawerOpen = !drawerOpen; renderBuilds(); })}>
      <div class="lo-info">
        <b>RIG: ${sideLabel(side)} · ${cur.name} (${curCostTxt})</b>
        <span>${carry ? 'CARRYING: ' + carryNames() : buildDesc(cur)}</span>
      </div>
      <span class="lo-act">${drawerOpen ? 'DONE ▴' : 'CHANGE ▾'}</span>
    </button>
    <div class="lo-drawer ${drawerOpen ? 'open' : ''}">
      ${SIDE_META.map(([id, label, rigs]) => html`
        <button class="side ${id === 'visitor' ? 'visitor' : ''} ${side === id ? 'on' : ''}" @pointerdown=${tap(() => pickSide(id))}>
          <b>${label}<i>${rigs}</i></b>
        </button>
      `)}
      ${openBuilds.map(([id, d]) => {
        const cost = S.buildCost(id, stPts), price = cost ? `${cost} SALVAGE` : 'STARTER';
        const cls = [!d.cost && 'scav', id === build && 'on', cost > stash && 'poor'].filter(Boolean).join(' ');
        return html`<button class=${cls} @pointerdown=${tap(() => pickBuild(id))}>
          <b>${d.name}<i>${price}</i></b><span>${buildDesc(d)}</span>${d.trait ? html`<span class="trait">${d.trait}</span>` : nothing}
        </button>`;
      })}
      <div class="modrow">
        ${[0, 1].map(i => {
          const id = modPick[i], m = id && S.MODS[id], kept = id && cm.includes(id);
          return html`<button class="mslot ${kept ? 'kept' : ''}" @pointerdown=${tap(() => openModBench(i))}>
            ${m ? html`<b style="color:${m.color}">GUN MOD ${i + 1}: ${m.name}<i>${kept ? 'KEPT' : `${m.cost}S`}</i></b>${m.trait ? S.TRAITS[m.trait].name : m.desc.split(',')[0]}`
              : html`<b>GUN MOD ${i + 1}<i>EMPTY</i></b>TAP FOR BEA'S BENCH`}
          </button>`;
        })}
      </div>
    </div>
    ${up ? (upReady
      ? html`<button class="up-btn ready" @pointerdown=${tap(() => buyUpgrade(up))}><b>UPGRADE: ${upName(up)}</b><span>${upWhy(up)} · ${costTxt(up)}</span></button>`
      : html`<button class="up-btn" @pointerdown=${tap(() => openWorkshop('ready'))}><b>NEXT UPGRADE: ${upName(up)}</b><span>${shortTxt(up)} MORE TO GO ›</span></button>`) : nothing}
    ${veteran ? html`
      <button class="ws-btn" @pointerdown=${tap(() => openWorkshop('ready'))}>
        <b>WORKSHOP</b>
        <span class="wanted ${nUps || nCraft ? 'hot' : ''}">${wsSub}</span>
      </button>
      <button class="arch-btn" @pointerdown=${tap(openArchive)}>
        <b>ARCHIVE<em> (${archive.length}/${S.RELICS.length})</em></b>
        <span class="wanted">${lockedN ? `UNLOCK ${lockedN} MORE RIGS ›` : `BONUS: ${S.wantedOn(today())} ›`}</span>
      </button>` : nothing}
  `, buildBar);
  renderStash();
}
// your callsign: kept on the phone, sent to the room as it changes
const pilotName = () => { try { return localStorage.rname || 'Raider'; } catch { return 'Raider'; } };
function setName(v) {
  v = String(v || '').trim().slice(0, 12); if (!v) { renderBuilds(); return; }
  try { localStorage.rname = v; } catch {}
  if (room) room.send('name', { name: v });
  renderBuilds();
}
// on the launch screen the camera follows some rig in the field (the room picks it and says which with 'watch')
let watchId = 0;
const watched = () => { const st = watchId && room && room.state, k = String(watchId); return st && st.players ? st.players.get(k) || st.sentries.get(k) : null; };   // (a rig, or the Warden when the field is empty)
const watchName = () => { const p = watched(); return p ? clean(p.name) : ''; };
const nextWatch = () => { if (room) room.send('watch', {}); };
// your crew: the code in the link you send (?crew=...). Everyone who opens it is on your crew: you drop in next to each
// other, see each other on the map, share what you pick up and can't shoot each other. Opened without one, the link is
// your own (kept on this phone, so a link you sent yesterday still finds you)
const CREW_RE = /^[a-z0-9]{4,12}$/;
const newCrew = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
const crewCode = (() => {
  const q = (new URLSearchParams(location.search).get('crew') || '').toLowerCase();
  if (CREW_RE.test(q)) return q;
  try { return CREW_RE.test(localStorage.rcrew || '') ? localStorage.rcrew : (localStorage.rcrew = newCrew()); } catch { return newCrew(); }
})();
const crewLink = () => `${location.origin}/?crew=${crewCode}`;
const myTeam = () => { const st = room && room.state, p = st && st.players && st.players.get(String(me)); return p ? p.team : 0; };
const crewmate = p => !!(p && p.id !== me && p.team && p.team === myTeam());
const crewSize = () => { const t = myTeam(); let n = 0; if (t) room.state.players.forEach(p => { if (p.team === t) n++; }); return n || 1; };
let crewCopied = 0;
async function shareCrew() {
  const url = crewLink();
  try {
    if (TOUCH && navigator.share) { await navigator.share({ title: 'Braking Light', text: 'Join my crew in the city', url }); return; }
    await navigator.clipboard.writeText(url);
  } catch (e) {
    if (e && e.name === 'AbortError') return;   // (closed the share sheet)
    try { const t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); } catch { prompt('Send this link to your friends:', url); return; }
  }
  crewCopied = Date.now(); renderBuilds();
  setTimeout(() => { if (Date.now() - crewCopied >= 1900) renderBuilds(); }, 2000);
}
// HIDE UI on the launch screen (the eye by WATCHING, or H on a keyboard): every panel off the screen, just the city and
// the rig you're watching; SHOW UI (the same eye, struck through, or H again) brings them back, and so does dropping into a run.
const uiToggle = document.getElementById('ui-toggle');
let uiOff = false, onViewBand = null;
function setUiOff(on) {
  uiOff = !!on;
  document.body.classList.toggle('ui-off', uiOff);
  if (onViewBand) onViewBand();
}
uiToggle.addEventListener('pointerdown', tap(() => setUiOff(!uiOff)));
addEventListener('keydown', e => {
  if (e.code !== 'KeyH' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'INPUT') return;
  if (buildBar.style.display === 'grid') setUiOff(!uiOff);
});
// into the city with what's picked here (the room already has the picks: they're sent as they change)
let launching = false;
function launch() {
  if (!room || launching) return;
  const self = meState(); if (self && self.s === 'in') return;
  launching = true; renderBuilds();
  const j = job(); room.send('job', { id: j.id }); room.send('launch', {});
  if (jobAuto) { autoType = S.typeOf(j); try { localStorage.rautotype = autoType; } catch {} }
  setTimeout(() => { if (launching) { launching = false; renderBuilds(); } }, 5000);   // (in case it never went)
}
function pickSide(id) {
  side = id; try { localStorage.rside = id; } catch {}
  if (room) room.send('side', { id });
  pickBuild(S.buildFor(build, id), true);   // each side has its own builds: the twin of your pick
  pickJob(jobs[id]);   // and its own bounties (renders once for both)
}
function pickJob(id) {
  const st = S.stepFor(id, side), b = st && contractReady(st) ? st : S.bountyFor(id, side, deal + jobsOf); jobs[side] = b.id; try { localStorage.rjobs = JSON.stringify(jobs); } catch {}
  renderBuilds();
  if (room) room.send('job', { id: job().id });
}
function pickBuild(id, silent = false) {
  id = S.buildFor(id, side); const mine = S.buildFor(build, side);
  if (!canLaunch(id)) id = canLaunch(mine) ? mine : S.buildFor('scavenger', side);
  build = id; try { localStorage.rbuild = id; } catch {}
  trimMods(); saveStash();
  if (!silent) renderBuilds();
  if (room) { room.send('build', { id }); sendMods(); }
}
pickSide(side);

// ---------- the loot card ----------
// Every piece of gear or weapon mod within reach gets a tab; the picked one is shown against what you have, stat by
// stat, with visible trait pills, bars (scaled to the best of that slot's gear) and an arrow where the new one is better or worse.
const card = document.getElementById('offer');
let lootIds = [], lootPick = 0, cardKey = '', lootCurKind = 'g';
// closed (✕, Esc, or after you equip): the card stays away from the gear in reach then, and from what a swap puts
// down in the next moment, until you walk off or something new comes into reach
let hushed = null;   // { ids: Set, until: time a swap's drop still counts as part of it }
let fightT = -1e9;   // the last time you aimed or fired: the card stays out of the way in a fight, and a moment after
const REACH = 70;   // a little inside the server's 72 (GRAB in game.js), so the button never offers what the server would refuse
const statsOf = g => !g ? [] : g.slot === 'weapon'
  ? [['HIT', g.dmg * (g.pellets || 1) + (g.blast ? g.dmg * 0.5 : 0)], ['RATE', g.rate], ['RANGE', g.range], ['AIM', 1 - g.spread * 4], ['ASSIST', g.aa ?? 50], ['MAG', g.mag || 0], ['SPEED', 1 + (g.move || 0)]]   // HIT: one shot, every pellet (a blast counts a bit more: it hits a crowd)
  : g.slot === 'armor' ? [['ARMOR', g.ar], ['SPEED', 1 + (g.move || 0)]] : [];
const TOP = {};   // the best of each stat in each slot, for the bars
for (const g of Object.values(GEAR)) for (const [k, v] of statsOf(g)) TOP[g.slot + k] = Math.max(TOP[g.slot + k] || 0, v);
function traitPills(keyOrObj, mods) {
  const ts = S.traitsOf(keyOrObj, mods), cr = S.critRule(keyOrObj), g = typeof keyOrObj === 'string' ? GEAR[keyOrObj] : keyOrObj;
  const cs = g && g.slot === 'weapon' ? S.combosOf(g, mods || []) : [];
  return html`<div class="traits">${ts.map(t => html`<span class="tr" style="color:${t.color};border-color:${t.color}">${t.tag}</span>`)}${
    cs.map(c => html`<span class="tr" title=${c.desc} style="color:#0b0a08;background:${c.color};border-color:${c.color}">${c.name}</span>`)}${
    cr ? html`<span class="tr" title=${cr.desc} style="color:#ffd23f;border-color:#ffd23f">${cr.tag}</span>` : nothing}</div>${
    cr ? html`<div class="ds" style="color:#c8b060">CRITS ON ${cr.desc}${cs.map(c => html`<br><span style="color:${c.color}">${c.name}: ${c.desc}</span>`)}</div>` : nothing}`;
}
function statRows(g, other, showMarks) {
  if (!g) return nothing;
  const st = statsOf(g), ot = Object.fromEntries(statsOf(other));
  return st.map(([k, v]) => {
    const top = TOP[g.slot + k] || 1, w = Math.max(4, Math.min(100, Math.round(100 * Math.max(0, v) / top))), o = ot[k] ?? (k === 'SPEED' ? 1 : 0);
    const diff = showMarks && Math.abs(v - o) > top * 0.02;
    return html`<div class="st">${k}<div class="bar"><i style="width:${w}%;background:${g.color}"></i></div>${diff ? (v > o ? html`<b class="up">▲</b>` : html`<b class="dn">▼</b>`) : html`<b></b>`}</div>`;
  });
}
function gearCol(k, otherK, head, mods = [], slotHint = '', tier = 1, otherTier = 1) {
  const g = S.gearStats(k, tier), other = S.gearStats(otherK, otherTier);
  if (!g) {
    return html`
      <div class="hd">${head}</div>
      <div class="nm" style="color:#6a6052">NOTHING</div>
      <div class="empty-slot">${(slotHint || '').toUpperCase()} SLOT EMPTY</div>
    `;
  }
  const eff = g.slot === 'weapon' ? S.weaponStats(g, mods) : g;
  const oEff = other && other.slot === 'weapon' ? S.weaponStats(other, mods) : other;
  const makeBadge = g.make === 'visitor' ? html`<span class="mk">VISITOR</span>` : g.make === 'seal' ? html`<span class="mk">SEAL</span>` : nothing;
  const tInfo = S.GEAR_TIERS[S.clampTier(tier)];
  const mwNote = tier === 3 && g.slot === 'weapon' ? ' · MASTERWORK: +15 HP ON KILL' : tier === 3 && g.slot === 'armor' ? ' · MASTERWORK: -20% FLINCH' : '';
  const fp = S.fencePrice(k, standing[side]);
  const descTxt = g.slot === 'armor' && tier > 1 ? g.desc.replace(/^\+\d+\s+ARMOR/i, `+${g.ar} ARMOR`) : g.desc;
  return html`
    <div class="hd">${head}</div>
    <div class="nm" style="color:${tier === 3 ? '#ffd23f' : g.color}">${g.name}${tier > 1 ? html` <span style="color:${tInfo.color};font-size:10px">${tInfo.name}${tier === 3 ? '★' : ''}</span>` : nothing}</div>
    <div class="pw">POWER ${S.gearPower(k, tier)}</div>
    <div class="ds">${makeBadge}${descTxt}${mwNote}</div>
    ${fp ? html`<div class="fc">SELL VALUE ${fp} SALVAGE</div>` : nothing}
    ${traitPills(eff)}
    ${g.slot === 'weapon' && mods.length ? html`<div class="ms">MODS: ${mods.map(id => S.MODS[id]?.name).filter(Boolean).join(' + ')}</div>` : nothing}
    ${statRows(eff, oEff, head === 'ON GROUND')}
  `;
}
function modColNow(weaponKey, mods) {
  const base = GEAR[weaponKey], eff = S.weaponStats(weaponKey, mods);
  const slotTxt = [0, 1].map(i => `${i + 1}:${mods[i] ? S.MODS[mods[i]].name : 'EMPTY'}`).join(' · ');
  return html`
    <div class="hd">YOU HAVE</div>
    <div class="nm" style="color:${base ? base.color : '#6a6052'}">${base ? base.name : 'NOTHING'}</div>
    <div class="ms">${slotTxt}</div>
    ${traitPills(eff)}
    ${statRows(eff, eff, false)}
  `;
}
function modColNew(weaponKey, mods, modId) {
  const m = S.MODS[modId], curEff = S.weaponStats(weaponKey, mods);
  const nextMods = mods.length < S.MOD_SLOTS ? [...mods, modId] : [modId, mods[1]].filter(Boolean);
  const nextEff = S.weaponStats(weaponKey, nextMods);
  return html`
    <div class="hd">ON GROUND (MOD)</div>
    <div class="nm" style="color:${m.color}">${m.name}</div>
    <div class="ds">${m.make === 'visitor' ? html`<span class="mk">VISITOR</span>` : nothing}${m.desc}</div>
    ${traitPills(nextEff)}
    ${statRows(nextEff, curEff, true)}
  `;
}
// a short note over the HUD for a few seconds, with an action (UNDO) where there is one
const HAULER_COST = 100;
// the marks your contract step is about (and, on the map, the city's: cargo on the move, a relay being held, the hauler)
const STEP_MARK = { ghost: 'ghost', vault: 'vault', pumps: 'pump', sheds: 'shed', relay: 'relay', wreck: 'wreck', crate: 'crate', hauler: 'hauler' };
function contractMarks(st, self, map = false) {
  const j = launchedJob && launchedJob.contract && !jobDone ? launchedJob : null, k = j && STEP_MARK[j.at];
  const mine = j && j.goal === 'fetch' && self.cargo && self.cargo.split(',').includes(j.cargo);   // (got it: now the lift)
  const out = [], near = [];
  for (const m of st.marks) {
    if (m.k === 'cargo') { if (m.v !== me && (map || Math.hypot(m.x - self.x, m.y - self.y) < 2600)) out.push(m); continue; }
    if (map && (m.k === 'hauler' || m.k === 'ward' || (m.k === 'relay' && m.on))) { out.push(m); continue; }
    if (k && !mine && m.k === k) near.push(m);
  }
  near.sort((a, b) => Math.hypot(a.x - self.x, a.y - self.y) - Math.hypot(b.x - self.x, b.y - self.y));
  return [...out, ...(k === 'relay' ? near : near.slice(0, 1))];
}
const markCol = (m, blink) => (m.k === 'cargo' ? (blink ? '#ffffff' : '#7fe0ff') : m.k === 'hauler' || m.k === 'ward' ? (m.on && blink ? '#ff5a3a' : '#7fc8ff')
  : m.k === 'relay' && m.on ? (blink ? '#ffffff' : '#7fe0ff') : '#bfe8ff');
// what the ring round your rig is counting (state cp): your contract step's action, or the crate at the east door
const atMark = (self, k, r) => !!room && [...room.state.marks].some(m => m.k === k && Math.hypot(m.x - self.x, m.y - self.y) < r);
const cpLabel = (j, self) => (!j || !j.contract || jobDone || atMark(self, 'crate', 60) && !(j.goal === 'leave' && j.at === 'crate') ? 'THE CRATE'
  : { record: 'RECORDING', retrieve: 'PULLING IT', hold: 'HOLDING', deliver: j.at === 'crate' ? 'LEAVING THE THREAD' : j.at === 'wreck' ? 'TYING THE CORD' : 'DELIVERING', guard: 'GUARDING' }[S.typeOf(j)] || 'WORKING');   // standing lost with each buyer for downing a hauler (LORE.md: Contracts)
let toast = null;   // { text, color, act: { label, fn } | null, until }
const showToast = (text, color, act = null, ms = 4000) => { toast = { text, color, act, until: performance.now() + ms }; };
// taken by itself: a gun mod you walk up to goes onto an empty mount (UNDO takes it off and puts it down), and with
// TAKE STRONGER GEAR BY ITSELF on, gear stronger than yours (by POWER, as bots judge it) is swapped in. What you undo
// isn't taken again this run, and the card doesn't offer it back while you stand there
const autoSent = new Map();   // item id -> when it was asked for (the server answers a moment later)
let declined = new Set();     // k+v of what you undid this run
function noteSwap(self, extra = []) {   // what you have now goes down where you stand: don't offer it straight back
  putDown.was = new Set([...[self.weapon, self.armor, self.gadget].filter(Boolean).map(v => `g${v}`), ...S.cleanMods(self.mods || '').map(v => `d${v}`), ...extra]);
  putDown.had = new Set(room.state.items.keys()); putDown.until = performance.now() + 2500;
}
function undoMod(id) {
  const self = meState(); if (!room || !self) return;
  declined.add('d' + id);
  const idx = S.cleanMods(self.mods || '').indexOf(id);
  if (idx >= 0) { noteSwap(self, ['d' + id]); room.send('drop', { mod: idx }); }
}
function autoLoot(self, near, kit, tiers, myMods, now) {
  if (!room || now - fightT < 600) return;
  for (const n of near) {
    if ((autoSent.has(n.id) && now - autoSent.get(n.id) < 1500) || declined.has(n.k + n.v)) continue;
    if (n.k === 'd' && myMods.length < S.MOD_SLOTS) {
      const m = S.MODS[n.v]; autoSent.set(n.id, now); noteSwap(self);
      room.send('equip', { id: n.id });
      showToast(`MOD FITTED: ${m.name}`, m.color, { label: 'UNDO', fn: () => undoMod(n.v) });
      return;
    }
    if (n.k === 'g' && pref.autoTake) {
      const g = GEAR[n.v], si = SLOTS.indexOf(g.slot);
      if (S.gearPower(n.v, n.t) <= S.gearPower(kit[si], tiers[si])) continue;
      autoSent.set(n.id, now); noteSwap(self);
      room.send('equip', { id: n.id });
      showToast(`TOOK ${g.name}${tierShort(n.t)}: STRONGER`, n.t === 3 ? '#ffd23f' : g.color);
      return;
    }
  }
}
function pickLoot(i) { lootPick = lootIds[(i + lootIds.length) % lootIds.length] || 0; cardKey = ''; }
function hush(swap) { hushed = { ids: new Set(lootIds), until: swap ? performance.now() + 800 : 0 }; card.style.display = 'none'; cardKey = ''; }
// what a swap puts down (your old gun, armor, gadget or mod) isn't offered back while you stand there: only once
// you've walked out of its reach and come back to it
const putDown = { ids: new Set(), was: new Set(), had: new Set(), until: 0 };
function equipLoot(slot) {
  if (!room || !lootPick) return;
  const taken = lootPick, rest = lootIds.filter(id => id !== taken), self = meState();
  if (self) noteSwap(self);
  room.send('equip', slot === undefined ? { id: taken } : { id: taken, slot });
  if (rest.length) { lootPick = rest[0]; cardKey = ''; }
  else hush(true);
}
addEventListener('keydown', e => {   // on a keyboard: E takes it (or swaps mod slot 1), R swaps mod slot 2, Q looks at the next one
  if (e.target.tagName === 'INPUT' || e.metaKey || !lootIds.length || hushed) return;
  if (e.code === 'KeyE') { e.preventDefault(); equipLoot(lootCurKind === 'd' ? 0 : undefined); }
  if (e.code === 'KeyR' && lootCurKind === 'd') { e.preventDefault(); equipLoot(1); }
  if (e.code === 'KeyQ') { e.preventDefault(); pickLoot(lootIds.indexOf(lootPick) + 1); }
  if (e.code === 'Escape') { e.preventDefault(); hush(false); }
});
// what's in reach, and the card for it (re-rendered only when something on it changes)
let lootScanAt = { x: 1e9, y: 1e9, t: -1e9, n: -1, near: [], sig: '' };
function updateLoot(self, st, at) {
  const now = performance.now();
  if (aiming || autoFire) fightT = now;
  if (self.s !== 'in') {
    if (lootIds.length) { lootIds = []; lootPick = 0; }
    if (card.style.display !== 'none') { card.style.display = 'none'; cardKey = ''; }
    return;
  }
  const kit = [self.weapon, self.armor, self.gadget], tiers = [self.wt || 1, self.at || 1, self.gt || 1];
  const modsStr = self.mods || '', sig = `${kit.join()}|${tiers.join()}|${modsStr}`;
  const moved = Math.hypot(at.x - lootScanAt.x, at.y - lootScanAt.y);
  let near = lootScanAt.near;
  const myMods = S.cleanMods(modsStr);
  if (moved > 4 || st.items.size !== lootScanAt.n || sig !== lootScanAt.sig || now - lootScanAt.t > 100) {
    near = [];
    const still = new Set();
    st.items.forEach((it, id) => {
      const lying = Math.hypot(it.x - at.x, it.y - at.y) < REACH + 12;
      if (putDown.ids.has(id) ? lying : lying && now < putDown.until && !putDown.had.has(id) && putDown.was.has(it.k + it.v)) { still.add(id); return; }
      const g = it.k === 'g' ? GEAR[it.v] : null;
      const slIdx = g ? SLOTS.indexOf(g.slot) : -1;
      const betterOrDiff = g && (it.v !== kit[slIdx] || S.clampTier(it.t) > tiers[slIdx]);
      const ok = betterOrDiff || (it.k === 'd' && S.MODS[it.v] && !myMods.includes(it.v));
      if (!ok) return;
      const d = Math.hypot(it.x - at.x, it.y - at.y);
      if (d < REACH && !(phys && S.lineBlocked(phys, at, it))) near.push({ id: +id, k: it.k, v: it.v, t: it.t || 1, d });
    });
    putDown.ids = still;
    near.sort((a, b) => a.d - b.d);
    lootScanAt = { x: at.x, y: at.y, t: now, n: st.items.size, near, sig };
  }
  const ids = near.filter(n => !(autoSent.has(n.id) && now - autoSent.get(n.id) < 1500)).map(n => n.id);   // (not what's being taken by itself)
  if (ids.join() !== lootIds.join()) {   // the pick stays while it's in reach; else the server's offer (never what you just put down), else the nearest
    lootIds = ids;
    if (!ids.includes(lootPick)) lootPick = ids.includes(self.offer) ? self.offer : ids[0] || 0;
  }
  if (hushed) {
    if (!ids.length) hushed = null;   // walked off: next time, the card's back
    else if (now < hushed.until) ids.forEach(id => hushed.ids.add(id));   // what the swap just put down
    else if (ids.some(id => !hushed.ids.has(id))) hushed = null;   // something new in reach
  }
  autoLoot(self, near, kit, tiers, myMods, now);
  if (!lootIds.length || hushed || now - fightT < 600) { if (card.style.display !== 'none') { card.style.display = 'none'; cardKey = ''; } return; }
  const it = near.find(n => n.id === lootPick);
  if (!it) return;
  const key = [lootIds.join(), lootPick, kit.join(), tiers.join(), self.mods || '', standing[side], pref.details].join('|');
  if (key === cardKey) return;
  cardKey = key;
  lootCurKind = it.k;
  const isMod = it.k === 'd', m = isMod ? S.MODS[it.v] : null, g = isMod ? null : GEAR[it.v];
  const slIdx = g ? SLOTS.indexOf(g.slot) : 0, curK = g ? kit[slIdx] : '', curT = g ? tiers[slIdx] : 1, cur = GEAR[curK];
  // the verdict, by POWER (S.gearPower: what bots judge gear by): the one line a player needs to decide
  const pNew = isMod ? S.modPower(it.v) : S.gearPower(it.v, it.t);
  const pCur = isMod ? (myMods.length < S.MOD_SLOTS ? 0 : Math.min(...myMods.map(S.modPower))) : cur ? S.gearPower(curK, curT) : 0;
  const vd = isMod
    ? (myMods.length < S.MOD_SLOTS ? ['▲', 'FILLS AN EMPTY MOUNT'] : pNew > pCur ? ['▲', 'BETTER THAN YOUR WEAKEST MOD'] : pNew < pCur ? ['▼', 'WEAKER THAN YOUR MODS'] : ['=', 'SIDEGRADE: DIFFERENT, NOT STRONGER'])
    : !cur ? ['▲', `FILLS YOUR EMPTY ${g.slot.toUpperCase()} SLOT`] : pNew > pCur ? ['▲', `STRONGER THAN YOUR ${cur.name}${tierShort(curT)}`]
    : pNew < pCur ? ['▼', `WEAKER THAN YOUR ${cur.name}${tierShort(curT)}`] : ['=', `SIDEGRADE: PLAYS DIFFERENTLY FROM YOUR ${cur.name}`];
  card.style.display = 'block';
  card.style.borderColor = !isMod && it.t === 3 ? '#ffd23f' : !isMod && it.t === 2 ? '#4da6ff' : (m || g).color;
  render(html`
    <button class="x" aria-label="Close" @pointerdown=${tap(() => hush(false))}>✕</button>
    <div class="tabs">${near.length > 1 ? html`${near.map(n => {
      const obj = n.k === 'd' ? S.MODS[n.v] : GEAR[n.v];
      return html`<button class=${n.id === lootPick ? 'on' : ''} style="color:${n.k === 'g' && n.t === 3 ? '#ffd23f' : obj.color}" @pointerdown=${tap(() => { lootPick = n.id; cardKey = ''; })}>${n.k === 'd' ? 'MOD: ' : ''}${obj.name}${n.k === 'g' ? tierShort(n.t) : ''}</button>`;
    })}${TOUCH ? nothing : html`<span class="hint">[Q]</span>`}` : nothing}</div>
    <div class="vd ${vd[0] === '▲' ? 'up' : vd[0] === '▼' ? 'dn' : 'eq'}"><b>${vd[0]}</b> ${vd[1]}</div>
    ${pref.details ? html`<div class="cmp">
      <div class="now">${isMod ? modColNow(self.weapon, myMods) : gearCol(curK, it.v, 'YOU HAVE', myMods, g.slot, curT, it.t)}</div>
      <div class="new">${isMod ? modColNew(self.weapon, myMods, it.v) : gearCol(it.v, curK, 'ON GROUND', myMods, g.slot, it.t, curT)}</div>
    </div>` : html`<div class="sum">
      <div class="nm" style="color:${!isMod && it.t === 3 ? '#ffd23f' : (m || g).color}">${(m || g).name}${isMod ? '' : tierShort(it.t)}</div>
      <div class="ds">${(m || g).desc}</div>
      <div class="pw">POWER ${pCur} → <b>${pNew}</b></div>
    </div>`}
    <div class="acts">${isMod
      ? (myMods.length < S.MOD_SLOTS
        ? html`<button @pointerdown=${tap(() => equipLoot())}>FIT ${m.name}${TOUCH ? '' : ' [E]'}</button>`
        : html`<button @pointerdown=${tap(() => equipLoot(0))}>SWAP 1: ${S.MODS[myMods[0]].name}${TOUCH ? '' : ' [E]'}</button><button @pointerdown=${tap(() => equipLoot(1))}>SWAP 2: ${S.MODS[myMods[1]].name}${TOUCH ? '' : ' [R]'}</button>`)
      : html`<button @pointerdown=${tap(() => equipLoot())}>${(cur ? 'TAKE ' : 'EQUIP ') + g.name + tierShort(it.t) + (TOUCH ? '' : ' [E]')}</button>`}
      <button class="more" @pointerdown=${tap(() => { setPref('details', !pref.details); cardKey = ''; })}>${pref.details ? 'LESS' : 'STATS'}</button></div>
  `, card);
}

// ---------- Bea's mod bench: fit up to 2 attachments onto your launch gun ----------
const benchEl = document.getElementById('modbench');
let benchSlot = 0;
function openModBench(slotIdx = 0) {
  const prevScroll = benchEl.style.display === 'block' ? benchEl.scrollTop : 0;
  benchSlot = Math.max(0, Math.min(S.MOD_SLOTS - 1, slotIdx));
  const ac = activeCarry(), wKey = launchWeapon(), wTier = (ac && ac.tiers && ac.tiers.weapon) || 1;
  const base = S.gearStats(wKey, wTier) || GEAR[wKey], eff = S.weaponStats(base, modPick), cm = carriedMods();
  const availForSlot = Math.max(0, stash - buildLaunchCost(build) - modLaunchCost(modPick.filter((_, i) => i !== benchSlot)));
  const makeLabel = base.make === 'seal' ? 'SEAL MAKE' : base.make === 'visitor' ? 'VISITOR MAKE' : 'HUMAN MAKE';
  const pickMod = id => {
    if (!S.MODS[id]) return;
    if (modPick[benchSlot] === id) modPick.splice(benchSlot, 1);
    else {
      const next = [...modPick];
      if (benchSlot < next.length) next[benchSlot] = id; else next.push(id);
      modPick = S.cleanMods(next);
    }
    trimMods(); saveStash(); pickBuild(build); openModBench(benchSlot);
  };
  const clearSlot = () => {
    modPick.splice(benchSlot, 1); modPick = S.cleanMods(modPick); saveStash(); pickBuild(build); openModBench(benchSlot);
  };
  render(html`<div class="mb-inner">
    <div class="mb-head"><h2>BEA'S BENCH</h2><button class="x" aria-label="Close" @click=${() => { benchEl.style.display = 'none'; }}>✕ DONE</button></div>
    <div class="res"><span>SALVAGE <b>${stash}</b></span><span>LAUNCH COST <b>${buildLaunchCost(build) + modLaunchCost(modPick)}</b></span><span>MOUNTS <b class="c">${modPick.length}/${S.MOD_SLOTS}</b></span></div>
    <p>Every gun carries two standard mounts. Fit salvage attachments from the post's rack before launching, or strip loose ones inside Carrow.</p>
    <div class="sec">LAUNCH WEAPON</div>
    <div class="gunbox">
      <div class="nm" style="color:${wTier === 3 ? '#ffd23f' : base.color}">${base.name}${tierShort(wTier)}<span class="tag" style="color:#a89f8e">${makeLabel}</span></div>
      <div class="lore">${L.GUN_NOTES[wKey] || ''}</div>
      ${traitPills(eff)}
      ${statsOf(eff).map(([k, v]) => {
        const top = TOP['weapon' + k] || 1, pct = Math.max(4, Math.min(100, Math.round(100 * Math.max(0, v) / top)));
        const val = k === 'AIM' || k === 'SPEED' ? `${Math.round(v * 100)}%` : Number(v.toFixed(1));
        return html`<div class="st">${k}<div class="bar"><i style="width:${pct}%;background:${base.color}"></i></div><span>${val}</span></div>`;
      })}
    </div>
    <div class="sec">ATTACHMENT MOUNTS (${modPick.length}/${S.MOD_SLOTS})</div>
    <div class="slots">
      ${[0, 1].map(i => {
        const id = modPick[i], m = id && S.MODS[id], kept = id && cm.includes(id);
        return html`<button class=${i === benchSlot ? 'on' : ''} @click=${() => openModBench(i)}>
          <b style="color:${m ? m.color : '#8a8070'}">SLOT ${i + 1}: ${m ? m.name : 'EMPTY'}</b>${m ? (kept ? 'KEPT (FREE)' : `${m.cost} SALVAGE`) : 'TAP A MOD BELOW'}
        </button>`;
      })}
    </div>
    ${modPick[benchSlot] ? html`<button class="clear" @click=${clearSlot}>CLEAR SLOT ${benchSlot + 1} (${S.MODS[modPick[benchSlot]].name})</button>` : nothing}
    <div class="sec">RACK ATTACHMENTS · SLOT ${benchSlot + 1}</div>
    <div class="grid">
      ${S.MOD_IDS.map(id => {
        const m = S.MODS[id], inThis = modPick[benchSlot] === id, inOther = modPick.includes(id) && !inThis;
        const kept = cm.includes(id), cost = kept ? 0 : m.cost, poor = !inThis && !inOther && cost > availForSlot;
        const status = inThis ? 'FITTED IN THIS SLOT' : inOther ? 'IN OTHER SLOT' : kept ? 'CARRIED IN (FREE)' : `${cost} SALVAGE`;
        return html`<button class="mcard ${inThis ? 'on' : ''} ${inOther || poor ? 'dim' : ''}" ?disabled=${inOther || poor} @click=${() => pickMod(id)}>
          <b style="color:${m.color}">${m.name}</b>
          ${m.trait ? html`<div class="traits"><span class="tr" style="color:${S.TRAITS[m.trait].color};border-color:${S.TRAITS[m.trait].color}">${S.TRAITS[m.trait].name}</span></div>` : nothing}
          <div>${m.desc}</div><div class="pr">${status}</div><div class="ml">${L.MOD_NOTES[id] || ''}</div>
        </button>`;
      })}
    </div>
  </div>`, benchEl);
  benchEl.style.display = 'block';
  benchEl.scrollTop = prevScroll;
}

// ---------- Canvas 2D renderer + lit-html HUD + nipplejs sticks ----------
const hudEl = document.getElementById('hud');
// the HUD's boxes on screen (CSS px), for world text to keep clear of: looked up a few times a second, not every frame
let hudBoxCache = [], hudBoxT = 0;
// the launch screen's feed goes between the title and the launch panel: only when there's room for it (a tall panel takes it)
const feedFits = n => { const f = hudEl.querySelector('.feed'); return buildBar.style.display !== 'grid' || buildBar.getBoundingClientRect().top > brandEl.getBoundingClientRect().bottom + 8 + (f ? f.offsetHeight : 18 * n + 10) + 6; };
const hudBoxes = () => {
  const t = performance.now(); if (t - hudBoxT < 250) return hudBoxCache;
  hudBoxT = t; hudBoxCache = [...hudEl.querySelectorAll('.plate, .toast, .lift-box'), ...(battle && battle.miniCanvas ? [battle.miniCanvas] : [])].map(e => e.getBoundingClientRect()).filter(r => r.width && r.height);
  return hudBoxCache;
};
const sticksEl = document.getElementById('sticks');
const FX = {
  h: [['#fff4c0', '#ffb030', '#ff6a2a'], 40, 0.25, 1], w: [['#8a8278', '#5a544c'], 20, 0.3, 1],
  ar: [['#e0f4ff', '#7ab8ff', '#3da0ff'], 48, 0.28, 1], cr: [['#ffffff', '#ffe870', '#ffb830'], 52, 0.3, 1],
  c: [['#ffffff', '#bfe0ff', '#7ab8ff'], 90, 0.35, 1],
  x: [['#c03028', '#6a1a14', '#3a2a20', '#8a7a5c'], 30, 0.7, 2],
  stim: [['#ffd23f'], 2, 0.3, 1], dash: [['#7fe0ff', '#bfe8ff', '#d8d0c0'], 35, 0.22, 1],
  sp: [['#fff4c0', '#ffd27a', '#ff9a3a'], 70, 0.2, 1],   // sparks off a wall
  dust: [['#8a7a5c', '#6a5e48', '#a89878'], 18, 0.35, 1],
  smoke: [['#4a4440', '#5a544c', '#3a3430'], 6, 0.5, 2],
};
// how hard the screen shakes, all told: hits, kills and blasts pile it up (trauma), and it drains away fast;
// the shake is trauma squared, so small taps barely move it and a pile-up really rattles
const TRAUMA = { max: 7, drain: 2.5, shotCap: 0.5 };
const STREAK = ['', '', 'DOUBLE', 'TRIPLE', 'QUAD', 'RAMPAGE'];
const MAGNET_R = 150;   // how near loot starts leaning toward you (world units)
const fillR = (c, x, y, w, h, col, a = 1) => { c.globalAlpha = a; c.fillStyle = col; c.fillRect(x, y, w, h); };

class Battle {
  constructor() {
    const parent = document.getElementById('game');
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    parent.appendChild(this.canvas);
    this.miniCanvas = document.createElement('canvas');
    this.miniCanvas.width = this.miniCanvas.height = MINI;
    this.miniCanvas.id = 'mini';   // (its top is in the stylesheet: big screens' taller KILLS plate pushes it down)
    this.miniCanvas.style.cssText = `position:fixed;right:10px;width:${MINI}px;height:${MINI}px;z-index:1;pointer-events:none;border:1px solid #6a4a24;display:none;image-rendering:pixelated`;
    parent.appendChild(this.miniCanvas);
    this.mctx = this.miniCanvas.getContext('2d', { alpha: false });
    this.groundPat = this.ctx.createPattern(groundCanvas(), 'repeat');
    this.wallU = 0; this.wallGrid = null; this.wallPics = new Map(); this.decorChunks = new Map(); this.miniBg = null;
    this.camX = 0; this.camY = 0; this.camSet = false; this.now = performance.now(); this.lastT = this.now;
    this.seen = {}; this.shots = []; this.rings = []; this.decals = []; this.casings = []; this.ghosts = [];
    this.parts = []; this.floaters = []; this.predShots = []; this.localDashT = -1e9;
    this.lastGhost = {}; this.flashT = {}; this.leadX = 0; this.leadY = 0;
    this.lastShot = {}; this.marks = []; this.wasRl = false; this.rlWep = ''; this.hudKey = '';
    this.cutT = -1e9; this.cutLen = 1; this.cutLabel = ''; this.cutPow = 0; this.prevS = '';
    this.kickT = -1e9; this.kickX = 0; this.kickY = 0; this.kickLen = 1; this.hurtT = -1e9;
    this.nums = []; this.stopT = -1e9; this.crackT = -1e9;
    this.trauma = 0; this.pushT = {}; this.punchT = -1e9; this.punchLen = 1; this.punchX = 0; this.punchY = 0; this.glows = [];
    this.hitN = 0; this.hitAt = -1e9; this.streakN = 0; this.streakAt = -1e9; this.beatT = 0;
    this.scr = null; this.slowT = -1e9; this.heat = {}; this.flyers = []; this.itemsSeen = new Map(); this.puffs = [];
    bindInput(this.canvas);
    // the open screen between the top plate and the launch panel: the rig you're watching is kept in the middle of it
    this.viewTop = 0; this.viewBot = screenH(); this.viewOff = 0;
    const band = () => {
      this.viewTop = !uiOff && brandEl.style.display === 'flex' ? brandEl.getBoundingClientRect().bottom : 0;
      document.documentElement.style.setProperty('--brand-bot', `${Math.round(this.viewTop)}px`);   // (the launch panel stops under the title and scrolls on a short screen)
      this.viewBot = !uiOff && buildBar.style.display === 'grid' ? buildBar.getBoundingClientRect().top : screenH();
    };
    onViewBand = band;
    addEventListener('resize', () => { this.resize(); band(); });
    if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(band); ro.observe(buildBar); ro.observe(brandEl); }
    this.resize();
    const tick = t => {
      const delta = Math.max(0, t - this.lastT); this.lastT = t; this.now = t;
      this.update(t, delta);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  resize() {
    const w = screenW(), h = screenH();
    this.w = w; this.h = h;
    this.LW = Math.ceil(w / PX); this.LH = Math.ceil(h / PX);
    this.canvas.width = this.LW; this.canvas.height = this.LH;
    this.ctx.imageSmoothingEnabled = false;
    const zoom = Math.min(w, h) / S.VIEW.short;
    this.U = PX / zoom;
    const vc = document.createElement('canvas'); vc.width = this.LW; vc.height = this.LH;
    const vx = vc.getContext('2d'), vg = vx.createRadialGradient(this.LW / 2, this.LH / 2, Math.min(this.LW, this.LH) * 0.35, this.LW / 2, this.LH / 2, Math.max(this.LW, this.LH) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,5,0,0.55)'); vx.fillStyle = vg; vx.fillRect(0, 0, this.LW, this.LH);
    this.vignette = vc;
    if (sticks) sticks.place();
  }

  // a burst flies out fast and then hangs (drag, in the particle loop); given an angle, most of it sprays that way
  burst(kind, x, y, n, ang = null, cone = 0.7) {
    const [cols, sp, life, sz] = FX[kind];
    for (let i = 0; i < n; i++) {
      const aimed = ang !== null && Math.random() < 0.75;
      const a = aimed ? ang + (Math.random() - 0.5) * 2 * cone : Math.random() * Math.PI * 2;
      const v = sp * 2.2 * (aimed ? 0.5 + Math.random() * 0.8 : 0.3 + Math.random() * 0.7), dur = life * (0.6 + Math.random() * 0.6);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, dur, col: cols[(Math.random() * cols.length) | 0], sz });
    }
    if (this.parts.length > 260) this.parts.splice(0, this.parts.length - 260);
  }

  onLocalShot(self, W, ammoLeft) {
    const now = this.now, a = facing(), sp = shown(self);
    this.lastShot[me] = now;
    this.predShots.push(now);
    let pitch = 1;
    if (W && W.mag >= 4) {
      const lowN = Math.max(1, Math.ceil(W.mag * 0.25));
      if (ammoLeft <= lowN) pitch = 1.08 + 0.22 * (1 - Math.max(0, ammoLeft - 1) / lowN);
    }
    sfx(SFX[self.weapon] ? self.weapon : SND[self.weapon] || 'pistol', 1, pitch * (0.96 + Math.random() * 0.08));
    this.kick(-Math.cos(a), -Math.sin(a), SHAKE[self.weapon] || 1, 110);
    this.shake(0.05 + 0.04 * (SHAKE[self.weapon] || 1), TRAUMA.shotCap);
    if ((SHAKE[self.weapon] || 1) >= 4) buzz(18);
    this.afterShot(self.id, self.weapon, sp.x, sp.y, a);
    this.glow(sp.x + Math.cos(a) * 10 * this.U, sp.y + Math.sin(a) * 10 * this.U - 3 * this.U, (SHAKE[self.weapon] || 1) >= 4 ? 14 : 9, W && W.make === 'visitor' ? '#7ff0e8' : '#ffc060', 50);
    if (W && W.make !== 'visitor') {
      const sideDir = Math.random() < 0.5 ? -1 : 1, v = 40 + Math.random() * 40;
      this.casings.push({ x: sp.x, y: sp.y, vx: -Math.sin(a) * sideDir * v - Math.cos(a) * 15, vy: Math.cos(a) * sideDir * v - Math.sin(a) * 15, z: 6, vz: 50 + Math.random() * 30, t: 0 });
    }
  }
  // follow-through on the heavy guns: the barrel stays hot a moment and smoke curls off the muzzle
  afterShot(id, weapon, x, y, a) {
    if ((SHAKE[weapon] || 1) < 3) return;
    this.heat[id] = this.now;
    this.puffs.push({ x: x + Math.cos(a) * 10 * this.U, y: y + Math.sin(a) * 10 * this.U - 3 * this.U, t0: this.now, n: 0 });
    if (this.puffs.length > 12) this.puffs.shift();
  }
  onLocalDash(self, dx, dy) {
    buzz(10);
    const sp = shown(self);
    this.localDashT = this.now;
    this.burst('dash', sp.x / this.U, sp.y / this.U - 2, 8);
    sfx(self.side === 'visitor' ? 'vdash' : 'dash', 0.7, 0.95 + Math.random() * 0.1);
    this.kick(-dx, -dy, 1.5, 110);
    this.shake(0.12, 0.4);
  }
  updateLock() {
    if (!room || !room.state || !room.state.players || !me || !predict) { autoFire = false; this.lock = null; return; }
    const st = room.state, self = st.players.get(String(me));
    if (!self || self.s !== 'in' || !GEAR[self.weapon]) { autoFire = false; this.lock = null; return; }
    const sp = shown(self);
    if (this.camSet && this.U) {
      selfAt.x = this.w / 2 + (sp.x - this.camX) / this.U * PX;
      selfAt.y = this.h / 2 + (sp.y - this.camY) / this.U * PX;
    }
    if (!TOUCH && mouseAim && mousePos.has) aimA = Math.atan2(mousePos.y - selfAt.y, mousePos.x - selfAt.x);
    if (aimA === null) { autoFire = false; this.lock = null; return; }
    const others = this.lockTargets || (this.lockTargets = []);
    others.length = 0;
    st.players.forEach(p => { if (p.s === 'in' && p.id !== me && !crewmate(p)) others.push(p); });
    const sobj = this.sobj || (this.sobj = {});
    st.sentries.forEach((q, id) => {
      const k = 's' + id, o = sobj[k] || (sobj[k] = { id: k, x: 0, y: 0, s: 'in' });
      o.x = q.x; o.y = q.y; o.s = 'in'; o.a = q.a; o.ar = 0;
      others.push(o);
    });
    const prev = this.lock && this.lock.s === 'in' ? this.lock : null;
    this.lock = phys ? S.assistTarget(sp, aimA, S.REACH + S.RAIDER_R, others, (a, b) => S.lineBlocked(phys, a, b), { prev, scale: S.aaWin(GEAR[self.weapon]) }) : null;
    autoFire = !!this.lock;
  }

  onWalls(ws) {
    walls = ws || [];
    this.wallU = 0; this.shots = []; this.decals = []; this.casings = []; this.ghosts = []; this.parts = [];
  }

  onEvents(evs) {
    const U = this.U, now = this.now, near = (x, y) => Math.hypot(x - this.camX, y - this.camY) < 700;
    for (const e of evs || []) {
      const [k, x, y] = e;
      if (k === 'b') {
        const [, , , a, speed, range, who, crit] = e;
        const sh = room.state.players.get(String(who)), seal = !sh && room.state.sentries.has(String(who));
        const W = sh && S.weaponStats(sh.weapon, sh.mods);
        const pc = W ? (typeof W.pierce === 'number' ? W.pierce : (W.pierce ? 1 : 0)) : 0;
        this.shots.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: range / speed, beam: !!W && W.make === 'visitor', k: seal ? 'seal' : sh && sh.weapon, bounce: (W && W.bounce) || 0, pierce: pc, blast: (W && W.blast) || 0, crit: !!crit });
        if (this.lastShot[who] !== now) {
          this.lastShot[who] = now;
          while (this.predShots.length && now - this.predShots[0] > 350) this.predShots.shift();
          const echoed = who === me && this.predShots.length > 0 && (this.predShots.shift(), true);
          const sq = seal && room.state.sentries.get(String(who)), sk = sq ? S.SENTRY_KINDS[sq.k] : '';
          if (seal && near(x, y)) sfx(sk === 'lancer' ? 'rail' : sk === 'hound' ? 'scatter' : 'seal', sk === 'lancer' ? 0.7 : 0.5);
          if (seal && !near(x, y) && Math.hypot(x - this.camX, y - this.camY) < 1000) (this.heard ||= []).push({ x, y, t: now, seal: true });
          if (sh && near(x, y) && !echoed) {
            let pitch = 1;
            if (who === me && W && W.mag >= 4) {
              const lowN = Math.max(1, Math.ceil(W.mag * 0.25));
              if (sh.ammo <= lowN) pitch = 1.08 + 0.22 * (1 - Math.max(0, sh.ammo - 1) / lowN);
            }
            sfx(SFX[sh.weapon] ? sh.weapon : SND[sh.weapon] || 'pistol', who === me ? 1 : 0.4, pitch * (0.96 + Math.random() * 0.08));
          }
          if (sh && near(x, y) && !echoed) this.glow(x, y - 3 * U, (SHAKE[sh.weapon] || 1) >= 4 ? 14 : 9, W && W.make === 'visitor' ? '#7ff0e8' : '#ffc060', 50);
          if (seal && near(x, y)) this.glow(x, y - 3 * U, 9, '#ff5a3a', 50);
          if (sh && who !== me && (near(x, y) || (meState()?.gadget && S.does(meState().gadget) === 'ear' && Math.hypot(x - this.camX, y - this.camY) < 1400))) (this.heard ||= []).push({ x, y, t: now });
          if (sh && near(x, y) && !echoed && who !== me) this.afterShot(who, sh.weapon, x, y, a);
          if (who === me && sh && !echoed) { this.afterShot(who, sh.weapon, x, y, a); this.kick(-Math.cos(a), -Math.sin(a), SHAKE[sh.weapon] || 1, 110); this.shake(0.05 + 0.04 * (SHAKE[sh.weapon] || 1), TRAUMA.shotCap); }
          if (W && W.make !== 'visitor' && near(x, y) && !echoed) {
            const sd = Math.random() < 0.5 ? -1 : 1, v = 40 + Math.random() * 40;
            this.casings.push({ x, y, vx: -Math.sin(a) * sd * v - Math.cos(a) * 15, vy: Math.cos(a) * sd * v - Math.sin(a) * 15, z: 6, vz: 50 + Math.random() * 30, t: 0 });
          }
        }
      } else if (k === 'h') {
        const [, , , by, vic, dmg = 0, fl = 0] = e, crit = fl & S.HIT.CRIT, crack = fl & S.HIT.BREAK, armorHit = !(fl & S.HIT.HEALTH), mine = by === me, kill = fl & S.HIT.KILL;
        const i = this.shots.findIndex(s => Math.hypot(s.x - x, s.y - y) < 40);
        // which way the shot was going: the tracer's own heading, or else from whoever fired it
        let ha = null;
        if (i >= 0) ha = Math.atan2(this.shots[i].vy, this.shots[i].vx);
        else { const sh = room.state.players.get(String(by)) || room.state.sentries.get(String(by)); if (sh) ha = Math.atan2(y - sh.y, x - sh.x); }
        if (armorHit && !crack) this.burst('ar', x / U, y / U - 4, 8, ha);
        else this.burst('h', x / U, y / U - 4, crit ? 14 : 9, ha);
        if (crit) this.burst('cr', x / U, y / U - 4, 9, ha, 0.4);
        if (i >= 0) { if (this.shots[i].pierce > 0) this.shots[i].pierce--; else this.shots.splice(i, 1); }
        this.flashT[vic] = now;
        if (ha !== null) this.shove(vic, ha, Math.min(5, 2 + dmg / 8));
        if (kill && ha !== null) this.debris(x, y, 6, ha, armorHit ? ['#7ab8ff', '#3a4250', '#8a8278'] : ['#c03028', '#3a2a20', '#8a7a5c']);
        this.splat(x, y, 2 + ((Math.random() * 2) | 0), 10);
        if (dmg && mine) {
          const st = this.nums.filter(n => n.vic === vic && now - n.t0 < 350).length % 4;
          this.nums.push({ x: x + U * (12 + st * 3 + Math.random() * 3), y: y - U * (4 + st * 6), v: dmg, vic, t0: now, crit, red: fl & S.HIT.HEALTH, big: crit });
          if (this.nums.length > 40) this.nums.splice(0, this.nums.length - 40);
        }
        if (mine) {
          this.marks.push({ x, y, t: now, hf: fl });
          if (this.marks.length > 8) this.marks.shift();
          // hits close together climb in pitch: a string of them sings
          this.hitN = now - this.hitAt < 600 ? Math.min(12, this.hitN + 1) : 0; this.hitAt = now;
          sfx(crit ? 'crit' : armorHit ? 'hitAr' : 'hit', 1, 1 + this.hitN * 0.035);
          this.shake(crit ? 0.1 : 0.05);
          if (dmg >= 15) this.hitStop(25);
          if (crit && dmg >= 10) this.hitStop(35);
          if (kill) {
            this.streakN = now - this.streakAt < 2000 ? this.streakN + 1 : 1; this.streakAt = now;
            const n = Math.min(this.streakN, STREAK.length - 1);
            sfx('kill', 0.85, 1 + 0.08 * (n - 1));
            this.hitStop(Math.min(170, 85 + 25 * (n - 1) + (crit ? 20 : 0)));
            this.shake(0.3 + 0.1 * n); this.punch(x, y, 2 + Math.min(2, n - 1));
            this.burst('cr', x / U, y / U - 4, 8 + 3 * n);
            buzz(n >= 3 ? [30, 30, 50] : 35);
            if (n >= 3 || crit) this.slowMo();
            if (n >= 3) this.flashScreen('#fff4e0', 70, 0.22);
            if (n >= 2) this.floater(STREAK[n] + (this.streakN > n ? ` x${this.streakN}` : ''), n >= 4 ? '#ff5a3a' : '#ffd23f');
            if (dashCd > 0) { dashCd = 0; const m = meState(); if (m) { this.shockwave(m.x, m.y, '#3ddbd9', 14); sfx('dash', 0.3, 1.7); } }   // (the server gave it back too: see onKillPerks)
          }
        }
        if (crack) {
          this.burst('c', x / U, y / U - 6, 16); this.shockwave(x, y, '#7ab8ff', 22);
          if (mine || vic === me || near(x, y)) sfx('crack', mine || vic === me ? 1 : 0.5);
          if (mine) { this.kick(Math.random() - 0.5, Math.random() - 0.5, 2, 130); this.hitStop(45); this.shake(0.2); }
          if (vic === me) { this.crackT = now; this.floater('ARMOR BROKEN', '#ff5a3a'); this.shake(0.35); this.flashScreen('#7ab8ff', 90, 0.25); buzz(60); }
        }
        if (vic === me) { sfx('hurt', 1, 0.95 + Math.random() * 0.1); this.hurtT = now; this.kickFrom(by, 2, 160, false); this.shake(0.15 + Math.min(0.3, dmg / 60)); if (dmg >= 15) this.hitStop(40); buzz(dmg >= 15 ? 45 : 20); }
      } else if (k === 'B') {
        const i = this.shots.findIndex(s => s.blast > 0 && Math.hypot(s.x - x, s.y - y) < 60); if (i >= 0) this.shots.splice(i, 1);
        this.burst('x', x / U, y / U - 4, 22); this.burst('h', x / U, y / U - 4, 14); this.shockwave(x, y); this.splat(x, y, 8, e[3] * 0.6);
        this.glow(x, y - 4 * U, 28, '#ffb030', 120);
        if (near(x, y)) {
          sfx('wreck', 0.7, 0.9 + Math.random() * 0.2); const m = meState();
          if (m && m.s === 'in') { const d = Math.hypot(m.x - x, m.y - y); if (d < 400) this.kick(m.x - x, m.y - y, 3, 220); this.shake(0.55 * Math.max(0, 1 - d / 600)); if (d < 160) this.hitStop(40); if (d < 300) buzz(50); }
        }
      } else if (k === 'm') {   // a mortar shell on its way: mark where it lands until it does
        (this.shells ||= []).push({ x, y, r: e[4], t0: now, t1: now + e[3] * 100 });
        if (near(x, y)) sfx('frag', 0.35, 0.6);
      } else if (k === 'F') {   // a watcher's flare: 0 winding up (id, tenths), 1 up (id, s it hangs), 2 a drop coming down here (tenths, r), 3 shot off
        const sub = e[3], far = Math.hypot(x - this.camX, y - this.camY);
        if (sub === 0) { (this.flaring ||= {})[e[4]] = now + e[5] * 100 + 250; if (near(x, y)) sfx('seal', 0.5, 0.5); }
        else if (sub === 1) {
          if (this.flaring) delete this.flaring[e[4]];
          (this.flares ||= []).push({ x, y, t0: now, t1: now + e[5] * 1000 });
          if (far < 1600) sfx('lift', far < 700 ? 0.7 : 0.35, 1.8);
          if (!near(x, y) && far < 1600) (this.heard ||= []).push({ x, y, t: now, seal: true });
        } else if (sub === 2) { (this.shells ||= []).push({ x, y, r: e[5], t0: now, t1: now + e[4] * 100, drop: true }); }
        else if (sub === 3 && this.flaring) { delete this.flaring[e[4]]; if (near(x, y)) this.floater('FLARE STOPPED', '#e8b830'); }
      } else if (k === 'w') this.burst('w', x / U, y / U - 4, 2);
      else if (k === 'D') {
        const who = e[3], p = room.state.players.get(String(who));
        if (who === me && now - this.localDashT < 350) continue;
        this.burst('dash', x / U, y / U - 2, 8);
        if (near(x, y)) sfx(p && p.side === 'visitor' ? 'vdash' : 'dash', who === me ? 0.7 : 0.35);
        if (who === me) this.kick(-dashDx, -dashDy, 1.5, 110);
      } else if (k === 'X') {
        const boss = !!e[5];
        const kq = room.state.players.get(String(e[3])), ka = kq ? Math.atan2(y - kq.y, x - kq.x) : Math.random() * Math.PI * 2;
        this.burst('x', x / U, y / U - 4, boss ? 34 : 20, ka, 1.1); this.splat(x, y, boss ? 12 : 6, boss ? 24 : 16); this.decals.push({ x, y, k: 'w' });
        this.debris(x, y, boss ? 14 : 8, ka, ['#5a544c', '#8a8278', '#ff6a2a', '#2a2420']); this.glow(x, y - 4 * U, boss ? 40 : 24, '#ff8a3a', 160);
        if (near(x, y)) { sfx('wreck', boss ? 0.9 : 0.6); this.shockwave(x, y); this.shake(boss ? 0.8 : 0.3); }
        if (e[3] === me && boss) { this.hitStop(180); this.slowMo(); this.flashScreen('#ffffff', 120, 0.45); buzz([60, 40, 120]); }
        if (e[3] === me) this.floater(boss ? `${e[5]} DOWN` : 'SENTRY DOWN', boss ? '#ffbf3f' : '#e8b830');
      } else if (k === 'k' && e[1] === me) {
        const km = e[4] || [], pk = bank(e[2], e[3] || [], km, (meState() || {}).side || side, true);
        const kept = e[2] ? `SAFE POCKET KEPT ${e[2]} SALVAGE` : km.length ? `SAFE POCKET KEPT ${(S.MATERIALS[km[0]] || {}).name || km[0]}` : `SAFE POCKET KEPT ${(e[3] || [])[0]}`;
        this.pocket = [kept, ...pk.notes.map(n => n[0])].join(' · ');
      } else if (k === 'x') {
        const kq = room.state.players.get(String(e[3])), ka = kq ? Math.atan2(y - kq.y, x - kq.x) : Math.random() * Math.PI * 2;
        this.burst('x', x / U, y / U - 4, 26, ka, 1.1);
        this.debris(x, y, 10, ka, ['#5a544c', '#8a8278', '#c03028', '#2a2420']); this.glow(x, y - 4 * U, 30, '#ff8a3a', 160);
        this.splat(x, y, 10, 22); this.decals.push({ x, y, k: 'w' });
        if (e[3] === me) { this.kick(Math.random() - 0.5, Math.random() - 0.5, 3, 200); this.shake(0.5); this.slowMo(); }
        if (e[4] === me) { this.shake(0.9); this.slowMo(); this.flashScreen('#d8232e', 180, 0.5); buzz([80, 40, 140]); }
        if (near(x, y)) { sfx('wreck', 0.8); this.shockwave(x, y); }
        if (e[3] === me) { this.floater('RIG DOWN', '#ff5a3a'); stash += S.KILL_BOUNTY + (e[5] ? S.REVENGE_PAY : 0); if (e[5]) rival = null; saveStash(); pickBuild(build); }
        if (e[4] === me) {   // you: mark the wreck, and whoever did it is your rival
          wreck = e[6] ? { x, y, t: performance.now() } : null;   // (nothing dropped: nothing to go back for)
          const by = e[3] && room.state.players.get(String(e[3]));
          if (by) rival = { id: by.id, name: by.name };
        }
        if (e[4] === me) this.kickFrom(e[3], 4, 320);
      } else if (k === 'J' && e[1] === me) {
        const flew = (meState() || {}).side || side, pay = Math.round(e[2] * S.standingRank(standing[flew]).pay);
        jobDone = e[4] === 'half' ? 'half' : true; stash += pay;
        const rep = e[4] !== 'rest' ? addStanding(flew, (launchedJob && launchedJob.contract && launchedJob.rep) || S.STANDING_REP.bounty[e[5] ?? 0] || 15) : null;
        if (launchedJob && launchedJob.contract && e[4] !== 'half') finishStep(launchedJob);   // done and out: the chain moves on
        markStashDirty();
        this.floater(e[4] === 'half' ? `BOUNTY DONE +${pay}: GET OUT FOR MORE` : e[4] === 'rest' ? `BOUNTY PAID IN FULL: +${pay}` : `BOUNTY DONE: ${e[3]} +${pay}`, '#ffd27a'); sfx('pickup');
        if (rep && rep.rankedUp) this.floater(`STANDING UP: ${rep.buyer.name} R${rep.rank.level} ${rep.rank.name}`, '#ffbf3f');
      } else if (k === 'p' && e[1] === me) { this.floater(e[2], e[3]); sfx('pickup'); }
      else if (k === 'T' && e[1] === me) {   // you downed a hauler: both buyers heard
        for (const sd of ['human', 'visitor']) standing[sd] = Math.max(0, (standing[sd] || 0) - HAULER_COST);
        this.floater(`YOU DOWNED THE ${e[2]}: BOTH BUYERS HEARD`, '#ff5a3a'); tell(e[2], [L.HAULER_DOWN]); markStashDirty();
      }
      else if (k === 'f') (this.news ||= []).push({ text: e[3], t: now });   // news from near you: a kill, a lift, a vault
      else if (k === 'l' && e[1] === me) {
        if (shownReactive) { noteSeen(shownReactive); shownReactive = ''; }
        jobDone = false; declined = new Set(); autoSent.clear(); launchedJob = S.bountyById(e[4]) || null;
        if (launchedJob && launchedJob.contract) { this.floater(`CONTRACT: ${launchedJob.name}`, '#7fe0ff'); showToast(launchedJob.brief, '#bfe8ff', null, 7000); }
        else if (launchedJob) this.floater(`BOUNTY: ${launchedJob.desc}`, '#ffd27a');
        if (e[3]) {
          const used = new Set(SLOTS.map(sl => loadout[sl]).filter(Boolean));
          locker = locker.filter(it => !used.has(it.uid));
          loadout = { weapon: '', armor: '', gadget: '' };
          useStash = false;
        }
        stash = Math.max(0, stash - S.buildCost(e[2], standing[side]));
        for (const mId of e[5] || []) stash = Math.max(0, stash - (S.MODS[mId]?.cost || 0));
        keptGunMods = []; carry = null; benchEl.style.display = 'none'; workshopEl.style.display = 'none';
        saveStash(); syncRigToRoom(); pickBuild(build);
      } else if (k === 'L' && e[1] === me) { lastLife = e[2] || null; saveReactive(); }
      else if (k === 'e' && e[1] === me) {
        const extKit = keepable(e[4]), extMats = e[5] || [], extTiers = e[6] || {}, extCores = +e[7] || 0;
        const storedNames = [], newBps = [], patNotes = [];
        keptGunMods = extKit && extKit.mods ? [...extKit.mods] : [];
        modPick = [...keptGunMods];
        if (extKit) {
          loadout = { weapon: '', armor: '', gadget: '' };
          for (const sl of SLOTS) {
            const id = extKit[sl]; if (!id) continue;
            const tier = S.clampTier(extTiers[sl]);
            if (!hasBlueprint(id)) {
              const need = S.patternNeed(id);
              patterns[id] = (patterns[id] || 0) + 1;
              if (patterns[id] >= need) { blueprints.add(id); newBps.push(GEAR[id].name); }
              else patNotes.push(`${GEAR[id].name} PATTERN ${patterns[id]}/${need}`);
            }
            if (locker.length < S.STASH_MAX) {
              const item = { uid: mkUid(), id, tier }; locker.push(item); loadout[sl] = item.uid;
              storedNames.push(GEAR[id].name + tierShort(tier));
            } else {
              const rec = S.dismantleOf(id, tier); stash += rec.salvage; cores += rec.cores;
              this.floater(`LOCKER FULL · DISMANTLED +${rec.salvage}S${rec.cores ? ` +${rec.cores}C` : ''}`, '#ff9f1c');
            }
          }
          useStash = SLOTS.some(sl => !!loadout[sl]);
        }
        saveStash(); syncRigToRoom();
        if (storedNames.length) this.floater(`STASHED: ${storedNames.join(' · ')}`, '#8ce36a');
        for (const bp of newBps) this.floater(`BLUEPRINT UNLOCKED: ${bp}`, '#7fe0ff');
        for (const pn of patNotes) this.floater(pn, '#bfe8ff');
        payout = bank(e[2], e[3] || [], extMats, (meState() || {}).side || side, false, extCores);
        for (const [t, c] of payout.notes) this.floater(t, c);
        this.cut(0.6, 'EXTRACTED', 0.6); sfx('pickup'); this.flashScreen('#e8fff0', 200, 0.35); buzz([30, 50, 30]);
      }
    }
  }

  kick(dx, dy, px, ms) {
    const now = this.now, d = Math.hypot(dx, dy) || 1;
    if (fade(now, this.kickT, this.kickLen) * Math.hypot(this.kickX, this.kickY) > px * 0.5) return;
    this.kickT = now; this.kickLen = ms; this.kickX = (dx / d) * px; this.kickY = (dy / d) * px;
  }
  kickFrom(shooter, px, ms, orDown = true) {
    const sh = room.state.players.get(String(shooter)) || room.state.sentries.get(String(shooter)), m = meState();
    if (sh && m) this.kick(m.x - sh.x, m.y - sh.y, px, ms); else if (orDown) this.kick(0, 1, px, ms);
  }
  cut(len, label = '', pow = 1) { this.cutT = this.now; this.cutLen = len * 1000; this.cutLabel = label; this.cutPow = pow; }
  shockwave(x, y, col = null, maxR = 36) { this.rings.push({ x, y, t0: this.now, col, maxR }); }
  shake(t, cap = 1) { if (this.trauma < cap) this.trauma = Math.min(cap, this.trauma + t); }
  hitStop(ms) { this.stopT = Math.max(this.stopT, this.now + ms); }
  // the screen lunges a little toward what you just hit hard
  punch(x, y, px, ms = 140) { const m = meState(); if (!m) return; const d = Math.hypot(x - m.x, y - m.y) || 1; this.punchT = this.now; this.punchLen = ms; this.punchX = (x - m.x) / d * px; this.punchY = (y - m.y) / d * px; }
  // a hit shoves the sprite back along the shot (just the picture: where it really is stays the server's)
  shove(id, a, px = 3) { this.pushT[id] = { t: this.now, dx: Math.cos(a) * px, dy: Math.sin(a) * px }; }
  shoveAt(id, now) {
    const q = this.pushT[id]; if (!q) return null;
    const k = (now - q.t) / 110; if (k >= 1) { delete this.pushT[id]; return null; }
    const e = (1 - k) * (1 - k); return { x: Math.round(q.dx * e), y: Math.round(q.dy * e), sq: k < 0.4 };
  }
  // chunks of a wreck: thrown up and out along the killing shot, bouncing once on the ground
  debris(x, y, n, a, cols) {
    for (let i = 0; i < n; i++) {
      const b = a + (Math.random() - 0.5) * 1.6, v = 60 + Math.random() * 120;
      this.casings.push({ x, y, vx: Math.cos(b) * v, vy: Math.sin(b) * v, z: 8, vz: 80 + Math.random() * 90, t: 0, col: cols[(Math.random() * cols.length) | 0], sz: 1 + (Math.random() < 0.5), hop: 1 });
    }
    if (this.casings.length > 160) this.casings.splice(0, this.casings.length - 160);
  }
  // the whole screen flashes a color for a moment: the biggest beats only
  flashScreen(col, ms, a) { this.scr = { col, ms, a, t0: this.now }; }
  // a dramatic kill: the debris, sparks and smoke hang in the air a moment (only the effects: rigs and shots are the server's)
  slowMo() { this.slowT = this.now; }
  skid(self, vx, vy) {
    const sp = shown(self), a = Math.atan2(-vy, -vx);
    this.burst('dust', sp.x / this.U, sp.y / this.U + 2, 5, a, 0.9);
  }
  // loot you walk up to leans toward you, and what you take flies into you (the server's pickup radius is 64)
  magnet(it, sp, self) {
    if (it.k === 'g' || it.k === 'd' || it.k === 'q' || self.s !== 'in') return { x: 0, y: 0 };
    const dx = sp.rx - it.x, dy = sp.ry - it.y, d = Math.hypot(dx, dy);
    if (d > MAGNET_R || d < 1) return { x: 0, y: 0 };
    const k = (1 - d / MAGNET_R) ** 2 * 6 + Math.sin(this.now / 60 + it.x) * 0.5 * (1 - d / MAGNET_R);
    return { x: Math.round(dx / d * k), y: Math.round(dy / d * k) };
  }
  pickups(st, sp, self, now, c, drawSpr) {
    const seen = this.itemsSeen;
    for (const [id, o] of seen) if (!st.items.has(id)) {
      seen.delete(id);
      if (self.s === 'in' && o.d < 64 + 50 && this.flyers.length < 20) this.flyers.push({ spr: ITEMS[o.k](o.v), x: o.x, y: o.y, t0: now });
    }
    if (self.s === 'in') st.items.forEach((it, id) => {
      if (it.k === 'g' || it.k === 'd' || it.k === 'q') return;
      const d = Math.hypot(it.x - sp.rx, it.y - sp.ry);
      if (d < 300) seen.set(id, { x: it.x, y: it.y, k: it.k, v: it.v, d }); else seen.delete(id);
    });
    else seen.clear();
    const U = this.U;
    this.flyers = this.flyers.filter(f => {
      const k = (now - f.t0) / 180;
      if (k >= 1) { this.burst('cr', sp.rx / U, sp.ry / U - 4, 3); return false; }
      const e = k * k, X = Math.round((f.x + (sp.rx - f.x) * e) / U), Y = Math.round((f.y + (sp.ry - f.y) * e) / U - Math.sin(Math.PI * k) * 8);
      drawSpr(f.spr, X, Y, 1 - 0.3 * k);
      return true;
    });
  }
  glow(x, y, r, col, ms = 60) { this.glows.push({ x, y, r, col, t0: this.now, ms }); if (this.glows.length > 30) this.glows.shift(); }
  splat(x, y, n, r) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; this.decals.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, k: 'o', s: 1 + (Math.random() < 0.3) }); }
    if (this.decals.length > 600) this.decals.splice(0, this.decals.length - 600);
  }
  floater(s, col) {
    this.floaters.push({ s: clean(s), col, x: Math.round(this.camX / this.U), y: Math.round(this.camY / this.U) - 30, t0: this.now });
  }

  // the city's walls go in a grid, so a frame only looks at the ones near the camera; a wall's picture is made the
  // first time it's on screen and kept a while. The ground's decor is baked in chunks the same way
  buildWalls(U) {
    if (this.wallU === U) return;
    this.wallU = U; this.wallPics = new Map(); this.decorChunks = new Map();
    const g = this.wallGrid = new Map();
    for (const wl of walls) for (let cx = Math.floor(wl.x / WCELL); cx <= Math.floor((wl.x + wl.w) / WCELL); cx++)
      for (let cy = Math.floor(wl.y / WCELL); cy <= Math.floor((wl.y + wl.h) / WCELL); cy++) { const k = cx * 4096 + cy; let a = g.get(k); if (!a) g.set(k, a = []); a.push(wl); }
    this.decorSeed = walls.reduce((h, w) => (h * 31 + w.x * 7 + w.y) | 0, 17);
    this.buildMini();
  }
  // each wall overlapping the box (x0, y0)-(x1, y1), once
  wallsIn(x0, y0, x1, y1, fn) {
    const g = this.wallGrid, done = this.wallsDone || (this.wallsDone = new Set()); if (!g) return;
    done.clear();
    for (let cx = Math.floor(x0 / WCELL); cx <= Math.floor(x1 / WCELL); cx++) for (let cy = Math.floor(y0 / WCELL); cy <= Math.floor(y1 / WCELL); cy++) {
      const a = g.get(cx * 4096 + cy); if (!a) continue;
      for (const wl of a) if (!done.has(wl) && wl.x < x1 && wl.x + wl.w > x0 && wl.y < y1 && wl.y + wl.h > y0) { done.add(wl); fn(wl); }
    }
  }
  wallPic(wl, U) {
    let o = this.wallPics.get(wl);
    if (!o) {
      const c = wallCanvas(wl, U, districtOf);
      o = { c, x: Math.round(wl.x / U), y: Math.round(wl.y / U) - c.F, depth: (wl.y + wl.h) / U };
      this.wallPics.set(wl, o);
      if (this.wallPics.size > 1500) this.wallPics.delete(this.wallPics.keys().next().value);   // the oldest goes
    }
    return o;
  }
  // the whole city small (walls and district colours), for the minimap's window onto it
  buildMini() {
    const size = room ? room.state.size : 3000, half = size / 2, M = MINI_BG, cv = document.createElement('canvas'); cv.width = cv.height = M;
    const g = cv.getContext('2d'), m = v => (v + half) / size * M;
    g.fillStyle = '#0b0a08'; g.fillRect(0, 0, M, M);
    const WASH = { downtown: '#1e2024', ruins: '#2a1f18', yard: '#22231e', plaza: '#2c2618' };
    for (let y = 0; y < M; y += 4) for (let x = 0; x < M; x += 4) { const c = WASH[districtOf((x + 2) / M * size - half, (y + 2) / M * size - half)]; if (c) { g.fillStyle = c; g.fillRect(x, y, 4, 4); } }
    g.fillStyle = '#4e463c';
    for (const w of walls) { const x = Math.floor(m(w.x)), y = Math.floor(m(w.y)); g.fillRect(x, y, Math.max(1, Math.ceil(m(w.x + w.w)) - x), Math.max(1, Math.ceil(m(w.y + w.h)) - y)); }
    this.miniBg = cv;
  }
  // the decor of the DECOR-unit square at chunk (ci, cj): seeded by the chunk, so it's the same each time it's made
  decorChunk(ci, cj, U) {
    const size = room ? room.state.size : 3000, half = size / 2, P = v => Math.round(v / U), PAD = 12;
    const wx0 = ci * DECOR, wy0 = cj * DECOR, X0 = P(wx0) - PAD, Y0 = P(wy0) - PAD, side = Math.ceil(DECOR / U) + 2 * PAD;
    const r = rng((this.decorSeed ^ Math.imul(ci + 1013, 73856093) ^ Math.imul(cj + 2027, 19349663)) | 0);
    const cv = document.createElement('canvas'); cv.width = cv.height = side;
    const cx = cv.getContext('2d'), g = {
      fillStyle(c, a = 1) { cx.fillStyle = `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`; },
      fillRect(x, y, w, h) { cx.fillRect(x - X0, y - Y0, w, h); },
    };
    const inMap = (x, y, m = 0) => Math.abs(x) < half - m && Math.abs(y) < half - m;
    const open = (x, y, m) => inMap(x, y) && !S.inWalls(phys, x, y, m);
    const dots = (rows, pal, X, Y) => rows.forEach((row, j) => [...row].forEach((ch, i) => { if (pal[ch] !== undefined) { g.fillStyle(pal[ch], 1); g.fillRect(X + i, Y + j, 1, 1); } }));
    const near = (x, y) => districtOf(x + (r() - 0.5) * 160, y + (r() - 0.5) * 160);
    const WASH = { downtown: [0x262a30, 0.22], ruins: [0x6a4a36, 0.16], yard: [0x4a4c42, 0.2], plaza: [0x7a6a4c, 0.16] };
    const C = Math.max(4, Math.round(36 / U)), px0 = Math.ceil(P(wx0) / C) * C, py0 = Math.ceil(P(wy0) / C) * C;
    for (let y = py0; y < P(wy0 + DECOR); y += C) for (let x = px0; x < P(wx0 + DECOR); x += C) {
      if (!inMap(x * U, y * U)) continue;
      const w = WASH[near(x * U, y * U)]; if (w) { g.fillStyle(w[0], w[1]); g.fillRect(x, y, C, C); }
    }
    const count = per => { const n = DECOR * DECOR / per; return Math.floor(n) + (r() < n % 1 ? 1 : 0); };
    const spots = per => Array.from({ length: count(per) }, () => ({ x: wx0 + r() * DECOR, y: wy0 + r() * DECOR })).filter(s => inMap(s.x, s.y, 20));
    for (const s of spots(40000)) {
      const k = districtOf(s.x, s.y), X = P(s.x), Y = P(s.y);
      if (k === 'downtown') {
        if (r() < 0.5) { const w = 4 + Math.floor(r() * 10), h = 3 + Math.floor(r() * 6); g.fillStyle(0x24221f, 0.8); g.fillRect(X, Y, w, h); g.fillStyle(0x18161a, 0.9); for (let i = 0; i < w; i += 2) g.fillRect(X + i, Y + ((i * 7) % h), 1, 1); }
        else if (r() < 0.4) { g.fillStyle(0x1a1816, 1); g.fillRect(X - 2, Y - 1, 5, 3); g.fillRect(X - 1, Y - 2, 3, 5); g.fillStyle(0x3a3631, 1); g.fillRect(X - 1, Y - 1, 3, 3); g.fillStyle(0x24211e, 1); g.fillRect(X - 1, Y, 3, 1); }
        else { g.fillStyle(0x8a7a52, 0.55); for (let i = 0; i < 3; i++) g.fillRect(X + i * 8, Y, 5, 1); }
      } else if (k === 'ruins') {
        g.fillStyle(0x5e5248, 0.5); g.fillRect(X - 3, Y - 2, 7, 5);
        for (let i = 0; i < 9; i++) { g.fillStyle([0x7d5c46, 0x5e4433, 0x9a7a5e, 0x77716a][Math.floor(r() * 4)], 1); g.fillRect(X + Math.round((r() - 0.5) * 9), Y + Math.round((r() - 0.5) * 6), 1 + (r() < 0.3), 1); }
      } else if (k === 'yard') {
        if (r() < 0.55) { const S2 = 10; g.fillStyle(0x56524a, 0.5); g.fillRect(X, Y, S2 * 2, S2 * 2); g.fillStyle(0x2a2724, 0.4); g.fillRect(X, Y + S2, S2 * 2, 1); g.fillRect(X + S2, Y, 1, S2 * 2); g.fillRect(X, Y, S2 * 2, 1); g.fillRect(X, Y, 1, S2 * 2); }
        else if (r() < 0.5) { g.fillStyle(0x110e0c, 0.7); g.fillRect(X - 2, Y - 1, 5, 3); g.fillRect(X - 1, Y - 2, 3, 5); g.fillStyle(0x2a3a4a, 0.5); g.fillRect(X, Y - 1, 1, 1); }
        else { g.fillStyle(0x24201c, 0.6); for (let i = 0; i < 16; i += 2) { g.fillRect(X + i, Y, 1, 1); g.fillRect(X + i, Y + 4, 1, 1); } }
      } else if (k === 'plaza') {
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (r() < 0.8) { g.fillStyle(r() < 0.5 ? 0x5e5446 : 0x544a3e, 0.85); g.fillRect(X + i * 5, Y + j * 4, 4, 3); }
        g.fillStyle(0x5a6e34, 1); for (let i = 0; i < 4; i++) g.fillRect(X + 4 + Math.floor(r() * 3) * 5, Y + 3 + Math.floor(r() * 2) * 4, 1, 1);
      }
    }
    for (const s of spots(450000)) {
      const X = P(s.x), Y = P(s.y), R2 = 3 + Math.floor(r() * 3);
      g.fillStyle(0x5a4a38, 0.6); g.fillRect(X - R2 - 1, Y - R2 + 1, R2 * 2 + 3, R2 * 2 - 1); g.fillRect(X - R2 + 1, Y - R2 - 1, R2 * 2 - 1, R2 * 2 + 3);
      g.fillStyle(0x1e1a16, 0.9); g.fillRect(X - R2, Y - R2 + 1, R2 * 2 + 1, R2 * 2 - 1); g.fillRect(X - R2 + 1, Y - R2, R2 * 2 - 1, R2 * 2 + 1);
      g.fillStyle(0x2c2620, 1); g.fillRect(X - R2 + 2, Y - R2 + 2, R2 * 2 - 3, R2 * 2 - 3);
    }
    for (const s of spots(300000)) {
      if (!open(s.x, s.y, 8)) continue;
      const X = P(s.x), Y = P(s.y), w = 4 + Math.floor(r() * 6);
      g.fillStyle(0x24303a, 0.9); g.fillRect(X, Y, w, 2); g.fillRect(X + 1, Y - 1, w - 2, 4);
      g.fillStyle(0x6a8aa0, 0.8); g.fillRect(X + 1, Y, 2, 1); if (w > 6) g.fillRect(X + w - 3, Y + 1, 1, 1);
    }
    for (const s of spots(9000)) {
      if (!open(s.x, s.y, 4) || (districtOf(s.x, s.y) === 'downtown' && r() < 0.55)) continue;
      g.fillStyle(r() < 0.5 ? 0x5a6e34 : 0x6e8040, 1); const X = P(s.x), Y = P(s.y);
      g.fillRect(X, Y, 1, 2); g.fillRect(X + 1, Y - 1, 1, 3); if (r() < 0.5) g.fillRect(X + 2, Y, 1, 2);
    }
    for (const s of spots(60000)) {
      if (!open(s.x, s.y, 10)) continue;
      const col = [0xe8e0f0, 0xb8c8ff, 0xf0d8a0][Math.floor(r() * 3)];
      for (let k = 0; k < 4; k++) { const X = P(s.x) + Math.round((r() - 0.5) * 6), Y = P(s.y) + Math.round((r() - 0.5) * 4); g.fillStyle(0x4e6a30, 1); g.fillRect(X, Y + 1, 1, 1); g.fillStyle(col, 1); g.fillRect(X, Y, 1, 1); }
    }
    const HUSK = ['..kkk.......', '.kaaakkk....', 'kaeAakaak.kk', '.kaaakAAkkak', '..kkk.kkk.kk'];
    const SHELL = ['..kkkkk..', '.kAaaaAk.', 'kAaedeaAk', '.kAaaaAk.', 'k.kk.kk.k'];
    for (const s of spots(1.2e6)) {
      if (!open(s.x, s.y, 24) || !inMap(s.x, s.y, 40)) continue;
      const X = P(s.x), Y = P(s.y), vis = r() < 0.5;
      g.fillStyle(0x000000, 0.25); g.fillRect(X - 1, Y + 4, vis ? 11 : 14, 2);
      dots(vis ? SHELL : HUSK, vis ? { k: 0x161c1e, a: 0x34444a, A: 0x24303a, e: 0x3a5a5e, d: 0x0b0f10 } : { k: 0x1a1816, a: 0x7c7a76, A: 0x5a5854, e: 0x4a3028 }, X, Y);
      g.fillStyle(0x5a6e34, 1); g.fillRect(X + 2, Y + 4, 2, 1); g.fillRect(X + 6, Y + 3, 1, 2);
    }
    return { cv, X0, Y0 };
  }
  // the decor chunks the view (x0, y0)-(x1, y1) needs, made a few a frame (and the oldest dropped)
  drawDecor(c, x0, y0, x1, y1, U) {
    let made = 0;
    for (let ci = Math.floor(x0 / DECOR); ci <= Math.floor(x1 / DECOR); ci++) for (let cj = Math.floor(y0 / DECOR); cj <= Math.floor(y1 / DECOR); cj++) {
      const k = ci * 4096 + cj;
      let ch = this.decorChunks.get(k);
      if (!ch) {
        if (made >= 2) continue;
        made++; ch = this.decorChunk(ci, cj, U); this.decorChunks.set(k, ch);
        if (this.decorChunks.size > 24) this.decorChunks.delete(this.decorChunks.keys().next().value);
      }
      c.drawImage(ch.cv, ch.X0, ch.Y0);
    }
  }

  update(now, delta) {
    if (room && predict) { this.updateLock(); sendSteps(this); }
    if (now < this.stopT) { if (sticks) sticks.update(); return; }   // hit-stop: the world holds a beat (the thumbs don't)
    const dt = Math.min(0.05, delta / 1000);
    if (room && room.state && room.state.pads && me) this.draw(now, dt);
    if (sticks) sticks.update();
    this.perf(delta);
  }

  perf(delta) {
    const self = room && room.state && room.state.players && room.state.players.get(String(me)), inField = !!self && self.s === 'in';
    const P = this.pf ||= { frames: [], pings: [], at: 0 };
    if (inField) {
      P.frames.length < 20000 && P.frames.push(delta);
      if (this.now - P.at > 5000) { P.at = this.now; room.ping(ms => P.pings.length < 500 && P.pings.push(ms)); }
      return;
    }
    if (!P.frames.length) return;
    const f = [...P.frames].sort((a, b) => a - b), q = (a, k) => a[Math.min(a.length - 1, Math.floor(k * a.length))] || 0;
    const pg = [...P.pings].sort((a, b) => a - b), secs = f.reduce((a, v) => a + v, 0) / 1000;
    const d = { fps: +(1000 / Math.max(1, q(f, 0.5))).toFixed(1), low: +(1000 / Math.max(1, q(f, 0.95))).toFixed(1), long: +(f.filter(v => v > 50).length / f.length).toFixed(3),
      ping: Math.round(q(pg, 0.5)), w: innerWidth | 0, h: innerHeight | 0, secs: +secs.toFixed(1) };
    window.brakinglight && (window.brakinglight.perf = d);
    if (secs > 5) room.send('perf', d);
    P.frames = []; P.pings = [];
  }

  draw(now, dt) {
    const st = room.state, w = this.w, h = this.h, LW = this.LW, LH = this.LH, U = this.U, P = v => Math.round(v / U);
    const players = [...st.players.values()], self = st.players.get(String(me)) || { x: 0, y: 0, s: 'spec', hp: 100 };
    const half = st.size / 2;
    this.buildWalls(U);

    for (const p of players) {
      const s = this.seen[p.id] || (this.seen[p.id] = { rx: p.x, ry: p.y, moving: 0, walk: 0, vx: 0, vy: 1 }), r = shown(p);
      const mx = r.x - s.rx, my = r.y - s.ry, md = Math.hypot(mx, my);
      if (md > 0.3 && md < 60) { s.moving = now; s.walk += md; s.vx = s.vx * 0.7 + mx * 0.3; s.vy = s.vy * 0.7 + my * 0.3; }
      s.rx = r.x; s.ry = r.y;
    }
    const pos = p => this.seen[p.id] || p;
    {   // the camera stays on your drone in the field; on the launch screen, on the rig you're watching
      const seen = self.s !== 'in' && watched(), eye = seen || self, eyeId = seen ? watchId : self.id;
      if (eyeId !== this.eyeId) { this.eyeId = eyeId; this.leadX = this.leadY = 0; }
      const s = seen && !seen.id ? this.seen['s' + watchId] || { rx: seen.x, ry: seen.y } : pos(eye), L = Math.min(140, Math.min(w, h) * 0.16 * U / PX), on = self.s === 'in' && aimA !== null, k = Math.min(1, dt * 6);
      const run = self.s === 'in' && !on ? 0.5 * L : 0;   // not aiming: lean a little the way you're going
      this.leadX += ((on ? Math.cos(aimA) * L : mvS.x * run) - this.leadX) * k; this.leadY += ((on ? Math.sin(aimA) * L : mvS.y * run) - this.leadY) * k;
      const want = seen && this.viewBot - this.viewTop > 40 ? h / 2 - (this.viewTop + this.viewBot) / 2 : 0;   // (screen px the rig sits above center)
      this.viewOff = this.camSet ? this.viewOff + (want - this.viewOff) * k : want;
      this.camX = s.rx + this.leadX; this.camY = s.ry + this.leadY + this.viewOff * U / PX; this.camSet = true;
    }
    if (this.prevS === 'in' && self.s !== 'in') this.leftT = now;
    if (this.prevS === 'in' && self.s === 'dead') { this.cut(0.9, '', 1); sfx('lost'); }
    if (this.prevS && this.prevS !== 'in' && self.s === 'in') { this.cut(0.45, 'FEED ONLINE', 0.8); launching = false; mag.of = ''; dashN = 0; dashCd = 0; dashQueued = 0; mvS.x = mvS.y = 0; payout = null; this.pocket = ''; this.wasRl = false; this.rlWep = self.weapon; }
    this.prevS = self.s;
    if (self.s === 'in') {
      if (this.wasRl && !self.rl && this.rlWep === self.weapon) sfx('reloadDone', 0.7);
      this.wasRl = self.rl > 0; this.rlWep = self.weapon;
    } else this.wasRl = false;

    const kk = fade(now, this.kickT, this.kickLen) ** 2, pk = fade(now, this.punchT, this.punchLen || 1) ** 2;
    this.trauma *= Math.exp(-TRAUMA.drain * dt); if (this.trauma < 0.01) this.trauma = 0;
    const slowK = Math.min(1, (now - this.slowT) / 380), fdt = dt * (0.25 + 0.75 * slowK * slowK);   // effects' own clock (slowMo)
    const tq = TRAUMA.max * this.trauma * this.trauma, tn = now / 1000;
    const shX = tq * (Math.sin(tn * 47) + Math.sin(tn * 71 + 1.3)) / 2, shY = tq * (Math.sin(tn * 53 + 2.1) + Math.sin(tn * 83 + 0.4)) / 2;
    const camAx = Math.round(this.camX / U + this.kickX * kk + this.punchX * pk + shX), camAy = Math.round(this.camY / U + this.kickY * kk + this.punchY * pk + shY);
    const ox = Math.round(LW / 2) - camAx, oy = Math.round(LH / 2) - camAy;
    { const s = pos(self); selfAt.x = w / 2 + (s.rx - this.camX) / U * PX; selfAt.y = h / 2 + (s.ry - this.camY) / U * PX; }
    const blink = Math.floor(now / 250) % 2 === 0;
    const c = this.ctx;
    const labels = [], lab = (x, y, t, col, pri, once) => labels.push([x + ox, y + oy, t, col, pri, once]);   // (world text, to screen: laid out together at the end, layText)
    const blocks = [];   // what world text keeps off (screen art px): rigs' health bars, edge markers, the HUD
    c.save(); c.translate(ox, oy);

    // ground, wasteland border & pre-baked district decor
    const M0 = P(-half), M1 = P(half);
    c.fillStyle = this.groundPat; c.fillRect(-ox, -oy, LW, LH);
    const vx0 = this.camX - (w / 2 + 40) * U / PX, vx1 = this.camX + (w / 2 + 40) * U / PX, vy0 = this.camY - (h / 2 + 40) * U / PX, vy1 = this.camY + (h / 2 + 40) * U / PX;
    this.drawDecor(c, vx0, vy0, vx1, vy1, U);
    fillR(c, M0 - LW, M0 - LH, M1 - M0 + 2 * LW, LH, '#0c0804', 0.62);
    fillR(c, M0 - LW, M1, M1 - M0 + 2 * LW, LH, '#0c0804', 0.62);
    fillR(c, M0 - LW, M0, LW, M1 - M0, '#0c0804', 0.62);
    fillR(c, M1, M0, LW, M1 - M0, '#0c0804', 0.62);
    fillR(c, M0 - 3, M0 - 3, M1 - M0 + 6, 3, '#2a1e12'); fillR(c, M0 - 3, M1, M1 - M0 + 6, 3, '#2a1e12');
    fillR(c, M0 - 3, M0, 3, M1 - M0, '#2a1e12'); fillR(c, M1, M0, 3, M1 - M0, '#2a1e12');

    for (const d of this.decals) {
      if (d.x < vx0 || d.x > vx1 || d.y < vy0 || d.y > vy1) continue;
      const X = P(d.x), Y = P(d.y);
      if (d.k === 'o') fillR(c, X, Y, d.s, d.s, '#0e0b08', 0.8);
      else if (d.k === 'c') fillR(c, X, Y, 1, 1, '#c8a040');
      else { fillR(c, X - 4, Y - 1, 9, 4, '#1a1714'); fillR(c, X - 3, Y - 2, 3, 2, '#4a4440'); fillR(c, X + 1, Y, 3, 2, '#4a4440'); fillR(c, X, Y - 1, 1, 1, '#7a2a1a'); }
    }
    // wall shadows
    c.globalAlpha = 0.3; c.fillStyle = '#000';
    this.wallsIn(vx0, vy0, vx1, vy1, wl => c.fillRect(P(wl.x) + 2, P(wl.y) + 2, Math.round(wl.w / U), Math.round(wl.h / U)));
    c.globalAlpha = 1;

    // extraction pads
    st.pads.forEach((d, i) => {
      if (d.x + PAD_R < vx0 - 200 || d.x - PAD_R > vx1 + 200 || d.y + PAD_R < vy0 - 200 || d.y - PAD_R > vy1 + 200) { if (this.calls) this.calls[i] = d.call ? 1 : 0; return; }
      const X = P(d.x), Y = P(d.y), r = PAD_R / U, n = Math.round(r * 3), on = d.open, closing = on && !d.call && d.out <= 20;
      const col = d.call ? '#bff8ff' : closing ? '#ff9a5a' : on ? '#8ce36a' : '#8a8070';
      if (d.call && !(this.calls ||= {})[i]) { this.calls[i] = 1; if (Math.hypot(d.x - this.camX, d.y - this.camY) < 1400) sfx('lift', 0.6); } else if (!d.call && this.calls) this.calls[i] = 0;
      c.globalAlpha = d.call ? 0.25 + 0.12 * Math.sin(now / 90) : on ? 0.18 + 0.06 * Math.sin(now / 200) : 0.1;
      c.fillStyle = col; c.beginPath(); c.arc(X, Y, r, 0, Math.PI * 2); c.fill();
      c.globalAlpha = on ? 0.6 + 0.3 * Math.sin(now / 200) : 0.6;
      for (let j = 0; j < n; j += 2) { const a = (j / n) * Math.PI * 2 + (on ? now / (d.call ? 300 : 1500) : 0); c.fillRect(Math.round(X + Math.cos(a) * r), Math.round(Y + Math.sin(a) * r), 1, 1); }
      fillR(c, X - 2, Y, 5, 1, col, 0.8); fillR(c, X, Y - 2, 1, 5, col, 0.8); c.globalAlpha = 1;
      const mine = d.call && self.s === 'in' && self.ext > 0 && Math.hypot(d.x - self.x, d.y - self.y) < PAD_R + 10;
      if (!mine) lab(X, Y + Math.round(r) + 3, d.call ? `LIFT IN ${d.call}: STAND HERE` : closing ? `PAD CLOSES IN ${d.out}` : d.open ? 'EXTRACT HERE' : `PAD OPENS IN ${d.in}`, d.call ? '#bff8ff' : closing ? '#ff9a5a' : d.open ? '#8ce36a' : '#c8bca0', d.call || closing ? 75 : 55);
    });

    // loot on the ground
    let near = null, nd = 130;
    const sp = pos(self);
    st.items.forEach((it, id) => { const d = Math.hypot(it.x - sp.rx, it.y - sp.ry); if ((it.k === 'g' || it.k === 'd') && d > REACH && d < nd) { nd = d; near = id; } });
    const drawSpr = (spr, x, y, a = 1) => { c.globalAlpha = a; c.drawImage(spr, x - Math.round(spr.width / 2), y - spr.height); c.globalAlpha = 1; };
    // the frame or two right after a hit: flattened and wider, standing on the same feet
    const drawSquash = (spr, x, y) => { const w2 = spr.width + 2, h2 = spr.height - 2; c.drawImage(spr, x - Math.round(w2 / 2), y - h2, w2, h2); };
    st.items.forEach((it, id) => {
      const pl = this.magnet(it, sp, self), X = P(it.x) + pl.x, Y0 = P(it.y) + pl.y, Y = Y0 + Math.round(Math.sin(now / 250 + it.x) * 0.8);
      fillR(c, X - 3, Y0 + 1, 7, 1, '#000', 0.45);
      drawSpr(ITEMS[it.k](it.v), X, Y);
      if (it.k === 'g') {
        const ti = it.t || 1;
        if (ti > 1) fillR(c, X - 4, Y0 + 2, 9, 1, ti === 3 ? '#ffd23f' : '#4da6ff', 0.75);
        if ((now + it.x * 7) % (ti === 3 ? 600 : 1400) < 140) fillR(c, X + 2, Y - 6, 1, 1, ti === 3 ? '#ffd23f' : ti === 2 ? '#7fc8ff' : '#fff');
        if (near === id && GEAR[it.v]) lab(X, Y + 5, GEAR[it.v].name + tierShort(ti), ti === 3 ? '#ffd23f' : GEAR[it.v].color, 60);
      } else if (it.k === 'c') {
        if ((now + it.x * 5) % 800 < 160) fillR(c, X + 1, Y - 5, 1, 1, '#7fe0ff');
      } else if (it.k === 'm') {
        const mat = S.MATERIALS[it.v];
        if ((now + it.x * 5) % 900 < 150) fillR(c, X + 2, Y - 5, 1, 1, '#fff3cf');
        if (mat && (mat.boss || Math.hypot(it.x - sp.rx, it.y - sp.ry) < 180)) lab(X, Y + 5, mat.name, mat.color, mat.boss ? 50 : 30);
      } else if (it.k === 'd') {
        if ((now + it.x * 5) % 1100 < 140) fillR(c, X + 2, Y - 5, 1, 1, '#fff');
        if (near === id && S.MODS[it.v]) lab(X, Y + 5, `MOD: ${S.MODS[it.v].name}`, S.MODS[it.v].color, 60);
      }
    });
    this.pickups(st, sp, self, now, c, drawSpr);

    // Y-sorted walls, crates, dash afterimages, raiders & sentries
    const sortables = [];
    this.wallsIn(vx0, vy0, vx1, vy1, wl => { const o = this.wallPic(wl, U); sortables.push({ y: o.depth, fn: () => c.drawImage(o.c, o.x, o.y) }); });
    st.crates.forEach(cr => {
      const cs = (cr.v ? vaultSpr : crateSpr)(cr.open);
      sortables.push({ y: cr.y / U, fn: () => drawSpr(cs, P(cr.x), P(cr.y) + 3) });
    });
    // contracts' things (state.marks): the Exit Four rig, the hauler, the relay masts, the old frame, the crate at the east door
    const inView = m => m.x > vx0 - 60 && m.x < vx1 + 60 && m.y > vy0 - 60 && m.y < vy1 + 60;
    const tagList = [];   // their names, drawn over the world below (what your mission is about first)
    const wantK = launchedJob && launchedJob.contract && !jobDone ? STEP_MARK[launchedJob.at] : '';
    for (const m of st.marks) {
      if (!inView(m)) continue;
      const X = P(m.x), Y = P(m.y), dme = Math.hypot(m.x - self.x, m.y - self.y), pri = m.k === wantK || m.k === 'hauler' || m.k === 'ward' ? 70 : m.k === 'cargo' ? 60 : 30;
      const tag = t => tagList.push([...t, pri]);
      if (m.k === 'ghost') {   // a war rig in Exit Four's grey, its eyes dark, walking (or standing) with its arm down
        const fr = m.on ? 1 + (Math.floor(now / 160) % 4) : 0, flip = Math.cos(m.v / 10) < 0;
        sortables.push({ y: m.y / U, fn: () => { fillR(c, X - 4, Y + 3, 9, 2, '#000', 0.5); drawSpr(raiderSpr('#5a5a52', fr, flip, false, false, false, false), X, Y + 4); } });
        if (dme < 420) tag([X, Y - 22, 'EXIT FOUR', '#a89f8e']);
      } else if (m.k === 'hauler') {
        const water = /WATER/.test(m.n), hurt = m.on && Math.floor(now / 90) % 2 === 0;
        sortables.push({ y: m.y / U, fn: () => { fillR(c, X - 9, Y + 3, 18, 2, '#000', 0.5); drawSpr(haulerSpr(water, hurt), X, Y + 4); } });
        tag([X, Y - 16, m.n, water ? '#7fc8ff' : '#e8a040']);
        fillR(c, X - 9, Y - 11, 19, 3, '#0b0a08'); fillR(c, X - 8, Y - 10, Math.max(1, Math.round(17 * m.v / 100)), 1, m.v < 30 ? '#ff5a3a' : '#8ce36a');
      } else if (m.k === 'ward') {   // a site a guard set running: a pulsing ring and its health
        c.globalAlpha = 0.35 + 0.25 * Math.sin(now / 160); c.strokeStyle = m.on ? '#ff5a3a' : '#7fc8ff'; c.beginPath(); c.arc(X, Y, 40 / U, 0, 6.283); c.stroke(); c.globalAlpha = 1;
        tag([X, Y - 20, `${m.n}: RUNNING`, '#7fc8ff']);
        fillR(c, X - 9, Y - 15, 19, 3, '#0b0a08'); fillR(c, X - 8, Y - 14, Math.max(1, Math.round(17 * m.v / 100)), 1, m.v < 30 ? '#ff5a3a' : '#8ce36a');
      } else if (m.k === 'relay') {
        sortables.push({ y: m.y / U, fn: () => drawSpr(relaySpr(m.on && Math.floor(now / 200) % 2 === 0), X, Y + 2) });
        if (m.on) { c.globalAlpha = 0.5; c.strokeStyle = '#7fe0ff'; c.beginPath(); c.arc(X, Y, 60 / U, 0, 6.283); c.stroke(); c.globalAlpha = 1; }
        if (dme < 500) tag([X, Y - 12, m.on ? 'RELAY ROOM: HELD' : 'RELAY ROOM', m.on ? '#7fe0ff' : '#a8b8c0']);
      } else if (m.k === 'wreck') {
        sortables.push({ y: m.y / U, fn: () => drawSpr(frameSpr(m.v), X, Y + 3) });
        if (dme < 400) tag([X, Y - 10, 'THE OLD FRAME', '#c8bca0']);
      } else if (m.k === 'crate') {
        sortables.push({ y: m.y / U, fn: () => drawSpr(crateSpr(false), X, Y + 3) });
        if (dme < 400) tag([X, Y - 12, `THE CRATE${m.v ? ` (${m.v})` : ''}`, '#ff9a5a']);
        if (dme < 60 && self.s === 'in') tag([X, Y + 6, m.v ? 'STAND STILL: TAKE WHAT IS IN IT' : 'STAND STILL: LEAVE A RELIC OR MATERIAL', '#c8bca0']);
      } else if (m.k === 'remnant') {   // a thing the city kept: drawn small, a glint on it till your camera has logged it
        const r = L.REMNANTS.find(x => x.id === m.n); if (!r) continue;
        const logged = cityHas(r.id, self.side || side);
        sortables.push({ y: m.y / U, fn: () => {
          drawSpr(remnantSpr(r.at), X, Y + 2);
          if (!logged && Math.floor(now / 420) % 3 === 0) fillR(c, X + 3, Y - 4, 1, 1, '#fff6d0');
        } });
        if (dme < (logged ? 160 : 340)) tag([X, Y - 9, r.name, logged ? '#8a8270' : '#e8dcb8']);
        if (!logged && dme < REMNANT_NEAR && self.s === 'in') {
          const line = logRemnant(r.id, self.side || side);
          if (line) { showToast(line, '#e8dcb8', null, 6500); sfx('pickup', 0.35, 0.6); }
        }
      } else if ((m.k === 'pump' || m.k === 'shed' || m.k === 'vault') && dme < 450) tag([X, Y - 14, m.n, m.k === 'vault' ? '#bfe8ff' : '#8ce36a']);
      else if (m.k === 'cargo' && m.v !== me) tag([X, Y - 30, `CARRYING ${m.n}`, '#7fe0ff']);
    }
    this.markTags = tagList;
    this.ghosts = this.ghosts.filter(g => now - g.t0 < 160);
    for (const g of this.ghosts) sortables.push({ y: g.depth - 0.05, fn: () => drawSpr(g.spr, g.X, g.Y, 0.35 * (1 - (now - g.t0) / 160)) });
    for (const p of players) if (p.s === 'in') {
      const s = pos(p), sv = this.shoveAt(p.id, now), X = Math.round(s.rx / U) + (sv ? sv.x : 0), Y = Math.round(s.ry / U) + (sv ? sv.y : 0);
      if (p.stim && Math.random() < 0.6) this.burst('stim', X + (Math.random() - 0.5) * 4, Y - 2, 1);
      const isDashing = p.id === me ? dashN > 0 : p.dash, aim = p.id === me ? facing() : p.aim;
      const moving = now - s.moving < 150, frame = isDashing ? 1 : moving ? 1 + (Math.floor(s.walk / 9) % 4) : 0;
      const flip = moving ? (Math.abs(s.vx) > 0.05 ? s.vx < 0 : !!s.flip) : Math.cos(aim) < 0; s.flip = flip;
      const back = moving && s.vy < 0 && Math.abs(s.vy) > Math.abs(s.vx) * 1.2, gunBehind = back ? Math.sin(aim) > 0 : Math.sin(aim) < 0;
      const bob = p.side !== 'visitor' && (frame === 2 || frame === 4) ? 1 : 0;
      fillR(c, X - 4, Y + 3, 9, 2, '#000', 0.5);
      const spr = raiderSpr(p.color, frame, flip, p.hurt || now - (this.flashT[p.id] ?? -1e9) < 90, false, p.side === 'visitor', back);
      if (isDashing && now - (this.lastGhost[p.id] || 0) >= 25) { this.lastGhost[p.id] = now; this.ghosts.push({ spr, X, Y: Y + 4 - bob, depth: s.ry / U, t0: now }); }
      const heavy = (SHAKE[p.weapon] || 1) >= 4, shotAgo = now - (this.lastShot[p.id] ?? -1e9);
      const rk = heavy ? (shotAgo < 70 ? 3 : shotAgo < 140 ? 2 : shotAgo < 200 ? 1 : 0) : (shotAgo < 50 ? 2 : shotAgo < 100 ? 1 : 0);
      const hot = now - (this.heat[p.id] ?? -1e9), hotK = hot < 450 ? 1 - hot / 450 : 0;
      const ca = Math.cos(aim), sa = Math.sin(aim), gx = X + (ca < 0 ? -2 : 2) - Math.round(ca * rk), gy = Y - 3 - bob - Math.round(sa * rk);
      const drawGun = () => {
        for (let i = 2; i < 8; i++) fillR(c, Math.round(gx + ca * i), Math.round(gy + sa * i), 1, 1, i === 7 ? ((GEAR[p.weapon] || {}).color || '#cccccc') : '#1e1c1a');
        if (hotK > 0) for (let i = 5; i < 8; i++) fillR(c, Math.round(gx + ca * i), Math.round(gy + sa * i), 1, 1, hotK > 0.5 ? '#ffb030' : '#c04018', hotK * (i - 4) / 3);
        // the heavy guns wind up: as your next shot comes ready, two sparks close in on the muzzle
        if (p.id === me && heavy && cool > 0 && cool < 0.2 && !mag.rl) {
          const fx = gx + ca * 9, fy = gy + sa * 9, r = 1 + cool * 25;
          for (const j of [-1, 1]) fillR(c, Math.round(fx - sa * j * r), Math.round(fy + ca * j * r), 1, 1, '#fff4c0', 1 - cool * 4);
        }
        if (shotAgo < 60) {
          const fx = Math.round(gx + ca * 10), fy = Math.round(gy + sa * 10), big = p.weapon === 'scatter' || p.weapon === 'rail';
          for (const j of [-1, 0, 1]) fillR(c, Math.round(fx + Math.cos(aim + j * 0.6) * (big ? 4 : 3)), Math.round(fy + Math.sin(aim + j * 0.6) * (big ? 4 : 3)), 1, 1, '#ffb030');
          fillR(c, fx - 1, fy - 1, big ? 3 : 2, big ? 3 : 2, '#fff4c0');
        }
      };
      sortables.push({ y: s.ry / U, fn: () => { if (gunBehind) drawGun(); if (sv && sv.sq) drawSquash(spr, X, Y + 4 - bob); else drawSpr(spr, X, Y + 4 - bob); if (!gunBehind) drawGun(); } });
    }
    const sents = [];
    st.sentries.forEach((q, id) => {
      const k = 's' + id, r = shown(q), s = this.seen[k] || (this.seen[k] = { rx: r.x, ry: r.y }); s.rx = r.x; s.ry = r.y;
      const o = (this.sobj ||= {})[k] || (this.sobj[k] = { id: k }); Object.assign(o, { x: q.x, y: q.y, s: 'in', a: q.a, ar: 0 }); sents.push(o);
      const sv = this.shoveAt(+id, now), X = Math.round(r.x / U) + (sv ? sv.x : 0), Y = Math.round(r.y / U) + (sv ? sv.y : 0), bob = Math.round(Math.sin(now / 300 + X) * 1), boss = !!q.e;
      fillR(c, X - (boss ? 6 : 4), Y + 3, boss ? 13 : 9, 2, '#000', 0.45);
      const hurt = q.hurt || now - (this.flashT[+id] ?? -1e9) < 90;
      const spr = boss ? wardenSpr(q.on, hurt) : sentrySpr(q.on, hurt, S.SENTRY_KINDS[q.k] || 'watcher');
      sortables.push({ y: r.y / U, fn: () => (sv && sv.sq ? drawSquash : drawSpr)(spr, X, Y - 1 + bob) });
    });
    sortables.sort((a, b) => a.y - b.y);
    for (const s of sortables) s.fn();

    // top world layer: casings, crate bars, sentry sweeps, aim line, rings, hitmarkers, shots, particles, damage nums, floaters, rig bars
    this.casings = this.casings.filter(cs => {
      cs.t += fdt; cs.x += cs.vx * fdt; cs.y += cs.vy * fdt; cs.vz -= 320 * fdt; cs.z += cs.vz * fdt;
      if (cs.z > 0) { fillR(c, P(cs.x), P(cs.y) - Math.round(cs.z / U) - 3, cs.sz || 1, cs.sz || 1, cs.col || '#e8c060'); return true; }
      if (cs.hop) { cs.hop--; cs.z = 0.1; cs.vz = -cs.vz * 0.35; cs.vx *= 0.5; cs.vy *= 0.5; return true; }
      if (this.decals.length < 600) this.decals.push({ x: cs.x, y: cs.y, k: cs.col ? 'o' : 'c', s: cs.sz || 1 }); return false;
    });
    let nearCrate = null, nearCrateD = 140;
    if (self.s === 'in') st.crates.forEach(cr => {
      if (cr.open || cr.v || cr.t > 0) return;
      const d = Math.hypot(cr.x - self.x, cr.y - self.y);
      if (d < nearCrateD) { nearCrateD = d; nearCrate = cr; }
    });
    st.crates.forEach(cr => {
      if (!cr.open && cr.t > 0) { fillR(c, P(cr.x) - 5, P(cr.y) - 8, 11, 3, '#0b0a08'); fillR(c, P(cr.x) - 4, P(cr.y) - 7, Math.round(9 * Math.min(1, cr.t)), 1, cr.v ? '#bfe8ff' : '#e8b830'); }
      const close = self.s === 'in' && !cr.open && Math.hypot(cr.x - self.x, cr.y - self.y) < 140;
      if (!cr.open && cr.t > 0) lab(P(cr.x), P(cr.y) + 6, cr.v ? 'CRACKING VAULT...' : 'SEARCHING...', cr.v ? '#bfe8ff' : '#e8b830', 65);
      else if (cr.v && !cr.open) lab(P(cr.x), P(cr.y) + 6, close ? 'VAULT: STAND CLOSE' : 'VAULT', '#bfe8ff', close ? 50 : 25);
      else if (cr === nearCrate) lab(P(cr.x), P(cr.y) + 6, 'STAND CLOSE TO SEARCH', '#e8b830', 45);
    });
    st.sentries.forEach((q, qid) => {
      const r = shown(q), X = Math.round(r.x / U), Y = Math.round(r.y / U), bob = Math.round(Math.sin(now / 300 + X) * 1), boss = !!q.e;
      const sw = q.on ? 0 : Math.sin(now / 700 + X) * 0.6;
      c.globalAlpha = q.on ? 0.7 : 0.35; c.fillStyle = q.on ? '#ff3a2a' : boss ? '#ff9f2a' : '#ffc040';
      for (let i = 6; i < (q.on ? (boss ? 48 : 40) : (boss ? 32 : 26)); i += 3) c.fillRect(Math.round(X + Math.cos(q.a + sw) * i), Math.round(Y - 5 + bob + Math.sin(q.a + sw) * i), 1, 1);
      c.globalAlpha = 1;
      const kind = S.SENTRY_KINDS[q.k] || 'watcher';
      const flaring = q.ch > 0 && this.flaring?.[qid] > now;
      if (flaring) {   // a flare about to go up: a red light climbing out of it, blinking faster as it comes
        const f = q.ch / 100, H = 4 + Math.round(10 * f), on = Math.floor(now / (f > 0.6 ? 60 : 140)) % 2;
        c.globalAlpha = 0.5 + 0.5 * f; c.fillStyle = '#ff3a2a';
        for (let i = 0; i < H; i += 2) c.fillRect(X, Y - 9 + bob - i, 1, 1);
        fillR(c, X - 1, Y - 10 + bob - H, 3, 3, on ? '#ffffff' : '#ff3a2a');
        c.globalAlpha = 1;
      } else if (q.ch > 0) {   // winding up a move: what's coming shows, brighter as it comes, blinking just before
        // a lancer's (and the Warden's lance's) beam; a watcher's fan, as the cone it will sweep; a hound's lunge, as the line it will take
        const f = q.ch / 100, blink = f > 0.75 && Math.floor(now / 60) % 2;
        const [len, col, arms] = boss ? [400, '#ff2a2a', [-0.012, 0, 0.012]] : kind === 'watcher' ? [300, '#ffb020', [-0.32, -0.16, 0, 0.16, 0.32]] : kind === 'hound' ? [185, '#ff7a2a', [0]] : [380, '#ff2a2a', [0]];
        const L = Math.round(len / U);
        c.globalAlpha = 0.25 + 0.6 * f; c.fillStyle = blink ? '#ffffff' : col;
        for (const da of arms) for (let i = 6; i < L; i += f > 0.5 || arms.length > 1 ? (arms.length > 3 ? 3 : 1) : 2) c.fillRect(Math.round(X + Math.cos(q.a + da) * i), Math.round(Y - 5 + bob + Math.sin(q.a + da) * i), 1, 1);
        c.globalAlpha = 1;
      }
      if (flaring) lab(X, Y - 30 + bob, 'FLARE!', Math.floor(now / 120) % 2 ? '#ff3a2a' : '#ffffff', 90);
      lab(X, Y - (boss ? 21 : 17) + bob, boss ? (q.name || 'WARDEN') : S.SENTRY_LABEL[kind], boss ? (q.on ? '#ff5a3a' : '#ffbf3f') : (q.on ? '#ff7a5a' : '#e8b830'), boss ? 85 : (q.on ? 80 : 35) - Math.min(9, Math.hypot(q.x - sp.rx, q.y - sp.ry) / 100), boss ? null : `k${kind}${q.on ? 1 : 0}`);   // (one label a kind, the nearest: a pack all saying SENTRY is noise)
      const hpMax = q.hpMax || 280;
      if (boss || q.hp < hpMax) {
        const bw = boss ? 17 : 11, bx = X - Math.floor(bw / 2), by = Y - (boss ? 15 : 12);
        fillR(c, bx, by, bw, 3, '#0b0a08'); fillR(c, bx + 1, by + 1, Math.max(1, Math.round((bw - 2) * Math.min(1, q.hp / hpMax))), 1, boss ? '#ff6a3a' : '#e8b830');
        if (boss) for (const ph of [1 / 3, 2 / 3]) fillR(c, bx + 1 + Math.round((bw - 2) * ph), by, 1, 3, '#0b0a08');   // the Warden's three phases
      }
    });
    if (this.shells && this.shells.length) {   // where mortar shells will land: a ring closing in on the spot
      this.shells = this.shells.filter(m => now < m.t1);
      for (const m of this.shells) {
        const f = Math.min(1, (now - m.t0) / Math.max(1, m.t1 - m.t0)), X = Math.round(m.x / U), Y = Math.round(m.y / U), R = m.r / U;
        c.globalAlpha = 0.18 + 0.3 * f; c.fillStyle = m.drop ? '#ffb020' : '#ff3a2a';
        c.beginPath(); c.arc(X, Y, R * f, 0, 6.283); c.fill();
        c.globalAlpha = 0.85; c.strokeStyle = Math.floor(now / 90) % 2 ? (m.drop ? '#ffb020' : '#ff3a2a') : '#ffd0c0'; c.lineWidth = 1;
        c.beginPath(); c.arc(X, Y, R, 0, 6.283); c.stroke();
        c.globalAlpha = 1;
        if (m.drop) lab(X, Y - 3, 'DROP', '#ffb020', 70);
      }
    }
    if (this.flares && this.flares.length) {   // a flare up over where it was fired: a red light, its glow on the ground, falling slowly
      this.flares = this.flares.filter(m => now < m.t1);
      for (const m of this.flares) {
        const age = (now - m.t0) / 1000, left = (m.t1 - now) / 1000, X = Math.round(m.x / U), Y = Math.round(m.y / U);
        const h = age < 0.8 ? 46 * age / 0.8 : 46 - 4 * (age - 0.8), fx = X + Math.round(Math.sin(age * 1.7) * 2), fy = Y - Math.round(h), fade = Math.min(1, left / 1.5);
        c.globalAlpha = (0.1 + 0.04 * Math.sin(now / 70)) * fade; c.fillStyle = '#ff3a2a';
        c.beginPath(); c.arc(fx, Y, 46, 0, 6.283); c.fill();
        c.globalAlpha = 0.5 * fade; for (let i = 2; i < Math.min(h, 10); i += 2) c.fillRect(fx, fy + i, 1, 1);   // its trail
        c.globalAlpha = fade; fillR(c, fx - 1, fy - 1, 3, 3, Math.floor(now / 80) % 2 ? '#ffffff' : '#ff3a2a', fade);
        c.globalAlpha = 1;
      }
    }
    if (aimA === null) this.lock = null;
    if (!(self.s === 'in' && aimA !== null && GEAR[self.weapon])) autoFire = false;
    if (self.s === 'in' && aimA !== null && GEAR[self.weapon]) {
      const W = stepWeaponFor(self) || S.weaponStats(self.weapon, self.mods), s = pos(self), X = Math.round(s.rx / U), Y = Math.round(s.ry / U) - 3;
      const lock = this.lock && this.lock.s === 'in' ? this.lock : null;
      const crit = lock && S.critReady(self, aimA, W, lock);
      let a = aimA, rr = S.REACH / U; const rg = W.range / U;
      if (lock) {
        const t = pos(lock), TX = Math.round(t.rx / U), TY = Math.round(t.ry / U) - 3;
        a = Math.atan2(TY - Y, TX - X); rr = Math.hypot(TX - X, TY - Y) - 6;
        const k = (crit ? 6 : 7) + (Math.floor(now / 120) % 2), col = crit ? '#ffd23f' : '#ff5a3a';
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { fillR(c, TX + sx * k - (sx > 0 ? 2 : 0), TY + sy * k, 3, 1, col); fillR(c, TX + sx * k, TY + sy * k - (sy > 0 ? 2 : 0), 1, 3, col); }
      }
      const al = lock ? 0.85 : 0.55;
      c.globalAlpha = al; c.fillStyle = crit ? '#ffe880' : lock ? '#ffb090' : '#fff0c8';
      for (let i = 8; i < Math.min(rr, rg); i += 4) c.fillRect(Math.round(X + Math.cos(a) * i), Math.round(Y + Math.sin(a) * i), 1, 1);
      if (rr > rg) {
        const ca = Math.cos(a), sn = Math.sin(a), ex = X + ca * rg, ey = Y + sn * rg;
        for (let k = -2; k <= 2; k++) c.fillRect(Math.round(ex - sn * k), Math.round(ey + ca * k), 1, 1);
        c.fillStyle = lock ? '#ffb090' : '#fff0c8';
        for (let i = Math.ceil(rg / 8) * 8 + 8; i < rr; i += 8) c.fillRect(Math.round(X + ca * i), Math.round(Y + sn * i), 1, 1);
      }
      c.globalAlpha = 1;
    }
    this.rings = this.rings.filter(r => now - r.t0 < (r.col ? 300 : 450));
    for (const r of this.rings) {
      const dur = r.col ? 300 : 450, k = (now - r.t0) / dur, rad = 4 + (r.maxR || 36) * (1 - (1 - k) * (1 - k)), cx = P(r.x), cy = P(r.y) - 4, n = Math.ceil(rad * 2);
      c.globalAlpha = 0.9 * (1 - k); c.fillStyle = r.col ? (k < 0.35 ? '#fff' : r.col) : (k < 0.4 ? '#fff0c0' : '#ff8a3a');
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; c.fillRect(Math.round(cx + Math.cos(a) * rad), Math.round(cy + Math.sin(a) * rad), 1, 1); }
    }
    this.marks = this.marks.filter(m => now - m.t < ((m.hf & (S.HIT.KILL | S.HIT.BREAK)) ? 280 : 190));
    for (const m of this.marks) {
      const dur = (m.hf & (S.HIT.KILL | S.HIT.BREAK)) ? 280 : 190, k = (now - m.t) / dur;
      const mx = P(m.x), my = P(m.y) - 4, big = !!(m.hf & (S.HIT.KILL | S.HIT.BREAK));
      const col = (m.hf & S.HIT.KILL) ? '#ff3a2a' : (m.hf & S.HIT.BREAK) ? '#9ee8ff' : (m.hf & S.HIT.CRIT) ? '#ffd23f' : !(m.hf & S.HIT.HEALTH) ? '#7ab8ff' : '#fff';
      const r0 = Math.round((big ? 3 : 2) + k * 2), r1 = r0 + (big ? 4 : (m.hf & S.HIT.CRIT) ? 3 : 2);
      c.globalAlpha = Math.min(1, 1.2 * (1 - k)); c.fillStyle = col;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let j = r0; j <= r1; j++) c.fillRect(mx + dx * j, my + dy * j, 1, 1);
    }
    c.globalAlpha = 1;
    this.shots = this.shots.filter(b => {
      b.life -= dt; if (b.life <= 0) return false;
      const hit = phys && S.castWallRay(phys, b.x, b.y, b.vx, b.vy, dt);
      if (hit) {
        const ix = b.x + b.vx * hit.t, iy = b.y + b.vy * hit.t;
        if (Math.hypot(ix - this.camX, iy - this.camY) < 700) {
          this.burst('sp', ix / U, iy / U - 3, b.blast ? 2 : 4, Math.atan2(hit.ny, hit.nx), 0.8);
          if (!(b.bounce > 0) && this.decals.length < 600) this.decals.push({ x: ix, y: iy, k: 'o', s: 1 });
        }
        if (!(b.bounce > 0)) return false;
        b.bounce--; const dot = b.vx * hit.nx + b.vy * hit.ny;
        if (dot < 0) { b.vx -= 2 * dot * hit.nx; b.vy -= 2 * dot * hit.ny; } else { b.vx = -b.vx; b.vy = -b.vy; }
        b.x = ix + hit.nx * 0.5; b.y = iy + hit.ny * 0.5; return true;
      }
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      if (Math.abs(nx) > half || Math.abs(ny) > half) {
        if (!(b.bounce > 0)) return false;
        b.bounce--; if (Math.abs(nx) > half) b.vx = -b.vx; if (Math.abs(ny) > half) b.vy = -b.vy; return true;
      }
      b.x = nx; b.y = ny; return true;
    });
    for (const b of this.shots) {
      const X = P(b.x), Y = P(b.y) - 3, l = Math.hypot(b.vx, b.vy) || 1;
      if (b.k === 'frag') { fillR(c, X - 1, Y - 1, 3, 3, '#1a1410'); fillR(c, X, Y, 1, 1, Math.floor(now / 80) % 2 ? '#ff5a3a' : '#ffd27a'); continue; }
      const tc = b.k === 'seal' ? ['#701010', '#ff3a2a', '#ffd0c0'] : b.k === 'nailer' ? ['#50586a', '#b0b8c8', '#f0f4ff'] : b.k === 'bouncer' ? ['#1a6a4a', '#5ad8a0', '#d8ffe8'] : b.beam ? ['#1a6a70', '#3ddbd9', '#d8ffff'] : ['#a05a1a', '#e8a040', '#ffe27a'];
      const tl = l >= 1500 ? 5 : 3;
      for (let i = tl; i > 0; i--) fillR(c, Math.round(X - (b.vx / l) * (i - 1) * 2), Math.round(Y - (b.vy / l) * (i - 1) * 2), 1, 1, tc[Math.min(2, Math.max(0, 3 - i))], i > 3 ? 0.5 : 1);
      if (b.crit) fillR(c, X - 1, Y - 1, 3, 3, '#fff4a0'); else fillR(c, X, Y, 2, 2, tc[2]);
    }
    this.puffs = this.puffs.filter(f => {
      const age = now - f.t0; if (age > 380) return false;
      if (age >= f.n * 70) { f.n++; this.burst('smoke', f.x / U + (Math.random() - 0.5) * 2, f.y / U - f.n, 1, -Math.PI / 2, 0.5); }
      return true;
    });
    this.parts = this.parts.filter(pt => {
      pt.t += fdt; if (pt.t >= pt.dur) return false;
      const dr = Math.exp(-7 * fdt); pt.vx *= dr; pt.vy *= dr;   // out fast, then hang
      pt.x += pt.vx * fdt; pt.y += pt.vy * fdt;
      fillR(c, Math.round(pt.x), Math.round(pt.y), pt.sz, pt.sz, pt.col, 1 - 0.7 * (pt.t / pt.dur));
      return true;
    });
    this.nums = this.nums.filter(n => now - n.t0 < NUM_LIFE);
    for (const n of this.nums) {
      const k = (now - n.t0) / NUM_LIFE, rise = 12 * (1 - (1 - k) ** 3);
      c.globalAlpha = k < 0.6 ? 1 : (1 - k) / 0.4;
      canvasText(c, String(n.v), P(n.x), Math.round(P(n.y) - rise), n.big ? 2 : 1, n.crit ? '#ffd23f' : n.red ? '#ff6a4a' : '#f4f0e6', 'center');
    }
    // light: muzzle flashes and blasts brighten what's around them for a moment
    this.glows = this.glows.filter(g => now - g.t0 < g.ms);
    if (this.glows.length) {
      c.globalCompositeOperation = 'lighter';
      for (const g of this.glows) {
        const k = (now - g.t0) / g.ms, X = P(g.x), Y = P(g.y), r = g.r * (0.7 + 0.3 * k);
        const gr = c.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, g.col); gr.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalAlpha = 0.45 * (1 - k); c.fillStyle = gr; c.fillRect(X - r, Y - r, 2 * r, 2 * r);
      }
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }
    this.floaters = this.floaters.filter(fl => {
      const k = (now - fl.t0) / 1300; if (k >= 1) return false;
      c.globalAlpha = 1 - k;
      canvasText(c, fl.s, fl.x, Math.round(fl.y - 22 * (1 - (1 - k) ** 3)), 1, fl.col, 'center');
      return true;
    });
    c.globalAlpha = 1;
    for (const p of players) if (p.s === 'in') {
      const s = pos(p), X = Math.round(s.rx / U), Y = Math.round(s.ry / U);
      if (p.ext > 0) {
        c.fillStyle = '#8ce36a';
        for (let i = 0; i < 24 * p.ext / 100; i++) { const a = -Math.PI / 2 + (i / 24) * Math.PI * 2; c.fillRect(Math.round(X + Math.cos(a) * 9), Math.round(Y - 2 + Math.sin(a) * 9), 1, 1); }
      }
      const riv = p.id !== me && isRival(p);
      blocks.push([X - 7 + ox, Y - 17 + oy, 15, 6]);
      if (p.id !== me) lab(X, Y - 22, riv ? `${p.name} RIVAL` : p.name, crewmate(p) ? CREW_COL : riv ? (blink ? '#ff3a2a' : '#ff8a6a') : p.color, riv ? 95 : 90);   // (your own name you know)
      if (crewmate(p)) { fillR(c, X - 1, Y - 28, 3, 3, '#0b0a08'); fillR(c, X, Y - 27, 1, 1, CREW_COL); }
      fillR(c, X - 7, Y - 16, 15, 4, '#0b0a08'); fillR(c, X - 6, Y - 15, 13, 2, '#3a0c10');
      fillR(c, X - 6, Y - 15, Math.max(1, Math.round(13 * p.hp / 100)), 2, p.hp < 30 && blink ? '#ff8a8a' : '#d8232e');
      if (p.ar) fillR(c, X - 6, Y - 15, Math.max(1, Math.round(13 * p.ar / 100)), 1, '#7ab8ff');
      if (p.id === me && p.rl) { fillR(c, X - 7, Y + 2, 15, 3, '#0b0a08'); fillR(c, X - 6, Y + 3, Math.max(1, Math.round(13 * p.rl / 100)), 1, '#e8dcc0'); }
      const myDashPct = p.id === me ? (dashCd > 0 ? Math.max(1, Math.round(100 * (1 - dashCd / S.DASH.cd))) : p.dashCd) : 0;
      if (myDashPct) { const dy = p.rl ? Y + 6 : Y + 2; fillR(c, X - 7, dy, 15, 3, '#0b0a08'); fillR(c, X - 6, dy + 1, Math.max(1, Math.round(13 * myDashPct / 100)), 1, '#3ddbd9'); }
      if (p.cp > 0) {   // a contract's action under way (watching, holding a relay, tying the cord): a ring of its own colour
        c.fillStyle = '#7fe0ff';
        for (let i = 0; i < 24 * p.cp / 100; i++) { const a = -Math.PI / 2 + (i / 24) * Math.PI * 2; c.fillRect(Math.round(X + Math.cos(a) * 12), Math.round(Y - 2 + Math.sin(a) * 12), 1, 1); }
      }
    }
    for (const [X, Y, t, col, pri] of this.markTags || []) lab(X, Y, t, col, pri ?? 40);
    c.restore();

    // ---------- screen space (art px) ----------
    if (this.vignette) c.drawImage(this.vignette, 0, 0);
    const bx = Math.max(0, Math.floor((LW - S.VIEW.long / U) / 2)), by = Math.max(0, Math.floor((LH - S.VIEW.long / U) / 2));
    if (bx) { fillR(c, 0, 0, bx, LH, '#0b0a08'); fillR(c, LW - bx, 0, bx, LH, '#0b0a08'); fillR(c, bx, 0, 1, LH, '#3a342a'); fillR(c, LW - bx - 1, 0, 1, LH, '#3a342a'); }
    if (by) { fillR(c, 0, 0, LW, by, '#0b0a08'); fillR(c, 0, LH - by, LW, by, '#0b0a08'); fillR(c, 0, by, LW, 1, '#3a342a'); fillR(c, 0, LH - by - 1, LW, 1, '#3a342a'); }
    fillR(c, 0, 0, LW, LH, '#ff8c3c', 0.07);
    c.fillStyle = '#e8c896'; c.globalAlpha = 0.35;
    for (let i = 0; i < 24; i++) c.fillRect(Math.round(((i * 97 + now / (40 + i)) % (LW + 20)) - 10), Math.round((i * 53 + Math.sin(now / 900 + i) * 6 + now / 300) % LH), 1, 1);
    // low on health: the edges pulse red with a heartbeat that quickens as it drops
    if (self.s === 'in' && self.hp > 0 && self.hp < 30) {
      const per = 450 + 450 * (self.hp / 30);
      if (now >= this.beatT || this.beatT - now > per) { this.beatT = now + per; sfx('beat', 0.5 + 0.5 * (1 - self.hp / 30)); }
      const ph = 1 - (this.beatT - now) / per, beat = ph < 0.15 ? 1 - ph / 0.15 : 0;
      const a = 0.08 + 0.14 * beat;
      for (let i = 0; i < 3; i++) { const t = 3 + i * 3, ai = a * (1 - i / 3); fillR(c, 0, 0, LW, t, '#8a0f14', ai); fillR(c, 0, LH - t, LW, t, '#8a0f14', ai); fillR(c, 0, t, t, LH - 2 * t, '#8a0f14', ai); fillR(c, LW - t, t, t, LH - 2 * t, '#8a0f14', ai); }
    }
    if (this.scr) { const k = (now - this.scr.t0) / this.scr.ms; if (k >= 1) this.scr = null; else fillR(c, 0, 0, LW, LH, this.scr.col, this.scr.a * (1 - k) * (1 - k)); }
    const hk = fade(now, this.hurtT, 260);
    if (hk > 0) for (let i = 0; i < 4; i++) {
      const t = 2 + i * 2, a = 0.22 * hk * (1 - i / 4);
      fillR(c, 0, 0, LW, t, '#d8232e', a); fillR(c, 0, LH - t, LW, t, '#d8232e', a); fillR(c, 0, t, t, LH - 2 * t, '#d8232e', a); fillR(c, LW - t, t, t, LH - 2 * t, '#d8232e', a);
    }
    const cutK = fade(now, this.cutT, this.cutLen), amt = Math.max(cutK * this.cutPow, linkDown ? 0.75 : 0);
    if (amt > 0) {
      if (amt > 0.5) fillR(c, 0, 0, LW, LH, '#0b0a08', (amt - 0.5) * 1.4);
      for (let i = 0; i < amt * 380; i++) { const v = 60 + ((Math.random() * 170) | 0); fillR(c, (Math.random() * LW) | 0, (Math.random() * LH) | 0, 1 + ((Math.random() * 5) | 0), 1, `rgb(${v},${v},${v})`, 0.3 + 0.5 * amt); }
      for (let i = 0; i < 3; i++) fillR(c, 0, (Math.random() * LH) | 0, LW, 1 + ((Math.random() * 2) | 0), '#d8d0c0', 0.2 * amt);
    }
    c.globalAlpha = 1;

    // off-screen edge markers
    const X0 = bx, X1 = LW - bx, Y1 = LH - by, BOT = Math.min(Y1, TOUCH ? Math.floor((stickAt(w, h).top - 12) / PX) : LH);
    const edge = (X, Y, lo, hi) => {
      if (X > X0 + 3 && X < X1 - 3 && Y > Math.max(24, by + 3) && Y < Y1 - 3) return null;
      const at = [Math.round(Math.max(X0 + lo, Math.min(X1 - hi, X))), Math.round(Math.max(Math.max(24, by) + lo, Math.min(BOT - hi, Y)))];
      blocks.push([at[0] - 5, at[1] - 5, 11, 11]);
      return at;
    };
    const placedLabels = [], hudR = hudBoxes().map(el => [el.left / PX, el.top / PX, el.width / PX, el.height / PX]);
    blocks.push(...hudR);
    const edgeLabel = (str, mx, y, col) => {
      const tw = clean(str).length * 4 - 1, cx = Math.max(X0 + tw / 2 + 4, Math.min(X1 - tw / 2 - 4, mx));
      let ly = y;
      // Keep top-right labels clear of minimap + killfeed
      if (cx > X1 - 68 && ly < 64) ly = Math.max(ly, 64);
      for (let k = 0; k < 8; k++) {
        const lx = cx - tw / 2 - 2;
        const hit = placedLabels.some(b => Math.abs(cx - b.x) < (tw + b.w) / 2 + 4 && Math.abs(ly - b.y) < 9)
          || hudR.some(r => lx < r[0] + r[2] && r[0] < lx + tw + 4 && ly - 1 < r[1] + r[3] && r[1] < ly + 6);   // (not under the HUD's plates and notes)
        if (!hit) break;
        ly += ly < LH / 2 ? 9 : -9;
      }
      placedLabels.push({ x: cx, y: ly, w: tw }); blocks.push([Math.round(cx - tw / 2 - 2), ly - 1, tw + 4, 7]);
      fillR(c, Math.round(cx - tw / 2 - 2), ly - 1, tw + 4, 7, '#0b0a08', 0.76); c.globalAlpha = 1;
      canvasText(c, str, cx, ly, 1, col, 'center');
    };
    if (self.s === 'in') {
      const d = nearestPad(st, self);
      const at = d && edge(P(d.x) + ox, P(d.y) + oy, 6, 7);
      if (at) {
        const [mx, my] = at;
        fillR(c, mx - 4, my - 4, 9, 9, '#0b0a08'); fillR(c, mx - 3, my - 3, 7, 7, d.call ? (blink ? '#bff8ff' : '#3ddbd9') : d.open ? '#8ce36a' : '#8a8070');
        fillR(c, mx - 1, my - 3, 1, 7, '#0b0a08'); fillR(c, mx - 3, my - 1, 7, 1, '#0b0a08');
        const far = Math.round(Math.hypot(d.x - self.x, d.y - self.y) / 100) * 100;
        edgeLabel(`${d.call ? `LIFT ${d.call}S` : d.open ? 'LIFT OPEN' : `PAD IN ${d.in}S`} ${far}M`, mx, my < LH / 2 ? my + 7 : my - 11, d.call ? '#bff8ff' : d.open ? '#8ce36a' : '#c8bca0');
      }
      st.vaults.forEach(v => {
        if (v.open || Math.hypot(v.x - self.x, v.y - self.y) > VAULT_NEAR) return;   // (only the vaults near you: the city has dozens)
        const hot = v.t > 0, at2 = edge(P(v.x) + ox, P(v.y) + oy, 5, 6); if (!at2) return;
        const [mx, my] = at2;
        fillR(c, mx - 3, my - 3, 7, 7, '#0b0a08'); fillR(c, mx - 2, my - 2, 5, 5, hot && blink ? '#ff5a3a' : '#6a86a8'); fillR(c, mx, my - 1, 1, 3, '#bfe8ff');
        if (hot) edgeLabel('VAULT!', mx, my < LH / 2 ? my + 6 : my - 10, '#ff7a5a');
      });
      if (st.wup) {
        const at3 = edge(P(st.wx) + ox, P(st.wy) + oy, 6, 7);
        if (at3) {
          const [mx, my] = at3;
          fillR(c, mx - 4, my - 4, 9, 9, '#0b0a08'); fillR(c, mx - 3, my - 3, 7, 7, st.whot && blink ? '#ff3a2a' : '#ff9f2a'); fillR(c, mx - 1, my - 1, 3, 3, '#0b0a08'); fillR(c, mx, my, 1, 1, '#ff3a2a');
          edgeLabel(st.wname || 'WARDEN', mx, my < LH / 2 ? my + 7 : my - 11, st.whot ? '#ff7a5a' : '#ffbf3f');
        }
      }
      for (const p of players) {   // your crew, wherever they are
        if (p.s !== 'in' || !crewmate(p)) continue;
        const at6 = edge(P(p.x) + ox, P(p.y) + oy, 5, 6); if (!at6) continue;
        const [mx, my] = at6;
        fillR(c, mx - 3, my - 3, 7, 7, '#0b0a08'); fillR(c, mx - 2, my - 2, 5, 5, CREW_COL); fillR(c, mx - 1, my - 1, 3, 3, p.color);
        edgeLabel(`${clean(p.name)} ${Math.round(Math.hypot(p.x - self.x, p.y - self.y) / 100) * 100}M`, mx, my < LH / 2 ? my + 6 : my - 10, CREW_COL);
      }
      const wk = wreckLeft(self);
      if (wk) {   // your wreck from last time: your dropped loot, until it's gone
        const at7 = edge(P(wreck.x) + ox, P(wreck.y) + oy, 6, 7);
        if (at7) {
          const [mx, my] = at7;
          fillR(c, mx - 4, my - 4, 9, 9, '#0b0a08'); fillR(c, mx - 3, my - 3, 7, 7, wk < 30 && blink ? '#ff3a2a' : '#ff9a5a');
          fillR(c, mx - 2, my - 2, 1, 1, '#0b0a08'); fillR(c, mx + 2, my - 2, 1, 1, '#0b0a08'); fillR(c, mx - 1, my - 1, 3, 3, '#0b0a08'); fillR(c, mx - 2, my + 2, 1, 1, '#0b0a08'); fillR(c, mx + 2, my + 2, 1, 1, '#0b0a08');
          edgeLabel(`YOUR WRECK ${Math.round(Math.hypot(wreck.x - self.x, wreck.y - self.y) / 100) * 100}M ${Math.floor(wk / 60)}:${String(Math.floor(wk % 60)).padStart(2, '0')}`, mx, my < LH / 2 ? my + 7 : my - 11, '#ff9a5a');
        }
      }
      // contracts: where your step is (the nearest, or every relay you still need), and every rig carrying cargo
      for (const m of contractMarks(st, self)) {
        const at8 = edge(P(m.x) + ox, P(m.y) + oy, 6, 7); if (!at8) continue;
        const [mx, my] = at8, col = markCol(m, blink);
        fillR(c, mx - 4, my - 4, 9, 9, '#0b0a08'); fillR(c, mx - 3, my - 3, 7, 7, col); fillR(c, mx - 1, my - 1, 3, 3, '#0b0a08');
        edgeLabel(`${m.k === 'cargo' ? `${m.n} CARRIED` : m.n} ${Math.round(Math.hypot(m.x - self.x, m.y - self.y) / 100) * 100}M`, mx, my < LH / 2 ? my + 7 : my - 11, col);
      }
      const scanR = (GEAR[self.gadget] || {}).scan || 700;
      if (S.does(self.gadget) === 'scanner') for (const p of players) {
        if (p.s !== 'in' || p.id === me || Math.hypot(p.x - self.x, p.y - self.y) > scanR * S.sensorMult(self.gt)) continue;
        const at4 = edge(P(p.x) + ox, P(p.y) + oy, 4, 5); if (!at4) continue;
        fillR(c, at4[0] - 3, at4[1] - 3, 7, 7, blink ? '#ff3a2a' : '#7a1a10'); fillR(c, at4[0] - 1, at4[1] - 1, 3, 3, p.color);
      }
      if (this.heard?.length) {
        this.heard = this.heard.filter(n => now - n.t < 900);
        for (const n of this.heard) {
          const at5 = edge(P(n.x) + ox, P(n.y) + oy, 4, 5); if (!at5) continue;
          const [mx, my] = at5, k = 1 - (now - n.t) / 900, a = Math.atan2(P(n.y) + oy - my, P(n.x) + ox - mx), ca = Math.cos(a), sn = Math.sin(a);
          for (let i = -2; i <= 2; i++) fillR(c, Math.round(mx + ca * 2 - sn * i * 1.5), Math.round(my + sn * 2 + ca * i * 1.5), 2, 2, n.seal ? '#ff3a2a' : '#ffb03a', 0.9 * k);
          fillR(c, Math.round(mx + ca * 4) - 1, Math.round(my + sn * 4) - 1, 3, 3, '#fff3cf', k);
        }
        c.globalAlpha = 1;
      }
    }

    // world text last, around everything above and the HUD's boxes (and above the thumb sticks)
    layText(c, labels, X0, by, X1, BOT, blocks);

    // minimap (crisp 84x84 canvas): a window MINI_WIN across onto the city around you; pads past its edge sit on the edge
    const live = self.s === 'in', miniOn = live && !!this.miniBg;
    this.miniCanvas.style.display = miniOn ? 'block' : 'none';
    if (miniOn) {
      const mc = this.mctx, M = MINI, wx0 = sp.rx - MINI_WIN / 2, wy0 = sp.ry - MINI_WIN / 2, k = MINI_BG / st.size;
      const mm = (x, y, edge = false) => { let X = (x - wx0) / MINI_WIN * M, Y = (y - wy0) / MINI_WIN * M; if (edge) { X = Math.max(2, Math.min(M - 3, X)); Y = Math.max(2, Math.min(M - 3, Y)); } return [Math.round(X), Math.round(Y)]; };
      const inWin = (x, y) => x > wx0 && x < wx0 + MINI_WIN && y > wy0 && y < wy0 + MINI_WIN;
      mc.fillStyle = '#0b0a08'; mc.fillRect(0, 0, M, M);
      mc.drawImage(this.miniBg, (wx0 + half) * k, (wy0 + half) * k, MINI_WIN * k, MINI_WIN * k, 0, 0, M, M);
      const dot = (x, y, r, col, a = 1, edge = false) => { if (!edge && !inWin(x, y)) return; const [X, Y] = mm(x, y, edge); fillR(mc, X - r, Y - r, r * 2 + 1, r * 2 + 1, col, a); };
      const vw = (w / 2) * U / PX, vh = (h / 2) * U / PX, [ax, ay] = mm(this.camX - vw, this.camY - vh), [bx2, by2] = mm(this.camX + vw, this.camY + vh);
      mc.strokeStyle = 'rgba(232,220,192,0.35)'; mc.strokeRect(ax + 0.5, ay + 0.5, Math.max(1, bx2 - ax), Math.max(1, by2 - ay));
      st.vaults.forEach(v => { if (!v.open) { dot(v.x, v.y, 2, '#0b0a08'); dot(v.x, v.y, 1, v.t > 0 && blink ? '#ff5a3a' : '#7aa0d0'); } });
      if (st.wup) { dot(st.wx, st.wy, 3, '#0b0a08', 1, true); dot(st.wx, st.wy, 2, st.whot && blink ? '#ff3a2a' : '#ff9f2a', 1, true); }
      const np = nearestPad(st, self);
      for (const d of st.pads) if (d === np || inWin(d.x, d.y)) { dot(d.x, d.y, 3, '#0b0a08', 1, true); dot(d.x, d.y, 2, d.call ? (blink ? '#bff8ff' : '#3ddbd9') : d.open ? '#8ce36a' : '#a89f8e', 1, true); }
      for (const n of this.heard || []) if (now - n.t < 900) dot(n.x, n.y, 1, n.seal ? '#ff3a2a' : '#ffb03a', 1 - (now - n.t) / 900);
      const scanR = (GEAR[self.gadget] || {}).scan || 700;
      if (S.does(self.gadget) === 'scanner') for (const p of players) if (p.s === 'in' && p.id !== me && Math.hypot(p.x - self.x, p.y - self.y) <= scanR * S.sensorMult(self.gt)) dot(p.x, p.y, 1, blink ? '#ff3a2a' : '#7a1a10');
      for (const p of players) if (p.s === 'in' && crewmate(p)) { dot(p.x, p.y, 2, '#0b0a08', 1, true); dot(p.x, p.y, 1, CREW_COL, 1, true); }
      for (const m of contractMarks(st, self, true)) { dot(m.x, m.y, 2, '#0b0a08', 1, true); dot(m.x, m.y, 1, markCol(m, blink), 1, true); }
      if (wreckLeft(self)) { dot(wreck.x, wreck.y, 2, '#0b0a08', 1, true); dot(wreck.x, wreck.y, 1, blink ? '#ff3a2a' : '#ff9a5a', 1, true); }
      dot(sp.rx, sp.ry, 2, '#0b0a08'); dot(sp.rx, sp.ry, 1, '#fff');
      if (aimA !== null) { const [X, Y] = mm(sp.rx, sp.ry); fillR(mc, X + Math.round(Math.cos(aimA) * 3), Y + Math.round(Math.sin(aimA) * 3), 1, 1, '#fff', 0.8); }
      mc.globalAlpha = 1;
    }

    // loot card, launch panel & lit-html HUD
    updateLoot(self, st, { x: sp.rx, y: sp.ry });
    const waiting = self.s !== 'in';   // the launch screen: pick a mission and a rig, then LAUNCH
    if ((buildBar.style.display === 'grid') !== waiting) buildBar.style.display = waiting ? 'grid' : 'none';
    if (!waiting && uiOff) setUiOff(false);
    if (waiting && `${watchName()}|${crewSize()}` !== this.watchShown) { this.watchShown = `${watchName()}|${crewSize()}`; renderBuilds(); }   // (the name arrives with the rig's state)
    const branded = self.s === 'spec';   // (a run's results take the top of the screen instead)
    if ((brandEl.style.display === 'flex') !== branded) { brandEl.style.display = branded ? 'flex' : 'none'; brandEl.classList.toggle('vet', !firstRun()); }   // (the controls hint is for a first launch: small screens drop it after)
    this.renderHud(st, self, players, now, blink);
    if ((self.s === 'dead' || self.s === 'out') && !localStorage.rheard) localStorage.rheard = '1';
  }

  renderHud(st, self, players, now, blink) {
    const live = self.s === 'in';
    // a shared contract's total filled (PURIFIER 4, DECK FOUR'S FANS): the side that posts it hears what came of it
    const runs = { pump: st.pumpRuns, fans: st.fansRuns };
    if (sharedSeen && room) for (const id of ['pump', 'fans']) {
      const c = S.contractById(id);
      if (runs[id] > sharedSeen[id] && S.forSide(c, side)) tell(c.name, [c.shared.done]);
    }
    if (room) sharedSeen = runs;
    this.news = (this.news || []).filter(n => now - n.t < 6000);
    if (toast && now > toast.until) toast = null;
    // the feed: with NEWS FEED: NEAR YOU (the default), the city-wide lines and a Warden's phases are left out unless
    // they name you or your crew; everything near you stays (kills, lifts, vaults)
    const mine = new Set([clean(pilotName())]); players.forEach(p => { if (crewmate(p)) mine.add(clean(p.name)); });
    const keepNews = f => pref.feedAll || [...mine].some(n => n && f.includes(n)) || /EVACUAT|CLOSED/.test(f);
    const feed = [...st.feed.toArray().filter(keepNews), ...this.news.map(n => n.text).filter(f => pref.feedAll || !/: (BARRAGE ARMED|LOCKDOWN)$/.test(f))].slice(live ? -4 : -2);
    const cutShow = !linkDown && now - this.cutT < this.cutLen && this.cutLabel ? this.cutLabel : '';
    const dashF = dashCd > 0 ? 1 - dashCd / S.DASH.cd : (self.dashCd ? self.dashCd / 100 : 1);
    const dashBucket = Math.round(dashF * 20), crack = now - this.crackT < 500 && blink;
    const pad = live ? nearestPad(st, self) : null;
    const key = [st.alive, st.people, self.s, self.hp, self.ar, self.ammo, self.rl, self.kills, self.score,
      self.salvage, self.cores, self.relics, self.mats, self.ext, self.weapon, self.armor, self.gadget, self.mods, self.wt, self.at, self.gt,
      dashBucket, crack, blink, feed.join('|'), linkDown, updating, st.evac, st.closed, cutShow, jobDone, stash, archive.length,
      pad ? `${pad.open}${pad.call}${pad.in}${Math.round(Math.hypot(pad.x - self.x, pad.y - self.y) / 100)}` : '', this.pocket, pref.feedAll, toast ? toast.text : ''].join(';');
    if (key === this.hudKey) return;
    this.hudKey = key;

    const feedCol = s => /EXTRACTED/i.test(s) ? '#8ce36a' : /LIFT|PAD/i.test(s) ? '#bff8ff' : /VAULT|WARDEN/i.test(s) ? '#7fe0ff' : /DOWNED/i.test(s) ? '#ff8a6a' : '#d8c8a8';
    const myCargo = live && self.cargo ? self.cargo.split(',').filter(Boolean) : [], cargoN = S.cargoSlots(myCargo);
    const matsN = live ? (self.mats || 0) : 0, usedBag = live ? S.bagUsed(self.salvage, self.relics, matsN) + cargoN : 0, cap = S.bagCap(activeRigMods), isFull = usedBag >= cap;
    const padFar = pad ? Math.round(Math.hypot(pad.x - self.x, pad.y - self.y) / 100) * 100 : 0;
    // the top box says one thing, and only when it matters: the lift's distance is already on its marker at the screen's edge
    const [dirTxt, dirCol] = self.ext > 0 ? ['HOLD THE PAD!', '#8ce36a'] : isFull ? ['BAG FULL: GO TO A LIFT', blink ? '#ff9f1c' : '#ffd27a']
      : self.cp > 0 ? [`${cpLabel(launchedJob, self)} ${self.cp}%`, '#7fe0ff']
      : pad && pad.call && padFar <= 900 ? [`LIFT CALLED ${padFar}M AWAY`, '#bff8ff']
      : firstRun() ? [launchedJob && launchedJob.type && launchedJob.type !== 'haul' && !jobDone ? 'DO THE MISSION, THEN FIND A GREEN PAD' : 'LOOT CRATES, THEN FIND A GREEN PAD', '#d8c8a8'] : ['', ''];
    const myMods = live ? S.cleanMods(self.mods) : [], curW = live ? S.weaponStats(self.weapon, myMods) : null;
    const activeTraits = live ? [...S.traitsOf(self.weapon, myMods), ...S.traitsOf(self.armor), ...S.combosOf(self.weapon, myMods).map(c => ({ tag: c.name }))] : [];   // (a gun's crit rule is on its loot card; the yellow brackets show it in a fight)
    const tierMap = { [self.weapon]: self.wt || 1, [self.armor]: self.at || 1, [self.gadget]: self.gt || 1 }, meFx = S.rigModEffects(activeRigMods);
    const kitRows = live ? [self.weapon, self.armor, self.gadget].filter(v => GEAR[v]) : [];
    const lj = launchedJob, held = lj && lj.goal === 'hold' && lj.n > 1 ? ` (${self.cn || 0}/${lj.n})` : '';
    const bountyRaw = lj ? (jobDone === 'half' ? `${lj.contract ? 'CONTRACT' : 'MISSION'} DONE: EXTRACT` : jobDone ? `${lj.contract ? 'CONTRACT' : 'MISSION'} DONE`
      : lj.contract && lj.goal === 'fetch' && myCargo.includes(lj.cargo) ? `CONTRACT: GET THE ${S.CARGO[lj.cargo].name} OUT` : `${lj.desc}${held}`) : '';

    // how your last run ended (if you got out): a short strip at the very top, so the city (and who's still in it) stays in view
    let banner = nothing;
    const bandTop = 'calc(env(safe-area-inset-top, 0px) + 6px)';
    if (self.s === 'out') {   // (dead: no strip, the YOUR KILLER button below says who did it)
      const notes = payout ? payout.notes : [];
      banner = html`<div class="banner" style="top:${bandTop}">
        <div style="font-size:16px;color:#8ce36a">EXTRACTED!</div>
        <div style="font-size:11px;color:#e8b830">+${payout ? payout.pay : self.salvage} SALVAGE BANKED</div>
        ${notes.slice(0, 2).map(([t, col]) => html`<div style="font-size:10px;color:${col}">${t}</div>`)}
        ${notes.length > 2 ? html`<div style="font-size:10px;color:#a89f8e">+${notes.length - 2} MORE IN THE ARCHIVE</div>` : nothing}
      </div>`;
    }

    render(html`
      ${live ? html`
        ${dirTxt ? html`<div class="plate top-c"><div class="dir" style="color:${dirCol}">${dirTxt}</div></div>` : nothing}
        <div class="plate top-r">KILLS ${self.kills || 0}<span class="rigs"> · ${st.alive} RIGS</span></div>
      ` : nothing}
      ${live ? html`
        <div class="plate top-l">
          <div class="hp-row">
            <div class="bars">
              <div class="bar ${crack ? 'crack' : ''}"><i style="width:${self.hp}%;background:${self.hp < 30 && blink ? '#ff8a8a' : '#d8232e'}"></i></div>
              ${self.ar ? html`<div class="bar ar"><i style="width:${Math.min(100, self.ar)}%"></i></div>` : nothing}
              <div class="bar ds ${dashF >= 1 ? 'ok' : ''}"><i style="width:${Math.round(dashF * 100)}%"></i></div>
            </div>
            <span style="color:${self.hp < 30 && blink ? '#ff8a8a' : '#f0ece0'}">${self.hp}${self.ar ? html` <span style="color:#7ab8ff">+${self.ar}</span>` : nothing}</span>
          </div>
          <div class="kit">
            ${kitRows.map(v => {
              const ti = tierMap[v] || 1, maxMag = v === self.weapon && curW && curW.mag ? Math.max(1, Math.round((S.gearStats(v, ti)?.mag || curW.mag) * meFx.mag)) : 0;
              const empty = maxMag && !self.rl && self.ammo <= Math.ceil(maxMag / 4);
              return html`<div style="color:${ti === 3 ? '#ffd23f' : GEAR[v].color}">${GEAR[v].name}${tierShort(ti)}${maxMag ? html`<span class="ammo" style="color:${self.rl ? (blink ? '#ffd27a' : '#a89f8e') : empty ? '#ff9a5a' : '#e8dcc0'}">${self.rl ? 'RELOAD' : `${self.ammo}/${maxMag}`}</span>` : nothing}</div>`;
            })}
            ${myMods.length ? html`<div class="mods">MOD: ${myMods.map(id => S.MODS[id].name).join(' + ')}</div>` : nothing}
            ${activeTraits.length ? html`<div class="tr">${activeTraits.map(t => t.tag).join('  ')}</div>` : nothing}
          </div>
          <div class="bag-row" style="--per:${cap > 12 ? Math.ceil(cap / 2) : cap}">${Array.from({ length: cap }, (_, i, _a, safeN = self.relics || matsN ? 1 : Math.ceil(S.POCKET / S.STACK)) => {   // the safe pocket: a relic or material, else its salvage slots
            if (i < self.relics) return html`<span class="slot relic ${i === 0 ? 'safe' : ''}"><i></i></span>`;
            if (i < self.relics + matsN) return html`<span class="slot mat ${i === 0 ? 'safe' : ''}"><i></i></span>`;
            if (i >= usedBag - cargoN && i < usedBag) return html`<span class="slot cargo"><i></i></span>`;
            if (i < usedBag) { const f = Math.min(1, (self.salvage - (i - self.relics - matsN) * S.STACK) / S.STACK); return html`<span class="slot ${i < safeN ? 'safe' : ''}"><i style="height:${Math.round(f * 100)}%"></i></span>`; }
            return html`<span class="slot ${i < safeN ? 'safe' : ''}"></span>`;
          })}</div>
          <div class="info">
            <span style="color:${isFull ? (blink ? '#ff9f1c' : '#ffd27a') : '#e8b830'}">${isFull ? `SALVAGE ${self.salvage} · BAG FULL!` : `SALVAGE ${self.salvage}`}</span>
            ${self.cores > 0 ? html`<span style="color:#7fe0ff">CORES ${self.cores}</span>` : nothing}
            ${myCargo.map(v => html`<span style="color:${(S.CARGO[v] || {}).color || '#f0e0b0'}">${(S.CARGO[v] || {}).name || v}</span>`)}
          </div>
          ${bountyRaw ? html`<div class="bounty" style="color:${jobDone ? '#8ce36a' : '#ffd27a'}">${bountyRaw}</div>` : nothing}
        </div>
        ${toast || self.ext > 0 ? html`<div class="mid-stack">${toast ? html`<div class="toast" style="color:${toast.color}"><span>${toast.text}</span>${toast.act ? html`<button @pointerdown=${tap(() => { const a = toast && toast.act; toast = null; if (a) a.fn(); })}>${toast.act.label}</button>` : nothing}</div>` : nothing}
        ${self.ext > 0 ? html`<div class="lift-box"><b>LIFT IN ${Math.ceil(EXTRACT * (1 - self.ext / 100))}</b><span>STAY ON THE PAD</span></div>` : nothing}</div>` : nothing}
      ` : nothing}
      ${feed.length && (self.s !== 'spec' || feedFits(feed.length)) ? html`<div class="plate feed ${live ? '' : 'spec'}" style=${self.s === 'spec' ? `top:${Math.round(brandEl.getBoundingClientRect().bottom) + 8}px` : ''}>${feed.map(f => html`<div style="color:${feedCol(f)}">${f}</div>`)}</div>` : nothing}
      ${banner}
      ${linkDown ? html`<div class="center-msg" style="top:42%"><div style="font-size:22px;color:#f0ece0">SIGNAL LOST</div><div style="font-size:13px;color:${blink ? '#c8bca0' : '#8a8070'}">RECONNECTING</div></div>`
        : cutShow ? html`<div class="center-msg" style="top:62%;font-size:18px;color:#f0ece0">${cutShow}</div>` : nothing}
      ${updating && !linkDown ? html`<div class="upd">${st.closed ? 'THE CITY IS CLOSED: UPDATING...' : st.evac && live ? `EVACUATE: EVERY PAD CLOSES IN ${clockOf(st.evac)}` : st.evac ? `CITY EVACUATING (${clockOf(st.evac)}): UPDATING AFTER` : 'UPDATING...'}</div>` : nothing}
    `, hudEl);
  }
}

// ---------- the sticks: floating nipplejs virtual joysticks (mobile only) ----------
// each half of the lower screen is a zone: a stick appears where the thumb lands and follows it past its edge. A ghost
// ring marks the resting spot (stickAt). There's no dash button: a flick of the move stick dashes, so the right thumb
// never leaves the aim (and the gun never stops) to dash
const STICK_R = 56, STICK_IN = 24, STICK_UP = 40;
const stickAt = (w, h) => {
  const lx = STICK_IN + STICK_R, rx = w - STICK_IN - STICK_R, y = h - STICK_UP - STICK_R;
  return { lx, rx, y, top: h - STICK_UP - 2 * STICK_R - 12 };
};
// the move stick's push to speed: a small dead zone, a creep for a light touch, and full speed from just past half
// way (a thumb resting on a phone stick sits at 50-70% without meaning to walk slow)
const MOVE_CURVE = { dead: 0.08, creep: 0.35, run: 0.55 };
const runCurve = f => f < MOVE_CURVE.dead ? 0 : f >= MOVE_CURVE.run ? 1 : MOVE_CURVE.creep + (1 - MOVE_CURVE.creep) * (f - MOVE_CURVE.dead) / (MOVE_CURVE.run - MOVE_CURVE.dead);
// a flick dashes: a quick tap pushed hard and let go (tapMs, past tapHi), or, held, a snap out, back through the
// middle and out again (hi to under lo to hi, each within ms): the way you snap a stick to dodge. Starting to walk
// (a fresh touch pushed out and held) never dashes
const FLICK = { lo: 0.35, hi: 0.9, ms: 130, tapMs: 200, tapHi: 0.85 };
// the aim follows the thumb at once when it's pushed far, and smooths when it's barely past the dead zone (where a
// small wobble of the thumb is a big swing of the angle)
const AIM_SMOOTH = { slow: 12, fast: 60, full: 0.6 };   // per-second rates at the dead zone and at `full` push

class Sticks {
  constructor() {
    if (!TOUCH) return;
    this.lEl = document.getElementById('stick-l'); this.rEl = document.getElementById('stick-r');
    this.lGhost = this.lEl.querySelector('.ghost'); this.rGhost = this.rEl.querySelector('.ghost');
    this.ring = this.rEl.querySelector('.aim-ring'); this.rlBg = this.ring.querySelector('.bg'); this.rlFg = this.ring.querySelector('.fg');
    this.visible = false; this.rlKey = ''; this.keepT = 0; this.aimRaw = null; this.aimK = 1; this.lastT = 0;
    const mk = (zone, color) => nipplejs.create({ zone, mode: 'dynamic', size: STICK_R * 2, color: { back: `${color}1f`, front: color }, fadeTime: 0, follow: true });
    this.move = mk(this.lEl, '#e8b830');
    // a thumb resting on the aim stick (not pushed yet) aims the way you're walking, and follows as you turn
    const aimAhead = () => { aimA = S.faceOf(mv.dx, mv.dy, aimA ?? facing()); };
    // (a held stick sends nothing, so a snap is timed from the thumb starting to leave the edge: phase hi -> leaving
    // (departT) -> back (through the middle by lowT) -> out again)
    const fl = { t0: 0, phase: '', departT: 0, lowT: 0, peak: 0, peakA: 0 };
    const flickDash = a => {
      const self = meState(); if (!self || self.s !== 'in') return;
      dashQueued = performance.now(); dashAim = { x: Math.cos(a), y: Math.sin(a) };
    };
    this.move.on('start', () => { Object.assign(fl, { t0: performance.now(), phase: '', peak: 0, peakA: 0 }); this.lEl.classList.add('active'); });
    this.move.on('move', ({ data: d }) => {   // nipplejs 1.x hands one {type, target, data} event
      const raw = Math.min(1, d.force || 0), a = Math.atan2(-Math.sin(d.angle.radian), Math.cos(d.angle.radian)), f = runCurve(raw), t = performance.now();
      mv.dx = Math.cos(a) * f; mv.dy = Math.sin(a) * f;
      if (raw >= FLICK.hi) {
        if (fl.phase === 'back' && t - fl.lowT <= FLICK.ms) { fl.phase = ''; flickDash(a); }   // out, through the middle, out again
        else fl.phase = 'hi';
      } else {
        if (fl.phase === 'hi') { fl.phase = 'leaving'; fl.departT = t; }
        if (raw < FLICK.lo && fl.phase === 'leaving') {
          if (t - fl.departT <= FLICK.ms) { fl.phase = 'back'; fl.lowT = t; } else fl.phase = '';
        }
      }
      if (raw >= fl.peak) { fl.peak = raw; fl.peakA = a; }
      if (this.resting) aimAhead();
    });
    this.move.on('end', () => {
      if (performance.now() - fl.t0 < FLICK.tapMs && fl.peak >= FLICK.tapHi) flickDash(fl.peakA);
      mv.dx = mv.dy = 0; this.lEl.classList.remove('active');
    });
    this.aim = mk(this.rEl, '#ff5a3a');
    this.aim.on('start', () => { aiming = true; this.resting = true; this.keepT = 0; aimAhead(); this.aimRaw = null; this.rEl.classList.add('active'); });
    this.aim.on('move', ({ data: d }) => {
      this.ringAt(d.instance && d.instance.position);
      if (d.distance >= STICK_R * DEAD) {
        const a = Math.atan2(-Math.sin(d.angle.radian), Math.cos(d.angle.radian));
        this.aimK = Math.max(0, Math.min(1, (d.distance / STICK_R - DEAD) / (AIM_SMOOTH.full - DEAD)));
        if (this.resting || aimA === null) aimA = a;   // (the first push past the dead zone goes straight there)
        aiming = true; this.resting = false; this.aimRaw = a;
      }
    });
    this.aim.on('end', () => {
      if (aiming) facing();
      aiming = false; this.resting = false; this.aimRaw = null; this.rEl.classList.remove('active'); this.ringAt(null);
      // locked on something: the aim holds a moment (as the facing does), so lifting the thumb doesn't stop the gun
      if (aimA !== null && battle && battle.lock) this.keepT = performance.now() + S.AIM_HOLD * 1000; else aimA = null;
    });
    this.place();
  }
  // the reload ring sits around the aim stick: where it's up, or the ghost's spot
  ringAt(pos) {
    if (!this.ring) return;
    const z = this.rEl.getBoundingClientRect(), at = this.at || stickAt(screenW(), screenH());
    const x = pos ? pos.x - z.left : at.rx - z.left, y = pos ? pos.y - z.top : at.y - z.top;
    this.ring.style.left = `${Math.round(x - 68)}px`; this.ring.style.top = `${Math.round(y - 68)}px`;
  }
  place() {
    if (!this.lEl) return;
    const at = stickAt(screenW(), screenH()); this.at = at;
    const lz = this.lEl.getBoundingClientRect(), rz = this.rEl.getBoundingClientRect();
    this.lGhost.style.left = `${Math.round(at.lx - lz.left - STICK_R)}px`; this.lGhost.style.top = `${Math.round(at.y - lz.top - STICK_R)}px`;
    this.rGhost.style.left = `${Math.round(at.rx - rz.left - STICK_R)}px`; this.rGhost.style.top = `${Math.round(at.y - rz.top - STICK_R)}px`;
    if (!this.rEl.classList.contains('active')) this.ringAt(null);
  }
  update() {
    if (!this.lEl) return;
    const self = meState(), on = !!(self && self.s === 'in');
    if (this.visible !== on) {
      this.visible = on; sticksEl.style.display = on ? 'block' : 'none';
      if (on) this.place();
      else { mv.dx = mv.dy = 0; aimA = null; aiming = false; this.resting = false; autoFire = false; dashQueued = 0; dashAim = null; this.keepT = 0; this.aimRaw = null; this.rlKey = ''; this.lEl.classList.remove('active'); this.rEl.classList.remove('active'); }
    }
    if (!on) return;
    const t = performance.now(), dt = Math.min(0.05, Math.max(0, (t - (this.lastT || t)) / 1000)); this.lastT = t;
    if (this.keepT && (aiming || t > this.keepT || !battle || !battle.lock)) { if (!aiming) aimA = null; this.keepT = 0; }
    if (aiming && !this.resting && this.aimRaw !== null && aimA !== null) {
      const k = this.aimK, diff = Math.atan2(Math.sin(this.aimRaw - aimA), Math.cos(this.aimRaw - aimA));
      aimA = k >= 0.95 ? this.aimRaw : aimA + diff * (1 - Math.exp(-dt * (AIM_SMOOTH.slow + (AIM_SMOOTH.fast - AIM_SMOOTH.slow) * k)));
    }
    const rl = self.rl || 0, W = GEAR[self.weapon], low = !rl && W && W.mag && self.ammo <= Math.max(1, Math.ceil(W.mag / 4));
    const key = rl ? `r${rl}` : low ? 'low' : '';
    if (key === this.rlKey) return;
    this.rlKey = key;
    const RC = 2 * Math.PI * 62;
    if (rl > 0) {
      this.rlBg.setAttribute('stroke', 'rgba(11,10,8,0.55)');
      this.rlFg.setAttribute('stroke', '#ffd27a');
      this.rlFg.setAttribute('stroke-dasharray', `${(RC * rl / 100).toFixed(1)} ${RC.toFixed(1)}`);
    } else if (low) {
      this.rlBg.setAttribute('stroke', 'none');
      this.rlFg.setAttribute('stroke', 'rgba(255,138,58,0.65)');
      this.rlFg.setAttribute('stroke-dasharray', 'none');
    } else {
      this.rlBg.setAttribute('stroke', 'none'); this.rlFg.setAttribute('stroke', 'none');
    }
  }
}

// ---------- the archive: what you got out, what it pays, what it unlocks ----------
let payout = null;   // what your last extraction paid, for the EXTRACTED screen
// you got out with salvage, relics, named materials, and Seal Cores: into the stash, archive, and buyer standing.
// Buyer standing raises payouts; named materials pay a bonus (and standing) to the buyer who wants them
function bank(salvage, got, gotMats = [], flew = side, pocket = false, gotCores = 0) {   // pocket: kept by the safe pocket going down (no daily double, no streak)
  const notes = [], had = rewards(), before = archive.length, rk = S.standingRank(standing[flew]), buyer = S.BUYERS[flew] || S.BUYERS.human;
  let pay = Math.round(salvage * rk.pay);
  if (had.has('pockets')) pay = Math.round(pay * S.PERKS.pockets.pay);
  if (!pocket && bonusDay !== today() && pay) { bonusDay = today(); pay *= 2; notes.push(['FIRST OUT TODAY: SALVAGE X2', '#ffd27a']); }
  if (gotCores > 0) { cores += gotCores; notes.push([`+${gotCores} SEAL CORE${gotCores > 1 ? 'S' : ''}`, '#7fe0ff']); }
  let repGain = pocket ? 0 : S.STANDING_REP.extract;
  for (const mId of gotMats || []) {
    const m = S.MATERIALS[mId]; if (!m) continue;
    const val = Math.round(S.matPay(mId, flew) * rk.pay * (had.has('pockets') ? S.PERKS.pockets.pay : 1));
    pay += val;
    const bonus = m.buyer === flew ? ` (${buyer.name} BONUS)` : '';
    notes.push([`${m.name}: +${val}${bonus}`, m.color]);
    repGain += S.matRep(mId, flew);
  }
  for (const r of got) {
    const theirs = ownerOf(r) === flew, opens = theirs && !read.has(r); if (theirs) read.add(r);
    if (archive.includes(r)) { pay += S.DUPE_PAY; notes.push([opens ? `${r}: STORY OPENED, +${S.DUPE_PAY}` : `${r}: HAVE IT, +${S.DUPE_PAY}`, '#bfe8ff']); }
    else {
      archive.push(r); notes.push([theirs ? `NEW IN ARCHIVE: ${r}` : `NEW IN ARCHIVE: ${r} (A ${ownerOf(r) === 'visitor' ? 'VISITOR' : 'HUMAN'} THING)`, '#bfe8ff']);
      const set = S.ARCHIVE.find(a => a.relics.includes(r));
      if (set.relics.every(x => archive.includes(x))) { const dn = L.docsForSet(set.name).length; notes.push([`SET ${set.name} DONE: ${rewardName(set.reward)} + ${dn} FILES UNLOCKED`, '#8ce36a']); }
    }
    if (r === S.wantedOn(today())) { pay += S.DUPE_PAY * S.WANTED_PAY; notes.push([`WANTED TODAY! +${S.DUPE_PAY * S.WANTED_PAY}`, '#ffd27a']); }
  }
  if (L.DOCUMENTS.some(d => d.minRelics && before < d.minRelics && archive.length >= d.minRelics)) notes.push(['MAST FILE OPENED IN ARCHIVE', '#ffd27a']);
  if (L.actOf(before) !== L.actOf(archive.length)) { const a = L.actOf(archive.length); notes.push([`ACT ${a.n} BEGINS: ${a.name}. ${a.ask.toUpperCase()}`, '#ffd27a']); }
  if (repGain > 0) {
    const rep = addStanding(flew, repGain);
    if (rep && rep.rankedUp) notes.push([`STANDING UP: ${buyer.name} R${rep.rank.level} ${rep.rank.name}`, '#ffbf3f']);
  }
  if (!pocket && lastDay !== today()) { streak = lastDay === yesterday() ? streak + 1 : 1; lastDay = today(); if (streak > 1) notes.push([`${streak}-DAY STREAK`, '#e8b830']); }
  stash += pay; saveStash(); pickBuild(build);
  if (room && got.length) room.send('have', { relics: archive });
  return { pay, cores: gotCores, notes };
}
const rewardName = id => { const b = S.BUILDS[id]; return b ? (b.twin ? `${b.name} / ${S.BUILDS[b.twin].name}` : b.name) : S.PERKS[id].name; };   // a build unlocks with its twin
const archiveEl = document.getElementById('archive');
// a relic you have: its name, and under it its story (tap to read), if you've got it out for the side it belongs to
const relicNote = r => {
  const v = ownerOf(r) === 'visitor', who = v ? 'VISITOR' : 'HUMAN';
  return html`<details><summary><span>${r}</span><span class="side-tag${v ? ' v' : ''}">${who}</span></summary>${read.has(r)
    ? html`<p class="rd"><b>${who}:</b> ${L.RELIC_NOTES[r].story}</p>`
    : html`<p class="rd no"><b>${who}:</b> ? ? ? Only the ${v ? 'Visitors' : 'humans'} know what this is. Get one out for them to hear its story.</p>`}</details>`;
};
// a long lore document unlocked by completing its relic set of four (or reaching its relic milestone)
const docNote = d => {
  const tag = d.side === 'visitor' ? 'VISITOR' : d.side === 'seal' ? 'SEAL' : 'HUMAN';
  return html`<details class="doc">
    <summary><span><em class="tag ${d.side}">${tag}</em>${d.title}</span></summary>
    ${d.note ? html`<p class="dnote">${d.note}</p>` : nothing}
    ${d.body.map(p => html`<p class="dbody">${p}</p>`)}
  </details>`;
};
// where the archive stands in the long arc (LORE.md: The acts): the act, and the question it asks
const actCard = () => {
  const a = L.actOf(archive.length), next = L.ACTS[L.ACTS.indexOf(a) + 1];
  return html`<div class="act-card"><b>ACT ${a.n} · ${a.name}</b><q>${a.ask}</q>
    ${next ? html`<span>${next.from - archive.length} MORE RELIC${next.from - archive.length === 1 ? '' : 'S'} TO ACT ${next.n}</span>` : nothing}</div>`;
};
// what the city kept that your camera has logged (LORE.md: What the city kept), in the line you logged it in
const cityCard = () => {
  const got = L.REMNANTS.filter(r => cityLog[r.id]);
  return html`<div class="set">
    <div class="set-head"><b>THE CITY</b><span class="cnt">${got.length}/${L.REMNANTS.length}</span></div>
    <i class="rew">THINGS LEFT IN CARROW. WALK A RIG UP TO ONE TO LOG IT. EACH SIDE SEES IT DIFFERENTLY</i>
    ${got.length ? got.map(r => { const sides = ['human', 'visitor'].filter(sd => cityHas(r.id, sd));
      return html`<details><summary><span>${r.name}</span><span class="tags">${sides.map(sd => html`<span class="side-tag${sd === 'visitor' ? ' v' : ''}">${sd === 'visitor' ? 'VISITOR' : 'HUMAN'}</span>`)}</span></summary>
        ${sides.map(sd => html`<p class="rd"><b>${sd === 'visitor' ? 'VISITOR' : 'HUMAN'}:</b> ${r[sd]}</p>`)}</details>`; })
      : html`<span class="doc-lock">NOTHING LOGGED YET. LOOK FOR A GLINT IN THE STREETS</span>`}
  </div>`;
};
// every card the contracts told, to read again: newest first
const wireCard = () => html`<div class="set">
  <div class="set-head"><b>ON THE WIRE</b><span class="cnt">${journal.length}</span></div>
  <i class="rew">WHAT CAME OF THE WORK, AS IT WAS SAID</i>
  ${journal.length ? [...journal].reverse().map(x => html`<details><summary><span>${x.title}</span>${x.act ? html`<span class="side-tag">ACT ${x.act}</span>` : nothing}</summary>${x.lines.map(l => html`<p class="rd">${l}</p>`)}</details>`)
    : html`<span class="doc-lock">FINISH A CONTRACT AND GET OUT. WHAT ITS PEOPLE SAY IS KEPT HERE</span>`}
</div>`;
function openArchive() {
  const scroll = archiveEl.scrollTop;
  const want = S.wantedOn(today());
  const pct = Math.round(100 * archive.length / S.RELICS.length);
  const mastDocs = L.DOCUMENTS.filter(d => d.minRelics);
  const openDocs = S.setsDone(archive).reduce((sum, s) => sum + L.docsForSet(s.name).length, 0) + mastDocs.filter(d => archive.length >= d.minRelics).length;
  render(html`<div class="arch-inner">
    <div class="arch-head">
      <div class="arch-title">
        <h2>ARCHIVE <small>${archive.length}/${S.RELICS.length} RELICS · ${openDocs}/${L.DOCUMENTS.length} FILES</small></h2>
        <div class="arch-prog"><i style="width:${pct}%"></i></div>
      </div>
      <button class="x" aria-label="Close" @pointerdown=${tap(() => { archiveEl.style.display = 'none'; })}>✕ DONE</button>
    </div>
    <div class="arch-top">
      <div class="arch-card">
        <div class="want-bar">DAILY BONUS RELIC: ${want} (+${S.DUPE_PAY * S.WANTED_PAY})</div>
        <p>Crack blue vaults in the city and extract relics to unlock new rigs, perks, and sealed files forever. Duplicates pay ${S.DUPE_PAY} salvage.</p>
        <div class="stats-row">
          <span class="stat-pill gold">SALVAGE: ${stash}</span>
          ${streakNow() ? html`<span class="stat-pill gold">${streakNow()}-DAY STREAK</span>` : nothing}
          ${bonusDay !== today() ? html`<span class="stat-pill green">FIRST EXTRACT TODAY: 2× SALVAGE</span>` : nothing}
        </div>
      </div>
    </div>
    ${actCard()}
    <div class="sec-hd">RELIC SETS <span>Collect 4 in a set to unlock its rig or perk</span></div>
    <div class="arch-grid">
      ${S.ARCHIVE.map(a => {
        const n = a.relics.filter(r => archive.includes(r)).length, done = n === 4, docs = L.docsForSet(a.name);
        return html`<div class="set ${done ? 'done' : ''}">
          <div class="set-head"><b>${a.name}</b><span class="cnt">${n}/4</span></div>
          <div class="pips">${[0, 1, 2, 3].map(i => html`<i class=${i < n ? 'on' : ''}></i>`)}</div>
          <i class="rew">${done ? '✓ UNLOCKED' : 'UNLOCKS'}: ${rewardName(a.reward)}${S.PERKS[a.reward] ? ` (${S.PERKS[a.reward].desc})` : ''}</i>
          <div class="relics-wrap">${a.relics.map(r => (archive.includes(r) ? relicNote(r) : html`<span class="no">? ? ?</span>`))}</div>
          ${done ? html`<div class="docs">${docs.map(docNote)}</div>` : html`<span class="doc-lock">SEALED FILES (${docs.length}): COMPLETE ${a.name} TO OPEN</span>`}
        </div>`;
      })}
      <div class="set">
        <div class="set-head"><b>BUYER STANDING</b></div>
        <i class="rew">HIGHER RANKS RAISE PAY &amp; CUT RIG COSTS</i>
        ${['human', 'visitor'].map(sd => {
          const b = S.BUYERS[sd], r = S.standingRank(standing[sd]);
          const perks = [r.pay > 1 && `+${Math.round((r.pay - 1) * 100)}% PAY`, r.discount > 0 && `-${Math.round(r.discount * 100)}% BUILDS`].filter(Boolean).join(', ') || 'BASE TERMS';
          const prog = r.next ? `${r.pts}/${r.next} TO ${r.nextName}` : 'MAX RANK';
          return html`<div style="font-size:11px;color:#bfe8ff">${b.name} (${b.org}): R${r.level} ${r.name} · ${perks} · ${prog}</div>`;
        })}
      </div>
      ${mastDocs.length ? html`<div class="set">
        <div class="set-head"><b>NORTH MAST FILES</b></div>
        <i class="rew">UNLOCKED BY TOTAL RELICS COLLECTED</i>
        ${mastDocs.map(d => (archive.length >= d.minRelics ? docNote(d) : html`<span class="doc-lock">SEALED FILE: REACH ${d.minRelics} RELICS TO OPEN</span>`))}
      </div>` : nothing}
      ${cityCard()}
      ${wireCard()}
      <div class="set" style="grid-column:1/-1">
        <div class="set-head"><b>GUNS &amp; ATTACHMENTS</b></div>
        <i class="rew">TAP ANY GUN OR MOD FOR DETAILS</i>
        ${Object.entries(GEAR).filter(([, g]) => g.slot === 'weapon').map(([k, g]) => {
          const ts = S.traitsOf(k).map(t => t.tag).join(', ');
          return html`<details><summary style="color:${g.color}"><span>${g.name} (${g.make === 'visitor' ? 'VISITOR' : 'HUMAN'}${ts ? ` · ${ts}` : ''})</span></summary><p class="rd">${L.GUN_NOTES[k] || g.desc}</p></details>`;
        })}
        ${S.MOD_IDS.map(id => {
          const m = S.MODS[id];
          return html`<details><summary style="color:${m.color}"><span>MOD: ${m.name} (${m.cost}S)</span></summary><p class="rd"><b>${m.desc}.</b> ${L.MOD_NOTES[id] || ''}</p></details>`;
        })}
      </div>
    </div>
  </div>`, archiveEl);
  archiveEl.style.display = 'block';
  archiveEl.scrollTop = scroll;
}

// ---------- the Workshop (ARC Raiders Stash/Crafting + Destiny 2 Mod Energy & Masterworking) ----------
const workshopEl = document.getElementById('workshop');
let wsTab = 'ready';
const gearBrief = (id, tier) => {
  const g = S.gearStats(id, tier); if (!g) return '';
  if (g.slot === 'weapon') return `DMG ${g.dmg}${g.pellets ? `x${g.pellets}` : ''} · MAG ${g.mag} · RNG ${g.range} · ${g.desc}${tier === 3 ? ' · +15 HP/KILL' : ''}`;
  if (g.slot === 'armor') {
    const extra = g.desc.replace(/^\+\d+\s+ARMOR(?:[,\s]+(?:BUT\s+)?)?/i, '').trim();
    const parts = [`+${g.ar} ARMOR`];
    if (g.move) parts.push(`${g.move > 0 ? '+' : ''}${Math.round(g.move * 100)}% SPD`);
    if (extra && !/^(?:SLOWER|MUCH FASTER|FASTEST)$/i.test(extra)) parts.push(extra);
    if (tier === 3) parts.push('-20% FLINCH');
    return parts.join(' · ');
  }
  return `${g.desc}${tier > 1 ? ` (${S.GEAR_TIERS[tier].name} BOOST)` : ''}`;
};
// what the next tier changes, as "DMG 4.9→5.49 · MAG 30→35" (shown before you spend on an upgrade)
const tierDelta = (id, tier) => {
  const a = S.gearStats(id, tier), b = S.gearStats(id, tier + 1); if (!a || !b) return '';
  const out = [], d = (lbl, x, y, fmt = v => v) => { if (x !== y && x != null && y != null) out.push(`${lbl} ${fmt(x)}→${fmt(y)}`); };
  if (a.slot === 'weapon') {
    d('DMG', a.dmg, b.dmg); d('MAG', a.mag, b.mag); d('RNG', a.range, b.range); d('RELOAD', a.reload, b.reload, v => `${v}s`);
    if (b.spread !== a.spread) out.push('TIGHTER AIM');
    if (b.mwHeal && !a.mwHeal) out.push('+15 HP/KILL');
  } else if (a.slot === 'armor') {
    d('ARMOR', a.ar, b.ar);
    if ((b.move || 0) !== (a.move || 0)) out.push(`+${Math.round(((b.move || 0) - (a.move || 0)) * 100)}% SPD`);
    if (b.regrow && b.regrow !== a.regrow) out.push('FASTER REGROW');
    if ((b.flinchResist || 0) > (a.flinchResist || 0)) out.push('-20% FLINCH');
  } else out.push(`STRONGER ${a.desc.split(/[,(]/)[0].trim()}`);
  return out.join(' · ');
};
// what you're short of for a cost, as "NEED 150S + 2C" ('' when you can afford it)
const shortOf = c => {
  const s = Math.max(0, (c.salvage || 0) - stash), k = Math.max(0, (c.cores || 0) - cores);
  return [s && `${s}S`, k && `${k}C`].filter(Boolean).join(' + ');
};
let wsSlot = 'all', wsArmed = '', wsArmT = 0, wsNote = null, wsAllUps = false;   // slot filter, the item a dismantle is armed on, and the last craft
function openWorkshop(tab = wsTab) {
  const prevTab = wsTab, prevScroll = workshopEl.style.display === 'block' && tab === prevTab ? workshopEl.scrollTop : 0;
  if (tab !== wsTab || workshopEl.style.display !== 'block') { wsArmed = ''; wsNote = null; wsAllUps = false; }
  wsTab = tab; cleanLoadout();
  if (wsArmed && !lockerByUid(wsArmed)) wsArmed = '';
  const capE = S.energyOf(bench), usedE = activeRigMods.reduce((s, m) => s + (S.RIG_MODS[m] ? S.RIG_MODS[m].cost : 0), 0);
  const nextBench = S.ENERGY_LEVELS[bench + 1], nextPlate = S.PLATING[plate];
  const commit = () => { saveStash(); syncRigToRoom(); pickBuild(build); openWorkshop(wsTab); };
  const actMode = on => () => {
    if (on && !hasStashLoadout()) { openWorkshop('stash'); return; }
    setUseStash(on); openWorkshop(wsTab);
  };
  const actUnequip = sl => () => { loadout[sl] = ''; if (!SLOTS.some(s => loadout[s])) useStash = false; commit(); };
  const actEquip = uid => () => {
    const it = lockerByUid(uid); if (!it) return;
    const sl = GEAR[it.id].slot;
    if (loadout[sl] === it.uid) { loadout[sl] = ''; if (!SLOTS.some(s => loadout[s])) useStash = false; }
    else { loadout[sl] = it.uid; useStash = true; }
    commit();
  };
  const actUp = uid => () => {
    const it = lockerByUid(uid), up = it && S.upgradeCost(it.tier);
    if (up && buyUpgrade({ kind: 'upgrade', uid, id: it.id, tier: it.tier + 1, ...up })) commit();
  };
  const actBuy = u => () => { if (buyUpgrade(u)) commit(); };
  // spares: a second copy of a piece (the best copy of each stays, and anything in your loadout), scrapped in one go
  const spares = (() => {
    const keep = new Set(SLOTS.map(sl => loadout[sl]).filter(Boolean)), best = {};   // the highest Mk of each (your loadout's copy on a tie)
    for (const it of locker) { const b = best[it.id]; if (!b || it.tier > b.tier || (it.tier === b.tier && keep.has(it.uid))) best[it.id] = it; }
    return locker.filter(it => !keep.has(it.uid) && best[it.id] !== it);
  })();
  const sparesPay = spares.reduce((a, it) => { const r = S.dismantleOf(it.id, it.tier); return { salvage: a.salvage + r.salvage, cores: a.cores + r.cores }; }, { salvage: 0, cores: 0 });
  const actScrapSpares = () => {
    if (!spares.length) return;
    if (wsArmed !== '*spares') {
      wsArmed = '*spares'; clearTimeout(wsArmT);
      wsArmT = setTimeout(() => { if (wsArmed === '*spares') { wsArmed = ''; if (workshopEl.style.display === 'block') openWorkshop(wsTab); } }, 3000);
      openWorkshop(wsTab); return;
    }
    wsArmed = ''; clearTimeout(wsArmT);
    const gone = new Set(spares.map(it => it.uid));
    locker = locker.filter(it => !gone.has(it.uid)); stash += sparesPay.salvage; cores += sparesPay.cores;
    sfx('pickup', 0.7); commit();
  };
  const sparesCard = () => html`<div class="card warn"><b>SCRAP SPARES (${spares.length})</b><i>Second copies of gear you already have. The best copy of each, and your loadout, stay.</i>
    <div class="row"><button class="danger${wsArmed === '*spares' ? ' armed' : ''}" @click=${actScrapSpares}>${wsArmed === '*spares' ? `TAP AGAIN TO SCRAP ${spares.length}` : `SCRAP ALL: +${costTxt(sparesPay)}`}</button></div></div>`;
  const actDismantle = uid => () => {
    const idx = locker.findIndex(x => x.uid === uid); if (idx < 0) return;
    // two taps: the first arms it (for 3 s), the second scraps it, so a stray tap never loses gear
    if (wsArmed !== uid) {
      wsArmed = uid; clearTimeout(wsArmT);
      wsArmT = setTimeout(() => { if (wsArmed === uid) { wsArmed = ''; if (workshopEl.style.display === 'block') openWorkshop(wsTab); } }, 3000);
      openWorkshop(wsTab); return;
    }
    wsArmed = ''; clearTimeout(wsArmT);
    const it = locker[idx], rec = S.dismantleOf(it.id, it.tier);
    locker.splice(idx, 1); stash += rec.salvage; cores += rec.cores;
    for (const sl of SLOTS) if (loadout[sl] === it.uid) loadout[sl] = '';
    if (!SLOTS.some(sl => loadout[sl])) useStash = false;
    sfx('pickup', 0.7); commit();
  };
  const actCraft = id => () => {
    const cost = S.craftCost(id);
    if (!cost || !hasBlueprint(id) || locker.length >= S.STASH_MAX || stash < cost.salvage || cores < cost.cores) return;
    stash -= cost.salvage; cores -= cost.cores;
    const uid = mkUid();
    locker.push({ uid, id, tier: 1 }); wsNote = { uid, id }; sfx('pickup'); commit();
  };
  const actEquipNew = uid => () => {
    const it = lockerByUid(uid); if (!it) return;
    loadout[GEAR[it.id].slot] = uid; useStash = true; wsNote = null; commit();
  };
  const pickSlot = sl => () => { wsSlot = sl; openWorkshop('stash'); };
  // ALL / WEAPON / ARMOR / GADGET filter, shared by the Stash and Craft tabs; count(sl) is the number shown on each chip
  const slotChips = count => html`<div class="chips">${['all', ...SLOTS].map(sl => html`<button class="${wsSlot === sl ? 'on' : ''}"
    @click=${() => { wsSlot = sl; wsArmed = ''; openWorkshop(wsTab); }}>${sl.toUpperCase()} <span>${count(sl)}</span></button>`)}</div>`;
  const actMod = id => () => {
    if (!ownedRigMods.has(id)) return;
    if (activeRigMods.includes(id)) activeRigMods = activeRigMods.filter(m => m !== id);
    else activeRigMods = S.validRigMods([...activeRigMods, id], bench);
    commit();
  };
  const actBuyMod = id => () => { const m = S.RIG_MODS[id]; if (m && m.unlock && buyUpgrade({ kind: 'rigmod', id, ...m.unlock })) commit(); };
  const actBench = () => { const nb = S.ENERGY_LEVELS[bench + 1]; if (nb && buyUpgrade({ kind: 'energy', cap: nb.cap, salvage: nb.salvage, cores: nb.cores })) commit(); };
  const actPlate = () => { const np = S.PLATING[plate]; if (np && buyUpgrade({ kind: 'plating', salvage: np.cost, cores: 0 })) commit(); };

  let body;
  if (wsTab === 'ready') {
    const ups = S.upgradeOptions(upOpts()), canAll = ups.filter(canPay), can = wsAllUps ? canAll : canAll.slice(0, 3), later = ups.filter(u => !canPay(u)).slice(0, 3);
    const crafts = readyCrafts();
    body = html`
      <p>What you can do right now. Everything else is in the other tabs.</p>
      ${!can.length && !crafts.length ? html`<div class="card"><b>NOTHING READY YET</b><i>Get out with more salvage and Seal Cores (from Seal sentries, vaults and harder missions).</i></div>` : nothing}
      ${can.length ? html`<div class="sec">UPGRADES YOU CAN BUY</div>${can.map(u => html`<div class="card">
        <b>${upName(u)}</b><i>${u.kind === 'upgrade' ? tierDelta(u.id, u.tier - 1) : upWhy(u)}</i>
        <div class="row"><button @click=${actBuy(u)}>BUY: ${costTxt(u)}</button></div></div>`)}
        ${canAll.length > can.length ? html`<button class="alt more" @click=${() => { wsAllUps = true; openWorkshop('ready'); }}>SHOW ALL ${canAll.length} YOU CAN BUY</button>` : nothing}` : nothing}
      ${crafts.length ? html`<div class="sec">READY TO CRAFT</div>${crafts.slice(0, 4).map(id => html`<div class="card">
        <b style="color:${GEAR[id].color}">${GEAR[id].name}<span class="tag" style="color:#a89f8e">${GEAR[id].slot.toUpperCase()}</span></b><i>${gearBrief(id, 1)}</i>
        <div class="row"><button @click=${actCraft(id)}>CRAFT: ${costTxt(S.craftCost(id))}</button>${wsNote && wsNote.id === id ? html`<button class="ok" @click=${actEquipNew(wsNote.uid)}>BRING IT NEXT RUN</button>` : nothing}</div></div>`)}
        ${crafts.length > 4 ? html`<button class="alt" @click=${() => openWorkshop('craft')}>${crafts.length - 4} MORE IN CRAFT ›</button>` : nothing}` : nothing}
      ${spares.length && locker.length >= S.STASH_MAX - 4 ? sparesCard() : nothing}
      ${later.length ? html`<div class="sec">SAVING FOR</div>${later.map(u => html`<div class="card locked"><b>${upName(u)}</b><i>${costTxt(u)} · ${shortTxt(u)} MORE TO GO</i></div>`)}` : nothing}
    `;
  } else if (wsTab === 'loadout') {
    const hasStash = hasStashLoadout(), stashOn = useStash && hasStash;
    body = html`
      <div class="sec">LAUNCH LOADOUT</div>
      <div class="card${stashOn ? ' on' : ''}">
        <b>${stashOn ? 'BRINGING YOUR GEAR' : "USING YOUR RIG'S OWN KIT"}</b>
        <i>${stashOn ? "Your Locker gear comes with you: lost if you go down, back in the Locker when you get out. Your rig's perk still applies." : "Your rig launches with its own kit. Pick gear from your Locker to bring something better (and risk it)."}</i>
        <div class="row">
          <button class="${!stashOn ? 'ok' : 'alt'}" @click=${actMode(false)}>RIG'S OWN KIT</button>
          <button class="${stashOn ? 'ok' : 'alt'}" ?disabled=${!hasStash && !locker.length} @click=${actMode(true)}>${hasStash ? 'BRING MY GEAR' : locker.length ? 'PICK GEAR TO BRING' : 'BRING MY GEAR'}</button>
        </div>
        ${SLOTS.map(sl => {
          const it = lockerByUid(loadout[sl]), g = it && GEAR[it.id];
          return html`<div class="row" style="justify-content:space-between;border-top:1px solid #2a2018;padding-top:4px">
            <span><b style="display:inline;color:#a89f8e">${sl.toUpperCase()}:</b> ${g ? html`<span style="color:${it.tier === 3 ? '#ffd23f' : g.color}">${g.name}${tierShort(it.tier)}</span>` : html`<span style="color:#6a6052">RIG'S OWN</span>`}</span>
            ${it ? html`<button class="alt" @click=${actUnequip(sl)}>REMOVE</button>` : (() => { const n = locker.filter(x => GEAR[x.id].slot === sl).length;
              return n ? html`<button class="alt" @click=${pickSlot(sl)}>PICK (${n})</button>`
                : html`<button class="alt" @click=${() => { wsSlot = sl; openWorkshop('craft'); }}>CRAFT ONE</button>`; })()}
          </div>`;
        })}
        <div class="row" style="justify-content:space-between;border-top:1px solid #2a2018;padding-top:6px;margin-top:4px">
          <span><b style="display:inline;color:#7ff0c8">GUN MODS:</b> ${modPick.length ? modPick.map(id => S.MODS[id]?.name).filter(Boolean).join(' + ') : html`<span style="color:#6a6052">NONE FITTED</span>`}</span>
          <button class="alt" @click=${() => openModBench(0)}>BEA'S BENCH</button>
        </div>
      </div>
      <div class="sec">RIG COMBAT MODS (${activeRigMods.length}/${S.MAX_RIG_MODS} SLOTS · ${usedE}/${capE} ENERGY)</div>
      <div class="ebar">${Array.from({ length: capE }, (_, i) => html`<span class="${i < usedE ? 'on' : ''}"></span>`)}</div>
      ${S.RIG_MOD_IDS.map(id => {
        const m = S.RIG_MODS[id], owned = ownedRigMods.has(id), on = activeRigMods.includes(id);
        const fits = on || (activeRigMods.length < S.MAX_RIG_MODS && usedE + m.cost <= capE);
        const canBuy = m.unlock && stash >= m.unlock.salvage && cores >= m.unlock.cores;
        return html`<div class="card${on ? ' on' : ''}">
          <b>${m.name}<span class="tag" style="color:#7fe0ff">${m.cost}E</span></b>
          <i>${m.desc}</i>
          <div class="row">${owned
            ? html`<button class="${on ? 'ok' : 'alt'}" ?disabled=${!fits} @click=${actMod(id)}>${on ? 'SOCKETED (TAP TO REMOVE)' : fits ? 'SOCKET MOD' : 'NEED ENERGY / SLOT'}</button>`
            : html`<button ?disabled=${!canBuy} @click=${actBuyMod(id)}>UNLOCK: ${m.unlock.salvage}S + ${m.unlock.cores}C</button>`}
          </div>
        </div>`;
      })}
      <div class="sec">PERMANENT RIG UPGRADES</div>
      <div class="card"><b>RIG ENERGY CORE (${capE} ENERGY)</b><i>PERMANENT MOD CAPACITY (NEVER LOST ON DEATH)</i>
        <div class="row">${nextBench ? html`<button ?disabled=${stash < nextBench.salvage || cores < nextBench.cores} @click=${actBench}>UPGRADE TO ${nextBench.cap}E: ${nextBench.salvage}S + ${nextBench.cores}C</button>` : html`<span style="color:#8ce36a">MAX ENERGY (10E)</span>`}</div>
      </div>
      <div class="card"><b>CHASSIS PLATING (${plate}/${S.PLATING.length})</b><i>PERMANENT STARTING ARMOR: +${S.platingAr(plate)}</i>
        <div class="row">${nextPlate ? html`<button ?disabled=${stash < nextPlate.cost} @click=${actPlate}>+${nextPlate.ar - S.platingAr(plate)} ARMOR: ${nextPlate.cost}S</button>` : html`<span style="color:#8ce36a">MAX PLATING (+30)</span>`}</div>
      </div>
    `;
  } else if (wsTab === 'stash') {
    const sorted = [...locker].filter(it => wsSlot === 'all' || GEAR[it.id].slot === wsSlot)
      .sort((a, b) => SLOTS.indexOf(GEAR[a.id].slot) - SLOTS.indexOf(GEAR[b.id].slot) || b.tier - a.tier || a.id.localeCompare(b.id));
    body = html`
      <p>Gear you got out or crafted lives here. Upgrade favorites to Mk II or Mk III Masterwork, or dismantle spares for Salvage &amp; Seal Cores.</p>
      ${spares.length ? sparesCard() : nothing}
      ${slotChips(sl => locker.filter(x => sl === 'all' || GEAR[x.id].slot === sl).length)}
      ${!sorted.length ? html`<div class="card"><b>${locker.length ? `NO ${wsSlot.toUpperCase()} IN LOCKER` : 'LOCKER EMPTY'}</b><i>Extract with gear from the city, or craft Mk I gear in the CRAFT tab.</i>
          <div class="row"><button class="alt" @click=${() => openWorkshop('craft')}>GO TO CRAFT ›</button></div></div>` : sorted.map(it => {
        const g = GEAR[it.id], eq = loadout[g.slot] === it.uid, up = S.upgradeCost(it.tier), rec = S.dismantleOf(it.id, it.tier);
        const tInfo = S.GEAR_TIERS[it.tier], cls = it.tier === 3 ? ' mw' : it.tier === 2 ? ' mk2' : '';
        const upShort = up && shortOf(up), armed = wsArmed === it.uid;
        return html`<div class="card${cls}${eq ? ' on' : ''}">
          <b style="color:${it.tier === 3 ? '#ffd23f' : g.color}">${g.name}<span class="tag" style="color:${tInfo.color}">${tInfo.name}${it.tier === 3 ? ' ★' : ''}</span><span class="tag" style="color:#a89f8e">${g.slot.toUpperCase()}</span>${eq ? html`<span class="tag" style="color:#8ce36a">IN LOADOUT</span>` : nothing}</b>
          <i>${gearBrief(it.id, it.tier)}</i>
          ${up ? html`<i class="delta">${S.GEAR_TIERS[it.tier + 1].name}: ${tierDelta(it.id, it.tier)}</i>` : nothing}
          <div class="row">
            <button class="${eq ? 'ok' : 'alt'}" @click=${actEquip(it.uid)}>${eq ? 'EQUIPPED ✓' : 'EQUIP'}</button>
            ${up ? html`<button ?disabled=${!!upShort} @click=${actUp(it.uid)}>${upShort ? `MK ${S.GEAR_TIERS[it.tier + 1].short}: NEED ${upShort}` : `UPGRADE ${S.GEAR_TIERS[it.tier + 1].name}: ${up.salvage}S+${up.cores}C`}</button>` : html`<span style="color:#ffd23f;font-size:11px">★ MASTERWORKED</span>`}
            <button class="danger${armed ? ' armed' : ''}" @click=${actDismantle(it.uid)}>${armed ? `TAP AGAIN TO SCRAP${eq || it.tier > 1 ? ` ${tInfo.name}${eq ? ' (EQUIPPED)' : ''}` : ''}` : `DISMANTLE (+${rec.salvage}S${rec.cores ? `+${rec.cores}C` : ''})`}</button>
          </div>
        </div>`;
      })}
    `;
  } else {
    // known blueprints first (affordable ones at the top), your side's make before the other's, locked patterns last by progress
    const mine = id => (GEAR[id].make === side ? 0 : GEAR[id].make === 'seal' ? 2 : 1);
    const rank = id => {
      const c = S.craftCost(id);
      if (!hasBlueprint(id)) return 2 + (1 - Math.min(1, (patterns[id] || 0) / S.patternNeed(id)));
      return shortOf(c) ? 1 : 0;
    };
    const full = locker.length >= S.STASH_MAX;
    const ids = Object.keys(GEAR).filter(id => !S.SIDEARMS.includes(id));
    const card = id => {
      const g = GEAR[id], known = hasBlueprint(id), cost = S.craftCost(id), need = S.patternNeed(id), have = Math.min(need, patterns[id] || 0);
      const short = shortOf(cost), owned = locker.filter(x => x.id === id).length, fresh = wsNote && wsNote.id === id;
      return html`<div class="card${known ? '' : ' locked'}${fresh ? ' fresh' : ''}">
        <b style="color:${g.color}">${g.name}${g.make === 'visitor' ? html`<span class="tag" style="color:#7ff0c8">VISITOR</span>` : g.make === 'seal' ? html`<span class="tag" style="color:#ffd23f">SEAL</span>` : nothing}${wsSlot === 'all' ? html`<span class="tag" style="color:#a89f8e">${g.slot.toUpperCase()}</span>` : nothing}${owned ? html`<span class="tag" style="color:#bfe8ff">OWN ×${owned}</span>` : nothing}</b>
        <i>${gearBrief(id, 1)}</i>
        ${known ? html`<div class="row">
            <button ?disabled=${full || !!short} @click=${actCraft(id)}>${full ? 'LOCKER FULL' : short ? `NEED ${short} MORE` : `CRAFT MK I: ${cost.salvage}S + ${cost.cores}C`}</button>
            ${short && !full ? html`<span class="cost">COSTS ${cost.salvage}S + ${cost.cores}C</span>` : nothing}
            ${fresh ? html`<button class="ok" @click=${actEquipNew(wsNote.uid)}>EQUIP NOW</button>` : nothing}
          </div>`
          : html`<div class="pat"><span>${Array.from({ length: need }, (_, i) => html`<em class="${i < have ? 'on' : ''}"></em>`)}</span>
              GET ${need - have} MORE OUT TO LEARN IT (${have}/${need})</div>`}
      </div>`;
    };
    const known = ids.filter(id => hasBlueprint(id)).length;
    const list = ids.filter(id => wsSlot === 'all' || GEAR[id].slot === wsSlot)
      .sort((a, b) => rank(a) - rank(b) || mine(a) - mine(b) || SLOTS.indexOf(GEAR[a].slot) - SLOTS.indexOf(GEAR[b].slot));
    const ready = list.filter(id => rank(id) === 0), short = list.filter(id => rank(id) === 1), locked = list.filter(id => rank(id) >= 2);
    body = html`
      <p>Craft Mk I gear into your Locker with Salvage &amp; Seal Cores (from Seal sentries, vaults &amp; hard bounties). Get a few copies of a piece out to learn how to make it. ${known}/${ids.length} blueprints known.</p>
      ${full ? html`<div class="card warn"><b>LOCKER FULL (${locker.length}/${S.STASH_MAX})</b><i>Dismantle spares to make room before crafting.</i>
          <div class="row"><button class="alt" @click=${() => openWorkshop('stash')}>GO TO STASH ›</button></div></div>` : nothing}
      ${wsNote && lockerByUid(wsNote.uid) ? html`<div class="note">CRAFTED ${GEAR[wsNote.id].name} MK I → LOCKER</div>` : nothing}
      ${slotChips(sl => ids.filter(id => (sl === 'all' || GEAR[id].slot === sl) && hasBlueprint(id)).length)}
      ${ready.length ? html`<div class="sec">READY TO CRAFT</div>${ready.map(card)}` : nothing}
      ${short.length ? html`<div class="sec">NEED MORE SALVAGE / CORES</div>${short.map(card)}` : nothing}
      ${locked.length ? html`<div class="sec">LOCKED PATTERNS (CLOSEST FIRST)</div>${locked.map(card)}` : nothing}
    `;
  }

  const readyN = readyCrafts().length, nowN = readyUps().length + readyN;
  render(html`<div class="ws-inner">
    <div class="ws-head"><h2>WORKSHOP</h2><button class="x" aria-label="Close" @click=${() => { workshopEl.style.display = 'none'; }}>✕ DONE</button></div>
    <div class="res"><span>SALVAGE <b>${stash}</b></span><span>CORES <b class="c">${cores}</b></span><span>LOCKER <b>${locker.length}/${S.STASH_MAX}</b></span><span>ENERGY <b class="c">${usedE}/${capE}E</b></span></div>
    <div class="tabs">
      <button class="${wsTab === 'ready' ? 'on' : ''}" @click=${() => openWorkshop('ready')}>READY${nowN ? ` ${nowN}` : ''}</button>
      <button class="${wsTab === 'loadout' ? 'on' : ''}" @click=${() => openWorkshop('loadout')}>LOADOUT</button>
      <button class="${wsTab === 'stash' ? 'on' : ''}" @click=${() => openWorkshop('stash')}>STASH ${locker.length}</button>
      <button class="${wsTab === 'craft' ? 'on' : ''}" @click=${() => openWorkshop('craft')}>CRAFT${readyN ? ` ${readyN}` : ''}</button>
    </div>
    ${body}
  </div>`, workshopEl);
  workshopEl.style.display = 'block';
  workshopEl.scrollTop = prevScroll;
}

let leaving = false;
addEventListener('keydown', e => {
  if (e.code !== 'Escape') return;
  if (benchEl.style.display === 'block') { e.preventDefault(); benchEl.style.display = 'none'; return; }
  if (workshopEl.style.display === 'block') { e.preventDefault(); workshopEl.style.display = 'none'; return; }
  if (archiveEl.style.display === 'block') { e.preventDefault(); archiveEl.style.display = 'none'; }
});


// ---------- joining: straight into the world on load, watching it from the launch screen; Colyseus keeps the state in sync ----------
let battle = null, sticks = null;
let heard = performance.now(), linkDown = false, updating = false;
addEventListener('pointerdown', () => ZZFX.audioContext.resume(), { once: true });   // sound can start at the first tap
(async () => {
  const name = pilotName();
  battle = new Battle();
  sticks = new Sticks();
  try {
    const client = new Client(location.origin);
    let anon = '', first = '';   // for the play log: a random id made up on this phone and the day it first played, nothing else
    try { anon = localStorage.ranon || (localStorage.ranon = Math.random().toString(36).slice(2, 14).padEnd(10, '0')); first = localStorage.rfirst || (localStorage.rfirst = today()); } catch {}
    const ac = activeCarry();
    // your picks come with you, in case you drop straight in
    room = await client.joinOrCreate('world', { name, build, side, job: job().id, have: archive, plate, bench, carry: ac.kit, carryTiers: ac.tiers, mods: modPick, rigMods: activeRigMods, anon, first, touch: TOUCH, crew: crewCode });
    startPrediction();
  } catch (e) {
    console.error(e);
    if (/FULL/.test(e && e.message)) {   // the world is full: wait, then try again by itself
      const d = document.createElement('div'); d.textContent = 'THE CITY IS FULL. TRYING AGAIN...';
      d.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#e8d8a8;font:16px monospace;text-align:center;padding:24px;z-index:9';
      document.body.appendChild(d);
      setTimeout(() => location.reload(), 8000); return;
    }
    setTimeout(() => location.reload(), 2000); return;
  }
  const scene = () => battle;
  room.onMessage('you', d => { me = d.id; });
  room.onMessage('watch', d => { watchId = d.id; watchRival = !!d.rival; renderBuilds(); });
  // a deploy: your run plays on, then the room sends 'move' and the phone rejoins the new server by itself
  room.onMessage('update', () => { updating = true; });
  room.onMessage('move', () => { leaving = true; location.reload(); });
  pickBuild(build); pickSide(side);   // tell the room the build and side you picked last time
  let wupOf = true, wbackOf = 0;
  let wallsOf = -1;   // the city comes with the state (once: it's the same city for as long as the server runs)
  room.onStateChange(st => {
    if (st.shift !== jobsOf || st.deal !== deal || st.wup !== wupOf) { jobsOf = st.shift; deal = st.deal; wupOf = st.wup; pickJob(jobs[side]); }   // the buyers' new jobs (or the Warden down or back)
    else if (!st.wup && missionOpen && st.wback !== wbackOf) renderBuilds();   // (the board's countdown to the Warden)
    wbackOf = st.wback;
    if (st.city === wallsOf || !st.city) return;
    wallsOf = st.city;
    const ws = st.walls.toArray().map(w => ({ x: w.x, y: w.y, w: w.w, h: w.h, k: w.k }));
    districts = st.districts ? st.districts.toArray().map(d => ({ x: d.x, y: d.y, k: d.k })) : [];
    districtOf = S.districtLookup(districts);
    buildPhysics(ws); const s = scene(); if (s && s.U) s.onWalls(ws); else walls = ws;
  });
  room.onMessage('ev', evs => { const s = scene(); if (s && s.U) s.onEvents(evs); });
  // you left (or the connection couldn't be got back): straight back to the join screen, once there's a network to load it from
  room.onLeave(() => {
    setTimeout(() => { if (navigator.onLine === false) addEventListener('online', () => location.reload(), { once: true }); else location.reload(); }, leaving ? 0 : updating ? 1500 : 1000);
  });
  // the connection dropped (the phone put away, a tunnel): the SDK tries again for about as long as the server keeps
  // your rig (RECONNECT in server.js), and the feed shows the signal lost meanwhile. If it can't, onLeave above.
  // Retries are cheap and quick (at most 2s apart) so you're back as soon as there's signal; a stuck attempt is cut
  // short by the watchdog below, and there are enough of them to outlast a long tunnel: once the signal's back the
  // server either takes the rig back or says it's gone (and onLeave goes back to the join screen, online)
  room.reconnection.maxRetries = 300;
  room.reconnection.maxDelay = 2000;
  room.onDrop(() => { linkDown = true; });
  room.onReconnect(() => { linkDown = false; heard = performance.now(); });
  room.onStateChange(() => { heard = performance.now(); });
})();

// iOS freezes a page that's put away, and it can come back to a connection that's dead without having said so:
// nothing arrives and nothing works. While the page shows, the room is pinged every second; with no answer for a few
// seconds the connection is treated as dropped, the same way the SDK treats the phone going offline (it reconnects)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { heard = performance.now(); return; }   // (a grace period on coming back)
  // put away: let go of the sticks here, and tell the room, or your rig would keep walking (and firing) the last way you pushed
  mv.dx = mv.dy = 0; aimA = null; aiming = false; autoFire = false; mouseFire = false;
  if (room && !linkDown) try { room.send('away', {}); } catch {}
  flushStash();
});
// With no signal (as opposed to the phone saying it's offline), a reconnect attempt's socket can hang, connecting or
// opened but never joined, for minutes: the SDK has no timeout and waits on it, so it never tries again even once the
// signal's back. One that hasn't got through in a few seconds is closed, and the SDK goes on to the next.
let tryWs = null, tryAt = 0;
const TRY_MS = 6000;
setInterval(() => {
  if (room && linkDown && !leaving && room.connection && room.reconnection.isReconnecting) {
    const ws = room.connection.transport && room.connection.transport.ws, now = performance.now();
    if (ws !== tryWs) { tryWs = ws; tryAt = now; }
    else if (ws && ws.readyState <= 1 && now - tryAt > TRY_MS) { tryWs = null; try { room.connection.close(4010); } catch {} }
    return;
  }
  if (!room || document.hidden || linkDown || leaving || !room.connection) return;
  if (performance.now() - heard > 4000) { linkDown = true; room.connection.close(4010); return; }   // 4010: CloseCode.MAY_TRY_RECONNECT
  room.ping(() => { heard = performance.now(); });
}, 1000);

// for tests and the console: the room, which drone is yours, and where you're aiming
window.brakinglight = { get scene() { return battle; }, get room() { return room; }, get me() { return me; }, get watch() { return watchId; }, next: nextWatch, launch: () => launch(), get aim() { return aimA; }, setAim(a) { mouseAim = false; mousePos.has = false; aimA = a; },   // play tests hold the aim stick this way (the gun fires on a lock, as for anyone)
   get predict() { return predict; }, corrections,
  get sticks() { const at = sticks && sticks.at; return at ? { r: STICK_R, move: { x: at.lx, y: at.y }, aim: { x: at.rx, y: at.y } } : null; } };
