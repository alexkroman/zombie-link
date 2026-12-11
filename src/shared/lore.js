// What the game says about its world. LORE.md is the source: the relic stories, gun and attachment notes, bounties,
// contracts and their cargo, archive documents, the things the city kept and the acts are read out of it
// (lore-md.js); what are game rules rather than words (ids, repeats, tuning, colours, the buyers' labels) are kept here.
import LORE from './lore-data.js';

const { RELIC_NOTES, GUN_NOTES, MOD_NOTES, BOUNTIES, REMNANTS, ACTS, HAULER_DOWN } = LORE;
// the two buyers on the wall channel (LORE.md, People): Hale buys for Nine, Ixil buys for the camp
const BUYERS = {
  human: { id: 'human', name: 'HALE', org: 'NINE', rigs: 'HUMAN RIGS' },
  visitor: { id: 'visitor', name: 'IXIL', org: 'THE CAMP', rigs: 'VISITOR RIGS' },
};
// the bots who appear in the lore fly for their own side (the rest pick either)
const LORE_SIDES = { Kade: 'human', Juno: 'human', Ixil: 'visitor', Thessa: 'visitor', Hesh: 'visitor' };
// the archive documents, in the archive's order: [title in LORE.md, id (saves keep it), the relic set that opens it].
// A file LORE.md says opens at a relic count (a north mast file) needs no set
const DOC_META = [
  ['Exit Nine card for new arrivals', 'exit-nine-card', 'HOME'],
  ['What every Visitor child is told', 'visitor-child', 'HOME'],
  ['Decoded transmission, classified', 'decoded-transmission', 'SIGNALS'],
  ['The count', 'the-count', 'SIGNALS'],
  ["Juno's log", 'junos-log', 'THE SEA'],
  ["Thessa's log", 'thessas-log', 'THE SEA'],
  ['Last broadcast, WKRL 88.1, the Night of Two Suns', 'last-broadcast', 'THE NIGHT'],
  ['Council memo, sealed', 'council-memo', 'THE NIGHT'],
  ["Ixil's testimony", 'ixils-testimony', 'THE NIGHT'],
  ['Maintenance notice', 'maintenance-notice', 'THE CITY'],
  ['Schedule change', 'schedule-change'],
  ['Exit Four field note, second year', 'exit-four-note', 'THE ROAD'],
  ['The landing party', 'landing-party', 'THE ROAD'],
  ['War order, Exit Nine, fifth year', 'war-order-fifth', 'THE WAR'],
  ['Council minutes, Exit Nine, ninth year', 'council-minutes-ninth', 'THE WAR'],
  ['Field log, ninth year', 'field-log-ninth', 'THE WAR'],
  ['Field report: Visitor wreck, the yard (Kade)', 'kades-report', 'THE SKY'],
  ['Field log, fifth year', 'field-log-fifth', 'THE SKY'],
  ['North mast logbook, extracts', 'mast-logbook'],
  ['The shed board, ninth year (Dov)', 'shed-board', 'THE WAR'],
  ['Soil card, east valley (Wyn)', 'soil-card', 'THE SKY'],
  ['Landing Day play, last page (Amos)', 'landing-day-play', 'THE ROAD'],
  ["Midwife's book, Exit Nine (Nell)", 'midwifes-book'],
  ['The small knot (Yeth)', 'small-knot', 'SIGNALS'],
  ['What Ili asked', 'what-ili-asked', 'THE SKY'],
  ['School exercise book, Exit Nine', 'school-exercise-book', 'THE ROAD'],
  ['Cookhouse tally, Exit Nine (unsigned)', 'cookhouse-tally', 'THE SHIFT'],
  ['Cold store log, Deck Four', 'cold-store-log', 'THE SHIFT'],
  ['Relay anomaly note, Post 19', 'relay-anomaly-note', 'THE CITY'],
];
const DOCUMENTS = DOC_META.map(([title, id, set = null]) => {
  const d = LORE.DOCUMENTS.find(x => x.title === title);
  if (!d || !d.minRelics === !set) throw new Error(`LORE.md: document "${title}" ${d ? 'needs a set or a relic count, not both' : 'is missing'}`);
  return { id, set, ...d };
});
if (DOCUMENTS.length !== LORE.DOCUMENTS.length) throw new Error('LORE.md: a document with no entry in DOC_META (lore.js)');
const docsForSet = setName => DOCUMENTS.filter(d => d.set === setName);
// contracts (see Contracts in LORE.md): longer work for one person, about one thing in one place in Carrow. Each is a
// chain of steps taken from the board like a bounty; side: who posts it ('both': the north mast's own); from: the
// archive count it opens at. A step's goal is how it is done (scan: RECORD, fetch: RETRIEVE, hold: HOLD, leave:
// DELIVER, escort: GUARD), at: where (kind: which sentry), cargo: what is carried, n: seconds or times (t: a hold's
// seconds at each place); brief: the line at launch; after: the lines once it's done and you're out. choice: who
// gets what a finished contract brought out. All of that is LORE.md's; what the game adds is kept here:
// [contract id (saves keep it), its first step's id in LORE.md, repeat: it can be taken again once done], in the
// board's order
const CONTRACT_META = [
  ['exit4', 'exit4_1'], ['carrow', 'carrow', true], ['haul', 'haul', true], ['pump', 'pump', true],
  ['carrow_v', 'carrow_v', true], ['haul_v', 'haul_v', true], ['fans', 'fans', true], ['watch', 'watch', true],
  ['cord', 'cord'], ['cut', 'cut_1'], ['thread', 'thread'], ['sealguns', 'lancer', true], ['pack', 'hounds', true],
  ['face', 'face', true], ['meters', 'meters', true], ['survey', 'survey', true], ['loop', 'loop', true],
  ['filter', 'filter', true], ['splice', 'splice', true], ['repeater', 'repeater', true], ['prime', 'prime', true],
  ['spin', 'spin', true], ['send', 'send', true], ['knot', 'knot'], ['letter', 'letter_1'], ['sky', 'sky'],
  ['births', 'births_1'], ['bench', 'bench_1'], ['ninth', 'ninth_1'],
];
// step tuning: watch's r and keep run from just out of the Warden's sight (WARDEN.sight 340) to the screen's edge;
// rep: the cord's standing
const STEP_RULES = { watch: { r: 400, keep: 360 }, cord: { rep: 80 } };
// what each answer to a contract's choice does
const CHOICE_RULES = { hale: { standing: { human: 60 } }, pell: { salvage: 400 } };
const CONTRACTS = CONTRACT_META.map(([id, first, repeat]) => {
  const c = LORE.CONTRACTS.find(x => x.steps[0].id === first);
  if (!c) throw new Error(`LORE.md: no contract whose first step is ${first}`);
  const steps = c.steps.map(st => ({ ...st, ...STEP_RULES[st.id],
    ...(st.choice ? { choice: { ...st.choice, opts: st.choice.opts.map(o => ({ ...o, ...CHOICE_RULES[o.id] })) } } : {}) }));
  return { id, ...c, ...(repeat ? { repeat } : {}), steps };
});
if (CONTRACTS.length !== LORE.CONTRACTS.length) throw new Error('LORE.md: a contract with no entry in CONTRACT_META (lore.js)');
// contract cargo (names, bag slots, and quiet: a favor not shown on other rigs' maps, are LORE.md's): its HUD colour
const CARGO_COLORS = { recorder: '#c8bca0', manifest: '#f0e0b0', impeller: '#7fc8ff', motor: '#8ce36a', cord: '#d8a0ff', thread: '#ff9a5a',
  filter: '#7fc8ff', splice: '#8ce36a', repeater: '#7fe0ff', ledger: '#e0c890', jcord: '#ffc0a0', handset: '#c8c8c8' };
const CARGO = Object.fromEntries(Object.entries(LORE.CARGO).map(([k, v]) => [k, { ...v, color: CARGO_COLORS[k] }]));
const actOf = relics => ACTS.reduce((a, x) => (relics >= x.from ? x : a), ACTS[0]);

export { REMNANTS, ACTS, actOf, RELIC_NOTES, GUN_NOTES, MOD_NOTES, BOUNTIES, CONTRACTS, CARGO, HAULER_DOWN, BUYERS, LORE_SIDES, DOCUMENTS, docsForSet };
