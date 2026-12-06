# Glossaire

Les mots du projet, dans l'ordre alphabétique. Entre parenthèses : où le trouver dans le code ou les règles.

| Mot | Sens |
|---|---|
| **Agent** | Tout ce qui possède de l'argent et des stocks et passe des ordres : un joueur, une entreprise, les habitants d'une ville, un établissement PNJ, un négociant, un port... (`etat.agents`). |
| **Banc (d'équilibrage)** | Outil qui fait tourner des copies du monde en accéléré, avec des robots, et mesure si l'économie atteint ses objectifs (`banc.bat`, `server/banc/`, [EQUILIBRAGE.md](EQUILIBRAGE.md)). Il ne touche jamais à la partie. |
| **Bilan matière** | Contrôle que la marchandise ne naît et ne disparaît que par des voies connues : stock initial + production + importations − consommation − exportations − pertes = stock final (`moteur/matiere.js`). |
| **Bougie** | Résumé des prix d'un marché sur une période (ouverture, plus haut, plus bas, clôture, volume) ; horaire, puis journalière, hebdomadaire, mensuelle (`stockage.js`). |
| **Carnet d'ordres** | Liste des ordres d'achat et de vente en attente sur un marché ; un échange a lieu au prix de l'ordre qui attendait déjà (`moteur/carnet.js`). |
| **Cessation (de paiements)** | État d'une entreprise dont la trésorerie dépasse son découvert autorisé ; si elle dure, la **liquidation** suit (`moteur/entreprises.js`, `moteur/liquidation.js`). |
| **Chantier** | Site en construction : il attend ses matériaux, livrés physiquement, puis la durée des travaux (`moteur/immobilier.js`). |
| **Concurrent (PNJ)** | Entreprise PNJ fondée par des investisseurs locaux là où la marge est bonne, avec les mêmes règles que les joueurs (`moteur/concurrents.js`). |
| **Conditionnement** | Façon dont un produit voyage : général, liquide, alimentaire, vrac, réseau ; il décide du véhicule (`regles/ressources.json`). |
| **Convoi** | Trajet d'un transporteur PNJ qui emmène des lots de négociants (`moteur/convois.js`). |
| **Dérivation** | Calcul, au chargement des règles, de tout le monde PNJ : établissements, négociants, ports, transporteurs, prix de départ (`server/derivation.js`). |
| **Douane** | Port ou poste frontière : seul passage entre la France du jeu et l'étranger (`moteur/douanes.js`). |
| **Effets** | Facteurs du moment (saison, événements) appliqués à la demande, à la production, aux coûts, au transport, avec leur explication (`moteur/effets.js`). |
| **Empreinte** | Résumé chiffré (hachage) du résultat de simulations de référence : s'il ne change pas, le jeu n'a pas changé (`npm run empreinte`, `scripts/empreinte.js`). |
| **Établissement (PNJ)** | Ferme, moulin, usine, centrale... appartenant à une société PNJ ; il produit et vend comme un site de joueur (`moteur/producteurs.js`, `moteur/pnj-sites.js`). |
| **État** | Document JSON qui décrit tout le monde à un instant ; sauvegardé dans SQLite. Sa version (`VERSION_ETAT`) change quand son format change, avec une migration. |
| **Filière** | Chaîne de produits de la matière première au produit fini (ex. céréales → farine → pain) (`regles/filieres.json`). |
| **Fret (bourse de)** | Missions de transport publiées par les négociants PNJ, les habitants et les joueurs, prises par des transporteurs (`moteur/fret.js`). |
| **Graine** | Nombre qui fixe tout le hasard d'une simulation (générateur mulberry32, `server/aleatoire.js`) : même graine, même monde. |
| **Habitants / population** | Un agent collectif par ville, qui consomme selon l'heure, le jour, ses besoins et son pouvoir d'achat (`moteur/population.js`). |
| **Infobulle / valeur expliquée** | Toute valeur affichée vient avec sa décomposition et un lien vers le wiki (`server/explication.js`). |
| **Jalon** | Étape de développement (P1 à P6, puis V1) ; un jalon = un prompt, un jeu jouable à la fin. |
| **Lot** | Quantité de marchandise d'un négociant à transporter d'une ville à une autre, publiée sur la bourse de fret. |
| **Masse monétaire** | Tout l'argent du monde ; elle ne change que par des **sources** (création) et des **puits** (destruction) enregistrés (`moteur/argent.js`). |
| **Migration** | Transformation automatique d'une partie d'une ancienne version d'état vers la nouvelle, au démarrage (`moteur/simulation.js`). |
| **Comptoir (de négoce)** | Code : `distributeur`, `dist:…`. Activité d'une entreprise de négoce pour un produit dans une ville : un dépôt réel (réserve ou entrepôt), des achats dans une autre ville, des lots sur la bourse de fret, une revente au coût complet + marge (`moteur/distribution.js`). Avant le patch « immersion et négoce » : « négociant ». |
| **Entreprise de négoce** | Société du monde (`soc.negoce` = sa famille de produits) qui tient des comptoirs dans sa ville ; elle vit, ferme, s'agrandit et ouvre un comptoir sur une opportunité durable (`moteur/negoce.js`). |
| **Paramètre** | Une valeur de `regles/parametres.json` ; certains sont des **réglages** modifiables en direct par l'admin. Voir [REGLES.md](REGLES.md). |
| **Pas** | Unité de temps du moteur : 5 minutes de jeu ; le monde avance pas par pas (`Simulation.executerPas`). |
| **PNJ** | Personnage non joueur : tout ce que le jeu fait vivre lui-même (habitants, établissements, négociants, concurrents...). |
| **Puits / source** | Destruction / création d'argent, rangée par catégorie (taxe, salaires payés hors du jeu, capital de départ...). |
| **Rattrapage** | Calcul des pas manqués quand le serveur a été arrêté (jusqu'à `temps.rattrapageMaxJours`). |
| **Réglage** | Paramètre que l'administrateur peut changer en direct, avec des bornes (`regles/reglages.json`). |
| **Réglage d'essai** | Valeur de paramètre modifiée seulement dans une simulation du banc, sans toucher à `regles/`. |
| **Robot (joueur-robot)** | Programme qui joue comme un humain, par les mêmes actions que l'interface ; sert au banc et aux tests (`server/robots/`). |
| **Rumeur** | Annonce, plus ou moins fiable, d'un événement à venir (`moteur/evenements.js`). |
| **Rustine** | Réglage ou mécanisme qui compense un effet au lieu de modéliser sa cause ; inventaire dans [JOURNAL-EQUILIBRAGE.md](JOURNAL-EQUILIBRAGE.md). |
| **Site** | Ce qu'une entreprise aménage sur un emplacement : boulangerie, entrepôt, centrale... (`regles/sites.json`). |
| **Socle** | Les établissements PNJ qu'une ville possède d'office, selon ses atouts (`regles/villes.json`, `server/derivation.js`). |
| **Réputation** | Ce qui est affiché du **tempérament** d'une entreprise (`regles/temperaments.json` : `nom` = titre, `description`, `motif` pour les infobulles). |
| **Société (PNJ)** | Entreprise du monde qui possède des établissements, des comptoirs ou une flotte : nom, dirigeant·e, réputation, journal (`moteur/societes.js`). À l'écran : « une entreprise ». |
| **Tempérament** | Caractère d'une société PNJ (prudent, agressif, bâtisseur...) qui règle ses décisions (`regles/temperaments.json`). |
| **Usure** | Vieillissement d'un site ou d'un véhicule ; elle baisse le rendement et appelle l'entretien (`moteur/usure.js`). |

## Nom dans le code → mot affiché

À l'écran (interface, infobulles, journal, notifications, erreurs, wiki), aucun mot de jeu vidéo : le test `test/vocabulaire-ecran.test.js` refuse **PNJ, non-joueur, tempérament, socle, robot, agent, graine** dans les textes visibles. Les noms internes restent dans le code.

| Nom dans le code | Mot affiché |
|---|---|
| société PNJ, `etat.societes` | une entreprise (« dirigée par … ») ; filtres « toutes les entreprises / entreprises de joueurs » |
| établissement PNJ, producteur PNJ | un établissement, un producteur, une usine ; « établissements installés » quand il faut les distinguer des sites des joueurs |
| négociant, `distributeur`, `dist:` | un comptoir de négoce ; son propriétaire : une entreprise (maison) de négoce |
| transporteur PNJ, convoi PNJ | le transporteur de la ville, le convoi d'un transporteur |
| concurrent PNJ (`ent.concurrent`) | une entreprise concurrente, dirigée par « les investisseurs de <ville> » |
| acheteur PNJ (revente d'un bien) | un repreneur professionnel (garage, agence immobilière) ; « prix de reprise » |
| tempérament (`temperament`, `tp`) | réputation (« gestion prudente », « politique commerciale agressive »…) |
| socle | les établissements de la ville, la base (de production) |
| agent | un acteur, une entreprise, les habitants |
| robot | (banc seulement) ; dans le wiki : « joueurs simulés » |
| graine | (administration et banc) ; ailleurs : « même monde, mêmes événements » |
| écran `#/pnj` | l'**Annuaire** (`#/annuaire`, l'ancienne adresse marche toujours) |
