# Les fichiers de règles (`regles/`)

**Toutes les règles du jeu sont dans le dossier `regles/`**, en JSON (texte). Le code ne contient aucun chiffre de comportement : il lit ces fichiers. Seules exceptions, des constantes **techniques** (conversions d'unités, tolérances de calcul, dans `server/constantes.js`) et les réglages de **jeu des robots** du banc (en tête des fichiers de `server/robots/`, ce ne sont pas des règles).

Chaque fichier commence par un champ `_commentaire` qui explique ses champs ; chaque section de `parametres.json` a le sien. Les montants sont en **centimes d'euro** (100 = 1 €).

## Les 17 fichiers

| Fichier | Contenu | Utilisé par |
|---|---|---|
| `parametres.json` | Tous les nombres du jeu, par section (voir plus bas) | tout le moteur et le serveur |
| `reglages.json` | Les paramètres que l'administrateur peut changer **en direct**, avec leurs bornes et leur explication | écran Admin (`server/administration.js`) |
| `villes.json` | Villes : position, population, revenu, atouts (`tags` : ressources, énergies, port, frontière), **socle** d'établissements PNJ | `server/derivation.js`, carte, wiki |
| `distances.json` | Distances routières entre chaque paire de villes (km) | transport, négoce, réseau électrique |
| `ressources.json` | Produits : unité, poids, volume, conditionnement, consommation des habitants, commerce extérieur, péremption | marchés, habitants, transport |
| `recettes.json` | Recettes de production : intrants, électricité, salaires par unité, accise | établissements PNJ et sites des joueurs |
| `sites.json` | Types de sites des joueurs : emplacement, recette, employés, capacité, stockage, construction (coût, matériaux, durée), amortissement | `moteur/immobilier.js`, `moteur/production.js` |
| `vehicules.json` | Véhicules : charge, volume, conditionnements, vitesse, consommation, entretien, révision, prix | `moteur/transport.js` |
| `immobilier.json` | Emplacements (local, terrain) : nombre par ville, prix de base, loyer (aussi le loyer des établissements PNJ, par emplacement occupé) | `moteur/immobilier.js`, `derivation.js` |
| `filieres.json` | Filières (chaînes de produits) et sites débutants conseillés | écran Filières, wiki, banc |
| `saisons.json` | Facteurs mois par mois : coût, demande, capacité | `moteur/effets.js` |
| `evenements.json` | Catalogue des événements : cause, portée, durée, mois, probabilité, rumeur, effets | `moteur/evenements.js` |
| `temperaments.json` | Tempéraments des sociétés PNJ et leurs facteurs (marge, stock, patience...) | `moteur/societes.js` |
| `pnj-identites.json` | Matériaux des noms, dirigeants et histoires des sociétés PNJ (fictifs) | `moteur/societes.js` |
| `reseau-electrique.json` | Lignes à haute tension entre les villes | `moteur/reseau.js` |
| `actus.json` | Textes du journal économique (faits divers, noms des concurrents) | `moteur/actus.js` |
| `objectifs-equilibrage.json` | Objectifs du banc d'équilibrage — **ne change rien au jeu** | `server/banc/` |

## Les sections de `parametres.json`

| Section | De quoi il s'agit |
|---|---|
| `serveur` | Adresse, port, journal du serveur |
| `temps` | Pas de simulation, fuseau, rattrapage après un arrêt |
| `monde` | Graine du hasard d'un monde neuf |
| `argent` | Sources et puits : taxe, capital de départ, revenus et épargne des habitants, accise reversée |
| `joueurs` | Conditions de départ |
| `entreprises` | Capital minimum, découvert, nombre d'entreprises, règles automatiques, anti-accaparement, salaires, manutention |
| `transport` | Temps de conduite, pauses, repos |
| `fret`, `fretPnj`, `transporteursPnj` | Bourse de fret, lots des comptoirs de négoce, transporteurs |
| `usure` | Usure et entretien des sites |
| `immobilier` | Formule du prix des emplacements |
| `pnj` | Vie des sociétés PNJ : emplacements réservés, investissements, fermetures, reprises, réactions |
| `flotte` | Flottes des transporteurs PNJ : âge, renouvellement, occasion |
| `distribution` | Comptoirs de négoce : stock visé, prix, trésorerie |
| `negoce` | Entreprises de négoce : dépôt, regroupement en entreprises, ouvertures sur une opportunité durable, reprises de dépôts fermés, chantiers abandonnés |
| `exterieur` | Ports et postes frontière, commerce avec l'étranger |
| `reseau` | Réseau électrique : centrales, lignes, pertes, péage, prix |
| `groupesDemande` | Tranches de demande des habitants par groupe de produits |
| `producteurs` | Prix, stocks, trésorerie des établissements PNJ |
| `conjoncture` | Cours mondiaux |
| `evenements` | Fréquence et calme du début de partie |
| `concurrents` | Entreprises PNJ concurrentes |
| `faillite`, `revente`, `valorisation` | Fin de vie, occasion, valeur prudente des stocks |
| `actus`, `messages` | Journal économique, messagerie |
| `population`, `profilsHoraires`, `profilsHebdo` | Habitants : hasard de la demande, rythmes de la journée et de la semaine |
| `historique`, `sauvegardes`, `securite` | Taille de la base, sauvegardes, limites contre les abus |

La liste complète, avec la valeur de chaque paramètre et son explication, est dans le jeu : wiki → **Paramètres** (page générée, toujours à jour).

## Ce que vérifie le serveur au démarrage

`server/regles.js` charge les fichiers, puis :

1. **Chaque paramètre attendu doit être présent, avec le bon type** (nombre, texte, liste...). La liste attendue est le schéma `server/schema-parametres.json`. Un paramètre manquant ou mal typé **arrête le démarrage** avec un message qui le nomme. Il n'existe aucune valeur de repli cachée dans le code.
2. Les références entre fichiers sont vérifiées (une recette cite des produits qui existent, une ville a une distance vers chacune des autres, etc.).
3. Le monde PNJ est **dérivé** des règles (`server/derivation.js`) : établissements, comptoirs de négoce, ports, transporteurs, prix de départ.

## Modifier une règle

- **Changer une valeur** : modifier le fichier, relancer `start.bat`. Les pages du wiki se mettent à jour seules (fiches générées, et `{{paramètre}}` dans les pages rédigées).
- **Pendant une partie** : préférer l'écran Admin → Réglages (en direct, borné, réversible) pour les paramètres de `reglages.json`.
- **Ajouter un paramètre** (développement) : l'ajouter dans `parametres.json` avec son explication dans le `_commentaire` de sa section, le lire dans le code (jamais de `|| valeur` de repli), puis lancer `npm run schema` pour mettre à jour le schéma. Le test `test/regles.test.js` vérifie que le schéma correspond au fichier.
- **Ajouter une ville ou un produit** : modifier les JSON concernés (`villes.json` et `distances.json`, ou `ressources.json` et `recettes.json`) ; tout le reste se dérive. Une partie en cours reçoit la nouvelle ville au démarrage (migration).
- **Effet sur l'équilibre** : toute modification de règle se mesure au banc avant d'aller sur `main` (voir [EQUILIBRAGE.md](EQUILIBRAGE.md) et [METHODE.md](METHODE.md)).

## Les réglages en direct (`reglages.json`)

Chaque entrée : `chemin` (paramètre visé), `nom`, `unite`, `echelle` (conversion de l'affichage), `min`, `max`, `pas`, `explication`. Seuls des paramètres **lus à chaque pas** y figurent : leur changement agit sans redémarrer. Le détail est dans [ADMIN.md](ADMIN.md).
