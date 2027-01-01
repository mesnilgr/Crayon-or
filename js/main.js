// main.js — the match itself: screens, the order of play, goals, saving.
import { Stadium, FIELD, SHOTS, KEEPERS } from './stadium.js';
import { planAttack } from './attack.js';
import { Pad } from './pad.js';
import { Dribble, moveOf } from './dribble.js';
import { Sheet, pen } from './sheet.js';
import { Sound } from './audio.js';
import { Store, newPlayer, SHIRTS } from './store.js';
import { T, PARENTS, SOURCES } from './i18n.js';
import { WEEKS, withPaper, daysOf, buildSession, bonusItem, practiceItem, cue, familyOf, FAMILIES } from './program.js';
import { shrink, photoFile, savePhoto, deletePhoto, listPhotos, deletePlayerPhotos } from './photos.js';
import { glyph, LOWER, UPPER, DIGITS, MOVES, hasGlyph } from './letters.js';
import { InkBook, dayKey, arrange, drawPage } from './ink.js';

const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k)));
  return n;
}
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];
const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const store = new Store();
const snd = new Sound();
const ink = new InkBook(); // everything the child writes, day by day
let stadium, pad, sheet, dribble;
let lang = store.s.lang;
let t = T[lang];
let G = { on: false };
// timers run on the game clock (they pause with the game, and tests can fast-forward them)
let clock = 0, timerId = 0;
const timers = new Map();
const later = (fn, ms) => { const id = ++timerId; timers.set(id, { at: clock + ms / 1000, fn }); return id; };
const cancel = (id) => timers.delete(id);
const clearTimers = () => timers.clear();
function runTimers(dt) { clock += dt; for (const [id, tm] of [...timers]) if (tm.at <= clock && timers.has(id)) { timers.delete(id); tm.fn(); } }

