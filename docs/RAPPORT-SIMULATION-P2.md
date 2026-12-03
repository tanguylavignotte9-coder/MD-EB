# Rapport de simulation P2 — 30 jours avec des joueurs-robots

Généré par `npm run simuler-p2` le 03/12/2026 08:10:36. Aucun serveur lancé : tout est calculé d'un coup.

- Période : 30 jours à partir du lundi 5 janvier 2026, 0 h (heure de Paris) — **8 640 pas** de 5 minutes.
- Durée totale du calcul : **7.3 s** pour 30 jours (robots et sauvegardes comprises).
- Les robots jouent comme des humains : mêmes actions que l'interface (validées comme si elles venaient du navigateur), une fois par heure de jeu. Code : `server/robots.js`.
- Un monde témoin identique (même graine) est simulé sans robots pour comparer les prix.

## Vérifications

| Vérification | Résultat | Détail |
|---|---|---|
| Aucun argent créé de nulle part : masse = sources − puits = somme des comptes, chaque jour, au centime | ✅ OK | 31 relevés exacts |
| Comptabilité de chaque entreprise : trésorerie = somme des écritures, bilan équilibré, chaque jour | ✅ OK | oui |
| Bien géré = rentable : boulanger et transporteur gagnent de l'argent | ✅ OK | boulanger +9 %, transporteur +13,5 % |
| … mais pas trop : aucun robot ne gagne plus de 40 % en 30 jours | ✅ OK | meilleur : +13,5 % |
| Mal géré = perd de l'argent (maladroit) | ✅ OK | -40,7 %, statut final : cessation |
| Le joueur passif ne perd ni ne gagne rien (aucun coût caché) | ✅ OK | +0 % |
| Un joueur très riche ne peut pas vider un marché : farine à Dijon pendant ses 15 jours d'achats massifs, écart au monde sans robots < 5 % | ✅ OK | écart maximal +2,8 % |
| … ni le bloquer durablement : quand il brade tout son stock, le prix revient à moins de 5 % du témoin en moins de 7 jours | ✅ OK | 4 jour(s) à plus de 5 % d'écart (au pire -12,6 %), +0 % en fin de période |
| Les habitants de Dijon ont toujours leur pain (satisfaction ≥ 95 %) | ✅ OK | minimum 100 % |
| Seul le capital de départ des joueurs crée de l'argent pour eux (pas de boucle d'argent infini) | ✅ OK | capital créé 5 600 000 € = capitaux reçus 5 600 000 € |
| Coût d'un pas faible (moyenne < 5 ms) | ✅ OK | 0.76 ms en moyenne, 8.3 ms au plus |

## Rentabilité par stratégie

