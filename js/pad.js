// pad.js — the writing pad: a flat layer drawn exactly over the pitch seen from above.
// It shows the model, follows the finger with a Tracer, paints the child's own line,
// and gives more help (never a "wrong") whenever a try does not work.
import { glyph, layout, LETTER_GAP } from './letters.js';
import { Tracer } from './tracer.js';
import { pen } from './sheet.js';
import { FIELD } from './stadium.js';
import { Nib } from './ink.js';
import { roomy, lookAt, midHeight } from './desk.js';

const TAU = Math.PI * 2;
const TOL = { guide: 0.44, fade: 0.4, memo: 0.37 };

export class Pad {
  constructor(canvas, stadium, sound) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.st = stadium; this.snd = sound;
    this.rect = { x: 0, y: 0, w: 300, h: 300 };
    this.slots = []; this.cur = 0; this.active = false; this.alpha = 0; this.wantAlpha = 0;
    this.parts = []; this.scratch = []; this.demo = null; this.t = 0;
    this.maxPx = 130; this.minPx = 46; this.lefty = false;
    this.on = {}; // callbacks: stroke, letter, ink, done, hint, pick, busy
    this.pointer = null; this.pickMode = false; this.nib = null; this.lineNo = 0;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    const up = (e) => this.up(e);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', up);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  resize(w, h, dpr) {
    this.W = w; this.H = h; this.dpr = Math.min(dpr, 2.5);
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
  }
  setRect(r) { this.rect = r; if (this.active && !this.gliding) this.frame(true); }

  /**
   * Start a line to write.
   * text: what to write; modes: one help level per letter (or a single level for all);
   * opt: { spread: true for the same letter repeated (wider gaps), demo: play the model first }
   */
  begin(text, modes, opt = {}) {
    const lay = layout(text, opt.spread ? 1.15 : LETTER_GAP);
    this.spread = !!opt.spread;
    const x0 = -lay.width / 2;
    this.gaps = (lay.gaps || []).map((gx) => x0 + gx);
    this.x0 = x0; this.width = lay.width; this.text = Array.isArray(text) ? text.join('') : text; this.lineNo++;
    this.slots = lay.slots.map((s, i) => {
      const mode = Array.isArray(modes) ? modes[Math.min(i, modes.length - 1)] : modes;
      return { ch: s.ch, x: x0 + s.x, w: s.w, glyph: s.glyph, mode, help: mode, misses: 0, tries: 0, ink: [], done: false, clean: true, tracer: null, star: false };
    });
    this.cur = 0; this.active = true; this.pickMode = false; this.wantAlpha = 1; this.scratch = []; this.demo = null; this.parts = [];
    this.st.chalkBegin(x0 - 1.4, x0 + lay.width + 1.4);
    this.arm();
    if (opt.glide) {
      // coming back from the goal: fly the camera above the strip, then show the pad
      this.gliding = true; this.wantAlpha = 0; this.frame(true, false, true);
      const shot = this.lastShot;
      this.st.goTo(shot, opt.glideTime || 0.85, { done: () => { this.gliding = false; if (this.active) { this.wantAlpha = 1; this.placeBall(true); if (opt.demo) this.playDemo(); } } });
    } else {
      this.gliding = false;
      this.frame(true);
      if (opt.demo) this.playDemo();
    }
  }

  end() { this.active = false; this.wantAlpha = 0; this.pointer = null; this.demo = null; this.pickMode = false; this.gliding = false; }
  get slot() { return this.slots[this.cur]; }

  arm() {
    const s = this.slot; if (!s) return;
    const mode = s.help;
    s.tracer = new Tracer(s.glyph, { tol: TOL[mode], startTol: mode === 'memo' ? 0.6 : 0.62, free: mode === 'memo', freeX: this.spread ? 1.6 : 0.4, lefty: this.lefty });
    s.ink = []; s.t0 = 0;
    this.placeBall(true);
  }

  // ---------------------------------------------------------------- camera framing
  /** Decide the zoom and where to look for the current letter, then move the camera there. */
  frame(snap = false, all = false, only = false) {
    const pad = this.rect, s = this.slot || this.slots[this.slots.length - 1];
    if (!s) return;
    const stripH = FIELD.stripTop - FIELD.stripBottom;
    const lineW = this.width + 1.7;
    const maxPx = pen.on ? Math.max(this.minPx, this.maxPx * 0.72) : this.maxPx; // a stylus writes closer to real size
    let px = Math.min(pad.h / stripH, maxPx, pad.w / 2.9);
    let cx;
    const fit = pad.w / lineW, mid = (q) => q.x + q.w / 2;
    if (roomy(this.W, this.H) && !all) cx = lookAt({ first: mid(this.slots[0]), last: mid(this.slots[this.slots.length - 1]), now: mid(s), mid: 0 }, px, this.W); // a tablet: the hand keeps glass under it
    else if (lineW * px <= pad.w) cx = 0;                              // the whole line fits
    else if (all || (!this.spread && fit >= Math.max(this.minPx, px * 0.6))) { px = fit; cx = 0; } // a word: shrink a little so that it does
    else { // else follow the letter being written, without sliding past either end of the mat
      px = Math.max(this.minPx, Math.min(px, pad.w / 3.3));
      const half = pad.w / px / 2, lo = this.x0 - 1.15 + half, hi = this.x0 + this.width + 1.15 - half;
      cx = s.x + s.w / 2 + (this.cur < this.slots.length - 1 ? 0.2 : 0);
      cx = lo > hi ? 0 : Math.max(lo, Math.min(hi, cx));
    }
    this.px = px;
    const down = midHeight(pad, this.H, px, FIELD.stripTop, FIELD.stripBottom) - (pad.y + pad.h / 2); // from the middle of the writing area to the middle of the small letters
    const shot = this.st.topDown(cx, FIELD.baseZ - 0.5 - down / px, this.W / px, pad);
    this.lastShot = shot;
    if (only) return;
    if (snap) this.st.snapShot(shot); else this.st.goTo(shot, 0.3);
  }

  // ---------------------------------------------------------------- pointer
  toLine(e) {
    const r = this.cv.getBoundingClientRect();
    const w = this.st.ground(e.clientX - r.left, e.clientY - r.top);
    return { x: w.x, y: FIELD.baseZ - w.z };
  }

  down(e) {
    pen.see(e);
    if (!this.active || pen.palm(e)) return;
    if (this.pointer !== null) { // a palm touched the screen just before the stylus: the stylus takes over
      if (e.pointerType !== 'pen' || this.ptype === 'pen') return;
      const s0 = this.slot; if (s0 && this.sess && s0.tracer.si === this.sess.si0) { s0.tracer.k = this.sess.k0; s0.tracer.active = false; if (this.sess.ok) s0.ink.pop(); }
      this.scratch = this.scratch.filter((x) => !x.held); this.pointer = null;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    this.on.touch && this.on.touch();
    let p = this.toLine(e);
    if (this.gliding) return;
    if (this.pickMode) { this.pick(p); return; }
    const s = this.slot; if (!s || s.done) return;
    if (this.demo) this.stopDemo();
    if (this.st.tween) { // the line is still sliding to the next letter: it stops under the stylus
      this.st.settle(() => { const q = this.toLine(e); return s.tracer.toStart({ x: q.x - s.x, y: q.y }); });
      p = this.toLine(e);
    }
    this.pointer = e.pointerId; this.ptype = e.pointerType;
    this.nib = new Nib(e, (x, y) => this.toLine({ clientX: x, clientY: y }));
    try { this.cv.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    const tr = s.tracer, local = { x: p.x - s.x, y: p.y };
    const res = tr.down(local, performance.now());
    this.sess = { k0: tr.k, si0: tr.si, len: 0, last: p, ok: res.ok, reason: res.reason, pts: [p] };
    if (res.restarted) s.ink = s.ink.filter((k) => k.si !== tr.si);
    if (res.ok) { s.ink.push({ pts: [p], dot: tr.stroke.dot, si: tr.si, raw: this.nib.pts, at: this.nib.at }); }
    else if (s.help === 'memo') this.scratch.push({ pts: [p], life: 1, held: true });
  }

  move(e) {
    if (this.nib) this.nib.add(e);
    if (!this.active || e.pointerId !== this.pointer) return;
    const s = this.slot; if (!s || !this.sess) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      const p = this.toLine(ev), tr = s.tracer, sess = this.sess;
      sess.len += Math.hypot(p.x - sess.last.x, p.y - sess.last.y); sess.last = p;
      if (!sess.ok) { const sc = this.scratch[this.scratch.length - 1]; if (sc && sc.held) sc.pts.push(p); continue; }
      const siBefore = tr.si;
      const res = tr.move({ x: p.x - s.x, y: p.y }, performance.now());
      const ink = s.ink[s.ink.length - 1];
      if (!res.stray && ink) ink.pts.push(p);
      if (res.strokeDone) { this.strokeDone(siBefore, res.letterDone); if (res.letterDone) return; sess.ok = false; }
    }
  }

  up(e) {
    if (this.nib && e.pointerId === this.nib.id) this.nib = null;
    if (e.pointerId !== this.pointer) return;
    this.pointer = null;
    try { this.cv.releasePointerCapture(e.pointerId); } catch (err) { /* fine */ }
    this.lifted();
    const c = this.st.cam.pos, to = this.active && !this.gliding && !this.st.tween && this.lastShot ? this.lastShot.pos : null;
    if (to && Math.hypot(c.x - to[0], c.z - to[2]) > 0.05) this.st.goTo(this.lastShot, 0.3); // the stylus had stopped the line half-way: back to the middle
  }

  /** The stylus has left the glass: does the letter go on, or does it need more help? */
  lifted() {
    const s = this.slot; if (!this.active || !s || s.done) return;
    for (const sc of this.scratch) sc.held = false;
    const tr = s.tracer, sess = this.sess, siBefore = tr.si;
    if (!sess) return;
    const res = sess.ok ? tr.up(performance.now()) : { advanced: false };
    if (res.strokeDone) { this.strokeDone(siBefore, res.letterDone); return; }
    const progressed = tr.si > sess.si0 || tr.k > sess.k0 + 3;
    if (progressed) { this.placeBall(); return; }
    // nothing advanced: no "wrong", just a little more help
    if (sess.ok) { const ink = s.ink[s.ink.length - 1]; if (ink && ink.pts.length < 4 && !ink.dot) s.ink.pop(); }
    if (sess.len < 0.2 && sess.ok) return;
    s.tries++;
    this.snd.nudge();
    if (s.help === 'memo') {
      s.misses++; s.clean = false;
      if (s.misses >= 3) { s.help = 'guide'; this.rearm(); this.playDemo(); }
      else if (s.misses === 2) { s.help = 'fade'; this.rearm(); }
      this.on.hint && this.on.hint(sess.reason === 'wrong-end' ? 'start' : s.misses === 1 ? 'start' : 'model', s);
    } else {
      this.on.hint && this.on.hint('start', s);
      if (s.tries % 3 === 0) this.playDemo();
    }
  }

  /** Give more help on the current letter without losing what is already written. */
  rearm() {
    const s = this.slot, old = s.tracer;
    const keepSi = old.si, keepK = old.k, off = old.off;
    s.tracer = new Tracer(s.glyph, { tol: TOL[s.help], startTol: 0.62, free: false, lefty: this.lefty });
    if (keepSi > 0 || keepK > 0) { s.tracer.si = keepSi; s.tracer.k = keepK; s.tracer.off = off; s.tracer.offSet = true; }
    else s.ink = [];
    s.tracer.stats = old.stats;
    this.placeBall(true);
  }

  strokeDone(si, letterDone) {
    const s = this.slot;
    if (this.nib) this.nib.counted();
    const end = s.ink[s.ink.length - 1];
    if (end && end.pts.length) this.burst(end.pts[end.pts.length - 1], 6, '#fff7c2');
    this.snd.step(si); this.snd.buzz(8);
    this.on.stroke && this.on.stroke(si, s);
    if (letterDone) this.letterDone(); else this.placeBall(true);
  }

  letterDone() {
    const s = this.slot, tr = s.tracer;
    s.done = true;
    this.on.ink && this.on.ink({ line: 'm' + this.lineNo, text: this.text, u: this.px, c: s.ch, h: s.help, ms: performance.now() - (s.ink[0] ? s.ink[0].at : 0), strokes: s.ink.map((k) => k.raw) });
    s.precision = tr.precision(); s.speed = tr.speed();
    s.star = s.precision >= 0.8 && s.clean;
    // paint the child's own line on the pitch
    s.baked = s.ink.map((k) => ({ dot: k.dot, pts: k.pts.length > 2 ? smoothLine(k.pts) : k.pts }));
    for (const k of s.baked) this.st.chalkStroke(k.pts, 0.21);
    if (s.star) this.st.chalkStroke(starPath(s.x + s.w / 2, Math.max(2.25, s.glyph.top + 0.35), 0.17), 0.07, '#ffd23f');
    s.ink = [];
    this.burst({ x: s.x + s.w / 2, y: (s.glyph.top + Math.max(0, s.glyph.bottom)) / 2 }, 16, s.star ? '#ffd23f' : '#ffffff');
    this.snd.letter(); this.snd.buzz(18);
    const i = this.cur;
    this.sess = null;
    this.on.letter && this.on.letter(i, s);
    if (i + 1 < this.slots.length) { this.cur = i + 1; this.arm(); this.frame(false); }
    else { this.cur = this.slots.length; this.st.ball.visible = false; this.on.done && this.on.done(this.slots); }
  }

  // ---------------------------------------------------------------- choose your best letter
  askPick() { this.pickMode = true; this.frame(false, true); }
  pick(p) {
    let best = -1, bd = 1e9;
    this.slots.forEach((s, i) => { const d = Math.abs(p.x - (s.x + s.w / 2)); if (d < bd) { bd = d; best = i; } });
    if (best < 0 || bd > 1.4) return;
    const s = this.slots[best];
    this.pickMode = false;
    this.st.chalkStroke(circlePath(s.x + s.w / 2, (s.glyph.top + s.glyph.bottom) / 2, Math.max(s.w, s.glyph.top - s.glyph.bottom) / 2 + 0.38), 0.08, '#ffd23f');
    this.burst({ x: s.x + s.w / 2, y: 1 }, 18, '#ffd23f');
    this.snd.star();
    this.on.pick && this.on.pick(best, s);
  }

  // ---------------------------------------------------------------- demo: the ball shows the way
  playDemo() {
    const s = this.slot; if (!s || s.done) return;
    this.demo = { si: s.tracer.si, d: 0, trail: [], wait: 0.25, end: 0 };
    this.on.busy && this.on.busy(true);
  }
  stopDemo() { if (!this.demo) return; this.demo = null; this.placeBall(true); this.on.busy && this.on.busy(false); }

  stepDemo(dt) {
    const dm = this.demo, s = this.slot;
    if (!s || s.done) { this.demo = null; return; }
    if (dm.wait > 0) { dm.wait -= dt; return; }
    const strokes = s.glyph.strokes;
    if (dm.si >= strokes.length) { dm.end += dt; if (dm.end > 0.5) this.stopDemo(); return; }
    const k = strokes[dm.si], off = s.tracer.off;
    if (k.dot) {
      const p = { x: s.x + k.pts[0].x + off.x, y: k.pts[0].y + off.y };
      this.st.ballRollTo(p.x, FIELD.baseZ - p.y);
      dm.trail.push({ pts: [p], dot: true }); dm.si++; dm.d = 0; dm.wait = 0.35; return;
    }
    if (dm.d === 0) dm.trail.push({ pts: [] });
    dm.d = Math.min(k.len, dm.d + dt * Math.max(1.5, k.len / 2.2));
    let i = 0; while (i < k.pts.length - 1 && k.cum[i] < dm.d) i++;
    const p = { x: s.x + k.pts[i].x + off.x, y: k.pts[i].y + off.y };
    dm.trail[dm.trail.length - 1].pts.push(p);
    this.st.ballRollTo(p.x, FIELD.baseZ - p.y);
    if (dm.d >= k.len) { dm.si++; dm.d = 0; dm.wait = 0.3; }
  }

  // ---------------------------------------------------------------- ball cursor
  placeBall(jump = false) {
    const s = this.slot;
    if (!s || s.done) return;
    if (s.help === 'memo') { if (!this.gliding) this.st.ball.visible = false; return; }
    if (this.gliding) return;
    const c = s.tracer.cursor(this.pointer !== null ? 0.5 : 0);
    if (!c) return;
    const x = s.x + c.x, z = FIELD.baseZ - c.y;
    if (jump && this.st.ball.visible && Math.hypot(this.st.ballPos.x - x, this.st.ballPos.z - z) > 0.3 && this.st.ballPos.z > 9.5) this.st.ballHop(x, z, 0.28, 0.5);
    else if (jump || !this.st.ball.visible) this.st.ballPlace(x, z);
    this.ballGoal = { x, z };
  }

  burst(p, n, color) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = 1.2 + Math.random() * 2.6; this.parts.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.4, color, r: 0.04 + Math.random() * 0.05 }); }
  }

  // ---------------------------------------------------------------- drawing
  update(dt) {
    this.t += dt;
    this.alpha += (this.wantAlpha - this.alpha) * (1 - Math.exp(-10 * dt));
    if (this.demo) this.stepDemo(dt);
    const s = this.slot;
    if (this.active && !this.gliding && s && !s.done && !this.demo && s.help !== 'memo' && !this.st.hop) {
      const c = s.tracer.cursor(this.pointer !== null ? 0.5 : 0);
      if (c) {
        const tx = s.x + c.x, tz = FIELD.baseZ - c.y, b = this.st.ballPos;
        const k = 1 - Math.exp(-22 * dt);
        const idle = this.pointer === null ? Math.abs(Math.sin(this.t * 4.2)) * 0.16 : 0;
        this.st.ballRollTo(b.x + (tx - b.x) * k, b.z + (tz - b.z) * k);
        this.st.ballPos.y = FIELD.ballR + idle; this.st.ball.position.y = this.st.ballPos.y;
      }
    }
    for (const p of this.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const sc of this.scratch) if (!sc.held) sc.life -= dt * 1.8;
    this.scratch = this.scratch.filter((sc) => sc.life > 0);
  }

  draw() {
    const g = this.g, d = this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.cv.width, this.cv.height);
    if (this.alpha < 0.01 || !this.slots.length) return;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.globalAlpha = this.alpha;
    // affine map from line coordinates to the screen (exact while the camera looks straight down)
    const o = this.st.project(0, 0, FIELD.baseZ), ex = this.st.project(1, 0, FIELD.baseZ);
    const u = ex.x - o.x;
    const X = (x) => o.x + x * u, Y = (y) => o.y - y * u;
    const L = this.x0 - 1.0, Rr = this.x0 + this.width + 1.0;
    const top = FIELD.stripTop, bot = FIELD.stripBottom;
    g.lineCap = 'round'; g.lineJoin = 'round';
    // the mat: sky / grass / ground
    const rad = 0.3 * u;
    g.save();
    roundRect(g, X(L), Y(top), (Rr - L) * u, (top - bot) * u, rad); g.clip();
    g.fillStyle = 'rgba(14,62,34,0.30)'; g.fillRect(X(L), Y(top), (Rr - L) * u, (top - bot) * u);
    g.fillStyle = 'rgba(120,200,255,0.30)'; g.fillRect(X(L), Y(2), (Rr - L) * u, u);
    g.fillStyle = 'rgba(214,255,170,0.16)'; g.fillRect(X(L), Y(1), (Rr - L) * u, u);
    g.fillStyle = 'rgba(150,92,40,0.46)'; g.fillRect(X(L), Y(0), (Rr - L) * u, u);
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = Math.max(2, 0.035 * u);
    roundRect(g, X(L), Y(top), (Rr - L) * u, (top - bot) * u, rad); g.stroke();
    const hline = (y, w, col, dash) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.moveTo(X(L) + 2, Y(y)); g.lineTo(X(Rr) - 2, Y(y)); g.stroke(); g.setLineDash([]); };
    hline(2, Math.max(1.5, 0.022 * u), 'rgba(190,230,255,0.85)');
    hline(1, Math.max(1.5, 0.026 * u), 'rgba(255,255,255,0.8)', [0.16 * u, 0.14 * u]);
    hline(0, Math.max(3, 0.055 * u), 'rgba(255,255,255,0.98)');
    hline(-1, Math.max(1.5, 0.022 * u), 'rgba(255,214,170,0.75)', [0.05 * u, 0.12 * u]);
    this.zoneIcons(g, Math.max(X(L) + 0.14 * u, this.rect.x + 6), Y, u);
    // "one ball between two words": a faint ball marks each space
    for (const gx of this.gaps || []) {
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = Math.max(1.5, 0.03 * u); g.setLineDash([0.07 * u, 0.07 * u]);
      g.beginPath(); g.arc(X(gx), Y(0.3), 0.3 * u, 0, TAU); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath();
      for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k * TAU) / 5; g.lineTo(X(gx) + Math.cos(a) * 0.11 * u, Y(0.3) + Math.sin(a) * 0.11 * u); }
      g.closePath(); g.fill();
    }

    // letters already written (the same lines are painted on the pitch underneath)
    g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff'; g.lineWidth = 0.21 * u;
    for (const sl of this.slots) {
      if (!sl.baked) continue;
      for (const k of sl.baked) {
        if (k.dot || k.pts.length < 2) { const p = k.pts[0]; g.beginPath(); g.arc(X(p.x), Y(p.y), 0.13 * u, 0, TAU); g.fill(); continue; }
        g.beginPath(); g.moveTo(X(k.pts[0].x), Y(k.pts[0].y)); for (const p of k.pts) g.lineTo(X(p.x), Y(p.y)); g.stroke();
      }
      if (sl.star) { g.fillStyle = '#ffd23f'; drawStar(g, X(sl.x + sl.w / 2), Y(Math.max(2.25, sl.glyph.top + 0.35)), 0.2 * u); g.fillStyle = '#ffffff'; }
    }
    const s = this.slot;
    if (s && !s.done) {
      const tr = s.tracer, off = tr.off, gl = s.glyph;
      const PX = (p) => X(s.x + p.x + off.x), PY = (p) => Y(p.y + off.y);
      const path = (k, from = 0, to = k.pts.length - 1) => { g.beginPath(); g.moveTo(PX(k.pts[from]), PY(k.pts[from])); for (let i = from + 1; i <= to; i++) g.lineTo(PX(k.pts[i]), PY(k.pts[i])); };
      const help = s.help;
      if (help !== 'memo') {
        // the model: a wide soft road
        const a = help === 'guide' ? 0.42 : 0.17;
        gl.strokes.forEach((k, i) => {
          if (i < tr.si) return;
          g.strokeStyle = `rgba(255,255,255,${i === tr.si ? a : a * 0.6})`; g.fillStyle = g.strokeStyle;
          if (k.dot) { g.beginPath(); g.arc(PX(k.pts[0]), PY(k.pts[0]), 0.15 * u, 0, TAU); g.fill(); return; }
          g.lineWidth = 0.3 * u; path(k); g.stroke();
        });
        const k = gl.strokes[tr.si];
        if (k && !k.dot && help === 'guide') {
          // moving chevrons: which way to go
          const n = k.pts.length, phase = (this.t * 1.1) % 0.5;
          for (let dd = phase; dd < k.len; dd += 0.5) {
            let i = 0; while (i < n - 1 && k.cum[i] < dd) i++;
            if (i < 1 || k.cum[i] < tr.along(tr.k) - 0.05) continue;
            const idx = (j) => (tr.rev ? n - 1 - j : j);
            const a0 = k.pts[idx(i - 1)], b0 = k.pts[idx(i)];
            const ang = Math.atan2(-(b0.y - a0.y), b0.x - a0.x);
            g.save(); g.translate(PX(b0), PY(b0)); g.rotate(ang);
            g.strokeStyle = 'rgba(255,210,63,0.95)'; g.lineWidth = Math.max(2, 0.05 * u);
            g.beginPath(); g.moveTo(-0.07 * u, -0.08 * u); g.lineTo(0.03 * u, 0); g.lineTo(-0.07 * u, 0.08 * u); g.stroke(); g.restore();
          }
        }
      }
      if (help === 'memo' && !this.spread) {
        g.strokeStyle = 'rgba(255,210,63,0.95)'; g.lineWidth = Math.max(3, 0.07 * u);
        g.beginPath(); g.moveTo(X(s.x), Y(-0.16)); g.lineTo(X(s.x + s.w), Y(-0.16)); g.stroke();
      }
      // where to start (or to carry on)
      const showStart = help !== 'memo' || s.misses >= 1;
      if (showStart && !this.demo && this.pointer === null && tr.stroke) {
        const c = tr.cursor(0), pulse = 1 + Math.sin(this.t * 6) * 0.12;
        const cx = X(s.x + c.x), cy = Y(c.y);
        if (help === 'memo') {
          g.fillStyle = 'rgba(34,197,94,0.95)'; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2, 0.035 * u);
          g.beginPath(); g.arc(cx, cy, 0.17 * u * pulse, 0, TAU); g.fill(); g.stroke();
        } else {
          g.strokeStyle = 'rgba(34,197,94,0.95)'; g.lineWidth = Math.max(3, 0.06 * u);
          g.beginPath(); g.arc(cx, cy, 0.36 * u * pulse, 0, TAU); g.stroke();
        }
        if (gl.strokes.length > 1) {
          g.fillStyle = '#14532d'; g.strokeStyle = '#ffffff';
          const nx = cx - 0.42 * u, ny = cy - 0.42 * u;
          g.beginPath(); g.arc(nx, ny, 0.17 * u, 0, TAU); g.fillStyle = '#22c55e'; g.fill();
          g.fillStyle = '#ffffff'; g.font = `700 ${Math.round(0.24 * u)}px Andika, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(String(tr.si + 1), nx, ny + 0.01 * u);
        }
      }
      // the demo trail
      if (this.demo) {
        g.strokeStyle = 'rgba(255,210,63,0.95)'; g.fillStyle = g.strokeStyle; g.lineWidth = 0.12 * u; g.setLineDash([0.01 * u, 0.2 * u]);
        for (const k of this.demo.trail) {
          if (k.dot) { g.beginPath(); g.arc(X(k.pts[0].x), Y(k.pts[0].y), 0.1 * u, 0, TAU); g.fill(); continue; }
          if (k.pts.length < 2) continue;
          g.beginPath(); g.moveTo(X(k.pts[0].x), Y(k.pts[0].y)); for (const p of k.pts) g.lineTo(X(p.x), Y(p.y)); g.stroke();
        }
        g.setLineDash([]);
      }
      // the child's own line
      g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff'; g.lineWidth = 0.21 * u;
      g.shadowColor = 'rgba(255,255,255,0.55)'; g.shadowBlur = 0.1 * u * d;
      for (const k of s.ink) {
        if (k.dot || k.pts.length < 2) { const p = k.pts[0]; g.beginPath(); g.arc(X(p.x), Y(p.y), 0.13 * u, 0, TAU); g.fill(); continue; }
        g.beginPath(); g.moveTo(X(k.pts[0].x), Y(k.pts[0].y)); for (const p of k.pts) g.lineTo(X(p.x), Y(p.y)); g.stroke();
      }
      g.shadowBlur = 0;
    }
    // lines that did not count fade away quietly
    for (const sc of this.scratch) {
      if (sc.pts.length < 2) continue;
      g.strokeStyle = `rgba(255,255,255,${0.55 * Math.max(0, sc.life)})`; g.lineWidth = 0.19 * u;
      g.beginPath(); g.moveTo(X(sc.pts[0].x), Y(sc.pts[0].y)); for (const p of sc.pts) g.lineTo(X(p.x), Y(p.y)); g.stroke();
    }
    if (this.pickMode) {
      for (const sl of this.slots) {
        const pulse = 1 + Math.sin(this.t * 5 + sl.x) * 0.06;
        g.strokeStyle = 'rgba(255,210,63,0.9)'; g.lineWidth = Math.max(2, 0.05 * u); g.setLineDash([0.12 * u, 0.12 * u]);
        g.beginPath(); g.arc(X(sl.x + sl.w / 2), Y((sl.glyph.top + sl.glyph.bottom) / 2), (Math.max(sl.w, sl.glyph.top - sl.glyph.bottom) / 2 + 0.38) * u * pulse, 0, TAU); g.stroke(); g.setLineDash([]);
      }
    }
    for (const p of this.parts) { g.globalAlpha = this.alpha * Math.min(1, p.life * 2.5); g.fillStyle = p.color; drawStar(g, X(p.x), Y(p.y), p.r * u * 1.6); }
    g.globalAlpha = 1;
    // a round window so that the real 3D ball shows through the pad, bright and sharp
    if (this.st.ball.visible && this.active) {
      const b = this.st.ballPos, q = this.st.project(b.x, b.y, b.z);
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.arc(q.x, q.y, FIELD.ballR * u * 1.16, 0, TAU); g.fill();
      g.globalCompositeOperation = 'source-over';
    }
  }

  zoneIcons(g, x, Y, u) {
    const r = Math.min(0.2 * u, 15);
    // sky: a little cloud
    g.fillStyle = 'rgba(255,255,255,0.92)';
    let cy = Y(1.5);
    g.beginPath(); g.arc(x + r * 0.7, cy + r * 0.2, r * 0.55, 0, TAU); g.arc(x + r * 1.35, cy - r * 0.15, r * 0.7, 0, TAU); g.arc(x + r * 2.0, cy + r * 0.2, r * 0.55, 0, TAU); g.fill();
    // grass: three blades
    cy = Y(0.5); g.strokeStyle = 'rgba(210,255,150,0.95)'; g.lineWidth = Math.max(2, r * 0.22);
    g.beginPath(); for (const [dx, lean] of [[0.6, -0.35], [1.25, 0], [1.9, 0.35]]) { g.moveTo(x + r * dx, cy + r * 0.6); g.quadraticCurveTo(x + r * dx, cy, x + r * (dx + lean), cy - r * 0.6); } g.stroke();
    // ground: a wiggly worm
    cy = Y(-0.5); g.strokeStyle = 'rgba(255,190,150,0.95)'; g.lineWidth = Math.max(2.5, r * 0.3);
    g.beginPath(); g.moveTo(x + r * 0.4, cy); g.quadraticCurveTo(x + r * 0.9, cy - r * 0.7, x + r * 1.3, cy); g.quadraticCurveTo(x + r * 1.7, cy + r * 0.7, x + r * 2.2, cy); g.stroke();
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
function drawStar(g, x, y, r) {
  g.beginPath();
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}
function starPath(cx, cy, r) {
  const pts = [];
  for (let k = 0; k <= 10; k++) { const a = Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r; pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr }); }
  return pts;
}
function circlePath(cx, cy, r) { const pts = []; for (let k = 0; k <= 40; k++) { const a = (k / 40) * TAU; pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); } return pts; }
/** Light smoothing of a finger line, so that sensor jitter does not look like shaky writing. */
function smoothLine(pts) {
  let out = pts;
  for (let pass = 0; pass < 2; pass++) {
    const n = [out[0]];
    for (let i = 1; i < out.length - 1; i++) n.push({ x: (out[i - 1].x + out[i].x * 2 + out[i + 1].x) / 4, y: (out[i - 1].y + out[i].y * 2 + out[i + 1].y) / 4 });
    n.push(out[out.length - 1]); out = n;
  }
  return out;
}
