# Architecture de MD$EB

Ce document décrit **tout le code** : la pile technique, les dossiers, chaque module, et le déroulé d'un pas de simulation. Les règles du jeu (données) sont décrites dans [REGLES.md](REGLES.md) ; les mots du projet dans [GLOSSAIRE.md](GLOSSAIRE.md).

## Contraintes de départ

- PC Windows 10/11 **sans droits administrateur** et **sans compilation native**.
- Lancement par double-clic, jeu accessible depuis un smartphone via un tunnel.
- Code lisible par un amateur, commenté en français ; règles du jeu dans des fichiers de données.
- Sobriété : rien ne tourne pour rien, ni en production ni pendant les tests.

## Pile technique

| Choix | Pourquoi |
|---|---|
| **Node.js portable** (zip officiel téléchargé dans `tools/`, empreinte SHA-256 vérifiée) | Un seul exécutable, sans installation ni droits admin. Même langage (JavaScript) côté serveur et navigateur : un amateur n'a qu'un langage à lire. |
| **`node:sqlite`** (intégré à Node ≥ 22.13) | Base SQLite **sans module natif à compiler**. Transactions atomiques, mode WAL, `VACUUM INTO` pour des sauvegardes cohérentes à chaud. |
| **`ws`** (seule dépendance, 100 % JavaScript) | WebSocket pour pousser l'horloge et les mises à jour aux navigateurs. |
| **Aucun framework web, aucun outil de build** | Serveur HTTP de Node + modules ES natifs du navigateur. On modifie un fichier, on relance, c'est tout. |
| **Tests avec `node:test`** | Intégré à Node, aucune dépendance de test. |
| **`cloudflared` quick tunnel** | Gratuit, sans compte, sans ouvrir de port sur la box ; l'exécutable est portable. |
| **`worker_threads`** (intégré à Node) | Le banc d'équilibrage calcule plusieurs simulations en parallèle, une par cœur. |

## Dossiers

```
start.bat, tunnel.bat, restore.bat, banc.bat   lanceurs (appellent les scripts PowerShell de scripts/)
CLAUDE.md, CHANGELOG.md, README.md             consignes de développement, journal des versions, présentation
scripts/
  start.ps1        télécharge Node portable, installe ws, lance le serveur, le relance après un plantage
  tunnel.ps1       télécharge cloudflared, ouvre le tunnel (rapide ou à adresse fixe)
  restore.ps1      restaure une sauvegarde
  banc.ps1         lance l'interface du banc
  commun.ps1       fonctions partagées des scripts PowerShell (Node portable, port, messages)
  banc.js          banc d'équilibrage en ligne de commande (et serveur de son interface)
  empreinte.js     empreinte des simulations de référence (npm run empreinte)
  schema-parametres.js  régénère server/schema-parametres.json (npm run schema)
regles/            toutes les règles du jeu (JSON commentés, voir REGLES.md)
server/            le serveur
  moteur/          le cœur de la simulation, pur et déterministe
  banc/            le banc d'équilibrage (et banc/interface/ : sa page web)
  robots/          les joueurs-robots du banc et des tests
public/            l'application web (index.html, css/, js/, js/vues/)
docs/              documentation ; docs/wiki/ = pages rédigées du wiki ; docs/historique/ = archives
test/              tests automatiques (node:test) ; test/fixtures/ = parties anciennes pour les migrations
equilibrage/       configs/ (préréglages du banc, versionnés) ; rapports/ — non versionné
data/              la partie (SQLite) — non versionné
backups/           sauvegardes — non versionné
logs/              journal du serveur, taille bornée — non versionné
tools/             Node portable, cloudflared — non versionné
```

## Principes du moteur (`server/moteur/`)

Le moteur est **pur** : il ne lit ni l'heure, ni le disque, ni le réseau. Il reçoit un état et un instant, et calcule.

