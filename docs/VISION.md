# MD$EB — Document de vision

> Version du document : 1.0 — 5 décembre 2026 (jeu en version 1.0.0). Ce document est la référence pour toutes les décisions de conception. Quand un choix n'est pas tranché ici, le module de code choisit l'option la plus simple qui respecte les piliers, et l'indique.

## 1. Le pitch

Un **bac à sable économique persistant**, en **temps réel (heure de Paris)**, pour une vingtaine de joueurs qui se connaissent.
On incarne un **entrepreneur** dans un monde moderne et vivant : on produit, on transporte, on stocke, on spécule.
Tout ce qui s'échange **existe physiquement quelque part**, tout déplacement **prend du temps**, tout a **un coût**.
L'interface est un **outil de travail diégétique** : « l'app » de l'entrepreneur, quelque part entre un CRM, un ERP et un terminal boursier.

## 2. Les 5 piliers

1. **Tout est physique.** Une tonne de blé est dans un silo précis, dans une ville précise. Pour la vendre ailleurs, il faut la transporter : véhicule, carburant, chauffeur, temps. Pas d'inventaire magique, pas de téléportation.
2. **Tout est explicable.** Chaque chiffre (prix, coût, délai, rendement) peut être survolé (PC) ou touché (mobile) pour afficher sa décomposition : « pourquoi ce prix ». Le wiki explique chaque mécanique. *Si une mécanique ne s'explique pas simplement, elle est trop compliquée.*
3. **Le monde vit sans nous.** Une population PNJ consomme, des entreprises PNJ produisent, les prix bougent, des événements surviennent. Le serveur tourne 24 h/24 ; les entreprises continuent de fonctionner pendant qu'on dort.
4. **On gère, on ne clique pas.** Le joueur prend des décisions (contrats, ordres permanents, trajets récurrents, règles d'achat/vente) ; il n'exécute pas de tâches répétitives. Session typique : 5 à 15 minutes, plusieurs fois par jour, comme on consulte une appli pro.
5. **PvPvE.** On joue contre le monde *et* les uns contre les autres. La concurrence est **purement économique** (prix, parts de marché, contrats, accès aux ressources) : pas d'espionnage, pas de sabotage, pas de coups bas. Le monde (pénuries, saisons, événements) met tout le monde sous pression.

## 3. Le monde

- La carte est **la France réelle** : **20 vraies villes** (depuis P4, extensible), avec des distances routières réelles et des durées de trajet réalistes. Chaque ville a un **rôle** (grand marché de consommation, port pétrolier, poste frontière, bassin laitier, vignoble, sidérurgie...). La route d'abord ; le rail, le fleuve et la mer plus tard.
- Les ressources naturelles suivent la géographie, de façon plausible et simplifiée (céréales en Beauce, bois dans les Landes et les Vosges, lait en Bretagne et en Normandie, vigne en Bourgogne et dans le Bordelais, fer en Lorraine, soleil dans le Sud, barrages dans les Alpes…). Une ville ne produit que ce que sa géographie permet : le reste **voyage** depuis une autre ville.
- **L'étranger** n'est accessible que par **les ports** (Le Havre, Nantes, Bordeaux, Marseille, Dunkerque, Brest) et **les postes frontière** (Lille, Strasbourg, Metz, Nice) : pétrole, charbon, uranium et minerai y arrivent, les surplus en partent.
- **Tout est physique, pour les joueurs comme pour les PNJ** : les producteurs PNJ sont de vrais établissements (stocks, salariés, électricité) ; leurs marchandises voyagent en camion (par un joueur via la bourse de fret, sinon par un convoi PNJ qui paie son carburant et met le temps réel) ; l'électricité passe par un réseau ; un bâtiment se construit avec des matériaux livrés sur le chantier ; les habitants n'achètent que dans leur ville. Ce qui reste abstrait est listé dans `docs/DECISIONS.md` (jalon P4).
- **Les PNJ sont de vraies entreprises (P5)** : chaque établissement appartient à une **société** avec un nom, une dirigeante ou un dirigeant fictif, une histoire et un **tempérament** (prudent, agressif sur les prix, bâtisseur, opportuniste, local et fidèle, spécialiste d'une filière) défini dans `regles/temperaments.json`. Elles s'**usent** et **s'entretiennent** comme les joueurs (matériaux achetés au marché + main-d'œuvre), **investissent** face à une pénurie durable (chantier à matériaux livrés, sur de vrais emplacements ; chaque ville garde des emplacements réservés aux joueurs), **ferment** ce qui perd de l'argent (le site est proposé d'occasion et peut être repris par un joueur), **réagissent** à un voisin (baisse ciblée de prix, réserves, autre marché, ententes d'achats) et peuvent **faire faillite**. Les transporteurs PNJ ont de vraies **flottes** (achat, location, révision, renouvellement ; les véhicules usagés se rachètent sur l'écran *Occasion*). Le **réseau électrique** est fait de lignes à haute tension (capacité, pertes proportionnelles à la distance, péage versé au gestionnaire fictif Haute Tension de France) : une ligne saturée ou en panne sépare des régions dont les prix divergent. La concurrence reste **purement économique** : aucun PNJ ne sabote ni n'espionne.
- Chaque ville a : une **population** (qui crée la demande), un **marché local**, des **terrains/bâtiments** disponibles, des **ressources naturelles** propres (céréales, bois, minerai, pétrole…).
- **Temps réel strict : 1 minute réelle = 1 minute de jeu**, fuseau Europe/Paris. Un camion Paris→Lyon met environ 5 h réelles.
- Si le serveur est éteint (PC redémarré, coupure), au redémarrage le monde **rattrape** le temps écoulé en calcul accéléré, pour que l'heure du jeu reste celle de Paris. Jour/nuit, jours de la semaine et saisons influencent la demande, la production et les horaires (ex. moins d'achats la nuit).

