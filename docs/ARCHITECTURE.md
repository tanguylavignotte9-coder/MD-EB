# Architecture de MD$EB

## Contraintes de départ

- PC Windows 10/11 **sans droits administrateur** et **sans compilation native**.
- Lancement par double-clic, jeu accessible depuis un smartphone via un tunnel.
- Code lisible par un amateur, commenté en français ; règles du jeu dans des fichiers de données.
- Sobriété : rien ne tourne pour rien, ni en production ni pendant les tests.

## Choix de la pile technique

| Choix | Pourquoi |
|---|---|
| **Node.js portable** (zip officiel téléchargé dans `tools/`, empreinte SHA-256 vérifiée) | Un seul exécutable, sans installation ni droits admin. Même langage (JavaScript) côté serveur et navigateur : un amateur n'a qu'un langage à lire. |
| **`node:sqlite`** (intégré à Node ≥ 22.13) | Base SQLite **sans module natif à compiler** (le point faible habituel sous Windows). Transactions atomiques, mode WAL, `VACUUM INTO` pour des sauvegardes cohérentes à chaud. |
| **`ws`** (seule dépendance, 100 % JavaScript) | WebSocket pour pousser l'horloge et les mises à jour de marché aux navigateurs. |
| **Aucun framework web, aucun outil de build** | Serveur HTTP de Node + modules ES natifs du navigateur. Pas de `node_modules` géant, pas d'étape de compilation : on modifie un fichier, on relance, c'est tout. |
| **Tests avec `node:test`** | Intégré à Node, aucune dépendance de test. |
| **`cloudflared` quick tunnel** | Gratuit, sans compte, sans ouvrir de port sur la box ; l'exécutable est portable. |

## Organisation des dossiers

```
start.bat / tunnel.bat / restore.bat / banc.bat   lanceurs (appellent les scripts PowerShell)
scripts/        start.ps1 (relance après plantage), tunnel.ps1 (rapide ou fixe), restore.ps1, commun.ps1,
                simuler.js, simuler-p2.js, simuler-p3.js
regles/         toutes les règles du jeu (JSON)
server/         le serveur
  moteur/       le cœur de la simulation, sans aucune entrée/sortie
  banc/         le banc d'équilibrage (P6) : configuration, exécution parallèle, analyse, rapport, interface locale
equilibrage/    configs/ (préréglages versionnés) ; rapports/ et configurations personnelles — non versionnés
public/         l'application web (HTML, CSS, modules JS)
docs/wiki/      pages du wiki écrites à la main (Markdown)
test/           tests automatiques
data/           la partie (SQLite) — non versionné
backups/        sauvegardes — non versionné
logs/           journal du serveur, taille bornée — non versionné
tools/          Node portable, cloudflared — non versionné
```

## Le moteur (`server/moteur/`)

Le moteur est **pur** : il ne lit ni l'heure, ni le disque, ni le réseau. Il reçoit un état et un instant, et calcule.

- **Pas fixe de 5 minutes**, aligné sur l'heure (0 h 00, 0 h 05…). `Simulation.avancerJusqua(t)` exécute tous les pas manquants jusqu'à `t`. C'est la même fonction qui sert :
  - en production, une fois toutes les 5 minutes ;
  - au **rattrapage** après un arrêt (par lots, avec un plafond de 60 jours) ;
  - aux **tests et simulations accélérées** (30 jours ≈ 4 s).
- **Déterministe** : le hasard vient d'un générateur à graine (mulberry32) dont l'état est sauvegardé. Même état + même instant ⇒ même résultat.
- **Horloge injectable** : l'application reçoit une fonction `maintenant()`. Les tests passent une horloge factice qu'ils avancent à volonté.
- **Argent en centimes entiers** : aucune erreur d'arrondi. Toute création ou destruction d'argent passe par `moteur/argent.js` et est rangée dans une catégorie de **source** ou de **puits**. L'identité *masse monétaire = sources − puits* est vérifiée par les tests.

