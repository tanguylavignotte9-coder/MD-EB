# Rapport de simulation P2 — 30 jours avec des joueurs-robots

Généré par `npm run simuler-p2` le 03/12/2026 13:55:26. Aucun serveur lancé : tout est calculé d'un coup.

- Période : 30 jours à partir du lundi 5 janvier 2026, 0 h (heure de Paris) — **8 640 pas** de 5 minutes.
- Durée totale du calcul : **10.7 s** pour 30 jours (robots et sauvegardes comprises).
- Les robots jouent comme des humains : mêmes actions que l'interface (validées comme si elles venaient du navigateur), une fois par heure de jeu. Code : `server/robots.js`.
- Un monde témoin identique (même graine) est simulé sans robots pour comparer les prix.

## Vérifications

| Vérification | Résultat | Détail |
|---|---|---|
| Aucun argent créé de nulle part : masse = sources − puits = somme des comptes, chaque jour, au centime | ✅ OK | 31 relevés exacts |
| Comptabilité de chaque entreprise : trésorerie = somme des écritures, bilan équilibré, chaque jour | ✅ OK | oui |
| Bien géré = rentable : boulanger et transporteur gagnent de l'argent | ✅ OK | boulanger +2,5 %, transporteur +17,8 % |
| … mais pas trop : aucun robot ne gagne plus de 40 % en 30 jours | ✅ OK | meilleur : +17,8 % |
| Mal géré = perd de l'argent (maladroit) | ✅ OK | -100 %, statut final : liquidée |
| Le joueur passif ne perd ni ne gagne rien (aucun coût caché) | ✅ OK | +0 % |
| Un joueur très riche ne peut pas vider un marché : farine à Dijon pendant ses 15 jours d'achats massifs, écart au monde sans robots < 5 % | ✅ OK | écart maximal +2,9 % |
| … ni le bloquer durablement : quand il brade tout son stock, le prix revient à moins de 5 % du témoin en moins de 7 jours | ✅ OK | 4 jour(s) à plus de 5 % d'écart (au pire -12,6 %), +0 % en fin de période |
| Les habitants de Dijon ont toujours leur pain (satisfaction ≥ 95 %) | ✅ OK | minimum 100 % |
| Seul le capital de départ des joueurs crée de l'argent pour eux (pas de boucle d'argent infini) | ✅ OK | capital créé 5 600 000 € = capitaux reçus 5 600 000 € |
| Coût d'un pas faible (moyenne < 5 ms) | ✅ OK | 1.14 ms en moyenne, 18.0 ms au plus |

## Rentabilité par stratégie

