# Rapport de simulation P4 — 90 jours, monde physique complet, 20 joueurs-robots

Généré par `npm run simuler-p5` le 05/12/2026 10:42:12. Aucun serveur lancé : tout est calculé d'un coup.

- Période : 90 jours à partir du lundi 2 février 2026, 0 h (heure de Paris) — **25 920 pas** de 5 minutes, calculés en **148 s**.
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
| Chaque filière fonctionne seule : les essentiels (pain, carburant, électricité...) servis à 90 % au moins (moyenne des villes, chaque jour à partir du J2) | ✅ OK | carburant 94,4 %, électricité 93,3 %, pain 95,3 % |
| Chaque filière a une entrée débutant rentable (son robot gagne de l'argent, ou un site débutant y dégage plus de 5 % de marge aux prix de fin de période) | ✅ OK | les 12 filières |
| Aucune filière scandaleusement rentable : aucun robot ne gagne plus de 100 % en 90 jours, aucun site débutant à plus de 60 % de marge | ✅ OK | meilleur robot +52,5 % |
| Prix bornés : sur chaque marché actif, entre 0,4 et 2,5 fois le niveau du J2 (hors marchés touchés par un événement en cours) | ✅ OK | 402 marchés actifs, aucun dépassement |
| Le fret des négociants PNJ fait travailler les transporteurs joueurs (lots pris par les joueurs, transporteurs rentables) | ✅ OK | 1632 lots PNJ transportés par les joueurs (838 385 €), 126333 par les convois PNJ ; rendement moyen des transporteurs +20,6 % |
| Les passifs ne perdent ni ne gagnent rien (aucun coût caché) | ✅ OK | +0 % |
| Pas de boucle d'argent infini : le seul argent créé pour les joueurs est leur capital de départ | ✅ OK | capital créé 2 000 000 € = reçu 2 000 000 € |
| Masse monétaire stable (±30 % sur la période) | ✅ OK | -14,1 % |
| Le monde vit : des événements ont lieu (au moins 5 sur la période) | ✅ OK | 41 événements |
| (P3, rétabli) Les trois métiers (producteur, transporteur, spéculateur) sont rentables | ❌ ÉCHEC | producteur +13,6 %, transporteur +20,6 %, speculateur -0,8 % |
| (P3, rétabli) Le meilleur rendement moyen est au plus 2 fois le moins bon | ❌ ÉCHEC | rapport 205915500.00 |
| (P3) Le spéculateur est plus volatil que le producteur | ✅ OK | 6,2 % contre 0,2 % |
| (P4, 5b) Accès débutant : le capital nécessaire pour entrer dans chaque filière est inférieur à 100 000 € | ❌ ÉCHEC | Pétrole, carburant et plastique 100 976 €, Élevage et viande 103 006 € |
| (P4, 5d) Masse monétaire : après la première semaine, elle reste à ±10 % du niveau de la deuxième semaine (J7–J14) | ❌ ÉCHEC | écart maximal +11,5 % (niveau de référence : 503 696 652 €) |
| (P4, 5d) Masse monétaire : pas de tendance durable (pente sur les derniers 90 jours inférieure à 3 % par 90 jours) | ❌ ÉCHEC | pente -7,1 % par 90 jours |
| (P4, 5e) Approvisionnement par ville : chaque essentiel servi à plus de 80 % chaque jour dans chaque ville, hors événement qui touche la ville | ❌ ÉCHEC | 2 cas hors événement sur 5 340 (ville × jour × essentiel) : J4 rennes pain 5,2 %, J5 rennes pain 55 % ; 33 cas pendant un événement |
| (P4, 5f) Base de données bornée : croissance projetée sur un an < 600 000 lignes (bougies anciennes regroupées par semaine puis par mois) | ❌ ÉCHEC | 479 596 lignes en fin de période ; projection 1 934 668 lignes/an |
| Les PNJ construisent : au moins un nouveau site PNJ ouvert ou agrandi sur la période | ✅ OK | 3 sites ouverts, 1 agrandissements |
| Les PNJ entretiennent leurs sites : usure moyenne des sites actifs < 60 %, et aucun site arrêté par usure en fin de période | ✅ OK | usure moyenne 15,8 %, 0 site(s) à 100 % |
| Les PNJ ferment et sont repris : au moins une fermeture, et le monde reste approvisionné | ❌ ÉCHEC | 0 fermetures, 0 reprises, 0 sociétés en faillite |
| Usure et entretien visibles aussi chez les joueurs : les sites des joueurs portent une usure et sont entretenus | ✅ OK | 20 sites de joueurs, 14 entretiens |
| Les transporteurs PNJ ont une vraie flotte (achetée ou louée, usée, renouvelée) | ✅ OK | 725 véhicules en 20 flottes |
| Réseau : la congestion apparaît (au moins une ligne saturée un jour) et se résout (les prix de gros se ré-unifient) | ✅ OK | 88 jours avec ligne saturée ; écart de prix entre villes jusqu'à ×2.59 (fin : ×1.08) |
| Coût d'un pas : moyenne < 10 ms | ✅ OK | 4.97 ms en moyenne, 28.5 ms au plus |
| Taille de l'état < 3 Mo, et croissance < 10 % sur les 30 derniers jours | ✅ OK | 2094 Ko (J60 : 2284 Ko) |

## Bilan matière (sur toute la période)

Unités de chaque produit. « Stock » = tout ce qui existe physiquement : stocks des PNJ et des habitants, sites et véhicules des joueurs, lots en route. L'électricité ne se stocke pas : elle est produite et consommée dans le même pas (pertes en ligne comprises).

| Produit | Stock initial | Production | Importations | Consommation | Exportations | Pertes | Stock final | Écart |
|---|---|---|---|---|---|---|---|---|
| Pétrole brut (bl) | 791 602 | 0 | 9 360 859 | 9 160 170 | 0 | 0 | 992 291 | exact |
| Charbon (t) | 32 883 | 0 | 266 218 | 280 629 | 0 | 0 | 18 472 | exact |
| Combustible nucléaire (kg) | 986 | 0 | 10 537 | 10 828 | 0 | 0 | 694 | exact |
| Minerai de fer (t) | 11 171 | 37 907 | 136 124 | 172 345 | 0 | 0 | 12 858 | exact |
| Céréales (q) | 82 375 | 2 986 213 | 1 802 | 2 971 914 | 99 | 0 | 98 378 | exact |
| Betterave sucrière (t) | 6 996 | 254 676 | 0 | 249 864 | 0 | 5 687 | 6 121 | exact |
| Lait (hL) | 76 325 | 6 133 174 | 0 | 4 963 268 | 0 | 1 170 096 | 76 135 | exact |
| Bétail (tête) | 3 893 | 164 458 | 0 | 163 637 | 0 | 0 | 4 714 | exact |
| Raisin (q) | 13 084 | 819 725 | 0 | 738 370 | 0 | 84 906 | 9 533 | exact |
| Bois d'œuvre (m³) | 19 626 | 703 268 | 0 | 697 317 | 3 060 | 0 | 22 517 | exact |
| Calcaire (t) | 15 791 | 563 051 | 0 | 564 980 | 0 | 0 | 13 861 | exact |
| Sable et graviers (t) | 33 184 | 868 537 | 0 | 848 151 | 0 | 0 | 53 570 | exact |
| Carburant (hL) | 361 930 | 10 710 830 | 27 418 | 10 545 038 | 0 | 0 | 555 139 | exact |
| Électricité (MWh) | 0 | 5 424 575 | 0 | 5 002 550 | 0 | 422 025 | 0 | exact |
| Farine (sac) | 84 006 | 3 132 913 | 0 | 3 109 446 | 0 | 0 | 107 473 | exact |
| Planches (m³) | 12 711 | 332 408 | 0 | 321 306 | 0 | 40 | 23 773 | exact |
| Pâte à papier (t) | 517 | 10 833 | 0 | 10 725 | 0 | 0 | 625 | exact |
| Emballages (t) | 340 | 9 750 | 0 | 9 658 | 0 | 0 | 432 | exact |
| Bouteilles (mil.) | 3 062 | 74 344 | 0 | 73 837 | 0 | 0 | 3 569 | exact |
| Acier (t) | 3 957 | 107 715 | 529 | 103 607 | 0 | 1 | 8 593 | exact |
| Ciment (t) | 16 681 | 370 706 | 0 | 358 056 | 0 | 0 | 29 331 | exact |
| Plastique (t) | 341 | 6 218 | 0 | 6 144 | 0 | 0 | 415 | exact |
| Pain (kg) | 436 140 | 97 170 172 | 0 | 78 500 583 | 0 | 18 520 434 | 585 295 | exact |
| Viande (kg) | 1 399 320 | 45 836 679 | 103 564 | 38 979 132 | 0 | 6 464 306 | 1 896 125 | exact |
| Fromage (kg) | 1 663 585 | 49 632 678 | 0 | 46 364 306 | 43 195 | 2 325 284 | 2 563 478 | exact |
| Sucre (kg) | 1 058 100 | 32 449 852 | 0 | 32 184 396 | 0 | 0 | 1 323 556 | exact |
| Vin (bout.) | 2 641 620 | 73 837 035 | 0 | 73 052 713 | 93 778 | 0 | 3 332 164 | exact |
| Meubles (u) | 27 306 | 952 026 | 45 | 941 728 | 0 | 0 | 37 649 | exact |
| Électroménager (u) | 24 893 | 614 402 | 0 | 607 206 | 0 | 0 | 32 088 | exact |
| Béton (m³) | 17 747 | 1 023 017 | 0 | 1 014 525 | 0 | 4 | 26 236 | exact |

## Satisfaction des habitants

Part du besoin servie, moyenne des villes : la plus basse de la période (à partir du J2) et en fin de période ; entre parenthèses, la ville la plus mal servie un jour donné.

| Produit | Groupe | Plus basse (moyenne des villes) | Ville la plus mal servie | Fin de période |
|---|---|---|---|---|
| Carburant | Essentiels | 94,4 % | 62,9 % | 97,8 % |
| Électricité | Essentiels | 93,3 % | 64,4 % | 100 % |
| Planches | BTP de la ville | 93,8 % | 31,4 % | 100 % |
| Acier | BTP de la ville | 90,9 % | 20,6 % | 99,5 % |
| Pain | Essentiels | 95,3 % | 5,2 % | 100 % |
| Viande | Courants | 96,9 % | 64,7 % | 100 % |
| Fromage | Courants | 99,2 % | 83,5 % | 99,2 % |
| Sucre | Courants | 99,9 % | 97,5 % | 100 % |
| Vin | Plaisirs | 96,5 % | 58 % | 99,5 % |
| Meubles | Plaisirs | 95,2 % | 76,4 % | 98,8 % |
| Électroménager | Plaisirs | 95 % | 56,9 % | 96,5 % |
| Béton | BTP de la ville | 83,3 % | 0 % | 99,7 % |

## Rentabilité par filière (entrée débutant)

Pour chaque filière : le robot qui y débute (site débutant, emplacement loué, capital de 99 000 €), et la meilleure estimation d'un site débutant aux prix de fin de période (effectif aux deux tiers, intrants et électricité au prix du marché, salaires, loyer).

| Filière | Robot | Rendement du robot | Meilleur site débutant (ville) | Marge estimée | Capital nécessaire | Entrée rentable la moins chère (ville) |
|---|---|---|---|---|---|---|
| Céréales et pain | boulanger-paris | +10,8 % | Exploitation céréalière (Rennes) | +29,7 % | 91 795 € | 62 429 € (Boulangerie, Lille) |
| Bois et meubles | menuisier-nantes | +22,9 % | Menuiserie (Strasbourg) | +21,2 % | 89 911 € | 89 674 € (Menuiserie, Lyon) |
| Pétrole, carburant et plastique | plasturgiste-marseille | +4,2 % | Atelier de plasturgie (Marseille) | +15,3 % | 100 976 € | 100 976 € (Atelier de plasturgie, Marseille) |
| Lait et fromage | fromager-rennes | +24,9 % | Fromagerie (Rennes) | +19,6 % | 70 837 € | 70 837 € (Fromagerie, Rennes) |
| Betterave et sucre | betteravier-reims | +18,8 % | Exploitation betteravière (Dunkerque) | +21,8 % | 73 463 € | 73 201 € (Exploitation betteravière, Lille) |
| Vigne et vin | vigneron-bordeaux | +8,8 % | Chai (Strasbourg) | +23,8 % | 68 635 € | 68 520 € (Chai, Lyon) |
| Élevage et viande | boucher-limoges | +40,2 % | Abattoir (Dijon) | +15,1 % | 103 006 € | 103 006 € (Abattoir, Dijon) |
| Acier et électroménager | electromenager-lille | +27,1 % | Atelier d'électroménager (Lille) | +26,3 % | 88 135 € | 88 135 € (Atelier d'électroménager, Lille) |
| Calcaire, ciment et béton | betonnier-lyon | -6,3 % | Carrière de calcaire (Le Havre) | +25,8 % | 68 856 € | 60 599 € (Centrale à béton, Lyon) |
| Sable et verre | sablier-toulouse | -2,7 % | Sablière (Lyon) | +14,4 % | 61 216 € | 60 869 € (Sablière, Lille) |
| Bois, papier et emballages | cartonnier-strasbourg | +5,9 % | Cartonnerie (Strasbourg) | +26 % | 91 852 € | 91 852 € (Cartonnerie, Strasbourg) |
| Électricité | solaire-montpellier | +8,4 % | Parc solaire (Bordeaux) | +44,7 % | 77 110 € | 76 008 € (Parc solaire, Marseille) |

