# Rapport de simulation accélérée — 30 jours sans joueur

Généré par `npm run simuler` le 03/12/2026 08:14:30.

- Période simulée : 30 jours de jeu à partir du lundi 5 janvier 2026, 0 h (heure de Paris)
- Pas de simulation : 5 min → **8 640 pas** calculés en **5.0 s**
- 12 villes, 8 produits, 96 marchés, 100 acteurs (habitants et producteurs PNJ)

## Vérifications

| Vérification | Résultat | Détail |
|---|---|---|
| Aucun argent créé de nulle part (masse = sources − puits, chaque jour, au centime) | ✅ OK | 31 relevés exacts |
| Masse monétaire entre 80 % et 125 % de la masse initiale | ✅ OK | de 102.9 % à 106.9 % |
| Masse monétaire stable sur les 10 derniers jours (dérive < 5 %) | ✅ OK | dérive 0.63 % |
| Tous les marchés approvisionnés ont des échanges | ✅ OK | oui |
| Prix bornés (entre 0,5 et 2 fois le prix de départ, chaque jour) | ✅ OK | aucun dépassement |
| Pas d'emballement sur les 10 derniers jours (variation < 30 %) | ✅ OK | aucun |
| Habitants approvisionnés en fin de période (pain ≥ 95 %, carburant ≥ 80 %, meubles ≥ 60 %) | ✅ OK | oui |
| Aucun solde négatif ni valeur aberrante | ✅ OK | oui |

## Masse monétaire

| Jour (midi) | Masse monétaire | vs départ | Sources cumulées | Puits cumulés | Identité vérifiée |
|---|---|---|---|---|---|
| J0 | 221,41 M€ | +2,9 % | 229,05 M€ | 7,63 M€ | oui |
| J1 | 226,20 M€ | +5,1 % | 254,47 M€ | 28,27 M€ | oui |
| J2 | 228,25 M€ | +6 % | 279,89 M€ | 51,64 M€ | oui |
| J5 | 228,51 M€ | +6,1 % | 356,17 M€ | 127,66 M€ | oui |
| J10 | 229,21 M€ | +6,5 % | 483,29 M€ | 254,08 M€ | oui |
| J15 | 229,36 M€ | +6,5 % | 610,42 M€ | 381,06 M€ | oui |
| J20 | 229,63 M€ | +6,7 % | 737,54 M€ | 507,91 M€ | oui |
| J25 | 228,93 M€ | +6,3 % | 864,67 M€ | 635,74 M€ | oui |
| J30 | 228,20 M€ | +6 % | 978,02 M€ | 749,82 M€ | oui |

### Flux d'une journée type (J28, jour complet)

| Catégorie | Type | Montant du jour |
|---|---|---|
| Dotation initiale du monde | source | 0,00 € |
| Capital de départ des joueurs | source | 0,00 € |
| Revenus extérieurs des habitants | source | 25 424 801,28 € |
| Dépenses hors filières | puits | 13 792 085,46 € |
| Importations | puits | 4 872 203,50 € |
| Accise sur les carburants | puits | 7 326 472,22 € |
| Taxe sur les transactions | puits | 117 944,52 € |
| Équipements et travaux | puits | 0,00 € |
| Locations de véhicules | puits | 0,00 € |
| Énergie | puits | 0,00 € |
| Entretien des véhicules | puits | 0,00 € |
| Intérêts bancaires | puits | 0,00 € |

## Évolution de quelques prix (dernier échange, relevé à midi)

