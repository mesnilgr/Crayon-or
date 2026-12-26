// program.js — the 16-week season: what is learnt each day, the words, the sentences,
// and how one 15-minute match is put together.
import { hasGlyph, LOWER, UPPER, DIGITS } from './letters.js';

/** Letter families, grouped by the movement that starts them (not by the alphabet). */
export const FAMILIES = {
  gestes: { fr: 'Les gestes du champion', en: "The champion's moves", move: '_poteau', glyphs: ['_poteau', '_barre', '_ballon', '_glisse', '_glisse2', '_zigzag', '_rebond', '_crochet', '_coupe', '_croix'] },
  poteaux: { fr: 'Les poteaux', en: 'The posts', move: '_poteau', glyphs: ['l', 'i', 't', 'u', 'j'], praise: { fr: 'Bien droit !', en: 'Nice and straight!' } },
  ballons: { fr: 'Les ballons', en: 'The balls', move: '_ballon', glyphs: ['c', 'o', 'a', 'd', 'g', 'q', 'e', 's', 'f'], praise: { fr: 'Bien rond !', en: 'Nice and round!' } },
  rebonds: { fr: 'Les rebonds', en: 'The bounces', move: '_rebond', glyphs: ['r', 'n', 'm', 'h', 'b', 'p', 'k'], praise: { fr: 'Joli rebond !', en: 'Lovely bounce!' } },
  glissades: { fr: 'Les glissades', en: 'The slides', move: '_zigzag', glyphs: ['v', 'w', 'y', 'x', 'z'], praise: { fr: 'Belle glissade !', en: 'Great slide!' } },
};
export function familyOf(ch) {
  for (const k of ['poteaux', 'ballons', 'rebonds', 'glissades', 'gestes']) if (FAMILIES[k].glyphs.includes(ch)) return k;
  return null;
}

const L = (...g) => ({ kind: 'learn', new: g });
const R = (duel) => ({ kind: 'review', new: [], duel });
const M = { kind: 'match', new: [] };
const Wd = (...g) => ({ kind: 'words', new: g });
const Sn = (caps) => ({ kind: 'sentences', new: [], caps });
const Sp = { kind: 'speed', new: [] };