## Rentabilité par métier

Richesse = **patrimoine** tel qu'affiché au classement. Rendement = richesse finale ÷ capital de départ reçu − 1. Volatilité = écart type des variations quotidiennes de richesse.

| Métier | Robots | Rendement moyen | Du moins bon au meilleur | Volatilité quotidienne moyenne |
|---|---|---|---|---|
| **producteur** | 12 | **+13,6 %** | -6,3 % → +40,2 % | 0,2 % |
| **transporteur** | 4 | **+20,6 %** | -15,5 % → +52,5 % | 0,9 % |
| **speculateur** | 2 | **-0,8 %** | -1,5 % → -0,1 % | 6,2 % |
| **passif** | 1 | **+0 %** | +0 % → +0 % | 0 % |
| **maladroit** | 1 | **-91,4 %** | -91,4 % → -91,4 % | 9,5 % |

| Robot | Métier | J0 | J30 | J60 | J90 | Rendement |
|---|---|---|---|---|---|---|
| boulanger-paris | producteur | 100 000 € | 102 737 € | 106 371 € | 110 817 € | **+10,8 %** |
| menuisier-nantes | producteur | 100 000 € | 105 341 € | 113 704 € | 122 857 € | **+22,9 %** |
| plasturgiste-marseille | producteur | 100 000 € | 103 148 € | 103 776 € | 104 194 € | **+4,2 %** |
| fromager-rennes | producteur | 100 000 € | 104 945 € | 113 852 € | 124 855 € | **+24,9 %** |
| betteravier-reims | producteur | 100 000 € | 106 463 € | 113 111 € | 118 846 € | **+18,8 %** |
| vigneron-bordeaux | producteur | 100 000 € | 103 555 € | 107 599 € | 108 752 € | **+8,8 %** |
| boucher-limoges | producteur | 100 000 € | 107 863 € | 124 638 € | 140 158 € | **+40,2 %** |
| electromenager-lille | producteur | 100 000 € | 105 992 € | 114 699 € | 127 069 € | **+27,1 %** |
| betonnier-lyon | producteur | 100 000 € | 97 915 € | 95 455 € | 93 683 € | **-6,3 %** |
| sablier-toulouse | producteur | 100 000 € | 98 713 € | 97 523 € | 97 268 € | **-2,7 %** |
| cartonnier-strasbourg | producteur | 100 000 € | 102 965 € | 104 257 € | 105 856 € | **+5,9 %** |
| solaire-montpellier | producteur | 100 000 € | 101 094 € | 105 532 € | 108 384 € | **+8,4 %** |
| transport-paris | transporteur | 100 000 € | 96 281 € | 87 786 € | 84 500 € | **-15,5 %** |
| transport-lyon | transporteur | 100 000 € | 113 716 € | 124 179 € | 140 042 € | **+40 %** |
| transport-rennes | transporteur | 100 000 € | 101 273 € | 98 420 € | 105 361 € | **+5,4 %** |
| transport-marseille | transporteur | 100 000 € | 110 278 € | 127 230 € | 152 463 € | **+52,5 %** |
| speculateur-lille | speculateur | 100 000 € | 95 366 € | 99 470 € | 99 855 € | **-0,1 %** |
| opportuniste-nantes | speculateur | 100 000 € | 106 885 € | 97 762 € | 98 469 € | **-1,5 %** |
| passif-nice | passif | 100 000 € | 100 000 € | 100 000 € | 100 000 € | **+0 %** |
| maladroit-clermont | maladroit | 100 000 € | 8 581 € | 8 581 € | 8 581 € | **-91,4 %** |

