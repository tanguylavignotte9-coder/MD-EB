# Méthode de travail

Comment le projet avance : qui fait quoi, comment on livre, comment on équilibre sans casser.

## 1. Le ping-pong

- **Conception** : dans un projet Claude (conversation), avec le propriétaire du jeu. On y discute la vision, on y lit les rapports du banc, on y écrit les **prompts** de développement.
- **Code** : Claude Code, sur ce dépôt, exécute un prompt de bout en bout (code, tests, documentation, commits) et rend un compte rendu.
- **Le dépôt se suffit à lui-même** : un nouveau chat (conception ou code) doit pouvoir tout comprendre depuis le dépôt. Les consignes permanentes sont dans [`CLAUDE.md`](../CLAUDE.md) ; un prompt n'a pas à les répéter.

## 2. Un prompt = un jalon

Un jalon (P1 à P6, puis V1, puis les versions suivantes) livre un **jeu jouable**. Un bon prompt dit :

- le but et ce qu'on doit pouvoir faire à la fin ;
- le périmètre (ce qui est dedans, ce qui est **dehors**) ;
- les critères de réussite vérifiables (tests, objectifs du banc, empreinte) ;
- ce qu'il faut rendre à la fin (voir `CLAUDE.md`, « Ce qu'il faut rendre »).

Les décisions prises pendant un jalon sont écrites dans [`DECISIONS.md`](DECISIONS.md) ; ce qui change pour les joueurs dans [`CHANGELOG.md`](../CHANGELOG.md) et la page « Nouveautés » du wiki.

## 3. Les branches

| Branche | Rôle | Qui y travaille |
|---|---|---|
| `main` | **Stable.** Ce qui tourne sur le PC de jeu. Chaque version livrée y porte une étiquette (`v1.0.0`, `v1.1.0`...). | Seulement pour livrer une version, ou pour un correctif urgent. |
| `beta` | **Développement**, par défaut. Les jalons s'y font, commit après commit, sans Pull Request. | Claude Code, à chaque prompt (sauf mention contraire). |

Aucune autre branche ne reste dans le dépôt. Une branche temporaire éventuelle est ramenée dans `beta` (ou `main`) puis supprimée, en local et sur GitHub.

### Livrer une version (beta → main)

Quand `beta` est prête (tous les tests verts, rapport du banc lu et accepté) :

1. sur `beta` : mettre à jour `CHANGELOG.md` (nouvelle section), la page wiki « Nouveautés » et le numéro de version dans `package.json` (ex. `1.1.0`) ; commiter ;
2. fusionner `beta` dans `main` :
   ```
   git checkout main
   git merge --no-ff beta
   ```
3. relancer la suite de tests sur `main` ;
4. étiqueter et pousser :
   ```
   git tag -a v1.1.0 -m "Version 1.1.0"
   git push origin main v1.1.0
   ```
5. revenir sur `beta` pour la suite : `git checkout beta`.

### Correctif urgent (sur main)

Un bug bloquant sur la partie en cours, qui ne peut pas attendre la prochaine version :

1. corriger **directement sur `main`**, avec un test qui reproduit le bug ;
2. mettre à jour `CHANGELOG.md` et la version (`1.0.0` → `1.0.1`) ; étiqueter `v1.0.1` et pousser `main` et l'étiquette ;
3. **reporter le correctif dans `beta`** : `git checkout beta`, `git merge main`, pousser `beta`.

### Le PC de jeu

Le PC de jeu suit `main` (voir le README, « Mettre à jour le jeu », pour passer d'une branche à l'autre). On n'y installe `beta` que pour un essai, partie sauvegardée au préalable : une version de `beta` peut migrer la partie vers un format que `main` ne sait pas encore lire.

## 4. Le filet de sécurité : l'empreinte

Le moteur est **déterministe** : même code, mêmes règles, même graine ⇒ mêmes résultats, au bit près. `npm run empreinte` fait tourner cinq petites simulations de référence (10 jours, robots, événements) et résume leurs résultats en une empreinte. L'empreinte de chaque version est gardée dans `docs/historique/` (ex. `empreinte-v0.6.txt`).

- **Un nettoyage, une réorganisation, une documentation** ne doivent **pas** changer l'empreinte :
  `npm run -s empreinte -- --comparer docs/historique/empreinte-v0.6.txt` doit répondre « IDENTIQUE ».
- **Un changement de règle ou de comportement** change l'empreinte : c'est attendu, et on l'écrit dans le compte rendu (et dans `DECISIONS.md`) ; on enregistre la nouvelle référence avec `--ecrire`.

## 5. La boucle d'équilibrage

L'équilibre se règle **au banc**, jamais à l'intuition ni sur la partie en cours (mode d'emploi : [`EQUILIBRAGE.md`](EQUILIBRAGE.md)) :

1. lire le rapport du banc : quels objectifs ne sont pas atteints, hors événement / pendant / récupération ;
2. chercher la **cause** (diagnostics du rapport), pas le symptôme ;
3. proposer une modification de règle, l'essayer au banc en **réglage d'essai** (sans toucher à `regles/`), comparer au passage précédent ;
4. si c'est mieux sans rien casser : écrire la valeur dans `regles/`, l'entrée dans [`JOURNAL-EQUILIBRAGE.md`](JOURNAL-EQUILIBRAGE.md), la raison dans `DECISIONS.md`.

Les **passages longs** (90 jours et plus, plusieurs graines) tournent sur le PC de jeu, lancés par le propriétaire. Claude Code ne lance le banc qu'en tout petit format (quelques jours, 2 à 3 graines) : voir la règle de coût dans `CLAUDE.md`.

## 6. Les tests

- `npm test` lance toute la suite (en parallèle, quelques minutes) ; aucun fichier de test ne doit dépasser 60 s (délai fixé à 120 s par fichier).
- Pendant le travail, on ne lance que les fichiers concernés : `node --test test/regles.test.js`.
- Les tests ne font jamais tourner le monde en temps réel : l'horloge est injectable, les jours sont simulés en accéléré.
- Les tests de documentation (`wiki-liens`, `wiki-chiffres`, `docs-liens`) vérifient les liens et les chiffres : la documentation fait partie du produit.