Richesse = fortune personnelle + capitaux propres des entreprises (immobilisations nettes + stocks au coût + trésorerie). Départ : 100 000 € chacun (5,1 M€ pour l'accapareur).

| Robot | Stratégie | Richesse J0 | J7 | J14 | J21 | J30 | Évolution |
|---|---|---|---|---|---|---|---|
| **boulanger** | Boulangerie louée à Paris, règles « maintenir 40 sacs de farine » et « vendre le pain aligné, jamais sous 2,20 € » ; ajuste ses effectifs chaque soir selon l'invendu ; 2e boulangerie à Lyon si la trésorerie dépasse 90 000 € ; dividende le dimanche. | 100 000 € | 101 514 € | 103 784 € | 106 057 € | 108 968 € | **+9 %** |
| **transporteur** | Loue un fourgon, un porteur et un semi-remorque à Paris. Ne vit que de la bourse de fret : prend l'offre la plus rentable à l'heure (rémunération − 1,5 × coût estimé du trajet), sinon va là où il y a des offres. | 100 000 € | 104 482 € | 105 379 € | 108 289 € | 113 472 € | **+13,5 %** |
| **speculateur** | Réserve louée à Paris. Toutes les 6 h : achète céréales, farine, planches et meubles 4 % sous la moyenne des 72 dernières heures, revend au-dessus (aligné, jamais sous +3 % / +4 % du coût). | 100 000 € | 99 326 € | 99 883 € | 100 443 € | 100 586 € | **+0,6 %** |
| **passif** | Fonde une entreprise (50 000 €) et ne fait plus rien. | 100 000 € | 100 000 € | 100 000 € | 100 000 € | 100 000 € | **+0 %** |
| **maladroit** | Menuiserie à Dijon, 15 employés d'emblée, planches payées jusqu'à 1,5 × le cours, meubles mis en vente à 2,5 × le prix du marché (jamais vendus), semi-remorque loué pour rien. | 100 000 € | 87 646 € | 72 669 € | 61 872 € | 59 347 € | **-40,7 %** |
| **accapareur** | Fortune de 5 M€ (créée pour le test). Trois entreprises et trois entrepôts achetés à Dijon. Pendant 15 jours, achète toute la farine possible à 10 × le cours sans jamais revendre, puis brade tout. | 5 100 000 € | 5 099 770 € | 5 099 486 € | 5 096 765 € | 5 096 432 € | **-0,1 %** |

### Détail des entreprises en fin de période

| Entreprise | Statut | Trésorerie | Stocks (coût) | Immobilisations nettes | Capital apporté | Dividendes versés | Résultat cumulé |
|---|---|---|---|---|---|---|---|
| Robot Boulangeries | active | 44 125 € | 319 € | 59 523 € | 95 000 € | 0 € | 8 968 € |
| Robot Transports | active | 103 087 € | 385 € | 0 € | 90 000 € | 0 € | 13 472 € |
| Robot Négoce | active | 41 705 € | 24 016 € | 24 865 € | 90 000 € | 0 € | 586 € |
| Robot Dormant | active | 50 000 € | 0 € | 0 € | 50 000 € | 0 € | 0 € |
| Robot Catastrophe | cessation | -50 436 € | 15 485 € | 89 297 € | 95 000 € | 0 € | -40 653 € |
| Robot Monopole 1 | active | 1 314 538 € | 0 € | 182 609 € | 1 500 000 € | 0 € | -2 852 € |
| Robot Monopole 2 | active | 1 310 969 € | 0 € | 188 673 € | 1 500 000 € | 0 € | -358 € |
| Robot Monopole 3 | active | 1 302 885 € | 0 € | 196 757 € | 1 500 000 € | 0 € | -358 € |

Le transporteur a effectué **139 missions** de fret.

Actions refusées par le jeu (le robot a tenté quelque chose d'impossible) : 
- transporteur — accepterFret : Cette offre n'est plus disponible. (2 fois)

## Prix (dernier échange, relevé à minuit)

| Marché | J1 | J7 | J14 | J21 | J30 | Sans robots, J30 |
|---|---|---|---|---|---|---|
| Pain · Paris (€/kg) | 2,83 € | 2,85 € | 2,85 € | 2,85 € | 2,82 € | 2,82 € |
| Farine · Paris (€/sac) | 7,95 € | 8,10 € | 8,10 € | 8,12 € | 7,96 € | 7,96 € |
| Pain · Lyon (€/kg) | 2,83 € | 2,86 € | 2,86 € | 2,86 € | 2,83 € | 2,83 € |
| Farine · Dijon (€/sac) | 7,95 € | 8,20 € | 8,20 € | 7,92 € | 7,97 € | 7,97 € |
| Pain · Dijon (€/kg) | 2,83 € | 2,86 € | 2,86 € | 2,84 € | 2,82 € | 2,82 € |
| Meubles · Dijon (€/u) | 182,67 € | 187,10 € | 186,87 € | 186,24 € | 187,54 € | 187,54 € |
| Carburant · Paris (€/hL) | 167,76 € | 166,04 € | 169,59 € | 169,13 € | 173,09 € | 173,09 € |

Farine à Dijon, écart quotidien au monde témoin (l'accapareur achète du J1 au J15, puis brade tout) : J1 +0 % · J2 +2,8 % · J3 +2,8 % · J4 +1,8 % · J5 +1,1 % · J6 +0,9 % · J7 +1,2 % · J8 +1,1 % · J9 +0,8 % · J10 +0,6 % · J11 +0,5 % · J12 +0,5 % · J13 +0,5 % · J14 +1,2 % · J15 +1,1 % · J16 -4,9 % · J17 -9,7 % · J18 -11,8 % · J19 -12,6 % · J20 -11,5 % · J21 -2,5 % · J22 +3,4 % · J23 +3,4 % · J24 +2 % · J25 +1 % · J26 +0,5 % · J27 +0,2 % · J28 +0,1 % · J29 +0 % · J30 +0 %.

## Masse monétaire

| Jour | Masse | Sources − puits | Somme des comptes | Identité |
|---|---|---|---|---|
| J0 | 220 428 383 € | 220 428 383 € | 220 428 383 € | exacte |
| J1 | 228 147 415 € | 228 147 415 € | 228 147 415 € | exacte |
| J7 | 234 204 069 € | 234 204 069 € | 234 204 069 € | exacte |
| J14 | 234 117 139 € | 234 117 139 € | 234 117 139 € | exacte |
| J21 | 234 036 690 € | 234 036 690 € | 234 036 690 € | exacte |
| J30 | 232 992 112 € | 232 992 112 € | 232 992 112 € | exacte |

Flux créés par les entreprises des joueurs sur la période (cumul) :

- Équipements et travaux (puits) : 445 000 €
- Locations de véhicules (puits) : 21 000 €
- Énergie (puits) : 2 953 €
- Entretien des véhicules (puits) : 9 544 €
- Intérêts bancaires (puits) : 328 €
- Les salaires, loyers, terrains, manutention et fret payé par les habitants sont des **transferts** : ils changent l'argent de poche sans en créer ni en détruire.

## Coût du calcul

| Mesure | Valeur |
|---|---|
| Pas calculés | 8 640 |
| Temps moyen d'un pas (6 robots, 9 entreprises, 6 sites, 4 véhicules, 207 offres de fret en mémoire) | **0.76 ms** |
| Pas le plus long | 8.3 ms |
| Temps des robots (toutes leurs décisions, 720 « connexions » chacun) | 0.06 s au total |
| Sauvegarde de l'état (SQLite en mémoire, 120 sauvegardes) | 6.0 ms en moyenne |
| Taille de l'état sauvegardé | 471 Ko |
| Temps moyen d'un pas sans aucun joueur (monde témoin) | 0.69 ms |

En production, un pas a lieu toutes les 5 minutes : même à 20 joueurs, le serveur passe l'essentiel de son temps à dormir.