Actions refusées par le jeu : aucune.

## Activité du fret

- Lots des négociants PNJ transportés par les **joueurs** : **1632**, pour 838 385 € de rémunération (planches 170, vin 161, sable et graviers 154, acier 146, carburant 140, ciment 132, farine 110, sucre 97).
- Lots emmenés par les **convois PNJ** (non pris à temps) : **126333**, en 82402 convois (125866 véhicules loués, carburant brûlé et chauffeurs payés comme pour un joueur).
- Missions des transporteurs robots : transport-paris 415, transport-lyon 411, transport-rennes 269, transport-marseille 538.

## Électricité

Prix au détail en fin de période : 95,93 € le MWh (gros 34,85 €). Pertes en ligne : 3 %.

## Prix (dernier échange, relevé à minuit)

| Marché | J2 | J30 | J60 | J90 |
|---|---|---|---|---|
| Pain · Paris | 2,81 € | 2,82 € | 2,82 € | 2,80 € |
| Farine · Paris | 8,62 € | 8,70 € | 8,60 € | 8,17 € |
| Céréales · Reims | 16,13 € | 17,54 € | 17,61 € | 16,29 € |
| Carburant · Lyon | 179,39 € | 156,11 € | 159,39 € | 156,70 € |
| Carburant · Marseille | 154,79 € | 162,34 € | 155,39 € | 155,53 € |
| Bois d'œuvre · Clermont-Ferrand | 56,69 € | 49,24 € | 51,03 € | 49,42 € |
| Meubles · Nantes | 201,33 € | 185,67 € | 182,43 € | 192,73 € |
| Vin · Bordeaux | 2,55 € | 2,42 € | 2,36 € | 2,67 € |
| Fromage · Rennes | 9,96 € | 7,89 € | 7,98 € | 7,97 € |
| Électroménager · Lille | 222,29 € | 201,06 € | 197,74 € | 220,66 € |
| Béton · Lyon | 91,82 € | 80,70 € | 88,42 € | 89,18 € |
| Acier · Metz | 535,76 € | 455,10 € | 522,95 € | 438,86 € |
| Emballages · Le Havre | 785,37 € | 739,82 € | 686,31 € | 671,33 € |
| Viande · Limoges | 8,33 € | 7,14 € | 7,74 € | 7,79 € |
| Sucre · Reims | 0,58 € | 0,60 € | 0,60 € | 0,61 € |

