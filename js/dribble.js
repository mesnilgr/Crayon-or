// dribble.js — trial mode: "the letter becomes the dribble".
// The writing line is painted on the pitch and seen from straight above, with the goal on the RIGHT the way a
// match is shown on television: writing from left to right is moving towards the goal. The hollows of each
// letter hold obstacles (real defenders at the giant size, training cones at the smaller ones), a team-mate
// waits on every dot, and the last stroke sends the ball to the striker, who scores. Nothing can fail: a line
// that goes nowhere only brings more help.
import { THREE, Chibi, clamp, lerp, smooth, TAU } from './build3d.js';
import { glyph, layout, LETTER_GAP } from './letters.js';
import { Tracer } from './tracer.js';
import { pen } from './sheet.js';
import { FIELD, SHOTS } from './stadium.js';
import { Nib } from './ink.js';
import { roomy, lookAt, midHeight } from './desk.js';

const END_Z = 10.4;  // where the writing line stops: just outside the penalty area
const MID = 1.9;     // metres on the pitch per letter unit at the middle size (1 at the mini size, as in the matches)
const GIANT = { l: 3.0, i: 4.4, t: 3.4, s: 5.0, o: 3.6 }; // … and at the giant size, letter by letter
const GIANT_ANY = 3.8;
const TOL = { guide: 0.44, fade: 0.4, memo: 0.37 }; // the corridor of the matches, in letter units
const TALL = 1.25;   // how far up the screen a leaning player reaches from his feet, in metres
const TILT = 0.75;   // how far the players lean back under the top-down camera, in radians
const SPOT = 0.44;   // radius of the mark a defender stands on
const CONE = 0.105;  // size of a training cone, per metre of letter unit
const PUNCT = ".,!?'-";
const HAIR = ['#4a2c17', '#1b1b1f', '#a8501f', '#7b5a3a', '#d9a441', '#2b2118'];
const SKIN = ['#f2c39b', '#c68642', '#ffdbac', '#a8693d', '#e0a878', '#8d5524'];
const STAND = { rz: 0, rx: 0, aLx: 0, aRx: 0, lLx: 0, lRx: 0, hx: 0, hy: 0 };
const turn = (from, to) => ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

/**
 * Defenders placed by hand for the giant size, in the letter's own coordinates. x, y are where their FEET are
 * (their body reaches about a metre further up the screen); `at` is the share of the first stroke after which
 * they are beaten; `dizzy` ones spin on the spot first. Every other letter gets its obstacles from spots().
 */
const HAND = {
  l: [{ x: -0.4, y: 1.0, at: 0.42 }, { x: 0.7, y: 0.74, at: 0.54 }],
  s: [{ x: 0.5, y: 0.63, at: 0.47 }, { x: 0.4, y: 0.13, at: 0.9 }],
  o: [{ x: 0.5, y: 0.37, at: 0.93, dizzy: true }],
};

/** The dribble a letter stands for (a key of the `moves` texts). */
export function moveOf(ch) {
  const g = glyph(ch), base = ch.normalize('NFD')[0];
  if (!g) return 'crochet';
  if (g.strokes.length > 1 && g.strokes.some((k) => k.dot)) return 'onetwo';
  if (g.strokes.some((k) => k.bar)) return 'pass';
  if ('oOadgqbpeQD0689'.includes(base)) return 'roulette';
  if ('sSzZ235'.includes(base)) return 'slalom';
  if ('nmhNM'.includes(base)) return 'sombrero';
  if ('lI1'.includes(base)) return 'sprint';
  if ('uUvVwW'.includes(base)) return 'pont';
  return 'crochet';
}

const spotCache = new Map();
/**
 * Where to put obstacles around a letter, whatever the letter: first in its real hollows (the bowls of an s,
 * under the arch of an n), otherwise beside the line on alternating sides, like slalom poles.
 * o: { n: how many, dmin: least distance to the line, fd: distance of a pole from the line, drop: how far below
 * the middle of a hollow the feet go } — all in letter units. Returns [{ x, y, atLen }]: the obstacle is beaten
 * once the line has gone atLen along the letter.
 */
function spots(g, o) {
  const key = [g.ch, o.n, o.dmin.toFixed(3), o.fd.toFixed(3), o.drop.toFixed(3)].join('|');
  if (spotCache.has(key)) return spotCache.get(key);
  const P = []; let total = 0;
  g.strokes.forEach((k, si) => { if (k.dot) return; k.pts.forEach((p, j) => P.push({ x: p.x, y: p.y, s: total + k.cum[j], si })); total += k.len; });
  const out = [];
  if (P.length > 1) {
    const dist = (x, y) => { let m = 1e9; for (const p of P) { const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < m) m = d; } return Math.sqrt(m); };
    const free = (x, y) => out.every((q) => Math.hypot(q.x - x, q.y - y) >= 0.4);
    // 1. real hollows: places with the line on most sides
    const cand = [], bins = new Uint8Array(16);
    for (let y = g.bottom - 0.1; y <= g.top + 0.1; y += 0.05) for (let x = g.left - 0.1; x <= g.right + 0.1; x += 0.05) {
      let d2 = 1e9; bins.fill(0);
      for (const p of P) { const dx = p.x - x, dy = p.y - y, q = dx * dx + dy * dy; if (q < d2) d2 = q; if (q < 1.21) bins[Math.floor((Math.atan2(dy, dx) / TAU + 1) * 16) % 16] = 1; }
      const d = Math.sqrt(d2); if (d < o.dmin) continue;
      let e = 0; for (const b of bins) e += b;
      if (e >= 10) cand.push({ x, y, score: Math.min(d, 0.5) + e / 64 });
    }
    cand.sort((a, b) => b.score - a.score);
    for (const c of cand) {
      if (out.length >= o.n) break;
      if (!free(c.x, c.y)) continue;
      const y = o.drop && dist(c.x, c.y - o.drop) >= o.dmin ? c.y - o.drop : c.y; // a standing player: his feet go lower, his body fills the hollow
      let near = 1e9, last = 0;
      for (const p of P) near = Math.min(near, Math.hypot(p.x - c.x, p.y - c.y));
      for (const p of P) if (Math.hypot(p.x - c.x, p.y - c.y) <= near * 1.3 + 0.02) last = p.s;
      out.push({ x: c.x, y, atLen: Math.min(last + 0.05, total * 0.94) });
    }
    // 2. a letter without any hollow (l, i, t, v…): poles beside the line
    if (!out.length && total > 0.3) {
      const at = (s) => { let i = 1; while (i < P.length - 1 && (P[i].s < s || P[i].si !== P[i - 1].si)) i++; const a = P[i - 1], b = P[i], len = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: b.x, y: b.y, tx: (b.x - a.x) / len, ty: (b.y - a.y) / len }; };
      let side = 1;
      for (const f of total > 1.2 ? [0.28, 0.66, 0.47, 0.85] : [0.5, 0.25, 0.75]) {
        if (out.length >= o.n) break;
        const q = at(f * total);
        for (const sgn of [side, -side]) {
          const x = q.x - q.ty * o.fd * sgn, y = q.y + q.tx * o.fd * sgn;
          if (dist(x, y) < o.fd * 0.86 || !free(x, y) || y < g.bottom - 0.5 || y > g.top + 0.5) continue;
          out.push({ x, y, atLen: Math.min(f * total + o.fd * 0.6, total * 0.94) }); side = -sgn; break;
        }
      }
    }
  }
  spotCache.set(key, out);
  return out;
}

