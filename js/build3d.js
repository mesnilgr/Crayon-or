// build3d.js — the meshes of the stadium: ball, net, characters, textures.
// Everything is generated in code: no image or model files.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

export { THREE };
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);

// small seeded random so the stadium looks the same on every visit
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function canvasTex(w, h, draw, { repeat = false, aniso = 8 } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export const DISPLAY_FONT = '"Titan One", "Arial Black", Impact, sans-serif';

// ---------------------------------------------------------------- grass
export function grassTexture() {
  const r = rng(11);
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#43ad4b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      const x = r() * w, y = r() * h, rad = 8 + r() * 30;
      g.fillStyle = r() < 0.5 ? 'rgba(235,255,150,0.04)' : 'rgba(0,70,25,0.055)';
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { g.beginPath(); g.arc(x + dx, y + dy, rad, 0, TAU); g.fill(); }
    }
    g.lineWidth = 1.1;
    for (let i = 0; i < 6500; i++) {
      const x = r() * w, y = r() * h, l = 3 + r() * 7, a = -Math.PI / 2 + (r() - 0.5) * 1.0;
      g.strokeStyle = r() < 0.5 ? `rgba(200,245,125,${0.1 + r() * 0.16})` : `rgba(8,82,32,${0.1 + r() * 0.18})`;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }, { repeat: true, aniso: 8 });
}