- **Pas fixe de 5 minutes** (`temps.pasMinutes`), aligné sur l'heure. `Simulation.avancerJusqua(t)` exécute tous les pas manquants jusqu'à `t` : c'est la même fonction en production (un pas toutes les 5 minutes), au **rattrapage** après un arrêt (par lots, plafonné) et dans les **tests et le banc** (en accéléré).
- **Déterministe** : le hasard vient d'un générateur à graine (`server/aleatoire.js`, mulberry32) dont l'état est sauvegardé. Même état + même instant ⇒ même résultat. C'est ce qui permet l'**empreinte** (`npm run empreinte`).
- **Horloge injectable** : l'application reçoit une fonction `maintenant()` ; les tests passent une horloge factice.
- **Argent en centimes entiers**. Toute création ou destruction passe par `argent.js` et est rangée dans une catégorie de **source** ou de **puits** : l'identité *masse monétaire = sources − puits* est vérifiée par les tests et par le banc. La marchandise est tracée de la même façon (`matiere.js`).
- **L'état** est un document JSON (version `VERSION_ETAT` = 5). Quand son format change, la version augmente et une **migration** (`simulation.js`, `migrerV1` à `migrerV4`) transforme une partie ancienne au démarrage.

### Déroulé d'un pas (`Simulation.executerPas`)

1. **Changement de jour** (heure de Paris) : archive des compteurs journaliers, accise reversée, nouveau jour des habitants, des PNJ, du réseau, des entreprises (charges, amortissements, comptabilité).
2. **Événements** : débuts, fins, rumeurs. **Une fois par heure** : concurrents PNJ, liquidations, cessions, chronique du journal, revue quotidienne des sociétés PNJ (à `pnj.heureRevue`), revue du réseau électrique.
3. **Cours mondiaux** (conjoncture).
4. Les habitants et les PNJ **retirent leurs ordres** du pas précédent (les PNJ « horaires » — comptoirs de négoce, douanes, transporteurs — seulement à l'heure pile).
5. **Réseau électrique** : prix de l'heure, puissance des centrales ; puis les **établissements PNJ** agissent de l'amont vers l'aval (achats d'intrants, production, ventes).
6. À l'heure pile : **douanes**, **comptoirs de négoce** (et la vie de leur dépôt : usure, loyer, frais, électricité), **transporteurs PNJ**, gestionnaire du réseau.
7. Les **habitants** de chaque ville achètent ce qui est en vente dans leur ville.
8. Les **entreprises des joueurs** (véhicules, sites, salaires, règles automatiques), clôture du réseau, **convois PNJ**, **bourse de fret**.

Les ordres des joueurs, eux, sont exécutés **immédiatement**, à tout moment (`Simulation.action`).

### Modules du moteur

