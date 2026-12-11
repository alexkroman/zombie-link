// Palette-baked 8-bit sprites for rigs, Seal sentries, Wardens, crates, vaults, and loot items.
import * as S from '../../shared/sim.js';
import { hex } from './font.js';

const { GEAR } = S;
const cache = {};

export function sprite(key, rows, pal, flip) {
  const id = key + (flip ? '<' : '>');
  if (cache[id]) return cache[id];
  if (typeof pal === 'function') pal = pal();
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((r, y) => [...(flip ? [...r].reverse().join('') : r)].forEach((ch, x) => {
    if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); }
  }));
  c.key = id;
  return (cache[id] = c);
}

const mix = (h1, h2, t) => {
  const a = hex(h1), b = hex(h2), f = s => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return '#' + ((f(16) << 16) | (f(8) << 8) | f(0)).toString(16).padStart(6, '0');
};
const white = rows => Object.fromEntries([...new Set(rows.join(''))].filter(c => c !== '.').map(c => [c, '#fff']));

const RAIDER = ['....kkk....', '...kaaak...', '..kaAeeek..', '...kAAAk...', '..kkkakkk..', 'kssaaaaassk', 'ksAaacaaAsk', '.kkAaaaAkk.', '...kAsAk...'];
const RLEGS = [
  ['..kaakaak..', '..kAk.kAk..', '..kak.kak..', '..kAk.kAk..', '..kkk.kkk..'],
  ['..kaakaak..', '..kAk.kAk..', '.kak...kak.', '.kAk...kAk.', 'kkk.....kkk'],
  ['..kaakaak..', '..kAk.kAk..', '..kak.kkk..', '..kAk......', '..kkk......'],
  ['..kaakaak..', '..kAk.kAk..', '.kak...kak.', '.kAk...kAk.', 'kkk.....kkk'],
  ['..kaakaak..', '..kAk.kAk..', '..kkk.kak..', '......kAk..', '......kkk..'],
];
const VISITOR = ['...kkkkk...', '..kAaaaAk..', '.kAaeeeaAk.', '.kaeEEEeak.', '.kAaeeeaAk.', '..kAaaaAk..', '.kskkkkksk.', 'ksAk.c.kAsk', 'k.sk...ks.k'];
const VTAIL = ['...kAsAk...', '....kak....', '....kAk....', '.....k.....', '....k.k....'];
const shift = (r, n) => (n > 0 ? '.'.repeat(n) + r.slice(0, r.length - n) : n < 0 ? r.slice(-n) + '.'.repeat(-n) : r);
const VSWAY = [[0, 0, 0, 0, 0], [0, 0, 1, 1, 2], [0, 0, 0, 0, 0], [0, 0, -1, -1, -2], [0, 0, 0, 0, 0]];
const backOf = rows => rows.map(r => r.replace(/[eE]/g, 'A').replace(/c/g, 'a'));
const RROWS = {};
for (const visitor of [false, true]) for (const back of [false, true]) for (let f = 0; f < 5; f++) {
  const rows = visitor ? [...VISITOR, ...VTAIL.map((r, i) => shift(r, VSWAY[f][i]))] : [...RAIDER, ...RLEGS[f]];
  RROWS[(visitor ? 'v' : '') + (back ? 'b' : '') + f] = back ? backOf(rows) : rows;
}

export const SHAKE = { pistol: 2, rifle: 1.5, scatter: 4, rail: 5, smg: 1, bouncer: 2, frag: 6, nailer: 3, seal_carbine: 3 };
export const SND = { seal_carbine: 'seal' };
for (const [k, g] of Object.entries(GEAR)) if (g.like && g.slot === 'weapon') { SHAKE[k] ??= SHAKE[g.like]; SND[k] = 'v' + g.like; }

export function raiderSpr(color, frame, flip, hurt, auto, visitor, back) {
  const v = (visitor ? 'v' : '') + (back ? 'b' : ''), rows = RROWS[v + frame];
  if (hurt) return sprite('rh' + v + frame, rows, () => white(rows), flip);
  return sprite('r' + v + color + frame + (auto ? 'a' : ''), rows, () => {
    const glow = auto ? '#ff3a2a' : mix(color, '#ffffff', 0.3);
    return visitor
      ? { k: '#0d0b09', a: '#3e5058', A: '#25323a', s: color, e: glow, E: '#ffffff', c: glow }
      : { k: '#0d0b09', a: '#c4c7cd', A: '#767b84', s: color, e: glow, c: glow };
  }, flip);
}

