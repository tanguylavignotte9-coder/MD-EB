# MD$EB — Audit de stabilisation de `main` (v0.6.0)

> Audit du 5 décembre 2026 sur `main`, commit `7da0486` (205 fichiers suivis, environ 24 600 lignes de JavaScript).
> But : préparer une version **V1 stable** sur `main`, avant de développer sur une branche `beta`.
> Méthode : lecture du dépôt ; analyse statique (ESLint : variables non définies ou inutilisées, clés en double, code inatteignable) ; recherche des fichiers et fonctions jamais utilisés ; recherche des constantes écrites en dur ; exécution de **tous les tests, fichier par fichier** ; comparaison du wiki et de la documentation avec le code et `regles/`.
> Non fait : je n'ai pas joué à l'interface et je n'ai pas lancé le banc en format long (tu l'as validé de ton côté).

## Synthèse

| Axe | Verdict | En bref |
|---|---|---|
| Bugs grossiers | 🟢 Aucun trouvé | 96 tests verts, sécurité solide, aucun appel à une variable inexistante. Un fichier de test dépasse son délai sur une machine modeste. |
| Code mort | 🟡 Modéré | 7 fonctions jamais appelées, 14 variables inutilisées, 5 scripts de simulation et 3 générations de robots devenus redondants avec le banc. |
| Hygiène du code | 🟠 À traiter | Environ 100 constantes de comportement écrites en dur dans le moteur, des valeurs de repli qui doublonnent `regles/`, des fonctions utilitaires recopiées dans 7 à 12 fichiers. |
| Wiki | 🟠 Partiellement à jour | Les pages récentes sont bonnes ; plusieurs pages de P1/P2 décrivent encore le monde à 12 villes et 8 produits, avec des chiffres écrits en dur. |
| Documentation GitHub | 🔴 Insuffisante pour « se suffire à elle-même » | Le README s'est empilé jalon après jalon et contient des informations périmées ; ARCHITECTURE ne couvre pas 19 modules ni 12 fichiers de règles ; il n'existe ni consignes pour Claude Code, ni journal des versions, ni description de la méthode de travail. |

## 1. Bugs

**Tests** : les 15 fichiers, lancés un par un, donnent **96 tests verts**. Mais sur une machine à 2 cœurs, `test/monde-vivant.test.js` dure plus de 120 s et il est **annulé par son délai** (le module de code annonçait 2 min 47 s pour toute la suite sur sa machine). Ce test est trop proche de sa limite : il échouera sur un PC moins rapide ou chargé. Durée totale de la suite ici : environ 8 minutes en série.

**Analyse statique (ESLint)** : aucune variable non définie côté serveur. Une anomalie :
- `server/vues-pnj.js` ligne 96 et 109 : **clé `transport` en double** dans le profil public d'une société PNJ. La seconde (la flotte) écrase la première (un booléen). Le résultat est correct par chance ; c'est à nettoyer.

**Sécurité** (vérifiée par lecture) : serveur du jeu et du banc limités à la machine locale, cookies `HttpOnly` + `SameSite=Strict`, en-têtes de sécurité (CSP, `X-Frame-Options`, `nosniff`), validation de chaque action. Rien à signaler.

**Divers** : aucun `TODO`/`FIXME`, un seul `console.log` (le journal du serveur, voulu). `.gitignore` correct : aucune donnée de partie, sauvegarde ou outil n'est versionnée.

## 2. Code mort

**Fonctions exportées jamais appelées nulle part** (ni dans le code, ni dans les tests) :

| Fonction | Fichier |
|---|---|
| `resumeFlotte` | `server/moteur/convois.js` |
| `noterAchatExport` | `server/moteur/douanes.js` |
| `villeDe` | `server/moteur/lieux.js` |
| `ajusterInitial` | `server/moteur/matiere.js` |
| `prixDetailDe` (simple alias) | `server/moteur/reseau.js` |
| `siteVivant` | `server/moteur/societes.js` |
| `coutEntretienJour` | `server/moteur/usure.js` |

Environ 80 autres fonctions sont exportées alors qu'elles ne servent qu'à l'intérieur de leur fichier. Ce n'est pas un bug, mais ça brouille ce qui fait partie de l'interface publique de chaque module.

