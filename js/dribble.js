// dribble.js — trial mode: "the letter becomes the dribble".
// The letter lies on the pitch, very large, with a defender in each of its hollows. Tracing it moves the
// player through them, live, and the end of the line is a shot on goal. Nothing can fail: a line that goes
// nowhere only brings more help. The pitch is seen from straight above with the goal at the BOTTOM of the
// screen, because letters are written downwards: every stroke brings the ball closer to the goal.
import { THREE, Chibi, clamp, lerp, smooth, TAU } from './build3d.js';
import { glyph } from './letters.js';
import { Tracer } from './tracer.js';
import { pen } from './sheet.js';

/**
 * One entry per letter. S: metres on the pitch per letter unit; move: name of the dribble (a key of the
 * `moves` texts); foes: defenders, in the letter's own coordinates. Each one is beaten once the line has
 * gone `at` (0..1) of the way along stroke `st` (0 when left out); `dizzy` ones spin on the spot first.
 * x, y are where the defender's FEET are: under the top-down camera his body reaches about a metre further up.
 */
export const PLAY = {
  l: { S: 3.0, move: 'sprint', foes: [{ x: -0.4, y: 1.0, at: 0.42 }, { x: 0.7, y: 0.74, at: 0.54 }] },
  s: { S: 5.0, move: 'slalom', foes: [{ x: 0.5, y: 0.63, at: 0.47 }, { x: 0.4, y: 0.13, at: 0.9 }] },
  o: { S: 3.6, move: 'roulette', foes: [{ x: 0.5, y: 0.37, at: 0.93, dizzy: true }] },
};

const BASE_Z = 10.2; // base line of the last letter: just outside the penalty area, clear of every pitch line
const ROAD = 0.95;   // width of the road, in metres
const INK = 0.4;     // width of the child's own line
const SPOT = 0.44;   // radius of the mark a defender stands on
const TALL = 1.25;   // how far up the screen a leaning player reaches from his feet, in metres
const TILT = 0.75;   // how far the players lean back under the top-down camera, in radians
const HAIR = ['#4a2c17', '#1b1b1f', '#a8501f', '#7b5a3a', '#d9a441', '#2b2118'];
const SKIN = ['#f2c39b', '#c68642', '#ffdbac', '#a8693d', '#e0a878', '#8d5524'];
const turn = (from, to) => ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