/** The season. Each week: six 15-minute matches. px = biggest letter size on screen (CSS px per letter unit). */
export const WEEKS = [
  { fr: 'Les gestes du champion', en: "The champion's moves", sub: { fr: 'poteau, barre, ballon, glissade, rebond, crochet', en: 'post, bar, ball, slide, bounce, hook' }, px: 130, fam: 'gestes',
    days: [L('_poteau', '_barre'), L('_ballon'), L('_glisse', '_glisse2'), L('_rebond'), L('_crochet', '_coupe'), M] },
  { fr: 'Les poteaux', en: 'The posts', sub: { fr: 'l  i  t  u  j', en: 'l  i  t  u  j' }, px: 130, fam: 'poteaux', days: [L('l'), L('i'), L('t'), L('u'), L('j'), M] },
  { fr: 'Les ballons', en: 'The balls', sub: { fr: 'c  o  a  d', en: 'c  o  a  d' }, px: 130, fam: 'ballons', days: [L('c'), L('o'), L('a'), L('d'), R(), M] },
  { fr: 'Encore des ballons', en: 'More balls', sub: { fr: 'g  q  e  s  f', en: 'g  q  e  s  f' }, px: 130, fam: 'ballons', days: [L('g'), L('q'), L('e'), L('s'), L('f'), M] },
  { fr: 'Les rebonds', en: 'The bounces', sub: { fr: 'r  n  m  h', en: 'r  n  m  h' }, px: 120, fam: 'rebonds', days: [L('r'), L('n'), L('m'), L('h'), R(), M] },
  { fr: 'Rebond puis ballon', en: 'Bounce, then ball', sub: { fr: 'b  p  k  et les duels b/d, p/q', en: 'b  p  k  and the b/d, p/q duels' }, px: 120, fam: 'rebonds', days: [L('b'), L('p'), L('k'), R(['b', 'd']), R(['p', 'q']), M] },
  { fr: 'Les glissades', en: 'The slides', sub: { fr: 'v  w  y  x  z', en: 'v  w  y  x  z' }, px: 120, fam: 'glissades', days: [L('v'), L('w'), L('y'), L('x'), L('z'), M] },
  { fr: 'Majuscules droites', en: 'Straight capitals', sub: { fr: 'L T I H F E A V N M K X', en: 'L T I H F E A V N M K X' }, px: 100, days: [L('L', 'T', 'I'), L('H', 'F', 'E'), L('A', 'V'), L('N', 'M'), L('K', 'X'), M] },
  { fr: 'Majuscules rondes', en: 'Round capitals', sub: { fr: 'Y Z W C O Q G S U J D P', en: 'Y Z W C O Q G S U J D P' }, px: 100, days: [L('Y', 'Z', 'W'), L('C', 'O', 'Q'), L('G', 'S'), L('U', 'J'), L('D', 'P'), M] },
  { fr: 'Les numéros de maillot', en: 'Shirt numbers', sub: { fr: 'B R  et  0 1 2 3 4 5 6 7 8 9', en: 'B R  and  0 1 2 3 4 5 6 7 8 9' }, px: 100, days: [L('B', 'R'), L('1', '4', '7'), L('0', '6', '9'), L('2', '3', '5'), L('8'), M] },
  { fr: 'Les mots', en: 'Words', sub: { fr: 'des mots entiers, un ballon entre deux mots', en: 'whole words, one ball between two words' }, px: 84, days: [Wd(), Wd(), Wd(), Wd(), Wd(), M] },
  { fr: 'Accents et points', en: 'Marks and dots', sub: { fr: 'é  è  à  ç  ê   .  !  ?', en: ".  !  ?  ,  '" }, px: 78,
    days: [Wd('é', '.'), Wd('è', '!'), Wd('à', '?'), Wd('ç', ','), Wd('ê', "'"), M], daysEn: [Wd('.'), Wd('!'), Wd('?'), Wd(','), Wd("'"), M] },
  { fr: 'Petites phrases', en: 'Short sentences', sub: { fr: 'deux ou trois mots à la suite', en: 'two or three words in a row' }, px: 70, days: [Sn(false), Sn(false), Sn(false), Sn(false), Sn(false), M] },
  { fr: 'Vraies phrases', en: 'Real sentences', sub: { fr: 'une majuscule au début, un point à la fin', en: 'a capital to start, a full stop to end' }, px: 64, days: [Sn(true), Sn(true), Sn(true), Sn(true), Sn(true), M] },
  { fr: 'De plus en plus vite', en: 'Faster and faster', sub: { fr: 'des rafales de lettres et des phrases plus petites', en: 'letter bursts and smaller sentences' }, px: 56, days: [Sp, Sp, Sp, Sp, Sp, M] },
  { fr: 'La finale du Crayon d’Or', en: 'The Golden Pencil final', sub: { fr: 'tout ce que tu sais faire', en: 'everything you can do' }, px: 52, days: [Sp, Sp, Sp, Sp, Sp, { kind: 'final', new: [] }] },
];

export function daysOf(w, lang) { const W = WEEKS[w]; return lang === 'en' && W.daysEn ? W.daysEn : W.days; }

/** Every glyph taught before match (w, d). */
export function learnedBefore(w, d, lang = 'fr') {
  const out = [];
  for (let i = 0; i <= w; i++) {
    const days = daysOf(i, lang);
    for (let j = 0; j < days.length; j++) {
      if (i === w && j >= d) break;
      out.push(...days[j].new);
    }
  }
  return out;
}
export function glyphsOfWeek(w, lang = 'fr') { return daysOf(w, lang).flatMap((d) => d.new); }

