// attack.js — the build-up play. Every letter earns one move (pass, stepover, one-two…);
// the moves are chained up the pitch and the last one is always the goal.
import { Chibi, clamp, lerp, smooth } from './build3d.js';

const R = 0.22, STEP = 4.6, TAU = Math.PI * 2;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const CHANGE = ['pass', 'long', 'heel', 'rabona'];                                                  // the ball goes to a team-mate
const KEEP = ['crochet', 'roulette', 'pont', 'sombrero', 'onetwo', 'sprint'];     // the same player goes on
const FINISH = ['volley', 'header', 'bicycle'];                                   // on a cross from a team-mate
const SOLO = ['shot', 'rabona']; // finishes without a cross
const TIME = { rabona: 1.45, pass: 0.95, long: 1.45, heel: 1.55, crochet: 1.1, roulette: 1.2, pont: 1.05, sombrero: 1.2, onetwo: 1.35, sprint: 0.9 };

const SIDE = 0.42, AHEAD = 0.1; // where the ball lies for a rabona: left of the player

let recent = [];
function fresh(list, used) {
  const a = list.filter((k) => !used.includes(k) && !recent.includes(k)), b = list.filter((k) => !used.includes(k));
  return pick(a.length ? a : b.length ? b : list);
}

/** Choose the moves for n earned steps. Returns { moves: [kinds…], finish }: moves.length = n - 1. */
export function planAttack(n) {
  const d = Math.random(), finish = d < 0.42 || (d < 0.56 && recent.includes('rabona')) ? 'shot' : d < 0.56 ? 'rabona' : fresh(FINISH, []);
  const assist = !SOLO.includes(finish), m = Math.max(1, n - 1), moves = [];
  let me = assist ? m === 1 || Math.random() < 0.6 : Math.random() < 0.6; // does the child's player have the ball?
  const first = me;
  for (let i = 0; i < m; i++) {
    const last = i === m - 1;
    const must = last && (assist ? me : !me), stay = last && !must;
    const change = must || (!stay && Math.random() < 0.4);
    const k = change ? fresh(CHANGE.filter((c) => !(moves.includes(c) && c !== 'pass') && c !== finish && !(c === 'heel' && last && assist) && !(c !== 'pass' && ['long', 'heel'].includes(moves[i - 1]))), moves) : fresh(KEEP, moves); // one switch of play per attack
    moves.push(k);
    if (change) me = !me;
  }
  recent = [...moves, finish].slice(-5);
  return { moves, finish, first };
}

function troop(st) {
  if (st.troop) return st.troop;
  const look = { shorts: '#ffffff', boots: '#22232a' };
  const mates = [{ hair: '#1b1b1f', skin: '#8d5524' }, { hair: '#d9a441', skin: '#ffdbac' }].map((o) => new Chibi({ ...look, ...o, shirt: '#e63946', socks: '#e63946' }));
  const foes = [0, 1, 2, 3].map((i) => new Chibi({ shirt: '#3a3f55', shorts: '#1b1f33', socks: '#3a3f55', boots: '#111111', hair: ['#4a2c17', '#1b1b1f', '#a8501f', '#7b5a3a'][i], skin: ['#f2c39b', '#c68642', '#ffdbac', '#a8693d'][i] }));
  for (const c of [...mates, ...foes]) { c.root.visible = false; st.scene.add(c.root); }
  return (st.troop = { mates, foes });
}
export function hideTroop(st) { if (st.troop) for (const c of [...st.troop.mates, ...st.troop.foes]) c.root.visible = false; }