export class Dribble {
  constructor(canvas, stadium, sound) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.st = stadium; this.snd = sound;
    this.rect = { x: 0, y: 0, w: 300, h: 300 };
    this.live = false; this.phase = 'idle'; this.letters = []; this.cur = 0; this.pool = []; this.parts = [];
    this.on = {}; // callbacks: touch, hint(kind, letter), passed(letter, foe), letter(i, letter), shoot, strike, goal, next
    this.pointer = null; this.sess = null; this.demo = null; this.shot = null;
    this.lefty = false; this.quick = false; this.dirty = false;
    this.t = 0; this.tp = 0; this.roadA = 0; this.paintT = 0;
    this.me = { x: 0, z: 0, h: Math.PI, ph: 0 };
    this._f = new THREE.Vector3();
    // the road, the arrows and the child's own line are a real layer of the pitch: the players run over it
    const cv = document.createElement('canvas'); cv.width = cv.height = 8;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 1, depthWrite: false, envMapIntensity: 0.2 }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.016; mesh.receiveShadow = true; mesh.renderOrder = 2; mesh.visible = false;
    stadium.scene.add(mesh);
    this.lay = { cv, g: cv.getContext('2d'), tex, mesh, ppm: 100, box: null };
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    const up = (e) => this.up(e);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', up);
  }

  get L() { return this.letters[this.cur]; }
  get tracing() { return this.phase === 'in' || this.phase === 'trace' || this.phase === 'link'; }
  /** Letter coordinates -> pitch. The letter faces the goal: its top is the far end, and the screen's right is -x. */
  world(L, lx, ly) { return { x: L.ox - (lx - L.w / 2) * L.S, z: L.oz + ly * L.S }; }
  local(L, wx, wz) { return { x: L.w / 2 - (wx - L.ox) / L.S, y: (wz - L.oz) / L.S }; }
  toLocal(e) { const r = this.cv.getBoundingClientRect(), w = this.st.ground(e.clientX - r.left, e.clientY - r.top); return this.local(this.L, w.x, w.z); }

  setRect(r) { this.rect = r; if (this.live && this.phase === 'trace' && !this.st.tween) this.st.snapShot(this.frame(this.cur)); }

  /**
   * Start a letter, or a whole word: one dribble per letter, each a little closer to the goal.
   * help: 'guide' (road and arrows), 'fade' (pale road) or 'memo' (no road: only the defenders draw the letter).
   */
  begin(text, help = 'guide', { demo = false } = {}) {
    const st = this.st, chars = [...text].filter((c) => PLAY[c]), n = chars.length;
    this.stop();
    if (!n) return false;
    this.live = true; this.cur = 0; this.roadA = 0;
    let z = BASE_Z, k = 0;
    const list = [];
    for (let i = n - 1; i >= 0; i--) {
      const ch = chars[i], g = glyph(ch), P = PLAY[ch], S = P.S;
      // in a word, each letter also sits a little further right than the one before, the way a word is read
      const L = { ch, g, P, S, ox: (n - 1 - i) * 1.3, oz: z - g.bottom * S, w: g.w, help, tries: 0, ink: [], done: false, foes: [] };
      z = L.oz + g.top * S + 1.9;
      list.unshift(L);
    }
    for (const L of list) for (const f of L.P.foes) {
      const c = this.foe(k++), p = this.world(L, f.x, f.y);
      c.root.visible = true;
      c.snap({ x: p.x, y: 0, z: p.z, ry: 0, rz: 0, rx: 0, aLx: 0, aRx: 0, aLz: -0.8, aRz: 0.8, lLx: 0, lRx: 0, lLz: -0.22, lRz: 0.22, hx: 0, hy: 0 });
      L.foes.push({ c, x: p.x, z: p.z, at: f.at, st: f.st || 0, dizzy: !!f.dizzy, done: false, h: 0, lean: 1 });
    }
    this.letters = list;
    this.layout();
    this.sun(list[0]);
    for (const m of st.midMarks || []) m.visible = z - 1.9 < 20; // a long word reaches the centre circle: no stray lines across its letters
    st.keeperReady(false); st.netBall = false; st.mode = 'write';
    this.arm();
    const L = this.L, a = this.pathPoint(L, 0, 0), b = this.follow(L, 0, 0);
    this.me = { x: b.x, z: b.z, h: Math.atan2(a.x - b.x, a.z - b.z), ph: 0 };
    st.striker.snap({ x: b.x, y: 0, z: b.z, ry: this.me.h, rz: 0, rx: 0, aLx: 0, aRx: 0, aLz: -0.28, aRz: 0.28, lLx: 0, lRx: 0, lLz: 0, lRz: 0, hx: 0, hy: 0 });
    const far = Math.hypot(st.ballPos.x - a.x, st.ballPos.z - a.z);
    st.ball.visible = true; st.ballHop(a.x, a.z, this.quick ? 0.3 : far > 6 ? 0.75 : 0.55, far > 6 ? 2.2 : 1.2);
    this.phase = 'in';
    st.goTo(this.frame(0), this.quick ? 0.15 : 0.85, { done: () => { if (!this.live || this.phase !== 'in') return; this.phase = 'trace'; if (demo) this.playDemo(); } });
    this.paint();
    return true;
  }

  stop() {
    const st = this.st;
    for (const c of this.pool) { c.root.visible = false; c.tilt = 0; }
    this.lay.mesh.visible = false; st.striker.tilt = 0;
    if (this.live) { st.netBall = false; this.sun(null); for (const m of st.midMarks || []) m.visible = true; }
    this.live = false; this.phase = 'idle'; this.pointer = null; this.sess = null; this.demo = null; this.shot = null; this.letters = []; this.parts = []; this.roadA = 0;
  }

  /** "Show me": the road comes back for the letter being written, and the ball shows the way. */
  showRoad() {
    const L = this.L;
    if (!this.live || this.phase !== 'trace' || !L || L.done) return false;
    L.help = 'guide'; this.dirty = true;
    this.playDemo();
    return true;
  }

  /** Shadows only fall near where the sun is aimed: aim it at the letter being written (null: back to the goal). */
  sun(L) { const s = this.st.sun, shift = L ? clamp(L.oz + (L.g.top * L.S) / 2 - 8, 0, 40) : 0; s.position.z = 15 + shift; s.target.position.z = 6 + shift; }

  foe(i) {
    const st = this.st;
    if (!this.pool[i]) {
      const c = new Chibi({ shirt: '#3a3f55', shorts: '#1b1f33', socks: '#3a3f55', boots: '#111111', hair: HAIR[i % HAIR.length], skin: SKIN[i % SKIN.length] });
      st.scene.add(c.root); this.pool[i] = c;
    }
    const kit = st.keeperDef.kit;
    this.pool[i].shirtMat.color.set(kit === st.strikerColor ? '#111827' : kit);
    return this.pool[i];
  }

  arm() {
    const L = this.L;
    L.tracer = new Tracer(L.g, { tol: 0.95 / L.S, startTol: 1.2 / L.S, look: 1.5 / L.S, free: false, lefty: this.lefty });
    L.ink = [];
  }

  /** Size the layer on the grass so that it covers every letter of this round. */
  layout() {
    const lay = this.lay, B = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    for (const L of this.letters) { const b = this.boxOf(L, 1.5, SPOT + 0.25); B.x0 = Math.min(B.x0, b.x0); B.x1 = Math.max(B.x1, b.x1); B.z0 = Math.min(B.z0, b.z0); B.z1 = Math.max(B.z1, b.z1); }
    const w = B.x1 - B.x0, h = B.z1 - B.z0;
    lay.ppm = Math.min(this.st.small ? 76 : 104, Math.sqrt((this.st.small ? 0.9e6 : 1.5e6) / (w * h)));
    lay.box = B;
    lay.cv.width = Math.ceil(w * lay.ppm); lay.cv.height = Math.ceil(h * lay.ppm);
    lay.tex.dispose(); // the size changed: let three allocate a new texture
    lay.mesh.scale.set(w, h, 1);
    lay.mesh.position.set((B.x0 + B.x1) / 2, 0.016, (B.z0 + B.z1) / 2);
    lay.mesh.visible = true;
  }

  /** Bounding box of a letter on the pitch: its strokes with margin m, its defenders with margin mf. */
  boxOf(L, m, mf) {
    const B = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    const add = (p, r) => { B.x0 = Math.min(B.x0, p.x - r); B.x1 = Math.max(B.x1, p.x + r); B.z0 = Math.min(B.z0, p.z - r); B.z1 = Math.max(B.z1, p.z + r); };
    for (const k of L.g.strokes) for (let j = 0; j < k.pts.length; j += 3) add(this.world(L, k.pts[j].x, k.pts[j].y), m);
    for (const f of L.foes) { add(f, mf); B.z1 = Math.max(B.z1, f.z + mf + TALL - 0.35); }
    return B;
  }

  /**
   * A point of stroke `si`, `d` letter units from where it starts (a negative d is behind the start).
   * rev: the stroke is being pulled from its other end (a left-hander's bar).
   */
  pathPoint(L, si, d, rev = false) {
    const k = L.g.strokes[si], n = k.pts.length;
    if (k.dot) return this.world(L, k.pts[0].x, k.pts[0].y);
    const pt = (j) => k.pts[rev ? n - 1 - j : j], al = (j) => (rev ? k.len - k.cum[n - 1 - j] : k.cum[j]);
    if (d <= 0) {
      const a = pt(0), b = pt(Math.min(3, n - 1)), len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return this.world(L, a.x + ((b.x - a.x) / len) * d, a.y + ((b.y - a.y) / len) * d);
    }
    let i = 1; while (i < n - 1 && al(i) < d) i++;
    const u = clamp((d - al(i - 1)) / Math.max(1e-6, al(i) - al(i - 1)), 0, 1), a = pt(i - 1), b = pt(i);
    return this.world(L, lerp(a.x, b.x, u), lerp(a.y, b.y, u));
  }

  /** Where the player runs while the line is `d` along stroke `si`: behind the ball, and further behind when the
   *  line climbs the screen, because his leaning body would otherwise hide the ball. */
  follow(L, si, d, rev = false) {
    const k = L.g.strokes[si];
    if (k.dot) { const w = this.world(L, k.pts[0].x, k.pts[0].y); return { x: w.x, z: w.z + 1.2 }; }
    const e = 0.06, d0 = clamp(d, 0, Math.max(0, k.len - e)), a = this.pathPoint(L, si, d0, rev), b = this.pathPoint(L, si, d0 + e, rev);
    const up = Math.max(0, (b.z - a.z) / (Math.hypot(b.x - a.x, b.z - a.z) || 1));
    return this.pathPoint(L, si, d - (1.0 + 0.6 * up) / L.S, rev);
  }

  /** Straight-down camera that fits letter i and its defenders in the writing area, goal towards the bottom. */
  frame(i) {
    const L = this.letters[i], st = this.st, r = this.rect;
    const B = this.boxOf(L, 0.85, 0.6), wait = this.follow(L, 0, 0);
    B.x0 = Math.min(B.x0, wait.x - 0.55); B.x1 = Math.max(B.x1, wait.x + 0.55); B.z0 = Math.min(B.z0, wait.z - 0.4); B.z1 = Math.max(B.z1, wait.z + TALL + 0.3);
    const s = Math.min(r.w / (B.x1 - B.x0), r.h / (B.z1 - B.z0), (pen.on ? 250 : 340) / L.S, 120); // pixels per metre
    const fov = 34, h = st.H / 2 / (s * Math.tan((fov * Math.PI) / 360));
    const camX = (B.x0 + B.x1) / 2 + (r.x + r.w / 2 - st.W / 2) / s, camZ = (B.z0 + B.z1) / 2 + (r.y + r.h / 2 - st.H / 2) / s;
    return { pos: [camX, h, camZ], look: [camX, 0, camZ], up: [0, 0, 1], fov };
  }

  /** The goal seen from the stand behind it: the same way round as the writing view, so nothing flips over. */
  finishShot(side) {
    const a = this.st.aspect;
    if (a < 0.85) return { pos: [side * 0.6, 8.6, -12], look: [0, 0.5, 11.5], fov: 46 }; // high in the stand: a narrow screen needs distance to show the whole goal
    return { pos: [side * 0.8, 5.2, -7.8], look: [0, 0.6, 9.4], fov: 54 }; // aimed far up the pitch: the champion stays clear of the "GOAL!" banner
  }

  // ---------------------------------------------------------------- pointer
  down(e) {
    pen.see(e);
    if (!this.live) return;
    if (this.phase === 'cele') { if (this.tp > 0.7 && !(e.pointerType === 'touch' && pen.recent)) this.finish(); return; } // a tap moves on (not a resting palm)
    if (this.phase !== 'trace' || this.st.tween || pen.palm(e)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const L = this.L; if (!L || L.done) return;
    if (this.pointer !== null) { // a palm landed just before the stylus: the stylus takes over
      if (e.pointerType !== 'pen' || this.ptype === 'pen') return;
      if (this.sess && L.tracer.si === this.sess.si0) { L.tracer.k = this.sess.k0; L.tracer.active = false; if (this.sess.ok) L.ink.pop(); }
    }
    e.preventDefault();
    this.on.touch && this.on.touch();
    if (this.demo) this.demo = null;
    const tr = L.tracer, p = this.toLocal(e);
    this.pointer = e.pointerId; this.ptype = e.pointerType;
    try { this.cv.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    const res = tr.down(p, performance.now());
    this.sess = { k0: tr.k, si0: tr.si, a0: res.ok && !tr.stroke.dot ? tr.along(tr.k) : 0, ok: res.ok, reason: res.reason, len: 0, last: p };
    if (res.restarted) L.ink = L.ink.filter((k) => k.si !== tr.si);
    if (res.ok) L.ink.push({ si: tr.si, pts: [p], dot: tr.stroke.dot });
    this.dirty = true;
  }

  move(e) {
    if (!this.live || e.pointerId !== this.pointer || !this.sess) return;
    const L = this.L; if (!L || L.done) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) {
      const p = this.toLocal(ev), s = this.sess;
      s.len += Math.hypot(p.x - s.last.x, p.y - s.last.y); s.last = p;
      if (!s.ok) continue;
      const res = L.tracer.move(p, performance.now()), ink = L.ink[L.ink.length - 1];
      if (!res.stray && ink) { ink.pts.push(p); this.dirty = true; }
      if (res.strokeDone) { this.strokeDone(res.letterDone); return; }
    }
  }

  up(e) {
    if (e.pointerId !== this.pointer) return;
    this.pointer = null;
    try { this.cv.releasePointerCapture(e.pointerId); } catch (err) { /* fine */ }
    const L = this.L, s = this.sess; this.sess = null;
    if (!this.live || this.phase !== 'trace' || !L || L.done || !s) return;
    this.dirty = true;
    const tr = L.tracer, res = s.ok ? tr.up(performance.now()) : { advanced: false };
    if (res.strokeDone) { this.strokeDone(res.letterDone); return; }
    // a long line for almost nothing went the other way round (an "o" turned clockwise comes back to its start
    // from the far side): the little it gained does not count
    const wrongWay = s.ok && tr.si === s.si0 && s.len * L.S > 2.4 && tr.along(tr.k) - s.a0 < s.len * 0.3;
    if (wrongWay) { tr.k = s.k0; L.ink.pop(); }
    else if (tr.si > s.si0 || tr.k > s.k0 + 3) return; // the line moved on: the ball simply waits where it is
    if (s.ok && !wrongWay) { const ink = L.ink[L.ink.length - 1]; if (ink && ink.pts.length < 4 && !ink.dot) L.ink.pop(); if (s.len < 0.1) return; }
    // nothing advanced: never a "wrong", only a little more help
    L.tries++;
    this.snd.nudge();
    const astray = s.ok && s.len >= 0.3; // started on the ball, then went the other way or off the road
    if (astray || L.tries >= 3) L.help = 'guide'; else if (L.tries >= 2 && L.help === 'memo') L.help = 'fade';
    if (L.help === 'guide' && L.tries >= 3 && L.tries % 2 === 1) this.playDemo();
    this.on.hint && this.on.hint(!s.ok && s.reason === 'wrong-end' ? 'end' : astray ? 'way' : 'start', L);
  }

  strokeDone(letterDone) {
    const L = this.L, st = this.st;
    this.pointer = null; this.sess = null; this.dirty = true;
    this.snd.step(L.tracer.si - 1); this.snd.buzz(8);
    if (!letterDone) { const c = L.tracer.cursor(0), p = this.world(L, c.x, c.y); st.ballHop(p.x, p.z, 0.3, 0.6); return; }
    L.done = true;
    for (const F of L.foes) if (!F.done) this.beat(L, F);
    this.snd.letter(); this.snd.buzz(18);
    this.on.letter && this.on.letter(this.cur, L);
    if (this.cur + 1 < this.letters.length) this.link(); else this.shoot();
  }

  /** On to the next letter of the word: the ball is knocked ahead and the player runs after it. */
  link() {
    const st = this.st;
    this.cur++; this.arm(); this.phase = 'link';
    this.sun(this.L);
    const p = this.pathPoint(this.L, 0, 0);
    st.ballHop(p.x, p.z, this.quick ? 0.3 : 0.55, 1.0);
    st.goTo(this.frame(this.cur), this.quick ? 0.15 : 0.6, { done: () => { if (this.live && this.phase === 'link') this.phase = 'trace'; } });
  }

  shoot() {
    const st = this.st, side = Math.random() < 0.5 ? -1 : 1, b = st.ballPos;
    st.hop = null;
    this.phase = 'shoot'; this.tp = 0; st.mode = 'finish';
    // the last defender is beaten: he carries the ball to the edge of the area, then shoots
    this.shot = { side, sx: clamp(b.x * 0.45, -1.8, 1.8), sz: Math.min(b.z, 7.4), wind: -1, from: null, to: { x: side * (1.0 + Math.random() * 0.8), y: 0.45 + Math.random() * 0.9, z: -0.06 }, T: 0.5, arc: 0.5 + Math.random() * 0.5, landed: false, clapped: false };
    st.goTo(this.finishShot(side), this.quick ? 0.25 : 0.9);
    this.paint(); // the road goes; the child's own letter stays on the grass
    this.on.shoot && this.on.shoot();
  }

  finish() {
    if (this.phase !== 'cele') return;
    this.phase = 'done'; this.st.netBall = false;
    this.on.next && this.on.next();
  }

  // ---------------------------------------------------------------- the ball shows the way
  playDemo() {
    const L = this.L;
    if (!this.live || this.phase !== 'trace' || !L || L.done || this.pointer !== null) return;
    this.demo = { si: L.tracer.si, d: 0, wait: 0.3, end: 0, trail: [], seg: null };
    this.dirty = true;
  }

  stepDemo(dt, L) {
    const dm = this.demo, st = this.st, ks = L.g.strokes;
    if (dm.wait > 0) { dm.wait -= dt; return; }
    if (dm.si >= ks.length) {
      dm.end += dt;
      if (dm.end > 0.45) { this.demo = null; this.dirty = true; const c = L.tracer.cursor(0), w = this.world(L, c.x, c.y); st.ballHop(w.x, w.z, 0.35, 0.7); }
      return;
    }
    const k = ks[dm.si];
    if (k.dot) { const w = this.world(L, k.pts[0].x, k.pts[0].y); st.ballRollTo(w.x, w.z); dm.trail.push([w]); dm.si++; dm.wait = 0.35; this.dirty = true; return; }
    if (!dm.seg) { dm.seg = []; dm.trail.push(dm.seg); }
    dm.d = Math.min(k.len, dm.d + dt * Math.max(1.1, k.len / 2.4));
    const w = this.pathPoint(L, dm.si, dm.d);
    dm.seg.push(w); st.ballRollTo(w.x, w.z); this.dirty = true;
    if (dm.d >= k.len) { dm.si++; dm.d = 0; dm.seg = null; dm.wait = 0.3; }
  }

  // ---------------------------------------------------------------- players
  /** A beaten defender ends up on his back, away from the ball: he never lies across the road. */
  beat(L, F) {
    const c = F.c, b = this.st.ballPos;
    let dx = F.x - b.x, dz = F.z - b.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    F.done = true; this.dirty = true;
    c.set({ ry: Math.atan2(-dx, -dz), rx: -1.45, rz: 0, y: -0.2, hy: 0, hx: 0.5, aLz: -2.1, aRz: 2.1, aLx: 0, aRx: 0, lLx: -1.0, lRx: -0.5, lLz: -0.3, lRz: 0.3 }, F.dizzy ? 6 : 9);
    c.pose.x = F.x + dx * 0.3; c.pose.z = F.z + dz * 0.3;
    for (let i = 0; i < 9; i++) { const a = Math.random() * TAU, v = 1.2 + Math.random() * 1.8; this.parts.push({ x: F.x, y: 1.2, z: F.z, vx: Math.cos(a) * v, vy: 1.5 + Math.random() * 2.5, vz: Math.sin(a) * v, life: 0.6 + Math.random() * 0.4 }); }
    this.on.passed && this.on.passed(L, F);
  }

  watch(dt, L, si, frac) {
    const b = this.st.ballPos;
    for (const F of L.foes) {
      if (F.done) continue;
      if (si > F.st || (si === F.st && frac >= F.at)) { this.beat(L, F); continue; }
      F.h += turn(F.h, Math.atan2(b.x - F.x, b.z - F.z)) * (1 - Math.exp(-9 * dt));
      const giddy = F.dizzy && si === F.st ? Math.max(0, frac) : 0;
      F.c.set({ ry: F.h, y: Math.abs(Math.sin(this.t * 6 + F.x)) * 0.04, hy: Math.sin(this.t * 10) * 0.45 * giddy, rz: Math.sin(this.t * 7) * 0.18 * giddy }, 14);
    }
  }

  runTo(dt, tx, tz, face, maxV = 9) {
    const m = this.me, S = this.st.striker;
    const dx = tx - m.x, dz = tz - m.z, dist = Math.hypot(dx, dz);
    const v = Math.min((dist * (1 - Math.exp(-14 * dt))) / Math.max(dt, 1e-4), maxV), mv = Math.min(dist, v * dt);
    if (dist > 1e-4) { m.x += (dx / dist) * mv; m.z += (dz / dist) * mv; }
    m.h += turn(m.h, v > 0.7 ? Math.atan2(dx, dz) : face) * (1 - Math.exp(-12 * dt));
    m.ph += v * dt * 2.5;
    const g = clamp(v / 4, 0, 1), sw = Math.sin(m.ph) * 0.95 * g;
    S.set({ ry: m.h, y: Math.abs(Math.sin(m.ph)) * 0.08 * g, rx: 0.16 * g, rz: 0, lLx: sw, lRx: -sw, lLz: 0, lRz: 0, aLx: -sw * 0.85, aRx: sw * 0.85, aLz: -0.28, aRz: 0.28, hx: 0, hy: 0 }, 24);
    S.pose.x = S.cur.x = m.x; S.pose.z = S.cur.z = m.z;
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    if (!this.live) return;
    this.t += dt;
    const st = this.st, L = this.L, S = st.striker, K = st.keeper, b = st.ballPos;
    const a0 = this.roadA;
    this.roadA += ((this.phase === 'trace' ? 1 : 0) - this.roadA) * (1 - Math.exp(-9 * dt));
    if (Math.abs(this.roadA - a0) > 0.002) this.dirty = true;
    if (this.tracing && L) {
      const tr = L.tracer, si = Math.min(tr.si, L.g.strokes.length - 1), k = L.g.strokes[si];
      const d = k.dot ? 0 : tr.done ? k.len : tr.along(tr.k);
      if (this.demo) this.stepDemo(dt, L);
      else if (!st.hop) {
        const pushing = this.pointer !== null && this.sess && this.sess.ok; // the ball runs a little ahead of the stylus
        const want = this.pathPoint(L, si, Math.min(k.len || 0, d + (pushing ? 0.7 / L.S : 0)), tr.rev);
        const q = 1 - Math.exp(-24 * dt);
        st.ballRollTo(b.x + (want.x - b.x) * q, b.z + (want.z - b.z) * q);
        if (this.pointer === null && this.phase === 'trace') { b.y += Math.abs(Math.sin(this.t * 4.2)) * 0.16; st.ball.position.y = b.y; } // "take me!"
      }
      const tg = this.follow(L, si, d, tr.rev);
      this.runTo(dt, tg.x, tg.z, Math.atan2(b.x - this.me.x, b.z - this.me.z));
      for (const M of this.letters) this.watch(dt, M, M === L && !this.demo ? tr.si : -1, d / (k.len || 1));
      // the arrows move: repaint a few times a second even when nothing else changes
      this.paintT += dt;
      if (L.help === 'guide' && this.phase === 'trace' && this.paintT > 1 / 30) this.dirty = true;
      if (this.pointer === null && this.phase === 'trace' && this.paintT > 1 / 20 && (L.help !== 'memo' || tr.si > 0 || tr.k > 0)) this.dirty = true; // the green ring breathes
    } else if (this.phase === 'shoot') {
      this.tp += dt;
      const sh = this.shot, far = Math.hypot(sh.sx - b.x, sh.sz - b.z);
      if (sh.wind < 0) {
        if (far > 0.05) { const step = Math.min(far, 8.2 * dt); st.ballRollTo(b.x + ((sh.sx - b.x) / far) * step, b.z + ((sh.sz - b.z) / far) * step); }
        else if (this.tp > (this.quick ? 0.2 : 0.6)) sh.wind = this.tp;
        this.runTo(dt, b.x + 0.2, b.z + 0.6, Math.PI, 9);
      } else {
        this.runTo(dt, b.x + 0.2, b.z + 0.5, Math.PI, 7.5);
        S.set({ ry: Math.PI, lRx: 1.15, lLx: -0.2, rx: -0.05, aLz: -1.2, aRz: 0.9 }, 30); // the leg goes back
      }
      if (sh.wind >= 0 && this.tp >= sh.wind + 0.2) {
        this.phase = 'fly'; this.tp = 0; sh.from = b.clone(); st.netHit = false; st.shake = 0.05;
        this.me.h = Math.PI;
        st.keeperDive(-sh.side, 1); // the keeper always goes the wrong way
        S.set({ ry: Math.PI, lRx: -1.45, lLx: 0.25, rx: -0.22, y: 0.05, aLz: -1.5, aRz: 1.1, aLx: 0.5, aRx: -0.6 }, 34);
        this.on.strike && this.on.strike();
      }
    } else if (this.phase === 'fly') {
      this.tp += dt;
      const sh = this.shot, at = (u) => ({ x: lerp(sh.from.x, sh.to.x, u), y: lerp(sh.from.y, sh.to.y, u) + sh.arc * 4 * u * (1 - u), z: lerp(sh.from.z, sh.to.z, u) });
      const u = Math.min(1, this.tp / sh.T), p = at(u), prev = b.clone();
      b.set(p.x, p.y, p.z); st.spinBall(prev, b, 2.2);
      if (this.tp > 0.22) S.set({ lRx: 0, lLx: 0, rx: 0, y: 0, aLz: -0.3, aRz: 0.3, aLx: 0, aRx: 0 }, 9);
      if (!sh.landed && this.tp > 0.36) { sh.landed = true; K.set({ y: 0.2 }, 14); }
      if (u >= 1) {
        const p0 = at(0.98);
        st.ballVel.set((p.x - p0.x) / (0.02 * sh.T), (p.y - p0.y) / (0.02 * sh.T), (p.z - p0.z) / (0.02 * sh.T));
        this.phase = 'cele'; this.tp = 0; st.netBall = true; st.shake = 0.1;
        st.cheer(1); st.confetti();
        this.on.goal && this.on.goal();
      }
    } else if (this.phase === 'cele') {
      this.tp += dt;
      st.ballPhysics(dt);
      const c = this.tp, sh = this.shot;
      if (!sh.landed && c > 0.1) { sh.landed = true; K.set({ y: 0.2 }, 14); }
      if (c < 0.7) this.runTo(dt, sh.sx * 0.6, 5.2, Math.PI, 6); // he runs to his fans behind the goal
      if (!sh.clapped && c > 0.75) { // every keeper is a good sport: gets back up and claps
        sh.clapped = true; st.keeperMode = 'clap';
        K.set({ x: K.cur.x * 0.55, y: 0, rz: 0, rx: 0.05, hy: 0, hx: 0, aLx: -1.25, aRx: -1.25, aLz: -0.2, aRz: 0.2, lLz: -0.12, lRz: 0.12, lLx: 0, lRx: 0 }, 6);
      }
      if (c >= 0.7) S.set({ y: Math.abs(Math.sin((c - 0.7) * 7.5)) * 0.36, ry: Math.PI + Math.sin(c * 3) * 0.25, rx: 0, rz: 0, aLz: -2.7 + Math.sin(c * 15) * 0.18, aRz: 2.7 - Math.sin(c * 15) * 0.18, aLx: 0, aRx: 0, lLx: Math.sin(c * 15) * 0.2, lRx: -Math.sin(c * 15) * 0.2 }, 14);
      else S.set({ aLz: -2.7, aRz: 2.7 }, 14);
      if (this.tp > 2.9) this.finish();
    }
    // seen from straight above, a player is only a head of hair: everybody leans back towards the top of the
    // screen, like the figures of an old top-down game. The grass itself stays flat, so the letter keeps its shape.
    const down = clamp(-this._f.set(0, 0, -1).applyQuaternion(st.cam.quat).y, 0, 1), lean = TILT * smooth((down - 0.7) / 0.3);
    S.tilt = lean;
    for (const M of this.letters) for (const F of M.foes) { F.lean += ((F.done ? 0 : 1) - F.lean) * (1 - Math.exp(-10 * dt)); F.c.tilt = lean * F.lean; F.c.update(dt); }
    for (const p of this.parts) { p.life -= dt; p.vy -= 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    if (this.parts.length) this.parts = this.parts.filter((p) => p.life > 0);
    if (this.dirty && this.live) { this.paint(); this.paintT = 0; }
  }

  /** Redraw the layer lying on the grass. Everything here is measured in metres on the pitch. */
  paint() {
    const lay = this.lay, g = lay.g, B = lay.box;
    this.dirty = false;
    if (!B) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, lay.cv.width, lay.cv.height);
    g.setTransform(lay.ppm, 0, 0, lay.ppm, -B.x0 * lay.ppm, -B.z0 * lay.ppm);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const tracing = this.tracing;
    for (const L of this.letters) {
      const W = (p) => this.world(L, p.x, p.y);
      const line = (pts, from = 0) => { g.beginPath(); for (let j = from; j < pts.length; j++) { const w = W(pts[j]); if (j === from) g.moveTo(w.x, w.z); else g.lineTo(w.x, w.z); } g.stroke(); };
      // every defender guards a marked spot: once the road has gone, the spots are what draws the letter
      if (tracing) for (const F of L.foes) {
        if (F.done) continue;
        g.fillStyle = 'rgba(255,90,95,0.34)'; g.beginPath(); g.arc(F.x, F.z, SPOT, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 0.055; g.setLineDash([0.17, 0.15]); g.stroke(); g.setLineDash([]);
      }
      if (L === this.L && !L.done && tracing) {
        const tr = L.tracer, help = L.help, A = this.roadA;
        if (help !== 'memo' && A > 0.01) {
          const a = (help === 'guide' ? 0.42 : 0.2) * A;
          L.g.strokes.forEach((k, i) => {
            if (i < tr.si) return;
            g.strokeStyle = g.fillStyle = `rgba(255,255,255,${i === tr.si ? a : a * 0.6})`; g.lineWidth = ROAD;
            if (k.dot) { const w = W(k.pts[0]); g.beginPath(); g.arc(w.x, w.z, ROAD * 0.5, 0, TAU); g.fill(); return; }
            if (i === tr.si) { g.beginPath(); for (let j = tr.k; j < k.pts.length; j++) { const p = tr.pt(j), w = W(p); if (j === tr.k) g.moveTo(w.x, w.z); else g.lineTo(w.x, w.z); } g.stroke(); } else line(k.pts);
          });
          const k = tr.stroke;
          if (k && !k.dot && help === 'guide') { // moving arrows: which way to go
            const step = 1.5 / L.S, phase = (this.t * 0.75 * step) % step, n = k.pts.length, done = tr.along(tr.k);
            g.strokeStyle = `rgba(255,210,63,${0.95 * A})`; g.lineWidth = 0.15;
            for (let dd = phase; dd < k.len; dd += step) {
              if (dd < done + 0.3 / L.S) continue;
              let i = 1; while (i < n - 1 && tr.along(i) < dd) i++;
              const w0 = W(tr.pt(i - 1)), w1 = W(tr.pt(i)), ang = Math.atan2(w1.z - w0.z, w1.x - w0.x);
              g.save(); g.translate(w1.x, w1.z); g.rotate(ang);
              g.beginPath(); g.moveTo(-0.2, -0.25); g.lineTo(0.09, 0); g.lineTo(-0.2, 0.25); g.stroke(); g.restore();
            }
          }
        }
        if (this.demo) { // the way the ball has just shown
          g.strokeStyle = g.fillStyle = 'rgba(255,210,63,0.95)'; g.lineWidth = 0.2; g.setLineDash([0.02, 0.42]);
          for (const seg of this.demo.trail) {
            if (seg.length < 2) { g.beginPath(); g.arc(seg[0].x, seg[0].z, 0.2, 0, TAU); g.fill(); continue; }
            g.beginPath(); g.moveTo(seg[0].x, seg[0].z); for (const w of seg) g.lineTo(w.x, w.z); g.stroke();
          }
          g.setLineDash([]);
        } else if (this.pointer === null && tr.stroke && this.phase === 'trace' && (help !== 'memo' || tr.si > 0 || tr.k > 0)) { // where to put the stylus: on the ball
          const c = tr.cursor(0), w = W(c), pulse = 1 + Math.sin(this.t * 6) * 0.1;
          g.strokeStyle = `rgba(34,197,94,${0.95 * A})`; g.lineWidth = 0.13;
          g.beginPath(); g.arc(w.x, w.z, 0.62 * pulse, 0, TAU); g.stroke();
        }
      }
      // the child's own line
      g.strokeStyle = g.fillStyle = '#ffffff'; g.lineWidth = INK;
      for (const k of L.ink) {
        if (k.dot || k.pts.length < 2) { const w = W(k.pts[0]); g.beginPath(); g.arc(w.x, w.z, INK * 0.62, 0, TAU); g.fill(); continue; }
        line(k.pts);
      }
    }
    lay.tex.needsUpdate = true;
  }

  /** Stars that fly off a beaten defender, drawn over the 3D picture. */
  draw() {
    if (!this.live || !this.parts.length) return;
    const g = this.g, st = this.st, d = this.cv.width / st.W;
    g.setTransform(d, 0, 0, d, 0, 0);
    const u = Math.abs(st.project(1, 0, BASE_Z).x - st.project(0, 0, BASE_Z).x); // rough pixels per metre
    g.fillStyle = '#ffd23f';
    for (const p of this.parts) {
      const q = st.project(p.x, Math.max(0, p.y), p.z), r = clamp(u * 0.16, 5, 16);
      g.globalAlpha = Math.min(1, p.life * 2.5);
      g.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r; g.lineTo(q.x + Math.cos(a) * rr, q.y + Math.sin(a) * rr); }
      g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
  }
}
