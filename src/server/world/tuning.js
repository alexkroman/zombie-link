// The world's tuning table (overridable via TUNE='{"RIGS":20}', and SIZE via WORLD_SIZE) and world-level constants.
import { z } from 'zod';
import { ITEM_LIFE } from '../../shared/constants.js';

export const T = {
  // the world: one city, always running. People launch into it when they like and leave by extracting (or not)
  SIZE: 16000,          // the city is SIZE units on a side (a phone sees 800 across)
  RIGS: 20,             // rigs bots keep in a simulated city (the balance tools and tests, and the live city when WORLD_RIGS is set)
  LIVE_RIGS: 20,        // the live city's floor: bots fill the field up to this many rigs while few people are in it, and step out as people launch
  BOT_BACK: [6, 16],    // seconds before a bot that went down or got out launches again (if it's still wanted)
  BOT_HEAD: 0.85,       // a new bot's first launch starts up to this share of its BOT_LIFE already behind it, so a city's bots are at different stages of their runs (and don't all make for the pads together)
  BOT_HEAD_LOOT: 0.55,  // ...and carries salvage: this share of what it's out for (its greed), times how far into its run it starts
  BOT_LIFE: [600, 900], // a bot heads for a pad after this long in the city, whatever it carries
  SPAWN_CLEAR: 1800,    // a launch lands this far from every other rig where it can (over two screens: nobody sees you arrive), else as far as it finds
  RELAUNCH: 2,          // a person can launch again this long after going down or getting out
  CRATE_BACK: [90, 180], VAULT_BACK: [240, 420],   // an opened crate (vault) fills up again this long after (once nobody is near)
  ITEM_LIFE,            // loot left on the ground is gone after this long (150 s, shared with the phone, which shows your wreck that long)
  WARDEN_BACK: 480,     // the Warden is back this long after going down
  SHIFT: 600,           // the buyers put up new bounties this often
  PADS: { area: 64e6, warn: 20, open: [100, 170], gap: [4, 12] },   // a lift pad for every area units^2; announced warn s ahead, open a while, then it moves
  SLEEP: 1400,          // a sentry with no rig this close stands still (nobody's there to see it)
  ATTACKERS: 2,         // at most this many bots and sentries go after the same rig at once (one that shoots back always may)
  FEED_R: 2400,         // a kill, a lift or a vault is told to the phones this close to it
  BOT_LEAD: 0.5, BOT_ACQUIRE: 0.4, BOT_SPREAD: 0.06,   // bots aim like a decent human, not a machine
  BOT_CALM: [300, 480], CALM: { sight: 140, reach: 120, flee: 70 }, HUNT: { sight: 300, flee: 45 },
  CALM_BREAK: { min: 150, crate: 3, equip: 4, vault: 25, padOpen: 15, salvage: { hunter: 600, camper: 850, looter: 1100 } },
  STYLES: {
    hunter: { w: 3, calm: 0.5, flee: 35, chase: 6, hear: 600, greed: 1.4 },
    looter: { w: 4, calm: 1, flee: 60, chase: 0, hear: 0 },
    camper: { w: 2, calm: 0.8, flee: 45, chase: 2, hear: 350, camp: true },
  },
  COVER_AT: 60,
  // the Seal's squads (squad.js): pressing in they hold at this share of their gun's range; a flanker goes this far round
  // (radians) from the squad's pinning gun, and counts as flanking past `flanked`; a rig with salvage this near a pad is
  // making a run for it, and a cutter stands up to `cut` along its way there; below `hurt` of its health a squad falls back
  // what a bot or sentry can see: all round within `near`; further off, within `cone` (radians either side) of where it
  // faces. A bot glances about when standing; a sentry looks round its post; being shot shows them who
  VIEW: { bot: { cone: 1.9, near: 170 }, watcher: { cone: 1.05, near: 100 }, hound: { cone: 1.4, near: 130 }, lancer: { cone: 0.9, near: 90 },
    mortar: { cone: 1.2, near: 110 }, warden: { cone: 1.3, near: 130 } },
  // the AI Director (director.js): damage taken /100 is intensity; past `peak` a rig gets a breather until it drains to
  // `calm` (it drains `drain` a second once it's gone `quiet` seconds unhurt): no new fights picked with it; over `hush`
  // its lift is hushed (the Seal doesn't come running for it). Alone `lonely` seconds, a free bot `send` units off is
  // drawn to loot round it for up to `drift` s (loot counts `pull` x its distance from the rig as further off), until
  // it's within `met`. `bots`: in a city of only bots it paces the bots, a bot lonely after this many s alone (later than a
  // person: a bot drawn to another is a fight, and each costs a run, so a bot-only city sends company more sparingly)
  DIRECTOR: { peak: 0.6, calm: 0.25, hush: 0.35, drain: 0.05, quiet: 4, lonely: 25, send: [500, 3000], drift: 45, pull: 0.8, met: 350, bots: 60 },
  // danger on the navigation mesh (navareas.js): the ground within `postR` of a live sentry's post, and within `hotR` of
  // where a rig went down (for `downed` s), costs this much per
  // unit to path across, against open ground's 1, by way of playing (job: a bot out to down sentries)
  AVOID: { postR: 240, hotR: 140, downed: 20,
    costs: { hunter: { post: 1.6, hot: 1.2 }, looter: { post: 4, hot: 5 }, camper: { post: 3, hot: 3 }, job: { post: 1, hot: 2 } } },
  // a bot's memory (what it has seen or heard): a rig's record fades after `rig` s, a sentry's after `sentry`; within
  // `near` and the last `wary` s it counts as a threat (a fresher one more); loot within `post` of a sentry it has seen
  // counts as `postShun` x BURNT.shun further off
  MEMORY: { rig: 12, sentry: 60, near: 380, wary: 6, post: 220, postShun: 0.5 },
  // a bot's choices (utility scoring): the act it's doing scores `loyal` more, and `fresh` more again for its first
  // `commit` seconds (so it sees a choice through a moment before changing its mind)
  UTILITY: { loyal: 0.08, fresh: 0.2, commit: { flee: 1.5, extract: 2.5, fight: 0.8, hunt: 1.5, camp: 2 } },
  SQUAD: { press: 0.45, flankA: 1.7, flanked: 1.1, runner: 700, cut: 150, hurt: 0.4 },
  // where the Seal hurt a bot it remembers for `memory` s, and loot within `wide` of there counts as up to `shun` units further off
  BURNT: { memory: 60, wide: 380, shun: 450 },
  // a bot notices a shell's ring `react` s after it shows (its own, picked at launch), `fight` s later mid-fight, then walks out
  RINGS: { react: [0.25, 0.6], fight: 0.45 },
  // personal space: sentries spawn at least `sentry` apart round a post and drift apart when closer; a moving bot steers
  // round another rig closer than `bot` that it isn't fighting (w: how hard, against its way at 1). Bodies alone only part at touching
  SPACE: { sentry: 80, pack: 40, w: 0.9 },   // pack: sentries holding the same post (a hound pack) keep this much
  VS_HUMAN: { acquire: 0.75, spread: 0.1, calmSight: 90, crit: 0.6 },
  CRATE_SALVAGE: [11, 23],
  CRATE_AREA: 160000,
  FILL: 0.16,
  COVER: [240, 5],
  VAULT_SHARE: 0.065, VAULT_TIME: 4, VAULT_SALVAGE: [26, 52], VAULT_BIAS: 0.5,
  DMG: 4,               // every rig's gun hits this many times its table damage (fights land near Destiny's and Marathon's pace)
  SEAL_DMG: 2.6,        // the Seal's guns and shells: kept apart, so faster rig fights don't make a sentry a one-shot (a lancer's bolt is 22 x this).
                        // (Lower since the dash went: nobody can burst out of a ring or a beam any more)
  BOT_GREED: [1350, 1800],
  BOT_CONTRACT: 0.15,   // how often a bot takes a contract step instead of one of the three bounties (each step weighs this much against a bounty's 1)
  SEAL: { per: 0.7, hp: 280, speed: 0.62, patrol: 0.6, sight: 300, hear: 650, vault: 900, call: 1300, respond: 0.3, acquire: 0.5, guard: 140, leash: 450,
    W: { range: 280, dmg: 5.5, rate: 1.6, spread: 0.06, speed: 650, hold: 0.6, mag: 8, reload: 2.2 }, salvage: [27, 45], respawn: 45, coreChance: 0.105, answer: 60, link: 650, rally: 4, retreat: 0.35 },
  // the Seal's kinds (SENTRY_KINDS): each overrides SEAL's numbers (and its gun's). w: share of the Seal's posts; pack: how many hold a post.
  // A sentry that sees a rig calls the others within SEAL.link; a hurt one backs off toward its post.
  // Each kind has a pattern of its own, and every big move shows before it lands (a beam, a cone, a ring):
  //   watcher: bursts of `burst.n` with a rest between; after every `fan.every` bursts it stops and sweeps a fan of slow bolts
  //   hound: one of a pack at a time crouches (`pounce.charge`), lunges down the line it showed and fires at the end of it
  //   lancer: after a shot it sidesteps to a new angle; `double.p` of the time a quick, weaker second shot follows
  //   mortar: its salvos go round: a bracket (one on you, one either side across your way), then one on you and one where
  //   you're heading, then a line of them walking through you. It leads a moving rig, and shells what other sentries see
  SENTRIES: {
    watcher: { w: 5, pack: [1, 1], burst: { n: 3, gap: 0.15, rest: 1.5 },
      fan: { every: 3, charge: 0.8, turn: 2.2, n: 5, gap: 0.16, rest: 1.2, W: { range: 300, dmg: 4, rate: 1, spread: 0.01, speed: 520 } },
      // the flare (after Helldivers 2's bot flares): a watcher that spots a rig stands still `charge` s with its flare
      // showing, then fires it. `stagger` damage in that time, losing sight, or going down stops it. A flare calls
      // every sentry within `r` (not just SEAL.link) to the rig; if fewer than `few` come or are on it, a drop of `drop`
      // sentries lands `near` off it `land` s later (its rings show first), stays `stay` s, and pays `pay` x salvage, no
      // core. At most one flare every `every` s per watcher and per `area`, and at most `max` dropped sentries in the
      // city. Bots within `seen` see where it went up (hunters go, looters path round it for `lit` s)
      flare: { charge: 1.3, stagger: 70, r: 1400, few: 2, drop: 2, near: [240, 380], land: 3, stay: 45, pay: 0.5, every: 35, area: 900, max: 8, seen: 1400, lit: 8, hot: 300 } },
    hound: { w: 2, pack: [2, 3], hp: 110, speed: 0.95, patrol: 0.7, sight: 280, hear: 550, acquire: 0.25, guard: 110, leash: 650, flank: 95,
      pounce: { within: 200, min: 70, charge: 0.55, turn: 0.8, speed: 3.2, steps: 9, cd: [5, 8] },
      W: { range: 150, dmg: 3.5, pellets: 4, rate: 1.1, spread: 0.2, speed: 620, hold: 0.5, mag: 3, reload: 1.8 }, salvage: [12, 21], coreChance: 0.04 },
    lancer: { w: 2, pack: [1, 1], hp: 170, speed: 0.5, sight: 390, hear: 600, acquire: 0.2, guard: 70, leash: 380, keep: 230, charge: 1, turn: 1.6,
      double: { p: 0.3, charge: 0.4, dmg: 0.45, rest: 0.8 }, shift: 1.1,
      W: { range: 380, dmg: 22, rate: 0.45, spread: 0.006, speed: 1400, hold: 0.85, mag: 1, reload: 1.4 }, salvage: [36, 55], coreChance: 0.14 },
    mortar: { w: 1, pack: [1, 1], hp: 380, speed: 0.3, patrol: 0.4, sight: 300, hear: 900, acquire: 0.3, guard: 50, leash: 280,
      lob: { range: 560, min: 150, r: 84, dmg: 15, delay: 1.35, every: 2.6, memory: 6, scatter: 45, salvo: 1.3, pair: 0.25, lead: 0.6, line: { n: 3, step: 80, gap: 0.3 },
        bracket: { spread: 1.3, r: 0.9, after: 0.2 } },
      W: { range: 170, dmg: 5, rate: 1.4, spread: 0.08, speed: 600, hold: 0.8, mag: 6, reload: 2.4 }, salvage: [46, 72], coreChance: 0.19 },
  },
  WARDEN: { hp: 520, speed: 0.48, patrol: 0.55, sight: 340, hear: 750, vault: 1100, call: 1000, acquire: 0.45, guard: 160, leash: 520,
    W: { range: 310, dmg: 7, pellets: 2, rate: 1.15, spread: 0.08, speed: 620, hold: 0.65, mag: 6, reload: 2.5 }, salvage: [39, 59],
    // the Warden's fight, in three phases by its health (phases: the shares where the next begins). On top of its gun it
    // takes a turn at a pattern every `every` seconds (x rage in the last phase): 1 the lance, a charged beam that goes
    // through rigs; 2 and a barrage, a line of shells walking through where you stand; 3 and a cage, a ring of shells
    // round you with one more in the middle after, and its hounds, once. Come within slam.within and it slams the ground
    pattern: { phases: [0.66, 0.33], first: 2.5, every: [5.5, 7.5], rage: 0.7,
      lance: { charge: 1.25, turn: 1.3, W: { range: 400, dmg: 19, rate: 1, spread: 0.004, speed: 1500, pierce: 3 } },
      barrage: { n: 5, step: 75, gap: 0.3, r: 60, dmg: 12, delay: 1.4 },
      cage: { n: 6, ring: 105, r: 56, dmg: 12, delay: 1.4, mid: { r: 70, dmg: 16, after: 0.7 } },
      slam: { within: 105, r: 125, dmg: 16, delay: 1.1, cd: 5 },
      hounds: { n: 2, life: 75 } } },
  BOT_LADDER: [   // bots launch as players some days in, with what they'd own (ladder.js); w: share of launches
    {day: 1, w: 0.125, plate: 0, energy: 0, rig: 0, mk: 0, builds: 0, sets: 0, carry: 0.15, mods: 0},
    {day: 2, w: 0.05, plate: 4, energy: 1, rig: 2, mk: 0, builds: 0, sets: 0, carry: 0.35, mods: 0.5},
    {day: 3, w: 0.064, plate: 6, energy: 1, rig: 2, mk: 1, builds: 0, sets: 0, carry: 0.7, mods: 0.5},
    {day: 5, w: 0.047, plate: 7, energy: 1, rig: 3, mk: 3, builds: 1, sets: 1, carry: 0.7, mods: 1},
    {day: 7, w: 0.057, plate: 8, energy: 2, rig: 4, mk: 3, builds: 1, sets: 2, carry: 0.7, mods: 1},
    {day: 10, w: 0.062, plate: 10, energy: 3, rig: 6, mk: 3, builds: 2, sets: 4, carry: 0.7, mods: 1},
    {day: 14, w: 0.088, plate: 10, energy: 4, rig: 7, mk: 3, builds: 4, sets: 5, carry: 0.7, mods: 1.5},
    {day: 21, w: 0.092, plate: 10, energy: 5, rig: 8, mk: 4, builds: 6, sets: 8, carry: 0.7, mods: 1.5},
    {day: 30, w: 0.231, plate: 10, energy: 5, rig: 8, mk: 6, builds: 6, sets: 9, carry: 0.7, mods: 1.5},
    {day: 60, w: 0.182, plate: 10, energy: 5, rig: 8, mk: 6, builds: 6, sets: 9, carry: 0.7, mods: 1.5},
  ],
  GEAR_CHANCE: 0.10,
  MAT_CHANCE: 0.18,
  MOD_CHANCE: 0.06,
};

