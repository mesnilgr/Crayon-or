// stadium.js — the 3D world: pitch, goal with a cloth net, ball, keeper, striker, crowd,
// cameras and the penalty kick itself. The caller owns the frame loop: update(dt) then render().
import { THREE, TAU, clamp, lerp, smooth, easeInOut, easeOut, rng, canvasTex, DISPLAY_FONT, grassTexture, ballGeometry, Net, Chibi, KEEPERS } from './build3d.js';

import { buildAttack, stepAttack, afterShot, hideTroop } from './attack.js';

/** Field measurements in metres. One letter unit (height of a small letter) = 1 m on the pitch. */
export const FIELD = { goalW: 5, goalH: 2, spotZ: 7, baseZ: 13.2, ballR: 0.22, stripTop: 2.75, stripBottom: -1.55 };

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const std = (color, rough = 0.7) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });

/** Ways of scoring. tx/ty: where the ball crosses the line; T: flight time; keeper: how the keeper is beaten. */
export const SHOTS = {
  lucarne: { tx: 2.02, ty: 1.6, T: 0.62, arc: 0.55, curve: 0.45, keeper: 'wrong' },
  ras: { tx: 2.05, ty: 0.27, T: 0.52, arc: 0.1, curve: -0.2, keeper: 'late' },
  enroule: { tx: 2.08, ty: 1.05, T: 0.82, arc: 0.55, curve: 1.3, keeper: 'late' },
  panenka: { tx: 0.1, ty: 1.0, T: 1.3, arc: 2.35, curve: 0, keeper: 'early' },
  pont: { tx: 0, ty: 0.25, T: 0.62, arc: 0.04, curve: 0, keeper: 'jump' },
  canon: { tx: 0.85, ty: 1.2, T: 0.34, arc: 0.08, curve: 0, keeper: 'frozen' },
  barre: { tx: 1.1, ty: 1.9, T: 0.6, arc: 0.7, curve: 0.2, keeper: 'wrong', bar: true },
};