## Masse monétaire

| Jour | Masse | Sources − puits | Somme des comptes | Identité |
|---|---|---|---|---|
| J0 | 545 564 984 € | 545 564 984 € | 545 564 984 € | exacte |
| J1 | 511 074 771 € | 511 074 771 € | 511 074 771 € | exacte |
| J30 | 467 419 736 € | 467 419 736 € | 467 419 736 € | exacte |
| J60 | 455 731 891 € | 455 731 891 € | 455 731 891 € | exacte |
| J90 | 468 410 739 € | 468 410 739 € | 468 410 739 € | exacte |

Sources et puits cumulés sur la période :

| Catégorie | Type | Montant |
|---|---|---|
| Dotation initiale du monde | source | 544 354 984 € |
| Capital de départ des joueurs | source | 2 000 000 € |
| Revenus extérieurs des habitants | source | 3 222 638 266 € |
| Dépenses hors filières | puits | 2 138 403 485 € |
| Importations | puits | 709 613 018 € |
| Exportations | source | 701 360 € |
| Accise sur les carburants | puits | 966 442 067 € |
| Taxe sur les transactions | puits | 43 188 162 € |
| Équipements et travaux | puits | 2 400 000 € |
| Locations de véhicules | puits | 3 651 054 € |
| Entretien des véhicules | puits | 17 139 493 € |
| Intérêts bancaires | puits | 77 € |
| Accise reversée par l'État | source | 579 553 486 € |

