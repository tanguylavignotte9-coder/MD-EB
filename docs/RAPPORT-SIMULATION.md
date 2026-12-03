# Rapport de simulation accélérée — 30 jours sans joueur

Généré par `npm run simuler` le 03/12/2026 13:54:03.

- Période simulée : 30 jours de jeu à partir du lundi 5 janvier 2026, 0 h (heure de Paris)
- Pas de simulation : 5 min → **8 640 pas** calculés en **7.7 s**
- 12 villes, 8 produits, 96 marchés, 102 acteurs (habitants et producteurs PNJ)

## Vérifications

| Vérification | Résultat | Détail |
|---|---|---|
| Aucun argent créé de nulle part (masse = sources − puits, chaque jour, au centime) | ✅ OK | 31 relevés exacts |
| Masse monétaire entre 80 % et 125 % de la masse initiale | ✅ OK | de 102.7 % à 106.4 % |
| Masse monétaire stable sur les 10 derniers jours (dérive < 5 %) | ✅ OK | dérive 0.64 % |
| Tous les marchés approvisionnés ont des échanges | ✅ OK | oui |
| Prix bornés (entre 0,5 et 2 fois le prix de départ, chaque jour) | ✅ OK | aucun dépassement |
| Pas d'emballement sur les 10 derniers jours (variation < 30 %) | ✅ OK | aucun |
| Habitants approvisionnés en fin de période (pain ≥ 95 %, carburant ≥ 80 %, meubles ≥ 60 %) | ✅ OK | oui |
| Aucun solde négatif ni valeur aberrante | ✅ OK | oui |

## Masse monétaire

| Jour (midi) | Masse monétaire | vs départ | Sources cumulées | Puits cumulés | Identité vérifiée |
|---|---|---|---|---|---|
| J0 | 221,18 M€ | +2,7 % | 229,05 M€ | 7,86 M€ | oui |
| J1 | 225,31 M€ | +4,7 % | 254,47 M€ | 29,16 M€ | oui |
| J2 | 227,14 M€ | +5,5 % | 279,89 M€ | 52,76 M€ | oui |
| J5 | 227,21 M€ | +5,5 % | 356,17 M€ | 128,96 M€ | oui |
| J10 | 227,91 M€ | +5,9 % | 483,29 M€ | 255,38 M€ | oui |
| J15 | 228,08 M€ | +6 % | 610,42 M€ | 382,33 M€ | oui |
| J20 | 228,40 M€ | +6,1 % | 737,54 M€ | 509,14 M€ | oui |
| J25 | 227,73 M€ | +5,8 % | 864,67 M€ | 636,93 M€ | oui |
| J30 | 226,94 M€ | +5,4 % | 978,02 M€ | 751,08 M€ | oui |

### Flux d'une journée type (J28, jour complet)

| Catégorie | Type | Montant du jour |
|---|---|---|
| Dotation initiale du monde | source | 0,00 € |
| Capital de départ des joueurs | source | 0,00 € |
| Revenus extérieurs des habitants | source | 25 424 801,28 € |
| Dépenses hors filières | puits | 12 557 441,23 € |
| Importations | puits | 5 379 110,94 € |
| Accise sur les carburants | puits | 8 099 759,06 € |
| Taxe sur les transactions | puits | 128 203,26 € |
| Équipements et travaux | puits | 0,00 € |
| Locations de véhicules | puits | 0,00 € |
| Énergie | puits | 54,00 € |
| Entretien des véhicules | puits | 0,00 € |
| Intérêts bancaires | puits | 0,00 € |
| Véhicules rachetés d'occasion | source | 0,00 € |
| Dettes effacées par la banque | source | 0,00 € |

## Évolution de quelques prix (dernier échange, relevé à midi)

