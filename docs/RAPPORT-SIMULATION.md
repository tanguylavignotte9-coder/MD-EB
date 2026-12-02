# Rapport de simulation accélérée — 30 jours sans joueur

Généré par `npm run simuler` le 02/12/2026 21:40:21.

- Période simulée : 30 jours de jeu à partir du lundi 5 janvier 2026, 0 h (heure de Paris)
- Pas de simulation : 5 min → **8 640 pas** calculés en **4.1 s**
- 12 villes, 8 produits, 96 marchés, 100 acteurs (habitants et producteurs PNJ)

## Vérifications

| Vérification | Résultat | Détail |
|---|---|---|
| Aucun argent créé de nulle part (masse = sources − puits, chaque jour, au centime) | ✅ OK | 31 relevés exacts |
| Masse monétaire entre 80 % et 125 % de la masse initiale | ✅ OK | de 102.8 % à 107.0 % |
| Masse monétaire stable sur les 10 derniers jours (dérive < 5 %) | ✅ OK | dérive 0.61 % |
| Tous les marchés approvisionnés ont des échanges | ✅ OK | oui |
| Prix bornés (entre 0,5 et 2 fois le prix de départ, chaque jour) | ✅ OK | aucun dépassement |
| Pas d'emballement sur les 10 derniers jours (variation < 30 %) | ✅ OK | aucun |
| Habitants approvisionnés en fin de période (pain ≥ 95 %, carburant ≥ 80 %, meubles ≥ 60 %) | ✅ OK | oui |
| Aucun solde négatif ni valeur aberrante | ✅ OK | oui |

## Masse monétaire

| Jour (midi) | Masse monétaire | vs départ | Sources cumulées | Puits cumulés | Identité vérifiée |
|---|---|---|---|---|---|
| J0 | 221,40 M€ | +2,8 % | 229,05 M€ | 7,65 M€ | oui |
| J1 | 226,29 M€ | +5,1 % | 254,47 M€ | 28,18 M€ | oui |
| J2 | 228,40 M€ | +6,1 % | 279,89 M€ | 51,49 M€ | oui |
| J5 | 228,77 M€ | +6,3 % | 356,17 M€ | 127,40 M€ | oui |
| J10 | 229,46 M€ | +6,6 % | 483,29 M€ | 253,83 M€ | oui |
| J15 | 229,63 M€ | +6,7 % | 610,42 M€ | 380,79 M€ | oui |
| J20 | 229,88 M€ | +6,8 % | 737,54 M€ | 507,66 M€ | oui |
| J25 | 229,17 M€ | +6,5 % | 864,67 M€ | 635,49 M€ | oui |
| J30 | 228,48 M€ | +6,1 % | 978,02 M€ | 749,54 M€ | oui |

### Flux d'une journée type (J28, jour complet)

| Catégorie | Type | Montant du jour |
|---|---|---|
| Dotation initiale du monde | source | 0,00 € |
| Capital de départ des joueurs | source | 0,00 € |
| Revenus extérieurs des habitants | source | 25 424 801,28 € |
| Dépenses hors filières | puits | 13 770 519,80 € |
| Importations | puits | 4 876 655,32 € |
| Accise sur les carburants | puits | 7 332 473,20 € |
| Taxe sur les transactions | puits | 120 369,92 € |

## Évolution de quelques prix (dernier échange, relevé à midi)