// the Seal's kinds, each its own shape so you know what you're up against: a watcher (the sentry), a low hound, a tall
// lancer with its long barrel, a squat mortar with its tube
const SENTRY_ROWS = {
  watcher: ['..kkkkk..', '.kyykyyk.', 'kyyLELyyk', 'kkkLELkkk', 'kbbbbbbbk', '.kbkbkbk.', '..k...k..'],
  hound: ['.kkkkkkk.', 'kyyLELyyk', 'kbbbbbbbk', 'k.k...k.k'],
  lancer: ['...kkk...', '..kyyyk..', '..kLELk..', '..kLELk..', '..kbbbk..', '.kkbbbkk.', '.kbbybbk.', '..k...k..', '..k...k..'],
  mortar: ['....kk.....', '...kyyk....', '...kyyk....', '.kkkkkkkkk.', 'kyyyLELyyyk', 'kbbbLELbbbk', 'kbbbbbbbbbk', '.kbk...kbk.'],
};
const SENTRY_TINT = { watcher: ['#e8b830', '#3a3530'], hound: ['#d86a2a', '#3a2820'], lancer: ['#c8d0dc', '#2c3038'], mortar: ['#8a9a4a', '#33361f'] };
export const sentrySpr = (on, hurt, kind = 'watcher') => sprite(
  'sentry' + kind + (hurt ? 'h' : on ? 'o' : 'i'),
  SENTRY_ROWS[kind] || SENTRY_ROWS.watcher,
  hurt ? { k: '#ffffff', y: '#ffffff', b: '#ffffff', L: '#ffffff', E: '#ffffff' }
    : { k: '#0d0b09', y: (SENTRY_TINT[kind] || SENTRY_TINT.watcher)[0], b: (SENTRY_TINT[kind] || SENTRY_TINT.watcher)[1], L: '#5a1a10', E: on ? '#ff3a2a' : '#ff9f1c' },
);

const WARDEN_ROWS = ['...kkkkkkk...', '.kkyykkkyykk.', 'kyybbLLLbbbyk', 'kykLLEEELkykk', 'kkybbLLLbbkyk', 'kkbbbbbbbbbkk', '.kbykbbbkbyk.', '.kk.kbbbk.kk.', '....k...k....'];
export const wardenSpr = (on, hurt) => sprite(
  'warden' + (hurt ? 'h' : on ? 'o' : 'i'),
  WARDEN_ROWS,
  hurt ? { k: '#ffffff', y: '#ffffff', b: '#ffffff', L: '#ffffff', E: '#ffffff' }
    : { k: '#0d0b09', y: '#ffbf3f', b: '#2c2824', L: '#6a120a', E: on ? '#ff2a1a' : '#ff7a2a' },
);

const CRATE = ['kkkkkkkkk', 'kGGGGGGGk', 'kggyyyggk', 'kGGGGGGGk', 'kgggggggk', 'kgggggggk', 'kkkkkkkkk'];
const CRATE_OPEN = ['kkkkkkkkk', 'kdddddddk', 'kdddddddk', 'kgggggggk', 'kgggggggk', 'kgggggggk', 'kkkkkkkkk'];
export const crateSpr = open => sprite('crate' + open, open ? CRATE_OPEN : CRATE, { k: '#141008', G: '#6e7a44', g: '#56603a', y: '#e8b830', d: '#1e1a12' });
export const vaultSpr = open => sprite('vault' + open, open ? CRATE_OPEN : CRATE, { k: '#0a0e14', G: '#6a86a8', g: '#46607e', y: '#bfe8ff', d: '#121a24' });

