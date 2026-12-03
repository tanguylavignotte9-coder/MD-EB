# Rapport de simulation P3 — 90 jours, 20 joueurs-robots, monde vivant

Généré par `npm run simuler-p3` le 03/12/2026 14:10:42. Aucun serveur lancé : tout est calculé d'un coup.

- Période : 90 jours à partir du lundi 2 février 2026, 0 h (heure de Paris) — **25 920 pas** de 5 minutes, calculés en **41 s**.
- Paramètres du jeu tels quels (`regles/`), y compris les 14 jours calmes du début (ni événement aléatoire ni nouveau concurrent PNJ) : le monde « s'anime » à partir du J14.
- Les robots jouent comme des humains : mêmes actions que l'interface, une fois par heure de jeu, et ne lisent que ce qu'un joueur voit (prix, carnets, offres de fret, journal, fiches des événements). Code : `server/robots-p3.js`.
- La base est sauvegardée toutes les 6 h (SQLite en mémoire) et compactée chaque jour, comme en production.

## Vérifications

| Vérification | Résultat | Détail |
|---|---|---|
| Argent exactement conservé : masse = sources − puits = somme des comptes, chaque jour, au centime | ✅ OK | 91 relevés exacts |
| Comptabilité de chaque entreprise (joueurs et PNJ) : trésorerie = écritures, bilan équilibré, chaque jour | ✅ OK | oui |
| Les trois métiers sont rentables (rendement moyen > 0) | ✅ OK | producteurs +15,7 %, transporteurs +16 %, spéculateurs +14,1 % |
| Aucun métier ne domine : le meilleur rendement moyen ne dépasse pas 2 fois le moins bon | ✅ OK | rapport 1.14 |
| La spéculation paie, mais elle est risquée : rendement moyen > 0 et volatilité quotidienne au-dessus de celle des producteurs | ✅ OK | rendement +14,1 % (de +3 % à +25,1 %), volatilité +1,4 % contre +0,1 % pour les producteurs |
| Pas d'enrichissement démesuré : aucun robot ne gagne plus de 100 % en 90 jours | ✅ OK | meilleur : +35,1 % |
| Les passifs ne perdent ni ne gagnent rien (aucun coût caché) | ✅ OK | +0 %, +0 % |
| Le maladroit fait faillite : liquidation, caution, dette effacée tracée, puis il refonde | ✅ OK | liquidée le J5 : stocks 0 €, caution 31 413 €, dette effacée 0 € |
| Pas de boucle d'argent infini : le seul argent créé pour les joueurs est leur capital de départ | ✅ OK | capital créé 2 000 000 € = reçu 2 000 000 € |
| Ni effondrement ni emballement : les prix suivis restent entre 0,4 et 2,5 fois leur niveau du J1 | ✅ OK | oui |
| Les habitants ont leur pain (satisfaction ≥ 90 % partout, chaque jour) | ✅ OK | minimum 96,6 % |
| Masse monétaire stable (±30 % sur la période) | ✅ OK | +6,5 % |
| Des concurrents PNJ occupent le terrain sans l'écraser (1 à max, au plus 1 par ville) | ✅ OK | 4 en fin de période |
| Le monde vit : des événements ont lieu (au moins 5 sur la période) | ✅ OK | 44 événements (dont 34 annoncés par une rumeur) |
| Taille de l'état bornée : moins de 1,5 Mo, et croissance < 10 % sur les 30 derniers jours | ✅ OK | 603 Ko (J60 : 594 Ko) |
| Coût d'un pas faible (moyenne < 5 ms) | ✅ OK | 1.31 ms en moyenne, 15.0 ms au plus |

## Rentabilité par métier

Richesse = **patrimoine** tel qu'affiché au classement : fortune personnelle + trésorerie, stocks au prix de marché **prudent** et biens (valeur nette) des entreprises. Rendement = richesse finale ÷ capital de départ reçu − 1. Volatilité = écart type des variations quotidiennes de richesse (le risque pris).

| Métier | Robots | Rendement moyen | Du moins bon au meilleur | Volatilité quotidienne moyenne |
|---|---|---|---|---|
| **producteur** | 9 | **+15,7 %** | +7,6 % → +35,1 % | 0,1 % |
| **transporteur** | 4 | **+16 %** | +13,8 % → +19,8 % | 1,1 % |
| **speculateur** | 4 | **+14,1 %** | +3 % → +25,1 % | 1,4 % |
| **passif** | 2 | **+0 %** | +0 % → +0 % | 0 % |
| **maladroit** | 1 | **-91,4 %** | -91,4 % → -91,4 % | 9,6 % |

