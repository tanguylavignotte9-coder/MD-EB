# Consignes pour Claude Code — MD$EB

Ce fichier est lu au début de chaque session. Il remplace les consignes répétées dans chaque prompt : **un prompt n'a qu'à dire le but de la tâche.** S'il contredit ce fichier, le prompt l'emporte pour cette tâche.

## Le projet

MD$EB est un jeu de gestion économique **multijoueur, persistant, en temps réel** (heure de Paris), pour une vingtaine d'amis, sur PC et smartphone. Le monde (villes françaises, produits en filières, habitants et entreprises PNJ) tourne en continu sur un PC Windows personnel ; les prix naissent des carnets d'ordres. Cinq piliers : tout est physique, tout est explicable, le monde vit sans nous, on gère (on ne clique pas), concurrence purement économique. Détails : [`docs/VISION.md`](docs/VISION.md).

## Documents à lire

| Pour... | Lire |
|---|---|
| Comprendre le jeu et ses principes | [`docs/VISION.md`](docs/VISION.md) |
| Trouver un fichier, comprendre le code | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| Les règles et les paramètres | [`docs/REGLES.md`](docs/REGLES.md) |
| Savoir ce qui a été décidé et pourquoi | [`docs/DECISIONS.md`](docs/DECISIONS.md) (section « Règles en vigueur » d'abord) |
| Équilibrer, lire un rapport du banc | [`docs/EQUILIBRAGE.md`](docs/EQUILIBRAGE.md), [`docs/JOURNAL-EQUILIBRAGE.md`](docs/JOURNAL-EQUILIBRAGE.md) |
| La méthode, les branches, livrer une version | [`docs/METHODE.md`](docs/METHODE.md) |
| Un mot du projet | [`docs/GLOSSAIRE.md`](docs/GLOSSAIRE.md) |
| L'index de toute la documentation | [`docs/README.md`](docs/README.md) |

## Branches et règle git

- **`main`** = stable (le PC de jeu). **`beta`** = développement, **branche de travail par défaut**.
- Travailler **directement sur `beta`** (sauf si le prompt dit autrement) : commits clairs et réguliers, en français, **poussés** au fur et à mesure. **Aucune Pull Request.**
- **Aucune autre branche ne doit rester** (ni locale ni distante). Une branche temporaire éventuelle : ramener son contenu sur `beta`, puis la supprimer en local et sur `origin`.
- On ne touche à `main` que pour **livrer une version** (fusion de `beta`, `CHANGELOG.md`, version dans `package.json`, étiquette `vX.Y.0`) ou pour un **correctif urgent** (étiquette `vX.Y.Z`, puis `main` fusionné dans `beta`), et seulement si le prompt le demande. Procédures : [`docs/METHODE.md`](docs/METHODE.md).
- Ne jamais réécrire l'historique publié (pas de `push --force` sur `main` ni `beta`).

## Règle de coût (prioritaire)

Le temps de calcul est payant.

- **Jamais** de serveur ni de simulation en temps réel « pour voir » ; aucune simulation longue.
- Le banc ne tourne qu'en **tout petit format** : quelques jours, 2 à 3 graines (`node scripts/banc.js --prereglage demo`). Les passages longs sont lancés par le propriétaire sur le PC de jeu.
- **Chaque commande a un délai court** (`timeout`) ; **aucun processus laissé en arrière-plan** à la fin d'une tâche.
- La **suite complète** (`npm test`) ne se lance qu'aux étapes clés (fin d'étape, avant de livrer) ; sinon, seulement les fichiers de test concernés : `node --disable-warning=ExperimentalWarning --test test/xxx.test.js`.
- `npm run empreinte` (≈ 30 s) vérifie qu'un changement censé ne rien changer au jeu ne change rien.

## Contraintes techniques

- PC **Windows 10/11 sans droits administrateur**, **aucune compilation native**.
- Pile **inchangée** : Node.js portable (≥ 22.13, téléchargé par `start.bat`), `node:sqlite`, `ws`. **Aucune nouvelle dépendance** sans accord explicite.
- Les lanceurs **`start.bat`, `tunnel.bat`, `restore.bat`, `banc.bat`** doivent toujours marcher en **un double-clic**.
- Serveur limité à `127.0.0.1` ; l'extérieur ne passe que par le tunnel.
- Une partie existante doit **toujours** se charger : tout changement du format de l'état augmente `VERSION_ETAT` (`server/moteur/simulation.js`) et ajoute une **migration** testée.

## Conventions