Richesse = fortune personnelle + capitaux propres des entreprises (immobilisations nettes + stocks au coût + trésorerie). Départ : 100 000 € chacun (5,1 M€ pour l'accapareur).

| Robot | Stratégie | Richesse J0 | J7 | J14 | J21 | J30 | Évolution |
|---|---|---|---|---|---|---|---|
| **boulanger** | Boulangerie louée à Paris, règles « maintenir 40 sacs de farine » et « vendre le pain aligné, jamais sous 2,20 € » ; ajuste ses effectifs chaque soir selon l'invendu ; 2e boulangerie à Lyon si la trésorerie dépasse 90 000 € ; dividende le dimanche. | 100 000 € | 100 259 € | 100 830 € | 101 538 € | 102 460 € | **+2,5 %** |
| **transporteur** | Loue un fourgon, un porteur et un semi-remorque à Paris. Ne vit que de la bourse de fret : prend l'offre la plus rentable à l'heure (rémunération − 1,5 × coût estimé du trajet), sinon va là où il y a des offres. | 100 000 € | 104 299 € | 109 490 € | 115 380 € | 117 786 € | **+17,8 %** |
| **speculateur** | Réserve louée à Paris. Toutes les 6 h : achète céréales, farine, planches et meubles 4 % sous la moyenne des 72 dernières heures, revend au-dessus (aligné, jamais sous +3 % / +4 % du coût). | 100 000 € | 99 326 € | 99 813 € | 100 075 € | 99 953 € | **-0 %** |
| **passif** | Fonde une entreprise (50 000 €) et ne fait plus rien. | 100 000 € | 100 000 € | 100 000 € | 100 000 € | 100 000 € | **+0 %** |
| **maladroit** | Menuiserie à Dijon, 15 employés d'emblée, planches payées jusqu'à 1,5 × le cours, meubles mis en vente à 2,5 × le prix du marché (jamais vendus), semi-remorque loué pour rien. | 100 000 € | 87 645 € | 72 666 € | 62 753 € | 0 € | **-100 %** |
| **accapareur** | Fortune de 5 M€ (créée pour le test). Trois entreprises et trois entrepôts achetés à Dijon. Pendant 15 jours, achète toute la farine possible à 10 × le cours sans jamais revendre, puis brade tout. | 5 100 000 € | 5 099 770 € | 5 099 486 € | 5 096 725 € | 5 096 392 € | **-0,1 %** |

### Détail des entreprises en fin de période

| Entreprise | Statut | Trésorerie | Stocks (coût) | Immobilisations nettes | Capital apporté | Dividendes versés | Résultat cumulé |
|---|---|---|---|---|---|---|---|
| Robot Boulangeries | active | 37 599 € | 338 € | 59 523 € | 95 000 € | 0 € | 2 460 € |
| Robot Transports | active | 107 644 € | 142 € | 0 € | 90 000 € | 0 € | 17 786 € |
| Robot Négoce | active | 34 236 € | 30 852 € | 24 865 € | 90 000 € | 0 € | -47 € |
| Robot Dormant | active | 50 000 € | 0 € | 0 € | 50 000 € | 0 € | 0 € |
| Robot Monopole 1 | active | 1 314 498 € | 0 € | 182 609 € | 1 500 000 € | 0 € | -2 893 € |
| Robot Monopole 2 | active | 1 310 969 € | 0 € | 188 673 € | 1 500 000 € | 0 € | -358 € |
| Robot Monopole 3 | active | 1 302 885 € | 0 € | 196 757 € | 1 500 000 € | 0 € | -358 € |

Le transporteur a effectué **170 missions** de fret.

Actions refusées par le jeu (le robot a tenté quelque chose d'impossible) : aucune.

## Prix (dernier échange, relevé à minuit)

| Marché | J1 | J7 | J14 | J21 | J30 | Sans robots, J30 |
|---|---|---|---|---|---|---|
| Pain · Paris (€/kg) | 2,84 € | 2,87 € | 2,87 € | 3,19 € | 2,84 € | 2,84 € |
| Farine · Paris (€/sac) | 8,25 € | 8,48 € | 8,51 € | 8,87 € | 8,41 € | 8,41 € |
| Pain · Lyon (€/kg) | 2,84 € | 2,87 € | 2,87 € | 2,86 € | 2,84 € | 2,84 € |
| Farine · Dijon (€/sac) | 8,25 € | 8,59 € | 8,62 € | 8,34 € | 8,42 € | 8,42 € |
| Pain · Dijon (€/kg) | 2,84 € | 2,88 € | 2,87 € | 2,85 € | 2,84 € | 2,84 € |
| Meubles · Dijon (€/u) | 185,43 € | 192,85 € | 190,21 € | 189,12 € | 188,83 € | 188,82 € |
| Carburant · Paris (€/hL) | 168,77 € | 166,13 € | 169,62 € | 170,03 € | 173,28 € | 173,28 € |

Farine à Dijon, écart quotidien au monde témoin (l'accapareur achète du J1 au J15, puis brade tout) : J1 +0 % · J2 +2,9 % · J3 +2,8 % · J4 +1,9 % · J5 +1,2 % · J6 +0,8 % · J7 +1,3 % · J8 +1,2 % · J9 +0,8 % · J10 +0,6 % · J11 +0,5 % · J12 +0,5 % · J13 +0,5 % · J14 +1,3 % · J15 +1,1 % · J16 -4,9 % · J17 -9,7 % · J18 -11,8 % · J19 -12,6 % · J20 -11,6 % · J21 -2,6 % · J22 +3,4 % · J23 +3,3 % · J24 +1,9 % · J25 +1,1 % · J26 +0,4 % · J27 +0,2 % · J28 +0,1 % · J29 +0 % · J30 +0 %.

## Masse monétaire

| Jour | Masse | Sources − puits | Somme des comptes | Identité |
|---|---|---|---|---|
| J0 | 220 428 383 € | 220 428 383 € | 220 428 383 € | exacte |
| J1 | 227 470 167 € | 227 470 167 € | 227 470 167 € | exacte |
| J7 | 232 964 262 € | 232 964 262 € | 232 964 262 € | exacte |
| J14 | 232 811 241 € | 232 811 241 € | 232 811 241 € | exacte |
| J21 | 232 585 607 € | 232 585 607 € | 232 585 607 € | exacte |
| J30 | 231 769 521 € | 231 769 521 € | 231 769 521 € | exacte |

Flux créés par les entreprises des joueurs sur la période (cumul) :

- Équipements et travaux (puits) : 625 000 €
- Locations de véhicules (puits) : 19 379 €
- Énergie (puits) : 3 355 €
- Entretien des véhicules (puits) : 10 700 €
- Intérêts bancaires (puits) : 223 €
- Les salaires, loyers, terrains, manutention et fret payé par les habitants sont des **transferts** : ils changent l'argent de poche sans en créer ni en détruire.

## Coût du calcul

| Mesure | Valeur |
|---|---|
| Pas calculés | 8 640 |
| Temps moyen d'un pas (6 robots, 9 entreprises, 7 sites, 3 véhicules, 200 offres de fret en mémoire) | **1.14 ms** |
| Pas le plus long | 18.0 ms |
| Temps des robots (toutes leurs décisions, 720 « connexions » chacun) | 0.07 s au total |
| Sauvegarde de l'état (SQLite en mémoire, 120 sauvegardes) | 6.7 ms en moyenne |
| Taille de l'état sauvegardé | 498 Ko |
| Temps moyen d'un pas sans aucun joueur (monde témoin) | 0.95 ms |

En production, un pas a lieu toutes les 5 minutes : même à 20 joueurs, le serveur passe l'essentiel de son temps à dormir.