| Robot | Métier | J0 | J30 | J60 | J90 | Rendement |
|---|---|---|---|---|---|---|
| boulanger-paris | producteur | 100 000 € | 102 520 € | 104 969 € | 107 599 € | **+7,6 %** |
| boulanger-lyon | producteur | 100 000 € | 103 345 € | 106 959 € | 110 560 € | **+10,6 %** |
| boulanger-marseille | producteur | 100 000 € | 103 460 € | 107 212 € | 111 077 € | **+11,1 %** |
| boulanger-lille | producteur | 100 000 € | 103 879 € | 108 045 € | 112 223 € | **+12,2 %** |
| integre-toulouse | producteur | 100 000 € | 105 021 € | 112 185 € | 119 823 € | **+19,8 %** |
| meunier-paris | producteur | 100 000 € | 103 746 € | 108 655 € | 113 557 € | **+13,6 %** |
| meunier-lyon | producteur | 100 000 € | 105 161 € | 111 666 € | 117 700 € | **+17,7 %** |
| menuisier-nantes | producteur | 100 000 € | 109 802 € | 114 386 € | 113 989 € | **+14 %** |
| scieur-bordeaux | producteur | 100 000 € | 110 794 € | 121 966 € | 135 124 € | **+35,1 %** |
| transport-paris | transporteur | 100 000 € | 113 437 € | 115 477 € | 116 458 € | **+16,5 %** |
| transport-lyon | transporteur | 100 000 € | 115 402 € | 110 161 € | 113 831 € | **+13,8 %** |
| transport-marseille | transporteur | 100 000 € | 114 645 € | 110 037 € | 119 776 € | **+19,8 %** |
| transport-nantes | transporteur | 100 000 € | 112 770 € | 105 507 € | 114 021 € | **+14 %** |
| speculateur-lille | speculateur | 100 000 € | 99 708 € | 98 804 € | 103 043 € | **+3 %** |
| speculateur-lyon | speculateur | 100 000 € | 98 940 € | 100 080 € | 103 394 € | **+3,4 %** |
| opportuniste-lyon | speculateur | 100 000 € | 98 579 € | 111 694 € | 124 796 € | **+24,8 %** |
| opportuniste-nantes | speculateur | 100 000 € | 96 225 € | 111 156 € | 125 094 € | **+25,1 %** |
| passif-lille | passif | 100 000 € | 100 000 € | 100 000 € | 100 000 € | **+0 %** |
| passif-nice | passif | 100 000 € | 100 000 € | 100 000 € | 100 000 € | **+0 %** |
| maladroit-clermont | maladroit | 100 000 € | 8 587 € | 8 587 € | 8 587 € | **-91,4 %** |

Missions de fret : transport-paris 425, transport-lyon 416, transport-marseille 388, transport-nantes 387. Paris des spéculateurs « événements » : opportuniste-lyon 7, opportuniste-nantes 8.

Actions refusées par le jeu : 
- transport-nantes — accepterFret : Cette offre n'est plus disponible. (1 fois)

## Événements et leurs effets

Prix du dernier échange, au début de l'événement (ou de la rumeur), au plus haut et au plus bas pendant l'événement, et à sa fin.

