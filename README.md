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
- `js/store.js` : la progression, gardée dans le navigateur
- `js/sheet.js` : la feuille lignée à l'écran, pour le stylet
- `js/photos.js` : le cahier de photos, gardé dans le navigateur (rien n'est envoyé)
- `js/i18n.js` : les textes FR / EN

Essayer en local : `python3 -m http.server`, puis ouvrir http://localhost:8000

Tests : `node test/tracer.test.mjs`, `node test/program.test.mjs`, `node test/store.test.mjs`