## 4. L'économie

### 4.1 Les flux
Matières premières → transformation → produits finis → consommation par la population.
Depuis P4 : **une trentaine de produits en 12 filières qui se croisent** (liste complète dans le wiki, page « Les filières », et à l'écran *Filières*) :
- Céréales → farine → pain ; Bois → planches → meubles ; Bois → pâte à papier → **emballages**
- Pétrole (importé) → carburant *(consommé par tous les transports : la chaîne qui relie toutes les autres)* → plastique
- Lait → fromage ; Bétail → viande ; Betterave → sucre ; Raisin + bouteilles → vin ; Sable + calcaire → bouteilles
- Minerai + charbon → **acier** → électroménager (avec plastique et emballages) ; Calcaire + charbon → ciment → béton
- Uranium, charbon, eau, soleil → **électricité**, distribuée par un réseau (capacité, pertes, prix qui varie dans la journée)

Les intermédiaires (emballages, acier, plastique, électricité, carburant) sont **partagés** : les joueurs d'une filière sont clients d'une autre. Les matériaux de construction (béton, acier, planches) relient toutes les filières au BTP. Chaque filière a un **site débutant** à moins de 100 000 € matériaux compris ; l'industrie lourde (raffinerie, aciérie, cimenterie, centrales) demande d'avoir déjà réussi.

### 4.2 Les marchés
- Un marché **par ville et par produit** (environ 600), avec un **carnet d'ordres** (offres d'achat / de vente). Joueurs et PNJ y passent des ordres. Les habitants n'achètent que sur le marché de leur ville ; des **négociants PNJ** comblent les manques en achetant ailleurs et en faisant transporter.
- **Le jeu ne fixe pas les prix** : ils émergent des ordres. La population achète selon ses besoins et son pouvoir d'achat ; les producteurs PNJ vendent selon leurs coûts.
- Les écarts de prix entre villes créent des **opportunités de transport et d'arbitrage**.
- **Spéculer** = acheter, stocker (avec un coût de stockage, voire une péremption), revendre plus tard ou ailleurs.

### 4.3 L'argent
- **Stabilité — objectif, pas encore atteint** : la masse monétaire devrait rester dans ±10 % de son niveau de la deuxième semaine, sans tendance durable. Ce n'est pas encore le cas (rapport P5 : −19 % sur un an, écart maximal +12 %, pente +3,9 % par 90 jours) ; c'est un objectif suivi par le banc d'équilibrage (`regles/objectifs-equilibrage.json`). Le premier jour, elle baisse (≈ −6 %, rapport P5) parce que les stocks de départ sont remplis par des importations payées à l'étranger ; l'**accise** sur le carburant, plus gros puits, est en partie **reversée** aux habitants (salaires publics) : `argent.partAcciseReversee`.
- L'argent **entre** dans l'économie surtout par la population (salaires versés → consommation) et **sort** par les coûts (loyers, énergie, entretien, taxes…). Ces sources et ces puits sont **visibles et réglables par l'admin**.
- Chaque mouvement d'argent est une **écriture comptable** : on peut toujours retracer d'où vient et où va chaque euro.