| Événement | Lieu | Début | Durée | Statut final | Marché | Avant | Plus haut | Plus bas | Fin |
|---|---|---|---|---|---|---|---|---|---|
| Pénurie de carburant | Nantes | J16 | 97 h | termine | Carburant · Nantes | 162,65 € | 210,50 € | 162,65 € | 201,60 € |
| Fête locale (rumeur) | Paris | J19 | 42 h | termine | Pain · Paris | 2,81 € | 3,20 € | 2,82 € | 3,16 € |
| Fête locale (rumeur) | Paris | J19 | 42 h | termine | Carburant · Paris | 167,86 € | 171,16 € | 168,14 € | 168,53 € |
| Grève des transports routiers (rumeur) | Le Havre | J21 | 29 h | termine | — | | | | |
| Ouverture d'une usine (rumeur) | Lille | J27 | 1 h | termine | — | | | | |
| Envolée du pétrole (rumeur) | France | J29 | 226 h | dementi | Carburant · Paris | 170,98 € | — | — | 172,80 € |
| Envolée du pétrole (rumeur) | France | J29 | 226 h | dementi | Carburant · Lyon | 169,88 € | — | — | 169,53 € |
| Envolée du pétrole (rumeur) | France | J29 | 226 h | dementi | Carburant · Marseille | 166,58 € | — | — | 166,49 € |
| Salon de la maison | Lille | J31 | 85 h | termine | Meubles · Lille | 195,31 € | 220,36 € | 190,01 € | 205,92 € |
| Envolée du pétrole (rumeur) | France | J33 | 169 h | termine | Carburant · Paris | 165,94 € | 217,51 € | 187,75 € | 180,06 € |
| Envolée du pétrole (rumeur) | France | J33 | 169 h | termine | Carburant · Lyon | 166,92 € | 221,33 € | 178,99 € | 207,71 € |
| Envolée du pétrole (rumeur) | France | J33 | 169 h | termine | Carburant · Marseille | 163,53 € | 218,95 € | 176,97 € | 204,71 € |
| Vague de froid | France | J32 | 72 h | termine | Carburant · Paris | 165,55 € | 216,04 € | 165,55 € | 187,75 € |
| Vague de froid | France | J32 | 72 h | termine | Carburant · Lyon | 166,31 € | 221,33 € | 166,31 € | 216,49 € |
| Vague de froid | France | J32 | 72 h | termine | Carburant · Marseille | 162,43 € | 218,95 € | 162,43 € | 213,05 € |
| Vague de froid | France | J32 | 72 h | termine | Bois d'œuvre · Paris | 70,79 € | 81,90 € | 70,62 € | 76,27 € |
| Vague de froid | France | J32 | 72 h | termine | Bois d'œuvre · Lyon | 60,83 € | 67,45 € | 60,67 € | 62,28 € |
| Vague de froid | France | J32 | 72 h | termine | Bois d'œuvre · Marseille | 81,32 € | 94,13 € | 81,14 € | 87,48 € |
| Salon de la maison (rumeur) | Paris | J35 | 73 h | termine | Meubles · Paris | 188,61 € | 214,96 € | 185,02 € | 199,56 € |
| Ouverture d'une usine (rumeur) | Rennes | J36 | 1 h | termine | — | | | | |
| Vague de froid (rumeur) | France | J38 | 131 h | termine | Carburant · Paris | 189,84 € | 217,51 € | 179,52 € | 168,31 € |
| Vague de froid (rumeur) | France | J38 | 131 h | termine | Carburant · Lyon | 189,41 € | 212,30 € | 181,12 € | 182,14 € |
| Vague de froid (rumeur) | France | J38 | 131 h | termine | Carburant · Marseille | 186,30 € | 210,02 € | 177,88 € | 178,71 € |
| Vague de froid (rumeur) | France | J38 | 131 h | termine | Bois d'œuvre · Paris | 74,69 € | 88,41 € | 73,05 € | 76,34 € |
| Vague de froid (rumeur) | France | J38 | 131 h | termine | Bois d'œuvre · Lyon | 62,28 € | 69,22 € | 62,24 € | 62,08 € |
| Vague de froid (rumeur) | France | J38 | 131 h | termine | Bois d'œuvre · Marseille | 84,20 € | 96,86 € | 82,75 € | 86,13 € |
| Fête locale (rumeur) | Clermont-Ferrand | J41 | 54 h | termine | Pain · Clermont-Ferrand | 2,82 € | 3,12 € | 2,85 € | 3,05 € |
| Fête locale (rumeur) | Clermont-Ferrand | J41 | 54 h | termine | Carburant · Clermont-Ferrand | 214,45 € | 188,19 € | 180,63 € | 181,83 € |
| Fête locale (rumeur) | Le Havre | J43 | 29 h | termine | Pain · Le Havre | 2,84 € | 3,00 € | 2,81 € | 2,99 € |
| Fête locale (rumeur) | Le Havre | J43 | 29 h | termine | Carburant · Le Havre | 177,63 € | 178,65 € | 163,48 € | 163,12 € |
| Grève des transports routiers (rumeur) | Nantes | J44 | 36 h | termine | — | | | | |
| Ouverture d'une usine (rumeur) | Strasbourg | J47 | 1 h | termine | — | | | | |
| Grève des transports routiers (rumeur) | Marseille | J45 | 62 h | termine | — | | | | |
| Tempête en forêt | Clermont-Ferrand | J46 | 175 h | termine | Bois d'œuvre · Clermont-Ferrand | 53,89 € | 53,89 € | 38,42 € | 52,88 € |
| Vague de froid (rumeur) | France | J49 | 166 h | termine | Carburant · Paris | 164,92 € | 231,14 € | 177,68 € | 168,52 € |
| Vague de froid (rumeur) | France | J49 | 166 h | termine | Carburant · Lyon | 163,98 € | 234,79 € | 168,97 € | 189,73 € |
| Vague de froid (rumeur) | France | J49 | 166 h | termine | Carburant · Marseille | 160,76 € | 231,62 € | 165,46 € | 193,91 € |
| Vague de froid (rumeur) | France | J49 | 166 h | termine | Bois d'œuvre · Paris | 67,26 € | 87,57 € | 64,74 € | 81,26 € |
| Vague de froid (rumeur) | France | J49 | 166 h | termine | Bois d'œuvre · Lyon | 57,37 € | 64,92 € | 59,11 € | 60,05 € |
| Vague de froid (rumeur) | France | J49 | 166 h | termine | Bois d'œuvre · Marseille | 78,71 € | 102,21 € | 74,99 € | 95,38 € |
| Envolée du pétrole (rumeur) | France | J51 | 105 h | termine | Carburant · Paris | 184,86 € | 231,14 € | 211,00 € | 177,99 € |
| Envolée du pétrole (rumeur) | France | J51 | 105 h | termine | Carburant · Lyon | 179,03 € | 234,79 € | 185,80 € | 207,73 € |
| Envolée du pétrole (rumeur) | France | J51 | 105 h | termine | Carburant · Marseille | 175,93 € | 231,62 € | 182,97 € | 204,77 € |
| Pénurie de carburant (rumeur) | Marseille | J56 | 94 h | termine | Carburant · Marseille | 219,07 € | 204,77 € | 180,24 € | 196,91 € |
| Grève des transports routiers (rumeur) | Strasbourg | J58 | 60 h | termine | — | | | | |
| Ouverture d'une usine (rumeur) | Strasbourg | J60 | 1 h | termine | — | | | | |
| Grève des transports routiers (rumeur) | Lille | J63 | 28 h | termine | — | | | | |
| Salon de la maison (rumeur) | Bordeaux | J64 | 91 h | termine | Meubles · Bordeaux | 187,83 € | 209,07 € | 179,74 € | 209,07 € |
| Mauvaise récolte (rumeur) | Nantes | J65 | 111 h | dementi | Céréales · Nantes | 18,28 € | — | — | 19,02 € |
| Grève des transports routiers (rumeur) | Toulouse | J65 | 68 h | termine | — | | | | |
| Pénurie de carburant (rumeur) | Le Havre | J66 | 61 h | dementi | Carburant · Le Havre | 160,02 € | — | — | 159,05 € |
| Envolée du pétrole | France | J68 | 137 h | termine | Carburant · Paris | 164,12 € | 196,91 € | 164,12 € | 192,75 € |
| Envolée du pétrole | France | J68 | 137 h | termine | Carburant · Lyon | 163,88 € | 195,60 € | 163,88 € | 191,31 € |
| Envolée du pétrole | France | J68 | 137 h | termine | Carburant · Marseille | 160,67 € | 206,33 € | 160,67 € | 191,04 € |
| Fête locale (rumeur) | Paris | J70 | 45 h | termine | Pain · Paris | 2,89 € | 3,00 € | 2,81 € | 3,00 € |
| Fête locale (rumeur) | Paris | J70 | 45 h | termine | Carburant · Paris | 191,79 € | 196,91 € | 191,34 € | 194,01 € |
| Pénurie de carburant | Marseille | J69 | 89 h | termine | Carburant · Marseille | 185,05 € | 206,33 € | 185,05 € | 194,85 € |
| Grève des transports routiers (rumeur) | Nantes | J73 | 40 h | termine | — | | | | |
| Grève des transports routiers | Marseille | J73 | 30 h | termine | — | | | | |
| Mauvaise récolte (rumeur) | Strasbourg | J76 | 185 h | dementi | Céréales · Strasbourg | 19,25 € | — | — | 18,67 € |
| Pénurie de carburant | Le Havre | J74 | 86 h | termine | Carburant · Le Havre | 170,80 € | 199,41 € | 170,07 € | 193,63 € |
| Salon de la maison (rumeur) | Lille | J78 | 74 h | termine | Meubles · Lille | 203,03 € | 215,60 € | 189,84 € | 211,29 € |
| Fête locale (rumeur) | Marseille | J77 | 44 h | termine | Pain · Marseille | 2,87 € | 3,01 € | 2,83 € | 3,00 € |
| Fête locale (rumeur) | Marseille | J77 | 44 h | termine | Carburant · Marseille | 161,04 € | 162,05 € | 158,12 € | 160,74 € |
| Envolée du pétrole (rumeur) | France | J80 | 171 h | termine | Carburant · Paris | 162,92 € | 198,00 € | 191,48 € | 166,50 € |
| Envolée du pétrole (rumeur) | France | J80 | 171 h | termine | Carburant · Lyon | 162,77 € | 211,94 € | 162,74 € | 190,74 € |
| Envolée du pétrole (rumeur) | France | J80 | 171 h | termine | Carburant · Marseille | 160,16 € | 210,59 € | 159,87 € | 187,49 € |
| Ouverture d'une usine | Nantes | J81 | 1 h | termine | — | | | | |
| Ouverture d'une usine (rumeur) | Bordeaux | J83 | 1 h | termine | — | | | | |
| Pénurie de carburant (rumeur) | Le Havre | J87 | 72 h | dementi | Carburant · Le Havre | 188,95 € | — | — | 188,54 € |
| Fête locale (rumeur) | Toulouse | J88 | 45 h | actif | Pain · Toulouse | 2,83 € | 4,32 € | 2,82 € | — |
| Fête locale (rumeur) | Toulouse | J88 | 45 h | actif | Carburant · Toulouse | 196,49 € | 172,19 € | 168,67 € | — |
| Salon de la maison (rumeur) | Toulouse | J89 | 95 h | actif | Meubles · Toulouse | 188,98 € | 213,13 € | 189,09 € | — |
| Fête locale (rumeur) | Strasbourg | J90 | 38 h | rumeur | Pain · Strasbourg | 2,86 € | — | — | — |
| Fête locale (rumeur) | Strasbourg | J90 | 38 h | rumeur | Carburant · Strasbourg | 172,63 € | — | — | — |
| Grève des transports routiers | Bordeaux | J89 | 59 h | actif | — | | | | |