| Marché | Départ | J1 | J2 | J5 | J10 | J15 | J20 | J25 | J30 (fin, minuit) | Min | Max |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Pain · Paris (€/kg) | 2,81 € | 2,81 € | 2,81 € | 2,83 € | 2,81 € | 2,80 € | 3,03 € | 2,80 € | 2,84 € | 2,80 € | 3,09 € |
| Pain · Marseille (€/kg) | 2,85 € | 2,84 € | 2,85 € | 2,87 € | 2,84 € | 2,83 € | 2,87 € | 2,84 € | 2,88 € | 2,83 € | 2,88 € |
| Farine · Lyon (€/sac) | 8,09 € | 8,29 € | 8,39 € | 8,48 € | 8,25 € | 8,15 € | 8,30 € | 8,18 € | 8,53 € | 8,05 € | 8,56 € |
| Céréales · Lille (€/q) | 16,86 € | 17,80 € | 17,84 € | 17,93 € | 17,96 € | 17,88 € | 18,25 € | 18,11 € | 18,14 € | 17,80 € | 18,32 € |
| Céréales · Marseille (€/q) | 19,86 € | 20,60 € | 20,95 € | 20,96 € | 20,28 € | 19,87 € | 20,43 € | 20,13 € | 21,02 € | 19,76 € | 21,20 € |
| Carburant · Paris (€/hL) | 165,64 € | 166,80 € | 167,32 € | 168,06 € | 170,33 € | 167,26 € | 169,56 € | 171,21 € | 173,28 € | 164,22 € | 173,28 € |
| Carburant · Clermont-Ferrand (€/hL) | 165,35 € | 166,98 € | 167,31 € | 167,95 € | 170,06 € | 167,06 € | 168,68 € | 171,00 € | 173,08 € | 164,03 € | 173,08 € |
| Pétrole brut · Le Havre (€/bl) | 61,05 € | 62,57 € | 63,21 € | 63,53 € | 66,04 € | 62,80 € | 65,36 € | 66,57 € | 67,28 € | 60,82 € | 67,62 € |
| Bois d'œuvre · Bordeaux (€/m³) | 53,18 € | 58,47 € | 59,10 € | 59,03 € | 59,51 € | 57,91 € | 59,20 € | 58,55 € | 58,13 € | 56,04 € | 59,51 € |
| Bois d'œuvre · Paris (€/m³) | 72,49 € | 72,79 € | 73,76 € | 73,70 € | 73,92 € | 71,58 € | 73,44 € | 71,82 € | 70,81 € | 68,86 € | 74,23 € |
| Planches · Strasbourg (€/m³) | 205,15 € | 214,55 € | 218,49 € | 218,79 € | 219,71 € | 211,74 € | 219,64 € | 216,59 € | 216,20 € | 206,91 € | 220,55 € |
| Meubles · Bordeaux (€/u) | 181,06 € | 182,43 € | 186,84 € | 192,01 € | 188,42 € | 183,51 € | 193,83 € | 184,14 € | 188,37 € | 180,17 € | 195,19 € |
| Meubles · Paris (€/u) | 186,67 € | 186,88 € | 191,09 € | 196,46 € | 192,94 € | 187,51 € | 198,08 € | 188,44 € | 192,76 € | 184,16 € | 199,36 € |

## Prix du pain dans toutes les villes à la fin (minuit : prix de nuit, un peu plus bas)

| Ville | Prix de départ | Prix final | Écart |
|---|---|---|---|
| Paris | 2,81 € | 2,84 € | +1,1 % |
| Lille | 2,81 € | 2,84 € | +1,1 % |
| Le Havre | 2,81 € | 2,84 € | +1,1 % |
| Strasbourg | 2,81 € | 2,84 € | +1,1 % |
| Rennes | 2,81 € | 2,84 € | +1,1 % |
| Nantes | 2,81 € | 2,83 € | +0,7 % |
| Bordeaux | 2,83 € | 2,85 € | +0,7 % |
| Toulouse | 2,81 € | 2,84 € | +1,1 % |
| Marseille | 2,85 € | 2,88 € | +1,1 % |
| Lyon | 2,81 € | 2,84 € | +1,1 % |
| Clermont-Ferrand | 2,81 € | 2,84 € | +1,1 % |
| Dijon | 2,81 € | 2,84 € | +1,1 % |

## Cours mondiaux (indice, 1 = normal)

| Indice | J0 | J1 | J2 | J5 | J10 | J15 | J20 | J25 | J30 |
|---|---|---|---|---|---|---|---|---|---|
| petrole | 1.009 | 1.024 | 1.038 | 1.039 | 1.087 | 1.030 | 1.083 | 1.094 | 1.095 |
| cereales | 0.999 | 1.019 | 1.040 | 1.039 | 0.994 | 0.969 | 0.982 | 0.976 | 1.039 |
| bois | 0.998 | 1.002 | 1.007 | 1.012 | 1.010 | 0.995 | 1.000 | 0.980 | 0.968 |

## Satisfaction des habitants en fin de période

| Ville | carburant | pain | meubles |
|---|---|---|---|
| Paris | 91 % | 100 % | 100 % |
| Lille | 96 % | 100 % | 100 % |
| Le Havre | 96 % | 100 % | 100 % |
| Strasbourg | 94 % | 100 % | 100 % |
| Rennes | 96 % | 100 % | 100 % |
| Nantes | 94 % | 100 % | 100 % |
| Bordeaux | 95 % | 100 % | 100 % |
| Toulouse | 93 % | 100 % | 100 % |
| Marseille | 91 % | 100 % | 100 % |
| Lyon | 93 % | 100 % | 100 % |
| Clermont-Ferrand | 97 % | 100 % | 100 % |
| Dijon | 96 % | 100 % | 100 % |

## Lecture

- **Pas d'argent créé de nulle part** : chaque jour, la masse monétaire est exactement égale aux sources moins les puits.
- La masse monétaire monte un peu les premiers jours (les habitants reconstituent leur épargne de référence), puis se stabilise : les revenus extérieurs (source) sont compensés par les dépenses hors filières, les importations, l'accise et la taxe sur les transactions (puits).
- Les prix oscillent chaque jour (stocks qui gonflent la nuit, fondent aux heures de pointe) et suivent lentement les cours mondiaux, sans dériver.
- Les satisfactions inférieures à 100 % sur le carburant et les meubles sont voulues : la dernière tranche de demande (« si c'est bon marché ») n'est servie que si le prix descend assez bas.
