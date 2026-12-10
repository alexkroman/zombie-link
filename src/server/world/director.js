// The AI Director (after Left 4 Dead's): it watches each rig's pacing and nudges the city to keep it in a good rhythm,
// without spawning or scripting anything. Each rig has an intensity: damage taken pushes it up, and it drains once the
// rig has had a few quiet seconds. Past the peak the rig gets a breather: until its intensity has drained, nothing new
// picks a fight with it (rigs already fighting it carry on, and it can always start one), and the Seal hears its lift
// less far. A rig that has gone a long while with nobody near (no company) gets company sent its way: a bot not busy
// with anything is drawn to loot round it.
//
// It runs for people first; in a city of only bots (the balance and economy tools) it runs for the bots in their place.
export function makeDirector(D) {
  const st = new Map();   // rig -> { i, quietT, relax, aloneT, sent }
  const of = r => { let s = st.get(r); if (!s) st.set(r, s = { i: 0, hurtT: -1e9, relax: false, aloneT: 0, sent: null, peaks: 0 }); return s; };
  return {
    // r took d damage at time t
    hurt(r, d, t) { const s = of(r); s.i += d / 100; s.hurtT = t; if (!s.relax && s.i >= D.peak) { s.relax = true; s.peaks++; } },
    // once a second: rigs is everyone in the field; company(r) says whether another rig is near r; alone this long, a rig
    // is lonely (D.lonely unless given)
    tick(rigs, company, t, dt, lonelyAfter = D.lonely) {
      const live = new Set(rigs);
      for (const r of st.keys()) if (!live.has(r)) st.delete(r);
      const lonely = [];
      for (const r of rigs) {
        const s = of(r);
        if (t - s.hurtT > D.quiet) s.i = Math.max(0, s.i - D.drain * dt);
        if (s.relax && s.i <= D.calm) s.relax = false;
        if (company(r)) { s.aloneT = 0; s.sent = null; } else s.aloneT += dt;
        if (!s.relax && s.aloneT > lonelyAfter && (!s.sent || s.sent.state !== 'in' || s.sent.drift?.to !== r)) lonely.push(r);
      }
      return lonely;
    },
    relaxing: r => !!st.get(r)?.relax,
    intensity: r => st.get(r)?.i || 0,
    sent(r, b) { of(r).sent = b; },
    state: r => st.get(r),
  };
}