## Concurrents PNJ

En fin de période : **4** entreprise(s) PNJ — Établissements Richard (menuiserie, Strasbourg), Établissements Lefèvre (menuiserie, Bordeaux), Compagnie Martin (scierie, Nantes), Ateliers Legrand (scierie, Marseille).
Entreprises fermées sur la période : maladroit-clermont Catastrophe (faillite).
Derniers articles du journal sur les concurrents : aucun.

## Prix (dernier échange, relevé à minuit)

| Marché | J1 | J30 | J60 | J90 |
|---|---|---|---|---|
| Pain · Paris | 2,84 € | 2,84 € | 2,84 € | 2,89 € |
| Farine · Paris | 8,33 € | 8,50 € | 8,56 € | 8,67 € |
| Céréales · Rennes | 18,02 € | 18,36 € | 18,43 € | 18,52 € |
| Carburant · Lyon | 167,48 € | 171,93 € | 163,60 € | 166,37 € |
| Carburant · Marseille | 164,19 € | 169,19 € | 198,30 € | 162,76 € |
| Bois d'œuvre · Dijon | 57,32 € | 55,66 € | 52,92 € | 51,19 € |
| Meubles · Nantes | 189,14 € | 191,87 € | 193,97 € | 204,44 € |
| Planches · Bordeaux | 211,92 € | 208,01 € | 213,06 € | 203,61 € |

