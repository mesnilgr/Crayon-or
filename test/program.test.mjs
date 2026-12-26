import { WEEKS, buildSession, learnedBefore, writableWords, WORDS, SENTENCES, daysOf, CUES, cue } from '../js/program.js';
import { glyph, hasGlyph, LOWER, UPPER, DIGITS } from '../js/letters.js';
console.log('words fr', WORDS.fr.length, 'en', WORDS.en.length);
// every glyph of the programme exists and has a cue in both languages
for (const lang of ['fr', 'en']) { const all = new Set(); WEEKS.forEach((W, w) => daysOf(w, lang).forEach(d => d.new.forEach(c => all.add(c))));
  for (const c of all) { if (!glyph(c)) console.log('MISSING GLYPH', c); if (!cue(c, lang)) console.log('MISSING CUE', lang, c); }
  const miss = [...LOWER, ...UPPER, ...DIGITS].filter(c => !all.has(c)); console.log(lang, 'taught', all.size, 'not taught:', miss.join(''));
  // each glyph taught exactly once
  const seen = {}; WEEKS.forEach((W, w) => daysOf(w, lang).forEach(d => d.new.forEach(c => seen[c] = (seen[c] || 0) + 1))); console.log(lang, 'taught twice:', Object.keys(seen).filter(k => seen[k] > 1).join(' '));
}
for (const s of [...SENTENCES.fr.small, ...SENTENCES.fr.full, ...SENTENCES.en.small, ...SENTENCES.en.full]) { const bad = [...s].filter(c => c !== ' ' && !hasGlyph(c)); if (bad.length) console.log('sentence with unknown char', s, bad); }
// simulate a child going through the season
const pl = { reps: 3, g: {}, words: {} };
let total = 0, goalsTotal = 0;
for (let w = 0; w < 16; w++) for (let d = 0; d < 6; d++) for (const lang of ['fr']) {
  const items = buildSession(pl, w, d, lang);
  const goals = items.filter(i => ['glyph', 'word', 'sentence', 'paper', 'rafale'].includes(i.type)).length;
  // rough time: letter rep 9 s (5-year-old), word letter 7 s, kick 7 s
  let secs = 25;
  for (const it of items) { if (it.type === 'glyph') secs += it.plan.length * 9 + 8; else if (it.type === 'word' || it.type === 'sentence') secs += [...it.text].filter(c => c !== ' ').length * 7 + 8; else if (it.type === 'paper') secs += 75; else if (it.type === 'rafale') secs += 50; }
  total += secs; goalsTotal += goals;
  if (d === 0 || d === 5 || (w === 2 && d === 2)) console.log(`W${w + 1} D${d + 1} [${daysOf(w, lang)[d].kind}] goals=${goals} ~${(secs / 60).toFixed(1)}min :`, items.map(i => i.type === 'glyph' ? i.ch + '(' + i.plan.map(m => m[0]).join('') + ')' : i.type === 'word' || i.type === 'sentence' ? '«' + i.text + '»' : i.type).join(' '));
  for (const it of items) if (it.type === 'glyph') { const g = pl.g[it.ch] = pl.g[it.ch] || { l: 0, last: 0 }; const top = it.plan.includes('memo') ? 3 : it.plan.includes('fade') ? 2 : 1; g.l = Math.max(g.l, top); g.last = w * 6 + d; }
  for (const it of items) if (it.type === 'word' || it.type === 'sentence') pl.words[it.text] = (pl.words[it.text] || 0) + 1;
}
console.log('average minutes per match', (total / 96 / 60).toFixed(1), 'goals per match', (goalsTotal / 96).toFixed(1));
for (const lang of ['fr', 'en']) for (const [w, d] of [[1, 2], [1, 5], [2, 3], [3, 5], [4, 5]]) console.log(lang, 'after W' + (w + 1) + 'D' + (d + 1), writableWords(lang, learnedBefore(w, d + 1, lang), { max: 6 }).map(x => x.text).slice(0, 14).join(' '));
