// Small number helpers the balance, duel, economy and log tools share.
// empty: what an empty list gives (most tools show NaN as '-'; the economy model counts it as 0)
export const pct = (a, p, empty = NaN) => { if (!a.length) return empty; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
export const avg = (a, empty = NaN) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : empty);
// seconds as m:ss ('-' when there's no number)
export const fmt = s => { if (!isFinite(s)) return '-'; s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
