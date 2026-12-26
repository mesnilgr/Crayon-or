// store.js — the save: players, progress, settings.
// Kept in the browser at once (localStorage) and, when the page runs as a Claude artifact,
// also in the viewer's private cloud document so progress follows the family from device to device.
const KEY = 'crayon-dor.save.v1';
const SHARED_KEY = 'mesnil.progres'; // progress shared by the family's other games on their own site

export const SHIRTS = ['#e63946', '#1d4ed8', '#16a34a', '#f59e0b', '#9333ea', '#0891b2', '#ec4899', '#111827'];
export const HAIRS = ['#4a2c17', '#1b1b1f', '#d9a441', '#a8501f', '#7b5a3a'];
export const SKINS = ['#f2c39b', '#e0a878', '#c68642', '#8d5524', '#ffdbac'];

export function newPlayer(i = 0) {
  return {
    id: 'p' + Date.now().toString(36) + i, name: '', num: [10, 7, 9, 11][i % 4], shirt: SHIRTS[i % SHIRTS.length], hair: HAIRS[i % HAIRS.length], skin: SKINS[i % SKINS.length],
    hand: 'R', pace: 1, reps: 3, paper: 3,
    pos: { w: 0, d: 0 },   // next match of the season
    done: {},              // 'w-d' -> { goals, t }
    g: {},                 // glyph -> { l: level 0..4, n: times written, m: days written from memory, last: day number, sp: best speed }
    words: {},             // text -> times written
    stats: { goals: 0, secs: 0, days: [], rafale: 0, letters: 0 },
  };
}
const fresh = () => ({ v: 1, lang: (typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('en')) ? 'en' : 'fr', sound: true, voice: true, cur: 0, players: [newPlayer(0)], t: 0 });