/** Turn a plan into a timeline: where everybody is, and where the ball is, at every moment. */
export function buildAttack(st, plan) {
  const { mates, foes } = troop(st), n = plan.moves.length, assist = !SOLO.includes(plan.finish);
  const m0 = mates[0], m1 = mates[1], me = st.striker;
  const shirt = st.strikerColor || '#e63946', kit = st.keeperDef.kit;
  mates.forEach((c, i) => { c.shirtMat.color.set(shirt); c.setBack([8, 11][i], ''); });
  foes.forEach((c) => c.shirtMat.color.set(kit === shirt ? '#111827' : kit));
  const side = Math.random() < 0.5 ? -1 : 1;
  const lanes = assist || Math.random() < 0.5 ? { me: 0, m0: -4.6 * side, m1: 4.6 * side } : { me: 3.4 * side, m0: 0, m1: -4 * side };
  const all = { me: { c: me, lane: lanes.me, k: [], acts: [] }, m0: { c: m0, lane: lanes.m0, k: [], acts: [] }, m1: { c: m1, lane: lanes.m1, k: [], acts: [] } };
  const A = { all, foes: [], ball: [], own: [], marks: [], n, plan, z0: 10 + STEP * n };
  const key = (a, t, x, z) => a.k.push({ t, x, z });
  const act = (a, t, d, kind, s = 1) => a.acts.push({ t, d, kind, s });
  // a "transversale" goes from one wing to the other: which wing must the passer be on?
  const wingFor = (id) => {
    if (id !== 'me') return all.me.lane ? -Math.sign(all.me.lane) : Math.sign(all[id].lane) || side;
    return -Math.sign(Math.abs(all.m0.lane) > Math.abs(all.m1.lane) || (all.m0.lane && Math.random() < 0.5) ? all.m0.lane : all.m1.lane) || side;
  };
  let who = plan.first ? 'me' : 'm0', p = { x: plan.moves[0] === 'long' ? wingFor(who) * 4.7 : all[who].lane, z: A.z0 }, T = 0.25;
  for (const id of ['me', 'm0', 'm1']) key(all[id], 0, id === who ? p.x : all[id].lane, id === who ? p.z + 0.4 : p.z - 0.5 - Math.random() * 1.5);
  A.own.push({ t: 0, who });
  A.start = { x: p.x, z: p.z - 0.2 };
  let nf = 0;
  plan.moves.forEach((kind, i) => {
    const D = TIME[kind], t0 = T, t1 = T + D, z1 = p.z - STEP, c = all[who];
    const change = CHANGE.includes(kind);
    A.marks.push({ t: t0, kind, i });
    key(c, t0, p.x, p.z);
    let q, to = who;
    if (kind === 'heel') { // stop in front of the defender, back-heel to the mate sprinting from behind
      to = who !== 'me' ? 'me' : Math.abs(all.m0.k[all.m0.k.length - 1].x - p.x) < Math.abs(all.m1.k[all.m1.k.length - 1].x - p.x) ? 'm0' : 'm1';
      const r = all[to], from = r.k[r.k.length - 1].x, s = Math.sign(from - p.x) || side, hz = p.z - 1.7, tk = t0 + 0.5, tr = t0 + 0.8;
      q = { x: assist && to !== 'me' ? s * 3.8 : clamp(p.x + s * 1.7, -5, 5), z: z1 };
      if (plan.moves[i + 1] === 'long') q.x = wingFor(to) * 4.7;
      key(c, t0 + 0.4, p.x, hz); key(c, t1 - 0.2, p.x, hz - 0.15); key(c, t1, p.x - 0.4 * s, hz - 0.6); act(c, t0 + 0.32, 0.55, 'heel', s);
      if (i === 0) r.k[0].z = p.z + 1.4;
      key(r, tr, p.x + 0.85 * s, hz + 1.75); key(r, tr + 0.3, p.x + 1.25 * s, hz - 0.3); key(r, t1, q.x, q.z);
      A.ball.push({ a: tk, b: tr, from: who, to, arc: 0.05 }); A.own.push({ t: tr, who: to });
      const f = { k: [], acts: [], c: foes[nf % 4] }; nf++; A.foes.push(f); // the defender goes for the wrong player
      key(f, 0, p.x, hz - 3.2); key(f, t0, p.x, hz - 2); key(f, tk, p.x - 0.1 * s, hz - 1.15); key(f, tr + 0.3, p.x - 0.6 * s, hz - 0.95); act(f, tk - 0.1, 1.2, 'reach');
    } else if (change) {
      const last = i === n - 1;
      to = who === 'me' ? pick(['m0', 'm1']) : last && !assist ? 'me' : last && assist ? who : 'me';
      const long = kind === 'long';
      if (long && who === 'me') to = Math.abs(all.m0.lane + p.x) < Math.abs(all.m1.lane + p.x) ? 'm0' : 'm1'; // the mate on the far wing
      q = { x: long ? -Math.sign(p.x) * 4.9 : all[to].lane * 0.95, z: z1 };
      if (plan.moves[i + 1] === 'long') q.x = wingFor(to) * 4.7;
      if (long) { all[to].lane = q.x; c.lane = p.x; }
      const rab = kind === 'rabona', a = t0 + (rab ? 0.46 : 0.12), b = t1 - 0.22, r = all[to];
      key(r, t1, q.x, q.z);
      if (rab) { key(c, a - 0.06, p.x, p.z - 1.1); key(c, a + 0.12, p.x, p.z - 1.25); act(c, a - 0.3, 0.66, 'rabona'); } else act(c, t0, 0.35, 'kick');
      key(c, t1, lerp(p.x, c.lane, 0.6), p.z - 3);
      A.ball.push({ a, b, from: who, to, arc: long ? 3 : rab ? 1.1 : 0.12 });
      A.own.push({ t: b, who: to });
      const f = { k: [], acts: [], c: foes[nf % 4] }; nf++; A.foes.push(f); // beaten by the pass
      const mx = lerp(p.x, q.x, 0.5), mz = lerp(p.z, q.z, 0.5);
      key(f, 0, mx, mz - 2); key(f, t0, mx, mz - 0.6); key(f, t0 + D * 0.5, mx + 0.9 * Math.sign(mx - q.x || 1), mz + 0.3); act(f, t0 + D * 0.4, 0.8, 'reach', 1);
    } else {
      q = { x: clamp(p.x + (Math.random() - 0.5) * 1.6, -5, 5), z: z1 };
      if (Math.abs(all[who].lane) > 4) q.x = clamp(q.x, -5.2, 5.2);
      if (plan.moves[i + 1] === 'long') q.x = wingFor(who) * 4.7;
      const s = p.x > 1 ? -1 : p.x < -1 ? 1 : Math.random() < 0.5 ? -1 : 1, mx = lerp(p.x, q.x, 0.5), mz = lerp(p.z, q.z, 0.5), tm = t0 + D * 0.5;
      const f = { k: [], acts: [], c: foes[nf % 4] }; nf++; A.foes.push(f);
      if (kind === 'sprint') {
        key(c, t1, q.x, q.z);
        key(f, 0, p.x + 1.2 * s, p.z - 3); key(f, t0, p.x + 1.1 * s, p.z - 0.2); key(f, t1, q.x + 1.1 * s, q.z + 2.3); key(f, t1 + 0.6, q.x + s, q.z + 1.6); act(f, 0, 99, 'chase');
      } else {
        key(f, 0, mx, mz - 2.4); key(f, t0, mx, mz - 1); key(f, tm - 0.08, mx, mz);
        const w = kind === 'crochet' ? 1.15 : kind === 'onetwo' ? 1.0 : 0.95;
        if (kind === 'crochet') key(c, t0 + D * 0.28, mx - 0.35 * s, mz + 1.5); // the feint
        key(c, tm, mx + w * s, mz + 0.1); key(c, t1, q.x, q.z);
        if (kind === 'crochet') { key(f, tm + 0.15, mx - 0.9 * s, mz + 0.2); act(f, tm - 0.12, 9, 'fall', -s); }
        if (kind === 'roulette') { act(c, tm - 0.34, 0.68, 'spin', s); act(f, tm - 0.1, 9, 'dizzy', s); }
        if (kind === 'pont') { act(f, tm - 0.45, 1.6, 'legs'); A.ball.push({ a: t0 + D * 0.3, b: t0 + D * 0.8, from: who, to: who, via: { x: mx, z: mz }, arc: 0 }); act(c, t0 + D * 0.2, 0.3, 'kick'); }
        if (kind === 'sombrero') { act(f, tm - 0.3, 1.4, 'lookup'); A.ball.push({ a: t0 + D * 0.2, b: t0 + D * 0.85, from: who, to: who, via: { x: mx, z: mz }, arc: 2.5 }); act(c, t0 + D * 0.1, 0.32, 'kick'); }
        if (kind === 'onetwo') {
          const h = who === 'me' ? (Math.abs(all.m0.lane - p.x) < Math.abs(all.m1.lane - p.x) ? 'm0' : 'm1') : 'me';
          key(all[h], tm, all[h].lane, mz - 0.4); act(all[h], tm - 0.05, 0.35, 'kick'); act(c, t0, 0.32, 'kick'); act(f, tm - 0.2, 1.4, 'reach');
          A.ball.push({ a: t0 + 0.1, b: tm, from: who, to: h, arc: 0.1 }, { a: tm, b: t1 - 0.12, from: h, to: who, arc: 0.1 });
          A.used = h;
        }
      }
    }
    for (const id of ['me', 'm0', 'm1']) { const a = all[id]; if (a.k[a.k.length - 1].t < t1 - 0.01) {
      if (plan.moves[i + 1] === 'heel') key(a, t1, lerp(q.x, a.lane, 0.45), z1 + 1.6); // already close behind
      else key(a, t1, a.lane, z1 + 0.6 + Math.random() * 1.2);
    } }
    who = to; p = q; T = t1;
  });
  // the finish
  A.marks.push({ t: T, kind: plan.finish, i: n });
  if (assist) {
    const c = all[who], x = -Math.sign(p.x || 1) * 0.35, h = { volley: 0.62, header: 1.2, bicycle: 1.25 }[plan.finish];
    key(c, T + 0.3, p.x * 1.05, p.z - 0.6); act(c, T + 0.22, 0.4, 'kick'); key(c, T + 1.2, p.x, p.z - 1.4);
    A.shotAt = T + 1.12; A.from = { x, y: h, z: 8.3 };
    A.ball.push({ a: T + 0.32, b: A.shotAt, from: who, point: A.from, arc: plan.finish === 'volley' ? 1.5 : 1.9 });
    key(all.me, A.shotAt, x - (plan.finish === 'volley' ? 0.25 : 0), 8.3 + (plan.finish === 'bicycle' ? -0.15 : 0.4));
    if (plan.finish === 'bicycle') act(all.me, A.shotAt - 0.34, 2, 'bicycle');
    if (plan.finish === 'header') act(all.me, A.shotAt - 0.3, 2, 'header');
    if (plan.finish === 'volley') act(all.me, A.shotAt - 0.2, 2, 'volley');
  } else {
    const fx = p.x * 0.72;
    if (plan.finish === 'rabona') { // slow down, plant the left foot, and strike from behind it
      A.shotAt = T + 0.66; A.from = { x: fx - SIDE, y: R, z: p.z - 1.65 - AHEAD };
      key(all.me, A.shotAt - 0.14, fx, p.z - 1.55); key(all.me, A.shotAt + 0.1, fx, p.z - 1.65);
      act(all.me, A.shotAt - 0.3, 2, 'rabona');
    } else {
      A.shotAt = T + 0.42; A.from = { x: fx, y: R, z: p.z - 1.7 };
      key(all.me, A.shotAt, fx - 0.25, p.z - 1.25);
      act(all.me, A.shotAt - 0.16, 2, 'shot');
    }
  }
  for (const id of ['m0', 'm1']) key(all[id], A.shotAt + 0.01, all[id].k[all[id].k.length - 1].x * 0.9, 9.5);
  for (const c of [...mates, ...A.foes.map((f) => f.c)]) c.root.visible = true;
  for (const a of [...Object.values(all), ...A.foes]) { a.k.sort((x, y) => x.t - y.t); const s = at(a, 0); a.h = a.k && A.foes.includes(a) ? 0 : Math.PI; a.c.snap({ x: s.x, z: s.z, y: 0, ry: a.h, rx: 0, rz: 0, lLz: 0, lRz: 0, hx: 0, hy: 0 }); a.ph = Math.random() * 6; }
  return A;
}