// ------------------------------------------------------------------ small drawings
/** Draw a letter the way it is taught, inside a canvas. */
function drawGlyph(cv, ch, { color = '#fbfdf6', size = 56, lines = true, pad: pd = 0.16, numbers = false } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const g0 = glyph(ch);
  const wUnits = Math.max(g0.w, 1.2) + 0.7, hUnits = 3.6;
  const w = Math.round(size * (wUnits / hUnits) * 1.15), h = size;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const u = (h * (1 - pd * 2)) / hUnits, ox = (w - g0.w * u) / 2, oy = h * pd + 2.3 * u;
  const X = (x) => ox + x * u, Y = (y) => oy - y * u;
  if (lines) {
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.22)';
    for (const y of [2, 1, 0, -1]) { g.setLineDash(y === 1 ? [3, 3] : []); g.globalAlpha = y === 0 ? 1.6 : 1; g.beginPath(); g.moveTo(3, Y(y)); g.lineTo(w - 3, Y(y)); g.stroke(); }
    g.setLineDash([]); g.globalAlpha = 1;
  }
  g.strokeStyle = color; g.fillStyle = color; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(2.2, u * 0.2);
  for (const s of g0.strokes) {
    if (s.dot) { g.beginPath(); g.arc(X(s.pts[0].x), Y(s.pts[0].y), Math.max(1.8, u * 0.13), 0, Math.PI * 2); g.fill(); continue; }
    g.beginPath(); g.moveTo(X(s.pts[0].x), Y(s.pts[0].y)); for (const p of s.pts) g.lineTo(X(p.x), Y(p.y)); g.stroke();
  }
  if (numbers) g0.strokes.forEach((s, i) => { // where each stroke starts, in order
    const p = s.pts[0], r = Math.max(7, u * 0.2);
    g.fillStyle = '#22c55e'; g.beginPath(); g.arc(X(p.x), Y(p.y), r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.font = `700 ${Math.round(r * 1.35)}px Andika, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), X(p.x), Y(p.y) + 0.5);
  });
  return cv;
}
const glyphCanvas = (ch, o) => drawGlyph(document.createElement('canvas'), ch, o);

// ------------------------------------------------------------------ boot
let booted = false;
function boot() {
  if (booted) return; booted = true;
  try { stadium = new Stadium($('gl')); } catch (e) { fatal(); console.error(e); return; }
  $('fatal').hidden = true;
  pad = new Pad($('ink'), stadium, snd);
  dribble = new Dribble($('ink'), stadium, snd); dribble.quick = !!reduced;
  snd.on = store.s.sound; snd.voiceOn = store.s.voice; snd.lang = lang;
  wirePad(); wireDribble();
  pen.only = !!store.s.penOnly; pen.onRefuse = () => toast(t.takePen);
  wireUi();
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));
  applyPlayerLook();
  renderHome();
  stadium.mode = 'orbit';
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { stadium.refreshFonts(); if (!G.on) renderHome(); });
  store.onRemote = () => { lang = store.s.lang; t = T[lang]; applyPlayerLook(); if (!G.on) renderHome(); };
  store.connect();
  window.__booted = true;
  resumePaper();
  loop(true);
}
function fatal() { const f = $('fatal'); f.textContent = t.loadFail; f.hidden = false; }

let running = false, lastT = 0;
function frame(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016); lastT = now;
  tick(dt);
  requestAnimationFrame(frame);
}
function tick(dt, draw = true) {
  runTimers(dt);
  if (G.on && G.rafale && G.rafale.live) rafaleTick(dt);
  dribble.update(dt);
  stadium.update(dt);
  pad.update(dt);
  if (draw) { stadium.render(); pad.draw(); dribble.draw(); }
}
/** Fast-forward the game without drawing (used by the automatic play tests). */
function run(seconds, dt = 1 / 30) { for (let s = 0; s < seconds; s += dt) tick(dt, false); stadium.render(); pad.draw(); dribble.draw(); }
function loop(on) { running = on; if (on) { lastT = performance.now(); requestAnimationFrame(frame); } }
window.addEventListener('pagehide', () => ink.flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) { running = false; snd.hush(); ink.flush(); } else if (window.__booted && !window.__manual && !running) loop(true); });

function resize() {
  const w = window.innerWidth, h = window.innerHeight, dpr = window.devicePixelRatio || 1;
  stadium.resize(w, h, dpr); pad.resize(w, h, dpr);
  if (G.on) layoutPad();
  if (sheet && $('sheet').classList.contains('on')) sheet.fit(false);
}
function layoutPad() {
  const W = window.innerWidth, H = window.innerHeight;
  const c = $('coach').getBoundingClientRect(), b = $('bottom').getBoundingClientRect();
  const compact = H <= 520;
  const top = c.bottom + 8, bottom = compact ? H - 8 : b.top - 6;
  const r = { x: 8, y: top, w: W - 16, h: Math.max(120, bottom - top) };
  pad.setRect(r); dribble.setRect(r);
}

// ------------------------------------------------------------------ home
function setLang(l) {
  lang = l; t = T[l]; store.s.lang = l; snd.lang = l; store.save();
  document.documentElement.lang = l;
}
function keeperOf(w) { return KEEPERS[w % KEEPERS.length]; }
function keeperName(w) { return keeperOf(w)[lang]; }
function keeperShort(w) { return keeperName(w).split(/[\s’']/).pop().toUpperCase(); }
function playerShort() { const n = (store.pl.name || '').trim(); return n ? n.toUpperCase().slice(0, 9) : t.you; }
function applyPlayerLook() {
  const pl = store.pl;
  stadium.setStriker({ shirt: pl.shirt, socks: pl.shirt, hair: pl.hair, skin: pl.skin, number: pl.num, name: (pl.name || '').toUpperCase().slice(0, 9) });
}
function seasonOver() { const pl = store.pl; return !!pl.done['15-5']; }
function restDay() { const pl = store.pl; return !seasonOver() && !pl.unlocked && pl.lastDay === store.today(); }

function renderHome() {
  document.title = t.title;
  $('homeTitle').textContent = t.title; $('homeTag').textContent = t.tagline;
  $('navSeason').textContent = t.season; $('navAlbum').textContent = t.album; $('navParents').textContent = t.parents;
  $('btnShowLabel').textContent = t.showMe; $('navTryTag').textContent = t.tryNew; $('navTryLabel').textContent = t.tryDribble;
  for (const sp of $('langSwitch').children) sp.classList.toggle('on', sp.dataset.l === lang);
  const box = $('players'); box.replaceChildren();
  store.s.players.forEach((p, i) => {
    const on = i === store.s.cur;
    const chip = el('button', { class: 'chip' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: () => { snd.unlock(); snd.tap(); if (on) openPlayer(i); else { store.s.cur = i; store.save(); applyPlayerLook(); renderHome(); } } },
      el('span', { class: 'num', style: `background:${p.shirt}`, text: p.num }), el('span', { text: p.name || `${t.player} ${i + 1}` }),
      on ? el('span', { class: 'edit', 'aria-hidden': 'true' }, svgPencil()) : null);
    box.append(chip);
  });
  if (store.s.players.length < 4) box.append(el('button', { class: 'chip add', 'aria-label': t.addPlayer, onclick: () => { snd.unlock(); snd.tap(); store.s.players.push(newPlayer(store.s.players.length)); store.s.cur = store.s.players.length - 1; store.save(); applyPlayerLook(); renderHome(); openPlayer(store.s.cur); } }, '+'));
  const pl = store.pl, { w, d } = pl.pos;
  const day = daysOf(w, lang)[d];
  const rest = restDay();
  $('ctaMain').textContent = seasonOver() ? t.replay : rest ? t.tomorrow : t.matchToday;
  $('ctaSub').textContent = seasonOver() ? t.seasonDone : `${rest ? t.tomorrowSub + ' : ' : ''}${t.week} ${w + 1} · ${t.day} ${d + 1} · ${WEEKS[w][lang]} · ${t.versus} ${keeperName(w)}`;
  $('cta').classList.toggle('rest', rest);
  const nw = $('ctaNew'); nw.replaceChildren();
  const fresh = day.new.filter((c) => c[0] !== '_').slice(0, 3);
  if (fresh.length) for (const c of fresh) nw.append(glyphCanvas(c, { size: 44, lines: false, pad: 0.05 }));
  else if (day.new.length) nw.append(glyphCanvas(day.new[0], { size: 44, lines: false, pad: 0.05 }));
  else nw.append(el('span', { style: 'font-family:var(--display);color:var(--gold);font-size:13px;line-height:1.1;text-align:center;padding:0 4px', text: t.kinds[day.kind] }));
  stadium.setKeeper(w);
  stadium.setScore({ home: playerShort(), away: keeperShort(w), a: 0, b: 0, note: '' });
  stadium.setBoard(t.title.toUpperCase());
  stadium.showScoreboard(false);
}
function svgPencil() { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '16'); s.setAttribute('height', '16'); s.innerHTML = '<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>'; return s; }

function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id); }
function hideScreens() { for (const s of document.querySelectorAll('.screen')) s.classList.remove('on'); }

function wireUi() {
  $('cta').addEventListener('click', () => {
    snd.unlock(); const { w, d } = store.pl.pos;
    if (!restDay()) return startMatch(w, d);
    snd.tap();
    card(el('h2', { text: t.tomorrow }), el('div', { class: 'hands', 'aria-hidden': 'true', text: '🌙' }), el('p', { text: t.tomorrowText }), el('div', { class: 'actions' },
      el('button', { class: 'btn', text: t.trainNow, onclick: () => { snd.tap(); openAlbum(); } }),
      el('button', { class: 'btn ghost small', text: t.playAnyway, onclick: () => { snd.tap(); closeCard(); startMatch(w, d); } }),
      el('button', { class: 'btn ghost small', text: t.close, onclick: () => { snd.tap(); show('home'); } })));
  });
  $('langSwitch').addEventListener('click', () => { snd.unlock(); snd.tap(); setLang(lang === 'fr' ? 'en' : 'fr'); renderHome(); });
  $('navSeason').addEventListener('click', () => { snd.unlock(); snd.tap(); openSeason(); });
  $('navAlbum').addEventListener('click', () => { snd.unlock(); snd.tap(); openAlbum(); });
  $('navParents').addEventListener('click', () => { snd.unlock(); snd.tap(); openParents(); });
  $('navTry').addEventListener('click', () => { snd.unlock(); snd.tap(); openTrial(); });
  $('panelBack').addEventListener('click', () => { snd.tap(); show('home'); renderHome(); });
  $('btnHome').addEventListener('click', () => { snd.tap(); askQuit(); });
  $('btnSound').addEventListener('click', () => { store.s.sound = !store.s.sound; snd.on = store.s.sound; if (!snd.on) snd.hush(); store.save(); syncSound(); snd.tap(); });
  $('btnShow').addEventListener('click', () => { snd.tap(); showMe(); });
  // during a penalty, a tap after the goal moves on
  window.addEventListener('pointerdown', () => { if (G.on && G.phase === 'kick' && G.canSkip) endKick(); });
  syncSound();
}
function syncSound() { $('btnSound').classList.toggle('off', !store.s.sound); $('btnSound').setAttribute('aria-label', store.s.sound ? t.soundOn : t.soundOff); }

// ------------------------------------------------------------------ panels
function openPanel(title, right = '') { $('panelTitle').textContent = title; $('panelRight').textContent = right; $('panelBody').replaceChildren(); $('panelBody').scrollTop = 0; show('panel'); return $('panelBody'); }

function openSeason() {
  const pl = store.pl, body = openPanel(t.season, `${Object.keys(pl.done).length} / 96`);
  const posN = pl.pos.w * 6 + pl.pos.d;
  WEEKS.forEach((W, w) => {
    const row = el('div', { class: 'weekrow' + (w === pl.pos.w && !seasonOver() ? ' now' : w > pl.pos.w && !pl.unlocked ? ' later' : '') },
      el('div', { class: 'wk', text: w + 1 }), el('h3', { text: W[lang] }), el('div', { class: 'sub', text: `${W.sub[lang]} · ${t.versus} ${keeperName(w)}` }));
    const days = el('div', { class: 'days' });
    daysOf(w, lang).forEach((day, d) => {
      const n = w * 6 + d, done = !!pl.done[w + '-' + d], now = n === posN && !seasonOver();
      const open = done || n <= posN || pl.unlocked;
      days.append(el('button', { class: 'daydot' + (done ? ' done' : '') + (now ? ' now' : '') + (day.kind === 'match' || day.kind === 'final' ? ' match' : ''), 'aria-label': `${t.week} ${w + 1}, ${t.day} ${d + 1}, ${t.kinds[day.kind]}`,
        onclick: () => { snd.tap(); if (open) startMatch(w, d); else toast(t.locked); } }, day.kind === 'match' || day.kind === 'final' ? '★' : d + 1));
    });
    row.append(days); body.append(row);
  });
  const cur = body.children[pl.pos.w]; if (cur) body.scrollTop = Math.max(0, cur.offsetTop - body.offsetTop - 90);
}

let albumTab = 'lower';
function openAlbum() {
  const c = store.counts();
  const body = openPanel(t.album);
  const tally = lang === 'en' ? `${c.gold} gold · ${c.silver} silver · ${c.bronze} bronze` : `${c.gold} or · ${c.silver} argent · ${c.bronze} bronze`;
  const sets = { lower: LOWER, upper: UPPER, digits: DIGITS, moves: MOVES };
  const tabs = el('div', { class: 'tabs', role: 'tablist' });
  for (const k of [...Object.keys(sets), 'book']) tabs.append(el('button', { class: 'tab' + (k === albumTab ? ' on' : ''), role: 'tab', 'aria-selected': k === albumTab ? 'true' : 'false', text: t.tabs[k], onclick: () => { albumTab = k; snd.tap(); openAlbum(); } }));
  if (albumTab === 'book') { body.append(tabs); return showBook(body); }
  const grid = el('div', { class: 'grid' });
  for (const ch of sets[albumTab]) {
    const lv = store.level(ch);
    const card = el('button', { class: 'lcard t' + lv, 'aria-label': `${ch[0] === '_' ? cue(ch, lang) : ch} : ${t.tiers[lv]}`, onclick: () => { snd.tap(); startPractice(ch); } });
    card.append(glyphCanvas(ch, { size: 84, color: lv >= 4 ? '#ffd23f' : '#fbfdf6', lines: true }));
    grid.append(card);
  }
  const input = el('input', { type: 'text', id: 'customWord', maxlength: '24', placeholder: t.customPlaceholder, 'aria-label': t.customWord, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const go = () => { const v = [...input.value.trim().replace(/[’‘]/g, "'")].filter((ch) => ch === ' ' || hasGlyph(ch)).join('').replace(/\s+/g, ' ').trim(); if (v) startPractice(v); };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  body.append(el('p', { style: 'margin:0', text: `${t.albumHint} ${tally}.` }), tabs, grid,
    el('div', { class: 'legend' }, el('span', { class: 'b', text: t.tiers[1] }), el('span', { class: 's', text: t.tiers[3] }), el('span', { class: 'g', text: t.tiers[4] })),
    el('h3', { style: 'font-size:19px;margin-top:8px', text: t.customWord }), el('div', { class: 'formrow' }, input, el('button', { class: 'btn', text: t.write, onclick: go })));
}

const dateOf = (ms) => new Date(ms).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
/** A photo with a gold ring round the letter the child chose. */
function photoView(p) { return el('div', { class: 'photo' }, el('img', { src: p.src, alt: p.label || t.paperTitle }), p.star ? el('i', { class: 'pring', style: `left:${p.star.x * 100}%;top:${p.star.y * 100}%` }) : null); }
/** The day of a page, written out: « vendredi 1 janvier 2027 ». */
function dayName(day) {
  const [y, m, d] = day.split('-').map(Number), s = new Date(y, m - 1, d, 12).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s[0].toUpperCase() + s.slice(1);
}
/** Everything written on one day, laid out on white A4 pages. px: width of a page in pixels. */
async function dayPages(day, px) {
  const pl = store.pl, { mm, pages } = arrange(await ink.day(pl.id, day));
  try { await document.fonts.load('400 40px Andika'); } catch (e) { /* the date gets another font */ }
  return pages.map((p, i) => drawPage(document.createElement('canvas'), p, mm, { px, title: [pl.name, dayName(day), pages.length > 1 ? `${i + 1} / ${pages.length}` : ''].filter(Boolean).join('  ·  ') }));
}
/** A small white page that opens the real one. */
function dayThumb(day, onclick) {
  const paper = el('div', { class: 'a4' });
  return { paper, node: el('button', { class: 'page', onclick: () => { snd.tap(); onclick(); } }, paper, el('b', { text: day === dayKey() ? t.dayToday : dayName(day) }), el('span', { text: t.dayLabel })) };
}
/** Puts back the card that is on screen now. */
function cardAgain() { const kids = [...$('cardBox').childNodes]; return () => card(kids); }
let urls = [];
async function openDay(day, back) {
  const pl = store.pl, pages = await dayPages(day, 1654);
  for (const u of urls) URL.revokeObjectURL(u);
  urls = [];
  const who = (pl.name || '').normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const files = await Promise.all(pages.map((cv, i) => new Promise((res, rej) => cv.toBlob((b) => (b ? res(new File([b], `feuille${who ? '-' + who : ''}-${day}${pages.length > 1 ? '-' + (i + 1) : ''}.png`, { type: 'image/png' })) : rej(new Error('no image'))), 'image/png'))));
  card(el('h2', { text: dayName(day) }), ink.lost ? el('p', { text: t.dayNoSave }) : null,
    el('div', { class: 'actions' }, files.length ? shareButton(Promise.resolve(files)) : null, el('button', { class: 'btn ghost', text: t.back, onclick: () => { snd.tap(); back(); } })),
    el('div', { class: 'a4s' }, files.map((f) => { const u = URL.createObjectURL(f); urls.push(u); return el('img', { src: u, alt: t.dayLabel }); })));
  $('cardBox').classList.add('wide');
}

async function showBook(body) {
  let photos = [];
  try { photos = await listPhotos(store.pl.id); } catch (e) { /* storage blocked: show what there is */ }
  const days = await ink.days(store.pl.id);
  if (!body.isConnected || albumTab !== 'book') return;
  // newest first; the white page of a day comes before its photos
  const todo = [], items = [
    ...days.map((day) => { const th = dayThumb(day, () => openDay(day, openAlbum)); todo.push([day, th.paper]); return { k: day + '~', node: th.node }; }),
    ...photos.map((p) => ({ k: dayKey(new Date(p.t)) + ' ' + String(p.t), node: el('button', { class: 'page', onclick: () => { snd.tap(); openPhoto(p); } }, photoView(p), el('b', { text: dateOf(p.t) }), el('span', { text: p.label })) })),
  ].sort((a, b) => (a.k < b.k ? 1 : -1));
  body.append(el('p', { style: 'margin:0', text: items.length ? t.bookHint : t.bookEmpty }), el('div', { class: 'book' }, items.map((x) => x.node)));
  for (const [day, paper] of todo) { if (!body.isConnected || albumTab !== 'book') return; paper.append(...(await dayPages(day, 420)).slice(0, 1)); }
}
/** Save or share pictures. They are prepared in advance: phones only open the share menu straight from the tap. */
function shareButton(ready) {
  const share = el('button', { class: 'btn', text: t.bookShare, disabled: true });
  ready.then((files) => {
    share.disabled = false;
    share.addEventListener('click', async () => {
      snd.tap();
      if (navigator.canShare && navigator.canShare({ files })) {
        try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') toast(t.bookShareFail); }
        return;
      }
      for (const f of files) { const url = URL.createObjectURL(f), a = el('a', { href: url, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
      toast(t.bookSaved);
    });
  }).catch(() => share.remove());
  return share;
}
function openPhoto(p) {
  const share = shareButton(photoFile(p, `crayon-dor-${dayKey(new Date(p.t))}.jpg`).then((f) => [f]));
  const back = () => { snd.tap(); openAlbum(); };
  card(el('h2', { text: dateOf(p.t) }), photoView(p), el('p', { text: p.label }), el('div', { class: 'actions' },
    share, el('button', { class: 'btn ghost small', text: t.back, onclick: back }),
    el('button', { class: 'btn small danger', text: t.bookDelete, onclick: () => card(el('h2', { text: t.bookDeleteAsk }), el('div', { class: 'actions' },
      el('button', { class: 'btn danger', text: t.yes, onclick: async () => { try { await deletePhoto(p.id); } catch (e) { /* ignore */ } openAlbum(); } }),
      el('button', { class: 'btn', text: t.no, onclick: () => openPhoto(p) }))) })));
}

function seg(options, value, onPick, stack = false) {
  const box = el('div', { class: 'seg' + (stack ? ' stack' : ''), role: 'group' });
  for (const [val, text] of options) box.append(el('button', { class: val === value ? 'on' : '', 'aria-pressed': val === value ? 'true' : 'false', text, onclick: () => { snd.tap(); onPick(val); } }));
  return box;
}

function openParents() {
  const P = PARENTS[lang], pl = store.pl, body = openPanel(P.title);
  const doc = el('div', { class: 'doc' });
  const today = el('div', { class: 'daybox' }); doc.append(el('h3', { text: t.dayTitle }), today); showToday(today);
  doc.append(el('h3', { text: P.leadTitle }), el('p', { class: 'lead', text: P.lead }));
  doc.append(el('h3', { text: P.planTitle }));
  const dl = el('dl'); for (const [a, b] of P.milestones) dl.append(el('dt', { text: a }), el('dd', { text: b })); doc.append(dl, el('p', { text: P.planNote }));
  doc.append(el('h3', { text: P.whyTitle }));
  for (const [a, b] of P.why) doc.append(el('div', { class: 'why' }, el('b', { text: a }), b));
  doc.append(el('h3', { text: P.bodyTitle }), el('ul', {}, P.body.map((x) => el('li', { text: x }))));
  // progress
  const c = store.counts(), st = pl.stats;
  doc.append(el('h3', { text: `${P.progressTitle} : ${pl.name || t.player + ' ' + (store.s.cur + 1)}` }));
  const stats = el('div', { class: 'stats' });
  for (const [v, k] of [[st.days.length, P.stats.days], [Math.round(st.secs / 60), P.stats.minutes], [st.goals, P.stats.goals], [st.letters, P.stats.letters], [`${c.bronze} · ${c.silver} · ${c.gold}`, P.stats.cards], [st.rafale || 0, P.stats.rafale]]) stats.append(el('div', { class: 'stat' }, el('b', { text: v }), el('span', { text: k })));
  doc.append(stats);
  // settings
  doc.append(el('h3', { text: P.settingsTitle }));
  const field = (label, control) => el('div', { class: 'field' }, el('span', { class: 'lab', text: label }), control);
  doc.append(
    field(t.language, seg([['fr', 'Français'], ['en', 'English']], lang, (v) => { setLang(v); openParents(); })),
    field(t.sound, seg([[true, 'On'], [false, 'Off']], store.s.sound, (v) => { store.s.sound = v; snd.on = v; store.save(); syncSound(); openParents(); })),
    field(t.voice, seg([[true, 'On'], [false, 'Off']], store.s.voice, (v) => { store.s.voice = v; snd.voiceOn = v; store.save(); if (v) snd.say(t.tagline, lang); openParents(); })),
    field(t.penOnly, seg([[true, 'On'], [false, 'Off']], !!store.s.penOnly, (v) => { store.s.penOnly = v; pen.only = v; store.save(); openParents(); $('panelBody').scrollTop = 1e6; })),
    el('p', { style: 'font-size:15px;color:var(--mute)', text: t.penOnlyHint }),
    field(t.unlock, seg([[true, 'On'], [false, 'Off']], !!pl.unlocked, (v) => { pl.unlocked = v; store.save(); openParents(); })),
    el('div', { class: 'formrow' }, el('button', { class: 'btn small ghost', text: `${t.player} : ${pl.name || store.s.cur + 1}`, onclick: () => openPlayer(store.s.cur) }), el('button', { class: 'btn small danger', text: t.reset, onclick: askReset })),
  );
  doc.append(el('h3', { text: P.sourcesTitle }), el('ul', {}, SOURCES.map(([txt, url]) => el('li', {}, el('a', { href: url, target: '_blank', rel: 'noopener', text: txt })))));
  if (window.customElements && window.claude) doc.append(el('p', {}, document.createElement('claude-share')));
  body.append(doc);
}

/** The latest white page, at the top of the parents' corner: what they come for in the evening. */
async function showToday(box) {
  const pl = store.pl, [day] = await ink.days(pl.id), say = (text) => el('p', { text: text.replace('{name}', pl.name || t.yourChild) });
  if (!box.isConnected) return;
  if (!day) { box.append(say(t.dayEmpty)); return; }
  const see = () => openDay(day, openParents), th = dayThumb(day, see);
  box.append(th.node, el('div', { class: 'daytext' }, say(t.dayText), el('button', { class: 'btn', text: t.daySee, onclick: () => { snd.tap(); see(); } }),
    el('button', { class: 'btn small ghost', text: t.dayAll, onclick: () => { snd.tap(); albumTab = 'book'; openAlbum(); } })));
  th.paper.append(...(await dayPages(day, 420)).slice(0, 1));
}

// ------------------------------------------------------------------ cards (dialogs)
function card(...kids) { const b = $('cardBox'); b.className = 'cardbox'; b.replaceChildren(...kids.flat().filter(Boolean)); show('card'); b.scrollTop = 0; return b; }
/** « Ma feuille du jour », on the cards that end a match or a trial. */
const dayButton = () => el('button', { class: 'btn ghost', text: t.dayMine, onclick: () => { snd.tap(); openDay(dayKey(), cardAgain()); } });
function closeCard() { $('card').classList.remove('on'); }

function askReset() {
  card(el('h2', { text: t.resetAsk }), el('div', { class: 'actions' },
    el('button', { class: 'btn danger', text: t.yes, onclick: () => { const i = store.s.cur, old = store.pl; deletePlayerPhotos(old.id).catch(() => {}); ink.erase(old.id).catch(() => {}); store.s.players[i] = { ...newPlayer(i), name: old.name, num: old.num, shirt: old.shirt, hand: old.hand, pace: old.pace, reps: old.reps, paper: old.paper || 3 }; store.save(); openParents(); } }),
    el('button', { class: 'btn', text: t.no, onclick: openParents })));
}

function openPlayer(i) {
  const p = store.s.players[i];
  const draft = { name: p.name, num: p.num, shirt: p.shirt, hand: p.hand, pace: p.pace, reps: p.reps, paper: p.paper || 3 };
  const render = () => {
    const name = el('input', { type: 'text', id: 'plName', maxlength: '12', value: draft.name, autocomplete: 'off', 'aria-label': t.name });
    name.addEventListener('input', () => { draft.name = name.value; });
    const num = el('input', { type: 'number', id: 'plNum', min: '1', max: '99', value: draft.num, inputmode: 'numeric', 'aria-label': t.number });
    num.addEventListener('input', () => { draft.num = Math.max(1, Math.min(99, parseInt(num.value, 10) || 10)); });
    const sw = el('div', { class: 'swatches' }, SHIRTS.map((c) => el('button', { class: 'swatch' + (c === draft.shirt ? ' on' : ''), style: `background:${c}`, 'aria-label': t.shirtColor, 'aria-pressed': c === draft.shirt ? 'true' : 'false', onclick: () => { draft.shirt = c; snd.tap(); render(); } })));
    const field = (label, control) => el('div', { class: 'field', style: 'width:100%;text-align:left' }, el('span', { class: 'lab', text: label }), control);
    card(el('h2', { text: draft.name || `${t.player} ${i + 1}` }),
      field(t.name, name), field(t.number, num), field(t.shirtColor, sw),
      field(t.hand, seg([['R', t.right], ['L', t.left]], draft.hand, (v) => { draft.hand = v; render(); })),
      field(t.reps, seg([[2, '2'], [3, '3'], [4, '4'], [5, '5']], draft.reps, (v) => { draft.reps = v; render(); })),
      field(t.papers, seg([[1, '1'], [2, '2'], [3, '3']], draft.paper, (v) => { draft.paper = v; render(); })),
      field(t.pace, seg([[1, t.pace1], [2, t.pace2]], draft.pace, (v) => { draft.pace = v; render(); }, true)),
      el('div', { class: 'actions' },
        el('button', { class: 'btn', text: t.save, onclick: () => { Object.assign(p, draft, { name: draft.name.trim() }); store.save(); applyPlayerLook(); show('home'); renderHome(); } }),
        store.s.players.length > 1 ? el('button', { class: 'btn small danger', text: t.remove, onclick: () => { store.forget(p.id); deletePlayerPhotos(p.id).catch(() => {}); ink.erase(p.id).catch(() => {}); store.s.players.splice(i, 1); store.s.cur = 0; store.save(); applyPlayerLook(); show('home'); renderHome(); } }) : null));
  };
  render();
}

function toast(text, ms = 1900) { const n = $('toast'); n.textContent = text; n.hidden = false; n.style.animation = 'none'; void n.offsetWidth; n.style.animation = ''; clearTimeout(toast.id); toast.id = setTimeout(() => { n.hidden = true; }, ms); }
function banner(big, sub = '') { $('bannerBig').textContent = big; $('bannerSub').textContent = sub; const b = $('banner'); b.hidden = false; b.style.display = 'none'; void b.offsetWidth; b.style.display = ''; }
function hideBanner() { $('movecap').hidden = true; $('banner').hidden = true; }

// ------------------------------------------------------------------ the match
function composeSession(pl, w, d) {
  const earned = store.earnedWords(lang);
  let items = buildSession(pl, w, d, lang, earned);
  if ((pl.pace || 1) > 1 && d < 4 && ['learn', 'words', 'sentences', 'speed'].includes(daysOf(w, lang)[d + 1].kind)) {
    // turbo: today's match and tomorrow's in one, with a single warm-up, mission and whistle
    const b = buildSession(pl, w, d + 1, lang, earned).filter((it) => !['warm', 'final'].includes(it.type) && !it.review && !it.warmup);
    const tail = items.filter((it) => it.type === 'final');
    const papers = [...items, ...b].filter((it) => it.type === 'paper');
    const paper = papers.length ? { ...papers[0], glyphs: papers.flatMap((p) => p.glyphs || []).slice(0, 4) } : null;
    items = [...items.filter((it) => !['paper', 'final'].includes(it.type)), ...b.filter((it) => it.type !== 'paper'), ...(paper ? [paper] : []), ...tail];
  }
  const days = daysOf(w, lang);
  return withPaper(items, pl.paper || 3, [...days[d].new, ...((pl.pace || 1) > 1 && days[d + 1] ? days[d + 1].new : [])]);
}

function startMatch(w, d) {
  snd.unlock();
  clearTimers();
  const pl = store.pl;
  G = { on: true, free: false, w, d, items: composeSession(pl, w, d), i: 0, goals: 0, letters: 0, cards: [], t0: performance.now(), bonus: 0, used: [], phase: '', lastStyle: '' };
  enterPlay();
  nextItem();
}
function startPractice(target) {
  snd.unlock();
  clearTimers();
  const pl = store.pl;
  G = { on: true, free: true, w: pl.pos.w, d: pl.pos.d, items: [practiceItem(pl, target)], i: 0, goals: 0, letters: 0, cards: [], t0: performance.now(), bonus: 0, used: [], phase: '', lastStyle: '' };
  enterPlay();
  nextItem();
}
function enterPlay() {
  hideScreens();
  $('hud').hidden = false; $('hud').classList.remove('kicking'); $('btnShowLabel').textContent = t.showMe;
  $('hudHome').textContent = playerShort(); $('hudAway').textContent = keeperShort(G.w); $('hudA').textContent = '0'; $('hudB').textContent = '0';
  stadium.setKeeper(G.w); applyPlayerLook();
  stadium.setScore({ home: playerShort(), away: keeperShort(G.w), a: 0, b: 0, note: '' });
  stadium.mode = 'write'; stadium.showScoreboard(true);
  pad.lefty = store.pl.hand === 'L';
  pad.maxPx = G.free ? 130 : WEEKS[G.w].px;
  layoutPad();
}

function askQuit() {
  if (!G.on) return;
  const wasLive = G.rafale && G.rafale.live;
  if (wasLive) G.rafale.paused = true;
  card(el('h2', { text: lang === 'en' ? 'Leave the match?' : 'Quitter le match ?' }), el('div', { class: 'actions' },
    el('button', { class: 'btn', text: lang === 'en' ? 'Keep playing' : 'Continuer', onclick: () => { closeCard(); if (wasLive) G.rafale.paused = false; } }),
    el('button', { class: 'btn ghost', text: t.home, onclick: () => leaveMatch() })));
}
function leaveMatch() {
  dropMatch();
  if (G.on && !G.free) store.playedSecs((performance.now() - G.t0) / 1000);
  store.save();
  clearTimers();
  G = { on: false };
  pad.end(); dribble.stop(); snd.hush(); hideBanner();
  stadium.endKick('orbit'); stadium.chalkHide(); stadium.ball.visible = true; stadium.ballPlace(0, FIELD.spotZ);
  $('hud').hidden = true; $('timebar').hidden = true;
  show('home'); renderHome();
}

function nextItem() {
  if (!G.on) return;
  let it = G.items[G.i];
  if (!it) { if (G.free) { leaveMatch(); openAlbum(); } else leaveMatch(); return; }
  const mins = (performance.now() - G.t0) / 60000;
  if (!G.free) {
    const closing = (it.type === 'paper' && !it.mid) || it.type === 'final';
    if (closing && mins < 10.5 && G.bonus < 6) { // extra time for quick children
      const b = bonusItem(store.pl, G.w, G.d, lang, G.used);
      if (b) { G.items.splice(G.i, 0, b); G.bonus++; it = b; if (G.bonus === 1) toast(t.extraTime, 2200); }
    } else if (!closing && mins > 15) { // long enough for today: straight to the mission and the whistle
      while (G.items[G.i] && (G.items[G.i].mid || !['paper', 'final'].includes(G.items[G.i].type))) G.i++;
      it = G.items[G.i];
    }
  }
  G.item = it; G.phase = 'write'; G.canSkip = false;
  $('hud').classList.remove('kicking'); $('timebar').hidden = true;
  if (it.type === 'warm') return warmUp();
  if (it.type === 'paper') return it.mid ? pencilMission(it) : paperMission(it);
  if (it.type === 'final') return finalWhistle(it);
  if (it.type === 'rafale') return rafaleIntro(it);
  if (it.type === 'glyph') return runGlyph(it);
  return runText(it);
}

// ---- coach bubble
function coachSay(text, speak = false) { const n = $('coachLine'); n.textContent = text; n.style.fontSize = ''; let fs = parseFloat(getComputedStyle(n).fontSize); const box = $('coach'); let guard = 0; while (n.scrollHeight > box.clientHeight - 10 && fs > 12 && guard++ < 12) { fs -= 1; n.style.fontSize = fs + 'px'; } if (speak) snd.say(text, lang); }
function setModelGlyph(ch, gone = false) { const m = $('model'); m.replaceChildren(glyphCanvas(ch, { size: 66, pad: 0.05 })); m.classList.toggle('gone', gone); $('coach').classList.remove('wide'); }
function setModelText(text, emoji, cur, gone = false) {
  const m = $('model'); const w = el('div', { class: 'word' });
  let k = 0;
  for (const ch of text) { if (ch === ' ') { w.append(' '); continue; } const b = el('b', { class: k === cur ? 'cur' : '', text: ch }); if (k > cur) b.style.color = 'var(--mute)'; w.append(b); k++; }
  if (emoji) w.append(el('span', { class: 'emoji', text: emoji }));
  m.replaceChildren(w); m.classList.toggle('gone', gone);
  const wide = [...text].length > 7; $('coach').classList.toggle('wide', wide);
  w.style.fontSize = ''; let fs = 30, guard = 0; const maxW = wide ? $('coach').clientWidth - 150 : window.innerWidth * 0.44;
  while (w.scrollWidth > maxW && fs > 14 && guard++ < 20) { fs -= 1.5; w.style.fontSize = fs + 'px'; }
}
function setPips(n, filled = 0, stars = []) { const p = $('pips'); p.replaceChildren(); for (let i = 0; i < n; i++) p.append(el('span', { class: 'pip' + (i < filled ? ' on' : '') + (stars[i] ? ' star' : '') })); }

function lineFor(slot, first, it) {
  const ch = slot.ch, lv = store.level(ch), c = cue(ch, lang);
  if (slot.help === 'guide') return lv === 0 && first && store.pl.stats.letters < 2 ? t.pushBall : c;
  if (slot.help === 'fade') return c || t.fadeLine;
  if (it && it.duel && t.duelTip[ch]) return t.duelTip[ch];
  return first ? t.memoLine + ' ' + c : t.memoAgain;
}

/** The attack being built: one chip per move, lit as the letters are written. */
function newChain(n) { G.attack = planAttack(n); G.gold = []; drawChain(0); }
function drawChain(done) {
  const c = $('chain'); c.replaceChildren(); if (!G.attack) return;
  [...G.attack.moves, G.attack.finish].forEach((k, i) => c.append(el('span', { class: 'mv' + (i < done ? ' on' : '') + (G.gold[i] ? ' gold' : ''), text: t.moves[k] })));
}
function moveCap(kind) { const n = $('movecap'); n.textContent = t.moves[kind] + ' !'; n.hidden = false; n.style.animation = 'none'; void n.offsetWidth; n.style.animation = ''; }

function runGlyph(it) {
  const reps = it.plan.length;
  stadium.setBoard(Array(reps).fill(it.ch[0] === '_' ? '★' : it.ch).join('   '));
  setPips(0); newChain(reps);
  $('stepLabel').textContent = it.bonus ? t.extraTime : it.duel ? `${t.duel} ${it.duel.join(' – ')}` : it.steps ? `${it.step} / ${it.steps}` : '';
  const demo = !!it.fresh || (it.plan[0] === 'guide' && store.level(it.ch) === 0);
  pad.begin(Array(reps).fill(it.ch), it.plan, { spread: true, demo, glide: G.glide, glideTime: reduced ? 0.15 : 0.85 }); G.glide = false;
  setModelGlyph(it.ch);
  coachSay(lineFor(pad.slot, true, it), true);
  G.used.push(it.ch);
}
function runText(it) {
  const chars = [...it.text].filter((c) => c !== ' ');
  stadium.setBoard(it.text.toUpperCase());
  setPips(0); newChain(Math.max(3, Math.min(4, chars.length)));
  $('stepLabel').textContent = it.bonus ? t.extraTime : '';
  pad.begin(it.text, it.mode, { spread: false, demo: false, glide: G.glide, glideTime: reduced ? 0.15 : 0.85 }); G.glide = false;
  setModelText(it.text, it.emoji, 0);
  coachSay(it.earned ? t.earnedWord : it.type === 'sentence' ? t.writeSentence : t.writeWord, false);
  snd.say(it.text, lang);
  G.used.push(it.text);
  $('stepLabel').textContent = `${it.bonus ? t.extraTime + ' · ' : ''}0 / ${chars.length}`;
}

function showMe() {
  if (G.on && G.trial) return trialShow();
  if (!G.on || G.phase !== 'write' || !pad.active) return;
  const s = pad.slot; if (!s || s.done) return;
  s.peeked = true; $('model').classList.remove('gone');
  if (s.help === 'memo') { s.clean = false; s.help = 'fade'; pad.rearm(); }
  pad.playDemo();
  coachSay(cue(s.ch, lang), true);
}

function wirePad() {
  pad.on.touch = () => snd.unlock();
  pad.on.ink = (o) => ink.letter({ ...o, player: store.pl.id, kind: G.item ? G.item.type : 'glyph' });
  pad.on.hint = (kind, slot) => {
    if (kind === 'start') coachSay(slot.help === 'memo' ? t.hintStartMemo : t.hintStart);
    else { coachSay(t.hintModel); $('model').classList.remove('gone'); }
  };
  pad.on.letter = (i, slot) => {
    const it = G.item;
    const clean = slot.clean && slot.help === slot.mode;
    const res = store.wrote(slot.ch, clean ? slot.mode : slot.help, clean, slot.precision, slot.speed);
    G.letters++;
    store.save(false);
    if (res.after > res.before && t.cardUp[res.after] && slot.ch[0] !== '_') { G.cards.push({ ch: slot.ch, tier: res.after }); toast(`${t.cardUp[res.after]} : ${slot.ch}`); snd.star(); }
    if (G.rafale && G.rafale.live) return rafaleLetter(slot);
    if (it.type === 'glyph') {
      G.gold[i] = slot.star; drawChain(i + 1);
      const fam = familyOf(slot.ch);
      coachSay(slot.star ? pickOne(t.praiseStar) : fam && FAMILIES[fam].praise && Math.random() < 0.5 ? FAMILIES[fam].praise[lang] : pickOne(t.praise));
      const nx = pad.slots[i + 1];
      if (nx) later(() => {
        if (!G.on || G.item !== it || pad.cur !== i + 1) return;
        const hide = nx.mode === 'memo' && slot.mode === 'memo' && !nx.peeked; // look, cover, write from memory
        $('model').classList.toggle('gone', hide);
        coachSay(lineFor(nx, slot.mode !== nx.mode, it));
      }, 650);
    } else {
      const total = pad.slots.length, nm = G.attack ? G.attack.moves.length + 1 : 0;
      drawChain(Math.floor(((i + 1) / total) * nm));
      setModelText(it.text, it.emoji, i + 1);
      $('stepLabel').textContent = `${it.bonus ? t.extraTime + ' · ' : ''}${i + 1} / ${total}`;
    }
  };
  pad.on.done = (slots) => {
    if (G.rafale && G.rafale.live) return;
    const it = G.item;
    if (it.type !== 'glyph') store.wroteText(it.text);
    store.save();
    const prec = slots.reduce((a, s) => a + (s.precision || 0), 0) / slots.length;
    const memos = slots.filter((s) => s.mode === 'memo').length;
    if (it.type === 'glyph' && memos >= 2 && slots.length >= 2) {
      G.phase = 'pick';
      coachSay(t.pickBest, true); $('model').classList.remove('gone');
      pad.askPick();
      const bestI = slots.reduce((b, s, i) => (s.precision > slots[b].precision ? i : b), 0);
      const go = () => { if (G.phase !== 'pick') return; G.phase = 'write'; kick(prec); };
      const tm = later(go, 7000);
      pad.on.pick = (i) => { cancel(tm); coachSay(i === bestI ? t.pickSame : t.pickOk); later(go, 900); };
    } else later(() => kick(prec), it.type === 'glyph' ? 450 : 700);
  };
}

// ------------------------------------------------------------------ trial: the letter becomes the dribble
// A side mode to try an idea out: tracing IS the action. It writes nothing in the season or the album.
const TRIAL_LETTERS = [['l', 'giant', 'guide'], ['l', 'mid', 'fade'], ['l', 'mini', 'memo'], ['i', 'giant', 'guide'], ['i', 'mini', 'fade'], ['t', 'giant', 'guide'], ['t', 'mini', 'fade'], ['s', 'giant', 'guide'], ['s', 'mid', 'fade'], ['s', 'mini', 'memo']];
const TRIAL_WORDS = { fr: ['tir', 'passe', 'but'], en: ['pass', 'shot', 'goal'] };
// Sentences with a word to choose: the word decides how the goal is scored. Every shot has a different word in
// every sentence, so that no word stays tied to one action.
const TRIAL_PICK = {
  fr: [
    { text: 'Je tire {w} au but.', pick: [['fort', 'canon'], ['haut', 'lucarne'], ['bas', 'ras']] },
    { text: 'Le ballon part {w}.', pick: [['vite', 'canon'], ['loin', 'lucarne'], ['droit', 'ras']] },
    { text: 'Mon tir est {w}.', pick: [['rapide', 'canon'], ['lobé', 'panenka'], ['tendu', 'ras']] },
  ],
  en: [
    { text: 'I shoot {w} at goal.', pick: [['hard', 'canon'], ['high', 'lucarne'], ['low', 'ras']] },
    { text: 'The ball goes {w}.', pick: [['fast', 'canon'], ['far', 'lucarne'], ['flat', 'ras']] },
    { text: 'My shot is {w}.', pick: [['strong', 'canon'], ['lobbed', 'panenka'], ['driven', 'ras']] },
  ],
};
const SHOT_SIGN = { canon: '💥', lucarne: '⬆️', ras: '⬇️', panenka: '🌈' };
const PARTS = ['letters', 'words', 'sentences'];
const trialLang = () => (lang === 'en' ? 'en' : 'fr');
function trialRounds(part) {
  if (part === 'letters') return TRIAL_LETTERS.map(([text, size, help]) => ({ text, size, help }));
  if (part === 'words') return TRIAL_WORDS[trialLang()].map((text, i) => ({ text, size: 'mini', help: ['guide', 'fade', 'memo'][i] || 'fade' }));
  return [...TRIAL_PICK[trialLang()]].sort(() => Math.random() - 0.5).slice(0, 2).map((frame, i) => ({ frame, text: '', size: 'mini', help: i ? 'fade' : 'guide' }));
}
/** The trial's own menu: letters, words or sentences. */
function openTrial() {
  const D = t.dribble, sub = { letters: D.lettersSub, words: TRIAL_WORDS[trialLang()].join(', '), sentences: TRIAL_PICK[trialLang()][0].text.replace('{w}', '…') };
  card(el('h2', { text: D.title }), el('p', { text: D.pick }), el('div', { class: 'actions' },
    PARTS.map((p) => el('button', { class: 'btn two', onclick: () => { snd.tap(); closeCard(); startTrial(p); } }, el('span', { text: D.parts[p] }), el('small', { text: sub[p] }))),
    el('button', { class: 'btn ghost small', text: t.close, onclick: () => { snd.tap(); show('home'); } })));
}
function startTrial(part = 'letters') {
  snd.unlock();
  clearTimers();
  const pl = store.pl;
  G = { on: true, free: true, trial: true, part, w: pl.pos.w, d: pl.pos.d, items: [], i: 0, goals: 0, letters: 0, cards: [], t0: performance.now(), phase: 'write', rounds: trialRounds(part), r: 0, line: '' };
  enterPlay();
  pad.end(); stadium.chalkHide();
  dribble.lefty = pl.hand === 'L';
  snd.whistle();
  trialRound();
}
function trialChain(done) {
  const c = $('chain'), R = G.rounds[G.r], chars = [...R.text].filter((ch) => ch !== ' ' && hasGlyph(ch));
  c.replaceChildren(el('span', { class: 'mv on gold', text: t.dribble.sizes[R.size] }));
  if (chars.length <= 6) chars.forEach((ch, i) => c.append(el('span', { class: 'mv' + (i < done ? ' on' : ''), text: t.moves[moveOf(ch)] })));
}
function trialRound() {
  if (!G.on || !G.trial) return;
  const R = G.rounds[G.r], D = t.dribble;
  if (!R) return trialEnd();
  hideBanner(); $('hud').classList.remove('kicking'); $('timebar').hidden = true; setPips(0);
  $('stepLabel').textContent = `${D.parts[G.part]} · ${G.r + 1} / ${G.rounds.length}`;
  if (R.frame && !R.text) return trialPick(R); // first the word that decides the shot
  const single = [...R.text].filter((c) => c !== ' ').length === 1, memo = R.help === 'memo';
  G.phase = 'write';
  dribble.begin(R.text, { size: R.size, help: R.help, demo: G.part === 'letters' && G.r === 0, px: WEEKS[G.w].px, shot: R.shot || '' });
  if (single) setModelGlyph(R.text, memo); else setModelText(R.text, '', 0);
  trialChain(0);
  G.line = single ? (R.size === 'giant' ? (G.r === 0 ? D.intro : cue(R.text, lang)) : memo ? D.memo : R.size === 'mid' ? D.mid : D.mini) : G.part === 'sentences' ? D.sentence : memo ? D.memo : D.word;
  coachSay(G.line, single);
  if (!single) snd.say(R.text, lang);
}
/** A sentence with a gap: the child chooses the word, writes the sentence, and the word decides the shot. */
function trialPick(R) {
  const D = t.dribble, f = R.frame, opts = [...f.pick].sort(() => Math.random() - 0.5);
  dribble.stop(); $('chain').replaceChildren(); $('model').replaceChildren(); coachSay(D.pickShot);
  card(el('h2', { text: D.pickShot }), el('div', { class: 'modelbig' }, el('div', { class: 'txt', text: f.text.replace('{w}', '____') })), el('div', { class: 'actions' },
    opts.map(([w, shot]) => el('button', { class: 'btn', onclick: () => { snd.tap(); closeCard(); R.text = f.text.replace('{w}', w); R.shot = shot; trialRound(); } }, `${SHOT_SIGN[shot]}  ${w}`))));
  snd.say(D.pickShot, lang);
}
function trialShow() {
  if (!dribble.showRoad()) return;
  $('model').classList.remove('gone');
  coachSay(cue(dribble.L.ch, lang) || G.line, true);
}
function trialEnd() {
  const n = G.goals, part = G.part, next = PARTS[PARTS.indexOf(part) + 1], D = t.dribble;
  clearTimers();
  snd.whistle(true); later(() => snd.fanfare(), 500);
  dribble.stop(); hideBanner();
  stadium.endKick('orbit'); stadium.ball.visible = true; stadium.ballPlace(0, FIELD.spotZ);
  stadium.cheer(1); stadium.confetti();
  $('hud').hidden = true;
  G = { on: false };
  card(el('h2', { text: D.endTitle }), el('div', { class: 'trophy', 'aria-hidden': 'true', text: '⚽' }), el('p', { text: D.endText.replace('{n}', n) }), el('p', { class: 'tip', text: D.endTip }),
    el('div', { class: 'actions' },
      next ? el('button', { class: 'btn', text: D.next.replace('{p}', D.parts[next].toLowerCase()), onclick: () => { snd.tap(); closeCard(); startTrial(next); } }) : null,
      el('button', { class: next ? 'btn ghost' : 'btn', text: D.again, onclick: () => { snd.tap(); closeCard(); startTrial(part); } }),
      dayButton(),
      el('button', { class: 'btn ghost', text: t.home, onclick: () => { snd.tap(); show('home'); renderHome(); } })));
}
function wireDribble() {
  const D = dribble;
  D.on.touch = () => snd.unlock();
  D.on.ink = (o) => ink.letter({ ...o, player: store.pl.id, kind: D.size });
  D.on.hint = (kind) => { coachSay(t.dribble.hint[kind]); if (kind === 'way') $('model').classList.remove('gone'); };
  D.on.need = (kind) => coachSay(t.dribble[kind], kind !== 'dot'); // a dot is coming: a pass to the partner, or the final shot
  D.on.pass = (kind) => { snd.pass(); if (kind !== 'shot' && G.line) coachSay(G.line); };
  D.on.passed = (kind) => { if (kind === 'foe') { snd.star(); snd.crowd(0.9, 0.12); } else snd.tap(); };
  D.on.letter = (i) => {
    G.letters++; trialChain(i + 1);
    const R = G.rounds[G.r];
    if ([...R.text].filter((c) => c !== ' ').length > 1) setModelText(R.text, '', i + 1);
  };
  D.on.shoot = () => { G.phase = 'shot'; $('hud').classList.add('kicking'); };
  D.on.strike = () => snd.kick();
  D.on.goal = () => {
    const R = G.rounds[G.r], n = [...R.text].filter((c) => c !== ' ').length, T = t.dribble;
    snd.net(); snd.goal();
    G.goals++;
    $('hudA').textContent = G.goals; const sp = document.querySelector('.scorepill'); sp.classList.remove('bump'); void sp.offsetWidth; sp.classList.add('bump');
    stadium.setScore({ home: playerShort(), away: keeperShort(G.w), a: G.goals, b: 0, note: '' });
    banner(t.goal, R.shot ? t.shots[R.shot] : n === 1 ? T.goalLetter.replace('{m}', t.moves[moveOf(R.text)]).replace('{c}', R.text) : G.part === 'sentences' ? T.goalSentence : T.goalWord.replace('{w}', R.text));
  };
  D.on.next = () => { if (!G.on || !G.trial) return; G.r++; trialRound(); };
}

// ---- the penalty
function chooseStyle(prec, golden) {
  const great = ['lucarne', 'barre', 'enroule', 'canon'], good = ['ras', 'panenka', 'pont', 'lucarne', 'enroule'];
  let pool = golden ? ['lucarne', 'barre'] : prec >= 0.78 ? great : good;
  pool = pool.filter((s) => s !== G.lastStyle);
  const style = pickOne(pool); G.lastStyle = style; return style;
}

function kick(prec = 0.6, { golden = false, gold = false, fast = false, then = null } = {}) {
  if (!G.on) return;
  G.phase = 'kick'; G.canSkip = false; G.afterKick = then;
  pad.end();
  $('hud').classList.add('kicking');
  const plan = !golden && !fast ? G.attack : null; G.attack = null;
  const volley = plan && plan.finish !== 'shot';
  const style = volley ? pickOne(['lucarne', 'canon', 'ras']) : chooseStyle(prec, golden), side = Math.random() < 0.5 ? -1 : 1;
  const attack = plan && stadium.setAttack(plan);
  const shoot = () => {
    if (!G.on || G.phase !== 'kick') return;
    stadium.kick({
      style, side, hold: fast ? 0.7 : plan ? 2.3 : 2.7, fast, attack,
      onMove: (kind, i) => { moveCap(kind); if (kind !== 'sprint') snd.pass(); if (i && kind !== 'shot') snd.crowd(0.9, 0.12); },
      onStrike: () => { $('movecap').hidden = true; snd.kick(); },
      onBar: () => snd.bar(),
      onGoal: () => {
        snd.net(); if (fast) snd.crowd(1.2, 0.22); else snd.goal();
        G.goals++; store.goal();
        $('hudA').textContent = G.goals; const sp = document.querySelector('.scorepill'); sp.classList.remove('bump'); void sp.offsetWidth; sp.classList.add('bump');
        stadium.setScore({ home: playerShort(), away: keeperShort(G.w), a: G.goals, b: 0, note: '' });
        if (!fast) banner(golden || gold ? t.goldenGoal : t.goal, volley ? t.finishes[plan.finish] : plan && style === 'panenka' ? t.lobbed : t.shots[style]);
        later(() => { G.canSkip = true; }, 500);
      },
      onEnd: () => endKick(),
    });
  };
  if (fast) { stadium.ballPlace(0, FIELD.spotZ); stadium.snapShot(stadium.kickShot()); shoot(); return; }
  if (G.goals === 0 || golden) snd.whistle(); else snd.murmur();
  stadium.ball.visible = true;
  if (stadium.ballPos.z < 9.5) stadium.ballPlace(0, FIELD.baseZ - 1); // the ball was parked: bring it from the strip
  if (attack) {
    const { x, z } = attack.start;
    stadium.ballHop(x, z, reduced ? 0.3 : 0.75, 1.6);
    stadium.goTo(stadium.attackShot(x, z), reduced ? 0.2 : 0.95, { lift: 0.6, done: shoot });
    return;
  }
  stadium.ballHop(0, FIELD.spotZ, reduced ? 0.3 : 0.8, 1.6);
  stadium.goTo(stadium.kickShot(), reduced ? 0.2 : 1.05, { lift: 1.2, done: shoot });
}

function endKick() {
  if (!G.on || G.phase !== 'kick') return;
  G.phase = 'after'; G.canSkip = false; G.glide = true;
  hideBanner();
  stadium.endKick('write');
  stadium.chalkFadeTo(0);
  store.save();
  const then = G.afterKick; G.afterKick = null;
  if (then) return then();
  G.i++;
  later(nextItem, 200); // let the chalk fade before the next line
}

// ---- warm-up, paper mission, final whistle
function warmUp() {
  const faces = ['👐', '✊', '🤏'];
  let step = 0, done = false;
  const hands = el('div', { class: 'hands', 'aria-hidden': 'true', text: faces[0] }), line = el('p', { text: t.warm[0] }), bar = el('i');
  const finish = () => { if (done) return; done = true; closeCard(); snd.whistle(); G.i++; nextItem(); };
  card(el('h2', { text: t.warmTitle }), hands, line, el('div', { class: 'ring' }, bar), el('p', { class: 'tip', text: t.warmPosture }), el('div', { class: 'actions' }, el('button', { class: 'btn', text: t.ready, onclick: () => { snd.tap(); finish(); } })));
  snd.say(t.warm[0], lang);
  const adv = () => {
    if (done || !G.on) return;
    step++;
    bar.style.width = Math.min(100, (step / 3) * 100) + '%';
    if (step >= 3) return later(finish, 700);
    hands.textContent = faces[step]; line.textContent = t.warm[step]; snd.say(t.warm[step], lang);
    later(adv, 6000);
  };
  later(adv, 6000);
}

// Some phones close the page while the camera is open: remember the match so that it carries on.
const PENDING = 'crayon-dor.paper';
function keepMatch() { try { sessionStorage.setItem(PENDING, JSON.stringify({ at: Date.now(), player: store.pl.id, w: G.w, d: G.d, items: G.items, i: G.i, goals: G.goals, letters: G.letters, cards: G.cards, ms: performance.now() - G.t0 })); } catch (e) { /* ignore */ } }
function dropMatch() { try { sessionStorage.removeItem(PENDING); } catch (e) { /* ignore */ } }
function resumePaper() {
  let m = null;
  try { m = JSON.parse(sessionStorage.getItem(PENDING) || 'null'); } catch (e) { /* ignore */ }
  dropMatch();
  if (!m || m.player !== store.pl.id || Date.now() - m.at > 15 * 60000 || !m.items[m.i] || m.items[m.i].type !== 'paper') return;
  G = { on: true, free: false, w: m.w, d: m.d, items: m.items, i: m.i, goals: m.goals, letters: m.letters, cards: m.cards, t0: performance.now() - m.ms, bonus: 9, used: [], phase: 'write', lastStyle: '', item: m.items[m.i] };
  enterPlay(); $('hudA').textContent = G.goals;
  paperMission(G.item);
}

/** The lined page on the screen. o: { glyphs | text, plan, said, done(src) } */
function openSheet(o) {
  if (!sheet) {
    sheet = new Sheet($('sheetInk'));
    sheet.onChange = () => { $('sheetDone').disabled = $('sheetUndo').disabled = $('sheetClear').disabled = sheet.empty; };
    $('sheetUndo').addEventListener('click', () => { snd.tap(); sheet.undo(); });
    $('sheetClear').addEventListener('click', () => { snd.tap(); sheet.clear(); });
  }
  const m = $('sheetModel'); m.replaceChildren();
  if (!o.said) { if (o.glyphs) for (const c of o.glyphs) m.append(glyphCanvas(c, { size: 84, numbers: true })); else m.append(el('div', { class: 'txt', text: o.text })); }
  $('sheetPlan').textContent = t.sheetPlan[o.plan]; $('sheetUndo').textContent = t.sheetUndo; $('sheetClear').textContent = t.sheetClear; $('sheetDone').textContent = t.paperDone;
  $('sheetHear').hidden = !o.said; $('sheetHear').textContent = t.listen; $('sheetHear').onclick = () => snd.say(o.said, lang);
  $('sheetDone').onclick = () => { if (sheet.empty) return; snd.tap(); const src = sheet.image(); ink.page(store.pl.id, o.text || (o.glyphs || []).join(' '), sheet.written()); $('sheet').classList.remove('on'); o.done(src); };
  show('sheet');
  const big = Math.min(window.innerWidth, window.innerHeight) > 600, u = Math.round((big ? 44 : 32) - Math.min(G.w || 0, 15) * (big ? 1.1 : 0.4)); // smaller and smaller through the season
  sheet.open(o.plan === 'sizes' ? [u * 2, Math.round(u * 1.2), Math.round(u * 0.7)] : [u]);
  sheet.onChange();
  if (o.said) snd.say(o.said, lang);
}
const newPage = (label, src) => ({ id: store.pl.id + '-' + Date.now(), player: store.pl.id, t: Date.now(), w: G.w, d: G.d, label, src, star: null });
const keepPage = (p) => savePhoto(p).catch(() => toast(t.paperNoSave, 3500));

/** Pencil missions in the middle of a match. No photo here: finishing one opens a long attack. */
function pencilMission(it) {
  const canSpeak = snd.on && snd.voiceOn && (snd.tts || window.speechSynthesis);
  const mission = it.mission === 'dictation' && !canSpeak ? (it.text ? 'copy' : 'five') : it.mission;
  const ch = it.glyphs && it.glyphs[0], low = ch && ch.toLowerCase();
  const said = it.text || (/[0-9]/.test(ch) ? t.sayDigit : ch !== low ? t.sayCapital : t.sayLetter).replace('{c}', low);
  const model = () => { const b = el('div', { class: 'modelbig' }); if (it.text) b.append(el('div', { class: 'txt', text: it.text })); else for (const c of it.glyphs) b.append(glyphCanvas(c, { size: 132, numbers: true })); return b; };
  const done = () => { snd.tap(); closeCard(); stadium.chalkHide(); pad.end(); G.attack = planAttack(5); kick(1, { gold: true }); };
  const skip = el('button', { class: 'btn ghost small', text: t.paperSkip, onclick: () => { snd.tap(); closeCard(); G.i++; nextItem(); } });
  const ok = el('button', { class: pen.on ? 'btn ghost small' : 'btn', text: t.onPaper, onclick: done });
  const label = it.text || it.glyphs.map((c) => (c[0] === '_' ? t.tabs.moves : c)).join('  ');
  const screen = el('button', { class: pen.on ? 'btn' : 'btn ghost small', text: t.onScreen, onclick: () => { snd.tap(); openSheet({ glyphs: it.glyphs, text: it.text, plan: mission, said: mission === 'dictation' ? said : '', done: (src) => {
    keepPage(newPage(label, src));
    if (mission !== 'dictation') return done();
    card(el('h2', { text: t.midTitle.dictation }), el('div', { class: 'photo' }, el('img', { src, alt: label })), model(), el('div', { class: 'actions' }, el('button', { class: 'btn', text: t.next, onclick: done })));
  } }); } });
  const both = pen.on ? [screen, ok] : [ok, screen];
  if (mission !== 'dictation') {
    card(el('h2', { text: t.midTitle[mission] }), model(), el('p', { text: t.midText[mission] }), el('p', { class: 'tip', text: t.midReward }), el('div', { class: 'actions' }, both, skip));
    snd.say(t.midText[mission], lang);
    return;
  }
  const hear = () => snd.say(said, lang);
  card(el('h2', { text: t.midTitle.dictation }), el('div', { class: 'modelbig' }, el('div', { class: 'txt', style: 'font-family:var(--display);font-size:64px;color:var(--gold)', text: '?' })), el('p', { text: t.midText.dictation }), el('p', { class: 'tip', text: t.midReward }), el('div', { class: 'actions' },
    pen.on ? screen : null, el('button', { class: pen.on ? 'btn ghost small' : 'btn', text: t.listen, onclick: hear }), pen.on ? null : screen,
    el('button', { class: 'btn ghost small', text: t.reveal, onclick: () => { snd.tap(); card(el('h2', { text: t.midTitle.dictation }), model(), el('p', { text: t.compare }), el('div', { class: 'actions' }, ok)); } }), skip));
  hear();
}

function paperMission(it) {
  const pl = store.pl, match = G;
  let label = '';
  const big = el('div', { class: 'modelbig' });
  let text;
  if (it.glyphs && it.glyphs.length) {
    for (const ch of it.glyphs) big.append(glyphCanvas(ch, { size: it.glyphs.length > 2 ? 104 : 132, numbers: true }));
    label = it.glyphs[0][0] === '_' ? t.tabs.moves : it.glyphs.join('  ');
    text = it.glyphs[0][0] === '_' ? t.paperMove : it.glyphs.length > 1 ? t.paperGlyphs : t.paperGlyph;
  } else if (it.sentence) {
    const s = [...G.items].reverse().find((x) => x.type === 'sentence');
    label = s ? s.text : (lang === 'en' ? 'I can write.' : 'Je sais écrire.');
    big.append(el('div', { class: 'txt', text: label }));
    text = t.paperSentence;
  } else {
    const ws = G.items.filter((x) => x.type === 'word').slice(0, 4).map((x) => x.text);
    label = ws.length ? ws.join('   ') : (pl.name || 'ami');
    big.append(el('div', { class: 'txt', text: label }));
    text = t.paperWords;
  }
  const live = () => G === match && G.item === it;
  const shoot = () => { dropMatch(); snd.tap(); closeCard(); stadium.chalkHide(); pad.end(); kick(1, { golden: true }); };
  const file = el('input', { type: 'file', id: 'paperFile', accept: 'image/*', capture: 'environment', hidden: true, 'aria-label': t.paperPhoto });
  const take = () => { snd.tap(); keepMatch(); file.value = ''; file.click(); };
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0]; if (!f) return;
    let src; try { src = await shrink(f); } catch (e) { toast(t.paperFail); return; }
    dropMatch();
    if (live()) starPhoto({ id: pl.id + '-' + Date.now(), player: pl.id, t: Date.now(), w: G.w, d: G.d, label, src, star: null });
  });
  // the child judges the page: tap the best letter, then shoot
  const starPhoto = (photo, onScreen = false) => {
    const view = photoView(photo), ask = el('p', { style: 'font-weight:700', text: t.paperStar });
    const img = view.querySelector('img');
    view.addEventListener('click', (e) => {
      const r = img.getBoundingClientRect();
      photo.star = { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
      let ring = view.querySelector('.pring'); if (!ring) { ring = el('i', { class: 'pring' }); view.append(ring); }
      ring.style.left = photo.star.x * 100 + '%'; ring.style.top = photo.star.y * 100 + '%';
      ask.textContent = t.paperStarOk; snd.star();
    });
    card(ask, view, file, el('div', { class: 'actions' },
      el('button', { class: 'btn', text: t.paperShoot, onclick: () => { savePhoto(photo).catch(() => toast(t.paperNoSave, 3500)); shoot(); } }),
      onScreen ? null : el('button', { class: 'btn ghost small', text: t.paperRetake, onclick: take })));
    snd.say(t.paperStar, lang);
  };
  const words = !(it.glyphs && it.glyphs.length);
  const screen = el('button', { class: pen.on ? 'btn' : 'btn ghost small', text: t.onScreen, onclick: () => { snd.tap(); openSheet({ glyphs: words ? null : it.glyphs, text: label, plan: 'free', done: (src) => starPhoto(newPage(label, src), true) }); } });
  card(el('h2', { text: t.paperTitle }), big, el('p', { text }), el('p', { class: 'tip', text: pickOne(t.paperTips) }), file, el('div', { class: 'actions' },
    pen.on ? screen : null, el('button', { class: pen.on ? 'btn ghost small' : 'btn', text: t.paperPhoto, onclick: take }), pen.on ? null : screen,
    el('button', { class: 'btn ghost small', text: t.paperNoPhoto, onclick: shoot }),
    el('button', { class: 'btn ghost small', text: t.paperSkip, onclick: () => { dropMatch(); snd.tap(); closeCard(); G.i++; nextItem(); } })));
  snd.say(text, lang);
}

function finalWhistle(it) {
  const pl = store.pl, secs = (performance.now() - G.t0) / 1000;
  snd.whistle(true); later(() => snd.fanfare(), 500);
  stadium.cheer(1); stadium.confetti();
  stadium.mode = 'orbit'; pad.end(); stadium.chalkHide(); stadium.ball.visible = true; stadium.ballPlace(0, FIELD.spotZ);
  $('hud').hidden = true;
  store.playedSecs(secs);
  store.finishMatch(G.w, G.d, G.goals);
  const trio = el('div', { class: 'trio' },
    el('div', { class: 'stat' }, el('b', { text: G.goals }), el('span', { text: t.finalGoals })),
    el('div', { class: 'stat' }, el('b', { text: G.letters }), el('span', { text: t.finalLetters })),
    el('div', { class: 'stat' }, el('b', { text: Math.max(1, Math.round(secs / 60)) }), el('span', { text: t.finalMinutes })));
  const uniq = []; for (const c of G.cards) { const o = uniq.find((u) => u.ch === c.ch); if (o) o.tier = Math.max(o.tier, c.tier); else uniq.push({ ...c }); }
  const cards = uniq.length ? [el('p', { style: 'font-weight:700', text: t.newCards }), el('div', { class: 'newcards' }, uniq.slice(0, 8).map((c) => { const d = el('div', { class: 'lcard t' + c.tier }); d.append(glyphCanvas(c.ch, { size: 66, lines: false, color: c.tier >= 4 ? '#ffd23f' : '#fbfdf6' })); return d; }))] : [];
  const over = G;
  G = { on: false };
  card(it.trophy ? el('div', { class: 'trophy', 'aria-hidden': 'true', text: '🏆' }) : null,
    el('h2', { text: it.trophy ? t.finalTrophy : t.finalTitle }),
    el('div', { class: 'big' }, String(over.goals), el('i', { text: '–' }), '0'),
    el('p', { text: it.trophy ? t.finalTrophyText : it.beaten ? t.finalBeaten.replace('{name}', keeperName(over.w)) : `${t.finalWin} !` }),
    trio, cards,
    el('p', { class: 'tip', text: t.finalTomorrow }),
    el('div', { class: 'actions' }, el('button', { class: 'btn', text: t.home, onclick: () => { snd.tap(); show('home'); renderHome(); } }), dayButton()));
}

// ---- rapid fire: as many letters as possible, each one becomes a shot
function rafaleIntro(it) {
  const best = store.pl.stats.rafale || 0;
  card(el('h2', { text: t.rafaleTitle }), el('div', { class: 'hands', 'aria-hidden': 'true', text: '⚡' }), el('p', { text: t.rafaleText }), best ? el('p', { class: 'tip', text: t.rafaleBest.replace('{n}', best) }) : null,
    el('div', { class: 'actions' }, el('button', { class: 'btn', text: t.go, onclick: () => { snd.tap(); closeCard(); rafaleStart(it); } })));
  snd.say(t.rafaleText, lang);
}
function rafaleStart(it) {
  G.rafale = { live: true, left: it.secs, total: it.secs, n: 0, chars: it.chars.length ? it.chars : ['l', 'i', 't'], k: 0, over: false, paused: false };
  $('timebar').hidden = false; $('timebar').firstElementChild.style.transform = 'scaleX(1)';
  setPips(0); G.attack = null; drawChain(0); $('stepLabel').textContent = '0';
  snd.whistle();
  rafaleNext();
}
function rafaleNext() {
  const R = G.rafale, ch = R.chars[R.k % R.chars.length]; R.k++;
  pad.begin([ch], 'memo', { spread: true, glide: G.glide, glideTime: 0.5 }); G.glide = false;
  setModelGlyph(ch); coachSay(cue(ch, lang));
}
function rafaleLetter() {
  const R = G.rafale; R.n++;
  $('stepLabel').textContent = String(R.n);
  if (R.over) return rafaleEnd();
  later(() => { if (G.on && G.rafale && G.rafale.live) rafaleNext(); }, 140);
}
function rafaleTick(dt) {
  const R = G.rafale; if (R.paused || R.over) return;
  R.left -= dt;
  $('timebar').firstElementChild.style.transform = `scaleX(${Math.max(0, R.left / R.total)})`;
  if (R.left <= 0) { R.over = true; snd.whistle(true); const s = pad.slot; if (!s || !s.tracer || (s.tracer.si === 0 && s.tracer.k === 0)) rafaleEnd(); else later(() => { if (G.rafale && G.rafale.live) rafaleEnd(); }, 5000); }
}
function rafaleEnd() {
  const R = G.rafale; if (!R || !R.live) return;
  R.live = false; $('timebar').hidden = true; pad.end(); stadium.chalkHide();
  const n = R.n, pl = store.pl, record = n > (pl.stats.rafale || 0) && n > 0;
  if (record) pl.stats.rafale = n;
  store.save();
  if (!n) { G.rafale = null; G.i++; return nextItem(); }
  banner(t.rafaleEnd.replace('{n}', n), record ? t.rafaleRecord : '');
  let left = Math.min(n, 6), extra = n - left;
  const one = () => {
    if (!G.on) return;
    if (left <= 0) { G.goals += extra; store.pl.stats.goals += extra; $('hudA').textContent = G.goals; stadium.setScore({ home: playerShort(), away: keeperShort(G.w), a: G.goals, b: 0, note: '' }); hideBanner(); G.rafale = null; G.phase = 'after'; G.i++; return nextItem(); }
    left--;
    kick(0.9, { fast: true, then: one });
  };
  later(one, 900);
}

// ------------------------------------------------------------------ go
window.CrayonDor = { store, ink, openDay, get stadium() { return stadium; }, get pad() { return pad; }, get dribble() { return dribble; }, startTrial, get G() { return G; }, tick, run, loop, startMatch, startPractice, nextItem, kick, endKick, setLang, renderHome, snd };
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ t: store.s.t }));
if (hot && hot.ready) { hot.ready(() => boot()); setTimeout(boot, 2500); } else boot();