let coneParts = null;
function coneMesh() {
  if (!coneParts) coneParts = { body: new THREE.ConeGeometry(0.8, 2.3, 16).translate(0, 1.15, 0), foot: new THREE.CylinderGeometry(1.2, 1.2, 0.16, 18).translate(0, 0.08, 0), mat: new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.55 }) };
  const g = new THREE.Group();
  for (const geo of [coneParts.body, coneParts.foot]) { const m = new THREE.Mesh(geo, coneParts.mat); m.castShadow = true; g.add(m); }
  return g;
}

export class Dribble {
  constructor(canvas, stadium, sound) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.st = stadium; this.snd = sound;
    this.rect = { x: 0, y: 0, w: 300, h: 300 };
    this.live = false; this.phase = 'idle'; this.slots = []; this.cur = 0; this.parts = []; this.fly = [];
    this.size = 'mini'; this.S = 1; this.K = 0.32; this.px = 130; this.width = 0; this.Z0 = END_Z; this.XB = 0.5; this.gaps = []; this.style = '';
    this.foes = []; this.mates = []; this.cones = []; // players and cones, kept from one round to the next
    this.on = {}; // callbacks: touch, hint(kind), need(kind), pass(kind), passed(kind), letter(i), ink(what), shoot, strike, goal, next
    this.pointer = null; this.sess = null; this.demo = null; this.shot = null; this.nib = null; this.lineNo = 0; this.text = ''; this.pxu = 100;
    this.lefty = false; this.quick = false; this.dirty = false;
    this.t = 0; this.tp = 0; this.roadA = 0; this.paintT = 0;
    this.me = { x: 0, z: 0, h: 0, ph: 0 };
    this.qLean = new THREE.Quaternion(); this._z = new THREE.Vector3(0, 0, 1); this._f = new THREE.Vector3(); this._a = new THREE.Vector3();
    // the lines, the road, the arrows and the child's own writing are a real layer of the pitch: players run over it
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

  get L() { return this.slots[this.cur]; }
  get tracing() { return this.phase === 'in' || this.phase === 'trace' || this.phase === 'pan'; }
  get giant() { return this.size === 'giant'; }
  /** The writing line -> the pitch. X runs along the line towards the goal (the screen's right is -z), Y is up the letter (the screen's top is -x). */
  world(X, Y) { return { x: this.XB - Y * this.S, z: this.Z0 - X * this.S }; }
  /** A point of letter L, in the letter's own coordinates -> the pitch. */
  wpt(L, p) { return this.world(L.x + p.x, p.y); }
  /** A point of the screen -> the writing line, and -> the letter being written. */
  toLine(x, y) { const r = this.cv.getBoundingClientRect(), w = this.st.ground(x - r.left, y - r.top); return { x: (this.Z0 - w.z) / this.S, y: (this.XB - w.x) / this.S }; }
  toLocal(e) { const p = this.toLine(e.clientX, e.clientY); p.x -= this.L.x; return p; }

  setRect(r) { this.rect = r; if (this.live && this.phase === 'trace' && !this.st.tween) this.st.snapShot(this.frame()); }

  /**
   * Start a letter, a word or a sentence.
   * size: 'giant' (one letter, real defenders), 'mid' or 'mini' (cones; mini is the size of the matches);
   * help: 'guide' (road and arrows), 'fade' (pale road) or 'memo' (no road); px: pixels per letter unit at the
   * mini size; shot: a key of SHOTS to choose how the goal is scored.
   */
  begin(text, { size = 'mini', help = 'guide', demo = false, px = 130, shot = '' } = {}) {
    const st = this.st, lay = layout(text, LETTER_GAP);
    this.stop();
    if (!lay.slots.length) return false;
    if (lay.slots.length > 1 && size === 'giant') size = 'mid';
    const giant = size === 'giant', S = giant ? GIANT[lay.slots[0].ch] || GIANT_ANY : size === 'mid' ? MID : 1;
    this.live = true; this.cur = 0; this.lineNo++; this.text = text; this.size = size; this.S = S; this.K = giant ? 1 : (0.3 * S) / 0.95; this.px = px; this.style = shot;
    this.ps = clamp(0.62 * S, 0.62, 1); // the players are about as tall as a letter at the mini size, life-size from the middle size up
    this.X0 = giant ? -2.4 : lay.slots.length === 1 ? -Math.max(1.0, 4.1 - lay.width) : -1.0; // where the writing lines start
    this.width = lay.width; this.Z0 = END_Z + lay.width * S; this.XB = 0.5 * S; this.gaps = lay.gaps || []; this.roadA = 0; this.fly = [];
    const many = lay.slots.length > 1, last = lay.slots.length - 1;
    let nf = 0, nm = 0, nc = 0;
    this.slots = lay.slots.map((s, i) => {
      const g = s.glyph, before = []; let sum = 0;
      for (const k of g.strokes) { before.push(sum); sum += k.len || 0; }
      const L = { ch: s.ch, g, x: s.x, w: s.w, help, tries: 0, ink: [], done: false, tracer: null, obs: [], mates: {}, before, total: sum };
      const hand = giant && HAND[s.ch];
      const list = PUNCT.includes(s.ch) ? [] : hand ? hand.map((f) => ({ x: f.x, y: f.y, atLen: f.at * g.strokes[0].len, dizzy: !!f.dizzy }))
        : spots(g, giant ? { n: 2, dmin: 0.62 / S, fd: 1.6 / S, drop: 0.45 / S } : { n: many ? 1 : 2, dmin: 0.2, fd: 0.36, drop: 0 });
      for (const f of list) {
        const w = this.world(L.x + f.x, f.y), o = { x: w.x, z: w.z, atLen: f.atLen, dizzy: !!f.dizzy, done: false, h: Math.PI / 2, k: 1, t: -1, dx: 0, dz: 0 };
        if (giant) {
          o.c = this.foe(nf++); o.c.root.visible = true;
          o.c.snap({ x: w.x, y: 0, z: w.z, ry: o.h, ...STAND, aLz: -0.8, aRz: 0.8, lLz: -0.22, lRz: 0.22 });
        } else {
          o.m = this.cone(nc++); o.m.visible = true; o.m.scale.setScalar(CONE * S); o.m.position.set(w.x, 0, w.z); o.m.quaternion.identity();
        }
        L.obs.push(o);
      }
      // a team-mate waits on every dot — except the full stop that ends the text: that one is the shot
      g.strokes.forEach((k, si) => {
        if (!k.dot || nm >= 8 || (i === last && si === g.strokes.length - 1 && '.!?'.includes(s.ch))) return;
        const w = this.world(L.x + k.pts[0].x, k.pts[0].y), c = this.mate(nm);
        c.root.visible = true; c.root.scale.setScalar(this.ps);
        c.snap({ x: w.x, y: 0, z: w.z, ry: Math.PI / 2, ...STAND, aLz: -2.3, aRz: 2.3, lLz: -0.15, lRz: 0.15 });
        L.mates[si] = { c, x: w.x, z: w.z, got: false, ph: nm++ };
      });
      return L;
    });
    this.layout();
    this.sun();
    for (const m of st.midMarks || []) m.visible = this.Z0 + 1.4 * S < 20; // a long line reaches the centre circle: no stray marks across the letters
    st.keeperReady(false); st.netBall = false; st.mode = 'write'; st.hop = null;
    this.arm();
    // the striker runs on the letter at the giant size; otherwise he waits for the ball at the end of the line
    const L = this.L;
    if (giant) { const a = this.wpt(L, L.g.strokes[0].pts[0]), b = this.follow(L, 0, 0); this.me = { x: b.x, z: b.z, h: Math.atan2(a.x - b.x, a.z - b.z), ph: 0 }; }
    else this.me = { x: 0, z: END_Z - 1.7, h: 0, ph: 0 };
    st.striker.lean = this.qLean; st.striker.root.scale.setScalar(this.ps);
    st.striker.snap({ x: this.me.x, y: 0, z: this.me.z, ry: this.me.h, ...STAND, aLz: -0.28, aRz: 0.28, lLz: 0, lRz: 0 });
    const a = this.spot() || this.world(L.x - 0.4, 0.3), far = Math.hypot(st.ballPos.x - a.x, st.ballPos.z - a.z);
    st.ball.visible = true; this.send(a.x, a.z, far > 6 ? 0.75 : 0.5, far > 6 ? 2.2 : 1.0);
    this.phase = 'in';
    st.goTo(this.frame(), this.quick ? 0.15 : 0.85, { done: () => { if (!this.live || this.phase !== 'in') return; this.phase = 'trace'; if (demo) this.playDemo(); } });
    this.paint();
    return true;
  }