## Concurrents PNJ et événements

En fin de période : **6** entreprise(s) PNJ — Société Dupont (menuiserie, Bordeaux), Établissements Laurent (moulin, Le Havre), Fils de Fournier (menuiserie, Lyon), Établissements Garcia (moulin, Clermont-Ferrand), Compagnie Lefèvre (abattoir, Rennes), Compagnie Dupont (chai, Reims).
Entreprises fermées : maladroit-clermont Catastrophe (faillite).
Événements : Salon de la maison (Montpellier, J21, termine) ; Envolée des métaux (France, J21, termine) ; Vague de froid (France, J23, dementi) ; Salon des vins (Dijon, J25, termine) ; Grève des dockers (Bordeaux, J26, termine) ; Ouverture d'une usine (Limoges, J26, termine) ; Grève des transports routiers (Brest, J26, termine) ; Vague de froid (France, J29, termine) ; Ouverture d'une usine (Nice, J29, termine) ; Pénurie de carburant (Nantes, J32, termine) ; Envolée des métaux (France, J32, termine) ; Salon des vins (Grenoble, J35, termine) ; Boom immobilier (Nantes, J35, termine) ; Tempête en forêt (Bordeaux, J38, termine) ; Gel des vignes (Dijon, J41, dementi) ; Tempête en forêt (Limoges, J42, termine) ; Gel des vignes (Reims, J44, termine) ; Envolée du pétrole (France, J45, termine) ; Pénurie de carburant (Lyon, J47, dementi) ; Envolée des métaux (France, J50, termine) ; Ouverture d'une usine (Lille, J53, termine) ; Fête locale (Dunkerque, J52, termine) ; Arrêt de centrale (Lyon, J53, termine) ; Envolée du pétrole (France, J58, termine) ; Pénurie de carburant (Nantes, J59, termine) ; Épizootie (Clermont-Ferrand, J59, termine) ; Salon de la maison (Brest, J61, termine) ; Salon de la maison (Nice, J63, termine) ; Épizootie (Rennes, J65, termine) ; Salon des vins (Rennes, J67, termine) ; Ouverture d'une usine (Metz, J67, termine) ; Tempête en forêt (Strasbourg, J67, termine) ; Fête locale (Montpellier, J71, termine) ; Fête locale (Nantes, J72, termine) ; Gel des vignes (Reims, J74, termine) ; Fête locale (Limoges, J76, termine) ; Salon des vins (Rennes, J77, termine) ; Gel des vignes (Bordeaux, J76, termine) ; Salon de la maison (Brest, J84, termine) ; Gel des vignes (Reims, J83, termine) ; Tempête en forêt (Grenoble, J89, actif).

