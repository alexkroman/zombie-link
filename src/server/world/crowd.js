// Local avoidance between everything moving in the city (rigs and sentries), with Detour's crowd (recast-navigation).
// Each unit still moves itself (physics.js); every tick the crowd is told where each one is and either which way it
// wants to go (velocity mode) or where it's going (a move target: the crowd finds the path, keeps a corridor along it,
// smooths it as it goes and re-plans round whatever's in the way). It answers with the way to go, bent round the
// others (velocity obstacles, plus a little separation), and for a unit with a target the next corner of its path.
// A unit standing still is still an obstacle to the rest.
const ANTICIPATE = 1, AVOID = 2, SEPARATE = 4, VIS = 8, TOPO = 16;   // dtCrowd update flags

// filters: how each of the crowd's search filters prices the city's areas (navareas.js), by a unit's `filter` index
export function makeCrowd(Recast, navMesh, { radius, speed, max = 400, range = 8, separation = 1.2, filters = [], filterFor = null }) {
  const crowd = new Recast.Crowd(navMesh, { maxAgents: max, maxAgentRadius: radius * 2 });
  filters.forEach((c, i) => filterFor(Recast, c, crowd.getFilter(i)));
  const agents = new Map(), goals = new Map();   // unit -> agent; agent -> the target it was given
  const params = (s, f) => ({ radius, height: 4, maxAcceleration: s * 40, maxSpeed: s, collisionQueryRange: radius * range,
    pathOptimizationRange: radius * 30, separationWeight: separation, updateFlags: ANTICIPATE | AVOID | SEPARATE | VIS | TOPO, obstacleAvoidanceType: 3, queryFilterType: f || 0 });
  const at = u => ({ x: u.x, y: 0, z: u.y });

  // units: everything in the field this tick, each with {x, y}, `want` {x, y, s}: its way (a unit vector or zero) and its
  // pace (units/s), and maybe `navGoal` {x, y}: where it's going (then the crowd paths it there, with search filter
  // `filter`). Afterwards each unit's `avoid` is {x, y}: the way to go, bent round the others, at the same scale as its
  // want (or null where the crowd can't say: off the mesh, or a unit that doesn't want to move); and `corner`: for a unit
  // with a goal, the next corner of the crowd's path there (null when it has none)
  function step(units, dt) {
    const live = new Set(units);
    for (const [u, a] of agents) if (!live.has(u)) { crowd.removeAgent(a); agents.delete(u); goals.delete(a); }
    for (const u of units) {
      const w = u.want, s = Math.max(1, w.s);
      let a = agents.get(u);
      if (!a) {
        if (agents.size >= max) continue;
        a = crowd.addAgent(at(u), params(s, u.filter)); agents.set(u, a);
      } else {
        const p = a.position();
        if (Math.abs(p.x - u.x) + Math.abs(p.z - u.y) > 3) { a.teleport(at(u)); goals.delete(a); }   // (it moved itself; the crowd follows, and is given its target again)
        if (a.maxSpeed !== s) a.maxSpeed = s;
        if (a.queryFilterType !== (u.filter || 0)) a.queryFilterType = u.filter || 0;
      }
      const g = u.navGoal, had = goals.get(a);
      if (g) { if (!had || Math.abs(had.x - g.x) + Math.abs(had.y - g.y) > 16) { a.requestMoveTarget(at(g)); goals.set(a, { x: g.x, y: g.y }); } }
      else { if (had) { a.resetMoveTarget(); goals.delete(a); } a.requestMoveVelocity({ x: w.x * w.s, y: 0, z: w.y * w.s }); }
    }
    crowd.update(dt);
    for (const u of units) {
      const a = agents.get(u), w = u.want;
      u.avoid = null; u.corner = null;
      if (!a || a.state() !== 1) continue;
      if (u.navGoal) { const c = a.corners(); if (c.length) u.corner = { x: c[0].x, y: c[0].z }; }
      if (!(w.x || w.y)) continue;
      const v = a.velocity(), l = Math.hypot(v.x, v.z), m = Math.hypot(w.x, w.y);
      if (l > 1e-3) u.avoid = { x: v.x / l * m * Math.min(1, l / (w.s * 0.5)), y: v.z / l * m * Math.min(1, l / (w.s * 0.5)) };
    }
  }
  return { step, get size() { return agents.size; }, destroy() { crowd.destroy(); agents.clear(); } };
}
