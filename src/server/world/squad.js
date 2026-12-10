// The Seal's squads: goal-oriented action planning (after F.E.A.R.'s planner), small enough to run for every squad a
// couple of times a second. A squad is the sentries on one rig. Each re-plan reads facts off the world (is the rig
// pinned by a gun with sight of it? flanked? being shelled? is its way out cut off? is the squad badly hurt?), picks a
// goal, and searches for the cheapest run of actions that gets from the facts to the goal. Each action hands out a
// role (pin, flank, shell, cut, press, fall); index.js moves each sentry by its role. As facts come true the next plan
// moves on (pin and flank first, then press in), so a squad's tactics play out without a script.
//
// facts: pinned, flanked, shelled, cut, safe (all booleans); the goal facts: down (the rig), safe (the squad)
// crew: what the squad has to work with: { size, gunners, hounds, mortars, runner, hurt }
export const ACTIONS = [
  { name: 'pin', role: 'pin', can: c => c.gunners > 0, pre: {}, post: { pinned: true }, cost: 1 },
  { name: 'shell', role: 'shell', can: c => c.mortars > 0, pre: {}, post: { shelled: true }, cost: 1 },
  { name: 'flank', role: 'flank', can: c => c.size - c.mortars >= 2, pre: { pinned: true }, post: { flanked: true }, cost: 2 },
  { name: 'cut', role: 'cut', can: c => c.runner && c.size - c.mortars >= 2, pre: {}, post: { cut: true }, cost: 1 },
  { name: 'press-flanked', role: 'press', can: () => true, pre: { pinned: true, flanked: true }, post: { down: true }, cost: 1 },
  { name: 'press-shelled', role: 'press', can: () => true, pre: { pinned: true, shelled: true }, post: { down: true }, cost: 1 },
  { name: 'rush', role: 'press', can: () => true, pre: {}, post: { down: true }, cost: 6 },
  { name: 'fall', role: 'fall', can: c => c.hurt, pre: {}, post: { safe: true }, cost: 1 },
];

export function goalOf(crew) {
  if (crew.hurt) return { safe: true };
  return crew.runner ? { down: true, cut: true } : { down: true };
}

const holds = (facts, want) => Object.keys(want).every(k => !!facts[k] === want[k]);

// the cheapest run of actions from `facts` to `goal` with this crew (uniform-cost search over fact sets; each action at
// most once), or [] when the goal already holds, or null when nothing gets there
export function plan(facts, goal, crew, actions = ACTIONS, maxDepth = 5) {
  const open = [{ facts: { ...facts }, steps: [], cost: 0 }], seen = new Set();
  const key = f => Object.keys(f).filter(k => f[k]).sort().join(',');
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i].cost < open[bi].cost) bi = i;
    const n = open.splice(bi, 1)[0];
    if (holds(n.facts, goal)) return n.steps;
    const k = key(n.facts) + '|' + n.steps.length; if (seen.has(k) || n.steps.length >= maxDepth) continue; seen.add(k);
    for (const a of actions) {
      if (n.steps.includes(a) || !a.can(crew) || !holds(n.facts, a.pre) || holds(n.facts, a.post)) continue;
      open.push({ facts: { ...n.facts, ...a.post }, steps: [...n.steps, a], cost: n.cost + a.cost });
    }
  }
  return null;
}

// who does what: the plan's roles over the squad. members: [{ id, kind ('watcher' | 'hound' | 'lancer' | 'mortar' |
// 'warden'), sight (has the rig in sight), d (how far from it), cutD (how far from where it would get out) }].
// Mortars shell; one gun with sight pins (the nearest); hounds and the other guns flank; the one nearest the way out
// cuts it off; once the plan says press, all but the mortars close in; falling back, everyone does (mortars cover)
export function roles(steps, members) {
  const out = new Map(), has = r => steps.some(a => a.role === r);
  if (has('fall')) { for (const m of members) out.set(m.id, m.kind === 'mortar' ? 'shell' : 'fall'); return out; }
  const press = has('press') && !has('pin') && !has('flank');   // (the plan's last step is the press: everyone in)
  const guns = members.filter(m => m.kind !== 'mortar');
  for (const m of members) if (m.kind === 'mortar') out.set(m.id, 'shell');
  if (press) { for (const m of guns) out.set(m.id, 'press'); return out; }
  if (has('cut')) {
    const c = guns.filter(m => m.cutD !== undefined).sort((a, b) => a.cutD - b.cutD)[0];
    if (c) out.set(c.id, 'cut');
  }
  const free = guns.filter(m => !out.has(m.id));
  const pinner = free.filter(m => m.kind !== 'hound').sort((a, b) => (b.sight - a.sight) || (a.d - b.d))[0] || free.sort((a, b) => a.d - b.d)[0];
  if (pinner) out.set(pinner.id, has('pin') || has('flank') ? 'pin' : 'press');
  for (const m of free) if (!out.has(m.id)) out.set(m.id, has('flank') ? 'flank' : has('pin') ? 'pin' : 'press');
  return out;
}
