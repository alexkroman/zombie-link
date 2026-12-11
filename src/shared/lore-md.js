// Reads the game's words out of LORE.md (the source): relic stories, gun and attachment notes, the bounties, the
// contracts, the archive documents, the things the city kept, and the acts. Pure: given the file's text, returns plain data.
// Node reads LORE.md through lore-data.js; the phone's bundle gets this parse's result inlined (tools/build.js).

// the text of `## title` (or `### title`) up to the next heading of the same level or higher
function section(md, title) {
  const level = title.match(/^#+/)[0].length, at = md.indexOf(`\n${title}\n`);
  if (at < 0) throw new Error(`LORE.md: no section "${title}"`);
  const rest = md.slice(at + title.length + 2), end = rest.search(new RegExp(`\\n#{1,${level}} `));
  return end < 0 ? rest : rest.slice(0, end);
}
const lines = s => s.split('\n');
// the body rows of every markdown table in s, as arrays of trimmed cells (header and divider skipped)
const tableRows = s => lines(s).filter(l => l.startsWith('|') && !/^\|\s*-/.test(l)).map(l => l.slice(1, -1).split('|').map(c => c.trim()));
const sideOf = s => (/visitor/i.test(s) ? 'visitor' : 'human');

// ### SET / **NAME** (human|Visitor) / - story
function relicNotes(md) {
  const out = {};
  let name = null;
  for (const l of lines(section(md, '## Relics'))) {
    const head = l.match(/^\*\*(.+)\*\* \((\w+)\)$/);
    if (head) name = [head[1], sideOf(head[2])];
    else if (name && l.startsWith('- ')) { out[name[0]] = { side: name[1], story: l.slice(2) }; name = null; }
  }
  return out;
}

// guns: - **Name.** note   attachments: - **Name** *(side)* — note   (keyed by the name in capitals, as GEAR and MODS name them)
function gearNotes(md) {
  const s = section(md, '## Guns and attachments'), guns = {}, mods = {};
  for (const l of lines(s)) {
    let m = l.match(/^- \*\*(.+?)\.\*\* (.+)$/);
    if (m) { guns[m[1].toUpperCase()] = m[2]; continue; }
    m = l.match(/^- \*\*(.+?)\*\* \*\(\w+\)\* — (.+)$/);
    if (m) mods[m[1].toUpperCase()] = m[2];
  }
  return { guns, mods };
}

// **Nine** / **The camp**, then a table: | Bounty | The job | Pays | Rule `id goal number minimum` | Why |
function bounties(md) {
  const out = { human: [], visitor: [] };
  let side = null;
  for (const l of lines(section(md, '## Bounties'))) {
    if (l === '**Nine**') side = 'human';
    else if (l === '**The camp**') side = 'visitor';
    const [row] = side && l.startsWith('| ') ? tableRows(l) : [];
    if (!row || row[0] === 'Bounty') continue;
    const [name, job, pay, rule, why] = row, [id, goal, n, min] = rule.replace(/`/g, '').split(' ');
    out[side].push({ id, name, desc: job.toUpperCase(), pay: +pay, goal, ...(n ? { n: +n } : {}), ...(min ? { min: +min } : {}), why });
  }
  return out;
}

// **Nine** / **The camp** / **Either buyer**, then a table: | Contract | Type | Step | The job | Pays | Rule | Why |, a
// name cell "NAME (Giver[, from N relics][, shared])" (a blank one: the contract above, its next step), the rule
// `id goal place [kind] [cargo] [number] [tN] [flags]`. Then **What is carried.** (the cargo table), **What they say.**
// (- `step id` `launch line` / - `done line` / - once N are in: `line`), **Who gets the recorder.** (the ask after a
// step, and a | Choice | What it does | What follows | table) and **When a hauler goes down.**
const ticks = s => [...s.matchAll(/`([^`]+)`/g)].map(m => m[1]);
function contracts(md) {
  const s = section(md, '## Contracts'), out = [], cargo = {}, steps = {};
  const part = (from, to) => s.slice(s.indexOf(from), to ? s.indexOf(to) : undefined);
  for (const [key, name, slots, seen] of tableRows(part('**What is carried.**', '**What they say.**')).filter(r => r[0] !== 'Cargo'))
    cargo[ticks(key)[0]] = { name, slots: +slots, ...(seen === 'no' ? { quiet: true } : {}) };
  let side = null, c = null;
  for (const l of lines(part('**Nine**', '**What is carried.**'))) {
    const head = { '**Nine**': 'human', '**The camp**': 'visitor', '**Either buyer**': 'both' }[l.replace(/ \(.*$/, '')];
    if (head) { side = head; continue; }
    const [row] = side && l.startsWith('| ') ? tableRows(l) : [];
    if (!row || row[0] === 'Contract') continue;
    const [title, , name, job, pay, rule, why] = row;
    if (title) {
      const [, cname, giver, rest = ''] = title.match(/^(.+) \((\w+)(?:, (.+))?\)$/);
      c = { name: cname, giver: giver.toUpperCase(), side, from: +(rest.match(/from (\d+) relics/) || [0, 0])[1], ...(/shared/.test(rest) ? { shared: true } : {}), steps: [] };
      out.push(c);
    }
    const [id, goal, at, ...more] = ticks(rule)[0].split(' '), st = { id, name, desc: job.toUpperCase(), pay: +pay, goal, at, why };
    if (at === 'sentry') st.kind = more.shift();
    for (const w of more) {
      if (/^\d+$/.test(w)) st.n = +w;
      else if (/^t\d+$/.test(w)) st.t = +w.slice(1);
      else if (w === 'unhurt' || w === 'clean') st[w] = true;
      else if (w !== 'shared') { if (!cargo[w]) throw new Error(`LORE.md: contract ${id}: no cargo "${w}"`); st.cargo = w; }
    }
    c.steps.push(steps[id] = st);
  }
  let st = null;
  for (const l of lines(part('**What they say.**', '**The story the contracts carry.**'))) {
    const m = l.match(/^- `(\w+)` `(.+)`$/), done = l.match(/^ {2}- (?:once (\d+) are in: )?`(.+)`$/);
    if (m) { st = steps[m[1]]; if (!st) throw new Error(`LORE.md: lines for no step "${m[1]}"`); st.brief = m[2]; st.after = []; }
    else if (st && done && done[1]) Object.assign(out.find(x => x.steps.includes(st)), { shared: { need: +done[1], done: done[2] } });
    else if (st && done) st.after.push(done[2]);
  }
  const cs = part('**Who gets the recorder.**', '**When a hauler goes down.**'), [on, ask] = ticks(lines(cs)[0]);
  steps[on].choice = { ask, opts: tableRows(cs).filter(r => r[0] !== 'Choice').map(([name, does, follows]) => ({ id: name.toLowerCase(), name, desc: does.toUpperCase(), after: ticks(follows) })) };
  const bad = Object.values(steps).find(x => !x.brief);
  if (bad) throw new Error(`LORE.md: contract step ${bad.id} has no lines under What they say`);
  return { CONTRACTS: out, CARGO: cargo, HAULER_DOWN: ticks(lines(part('**When a hauler goes down.**'))[0])[0] };
}

// ### The humans|The Visitors|The Seal / **Title** (note) / > paragraphs. A note may open "opens in the archive at N relics; "
function documents(md) {
  const out = [];
  let side = null, doc = null;
  for (const l of lines(section(md, '## Documents'))) {
    const sub = l.match(/^### The (humans|Visitors|Seal)$/);
    if (sub) { side = sub[1] === 'Seal' ? 'seal' : sideOf(sub[1]); continue; }
    const head = side && l.match(/^\*\*(.+?)\*\*(?: \((.+)\))?$/);
    if (head) {
      const opens = (head[2] || '').match(/^opens in the archive at (\d+) relics(?:; (.*))?$/);
      doc = { side, title: head[1], note: opens ? opens[2] || '' : head[2] || '', body: [], ...(opens ? { minRelics: +opens[1] } : {}) };
      out.push(doc);
    } else if (doc && l.startsWith('> ')) doc.body.push(l.slice(2));
  }
  return out;
}

// **The plaza** (a district) / - **NAME.** Human: `line` Visitor: `line`
function remnants(md) {
  const out = [];
  let at = null;
  for (const l of lines(section(md, '### What the city kept'))) {
    const d = l.match(/^\*\*(?:The )?(\w+)\*\*$/);
    if (d) { at = d[1].toLowerCase(); continue; }
    const m = at && l.match(/^- \*\*(.+)\.\*\* Human: `(.+)` Visitor: `(.+)`$/);
    if (m) out.push({ id: m[1].toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), at, name: m[1], human: m[2], visitor: m[3] });
  }
  return out;
}

// | I. The wall | Archive 0–15 | What happened on the Night? | ... (the acts the archive reaches: the rest are to come)
function acts(md) {
  return tableRows(section(md, '### The acts')).filter(r => /^Archive \d+/.test(r[1])).map(([act, scope, ask]) => {
    const [, n, name] = act.match(/^(\w+)\. (.+)$/);
    return { n, name: name.toUpperCase(), from: +scope.match(/\d+/)[0], ask };
  });
}

export function parseLore(md) {
  md = md.replace(/\r\n/g, '\n');
  const { guns, mods } = gearNotes(md);
  return { RELIC_NOTES: relicNotes(md), GUN_NOTES: guns, MOD_NOTES: mods, BOUNTIES: bounties(md), ...contracts(md), DOCUMENTS: documents(md), REMNANTS: remnants(md), ACTS: acts(md) };
}
