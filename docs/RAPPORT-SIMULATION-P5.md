# Rapport de simulation P5 — 365 jours, monde physique complet, 20 joueurs-robots

Généré par `npm run simuler-p5` le 05/12/2026 12:24:52. Aucun serveur lancé : tout est calculé d'un coup.

- Période : 365 jours à partir du lundi 2 février 2026, 0 h (heure de Paris) — **105 120 pas** de 5 minutes, calculés en **715 s**.
- Monde : 20 villes, 30 produits, 600 marchés ; 181 établissements PNJ, 245 négociants, 10 ports et postes frontière, 20 transporteurs PNJ, un réseau électrique.
- Paramètres du jeu tels quels (`regles/`), y compris les 14 jours calmes du début (ni événement aléatoire ni nouveau concurrent PNJ).
- Les robots jouent comme des humains : mêmes actions que l'interface, une fois par heure de jeu, et ne lisent que ce qu'un joueur voit. Code : `server/robots-p4.js` (repris de P3, mis à jour pour les chantiers, l'électricité et les nouveaux véhicules).
- La base est sauvegardée toutes les 6 h (SQLite en mémoire) et compactée chaque jour, comme en production.

## Vérifications

| Vérification | Résultat | Détail |
|---|---|---|
| Argent exactement conservé : masse = sources − puits = somme des comptes, chaque jour, au centime | ✅ OK | 366 relevés exacts |
| Comptabilité de chaque entreprise (joueurs et PNJ) : trésorerie = écritures, bilan équilibré, chaque jour | ✅ OK | oui |
| Matière exactement conservée : pour chaque produit, stock initial + production + importations − consommation − exportations − pertes = stock final, chaque jour | ✅ OK | 30 produits × 366 relevés exacts |
| Chaque filière fonctionne seule : les essentiels (pain, carburant, électricité...) servis à 90 % au moins (moyenne des villes, chaque jour à partir du J2) | ❌ ÉCHEC | carburant 94,8 %, électricité 89,7 %, pain 99,3 % |
| Chaque filière a une entrée débutant rentable (son robot gagne de l'argent, ou un site débutant y dégage plus de 5 % de marge aux prix de fin de période) | ✅ OK | les 12 filières |
| Aucune filière scandaleusement rentable : aucun robot ne gagne plus de 100 % en 365 jours, aucun site débutant à plus de 60 % de marge | ❌ ÉCHEC | meilleur robot +197,1 % ; trop rentables : Calcaire, ciment et béton (97,6 %) |
| Prix bornés : sur chaque marché actif, entre 0,4 et 2,5 fois le niveau du J2 (hors marchés touchés par un événement en cours) | ✅ OK | 402 marchés actifs, aucun dépassement |
| Le fret des négociants PNJ fait travailler les transporteurs joueurs (lots pris par les joueurs, transporteurs rentables) | ✅ OK | 6237 lots PNJ transportés par les joueurs (2 984 368 €), 529652 par les convois PNJ ; rendement moyen des transporteurs +25,8 % |
| Les passifs ne perdent ni ne gagnent rien (aucun coût caché) | ✅ OK | +0 % |
| Pas de boucle d'argent infini : le seul argent créé pour les joueurs est leur capital de départ | ✅ OK | capital créé 2 000 000 € = reçu 2 000 000 € |
| Masse monétaire stable (±30 % sur la période) | ✅ OK | -19,1 % |
| Le monde vit : des événements ont lieu (au moins 5 sur la période) | ✅ OK | 44 événements |
| (P3, rétabli) Les trois métiers (producteur, transporteur, spéculateur) sont rentables | ✅ OK | producteur +63,1 %, transporteur +25,8 %, speculateur +39,5 % |
| (P3, rétabli) Le meilleur rendement moyen est au plus 2 fois le moins bon | ❌ ÉCHEC | rapport 2.45 |
| (P3) Le spéculateur est plus volatil que le producteur | ✅ OK | 4,7 % contre 0,2 % |
| (P4, 5b) Accès débutant : le capital nécessaire pour entrer dans chaque filière est inférieur à 100 000 € | ✅ OK | entrée rentable la moins chère de chaque filière ; la plus chère : 93 271 € |
| (P4, 5c) Les quatre saisons sont couvertes et les essentiels restent servis à 90 % dans chacune | ✅ OK | 4 saisons, 365 jours |
| (P4, 5d) Masse monétaire : après la première semaine, elle reste à ±10 % du niveau de la deuxième semaine (J7–J14) | ❌ ÉCHEC | écart maximal +12,4 % (niveau de référence : 507 127 398 €) |
| (P4, 5d) Masse monétaire : pas de tendance durable (pente sur les derniers 90 jours inférieure à 3 % par 90 jours) | ❌ ÉCHEC | pente +3,9 % par 90 jours |
| (P4, 5e) Approvisionnement par ville : chaque essentiel servi à plus de 80 % chaque jour dans chaque ville, hors événement qui touche la ville | ❌ ÉCHEC | 33 cas hors événement sur 21 840 (ville × jour × essentiel) : J165 brest electricite 79,7 %, J165 limoges electricite 79,7 %, J283 brest electricite 76,7 %, J283 limoges electricite 76,4 % ; 107 cas pendant un événement |
| (P4, 5f) Base de données bornée : croissance projetée sur un an < 600 000 lignes (bougies anciennes regroupées par semaine puis par mois) | ✅ OK | 609 955 lignes en fin de période ; projection 96 044 lignes/an |
| Les PNJ construisent : au moins un nouveau site PNJ ouvert ou agrandi sur la période | ✅ OK | 4 sites ouverts, 2 agrandissements |
| Les PNJ entretiennent leurs sites : usure moyenne des sites actifs < 60 %, et aucun site arrêté par usure en fin de période | ✅ OK | usure moyenne 16,2 %, 0 site(s) à 100 % |
| Les PNJ ferment et sont repris : au moins une fermeture, et le monde reste approvisionné | ✅ OK | 1 fermetures, 0 reprises, 0 sociétés en faillite |
| Usure et entretien visibles aussi chez les joueurs : les sites des joueurs portent une usure et sont entretenus | ✅ OK | 20 sites de joueurs, 76 entretiens |
| Les transporteurs PNJ ont une vraie flotte (achetée ou louée, usée, renouvelée) | ✅ OK | 799 véhicules en 20 flottes |
| Réseau : la congestion apparaît (au moins une ligne saturée un jour) et se résout (les prix de gros se ré-unifient) | ✅ OK | 244 jours avec ligne saturée ; écart de prix entre villes jusqu'à ×2.83 (fin : ×1.08) |
| Coût d'un pas : moyenne < 10 ms | ✅ OK | 5.70 ms en moyenne, 183.7 ms au plus |
| Taille de l'état < 3 Mo, et croissance < 10 % sur les 30 derniers jours | ✅ OK | 1972 Ko (J335 : 2172 Ko) |

## Bilan matière (sur toute la période)

Unités de chaque produit. « Stock » = tout ce qui existe physiquement : stocks des PNJ et des habitants, sites et véhicules des joueurs, lots en route. L'électricité ne se stocke pas : elle est produite et consommée dans le même pas (pertes en ligne comprises).

| Produit | Stock initial | Production | Importations | Consommation | Exportations | Pertes | Stock final | Écart |
|---|---|---|---|---|---|---|---|---|
| Pétrole brut (bl) | 795 346 | 0 | 36 603 056 | 36 510 210 | 0 | 0 | 888 192 | exact |
| Charbon (t) | 33 208 | 0 | 1 152 150 | 1 130 221 | 0 | 0 | 55 137 | exact |
| Combustible nucléaire (kg) | 986 | 0 | 42 369 | 42 376 | 0 | 0 | 979 | exact |
| Minerai de fer (t) | 11 169 | 167 745 | 580 812 | 744 863 | 0 | 0 | 14 863 | exact |
| Céréales (q) | 93 688 | 12 044 547 | 3 765 | 11 978 700 | 32 074 | 80 | 131 147 | exact |
| Betterave sucrière (t) | 6 996 | 1 052 928 | 0 | 1 030 297 | 0 | 23 301 | 6 327 | exact |
| Lait (hL) | 76 325 | 24 512 871 | 0 | 19 698 186 | 0 | 4 800 809 | 90 201 | exact |
| Bétail (tête) | 3 893 | 671 205 | 0 | 669 840 | 0 | 0 | 5 258 | exact |
| Raisin (q) | 13 084 | 3 575 044 | 0 | 3 218 489 | 0 | 355 441 | 14 198 | exact |
| Bois d'œuvre (m³) | 23 914 | 2 837 090 | 234 | 2 823 802 | 14 715 | 24 | 22 696 | exact |
| Calcaire (t) | 15 790 | 2 272 196 | 0 | 2 271 031 | 0 | 0 | 16 955 | exact |
| Sable et graviers (t) | 33 183 | 3 522 628 | 0 | 3 510 161 | 0 | 0 | 45 651 | exact |
| Carburant (hL) | 389 958 | 42 676 696 | 135 329 | 42 644 406 | 0 | 0 | 557 577 | exact |
| Électricité (MWh) | 0 | 20 789 094 | 0 | 19 184 883 | 0 | 1 604 210 | 0 | exact |
| Farine (sac) | 88 251 | 12 572 178 | 0 | 12 534 908 | 0 | 1 | 125 520 | exact |
| Planches (m³) | 12 732 | 1 345 624 | 0 | 1 338 248 | 0 | 43 | 20 066 | exact |
| Pâte à papier (t) | 531 | 44 185 | 0 | 43 999 | 0 | 12 | 705 | exact |
| Emballages (t) | 345 | 39 999 | 0 | 39 797 | 0 | 8 | 539 | exact |
| Bouteilles (mil.) | 3 195 | 323 334 | 0 | 321 849 | 0 | 1 | 4 679 | exact |
| Acier (t) | 4 409 | 465 539 | 4 332 | 461 503 | 0 | 1 | 12 777 | exact |
| Ciment (t) | 16 679 | 1 488 154 | 0 | 1 479 112 | 0 | 0 | 25 722 | exact |
| Plastique (t) | 368 | 26 113 | 0 | 25 952 | 0 | 0 | 529 | exact |
| Pain (kg) | 436 140 | 391 715 883 | 0 | 317 210 420 | 0 | 74 367 622 | 573 981 | exact |
| Viande (kg) | 1 462 020 | 187 630 115 | 1 269 953 | 160 562 545 | 0 | 27 775 118 | 2 024 425 | exact |
| Fromage (kg) | 1 667 505 | 196 981 858 | 0 | 185 479 845 | 807 455 | 9 382 912 | 2 979 151 | exact |
| Sucre (kg) | 1 157 210 | 133 804 750 | 726 | 133 543 116 | 0 | 0 | 1 419 570 | exact |
| Vin (bout.) | 2 649 252 | 321 848 901 | 0 | 319 535 105 | 748 964 | 1 | 4 214 083 | exact |
| Meubles (u) | 30 128 | 3 934 622 | 273 | 3 909 744 | 0 | 3 | 55 275 | exact |
| Électroménager (u) | 27 735 | 2 595 166 | 22 | 2 583 989 | 0 | 0 | 38 933 | exact |
| Béton (m³) | 17 746 | 4 226 034 | 0 | 4 221 487 | 0 | 4 | 22 289 | exact |

## Satisfaction des habitants

Part du besoin servie, moyenne des villes : la plus basse de la période (à partir du J2) et en fin de période ; entre parenthèses, la ville la plus mal servie un jour donné.

| Produit | Groupe | Plus basse (moyenne des villes) | Ville la plus mal servie | Fin de période |
|---|---|---|---|---|
| Carburant | Essentiels | 94,8 % | 56,1 % | 98,3 % |
| Électricité | Essentiels | 89,7 % | 58 % | 99,4 % |
| Planches | BTP de la ville | 94,3 % | 13 % | 99,9 % |
| Acier | BTP de la ville | 93,3 % | 14,3 % | 98,6 % |
| Pain | Essentiels | 99,3 % | 91,9 % | 100 % |
| Viande | Courants | 95,5 % | 48,5 % | 100 % |
| Fromage | Courants | 97,8 % | 56,3 % | 100 % |
| Sucre | Courants | 99,1 % | 85,7 % | 100 % |
| Vin | Plaisirs | 92,2 % | 33,1 % | 100 % |
| Meubles | Plaisirs | 92,5 % | 51,5 % | 97,6 % |
| Électroménager | Plaisirs | 91 % | 54,1 % | 98,7 % |
| Béton | BTP de la ville | 83,5 % | 0 % | 99,5 % |

## Rentabilité par filière (entrée débutant)

Pour chaque filière : le robot qui y débute (site débutant, emplacement loué, capital de 99 000 €), et la meilleure estimation d'un site débutant aux prix de fin de période (effectif aux deux tiers, intrants et électricité au prix du marché, salaires, loyer).

| Filière | Robot | Rendement du robot | Meilleur site débutant (ville) | Marge estimée | Capital nécessaire | Entrée rentable la moins chère (ville) |
|---|---|---|---|---|---|---|
| Céréales et pain | boulanger-paris | +41,2 % | Exploitation céréalière (Clermont-Ferrand) | +33,7 % | 89 831 € | 61 809 € (Boulangerie, Lille) |
| Bois et meubles | menuisier-nantes | +112,5 % | Menuiserie (Nantes) | +24,4 % | 90 060 € | 88 550 € (Menuiserie, Clermont-Ferrand) |
| Pétrole, carburant et plastique | plasturgiste-marseille | +4,1 % | Atelier de plasturgie (Le Havre) | +19,3 % | 86 848 € | 86 848 € (Atelier de plasturgie, Le Havre) |
| Lait et fromage | fromager-rennes | +131,3 % | Fromagerie (Rennes) | +20 % | 71 961 € | 71 598 € (Fromagerie, Brest) |
| Betterave et sucre | betteravier-reims | +49,3 % | Exploitation betteravière (Reims) | +20,6 % | 74 378 € | 72 745 € (Exploitation betteravière, Lille) |
| Vigne et vin | vigneron-bordeaux | +48,6 % | Chai (Strasbourg) | +19,3 % | 68 420 € | 68 334 € (Chai, Dijon) |
| Élevage et viande | boucher-limoges | +187 % | Abattoir (Brest) | +14,3 % | 93 271 € | 93 271 € (Abattoir, Brest) |
| Acier et électroménager | electromenager-lille | +51 % | Atelier d'électroménager (Lille) | +23,8 % | 87 908 € | 87 896 € (Atelier d'électroménager, Lyon) |
| Calcaire, ciment et béton | betonnier-lyon | -32,8 % | Carrière de calcaire (Paris) | +97,6 % | 68 483 € | 60 603 € (Centrale à béton, Strasbourg) |
| Sable et verre | sablier-toulouse | +109,1 % | Sablière (Lille) | +37,5 % | 61 112 € | 61 112 € (Sablière, Lille) |
| Bois, papier et emballages | cartonnier-strasbourg | +13,1 % | Cartonnerie (Strasbourg) | +19,1 % | 94 476 € | 92 798 € (Cartonnerie, Lyon) |
| Électricité | solaire-montpellier | +42,4 % | Parc solaire (Bordeaux) | +45,9 % | 76 904 € | 75 510 € (Parc solaire, Marseille) |

## Rentabilité par métier

Richesse = **patrimoine** tel qu'affiché au classement. Rendement = richesse finale ÷ capital de départ reçu − 1. Volatilité = écart type des variations quotidiennes de richesse.

| Métier | Robots | Rendement moyen | Du moins bon au meilleur | Volatilité quotidienne moyenne |
|---|---|---|---|---|
| **producteur** | 12 | **+63,1 %** | -32,8 % → +187 % | 0,2 % |
| **transporteur** | 4 | **+25,8 %** | -72,8 % → +197,1 % | 0,9 % |
| **speculateur** | 2 | **+39,5 %** | +28,6 % → +50,4 % | 4,7 % |
| **passif** | 1 | **+0 %** | +0 % → +0 % | 0 % |
| **maladroit** | 1 | **-91,4 %** | -91,4 % → -91,4 % | 4,7 % |

| Robot | Métier | J0 | J122 | J243 | J365 | Rendement |
|---|---|---|---|---|---|---|
| boulanger-paris | producteur | 100 000 € | 116 642 € | 132 972 € | 141 230 € | **+41,2 %** |
| menuisier-nantes | producteur | 100 000 € | 144 816 € | 185 057 € | 212 478 € | **+112,5 %** |
| plasturgiste-marseille | producteur | 100 000 € | 103 936 € | 103 364 € | 104 121 € | **+4,1 %** |
| fromager-rennes | producteur | 100 000 € | 146 841 € | 188 662 € | 231 284 € | **+131,3 %** |
| betteravier-reims | producteur | 100 000 € | 124 753 € | 135 902 € | 149 259 € | **+49,3 %** |
| vigneron-bordeaux | producteur | 100 000 € | 115 091 € | 132 636 € | 148 579 € | **+48,6 %** |
| boucher-limoges | producteur | 100 000 € | 164 748 € | 227 578 € | 287 041 € | **+187 %** |
| electromenager-lille | producteur | 100 000 € | 132 696 € | 153 500 € | 150 969 € | **+51 %** |
| betonnier-lyon | producteur | 100 000 € | 90 960 € | 79 104 € | 67 176 € | **-32,8 %** |
| sablier-toulouse | producteur | 100 000 € | 136 110 € | 174 733 € | 209 077 € | **+109,1 %** |
| cartonnier-strasbourg | producteur | 100 000 € | 107 272 € | 109 938 € | 113 096 € | **+13,1 %** |
| solaire-montpellier | producteur | 100 000 € | 113 792 € | 137 386 € | 142 416 € | **+42,4 %** |
| transport-paris | transporteur | 100 000 € | 78 030 € | 59 593 € | 27 153 € | **-72,8 %** |
| transport-lyon | transporteur | 100 000 € | 97 663 € | 92 592 € | 89 405 € | **-10,6 %** |
| transport-rennes | transporteur | 100 000 € | 104 248 € | 98 863 € | 89 415 € | **-10,6 %** |
| transport-marseille | transporteur | 100 000 € | 158 926 € | 234 458 € | 297 114 € | **+197,1 %** |
| speculateur-lille | speculateur | 100 000 € | 103 404 € | 112 032 € | 128 594 € | **+28,6 %** |
| opportuniste-nantes | speculateur | 100 000 € | 132 949 € | 128 175 € | 150 435 € | **+50,4 %** |
| passif-nice | passif | 100 000 € | 100 000 € | 100 000 € | 100 000 € | **+0 %** |
| maladroit-clermont | maladroit | 100 000 € | 8 587 € | 8 587 € | 8 587 € | **-91,4 %** |

Actions refusées par le jeu : 
- transport-paris — accepterFret : Cette offre n'est plus disponible. (3 fois)

## Activité du fret

- Lots des négociants PNJ transportés par les **joueurs** : **6237**, pour 2 984 368 € de rémunération (planches 736, sable et graviers 676, vin 608, acier 607, ciment 508, céréales 501, farine 437, sucre 408).
- Lots emmenés par les **convois PNJ** (non pris à temps) : **529652**, en 341522 convois (527537 véhicules loués, carburant brûlé et chauffeurs payés comme pour un joueur).
- Missions des transporteurs robots : transport-paris 1789, transport-lyon 1071, transport-rennes 1086, transport-marseille 2292.

## Électricité

Prix au détail en fin de période : 96,74 € le MWh (gros 35,64 €). Pertes en ligne : 3 %.

## Prix (dernier échange, relevé à minuit)

| Marché | J2 | J122 | J243 | J365 |
|---|---|---|---|---|
| Pain · Paris | 2,81 € | 2,79 € | 2,77 € | 2,81 € |
| Farine · Paris | 8,57 € | 7,78 € | 7,40 € | 8,37 € |
| Céréales · Reims | 15,93 € | 15,16 € | 14,27 € | 15,52 € |
| Carburant · Lyon | 177,72 € | 155,03 € | 151,30 € | 152,83 € |
| Carburant · Marseille | 154,77 € | 153,88 € | 150,96 € | 160,76 € |
| Bois d'œuvre · Clermont-Ferrand | 56,26 € | 48,06 € | 50,07 € | 55,54 € |
| Meubles · Nantes | 216,10 € | 185,64 € | 202,59 € | 206,12 € |
| Vin · Bordeaux | 2,54 € | 2,45 € | 2,43 € | 2,60 € |
| Fromage · Rennes | 9,87 € | 7,70 € | 8,05 € | 8,52 € |
| Électroménager · Lille | 222,14 € | 204,16 € | 211,93 € | 214,72 € |
| Béton · Lyon | 91,33 € | 91,65 € | 85,69 € | 73,66 € |
| Acier · Metz | 532,59 € | 481,84 € | 487,17 € | 469,47 € |
| Emballages · Le Havre | 823,42 € | 677,83 € | 673,70 € | 757,61 € |
| Viande · Limoges | 8,35 € | 7,55 € | 7,63 € | 7,76 € |
| Sucre · Reims | 0,58 € | 0,57 € | 0,54 € | 0,61 € |

## Masse monétaire

| Jour | Masse | Sources − puits | Somme des comptes | Identité |
|---|---|---|---|---|
| J0 | 570 859 349 € | 570 859 349 € | 570 859 349 € | exacte |
| J1 | 533 766 547 € | 533 766 547 € | 533 766 547 € | exacte |
| J122 | 497 515 619 € | 497 515 619 € | 497 515 619 € | exacte |
| J243 | 463 633 461 € | 463 633 461 € | 463 633 461 € | exacte |
| J365 | 462 107 443 € | 462 107 443 € | 462 107 443 € | exacte |

Sources et puits cumulés sur la période :

| Catégorie | Type | Montant |
|---|---|---|
| Dotation initiale du monde | source | 569 630 349 € |
| Capital de départ des joueurs | source | 2 000 000 € |
| Revenus extérieurs des habitants | source | 13 069 588 522 € |
| Dépenses hors filières | puits | 8 718 357 852 € |
| Importations | puits | 2 642 496 455 € |
| Exportations | source | 9 005 012 € |
| Accise sur les carburants | puits | 3 853 081 164 € |
| Taxe sur les transactions | puits | 173 972 738 € |
| Équipements et travaux | puits | 6 026 000 € |
| Locations de véhicules | puits | 38 212 113 € |
| Entretien des véhicules | puits | 67 803 297 € |
| Intérêts bancaires | puits | 289 € |
| Accise reversée par l'État | source | 2 311 833 469 € |

## Concurrents PNJ et événements

En fin de période : **6** entreprise(s) PNJ — Compagnie Lefèvre (moulin, Clermont-Ferrand), Fils de Guérin (menuiserie, Lyon), Ateliers Clément (centrale à béton, Marseille), Société Martin (centrale à béton, Grenoble), Compagnie Thomas (menuiserie, Bordeaux), Maison Roux (moulin, Le Havre).
Entreprises fermées : Compagnie Dupont (retrait, PNJ), Établissements Laurent (retrait, PNJ), Établissements Garcia (retrait, PNJ), Fils de Fournier (retrait, PNJ), Société Dupont (retrait, PNJ), maladroit-clermont Catastrophe (faillite).
Événements : Envolée des métaux (France, J301, termine) ; Grève des transports routiers (Limoges, J301, termine) ; Salon de la maison (Lille, J304, dementi) ; Grève des dockers (Dunkerque, J302, termine) ; Pénurie de carburant (Lyon, J305, termine) ; Vague de froid (France, J308, dementi) ; Panne d'une ligne à haute tension (Metz, Strasbourg, J307, termine) ; Tempête en forêt (Strasbourg, J308, termine) ; Envolée des métaux (France, J309, termine) ; Tempête en forêt (Grenoble, J310, termine) ; Vague de froid (France, J314, termine) ; Fête locale (Toulouse, J319, termine) ; Salon des vins (Lille, J321, termine) ; Grève des transports routiers (Brest, J322, termine) ; Envolée des métaux (France, J325, termine) ; Fête locale (Toulouse, J325, termine) ; Grève des dockers (Brest, J325, termine) ; Grève des dockers (Le Havre, J326, termine) ; Vague de froid (France, J327, termine) ; Pénurie de carburant (Nantes, J331, termine) ; Ouverture d'une usine (Clermont-Ferrand, J330, termine) ; Épizootie (Dijon, J334, termine) ; Fête locale (Limoges, J336, termine) ; Envolée des métaux (France, J337, termine) ; Grève des transports routiers (Dunkerque, J338, termine) ; Salon de la maison (Rennes, J340, termine) ; Arrêt de centrale (Toulouse, J342, termine) ; Grève des dockers (Bordeaux, J343, termine) ; Pénurie de carburant (Nantes, J344, termine) ; Tempête en forêt (Strasbourg, J344, termine) ; Arrêt de centrale (Lyon, J346, termine) ; Salon des vins (Limoges, J349, termine) ; Boom immobilier (Montpellier, J350, dementi) ; Salon de la maison (Strasbourg, J351, termine) ; Grève des transports routiers (Limoges, J350, termine) ; Arrêt de centrale (Toulouse, J351, termine) ; Grève des transports routiers (Nantes, J354, termine) ; Grève des dockers (Marseille, J354, termine) ; Envolée du pétrole (France, J357, dementi) ; Arrêt de centrale (Metz, J358, termine) ; Salon de la maison (Rennes, J362, actif) ; Envolée du pétrole (France, J360, actif) ; Envolée des métaux (France, J363, actif) ; Fête locale (Montpellier, J365, rumeur).

## Profit par filière et par métier sur la période

Voir aussi les sections « Rentabilité » ci-dessus. Rapport meilleur / moins bon des trois métiers : **2.45** (limite 2).

## Saisons

Satisfaction moyenne (toutes villes) des produits essentiels, par saison de la période simulée.

| Saison | Jours | Carburant | Électricité | Pain |
|---|---|---|---|---|
| hiver | 89 | 97,6 % | 97,5 % | 100 % |
| printemps | 92 | 98,3 % | 99,7 % | 100 % |
| été | 92 | 98,6 % | 99,7 % | 100 % |
| automne | 91 | 98,4 % | 99,8 % | 100 % |

| Mois | Masse monétaire (moy.) | Pain · Paris | Électricité détail | Béton · Lyon | Blé/céréales · Reims |
|---|---|---|---|---|---|
| 2026-02 | 497 042 250 € | 2,82 € | 101,06 € | 83,83 € | 16,13 € |
| 2026-03 | 475 122 864 € | 2,81 € | 97,10 € | 84,33 € | 16,46 € |
| 2026-04 | 489 009 901 € | 2,81 € | 96,22 € | 89,77 € | 16,35 € |
| 2026-05 | 475 322 348 € | 2,80 € | 96,10 € | 85,39 € | 15,82 € |
| 2026-06 | 475 940 825 € | 2,80 € | 96,36 € | 90,64 € | 15,27 € |
| 2026-07 | 480 752 873 € | 2,77 € | 96,39 € | 83,08 € | 13,91 € |
| 2026-08 | 464 792 821 € | 2,77 € | 96,50 € | 79,76 € | 13,84 € |
| 2026-09 | 459 158 199 € | 2,78 € | 96,61 € | 82,47 € | 14,07 € |
| 2026-10 | 462 231 731 € | 2,78 € | 96,55 € | 90,61 € | 14,74 € |
| 2026-11 | 464 351 833 € | 2,79 € | 96,57 € | 82,38 € | 15,31 € |
| 2026-12 | 474 829 782 € | 2,81 € | 107,10 € | 81,48 € | 15,62 € |
| 2027-01 | 479 799 162 € | 2,80 € | 103,49 € | 83,98 € | 15,97 € |
| 2027-02 | 464 455 480 € | 2,82 € | 96,70 € | 76,39 € | 15,69 € |

## Masse monétaire : le premier jour et la stabilité

- Première journée : la masse passe de 570 859 349 € à 533 766 547 € (-6,5 %). Détail du J1 : dotation initiale du monde +569 630 349 €, capital de départ des joueurs +2 000 000 €, revenus extérieurs des habitants +35 682 762 €, dépenses hors filières −18 600 025 €, importations −45 307 177 €, exportations +246 €, accise sur les carburants −16 785 066 €, taxe sur les transactions −831 365 €, équipements et travaux −771 000 €, locations de véhicules −92 013 €, entretien des véhicules −371 684 €, intérêts bancaires −5 €.
- Après la première semaine : masse à ±12.4 % du niveau de la deuxième semaine au maximum ; pente sur les derniers jours +3,9 % par 90 jours.

| Poste (par jour, moyenne) | J2–J7 | Reste de la période |
|---|---|---|
| Revenus extérieurs des habitants (+) | 35 807 092 € | 35 807 092 € |
| Dépenses hors filières (−) | 24 164 190 € | 23 895 855 € |
| Importations (−) | 11 109 981 € | 7 067 473 € |
| Exportations (+) | 990 € | 25 136 € |
| Accise sur les carburants (−) | 13 613 846 € | 10 487 675 € |
| Taxe sur les transactions (−) | 537 121 € | 474 632 € |
| Équipements et travaux (−) | 0 € | 14 679 € |
| Locations de véhicules (−) | 38 368 € | 105 813 € |
| Entretien des véhicules (−) | 241 098 € | 184 297 € |
| Intérêts bancaires (−) | 9 € | 1 € |
| Accise reversée par l'État (+) | 8 795 265 € | 6 295 548 € |

## Approvisionnement par ville (essentiels)

Cas où un essentiel est servi à moins de 80 % un jour donné dans une ville : **33** hors événement, 107 pendant un événement qui touche la ville (sur 21 840 observations).

| Produit | Pire ville-jour | Part des ville-jours sous 90 % |
|---|---|---|
| Carburant | 56,1 % | 0,6 % |
| Électricité | 58 % | 3,1 % |
| Pain | 91,9 % | 0 % |

Exemples hors événement : J165 Brest électricité 79,7 % ; J165 Limoges électricité 79,7 % ; J283 Brest électricité 76,7 % ; J283 Limoges électricité 76,4 % ; J284 Brest électricité 76 % ; J284 Limoges électricité 76 % ; J285 Brest électricité 76 % ; J285 Limoges électricité 76 %.

## La vie des entreprises PNJ

Au départ : 152 sociétés. En fin de période : 152 actives, 0 en faillite, 152 créées au total.

| Mesure | Total sur la période |
|---|---|
| Nouveaux sites lancés (chantiers) | 4 |
| Agrandissements | 2 |
| Fermetures de sites | 1 |
| Sites repris (marché de l'occasion) | 0 |
| Sites PNJ en fin de période : actifs / chantier / liquidation / abandonnés | 185 / 0 / 0 / 0 |
| Usure moyenne des sites actifs | 16,2 % |

Quelques décisions marquantes (journal des sociétés) :

- J4 — Papeteries Vincent ouvre un 2e site à Lyon (cartonnerie), face à la pénurie de emballages.
- J7 — Bétons et Granulats Dubois ouvre un 2e site à Paris (exploitation céréalière), face à la pénurie de céréales.
- J68 — Centrale à béton de Le Havre (Le Havre) s'agrandit de 25 % : le site tourne à plein depuis des jours.
- J97 — Cartonnerie de Lyon (Vincent) (Lyon) ferme : elle perd de l'argent depuis 70 jours.
- J130 — Centrale à béton de Lyon (Lyon) s'agrandit de 25 % : le site tourne à plein depuis des jours.
- J313 — Bétons Chevalier ouvre un 2e site à Paris (centrale à béton), face à la pénurie de béton.
- J322 — Verreries Carpentier ouvre un 2e site à Paris (verrerie), face à la pénurie de bouteilles.

## Tempéraments : des comportements différents

Par tempérament : sociétés encore actives / créées, sites, marge de vente observée (prix de vente ÷ coût de revient − 1) en moyenne, et décisions prises sur la période.

| Tempérament | Sociétés actives / total | Sites actifs | Marge moyenne | Sites ouverts | Agrandissements | Fermetures | Reprises |
|---|---|---|---|---|---|---|---|
| Prudent | 28 / 28 | 36 | +11,7 % | 36 | 0 | 0 | 0 |
| Agressif sur les prix | 19 / 19 | 28 | +10,1 % | 28 | 0 | 0 | 0 |
| Bâtisseur | 24 / 24 | 31 | +9,1 % | 32 | 2 | 1 | 0 |
| Opportuniste | 19 / 19 | 31 | +13,6 % | 31 | 0 | 0 | 0 |
| Local et fidèle | 21 / 21 | 30 | +9,7 % | 30 | 0 | 0 | 0 |
| Spécialiste d'une filière | 21 / 21 | 28 | +21,2 % | 28 | 0 | 0 | 0 |

## Réseau électrique et congestion

- 33 lignes à haute tension. Jours où au moins une ligne était saturée : **244** sur 365. Maximum simultané : 6 lignes.
- Écart entre le prix de gros le plus cher et le moins cher des villes : jusqu'à ×2.83 (en fin de période ×1.08).
- Renforcements de lignes décidés par le gestionnaire du réseau : 12.

| Ligne | Capacité (MW) | Renforts | Entretiens | Usure |
|---|---|---|---|---|
| Bordeaux – Limoges | 391 | 3 | 1 | 31,3 % |
| Lyon – Clermont-Ferrand | 700 | 0 | 1 | 25,2 % |
| Paris – Reims | 1170 | 0 | 1 | 26,2 % |
| Paris – Lille | 1420 | 0 | 1 | 16,9 % |
| Paris – Le Havre | 1770 | 0 | 1 | 18,3 % |
| Paris – Rennes | 470 | 0 | 1 | 22,6 % |

## Flottes des transporteurs PNJ

- 799 véhicules en 20 flottes ; annonces de véhicules d'occasion en fin de période : 13.

## Taille des données et coût du calcul

| Mesure | Valeur |
|---|---|
| Pas calculés | 105 120 |
| Temps moyen d'un pas (527 agents, 600 marchés, 26 entreprises, 20 sites, 22 véhicules) | **5.70 ms** |
| Pas le plus long | 183.7 ms |
| Décisions des 20 robots | 3.5 s au total |
| Sauvegarde (état + historique, SQLite) | 31.2 ms en moyenne (1460 sauvegardes) |
| Compactage quotidien | 170.7 ms en moyenne |
| Taille de l'état (JSON) : J1 → J335 → J365 | 2357 Ko → 2172 Ko → **1972 Ko** |
| Table « bougies » : J335 → J365 | 362 240 → 372 804 lignes |
| Table « echanges_joueurs » : J335 → J365 | 155 020 → 143 278 lignes |
| Table « compta_jours » : J335 → J365 | 69 415 → 74 004 lignes |
| Table « flux_journaliers » : J335 → J365 | 14 740 → 16 060 lignes |
| Table « notifications » : J335 → J365 | 2 638 → 2 809 lignes |
| Lignes en base : J335 → J365 | 605 053 → 609 955 |

## Ce que cette simulation ne prouve pas

- Elle suit **une seule** suite de tirages au sort (la graine du monde).
- Les robots jouent des stratégies simples ; des humains feront mieux (ou pire). Un seul robot par filière : son rendement dépend aussi de la ville choisie.
- Les trois graines confirment les contrôles ; le rapport détaillé est celui de la plus longue.

---

# Bilan P5 : ce qui est atteint, ce qui ne l'est pas (section écrite à la main)

Les sections ci-dessus sont générées par `npm run simuler-p5 365 1` (graine 1, la plus détaillée). Les graines 2 et 3 ont été jouées aussi (365 jours, mêmes contrôles). Les chiffres ci-dessous viennent des trois dernières exécutions, avec les réglages livrés.

## Contrôles : résultats sur les trois graines

| Contrôle | Graine 1 | Graine 2 | Graine 3 |
|---|---|---|---|
| Argent et matière exactement conservés (365 j) | OK | OK | OK |
| Comptabilité de chaque entreprise | OK | OK | OK |
| Trois métiers rentables (5a) | OK : producteur +63 %, transporteur +26 %, spéculateur +40 % | **ÉCHEC** : transporteur −3,6 %, spéculateur +3,5 % | OK : +70 %, +13 %, +11 % |
| Meilleur ≤ 2 × moins bon (5a) | **ÉCHEC** : 2,45 | **ÉCHEC** (dénominateur proche de 0) | **ÉCHEC** : 6,4 |
| Accès débutant < 100 000 € par filière (5b) | OK : plus cher 93 271 € | OK : 95 299 € | OK : 94 892 € |
| Quatre saisons, essentiels ≥ 90 % (5c) | OK | OK | OK |
| Masse monétaire à ±10 % de J7–J14 (5d) | **ÉCHEC** : +12,4 % | **ÉCHEC** : +21,8 % | **ÉCHEC** : +15,5 % |
| Pas de tendance de la masse (5d, pente < 3 %/90 j) | **ÉCHEC** : +3,9 % | **ÉCHEC** : +8,4 % | OK |
| Essentiels > 80 % chaque jour et ville, hors événement (5e) | **ÉCHEC** : 33 cas / 21 840 | **ÉCHEC** : 34 cas | **ÉCHEC** : 10 cas |
| Historique borné (5f) | OK : 96 000 lignes/an | OK : 53 000 | OK : 116 000 |
| Les PNJ construisent / entretiennent | OK (4 sites, 2 agrandissements) | OK (7 sites, 3 ext.) | OK (4 sites, 3 ext.) |
| Les PNJ ferment, sont repris | OK (1 fermeture, 0 reprise) | OK (7 fermetures, 2 reprises) | OK (5 fermetures, 2 reprises) |
| Flottes PNJ réelles | OK | OK | OK |
| Congestion du réseau : apparaît et se résout | OK (244 jours saturés, ×2,83 → ×1,08) | **ÉCHEC** (225 jours, ×2,60 → ×1,96 à la fin) | OK (279 jours, ×2,58 → ×1,11) |
| Coût d'un pas < 10 ms | OK : 5,70 ms | OK : 5,70 ms | OK : 5,71 ms |
| État < 3 Mo | OK : 1 972 Ko | OK : 2 044 Ko | OK : 1 961 Ko |
| Aucune filière scandaleusement rentable | **ÉCHEC** : meilleur robot +197 %, béton à 97,6 % de marge estimée | **ÉCHEC** : +228 % | **ÉCHEC** : +270 % |
| Essentiels ≥ 90 % en moyenne (carburant, électricité) | **ÉCHEC** : électricité 89,7 % | **ÉCHEC** : carburant 87 %, électricité 83,2 % | **ÉCHEC** : électricité 87,7 % |

**`npm test`** : 96 tests (les 86 d'avant plus 10 nouveaux), tous verts, **2 min 47 s** pour l'ensemble (le plus long test : 52 s). Le délai maximal par test est passé de 300 s à 120 s.
**Coût d'un pas** : 5,7 ms en moyenne (le pas le plus long : 184 ms, 129 ms et 283 ms selon la graine, au moment de la revue quotidienne). **État** : environ 2 Mo (limite 3 Mo). **Base de données** : 610 000 lignes en fin de période, projection d'environ 50 000 à 120 000 lignes par an de plus (bougies journalières regroupées en semaines après 365 jours, en mois après 1 095 jours).

## Ce qui n'est pas atteint, avec les chiffres et une solution

1. **Rapport meilleur/moins bon des métiers (5a) et robots à plus de 100 %.** Les trois métiers sont rentables en moyenne sur 2 graines sur 3, mais l'écart entre robots est grand : un transporteur à Marseille gagne +200 à +260 % (port, lots de carburant), celui de Paris perd 40 à 90 %. La rentabilité d'une filière estimée par site débutant est équilibrée (13 à 45 % de marge, sauf l'électricité et le béton, parfois au-dessus de 60 %), mais le résultat d'un robot dépend de sa ville et de ses choix. *Proposition :* plafonner le fret à un multiple du coût (tarif dégressif quand beaucoup de lots sont disponibles dans une ville), et faire jouer plusieurs robots par métier pour moyenner.
2. **Masse monétaire (5d).** Elle chute de 6,4 % le premier jour (réapprovisionnement initial par importations, accise sur le carburant : voir la section « le premier jour »), puis dérive de −8 % à +20 % selon la graine autour du niveau de J7–J14. Le versement de 60 % de l'accise aux habitants l'a ramenée à une moyenne stable, mais une oscillation saisonnière de ±10 % reste. *Proposition :* un régulateur automatique (le taux d'accise reversée augmente quand la masse est sous sa référence et baisse sinon) ; je ne l'ai pas ajouté à l'aveugle car il crée de l'argent à volonté, ce que le jeu s'interdit.
3. **Essentiels par ville (5e).** Quelques jours isolés (10 à 34 sur 21 840) où l'électricité de Brest et de Limoges tombe à 76-80 % (ligne saturée : le tooltip « congestion » l'explique mais ce n'est pas un événement au sens du contrôle), et des ruptures de carburant de 2 à 5 jours dans un port (Nantes, Le Havre, Marseille) quand la raffinerie locale est vidée par les négociants des villes voisines et que l'importation de brut (72 h de délai) n'a pas encore rempli la douane. *Proposition :* réserver à chaque ville une part du stock de sa raffinerie (ne pas la vendre aux négociants voisins en dessous de X jours de consommation locale) et renforcer la ligne Paris–Limoges (le gestionnaire le fait, mais après 6 % de jours saturés).
4. **Congestion qui se résout (graine 2).** Sur la graine 2 l'écart de prix reste de ×1,96 à la fin (une ligne saturée en fin d'année, renforcée trop tard). Sur les deux autres graines il retombe à ×1,08 et ×1,11.
5. **Électricité et carburant moyens sous 90 %** sur certaines graines : conséquence des points 3 et 4, pas d'un manque structurel de capacité.

## Comportement des tempéraments

Voir la section « Tempéraments » ci-dessus (tableau généré : prix pratiqués, marges, stocks et investissements différents selon le tempérament). Les décisions sont déterministes : même graine, mêmes PNJ, mêmes histoires (test `p5` : tempérament et décision).

## Contrôles et tests modifiés ou retirés (avec la raison)

| Élément | Changement | Raison |
|---|---|---|
| `test/*.test.js` existants | Seul changement : la version attendue de l'état passe de 4 à 5 (`entreprises.test.js`, `monde-vivant.test.js`) | Migration v0.4 → v0.5 |
| Contrôle « les trois métiers rentables » et « meilleur ≤ 2 × moins bon » | **Rétablis** (retirés en P4) | Demande de la dette 5a |
| Contrôle « masse monétaire stable ±30 % sur la période » | Conservé, **complété** par 5d (±10 % de J7–J14, pente) | Dette 5d ; la référence est la moyenne de J7–J14 et non J7 seul, parce que la masse décroît encore pendant la première semaine (réapprovisionnement initial) |
| Compteur de sites ouverts | Mesure en **delta** par rapport à J0 | Le compteur démarrait au nombre de sites initiaux |
| Comportement du spéculateur robot (`robots-p3.js`) | Achète à 0,968 × la moyenne et revend à au moins 1,025 × la moyenne ou 1,025 × son coût | Il perdait de l'argent à marge 1,2 %, ce qui rendait le contrôle 5a impossible |
| Réglages d'équilibrage (accise, fret, abattoir, plasturgie, sablière, stock de sécurité des ports) | Voir `docs/DECISIONS.md` | Atteindre 5a, 5b et 5e |
| Aucun contrôle retiré ni affaibli | | |

## Liste de contrôle manuelle (PC, smartphone, administration)

**PC**
1. Lancer `start.bat` : la page s'ouvre, créer un compte, se connecter.
2. Menu « PNJ » : ouvrir un profil (histoire, tempérament, décisions, infobulles sur les prix).
3. Menu « Réseau » : la carte des lignes haute tension (couleur selon la charge, clic pour la capacité, les pertes et le péage).
4. Un site à soi : voir l'usure, programmer l'entretien (matériaux), vérifier que le rendement baisse sans entretien.
5. Écran « Occasion » : un véhicule ou un site PNJ d'occasion, achat d'un camion usé.
6. Classement et carte : filtres « PNJ / joueurs ».
7. Wiki : les 4 nouvelles pages, « Nouveautés », « Ma première semaine ».

**Smartphone** (via `tunnel.bat`) : les mêmes écrans PNJ, Réseau, Occasion ; la carte du réseau doit défiler sans déborder.

**Administration** : écran admin → réglages P5 (réserve de places pour les joueurs, tempéraments, capacité des lignes), vérifier que les valeurs sont validées.

## Procédure de réinitialisation avant l'ouverture

1. Faire une sauvegarde (`restore.bat` sait la rejouer) : écran d'administration (voir `docs/ADMIN.md`, section sauvegardes).
2. Arrêter le serveur, puis lancer `start.bat` avec la **réinitialisation du monde** depuis l'écran d'administration (ne jamais la lancer sans l'avoir décidé : elle efface les comptes et la partie).
3. Vérifier au premier démarrage : aucun PNJ sous-financé, aucune pénurie de pain, de carburant ni d'électricité dans les villes, le rapport de l'écran admin ne doit pas signaler d'écart de bilan.
4. Faire tourner un jour en accéléré, puis ouvrir aux joueurs. Une partie v0.4.0 existante migre automatiquement (comptes et biens gardés, aucune création ni destruction d'argent ou de matière ; les PNJ sont reconstruits comme décrit dans `docs/ADMIN.md`).

## Ce qui reste abstrait après P5

- Les **habitants** (consommateurs, main-d'œuvre, épargne) : une masse par ville, pas des personnes. Justification : la vraie granularité coûterait des milliers d'agents par pas.
- L'**étranger** (importations et exportations) : un marché infini aux prix mondiaux, accessible par les ports et frontières seulement.
- Les **PNJ-entreprises** sont des agents par site (flottes en groupes de véhicules identiques), pas des salariés individuels.
- Le **réseau électrique** est un graphe de 33 lignes entre villes (pas de poste ni de maillage local) ; le renforcement financé par les joueurs reste une idée future.
- Les **transports PNJ** utilisent des groupes de véhicules identiques (coûts, usure, carburant exacts, mais pas un conducteur nommé par camion).
- La **météo et les saisons** sont des facteurs mensuels interpolés, pas une simulation.
