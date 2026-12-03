# MD$EB

Jeu de gestion économique **multijoueur, persistant et en temps réel**, à jouer entre amis sur PC ou smartphone.
Le monde (12 villes françaises, 8 produits, 3 filières) tourne en continu, même quand personne n'est connecté.
Les prix ne sont pas fixés par le jeu : ils naissent des ordres d'achat et de vente passés dans les carnets d'ordres, par les joueurs et par les producteurs/habitants simulés.
**Chaque chiffre s'explique** : survolez-le (PC) ou touchez-le (mobile) pour voir d'où il vient.

Jalon actuel : **P2 — Entreprendre et transporter**. Chaque joueur reçoit le même capital, fonde jusqu'à trois entreprises, loue ou achète des locaux et des terrains, construit des sites (boulangerie, moulin, scierie, entrepôt…), embauche, produit, achète des camions, livre pour la bourse de fret, automatise ses achats et ventes, et lit son compte de résultat.

Une partie créée en P1 est **migrée automatiquement** au premier démarrage : le monde est conservé, les stocks « en compte » (sans lieu physique) disparaissent et chaque joueur reçoit le nouveau capital de départ.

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

## Administration

Le premier compte créé est administrateur. Le capital de départ des joueurs se règle sans redémarrer :
`GET /api/admin/conditions` pour le lire, `POST /api/admin/conditions` avec `{"capitalDepart": 150000}` (en euros) pour le changer. Une hausse complète la fortune des joueurs qui ont reçu moins, pour que tout le monde ait exactement les mêmes conditions de départ.

## Pour les développeurs

Avec le Node portable installé par `start.bat` (ou un Node ≥ 22.13 déjà présent) :

| Commande | Effet |
|---|---|
| `npm test` | tous les tests automatiques (environ 5 s, aucun serveur laissé en marche) |
| `npm run simuler` | simule 30 jours sans joueur en quelques secondes et écrit `docs/RAPPORT-SIMULATION.md` |
| `npm run simuler-p2` | simule 30 jours avec six joueurs-robots (boulanger, transporteur, spéculateur, passif, maladroit, accapareur) et écrit `docs/RAPPORT-SIMULATION-P2.md` (environ 10 s) |
| `npm start` | démarre le serveur (ce que fait `start.bat`) |

Les tests ne font jamais tourner le monde en temps réel : l'horloge est injectable et les jours sont simulés en accéléré.

Variables d'environnement utiles : `MDEB_PORT` (port, 3000 par défaut), `MDEB_HOTE` (127.0.0.1 par défaut), `MDEB_DEBUG=1` (traces d'erreur détaillées).

## Documentation

- `docs/ARCHITECTURE.md` — choix techniques et organisation du code.
- `docs/DECISIONS.md` — décisions de conception prises pour ce jalon.
- `docs/RAPPORT-SIMULATION.md` — rapport de la simulation accélérée de 30 jours (monde sans joueur).
- `docs/RAPPORT-SIMULATION-P2.md` — rapport de la simulation avec joueurs-robots.
- `docs/wiki/` — pages du wiki du jeu (aussi lisibles dans le jeu, onglet **Wiki**).
