# Crayon d'Or

Jeu de football en 3D pour apprendre à écrire en script (sans cursive), en français et en anglais.
Chaque série de lettres bien tracées déclenche un penalty, et le but est toujours marqué.

Jouer : https://mesnilgr.github.io/Crayon-or/

## Le programme

16 semaines, 6 matchs de 15 minutes par semaine : gestes de base, minuscules par familles de gestes,
majuscules et chiffres, mots, accents, phrases, puis vitesse. Un rythme « Turbo » le fait en 8 semaines.

## Le code

Site statique, sans étape de build. three.js vient du CDN jsDelivr.

- `js/letters.js` : le tracé de chaque lettre (ordre et sens des traits)
- `js/tracer.js` : le suivi du doigt et ses tolérances
- `js/program.js` : la saison, les mots, les phrases
- `js/pad.js` : la zone d'écriture
- `js/stadium.js`, `js/build3d.js` : le stade 3D
- `js/attack.js` : les actions de jeu, un geste par lettre
- `js/dribble.js` : l'essai « le dribble des lettres » (voir plus bas)
- `js/store.js` : la progression, gardée dans le navigateur
- `js/sheet.js` : la feuille lignée à l'écran, pour le stylet
- `js/photos.js` : le cahier de photos, gardé dans le navigateur (rien n'est envoyé)
- `js/i18n.js` : les textes FR / EN

## À l'essai : le dribble des lettres

Bouton « Essai » sur l'écran d'accueil. Une idée à tester, à côté de la saison : ici, tracer la lettre *est* l'action.

- La lettre est posée en très grand sur la pelouse vue du ciel, le but en bas de l'écran, un défenseur dans chaque creux.
- Le joueur suit le trait en direct : le `l` est une accélération, le `s` un slalom, le `o` une roulette. Au bout de la lettre, il tire.
- L'aide s'efface en trois temps : route et flèches, route pâle, plus de route (seuls les défenseurs dessinent la lettre).
- Rien ne peut rater : un trait qui ne mène nulle part ramène simplement de l'aide.
- 11 tours : `l`, `s`, `o` trois fois chacun, puis le mot « sol » deux fois (« solo » en anglais).
- L'essai n'écrit rien dans la saison ni dans l'album.

C'est un geste en grand format, pour apprendre le chemin de la lettre. L'écriture à taille réelle reste le travail
des matchs et des missions papier.

Essayer en local : `python3 -m http.server`, puis ouvrir http://localhost:8000

Tests : `node test/tracer.test.mjs`, `node test/program.test.mjs`, `node test/store.test.mjs`