| Module | Rôle |
|---|---|
| `simulation.js` | Création du monde, enchaînement des pas, joueurs, capital de départ, migrations des parties |
| `carnet.js` | Carnet d'ordres d'un marché : priorité prix puis ancienneté, exécution au prix de l'ordre déjà présent |
| `ordres.js` | Passer, annuler, régler les ordres de tous les agents ; réservation de l'argent et du stock ; taxe ; bougies |
| `argent.js` | Grand livre des sources et puits ; changement de jour des compteurs |
| `matiere.js` | Bilan matière (stock initial + production + importations − consommation − exportations − pertes = stock final) |
| `population.js` | Habitants : besoins selon l'heure et le jour, pouvoir d'achat, ordres d'achat par tranches |
| `producteurs.js` | Établissements PNJ : coût, prix selon le stock, production, achats d'intrants, trésorerie, dividendes |
| `pnj-sites.js` | Vie d'un établissement PNJ : usure, entretien, loyer de ses emplacements, chantiers, agrandissements, fermeture |
| `societes.js` | Sociétés PNJ : identité, tempérament, journal ; emplacements réservés ; revue quotidienne (tension, investissements, fermetures, reprises, réactions aux voisins) ; fournisseurs de secours |
| `distribution.js` | Comptoirs des entreprises de négoce : un dépôt réel (réserve ou entrepôt, usure, loyer, frais, électricité, amortissement), prix jamais sous le coût complet, achats limités par la place, lots sur la bourse de fret, liquidation d'un comptoir qui ferme |
| `negoce.js` | Entreprises de négoce : regroupement des comptoirs par ville et famille de produits, résultats quotidiens, fermetures, agrandissements, **opportunités** (un écart de prix durable entre deux villes fait ouvrir un comptoir, de préférence dans un dépôt fermé de la ville), chantiers abandonnés |
| `douanes.js` | Ports et postes frontière : importations, exportations (seul passage avec l'étranger) |
| `convois.js` | Transporteurs PNJ : flottes groupées, convois, carburant, chauffeurs, location, occasion |
| `reseau.js` | Réseau électrique : centrales, lignes à haute tension (chemins, capacité, pertes, péage, congestion, pannes), prix de gros et de détail, gestionnaire |
| `concurrents.js` | Entreprises PNJ concurrentes : création là où la marge est bonne, gestion, retrait |
| `effets.js` | Facteurs des saisons et des événements (demande, production, coûts, cours, transport), avec leur explication |
| `evenements.js` | Tirage déterministe des événements, rumeurs, programmation et annulation par l'admin |
| `actus.js` | Journal économique (articles générés) |
| `entreprises.js` | Entreprises des joueurs : création, apports, dividendes, paiements, découvert, intérêts, cessation |
| `actions.js` | Toutes les actions d'un joueur sur ses entreprises (point d'entrée unique, vérifie la propriété) |
| `lieux.js` | Stock physique d'un site ou d'un véhicule : quantités, valeurs, réservations, capacité (t, m³) |
| `immobilier.js` | Emplacements, achat, location, construction (chantiers à matériaux livrés) |
| `production.js` | Production des sites des joueurs : recettes, employés, salaires, électricité |
| `usure.js`, `entretien.js` | Usure des sites (joueurs et PNJ), rendement ; entretien par tranches (matériaux + main-d'œuvre) |
| `transport.js` | Véhicules, trajets pas à pas, pauses et repos, carburant, usure, révisions, navettes |
| `fret.js` | Bourse de fret : offres des négociants, des habitants et des joueurs ; acceptation, livraison, retards |
| `automatisation.js` | Règles permanentes d'achat et de vente des joueurs ; ventes forcées en cessation |
| `compta.js` | Écritures comptables, postes, analytique (site, véhicule, produit), bilan |
| `liquidation.js` | Faillite et fermeture : stocks vendus, biens revendus, dettes remboursées dans l'ordre, puis effacées |
| `cessions.js` | Marché de l'occasion : revente d'un emplacement ou d'un véhicule à un PNJ ou à un joueur |
| `valorisation.js` | Valeur prudente des stocks pour le patrimoine et le classement |

## Le serveur (`server/`)

| Module | Rôle |
|---|---|
| `main.js` | Point d'entrée (`npm start`) : lit le port, démarre l'application, sort avec le code 1 sur une erreur imprévue (le script de lancement relance alors le serveur) |
| `application.js` | Assemble tout : règles, base, simulation, comptes, serveur. Charge la partie (ou la crée), rattrape le temps perdu, puis programme **un seul minuteur** jusqu'au prochain pas. Après chaque pas : écriture en base dans une transaction, message aux navigateurs |
| `regles.js` | Charge `regles/`, fusionne les réglages de l'admin, **vérifie les paramètres** (schéma `schema-parametres.json` : aucun manquant, bons types) et les références entre fichiers, puis appelle la dérivation |
| `schema-parametres.json` | Liste des paramètres attendus et de leur type (généré par `npm run schema`) |
| `derivation.js` | Calcule le monde PNJ depuis les règles : établissements de chaque ville (socle), production (demande nationale répartie de l'aval vers l'amont), comptoirs de négoce de départ (là où la production locale ne suffit pas, avec leur dépôt et leurs charges ; le fret y est estimé au coût réel d'un convoi), douanes, transporteurs, lignes électriques, prix de départ |
| `stockage.js` | SQLite : l'état (document JSON) et l'historique en tables (bougies, échanges, flux, comptabilité) ; compactage quotidien, `VACUUM` hebdomadaire |
| `sauvegardes.js` | Sauvegarde quotidienne et au démarrage, rotation |
| `serveur-http.js` | API JSON et fichiers statiques (liste blanche de `public/`) ; contrôle du droit d'administrateur sur chaque `/api/admin/*` |
| `temps-reel.js` | WebSocket : horloge et notifications vers les navigateurs |
| `comptes.js` | Comptes, mots de passe (scrypt), sessions |
| `securite.js` | Limitation des tentatives, validation des entrées |
| `actions-api.js` | Schéma de chaque action (types, bornes) : toute requête `POST /api/action` est validée ici avant d'atteindre le moteur |
| `explication.js` | Format standard des **valeurs expliquées** (voir plus bas) |
| `indicateurs.js` | Vues du monde envoyées au navigateur : horloge, marchés, villes, filières, prix expliqués |
| `vues-entreprises.js` | Écrans Entreprises, Logistique, Finances et carte des joueurs |
| `vues-pnj.js` | Annuaire des entreprises (celles du monde et des joueurs), profils publics (réputation, sites, comptoirs de négoce et leur dépôt, prix expliqués), carte du réseau électrique |
| `social.js` | Classements, profils publics, palmarès, messagerie |
| `administration.js` | Écran d'administration : santé, réglages en direct, événements, comptes, sauvegardes, restauration, remise à zéro, annonce |
| `wiki.js`, `markdown.js` | Wiki : pages rédigées (avec `{{paramètre}}` et `{{structure.…}}`) et pages générées depuis `regles/` ; recherche ; Markdown → HTML échappé |
| `journal-fichier.js` | Journal du serveur dans `logs/`, avec rotation (taille bornée) |
| `temps-paris.js` | Heure locale de Paris à partir d'un instant (heure d'été comprise) |
| `aleatoire.js` | Générateur pseudo-aléatoire à graine (mulberry32) |
| `simulation-acceleree.js` | Fait tourner un monde N jours d'un coup et relève prix, masse, bilan matière (tests) |
| `constantes.js` | Constantes **techniques** : durées (minute, heure, jour en ms), tolérances de calcul |
| `utilitaires.js` | Petites fonctions de calcul partagées : `borner`, `euros`, `arrondi`, `pct`, `r3` |

### Format standard d'une valeur expliquée

```json
{ "v": 2.81, "u": "€/kg", "d": "Prix du pain à Paris",
  "l": [ { "t": "Dernier échange", "v": 2.81, "u": "€/kg" }, { "t": "…", "o": "+" } ],
  "w": "origine-des-prix" }
```

`v` valeur, `u` unité, `d` description, `l` lignes de détail (texte, valeur, unité, opérateur), `w` page du wiki. Le navigateur a **un seul composant d'infobulle** pour toutes ces valeurs (survol sur PC, toucher sur mobile).

### Un seul point d'entrée pour agir

Le navigateur envoie `POST /api/action` avec `{ action, ...paramètres }`. Le serveur valide le corps (`actions-api.js`), applique la limite d'actions par minute, puis le moteur (`moteur/actions.js`) vérifie que l'entreprise, le site ou le véhicule visé **appartient au joueur** connecté. Les robots passent par exactement la même validation.

### Tenir des mois

- L'état a une taille **bornée** : listes plafonnées (journal, notifications, échanges récents, événements terminés, lots de fret terminés). Les historiques sont dans des tables **compactées** chaque nuit (durées dans `parametres.historique`).
- Les réglages de l'admin sont stockés dans l'état et appliqués par-dessus `regles/`.
- `scripts/start.ps1` relance le serveur après un plantage (au plus 5 fois en 10 minutes).

## L'application web (`public/`)

`index.html` charge des modules ES natifs, sans outil de build. `js/app.js` (navigation, temps réel), `js/api.js` (appels au serveur), `js/infobulle.js` (le composant d'infobulle unique), `js/dom.js` (aides d'affichage), `js/graphique.js` (courbes de prix), `js/carte-france.js` (carte). Un fichier par écran dans `js/vues/` : `tableau`, `marches`, `filieres`, `carte`, `entreprises`, `logistique`, `finances`, `occasion`, `journal`, `classement`, `messages`, `pnj`, `reseau`, `wiki`, `admin`, `connexion` (et `commun.js`).

## Le banc d'équilibrage (`server/banc/`)

Mode d'emploi : [EQUILIBRAGE.md](EQUILIBRAGE.md). Le banc fait tourner le **même moteur** que le jeu, sans serveur de jeu ni partie sur disque (une base SQLite en mémoire seulement si l'option « mesurer la base » est cochée).

