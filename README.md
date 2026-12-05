# MD$EB

Jeu de gestion économique **multijoueur, persistant et en temps réel**, à jouer entre amis sur PC ou smartphone.
Le monde (20 villes françaises, 30 produits, 12 filières) tourne en continu, même quand personne n'est connecté.
Les prix ne sont pas fixés par le jeu : ils naissent des ordres d'achat et de vente passés dans les carnets d'ordres, par les joueurs et par les producteurs/habitants simulés.
**Chaque chiffre s'explique** : survolez-le (PC) ou touchez-le (mobile) pour voir d'où il vient.

Jalon actuel : **P5 — Des PNJ qui sont de vraies entreprises**. Les établissements PNJ appartiennent à des sociétés qui ont un nom, une histoire et un tempérament : elles s'usent, s'entretiennent, investissent, ferment, se font racheter ou font faillite ; les transporteurs PNJ ont de vraies flottes ; l'électricité circule sur un réseau de lignes à haute tension (congestion, pannes). Nouveaux écrans : *PNJ* et *Réseau*. Depuis **P4** : Tout est physique, pour les joueurs comme pour les PNJ : les producteurs PNJ sont de vrais établissements, leurs marchandises voyagent (par vous via la bourse de fret, sinon en convoi PNJ), l'étranger ne passe que par les ports et les frontières, l'électricité vient de centrales via un réseau, et un site se construit avec des matériaux livrés sur le chantier. L'écran *Marchés* liste les ~600 marchés (filtres, recherche, favoris), l'écran *Filières* montre chaque chaîne et son site débutant.

Depuis P3 : Le monde vit seul : saisons, événements annoncés par des rumeurs, concurrents PNJ, journal économique. Les entreprises peuvent faire faillite et être liquidées, les biens se revendent d'occasion, et les joueurs se comparent (classements prudents, profils, palmarès) et discutent (messagerie). L'administrateur a son écran, et le serveur tient des mois sans surveillance (historique compacté, journal borné, relance automatique).

Depuis P2, chaque joueur reçoit le même capital, fonde jusqu'à trois entreprises, loue ou achète des locaux et des terrains, construit des sites (boulangerie, moulin, scierie, entrepôt…), embauche, produit, achète des camions, livre pour la bourse de fret, automatise ses achats et ventes, et lit son compte de résultat.

Une partie créée avec une version précédente est **migrée automatiquement** au premier démarrage. Pour une partie P3 : les comptes, entreprises, sites, véhicules, stocks et l'argent des joueurs sont gardés ; le monde PNJ est reconstruit sans créer d'argent (détails dans `docs/DECISIONS.md`, rapport dans *Admin → Santé*). Une remise à zéro depuis l'écran d'administration donne un monde P4 neuf, mieux équilibré.

---

## Installation et lancement (Windows 10/11, sans droits administrateur)

1. Téléchargez le dépôt (bouton *Code → Download ZIP* sur GitHub) et décompressez-le où vous voulez, par exemple dans `Documents\MD-EB`.
2. **Double-cliquez sur `start.bat`.**
   - Au premier lancement, il télécharge un Node.js portable (environ 30 Mo) dans le dossier `tools\` et installe la seule dépendance (`ws`). Rien n'est installé ailleurs sur le PC.
   - Le serveur démarre et le navigateur s'ouvre sur <http://localhost:3000>.
3. **Créez votre compte.** Le **premier compte créé est administrateur**.
4. Gardez la fenêtre noire ouverte : la fermer (ou `Ctrl+C`) arrête le serveur. À la relance, le monde **rattrape** le temps écoulé (jusqu'à 60 jours).

En cas d'erreur, la fenêtre reste ouverte avec un message en français.

## Jouer avec des amis (smartphone) : `tunnel.bat`

1. Lancez d'abord `start.bat` et laissez-le tourner.
2. Double-cliquez sur **`tunnel.bat`**. Il télécharge `cloudflared` dans `tools\` (une seule fois), puis ouvre un tunnel Cloudflare gratuit.
3. Une adresse du type `https://quelque-chose.trycloudflare.com` s'affiche (et est copiée dans le presse-papiers). Envoyez-la à vos amis : ils jouent depuis leur navigateur, sans rien installer.

⚠️ **L'adresse change à chaque lancement de `tunnel.bat`.** Fermez la fenêtre du tunnel pour couper l'accès extérieur ; le jeu reste accessible sur votre PC.

## Sauvegardes et restauration