## Profit par filière et par métier sur la période

Voir aussi les sections « Rentabilité » ci-dessus. Rapport meilleur / moins bon des trois métiers : **205915500.00** (limite 2).

## Saisons

Satisfaction moyenne (toutes villes) des produits essentiels, par saison de la période simulée.

| Saison | Jours | Carburant | Électricité | Pain |
|---|---|---|---|---|
| hiver | 25 | 97,3 % | 98,2 % | 99,7 % |
| printemps | 64 | 97,7 % | 99,6 % | 100 % |

| Mois | Masse monétaire (moy.) | Pain · Paris | Électricité détail | Béton · Lyon | Blé/céréales · Reims |
|---|---|---|---|---|---|
| 2026-02 | 488 802 225 € | 2,81 € | 100,80 € | 84,24 € | 16,13 € |
| 2026-03 | 469 611 262 € | 2,81 € | 97,42 € | 84,59 € | 16,38 € |
| 2026-04 | 464 282 708 € | 2,80 € | 96,18 € | 89,41 € | 16,47 € |
| 2026-05 | 470 360 876 € | 2,80 € | 95,86 € | 90,34 € | 16,29 € |

## Masse monétaire : le premier jour et la stabilité

- Première journée : la masse passe de 545 564 984 € à 511 074 771 € (-6,3 %). Détail du J1 : dotation initiale du monde +544 354 984 €, capital de départ des joueurs +2 000 000 €, revenus extérieurs des habitants +35 682 762 €, dépenses hors filières −17 755 270 €, importations −43 542 350 €, accise sur les carburants −16 785 074 €, taxe sur les transactions −821 137 €, équipements et travaux −790 000 €, locations de véhicules −96 446 €, entretien des véhicules −381 083 €, intérêts bancaires −5 €.
- Après la première semaine : masse à ±11.5 % du niveau de la deuxième semaine au maximum ; pente sur les derniers jours -7,1 % par 90 jours.