/** How to say each letter while writing it: the same few words every time (French, English). */
export const CUES = {
  l: ['Du ciel jusqu’au sol, tout droit.', 'From the sky to the ground, straight down.'],
  i: ['Petit trait de l’herbe au sol. Puis le point !', 'Short line from the grass down. Then the dot!'],
  t: ['Descends tout droit. Puis la barre, de gauche à droite.', 'Straight down. Then the bar, left to right.'],
  u: ['Descends, tourne en bas, remonte, et redescends.', 'Down, around, up, and back down.'],
  j: ['Descends sous la terre et fais un crochet. Puis le point !', 'Down under the ground and hook. Then the dot!'],
  c: ['Pars comme un ballon : monte, tourne, et laisse ouvert.', 'Start like a ball: up, around, and leave it open.'],
  o: ['Un ballon tout rond : tourne et ferme.', 'A round ball: go around and close it.'],
  a: ['Un ballon, remonte, et descends tout droit.', 'A ball, up, then straight down.'],
  d: ['Un ballon, monte jusqu’au ciel, et redescends.', 'A ball, up to the sky, and back down.'],
  g: ['Un ballon, remonte, descends sous la terre, crochet.', 'A ball, up, down under the ground, hook.'],
  q: ['Un ballon, remonte, descends sous la terre, petit coup de pied.', 'A ball, up, down under the ground, little kick.'],
  e: ['Un trait couché vers la droite, puis tourne comme un c.', 'A line to the right, then around like a c.'],
  s: ['Petit virage à gauche, grand virage à droite.', 'Little curve left, big curve right.'],
  f: ['Crochet en haut, descends tout droit. Puis la barre.', 'Hook at the top, straight down. Then the bar.'],
  r: ['Descends, remonte, et un petit rebond.', 'Down, back up, and a little bounce.'],
  n: ['Descends, remonte, un rebond, et redescends.', 'Down, back up, one bounce, and down.'],
  m: ['Descends, remonte, un rebond, deux rebonds !', 'Down, back up, one bounce, two bounces!'],
  h: ['Du ciel au sol, remonte un peu, un rebond.', 'Sky to ground, up a little, one bounce.'],
  b: ['Du ciel au sol, remonte un peu, et un ballon.', 'Sky to ground, up a little, and a ball.'],
  p: ['Descends sous la terre, remonte, et un ballon.', 'Down under the ground, back up, and a ball.'],
  k: ['Du ciel au sol. Puis un coup de pied : rentre et ressors.', 'Sky to ground. Then a kick: in and out.'],
  v: ['Glisse en bas, glisse en haut.', 'Slide down, slide up.'],
  w: ['Glisse en bas, en haut, en bas, en haut.', 'Slide down, up, down, up.'],
  y: ['Petite glissade. Puis grande glissade jusque sous la terre.', 'Short slide. Then a long slide under the ground.'],
  x: ['Glissade vers la droite. Puis glissade vers la gauche.', 'Slide to the right. Then slide to the left.'],
  z: ['Barre à droite, glissade, barre à droite.', 'Bar to the right, slide, bar to the right.'],
  A: ['Glisse à gauche. Glisse à droite. Puis la barre.', 'Slide left. Slide right. Then the bar.'],
  B: ['Grand poteau. Puis deux bosses.', 'Big post. Then two bumps.'],
  C: ['Un grand ballon ouvert.', 'A big open ball.'],
  D: ['Grand poteau. Puis un gros ventre.', 'Big post. Then a big belly.'],
  E: ['Grand poteau. Puis trois barres.', 'Big post. Then three bars.'],
  F: ['Grand poteau. Puis deux barres.', 'Big post. Then two bars.'],
  G: ['Grand ballon ouvert, puis rentre la barre.', 'Big open ball, then a bar going in.'],
  H: ['Deux grands poteaux. Puis la barre au milieu.', 'Two big posts. Then the bar in the middle.'],
  I: ['Grand poteau. Un chapeau, un tapis.', 'Big post. A hat, a mat.'],
  J: ['Descends, et crochet à gauche.', 'Down, and hook to the left.'],
  K: ['Grand poteau. Puis coup de pied : rentre et ressors.', 'Big post. Then a kick: in and out.'],
  L: ['Descends, et tourne à droite sur le sol.', 'Down, then turn right along the ground.'],
  M: ['Grand poteau. Puis glisse, remonte, et redescends.', 'Big post. Then slide down, climb up, and down.'],
  N: ['Grand poteau. Puis glisse en bas, et remonte.', 'Big post. Then slide down, and up.'],
  O: ['Un grand ballon fermé.', 'A big closed ball.'],
  P: ['Grand poteau. Puis une bosse en haut.', 'Big post. Then one bump at the top.'],
  Q: ['Un grand ballon. Puis une petite queue.', 'A big ball. Then a little tail.'],
  R: ['Grand poteau. Une bosse, puis glisse.', 'Big post. One bump, then slide.'],
  S: ['Virage à gauche, virage à droite : un grand serpent.', 'Curve left, curve right: a big snake.'],
  T: ['Grand poteau. Puis le chapeau.', 'Big post. Then the hat.'],
  U: ['Descends, tourne en bas, et remonte.', 'Down, around, and up.'],
  V: ['Glisse en bas, glisse en haut.', 'Slide down, slide up.'],
  W: ['Glisse en bas, en haut, en bas, en haut.', 'Slide down, up, down, up.'],
  X: ['Glissade vers la droite. Puis glissade vers la gauche.', 'Slide to the right. Then slide to the left.'],
  Y: ['Petite glissade. Autre glissade, puis descends.', 'Short slide. Other slide, then down.'],
  Z: ['Barre à droite, glissade, barre à droite.', 'Bar to the right, slide, bar to the right.'],
  0: ['Un ballon ovale.', 'An oval ball.'],
  1: ['Petit toit, puis tout droit.', 'Little roof, then straight down.'],
  2: ['Un pont, glisse en bas, et une barre.', 'Around, slide down, and a bar.'],
  3: ['Une bosse, encore une bosse.', 'A bump, and another bump.'],
  4: ['Descends, tourne à droite. Puis un grand poteau.', 'Down, across. Then a big post.'],
  5: ['Descends, gros ventre. Puis le chapeau.', 'Down, big belly. Then the hat.'],
  6: ['Descends en tournant, et un ballon en bas.', 'Curve down, and a ball at the bottom.'],
  7: ['Barre à droite, puis glisse.', 'Bar to the right, then slide.'],
  8: ['Un serpent, et remonte pour fermer.', 'A snake, then climb back to close it.'],
  9: ['Un ballon, remonte, et descends.', 'A ball, up, and straight down.'],
  _poteau: ['Le poteau : du ciel au sol, tout droit.', 'The post: sky to ground, straight down.'],
  _barre: ['La barre : de gauche à droite.', 'The bar: left to right.'],
  _ballon: ['Le ballon : pars en haut à droite et tourne vers la gauche.', 'The ball: start top right and turn to the left.'],
  _glisse: ['La glissade : en bas vers la droite.', 'The slide: down to the right.'],
  _glisse2: ['La glissade : en bas vers la gauche.', 'The slide: down to the left.'],
  _zigzag: ['Le dribble : en bas, en haut, en bas, en haut.', 'The dribble: down, up, down, up.'],
  _rebond: ['Le rebond : descends, remonte, et saute deux fois.', 'The bounce: down, back up, and hop twice.'],
  _crochet: ['Le crochet : descends et tourne à gauche.', 'The hook: down and turn left.'],
  _coupe: ['La coupe : descends, tourne, et remonte.', 'The cup: down, around, and up.'],
  _croix: ['La croix : un poteau, puis une barre.', 'The cross: a post, then a bar.'],
  '.': ['Un point posé sur le sol.', 'A dot sitting on the ground.'],
  ',': ['Une petite virgule qui descend.', 'A little comma going down.'],
  "'": ['Un petit trait tout en haut.', 'A tiny line at the very top.'],
  '!': ['Un poteau, puis un point.', 'A post, then a dot.'],
  '?': ['Un crochet en haut, descends, puis un point.', 'A hook at the top, down, then a dot.'],
  '-': ['Un petit trait au milieu.', 'A short line in the middle.'],
};
const ACCENT_CUE = { 'é': ['Écris e. Puis l’accent, du haut vers la gauche.', 'Write e. Then the accent, top to left.'], 'è': ['Écris e. Puis l’accent, du haut vers la droite.', 'Write e. Then the accent, top to right.'], 'ê': ['Écris e. Puis le petit chapeau.', 'Write e. Then the little hat.'], 'à': ['Écris a. Puis l’accent, du haut vers la droite.', 'Write a. Then the accent, top to right.'], 'ç': ['Écris c. Puis la petite queue dessous.', 'Write c. Then the little tail below.'] };
const BASE = { 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'à': 'a', 'â': 'a', 'ù': 'u', 'û': 'u', 'ü': 'u', 'î': 'i', 'ï': 'i', 'ô': 'o', 'ç': 'c', 'É': 'E', 'È': 'E', 'Ê': 'E', 'À': 'A', 'Ç': 'C' };
export function cue(ch, lang) {
  const c = CUES[ch] || ACCENT_CUE[ch] || (BASE[ch] && CUES[BASE[ch]]);
  return c ? c[lang === 'en' ? 1 : 0] : '';
}
/** What a glyph is called on screen. */
export function label(ch) { return ch[0] === '_' ? '' : ch; }