  stop() {
    const st = this.st;
    for (const c of [...this.foes, ...this.mates]) c.root.visible = false;
    for (const m of this.cones) m.visible = false;
    this.lay.mesh.visible = false; st.striker.lean = null; st.striker.root.scale.setScalar(1);
    if (this.live) { st.netBall = false; st.sun.position.z = 15; st.sun.target.position.z = 6; for (const m of st.midMarks || []) m.visible = true; }
    this.live = false; this.phase = 'idle'; this.pointer = null; this.sess = null; this.demo = null; this.shot = null; this.slots = []; this.parts = []; this.fly = []; this.roadA = 0;
  }

  /** "Show me": the road comes back for the letter being written, and the ball shows the way. */
  showRoad() {
    const L = this.L;
    if (!this.live || this.phase !== 'trace' || !L || L.done) return false;
    L.help = 'guide'; this.dirty = true;
    this.playDemo();
    return true;
  }

  /** Shadows only fall near where the sun is aimed: aim it at the letter being written, or at the goal for the shot. */
  sun(goal = false) {
    const s = this.st.sun, L = this.L, z = goal || !L ? 8 : this.Z0 - (L.x + L.w / 2) * this.S, shift = clamp(z - 8, 0, 60);
    s.position.z = 15 + shift; s.target.position.z = 6 + shift;
  }

  foe(i) {
    const st = this.st;
    if (!this.foes[i]) {
      const c = new Chibi({ shirt: '#3a3f55', shorts: '#1b1f33', socks: '#3a3f55', boots: '#111111', hair: HAIR[i % HAIR.length], skin: SKIN[i % SKIN.length] });
      c.lean = new THREE.Quaternion(); st.scene.add(c.root); this.foes[i] = c;
    }
    const kit = st.keeperDef.kit;
    this.foes[i].shirtMat.color.set(kit === st.strikerColor ? '#111827' : kit);
    return this.foes[i];
  }

  mate(i) {
    const st = this.st;
    if (!this.mates[i]) {
      const c = new Chibi({ shorts: '#ffffff', socks: '#ffffff', boots: '#22232a', hair: HAIR[(i + 3) % HAIR.length], skin: SKIN[(i + 2) % SKIN.length] });
      c.lean = this.qLean; st.scene.add(c.root); this.mates[i] = c;
    }
    this.mates[i].shirtMat.color.set(st.strikerColor || '#e63946');
    return this.mates[i];
  }

  cone(i) {
    if (!this.cones[i]) { this.cones[i] = coneMesh(); this.st.scene.add(this.cones[i]); }
    return this.cones[i];
  }

  arm() {
    const L = this.L, S = this.S;
    L.tracer = new Tracer(L.g, this.giant ? { tol: 0.95 / S, startTol: 1.2 / S, look: 1.5 / S, free: false, lefty: this.lefty } : { tol: TOL[L.help] || 0.44, startTol: 0.62, free: false, lefty: this.lefty });
    L.ink = [];
    this.need();
  }

  /** What the next stroke asks for, when it is a dot: a pass to the partner standing on it, or the final shot. */
  need() {
    const L = this.L, tr = L && L.tracer;
    if (tr && tr.stroke && tr.stroke.dot && this.on.need) this.on.need(L.mates[tr.si] ? 'mate' : this.cur === this.slots.length - 1 && tr.si === L.g.strokes.length - 1 ? 'shot' : 'dot');
  }

  /** Where the ball must be for the stroke to come (nowhere special before a dot: it stays where it is). */
  spot() { const L = this.L, tr = L && L.tracer, k = tr && tr.stroke; return k && !k.dot ? this.wpt(L, tr.pt(0)) : null; }

