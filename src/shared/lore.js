// What the game says about its world. LORE.md is the source: the relic stories, gun and attachment notes, bounties,
// archive documents, the things the city kept and the acts are read out of it (lore-md.js); what isn't written there
// as text (contracts, cargo, the buyers' labels, document ids) is kept here.
import LORE from './lore-data.js';

const { RELIC_NOTES, GUN_NOTES, MOD_NOTES, BOUNTIES, REMNANTS, ACTS } = LORE;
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
// archive count it opens at; repeat: it can be taken again once done. A step's goal is how it is done (scan: RECORD,
// fetch: RETRIEVE, hold: HOLD, leave: DELIVER, escort: GUARD), at: where (kind: which sentry), cargo: what is carried,
// n: seconds or times (t: a hold's seconds at each place); brief: the line at launch; after:
// the lines once it's done and you're out. choice: who gets what a finished contract brought out
const CONTRACTS = [
 { id: 'exit4', name: 'EXIT FOUR', giver: 'HALE', side: 'human', from: 4, steps: [
  { id: 'exit4_1', name: 'THE DEAD RADIO', desc: 'RECORD: 8 SECONDS OF FOOTAGE OF THE EXIT FOUR RIG IN THE SOUTH RUN', pay: 200, goal: 'scan', at: 'ghost', n: 8,
    why: 'Hale has asked every post on the wall to tell him if they see a rig from Exit Four, and he pays for proof that it walks.',
    brief: 'HALE: SOUTH RUN. A RIG WITH EXIT FOUR ON ITS PLATE. DON\'T SHOOT IT. WATCH IT.',
    after: ['LOG: THE EXIT FOUR RIG WALKED THE SOUTH RUN ALL WINDOW. IT NEVER RAISED ITS ARM.', 'HALE: IT\'S REAL, THEN. I HOPED SOMEONE WOULD TELL ME I WAS WRONG.'] },
  { id: 'exit4_2', name: 'THE RECORDER', desc: 'RETRIEVE: THE EXIT FOUR RIG\'S RECORDER (5 SECONDS BESIDE IT) AND GET IT OUT', pay: 400, goal: 'fetch', at: 'ghost', cargo: 'recorder', n: 5,
    why: 'Every war rig logged its orders. Hale wants to know who has given this one orders since Exit Four went quiet.',
    brief: 'HALE: IT KEEPS A RECORDER UNDER THE PLATE. BRING IT TO ME. ONLY ME.',
    after: ['LOG: THE RECORDER IS ON THE BENCH. BEA WON\'T TOUCH IT. NINE AND PELL BOTH ASKED.'],
    choice: { ask: 'WHO GETS THE RECORDER?', opts: [
      { id: 'hale', name: 'HALE', desc: 'HALE READS IT ON AIR: +60 STANDING WITH NINE', standing: { human: 60 }, after: ['LOG: HALE READ THE RECORDER ON AIR. POSITION FIXES. NO ORDERS. NO NAME.'] },
      { id: 'pell', name: 'PELL', desc: 'THE COUNCIL PAYS 400 MORE SALVAGE, AND SEALS IT', salvage: 400, after: ['LOG: THE COUNCIL\'S RUNNER TOOK THE RECORDER IN A SEALED BAG. NO RECEIPT.', 'HALE: YOU SOLD IT TO PELL. FAIR. SHE PAYS BETTER. I WON\'T ASK AGAIN.'] },
    ] } },
 ] },
 { id: 'carrow', name: 'CARROW SAVINGS', giver: 'HALE', side: 'human', from: 0, repeat: true, steps: [
  { id: 'carrow', name: 'CACHE MANIFEST', desc: 'RETRIEVE: CARROW SAVINGS\' CACHE MANIFEST (CRACK THE VAULT) AND GET IT OUT', pay: 400, goal: 'fetch', at: 'vault', cargo: 'manifest',
    why: 'The war cached Nine\'s spares in Carrow\'s banks, and the manifest says which bank holds what.',
    brief: 'HALE: CARROW SAVINGS. THE CAMP WANTS THAT MANIFEST TOO. BE FIRST.',
    after: ['LOG: THE MANIFEST IS TWO LISTS ON ONE PAGE. OURS IN INK. THE CAMP\'S IN KNOTS.'] },
 ] },
 { id: 'haul', name: 'THE HAULER', giver: 'HALE', side: 'human', from: 0, repeat: true, steps: [
  { id: 'haul', name: 'SEE IT THROUGH', desc: 'GUARD: THE HAULER FOR 30 SECONDS WHILE THE SEAL COMES FOR IT', pay: 200, goal: 'escort', at: 'hauler', n: 30,
    why: 'The birth room at Nine\'s north bay runs on the water the truck carries. Hale pays to see the copper cart through as well: a road safe for one is safe for both.',
    brief: 'OREN: THE HAULER\'S ON THE ROAD, AND THE SEAL CAN HEAR IT. STAY BY IT.',
    after: ['LOG: THE SEAL CAME FOR THE HAULER. A RIG STOOD BY IT. NOBODY SAID WHY.'] },
 ] },
 { id: 'pump', name: 'PURIFIER 4', giver: 'HALE', side: 'human', from: 0, repeat: true, shared: { need: 8, done: 'LOG: PURIFIER 4 RAN TODAY. WYN TESTED THE WATER TWICE.' }, steps: [
  { id: 'pump', name: 'IMPELLER', desc: 'RETRIEVE: A PUMP IMPELLER FROM THE RUINS\' PUMP HOUSES', pay: 200, goal: 'fetch', at: 'pumps', cargo: 'impeller',
    why: 'Dov\'s shed can true a bent impeller, but not fast enough. Purifier 4 has been down since spring.',
    brief: 'HALE: PURIFIER 4 NEEDS IMPELLERS. THE RUINS\' PUMP HOUSES STILL HAVE SOME.',
    after: ['LOG: AN IMPELLER WENT OUT ON THE TRUCK. DOV SIGNED FOR IT WITHOUT LOOKING UP.'] },
 ] },
 { id: 'carrow_v', name: 'CARROW SAVINGS', giver: 'IXIL', side: 'visitor', from: 0, repeat: true, steps: [
  { id: 'carrow_v', name: 'CACHE MANIFEST', desc: 'RETRIEVE: CARROW SAVINGS\' CACHE MANIFEST (CRACK THE VAULT) AND GET IT OUT', pay: 400, goal: 'fetch', at: 'vault', cargo: 'manifest',
    why: 'The camp\'s rigs cached air-plant parts in Carrow\'s banks in the war\'s last years, and the manifest is the only list of where.',
    brief: 'IXIL: THE BANK THEY CALL CARROW SAVINGS. NINE HAS POSTED IT AS WELL. BE QUICK.',
    after: ['LOG: THE MANIFEST IS TWO LISTS ON ONE PAGE. OURS IN CORD-COUNT. NINE\'S IN INK.'] },
 ] },
 { id: 'haul_v', name: 'THE HAULER', giver: 'IXIL', side: 'visitor', from: 0, repeat: true, steps: [
  { id: 'haul_v', name: 'SEE IT THROUGH', desc: 'GUARD: THE HAULER FOR 30 SECONDS WHILE THE SEAL COMES FOR IT', pay: 200, goal: 'escort', at: 'hauler', n: 30,
    why: 'The cold store\'s copper crosses Carrow in that cart. Ixil pays to see Nine\'s truck through as well: a thing given is a thing used.',
    brief: 'OREN: THE HAULER\'S ON THE ROAD, AND THE SEAL CAN HEAR IT. STAY BY IT.',
    after: ['LOG: THE SEAL CAME FOR THE HAULER. A RIG STOOD BY IT. NOBODY SAID WHY.'] },
 ] },
 { id: 'fans', name: 'DECK FOUR\'S FANS', giver: 'IXIL', side: 'visitor', from: 0, repeat: true, shared: { need: 8, done: 'LOG: DECK FOUR\'S FANS ARE ALL TURNING. ILI COUNTED THEM ALOUD.' }, steps: [
  { id: 'fans', name: 'FAN MOTOR', desc: 'RETRIEVE: A FAN MOTOR FROM THE YARD\'S MOTOR SHEDS', pay: 200, goal: 'fetch', at: 'sheds', cargo: 'motor',
    why: 'Deck Four took in Deck Seven\'s people. Its fans run day and night, and wear out.',
    brief: 'IXIL: DECK FOUR\'S FANS ARE WEARING OUT. THE MOTOR SHEDS IN THE YARD HAVE MORE.',
    after: ['LOG: A FAN MOTOR WENT UP THE HILL. HESH CARRIED IT UP THE RAIL ALONE.'] },
 ] },
 { id: 'watch', name: 'THE HEAVY WATCHER\'S WALK', giver: 'IXIL', side: 'visitor', from: 8, repeat: true, steps: [
  { id: 'watch', name: 'WATCH IT', desc: 'RECORD: THE WARDEN\'S PATROL, 20 SECONDS IN SIGHT WITHOUT TAKING A HIT', pay: 400, goal: 'scan', at: 'warden', n: 20, unhurt: true, r: 400, keep: 360,   // (r and keep: from just out of its sight, WARDEN.sight 340, to the screen's edge)
    why: 'The camp\'s oldest pilots swear the Warden walks a different way every stand-down. Ixil wants it watched, not downed.',
    brief: 'IXIL: WATCH IT FROM OUT OF ITS SIGHT. DO NOT FIRE. WE WANT TO SEE WHERE IT GOES.',
    after: ['LOG: THE WARDEN WALKED A NEW WAY AFTER WE WATCHED IT. IT MAY HAVE BEEN DUE TO.'] },
 ] },
 { id: 'cord', name: 'THE CORD', giver: 'THESSA', side: 'visitor', from: 8, steps: [
  { id: 'cord', name: 'THE SECOND KNOT', desc: 'DELIVER: THESSA\'S CORD TO THE OLD FRAME AND TIE IT (4 SECONDS), DOWNING NO RIGS', pay: 100, goal: 'leave', at: 'wreck', cargo: 'cord', n: 4, clean: true, rep: 80,
    why: 'Thessa has stopped firing by the river. She wants a second knot tied beside the first, on the frame of the pilot it names.',
    brief: 'IXIL: THESSA ASKS A FAVOR, NOT A JOB. CARRY HER CORD. FIRE AT NO ONE.',
    after: ['LOG: THESSA\'S CORD IS TIED ON THE OLD FRAME. A SECOND KNOT, BESIDE THE FIRST.'] },
 ] },
 { id: 'cut', name: 'THE CUT', giver: 'OREN', side: 'both', from: 16, steps: [
  { id: 'cut_1', name: 'ONE ROOM', desc: 'HOLD: A RELAY ROOM FOR 6 SECONDS, TAPPING WHAT IT SAYS', pay: 200, goal: 'hold', at: 'relay', n: 1,
    why: 'Oren will not say what he wants from the relay rooms. He pays out of his own share.',
    brief: 'OREN: THERE ARE THREE RELAY ROOMS IN CARROW. STAND IN ONE. TELL ME WHAT IT SAYS.',
    after: ['LOG: THE RELAY READ BACK THE MAST\'S OWN CALL SIGN. OREN TURNED THE BOARD OFF.'] },
  { id: 'cut_2', name: 'ALL THREE', desc: 'HOLD: ALL THREE RELAY ROOMS IN ONE RUN, 6 SECONDS EACH', pay: 400, goal: 'hold', at: 'relay', n: 3,
    why: 'The relay rooms answer one at a time, and Oren wants the whole of what they say.',
    brief: 'OREN: ALL THREE. IN ONE WINDOW. THEY\'LL ALL SEE YOU. I\'M SORRY.',
    after: ['LOG: ALL THREE RELAYS READ BACK ONE ORDER: WINDOW THREE MINUTES. NO NAME ON IT.', 'LOG: OREN ASKED WHAT THE RELAYS SAID. HE ALREADY KNEW. HE ASKED ANYWAY.'] },
 ] },
 { id: 'thread', name: 'THE ONE THREAD', giver: 'KADE', side: 'both', from: 24, steps: [
  { id: 'thread', name: 'THE EAST DOOR', desc: 'DELIVER: KADE\'S THREAD TO THE CRATE AT THE EAST DOOR (3 SECONDS)', pay: 200, goal: 'leave', at: 'crate', cargo: 'thread', n: 3,
    why: 'Kade asked an east run crew how a person says I\'ll tie it for a cord that was burned, and was told a correction is a second knot. He cannot tie. He can carry.',
    brief: 'BEA: KADE LEFT THIS ON THE BENCH. ONE THREAD. FOR THE CRATE BY THE EAST DOOR.',
    after: ['LOG: KADE\'S THREAD IS IN THE CRATE AT THE EAST DOOR. HE DID NOT ASK AGAIN.'] },
 ] },
 { id: 'sealguns', name: 'THE SEAL\'S GUNS', giver: 'HALE', side: 'human', from: 2, repeat: true, steps: [
  { id: 'lancer', name: 'THE LONG SHOT', desc: 'RECORD: 10 SECONDS OF A SEAL LANCER AT WORK', pay: 200, goal: 'scan', at: 'sentry', kind: 'lancer', n: 10,
    why: 'Nine\'s wall gunners have never had a clear look at how a lancer winds up its shot, and Hale pays for footage they can learn from.',
    brief: 'HALE: FIND A LANCER. LET IT SEE YOU. KEEP THE CAMERA ON IT.',
    after: ['LOG: THE GUNNERS WATCHED THE LANCER FOOTAGE FOUR TIMES. NOBODY SPOKE.'] },
 ] },
 { id: 'pack', name: 'THE PACK', giver: 'IXIL', side: 'visitor', from: 2, repeat: true, steps: [
  { id: 'hounds', name: 'HOW THEY TURN', desc: 'RECORD: 10 SECONDS OF A SEAL HOUND AT THE HUNT', pay: 200, goal: 'scan', at: 'sentry', kind: 'hound', n: 10,
    why: 'The camp\'s pilots learned to read a field row by row, and Ixil wants the way the hounds close in written down the same way.',
    brief: 'IXIL: THE HOUNDS RUN IN PACKS. FILM HOW THEY TURN. DO NOT LET THEM CLOSE.',
    after: ['LOG: ILI DREW THE HOUND PACK\'S TURNS IN CORD. THEY TURN LIKE A ROW.'] },
 ] },
 { id: 'face', name: 'THE OTHER RIG', giver: 'OREN', side: 'both', from: 12, repeat: true, steps: [
  { id: 'face', name: 'IN FRAME', desc: 'RECORD: 6 SECONDS OF A RIG OF THE OTHER PEOPLE', pay: 400, goal: 'scan', at: 'rig', n: 6,
    why: 'Neither people has looked the other in the face. Oren pays for footage of the other side\'s rigs, and says it is for the gun board.',
    brief: 'OREN: FIND ONE OF THEIR RIGS. KEEP IT IN FRAME. FIRING IS YOUR BUSINESS.',
    after: ['LOG: OREN WATCHED THE FOOTAGE ALONE. HE SAID IT WAS FOR THE GUN BOARD.'] },
 ] },
 { id: 'meters', name: 'THE WATER TABLE', giver: 'HALE', side: 'human', from: 4, repeat: true, steps: [
  { id: 'meters', name: 'METER READINGS', desc: 'HOLD: 2 PUMP HOUSES FOR 8 SECONDS EACH, READING THEIR METERS', pay: 200, goal: 'hold', at: 'pumps', n: 2, t: 8,
    why: 'Nine digs its wells by guesswork. The pump house meters in the ruins still read the water table, and Hale wants the numbers.',
    brief: 'HALE: TWO PUMP HOUSES. STAND BY THE METERS TILL THEY SETTLE. THE CITY WILL HEAR.',
    after: ['LOG: WYN MARKED TWO NEW WELL SITES FROM THE METER READINGS.'] },
 ] },
 { id: 'survey', name: 'THE SHED SURVEY', giver: 'IXIL', side: 'visitor', from: 4, repeat: true, steps: [
  { id: 'survey', name: 'WHAT STILL TURNS', desc: 'HOLD: 2 MOTOR SHEDS FOR 8 SECONDS EACH, COUNTING WHAT STILL RUNS', pay: 200, goal: 'hold', at: 'sheds', n: 2, t: 8,
    why: 'Deck Four\'s fans wear out faster than the yard gives up motors. Ixil wants to know which sheds still have power to spare.',
    brief: 'IXIL: TWO MOTOR SHEDS. STAND AND COUNT WHAT STILL TURNS. THEY WILL HEAR YOU.',
    after: ['LOG: TWO SHEDS IN THE YARD STILL HAVE POWER. ILI COUNTED THE TURNS.'] },
 ] },
 { id: 'loop', name: 'THE LONG LOOP', giver: 'OREN', side: 'both', from: 16, repeat: true, steps: [
  { id: 'loop', name: 'ALL OF IT', desc: 'HOLD: ONE RELAY ROOM FOR 15 SECONDS, TAPPING ITS WHOLE LOOP', pay: 400, goal: 'hold', at: 'relay', n: 1, t: 15,
    why: 'One relay room repeats a message on a long loop. Oren wants all of it, start to end, in one sitting.',
    brief: 'OREN: ONE ROOM, ALL OF IT. FIFTEEN SECONDS. THE WHOLE CITY WILL SEE YOU.',
    after: ['LOG: OREN PLAYED THE LONG LOOP BACK TWICE. THEN HE ERASED IT.'] },
 ] },
 { id: 'filter', name: 'CLEAN WATER', giver: 'HALE', side: 'human', from: 6, repeat: true, steps: [
  { id: 'filter', name: 'AT THE SOURCE', desc: 'DELIVER: A FILTER CARTRIDGE TO A PUMP HOUSE AND FIT IT (5 SECONDS)', pay: 200, goal: 'leave', at: 'pumps', cargo: 'filter', n: 5,
    why: 'The pump houses in the ruins feed the north bay line. A fresh filter at the source saves Purifier 4 a week of work.',
    brief: 'HALE: TAKE THE CARTRIDGE IN. FIT IT AT ANY PUMP HOUSE. IT RATTLES. THEY\'LL HEAR.',
    after: ['LOG: THE NORTH BAY LINE RAN CLEARER TODAY. WYN TESTED IT ONCE.'] },
 ] },
 { id: 'splice', name: 'THE YARD LINE', giver: 'IXIL', side: 'visitor', from: 6, repeat: true, steps: [
  { id: 'splice', name: 'A LIVE FEED', desc: 'DELIVER: A SPLICE KIT TO A MOTOR SHED AND WIRE IN A FEED (5 SECONDS)', pay: 200, goal: 'leave', at: 'sheds', cargo: 'splice', n: 5,
    why: 'The camp taps the yard\'s last live line for the cold store. A spliced feed at a motor shed keeps the tap alive another season.',
    brief: 'IXIL: THE SPLICE KIT GOES TO A MOTOR SHED. WIRE IT IN. WORK FAST.',
    after: ['LOG: THE COLD STORE\'S TAP HELD ALL NIGHT. ILI SLEPT.'] },
 ] },
 { id: 'repeater', name: 'THE REPEATER', giver: 'OREN', side: 'both', from: 20, repeat: true, steps: [
  { id: 'repeater', name: 'NOBODY STANDS THERE', desc: 'DELIVER: A REPEATER TO A RELAY ROOM AND WIRE IT (5 SECONDS)', pay: 200, goal: 'leave', at: 'relay', cargo: 'repeater', n: 5,
    why: 'Oren wants the relay rooms to talk to the north mast without anyone standing in them.',
    brief: 'OREN: PUT THE REPEATER IN A RELAY ROOM. THEN NOBODY HAS TO STAND THERE AGAIN.',
    after: ['LOG: THE NORTH MAST HEARS A RELAY ROOM NOW. OREN LISTENS AT NIGHT.'] },
 ] },
 { id: 'prime', name: 'A TRUE PUMP', giver: 'HALE', side: 'human', from: 10, repeat: true, steps: [
  { id: 'prime', name: 'PRIME IT', desc: 'GUARD: A PUMP HOUSE FOR 30 SECONDS WHILE ITS PUMP PRIMES', pay: 200, goal: 'escort', at: 'pumps', n: 30,
    why: 'Before Nine takes a pump house apart, Dov wants its pump run once in place, to know it is worth the carry.',
    brief: 'HALE: PRIME A PUMP HOUSE. IT\'S LOUD. THE SEAL WILL COME. KEEP IT RUNNING.',
    after: ['LOG: THE PUMP HOUSE RAN THIRTY SECONDS. DOV SAYS THAT ONE IS WORTH THE CARRY.'] },
 ] },
 { id: 'spin', name: 'UNDER LOAD', giver: 'IXIL', side: 'visitor', from: 10, repeat: true, steps: [
  { id: 'spin', name: 'SPIN IT UP', desc: 'GUARD: A MOTOR SHED FOR 30 SECONDS WHILE ITS MOTOR SPINS UP', pay: 200, goal: 'escort', at: 'sheds', n: 30,
    why: 'A motor that has stood for years may not turn. Ixil wants each one run under load before a rig risks the carry.',
    brief: 'IXIL: SPIN UP A SHED\'S MOTOR. THE SEAL HEARS EVERYTHING. KEEP THEM OFF IT.',
    after: ['LOG: THE SHED MOTOR TURNED FOR THIRTY SECONDS. DECK FOUR WANTS IT.'] },
 ] },
 { id: 'send', name: 'THE MESSAGE', giver: 'OREN', side: 'both', from: 24, repeat: true, steps: [
  { id: 'send', name: 'KEEP IT SENDING', desc: 'GUARD: A RELAY ROOM FOR 30 SECONDS WHILE OREN\'S MESSAGE GOES OUT', pay: 400, goal: 'escort', at: 'relay', n: 30,
    why: 'Oren has a message he wants sent from the relay rooms, not the mast. He will not say to whom.',
    brief: 'OREN: THE ROOM SENDS FOR THIRTY SECONDS. THE SEAL WILL HEAR IT. KEEP IT SENDING.',
    after: ['LOG: THE RELAY ROOM SENT OREN\'S MESSAGE. NO ANSWER YET.'] },
 ] },
 { id: 'knot', name: 'A NAME IN KIND', giver: 'JUNO', side: 'human', from: 12, steps: [
  { id: 'knot', name: 'THE OLD FRAME', desc: 'DELIVER: JUNO\'S CORD TO THE OLD FRAME AND TIE IT (4 SECONDS)', pay: 200, goal: 'leave', at: 'wreck', cargo: 'jcord', n: 4,
    why: 'Juno found her own name woven into a Visitor wreck. She has learned enough of the knot to answer in kind, and does not want Kade to see her rig do it.',
    brief: 'BEA: JUNO SENT THIS FROM THE WEST WALL. A NAME IS TIED IN IT. THE OLD FRAME.',
    after: ['LOG: THESSA\'S NAME IS TIED ON THE OLD FRAME NOW. A HUMAN KNOT, TIED WRONG.'] },
 ] },
 { id: 'letter', name: 'THE LETTER', giver: 'IXIL', side: 'visitor', from: 16, steps: [
  { id: 'letter_1', name: 'THE DEED LEDGER', desc: 'RETRIEVE: CARROW SAVINGS\' DEED LEDGER (CRACK THE VAULT) AND GET IT OUT', pay: 400, goal: 'fetch', at: 'vault', cargo: 'ledger',
    why: 'Ixil means to write to the families who hold the hills, and has no names to write to. Carrow Savings held the papers on every hill farm.',
    brief: 'IXIL: THE BANK KEPT THE NAMES OF WHO HOLDS THE HILLS. WE WILL USE THEM TO WRITE.',
    after: ['LOG: THE LEDGER BOUNDS EVERY HILL FARM BY A CREEK. IXIL ASKED EACH NAME TWICE.'] },
  { id: 'letter_2', name: 'IN THE CAB', desc: 'GUARD: THE HAULER FOR 30 SECONDS. IXIL\'S LETTER RIDES IN ITS CAB', pay: 200, goal: 'escort', at: 'hauler', n: 30,
    why: 'The one thing that goes from the wall to Nine every week is the truck. Ixil has had a letter to the hill families put in its cab, in the wall\'s English.',
    brief: 'IXIL: THE LETTER IS IN THE CAB. THE TRUCK TAKES IT TO NINE. IT IS PAPER ONLY.',
    after: ['LOG: NINE\'S TRUCK CAME BACK TO THE WALL EMPTY. THE LETTER WAS NOT IN THE CAB.', 'IXIL: IT IS READ, OR IT IS BURNED. THE ANSWER IS FURTHER DOWN THE CORD.'] },
 ] },
 { id: 'sky', name: 'THE SKY CAMERA', giver: 'SEF', side: 'both', from: 16, steps: [
  { id: 'sky', name: 'TURN IT UP', desc: 'HOLD: A RELAY ROOM FOR 10 SECONDS, TURNING A GUN CAMERA UP FOR SEF', pay: 200, goal: 'hold', at: 'relay', n: 1, t: 10,
    why: 'Sef has not been outside since he crossed from the east run. The relay rooms still feed the wall guns\' sky cameras, and he asked to see what they see.',
    brief: 'SEF: THE WALL GUNS STILL WATCH THE SKY. TURN ONE CAMERA UP FOR ME. A WHILE.',
    after: ['LOG: SEF WATCHED THE SKY FEED THROUGH THE GLASS. THE EMBER CROSSED IT ONCE.', 'SEF: YOU ARE NOT NEITHER. ONE OF US RAISED YOU, AND FOUR OF THEM.'] },
 ] },
 { id: 'births', name: 'THE BOOK OF BIRTHS', giver: 'NELL', side: 'human', from: 20, steps: [
  { id: 'births_1', name: 'A DRY WEEK', desc: 'GUARD: THE HAULER FOR 30 SECONDS, SO THE ROAD STAYS OPEN FOR NELL\'S TRUCK', pay: 200, goal: 'escort', at: 'hauler', n: 30,
    why: 'Nell lost two at the north bay in dry weeks this year. When the truck does not get through, the birth room boils rain.',
    brief: 'NELL: HALE SAYS YOU SEE TRUCKS THROUGH. SEE MINE THROUGH. I HAVE A GIRL DUE.',
    after: ['LOG: THE TRUCK REACHED THE NORTH BAY. NELL WROTE A NAME IN THE BOOK.'] },
  { id: 'births_2', name: 'THE BIRTH ROOM PUMP', desc: 'RETRIEVE: A PUMP IMPELLER FOR THE BIRTH ROOM, FROM THE RUINS\' PUMP HOUSES', pay: 200, goal: 'fetch', at: 'pumps', cargo: 'impeller',
    why: 'The birth room\'s pump is the oldest at the north bay, and Dov keeps it for last because it serves the fewest. Nell counts differently.',
    brief: 'NELL: DOV SAYS THE BIRTH ROOM CAN WAIT FOR AN IMPELLER. IT CAN\'T. BRING ME ONE.',
    after: ['LOG: DOV FITTED THE BIRTH ROOM\'S IMPELLER HIMSELF. NELL WATCHED HIM DO IT.', 'NELL: THE BOOK HAS ONE BIRTH THAT ISN\'T NINE\'S. FIFTH YEAR. AT YOUR MAST.'] },
 ] },
 { id: 'bench', name: 'YETH\'S BENCH', giver: 'YETH', side: 'visitor', from: 24, steps: [
  { id: 'bench_1', name: 'A MOTOR TO OPEN', desc: 'RETRIEVE: A FAN MOTOR FROM THE YARD\'S MOTOR SHEDS, FOR YETH\'S BENCH', pay: 200, goal: 'fetch', at: 'sheds', cargo: 'motor',
    why: 'Yeth\'s row is one of three that hold the craft of the air-plants. She wants a motor of her own to open in front of the children, so the craft is in more hands than three rows.',
    brief: 'IXIL: YETH WANTS A MOTOR TO OPEN IN FRONT OF THE CHILDREN. IT IS NOT FOR A FAN.',
    after: ['LOG: YETH OPENED THE MOTOR ON DECK FOUR. ILI HELD EVERY SCREW.'] },
  { id: 'bench_2', name: 'BY EAR', desc: 'GUARD: A MOTOR SHED FOR 30 SECONDS, SO DECK FOUR CAN HEAR ONE RUN', pay: 200, goal: 'escort', at: 'sheds', n: 30,
    why: 'Yeth says a motor is learned by ear. She wants one run under load on the link, so the children on Deck Four hear what a sound one sounds like.',
    brief: 'IXIL: YETH WANTS THE CHILDREN TO HEAR ONE RUN. KEEP IT RUNNING. KEEP THEM OFF.',
    after: ['LOG: DECK FOUR LISTENED TO A SHED MOTOR TURN FOR THIRTY SECONDS. ILI HUMMED IT.'] },
 ] },
 { id: 'ninth', name: 'THE NINTH NIGHT', giver: 'OREN', side: 'both', from: 28, steps: [
  { id: 'ninth_1', name: 'THE GATE PHONES', desc: 'HOLD: A RELAY ROOM FOR 10 SECONDS, READING BACK ITS GATE-PHONE LOG', pay: 200, goal: 'hold', at: 'relay', n: 1, t: 10,
    why: 'The relay rooms logged every call from Carrow\'s inside phones in the first weeks. Oren wants the ninth night read back, and will not read it himself.',
    brief: 'OREN: THE RELAYS LOGGED THE GATE PHONES. READ ME THE NINTH NIGHT. ONLY THAT.',
    after: ['LOG: THE RELAY HAS ONE CALL FOR NIGHT +9. WEST GATE. ANSWERED AT THE MAST.', 'OREN: THE BOOK SAYS UNANSWERED, EVERY NIGHT. NOT THAT ONE.'] },
  { id: 'ninth_2', name: 'ON THE HOOK', desc: 'DELIVER: THE BOARD\'S OLD HANDSET TO A RELAY ROOM AND HANG IT UP (4 SECONDS)', pay: 400, goal: 'leave', at: 'relay', cargo: 'handset', n: 4,
    why: 'Oren has kept the board\'s old handset in a drawer since the ninth night. He wants it back on the line it came from, and has not said why.',
    brief: 'OREN: TAKE IT IN. PUT IT ON THE HOOK. I WON\'T BE PICKING IT UP AGAIN.',
    after: ['OREN: A WOMAN AT THE WEST GATE ASKED ME TO SEND THE LIFT.', 'OREN: I SAID THE ACT FORBADE IT. SHE SAID ALL RIGHT. THANK YOU. AND HUNG UP.', 'LOG: OREN ATE LAST. THEN HE WASHED UP FOR EVERYONE.'] },
 ] },
];
// contract cargo: what it's called on the HUD and how many bag slots it takes (quiet: a favor carried for one
// person, not something any crew would take: it isn't shown on the other rigs' maps)
const CARGO = {
  recorder: { name: 'EXIT FOUR RECORDER', slots: 4, color: '#c8bca0' },
  manifest: { name: 'CACHE MANIFEST', slots: 1, color: '#f0e0b0' },
  impeller: { name: 'PUMP IMPELLER', slots: 2, color: '#7fc8ff' },
  motor: { name: 'FAN MOTOR', slots: 2, color: '#8ce36a' },
  cord: { name: 'THESSA\'S CORD', slots: 1, color: '#d8a0ff', quiet: true },
  thread: { name: 'KADE\'S THREAD', slots: 1, color: '#ff9a5a', quiet: true },
  filter: { name: 'FILTER CARTRIDGE', slots: 2, color: '#7fc8ff' },
  splice: { name: 'SPLICE KIT', slots: 1, color: '#8ce36a' },
  repeater: { name: 'RELAY REPEATER', slots: 2, color: '#7fe0ff' },
  ledger: { name: 'DEED LEDGER', slots: 2, color: '#e0c890' },
  jcord: { name: 'JUNO\'S CORD', slots: 1, color: '#ffc0a0', quiet: true },
  handset: { name: 'BOARD HANDSET', slots: 1, color: '#c8c8c8', quiet: true },
};
const actOf = relics => ACTS.reduce((a, x) => (relics >= x.from ? x : a), ACTS[0]);
const HAULER_DOWN = 'LOG: SOMEONE DOWNED THE HAULER ON THE ROAD. BOTH BUYERS ASKED WHO.';

export { REMNANTS, ACTS, actOf, RELIC_NOTES, GUN_NOTES, MOD_NOTES, BOUNTIES, CONTRACTS, CARGO, HAULER_DOWN, BUYERS, LORE_SIDES, DOCUMENTS, docsForSet };