function at(a, t) {
  const k = a.k; if (t <= k[0].t) return { x: k[0].x, z: k[0].z };
  for (let i = 1; i < k.length; i++) if (t < k[i].t) {
    const u = (t - k[i - 1].t) / Math.max(0.01, k[i].t - k[i - 1].t);
    return { x: lerp(k[i - 1].x, k[i].x, u), z: lerp(k[i - 1].z, k[i].z, u) };
  }
  return { x: k[k.length - 1].x, z: k[k.length - 1].z };
}
const soft = (a, t) => { const p = at(a, t - 0.08), q = at(a, t), r = at(a, t + 0.08); return { x: (p.x + q.x * 2 + r.x) / 4, z: (p.z + q.z * 2 + r.z) / 4 }; };

function move(a, t, dt, foe) {
  const c = a.c, p = soft(a, t), q = soft(a, t + 0.06), vx = (q.x - p.x) / 0.06, vz = (q.z - p.z) / 0.06, v = Math.hypot(vx, vz);
  const on = a.acts.filter((x) => t >= x.t && t < x.t + x.d).pop();
  const chase = on && on.kind === 'chase';
  const want = foe && !chase ? 0 : v > 0.4 ? Math.atan2(vx, vz) : Math.PI;
  let d = ((want - a.h + Math.PI) % TAU + TAU) % TAU - Math.PI;
  a.h += d * (1 - Math.exp(-11 * dt));
  a.ph += v * dt * 2.5;
  const g = clamp(v / 4, 0, 1), sw = Math.sin(a.ph) * 0.95 * g;
  const pose = { ry: a.h, y: Math.abs(Math.sin(a.ph)) * 0.08 * g, rx: (foe && !chase ? 0.1 : 0.16) * g, rz: 0, lLx: sw, lRx: -sw, lLz: 0, lRz: 0, aLx: -sw * 0.85, aRx: sw * 0.85, aLz: foe ? -0.8 : -0.28, aRz: foe ? 0.8 : 0.28, hx: 0, hy: 0 };
  let rate = 24;
  if (on) {
    const u = clamp((t - on.t) / on.d, 0, 1), e = t - on.t;
    switch (on.kind) {
      case 'kick': pose.lRx = u < 0.35 ? 0.9 : -1.25; pose.rx = -0.08; pose.aLz = -1.1; pose.aRz = 0.8; break;
      // the right leg (legL: the characters are seen from behind) sweeps back, then round the standing leg to a ball on the left
      case 'rabona': pose.ry = Math.PI; pose.lLx = e < 0.2 ? 1.15 : 0.42; pose.lLz = e < 0.2 ? -0.1 : 1.1; pose.lRx = -0.12; pose.rx = 0.06; pose.rz = e < 0.2 ? -0.1 : 0.3; pose.aLz = -1.7; pose.aRz = 1.5; pose.aLx = 0; pose.aRx = -0.5; rate = 28; break;
      case 'heel': pose.ry = Math.PI; pose.lRx = e < 0.16 ? -0.55 : 1.5; pose.lLx = 0; pose.rx = e < 0.16 ? 0 : 0.28; pose.hy = on.s * -0.7; pose.aLz = -1.3; pose.aRz = 1.3; rate = 32; break;
      case 'spin': pose.ry = a.h + on.s * TAU * smooth(u); pose.aLz = -1.2; pose.aRz = 1.2; rate = 60; break;
      case 'fall': pose.rz = on.s * 1.35 * smooth(e / 0.3); pose.y = 0.12; pose.lLx = pose.lRx = 0; pose.aLz = -1.9; pose.aRz = 1.9; break;
      case 'dizzy': pose.ry = on.s * Math.min(e * 5, TAU * 1.5); pose.hy = Math.sin(e * 9) * 0.5; pose.lLx = pose.lRx = 0; break;
      case 'legs': pose.lLz = -0.62; pose.lRz = 0.62; pose.y = -0.05; pose.hx = 0.75; pose.lLx = pose.lRx = 0; break;
      case 'lookup': pose.hx = -0.65; pose.aLz = -2.4; pose.aRz = 2.4; pose.y = Math.max(0, Math.sin(u * Math.PI * 1.3)) * 0.35; break;
      case 'reach': pose.lRx = -0.9; pose.lRz = 0.4; pose.rx = -0.12; pose.aLz = -1.3; pose.aRz = 1.3; break;
      case 'shot': pose.lRx = e < 0.12 ? 1.2 : -1.45; pose.rx = e < 0.12 ? 0 : -0.2; pose.aLz = -1.5; pose.aRz = 1.1; break;
      case 'volley': pose.y = 0.22; pose.rz = 0.35; pose.lRz = 0.9; pose.lRx = e < 0.14 ? 0.7 : -1.4; pose.lLx = 0; pose.aLz = -1.8; pose.aRz = 0.9; break;
      case 'header': pose.y = 0.55 * Math.sin(Math.min(1, e / 0.6) * Math.PI); pose.rx = e < 0.26 ? -0.35 : 0.5; pose.hx = e < 0.26 ? -0.3 : 0.4; pose.lLx = pose.lRx = 0.5; pose.aLz = -1.4; pose.aRz = 1.4; break;
      // back to goal, flat in the air, the leg comes over the head
      case 'bicycle': pose.ry = 0; rate = 30; pose.y = 0.72 * Math.sin(clamp(e / 0.68, 0, 1) * Math.PI); pose.rx = -1.5 * smooth(e / 0.3); pose.lRx = e < 0.26 ? 0.2 : -2.0; pose.lLx = e < 0.22 ? -1.3 : 0.3; pose.aLz = -1.6; pose.aRz = 1.6; a.h = 0; break;
    }
  }
  c.set(pose, rate);
  c.pose.x = c.cur.x = p.x; c.pose.z = c.cur.z = p.z;
  if (on && on.kind === 'spin') c.pose.ry = c.cur.ry = pose.ry;
  if (on && on.kind === 'bicycle' && e0(on, t) < 0.05) c.cur.ry = 0;
  a.vx = vx; a.vz = vz; a.v = v;
}
const e0 = (on, t) => t - on.t;