// Words. Most come from the family's other games (Chevaliers des Étoiles, Spelling Empire);
// a few very short ones are added so that real words can be written from the second week.
const W_FR = 'il👦 tu🫵 lit🛏️ lui👉 tutu🩰 judo🥋 dodo😴 loto🎱 auto🚗 cou🦒 toit🏠 lac🏞️ coucou👋 toi🫵 cacao🍫 dico📖 total➕ ' +
  'sac🎒 jus🧃 feu🔥 jeu🎮 glace🍦 salade🥗 fille👧 tasse☕ sofa🛋️ ' +
  'lune🌙 moto🏍️ mur🧱 ami🧑‍🤝‍🧑 lama🦙 maison🏠 lion🦁 chat🐱 roi👑 main✋ train🚆 jardin🌳 matin🌅 maman👩 radis🌱 domino🀄 tomate🍅 renard🦊 souris🐭 soleil☀️ chien🐶 tir🎯 stade🏟️ gardien🧤 match🏆 mouton🐑 dent🦷 orange🍊 citron🍋 cerise🍒 girafe🦒 fraise🍓 chaise🪑 lait🥛 dragon🐉 ' +
  'but⚽ robot🤖 pomme🍎 ballon⚽ lapin🐰 bol🥣 robe👗 pile🔋 tulipe🌷 piano🎹 pirate🏴‍☠️ sapin🎄 bateau⛵ poule🐔 banane🍌 pont🌉 papa👨 koala🐨 kimono🥋 kayak🛶 poisson🐟 chameau🐫 parapluie☂️ trompette🎺 dauphin🐬 escargot🐌 tortue🐢 crocodile🐊 papillon🦋 champignon🍄 chocolat🍫 pingouin🐧 stylo🖊️ ' +
  'kiwi🥝 avion✈️ olive🫒 nez👃 taxi🚕 zoo🦓 yoyo🪀 pyjama👕 cheval🐴 vache🐄 livre📖 neige❄️ feuille🍃 fleur🌸 abeille🐝 oreille👂 montagne⛰️ grenouille🐸 cadeau🎁 ' +
  'dé🎲 fée🧚 vélo🚲 fusée🚀 île🏝️ étoile⭐ canapé🛋️ bébé👶 café☕ télé📺 école🏫 forêt🌲 garçon👦 planète🪐 fenêtre🪟 leçon📚 glaçon🧊 comète☄️ été🌞 métro🚇 zèbre🦓 équipe👕 arbitre🟨';