| Poste (par jour, moyenne) | J2–J7 | Reste de la période |
|---|---|---|
| Revenus extérieurs des habitants (+) | 35 807 092 € | 35 789 116 € |
| Dépenses hors filières (−) | 23 388 890 € | 23 843 752 € |
| Importations (−) | 10 415 533 € | 7 259 509 € |
| Exportations (+) | 1 407 € | 8 347 € |
| Accise sur les carburants (−) | 12 506 213 € | 10 531 327 € |
| Taxe sur les transactions (−) | 523 980 € | 472 441 € |
| Équipements et travaux (−) | 25 000 € | 17 590 € |
| Locations de véhicules (−) | 42 139 € | 39 714 € |
| Entretien des véhicules (−) | 235 061 € | 184 416 € |
| Intérêts bancaires (−) | 9 € | 0 € |
| Accise reversée par l'État (+) | 8 435 103 € | 6 275 632 € |

## Approvisionnement par ville (essentiels)

Cas où un essentiel est servi à moins de 80 % un jour donné dans une ville : **2** hors événement, 33 pendant un événement qui touche la ville (sur 5 340 observations).

| Produit | Pire ville-jour | Part des ville-jours sous 90 % |
|---|---|---|
| Carburant | 62,9 % | 1,1 % |
| Électricité | 64,4 % | 3 % |
| Pain | 5,2 % | 0,1 % |

Exemples hors événement : J4 Rennes pain 5,2 % ; J5 Rennes pain 55 %.

## La vie des entreprises PNJ

Au départ : 152 sociétés. En fin de période : 152 actives, 0 en faillite, 152 créées au total.