### 4.4 Les coûts d'une entreprise
Terrain et bâtiments (achat ou loyer), salaires, énergie, matières, carburant, **entretien et usure (P5 : les sites aussi s'usent, l'entretien consomme du béton, de l'acier, des planches et de la main-d'œuvre)**, stockage, frais de marché, taxes. Plus tard : assurances, intérêts d'emprunt.

## 5. Les entreprises

- Un joueur fonde une ou plusieurs entreprises (nom, siège, capital de départ).
- Secteurs au départ : **production** (exploitation, usine), **transport** (flotte, lignes), **négoce** (entrepôts, trading).
- Plus tard : services, crédit/banque, contrats entre joueurs, participations, faillites et rachats.

## 6. L'interface : l'app de l'entrepreneur

- Une application de gestion **sobre, dense, lisible**, **responsive** (PC et smartphone).
- Écrans clés : tableau de bord · carte · marchés (cours, graphiques, carnet d'ordres) · entreprises (sites, stocks, employés) · logistique (véhicules, trajets) · finances (comptabilité, compte de résultat) · notifications/messages · wiki.
- **Infobulles partout** : chaque chiffre affiche sa décomposition et un lien vers la page wiki concernée.
- Ton : un logiciel qui existe *dans* le monde du jeu, avec une touche d'humour (noms d'entreprises PNJ, fil d'actus économiques, faits divers).

## 7. Wiki et explicabilité (le cœur du projet)

- Les règles du jeu (ressources, recettes, bâtiments, véhicules, villes) sont décrites dans des **fichiers de données**, pas enfouies dans le code.
- Le wiki est **en partie généré depuis ces données** : il ne peut pas mentir sur les chiffres. Des pages rédigées à la main expliquent les concepts.
- Chaque calcul du serveur renvoie **la valeur ET sa décomposition**. Exemple : coût d'un trajet = distance × consommation × prix du carburant + salaire du chauffeur × durée + usure du véhicule.
- Pages : concepts (marché, carnet d'ordres, stocks, coûts, comptabilité), fiches (chaque ressource, bâtiment, véhicule, ville), guide de démarrage.

## 8. Social et multijoueur

- ~20 joueurs proches. Comptes simples (pseudo + mot de passe).
- Un compte **admin** avec des outils de pilotage : paramètres économiques, déclenchement d'événements, sauvegardes/restauration.
- **Monde éternel** : pas de saisons imposées. L'admin peut déclencher un **reset manuel** quand il le souhaite (avec sauvegarde de l'ancien monde et palmarès conservé).
- Classement (patrimoine, chiffre d'affaires…), fil d'actualité du monde, messagerie/annonces entre joueurs.

## 9. Architecture technique imposée

- Code versionné sur **GitHub** (repo MD$EB).
- Développement en **ping-pong** : conception et prompts dans le projet Claude, code dans Claude Code ; consignes permanentes dans `CLAUDE.md`, méthode et branches (`main` stable, `beta` développement) dans `docs/METHODE.md`.
- Serveur hébergé sur un **PC Windows personnel**, allumé en continu.
- **`start.bat`** (1 clic) : installe ce qui manque, installe/met à jour les dépendances, démarre le serveur, ouvre le jeu dans le navigateur.
- **`tunnel.bat`** (1 clic) : crée un tunnel Cloudflare gratuit et affiche l'adresse à partager aux joueurs.
- Jouable dans un **navigateur PC et smartphone**.
- Données persistées sur disque, **sauvegardes automatiques**, redémarrage sans perte.

### Règle de coût pour le développement
Le temps de calcul du module de code est payant. Il ne doit **jamais** laisser tourner un serveur ou une simulation en temps réel pour « voir ce qui se passe » :
- l'horloge du jeu est injectable : les tests simulent des jours ou des semaines en quelques secondes ;
- toute commande lancée a un délai maximal (timeout) ; aucun processus n'est laissé en arrière-plan à la fin d'une tâche ;
- on vérifie par des tests automatisés courts et des simulations accélérées, pas par l'observation.

## 10. Hors périmètre (pour l'instant)

Graphismes 3D, conduite de véhicules, combat, argent réel, application mobile native.

## 11. Feuille de route

Un prompt par jalon. Chacun livre un jeu jouable. Depuis la V1, les jalons se développent sur `beta` et sont livrés sur `main` sous forme de versions (voir `CHANGELOG.md`).

| Jalon | Contenu | Ce qu'on peut faire à la fin |
|---|---|---|
| **P1 · Le monde et ses marchés** ✅ | start.bat, tunnel.bat, serveur, comptes, app responsive, horloge Paris + rattrapage, moteur de simulation, explicabilité (infobulles), wiki (y compris pages générées), carte de France, 3 chaînes de production, marchés à carnet d'ordres, population PNJ, producteurs PNJ de base | Se connecter depuis son téléphone, voir les prix vivre dans chaque ville, comprendre chacun par l'infobulle, acheter et vendre sur les marchés |
| **P2 · Entreprendre et transporter** ✅ | Entreprises, sites (achat/location), production, employés, stocks et entrepôts, comptabilité complète, véhicules, trajets en temps réel, coûts de transport, trajets récurrents et ordres permanents | Monter une boulangerie ou une société de transport, faire de l'arbitrage entre villes, lire son compte de résultat |
| **P3 · Le monde vivant et l'admin** ✅ | Entreprises PNJ concurrentes, événements, fil d'actus, classement, messagerie, panneau admin (paramètres, événements, sauvegardes, reset manuel), équilibrage, finitions | Ouvrir le jeu aux ~20 joueurs et le laisser vivre |
| **P4 · Un monde entièrement physique et plus grand** ✅ | 20 villes, ~30 produits en 12 filières, établissements PNJ réels, négociants et convois PNJ, ports et frontières, réseau électrique, chantiers à matériaux, citerne alimentaire et benne, écran Marchés filtrable, page Filières, nouveaux événements | Choisir sa filière et sa ville, vivre du fret des PNJ, construire avec des matériaux livrés, voir chaque marchandise venir de quelque part |
| **P5 · Des PNJ qui sont de vraies entreprises** ✅ | Sociétés PNJ (identité, tempérament, mémoire), usure et entretien de tous les sites, établissements PNJ qui investissent / ferment / sont repris, flottes de transporteurs réelles, réseau électrique à lignes (capacité, pertes, péage, congestion, pannes), profils publics, carte du réseau, filtres joueurs/PNJ, historique borné, accise en partie reversée (la stabilité de la masse monétaire reste un objectif) | Voir les entreprises du monde vivre, racheter un camion ou un site PNJ d'occasion, lire la congestion du réseau, entrer dans chaque filière avec moins de 100 000 € |
| **P6 · Le banc d'équilibrage** ✅ (0.6) | Simulations accélérées en parallèle (graines, scénarios, robots, réglages d'essai, balayages), objectifs d'équilibrage, rapport avec diagnostics, comparaison, interface locale (`banc.bat`) | Mesurer l'équilibre au lieu de le deviner ; chaque réglage se prouve au banc |
| **V1 · Version stable** ✅ (1.0) | Aucun ajout de jeu : toutes les règles dans `regles/` (avec vérification au démarrage), code nettoyé, wiki aux chiffres tirés des règles, documentation complète, branches `main` (stable) et `beta` (développement) | Le même jeu, plus sûr à faire évoluer ; un nouveau chat comprend tout depuis le dépôt |
| **Suite (sur `beta`)** | Équilibrage au banc (masse monétaire stable, métiers comparables, approvisionnement), puis les pistes ci-dessous | — |

Au-delà (sans date) : rail/fleuve/mer, contrats entre joueurs (approvisionnement régulier, fret à l'abonnement), crédit, rachats, épuisement des ressources naturelles.

## 12. Décisions tranchées

- **Capital de départ** : identique pour tous (montant réglable par l'admin).
- **Nouveaux arrivants** : bienvenus à tout moment, avec exactement les mêmes conditions de départ que tout le monde. Pas de compensation pour une arrivée tardive.

## 13. Questions ouvertes

(aucune pour l'instant)
