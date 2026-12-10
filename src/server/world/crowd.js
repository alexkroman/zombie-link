// Local avoidance between everything moving in the city (rigs and sentries), with Detour's crowd (recast-navigation).
// It's used in velocity mode only: each unit still decides where it wants to go and moves itself (physics.js); every
// tick the crowd is told where each one is and which way it wants to go, and it answers with that way bent round the
// others (velocity obstacles, plus a little separation). A unit standing still is still an obstacle to the rest.
const ANTICIPATE = 1, AVOID = 2, SEPARATE = 4;   // dtCrowd update flags (the path ones aren't used: no move targets)

// filters: how each of the crowd's search filters prices the city's areas (navareas.js), by a unit's `filter` index
export function makeCrowd(Recast, navMesh, { radius, speed, max = 400, range = 8, separation = 1.2, filters = [], filterFor = null }) {
  const crowd = new Recast.Crowd(navMesh, { maxAgents: max, maxAgentRadius: radius * 2 });
  filters.forEach((c, i) => filterFor(Recast, c, crowd.getFilter(i)));
  const agents = new Map();   // unit -> agent
  const params = (s, f) => ({ radius, height: 4, maxAcceleration: s * 40, maxSpeed: s, collisionQueryRange: radius * range,
    pathOptimizationRange: 0, separationWeight: separation, updateFlags: ANTICIPATE | AVOID | SEPARATE, obstacleAvoidanceType: 3, queryFilterType: f || 0 });
  const at = u => ({ x: u.x, y: 0, z: u.y });

  // units: everything in the field this tick, each with {x, y} and `want` {x, y, s}: its way (a unit vector or zero) and
  // its pace (units/s). Afterwards each unit's `avoid` is {x, y}: the way bent round the others, at the same scale as its
  // want (or null where the crowd can't say: off the mesh, or a unit that doesn't want to move)
  function step(units, dt) {
    const live = new Set(units);
    for (const [u, a] of agents) if (!live.has(u)) { crowd.removeAgent(a); agents.delete(u); }
    for (const u of units) {
      const w = u.want, s = Math.max(1, w.s);
      let a = agents.get(u);
      if (!a) {
        if (agents.size >= max) continue;
        a = crowd.addAgent(at(u), params(s, u.filter)); agents.set(u, a);
      } else {
        const p = a.position();
        if (Math.abs(p.x - u.x) + Math.abs(p.z - u.y) > 3) a.teleport(at(u));   // (it moved itself; the crowd only follows)
        if (a.maxSpeed !== s) a.maxSpeed = s;
        if (a.queryFilterType !== (u.filter || 0)) a.queryFilterType = u.filter || 0;
      }
      a.requestMoveVelocity({ x: w.x * w.s, y: 0, z: w.y * w.s });
    }
    crowd.update(dt);
    for (const u of units) {
      const a = agents.get(u), w = u.want;
      u.avoid = null;
      if (!a || a.state() !== 1 || !(w.x || w.y)) continue;
      const v = a.velocity(), l = Math.hypot(v.x, v.z), m = Math.hypot(w.x, w.y);
      if (l > 1e-3) u.avoid = { x: v.x / l * m * Math.min(1, l / (w.s * 0.5)), y: v.z / l * m * Math.min(1, l / (w.s * 0.5)) };
    }
  }
  return { step, get size() { return agents.size; }, destroy() { crowd.destroy(); agents.clear(); } };
}