- Code **lisible par un amateur**, **commentaires en français**, noms en français (`prixVente`, `agirDistributeur`).
- **Toutes les règles dans `regles/`** : aucun chiffre de comportement dans le code, **aucune valeur de repli** (`|| 450`) ; un nouveau paramètre va dans `regles/parametres.json` avec son explication (`_commentaire` de sa section), puis `npm run schema`. Constantes techniques : `server/constantes.js`. Petites fonctions partagées : `server/utilitaires.js` (ne pas les recopier).
- Le **moteur** (`server/moteur/`) est pur et **déterministe** : ni horloge, ni disque, ni réseau, ni `Math.random` (générateur à graine, `server/aleatoire.js`).
- **Argent en centimes entiers** ; toute création ou destruction passe par `moteur/argent.js` (source ou puits). La marchandise aussi est tracée (`moteur/matiere.js`).
- Les joueurs (et les robots) agissent par **une seule porte** : `POST /api/action`, validée par `server/actions-api.js`.
- **Immersion** : aucun mot de jeu vidéo dans ce que voit un joueur (interface, infobulles, journal, notifications, erreurs, wiki) : ni « PNJ », « non-joueur », « tempérament », « socle », « robot », « agent », « graine ». Une entreprise du monde est « une entreprise », son tempérament sa « réputation ». Les noms internes du code restent ; correspondance dans [`docs/GLOSSAIRE.md`](docs/GLOSSAIRE.md) ; le test `vocabulaire-ecran` le vérifie (exceptions justifiées dans le test). Le banc et l'écran d'administration peuvent garder le vocabulaire technique.
- **Chaque valeur affichée est expliquée** (`server/explication.js`) et renvoie au wiki. Dans les pages rédigées du wiki (`docs/wiki/`), les chiffres des règles s'écrivent `{{section.parametre}}` (`{{pct:…}}`, `{{eur:…}}`, `{{hmin:…}}`) et les nombres du monde `{{structure.villes}}`, `{{structure.produits}}`... ; jamais en dur (le test `wiki-chiffres` le vérifie).
- Tests avec `node:test`, aucun fichier au-delà de 60 s ; une correction de bug vient avec un test qui le reproduit.
- La documentation fait partie de la tâche : `docs/` et le wiki sont mis à jour dans le même commit que le code qu'ils décrivent.

## Principes d'équilibrage

- On équilibre **au banc**, jamais à l'intuition ni sur la partie en cours. Un changement de règle se mesure (plusieurs graines, comparaison au passage précédent) avant d'aller dans `regles/`.
- Traiter la **cause**, pas le symptôme. Une rustine (réglage qui compense un effet) est inscrite dans l'inventaire de `docs/JOURNAL-EQUILIBRAGE.md`, avec la piste pour traiter la cause.
- **Mêmes règles pour les joueurs et les PNJ** : un PNJ ne triche pas (pas d'argent créé, pas de marchandise téléportée, mêmes coûts).
- **Aucune création d'argent cachée** : chaque source et chaque puits sont visibles, et l'identité « masse = sources − puits » doit tenir.
- Les **robots** jouent comme des joueurs prévoyants ; leurs réglages (en tête des fichiers de `server/robots/`) servent à mesurer, ce ne sont pas des règles du jeu.
- Chaque réglage modifié : entrée dans `docs/JOURNAL-EQUILIBRAGE.md` (valeur avant / après, raison, mesure) et décision dans `docs/DECISIONS.md`.
- **À la fin de chaque tour d'équilibrage**, donner la configuration du prochain passage sous forme de **bloc `mdeb-banc`** (format : `server/banc/bloc.js`, `docs/EQUILIBRAGE.md`), dans un bloc de code, prêt à coller avec le bouton « Coller une configuration » du banc (ou `node scripts/banc.js --config bloc.json`). Le bloc nomme explicitement le passage et le passage à comparer (par son nom).
- Un nettoyage ne change pas le jeu : **empreinte identique** (`npm run empreinte -- --comparer …`). Un écart d'empreinte est soit un bug, soit un changement voulu et expliqué.

## Ce qu'il faut rendre à la fin d'une tâche

Un compte rendu en français, court et vérifiable :

1. **Ce qui a été fait**, point par point du prompt (fait / pas fait / fait autrement, et pourquoi).
2. **Les commits** poussés (sur quelle branche), et l'état des branches (aucune branche en trop).
3. **Les tests** : résultat de `npm test` (nombre, durée totale, fichiers les plus lents) ou des fichiers lancés.
4. **L'empreinte** : identique, ou nouvelle valeur avec l'explication de l'écart.
5. **Les règles modifiées** (paramètre, avant → après) et les **migrations** éventuelles.
6. **La documentation et les pages du wiki** modifiées.
7. **Ce qui n'a pas pu être vérifié** ici (interface sur téléphone, `.bat` sous Windows, passages longs du banc) : une **checklist manuelle** courte pour le propriétaire.
8. Confirmation qu'**aucun processus** n'est resté en arrière-plan.
