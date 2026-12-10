// Danger on the navigation mesh: parts of the city a path would rather go round. Recast tags every walkable polygon
// with an area (0, open ground, as built); here the polygons round a live sentry's post are tagged POST and those
// where shells have been coming down or rigs have been downed lately HOT. A search filter puts a cost on each area,
// one filter per way of playing (a looter goes well round a post, a hunter barely), so a path is the cheapest way
// there, not just the shortest. The crowd (crowd.js) follows paths with the same filters.
export const AREA = { open: 0, post: 1, hot: 2 };

export function makeNavAreas(navMesh, query, { postR, hotR }) {
  const marks = new Map();   // polygon ref -> { post, hot } (how many reasons each)
  const set = ref => { const m = marks.get(ref); const a = !m ? AREA.open : m.hot ? AREA.hot : m.post ? AREA.post : AREA.open; navMesh.setPolyArea(ref, a); if (m && !m.hot && !m.post) marks.delete(ref); };
  function polysAround(x, y, r) {
    const n = query.findNearestPoly({ x, y: 0, z: y }, { halfExtents: { x: r, y: 10, z: r } });
    if (!n.success || !n.nearestRef) return [];
    const res = query.findPolysAroundCircle(n.nearestRef, { x, y: 0, z: y }, r, { maxPolys: 128 });
    return res.success ? res.resultRefs.slice(0, res.resultCount) : [];
  }
  function add(refs, k, d) { for (const ref of refs) { let m = marks.get(ref); if (!m) marks.set(ref, m = { post: 0, hot: 0 }); m[k] += d; set(ref); } }
  const posts = new Map();   // sentry -> its polygons
  let hots = [];             // { refs, until }
  return {
    // once in a while: the live sentries' posts (a new one marked, a downed one's cleared)
    posts(sentries) {
      const live = new Set();
      for (const t of sentries) if (t.state === 'in' && t.home) {
        live.add(t);
        if (!posts.has(t)) { const refs = polysAround(t.home.x, t.home.y, postR * (t.elite ? 1.5 : 1)); posts.set(t, refs); add(refs, 'post', 1); }
      }
      for (const [t, refs] of posts) if (!live.has(t)) { add(refs, 'post', -1); posts.delete(t); }
    },
    // somewhere just got dangerous, for `secs`
    hot(x, y, secs, now, r = hotR) { const refs = polysAround(x, y, r); add(refs, 'hot', 1); hots.push({ refs, until: now + secs }); },
    tick(now) { if (!hots.length) return; hots = hots.filter(h => { if (now < h.until) return true; add(h.refs, 'hot', -1); return false; }); },
    get marked() { return marks.size; },
  };
}

// a search filter for a way of playing: what each area costs to cross, per unit, against open ground's 1
export function filterFor(Recast, costs, into = null) {
  const f = into || new Recast.QueryFilter();
  f.includeFlags = 0xffff;
  f.setAreaCost(AREA.open, 1); f.setAreaCost(AREA.post, costs.post); f.setAreaCost(AREA.hot, costs.hot);
  return f;
}
