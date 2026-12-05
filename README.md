# MD$EB

Jeu de gestion économique **multijoueur, persistant et en temps réel**, à jouer entre amis sur PC ou smartphone.

Le monde (20 villes françaises, 30 produits, 12 filières, environ 600 marchés) tourne en continu, même quand personne n'est connecté : les habitants consomment, les entreprises PNJ produisent, investissent, font faillite ; les marchandises voyagent en camion ; l'électricité circule sur un réseau. Les prix ne sont pas fixés par le jeu : ils naissent des ordres d'achat et de vente. On y fonde des entreprises, on produit, on transporte, on spécule. **Chaque chiffre s'explique** : survolez-le (PC) ou touchez-le (mobile) pour voir d'où il vient.

Version : **1.0.0** (voir [`CHANGELOG.md`](CHANGELOG.md)). Branche `main` = version stable ; `beta` = développement.

---

## Installer et lancer (Windows 10/11, sans droits administrateur)

1. Téléchargez le dépôt (sur GitHub : *Code → Download ZIP*) et décompressez-le où vous voulez, par exemple dans `Documents\MD-EB`.
2. **Double-cliquez sur `start.bat`.**
   - Au premier lancement, il télécharge un Node.js portable (environ 35 Mo) dans le dossier `tools\` et installe la seule dépendance (`ws`). Rien n'est installé ailleurs sur le PC.
   - Le serveur démarre et le navigateur s'ouvre sur <http://localhost:3000>.
3. **Créez votre compte.** Le **premier compte créé est administrateur**.
4. Gardez la fenêtre noire ouverte : la fermer (ou `Ctrl+C`) arrête le serveur. À la relance, le monde **rattrape** le temps écoulé (jusqu'à 60 jours). Après un plantage, le serveur se relance seul.

En cas d'erreur, la fenêtre reste ouverte avec un message en français.

## Jouer avec des amis (smartphone) : `tunnel.bat`

1. Lancez d'abord `start.bat` et laissez-le tourner.
2. Double-cliquez sur **`tunnel.bat`**. Il télécharge `cloudflared` dans `tools\` (une seule fois), puis ouvre un tunnel Cloudflare gratuit.
3. Une adresse du type `https://quelque-chose.trycloudflare.com` s'affiche (et est copiée dans le presse-papiers). Envoyez-la à vos amis : ils jouent depuis leur navigateur, sans rien installer.

⚠️ **L'adresse change à chaque lancement** de `tunnel.bat` (sauf avec une adresse fixe, voir [`docs/ADMIN.md`](docs/ADMIN.md)). Fermez la fenêtre du tunnel pour couper l'accès extérieur ; le jeu reste accessible sur votre PC.

## Sauvegardes et restauration : `restore.bat`