| Marché | Départ | J1 | J2 | J5 | J10 | J15 | J20 | J25 | J30 (fin, minuit) | Min | Max |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Pain · Paris (€/kg) | 2,81 € | 2,80 € | 2,80 € | 2,82 € | 2,79 € | 2,79 € | 2,83 € | 2,80 € | 2,82 € | 2,79 € | 2,83 € |
| Pain · Marseille (€/kg) | 2,85 € | 2,84 € | 2,84 € | 2,86 € | 2,83 € | 2,82 € | 2,86 € | 2,83 € | 2,87 € | 2,82 € | 2,87 € |
| Farine · Lyon (€/sac) | 8,09 € | 8,09 € | 8,18 € | 8,27 € | 8,03 € | 7,92 € | 8,05 € | 7,93 € | 8,25 € | 7,82 € | 8,34 € |
| Céréales · Lille (€/q) | 16,86 € | 16,83 € | 16,86 € | 16,93 € | 16,91 € | 16,77 € | 17,09 € | 16,93 € | 16,92 € | 16,77 € | 17,10 € |
| Céréales · Marseille (€/q) | 19,86 € | 20,05 € | 20,38 € | 20,38 € | 19,68 € | 19,25 € | 19,77 € | 19,46 € | 20,29 € | 19,14 € | 20,47 € |
| Carburant · Paris (€/hL) | 165,64 € | 165,99 € | 166,80 € | 167,64 € | 170,36 € | 167,26 € | 168,93 € | 171,34 € | 173,09 € | 164,23 € | 173,09 € |
| Carburant · Clermont-Ferrand (€/hL) | 165,35 € | 166,13 € | 166,76 € | 167,36 € | 170,07 € | 166,99 € | 168,63 € | 171,02 € | 172,89 € | 163,90 € | 172,89 € |
| Pétrole brut · Le Havre (€/bl) | 61,05 € | 62,25 € | 63,00 € | 63,47 € | 66,06 € | 62,81 € | 65,43 € | 66,57 € | 67,25 € | 60,85 € | 67,63 € |
| Bois d'œuvre · Bordeaux (€/m³) | 53,18 € | 52,97 € | 53,53 € | 53,77 € | 53,97 € | 52,79 € | 54,29 € | 53,73 € | 53,54 € | 51,32 € | 54,35 € |
| Bois d'œuvre · Paris (€/m³) | 72,49 € | 72,24 € | 73,19 € | 73,61 € | 73,68 € | 71,55 € | 73,73 € | 71,86 € | 70,84 € | 68,95 € | 74,39 € |
| Planches · Strasbourg (€/m³) | 205,15 € | 202,18 € | 204,77 € | 206,58 € | 206,77 € | 200,92 € | 209,51 € | 205,94 € | 206,41 € | 197,57 € | 209,57 € |
| Meubles · Bordeaux (€/u) | 181,06 € | 178,66 € | 181,18 € | 185,01 € | 182,71 € | 180,51 € | 191,07 € | 182,45 € | 187,21 € | 178,66 € | 191,18 € |
| Meubles · Paris (€/u) | 186,67 € | 184,08 € | 186,71 € | 190,91 € | 188,65 € | 185,96 € | 196,93 € | 187,79 € | 192,82 € | 184,08 € | 197,04 € |

## Prix du pain dans toutes les villes à la fin (minuit : prix de nuit, un peu plus bas)

| Ville | Prix de départ | Prix final | Écart |
|---|---|---|---|
| Paris | 2,81 € | 2,82 € | +0,4 % |
| Lille | 2,81 € | 2,82 € | +0,4 % |
| Le Havre | 2,81 € | 2,82 € | +0,4 % |
| Strasbourg | 2,81 € | 2,82 € | +0,4 % |
| Rennes | 2,81 € | 2,82 € | +0,4 % |
| Nantes | 2,81 € | 2,82 € | +0,4 % |
| Bordeaux | 2,83 € | 2,84 € | +0,4 % |
| Toulouse | 2,81 € | 2,82 € | +0,4 % |
| Marseille | 2,85 € | 2,87 € | +0,7 % |
| Lyon | 2,81 € | 2,83 € | +0,7 % |
| Clermont-Ferrand | 2,81 € | 2,82 € | +0,4 % |
| Dijon | 2,81 € | 2,82 € | +0,4 % |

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
| Le Havre | 97 % | 100 % | 100 % |
| Strasbourg | 95 % | 100 % | 100 % |
| Rennes | 95 % | 100 % | 100 % |
| Nantes | 94 % | 100 % | 100 % |
| Bordeaux | 96 % | 100 % | 100 % |
| Toulouse | 93 % | 100 % | 100 % |
| Marseille | 92 % | 100 % | 100 % |
| Lyon | 93 % | 100 % | 100 % |
| Clermont-Ferrand | 97 % | 100 % | 100 % |
| Dijon | 97 % | 100 % | 100 % |

## Lecture

- **Pas d'argent créé de nulle part** : chaque jour, la masse monétaire est exactement égale aux sources moins les puits.
- La masse monétaire monte un peu les premiers jours (les habitants reconstituent leur épargne de référence), puis se stabilise : les revenus extérieurs (source) sont compensés par les dépenses hors filières, les importations, l'accise et la taxe sur les transactions (puits).
- Les prix oscillent chaque jour (stocks qui gonflent la nuit, fondent aux heures de pointe) et suivent lentement les cours mondiaux, sans dériver.
- Les satisfactions inférieures à 100 % sur le carburant et les meubles sont voulues : la dernière tranche de demande (« si c'est bon marché ») n'est servie que si le prix descend assez bas.