  /** Size the layer on the grass so that it covers the whole writing line. */
  layout() {
    const lay = this.lay, S = this.S, g = this.slots[0].g, top = this.giant ? Math.min(2.8, g.top + 0.95) : 2.8, low = this.giant ? Math.max(-1.8, g.bottom - 1.0) : -1.8;
    const a = this.world(this.X0 - 0.3, top), b = this.world(this.width + Math.min(1.0, 0.9 / S) + 0.12 / S, low);
    const B = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) }, w = B.x1 - B.x0, h = B.z1 - B.z0;
    lay.ppm = clamp(Math.sqrt((this.st.small ? 0.9e6 : 1.6e6) / (w * h)), 40, 200);
    lay.box = B;
    lay.cv.width = Math.ceil(w * lay.ppm); lay.cv.height = Math.ceil(h * lay.ppm);
    lay.tex.dispose(); // the size changed: let three allocate a new texture
    lay.mesh.scale.set(w, h, 1);
    lay.mesh.position.set((B.x0 + B.x1) / 2, 0.016, (B.z0 + B.z1) / 2);
    lay.mesh.visible = true;
  }

  /**
   * A point of stroke `si` of letter L, in the letter's own coordinates, `d` letter units from where the stroke
   * starts (a negative d is behind the start). rev: a bar pulled from its other end by a left-hander.
   */
  lp(L, si, d, rev = false) {
    const k = L.g.strokes[si], n = k.pts.length;
    if (k.dot) return k.pts[0];
    const pt = (j) => k.pts[rev ? n - 1 - j : j], al = (j) => (rev ? k.len - k.cum[n - 1 - j] : k.cum[j]);
    if (d <= 0) { const a = pt(0), b = pt(Math.min(3, n - 1)), len = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: a.x + ((b.x - a.x) / len) * d, y: a.y + ((b.y - a.y) / len) * d }; }
    let i = 1; while (i < n - 1 && al(i) < d) i++;
    const u = clamp((d - al(i - 1)) / Math.max(1e-6, al(i) - al(i - 1)), 0, 1), a = pt(i - 1), b = pt(i);
    return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) };
  }
  pathPoint(L, si, d, rev) { return this.wpt(L, this.lp(L, si, d, rev)); }

  /** Giant size: where the player runs while the line is `d` along stroke `si` — behind the ball, and further
   *  behind when the line climbs the screen, because his leaning body would otherwise hide the ball. */
  follow(L, si, d, rev = false) {
    const k = L.g.strokes[si];
    if (k.dot) return { x: this.me.x, z: this.me.z };
    const e = 0.06, d0 = clamp(d, 0, Math.max(0, k.len - e)), a = this.lp(L, si, d0, rev), b = this.lp(L, si, d0 + e, rev);
    const up = Math.max(0, (b.y - a.y) / (Math.hypot(b.x - a.x, b.y - a.y) || 1));
    const p = this.pathPoint(L, si, d - (1.0 + 0.6 * up) / this.S, rev);
    for (const j in L.mates) if (Math.hypot(p.x - L.mates[j].x, p.z - L.mates[j].z) < 1.3) p.z += 1.5; // not on top of the partner who waits on the dot
    return p;
  }

  /** Straight-down camera, goal to the right. Giant: fitted to the letter and its players. Otherwise the lined
   *  strip at the size of the matches, following the letter being written when the line is longer than the screen. */
  frame() {
    const st = this.st, r = this.rect, S = this.S, L = this.L || this.slots[this.slots.length - 1];
    let s, tx, tz, ty = r.y + r.h / 2; // pixels per metre, the point of the pitch shown in the middle of the screen's width, and how far down it goes
    if (this.giant) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      const add = (p, m, up = 0) => { x0 = Math.min(x0, p.x - m - up); x1 = Math.max(x1, p.x + m); z0 = Math.min(z0, p.z - m); z1 = Math.max(z1, p.z + m); };
      for (const k of L.g.strokes) for (let j = 0; j < k.pts.length; j += 3) add(this.wpt(L, k.pts[j]), 0.85);
      for (const o of L.obs) add(o, 0.6, TALL - 0.35);
      for (const si in L.mates) add(L.mates[si], 0.6, TALL * this.ps - 0.2);
      add(this.follow(L, 0, 0), 0.5, TALL * this.ps - 0.2);
      s = Math.min(r.w / (z1 - z0), r.h / (x1 - x0), (pen.on ? 250 : 340) / S, 120);
      tx = (x0 + x1) / 2; tz = (z0 + z1) / 2;
    } else {
      const base = clamp(this.px * (pen.on ? 0.72 : 1), 46, 150); // a stylus writes closer to real size
      const mid = Math.min(r.h / 3.4, Math.max(base * 1.75, 150), r.w / 3.2);
      const U = this.size === 'mid' ? mid : Math.min(r.h / 4.3, base, r.w / 2.9, mid * 0.74); // on a narrow screen too, mini stays smaller than medium
      const wait = 2.6 / S, lineW = this.width + 2 + wait, half = r.w / U / 2; // the striker waits just past the end of the line
      let cx = (this.width + wait) / 2;
      if (roomy(st.W, st.H)) { // a tablet: the hand keeps glass under it, from the first letter to the last
        const ls = this.slots, at = (q) => q.x + q.w / 2;
        cx = lookAt({ first: at(ls[0]), last: at(ls[ls.length - 1]), now: at(L), mid: this.width / 2 }, U, st.W);
      } else if (lineW * U > r.w) { const lo = -1.15 + half, hi = this.width + wait + 0.4 - half; if (lo <= hi) cx = clamp(L.x + L.w / 2 + 0.2, lo, hi); }
      const w = this.world(cx, 0.5);
      s = U / S; tx = w.x; tz = w.z; ty = midHeight(r, st.H, U, 2.5, -1.5);
    }
    this.pxu = s * S;
    const fov = 34, h = st.H / 2 / (s * Math.tan((fov * Math.PI) / 360));
    const camX = tx - (ty - st.H / 2) / s, camZ = tz + (r.x + r.w / 2 - st.W / 2) / s;
    return { pos: [camX, h, camZ], look: [camX, 0, camZ], up: [-1, 0, 0], fov };
  }

  /** The finish as on television: from the side of the pitch, the goal still on the right. */
  finishShot() {
    const a = this.st.aspect;
    if (a < 0.85) return { pos: [6, 7.5, 18], look: [-0.5, 1.7, 3.5], fov: 50 }; // a narrow screen: from further back, more behind the striker
    return { pos: [8.5, 4.0, 12.5], look: [-0.8, 2.3, 2.6], fov: 44 }; // aimed high, so that the goal sits below the "GOAL!" banner
  }

  // ---------------------------------------------------------------- pointer
  /** A tap anywhere on the partner counts as a tap on the dot he stands on. */
  snapDot(L, p) {
    const tr = L.tracer, k = tr.stroke, m = k && k.dot && L.mates[tr.si];
    if (!m) return p;
    const d = k.pts[0], u = this.ps / this.S; // his size, in letter units
    return Math.abs(p.x - d.x) <= 0.55 * u + 0.08 && p.y >= d.y - 0.35 * u - 0.08 && p.y <= d.y + 1.55 * u ? { x: d.x, y: d.y } : p;
  }

  down(e) {
    pen.see(e);
    if (!this.live) return;
    if (this.phase === 'cele') { if (this.tp > 0.7 && !(e.pointerType === 'touch' && pen.recent)) this.finishRound(); return; } // a tap moves on (not a resting palm)
    const sliding = this.phase === 'pan'; // the line is still sliding to the next letter
    if ((this.phase !== 'trace' && !sliding) || (this.st.tween && !sliding) || pen.palm(e)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const L = this.L; if (!L || L.done) return;
    if (sliding) { this.st.settle(() => L.tracer.toStart(this.snapDot(L, this.toLocal(e)))); this.phase = 'trace'; } // it stops under the stylus
    if (this.pointer !== null) { // a palm landed just before the stylus: the stylus takes over
      if (e.pointerType !== 'pen' || this.ptype === 'pen') return;
      if (this.sess && L.tracer.si === this.sess.si0) { L.tracer.k = this.sess.k0; L.tracer.active = false; if (this.sess.ok) L.ink.pop(); }
    }
    e.preventDefault();
    this.on.touch && this.on.touch();
    if (this.demo) this.demo = null;
    const tr = L.tracer, p = this.snapDot(L, this.toLocal(e));
    this.pointer = e.pointerId; this.ptype = e.pointerType;
    this.nib = new Nib(e, (x, y) => this.toLine(x, y));
    try { this.cv.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    const res = tr.down(p, performance.now()), dot = !!(tr.stroke && tr.stroke.dot);
    this.sess = { k0: tr.k, si0: tr.si, a0: res.ok && !dot ? tr.along(tr.k) : 0, ok: res.ok, dot, reason: res.reason, len: 0, last: p };
    if (res.restarted) L.ink = L.ink.filter((k) => k.si !== tr.si);
    if (res.ok) { L.ink.push({ si: tr.si, pts: [p], dot, raw: this.nib.pts, at: this.nib.at }); if (!dot) this.fly = []; } // the ball comes straight under the stylus
    this.dirty = true;
  }

  move(e) {
    if (this.nib) this.nib.add(e);
    if (!this.live || e.pointerId !== this.pointer || !this.sess) return;
    const L = this.L; if (!L || L.done) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) {
      const s = this.sess, p = s.dot ? this.snapDot(L, this.toLocal(ev)) : this.toLocal(ev);
      s.len += Math.hypot(p.x - s.last.x, p.y - s.last.y); s.last = p;
      if (!s.ok) continue;
      const res = L.tracer.move(p, performance.now()), ink = L.ink[L.ink.length - 1];
      if (!res.stray && ink && !s.dot) { ink.pts.push(p); this.dirty = true; }
      if (res.strokeDone) { this.strokeDone(res.letterDone); return; }
    }
  }

  up(e) {
    if (this.nib && e.pointerId === this.nib.id) this.nib = null;
    if (e.pointerId !== this.pointer) return;
    this.pointer = null;
    try { this.cv.releasePointerCapture(e.pointerId); } catch (err) { /* fine */ }
    this.lifted();
    if (this.live && this.phase === 'trace' && !this.giant && !this.st.tween) this.pan(); // the stylus had stopped the line half-way: back to the middle
  }

  /** The stylus has left the glass: does the letter go on, or does it need more help? */
  lifted() {
    const L = this.L, s = this.sess; this.sess = null;
    if (!this.live || this.phase !== 'trace' || !L || L.done || !s) return;
    this.dirty = true;
    const tr = L.tracer, res = s.ok ? tr.up(performance.now()) : { advanced: false };
    if (res.strokeDone) { this.strokeDone(res.letterDone); return; }
    if (s.dot || (tr.stroke && tr.stroke.dot)) { if (s.ok) L.ink.pop(); L.tries++; this.snd.nudge(); this.need(); return; } // the dot was missed: say again what it is for
    // a long line for almost nothing went the other way round (an "o" turned clockwise comes back to its start
    // from the far side): the little it gained does not count
    const wrongWay = s.ok && tr.si === s.si0 && s.len > 0.75 && tr.along(tr.k) - s.a0 < s.len * 0.3;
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
    const L = this.L, si = L.tracer.si - 1, k = L.g.strokes[si], mate = k.dot ? L.mates[si] : null;
    const lastOfText = letterDone && this.cur === this.slots.length - 1;
    this.pointer = null; this.sess = null; this.dirty = true;
    if (this.nib) this.nib.counted();
    this.snd.step(si); this.snd.buzz(8);
    if (k.dot) this.on.pass && this.on.pass(mate ? 'mate' : lastOfText ? 'shot' : 'dot');
    if (letterDone) {
      L.done = true;
      this.on.ink && this.on.ink({ line: 'd' + this.lineNo, text: this.text, u: this.pxu, c: L.ch, h: L.help, ms: performance.now() - (L.ink[0] ? L.ink[0].at : 0), strokes: L.ink.map((q) => q.raw) });
      for (const o of L.obs) if (!o.done) this.beat(o);
      this.snd.letter(); this.snd.buzz(18);
      this.on.letter && this.on.letter(this.cur, L);
    }
    if (lastOfText) return this.finish(mate);
    if (letterDone) { this.cur++; this.arm(); this.sun(); } else this.need();
    // the ball travels to where the next stroke starts; before a dot it stays put, because a dot is a pass
    const N = this.L, to = this.spot(), gap = letterDone && this.gaps.some((x) => x > L.x && x < N.x);
    this.fly = [];
    if (mate) this.send(mate.x + 0.25 * this.ps, mate.z, 0.26, 0, () => this.receive(mate));
    if (to) this.send(to.x, to.z, mate ? 0.32 : k.bar ? 0.22 : gap ? 0.4 : 0.28, mate ? 0.3 : k.bar ? 0 : gap ? 1.0 : 0.5 * Math.min(1, this.S));
    if (letterDone) this.pan();
  }

  /** One leg of the ball's journey between two strokes. */
  send(x, z, dur, arc = 0, onEnd = null) { this.fly.push({ x, z, dur: this.quick ? Math.min(dur, 0.2) : dur, arc, onEnd, t: 0, from: null }); }
  receive(mate) { mate.got = true; mate.c.set({ lRx: -1.2, lLx: 0.2, aLz: -1.3, aRz: 1.0 }, 30); }

  /** Follow the writing along a line that is longer than the screen. */
  pan() {
    const st = this.st, f = this.frame(), c = st.cam.pos;
    if (Math.hypot(f.pos[0] - c.x, f.pos[2] - c.z) < 0.1 && Math.abs(f.pos[1] - c.y) < 0.2) return;
    this.phase = 'pan';
    st.goTo(f, this.quick ? 0.1 : 0.24, { done: () => { if (this.live && this.phase === 'pan') this.phase = 'trace'; } });
  }

  /** The text is written: the ball goes to the striker (through the partner, after a dot), and he shoots. */
  finish(mate) {
    const m = this.me;
    this.phase = 'finish'; this.fly = []; this.st.hop = null;
    if (mate) this.send(mate.x + 0.25 * this.ps, mate.z, 0.28, 0, () => this.receive(mate));
    if (mate || !this.giant) this.send(m.x + 0.25, m.z - (this.giant ? 1.3 : 0.4), mate ? 0.42 : 0.36, mate ? 0.35 : 0, () => this.shoot());
    else this.shoot();
  }

  shoot() {
    const st = this.st, side = Math.random() < 0.5 ? -1 : 1, b = st.ballPos, sh = SHOTS[this.style];
    st.hop = null; this.fly = [];
    this.phase = 'shoot'; this.tp = 0; st.mode = 'finish';
    this.sun(true);
    // he carries the ball to the edge of the area, then shoots. A chosen shot (sh) flies the way it does in the matches.
    const to = sh ? { x: sh.tx * side, y: sh.ty, z: -0.06 } : { x: side * (1.0 + Math.random() * 0.8), y: 0.45 + Math.random() * 0.9, z: -0.06 };
    this.shot = { side, sx: clamp(b.x * 0.45, -1.8, 1.8), sz: Math.min(b.z, 7.4), wind: -1, from: null, to, T: sh ? sh.T : 0.5, arc: sh ? sh.arc : 0.5 + Math.random() * 0.5, curve: sh ? sh.curve * side : 0, keeper: sh ? sh.keeper : 'wrong', dived: false, landed: false, clapped: false };
    st.goTo(this.finishShot(), this.quick ? 0.25 : 0.9);
    this.paint(); // the road goes; the child's own writing stays on the grass
    this.on.shoot && this.on.shoot();
  }

  finishRound() {
    if (this.phase !== 'cele') return;
    this.phase = 'done'; this.st.netBall = false;
    this.on.next && this.on.next();
  }

  // ---------------------------------------------------------------- the ball shows the way
  playDemo() {
    const L = this.L;
    if (!this.live || this.phase !== 'trace' || !L || L.done || this.pointer !== null) return;
    this.demo = { si: L.tracer.si, d: 0, wait: 0.3, end: 0, trail: [], seg: null };
    this.fly = []; this.dirty = true;
  }

  stepDemo(dt, L) {
    const dm = this.demo, st = this.st, ks = L.g.strokes;
    if (dm.wait > 0) { dm.wait -= dt; return; }
    if (dm.si >= ks.length) {
      dm.end += dt;
      if (dm.end > 0.45) { this.demo = null; this.dirty = true; const w = this.spot(); if (w) this.send(w.x, w.z, 0.35, 0.7); }
      return;
    }
    const k = ks[dm.si];
    if (k.dot) { dm.trail.push([this.wpt(L, k.pts[0])]); dm.si++; dm.wait = 0.4; this.dirty = true; return; }
    if (!dm.seg) { dm.seg = []; dm.trail.push(dm.seg); }
    dm.d = Math.min(k.len, dm.d + dt * Math.max(this.giant ? 1.1 : 1.5, k.len / 2.4));
    const w = this.pathPoint(L, dm.si, dm.d);
    dm.seg.push(w); st.ballRollTo(w.x, w.z); this.dirty = true;
    if (dm.d >= k.len) { dm.si++; dm.d = 0; dm.seg = null; dm.wait = 0.3; }
  }

  // ---------------------------------------------------------------- players and cones
  /** A beaten defender ends up on his back, away from the ball; a cone is knocked over the same way. */
  beat(o) {
    const b = this.st.ballPos;
    let dx = o.x - b.x, dz = o.z - b.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    o.done = true; o.dx = dx; o.dz = dz; this.dirty = true;
    if (o.c) {
      o.c.set({ ry: Math.atan2(-dx, -dz), rx: -1.45, rz: 0, y: -0.2, hy: 0, hx: 0.5, aLz: -2.1, aRz: 2.1, aLx: 0, aRx: 0, lLx: -1.0, lRx: -0.5, lLz: -0.3, lRz: 0.3 }, o.dizzy ? 6 : 9);
      o.c.pose.x = o.x + dx * 0.3; o.c.pose.z = o.z + dz * 0.3;
    } else o.t = 0;
    for (let i = 0; i < (o.c ? 9 : 4); i++) { const a = Math.random() * TAU, v = (o.c ? 1.2 : 0.7) + Math.random() * 1.8; this.parts.push({ x: o.x, y: o.c ? 1.2 : 0.3, z: o.z, vx: Math.cos(a) * v, vy: 1.5 + Math.random() * 2.5, vz: Math.sin(a) * v, life: 0.5 + Math.random() * 0.4 }); }
    this.on.passed && this.on.passed(o.c ? 'foe' : 'cone');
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
    const st = this.st, L = this.L, S = st.striker, K = st.keeper, b = st.ballPos, R = FIELD.ballR;
    const a0 = this.roadA;
    this.roadA += ((this.phase === 'trace' || this.phase === 'pan' ? 1 : 0) - this.roadA) * (1 - Math.exp(-9 * dt));
    if (Math.abs(this.roadA - a0) > 0.002) this.dirty = true;
    // the ball on its way between two strokes
    const seg = this.fly[0];
    if (seg && !this.demo) {
      if (!seg.from) seg.from = b.clone();
      seg.t = Math.min(1, seg.t + dt / seg.dur);
      const prev = b.clone();
      b.set(lerp(seg.from.x, seg.x, seg.t), R + Math.sin(Math.PI * seg.t) * seg.arc, lerp(seg.from.z, seg.z, seg.t));
      st.spinBall(prev, b, 1.5); st.ball.position.copy(b);
      if (seg.t >= 1) { this.fly.shift(); seg.onEnd && seg.onEnd(); }
    }
    const toBall = Math.atan2(b.x - this.me.x, b.z - this.me.z), tracing0 = this.tracing;
    if (this.tracing && L) {
      const tr = L.tracer, si = Math.min(tr.si, L.g.strokes.length - 1), k = L.g.strokes[si];
      const d = k.dot ? 0 : tr.done ? k.len : tr.along(tr.k);
      if (this.demo) this.stepDemo(dt, L);
      else if (!seg && !k.dot) {
        const pushing = this.pointer !== null && this.sess && this.sess.ok; // the ball runs a little ahead of the stylus
        const want = this.pathPoint(L, si, Math.min(k.len, d + (pushing ? (this.giant ? 0.7 / this.S : 0.5) : 0)), tr.rev);
        const q = 1 - Math.exp(-24 * dt);
        st.ballRollTo(b.x + (want.x - b.x) * q, b.z + (want.z - b.z) * q);
        if (this.pointer === null && this.phase === 'trace') { b.y += Math.abs(Math.sin(this.t * 4.2)) * 0.16; st.ball.position.y = b.y; } // "take me!"
      }
      if (this.giant) { const tg = this.follow(L, si, d, tr.rev); this.runTo(dt, tg.x, tg.z, toBall); }
      else this.runTo(dt, this.me.x, this.me.z, toBall); // he waits at the end of the line, his eyes on the ball
      const gone = L.before[si] + d;
      if (!this.demo) for (const o of L.obs) if (!o.done && gone >= o.atLen) this.beat(o);
      // the arrows move and the rings breathe: repaint a few times a second even when nothing else changes
      this.paintT += dt;
      if (this.phase === 'trace' && this.paintT > (L.help === 'guide' ? 1 / 30 : 1 / 20) && (L.help !== 'memo' || k.dot || this.pointer === null)) this.dirty = true;
    } else if (this.phase === 'finish') {
      this.runTo(dt, this.me.x, this.me.z, toBall);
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
        if (sh.keeper === 'early' && !sh.dived) { sh.dived = true; st.keeperDive(Math.random() < 0.5 ? -1 : 1, 0.8); } // fooled before the ball has even left
      }
      if (sh.wind >= 0 && this.tp >= sh.wind + 0.2) {
        this.phase = 'fly'; this.tp = 0; sh.from = b.clone(); st.netHit = false; st.shake = sh.keeper === 'frozen' ? 0.12 : 0.05;
        this.me.h = Math.PI;
        if (!sh.dived && sh.keeper !== 'frozen') { sh.dived = true; st.keeperDive(-sh.side, sh.keeper === 'late' ? 0.5 : 1); } // the keeper always goes the wrong way, or too late
        S.set({ ry: Math.PI, lRx: -1.45, lLx: 0.25, rx: -0.22, y: 0.05, aLz: -1.5, aRz: 1.1, aLx: 0.5, aRx: -0.6 }, 34);
        this.on.strike && this.on.strike();
      }
    } else if (this.phase === 'fly') {
      this.tp += dt;
      const sh = this.shot, at = (u) => ({ x: lerp(sh.from.x, sh.to.x, u) + sh.curve * Math.sin(Math.PI * u), y: lerp(sh.from.y, sh.to.y, u) + sh.arc * 4 * u * (1 - u), z: lerp(sh.from.z, sh.to.z, u) });
      const u = Math.min(1, this.tp / sh.T), p = at(u), prev = b.clone();
      b.set(p.x, p.y, p.z); st.spinBall(prev, b, 2.2);
      if (this.tp > 0.22) S.set({ lRx: 0, lLx: 0, rx: 0, y: 0, aLz: -0.3, aRz: 0.3, aLx: 0, aRx: 0 }, 9);
      if (sh.dived && !sh.landed && this.tp > 0.36) { sh.landed = true; K.set({ y: 0.2 }, 14); }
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
      const c = this.tp, sh = this.shot, cam = st.cam.pos, face = Math.atan2(cam.x - this.me.x, cam.z - this.me.z);
      if (sh.dived && !sh.landed && c > 0.1) { sh.landed = true; K.set({ y: 0.2 }, 14); }
      if (c < 0.7) this.runTo(dt, sh.sx + 1.6, sh.sz + 0.4, face, 6); // he runs towards the camera
      if (!sh.clapped && c > 0.75) { // every keeper is a good sport: gets back up and claps
        sh.clapped = true; st.keeperMode = 'clap';
        K.set({ x: K.cur.x * 0.55, y: 0, rz: 0, rx: 0.05, hy: 0, hx: 0, aLx: -1.25, aRx: -1.25, aLz: -0.2, aRz: 0.2, lLz: -0.12, lRz: 0.12, lLx: 0, lRx: 0 }, 6);
      }
      if (c >= 0.7) S.set({ y: Math.abs(Math.sin((c - 0.7) * 7.5)) * 0.36, ry: face + Math.sin(c * 3) * 0.25, rx: 0, rz: 0, aLz: -2.7 + Math.sin(c * 15) * 0.18, aRz: 2.7 - Math.sin(c * 15) * 0.18, aLx: 0, aRx: 0, lLx: Math.sin(c * 15) * 0.2, lRx: -Math.sin(c * 15) * 0.2 }, 14);
      else S.set({ aLz: -2.7, aRz: 2.7 }, 14);
      if (this.tp > 2.9) this.finishRound();
    }
    if (!tracing0 && this.phase !== 'finish') { const sc = S.root.scale.x; if (sc < 0.999) S.root.scale.setScalar(Math.min(1, sc + (1 - sc) * (1 - Math.exp(-5 * dt)) + dt * 0.1)); } // life-size again for the shot
    // seen from straight above, a player is only a head of hair: everybody leans back towards the top of the
    // screen, like the figures of an old top-down game. The grass itself stays flat, so the letters keep their shape.
    const down = clamp(-this._f.set(0, 0, -1).applyQuaternion(st.cam.quat).y, 0, 1), lean = TILT * smooth((down - 0.7) / 0.3);
    this.qLean.setFromAxisAngle(this._z, lean);
    const tracing = this.tracing;
    for (const M of this.slots) {
      for (const o of M.obs) {
        if (o.c) { // a defender: watches the ball until he is beaten
          if (!o.done && tracing) {
            o.h += turn(o.h, Math.atan2(b.x - o.x, b.z - o.z)) * (1 - Math.exp(-9 * dt));
            const giddy = o.dizzy && M === L ? clamp((M.before[0] + (M.tracer && !M.tracer.done ? M.tracer.along(M.tracer.k) : 0)) / (o.atLen || 1), 0, 1) : 0;
            o.c.set({ ry: o.h, y: Math.abs(Math.sin(this.t * 6 + o.x)) * 0.04, hy: Math.sin(this.t * 10) * 0.45 * giddy, rz: Math.sin(this.t * 7) * 0.18 * giddy }, 14);
          }
          o.k += ((o.done ? 0 : 1) - o.k) * (1 - Math.exp(-10 * dt));
          o.c.lean.setFromAxisAngle(this._z, lean * o.k); o.c.update(dt);
        } else if (o.t >= 0 && o.t < 1) { // a cone tumbling away
          o.t = Math.min(1, o.t + dt / 0.5);
          const e = o.t, far = 0.6 * this.S;
          o.m.position.set(o.x + o.dx * far * e, Math.sin(Math.PI * e) * 0.45 * this.S + e * CONE * this.S, o.z + o.dz * far * e);
          o.m.quaternion.setFromAxisAngle(this._a.set(o.dz, 0, -o.dx), e * Math.PI * 2.5);
        }
      }
      for (const si in M.mates) { // a partner: arms up, "I'm free!", until he has played the ball
        const m = M.mates[si];
        if (!m.got) m.c.set({ ry: Math.atan2(b.x - m.x, b.z - m.z), y: Math.abs(Math.sin(this.t * 5 + m.ph)) * 0.06, aLz: -2.3 + Math.sin(this.t * 9 + m.ph) * 0.35, aRz: 2.3 - Math.sin(this.t * 9 + m.ph + 1) * 0.35 }, 12);
        else m.c.set({ y: 0, lRx: 0, lLx: 0, aLz: -0.3, aRz: 0.3 }, 5);
        m.c.update(dt);
      }
    }
    for (const p of this.parts) { p.life -= dt; p.vy -= 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    if (this.parts.length) this.parts = this.parts.filter((p) => p.life > 0);
    if (this.dirty && this.live) { this.paint(); this.paintT = 0; }
  }

  /** Redraw the layer lying on the grass. Everything here is measured in metres on the pitch. */
  paint() {
    const lay = this.lay, g = lay.g, B = lay.box, S = this.S, K = this.K;
    this.dirty = false;
    if (!B) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, lay.cv.width, lay.cv.height);
    g.setTransform(lay.ppm, 0, 0, lay.ppm, -B.x0 * lay.ppm, -B.z0 * lay.ppm);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const tracing = this.tracing, ROAD = 0.95 * K, INK = this.giant ? 0.4 : 0.21 * S, RING = 0.24 + 0.38 * K, th = Math.max(0.035, 0.03 * S);
    // 1. the writing lines of the matches: sky, grass, ground and earth
    const X0 = this.X0, X1 = this.width + Math.min(1.0, 0.9 / S);
    const band = (ya, yb, col) => { const a = this.world(X0, yb), c = this.world(X1, ya); g.fillStyle = col; g.fillRect(a.x, c.z, c.x - a.x, a.z - c.z); };
    const rule = (y, w, col, dash) => { const a = this.world(X0, y), c = this.world(X1, y); g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.lineCap = 'butt'; g.beginPath(); g.moveTo(a.x, a.z); g.lineTo(c.x, c.z); g.stroke(); g.setLineDash([]); g.lineCap = 'round'; };
    band(-1.45, 2.45, 'rgba(14,62,34,0.30)'); band(1, 2, 'rgba(120,200,255,0.34)'); band(0, 1, 'rgba(214,255,170,0.18)'); band(-1, 0, 'rgba(150,92,40,0.50)');
    rule(2, th, 'rgba(190,230,255,0.9)'); rule(1, th * 1.1, 'rgba(255,255,255,0.85)', [0.16 * S, 0.14 * S]); rule(0, th * 2.4, 'rgba(255,255,255,1)'); rule(-1, th, 'rgba(255,214,170,0.8)', [0.05 * S, 0.12 * S]);
    { const a = this.world(X0, -1.45), c = this.world(X1, 2.45); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = th * 1.2; g.strokeRect(c.x, c.z, a.x - c.x, a.z - c.z); }
    { // the three zones have a little sign at the start of the line: a cloud, blades of grass, a worm
      const P = (x, y) => this.world(X0 + 0.14 + x * 0.2, y), dot = (p, r) => { g.beginPath(); g.arc(p.x, p.z, r * S, 0, TAU); g.fill(); };
      const path = (pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.stroke(); };
      g.fillStyle = 'rgba(255,255,255,0.92)'; dot(P(0.7, 1.46), 0.11); dot(P(1.35, 1.53), 0.14); dot(P(2.0, 1.46), 0.11);
      g.strokeStyle = 'rgba(210,255,150,0.95)'; g.lineWidth = 0.045 * S;
      for (const [x, lean] of [[0.6, -0.35], [1.25, 0], [1.9, 0.35]]) path([P(x, 0.38), P(x + lean * 0.4, 0.5), P(x + lean, 0.62)]);
      g.strokeStyle = 'rgba(255,190,150,0.95)'; g.lineWidth = 0.06 * S;
      path([P(0.4, -0.5), P(0.85, -0.42), P(1.3, -0.5), P(1.75, -0.58), P(2.2, -0.5)]);
    }
    for (const x of this.gaps) { // "one ball between two words"
      const w = this.world(x, 0.3);
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 0.03 * S; g.setLineDash([0.07 * S, 0.07 * S]);
      g.beginPath(); g.arc(w.x, w.z, 0.3 * S, 0, TAU); g.stroke(); g.setLineDash([]);
    }
    for (const L of this.slots) {
      const W = (p) => this.wpt(L, p);
      const line = (pts) => { g.beginPath(); pts.forEach((p, j) => { const w = W(p); if (j) g.lineTo(w.x, w.z); else g.moveTo(w.x, w.z); }); g.stroke(); };
      // every defender guards a marked spot: once the road has gone, the spots are what draws the letter
      if (tracing) for (const o of L.obs) {
        if (o.done || !o.c) continue;
        g.fillStyle = 'rgba(255,90,95,0.34)'; g.beginPath(); g.arc(o.x, o.z, SPOT, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 0.055; g.setLineDash([0.17, 0.15]); g.stroke(); g.setLineDash([]);
      }
      if (L === this.L && !L.done && tracing) {
        const tr = L.tracer, help = L.help, A = this.roadA, k = tr.stroke;
        if (help !== 'memo' && A > 0.01) {
          const a = (help === 'guide' ? 0.42 : 0.2) * A;
          L.g.strokes.forEach((q, i) => {
            if (i < tr.si) return;
            g.strokeStyle = g.fillStyle = `rgba(255,255,255,${i === tr.si ? a : a * 0.6})`; g.lineWidth = ROAD;
            if (q.dot) { const w = W(q.pts[0]); g.beginPath(); g.arc(w.x, w.z, ROAD * 0.5, 0, TAU); g.fill(); return; }
            if (i === tr.si) { g.beginPath(); for (let j = tr.k; j < q.pts.length; j++) { const w = W(tr.pt(j)); if (j === tr.k) g.moveTo(w.x, w.z); else g.lineTo(w.x, w.z); } g.stroke(); } else line(q.pts);
          });
          if (k && !k.dot && help === 'guide') { // moving arrows: which way to go
            const step = (1.5 * K) / S, phase = (this.t * 0.75 * step) % step, n = k.pts.length, done = tr.along(tr.k);
            g.strokeStyle = `rgba(255,210,63,${0.95 * A})`; g.lineWidth = 0.15 * K;
            for (let dd = phase; dd < k.len; dd += step) {
              if (dd < done + (0.3 * K) / S) continue;
              let i = 1; while (i < n - 1 && tr.along(i) < dd) i++;
              const w0 = W(tr.pt(i - 1)), w1 = W(tr.pt(i)), ang = Math.atan2(w1.z - w0.z, w1.x - w0.x);
              g.save(); g.translate(w1.x, w1.z); g.rotate(ang);
              g.beginPath(); g.moveTo(-0.2 * K, -0.25 * K); g.lineTo(0.09 * K, 0); g.lineTo(-0.2 * K, 0.25 * K); g.stroke(); g.restore();
            }
          }
        }
        if (this.demo) { // the way the ball has just shown
          g.strokeStyle = g.fillStyle = 'rgba(255,210,63,0.95)'; g.lineWidth = 0.2 * K; g.setLineDash([0.02 * K, 0.42 * K]);
          for (const seg of this.demo.trail) {
            if (seg.length < 2) { g.beginPath(); g.arc(seg[0].x, seg[0].z, 0.2 * K + 0.06, 0, TAU); g.fill(); continue; }
            g.beginPath(); g.moveTo(seg[0].x, seg[0].z); for (const w of seg) g.lineTo(w.x, w.z); g.stroke();
          }
          g.setLineDash([]);
        } else if (this.pointer === null && k && this.phase === 'trace') {
          const pulse = 1 + Math.sin(this.t * 6) * 0.1;
          if (k.dot) { // a dot is a tap: on the partner who waits there (a pass), or on the full stop (the shot)
            const w = W(k.pts[0]);
            g.strokeStyle = `rgba(255,210,63,${0.95 * A})`; g.lineWidth = 0.11 * Math.max(K, 0.5);
            g.beginPath(); g.arc(w.x, w.z, (RING + 0.08) * pulse, 0, TAU); g.stroke();
          } else if (help !== 'memo' || L.tries > 0 || tr.si > 0 || tr.k > 0) { // where to put the stylus: on the ball
            const w = W(tr.cursor(0));
            g.strokeStyle = `rgba(34,197,94,${0.95 * A})`; g.lineWidth = 0.13 * Math.max(K, 0.45);
            g.beginPath(); g.arc(w.x, w.z, RING * pulse, 0, TAU); g.stroke();
          }
        }
      }
      // the child's own line
      g.strokeStyle = g.fillStyle = '#ffffff'; g.lineWidth = INK;
      for (const q of L.ink) {
        if (q.dot || q.pts.length < 2) { const w = W(q.pts[0]); g.beginPath(); g.arc(w.x, w.z, INK * 0.62, 0, TAU); g.fill(); continue; }
        line(q.pts);
      }
    }
    lay.tex.needsUpdate = true;
  }

  /** Stars that fly off a beaten defender or a cone, drawn over the 3D picture. */
  draw() {
    if (!this.live || !this.parts.length) return;
    const g = this.g, st = this.st, d = this.cv.width / st.W;
    g.setTransform(d, 0, 0, d, 0, 0);
    const u = Math.hypot(st.project(0, 0, END_Z + 1).x - st.project(0, 0, END_Z).x, st.project(0, 0, END_Z + 1).y - st.project(0, 0, END_Z).y); // rough pixels per metre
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