export class Stadium {
  constructor(canvas) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.08;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.r = r;
    this.small = Math.min(window.innerWidth, window.innerHeight) < 700;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.3, 700);
    this.cam = { pos: V3(0, 6, 22), quat: new THREE.Quaternion(), fov: 50 };
    this.look = V3(0, 1, 0);
    this.tween = null;
    this.time = 0;
    this.timeScale = 1;
    this.shake = 0;
    this.excite = 0;
    this.kickState = null;
    this.mode = 'orbit';
    this.orbitA = 0.5;
    this.W = 300; this.H = 300; this.aspect = 1;
    this.ballPos = V3(0, FIELD.ballR, FIELD.spotZ);
    this.ballVel = V3();
    this.hop = null;
    this.rand = rng(99);
    this.build();
    this.setKeeper(0);
    this.setStriker({});
    this.snapShot(this.orbitShot());
  }

  // ------------------------------------------------------------------ build
  build() {
    const s = this.scene, r = this.rand;
    const sky = '#3f96ea', horizon = '#cdeaff';
    s.fog = new THREE.Fog(horizon, 70, 260);
    // sky dome with a vertical gradient
    {
      const g = new THREE.SphereGeometry(400, 32, 18);
      const c = [], top = new THREE.Color(sky), mid = new THREE.Color('#8fcdf7'), low = new THREE.Color(horizon), tmp = new THREE.Color();
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const h = clamp(p.getY(i) / 400, -0.05, 1);
        if (h < 0.25) tmp.copy(low).lerp(mid, smooth(h / 0.25)); else tmp.copy(mid).lerp(top, smooth((h - 0.25) / 0.6));
        c.push(tmp.r, tmp.g, tmp.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      this.sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
      s.add(this.sky);
    }
    // lights
    const hemi = new THREE.HemisphereLight('#e6f2ff', '#b3b78f', 1.5);
    s.add(hemi);
    const sun = new THREE.DirectionalLight('#fff1d6', 2.9);
    sun.position.set(-13, 24, 15); sun.target.position.set(0, 0, 6);
    sun.castShadow = true;
    const sm = this.small ? 1024 : 2048;
    sun.shadow.mapSize.set(sm, sm);
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 2, far: 70 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
    s.add(sun, sun.target);
    this.sun = sun;
    // reflections for the ball and the posts: a tiny sky of our own
    {
      const pm = new THREE.PMREMGenerator(this.r);
      const es = new THREE.Scene();
      es.add(this.sky.clone());
      const sunBall = new THREE.Mesh(new THREE.SphereGeometry(30, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff7e0' }));
      sunBall.position.set(-150, 260, 160); es.add(sunBall);
      const floor = new THREE.Mesh(new THREE.CircleGeometry(390, 24), new THREE.MeshBasicMaterial({ color: '#3d9446' }));
      floor.rotation.x = -Math.PI / 2; floor.position.y = -3; es.add(floor);
      s.environment = pm.fromScene(es, 0.03).texture;
      pm.dispose();
    }
    // pitch: mown bands 4 m deep; the writing strip sits exactly on one light band
    const gt = grassTexture();
    const light = new THREE.MeshStandardMaterial({ map: gt, roughness: 0.95, color: '#ffffff', envMapIntensity: 0.25 });
    const darkM = new THREE.MeshStandardMaterial({ map: gt, roughness: 0.95, color: '#d3e7c8', envMapIntensity: 0.25 });
    for (let k = -4; k < 12; k++) {
      const z0 = 2.7 + 4 * k;
      const geo = new THREE.PlaneGeometry(90, 4);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) { uv.setX(i, uv.getX(i) * 45); uv.setY(i, uv.getY(i) * 2); }
      const m = new THREE.Mesh(geo, k % 2 === 0 ? light : darkM);
      m.rotation.x = -Math.PI / 2; m.position.set(0, 0, z0 + 2); m.receiveShadow = true;
      s.add(m);
    }
    const outer = new THREE.Mesh(new THREE.CircleGeometry(390, 40), new THREE.MeshStandardMaterial({ color: '#3f9c49', roughness: 1, envMapIntensity: 0.2 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.03; s.add(outer);
    // white lines
    const lineM = new THREE.MeshStandardMaterial({ color: '#f7f9f3', roughness: 1, envMapIntensity: 0.2 });
    const line = (x, z, w, d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineM); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.008, z); m.receiveShadow = true; s.add(m); return m; };
    line(0, 0, 70, 0.11); line(-9, 4.6, 0.11, 9.2); line(9, 4.6, 0.11, 9.2); line(0, 9.2, 18.11, 0.11);
    this.midMarks = [line(0, 27, 70, 0.11)]; // centre line and circle: hidden while a long word is written across them
    { const c = new THREE.Mesh(new THREE.RingGeometry(5.94, 6.05, 64), lineM); c.rotation.x = -Math.PI / 2; c.position.set(0, 0.008, 27); s.add(c); this.midMarks.push(c); }
    line(-4.2, 1.7, 0.11, 3.4); line(4.2, 1.7, 0.11, 3.4); line(0, 3.4, 8.51, 0.11);
    { const spot = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), lineM); spot.rotation.x = -Math.PI / 2; spot.position.set(0, 0.008, FIELD.spotZ); s.add(spot); }
    // goal frame
    const post = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.05 });
    const grey = std('#aeb6c2', 0.5);
    const cyl = (r0, len, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r0, len, 16), mat); m.castShadow = true; return m; };
    const { goalW: GW, goalH: GH } = FIELD;
    for (const sx of [-1, 1]) {
      const p = cyl(0.065, GH + 0.06, post); p.position.set((sx * GW) / 2, GH / 2, 0); s.add(p);
      const top = cyl(0.025, 0.8, grey); top.rotation.x = Math.PI / 2; top.position.set((sx * GW) / 2, GH, -0.4); s.add(top);
      const diag = cyl(0.025, Math.hypot(0.7, GH), grey); diag.position.set((sx * GW) / 2, GH / 2, -1.15); diag.rotation.x = Math.atan2(0.7, GH); s.add(diag);
      const base = cyl(0.025, 1.5, grey); base.rotation.x = Math.PI / 2; base.position.set((sx * GW) / 2, 0.025, -0.75); s.add(base);
    }
    const bar = cyl(0.065, GW + 0.13, post); bar.rotation.z = Math.PI / 2; bar.position.set(0, GH, 0); s.add(bar);
    const backTop = cyl(0.025, GW, grey); backTop.rotation.z = Math.PI / 2; backTop.position.set(0, GH, -0.8); s.add(backTop);
    const backBot = cyl(0.025, GW, grey); backBot.rotation.z = Math.PI / 2; backBot.position.set(0, 0.025, -1.5); s.add(backBot);
    this.net = new Net({ W: GW, H: GH });
    s.add(this.net.group);
    // ball
    this.ball = new THREE.Mesh(ballGeometry(FIELD.ballR, 6), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0, envMapIntensity: 0.9 }));
    this.ball.castShadow = true;
    s.add(this.ball);
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff2a8', transparent: true, opacity: 0.3, depthWrite: false }), 9);
    this.trail.frustumCulled = false; this.trailPts = [];
    for (let i = 0; i < 9; i++) this.trail.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    s.add(this.trail);
    // chalk layer: what the child writes stays painted on the pitch
    this.chalk = { canvas: document.createElement('canvas'), left: 0, right: 1, ppu: 96 };
    this.chalk.ctx = this.chalk.canvas.getContext('2d');
    this.chalk.tex = new THREE.CanvasTexture(this.chalk.canvas);
    this.chalk.tex.colorSpace = THREE.SRGBColorSpace; this.chalk.tex.anisotropy = 8;
    this.chalk.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: this.chalk.tex, transparent: true, roughness: 1, depthWrite: false, envMapIntensity: 0.2 }));
    this.chalk.mesh.rotation.x = -Math.PI / 2; this.chalk.mesh.position.y = 0.014; this.chalk.mesh.receiveShadow = true; this.chalk.mesh.renderOrder = 1;
    this.chalk.mesh.visible = false;
    s.add(this.chalk.mesh);
    // stands, crowd, boards, scoreboard, far scenery
    this.seats = [];
    const concrete = std('#3d5a80', 0.9), concrete2 = std('#345070', 0.9), wall = std('#f1f5f9', 0.8);
    const stand = (ox, oz, ang, len, rows) => {
      const g = new THREE.Group(); g.position.set(ox, 0, oz); g.rotation.y = ang; s.add(g);
      for (let i = 0; i < rows; i++) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(len, 0.56 * (i + 1) + 0.6, 0.86), i % 2 ? concrete : concrete2);
        st.position.set(0, (0.56 * (i + 1) + 0.6) / 2, -i * 0.86); g.add(st);
        const n = Math.floor(len / 0.7);
        for (let j = 0; j < n; j++) {
          if (r() < 0.06) continue;
          const lx = -len / 2 + 0.4 + j * 0.7 + (r() - 0.5) * 0.14;
          const p = V3(lx, 0.56 * (i + 1) + 0.6, -i * 0.86 + 0.05).applyAxisAngle(V3(0, 1, 0), ang).add(V3(ox, 0, oz));
          this.seats.push({ x: p.x, y: p.y, z: p.z, ph: r() * TAU, sp: 0.8 + r() * 0.5, wave: lx * 0.22 + i * 0.3 });
        }
      }
      const fw = new THREE.Mesh(new THREE.BoxGeometry(len, 1.15, 0.2), wall); fw.position.set(0, 0.575, 0.55); g.add(fw);
      const bh = 0.56 * rows + 2.3;
      const back = new THREE.Mesh(new THREE.BoxGeometry(len + 0.6, bh, 0.5), concrete2); back.position.set(0, bh / 2, -rows * 0.86 - 0.1); g.add(back);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(len + 0.8, 0.22, 0.7), wall); rim.position.set(0, bh + 0.1, -rows * 0.86 - 0.1); g.add(rim);
    };
    stand(0, -6.4, 0, 58, 10);
    stand(-25.5, 12, Math.PI / 2, 34, 7);
    stand(25.5, 12, -Math.PI / 2, 34, 7);
    {
      const n = this.seats.length;
      const shirts = ['#e63946', '#ffb703', '#219ebc', '#8ecae6', '#fb8500', '#ffffff', '#06d6a0', '#ef476f', '#ffd166', '#118ab2', '#c77dff', '#f4f1de'];
      const skins = ['#f2c39b', '#e0a878', '#c68642', '#8d5524', '#ffdbac', '#a8693d'];
      this.crowdB = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.2, 2, 7), new THREE.MeshStandardMaterial({ roughness: 0.85, envMapIntensity: 0.3 }), n);
      this.crowdH = new THREE.InstancedMesh(new THREE.SphereGeometry(0.155, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.8, envMapIntensity: 0.3 }), n);
      const c = new THREE.Color();
      this.seats.forEach((st, i) => {
        this.crowdB.setColorAt(i, c.set(shirts[Math.floor(r() * shirts.length)]));
        this.crowdH.setColorAt(i, c.set(skins[Math.floor(r() * skins.length)]));
      });
      this.crowdB.frustumCulled = false; this.crowdH.frustumCulled = false;
      s.add(this.crowdB, this.crowdH);
      this.poseCrowd(0);
    }
    // LED boards behind the goal
    this.board = { text: '', canvas: null };
    this.board.tex = canvasTex(1024, 128, () => {}, { repeat: true, aniso: 8 });
    this.board.canvas = this.board.tex.image;
    this.board.tex.repeat.set(6, 1);
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(46, 1.0), new THREE.MeshBasicMaterial({ map: this.board.tex, toneMapped: false }));
    bm.position.set(0, 0.52, -3.7); s.add(bm);
    const bb = new THREE.Mesh(new THREE.BoxGeometry(46.2, 1.08, 0.16), std('#1b263b', 0.6)); bb.position.set(0, 0.52, -3.8); bb.castShadow = true; s.add(bb);
    this.setBoard('BRAVO');
    // giant scoreboard above the stand
    this.score = { tex: canvasTex(1024, 384, () => {}, { aniso: 8 }) };
    this.score.canvas = this.score.tex.image;
    const sb = new THREE.Mesh(new THREE.PlaneGeometry(11, 4.1), new THREE.MeshBasicMaterial({ map: this.score.tex, toneMapped: false }));
    sb.position.set(0, 10.9, -15.2); sb.rotation.x = 0.12; s.add(sb); this.scoreGroup = [sb];
    const sf = new THREE.Mesh(new THREE.BoxGeometry(11.6, 4.7, 0.5), std('#14213d', 0.5)); sf.position.set(0, 10.9, -15.5); sf.rotation.x = 0.12; s.add(sf); this.scoreGroup.push(sf);
    for (const sx of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4, 0.4), std('#14213d', 0.5)); leg.position.set(sx * 4.4, 7.4, -15.7); s.add(leg); this.scoreGroup.push(leg); }
    this.setScore({ home: 'TOI', away: 'OURS', a: 0, b: 0, note: '' });
    // clouds and hills, far away
    const cloudM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#b8d4ee', emissiveIntensity: 0.55, fog: false, envMapIntensity: 0 });
    this.clouds = [];
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const n = 4 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(5 + r() * 5, 12, 9), cloudM); b.position.set((k - n / 2) * 6 + r() * 3, r() * 3, r() * 5); b.scale.y = 0.62; g.add(b); }
      g.position.set(-190 + i * 46 + r() * 20, 52 + r() * 34, -150 - r() * 90);
      s.add(g); this.clouds.push(g);
    }
    const hillM = new THREE.MeshStandardMaterial({ color: '#6fb276', roughness: 1, envMapIntensity: 0.1 });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + r() * 0.2, d = 150 + r() * 50;
      const h = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), hillM);
      h.scale.set(38 + r() * 26, 9 + r() * 12, 30 + r() * 20); h.position.set(Math.cos(a) * d, -2, Math.sin(a) * d - 20); s.add(h);
    }
    // corner flags near the goal line, for a bit of life
    this.flags = [];
    for (const sx of [-1, 1]) {
      const pole = cyl(0.03, 1.6, std('#f8f9fa', 0.4)); pole.position.set(sx * 13, 0.8, 0.2); s.add(pole);
      const fg = new THREE.PlaneGeometry(0.75, 0.48, 6, 1);
      const f = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: sx < 0 ? '#ffd23f' : '#ff5a5f', side: THREE.DoubleSide, roughness: 0.8 }));
      f.position.set(sx * 13 + 0.39, 1.34, 0.2); f.castShadow = true; s.add(f); this.flags.push(f);
    }
    // confetti
    const CN = this.small ? 150 : 260;
    this.conf = { n: CN, mesh: new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.17), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CN), p: [], live: 0 };
    const cols = ['#ffd23f', '#ff5a5f', '#3a86ff', '#ffffff', '#06d6a0', '#ff8fab', '#fb8500'];
    const cc = new THREE.Color();
    for (let i = 0; i < CN; i++) {
      this.conf.p.push({ x: 0, y: -5, z: 0, vx: 0, vy: 0, vz: 0, a: r() * TAU, b: r() * TAU, sa: 4 + r() * 8, sb: 3 + r() * 7, life: 0 });
      this.conf.mesh.setColorAt(i, cc.set(cols[i % cols.length]));
      this.conf.mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    }
    this.conf.mesh.frustumCulled = false; s.add(this.conf.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = V3(); this._s = V3();
  }

  poseCrowd(t) {
    const m = this._m || new THREE.Matrix4();
    const ex = this.excite;
    for (let i = 0; i < this.seats.length; i++) {
      const st = this.seats[i];
      const idle = Math.sin(t * st.sp + st.ph) * 0.025;
      const jump = ex > 0.01 ? Math.max(0, Math.sin(t * 9 * st.sp - st.wave + st.ph * 0.3)) * 0.42 * ex : 0;
      const y = st.y + 0.3 + idle + jump;
      m.makeTranslation(st.x, y, st.z); this.crowdB.setMatrixAt(i, m);
      m.makeTranslation(st.x, y + 0.42, st.z); this.crowdH.setMatrixAt(i, m);
    }
    this.crowdB.instanceMatrix.needsUpdate = true; this.crowdH.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------ teams and boards
  setKeeper(i) {
    const A = KEEPERS[((i % KEEPERS.length) + KEEPERS.length) % KEEPERS.length];
    if (this.keeper) this.scene.remove(this.keeper.root);
    this.keeperDef = A;
    this.keeper = new Chibi({ animal: A, shirt: A.kit, shorts: '#1b263b', glove: A.glove, boots: '#1b1b22' });
    this.keeper.root.scale.setScalar(1.12);
    this.scene.add(this.keeper.root);
    this.keeperReady(true);
  }

  setStriker({ shirt = '#e63946', shorts = '#ffffff', socks = '#e63946', hair = '#4a2c17', skin = '#f2c39b', number = 10, name = '' } = {}) {
    this.strikerColor = shirt;
    if (this.striker) this.scene.remove(this.striker.root);
    this.striker = new Chibi({ shirt, shorts, socks, hair, skin, boots: '#ffd23f' });
    this.strikerLook = { number, name };
    this.striker.setBack(number, name);
    this.scene.add(this.striker.root);
    this.strikerWait(true);
  }

  showScoreboard(on) { for (const m of this.scoreGroup) m.visible = on; }

  refreshFonts() { // canvas text was drawn before the web font arrived: draw it again
    this.setBoard(this.board.text, true);
    if (this.score.last) this.setScore(this.score.last);
    if (this.striker) this.striker.setBack(this.strikerLook.number, this.strikerLook.name);
  }

  setBoard(text, force) {
    if (text === this.board.text && !force) return;
    this.board.text = text;
    const c = this.board.canvas, g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, c.width, 0);
    grd.addColorStop(0, '#102a54'); grd.addColorStop(0.5, '#1c4fa0'); grd.addColorStop(1, '#102a54');
    g.fillStyle = grd; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#ffd23f'; g.fillRect(0, 0, c.width, 7); g.fillRect(0, c.height - 7, c.width, 7);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 84; g.font = `${size}px ${DISPLAY_FONT}`;
    while (g.measureText(text).width > c.width - 200 && size > 30) { size -= 4; g.font = `${size}px ${DISPLAY_FONT}`; }
    g.fillStyle = '#ffffff'; g.fillText(text, c.width / 2, c.height / 2 + 4);
    g.fillStyle = '#ffd23f';
    for (const x of [46, c.width - 46]) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? 13 : 30; g.lineTo(x + Math.cos(a) * rr, c.height / 2 + Math.sin(a) * rr); } g.fill(); }
    this.board.tex.needsUpdate = true;
  }

  setScore(o) {
    this.score.last = o;
    const c = this.score.canvas, g = c.getContext('2d'), w = c.width, h = c.height;
    g.fillStyle = '#0b1730'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffd23f'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
    const fit = (txt, maxW, size) => { g.font = `${size}px ${DISPLAY_FONT}`; while (g.measureText(txt).width > maxW && size > 20) { size -= 3; g.font = `${size}px ${DISPLAY_FONT}`; } };
    fit(o.home, 330, 66); g.fillText(o.home, 215, 78);
    fit(o.away, 330, 66); g.fillText(o.away, w - 215, 78);
    g.fillStyle = '#ffd23f'; g.font = `170px ${DISPLAY_FONT}`;
    g.fillText(String(o.a), 215, 222); g.fillText(String(o.b), w - 215, 222);
    g.fillStyle = '#ffffff'; g.font = `110px ${DISPLAY_FONT}`; g.fillText('–', w / 2, 205);
    if (o.note) { g.fillStyle = '#8ecae6'; fit(o.note, 300, 54); g.fillText(o.note, w / 2, 330); }
    this.score.tex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ camera
  resize(w, h, dpr = 1) {
    this.W = w; this.H = h; this.aspect = w / h;
    this.r.setPixelRatio(Math.min(dpr, 2));
    this.r.setSize(w, h, false);
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  shotToRig(shot) {
    const pos = V3(...shot.pos), look = V3(...shot.look), up = V3(...(shot.up || [0, 1, 0]));
    const m = new THREE.Matrix4().lookAt(pos, look, up);
    return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m), fov: shot.fov || 50, look };
  }

  snapShot(shot) {
    const rig = this.shotToRig(shot);
    this.cam.pos.copy(rig.pos); this.cam.quat.copy(rig.quat); this.cam.fov = rig.fov; this.look.copy(rig.look);
    this.tween = null;
    this.applyCam();
  }

  goTo(shot, dur = 1, { ease = easeInOut, lift = 0, done = null } = {}) {
    const to = this.shotToRig(shot);
    this.tween = { from: { pos: this.cam.pos.clone(), quat: this.cam.quat.clone(), fov: this.cam.fov }, to, t: 0, dur: Math.max(0.001, dur), ease, lift, done };
  }

  /**
   * The stylus lands while the camera is still moving: stop it at once, where it was going, where it is or where
   * it came from, whichever scores lowest. score() is read with the camera standing there.
   */
  settle(score) {
    const tw = this.tween; if (!tw) return;
    const here = { pos: this.cam.pos.clone(), quat: this.cam.quat.clone(), fov: this.cam.fov };
    const stand = (c) => { this.cam.pos.copy(c.pos); this.cam.quat.copy(c.quat); this.cam.fov = c.fov; this.applyCam(); };
    let best = tw.to, low = Infinity;
    for (const c of [tw.to, here, tw.from]) { stand(c); const d = score(); if (d < low - 1e-6) { low = d; best = c; } }
    this.tween = null;
    stand(best);
  }

  applyCam() {
    const c = this.camera;
    c.position.copy(this.cam.pos);
    if (this.shake > 0.001) c.position.add(V3((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, 0));
    c.quaternion.copy(this.cam.quat);
    if (Math.abs(c.fov - this.cam.fov) > 1e-3) { c.fov = this.cam.fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld(true);
  }

  /** Straight-down camera that shows `frameW` metres across and centres (cx, cz) inside the pad rectangle (CSS px). */
  topDown(cx, cz, frameW, pad) {
    const fov = 34;
    const s = this.W / frameW; // px per metre
    const h = this.H / 2 / (s * Math.tan((fov * Math.PI) / 360));
    const camX = cx - (pad.x + pad.w / 2 - this.W / 2) / s;
    const camZ = cz - (pad.y + pad.h / 2 - this.H / 2) / s;
    return { pos: [camX, h, camZ], look: [camX, 0, camZ], up: [0, 0, -1], fov, scale: s };
  }

  kickShot() {
    if (this.aspect < 0.85) return { pos: [0.75, 3.2, 15.4], look: [0, 1.25, 1.0], fov: 56 };
    if (this.aspect < 1.4) return { pos: [1.2, 2.7, 14.6], look: [0, 1.05, 0.5], fov: 46 };
    return { pos: [1.5, 2.3, 13.6], look: [0, 1.0, 0.2], fov: 38 };
  }

  orbitShot() {
    const a = this.orbitA;
    const wide = this.aspect < 0.85;
    const d = wide ? 23 : 17;
    return { pos: [Math.sin(a) * d * 0.62, wide ? 6.6 : 4.6, 9 + Math.cos(a) * d * 0.5 + (wide ? 8 : 4)], look: [0, wide ? 2.6 : 1.6, 1], fov: wide ? 58 : 44 };
  }

  /** world point -> CSS pixel */
  project(x, y, z) {
    const v = this._v.set(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.W, y: (-v.y * 0.5 + 0.5) * this.H };
  }

  /** CSS pixel -> point on the grass (y = 0) */
  ground(px, py) {
    const c = this.camera;
    const v = this._v.set((px / this.W) * 2 - 1, -(py / this.H) * 2 + 1, 0.5).unproject(c);
    const dir = v.sub(c.position).normalize();
    const t = -c.position.y / dir.y;
    return { x: c.position.x + dir.x * t, z: c.position.z + dir.z * t };
  }

  // ------------------------------------------------------------------ chalk
  /** Prepare a clean strip of pitch from letter x = left to right. */
  chalkBegin(left, right) {
    const ch = this.chalk;
    const w = right - left, h = FIELD.stripTop - FIELD.stripBottom;
    ch.ppu = Math.max(40, Math.min(110, Math.floor(4000 / w)));
    ch.left = left; ch.right = right;
    ch.canvas.width = Math.ceil(w * ch.ppu); ch.canvas.height = Math.ceil(h * ch.ppu);
    ch.ctx.clearRect(0, 0, ch.canvas.width, ch.canvas.height);
    ch.tex.dispose(); // size changed: let three allocate a new texture
    ch.tex.needsUpdate = true;
    ch.mesh.scale.set(w, h, 1);
    ch.mesh.position.set((left + right) / 2, 0.014, FIELD.baseZ - (FIELD.stripTop + FIELD.stripBottom) / 2);
    ch.mesh.material.opacity = 1;
    ch.mesh.visible = true;
  }

  /** Paint a stroke (points in letter coordinates, x already includes the slot offset). */
  chalkStroke(pts, width = 0.2, color = '#ffffff') {
    const ch = this.chalk, g = ch.ctx, k = ch.ppu;
    const X = (p) => (p.x - ch.left) * k, Y = (p) => (FIELD.stripTop - p.y) * k;
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (pts.length === 1) {
      g.fillStyle = color; g.beginPath(); g.arc(X(pts[0]), Y(pts[0]), width * 0.62 * k, 0, TAU); g.fill();
    } else {
      g.strokeStyle = color; g.lineWidth = width * k;
      g.beginPath(); g.moveTo(X(pts[0]), Y(pts[0]));
      for (let i = 1; i < pts.length; i++) g.lineTo(X(pts[i]), Y(pts[i]));
      g.stroke();
    }
    // chalk dust: tiny holes so the paint looks dry on the grass
    g.globalCompositeOperation = 'destination-out';
    const step = Math.max(1, Math.floor(pts.length / 60));
    for (let i = 0; i < pts.length; i += step) for (let n = 0; n < 5; n++) {
      const a = Math.random() * TAU, d = Math.random() * width * 0.5 * k;
      g.fillStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.2})`;
      g.beginPath(); g.arc(X(pts[i]) + Math.cos(a) * d, Y(pts[i]) + Math.sin(a) * d, 0.6 + Math.random() * 1.6, 0, TAU); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    ch.tex.needsUpdate = true;
  }

  chalkHide() { this.chalk.mesh.visible = false; }
  chalkFadeTo(v) { this.chalk.fadeTo = v; }

  // ------------------------------------------------------------------ ball as a writing cursor
  /** Roll the ball on the grass to (x, z). */
  ballRollTo(x, z) {
    const dx = x - this.ballPos.x, dz = z - this.ballPos.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-5) {
      const axis = this._s.set(dz, 0, -dx).normalize();
      this._q.setFromAxisAngle(axis, d / FIELD.ballR);
      this.ball.quaternion.premultiply(this._q);
    }
    this.ballPos.set(x, FIELD.ballR, z);
    this.ball.position.copy(this.ballPos);
    this.ball.visible = true;
  }

  ballPlace(x, z) { this.ballPos.set(x, FIELD.ballR, z); this.ball.position.copy(this.ballPos); this.ball.visible = true; this.hop = null; }

  /** The ball hops in an arc to (x, z). */
  ballHop(x, z, dur = 0.7, height = 1.4, done = null) {
    this.hop = { from: this.ballPos.clone(), to: V3(x, FIELD.ballR, z), t: 0, dur, height, done };
    this.ball.visible = true;
  }

  // ------------------------------------------------------------------ characters
  keeperReady(snap) {
    const p = { x: 0, y: 0, z: 0.12, ry: 0, rz: 0, rx: 0.08, aLx: -0.3, aLz: -1.05, aRx: -0.3, aRz: 1.05, lLx: 0, lLz: -0.28, lRx: 0, lRz: 0.28, hx: 0, hy: 0 };
    this.keeperMode = 'ready';
    if (snap) this.keeper.snap(p); else this.keeper.set(p, 6);
  }

  strikerWait(snap) {
    const p = { x: -19, y: 0, z: 3.5, ry: Math.PI * 0.6, rz: 0, rx: 0, aLx: 0, aLz: -0.2, aRx: 0, aRz: 0.2, lLx: 0, lLz: 0, lRx: 0, lRz: 0, hx: 0, hy: 0 };
    this.strikerMode = 'wait';
    if (snap) this.striker.snap(p); else this.striker.set(p, 5);
  }

  cheer(level = 1) { this.excite = Math.max(this.excite, level); }

  confetti(n = 200) {
    const r = Math.random, c = this.conf;
    for (let i = 0; i < Math.min(n, c.n); i++) {
      const p = c.p[i], side = i % 2 ? 1 : -1;
      p.x = side * (3.2 + r() * 1.2); p.y = 0.4 + r() * 1.2; p.z = 1.5 + r() * 2.5;
      p.vx = -side * (1 + r() * 4.2); p.vy = 6.5 + r() * 5.5; p.vz = (r() - 0.5) * 4.5; p.life = 3.4 + r() * 1.6;
    }
    c.live = 5.2;
  }

  // ------------------------------------------------------------------ the penalty
  /**
   * Run a penalty. It always goes in.
   * o: { style: key of SHOTS, side: -1 | 1, onStrike, onBar, onGoal, onEnd }
   */
  kick(o) {
    const st = SHOTS[o.style] || SHOTS.lucarne;
    const side = o.side || 1;
    this.kickState = { o, st, side, t: 0, phase: 'run', flightT: 0, goalAt: -1, done: false, shot: this.kickShot(), camPos: this.cam.pos.clone(), camLook: this.look.clone(), reacted: false, early: st.keeper === 'early' };
    this.mode = 'kick';
    this.tween = null;
    this.ballPlace(0, FIELD.spotZ); this.netHit = false;
    this.kickState.sx = o.fast ? -0.85 : -1.5; this.kickState.sz = o.fast ? 8.5 : 9.9;
    this.striker.snap({ x: this.kickState.sx, y: 0, z: this.kickState.sz, ry: Math.PI + 0.42, rz: 0, rx: 0.12 });
    this.strikerMode = 'run';
    this.keeperReady(false);
    if (o.attack) { // build-up play first: the timeline drives everybody until the shot
      const k = this.kickState;
      k.phase = 'build'; k.A = o.attack;
      this.ballPos.copy(this.ball.position.set(k.A.start.x, FIELD.ballR, k.A.start.z));
    }
  }

  /** Get the players in place for a build-up. Returns the timeline to give to kick(). */
  setAttack(plan) {
    const A = buildAttack(this, plan);
    this.sun.position.z = 26; this.sun.target.position.z = 17; // move the shadows up the pitch
    return A;
  }
  attackShot(x, z) {
    const p = this.aspect < 0.85, w = this.aspect > 1.4;
    return { pos: [x * 0.82 + 0.8, p ? 4.2 : 3.3, z + (p ? 6.9 : 6.6)], look: [x * 0.88, 0.5, z - 3.2], fov: p ? 58 : w ? 42 : 48 };
  }

  ballAt(u, k) {
    const { st, side } = k;
    const f = k.from || { x: 0, y: FIELD.ballR, z: FIELD.spotZ };
    return V3(
      f.x + (st.tx * side - f.x) * u + st.curve * side * Math.sin(Math.PI * u),
      f.y + (st.ty - f.y) * u + st.arc * 4 * u * (1 - u),
      f.z - (f.z + 0.06) * u,
    );
  }

  updateKick(dt) {
    const k = this.kickState, o = k.o, st = k.st, side = k.side;
    k.t += dt;
    const RUN = o.fast ? 0.34 : 0.95;
    const S = this.striker, K = this.keeper;
    // --- striker
    if (k.phase === 'build') {
      if (stepAttack(this, k.A, k.t, dt, o.onMove)) {
        k.phase = 'fly'; k.flightT = 0; k.from = k.A.from; k.struck = k.t;
        k.bx = S.cur.x; k.bz = S.cur.z; k.air = k.A.plan.finish === 'shot' ? 0.22 : 0.42;
        this.shake = 0.06;
        o.onStrike && o.onStrike();
      }
    } else if (k.phase === 'run') {
      const u = clamp(k.t / RUN, 0, 1), ph = k.t * 15;
      const e = u * u * (3 - 2 * u);
      S.set({ x: lerp(k.sx, -0.3, e), z: lerp(k.sz, 7.42, e), y: Math.abs(Math.sin(ph)) * 0.07, ry: Math.PI + 0.42, rx: 0.16, lLx: Math.sin(ph) * 0.95, lRx: -Math.sin(ph) * 0.95, aLx: -Math.sin(ph) * 0.8, aRx: Math.sin(ph) * 0.8, aLz: -0.25, aRz: 0.25 }, 26);
      if (u > 0.84) S.set({ lRx: 1.15, lLx: -0.2, rx: -0.05, aLz: -1.2, aRz: 0.9 }, 30);
      if (k.early && !k.reacted && u > 0.8) { k.reacted = true; k.diveSide = Math.random() < 0.5 ? -1 : 1; this.keeperDive(k.diveSide, 0.8); }
      if (u >= 1) {
        k.phase = 'fly'; k.flightT = 0;
        S.set({ lRx: -1.45, lLx: 0.25, rx: -0.22, y: 0.05, aLz: -1.5, aRz: 1.1, aLx: 0.5, aRx: -0.6 }, 34);
        this.shake = 0.05;
        o.onStrike && o.onStrike();
      }
    } else if (!k.celebrate) {
      if (k.A) afterShot(this, k.A, k, dt);
      if (k.t > (k.A ? k.struck + k.air : RUN + 0.22)) S.set({ lRz: 0, lLz: 0, rz: 0, hx: 0, lRx: 0, lLx: 0, rx: 0, y: 0, aLz: -0.3, aRz: 0.3, aLx: 0, aRx: 0, ry: Math.PI }, 9);
    } else {
      if (k.A) afterShot(this, k.A, k, dt);
      const ct = k.t - k.celebrate, run = clamp(ct / 0.75, 0, 1), ph = ct * 15;
      const jump = run >= 1 ? Math.abs(Math.sin((ct - 0.75) * 7.5)) * 0.36 : Math.abs(Math.sin(ph)) * 0.07;
      S.set({ x: lerp(k.A ? k.bx : -0.3, 0.15, smooth(run)), z: lerp(k.A ? k.bz : 7.42, 9.0, smooth(run)), rz: 0, lRz: 0, hx: 0, y: jump, ry: Math.sin(ct * 3) * 0.25, rx: run < 1 ? 0.12 : 0,
        aLz: -2.7 + Math.sin(ct * 15) * 0.18, aRz: 2.7 - Math.sin(ct * 15) * 0.18, aLx: 0, aRx: 0,
        lLx: run < 1 ? Math.sin(ph) * 0.9 : Math.sin(ct * 15) * 0.2, lRx: run < 1 ? -Math.sin(ph) * 0.9 : -Math.sin(ct * 15) * 0.2 }, 14);
    }
    // --- keeper
    if (this.keeperMode === 'ready') {
      const sway = Math.sin(this.time * 5) * 0.34;
      K.set({ x: sway, y: Math.abs(Math.sin(this.time * 10)) * 0.05 }, 8);
    }
    if (k.phase === 'fly') {
      k.flightT += dt;
      const u = k.flightT / st.T;
      if (!k.reacted) {
        const kind = st.keeper;
        if (kind === 'early') { k.reacted = true; this.keeperDive(Math.random() < 0.5 ? -1 : 1, 0.8); }
        else if (kind === 'wrong' && k.flightT > 0.04) { k.reacted = true; this.keeperDive(-side, 1); }
        else if (kind === 'late' && u > 0.5) { k.reacted = true; this.keeperDive(side, 0.5); }
        else if (kind === 'jump' && u > 0.22) { k.reacted = true; this.keeperMode = 'jump'; K.set({ x: 0, y: 1.0, lLz: -1.0, lRz: 1.0, aLz: -2.5, aRz: 2.5, rx: 0 }, 13); k.landAt = k.t + 0.42; }
        else if (kind === 'frozen' && u > 0.5) { k.reacted = true; this.keeperMode = 'frozen'; K.set({ x: K.cur.x, y: 0, hy: side * 0.9, aLz: -0.4, aRz: 0.4, lLz: -0.15, lRz: 0.15 }, 9); }
      }
      const p = this.ballAt(Math.min(u, 1), k);
      const prev = this.ballPos.clone();
      this.ballPos.copy(p);
      this.spinBall(prev, p, 2.2);
      if (u >= 1) {
        const p0 = this.ballAt(1 - 0.02, k);
        this.ballVel.copy(p).sub(p0).multiplyScalar(1 / (0.02 * st.T));
        if (st.bar) {
          this.ballVel.set(this.ballVel.x * 0.5, -5.5, -3.2);
          this.ballPos.y = FIELD.goalH - 0.065 - FIELD.ballR - 0.01;
          this.shake = 0.16;
          o.onBar && o.onBar();
        }
        k.phase = 'net'; k.goalAt = k.t; k.slow = 0.5;
        this.shake = Math.max(this.shake, 0.1);
        this.cheer(1); this.confetti();
        o.onGoal && o.onGoal();
      }
    } else if (k.phase === 'net') {
      this.ballPhysics(dt);
      const since = k.t - k.goalAt;
      if (k.landAt && k.t > k.landAt) { k.landAt = 0; K.set({ y: 0, lLz: -0.3, lRz: 0.3, aLz: -1.0, aRz: 1.0 }, 10); }
      if (!k.celebrate && since > 0.35 && !o.fast) { k.celebrate = k.t; this.keeperSad(k); }
      if (!k.done && since > (o.hold || 2.7)) { k.done = true; o.onEnd && o.onEnd(); }
    }
    if (k.landAt && k.phase !== 'net' && k.t > k.landAt) { k.landAt = 0; K.set({ y: 0, lLz: -0.3, lRz: 0.3 }, 10); }
    if (k.diveLand && k.t > k.diveLand) { k.diveLand = 0; K.set({ y: 0.2 }, 14); }
    // slow motion just as the ball hits the net
    this.timeScale = !o.fast && k.phase === 'net' && k.t - k.goalAt < 0.2 ? 0.3 : 1;
    if (k.clapAt && k.t > k.clapAt) { k.clapAt = 0; K.set({ x: k.clapX, y: 0, rz: 0, rx: 0.05, hy: 0, hx: 0, aLx: -1.25, aRx: -1.25, aLz: -0.2, aRz: 0.2, lLz: -0.12, lRz: 0.12, lLx: 0, lRx: 0 }, 6); this.keeperMode = 'clap'; }
    // --- camera: follow the ball, then stay near the goal
    const base = k.shot;
    let wantPos = V3(...base.pos), wantLook = V3(...base.look), rate = 4;
    if (o.fast) { /* rapid fire: the camera stays put */ }
    else if (k.phase === 'build') {
      const b = this.ballPos, cross = !['shot', 'rabona'].includes(k.A.plan.finish) && k.A.next > k.A.plan.moves.length;
      const sh = this.attackShot(cross ? (b.x + S.cur.x) / 2 : b.x, Math.max(b.z, 7.5));
      wantPos.set(...sh.pos); wantLook.set(...sh.look); rate = 5; k.fov = sh.fov;
    } else if (k.phase === 'fly') {
      const u = clamp(k.flightT / st.T, 0, 1);
      wantPos.lerp(V3(base.pos[0] * 0.5 + this.ballPos.x * 0.25, base.pos[1] * 0.82, lerp(base.pos[2], 10.5, 0.75)), smooth(u));
      wantLook.lerp(V3(this.ballPos.x * 0.7, Math.max(0.9, this.ballPos.y * 0.8), this.ballPos.z * 0.5), 0.75);
      rate = 7;
    } else if (k.phase === 'net') {
      const portrait = this.aspect < 0.85, tg = k.t - k.goalAt;
      if (tg < 0.8) { // close on the net, looking across the goal so the bulge shows
        // from the front, a little inside the ball, so the keeper never hides it
        wantPos.set(clamp(this.ballPos.x * 0.55, -1.3, 1.3), 1.25, portrait ? 5.1 : 4.9);
        wantLook.set(this.ballPos.x * 0.92, clamp(this.ballPos.y, 0.55, 1.5), -0.6);
        rate = 6.5;
      } else { // then the champion runs to the camera
        wantPos.set(portrait ? 0.8 : 1.7, portrait ? (k.A ? 2.0 : 1.55) : 1.3, (portrait ? 13.3 : 12.4) + (k.A ? 1.7 : 0));
        wantLook.set(0.1, k.A && portrait ? 1.5 : 1.0, 5);
        rate = 3.6;
      }
    }
    const a = 1 - Math.exp(-rate * dt);
    k.camPos.lerp(wantPos, a); k.camLook.lerp(wantLook, a);
    this.cam.pos.copy(k.camPos);
    this.look.copy(k.camLook);
    this._m.lookAt(k.camPos, k.camLook, V3(0, 1, 0));
    this.cam.quat.setFromRotationMatrix(this._m);
    this.cam.fov = lerp(this.cam.fov, (k.phase === 'build' ? k.fov : base.fov) - (!o.fast && k.phase === 'net' && k.t - k.goalAt < 0.8 ? 6 : 0), a);
  }

  keeperDive(side, reach = 1) {
    const K = this.keeper, k = this.kickState;
    this.keeperMode = 'dive';
    K.set({ x: side * 1.75 * reach, y: 0.62, rz: -side * 1.28, rx: 0, aLz: side < 0 ? -2.9 : -2.4, aRz: side < 0 ? 2.4 : 2.9, aLx: 0, aRx: 0, lLz: -0.2, lRz: 0.2, lLx: 0.25, lRx: -0.25, hy: 0 }, 8.5);
    if (k) k.diveLand = k.t + 0.36;
  }

  keeperSad(k) {
    // every keeper is a good sport: gets back up and claps
    const K = this.keeper, kind = this.keeperMode;
    k.clapX = kind === 'dive' ? K.cur.x * 0.55 : K.cur.x;
    k.clapAt = k.t + (kind === 'dive' ? 0.65 : 0.25);
  }

  /** Leave the penalty and put everybody back in place. */
  endKick(mode = 'write') {
    this.kickState = null; this.timeScale = 1; this.mode = mode;
    this.keeperReady(false); this.strikerWait(false);
    this.trailPts.length = 0;
    hideTroop(this); this.sun.position.z = 15; this.sun.target.position.z = 6;
  }

  spinBall(a, b, boost = 1) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-5) return;
    const axis = this._s.set(dz, 0, -dx);
    if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0);
    axis.normalize();
    this._q.setFromAxisAngle(axis, (d / FIELD.ballR) * 0.5 * boost);
    this.ball.quaternion.premultiply(this._q);
  }

  ballPhysics(dt) {
    const p = this.ballPos, v = this.ballVel, R = FIELD.ballR;
    const steps = 3, h = dt / steps;
    const prev = p.clone();
    for (let i = 0; i < steps; i++) {
      v.y -= 9.8 * h;
      let touch = false;
      const push = (nx, ny, nz, pen) => { if (pen <= 0) return; touch = true; const f = 420 * pen * h; v.x += nx * f; v.y += ny * f; v.z += nz * f; };
      if (p.z < 0.1) {
        // back net: a leaning plane from (y=2, z=-0.8) down to (y=0, z=-1.5)
        const ny = -0.3304, nz = 0.9438;
        const d = (p.y - FIELD.goalH) * ny + (p.z + 0.8) * nz - R;
        push(0, ny, nz, -d);
        push(0, -1, 0, p.y + R - FIELD.goalH);                 // roof of the net
        push(-1, 0, 0, p.x + R - FIELD.goalW / 2);             // side nets
        push(1, 0, 0, -p.x + R - FIELD.goalW / 2);
      }
      if (touch) { const c = Math.exp(-22 * h); v.multiplyScalar(c); this.netHit = true; }
      p.addScaledVector(v, h);
      if (this.netHit && p.z > -0.32) { p.z = -0.32; if (v.z > 0) v.z = -v.z * 0.2; }
      if (p.y < R) { p.y = R; if (v.y < 0) v.y = -v.y * 0.42; v.x *= 0.86; v.z *= 0.86; if (Math.abs(v.y) < 0.5) v.y = 0; }
      if (p.z > -R && p.z < 0.3 && v.z > 0 && p.y < FIELD.goalH) { /* rolling back out is fine */ }
    }
    if (p.y <= R + 0.001) { const c = Math.exp(-1.6 * dt); v.x *= c; v.z *= c; }
    this.spinBall(prev, p);
  }

  // ------------------------------------------------------------------ frame
  update(dtReal) {
    const dt = Math.min(dtReal, 0.05) * this.timeScale;
    this.time += dt;
    const t = this.time;
    if (this.mode === 'kick' && this.kickState) this.updateKick(dt);
    else {
      if (this.keeperMode === 'ready') this.keeper.set({ x: Math.sin(t * 1.6) * 0.5, y: Math.abs(Math.sin(t * 3.2)) * 0.03 }, 6);
      if (this.mode === 'orbit') {
        this.orbitA += dt * 0.07;
        if (!this.tween) { const rig = this.shotToRig(this.orbitShot()); this.cam.pos.lerp(rig.pos, 1 - Math.exp(-2 * dt)); this.cam.quat.slerp(rig.quat, 1 - Math.exp(-2 * dt)); this.cam.fov = lerp(this.cam.fov, rig.fov, 1 - Math.exp(-2 * dt)); }
      }
    }
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + dtReal / tw.dur);
      const e = tw.ease(tw.t);
      this.cam.pos.lerpVectors(tw.from.pos, tw.to.pos, e);
      if (tw.lift) this.cam.pos.y += Math.sin(Math.PI * e) * tw.lift;
      this.cam.quat.slerpQuaternions(tw.from.quat, tw.to.quat, e);
      this.cam.fov = lerp(tw.from.fov, tw.to.fov, e);
      this.look.copy(tw.to.look);
      if (tw.t >= 1) { this.tween = null; tw.done && tw.done(); }
    }
    if (this.hop) {
      const hp = this.hop; hp.t = Math.min(1, hp.t + dt / hp.dur);
      const e = hp.t, prev = this.ballPos.clone();
      this.ballPos.lerpVectors(hp.from, hp.to, e); this.ballPos.y = FIELD.ballR + Math.sin(Math.PI * e) * hp.height;
      this.spinBall(prev, this.ballPos, 1.5);
      if (hp.t >= 1) { this.hop = null; hp.done && hp.done(); }
    }
    this.ball.position.copy(this.ballPos);
    // net
    const inPlay = !!this.netBall || (this.mode === 'kick' && this.kickState && this.kickState.phase === 'net'); // netBall: a goal scored outside a penalty
    if (inPlay || this.net.energy > 0.02 || this.netWarm > 0) { this.net.step(Math.min(dt, 0.02), inPlay ? this.ballPos : null, FIELD.ballR); this.netWarm = inPlay ? 1.5 : Math.max(0, (this.netWarm || 0) - dt); }
    // trail behind a flying ball
    const flying = this.mode === 'kick' && this.kickState && this.kickState.phase === 'fly';
    if (flying) { this.trailPts.unshift(this.ballPos.clone()); if (this.trailPts.length > 9) this.trailPts.pop(); } else if (this.trailPts.length) this.trailPts.pop();
    for (let i = 0; i < 9; i++) {
      const tp = this.trailPts[i];
      if (tp && i > 0) { const sc = FIELD.ballR * (1 - i / 10) * 0.95; this._m.makeScale(sc, sc, sc).setPosition(tp); } else this._m.makeScale(0, 0, 0);
      this.trail.setMatrixAt(i, this._m);
    }
    this.trail.instanceMatrix.needsUpdate = true;
    // characters
    this.keeper.update(dt);
    // never let the camera look through the striker's head
    { const sp = this.striker.root.position; this.striker.root.visible = Math.hypot(this.cam.pos.x - sp.x, this.cam.pos.z - sp.z) > (this.kickState && this.kickState.A ? 3.1 : 2.2) || this.cam.pos.y > 4; }
    if (this.keeperMode === 'clap') { const c = Math.sin(t * 16) * 0.22; this.keeper.armL.rotation.z = 0.35 + c; this.keeper.armR.rotation.z = -0.35 - c; }
    if (this.keeper.tail) this.keeper.tail.rotation.z = Math.sin(t * 4) * 0.35;
    this.striker.update(dt);
    if (this.troop && this.kickState && this.kickState.A) for (const c of [...this.troop.mates, ...this.troop.foes]) if (c.root.visible) {
      c.update(dt); const p = c.root.position;
      c.body.visible = Math.hypot(this.cam.pos.x - p.x, this.cam.pos.z - p.z) > 3.1 && !(p.z > this.cam.pos.z - 1); // nobody walks in front of the lens
    }
    // crowd, confetti, flags, clouds
    // nobody in the stands is in view while writing: skip them entirely, the phone stays cool
    const crowdOn = !(this.mode === 'write' && !this.tween);
    this.crowdB.visible = this.crowdH.visible = crowdOn;
    if (crowdOn) this.poseCrowd(t);
    this.excite *= Math.exp(-dt * 0.55);
    if (this.conf.live > 0) {
      this.conf.live -= dt;
      const c = this.conf;
      for (let i = 0; i < c.n; i++) {
        const p = c.p[i];
        if (p.life <= 0) { this._m.makeScale(0, 0, 0); c.mesh.setMatrixAt(i, this._m); continue; }
        p.life -= dt;
        p.vy -= 5.2 * dt; const dr = Math.exp(-1.5 * dt); p.vx *= dr; p.vz *= dr; if (p.vy < -1.6) p.vy = -1.6;
        p.x += p.vx * dt + Math.sin(t * 3 + p.a) * 0.01; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.03) { p.y = 0.03; p.vx = p.vz = 0; } else { p.a += p.sa * dt; p.b += p.sb * dt; }
        const sc = Math.min(1, p.life * 2);
        this._e.set(p.a, p.b, p.a * 0.7); this._q.setFromEuler(this._e);
        this._m.compose(this._v.set(p.x, p.y, p.z), this._q, this._s.set(sc, sc, sc));
        c.mesh.setMatrixAt(i, this._m);
      }
      c.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const f of this.flags) {
      const pos = f.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + 0.375; pos.setZ(i, Math.sin(x * 7 - t * 6) * 0.07 * x * 2); }
      pos.needsUpdate = true;
    }
    for (const c of this.clouds) { c.position.x += dt * 0.6; if (c.position.x > 230) c.position.x = -230; }
    this.board.tex.offset.x = (t * 0.03) % 1;
    if (this.chalk.fadeTo !== undefined) {
      const m = this.chalk.mesh.material; m.opacity = lerp(m.opacity, this.chalk.fadeTo, 1 - Math.exp(-6 * dt));
      if (Math.abs(m.opacity - this.chalk.fadeTo) < 0.01) { m.opacity = this.chalk.fadeTo; if (this.chalk.fadeTo === 0) this.chalk.mesh.visible = false; this.chalk.fadeTo = undefined; }
    }
    this.shake *= Math.exp(-dtReal * 9);
    this.applyCam();
  }

  render() { this.r.render(this.scene, this.camera); }
}

export { KEEPERS };