const W_EN = 'it👉 lit💡 cut✂️ dot⚫ out🚪 cat🐱 coat🧥 toad🐸 tail🐕 old👴 ' +
  'dog🐶 leg🦵 goal🥅 gift🎁 egg🥚 sea🌊 fog🌫️ sit🪑 yes✅ gas⛽ ' +
  'sun☀️ run🏃 hat🎩 red🔴 map🗺️ man👨 hen🐔 moon🌙 team👕 net🥅 home🏠 nose👃 time⏰ name🏷️ hot🔥 smile😀 ' +
  'big🐘 bed🛏️ top🔝 pen🖊️ cup🥤 bus🚌 pig🐷 cake🎂 bike🚲 cube🧊 like👍 make🛠️ lake🏞️ rope🪢 tube🧪 kite🪁 bone🦴 ball⚽ kick🦶 pass🤝 plane✈️ ' +
  'win🏆 box📦 five🖐️ game🎮 ride🎠 zoo🦓 fox🦊 wave🌊 yoyo🪀 water💧 castle🏰 friend🧑‍🤝‍🧑 school🏫 color🎨 island🏝️ knight🛡️ laugh😂';
function parseWords(src) {
  return src.split(/\s+/).map((tok) => {
    const m = tok.match(/^([\p{L}'’-]+)(.*)$/u);
    return m ? { text: m[1], emoji: m[2] } : null;
  }).filter((w) => w && [...w.text].every(hasGlyph));
}
export const WORDS = { fr: parseWords(W_FR), en: parseWords(W_EN) };

const S_FR_SMALL = ['le chat dort', 'il pleut', 'tu cours vite', 'la lune brille', 'papa cuisine', 'je lis un livre', 'le train arrive', 'elle lit', 'nous jouons', 'mon chien aboie', 'la poule pond', 'le soleil brille', 'je tire au but', 'le ballon roule', 'tu marques un but'];
const S_FR = ['Le chat dort.', 'Il pleut.', 'Le soleil brille.', 'Papa lit une histoire.', 'Je mange une pomme.', 'Le taxi est jaune.', 'Le cobra siffle.', 'On prend le métro.', 'Le renard est rusé.', 'Le requin nage vite.', 'Il joue du tambour.', "J'ai sept billes.", 'Bonjour monsieur !', 'Quel temps fait-il ?', 'Le téléphone sonne.', 'Je fais du judo.', 'Le ballon roule.', 'Je marque un but !', 'Quel beau tir !', 'Le bébé fait dodo.', 'Léo est mon ami.', 'En été, il fait chaud.', 'Je souffle la bougie.', 'Le ciel est bleu.'];
const S_EN_SMALL = ['the cat sat', 'i can run', 'we win', 'the sun is hot', 'a big red hat', 'my dog can sit', 'i kick the ball', 'we like the game', 'the pig is big', 'i ride my bike'];
const S_EN = ['The sun is hot.', 'I can run fast.', 'This game is fun!', 'What time is it?', 'I like to read.', 'We go by bus.', 'The dog has a bone.', 'Can we play again?', 'I ride my bike.', 'We win the game!', 'I kick the ball.', 'The soup is too hot.', 'The pig is big.', 'Yes, I can!', 'My kite flies high.', 'A fox is in the box.'];
export const SENTENCES = { fr: { small: S_FR_SMALL, full: S_FR }, en: { small: S_EN_SMALL, full: S_EN } };

function shuffle(a, rnd = Math.random) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/** Words that can be written with the letters already learnt, best first. */
export function writableWords(lang, known, { fresh = [], max = 12, seen = {}, earned = {}, accents = false } = {}) {
  const set = new Set(known);
  const out = [];
  for (const w of WORDS[lang] || []) {
    const chars = [...w.text];
    if (chars.length > max) continue;
    if (!accents && chars.some((c) => BASE[c] || c === '-' || c === "'")) continue;
    if (!chars.every((c) => set.has(c) || (accents && BASE[c] && set.has(BASE[c])))) continue;
    let score = Math.random() * 1.5;
    for (const f of fresh) if (chars.includes(f)) score += 4;
    if (!seen[w.text]) score += 2;
    if (earned[w.text]) score += 3; // the child already spelled this word in another family game
    score -= Math.abs(chars.length - Math.min(max, 5)) * 0.3;
    out.push({ ...w, score, earned: !!earned[w.text] });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** How much help each repetition gets: guide (push the ball), fade (faint model), memo (from memory). */
function plansForNew(reps, goals) {
  const fill = (first, rest) => Array.from({ length: reps }, (_, i) => (i === 0 ? first : rest));
  if (goals >= 4) return [fill('guide', 'guide'), fill('guide', 'fade'), fill('fade', 'memo'), fill('memo', 'memo')];
  if (goals === 3) return [fill('guide', 'guide'), fill('guide', 'fade'), fill('fade', 'memo')];
  if (goals === 2) return [fill('guide', 'fade'), fill('fade', 'memo')];
  return [fill('guide', 'fade')];
}
export function planForLevel(level, reps) {
  const fill = (first, rest) => Array.from({ length: reps }, (_, i) => (i === 0 ? first : rest));
  if (level >= 3) return fill('memo', 'memo');
  if (level === 2) return fill('fade', 'memo');
  return fill('guide', 'fade');
}

/**
 * One match: the list of things to do, in order. Every item ends with a goal.
 * pl: player save (g: mastery per glyph, reps, words), w/d: week and day (0-based).
 */
export function buildSession(pl, w, d, lang, earned = {}) {
  const W = WEEKS[w], day = daysOf(w, lang)[d];
  const reps = pl.reps || 3;
  const known = learnedBefore(w, d, lang);
  const letters = known.filter((c) => c[0] !== '_');
  const lvl = (c) => (pl.g[c] ? pl.g[c].l : 0);
  const items = [{ type: 'warm' }];
  const glyphItem = (ch, plan, extra = {}) => items.push({ type: 'glyph', ch, plan, ...extra });
  const review = (n, exclude = []) => {
    const pool = letters.filter((c) => !exclude.includes(c) && lvl(c) > 0);
    // weakest first, then the ones not seen for the longest time
    pool.sort((a, b) => (lvl(a) - lvl(b)) || ((pl.g[a].last || 0) - (pl.g[b].last || 0)) || (Math.random() - 0.5));
    const pick = pool.slice(0, Math.max(n * 2, n)).sort(() => Math.random() - 0.5).slice(0, n);
    for (const c of pick) glyphItem(c, planForLevel(lvl(c), reps), { review: true });
  };
  const words = (n, fresh, mode) => {
    const max = w < 7 ? 4 + Math.floor(w / 2) : 10;
    const list = writableWords(lang, [...letters, ...day.new], { fresh, max, seen: pl.words || {}, earned, accents: w >= 11 });
    for (const wd of list.slice(0, n)) items.push({ type: 'word', text: wd.text, emoji: wd.emoji, mode, earned: wd.earned });
    return Math.min(n, list.length);
  };
  const wordMode = w < 4 ? 'guide' : w < 10 ? 'fade' : 'memo';

  if (day.kind === 'learn') {
    const fam = W.fam && FAMILIES[W.fam];
    if (fam && w > 0) glyphItem(fam.move, planForLevel(Math.max(1, lvl(fam.move)), Math.min(reps, 2)), { warmup: true });
    review(day.new.length === 1 ? 4 : day.new.length === 2 ? 2 : 1, day.new);
    const goals = day.new.length === 1 ? 4 : day.new.length === 2 ? 3 : 2;
    for (const ch of day.new) plansForNew(reps, goals).forEach((plan, i) => glyphItem(ch, plan, { fresh: i === 0, step: i + 1, steps: goals }));
    if (w > 0) words(day.new.length === 1 ? 3 : 2, day.new, wordMode);
    items.push({ type: 'paper', glyphs: day.new });
  } else if (day.kind === 'review') {
    if (day.duel) {
      const [a, b] = day.duel;
      for (let k = 0; k < 2; k++) { glyphItem(a, planForLevel(Math.max(2, lvl(a)), reps), { duel: day.duel }); glyphItem(b, planForLevel(Math.max(2, lvl(b)), reps), { duel: day.duel }); }
      review(2, day.duel);
      words(3, day.duel, wordMode);
      items.push({ type: 'paper', glyphs: day.duel });
    } else {
      review(6);
      words(3, glyphsOfWeek(w, lang), wordMode);
      items.push({ type: 'paper', glyphs: glyphsOfWeek(w, lang).slice(-3) });
    }
  } else if (day.kind === 'match') {
    const week = glyphsOfWeek(w, lang).filter((c) => !['.', ',', "'", '!', '?'].includes(c));
    const pick = shuffle(week).slice(0, 6);
    for (const ch of pick) glyphItem(ch, planForLevel(Math.max(2, lvl(ch)), reps), { review: true });
    if (!pick.length) review(4);
    if (w >= 12) sentences(2); else if (w > 0) words(3, week, wordMode);
    if (w >= 3) items.push({ type: 'rafale', chars: shuffle(letters.filter((c) => LOWER.includes(c))).slice(0, 12), secs: 30 });
  } else if (day.kind === 'words') {
    review(2, day.new);
    for (const ch of day.new) plansForNew(reps, 2).forEach((plan, i) => glyphItem(ch, plan, { fresh: i === 0, step: i + 1, steps: 2 }));
    words(day.new.length ? 4 : 6, day.new.filter((c) => BASE[c]), 'memo');
    items.push({ type: 'paper', words: true });
  } else if (day.kind === 'sentences') {
    review(1);
    sentences(4, day.caps);
    items.push({ type: 'paper', sentence: true });
  } else if (day.kind === 'speed' || day.kind === 'final') {
    items.push({ type: 'rafale', chars: shuffle(letters.filter((c) => LOWER.includes(c))).slice(0, 14), secs: 30 });
    sentences(3, true);
    items.push({ type: 'rafale', chars: shuffle(letters.filter((c) => UPPER.includes(c) || DIGITS.includes(c))).slice(0, 12), secs: 30 });
    if (day.kind !== 'final') items.push({ type: 'paper', sentence: true });
  }
  function sentences(n, caps = w >= 13) {
    const pool = SENTENCES[lang][caps ? 'full' : 'small'];
    const max = w <= 12 ? 16 : w <= 13 ? 20 : 26;
    const ok = shuffle(pool.filter((s) => s.length <= max && [...s].every((c) => c === ' ' || hasGlyph(c))));
    ok.sort((a, b) => ((pl.words || {})[a] || 0) - ((pl.words || {})[b] || 0));
    for (const s of ok.slice(0, n)) items.push({ type: 'sentence', text: s, mode: 'memo' });
  }
  items.push({ type: 'final', trophy: day.kind === 'final', beaten: day.kind === 'match' || day.kind === 'final' });
  return items;
}

/** Extra time ("prolongations"): one more thing to write when the child was quick. */
export function bonusItem(pl, w, d, lang, used = []) {
  const reps = pl.reps || 3;
  const known = learnedBefore(w, d + 1, lang).filter((c) => pl.g[c] && pl.g[c].l > 0 && !used.includes(c));
  const letters = known.filter((c) => c[0] !== '_');
  if (w >= 12 && Math.random() < 0.6) {
    const pool = SENTENCES[lang][w >= 13 ? 'full' : 'small'].filter((s) => s.length <= 20 && !used.includes(s));
    if (pool.length) return { type: 'sentence', text: pool[Math.floor(Math.random() * pool.length)], mode: 'memo', bonus: true };
  }
  if (w > 0 && letters.length > 3 && Math.random() < 0.5) {
    const list = writableWords(lang, letters, { max: w < 7 ? 5 : 9, seen: pl.words || {}, accents: w >= 11 }).filter((x) => !used.includes(x.text));
    if (list.length) return { type: 'word', text: list[0].text, emoji: list[0].emoji, mode: w < 4 ? 'guide' : w < 10 ? 'fade' : 'memo', bonus: true };
  }
  const pool = (letters.length ? letters : known).slice().sort((a, b) => (pl.g[a].l - pl.g[b].l) || (Math.random() - 0.5));
  if (!pool.length) return null;
  const ch = pool[Math.floor(Math.random() * Math.min(4, pool.length))];
  return { type: 'glyph', ch, plan: planForLevel(pl.g[ch].l, reps), review: true, bonus: true };
}

/** A single free-practice item for any glyph or word. */
export function practiceItem(pl, target) {
  const reps = pl.reps || 3;
  if ([...target].length > 1 && target[0] !== '_') return { type: target.includes(' ') ? 'sentence' : 'word', text: target, emoji: '', mode: 'fade', free: true };
  const l = pl.g[target] ? pl.g[target].l : 0;
  return { type: 'glyph', ch: target, plan: l === 0 ? plansForNew(reps, 1)[0] : planForLevel(l, reps), fresh: l === 0, free: true };
}

export const ALL_GLYPHS = { lower: LOWER, upper: UPPER, digits: DIGITS };

/**
 * Spread paper missions through a match. n = how many in all (1 to 3); the last one is the photo mission.
 * Each one uses what was just written on screen: new letters five times, then three sizes, then a dictation.
 */
export function withPaper(items, n, fresh = []) {
  const out = items.slice(), isWork = (it) => ['glyph', 'word', 'sentence'].includes(it.type);
  const gest = (c) => c[0] === '_';
  const about = (list) => {
    const glyphs = [...new Set(list.filter((x) => x.type === 'glyph' && !x.warmup).map((x) => x.ch))];
    const news = glyphs.filter((c) => fresh.includes(c));
    return { news, glyphs: (news.length ? news : glyphs).slice(-2), texts: list.filter((x) => x.type === 'word' || x.type === 'sentence').map((x) => x.text) };
  };
  if (!out.some((it) => it.type === 'paper')) { // match days had none
    const a = about(out), end = out.findIndex((it) => it.type === 'final');
    const p = out.some((x) => x.type === 'sentence') ? { type: 'paper', sentence: true } : a.texts.length ? { type: 'paper', words: true } : { type: 'paper', glyphs: a.glyphs.length ? a.glyphs : ['_poteau'] };
    out.splice(end < 0 ? out.length : end, 0, p);
  }
  const work = out.map((it, i) => (isWork(it) ? i : -1)).filter((i) => i >= 0), mids = Math.max(0, Math.min(n, 3) - 1);
  if (work.length < 3) return out;
  const put = [];
  for (let k = 0; k < mids; k++) {
    const at = work[Math.min(work.length - 1, Math.round((work.length * (k + 1)) / (mids + 1)))]; // before this item
    const a = about(out.slice(k ? put[k - 1].at : 0, at)), all = about(out.slice(0, at));
    const glyphs = a.glyphs.length ? a.glyphs : all.glyphs;
    let m;
    if (k === 0) m = a.texts.length && !a.news.length ? { mission: 'copy', text: a.texts[a.texts.length - 1] } : { mission: a.news.length ? 'five' : 'sizes', glyphs };
    else if (a.texts.length) m = { mission: 'dictation', text: a.texts.filter((x) => x.length < 14)[0] || a.texts[0] };
    else m = { mission: glyphs.some(gest) ? 'sizes' : 'dictation', glyphs: glyphs.slice(0, 1) };
    if (!m.text && !(m.glyphs && m.glyphs.length)) continue;
    put.push({ at, item: { type: 'paper', mid: true, ...m } });
  }
  for (const p of put.reverse()) out.splice(p.at, 0, p.item);
  return out;
}