export const ITEMS = {
  r: () => sprite('relic', ['..w..', '.wbw.', 'wbBbw', '.wbw.', '..w..'], { w: '#f0f4ff', b: '#7fc8ff', B: '#ffffff' }),
  s: () => sprite('salv', ['.kkk.', 'kyoyk', 'koyok', 'kyoyk', '.kkk.'], { k: '#141008', y: '#e8b830', o: '#a8641e' }),
  c: () => sprite('core', ['.kkk.', 'kcyck', 'kyWyk', 'kcyck', '.kkk.'], { k: '#0a141c', c: '#3ddbd9', y: '#ffd23f', W: '#ffffff' }),
  m: key => {
    const m = S.MATERIALS[key] || { color: '#ffae42' }, c = m.color, d = mix(c, '#000000', 0.45);
    return sprite('mat' + key, ['.kkkkk.', 'kdcCcdk', 'kcCCCck', 'kdcCcdk', '.kkkkk.'], { k: '#0d0b09', c, d, C: '#fff3cf' });
  },
  d: key => {
    const m = S.MODS[key] || { color: '#7ff0c8' }, c = m.color, d = mix(c, '#000000', 0.45);
    return sprite('mod' + key, ['.kkkkk.', 'kssCssk', 'kdcCcdk', 'kssCssk', '.kkkkk.'], { k: '#0d0b09', s: '#767b84', d, c, C: '#ffffff' });
  },
  g: key => {
    const g = GEAR[key] || { slot: 'weapon', color: '#cccccc' }, c = g.color, d = mix(c, '#000000', 0.45);
    if (g.make === 'seal') {
      if (g.slot === 'weapon') return sprite('gw' + key, ['kkkkkkkk', 'kykccckk', 'kkcCCck.', '..kkk...'], { k: '#0d0b09', y: '#e8b830', c, C: '#fff3cf' });
      if (g.slot === 'armor') return sprite('ga' + key, ['kkkkkkk', 'kycCcyk', 'kccCcck', '.kycyk.', '..kkk..'], { k: '#0d0b09', y: '#e8b830', c, C: '#fff3cf' });
      return sprite('gg' + key, ['.kkkkk.', 'kycCcyk', 'kcCCCck', '.kdddk.', '..kkk..'], { k: '#0d0b09', y: '#e8b830', c, C: '#fff3cf', d });
    }
    if (g.make === 'visitor') {
      if (g.slot === 'weapon') return sprite('gw' + key, ['.kkkkk..', 'kddcCck.', '.kkdckkk', '...kk...'], { k: '#0d0b09', d, c, C: '#ffffff' });
      if (g.slot === 'armor') return sprite('ga' + key, ['.kkkkk.', 'kdcCcdk', 'kcdcdck', '.kcdck.', '..kkk..'], { k: '#0d0b09', c, C: '#ffffff', d });
      return sprite('gg' + key, ['.kkk.', 'kcCck', 'kcdck', '.kdk.', '..k..'], { k: '#0d0b09', c, C: '#ffffff', d });
    }
    if (g.slot === 'weapon') return sprite('gw' + key, ['kkkkkkk.', 'kggggggk', 'kkcgkkk.', '..kk....'], { k: '#0d0b09', g: '#4a4744', c });
    if (g.slot === 'armor') return sprite('ga' + key, ['kkkkkkk', 'kdcccdk', 'kdcccdk', '.kdcdk.', '..kdk..'], { k: '#0d0b09', c, d });
    return sprite('gg' + key, ['..k..', '.kkk.', 'kcCck', 'kdddk', '.kkk.'], { k: '#0d0b09', c, C: '#ffffff', d });
  },
  q: key => {   // contract cargo (a recorder, a manifest, an impeller...): a strapped bundle in its own colour
    const c = (S.CARGO[key] || {}).color || '#f0e0b0', d = mix(c, '#000000', 0.45);
    return sprite('q' + key, ['.kkkkk.', 'kcykycK', 'kdcycdk', 'kcykyck', '.kkkkk.'], { k: '#0d0b09', K: '#0d0b09', c, d, y: '#e8b830' });
  },
};

// contracts' things in the city (contracts.js marks): the hauler (a water tanker or a copper cart), a relay room's
// mast, the old frame on its back
export const haulerSpr = (water, hurt, flip) => sprite('haul' + water + hurt, [
  '....kkkkkkkkkkkk.',
  '.kkkTTTTTTTTTTTTk',
  'kwwkTtttttttttTTk',
  'kWwkTTTTTTTTTTTTk',
  'kkkkkkkkkkkkkkkkk',
  '.kook....kook.ook',
  '..kk......kk...kk',
], hurt ? { k: '#fff', w: '#fff', W: '#fff', T: '#fff', t: '#fff', o: '#fff' }
  : { k: '#0d0b09', w: '#8a8070', W: '#c8bca0', T: water ? '#3a6a8a' : '#a8641e', t: water ? '#7fc8ff' : '#e8a040', o: '#4a4744' }, flip);
export const relaySpr = on => sprite('relay' + on, ['..k..', '.kak.', '..k..', '.kAk.', '.kAk.', 'kkAkk', 'kAAAk', 'kkkkk'], { k: '#0d0b09', a: on ? '#7fe0ff' : '#5a6a74', A: '#767b84' });
export const frameSpr = cords => sprite('frame' + Math.min(cords, 3), [
  '.........kk..',
  'kkkk....kAAk.',
  'kaaakkkkkaak.',
  'kAaaaaaaaaAkk',
  '.kkAaaaaAkk' + (cords ? 'c' : 'k') + '.',
  '...kkkkkk' + (cords > 1 ? 'cc' : '..') + '..',
], { k: '#0d0b09', a: '#767b84', A: '#4a4744', c: '#d8a0ff' });
// what the city kept (LORE.md): a small thing left in the street, drawn by the kind of district it stands in
const REMNANT = {
  plaza: [['.......', '.kk.kk.', 'kaAkaAk', 'kkkkkkk'], { k: '#16120c', a: '#8a6a4a', A: '#b89470' }],                       // a pair of shoes
  downtown: [['..kkk..', '.k...k.', 'kaaaaak', 'kaAaAak', 'kaaaaak', 'kkkkkkk'], { k: '#14100c', a: '#6a5444', A: '#c8a060' }],   // a suitcase
  ruins: [['.w.w.', 'wywyw', '.wgw.', '..g..', '.gg.g'], { w: '#dcdccc', y: '#c8d0a0', g: '#7a8a6a' }],                          // pale flowers
  yard: [['.kkkkk.', 'kaaaaak', 'kAaaaAk', 'kaaaaak', '.kkkkk.'], { k: '#141208', a: '#5e6a3c', A: '#7e8a54' }],                 // a sandbag
};
export const remnantSpr = kind => { const [rows, pal] = REMNANT[kind] || REMNANT.downtown; return sprite('remnant' + kind, rows, pal); };