| Mesure | Total sur la période |
|---|---|
| Nouveaux sites lancés (chantiers) | 3 |
| Agrandissements | 1 |
| Fermetures de sites | 0 |
| Sites repris (marché de l'occasion) | 0 |
| Sites PNJ en fin de période : actifs / chantier / liquidation / abandonnés | 185 / 0 / 0 / 0 |
| Usure moyenne des sites actifs | 15,8 % |

Quelques décisions marquantes (journal des sociétés) :

- J3 — Papeteries Vincent ouvre un 2e site à Lyon (cartonnerie), face à la pénurie de emballages.
- J7 — Bétons et Granulats Dubois ouvre un 2e site à Paris (exploitation céréalière), face à la pénurie de céréales.
- J9 — Énergie des Eaux Perrin ouvre un 2e site à Toulouse (cartonnerie), face à la pénurie de emballages.
- J66 — Centrale à béton de Grenoble (Grenoble) s'agrandit de 25 % : le site tourne à plein depuis des jours.

## Tempéraments : des comportements différents

Par tempérament : sociétés encore actives / créées, sites, marge de vente observée (prix de vente ÷ coût de revient − 1) en moyenne, et décisions prises sur la période.

| Tempérament | Sociétés actives / total | Sites actifs | Marge moyenne | Sites ouverts | Agrandissements | Fermetures | Reprises |
|---|---|---|---|---|---|---|---|
| Prudent | 28 / 28 | 36 | +16 % | 36 | 0 | 0 | 0 |
| Agressif sur les prix | 19 / 19 | 28 | +12,9 % | 28 | 0 | 0 | 0 |
| Bâtisseur | 24 / 24 | 32 | +15,6 % | 32 | 1 | 0 | 0 |
| Opportuniste | 19 / 19 | 31 | +15,9 % | 31 | 0 | 0 | 0 |
| Local et fidèle | 21 / 21 | 29 | +11 % | 29 | 0 | 0 | 0 |
| Spécialiste d'une filière | 21 / 21 | 28 | +23,3 % | 28 | 0 | 0 | 0 |

## Réseau électrique et congestion

- 33 lignes à haute tension. Jours où au moins une ligne était saturée : **88** sur 90. Maximum simultané : 6 lignes.
- Écart entre le prix de gros le plus cher et le moins cher des villes : jusqu'à ×2.59 (en fin de période ×1.08).
- Renforcements de lignes décidés par le gestionnaire du réseau : 12.

| Ligne | Capacité (MW) | Renforts | Entretiens | Usure |
|---|---|---|---|---|
| Montpellier – Clermont-Ferrand | 200 | 0 | 0 | 12,8 % |
| Paris – Reims | 1030 | 0 | 0 | 13,4 % |
| Paris – Lille | 1250 | 0 | 0 | 10,6 % |
| Paris – Le Havre | 1570 | 0 | 0 | 11 % |
| Paris – Dijon | 2590 | 0 | 0 | 10,3 % |
| Paris – Rennes | 410 | 0 | 0 | 12,6 % |

## Flottes des transporteurs PNJ

- 725 véhicules en 20 flottes ; annonces de véhicules d'occasion en fin de période : 0.

## Taille des données et coût du calcul

| Mesure | Valeur |
|---|---|
| Pas calculés | 25 920 |
| Temps moyen d'un pas (497 agents, 600 marchés, 26 entreprises, 20 sites, 9 véhicules) | **4.97 ms** |
| Pas le plus long | 28.5 ms |
| Décisions des 20 robots | 0.8 s au total |
| Sauvegarde (état + historique, SQLite) | 25.8 ms en moyenne (360 sauvegardes) |
| Compactage quotidien | 89.6 ms en moyenne |
| Taille de l'état (JSON) : J1 → J60 → J90 | 2247 Ko → 2284 Ko → **2094 Ko** |
| Table « bougies » : J60 → J90 | 251 078 → 268 227 lignes |
| Table « echanges_joueurs » : J60 → J90 | 108 214 → 177 425 lignes |
| Table « compta_jours » : J60 → J90 | 20 998 → 27 677 lignes |
| Table « flux_journaliers » : J60 → J90 | 2 640 → 3 960 lignes |
| Table « notifications » : J60 → J90 | 2 766 → 1 951 lignes |
| Lignes en base : J60 → J90 | 385 936 → 479 596 |

## Ce que cette simulation ne prouve pas

- Elle suit **une seule** suite de tirages au sort (la graine du monde).
- Les robots jouent des stratégies simples ; des humains feront mieux (ou pire). Un seul robot par filière : son rendement dépend aussi de la ville choisie.
- Les trois graines confirment les contrôles ; le rapport détaillé est celui de la plus longue.
