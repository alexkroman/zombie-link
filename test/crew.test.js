// Crews: everyone who came in on one invite link drops in together, can't hurt each other, and shares what they pick up.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import * as G from '../src/server/world/index.js';

await G.init();
const g = G.createWorld({ withSeal: false, bots: 0, size: 4000 }); g.start();
const ok = (c, m) => test(m, () => assert.ok(c, m));
const park = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });

const a = g.addPlayer('A', false, [['crew', { code: 'abcd1234' }]]), b = g.addPlayer('B', false, [['crew', { code: 'abcd1234' }]]);
const c = g.addPlayer('C', false, [['crew', { code: 'zzzz9999' }]]), d = g.addPlayer('D', false);
ok(a.team && a.team === b.team, 'two people on one link are one crew');
ok(c.team && c.team !== a.team && !d.team, 'another link is another crew, and no link is no crew');
g.input(d, 'crew', { code: 'NOT OK!' });
ok(!d.team, 'a bad crew code is ignored');

g.input(a, 'launch', {}); g.update();
g.input(b, 'launch', {}); g.update();
ok(a.state === 'in' && b.state === 'in', 'both launch');
ok(Math.hypot(a.x - b.x, a.y - b.y) < 150, `a crewmate drops in next to the crew (${Math.round(Math.hypot(a.x - b.x, a.y - b.y))} apart)`);

// shots fly through a crewmate and hit whoever is behind them
g.input(c, 'launch', {}); g.input(d, 'launch', {}); g.update();
g.walls = []; g.crates = []; g.items = []; g.pads = [];
for (const p of [a, b, c, d]) { p.build = ''; p.hp = 100; p.ar = 0; }
const place = () => { park(a, 0, 0); park(b, 80, 0); park(d, 200, 0); park(c, -900, 900); };
place(); a.aimA = 0; a.trig = true;
for (let i = 0; i < 15; i++) { place(); g.update(); }
a.trig = false; a.aimA = null;
ok(b.hp === 100, 'a crewmate in the line of fire is not hurt');
ok(d.hp < 100, `the shot flies on through them to the rig behind (D hp ${d.hp | 0})`);

// a crate one crewmate opens pays every crewmate in the field
for (const p of [a, b, c, d]) { p.salvage = 0; p.hp = 100; }
g.crates = [{ x: 0, y: 0, open: false, t: 0 }];
for (let i = 0; i < 40; i++) { park(a, 0, 0); park(b, 900, 900); park(c, -900, 900); park(d, 900, -900); g.update(); }
ok(g.crates[0].open && a.salvage > 0, 'the crewmate at the crate gets its salvage');
ok(b.salvage === a.salvage, `the rest of the crew gets the same (${a.salvage} / ${b.salvage})`);
ok(c.salvage === 0 && d.salvage === 0, 'nobody outside the crew does');

// a relic picked up lands in every crewmate's bag too
g.items = [{ id: 9001, x: 0, y: 0, k: 'r', v: 'Old Map' }];
const r0 = b.relics.length;
for (let i = 0; i < 3; i++) { park(a, 0, 0); park(b, 900, 900); g.update(); }
ok(a.relics.includes('Old Map') && b.relics.length === r0 + 1, 'a relic one crewmate picks up is copied to the rest');

g.removePlayer(a); g.removePlayer(b);
const e = g.addPlayer('E', false, [['crew', { code: 'abcd1234' }]]);
ok(e.team > 0, 'a link whose crew has all left starts a crew again');