| Module | Rôle |
|---|---|
| `carnet.js` | carnet d'ordres d'un marché : priorité prix puis ancienneté, exécution au prix de l'ordre déjà présent |
| `ordres.js` | passer/annuler un ordre, réserver l'argent ou le stock, régler les échanges, taxe, bougies |
| `producteurs.js` | producteurs PNJ : coût, prix demandé selon le stock, production, achats d'intrants, dividendes |
| `population.js` | habitants : besoins selon l'heure et le jour, pouvoir d'achat, ordres d'achat par tranches |
| `argent.js` | grand livre des sources et puits |
| `simulation.js` | création du monde, enchaînement des pas, joueurs, migrations des parties (versions 1 → 4) |
| `entreprises.js` | entreprises de joueurs : capital, apports, dividendes, découvert, intérêts, cessation |
| `lieux.js` | stock physique d'un site ou d'un véhicule (quantités, valeurs, réservations, capacité t/m³) |
| `immobilier.js` | emplacements, achat/location, construction en temps réel |
| `production.js` | production des sites (recettes, employés, salaires, énergie) |
| `transport.js` | véhicules, trajets pas à pas, pauses et repos, carburant, usure, révisions, navettes |
| `fret.js` | bourse de fret : offres PNJ et joueurs, acceptation, livraison, retards |
| `automatisation.js` | règles permanentes d'achat/vente, ventes forcées en cessation |
| `compta.js` | écritures comptables, postes, analytique (site, véhicule, produit), bilan |
| `actions.js` | toutes les actions d'un joueur (point d'entrée unique, vérifie la propriété) |
| `effets.js` | P3 : facteurs des saisons et des événements (demande, production, coûts, cours, transport), avec leur explication |
| `evenements.js` | P3 : tirage déterministe des événements, rumeurs, programmation et annulation par l'admin |
| `actus.js` | P3 : journal économique (articles générés) |
| `concurrents.js` | P3 : entreprises PNJ concurrentes (création selon la marge, gestion, retrait) |
| `liquidation.js` | P3 : faillite et fermeture (stocks vendus, biens revendus, dettes remboursées puis effacées) |
| `cessions.js` | P3 : marché de l'occasion (revente à un PNJ ou à un joueur) |
| `valorisation.js` | P3 : valeur prudente des stocks pour le patrimoine et le classement |
| `distribution.js` | P4 : négociants PNJ (achat dans une autre ville, lots sur la bourse de fret, revente) |
| `douanes.js` | P4 : ports et postes frontière, seul passage avec l'étranger (importations, exportations) |
| `convois.js` | P4 : transporteurs PNJ (convois qui paient carburant, chauffeurs, location, durée réelle) |
| `reseau.js` | P4 : réseau électrique (ordre d'appel des centrales, capacité par ville, pertes, prix horaire) |
| `matiere.js` | P4 : bilan matière (stock initial + production + importations − consommation − exportations − pertes = stock final) |
| `usure.js`, `entretien.js` | P5 : usure des sites (joueurs et PNJ), rendement, entretien par tranches (matériaux + main-d'œuvre), règles d'achat des matériaux |
| `pnj-sites.js` | P5 : vie d'un établissement PNJ (usure, entretien, chantiers, liquidation, frais fixes) |
| `societes.js` | P5 : sociétés PNJ (identité, tempérament, journal), zones industrielles et emplacements réservés, revue quotidienne (tension, fermetures, reprises, réactions aux voisins, investissements), fournisseurs de secours |
| `convois.js`, `reseau.js` | P5 (réécrits) : flottes par groupes de véhicules identiques, occasion PNJ ; lignes à haute tension (Dijkstra par paire de villes, capacité par ligne et par pas, pertes, péage, prix de gros par ville, gestionnaire qui entretient et renforce) |

**P5 — pas de nouvelle dépendance.** Tout reste en Node portable, `node:sqlite` et `ws`. Les sociétés PNJ, les lignes et les flottes sont des structures JSON dans l'état (version 5, migration `migrerV4`) ; les contenus (tempéraments, identités, lignes) sont dans `regles/`. Coût proportionnel à l'activité : les flottes sont **groupées** (un groupe de n véhicules identiques coûte n fois un véhicule mais se calcule une fois), les revues PNJ sont **quotidiennes** (10 h), les lignes ne sont recalculées que quand une ville tire du courant. Les vues publiques sont dans `server/vues-pnj.js`.

**P4 — le monde dérivé des règles.** `server/derivation.js` calcule une fois, au chargement de `regles/`, tout le monde PNJ : établissements de chaque ville (socle), leur production (demande nationale répartie, des produits finis vers l'amont), négociants des villes déficitaires et leurs sources, douanes, transporteurs, prix de départ. Ajouter une ville ou un produit = modifier les JSON. Les agents « horaires » (négociants, douanes, transporteurs) n'agissent qu'à l'heure pile : c'est ce qui garde un pas sous 5 ms malgré ~600 agents.

## Le serveur (`server/`)

P4 : `indicateurs.js` fournit aussi `/api/marches` (les ~600 marchés en liste compacte, filtrée sur le téléphone) et `/api/filieres` (chaînes de produits et sites débutants, générés depuis les règles). Aucune nouvelle dépendance.


- `application.js` assemble tout : charge la partie (ou la crée), rattrape le temps perdu, puis **programme un seul minuteur jusqu'au prochain pas** (pas de boucle active). Après chaque pas : écriture en base dans une transaction, diffusion d'un court message aux navigateurs connectés.
- `stockage.js` : SQLite. L'état de la simulation est un document JSON ; l'historique (bougies horaires, échanges des joueurs, flux journaliers) est dans des tables.
- `indicateurs.js` : transforme l'état en valeurs **expliquées** (format standard ci-dessous).
- `serveur-http.js` : API JSON + fichiers statiques (liste blanche du dossier `public/`). `temps-reel.js` : WebSocket.
- `comptes.js`, `securite.js` : comptes, sessions, limites.
- `wiki.js`, `markdown.js` : wiki (pages écrites + pages générées depuis `regles/`), recherche.
- `sauvegardes.js` : sauvegarde quotidienne et au démarrage, rotation.
- `actions-api.js` : schéma de chaque action (types, bornes) — toute requête `POST /api/action` est validée ici avant d'atteindre le moteur.
- `vues-entreprises.js` : écrans Entreprises, Logistique, Finances et carte, sous forme de valeurs expliquées.
- `robots.js` : joueurs-robots pour les simulations ; ils passent par la même validation que le navigateur. `robots-p3.js` : les 20 robots de la simulation de 90 jours.
- `social.js` (P3) : classements, profils publics, palmarès, messagerie.
- `administration.js` (P3) : écran d'administration (santé, réglages en direct, événements, comptes, sauvegardes, restauration, remise à zéro, annonce). Le droit d'administrateur est vérifié par `serveur-http.js` sur **chaque** requête `/api/admin/*`.
- `journal-fichier.js` (P3) : journal du serveur dans `logs/`, avec rotation (taille bornée).

### P3 : tenir des mois

- L'état du monde (document JSON) a une taille **bornée** : listes plafonnées (journal, notifications, échanges récents, événements terminés). Les historiques sont dans des tables **compactées** chaque nuit (`stockage.compacter`, durées dans `parametres.historique`), `VACUUM` le dimanche.
- `main.js` sort avec le code 1 sur une erreur imprévue ; `scripts/start.ps1` relance alors le serveur (au plus 5 fois en 10 minutes).
- Les réglages de l'admin sont stockés dans l'état et appliqués par-dessus `regles/` au prochain pas.

Nouvelles vues du navigateur : `journal.js`, `classement.js` (et profils publics), `messages.js`, `occasion.js`, `admin.js`.

### P2 : un seul point d'entrée pour agir

Le navigateur envoie `POST /api/action` avec `{ action, ...paramètres }`. Le serveur valide le corps (schéma), applique la limite d'actions par minute, puis le moteur vérifie que l'entreprise, le site ou le véhicule visé **appartient au joueur** connecté. Aucune nouvelle dépendance : toujours Node, `node:sqlite` et `ws`.

### Format standard d'une valeur expliquée

```json
{ "v": 2.81, "u": "€/kg", "d": "Prix du pain à Paris",
  "l": [ { "t": "Dernier échange", "v": 2.81, "u": "€/kg" }, { "t": "…", "o": "+" } ],
  "w": "origine-des-prix" }
```

`v` valeur, `u` unité, `d` description, `l` lignes de détail (texte, valeur, unité, opérateur), `w` page du wiki. Le navigateur a **un seul composant d'infobulle** pour toutes ces valeurs (survol sur PC, toucher sur mobile).

## Sécurité

- Le serveur écoute sur `127.0.0.1` uniquement ; l'accès extérieur passe exclusivement par le tunnel.
- Mots de passe hachés avec **scrypt** (sel aléatoire) ; jetons de session aléatoires, stockés hachés (SHA-256), cookie `HttpOnly`, `SameSite=Strict`, `Secure` derrière le tunnel.
- Requêtes POST : en-tête `X-MDEB` obligatoire et contrôle de l'origine (protection CSRF).
- Limitation des tentatives (connexion, inscription, ordres) par adresse IP et par compte.
- Toutes les entrées sont validées côté serveur (types, bornes, listes autorisées).
- Fichiers servis : uniquement ceux du dossier `public/`, chemins normalisés ; **aucun accès aux autres fichiers du PC**.
- En-têtes de sécurité : CSP stricte (pas de script ni de style en ligne), `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`.
- Le HTML du wiki est produit par le serveur avec échappement systématique.

## Sobriété (coût)

- Un pas toutes les 5 minutes, calculé en quelques millisecondes ; entre deux pas, le serveur dort.
- Les navigateurs reçoivent un message par pas et rechargent uniquement l'écran affiché (avec un délai minimal).
- Historique compacté en bougies horaires ; seuls les 30 derniers échanges par marché sont gardés en mémoire.
- Tests et simulations entièrement accélérés : `npm test` dure environ 30 secondes et n'ouvre de serveur que le temps d'un test, sur un port aléatoire, arrêté aussitôt.
