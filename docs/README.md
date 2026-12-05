# Documentation de MD$EB

Tout ce qu'il faut pour comprendre, faire tourner et faire évoluer le jeu, **depuis le dépôt seul**.

## Pour commencer

| Document | Pour qui | Contenu |
|---|---|---|
| [`../README.md`](../README.md) | tout le monde | Ce qu'est le jeu, installation en un clic, jouer avec des amis, sauvegardes, mise à jour, branches |
| [`VISION.md`](VISION.md) | tout le monde | Le pitch, les 5 piliers, le monde, l'économie, la feuille de route |
| [`GLOSSAIRE.md`](GLOSSAIRE.md) | tout le monde | Les mots du projet (PNJ, socle, négociant, lot, rustine, graine...) |
| [`../CHANGELOG.md`](../CHANGELOG.md) | tout le monde | Ce qui a changé à chaque version |

## Faire tourner le jeu

| Document | Contenu |
|---|---|
| [`ADMIN.md`](ADMIN.md) | Guide de l'administrateur : faire tourner le serveur des mois, écran Admin, réglages en direct, sauvegardes, adresse fixe du tunnel |
| [`EQUILIBRAGE.md`](EQUILIBRAGE.md) | Le banc d'équilibrage : lancer, configurer, lire un rapport, méthode |
| [`JOURNAL-EQUILIBRAGE.md`](JOURNAL-EQUILIBRAGE.md) | Registre des changements d'équilibrage et inventaire des rustines |

## Développer

| Document | Contenu |
|---|---|
| [`../CLAUDE.md`](../CLAUDE.md) | Consignes permanentes : branches, règle git, règle de coût, contraintes, conventions, principes d'équilibrage, compte rendu |
| [`METHODE.md`](METHODE.md) | Méthode de travail : ping-pong, prompts, branches `main` / `beta`, livrer une version, correctif urgent, empreinte, boucle d'équilibrage, tests |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Pile technique, dossiers, chaque module du moteur, du serveur, du banc et des robots, déroulé d'un pas, sécurité |
| [`REGLES.md`](REGLES.md) | Les 17 fichiers de `regles/`, les sections des paramètres, la vérification au démarrage, comment modifier une règle |
| [`DECISIONS.md`](DECISIONS.md) | Les décisions de conception : règles en vigueur, puis jalon par jalon |

## Le wiki du jeu

[`wiki/`](wiki/) contient les pages rédigées à la main (Markdown), lues aussi dans le jeu (onglet **Wiki**). Les fiches des villes, produits, recettes, sites, véhicules, événements et la page des paramètres sont **générées** depuis `regles/` par `server/wiki.js`. Dans les pages rédigées, les chiffres viennent des règles : `{{section.parametre}}`, `{{structure.villes}}`...

## Archives

[`historique/`](historique/) garde ce qui ne bouge plus : rapports de simulation des jalons P2 à P5, rapport de démonstration du banc (P6), audit de la v0.6 (`AUDIT-V1.md`), empreintes de référence (`empreinte-v0.6.txt`).