// ---------------------------------------------------------------- football
// A real truncated icosahedron: 12 black pentagons, 20 white hexagons, with stitched seams.
export function ballGeometry(radius = 0.22, detail = 6) {
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    .map((v) => new THREE.Vector3(...v).normalize());
  const Fc = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const edge = V[0].distanceTo(V[11]);
  const polys = [];
  V.forEach((v, i) => { // pentagons around each vertex
    const nb = V.filter((o, j) => j !== i && o.distanceTo(v) < edge * 1.05);
    const t1 = new THREE.Vector3().crossVectors(v, Math.abs(v.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
    const t2 = new THREE.Vector3().crossVectors(v, t1);
    nb.sort((a, b) => Math.atan2(a.dot(t2), a.dot(t1)) - Math.atan2(b.dot(t2), b.dot(t1)));
    polys.push({ black: true, pts: nb.map((o) => v.clone().lerp(o, 1 / 3)) });
  });
  for (const [a, b, c] of Fc) { // hexagons inside each face
    const A = V[a], B = V[b], C = V[c];
    polys.push({ black: false, pts: [A.clone().lerp(B, 1 / 3), A.clone().lerp(B, 2 / 3), B.clone().lerp(C, 1 / 3), B.clone().lerp(C, 2 / 3), C.clone().lerp(A, 1 / 3), C.clone().lerp(A, 2 / 3)] });
  }
  const pos = [], col = [], nor = [];
  const cBlack = new THREE.Color('#17181d'), cWhite = new THREE.Color('#fbfbf6'), cSeam = new THREE.Color('#6d7078');
  const tmp = new THREE.Vector3(), cc = new THREE.Color();
  const vert = (C, P, Q, wc, wp, wq, black) => {
    tmp.set(0, 0, 0).addScaledVector(C, wc).addScaledVector(P, wp).addScaledVector(Q, wq).normalize();
    // wc is 0 on the border of the panel and 1 at its centre: use it to carve the seam
    const e = smooth(wc / 0.16);
    const rr = radius * (0.972 + 0.028 * e);
    pos.push(tmp.x * rr, tmp.y * rr, tmp.z * rr);
    nor.push(tmp.x, tmp.y, tmp.z);
    cc.copy(black ? cBlack : cWhite).lerp(cSeam, (1 - e) * 0.75);
    col.push(cc.r, cc.g, cc.b);
  };
  for (const p of polys) {
    const C = new THREE.Vector3();
    p.pts.forEach((q) => C.add(q)); C.multiplyScalar(1 / p.pts.length);
    for (let i = 0; i < p.pts.length; i++) {
      const P = p.pts[i], Q = p.pts[(i + 1) % p.pts.length];
      let flip = new THREE.Vector3().subVectors(P, C).cross(new THREE.Vector3().subVectors(Q, C)).dot(C) < 0;
      const n = detail;
      for (let a = 0; a < n; a++) for (let b = 0; b < n - a; b++) {
        const w = (i, j) => [1 - (i + j) / n, i / n, j / n];
        const tri = (u, v, x) => { const o = flip ? [u, x, v] : [u, v, x]; for (const k of o) vert(C, P, Q, k[0], k[1], k[2], p.black); };
        tri(w(a, b), w(a + 1, b), w(a, b + 1));
        if (b < n - a - 1) tri(w(a + 1, b), w(a + 1, b + 1), w(a, b + 1));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// ---------------------------------------------------------------- goal net (cloth)
export class Net {
  constructor({ W = 5, H = 2, topD = 0.8, botD = 1.5 } = {}) {
    this.W = W; this.H = H; this.topD = topD; this.botD = botD;
    const cols = 26, rTop = 4, rBack = 11;
    this.cols = cols; this.rows = rTop + rBack; this.rTop = rTop;
    const nx = cols + 1, ny = this.rows + 1;
    this.nx = nx; this.ny = ny;
    const n = nx * ny;
    this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.rest = new Float32Array(n * 3);
    this.pin = new Uint8Array(n);
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < ny; i++) for (let j = 0; j < nx; j++) {
      const k = i * nx + j;
      const x = -W / 2 + (W * j) / cols;
      let y, z;
      if (i <= rTop) { y = H; z = (-topD * i) / rTop; }
      else { const t = (i - rTop) / rBack; y = H * (1 - t); z = -topD - (botD - topD) * t; }
      this.rest[k * 3] = x; this.rest[k * 3 + 1] = y; this.rest[k * 3 + 2] = z;
      this.pin[k] = i <= rTop || i === ny - 1 || j === 0 || j === cols ? 1 : 0;
      uv[k * 2] = j; uv[k * 2 + 1] = i;
    }
    this.p.set(this.rest); this.q.set(this.rest);
    // a little slack so the net hangs and can swallow the ball
    for (let i = rTop + 1; i < ny - 1; i++) for (let j = 1; j < cols; j++) {
      const k = i * nx + j, s = Math.sin((Math.PI * j) / cols) * Math.sin((Math.PI * (i - rTop)) / rBack);
      this.p[k * 3 + 2] -= 0.07 * s; this.q[k * 3 + 2] = this.p[k * 3 + 2];
    }
    this.links = [];
    const link = (a, b) => {
      const dx = this.rest[a * 3] - this.rest[b * 3], dy = this.rest[a * 3 + 1] - this.rest[b * 3 + 1], dz = this.rest[a * 3 + 2] - this.rest[b * 3 + 2];
      this.links.push(a, b, Math.hypot(dx, dy, dz) * 1.07);
    };
    for (let i = rTop; i < ny; i++) for (let j = 0; j < nx; j++) {
      const k = i * nx + j;
      if (j < cols) link(k, k + 1);
      if (i < ny - 1) link(k, k + nx);
    }
    const idx = [];
    for (let i = 0; i < ny - 1; i++) for (let j = 0; j < cols; j++) {
      const a = i * nx + j, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(this.p, 3);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.attr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.tex = canvasTex(64, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.012)'; g.fillRect(0, 0, w, h); // keeps strand edges white, not grey
      g.strokeStyle = '#ffffff'; g.lineWidth = 7;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.moveTo(0, 0); g.lineTo(0, h); g.moveTo(0, h); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(w, h); g.stroke();
    }, { repeat: true, aniso: 16 });
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 1 });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    // the two side nets do not move
    for (const sx of [-1, 1]) {
      const sp = [], su = [], si = [];
      const A = 7, B = 10;
      for (let a = 0; a <= A; a++) for (let b = 0; b <= B; b++) {
        const v = b / B, u = a / A;
        const depth = lerp(botD, topD, v);
        sp.push((sx * W) / 2, H * v, -depth * u);
        su.push(a, b);
      }
      for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) { const k = a * (B + 1) + b; si.push(k, k + 1, k + B + 1, k + 1, k + B + 2, k + B + 1); }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
      sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
      sg.setIndex(si);
      const m = new THREE.Mesh(sg, this.mat); m.renderOrder = 3;
      this.group.add(m);
    }
    this.energy = 0;
  }

  /** ball: {x,y,z} or null, R: ball radius */
  step(dt, ball, R) {
    const { p, q, pin, links } = this;
    const n = this.nx * this.ny;
    const damp = 0.975, g = -3.2 * dt * dt;
    let moved = 0;
    for (let k = 0; k < n; k++) {
      if (pin[k]) continue;
      const a = k * 3;
      const vx = (p[a] - q[a]) * damp, vy = (p[a + 1] - q[a + 1]) * damp, vz = (p[a + 2] - q[a + 2]) * damp;
      q[a] = p[a]; q[a + 1] = p[a + 1]; q[a + 2] = p[a + 2];
      p[a] += vx; p[a + 1] += vy + g; p[a + 2] += vz;
      moved += Math.abs(vx) + Math.abs(vy) + Math.abs(vz);
    }
    for (let it = 0; it < 4; it++) {
      for (let l = 0; l < links.length; l += 3) {
        const a = links[l] * 3, b = links[l + 1] * 3, L = links[l + 2];
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        if (d <= L) continue; // a net only pulls, it never pushes
        const f = ((d - L) / d) * 0.5;
        const pa = pin[links[l]], pb = pin[links[l + 1]];
        if (pa && pb) continue;
        const wa = pa ? 0 : pb ? 2 : 1, wb = pb ? 0 : pa ? 2 : 1;
        p[a] += dx * f * wa; p[a + 1] += dy * f * wa; p[a + 2] += dz * f * wa;
        p[b] -= dx * f * wb; p[b + 1] -= dy * f * wb; p[b + 2] -= dz * f * wb;
      }
      if (ball) {
        const rr = R + 0.045;
        for (let k = 0; k < n; k++) {
          if (pin[k]) continue;
          const a = k * 3;
          const dx = p[a] - ball.x, dy = p[a + 1] - ball.y, dz = p[a + 2] - ball.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < rr * rr) {
            const d = Math.sqrt(d2) || 1e-6, s = rr / d;
            p[a] = ball.x + dx * s; p[a + 1] = ball.y + dy * s; p[a + 2] = ball.z + dz * s;
          }
        }
      }
      for (let k = 0; k < n; k++) if (!pin[k] && p[k * 3 + 1] < 0.015) p[k * 3 + 1] = 0.015;
    }
    this.energy = moved;
    this.attr.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- characters
const std = (color, rough = 0.62) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });

