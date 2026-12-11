// Reads the game's words out of LORE.md (the source): relic stories, gun and attachment notes, the bounties, the
// archive documents, the things the city kept, and the acts. Pure: given the file's text, returns plain data.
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
  return { RELIC_NOTES: relicNotes(md), GUN_NOTES: guns, MOD_NOTES: mods, BOUNTIES: bounties(md), DOCUMENTS: documents(md), REMNANTS: remnants(md), ACTS: acts(md) };
}
