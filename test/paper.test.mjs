import { buildSession, withPaper, daysOf } from '../js/program.js';
let bad = 0; const pl = { reps: 3, g: {}, words: {} };
for (const lang of ['fr', 'en']) for (let w = 0; w < 16; w++) for (let d = 0; d < 6; d++) for (const n of [1, 2, 3]) {
  const day = daysOf(w, lang)[d];
  const items = withPaper(buildSession(pl, w, d, lang), n, day.new), p = items.filter((x) => x.type === 'paper');
  if (p.length !== n || p[n - 1].mid || items[items.length - 1].type !== 'final') { bad++; console.log('BAD', lang, w + 1, d + 1, n, p.length); }
  if (n === 3 && lang === 'fr' && [0, 2, 5].includes(d) && [0, 1, 4, 11, 13, 15].includes(w)) console.log(`S${w + 1}J${d + 1}`, items.map((x) => x.type === 'glyph' ? x.ch : x.type === 'paper' ? `[${x.mission || 'photo'}:${x.text || (x.glyphs || []).join('')}]` : x.text ? `«${x.text}»` : x.type).join(' '));
  for (const it of items) if (it.type === 'glyph') pl.g[it.ch] = { l: 3, last: w * 6 + d };
}
console.log(bad ? 'FAILED' : 'PAPER OK');