**Variables inutilisées (14)**, dont `cagnotte` dans la migration (`server/moteur/simulation.js:183`), `lireChemin` (`simulation.js:49`), `GENRES` (`wiki.js:36`), `pasJ` (`derivation.js:124`), `etat` et `regles` dans `reseau.js`, `regles` dans `societes.js:442`, plus quelques-unes dans les tests et `scripts/simuler-p5.js`.

**Héritage des jalons, redondant avec le banc** :
- 5 scripts de simulation : `scripts/simuler.js`, `simuler-p2.js`, `-p3.js`, `-p4.js` et `-p5.js`. Les quatre premiers simulent des mondes qui n'existent plus (12 villes, robots P2…), et ils **réécrivent des fichiers de `docs/`** quand on les lance.
- 4 générations de robots **empilées** : `robots-p5.js` s'appuie sur `robots-p4.js`, qui s'appuie sur `robots-p3.js`, qui s'appuie sur `robots.js`. Ce n'est pas du code mort (le banc utilise toute la chaîne), mais les noms par jalon ne disent plus rien, et une partie de `robots.js` ne sert plus qu'à `simuler-p2` et à `test/robots.test.js`.
- 6 rapports de simulation historiques dans `docs/` (`RAPPORT-SIMULATION*.md`), mélangés avec la documentation vivante.

## 3. Hygiène du code

**Constantes de comportement écrites en dur dans le moteur.** Environ 100 occurrences dans `server/moteur/` et `server/derivation.js`, en plus de celles des robots et du serveur HTTP. Exemples :
- lissages (`0,9 / 0,1` pour le chiffre d'affaires et la marge des PNJ, `0,8 / 0,2` pour la charge des lignes, moyenne sur 72 h ou 6 h) ;
- seuils (`0,05` pour qu'un produit soit périssable, `0,03` pour qu'un site soit inactif, `20` jours d'inactivité, `1,05` / `0,98` pour la tension d'un marché) ;
- coefficients (`× 1,3` sur le prix des matériaux, `prixAmi = 0,985`, capital `× 0,6`, marge `× 0,3`, prix `× 1,25` ou `× 1,02`) ;
- montants (trésorerie d'un transporteur `1 500 000`, prix de départ de l'électricité `4000` / `10000`, `2 000 000 000`) ;
- valeurs de départ des PNJ (années `8` et `55`).

Ces valeurs pèsent sur l'équilibre, mais le banc ne peut pas les faire varier (les réglages d'essai ne touchent que `regles/`) et l'admin ne les voit pas. Elles contredisent la règle du projet selon laquelle toutes les règles sont dans `regles/`.

**Valeurs de repli qui doublonnent `regles/`** : 14 cas du type `P.rayonGroupeKm || 450`, `parametres.reseau.tresorerieInitiale || 2000000000`, `H.bougiesHebdoJours || 1095`. Si le paramètre manque, le jeu tourne silencieusement avec une valeur cachée. Il vaut mieux une seule source de vérité, et une erreur claire au démarrage si une valeur manque.

**Fonctions utilitaires recopiées** : `borner` dans 7 fichiers, la constante `H` dans 12, `J` dans 9, `euros` dans 4, `arrondi` dans 4, `pct` dans 3.

**Les tests** : délai par fichier relevé de 120 à 300 s en P4, puis redescendu à 120 s en P5. Un fichier frôle cette limite (voir §1).

## 4. Wiki (35 pages rédigées et des fiches générées)

Les fiches générées (villes, produits, recettes, sites, véhicules) sont à jour par construction. Les pages P4, P5 et une partie de P3 utilisent le système `{{paramètre}}`, qui insère les valeurs de `regles/`. Les pages anciennes, elles, sont périmées :

