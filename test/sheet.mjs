import { glyph, LOWER, UPPER, DIGITS, MOVES } from '../js/letters.js';
import fs from 'fs';
const sets = process.argv[2] === 'caps' ? [...UPPER, ...DIGITS] : process.argv[2] === 'misc' ? [...MOVES, '.', ',', "'", '!', '?', '-', 'é','è','ê','ë','à','â','ù','î','ï','ô','ç','É','À','Ç'] : LOWER;
const S = 70, CW = 3.2 * S, CH = 4.2 * S, COLS = 7;
const cols = ['#e11d48', '#2563eb', '#16a34a', '#d97706'];
let out = '';
sets.forEach((ch, i) => {
  const g = glyph(ch); const cx = (i % COLS) * CW + 0.8 * S, cy = Math.floor(i / COLS) * CH + 2.6 * S;
  const X = (x) => cx + x * S, Y = (y) => cy - y * S;
  out += `<rect x="${X(-0.6)}" y="${Y(2.4)}" width="${CW - 8}" height="${CH - 8}" fill="#fff" stroke="#ddd"/>`;
  for (const [y, c] of [[2, '#9cf'], [1, '#9c9'], [0, '#333'], [-1, '#c96']]) out += `<line x1="${X(-0.5)}" x2="${X(2.3)}" y1="${Y(y)}" y2="${Y(y)}" stroke="${c}" stroke-dasharray="${y === 1 ? '6 5' : ''}"/>`;
  out += `<line x1="${X(g.w)}" x2="${X(g.w)}" y1="${Y(-1)}" y2="${Y(2)}" stroke="#f0c" stroke-opacity=".25"/>`;
  g.strokes.forEach((s, k) => {
    const c = cols[k % 4];
    if (s.dot) { out += `<circle cx="${X(s.pts[0].x)}" cy="${Y(s.pts[0].y)}" r="7" fill="${c}"/>`; }
    else {
      out += `<polyline fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".75" points="${s.pts.map(p => X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}"/>`;
      // arrows every ~0.5 units
      for (let d = 0.25; d < s.len; d += 0.5) {
        let j = s.cum.findIndex(v => v >= d); if (j < 1) j = 1;
        const a = s.pts[j - 1], b = s.pts[j]; const ang = Math.atan2(-(b.y - a.y), b.x - a.x) * 180 / Math.PI;
        out += `<path d="M-5,-4 L4,0 L-5,4 Z" fill="#000" transform="translate(${X(b.x)},${Y(b.y)}) rotate(${ang})"/>`;
      }
    }
    const p = s.pts[0];
    out += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="9" fill="#fff" stroke="${c}" stroke-width="2"/><text x="${X(p.x)}" y="${Y(p.y) + 4}" font-size="12" text-anchor="middle" font-family="sans-serif" font-weight="bold">${k + 1}</text>`;
  });
  out += `<text x="${X(-0.5)}" y="${Y(2.1)}" font-size="13" font-family="sans-serif" fill="#666">${ch.replace('&','&amp;').replace('<','&lt;')}  w=${g.w} len=${g.len.toFixed(1)}</text>`;
});
const rows = Math.ceil(sets.length / COLS);
fs.writeFileSync(process.argv[3], `<html><body style="margin:0;background:#f4f4f4"><svg xmlns="http://www.w3.org/2000/svg" width="${COLS * CW + 20}" height="${rows * CH + 20}">${out}</svg></body></html>`);
console.log(COLS * CW + 20, rows * CH + 20);