const tuneShape = Object.fromEntries(Object.entries(T).map(([k, v]) => [k,
  typeof v === 'number' ? z.number().finite() : typeof v === 'boolean' ? z.boolean() : Array.isArray(v) ? z.array(z.any()) : z.record(z.string(), z.any())]));
const tune = z.object(tuneShape).partial().strict().parse(JSON.parse(process.env.TUNE || '{}'));
Object.assign(T, tune);
if (process.env.WORLD_SIZE) T.SIZE = +process.env.WORLD_SIZE;
if (process.env.WORLD_RIGS) T.RIGS = +process.env.WORLD_RIGS;

export const CALL_ARM = 1;
export const SEARCH_TIME = 1;
export const SEARCH_R = 80;
export const PICKUP_R = 64;
export const GRAB = 72;
export const asBot = t => t.bot;
export const COLORS = ['#4da6ff', '#ff5c5c', '#ffd23f', '#c77dff', '#3ddbd9', '#ff9f1c', '#ff6fb5', '#8ce36a', '#e8e0c8'];
export const BOT_NAMES = ['Rook', 'Vex', 'Kade', 'Juno', 'Pike', 'Moss', 'Wren', 'Sable', 'Ash', 'Ixil', 'Oro', 'Thessa', 'Quill', 'Ume', 'Hesh'];
// the navigation mesh's settings (nav-worker.js builds with the same ones): tiled, so a city of any size builds
export const NAV = {
  cs: 6, ch: 2, walkableRadius: 2, walkableHeight: 5, walkableClimb: 1, walkableSlopeAngle: 45, tileSize: 128,
  maxEdgeLen: 200, maxSimplificationError: 1.3, minRegionArea: 4, mergeRegionArea: 20, maxVertsPerPoly: 6, detailSampleDist: 6, detailSampleMaxError: 1,
};