| Page | Problème |
|---|---|
| `marches-et-carnet.md` | « 12 villes × 8 produits = 96 marchés » et « on ne peut pas encore transporter les marchandises » (c'est P1). Le monde compte 600 marchés. |
| `le-temps.md` | L'ordre de calcul cite seulement « pétrole, carburant, céréales et bois, farine et planches, pain et meubles ». |
| `le-transport.md` | « Les camions-citernes transportent les liquides (pétrole, carburant) » : oublie le lait et la citerne alimentaire ; ne mentionne pas la benne. |
| `l-immobilier.md` | « un par étape des trois filières » (il y en a 12). |
| `nouveautes.md` | Annonce « masse monétaire stabilisée » en v0.5, ce que le rapport P5 n'a pas atteint. |
| `marches-et-carnet.md`, `les-employes.md`, `fonder-une-entreprise.md`, `patrimoine-et-compte.md`, `les-filieres.md`… | Taxe (0,3 %), salaire (110 €), capital (100 000 €) écrits en dur au lieu de `{{…}}` : exacts aujourd'hui, faux au premier réglage modifié. |

Environ 15 pages contiennent des chiffres écrits en dur (jusqu'à 10 par page) sans aucun `{{…}}`. Le test `wiki-liens` vérifie les liens, pas l'exactitude des chiffres.

## 5. Documentation GitHub

Objectif : qu'une personne (ou un Claude Code dans un nouveau chat) comprenne tout le projet **depuis le dépôt seul**.

| Document | État |
|---|---|
| `README.md` | Empilement des jalons (« Jalon actuel : P5 », alors que c'est P6) ; paragraphe de migration périmé (« donne un monde P4 neuf ») ; tableau des règles qui liste 5 fichiers sur 17 ; commandes `simuler-p5` avant `p4` ; la section Documentation **ne cite pas VISION.md**, ni les rapports P4/P5, ni le rapport de démonstration du banc. |
| `docs/VISION.md` | Bon, mais la feuille de route s'arrête à P5 (rien sur P6, V1, beta) et annonce une « masse monétaire stabilisée » non atteinte. |
| `docs/ARCHITECTURE.md` | 19 modules absents (tout `server/banc/`, `regles.js`, `explication.js`, `aleatoire.js`, `temps-paris.js`, `simulation-acceleree.js`, `robots-p4/p5`) ; 12 fichiers de `regles/` non décrits ; la liste des scripts s'arrête à `simuler-p3`. |
| `docs/DECISIONS.md` | Complet (450 lignes), mais purement chronologique et sans sommaire : difficile de trouver « la règle actuelle sur X ». |
| `docs/ADMIN.md`, `docs/EQUILIBRAGE.md`, `docs/JOURNAL-EQUILIBRAGE.md` | Bons et à jour. L'inventaire des rustines est très utile. |
| Manquants | Des **consignes pour Claude Code** à la racine (règles git, règle de coût, contraintes techniques, conventions, principes d'équilibrage), aujourd'hui répétées dans chaque prompt ; un **journal des versions** (`CHANGELOG.md`) ; la **méthode de travail** (ping-pong, prompts, boucle d'équilibrage, branches) ; un **index de la documentation** ; un **glossaire** (PNJ, socle, négociant, lot, convoi, rustine, graine…) ; une **référence des fichiers de `regles/`**. |

## 6. Recommandations pour la V1

1. **Ne rien ajouter au jeu.** La V1 = le jeu actuel, nettoyé, documenté et étiqueté (`v1.0.0`). L'équilibrage se poursuivra avec le banc sur `beta`.
2. **Utiliser le déterminisme comme filet de sécurité.** Avant tout nettoyage, enregistrer l'empreinte des résultats du banc (petit format, plusieurs graines). Après le nettoyage, l'empreinte doit être **identique bit pour bit** : le nettoyage ne doit pas changer le jeu. Toute différence est soit un bug à corriger, soit un écart justifié et documenté.
3. **Externaliser les constantes de comportement** dans `regles/parametres.json`, avec la valeur actuelle exacte (donc sans effet sur le jeu), et supprimer les valeurs de repli.
4. **Mettre le wiki à jour** et passer les chiffres en `{{…}}`.
5. **Réécrire la documentation** pour qu'elle se suffise à elle-même, y compris un `CLAUDE.md` qui rendra les futurs prompts beaucoup plus courts.
6. **Créer la branche `beta`** après l'étiquette `v1.0.0`, et documenter la stratégie de branches.
