# Rapport de simulation P4 — 90 jours, monde physique complet, 20 joueurs-robots

Généré par `npm run simuler-p4` le 04/12/2026 00:25:32. Aucun serveur lancé : tout est calculé d'un coup.

- Période : 90 jours à partir du lundi 2 février 2026, 0 h (heure de Paris) — **25 920 pas** de 5 minutes, calculés en **129 s**.
- Monde : 20 villes, 30 produits, 600 marchés ; 181 établissements PNJ, 215 négociants, 10 ports et postes frontière, 20 transporteurs PNJ, un réseau électrique.
- Paramètres du jeu tels quels (`regles/`), y compris les 14 jours calmes du début (ni événement aléatoire ni nouveau concurrent PNJ).
- Les robots jouent comme des humains : mêmes actions que l'interface, une fois par heure de jeu, et ne lisent que ce qu'un joueur voit. Code : `server/robots-p4.js` (repris de P3, mis à jour pour les chantiers, l'électricité et les nouveaux véhicules).
- La base est sauvegardée toutes les 6 h (SQLite en mémoire) et compactée chaque jour, comme en production.

## Vérifications

| Vérification | Résultat | Détail |
|---|---|---|
| Argent exactement conservé : masse = sources − puits = somme des comptes, chaque jour, au centime | ✅ OK | 91 relevés exacts |
| Comptabilité de chaque entreprise (joueurs et PNJ) : trésorerie = écritures, bilan équilibré, chaque jour | ✅ OK | oui |
| Matière exactement conservée : pour chaque produit, stock initial + production + importations − consommation − exportations − pertes = stock final, chaque jour | ✅ OK | 30 produits × 91 relevés exacts |
| Chaque filière fonctionne seule : les essentiels (pain, carburant, électricité...) servis à 90 % au moins (moyenne des villes, chaque jour à partir du J2) | ✅ OK | carburant 91,8 %, électricité 96,7 %, pain 98,3 % |
| Chaque filière a une entrée débutant rentable (son robot gagne de l'argent, ou un site débutant y dégage plus de 5 % de marge aux prix de fin de période) | ✅ OK | les 12 filières |
| Aucune filière scandaleusement rentable : aucun robot ne gagne plus de 100 % en 90 jours, aucun site débutant à plus de 60 % de marge | ✅ OK | meilleur robot +76,1 % |
| Prix bornés : sur chaque marché actif, entre 0,4 et 2,5 fois le niveau du J2 (hors marchés touchés par un événement en cours) | ✅ OK | 402 marchés actifs, aucun dépassement |
| Le fret des négociants PNJ fait travailler les transporteurs joueurs (lots pris par les joueurs, transporteurs rentables) | ✅ OK | 1580 lots PNJ transportés par les joueurs (842 232 €), 120743 par les convois PNJ ; rendement moyen des transporteurs +28,3 % |
| Les passifs ne perdent ni ne gagnent rien (aucun coût caché) | ✅ OK | +0 % |
| Pas de boucle d'argent infini : le seul argent créé pour les joueurs est leur capital de départ | ✅ OK | capital créé 2 000 000 € = reçu 2 000 000 € |
| Masse monétaire stable (±30 % sur la période) | ✅ OK | -18,2 % |
| Le monde vit : des événements ont lieu (au moins 5 sur la période) | ✅ OK | 43 événements |
| Coût d'un pas : moyenne < 10 ms | ✅ OK | 4.26 ms en moyenne, 26.4 ms au plus |
| Taille de l'état < 3 Mo, et croissance < 10 % sur les 30 derniers jours | ✅ OK | 2681 Ko (J60 : 2714 Ko) |

## Bilan matière (sur toute la période)

Unités de chaque produit. « Stock » = tout ce qui existe physiquement : stocks des PNJ et des habitants, sites et véhicules des joueurs, lots en route. L'électricité ne se stocke pas : elle est produite et consommée dans le même pas (pertes en ligne comprises).

| Produit | Stock initial | Production | Importations | Consommation | Exportations | Pertes | Stock final | Écart |
|---|---|---|---|---|---|---|---|---|
| Pétrole brut (bl) | 791 271 | 0 | 8 687 612 | 8 878 601 | 0 | 0 | 600 282 | exact |
| Charbon (t) | 31 567 | 0 | 223 742 | 237 761 | 0 | 0 | 17 548 | exact |
| Combustible nucléaire (kg) | 984 | 0 | 10 203 | 10 496 | 0 | 0 | 691 | exact |
| Minerai de fer (t) | 9 739 | 27 797 | 111 428 | 137 893 | 0 | 0 | 11 071 | exact |
| Céréales (q) | 82 375 | 2 898 145 | 2 198 | 2 889 174 | 1 386 | 0 | 92 158 | exact |
| Betterave sucrière (t) | 6 996 | 256 794 | 0 | 250 664 | 0 | 6 251 | 6 876 | exact |
| Lait (hL) | 76 325 | 6 047 800 | 0 | 4 940 918 | 0 | 1 114 541 | 68 666 | exact |
| Bétail (tête) | 3 893 | 164 197 | 0 | 164 121 | 0 | 0 | 3 968 | exact |
| Raisin (q) | 13 084 | 836 169 | 0 | 745 433 | 0 | 93 175 | 10 645 | exact |
| Bois d'œuvre (m³) | 18 932 | 673 871 | 0 | 665 323 | 3 723 | 0 | 23 758 | exact |
| Calcaire (t) | 14 573 | 527 064 | 0 | 529 454 | 0 | 0 | 12 183 | exact |
| Sable et graviers (t) | 30 254 | 816 068 | 0 | 801 739 | 0 | 0 | 44 583 | exact |
| Carburant (hL) | 361 731 | 10 379 615 | 0 | 10 204 862 | 0 | 0 | 536 483 | exact |
| Électricité (MWh) | 0 | 5 255 428 | 0 | 4 940 102 | 0 | 315 326 | 0 | exact |
| Farine (sac) | 84 006 | 2 931 834 | 0 | 2 915 800 | 0 | 0 | 100 040 | exact |
| Planches (m³) | 12 362 | 316 507 | 0 | 308 550 | 0 | 40 | 20 279 | exact |
| Pâte à papier (t) | 517 | 10 769 | 0 | 10 679 | 0 | 0 | 607 | exact |
| Emballages (t) | 340 | 9 708 | 0 | 9 628 | 0 | 0 | 421 | exact |
| Bouteilles (mil.) | 3 062 | 74 367 | 0 | 74 543 | 0 | 0 | 2 886 | exact |
| Acier (t) | 3 492 | 86 183 | 114 | 83 636 | 0 | 0 | 6 154 | exact |
| Ciment (t) | 15 560 | 347 020 | 0 | 337 746 | 0 | 0 | 24 834 | exact |
| Plastique (t) | 341 | 6 214 | 0 | 6 140 | 0 | 0 | 415 | exact |
| Pain (kg) | 436 140 | 91 118 755 | 0 | 78 410 564 | 0 | 12 721 365 | 422 966 | exact |
| Viande (kg) | 1 399 320 | 45 972 208 | 103 564 | 39 028 214 | 0 | 6 528 160 | 1 918 718 | exact |
| Fromage (kg) | 1 663 585 | 49 409 180 | 0 | 46 498 312 | 266 855 | 1 982 156 | 2 325 442 | exact |
| Sucre (kg) | 1 058 100 | 32 553 746 | 57 | 32 177 900 | 1 260 | 0 | 1 432 743 | exact |
| Vin (bout.) | 2 641 620 | 74 543 261 | 0 | 73 692 901 | 136 438 | 0 | 3 355 542 | exact |
| Meubles (u) | 27 306 | 946 580 | 0 | 940 302 | 0 | 0 | 33 584 | exact |
| Électroménager (u) | 24 893 | 613 992 | 0 | 607 711 | 0 | 0 | 31 173 | exact |
| Béton (m³) | 16 355 | 964 990 | 0 | 960 434 | 0 | 0 | 20 911 | exact |

## Satisfaction des habitants

Part du besoin servie, moyenne des villes : la plus basse de la période (à partir du J2) et en fin de période ; entre parenthèses, la ville la plus mal servie un jour donné.

| Produit | Groupe | Plus basse (moyenne des villes) | Ville la plus mal servie | Fin de période |
|---|---|---|---|---|
| Carburant | Essentiels | 91,8 % | 63 % | 98,5 % |
| Électricité | Essentiels | 96,7 % | 76,1 % | 100 % |
| Planches | BTP de la ville | 97,6 % | 53,1 % | 100 % |
| Acier | BTP de la ville | 99,2 % | 91,9 % | 99,8 % |
| Pain | Essentiels | 98,3 % | 89,3 % | 100 % |
| Viande | Courants | 96,7 % | 64,6 % | 96,7 % |
| Fromage | Courants | 98,1 % | 76,9 % | 100 % |
| Sucre | Courants | 99 % | 80,4 % | 100 % |
| Vin | Plaisirs | 98,1 % | 63 % | 98,3 % |
| Meubles | Plaisirs | 94,2 % | 75,5 % | 98,1 % |
| Électroménager | Plaisirs | 94,4 % | 66,1 % | 96,5 % |
| Béton | BTP de la ville | 96,9 % | 52,1 % | 99,4 % |

## Rentabilité par filière (entrée débutant)

Pour chaque filière : le robot qui y débute (site débutant, emplacement loué, capital de 99 000 €), et la meilleure estimation d'un site débutant aux prix de fin de période (effectif aux deux tiers, intrants et électricité au prix du marché, salaires, loyer).

| Filière | Robot | Rendement du robot | Meilleur site débutant (ville) | Marge estimée | Capital nécessaire |
|---|---|---|---|---|---|
| Céréales et pain | boulanger-paris | +21,6 % | Exploitation céréalière (Rennes) | +30,2 % | 97 160 € |
| Bois et meubles | menuisier-nantes | +25,1 % | Menuiserie (Bordeaux) | +23,5 % | 100 853 € |
| Pétrole, carburant et plastique | plasturgiste-marseille | +3,6 % | Atelier de plasturgie (Le Havre) | +17,9 % | 119 371 € |
| Lait et fromage | fromager-rennes | +36 % | Fromagerie (Le Havre) | +18,8 % | 82 871 € |
| Betterave et sucre | betteravier-reims | +17,7 % | Exploitation betteravière (Dunkerque) | +18,9 % | 77 248 € |
| Vigne et vin | vigneron-bordeaux | +15,2 % | Chai (Montpellier) | +20 % | 73 537 € |
| Élevage et viande | boucher-limoges | +67,3 % | Abattoir (Clermont-Ferrand) | +18,8 % | 121 424 € |
| Acier et électroménager | electromenager-lille | +8,7 % | Atelier d'électroménager (Lille) | +24 % | 95 123 € |
| Calcaire, ciment et béton | betonnier-lyon | -1 % | Carrière de calcaire (Le Havre) | +26,6 % | 71 773 € |
| Sable et verre | sablier-toulouse | +3,2 % | Sablière (Lyon) | +20,7 % | 65 120 € |
| Bois, papier et emballages | cartonnier-strasbourg | +7,7 % | Cartonnerie (Strasbourg) | +23,8 % | 103 628 € |
| Électricité | solaire-montpellier | +9,6 % | Parc solaire (Bordeaux) | +41,8 % | 78 594 € |

## Rentabilité par métier

Richesse = **patrimoine** tel qu'affiché au classement. Rendement = richesse finale ÷ capital de départ reçu − 1. Volatilité = écart type des variations quotidiennes de richesse.

| Métier | Robots | Rendement moyen | Du moins bon au meilleur | Volatilité quotidienne moyenne |
|---|---|---|---|---|
| **producteur** | 12 | **+17,9 %** | -1 % → +67,3 % | 0,1 % |
| **transporteur** | 4 | **+28,3 %** | +6,8 % → +76,1 % | 0,9 % |
| **speculateur** | 2 | **-1,1 %** | -4,9 % → +2,7 % | 5,1 % |
| **passif** | 1 | **+0 %** | +0 % → +0 % | 0 % |
| **maladroit** | 1 | **-91,4 %** | -91,4 % → -91,4 % | 9,5 % |

| Robot | Métier | J0 | J30 | J60 | J90 | Rendement |
|---|---|---|---|---|---|---|
| boulanger-paris | producteur | 100 000 € | 106 530 € | 113 501 € | 121 563 € | **+21,6 %** |
| menuisier-nantes | producteur | 100 000 € | 108 527 € | 117 832 € | 125 083 € | **+25,1 %** |
| plasturgiste-marseille | producteur | 100 000 € | 103 971 € | 103 496 € | 103 612 € | **+3,6 %** |
| fromager-rennes | producteur | 100 000 € | 111 395 € | 123 235 € | 135 967 € | **+36 %** |
| betteravier-reims | producteur | 100 000 € | 105 929 € | 112 340 € | 117 742 € | **+17,7 %** |
| vigneron-bordeaux | producteur | 100 000 € | 104 580 € | 109 585 € | 115 177 € | **+15,2 %** |
| boucher-limoges | producteur | 100 000 € | 120 260 € | 142 893 € | 167 306 € | **+67,3 %** |
| electromenager-lille | producteur | 100 000 € | 105 800 € | 109 216 € | 108 708 € | **+8,7 %** |
| betonnier-lyon | producteur | 100 000 € | 100 770 € | 99 709 € | 98 989 € | **-1 %** |
| sablier-toulouse | producteur | 100 000 € | 100 273 € | 101 565 € | 103 242 € | **+3,2 %** |
| cartonnier-strasbourg | producteur | 100 000 € | 104 666 € | 105 722 € | 107 653 € | **+7,7 %** |
| solaire-montpellier | producteur | 100 000 € | 101 699 € | 105 580 € | 109 588 € | **+9,6 %** |
| transport-paris | transporteur | 100 000 € | 102 968 € | 103 984 € | 106 762 € | **+6,8 %** |
| transport-lyon | transporteur | 100 000 € | 106 077 € | 110 573 € | 108 414 € | **+8,4 %** |
| transport-rennes | transporteur | 100 000 € | 104 626 € | 110 298 € | 121 938 € | **+21,9 %** |
| transport-marseille | transporteur | 100 000 € | 127 936 € | 152 373 € | 176 084 € | **+76,1 %** |
| speculateur-lille | speculateur | 100 000 € | 99 408 € | 98 789 € | 95 114 € | **-4,9 %** |
| opportuniste-nantes | speculateur | 100 000 € | 62 968 € | 104 738 € | 102 656 € | **+2,7 %** |
| passif-nice | passif | 100 000 € | 100 000 € | 100 000 € | 100 000 € | **+0 %** |
| maladroit-clermont | maladroit | 100 000 € | 8 589 € | 8 589 € | 8 589 € | **-91,4 %** |

Actions refusées par le jeu : 
- transport-paris — accepterFret : Cette offre n'est plus disponible. (1 fois)

## Activité du fret

- Lots des négociants PNJ transportés par les **joueurs** : **1580**, pour 842 232 € de rémunération (planches 175, vin 167, acier 161, farine 161, sable et graviers 158, ciment 106, bouteilles 101, céréales 95).
- Lots emmenés par les **convois PNJ** (non pris à temps) : **120743**, en 81803 convois (120190 véhicules loués, carburant brûlé et chauffeurs payés comme pour un joueur).
- Missions des transporteurs robots : transport-paris 495, transport-lyon 258, transport-rennes 278, transport-marseille 550.

## Électricité

Prix au détail en fin de période : 95,19 € le MWh (gros 33,08 €). Pertes en ligne : 6 %.

## Prix (dernier échange, relevé à minuit)

| Marché | J2 | J30 | J60 | J90 |
|---|---|---|---|---|
| Pain · Paris | 2,89 € | 2,92 € | 2,92 € | 2,95 € |
| Farine · Paris | 8,16 € | 7,93 € | 8,09 € | 7,91 € |
| Céréales · Reims | 16,15 € | 15,82 € | 16,28 € | 15,79 € |
| Carburant · Lyon | 176,92 € | 154,36 € | 172,55 € | 153,20 € |
| Carburant · Marseille | 176,17 € | 158,91 € | 170,44 € | 158,70 € |
| Bois d'œuvre · Clermont-Ferrand | 59,97 € | 37,78 € | 52,57 € | 50,03 € |
| Meubles · Nantes | 197,23 € | 187,69 € | 190,56 € | 192,99 € |
| Vin · Bordeaux | 2,47 € | 2,47 € | 2,42 € | 2,59 € |
| Fromage · Rennes | 8,75 € | 8,06 € | 7,68 € | 7,71 € |
| Électroménager · Lille | 218,65 € | 197,17 € | 204,56 € | 213,58 € |
| Béton · Lyon | 88,80 € | 78,45 € | 87,49 € | 90,77 € |
| Acier · Metz | 487,21 € | 410,54 € | 441,47 € | 477,14 € |
| Emballages · Le Havre | 781,84 € | 693,07 € | 682,68 € | 661,95 € |
| Viande · Limoges | 8,16 € | 7,71 € | 7,51 € | 8,13 € |
| Sucre · Reims | 0,60 € | 0,57 € | 0,57 € | 0,58 € |

## Masse monétaire

| Jour | Masse | Sources − puits | Somme des comptes | Identité |
|---|---|---|---|---|
| J0 | 521 989 683 € | 521 989 683 € | 521 989 683 € | exacte |
| J1 | 477 122 237 € | 477 122 237 € | 477 122 237 € | exacte |
| J30 | 440 553 742 € | 440 553 742 € | 440 553 742 € | exacte |
| J60 | 453 537 228 € | 453 537 228 € | 453 537 228 € | exacte |
| J90 | 427 150 462 € | 427 150 462 € | 427 150 462 € | exacte |

Sources et puits cumulés sur la période :

| Catégorie | Type | Montant |
|---|---|---|
| Dotation initiale du monde | source | 520 779 683 € |
| Capital de départ des joueurs | source | 2 000 000 € |
| Revenus extérieurs des habitants | source | 3 222 638 266 € |
| Dépenses hors filières | puits | 1 661 843 249 € |
| Importations | puits | 655 551 307 € |
| Exportations | source | 2 538 067 € |
| Accise sur les carburants | puits | 934 164 887 € |
| Taxe sur les transactions | puits | 42 320 889 € |
| Équipements et travaux | puits | 1 120 000 € |
| Locations de véhicules | puits | 13 957 396 € |
| Entretien des véhicules | puits | 11 847 745 € |
| Intérêts bancaires | puits | 81 € |

## Concurrents PNJ et événements

En fin de période : **6** entreprise(s) PNJ — Maison Garcia (menuiserie, Lyon), Ateliers Dupont (menuiserie, Bordeaux), Fils de Muller (chai, Reims), Société Michel (boulangerie, Le Havre), Ateliers Legrand (boulangerie, Metz), Établissements Garcia (chai, Montpellier).
Entreprises fermées : maladroit-clermont Catastrophe (faillite).
Événements : Grève des dockers (Nantes, J29, termine) ; Tempête en forêt (Clermont-Ferrand, J29, termine) ; Vague de froid (France, J30, dementi) ; Salon de la maison (Metz, J32, termine) ; Salon de la maison (Limoges, J33, termine) ; Vague de froid (France, J33, termine) ; Boom immobilier (Clermont-Ferrand, J37, termine) ; Gel des vignes (Strasbourg, J37, termine) ; Fête locale (Nantes, J38, termine) ; Gel des vignes (Dijon, J39, termine) ; Arrêt de centrale (Bordeaux, J41, termine) ; Pénurie de carburant (Marseille, J42, termine) ; Arrêt de centrale (Dunkerque, J45, termine) ; Gel des vignes (Lyon, J47, termine) ; Salon des vins (Clermont-Ferrand, J50, termine) ; Vague de froid (France, J52, termine) ; Boom immobilier (Dunkerque, J52, termine) ; Salon des vins (Lille, J57, termine) ; Pénurie de carburant (Nantes, J58, dementi) ; Grève des transports routiers (Marseille, J56, termine) ; Grève des transports routiers (Grenoble, J59, termine) ; Grève des transports routiers (Bordeaux, J60, termine) ; Salon de la maison (Paris, J62, termine) ; Grève des dockers (Le Havre, J61, termine) ; Ouverture d'une usine (Reims, J64, termine) ; Fête locale (Limoges, J68, termine) ; Tempête en forêt (Dijon, J66, termine) ; Salon des vins (Lyon, J69, termine) ; Mauvaise récolte (Toulouse, J67, termine) ; Boom immobilier (Bordeaux, J71, termine) ; Envolée des métaux (France, J73, termine) ; Salon des vins (Paris, J77, termine) ; Fête locale (Lyon, J78, termine) ; Grève des transports routiers (Montpellier, J80, termine) ; Ouverture d'une usine (Rennes, J81, termine) ; Ouverture d'une usine (Paris, J84, termine) ; Ouverture d'une usine (Montpellier, J81, termine) ; Ouverture d'une usine (Clermont-Ferrand, J84, termine) ; Mauvaise récolte (Lille, J82, termine) ; Salon de la maison (Nantes, J85, dementi) ; Envolée du pétrole (France, J87, actif) ; Épizootie (Brest, J87, actif) ; Épizootie (Rennes, J90, rumeur).

## Taille des données et coût du calcul

| Mesure | Valeur |
|---|---|
| Pas calculés | 25 920 |
| Temps moyen d'un pas (493 agents, 600 marchés, 26 entreprises, 20 sites, 9 véhicules) | **4.26 ms** |
| Pas le plus long | 26.4 ms |
| Décisions des 20 robots | 0.8 s au total |
| Sauvegarde (état + historique, SQLite) | 30.0 ms en moyenne (360 sauvegardes) |
| Compactage quotidien | 68.1 ms en moyenne |
| Taille de l'état (JSON) : J1 → J60 → J90 | 2633 Ko → 2714 Ko → **2681 Ko** |
| Lignes en base : J60 → J90 | 378 034 → 462 360 |

## Ce que cette simulation ne prouve pas

- Elle suit **une seule** suite de tirages au sort (la graine du monde).
- Les robots jouent des stratégies simples ; des humains feront mieux (ou pire). Un seul robot par filière : son rendement dépend aussi de la ville choisie.
- 90 jours de février à mai : les effets de l'été (moisson, vendanges, vacances) ne sont pas couverts.