## Masse monétaire

| Jour | Masse | Sources − puits | Somme des comptes | Identité |
|---|---|---|---|---|
| J0 | 216 358 383 € | 216 358 383 € | 216 358 383 € | exacte |
| J1 | 223 542 513 € | 223 542 513 € | 223 542 513 € | exacte |
| J30 | 228 556 528 € | 228 556 528 € | 228 556 528 € | exacte |
| J60 | 230 855 826 € | 230 855 826 € | 230 855 826 € | exacte |
| J90 | 230 484 730 € | 230 484 730 € | 230 484 730 € | exacte |

Sources et puits cumulés sur la période :

| Catégorie | Type | Montant |
|---|---|---|
| Dotation initiale du monde | source | 215 273 383 € |
| Capital de départ des joueurs | source | 2 000 000 € |
| Revenus extérieurs des habitants | source | 2 288 232 115 € |
| Dépenses hors filières | puits | 1 118 999 224 € |
| Importations | puits | 482 344 873 € |
| Accise sur les carburants | puits | 661 042 019 € |
| Taxe sur les transactions | puits | 10 957 692 € |
| Équipements et travaux | puits | 1 285 000 € |
| Locations de véhicules | puits | 166 809 € |
| Énergie | puits | 81 418 € |
| Entretien des véhicules | puits | 142 621 € |
| Intérêts bancaires | puits | 1 112 € |
| Véhicules rachetés d'occasion | source | 0 € |
| Dettes effacées par la banque | source | 0 € |

