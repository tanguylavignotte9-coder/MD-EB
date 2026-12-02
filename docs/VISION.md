# MD$EB — Document de vision

> Version 0.2 — 2 décembre 2026. Ce document est la référence pour toutes les décisions de conception. Quand un choix n'est pas tranché ici, le module de code choisit l'option la plus simple qui respecte les piliers, et l'indique.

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

- La carte est **la France réelle** : de vraies villes (une douzaine au départ, extensible), avec des distances et durées de trajet réalistes. La route d'abord ; le rail, le fleuve et la mer plus tard.
- Les ressources naturelles suivent la géographie, de façon plausible et simplifiée (céréales en Beauce, bois dans les Landes et les Vosges, pétrole importé par les ports…).
- Chaque ville a : une **population** (qui crée la demande), un **marché local**, des **terrains/bâtiments** disponibles, des **ressources naturelles** propres (céréales, bois, minerai, pétrole…).
- **Temps réel strict : 1 minute réelle = 1 minute de jeu**, fuseau Europe/Paris. Un camion Paris→Lyon met environ 5 h réelles.
- Si le serveur est éteint (PC redémarré, coupure), au redémarrage le monde **rattrape** le temps écoulé en calcul accéléré, pour que l'heure du jeu reste celle de Paris. Jour/nuit, jours de la semaine et saisons influencent la demande, la production et les horaires (ex. moins d'achats la nuit).

## 4. L'économie

### 4.1 Les flux
Matières premières → transformation → produits finis → consommation par la population.
On commence avec **2 ou 3 chaînes courtes qui se croisent**, par exemple :
- Céréales → farine → pain
- Bois → planches → meubles
- Pétrole → carburant *(consommé par tous les transports : c'est la chaîne qui relie toutes les autres)*

### 4.2 Les marchés
- Un marché **par ville et par produit**, avec un **carnet d'ordres** (offres d'achat / de vente). Joueurs et PNJ y passent des ordres.
- **Le jeu ne fixe pas les prix** : ils émergent des ordres. La population achète selon ses besoins et son pouvoir d'achat ; les producteurs PNJ vendent selon leurs coûts.
- Les écarts de prix entre villes créent des **opportunités de transport et d'arbitrage**.
- **Spéculer** = acheter, stocker (avec un coût de stockage, voire une péremption), revendre plus tard ou ailleurs.

### 4.3 L'argent
- L'argent **entre** dans l'économie surtout par la population (salaires versés → consommation) et **sort** par les coûts (loyers, énergie, entretien, taxes…). Ces sources et ces puits sont **visibles et réglables par l'admin**.
- Chaque mouvement d'argent est une **écriture comptable** : on peut toujours retracer d'où vient et où va chaque euro.

### 4.4 Les coûts d'une entreprise
Terrain et bâtiments (achat ou loyer), salaires, énergie, matières, carburant, entretien et usure, stockage, frais de marché, taxes. Plus tard : assurances, intérêts d'emprunt.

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
- Développement en **ping-pong** : conception et prompts dans le projet Claude, code dans le module de codage.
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

Trois prompts, trois jalons. Chacun livre un jeu jouable.

| Jalon | Contenu | Ce qu'on peut faire à la fin |
|---|---|---|
| **P1 · Le monde et ses marchés** | start.bat, tunnel.bat, serveur, comptes, app responsive, horloge Paris + rattrapage, moteur de simulation, explicabilité (infobulles), wiki (y compris pages générées), carte de France, 3 chaînes de production, marchés à carnet d'ordres, population PNJ, producteurs PNJ de base | Se connecter depuis son téléphone, voir les prix vivre dans chaque ville, comprendre chacun par l'infobulle, acheter et vendre sur les marchés |
| **P2 · Entreprendre et transporter** | Entreprises, sites (achat/location), production, employés, stocks et entrepôts, comptabilité complète, véhicules, trajets en temps réel, coûts de transport, trajets récurrents et ordres permanents | Monter une boulangerie ou une société de transport, faire de l'arbitrage entre villes, lire son compte de résultat |
| **P3 · Le monde vivant et l'admin** | Entreprises PNJ concurrentes, événements, fil d'actus, classement, messagerie, panneau admin (paramètres, événements, sauvegardes, reset manuel), équilibrage, finitions | Ouvrir le jeu aux ~20 joueurs et le laisser vivre |

Au-delà (sans date) : rail/fleuve/mer, nouvelles chaînes, contrats entre joueurs, crédit, rachats.

## 12. Décisions tranchées

- **Capital de départ** : identique pour tous (montant réglable par l'admin).
- **Nouveaux arrivants** : bienvenus à tout moment, avec exactement les mêmes conditions de départ que tout le monde. Pas de compensation pour une arrivée tardive.

## 13. Questions ouvertes

(aucune pour l'instant)