/** Animal goalkeepers: one per week of the season. */
export const KEEPERS = [
  { id: 'ours', fr: 'Bruno l’ours', en: 'Bruno the bear', fur: '#a8672f', belly: '#e9c79a', ears: 'round', kit: '#ffb703', glove: '#fb5607' },
  { id: 'lapin', fr: 'Pompon le lapin', en: 'Pompon the rabbit', fur: '#f1ede4', belly: '#ffffff', ears: 'long', kit: '#8ecae6', glove: '#ff006e' },
  { id: 'renard', fr: 'Rusé le renard', en: 'Rusty the fox', fur: '#e8702a', belly: '#fff4e0', ears: 'point', tail: true, kit: '#2a9d8f', glove: '#ffd166' },
  { id: 'chat', fr: 'Minou le chat', en: 'Mittens the cat', fur: '#5e6472', belly: '#d9dce3', ears: 'point', tail: true, kit: '#ef476f', glove: '#06d6a0' },
  { id: 'panda', fr: 'Bambou le panda', en: 'Bamboo the panda', fur: '#f7f7f2', belly: '#ffffff', ears: 'round', earColor: '#1d1d22', patches: true, kit: '#52b788', glove: '#1d1d22' },
  { id: 'grenouille', fr: 'Saute la grenouille', en: 'Hops the frog', fur: '#5fbf4a', belly: '#d8f3a0', ears: 'none', frog: true, kit: '#f4a261', glove: '#e76f51' },
  { id: 'pingouin', fr: 'Glagla le pingouin', en: 'Chilly the penguin', fur: '#23283b', belly: '#ffffff', ears: 'none', beak: '#ffb703', kit: '#a8dadc', glove: '#ffb703' },
  { id: 'lion', fr: 'Léo le lion', en: 'Leo the lion', fur: '#e9b44c', belly: '#f6e2b3', ears: 'round', mane: '#9c5a1c', tail: true, kit: '#d62828', glove: '#003049' },
  { id: 'souris', fr: 'Mimi la souris', en: 'Mimi the mouse', fur: '#b8b8c4', belly: '#ececf2', ears: 'big', earColor: '#f4acb7', kit: '#9d4edd', glove: '#ffd60a' },
  { id: 'koala', fr: 'Dodo le koala', en: 'Dozy the koala', fur: '#8d99ae', belly: '#edf2f4', ears: 'big', nose: '#2b2d42', kit: '#f77f00', glove: '#2b2d42' },
  { id: 'tigre', fr: 'Griffe le tigre', en: 'Stripes the tiger', fur: '#f28f3b', belly: '#fff1dc', ears: 'round', stripes: true, tail: true, kit: '#264653', glove: '#e9c46a' },
  { id: 'mouton', fr: 'Frisette le mouton', en: 'Woolly the sheep', fur: '#fdfcf7', belly: '#fdfcf7', ears: 'side', face: '#3a3a44', wool: true, kit: '#4ea8de', glove: '#f72585' },
  { id: 'croco', fr: 'Croc le crocodile', en: 'Snap the crocodile', fur: '#3f8f4f', belly: '#cfe8a9', ears: 'none', snoutLong: true, crest: true, tail: true, kit: '#ffbe0b', glove: '#8338ec' },
  { id: 'elephant', fr: 'Trompette l’éléphant', en: 'Trumpet the elephant', fur: '#9aa5b1', belly: '#c9d1d9', ears: 'flap', trunk: true, kit: '#e63946', glove: '#f1faee' },
  { id: 'robot', fr: 'Bip le robot', en: 'Beep the robot', fur: '#c9d6df', belly: '#f0f5f9', ears: 'antenna', robot: true, kit: '#3a86ff', glove: '#ff006e' },
  { id: 'dragon', fr: 'Flamme le dragon', en: 'Blaze the dragon', fur: '#c1121f', belly: '#fdd85d', ears: 'horn', crest: true, tail: true, wings: true, kit: '#14213d', glove: '#fca311' },
];

