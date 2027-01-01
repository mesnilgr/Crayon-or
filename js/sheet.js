// sheet.js — a lined page on the screen, for writing freely with a stylus (Logitech Crayon, Apple Pencil…).
// No model to follow and no checking here: it is paper. The page goes to the notebook.

/** Remembers whether a stylus is in use: from then on, touches (a resting palm) do not write. */
export const pen = {
  at: -1e9,
  only: false, // parents' setting: fingers never write
  onRefuse: null, // a finger tried to write while no stylus is around
  see(e) { if (e.pointerType === 'pen') this.at = performance.now(); },
  get recent() { return performance.now() - this.at < 120000; },
  get on() { return this.only || this.recent; }, // two minutes without the stylus: fingers write again
  /** true when this pointer must be ignored */
  palm(e) {
    if (e.pointerType !== 'touch' || !this.on) return false;
    if (!this.recent && this.onRefuse) this.onRefuse(); // with the stylus in hand it is just the palm: say nothing
    return true;
  },
};
if (typeof window !== 'undefined') for (const n of ['pointerdown', 'pointermove']) window.addEventListener(n, (e) => pen.see(e), true);

export class Sheet {
  constructor(canvas) {
    this.cv = canvas; this.strokes = []; this.cur = null; this.id = null; this.rows = [];
    canvas.addEventListener('pointerdown', (e) => {
      pen.see(e);
      if (pen.palm(e) || (e.pointerType === 'mouse' && e.button)) return;
      if (this.id !== null) { if (e.pointerType !== 'pen' || this.type === 'pen') return; this.strokes.pop(); } // the palm landed first: the stylus takes over
      e.preventDefault();
      this.id = e.pointerId; this.type = e.pointerType;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
      this.cur = [this.at(e)]; this.strokes.push(this.cur); this.draw();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.id || !this.cur) return;
      const ev = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const x of ev.length ? ev : [e]) this.cur.push(this.at(x));
      this.draw();
    });
    const up = (e) => { if (e.pointerId === this.id) { this.id = null; this.cur = null; this.onChange && this.onChange(); } };
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, up);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  at(e) { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  /** units: height of a small letter on each row, in CSS pixels (the last one repeats down the page). */
  open(units) { this.strokes = []; this.id = null; this.cur = null; this.units = units; this.fit(true); }
  fit(lines) {
    const r = this.cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
    this.w = r.width; this.h = r.height; this.d = d;
    this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d);
    if (lines) {
      this.rows = []; let y = 8;
      for (let i = 0; i < 40; i++) {
        const u = this.units[Math.min(i, this.units.length - 1)];
        if (y + 3.15 * u > this.h) break;
        this.rows.push({ y: y + 2.05 * u, u }); y += 3.5 * u;
      }
    }
    this.draw();
  }
  get empty() { return !this.strokes.some((s) => s.length > 1); }
  undo() { this.strokes.pop(); this.draw(); this.onChange && this.onChange(); }
  clear() { this.strokes = []; this.draw(); this.onChange && this.onChange(); }

  draw() {
    const g = this.cv.getContext('2d'); g.setTransform(this.d, 0, 0, this.d, 0, 0);
    g.fillStyle = '#fffdf5'; g.fillRect(0, 0, this.w, this.h);
    for (const { y, u } of this.rows) {
      g.fillStyle = 'rgba(143,208,255,0.16)'; g.fillRect(0, y - 2 * u, this.w, u);
      g.fillStyle = 'rgba(150,210,110,0.15)'; g.fillRect(0, y - u, this.w, u);
      const line = (yy, c, w, dash) => { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.moveTo(0, yy); g.lineTo(this.w, yy); g.stroke(); };
      line(y - 2 * u, 'rgba(90,140,190,0.35)', 1); line(y - u, 'rgba(90,140,190,0.6)', 1, [5, 5]); line(y, '#3b6fb0', 2); line(y + u, 'rgba(190,130,80,0.4)', 1, [2, 5]);
    }
    g.setLineDash([]); g.strokeStyle = g.fillStyle = '#1b2b52'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = Math.max(3, Math.min(6, (this.rows[0] ? this.rows[0].u : 30) * 0.1));
    for (const s of this.strokes) {
      if (s.length < 3) { g.beginPath(); g.arc(s[0].x, s[0].y, g.lineWidth * 0.7, 0, 7); g.fill(); continue; }
      g.beginPath(); g.moveTo(s[0].x, s[0].y);
      for (let i = 1; i < s.length - 1; i++) g.quadraticCurveTo(s[i].x, s[i].y, (s[i].x + s[i + 1].x) / 2, (s[i].y + s[i + 1].y) / 2);
      g.lineTo(s[s.length - 1].x, s[s.length - 1].y); g.stroke();
    }
  }
  /** What was written, row by row, in letter units: [{ u: pixels per unit, strokes: [[{ x, y }]] }]. */
  written() {
    const rows = this.rows.map((r) => ({ u: r.u, y: r.y, strokes: [] }));
    if (rows.length) for (const s of this.strokes) {
      const mid = s.reduce((a, p) => a + p.y, 0) / s.length;
      const r = rows.reduce((b, q) => (Math.abs(mid - q.y + q.u / 2) / q.u < Math.abs(mid - b.y + b.u / 2) / b.u ? q : b)); // the nearest row
      r.strokes.push(s.map((p) => ({ x: p.x / r.u, y: (r.y - p.y) / r.u })));
    }
    return rows.filter((r) => r.strokes.length);
  }
  /** The page as a picture, cut below the last line written on. */
  image() {
    const low = Math.max(...this.strokes.flat().map((p) => p.y)), row = this.rows.find((r) => r.y + r.u >= low);
    const h = Math.min(this.h, row ? row.y + 1.2 * row.u : this.h), c = document.createElement('canvas');
    c.width = this.cv.width; c.height = Math.round(h * this.d);
    c.getContext('2d').drawImage(this.cv, 0, 0);
    return c.toDataURL('image/jpeg', 0.88);
  }
}