- Une sauvegarde est faite **chaque nuit à 4 h** (heure de Paris) et **à chaque démarrage**, dans `backups\` (fichiers `mdeb-AAAA-MM-JJ_HHhMM*.sqlite`). Les **14 dernières** sont gardées (réglable : `regles/parametres.json`, section `sauvegardes`).
- La partie elle-même est dans `data\mdeb.sqlite`.

**Restaurer :** arrêtez le serveur, double-cliquez sur **`restore.bat`**, choisissez le numéro de la sauvegarde (la partie actuelle est mise de côté dans `data\mdeb-avant-restauration-….sqlite`), puis relancez `start.bat` : le monde rattrape le temps écoulé depuis la sauvegarde.

Restauration à la main (équivalent) : serveur arrêté, supprimez `data\mdeb.sqlite-wal` et `data\mdeb.sqlite-shm` s'ils existent, puis copiez la sauvegarde choisie vers `data\mdeb.sqlite`.

## Mettre à jour le jeu et changer de branche

Le PC de jeu suit la branche **`main`** (versions stables). La branche **`beta`** contient le développement en cours : à n'installer que pour un essai.

**Votre partie ne craint rien** : elle est dans `data\`, `backups\` et `logs\`, que le code ne touche pas. Une version plus récente **migre automatiquement** une partie ancienne au premier démarrage. L'inverse n'est pas garanti : avant d'essayer `beta`, gardez une sauvegarde (elle est faite au démarrage) pour pouvoir revenir sur `main` avec `restore.bat`.

**Sans Git (fichier ZIP)** :

1. arrêtez le serveur (fermez la fenêtre de `start.bat`) ;
2. sur GitHub, choisissez la branche (`main` ou `beta`) dans le menu des branches, puis *Code → Download ZIP* ;
3. décompressez le ZIP et copiez son contenu **par-dessus** votre dossier du jeu (remplacez les fichiers) ; les dossiers `data\`, `backups\`, `logs\` et `tools\` ne sont pas dans le ZIP et restent intacts ;
4. relancez `start.bat`.

**Avec Git** (si Git est installé, par exemple Git for Windows en version portable, sans droits administrateur), dans le dossier du jeu, serveur arrêté :

```
git fetch origin
git checkout main
git pull
```

Pour essayer `beta` : `git checkout beta` puis `git pull` ; pour revenir à la version stable : `git checkout main`. Relancez ensuite `start.bat`.

## Modifier les règles du jeu

Toutes les règles sont dans le dossier **`regles/`** (17 fichiers JSON commentés) : villes, distances, produits, recettes, sites, véhicules, événements, saisons, paramètres de l'économie... Après une modification, relancez `start.bat` : les pages du wiki se mettent à jour seules. Un paramètre manquant ou mal écrit est refusé au démarrage, avec un message qui dit lequel. Pendant une partie, l'administrateur peut changer certains paramètres **en direct** (écran Admin → Réglages). Référence complète : [`docs/REGLES.md`](docs/REGLES.md).

## Administration

Le premier compte créé est administrateur ; il voit le menu **Admin** (utilisable sur smartphone) : santé du monde, réglages en direct, événements, comptes, sauvegardes et restauration, annonce, remise à zéro. Le journal du serveur est dans `logs\serveur.log` (taille bornée). Tout est expliqué dans [`docs/ADMIN.md`](docs/ADMIN.md).

## Banc d'équilibrage : `banc.bat`

Double-cliquer sur **`banc.bat`** ouvre, sur ce PC seulement, une interface pour faire tourner le monde en accéléré sur plusieurs graines et scénarios (événements, robots, réglages d'essai, balayages), suivre les calculs et lire un **rapport** (objectifs atteints ou non, diagnostics, comparaison avec le passage précédent). Le banc ne touche ni à la partie, ni aux sauvegardes, ni à `regles/` ; résultats dans `equilibrage/rapports/`. Mode d'emploi : [`docs/EQUILIBRAGE.md`](docs/EQUILIBRAGE.md).

## Pour les développeurs

Avec le Node portable installé par `start.bat` (ou un Node ≥ 22.13 déjà présent) :

| Commande | Effet |
|---|---|
| `npm start` | démarre le serveur (ce que fait `start.bat`) |
| `npm test` | tous les tests automatiques (quelques minutes, aucun serveur laissé en marche) |
| `npm run banc -- --prereglage demo` | banc d'équilibrage en ligne de commande (5 jours, 2 graines) ; `banc.bat` ouvre son interface |
| `npm run empreinte` | empreinte des simulations de référence (≈ 30 s) ; `-- --comparer docs/historique/empreinte-v0.6.txt` vérifie qu'un changement ne modifie pas le jeu |
| `npm run schema` | régénère `server/schema-parametres.json` après l'ajout d'un paramètre |

Les tests ne font jamais tourner le monde en temps réel : l'horloge est injectable et les jours sont simulés en accéléré. Variables d'environnement utiles : `MDEB_PORT` (port, 3000 par défaut), `MDEB_HOTE` (127.0.0.1 par défaut), `MDEB_DEBUG=1` (traces d'erreur détaillées).

Avant de modifier le code, lire [`CLAUDE.md`](CLAUDE.md) (consignes : branches, règle de coût, conventions) et [`docs/METHODE.md`](docs/METHODE.md).

## Documentation

L'index est dans [`docs/README.md`](docs/README.md). Les principaux documents :

- [`docs/VISION.md`](docs/VISION.md) — le jeu, ses piliers, la feuille de route ;
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — l'organisation du code, module par module ;
- [`docs/REGLES.md`](docs/REGLES.md) — les fichiers de règles et leurs paramètres ;
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — les décisions de conception (règles en vigueur, puis jalon par jalon) ;
- [`docs/METHODE.md`](docs/METHODE.md) — méthode de travail, branches, livraison d'une version ;
- [`docs/ADMIN.md`](docs/ADMIN.md), [`docs/EQUILIBRAGE.md`](docs/EQUILIBRAGE.md), [`docs/JOURNAL-EQUILIBRAGE.md`](docs/JOURNAL-EQUILIBRAGE.md), [`docs/GLOSSAIRE.md`](docs/GLOSSAIRE.md) ;
- [`docs/wiki/`](docs/wiki/) — les pages du wiki du jeu (aussi lisibles dans le jeu, onglet **Wiki**).