export class Chibi {
  /** o: { skin, shirt, shorts, socks, boots, glove (colour or null), animal (KEEPERS entry or null), hair } */
  constructor(o) {
    const root = new THREE.Group();
    const body = new THREE.Group(); body.position.y = 0.4; root.add(body);
    const A = o.animal;
    const skin = std(A ? A.fur : o.skin || '#f2c39b');
    const shirt = std(o.shirt || '#e63946'), shorts = std(o.shorts || '#1d3557'), socks = std(o.socks || '#ffffff'), boots = std(o.boots || '#22232a', 0.4);
    const cast = (m) => { m.castShadow = true; return m; };
    const torso = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.2, 6, 16), shirt)); torso.position.y = 0.27; body.add(torso);
    const hip = cast(new THREE.Mesh(new THREE.SphereGeometry(0.215, 16, 12, 0, TAU, Math.PI * 0.5, Math.PI * 0.5), shorts)); hip.position.y = 0.17; body.add(hip);
    this.shirtMat = shirt;
    // head
    const head = new THREE.Group(); head.position.y = 0.62; body.add(head);
    const skull = cast(new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 18), skin)); skull.position.y = 0.24; skull.scale.set(1.04, 0.96, 1); head.add(skull);
    const dark = std('#17181d', 0.3), white = std('#ffffff', 0.3);
    const eyeY = 0.26, eyeX = 0.115, eyeZ = 0.262;
    const faceCol = A && A.face ? std(A.face) : null;
    if (faceCol) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.225, 20, 14), faceCol); f.position.set(0, 0.2, 0.1); f.scale.set(1, 1.02, 0.95); head.add(f); }
    if (A && A.patches) for (const s of [-1, 1]) { const pch = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), dark); pch.position.set(s * eyeX, eyeY - 0.01, eyeZ - 0.035); pch.scale.set(1, 1.25, 0.5); head.add(pch); }
    for (const s of [-1, 1]) {
      const frog = A && A.frog;
      const ex = s * (frog ? 0.15 : eyeX), ey = frog ? 0.47 : eyeY, ez = frog ? 0.12 : eyeZ;
      if (frog) { const b = cast(new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), skin)); b.position.set(ex, ey, ez - 0.03); head.add(b); }
      if (A && A.robot) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), new THREE.MeshBasicMaterial({ color: '#7df9ff' })); e.position.set(ex, ey, ez + 0.02); e.scale.z = 0.5; head.add(e); continue; }
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), faceCol || (A && A.patches) ? white : dark); e.position.set(ex, ey, ez + (frog ? 0.07 : 0.012)); e.scale.z = 0.6; head.add(e);
      if (faceCol || (A && A.patches)) { const pu = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), dark); pu.position.set(ex, ey, ez + 0.04); head.add(pu); }
      else { const hl = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' })); hl.position.set(ex + 0.016, ey + 0.02, ez + (frog ? 0.1 : 0.045)); head.add(hl); }
    }
    if (A) {
      const belly = std(A.belly);
      if (A.beak) { const b = cast(new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.17, 12), std(A.beak))); b.rotation.x = Math.PI / 2; b.position.set(0, 0.19, 0.33); head.add(b); }
      else if (A.trunk) {
        let prev = head; const segs = 6;
        for (let i = 0; i < segs; i++) { const s = cast(new THREE.Mesh(new THREE.SphereGeometry(0.085 - i * 0.008, 12, 10), skin)); s.position.set(0, 0.17 - i * 0.075, 0.3 + Math.sin(i * 0.5) * 0.06); head.add(s); }
      } else if (!A.robot) {
        const sn = cast(new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), belly)); sn.position.set(0, 0.165, 0.24); sn.scale.set(1.15, 0.8, A.snoutLong ? 2.2 : 0.9); head.add(sn);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(A.id === 'koala' ? 0.07 : 0.04, 10, 8), std(A.nose || '#2b1d1a', 0.3)); nose.position.set(0, 0.2, 0.24 + (A.snoutLong ? 0.27 : 0.115)); nose.scale.set(1.2, A.id === 'koala' ? 1.3 : 0.8, 0.7); head.add(nose);
      } else { const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.02), new THREE.MeshBasicMaterial({ color: '#7df9ff' })); m.position.set(0, 0.13, 0.285); head.add(m); }
      const earC = std(A.earColor || A.fur);
      for (const s of [-1, 1]) {
        let e = null;
        if (A.ears === 'round') { e = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), earC); e.position.set(s * 0.215, 0.47, -0.02); e.scale.z = 0.6; }
        else if (A.ears === 'big') { e = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), earC); e.position.set(s * 0.29, 0.43, -0.03); e.scale.z = 0.35; }
        else if (A.ears === 'flap') { e = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), earC); e.position.set(s * 0.36, 0.25, -0.04); e.scale.set(0.8, 1.1, 0.25); }
        else if (A.ears === 'long') { e = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.3, 4, 10), earC); e.position.set(s * 0.12, 0.66, -0.02); e.rotation.z = -s * 0.16; }
        else if (A.ears === 'point') { e = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 4), earC); e.position.set(s * 0.18, 0.54, 0); e.rotation.set(0, Math.PI / 4, -s * 0.25); }
        else if (A.ears === 'side') { e = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.12, 4, 8), std(A.face || A.fur)); e.position.set(s * 0.31, 0.25, 0); e.rotation.z = s * 1.2; }
        else if (A.ears === 'antenna') { e = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), dark); e.position.set(s * 0.14, 0.62, 0); const bl = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshBasicMaterial({ color: s < 0 ? '#ff006e' : '#ffd60a' })); bl.position.y = 0.12; e.add(bl); }
        else if (A.ears === 'horn') { e = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 10), std('#fdf0d5')); e.position.set(s * 0.16, 0.56, -0.02); e.rotation.z = -s * 0.3; }
        if (e) { e.castShadow = true; head.add(e); }
      }
      if (A.mane) for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU; const m = cast(new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), std(A.mane))); m.position.set(Math.cos(a) * 0.3, 0.24 + Math.sin(a) * 0.29, -0.06); head.add(m); }
      if (A.wool) for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI; const m = cast(new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), skin)); m.position.set(Math.cos(a) * 0.22, 0.4 + Math.sin(a) * 0.12, 0.05); head.add(m); }
      if (A.crest) for (let i = 0; i < 4; i++) { const c = cast(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.13, 6), std(A.glove))); c.position.set(0, 0.53 - i * 0.03, 0.1 - i * 0.12); c.rotation.x = -0.3 - i * 0.35; head.add(c); }
      if (A.stripes) for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.028, 0.03), dark); st.position.set(s * 0.25, 0.33 - i * 0.08, 0.12); st.rotation.set(0, s * 1.05, s * 0.25); head.add(st); }
      if (A.tail) { const tl = cast(new THREE.Mesh(new THREE.CapsuleGeometry(A.id === 'renard' ? 0.085 : 0.045, 0.34, 4, 8), skin)); tl.position.set(0, 0.22, -0.3); tl.rotation.x = -0.9; body.add(tl); this.tail = tl; }
      if (A.wings) for (const s of [-1, 1]) { const wg = cast(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 3), std(A.belly))); wg.position.set(s * 0.26, 0.42, -0.2); wg.rotation.set(0.3, 0, -s * 1.0); wg.scale.z = 0.25; body.add(wg); }
    } else {
      // a child: hair cap, small smile
      const hair = cast(new THREE.Mesh(new THREE.SphereGeometry(0.315, 24, 14, 0, TAU, 0, Math.PI * 0.52), std(o.hair || '#4a2c17', 0.8))); hair.position.set(0, 0.255, -0.02); hair.rotation.x = -0.22; head.add(hair);
      const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.011, 6, 12, Math.PI), dark); mouth.position.set(0, 0.15, 0.275); mouth.rotation.set(0.25, 0, Math.PI); head.add(mouth);
      for (const s of [-1, 1]) { const ch = new THREE.Mesh(new THREE.CircleGeometry(0.035, 12), new THREE.MeshBasicMaterial({ color: '#ff9aa2', transparent: true, opacity: 0.6 })); ch.position.set(s * 0.19, 0.17, 0.237); ch.rotation.y = s * 0.6; head.add(ch); }
    }
    // arms (pivot at the shoulder) and legs (pivot at the hip)
    const limb = (x, y, len, rad, mat, tipMat, tipR, boot) => {
      const g = new THREE.Group(); g.position.set(x, y, 0);
      const m = cast(new THREE.Mesh(new THREE.CapsuleGeometry(rad, len, 4, 10), mat)); m.position.y = -len / 2 - rad * 0.4; g.add(m);
      if (boot) { const b = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.11, 4, 10), tipMat)); b.rotation.x = Math.PI / 2; b.position.set(0, -len - rad - 0.05, 0.055); g.add(b); }
      else { const h = cast(new THREE.Mesh(new THREE.SphereGeometry(tipR, 14, 10), tipMat)); h.position.y = -len - rad * 1.2; g.add(h); }
      return g;
    };
    const gloveMat = o.glove ? std(o.glove, 0.5) : skin;
    const sleeve = A ? skin : shirt;
    this.armL = limb(-0.255, 0.43, 0.17, 0.062, sleeve, gloveMat, o.glove ? 0.125 : 0.075); body.add(this.armL);
    this.armR = limb(0.255, 0.43, 0.17, 0.062, sleeve, gloveMat, o.glove ? 0.125 : 0.075); body.add(this.armR);
    this.legL = limb(-0.105, 0.06, 0.17, 0.072, A ? skin : socks, boots, 0, true); body.add(this.legL);
    this.legR = limb(0.105, 0.06, 0.17, 0.072, A ? skin : socks, boots, 0, true); body.add(this.legR);
    this.root = root; this.body = body; this.head = head; this.torso = torso;
    this.pose = { x: 0, y: 0, z: 0, ry: 0, rz: 0, rx: 0, aLx: 0, aLz: -0.25, aRx: 0, aRz: 0.25, lLx: 0, lLz: 0, lRx: 0, lRz: 0, hx: 0, hy: 0 };
    this.cur = { ...this.pose };
    this.rate = 10;
    this.apply();
  }

  /** number and name printed on the back of the shirt */
  setBack(number, name, color = '#ffffff') {
    if (this.back) { this.torso.remove(this.back); this.back.material.map.dispose(); }
    const tex = canvasTex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (name) { let size = 48; g.font = `${size}px ${DISPLAY_FONT}`; while (g.measureText(name).width > 230 && size > 18) { size -= 3; g.font = `${size}px ${DISPLAY_FONT}`; } g.fillText(name, w / 2, 48); }
      g.font = `150px ${DISPLAY_FONT}`; g.fillText(String(number), w / 2, 160);
    });
    const geo = new THREE.CylinderGeometry(0.218, 0.218, 0.34, 16, 1, true, Math.PI - 0.75, 1.5);
    this.back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, depthWrite: false }));
    this.back.position.y = 0.02;
    this.torso.add(this.back);
  }

  set(p, rate) { Object.assign(this.pose, p); if (rate) this.rate = rate; }
  snap(p) { Object.assign(this.pose, p); Object.assign(this.cur, this.pose); this.apply(); }

  update(dt) {
    const k = 1 - Math.exp(-this.rate * dt);
    for (const key in this.pose) this.cur[key] += (this.pose[key] - this.cur[key]) * k;
    this.apply();
  }

  apply() {
    const c = this.cur;
    this.root.position.set(c.x, c.y, c.z);
    this.root.rotation.set(0, c.ry, 0);
    if (this.lean) this.root.quaternion.premultiply(this.lean); // lean: an extra turn in the world (players lean back under a camera that looks straight down)
    this.body.rotation.set(c.rx, 0, c.rz);
    this.armL.rotation.set(c.aLx, 0, c.aLz); this.armR.rotation.set(c.aRx, 0, c.aRz);
    this.legL.rotation.set(c.lLx, 0, c.lLz); this.legR.rotation.set(c.lRx, 0, c.lRz);
    this.head.rotation.set(c.hx, c.hy, 0);
  }
}
