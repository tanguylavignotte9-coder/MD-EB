# Décisions de conception

Référence : [`VISION.md`](VISION.md). Chaque fois que rien n'était tranché, l'option retenue est la plus simple compatible avec les 5 piliers (tout est physique, tout est explicable, le monde vit sans nous, on gère sans cliquer, PvPvE). Tous les nombres sont **réglables** dans `regles/` sans toucher au code (voir [`REGLES.md`](REGLES.md)).

Ce document a deux parties : d'abord **les règles en vigueur** (l'état actuel, à lire en premier), puis **l'historique** des décisions, jalon par jalon, du plus récent au plus ancien. Dans l'historique, une décision ancienne peut avoir été remplacée par une plus récente : en cas de doute, la section « Règles en vigueur » fait foi.

## Sommaire

- [Règles en vigueur (v1.0)](#règles-en-vigueur-v10)
- [Ce qui reste abstrait (v1.0)](#ce-qui-reste-abstrait-v10)
- [Fichiers renommés en V1](#fichiers-renommés-en-v1)
- [Patch « Immersion et entreprises de négoce »](#patch--immersion-et-entreprises-de-négoce-)
- [Tour d'équilibrage n° 3](#tour-déquilibrage-n-3)
- [Tour d'équilibrage n° 2](#tour-déquilibrage-n-2)
- [Tour d'équilibrage n° 1](#tour-déquilibrage-n-1)
- [Version 1.0 — Stabilisation](#version-10--stabilisation)
- [Jalon P6 — Le banc d'équilibrage](#jalon-p6--le-banc-déquilibrage)
- [Jalon P5 — Des PNJ qui sont de vraies entreprises](#jalon-p5--des-pnj-qui-sont-de-vraies-entreprises)
- [Jalon P4 — Un monde entièrement physique et plus grand](#jalon-p4--un-monde-entièrement-physique-et-plus-grand)
- [Jalon P3 — Le monde vivant et l'admin](#jalon-p3--le-monde-vivant-et-ladmin)
- [Jalon P2 — Entreprendre et transporter](#jalon-p2--entreprendre-et-transporter)
- [Jalon P1 — Le monde et ses marchés](#jalon-p1--le-monde-et-ses-marchés)

# Règles en vigueur (v1.0)

Résumé de ce qui est vrai aujourd'hui, par thème. Les valeurs sont dans `regles/` (nom du paramètre entre parenthèses) ; la raison de chaque choix est dans le jalon indiqué.

| Thème | Règle | Depuis |
|---|---|---|
| **Temps** | Temps réel de Paris ; pas fixe de 5 min (`temps.pasMinutes`) ; rattrapage après un arrêt plafonné (`temps.rattrapageMaxJours`) | P1 |
| **Déterminisme** | Tout le hasard vient de générateurs à graine sauvegardés dans l'état ; aucun `Math.random` dans le moteur ; même graine = même monde (vérifié par `npm run empreinte`) | P1, V1 |
| **Argent** | Centimes entiers ; chaque création (source) et destruction (puits) est tracée ; masse = sources − puits, vérifié | P1 |
| **Conditions de départ** | Même capital pour tous, sans stock (`argent.capitalDepartJoueur`), réglable par l'admin ; une hausse complète la fortune de ceux qui ont reçu moins ; aucune compensation d'arrivée tardive | P2 |
| **Tout est physique** | Toute marchandise est dans un site ou un véhicule ; elle voyage en camion (joueur, bourse de fret ou convoi PNJ) ; les habitants n'achètent que dans leur ville ; l'étranger ne passe que par les ports et postes frontière ; l'électricité passe par des lignes ; un site se construit avec des matériaux livrés | P2, P4, P5 |
| **Marchés** | Un carnet d'ordres par ville et par produit ; ordres à cours limité, exécutés au prix de l'ordre déjà présent ; argent ou stock réservé ; on ne croise pas ses propres ordres ; taxe sur chaque échange, des deux côtés (`argent.taxeTransaction`) | P1 |
| **Entreprises** | Au plus `entreprises.nombreMaxParJoueur` entreprises ; découvert = part du capital, plafonné, avec intérêts ; au-delà, cessation, puis ventes forcées, puis **liquidation** (dirigeant caution) | P2, P3 |
| **Anti-accaparement** | Achat plafonné par joueur (toutes ses entreprises ensemble) à une part de la demande journalière de la ville (`entreprises.antiAccaparement…`), sauf les matériaux d'un chantier (seulement ce qui manque) | P2, P4 |
| **Production des joueurs** | Recette × employés ; salaires versés aux habitants ; électricité au prix rendu de l'heure ; usure et entretien des sites | P2, P4, P5 |
| **Transport** | Capacité en t et m³, conditionnements (général, liquide, alimentaire, vrac) ; temps de conduite, pauses, repos (`transport.*`) ; carburant physique ; révisions ; navettes | P2, P4 |
| **Fret** | Payé par l'expéditeur (habitants de destination, négociant ou joueur), jamais créé ; lots des comptoirs de négoce réservés aux joueurs quelques heures (`fretPnj.delaiPublicationH`), à un prix qui monte par enchère (`fretPnj.partDepartEnchere`) jusqu'au coût de revient du transporteur PNJ (`fretPnj.margeTransporteurPnj`, `fretPnj.tauxUtilisation`), puis convoi PNJ payé à ce plafond | P2, P4, tour 2 |
| **PNJ** | Mêmes règles que les joueurs (coûts, carnet, anti-accaparement, comptabilité) ; établissements et comptoirs de négoce possédés par des entreprises à réputation ; ils investissent, ferment, sont repris ; un comptoir de négoce a un vrai dépôt et ouvre là où une ville paie durablement plus cher que le coût rendu d'ailleurs ; jamais de création d'argent ni de marchandise ; un établissement paie le loyer de ses k emplacements aux habitants et compte l'amortissement de sa construction dans son coût de revient | P3, P4, P5, tour 3 |
| **Emplacements** | Nombre limité par ville ; chaque ville garde des emplacements libres pour les joueurs (`pnj.reserveJoueursParTaille`) ; les PNJ ont leurs zones industrielles | P2, P5 |
| **Monde vivant** | Saisons (facteurs mensuels interpolés) ; événements tirés à l'heure avec rumeurs plus ou moins fiables ; période calme au début (`evenements.joursCalmeDebut`) ; concurrents PNJ | P3 |
| **Occasion** | Revente à un PNJ (décote) ou à un joueur (prix convenu) ; sites et véhicules PNJ usagés rachetables | P3, P5 |
| **Explicabilité** | Chaque valeur affichée a son explication et sa page de wiki ; les chiffres du wiki sont lus dans les règles (`{{…}}`, `{{structure.…}}`) | P1, P3, V1 |
| **Règles** | Toutes dans `regles/` ; aucune valeur de repli dans le code ; un paramètre manquant ou mal typé arrête le démarrage | V1 |
| **Administration** | Réglages en direct bornés et réversibles (`regles/reglages.json`) ; remise à zéro et restauration protégées ; droits vérifiés côté serveur | P3 |
| **Sécurité** | Serveur sur 127.0.0.1, accès extérieur par le tunnel ; une seule porte pour agir (`POST /api/action`, validée) ; limites par IP et par joueur | P1, P2 |
| **Tenir des mois** | État borné, historique compacté chaque nuit, journal borné, relance après plantage, sauvegardes quotidiennes | P3, P5 |
| **Équilibrage** | Se mesure au banc (objectifs dans `regles/objectifs-equilibrage.json`) ; chaque réglage est inscrit dans `JOURNAL-EQUILIBRAGE.md` ; les rustines sont inventoriées | P6 |
| **Masse monétaire** | Objectif : stable (±10 % après la mise en place, sans tendance). **Pas encore atteint** (rapport P5) ; l'accise est en partie reversée (`argent.partAcciseReversee`) | P5 |
| **Branches** | `main` = stable, étiquetée à chaque version ; `beta` = développement ; aucune autre branche ; pas de Pull Request | V1 |

# Ce qui reste abstrait (v1.0)

Mise à jour de la liste de P4 (les points 4, 5, 6 et 10 de P4 ont été traités en P5).

1. **L'étranger** n'est pas simulé : un prix mondial × un cours lent. L'argent des importations sort de l'économie, celui des exportations y entre. Bateaux et camions étrangers ne sont qu'un délai.
2. **Les habitants** sont une population par ville (une épargne, une demande par produit), pas des individus. Ils ne se déplacent pas.
3. **Les salariés** sont des nombres (effectif × salaire), pas des personnes ; leurs salaires vont aux habitants de la ville.
4. **Le gestionnaire du réseau électrique** est une société fictive unique ; les joueurs ne financent pas de lignes.
5. **La nature** : fermes, mines et carrières produisent sans fertilité ni épuisement.
6. **Les pertes** (péremption, casse) sont des taux par jour.
7. **L'État** (taxes) est un compte unique ; le BTP des villes (logements, voirie) est compté dans la demande des habitants.
8. Les flottes PNJ sont des **groupes** de véhicules identiques (coûts et durées exacts, pas d'identité par véhicule).

# Fichiers renommés en V1

L'historique ci-dessous cite les noms de fichiers de son époque. Correspondance :

| Avant V1 | Depuis V1 |
|---|---|
| `server/robots.js` | `server/robots/base.js` (classe Robot), `server/robots/metiers.js` (métiers), `server/robots/essai.js` (robots P2 du test) |
| `server/robots-p3.js`, `robots-p4.js`, `robots-p5.js` | `server/robots/metiers.js` et `server/robots/standard.js` (20 robots standard) |
| grille de robots dans `server/banc/monde.js` | `server/robots/grille.js` |
| `scripts/simuler.js`, `simuler-p2.js` … `simuler-p5.js` (`npm run simuler*`) | supprimés : remplacés par le banc (`npm run banc`) et `npm run empreinte` |
| `docs/RAPPORT-SIMULATION*.md`, `docs/RAPPORT-BANC-DEMO.md` | `docs/historique/` |

# Patch « Immersion et entreprises de négoce »

Pas d'équilibrage dans ce patch : les résultats du banc changent (voulu), mais l'argent et la marchandise restent exactement conservés et le monde reste approvisionné.

## Entreprises de négoce

| Décision | Raison |
|---|---|
| Les négociants deviennent les **comptoirs** d'**entreprises de négoce** : identité (nom, dirigeant·e, ville, histoire, réputation), comme les autres entreprises du monde ; regroupés à la création par ville et **famille de produits** (`negoce.familles` : alimentaire, matériaux, énergie, industrie), par groupes de `negoce.taillesGroupe` comptoirs | Mêmes règles pour tous : un comptoir est une vraie affaire, avec un propriétaire qui gagne ou perd de l'argent. |
| Chaque comptoir a un **dépôt réel** (réserve ou entrepôt, `negoce.depots`, dimensionné sur son stock visé, les ventes pendant l'acheminement et un camion, × `negoce.margeCapacite`) sur de vrais emplacements des zones de sa ville ; il paie loyer, frais fixes, électricité, entretien et usure, et compte l'amortissement | Tout est physique. Les dépôts prennent la place de l'ancien « terrain réservé au négoce » de chaque ville. |
| Le **prix** d'un comptoir ne descend jamais sous son **coût complet** (marchandise rendue + charges du dépôt), sauf en liquidation ; quand le dépôt est plein, il **commande moins** | Un négociant qui vend à perte pour vider un stock trop grand faussait les prix (constaté pendant le développement). |
| Le **fret** d'un comptoir est estimé au coût réel d'un convoi complet (`fret.coutRevientLot`), dans la dérivation comme dans le calcul d'une opportunité | Le barème fixe sous-estimait le fret de 16 % en médiane (jusqu'à × 2,9 sur les produits volumineux) : des comptoirs perdaient de l'argent dès le départ. |
| Vie : un comptoir qui perd de l'argent (marge lissée sous `pnj.fermetureMarge` pendant la patience de sa réputation) **ferme** : stock soldé, dépôt proposé d'occasion `pnj.offreSiteJours` jours puis démoli ; un dépôt plein et rentable **s'agrandit** ; une entreprise sans comptoir fait **faillite** | Comme les établissements. Chiffre d'affaires et coûts sont lissés **séparément** : un client qui achète en gros tous les trois jours ne fait pas d'un jour sans vente un jour « à −100 % ». |
| **Opportunités** : quand une ville paie durablement (`negoce.joursOpportunite` jours × le délai de la réputation) un produit plus cher que ce qu'il coûte rendu d'ailleurs, dépôt compris, avec au moins `negoce.margeOuverture` de marge, une entreprise de négoce de la ville (même famille, moins de `negoce.comptoirsMaxParSociete` comptoirs) ouvre un comptoir, sinon une nouvelle entreprise est fondée ; au plus `negoce.ouverturesMaxParJour` par jour | Le monde reste approvisionné parce que c'est **rentable**, pas par une règle de secours. Le capital vient de l'épargne des habitants (au plus `pnj.partEpargneMax`). |
| Le comptoir s'installe de préférence dans un **dépôt fermé** de la ville (racheté et réaménagé, sans chantier) ; sinon il bâtit le sien, si les matériaux sont en vente dans la ville ; un chantier sans matériaux au bout de `negoce.chantierAbandonJours` jours est abandonné | Un comptoir de béton qui attend du béton pour construire son dépôt bloquait la ville (constaté). |
| Quand le dernier producteur d'un produit ferme dans une ville, l'opportunité est examinée dès le lendemain | Le négoce prend le relais d'une usine qui ferme, au prix réel du transport. |
| **Négociants de secours supprimés** (`distribution.partSecours`) : plus de comptoir « de sécurité » là où la production locale suffit à peine | C'était une rustine (inventaire de `JOURNAL-EQUILIBRAGE.md`). Une ville qui manque attire un comptoir ; aucun filet de sécurité caché ne reste. |
| Banc : le mécanisme « négociants de secours » devient « nouvelles entreprises de négoce » (`mecanismes.negoce`, scénario `sansNegoce`) ; la vie des entreprises est mesurée **par métier** (production, transport, négoce) | Les anciens blocs restent lisibles. |
| Vérification « 30 jours sans joueur » : l'emballement compare le prix moyen des 10 derniers jours à celui des 10 jours d'avant (au lieu de deux relevés d'un jour) | Un marché vidé d'un coup tous les quelques jours (bouteilles de Lyon, bétail de Rennes) oscille de ±20 % sans s'emballer, à l'identique avant ce patch ; le verdict dépendait du jour du relevé. |

## Immersion

| Décision | Raison |
|---|---|
| Aucun mot de jeu vidéo à l'écran (PNJ, non-joueur, tempérament, socle, robot, agent, graine) ; noms de code inchangés ; table de correspondance dans `GLOSSAIRE.md` ; test `vocabulaire-ecran` (interface, textes du serveur et du moteur, wiki rédigé et généré, textes des règles affichés) | Le monde doit se lire comme un pays, pas comme un jeu. Les messages de démarrage (`regles.js`, `derivation.js`) et le banc gardent le vocabulaire technique. |
| Le tempérament s'affiche comme une **réputation** (`temperaments.json` : `nom`, `description`, `motif`) ; les infobulles le citent (« prix bas : politique commerciale agressive face à un nouveau concurrent à Lyon ») | L'explicabilité reste entière, dans la langue du monde. |
| **Annuaire** unifié (`#/annuaire`, ancien `#/pnj`) : toutes les entreprises, du monde et des joueurs (« dirigée par <pseudo> »), filtres métier / réputation / statut / « entreprises de joueurs » ; le classement des entreprises inclut celles du monde, au chiffre d'affaires des 30 derniers jours (`soc.ca30`, même mesure que pour les joueurs) | Mêmes règles, même présentation. |
| Pages du wiki renommées : « Les entreprises et leur réputation », « Les transporteurs », « Les flottes et le fret » ; nouvelle page « Les entreprises de négoce » ; les anciens noms redirigent (`REDIRECTIONS`, `server/wiki.js`) | Les liens gardés continuent de marcher. |
| Page « paramètres » du wiki : noms de section et de clé en police de code, titres lisibles pour `pnj`, `fretPnj`, `transporteursPnj`, `distribution`, `negoce` | Ce sont des noms de code, utiles pour l'administration ; le texte autour est dans la langue du monde. |

## Migration v6 → v7

Les négociants d'une partie existante (v1.0 = état v5, ou beta = état v6) deviennent des comptoirs : identifiant, argent, stocks, ordres et lots en route gardés ; un dépôt neuf (usure nulle) ; les négociants « de secours » et ceux créés en partie deviennent des comptoirs dimensionnés sur leurs ventes réelles (ils vivront ou fermeront selon leurs résultats). Ils sont regroupés en entreprises de négoce ; les zones reçoivent leurs dépôts et rendent l'ancien terrain du négoce s'il est libre. Ni argent ni marchandise créés ou détruits (`test/migration-negoce.test.js`, sur deux parties de référence).

# Tour d'équilibrage n° 3

Rapport de départ : « tour 2 - fret beton robots » (beta, commit `18ac888`, 5 graines, 365 jours). Le détail et les mesures sont dans [`JOURNAL-EQUILIBRAGE.md`](JOURNAL-EQUILIBRAGE.md).

| Décision | Raison |
|---|---|
| Un établissement PNJ paie le **loyer** de ses k emplacements (loyer d'un emplacement type de sa ville et de sa taille, variation moyenne), versé aux habitants, et compte l'**amortissement** de sa construction (k × coût de construction et matériaux ÷ durée de vie) ; les deux entrent dans son coût de revient, son prix, son plancher, ses décisions (agrandir, fermer, reprendre) et l'infobulle de son prix ; les prix de départ en tiennent compte | « Mêmes règles pour tous » : il occupait une zone gratuite, sur un seul emplacement quelle que soit sa taille, sans coût du capital ; son prix était trop bas pour un joueur qui paie tout. Modèle le plus simple : un loyer (pas d'achat de terrain), proportionnel à la taille, à la place d'une zone gratuite |
| Pas de loyer pendant un chantier ni après l'abandon ; au plus un jour d'arriéré | Comme un emplacement pas encore occupé ; pas de dette qui grossit sans fin |
| Migration de l'état **v5 → v6** : les établissements créés en partie reçoivent loyer et amortissement, calculés comme à leur création | Une partie existante doit se charger |
| `recettes.sabliere.salaireParUnite` 1000 → **680** | Convention : salaire PNJ par unité ≈ salaire d'un joueur à plein effectif ÷ 0,85 ; la sablière était à 0,58 depuis la hausse de sa capacité en P5 (test ajouté) |
| Pas de correction de la « profondeur du marché » (un site débutant pèse 0 à 5 % d'un gros marché, 18 à 95 % d'un petit) | Ce n'est pas un défaut : un petit marché rapporte moins à qui l'inonde. On mesure d'abord (nouveau tableau du rapport) |
| Banc : retour des prix jugé par rapport au **niveau normal** du marché (7 derniers jours sans aucun événement, à défaut le prix de départ) ; retour interrompu par un autre événement non jugé ; le rapport compte les faux positifs de l'ancienne référence | Le « niveau d'avant » était gonflé quand un autre événement était en cours (béton de Grenoble « jamais revenu ») |
| Banc : une case est non viable si personne n'achète le produit dans la ville ; un spéculateur sans réserve est « non installé » ; tableaux « Économie des producteurs par filière » et « Paris du spéculateur » | Distinguer l'impossible du mal joué ; décomposer les résultats |
| Robot spéculateur : prix normal pris aux heures calmes ; position jugée une fois l'achat terminé ; ne rejoue plus un pari dont les 2 dernières sorties ont rapporté moins de 3 % en moyenne | Un robot joue comme un joueur prévoyant (pas une règle du jeu) |
| La baisse ciblée d'un PNJ contre un voisin est suspendue tant que son stock lissé est sous sa cible | On ne casse pas ses prix pour des clients qu'on ne peut pas servir (rupture du vin à Montpellier) |
| **Pas de changement** du plafond des essentiels, du lissage des prix PNJ ni du loyer de la réserve pour la spéculation | Le jeu laisse déjà gagner qui lit bien (béton du boom +112 %, raisin gelé +38 %) ; le carburant plafonné là où les PNJ ont du stock protège les habitants (rustine recensée, cause dans l'inventaire) |
| Empreinte : `8ce67ffaa40f5af2` → `415a953c715d84df` | Changement voulu : loyer et amortissement des PNJ, sablière, baisse ciblée, robots |

# Tour d'équilibrage n° 2

Rapport de départ : « tour 1 - demarrage reseau pnj » (beta, commit `a72135b`, 5 graines, 365 jours). Le détail et les mesures sont dans [`JOURNAL-EQUILIBRAGE.md`](JOURNAL-EQUILIBRAGE.md).

| Décision | Raison |
|---|---|
| Prix d'un lot de négociant par **enchère montante** : de `fretPnj.partDepartEnchere` (0,9) × le plafond à la publication, jusqu'au plafond à la fin de la réservation aux joueurs ; plafond = coût de revient du transporteur PNJ (part d'un camion possédé, aller-retour à vide, chauffeur et amortissement ÷ `fretPnj.tauxUtilisation` 0,75, carburant au cours) × (1 + `fretPnj.margeTransporteurPnj` 0,05) ; convoi PNJ payé au plafond ; plus d'aléa | Le barème fixe surpayait les petits lots et ne suivait ni le coût ni la concurrence du convoi PNJ : transporteurs à +129 %/an. Le relèvement 7 → 7,5 c/t·km de P4 était une rustine |
| Les lots d'avant le changement (sans plafond) gardent leur prix fixe jusqu'à leur livraison | Pas de migration : un lot vit au plus quelques heures, et le champ `plafond` est facultatif |
| Banc : un événement électrique local étiquette l'électricité et son aval « indirects » dans toutes les villes (`propagation.electriciteNationale`) | Le réseau est maillé : un arrêt de centrale au Havre fait délester Nice, Brest et Limoges ; ces jours étaient comptés « hors événement » |
| Banc : cases « non viables » calculées à partir des règles (intrant absent et trop cher à faire venir, ressource absente), exclues des objectifs, listées avec leur raison ; chronologie du site de chaque robot liquidé ; lieu du pire jour des essentiels | Distinguer ce qui est impossible de ce qui est mal joué |
| Robots : producteur ravitaillé par la route, n'embauche qu'en produisant, plancher de vente au coût variable, effectif jugé sur 7 jours de ventes ; spéculateur « événements » sur tous les produits annoncés ; transporteur qui choisit entre prendre un lot tout de suite et attendre | Un robot joue comme un joueur prévoyant (ce ne sont pas des règles du jeu) |
| **Non appliqué** : loyer dans le coût des établissements PNJ ; critère de reprise au prix de pénurie | Touchent toutes les filières (hors du périmètre du tour) ; proposés pour le tour 3 |
| Empreinte : → `8ce67ffaa40f5af2` | Changement voulu : prix du fret, robots |

# Tour d'équilibrage n° 1

Rapport de départ : « complet test 1 » (5 graines, 365 jours). Le détail et les mesures sont dans [`JOURNAL-EQUILIBRAGE.md`](JOURNAL-EQUILIBRAGE.md).

| Décision | Raison |
|---|---|
| Un négociant démarre avec son stock visé **plus** les ventes pendant le délai d'acheminement, comme un port | Un monde neuf doit être sain dès J1 ; sans ce stock « en route », tous les négociants commandaient 40 h de ventes au premier pas et l'onde remontait les filières (prix ×4 à J4–J6) |
| La capacité de départ des lignes vient du **flux maximal** sur 12 mois × 24 h, calculé comme le moteur (ordre de mérite, usines puis ménages) ; `reseau.margeCapacite` 3,4 → 2 | L'ancienne estimation « à la pointe » se trompait d'un facteur 2 à l'infini sur certaines lignes ; deux lignes étaient saturées dès J1 |
| Un site PNJ ne s'agrandit que s'il gagne de l'argent (`pnj.extensionMargeMin`) ; une reprise exige une marge attendue aux prix du jour (`pnj.repriseMargeMin`) ; le repreneur repart de zéro ; le dernier site renfloué est compté à part | Décisions d'extension, de fermeture et de reprise cohérentes entre elles (fin des cycles reprise → extension → fermeture) |
| Vérification « 30 jours sans joueur » : un marché sans échange n'est signalé qu'à partir de J2 (les bornes de prix restent vérifiées dès J1) | Sans l'onde de démarrage, une source éloignée (lait de Brest, betterave de Reims) peut ne rien vendre au premier jour : les négociants ne rachètent que leurs ventes, à la source la moins chère |
| Robot transporteur : il ne part à vide que vers une offre qu'il peut prendre et qui paie le trajet ; il rend un véhicule loué qui ne couvre pas ses frais fixes | Le robot jouait mal (fourgon : plus de carburant que de fret) ; un robot doit jouer comme un joueur prévoyant |
| Empreinte : `5c95fba96ed98ae6` → `ceea7f915d5bd13f` | Changement voulu : démarrage des négociants, capacité du réseau, décisions PNJ, robot transporteur |
| Objectifs du banc : le spéculateur n'est jugé qu'avec des événements ; la masse monétaire est jugée sur sa **dérive** (pente ≤ 3 % / 90 j) et sa **saisonnalité** (amplitude des moyennes mensuelles ≤ 12 %), plus sur l'écart à janvier | Sans événement, la spéculation n'a pas d'objet ; une saison régulière n'est pas une instabilité |

# Version 1.0 — Stabilisation

Aucun ajout au jeu et aucun équilibrage : la V1 est le jeu de la 0.6, nettoyé, documenté et étiqueté. Point de départ : l'audit `docs/historique/AUDIT-V1.md`.

| Décision | Raison |
|---|---|
| **Empreinte** (`npm run empreinte`) enregistrée avant tout changement (`docs/historique/empreinte-v0.6.txt`, `5c95fba96ed98ae6`) et comparée après chaque étape : **identique** à la fin | Le déterminisme sert de filet de sécurité : un nettoyage qui change un seul bit du résultat est un bug. |
| Les **constantes de comportement** écrites dans le code (≈ 75) vont dans `regles/parametres.json`, **avec leur valeur exacte**, et une explication dans le `_commentaire` de leur section ; nouvelle section `immobilier` | Une seule source de vérité ; le banc peut les faire varier (réglages d'essai) ; l'admin et le wiki les voient. |
| Restent dans le code, volontairement : conversions d'unités (24 h, 365 j, ms), tolérances de calcul (`server/constantes.js`) ; interpolation du calendrier et seuil d'affichage des effets (`effets.js`) ; seuils des étiquettes d'état d'un site (`production.js`) ; tailles maximales des listes affichées ; numéros de version et valeurs de migration des anciennes parties ; podium de 3 (`actus.js`) ; nombre d'essais d'un tirage (`societes.js`) ; valeurs par défaut des objectifs du banc (`banc/etiquetage.js`, `banc/analyse.js`) ; heure de la revue du réseau ; durées affichées du classement (30 jours) | Ce ne sont pas des règles de comportement économique : technique, affichage, ou compatibilité avec des parties anciennes. |
| **Aucune valeur de repli** (`P.x \|\| 450`) : tous les paramètres sont lus tels quels ; `server/regles.js` vérifie au démarrage, avec le schéma `server/schema-parametres.json` (généré par `npm run schema`), que chacun est présent et du bon type | Un paramètre manquant faisait tourner le jeu en silence avec une valeur cachée. |
| Quatre paramètres ajoutés aux **réglages en direct** : `producteurs.facteurStockRumeur`, `pnj.joursInactiviteFermeture`, `usure.majorationAchatMateriaux`, `fret.vitesseReferenceKmH` | Ils ont un vrai sens de jeu, sont lus à chaque pas et se règlent sans risque dans leurs bornes. |
| Utilitaires partagés (`server/utilitaires.js`) et constantes techniques (`server/constantes.js`) au lieu de copies dans 7 à 12 fichiers | Une copie corrigée et pas les autres : source classique de bug. |
| Robots rangés dans `server/robots/`, leurs réglages regroupés et commentés en tête de fichier | Les noms par jalon ne disaient plus rien ; un réglage de robot n'est pas une règle du jeu. |
| Wiki : `{{structure.villes}}`, `{{structure.produits}}`, `{{structure.filieres}}`, `{{structure.marches}}`... et `{{hmin:…}}` (durées) ; test `wiki-chiffres` qui échoue sur un nombre structurel écrit en dur (sauf la page historique « Nouveautés ») | Le wiki de P1 annonçait encore 96 marchés au lieu de 600. |
| Format de l'état **inchangé** (version 5) : aucune migration | Rien dans l'état n'a changé ; une partie 0.6 continue telle quelle. |
| Tests : `monde-vivant` et `p5` découpés (nouveaux fichiers `faillite-revente`, `p5-reseau-flottes`), scénarios raccourcis à comportement testé égal ; aucun fichier au-delà de 60 s | `monde-vivant` dépassait son délai de 120 s sur une machine modeste. |

# Jalon P6 — Le banc d'équilibrage

Le banc mesure ; il ne corrige rien. Aucune valeur de `regles/` n'a été changée (seul ajout : `regles/objectifs-equilibrage.json`). Mode d'emploi et méthode : `docs/EQUILIBRAGE.md` ; registre : `docs/JOURNAL-EQUILIBRAGE.md`.

## Mesure

| Décision | Raison |
|---|---|
| Le banc utilise **le moteur du jeu tel quel** (`Simulation`, robots P4/P5), sans sauvegarde, sans compaction ni WebSocket ; les tampons d'écriture sont vidés chaque jour ; la base SQLite (en mémoire) n'est utilisée que si l'option « mesurer la base » est cochée | Même moteur = mêmes résultats que le jeu ; le reste ne fait que ralentir. |
| Une **simulation = un fil d'exécution** (`worker_threads`), une par cœur ; « 0 cœur » = tous sauf un | Intégré à Node, rien à installer ; une simulation ne se partage pas, on parallélise les graines et les scénarios. |
| Graine du monde = `monde.graine + n × 7919`, comme `simuler-p5` ; aucun `Math.random` | Déterminisme : même commit + règles + configuration + graine = même état final, bit pour bit, en série comme en parallèle (testé). |
| Mesures **une fois par jour** (minuit de Paris) : part servie = `consoHier / besoinHier` des habitants, prix, masse, flux, lignes ; les échanges sont agrégés par jour via `sim.surEchange` | Assez fin pour tous les objectifs, sans coût notable. |
| Rendement annuel d'un robot = rendement de la période × 365 / jours (**linéaire**, pas composé) ; non évalué sous 30 jours | Lisible ; le composé exagère sur 90 jours. |
| Prix de référence = **prix de départ calculé par les règles** (option : moyenne J7–J14) ; masse de référence = **moyenne J14–J21** | Le départ est le prix « juste » des règles ; la masse est encore en mise en place les deux premières semaines. |
| Période de chauffe : les 2 premiers jours ne comptent pas pour les essentiels hors événement | Le monde neuf se met en place (premiers lots en route). |
| Un objectif sans sens dans un scénario est **non évalué**, avec la raison (mécanisme absent, durée trop courte, aucune donnée) | Un « atteint » sans mesure serait un mensonge. |
| Résultats = **distributions sur les graines** (médiane, p10, p90, pire) ; chaque objectif dit quelle statistique décide | Une graine chanceuse ne doit pas cacher un problème. |

## Événements

| Décision | Raison |
|---|---|
| Étiquette par (ville, produit, jour) : direct > indirect > récupération > hors ; règle de propagation dans `regles/objectifs-equilibrage.json` (aval sur 2 étages, électricité comprise ; villes à moins de 250 km ; amont désactivé ; récupération 14 jours) | Séparer le structurel de l'accidentel, avec une règle visible et réglable. |
| Événements non cochés : `probaJour = 0` (et non retirés) ; mode « aucun » : `evenements.frequence = 0` ; isolé : `evenements.declencher` au jour choisi dans un monde sans tirage | Le tirage aléatoire garde la même suite ; aucun code du jeu modifié. |
| Mécanismes désactivables par les règles seules : concurrents (`concurrents.max = 0`), secours (`distribution.partSecours = 0`), congestion (capacité des lignes illimitée), saisons (coefficients à 1) | Les scénarios de comparaison restent le même moteur. |

## Rapport et interface

| Décision | Raison |
|---|---|
| Diagnostic **capturé au moment** où un problème apparaît (premier jour et pire jour) : offres, échanges du jour, stocks par catégorie d'acteur, négociant et lots en route, lignes électriques | La cause se lit sur la chaîne au bon moment, pas en fin de passage. |
| Gravité d'un problème = poids de l'objectif × ampleur × part des graines (× 0,7 scénario de comparaison, × 0,4 événement isolé) ; problèmes liés = même ville ou produit, jours proches | Les 5 premiers sont ceux qui comptent. |
| Empreinte = commit (lu dans `.git`, sans binaire git), sha des fichiers de `regles/`, du code de `server/`, de la configuration canonique | Comparaison fiable et « non comparable » dit clairement. |
| Interface : serveur `http` intégré sur **127.0.0.1:3210** (ou suivant), en-tête Host contrôlé, en-tête `X-Banc` exigé pour toute action, CSP stricte, un passage à la fois | Rien d'accessible par le tunnel ni par un autre site ; pas de dépendance. |
| Réglages d'essai bornés par `regles/reglages.json` quand le réglage y est, sinon ≤ 100 × la valeur actuelle ; sections techniques exclues ; `monde.graine` interdit | Éviter les fautes de frappe qui donneraient un monde absurde. |

## Corrections

| Correction | Effet |
|---|---|
| **Bug prouvé** dans `server/robots-p5.js` : l'entretien des robots lisait `rb.etat.t` (toujours indéfini) au lieu de `rb.t` | L'entretien était reprogrammé chaque heure au lieu de chaque semaine. Les résultats des robots standard peuvent différer légèrement de `docs/RAPPORT-SIMULATION-P5.md`. |

## Non vérifié dans l'environnement de développement

`banc.bat` / `scripts/banc.ps1` (Windows) n'ont pas pu être exécutés sous Linux. `test/monde-vivant.test.js` (inchangé depuis P5) dépasse ici sa limite de 120 s (162 s seul dans ce conteneur) ; il n'utilise rien de ce que la P6 a modifié.


# Jalon P5 — Des PNJ qui sont de vraies entreprises

Choix non tranchés par `docs/VISION.md`, pris seul en suivant les cinq piliers (le plus simple qui les respecte).

## Établissements, usure, chantiers

| Décision | Raison |
|---|---|
| Les PNJ construisent sur des **emplacements d'usine PNJ** (zones industrielles créées avec le monde, `zonesMarge` de plus que les besoins) et non sur les emplacements des joueurs ; ils ne convertissent un emplacement libre de joueur que s'il en reste plus de `reserveJoueursParTaille` (3) par taille et par ville | Les joueurs ont toujours de la place, c'est explicable et réglable dans `regles/parametres.json`. |
| Le monde initial est créé **à son état initial** (sites neufs) ; tout nouveau site ou agrandissement est un **chantier** : matériaux achetés sur le marché local et livrés, main-d'œuvre payée aux habitants, durée du type de site | Aucune création magique ; demande permanente de béton, acier, planches. |
| L'entretien PNJ achète ses matériaux sur le marché de la ville au plus `majorationAchatMateriaux` (1,25) × le prix, **plafonné à `plafondAchatMateriaux` (1,6) × le prix de départ** | Sans plafond, des acheteurs PNJ et des vendeurs qui s'alignent sur eux ont fait monter le béton à 900 000 € dans un essai. |
| Un PNJ investit sur une pénurie **durable** : satisfaction moyenne basse, prix élevé, **ou une part ≥ 20 % de la demande dans des villes en manque** (`tensionPartRegionale`) | La tension nationale seule ne se déclenchait presque jamais : une région en manque suffit. |
| Fermeture : perte durable (patience selon le tempérament), recapitalisations limitées, puis vente/fermeture ; site proposé d'occasion à `1 − decoteSite` de sa valeur, puis démoli | Cycle de vie explicable ; un investisseur (PNJ ou joueur) peut reprendre, jamais de création de matière. |
| Sécurité d'approvisionnement : **négociants de secours** (`distribution.partSecours` = 20 % de la demande) dans toute ville dont la production locale dépasse à peine la consommation, en plus des négociants de déficit ; les ports importent | Une récolte saisonnière ou un site usé ne laisse pas une ville sans pain (cas vu : Rennes sans céréales). |

## Transport, réseau, PNJ

| Décision | Raison |
|---|---|
| Flottes PNJ en **groupes de véhicules identiques** `{n, km, usure}` | Coûts, usure, durées et carburant restent exacts, état léger. Les véhicules PNJ usés alimentent l'occasion. |
| Réseau : **lignes haute tension** (33 lignes, capacité, pertes ∝ distance, péage au gestionnaire fictif) ; un gestionnaire entretient et **renforce** ses lignes saturées | Congestion et divergence des prix voulues ; le renforcement financé par les joueurs reste une **idée future**. |
| Alliance de PNJ : prix préférentiel de **−1,5 %** entre amis ; réaction à un voisin : baisse de prix ciblée ou recherche d'un autre marché, selon le tempérament | Simple, lisible dans les infobulles. |
| Tempéraments, personnalités, histoires : tout dans `regles/temperaments.json` ; tirés avec le flux `etat.rngSoc` | Déterminisme : même graine, mêmes PNJ. |

## Dettes de P4

| Décision | Raison |
|---|---|
| **Accise reversée** (`argent.partAcciseReversee` = 0,6) aux habitants (source `accise_reversee`), et masse de référence = **moyenne des J7–J14** | La chute du J1 est expliquée : réapprovisionnement initial par importations et accise sur les carburants (puits). Le versement stabilise la masse. |
| Prix des essentiels plafonné à `coût × (1 + margeMaxEssentiels)` (7 %) | Évite le rationnement du carburant dans les ports (un plafond sur la demande avait vidé le stock). |
| Fret PNJ : lots terminés gardés 4 h (au lieu de 24 h) | État sous 3 Mo. |
| Historique : bougies journalières > 365 j regroupées par semaine, puis par mois après 1 095 j | Base bornée (voir le rapport). |
| Spéculateur robot : achète à 0,965 × la moyenne, revend à au moins 1,03 × ; entretien des robots renouvelé chaque semaine ; coût de la plasturgie et de l'abattoir réduit (accès débutant < 100 000 €) | Les trois métiers rentables et proches ; les robots jouent comme un joueur prévoyant. |
| `partDemandeServie` (producteurs) : ancien réglage inutilisé, conservé sans effet | Évite de casser des fichiers de règles existants. |


# Jalon P4 — Un monde entièrement physique et plus grand

## Les 20 villes et leurs raisons

On garde les 12 villes de P3 et on ajoute 8 villes qui manquaient pour donner une **géographie** aux nouvelles filières. Pour chaque ville : population réelle arrondie, revenu relatif (pouvoir d'achat), ressources locales (`tags`) et **rôle**.

| Ville | Pop. | Revenu | Ressources | Rôle |
|---|---|---|---|---|
| Paris | 2,1 M | 1,30 | céréales, betterave, sable, calcaire | le grand marché de consommation, cher et riche |
| Lille | 236 k | 0,90 | céréales, betterave, sable, **frontière** | porte vers la Belgique, sucre du Nord |
| Le Havre | 166 k | 0,85 | céréales, lait, calcaire, **port**, raffinerie, nucléaire | premier port pétrolier |
| Strasbourg | 291 k | 1,00 | céréales, bois, vigne, sable, barrages, **frontière** | porte vers l'Allemagne, bois et papier |
| Rennes | 227 k | 1,00 | céréales, lait, élevage | lait et viande de l'Ouest |
| Nantes | 325 k | 1,00 | céréales, lait, sable, **port**, raffinerie | port de l'Ouest |
| Bordeaux | 262 k | 1,05 | bois, vigne, sable, soleil, nucléaire, **port** | vin et bois (Landes) |
| Toulouse | 504 k | 1,00 | céréales, élevage, sable, soleil, barrages, nucléaire | grand marché du Sud-Ouest |
| Marseille | 873 k | 0,90 | calcaire, soleil, **port**, raffinerie | pétrole et chimie (Fos), deuxième marché |
| Lyon | 522 k | 1,10 | vigne, calcaire, sable, raffinerie, nucléaire, barrages | carrefour industriel |
| Clermont-Ferrand | 147 k | 0,95 | céréales, bois, lait, élevage, barrages | fromages et élevage d'Auvergne |
| Dijon | 159 k | 0,95 | céréales, bois, élevage, vigne, calcaire | vins de Bourgogne |
| **Dunkerque** | 87 k | 0,85 | betterave, **port**, nucléaire | sidérurgie (minerai et charbon importés) |
| **Metz** | 120 k | 0,95 | minerai de fer, calcaire, nucléaire, **frontière** | la Lorraine du fer et de l'acier |
| **Reims** | 180 k | 1,00 | céréales, betterave, vigne, calcaire | Champagne : vin et sucre |
| **Grenoble** | 158 k | 1,05 | bois, lait, calcaire, barrages | hydroélectricité et ciment des Alpes |
| **Montpellier** | 300 k | 0,95 | vigne, soleil | vin et soleil du Languedoc |
| **Nice** | 342 k | 1,05 | soleil, barrages, **frontière** | porte vers l'Italie, ville de consommation |
| **Brest** | 140 k | 0,95 | lait, élevage, **port** | port de l'Atlantique, élevage breton |
| **Limoges** | 130 k | 0,90 | bois, élevage | bœuf du Limousin |

Distances : routières réelles (`regles/distances.json`, les 190 paires). Chaque ville a des emplacements à louer ou acheter (petit, moyen, grand), en nombre proportionnel à sa taille.

## Les 30 produits et leurs raisons

On voulait des filières **qui se croisent** : un même intermédiaire sert plusieurs produits finis, pour que les joueurs d'une filière soient clients d'une autre.

- **12 matières premières** : pétrole brut, charbon, combustible nucléaire, minerai de fer (les quatre surtout importés par les ports et les frontières), céréales, betterave, lait, bétail, raisin, bois, calcaire, sable.
- **10 intermédiaires partagés** : carburant (tous les transports), électricité (toutes les usines), farine, planches (meubles et chantiers), pâte à papier, **emballages** (fromage, sucre, viande, électroménager), bouteilles (vin), **acier** (électroménager et chantiers), ciment (béton), plastique (électroménager).
- **8 produits finis vendus aux habitants** : pain, viande, fromage, sucre, vin, meubles, électroménager, béton (acheté par le BTP de la ville et par les chantiers).

Chaque produit a une catégorie, un **besoin** (essentiel, courant ou plaisir), une valeur perçue par tranche de revenu, une saison s'il le faut (raisin aux vendanges, lait au printemps, électricité en hiver...) et une géographie (les villes dont les ressources le permettent). Les 12 filières sont dans `regles/filieres.json`.

## Tout est physique

| Avant (P3) | Depuis P4 |
|---|---|
| Producteur PNJ « magique » qui vend en ville | **Établissement PNJ** réel (ferme, usine, centrale) : stocks d'intrants achetés au marché, salariés payés à la population, électricité tirée du réseau, pertes |
| Chaque ville produisait de tout | Une ville ne produit que ce que ses ressources permettent ; un **négociant PNJ** achète ailleurs et fait **transporter** |
| Importations sans lieu | Uniquement par **6 ports** (Le Havre, Nantes, Bordeaux, Marseille, Dunkerque, Brest) et **4 postes frontière** (Lille, Strasbourg, Metz, Nice). Délai : 72 h par bateau, 24 h par camion |
| Électricité vendue au carnet | **Réseau** : centrales (nucléaire, charbon, barrage, solaire) appelées de la moins chère à la plus chère, capacité de raccordement par ville, 6 % de pertes, prix de gros horaire |
| Site construit contre de l'argent | **Chantier** : les matériaux (béton, acier, planches...) doivent être livrés sur place, puis les travaux durent quelques jours |
| Habitants servis par le marché national | Les habitants n'achètent **que dans leur ville** |

**Règle d'allocation du socle** (`server/derivation.js`) : on calcule la demande **nationale** de chaque produit (habitants + intrants des autres établissements), en partant des produits finis et en remontant les filières. On la répartit ensuite entre les établissements qui le font, au prorata de leur poids (`villes.json`, `socle`). On garantit ainsi que la France produit ce qu'elle consomme, avec une géographie réaliste. Les villes déficitaires reçoivent un négociant par produit manquant ; les sources sont choisies par prix rendu (achat + fret).

**Lots des négociants** : chaque lot (un camion) est publié sur la bourse de fret et **réservé aux joueurs pendant 4 h** (`transporteursPnj.delaiPublicationH`). Ensuite, le transporteur PNJ de la ville de départ l'emmène en convoi : il paie le carburant acheté au marché, les chauffeurs, la location et l'entretien, et le trajet dure le temps réel. La rémunération est exactement la même formule que celle d'un joueur.

## Ce qui reste abstrait

1. **L'étranger** n'est pas simulé : un prix mondial × un cours aléatoire. L'argent qui part en importation sort de l'économie, celui des exportations y entre. Les bateaux et camions étrangers ne sont qu'un délai.
2. **Les habitants** sont une population par ville (une épargne, une demande par produit), pas des individus. Ils ne se déplacent pas.
3. **Les salariés** sont des nombres (effectif × salaire), pas des personnes ; leurs salaires vont à la population de la ville.
4. **Les établissements PNJ** existent dès le départ, dans des zones industrielles propres au monde : sans chantier, sans emplacement des joueurs, sans usure de leurs machines.
5. **Les convois PNJ** n'ont pas de flotte individuelle : les véhicules sont loués à la journée, sans usure ni revente. En revanche, le carburant, les chauffeurs et la durée sont réels.
6. **Le réseau électrique** n'a pas de lignes : une capacité de raccordement par ville et un taux de pertes national.
7. **La nature** : les fermes, mines et carrières produisent à partir de rien (ni fertilité, ni épuisement).
8. **Les pertes** (péremption, casse) sont des taux par jour.
9. **L'État** (taxes) est un compte unique ; le BTP des villes (logements, voirie) est compté dans la demande des habitants.
10. **Les concurrents PNJ** (P3) restent des investisseurs locaux sans personnalité.

## Autres décisions

- **Actionnaires nationaux** (`producteurs.partEpargneLocaleMax` = 10 %) : un très gros établissement (la raffinerie de Nantes) prélevait périodiquement toute l'épargne de sa ville pour se recapitaliser, et Nantes ne pouvait plus acheter de carburant. Désormais, quand sa trésorerie cible dépasse 10 % de l'épargne locale, ses dividendes et recapitalisations sont partagés entre toutes les villes, au prorata de leur poids économique. L'argent reste exactement conservé.
- **Chantiers et anti-accaparement** : le plafond d'achat par joueur (P2) ne s'applique pas aux matériaux commandés pour un chantier. À la place, on ne peut commander que ce qui manque encore (requis − stock − ordres ouverts). Sans cette exception, une centrale à béton ne pouvait jamais recevoir son béton.
- **Agents horaires dès le premier pas** : négociants, douanes et transporteurs agissent à chaque heure pile **et** au tout premier pas d'une partie. Sinon le monde passe sa première heure sans carburant.
- **Site débutant** : chaque filière a un type de site marqué `debutant` qui coûte moins de 100 000 € avec ses matériaux, sur un emplacement loué. La page Filières et un test le vérifient.
- **Électricité des joueurs** : les sites des joueurs tirent le réseau au **prix rendu** de l'heure. Les centrales des joueurs (parc solaire) sont payées au **prix de gros**. Il n'y a pas d'ordre au carnet pour l'électricité.
- **Nouveaux véhicules** : citerne alimentaire (lait) et camion-benne (vrac : sable, calcaire, betterave, ciment, béton). Chaque produit a un conditionnement (`general`, `liquide`, `alimentaire`, `vrac`, `reseau`) et chaque véhicule la liste de ceux qu'il accepte.
- **Écran Marchés** : 600 lignes, ce qui est trop pour une page. Le serveur envoie une liste compacte (≈ 70 Ko) ; le filtrage, la recherche et la pagination par 60 se font sur le téléphone, et les favoris et filtres sont mémorisés dans le navigateur.

## Migration d'une partie P3 (v0.3 → v0.4)

Gardés tels quels : comptes, joueurs, entreprises, sites, véhicules, stocks, ordres, argent, comptabilité, historique des prix.

Reconstruits de façon documentée (rapport dans `etat.migrationP4`, visible à l'écran d'administration) :

- Les anciens producteurs PNJ qui correspondent à un établissement du nouveau socle sont **gardés** (argent et stocks). Les autres sont **dissous** : leur argent va à un pot commun et leurs stocks sont **confiés au négociant** de leur ville, ou perdus s'il n'y en a pas (comptés comme pertes au bilan matière).
- Les nouveaux établissements, négociants, douanes et transporteurs reçoivent leur trésorerie **depuis ce pot et l'épargne des anciennes villes**, jamais par création. Si cela ne suffit pas, chacun reçoit la même fraction de sa cible (`facteurTresorerie`, 0,43 sur la sauvegarde de test).
- Les 8 nouvelles villes reçoivent leur population, leurs emplacements et leur épargne de référence.
- Testé sur une vraie sauvegarde P3 (`test/fixtures/partie-v3.json.gz`) : argent identique au centime avant et après, comptes des joueurs inchangés.

## Réglages modifiés pour l'équilibrage

| Réglage | Avant | Après | Raison |
|---|---|---|---|
| `fret.tarifTkmBase` | 7 c/t·km | 7,5 c/t·km | Avec le carburant réellement payé et les lots PNJ, les transporteurs perdaient de l'argent à 7. À 9 c (ou avec un fixe de 80 €), ils gagnaient deux fois plus que les producteurs. |
| `producteurs.partEpargneLocaleMax` | — | 0,1 | Nouveau, voir « Actionnaires nationaux ». |
| Robot `cartonnier` | Le Havre | Strasbourg | Pas de bois au Havre : le site débutant de la filière papier n'y est pas rentable (comme pour un joueur humain). |

## Vérifications et tests modifiés

| Test ou vérification | Changement | Raison |
|---|---|---|
| `regles` : nombre de villes | 10–15 → 18–24 | Le jalon demande une vingtaine de villes. |
| `regles` : route / vol d'oiseau | ≤ 1,6 → ≤ 1,7 | Grenoble–Nice traverse les Alpes (ratio 1,64). Les autres paires restent sous 1,6. |
| `regles` : « chaque ville peut tout produire » | → « chaque ville est approvisionnée (production locale, négociant ou douane) » | La vraie géographie est l'objet du jalon. Le test est plus strict : il couvre tous les produits demandés au lieu de 7, et il exige un socle sans établissement inutile et des sources pour chaque négociant. |
| `regles` : recherche wiki sans résultat | « electricite » → « xylophone » | L'électricité a maintenant sa page. |
| `entreprises`, `monde-vivant` : outil `site()` | Le chantier reçoit ses matériaux puis passe en construction | Un site neuf est désormais un chantier. |
| `entreprises` : salaires | Lus dans `flux.internesDuJour.salaires_entreprises` | Les salaires sont un mouvement interne (entreprise → population), pas un puits. |
| `entreprises`, `monde-vivant` : version de migration | 3 → 4 | Nouvelle version de l'état. |
| `monde-vivant` : concurrents | Observés sur 6 jours au lieu de 4 | Leur site passe d'abord par un chantier. |
| `serveur` : construction par l'API | Matériaux livrés via l'API ; message d'erreur du chantier accepté | Idem. |
| `serveur` : historique | Filtré sur le produit « Pain » | Il y a beaucoup plus de marchés. |
| `simulation-acceleree` (simuler, simuler-p2/p3/p4) : prix bornés | Inclut les marchés tenus par un négociant | Plus strict : ces marchés existent depuis P4. |
| `simulation-acceleree` : emballement | Les variations de plus de 30 % sur un marché **directement touché par un événement en cours** sont listées à part, avec leur explication | Avec 600 marchés et des événements par ville (grève des dockers, gel des vignes...), un choc voulu n'est pas un emballement. Tous les autres marchés gardent le seuil de 30 %. |
| `simulation-acceleree` : bilan matière | Nouvelle vérification | Rien n'apparaît ni ne disparaît. |
| `npm test` : délai par fichier | 120 s → 300 s | Le monde est presque deux fois plus grand ; `monde-vivant` dépassait 120 s. |

Aucune vérification n'a été assouplie sur le fond. Nouveaux tests : `test/monde-physique.test.js` (8 tests ; 86 tests au total, tous verts). Nouvelle simulation : `npm run simuler-p4` (`docs/RAPPORT-SIMULATION-P4.md`).

## Non vérifié dans l'environnement de développement

Les lanceurs Windows (`start.bat`, `tunnel.bat`, `restore.bat`) n'ont pas changé, mais ils n'ont pas pu être exécutés sous Linux. L'interface a été contrôlée sur un écran de téléphone simulé (390 px) : carte, Marchés, Filières, bourse de fret, entreprises, administration, sans erreur.

# Jalon P3 — Le monde vivant et l'admin

## Constats corrigés

| Constat (fin P2) | Correction (P3) |
|---|---|
| La spéculation ne rapporte presque rien | Des **événements** (rumeurs fiables à 70–90 %, annonces programmées) créent des écarts de prix prévisibles mais risqués. Le robot spéculateur de la simulation gagne **+14 %** en 90 jours avec la plus forte volatilité (voir le rapport). |
| Le transporteur bat le boulanger intégré | Cause mesurée : l'intégré ne pouvait pas construire son moulin (trop cher pour le capital de départ) ; construction du moulin ramenée à 80 000 € et de la scierie à 95 000 €. Ajustements fins ensuite : capacité de la boulangerie 720 → 620 et du moulin 550 → 500 (sinon la boulangerie écrasait tout), partie fixe du fret 50 → 65 € (sinon le transport décrochait). Producteurs +15,7 %, transporteurs +16 %, spéculateurs +14,1 % : aucun métier ne domine (écart ≤ 2×, vérifié par la simulation). |
| Règles invisibles | Chaque limite a son infobulle et sa page ; la page **Paramètres** du wiki liste **toutes** les valeurs de `regles/parametres.json` et des réglages. Un test vérifie que chaque paramètre y figure, que chaque élément des règles a sa fiche et que **chaque lien** (pages, interface, serveur, infobulles réellement envoyées) mène à une page existante. |
| État et historiques sans limite | Compactage quotidien (bougies horaires → journalières après 35 jours, analytique résumée, vieux messages, notifications et échanges effacés), `VACUUM` le dimanche ; listes en mémoire plafonnées. État mesuré : 603 Ko au jour 90, +1,5 % sur les 30 derniers jours. |
| Entreprises en cessation qui accumulent les dettes ; terrains impossibles à revendre | **Liquidation** automatique après `faillite.heuresAvantLiquidation` heures de cessation ; **marché de l'occasion** (revente à un PNJ avec décote, ou à un joueur au prix convenu) ; fermeture volontaire. |
| Stocks valorisés au coût d'achat | **Valorisation prudente** dans le patrimoine et le classement (le bilan comptable reste au coût). |
| Pas d'écran d'administration | Écran **Admin** complet, utilisable sur smartphone (voir `docs/ADMIN.md`). |

## Monde vivant

| Décision | Raison |
|---|---|
| Événements **déterministes** : tirés une fois par heure avec le générateur à graine de l'état, catalogue dans `regles/evenements.json` (probabilité, durée, villes, effets multiplicatifs, rumeur) | Rejouable, testable, réglable sans code. |
| Une **rumeur** précède la plupart des événements (fiabilité affichée : 70–90 %) ; les annonces de l'administrateur sont toujours vraies | Donne un avantage à qui lit le journal, sans certitude : la spéculation devient un pari raisonné. |
| **Période calme** de 14 jours pour un monde neuf ou remis à zéro (ni événement aléatoire, ni concurrent PNJ) | Laisse aux joueurs le temps de s'installer. 14 plutôt que 30 : sinon un tiers des premiers mois serait figé. |
| **Saisons** = 12 facteurs mensuels par produit (demande) et par recette (coût), interpolés jour par jour (`regles/saisons.json`) | Le plus simple qui donne des variations lentes et explicables (« février : +8 % de demande de carburant »). |
| Tous les effets (saisons + événements) passent par **un seul module** de facteurs (`effets.js`), qui sait aussi les expliquer | Une seule source de vérité pour le moteur et pour les infobulles. |
| **Concurrents PNJ** = de vraies entreprises (mêmes règles que les joueurs), créées par les habitants quand la marge dépasse un seuil, retirées si elles perdent trop | PvPvE honnête : ni triche, ni avantage. Bornés (max dans le monde, 1 par ville, jamais le dernier emplacement libre, effectif limité). |
| **Journal économique** : articles générés (événements, rumeurs, gros mouvements de prix, nouveaux concurrents, faillites, paliers de patrimoine, annonces de l'admin), les 60 derniers gardés en mémoire | Le monde raconte ce qui s'y passe ; textes dans `regles/actus.json`. |

## Fin de vie et occasion

| Décision | Raison |
|---|---|
| Ordre de la liquidation : attendre les véhicules en route → annuler ordres/règles/navettes → vendre les stocks sur place (jamais sous 50 % du dernier cours, le reste est perdu) → revendre les biens à un PNJ, rendre les locations → rembourser le découvert (trésorerie, puis caution du dirigeant, puis ses autres entreprises) → effacer le reste (perte bancaire tracée) → boni au dirigeant → archiver | Aucune dette ne grossit indéfiniment ; aucune marchandise ne se téléporte ; l'argent reste traçable. |
| Le dirigeant est **caution** de son entreprise | Sinon, fonder et faire faillite en boucle serait un moyen de créer de l'argent. |
| Revente à un PNJ : terrain au prix du marché −15 %, plus 30 % de la valeur nette du bâtiment ; véhicule à sa valeur nette comptable −30 % | Toujours possible et immédiat, mais moins intéressant qu'une vente entre joueurs : il y a un vrai marché de l'occasion. |
| Après liquidation, le joueur peut **refonder** une entreprise avec ce qui lui reste (pas de capital offert) | Conditions identiques pour tous ; une faillite coûte. |

## Social

| Décision | Raison |
|---|---|
| Classements : patrimoine (valorisation prudente), rendement sur le capital reçu, chiffre d’affaires, résultat et fret sur 30 jours | Plusieurs façons de briller ; aucun classement ne récompense autre chose que l'économie. |
| **Valorisation prudente** : stock × min(dernier cours, meilleure demande) − taxe − décote de liquidité ; sans acheteur affiché, un produit consommé par les habitants est valorisé comme s'ils l'achetaient ; sinon une forte décote | On ne gonfle pas son patrimoine avec un stock invendable ; le pain d'un boulanger garde sa valeur. |
| **Messagerie** : canal général + messages privés, limites par minute et par jour, longueur bornée, texte brut échappé | Simple, sûr, sans modération automatique (entre amis ; l'admin peut suspendre). |
| **Profils publics** (entreprises, villes, palmarès) ; **palmarès** archivé à chaque remise à zéro | Mémoire des parties successives. |

## Administration

| Décision | Raison |
|---|---|
| Droits vérifiés **côté serveur** sur chaque requête `/api/admin/*` | Un joueur qui forge la requête est refusé (testé). |
| Réglages en direct (`regles/reglages.json` : chemin, bornes, pas) stockés **dans l'état** (donc sauvegardés), avec historique et retour à la valeur par défaut | Réversible et traçable ; `regles/` reste la valeur par défaut. |
| **Remise à zéro** : phrase à recopier + confirmation, sauvegarde automatique avant, palmarès archivé ; on garde comptes, messages, palmarès et réglages ; chaque joueur repart avec le même capital | Rien n'est perdu par erreur ; tout le monde repart à égalité. |
| **Restauration** depuis l'écran admin sans arrêter le serveur (la sauvegarde courante est faite juste avant ; les navigateurs se rechargent) ; `restore.bat` reste disponible serveur arrêté | Utilisable depuis un téléphone. |

## Tenir des mois

| Décision | Raison |
|---|---|
| État du monde = un seul document JSON borné ; historiques dans des tables compactées chaque nuit | Simple à sauvegarder et restaurer ; la taille ne dépend pas de la durée de la partie. |
| Journal du serveur dans `logs/serveur.log`, rotation à 2 Mo, 5 fichiers gardés | Diagnostic possible sans remplir le disque. |
| `start.bat` **relance** le serveur après un plantage (code de sortie 1), abandonne après 5 plantages en 10 minutes ; aucun service Windows ni droit administrateur | Le jeu reprend seul ; une boucle de plantages ne tourne pas indéfiniment. |
| **Tunnel fixe facultatif** : si `tools\tunnel-jeton.txt` existe, `tunnel.bat` lance le tunnel Cloudflare nommé ; sinon le tunnel rapide, inchangé | Adresse stable pour ceux qui ont un domaine, sans rien imposer aux autres. |

## Accueil et wiki

| Décision | Raison |
|---|---|
| **Parcours guidé** en 3 étapes sur l'accueil (fonder, acheter, livrer), masquable | Le nouveau joueur sait quoi faire en premier, sans tutoriel bloquant. |
| Pages du wiki écrites à la main avec des **valeurs tirées des règles** (`{{chemin}}`, `{{pct:chemin}}`, `{{eur:chemin}}`) ; un chemin inconnu empêche le démarrage | Le wiki ne peut pas mentir sur un nombre. |
| Une fiche générée par événement, et une page des saisons | Tout ce qui agit sur les prix est documenté. |

## Réglages modifiés pour l'équilibrage

| Réglage | Avant | Après | Raison |
|---|---|---|---|
| `fret.fixe` | 50 € | 65 € | Une fois la production rééquilibrée, les transporteurs gagnaient moins que les producteurs. |
| `sites.boulangerie.capaciteJour` | 720 kg | 620 kg | 12 employés faisaient le pain 20 % moins cher que les PNJ : la boulangerie écrasait les autres métiers. |
| `sites.moulin.capaciteJour` | 550 sacs | 500 sacs | Même écart de productivité, ramené. |
| `sites.moulin.construction` | 150 000 € | 80 000 € | Inaccessible avec le capital de départ : un métier entier fermé aux débutants. |
| `sites.scierie.construction` | 180 000 € | 95 000 € | Idem pour le bois. |
| `evenements.frequence` | 1 | 2 | Assez d'occasions de spéculer (44 événements en 90 jours). |
| `evenements.joursCalmeDebut` | 30 | 14 | Voir plus haut. |
| Événement *envolée du pétrole* : cours | ×1,35 | ×1,45 | Écart de prix suffisant pour payer le risque. |
| Événement *vague de froid* | bois ×0,7 | bois ×0,6, pétrole ×1,25 | Effet lisible sur plusieurs filières. |

## Vérifications de simulation modifiées

| Vérification | Changement | Raison |
|---|---|---|
| `simuler-p2` : statut du robot maladroit | Affiche « liquidée » quand son entreprise n'existe plus (au lieu de planter) | Conséquence voulue de la liquidation P3 ; le critère lui-même (le maladroit perd de l'argent sans casser le monde) est inchangé. |
| Tests `entreprises` et `monde-vivant` | Valeurs attendues lues dans les règles au lieu d'être écrites en dur | Les règles ont changé pour l'équilibrage ; le comportement testé est le même. |

Aucune vérification n'a été assouplie. `simuler-p3` est nouvelle (voir `docs/RAPPORT-SIMULATION-P3.md`).

## Non vérifié dans l'environnement de développement

Comme pour P1 et P2, les lanceurs Windows (`start.bat` avec relance automatique, `tunnel.bat` avec tunnel fixe) n'ont pas pu être exécutés sous Linux : ils sont en tête de la liste de vérification manuelle.

# Jalon P2 — Entreprendre et transporter

## Écarts à la vision corrigés

| Écart constaté (P1) | Correction (P2) |
|---|---|
| Stock « en compte » attaché au joueur, sans lieu (inventaire magique, pilier 1) | Toute marchandise est dans un **site** ou un **véhicule**. Le joueur n'a plus de stock ; il ne peut plus passer d'ordre en son nom propre, seulement via une entreprise et un lieu dans la ville du marché. |
| Stock de départ offert (céréales, farine) | Supprimé : conditions de départ = un capital, rien d'autre. |
| Capital de départ fixé dans les règles, non réglable par l'admin (§12) | Réglable par l'admin (`/api/admin/conditions`). Une hausse **complète** la fortune de ceux qui ont reçu moins : tout le monde, y compris les nouveaux arrivants, a reçu exactement la même somme. |
| `VISION.md` absent pendant P1 (piliers déduits de la consigne) | Les piliers de P1 étaient les mêmes en substance ; les décisions P1 ci-dessous restent valables sauf mention contraire. |

## Migration d'une partie P1

| Décision | Raison |
|---|---|
| Le monde est conservé (prix, habitants, PNJ, grand livre) ; l'état passe en version 2 au premier chargement | Aucune partie perdue. |
| Les stocks « en compte » des joueurs sont **supprimés** et leurs ordres annulés (l'argent réservé est rendu) ; leur fortune est complétée jusqu'au nouveau capital | Ces stocks n'avaient pas de lieu physique ; les déplacer arbitrairement dans un site aurait été une téléportation. La perte est faible (quelques sacs) et compensée par le capital, identique pour tous. |

## Entreprises et argent

| Décision | Raison |
|---|---|
| Capital de départ du joueur : **100 000 €** (fortune personnelle), sans stock | Assez pour fonder une petite boulangerie ou louer deux camions, pas assez pour tout faire. |
| Au plus **3 entreprises** par joueur, capital minimum **1 000 €**, pris sur la fortune personnelle | Permet de séparer les métiers sans multiplier les comptes. |
| Chaque entreprise a sa trésorerie et un **découvert autorisé** = 50 % du capital, plafonné à 50 000 €, au taux de **12 %/an** (intérêts calculés à chaque pas, versés au puits « intérêts ») | Simple, lisible, et coûteux si on en abuse. |
| Au-delà du découvert : **cessation d'activité** (sites arrêtés, règles suspendues, notification). Après **48 h**, ventes forcées des stocks au prix du marché. Un **apport** qui ramène la trésorerie à ≥ 0 relance l'entreprise | Une entreprise mal gérée perd de l'argent, sans faillite ni rachat (prévus plus tard par la vision). |
| Dividendes et apports libres entre la fortune et l'entreprise, chacun tracé | Le joueur reste maître de son argent. |
| **Plafond d'achat anti-accaparement par joueur** (toutes ses entreprises ensemble) : 30 % de la demande journalière de la ville pour ce produit, au moins 100 unités/jour | Les robots ont montré qu'un plafond par entreprise se contournait en fondant trois entreprises. |
| **60 actions par minute** et par joueur (ordres, constructions, départs…) | Protège le serveur exposé par le tunnel, sans gêner un joueur humain. |

## Immobilier, production, employés

| Décision | Raison |
|---|---|
| Deux sortes d'**emplacements** : locaux (en ville) et terrains (zone d'activités), en nombre limité selon la population ; prix = base × (population ÷ 500 000)^0,3 × niveau de revenu × petite variation | Les grandes villes ont plus de places mais plus chères. |
| Achat ou location ; l'argent va aux **habitants de la ville** (propriétaires locaux). Un terrain acheté est un actif non amorti, **non revendable en P2** | Pas de puits caché ; la revente viendra avec les rachats. |
| Construction en **temps réel** (quelques heures à plusieurs jours selon le type) | Pilier « tout prend du temps ». |
| Production = recette × employés présents ; **salaire 110 €/jour**, versé en continu à la population de la ville | Les salaires sont la principale entrée d'argent des habitants (vision §4.3). |
| Le **pain est périssable** (30 %/jour du stock non réservé à la vente) | Une boulangerie doit vendre au jour le jour ; pas de spéculation sur le pain. |
| Transferts entre deux lieux de la **même ville** instantanés, avec un coût de manutention (3 €/t) | Le transport intra-urbain n'apporte rien au jeu en P2. |

## Transport

| Décision | Raison |
|---|---|
| 4 véhicules (fourgon, porteur, semi, citerne), capacité en **tonnes et en m³** ; les liquides (carburant) voyagent **uniquement en citerne** | Assez de choix sans tableur. |
| Achat ou location à la journée ; chauffeur payé par jour d'utilisation ; entretien au km et **révision** obligatoire tous les N km | Coûts visibles et explicables. |
| Distances routières réelles entre préfectures ; règles de conduite simplifiées : **pause 45 min toutes les 4 h 30**, **9 h de conduite** puis **11 h de repos** | Un Paris–Marseille prend vraiment plus d'une journée en porteur. |
| Le carburant est **physique** : d'abord le réservoir, puis le carburant stocké par l'entreprise dans la ville de départ, sinon acheté à la pompe (au marché local) ; consommation augmentée par l'usure | La chaîne pétrole relie toutes les autres (vision §4.1). |
| Chargement et déchargement **instantanés**, payés en manutention (3 €/t) aux habitants | Le temps de trajet suffit à rendre le transport coûteux ; une attente de quai n'apporterait rien de plus en P2. |
| **Navettes** : un véhicule répète un aller-retour avec chargement et déchargement automatiques | Pilier « on gère, on ne clique pas ». |
| Les trajets se calculent **pas à pas** et donnent le même résultat après une panne et un rattrapage | Testé. |

## Bourse de fret

| Décision | Raison |
|---|---|
| Des **expéditeurs PNJ** publient des offres (2 par million d'habitants et par heure, 8 au plus par ville) ; le transporteur est payé par la **population de destination** | Pas de création d'argent : le fret est une dépense des habitants. |
| Tarif ≈ 50 € fixe + **0,07 €/t·km** (avec un aléa de −15 % à +20 %), majoré pour les petits lots ; pénalité de 50 % en cas de retard | Avec 0,06 €, un transporteur bien géré ne gagnait que 0,5 à 3,7 % par mois ; à 0,07 € il gagne environ 13 %. |
| Les joueurs peuvent aussi publier des offres de fret (payées par leur entreprise) | Un boulanger sans camion peut faire transporter. |
| Le hasard du fret a son **propre générateur** | Ajouter du fret ne modifie pas le reste du monde (simulations comparables). |

## Prix des PNJ

| Décision | Raison |
|---|---|
| Le prix demandé par un producteur PNJ suit son stock **lissé sur 24 h** (et non instantané) | Sans lissage, le cycle hebdomadaire des meubles laissait un spéculateur gagner 32 % par mois sans risque ; avec, 0,6 %. |

## Comptabilité, automatisation, notifications

| Décision | Raison |
|---|---|
| Comptabilité **par nature** (achats, salaires, loyers, carburant…), coût des matières **incorporé aux stocks** (coût moyen pondéré) | Le compte de résultat ne plonge pas quand on achète du stock. |
| Chaque mouvement d'argent d'une entreprise est une **écriture** ; les marges sont ventilées par site, véhicule et produit | Vision §4.3 ; vérifié chaque jour par la simulation (trésorerie = somme des écritures, bilan équilibré). |
| Bilan simplifié : immobilisations nettes + stocks + trésorerie = capital − dividendes + résultats cumulés | Lisible par un amateur. |
| **Règles permanentes** d'achat et de vente (prix limite, stock cible / minimum, prix fixe ou aligné sur le marché), 30 au plus par entreprise ; un achat se place comme un ordre ordinaire | Les règles ne contournent aucune limite (plafond, réservation). |
| Notifications dans l'application seulement (pas d'e-mail ni de notification système), 200 gardées par joueur | Simple ; pas de service externe. |

## Technique

| Décision | Raison |
|---|---|
| L'état reste **un seul document JSON** sauvegardé toutes les 5 minutes | Mesuré : 471 Ko et 6 ms par sauvegarde avec 6 joueurs actifs (voir `RAPPORT-SIMULATION-P2.md`). À revoir si la partie grossit beaucoup. |
| Joueurs-robots (`server/robots.js`) passant par **exactement** la même validation que le navigateur | Les simulations testent les vraies règles, pas un raccourci. |

# Jalon P1 — Le monde et ses marchés

> Les lignes de P1 qui concernent le stock « en compte », le stock de départ ou le capital de 10 000 € sont **remplacées** par les décisions P2 ci-dessus.

### Temps et moteur

| Décision | Raison |
|---|---|
| Pas fixe de **5 minutes** | Assez fin pour voir les heures de pointe, assez gros pour être frugal (288 pas/jour, quelques ms chacun). |
| Rattrapage plafonné à **60 jours** | Au-delà, le monde reprend à l'instant présent (le temps manquant est noté) : évite des minutes de calcul après un très long arrêt. |
| Hasard à graine (mulberry32), état sauvegardé | Déterminisme : rejouable et testable. |
| Argent en **centimes entiers** | Aucune dérive d'arrondi ; l'identité comptable est exacte au centime. |

### Économie

| Décision | Raison |
|---|---|
| **12 villes** : Paris, Lille, Le Havre, Strasbourg, Rennes, Nantes, Bordeaux, Toulouse, Marseille, Lyon, Clermont-Ferrand, Dijon | Couverture du territoire, ports pétroliers (Le Havre, Marseille), raffineries, plaines céréalières (Beauce/Nord), forêts (Landes, Vosges, Massif central). |
| Populations = **aires urbaines** réelles, arrondies | Ordres de grandeur réalistes de la demande. |
| Unités : pétrole en baril, carburant en hectolitre, céréales en quintal, farine en sac de 25 kg, pain en kg, bois et planches en m³, meubles à l'unité | Unités du commerce réel, compréhensibles. |
| Producteurs **PNJ** dans chaque ville où la géographie le permet, + **importateurs** (plus chers, coût de transport selon la distance) | L'économie tourne sans joueur, et chaque ville est approvisionnée. Les importateurs plafonnent les prix (pas de pénurie absurde). |
| Prix PNJ = coût × (1 + marge) ajusté selon le stock (plancher 0,85 × coût, plafond 3 × coût) ; production = ventes moyennes + correction du stock | Règle simple et explicable ; la première version (réaction brutale) oscillait fortement, celle-ci est stable. |
| Habitants : demande par **tranches** de prix (« indispensable », « normal », « si c'est bon marché »), modulée par l'heure, le jour et le **pouvoir d'achat** (racine de l'épargne/épargne de référence, borné 0,6–1,4) | Demande élastique et explicable en une infobulle. |
| **Sources** d'argent : dotation initiale, capital des joueurs, revenus extérieurs des habitants. **Puits** : dépenses hors filières, importations, accise sur les carburants, taxe de 0,3 % sur les transactions | Tout est tracé et réglable dans `regles/parametres.json`. La masse monétaire se stabilise (+6 % au bout de 30 jours, dérive < 1 % sur les 10 derniers jours). |
| **Cours mondiaux** (pétrole, céréales, bois) qui varient lentement autour de 1 | Les prix bougent un peu d'eux-mêmes, de façon réaliste, sans dériver. |
| Les PNJ versent leur trésorerie excédentaire en dividendes aux habitants de leur ville, et sont recapitalisés par eux s'ils manquent d'argent | Circuit fermé : l'argent des entreprises ne s'accumule pas et ne disparaît pas. |

### Joueurs et marchés

| Décision | Raison |
|---|---|
| Capital de départ **10 000 €**, plus 20 q de céréales et 10 sacs de farine **en compte à Paris** (ville par défaut, modifiable à l'inscription) | Permet d'acheter et de vendre dès la première minute. Réglable. |
| Ordres **à cours limité** uniquement, exécution au prix de l'ordre déjà présent, priorité prix puis ancienneté | Fonctionnement standard d'une bourse, simple à expliquer. |
| L'argent ou le stock d'un ordre est **réservé** tant que l'ordre est ouvert | Impossible de vendre deux fois la même chose. |
| Un joueur ne peut pas croiser ses propres ordres | Empêche la manipulation des prix affichés. |
| Pas de transport en P1 : le stock d'un joueur reste dans la ville où il a été acheté | Conforme à la consigne. |

### Comptes et sécurité

| Décision | Raison |
|---|---|
| Pseudo 3–20 caractères, mot de passe ≥ 8 caractères | Simple, suffisant entre amis. |
| Session de 30 jours, prolongée à chaque visite | Pas besoin de se reconnecter sur son téléphone. |
| Le **premier compte** créé est administrateur (rôle stocké, sans écran dédié en P1) | Conforme à la consigne ; les outils d'administration viendront plus tard. |
| Serveur sur `127.0.0.1` seulement | L'extérieur ne passe que par le tunnel. |

### Interface

| Décision | Raison |
|---|---|
| Thème sombre sobre et dense, une colonne sur mobile | « Professionnel » et lisible sur téléphone. |
| Carte de France en SVG dessinée à la main (contour simplifié) | Pas de service de cartes externe, pas de dépendance, fonctionne hors ligne. |
| Graphiques en SVG maison (bougies horaires, 7 jours) | Pas de bibliothèque de graphiques à charger. |
| Pas d'écran d'administration | Hors périmètre P1. |

### Non vérifié dans l'environnement de développement

Les lanceurs Windows (`start.bat`, `tunnel.bat`, `restore.bat` et les scripts PowerShell) n'ont **pas pu être exécutés** : le développement s'est fait sous Linux, sans PowerShell. Ils sont à tester en premier (voir la liste de vérification manuelle de la Pull Request).