/** The ball at somebody's feet: just ahead, with small touches. */
function feet(a, t) {
  const p = soft(a, t), q = soft(a, t + 0.06), vx = q.x - p.x, vz = q.z - p.z, v = Math.hypot(vx, vz);
  const dx = v > 0.01 ? vx / v : 0, dz = v > 0.01 ? vz / v : -1, d = 0.46 + 0.12 * Math.sin(t * 11);
  const f = { x: p.x + dx * d + 0.06, y: R, z: p.z + dz * d };
  const rb = a.acts.find((x) => x.kind === 'rabona' && t >= x.t - 0.12 && t < x.t + x.d);
  if (rb) { const u = smooth((t - rb.t + 0.12) / 0.3); f.x = lerp(f.x, p.x - SIDE, u); f.z = lerp(f.z, p.z - AHEAD, u); } // the ball waits beside the left foot
  return f;
}
function ballAt(A, t) {
  const b = A.ball.find((x) => t >= x.a && t < x.b);
  if (!b) { let w = A.own[0].who; for (const o of A.own) if (t >= o.t) w = o.who; return feet(A.all[w], t); }
  const u = (t - b.a) / (b.b - b.a), p = feet(A.all[b.from], b.a), q = b.point || feet(A.all[b.to], b.b);
  const lift = b.arc * 4 * u * (1 - u);
  if (b.via) { // through the defender's legs, or over the head
    const v = b.via, w = 1 - u, cx = 2 * v.x - (p.x + q.x) / 2, cz = 2 * v.z - (p.z + q.z) / 2;
    return { x: w * w * p.x + 2 * w * u * cx + u * u * q.x, y: R + lift, z: w * w * p.z + 2 * w * u * cz + u * u * q.z };
  }
  return { x: lerp(p.x, q.x, u), y: lerp(p.y, q.y ?? R, u) + lift, z: lerp(p.z, q.z, u) };
}