## Taille des données et coût du calcul

| Mesure | Valeur |
|---|---|
| Pas calculés | 25 920 |
| Temps moyen d'un pas (20 joueurs, 24 entreprises dont 4 PNJ, 18 sites, 12 véhicules) | **1.31 ms** |
| Pas le plus long | 15.0 ms |
| Décisions des 20 robots (2160 connexions chacun) | 0.5 s au total |
| Sauvegarde (état + historique, SQLite) | 11.1 ms en moyenne (360 sauvegardes) |
| Compactage quotidien | 27.9 ms en moyenne |
| Taille de l'état (JSON) : J1 → J60 → J90 | 480 Ko → 594 Ko → **603 Ko** |
| Lignes en base : J60 → J90 | 264 947 → 364 631 (bougies 73 365, echanges_joueurs 262 063, flux_journaliers 2 880, compta_jours 24 381, notifications 1 712, actus 230, messages 0, comptes 0, sessions 0, palmares 0) |

L'état reste petit et borné (les historiques vivent en base et sont compactés) : le fichier JSON unique suffit pour la charge visée, aucune migration de stockage n'est nécessaire. En production, un pas a lieu toutes les 5 minutes : le serveur dort l'essentiel du temps.

## Réglages changés pour l'équilibrage (jalon P3)

Constat de départ (P2) : la spéculation ne rapportait presque rien, le transporteur battait le boulanger intégré, moulins et scieries étaient hors de portée d'un débutant. Changements faits dans `regles/` (aucun dans le code du moteur) :

| Réglage | Avant | Après | Pourquoi |
|---|---|---|---|
| `sites.json` moulin : travaux | 150 000 € | 80 000 € | inaccessible avec le capital de départ (100 000 € + découvert) : un métier entier fermé aux débutants |
| `sites.json` scierie : travaux | 180 000 € | 95 000 € | idem |
| `sites.json` boulangerie : capacité | 720 pains/j | 620 pains/j | 12 employés faisaient le pain 20 % moins cher que les PNJ : la boulangerie écrasait les autres métiers |
| `sites.json` moulin : capacité | 550 sacs/j | 500 sacs/j | même écart de productivité, ramené |
| `parametres.json` fret.fixe | 50 € | 65 € | la partie fixe paie la manutention des petits lots ; les transporteurs gagnaient trop peu face aux producteurs |
| `parametres.json` evenements.frequence | 1 | 2 | trop peu d'événements par ville pour faire vivre le monde (et le métier de spéculateur) |
| `parametres.json` evenements.joursCalmeDebut | 30 | 14 | un mois sans aucun événement, c'était long ; deux semaines suffisent pour s'installer |
| `evenements.json` vague de froid | demande carburant +30 %, bois −30 % | + cours du pétrole +25 %, bois −40 % | la demande seule était absorbée par les stocks des raffineries : aucun effet visible sur le prix |
| `evenements.json` envolée du pétrole | cours +35 % | cours +45 % | effet trop faible une fois répercuté sur le carburant |
| valorisation prudente (`valorisation.js`) | produit sans offre d'achat : −20 % | produit consommé par les habitants : comme s'il avait un acheteur (−5 % et taxe) | les habitants sont des acheteurs permanents : un stock de pain ou de meubles n'est pas invendable |

## Ce que cette simulation ne prouve pas

- Elle suit **une seule** suite de tirages au sort (la graine du monde) : les rendements des spéculateurs « événements » dépendent beaucoup des événements tombés dans leur ville ; d'une partie à l'autre, ils peuvent aussi perdre (c'est le risque du métier).
- Les robots jouent des stratégies simples et prudentes ; des humains feront mieux (ou pire).
- 90 jours de février à mai : les effets de l'été (moisson, vacances) ne sont pas couverts.
