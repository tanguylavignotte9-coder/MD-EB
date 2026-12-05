# Journal des versions

Chaque version livrée sur `main` porte une étiquette git (`v1.0.0`, `v1.0.1`...). Le détail des choix de chaque version est dans [`docs/DECISIONS.md`](docs/DECISIONS.md) ; ce qui change pour les joueurs est aussi dans la page du wiki « Nouveautés » ([`docs/wiki/nouveautes.md`](docs/wiki/nouveautes.md)).

Numérotation : `MAJEURE.MINEURE.CORRECTIF`. Une version **mineure** (1.1, 1.2...) livre ce qui a été développé sur `beta` ; un **correctif** (1.0.1) répare un bug urgent directement sur `main`. Voir [`docs/METHODE.md`](docs/METHODE.md).

## 1.0.0 — Version stable (5 décembre 2026)

**Aucun changement de règle du jeu.** À configuration égale, la simulation donne exactement les mêmes résultats qu'en 0.6.0 : l'empreinte du banc (`npm run empreinte`) est identique au bit près (`5c95fba96ed98ae6`). Le format de la partie n'a pas changé (version d'état 5) : une partie 0.6 continue telle quelle.

- **Règles** : environ 75 constantes de comportement, jusque-là écrites dans le code (lissages, seuils, coefficients, montants de départ des PNJ), sont dans `regles/parametres.json` avec leur valeur exacte et leur explication. Les valeurs de repli cachées dans le code sont supprimées : au démarrage, un paramètre manquant ou mal typé arrête le serveur avec un message clair (schéma `server/schema-parametres.json`, `npm run schema`).
- **Administration** : quatre nouveaux réglages en direct (réserves des producteurs PNJ pendant une rumeur, patience d'un PNJ inactif, prix limite des matériaux d'entretien, vitesse de référence du fret).
- **Wiki** : 35 pages relues ; les chiffres qui viennent des règles sont lus dans les règles (`{{paramètre}}`), ainsi que les nombres structurels (`{{structure.villes}}`, produits, filières, marchés...) ; pages périmées corrigées ; nouveau test `test/wiki-chiffres.test.js`.
- **Code** : 7 fonctions mortes et 14 variables inutilisées supprimées ; exports réduits à ce qui sert ailleurs ; une clé en double corrigée (`vues-pnj.js`) ; utilitaires (`server/utilitaires.js`) et constantes techniques (`server/constantes.js`) partagés au lieu d'être recopiés ; robots rangés dans `server/robots/` ; scripts `simuler*` supprimés (remplacés par le banc).
- **Tests** : les fichiers de test trop longs sont découpés et raccourcis (aucun au-delà de 60 s) ; tests ajoutés pour le schéma des paramètres, les chiffres du wiki et les liens de la documentation.
- **Outils** : `npm run empreinte` (filet de sécurité du déterminisme).
- **Documentation** : README réécrit ; nouveaux `CLAUDE.md`, `CHANGELOG.md`, `docs/README.md`, `docs/REGLES.md`, `docs/METHODE.md`, `docs/GLOSSAIRE.md` ; ARCHITECTURE complète ; DECISIONS avec sommaire et « Règles en vigueur ». Rapports historiques rangés dans `docs/historique/`.
- **Branches** : `main` = stable, `beta` = développement.

## 0.6.0 — Le banc d'équilibrage (5 décembre 2026)

- Banc d'équilibrage (`banc.bat`, `scripts/banc.js`, `server/banc/`) : simulations accélérées en parallèle, plusieurs graines et scénarios, robots, réglages d'essai, balayages ; rapport (objectifs, hors événement / pendant / récupération, diagnostics), comparaison avec le passage précédent, interface locale.
- Objectifs d'équilibrage dans `regles/objectifs-equilibrage.json`.
- Correction : l'entretien des robots était reprogrammé chaque heure.
- Rien ne change pour les joueurs.

## 0.5.0 — Des PNJ qui sont de vraies entreprises (5 décembre 2026)

- Sociétés PNJ (identité, tempérament, mémoire) qui investissent, ferment, sont reprises, font faillite.
- Usure et entretien de tous les sites ; flottes réelles des transporteurs PNJ ; occasion PNJ.
- Réseau électrique à lignes à haute tension (capacité, pertes, péage, congestion, pannes).
- Emplacements réservés aux joueurs, filtres joueurs / PNJ, historique des prix borné.
- Équilibrage : accise en partie reversée par l'État (la masse monétaire n'est pas encore stable), marge plafonnée sur les essentiels, entrée sous 100 000 € dans chaque filière.
- Migration automatique des parties 0.4 (version d'état 5).

## 0.4.0 — Un monde entièrement physique et plus grand (5 décembre 2026)

- 20 villes, 30 produits, 12 filières ; établissements PNJ réels, négociants et convois PNJ, ports et postes frontière, centrales et réseau électrique, chantiers à matériaux livrés.
- Citerne alimentaire et camion-benne ; écran Marchés filtrable ; écran Filières ; nouveaux événements.
- Migration automatique des parties 0.3.

## 0.3.0 — Le monde vivant et l'admin (3 décembre 2026)

- Saisons, événements et rumeurs, concurrents PNJ, journal économique.
- Faillite et liquidation, marché de l'occasion, classement, palmarès, profils publics, messagerie.
- Écran d'administration ; serveur qui tient des mois (historique compacté, journal borné, relance automatique).

## 0.2.0 — Entreprendre et transporter (3 décembre 2026)

- Entreprises, immobilier, construction, production, employés, véhicules et trajets, bourse de fret, comptabilité, règles automatiques.

## 0.1.0 — Le monde et ses marchés (2 décembre 2026)

- Serveur, comptes, horloge de Paris et rattrapage, moteur à pas fixe, marchés à carnet d'ordres, habitants et producteurs PNJ, infobulles explicatives, wiki, carte de France ; `start.bat` et `tunnel.bat`.