- Une sauvegarde est faite **chaque nuit à 4 h** (heure de Paris) et **à chaque démarrage** dans le dossier `backups\` (fichiers `mdeb-AAAA-MM-JJ_HHhMM*.sqlite`). Les **14 dernières** sont gardées (réglable dans `regles/parametres.json`, section `sauvegardes`).
- Pour une sauvegarde immédiate : relancez simplement `start.bat` (il en fait une au démarrage).
- La partie elle-même est dans `data\mdeb.sqlite`.

**Restaurer :**

1. Arrêtez le serveur (fermez la fenêtre de `start.bat`).
2. Double-cliquez sur **`restore.bat`**, choisissez le numéro de la sauvegarde.
   La partie actuelle n'est pas effacée : elle est mise de côté dans `data\mdeb-avant-restauration-….sqlite`.
3. Relancez `start.bat` : le monde rattrape le temps écoulé depuis la sauvegarde.

Restauration manuelle (équivalent) : serveur arrêté, supprimez `data\mdeb.sqlite-wal` et `data\mdeb.sqlite-shm` s'ils existent, puis copiez la sauvegarde choisie vers `data\mdeb.sqlite`.

## Modifier les règles du jeu

Toutes les règles sont dans des fichiers texte du dossier `regles/` :

| Fichier | Contenu |
|---|---|
| `villes.json` | villes, position, population, revenu, ressources locales |
| `distances.json` | distances routières (km) |
| `ressources.json` | produits, unités, consommation des habitants |
| `recettes.json` | producteurs : intrants, production, implantation |
| `parametres.json` | temps, argent de départ, taxes, comportement des producteurs, sécurité, sauvegardes… |

Les pages du wiki sur les villes, produits et recettes sont **générées à partir de ces fichiers**, donc toujours à jour. Après une modification, relancez `start.bat` (et idéalement `npm test`, voir plus bas).

## Banc d'équilibrage : `banc.bat`

Double-cliquer sur **`banc.bat`** ouvre, sur ce PC seulement, une petite interface pour faire tourner le monde en accéléré sur plusieurs graines et scénarios (avec ou sans événements, robots, réglages d'essai, balayage), suivre les calculs et lire un **rapport** : objectifs atteints ou non, hors événement / pendant / récupération, diagnostic de chaque problème, comparaison avec le passage précédent. Le banc ne touche ni à la partie, ni aux sauvegardes, ni à `regles/` ; il peut tourner pendant le jeu (laissez-lui des cœurs libres). Résultats dans `equilibrage/rapports/`. En ligne de commande : `node scripts/banc.js --prereglage rapide` (ou `--config fichier.json`). Mode d'emploi et méthode : **`docs/EQUILIBRAGE.md`** ; exemple de rapport : `docs/RAPPORT-BANC-DEMO.md`.

## Administration

Le premier compte créé est administrateur ; il voit le menu **Admin** (utilisable sur smartphone) : santé du monde, réglages en direct, événements, comptes, sauvegardes et restauration, annonce, remise à zéro. Le serveur se relance seul après un plantage, et son journal est dans `logs\serveur.log` (taille bornée). Tout est expliqué dans **`docs/ADMIN.md`**, y compris l'adresse fixe facultative pour `tunnel.bat`.

## Pour les développeurs

Avec le Node portable installé par `start.bat` (ou un Node ≥ 22.13 déjà présent) :

| Commande | Effet |
|---|---|
| `npm test` | tous les tests automatiques (quelques minutes, aucun serveur laissé en marche) |
| `npm run simuler` | simule 30 jours sans joueur en quelques secondes et écrit `docs/RAPPORT-SIMULATION.md` |
| `npm run simuler-p2` | simule 30 jours avec six joueurs-robots (boulanger, transporteur, spéculateur, passif, maladroit, accapareur) et écrit `docs/RAPPORT-SIMULATION-P2.md` (environ 10 s) |
| `npm run simuler-p3` | simule 90 jours avec vingt joueurs-robots (tous les métiers, événements, concurrents, faillite) et écrit `docs/RAPPORT-SIMULATION-P3.md` (environ 45 s) |
| `npm run simuler-p5` | simule **un an** (365 jours, toutes les saisons) du monde complet avec vingt joueurs-robots et écrit `docs/RAPPORT-SIMULATION-P5.md` (une dizaine de minutes ; `npm run simuler-p5 -- 90` pour 90 jours, `-- 365 2` pour une autre graine) |
| `npm run simuler-p4` | simule 90 jours du monde physique complet (20 villes, 30 produits) avec vingt joueurs-robots (un producteur débutant par filière, transporteurs, spéculateurs...) et écrit `docs/RAPPORT-SIMULATION-P4.md` (environ 2 min) |
| `npm run banc -- --prereglage rapide` | banc d'équilibrage en ligne de commande (voir `docs/EQUILIBRAGE.md`) ; `banc.bat` ouvre son interface |
| `npm start` | démarre le serveur (ce que fait `start.bat`) |

Les tests ne font jamais tourner le monde en temps réel : l'horloge est injectable et les jours sont simulés en accéléré.

Variables d'environnement utiles : `MDEB_PORT` (port, 3000 par défaut), `MDEB_HOTE` (127.0.0.1 par défaut), `MDEB_DEBUG=1` (traces d'erreur détaillées).

## Documentation

- `docs/ARCHITECTURE.md` — choix techniques et organisation du code.
- `docs/DECISIONS.md` — décisions de conception, jalon par jalon.
- `docs/RAPPORT-SIMULATION.md` — rapport de la simulation accélérée de 30 jours (monde sans joueur).
- `docs/RAPPORT-SIMULATION-P2.md` — rapport de la simulation avec joueurs-robots.
- `docs/RAPPORT-SIMULATION-P3.md` — rapport de la simulation de 90 jours avec 20 robots (équilibrage).
- `docs/EQUILIBRAGE.md` — le banc d'équilibrage : utilisation et méthode ; `docs/JOURNAL-EQUILIBRAGE.md` — registre des changements d'équilibrage et inventaire des rustines.
- `docs/ADMIN.md` — guide de l'administrateur (faire tourner le jeu des mois, écran Admin).
- `docs/wiki/` — pages du wiki du jeu (aussi lisibles dans le jeu, onglet **Wiki**).