/** One frame of the build-up. Returns true when the shot leaves. */
export function stepAttack(st, A, t, dt, onMove) {
  for (const a of Object.values(A.all)) move(a, t, dt, false);
  for (const f of A.foes) move(f, t, dt, true);
  while (A.next === undefined || (A.marks[A.next] && t >= A.marks[A.next].t)) { if (A.next === undefined) { A.next = 0; continue; } const m = A.marks[A.next++]; onMove && onMove(m.kind, m.i); }
  const b = ballAt(A, Math.min(t, A.shotAt - 0.001)), prev = st.ballPos.clone();
  st.ballPos.set(b.x, b.y, b.z); st.spinBall(prev, st.ballPos, 1.6);
  return t >= A.shotAt;
}

/** After the shot: team-mates run to the scorer and jump, defenders stay where they are. */
export function afterShot(st, A, k, dt) {
  const [a, b] = [A.all.m0, A.all.m1];
  A.tj = (A.tj || 0) + dt;
  for (const [m, s] of [[a, Math.sign(a.c.cur.x - b.c.cur.x) || 1], [b, -(Math.sign(a.c.cur.x - b.c.cur.x) || 1)]]) {
    if (!k.celebrate) { m.c.set({ rx: 0, lLx: 0, lRx: 0, y: 0, aLz: -0.4, aRz: 0.4, aLx: 0, aRx: 0 }, 8); continue; }
    const ct = k.t - k.celebrate, tx = 0.15 + s * 1.05, tz = 8.3, c = m.c, dx = tx - c.cur.x, dz = tz - c.cur.z, d = Math.hypot(dx, dz);
    const run = d > 0.25, sw = Math.sin(ct * 16);
    if (run) { const v = Math.min(d, 7.5 * dt); c.pose.x = c.cur.x += (dx / d) * v; c.pose.z = c.cur.z += (dz / d) * v; }
    c.set({ ry: run ? Math.atan2(dx, dz) : -s * 0.4, rx: 0, y: Math.abs(run ? sw * 0.08 : Math.sin(ct * 7 + s) * 0.34), aLz: -2.6, aRz: 2.6, aLx: 0, aRx: 0, lLx: run ? sw * 0.9 : 0, lRx: run ? -sw * 0.9 : 0 }, 14);
  }
  if (k.celebrate && k.t - k.goalAt > 0.75) for (const f of A.foes) f.c.root.visible = false;
}
