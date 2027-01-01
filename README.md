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
- `js/desk.js` : la place de la ligne sur la tablette, pour que la main reste posée
- `js/ink.js` : les vrais tracés de l'enfant et la feuille blanche du jour
- `js/store.js` : la progression, gardée dans le navigateur
- `js/sheet.js` : la feuille lignée à l'écran, pour le stylet
- `js/photos.js` : le cahier de photos, gardé dans le navigateur (rien n'est envoyé)
- `js/i18n.js` : les textes FR / EN

## La main et la ligne

Sur tablette, une ligne courte reste immobile au milieu. Une ligne plus longue garde la lettre à écrire au centre
de l'écran, dès la première : c'est la ligne qui avance, la tranche de la main reste sur le verre. Si le stylet se
pose pendant que la ligne glisse, elle s'arrête sous lui.

## La feuille du jour

Tout ce que l'enfant écrit (matchs, entraînement, essai, feuille à l'écran) est gardé tel qu'il l'a tracé, puis
réuni sur une page A4 blanche, en noir. On la trouve dans « Parents », dans « Mes lettres > Cahier » et à la fin
d'un match. Les essais qui n'ont pas abouti n'y sont pas. Tout reste dans le navigateur de l'appareil.

## À l'essai : le dribble des lettres

Bouton « Essai » sur l'écran d'accueil. Une idée à tester, à côté de la saison : ici, tracer la lettre *est* l'action.

- La ligne d'écriture est peinte sur la pelouse vue du ciel, avec ses quatre repères (ciel, herbe, sol, terre).
  Le but est à droite : on écrit de gauche à droite, vers le but.
- Trois tailles : géant (de vrais défenseurs, le joueur suit le trait), moyen et mini (des plots).
  Le mini reprend la taille d'écriture de la saison.
- Défenseurs et plots se placent tout seuls pour chaque lettre : dans ses creux quand elle en a, sinon en slalom le long du trait.
- Un point (i, j, tréma) est une passe : un partenaire attend dessus, on le touche et il rend le ballon.
  La barre du t est une passe latérale.
- Un mot s'écrit sur une seule ligne : le ballon saute d'une lettre à la suivante, la dernière lettre déclenche le tir.
- Une phrase a un mot à choisir parmi trois, et ce mot décide du tir (canon, lucarne, ras de terre, panenka).
  Les mots changent d'une phrase à l'autre ; le point final est le tir.
- L'aide s'efface en trois temps : route et flèches, route pâle, de mémoire. Deux essais manqués la ramènent.
- Rien ne peut rater : un trait qui ne mène nulle part ramène simplement de l'aide.
- Trois parties au choix : les lettres (`l`, `i`, `t`, `s`), les mots (« tir », « passe », « but »), les phrases.
- L'essai n'écrit rien dans la saison ni dans l'album ; les tracés vont sur la feuille du jour.

Le géant sert à apprendre le chemin de la lettre, le mini à l'écrire sur les lignes.
Le travail sur feuille reste celui des missions papier.

Essayer en local : `python3 -m http.server`, puis ouvrir http://localhost:8000

Tests : `node test/tracer.test.mjs`, `node test/program.test.mjs`, `node test/store.test.mjs`, `node test/paper.test.mjs`, `node test/ink.test.mjs`