| Module | Rôle |
|---|---|
| `config.js` | Configuration d'un passage : préréglages (`equilibrage/configs/`), vérification, estimation de durée, liste des scénarios |
| `bloc.js` | Bloc de configuration à copier-coller (« mdeb-banc ») : bloc → configuration (clés inconnues refusées, passage à comparer donné par son nom), configuration → bloc, résumé des changements |
| `monde.js` | Construit le monde d'une simulation (scénario, graine) : règles avec réglages d'essai, événements, robots |
| `execution.js` | Exécute une simulation jour par jour et relève les mesures (fournit aussi l'empreinte de l'état final) |
| `worker.js` | Un « cœur » : une simulation dans un fil d'exécution séparé |
| `orchestrateur.js` | Répartit les simulations sur les cœurs, suit l'avancement, rassemble les résultats |
| `etiquetage.js` | Classe chaque mesure : hors événement, pendant, récupération ; niveau normal d'un marché (derniers jours sans aucun événement) |
| `analyse-simulation.js` | Résume une simulation (valeurs des objectifs, diagnostics) |
| `analyse.js` | Agrège toutes les simulations d'un passage et évalue les objectifs (`regles/objectifs-equilibrage.json`) |
| `rapport.js` | Écrit `RAPPORT.md` et les annexes |
| `comparaison.js` | Compare deux passages |
| `empreinte.js` | Empreinte d'un passage (ce qu'il faut pour le rejouer à l'identique) |
| `serveur.js`, `interface/` | Petit serveur local (127.0.0.1) et page web du banc |