export class Store {
  constructor() {
    this.s = fresh();
    this.col = null; this.cloudReady = false; this.saving = false; this.dirty = false; this.timer = 0; this.pushed = {}; this.pushedMeta = '';
    this.load();
  }
  get pl() { return this.s.players[this.s.cur] || this.s.players[0]; }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.adopt(JSON.parse(raw));
    } catch (e) { /* storage unavailable: play without saving */ }
  }
  adopt(data) {
    if (!data || data.v !== 1 || !Array.isArray(data.players) || !data.players.length) return false;
    const base = fresh();
    this.s = { ...base, ...data };
    this.s.players = data.players.map((p, i) => ({ ...newPlayer(i), ...p, stats: { ...newPlayer(i).stats, ...(p.stats || {}) } }));
    if (this.s.cur >= this.s.players.length) this.s.cur = 0;
    return true;
  }

  /** cloud = false keeps the copy in this browser only (used after every single letter). */
  save(cloud = true) {
    const now = Date.now();
    this.s.t = now; if (this.pl) this.pl.t = now;
    try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch (e) { /* ignore */ }
    this.dirty = true;
    if (cloud && !this.timer) this.timer = setTimeout(() => { this.timer = 0; this.push(); }, 2500);
  }

  /**
   * Connect the viewer's private cloud folder, when the page is a Claude artifact. Never blocks the game.
   * One document per player (so two children on two devices never overwrite each other) plus one for settings.
   */
  async connect() {
    try {
      if (!window.claude || !window.claude.use) return;
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db || !user) return;
      const id = await user.id();
      if (!id) return;
      this.col = db.collection('data/users/' + id);
      const read = () => Promise.race([this.col.get(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 10000))]);
      let snap = await read();
      if (snap.metadata && snap.metadata.fromCache && snap.empty) { await new Promise((r) => setTimeout(r, 3000)); snap = await read(); }
      if (snap.metadata && snap.metadata.fromCache && snap.empty) return; // still unknown: never overwrite what may be stored
      const remote = {}; let meta = null;
      for (const d of snap.docs) {
        const body = d.data(); if (!body || !body.json) continue;
        try { const v = JSON.parse(body.json); if (d.id === 'meta') meta = v; else if (d.id.startsWith('pl_') && v && v.id) remote[v.id] = v; } catch (e) { /* skip a damaged document */ }
      }
      let changed = false;
      const curId = this.pl.id;
      if (Object.keys(remote).length) {
        // a fresh device starts with an empty "Player 1": drop it when real players exist in the cloud
        this.s.players = this.s.players.filter((p) => remote[p.id] || p.name || (p.stats && p.stats.letters > 0));
        for (const rid of Object.keys(remote)) {
          const i = this.s.players.findIndex((p) => p.id === rid);
          const merged = { ...newPlayer(0), ...remote[rid], stats: { ...newPlayer(0).stats, ...(remote[rid].stats || {}) } };
          if (i < 0) { this.s.players.push(merged); changed = true; }
          else if ((remote[rid].t || 0) > (this.s.players[i].t || 0)) { this.s.players[i] = merged; changed = true; }
        }
        if (!this.s.players.length) this.s.players = [newPlayer(0)];
        if (meta && Array.isArray(meta.order)) this.s.players.sort((a, b) => { const x = meta.order.indexOf(a.id), y = meta.order.indexOf(b.id); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); });
        const ci = this.s.players.findIndex((p) => p.id === curId);
        this.s.cur = ci >= 0 ? ci : 0;
      }
      if (meta && (meta.t || 0) > (this.metaT || 0) && !this.touchedSettings) { for (const k of ['lang', 'sound', 'voice']) if (k in meta) this.s[k] = meta[k]; changed = true; }
      this.pushed = {}; for (const rid of Object.keys(remote)) this.pushed[rid] = remote[rid].t || 0;
      this.cloudReady = true;
      if (changed) { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch (e) { /* ignore */ } this.onRemote && this.onRemote(); }
      this.dirty = true; this.push();
    } catch (e) { /* offline or not granted: the browser copy is enough */ }
  }
  async push() {
    if (!this.cloudReady || !this.col || this.saving || !this.dirty) return;
    this.saving = true; this.dirty = false;
    try {
      for (const p of this.s.players) {
        if ((this.pushed[p.id] || 0) >= (p.t || 1)) continue; // one write per document, only when it changed
        const t = p.t || Date.now();
        await this.col.doc('pl_' + p.id).set({ json: JSON.stringify({ ...p, t }), t });
        this.pushed[p.id] = t;
      }
      const meta = JSON.stringify({ lang: this.s.lang, sound: this.s.sound, voice: this.s.voice, order: this.s.players.map((p) => p.id) });
      if (meta !== this.pushedMeta) { await this.col.doc('meta').set({ json: JSON.stringify({ ...JSON.parse(meta), t: Date.now() }), t: Date.now() }); this.pushedMeta = meta; }
    } catch (e) { this.dirty = true; }
    this.saving = false;
    if (this.dirty && !this.timer) this.timer = setTimeout(() => { this.timer = 0; this.push(); }, 8000);
  }
  /** A player was removed on this device: remove the cloud copy too. */
  forget(id) { try { if (this.cloudReady && this.col) this.col.doc('pl_' + id).delete().catch(() => {}); } catch (e) { /* ignore */ } }

  /** Words the child already spelled correctly in the family's other games (only on the family site). */
  earnedWords(lang) {
    const out = {};
    try {
      const all = JSON.parse(localStorage.getItem(SHARED_KEY) || '{}');
      for (const g of Object.values(all.jeux || {})) for (const m of Object.values((g && g.mots) || {})) if (m && m.mot && (m.lang || 'fr') === lang && (m.ok || 0) > 0) out[m.mot] = true;
    } catch (e) { /* none */ }
    return out;
  }

  // ---- progress
  today() { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); }

  /** A letter was written. mode: guide | fade | memo; clean: no hint was needed. */
  wrote(ch, mode, clean, precision, speed) {
    const pl = this.pl, day = this.today();
    const g = pl.g[ch] || (pl.g[ch] = { l: 0, n: 0, m: [], last: 0, sp: 0 });
    const before = g.l;
    g.n++; g.last = day;
    if (mode === 'guide') g.l = Math.max(g.l, 1);
    else if (mode === 'fade') g.l = Math.max(g.l, 2);
    else if (mode === 'memo' && clean) {
      g.l = Math.max(g.l, 3);
      if (precision >= 0.55 && !g.m.includes(day)) { g.m.push(day); if (g.m.length > 6) g.m.shift(); }
      if (g.m.length >= 3) g.l = 4; // written well from memory on three different days: gold
      if (speed > (g.sp || 0)) g.sp = +speed.toFixed(2);
    }
    pl.stats.letters++;
    return { before, after: g.l };
  }
  wroteText(text) { const pl = this.pl; pl.words[text] = (pl.words[text] || 0) + 1; }
  goal() { this.pl.stats.goals++; }
  playedSecs(s) { const pl = this.pl, day = this.today(); pl.stats.secs += Math.round(s); if (!pl.stats.days.includes(day)) pl.stats.days.push(day); }

  finishMatch(w, d, goals) {
    const pl = this.pl, key = w + '-' + d;
    const first = !pl.done[key];
    pl.done[key] = { goals: Math.max(goals, (pl.done[key] || {}).goals || 0), t: this.today() };
    if (pl.pos.w === w && pl.pos.d === d) {
      pl.lastDay = this.today(); // the next season match opens tomorrow
      let n = pl.pos.w * 6 + pl.pos.d + (pl.pace || 1);
      if (pl.pace > 1 && first) pl.done[w + '-' + (d + 1)] = pl.done[w + '-' + (d + 1)] || { goals: 0, t: this.today(), merged: true };
      n = Math.min(n, 16 * 6 - 1);
      pl.pos = { w: Math.floor(n / 6), d: n % 6 };
    }
    this.save();
    return first;
  }
  level(ch) { return this.pl.g[ch] ? this.pl.g[ch].l : 0; }
  counts() {
    const g = this.pl.g; let bronze = 0, silver = 0, gold = 0;
    for (const k in g) { if (k[0] === '_') continue; if (g[k].l >= 4) gold++; else if (g[k].l >= 3) silver++; else if (g[k].l >= 1) bronze++; }
    return { bronze, silver, gold };
  }
}