| Marché | Départ | J1 | J2 | J5 | J10 | J15 | J20 | J25 | J30 (fin, minuit) | Min | Max |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Pain · Paris (€/kg) | 2,81 € | 2,93 € | 2,94 € | 3,02 € | 2,93 € | 2,92 € | 2,95 € | 2,94 € | 2,75 € | 2,75 € | 3,02 € |
| Pain · Marseille (€/kg) | 2,85 € | 2,97 € | 2,98 € | 3,06 € | 2,97 € | 2,96 € | 2,99 € | 2,97 € | 2,80 € | 2,80 € | 3,06 € |
| Farine · Lyon (€/sac) | 8,09 € | 8,14 € | 8,21 € | 8,42 € | 8,08 € | 7,88 € | 8,07 € | 7,97 € | 8,46 € | 7,83 € | 8,46 € |
| Céréales · Lille (€/q) | 16,86 € | 16,51 € | 16,50 € | 16,68 € | 16,57 € | 16,37 € | 16,65 € | 16,61 € | 17,39 € | 16,31 € | 17,39 € |
| Céréales · Marseille (€/q) | 19,86 € | 19,69 € | 20,00 € | 20,15 € | 19,34 € | 18,83 € | 19,32 € | 19,10 € | 20,82 € | 18,82 € | 20,82 € |
| Carburant · Paris (€/hL) | 165,64 € | 168,78 € | 170,10 € | 168,47 € | 173,44 € | 170,34 € | 170,41 € | 176,61 € | 169,66 € | 165,73 € | 176,61 € |
| Carburant · Clermont-Ferrand (€/hL) | 165,35 € | 169,23 € | 170,35 € | 168,59 € | 173,61 € | 170,38 € | 170,52 € | 176,14 € | 169,25 € | 165,80 € | 176,14 € |
| Pétrole brut · Le Havre (€/bl) | 61,05 € | 61,96 € | 62,80 € | 62,48 € | 65,81 € | 62,66 € | 64,64 € | 66,95 € | 68,63 € | 60,16 € | 68,63 € |
| Bois d'œuvre · Bordeaux (€/m³) | 53,18 € | 50,95 € | 51,19 € | 51,55 € | 51,33 € | 52,00 € | 52,61 € | 51,23 € | 56,34 € | 48,32 € | 56,34 € |
| Bois d'œuvre · Paris (€/m³) | 72,49 € | 69,22 € | 70,08 € | 70,76 € | 70,18 € | 70,33 € | 71,13 € | 68,65 € | 74,74 € | 66,14 € | 74,74 € |
| Planches · Strasbourg (€/m³) | 205,15 € | 196,50 € | 197,57 € | 203,03 € | 197,79 € | 200,66 € | 197,42 € | 198,35 € | 220,55 € | 190,80 € | 220,55 € |
| Meubles · Bordeaux (€/u) | 181,06 € | 187,60 € | 187,79 € | 200,74 € | 187,54 € | 189,74 € | 173,18 € | 189,75 € | 202,10 € | 173,02 € | 202,10 € |
| Meubles · Paris (€/u) | 186,67 € | 194,07 € | 194,45 € | 204,82 € | 195,66 € | 196,72 € | 179,24 € | 196,76 € | 196,28 € | 179,05 € | 205,16 € |

## Prix du pain dans toutes les villes à la fin (minuit : prix de nuit, un peu plus bas)

| Ville | Prix de départ | Prix final | Écart |
|---|---|---|---|
| Paris | 2,81 € | 2,75 € | -2,1 % |
| Lille | 2,81 € | 2,76 € | -1,8 % |
| Le Havre | 2,81 € | 2,75 € | -2,1 % |
| Strasbourg | 2,81 € | 2,76 € | -1,8 % |
| Rennes | 2,81 € | 2,76 € | -1,8 % |
| Nantes | 2,81 € | 2,75 € | -2,1 % |
| Bordeaux | 2,83 € | 2,78 € | -1,8 % |
| Toulouse | 2,81 € | 2,76 € | -1,8 % |
| Marseille | 2,85 € | 2,80 € | -1,8 % |
| Lyon | 2,81 € | 2,76 € | -1,8 % |
| Clermont-Ferrand | 2,81 € | 2,76 € | -1,8 % |
| Dijon | 2,81 € | 2,76 € | -1,8 % |

## Cours mondiaux (indice, 1 = normal)

| Indice | J0 | J1 | J2 | J5 | J10 | J15 | J20 | J25 | J30 |
|---|---|---|---|---|---|---|---|---|---|
| petrole | 1.009 | 1.024 | 1.038 | 1.039 | 1.087 | 1.030 | 1.083 | 1.094 | 1.095 |
| cereales | 0.999 | 1.019 | 1.040 | 1.039 | 0.994 | 0.969 | 0.982 | 0.976 | 1.039 |
| bois | 0.998 | 1.002 | 1.007 | 1.012 | 1.010 | 0.995 | 1.000 | 0.980 | 0.968 |

## Satisfaction des habitants en fin de période

| Ville | carburant | pain | meubles |
|---|---|---|---|
| Paris | 91 % | 100 % | 85 % |
| Lille | 96 % | 100 % | 99 % |
| Le Havre | 97 % | 100 % | 100 % |
| Strasbourg | 95 % | 100 % | 94 % |
| Rennes | 95 % | 100 % | 99 % |
| Nantes | 94 % | 100 % | 91 % |
| Bordeaux | 96 % | 100 % | 97 % |
| Toulouse | 93 % | 100 % | 89 % |
| Marseille | 92 % | 100 % | 85 % |
| Lyon | 93 % | 100 % | 89 % |
| Clermont-Ferrand | 97 % | 100 % | 100 % |
| Dijon | 97 % | 100 % | 100 % |

## Lecture

- **Pas d'argent créé de nulle part** : chaque jour, la masse monétaire est exactement égale aux sources moins les puits.
- La masse monétaire monte un peu les premiers jours (les habitants reconstituent leur épargne de référence), puis se stabilise : les revenus extérieurs (source) sont compensés par les dépenses hors filières, les importations, l'accise et la taxe sur les transactions (puits).
- Les prix oscillent chaque jour (stocks qui gonflent la nuit, fondent aux heures de pointe) et suivent lentement les cours mondiaux, sans dériver.
- Les satisfactions inférieures à 100 % sur le carburant et les meubles sont voulues : la dernière tranche de demande (« si c'est bon marché ») n'est servie que si le prix descend assez bas.