## Les robots (`server/robots/`)

Des joueurs programmés qui passent par les **mêmes actions** que l'interface et ne voient que ce qu'un joueur voit. Ils servent au banc et aux tests, jamais dans une vraie partie. Leurs réglages (prix visés, seuils) sont regroupés **en tête de chaque fichier** : ce sont des façons de jouer, pas des règles.

| Module | Rôle |
|---|---|
| `base.js` | Classe `Robot` : agir, fonder, lire les marchés, faire livrer les matériaux des chantiers |
| `metiers.js` | Les métiers : producteur, transporteur, spéculateur sur la moyenne, spéculateur sur les événements, passif, maladroit |
| `standard.js` | Les 20 robots standard du banc (un producteur débutant par filière, transporteurs, spéculateurs, passif, maladroit) et l'entretien de leurs sites |
| `grille.js` | La grille du banc : métiers × villes, à moyens égaux ; écarte les cases non viables |
| `viabilite.js` | Viabilité d'un site dans une ville, à partir des règles (implantation, intrants vendus sur place ou amenés par la route, résultat d'une journée aux prix de départ, quelqu'un qui achète le produit dans la ville) ; aussi le calcul d'un ravitaillement par la route pour le robot producteur |
| `essai.js` | Six robots aux comportements extrêmes, pour `test/robots.test.js` |

## Les tests (`test/`)

Un fichier par domaine : `carnet`, `population`, `entreprises`, `faillite-revente`, `monde-physique`, `monde-vivant`, `p5` et `p5-reseau-flottes` (sociétés PNJ, usure, réseau, flottes), `rattrapage`, `simulation-30-jours`, `robots`, `banc`, `regles` (schéma des paramètres), `serveur`, `administration`, `journal-fichier`, `wiki-liens`, `wiki-chiffres`, `docs-liens`. Aides communes : `aide.js` (application de test, horloge factice, client HTTP) et `aide-moteur.js` (avancer un monde, fonder une entreprise, vérifier les comptes). Aucun fichier ne dépasse 60 s ; le délai est de 120 s par fichier.

## Sécurité

- Le serveur écoute sur `127.0.0.1` uniquement ; l'accès extérieur passe exclusivement par le tunnel. Le serveur du banc aussi.
- Mots de passe hachés avec **scrypt** (sel aléatoire) ; jetons de session aléatoires, stockés hachés (SHA-256), cookie `HttpOnly`, `SameSite=Strict`, `Secure` derrière le tunnel.
- Requêtes POST : en-tête `X-MDEB` obligatoire et contrôle de l'origine (protection CSRF).
- Limitation des tentatives (connexion, inscription, ordres) par adresse IP et par compte (`parametres.securite`).
- Toutes les entrées sont validées côté serveur (types, bornes, listes autorisées).
- Fichiers servis : uniquement ceux de `public/`, chemins normalisés ; aucun accès aux autres fichiers du PC.
- En-têtes de sécurité : CSP stricte (pas de script ni de style en ligne), `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`.
- Le HTML du wiki est produit par le serveur avec échappement systématique.

## Sobriété (coût)

- Un pas toutes les 5 minutes, calculé en quelques millisecondes ; entre deux pas, le serveur dort (un seul minuteur).
- Coût proportionnel à l'activité : les PNJ « horaires » n'agissent qu'à l'heure pile, les flottes sont groupées (n véhicules identiques calculés une fois), les revues des sociétés PNJ sont quotidiennes.
- Les navigateurs reçoivent un court message par pas et ne rechargent que l'écran affiché.
- Tests et banc entièrement accélérés ; aucun serveur laissé en marche.
