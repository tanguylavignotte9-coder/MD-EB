> Rapport de démonstration du banc (préréglage `demo` : 5 jours, 2 graines, pénurie de carburant cochée et isolée au jour 2 à Marseille), produit le 2026-12-05 dans l'environnement de développement (4 cœurs, 3 utilisés). Il montre la forme du rapport : **aucune conclusion d'équilibrage n'est à en tirer** (trop court). Copie de `equilibrage/rapports/2026-12-05-13h57-demonstration/RAPPORT.md`.

# Banc d'équilibrage — demonstration

Généré le 05/12/2026 13:57:11 en 18 s. Les sections suivent : synthèse, comparaison, puis détail. Données complètes : `donnees.json` et `annexes/`.

## Synthèse

### Empreinte du passage

| | |
|---|---|
| Commit git | `3736d5887022` (main) |
| Code (server/) | `2d15bb601bf80744` |
| Règles (regles/) | `6bb5f4dd4dd2bf85` |
| Configuration | `062417bc15f1f541` |
| Empreinte globale | `627cf34bc4d03a74` |
| Préréglage | demo |
| Durée, départ | 5 jours à partir du 2026-02-02 |
| Graines | 1, 2 |
| Scénarios | Monde principal (`principal`) ; Isolé : Pénurie de carburant (`isole-penurie-carburant`) |
| Événements | coches : penurie-carburant ; fréquence ×1 ; isolés au jour 2 : penurie-carburant |
| Saisons, mécanismes | saisons oui ; concurrents PNJ oui ; négociants de secours oui ; congestion oui |
| Robots | standard |
| **Réglages d'essai** | aucun (regles/ tel quel) |
| Calcul | 4 simulations sur 3 cœur(s) ; 0,54 jour simulé/s par cœur |

### Objectifs

Évalués sur toutes les graines : la colonne « Valeur » donne la statistique qui décide (champ `decision` de `regles/objectifs-equilibrage.json`). « Hors événement » et « pendant / après un événement » sont séparés.

**Monde principal** — 6 atteint(s), 0 non atteint(s), 8 non évalué(s).

| Objectif | Période | Statut | Valeur | Cible | Graines en échec |
|---|---|---|---|---|---|
| Argent et matière exactement conservés | toute la période | ✅ atteint | exact | aucun écart, chaque jour, au centime | 0/2 |
| Rendement annuel médian d'un joueur compétent, par métier | toute la période | ⚪ non évalué | durée trop courte (moins de 30 jours) pour un rendement annuel |  | — |
| Écart entre métiers | toute la période | ⚪ non évalué | durée trop courte (moins de 30 jours) pour un rendement annuel |  | — |
| Effet ville : aucun robot hors norme | toute la période | ⚪ non évalué | durée trop courte (moins de 30 jours) pour un rendement annuel |  | — |
| Une entrée débutant par filière | toute la période | ✅ atteint | 12 filières | dans chaque filière, un site débutant < 100 000 € avec 10 % à 45 % de marge | — |
| Masse monétaire stable | toute la période | ⚪ non évalué | durée trop courte (moins de 30 jours) |  | — |
| Essentiels servis hors événement | hors événement | ✅ atteint | pire moyenne 90,3 %, pire jour 89,0 % | moyenne ≥ 90 % par ville, chaque jour ≥ 80 % | 0/2 |
| Essentiels : retour à la normale après un événement | après un événement | ⚪ non évalué | aucun essentiel n'est passé sous le seuil pendant un événement (ou la fin de l'événement est trop proche de la fin de la simulation) |  | — |
| Prix bornés hors événement | hors événement | ✅ atteint | 0,00 % des marché-jours hors bornes (0 marchés, médiane) | entre ×0,5 et ×2 de la référence | 0/2 |
| Prix bornés pendant un événement | pendant événement | ⚪ non évalué | aucun marché touché par un événement | entre ×0,3 et ×3 de la référence | 0/2 |
| Prix : retour à la normale après un événement | après un événement | ⚪ non évalué | aucun marché ne s'est écarté de plus de la tolérance pendant un événement |  | — |
| Congestion électrique hors événement | hors événement | ✅ atteint | 5 jour(s) d'affilée au pire | ≤ 30 jours saturés d'affilée | 0/2 |
| Vie des entreprises PNJ | toute la période | ⚪ non évalué | durée trop courte (moins de 60 jours) |  | — |
| Performance du moteur | toute la période | ✅ atteint | 6,70 ms/pas, 2,27 Mo (base non mesurée) | < 10 ms par pas, état < 3,0 Mo | — |

**Isolé : Pénurie de carburant** — 7 atteint(s), 0 non atteint(s), 7 non évalué(s).

| Objectif | Période | Statut | Valeur | Cible | Graines en échec |
|---|---|---|---|---|---|
| Argent et matière exactement conservés | toute la période | ✅ atteint | exact | aucun écart, chaque jour, au centime | 0/2 |
| Rendement annuel médian d'un joueur compétent, par métier | toute la période | ⚪ non évalué | durée trop courte (moins de 30 jours) pour un rendement annuel |  | — |
| Écart entre métiers | toute la période | ⚪ non évalué | durée trop courte (moins de 30 jours) pour un rendement annuel |  | — |
| Effet ville : aucun robot hors norme | toute la période | ⚪ non évalué | durée trop courte (moins de 30 jours) pour un rendement annuel |  | — |
| Une entrée débutant par filière | toute la période | ✅ atteint | 12 filières | dans chaque filière, un site débutant < 100 000 € avec 10 % à 45 % de marge | — |
| Masse monétaire stable | toute la période | ⚪ non évalué | durée trop courte (moins de 30 jours) |  | — |
| Essentiels servis hors événement | hors événement | ✅ atteint | pire moyenne 90,7 %, pire jour 89,2 % | moyenne ≥ 90 % par ville, chaque jour ≥ 80 % | 0/2 |
| Essentiels : retour à la normale après un événement | après un événement | ⚪ non évalué | aucun essentiel n'est passé sous le seuil pendant un événement (ou la fin de l'événement est trop proche de la fin de la simulation) |  | — |
| Prix bornés hors événement | hors événement | ✅ atteint | 0,00 % des marché-jours hors bornes (0 marchés, médiane) | entre ×0,5 et ×2 de la référence | 0/2 |
| Prix bornés pendant un événement | pendant événement | ✅ atteint | 0,00 % des marché-jours hors bornes (0 marchés, médiane) | entre ×0,3 et ×3 de la référence | 0/2 |
| Prix : retour à la normale après un événement | après un événement | ⚪ non évalué | aucun marché ne s'est écarté de plus de la tolérance pendant un événement |  | — |
| Congestion électrique hors événement | hors événement | ✅ atteint | 5 jour(s) d'affilée au pire | ≤ 30 jours saturés d'affilée | 0/2 |
| Vie des entreprises PNJ | toute la période | ⚪ non évalué | durée trop courte (moins de 60 jours) |  | — |
| Performance du moteur | toute la période | ✅ atteint | 6,83 ms/pas, 2,31 Mo (base non mesurée) | < 10 ms par pas, état < 3,0 Mo | — |

### Les 5 problèmes les plus importants

Classés par gravité = poids de l'objectif × ampleur du dépassement × part des graines touchées (les scénarios de comparaison et les événements isolés comptent moins que le monde principal). Chaque problème porte son diagnostic (la chaîne capturée au moment où il est apparu) et les problèmes qui semblent liés (même lieu, même produit, mêmes jours). Liste complète : `donnees.json` (champ `problemes`).

Aucun problème : tous les objectifs évalués sont atteints.

## Comparaison avec un passage précédent

Aucun passage précédent à comparer (c'est le premier, ou aucun n'a été choisi).

## Détail (monde principal sauf mention contraire)

### Métiers : grille métier × ville

Rendement **annualisé** médian par case (sur 2 graine(s), 5 jours ; un robot non installé est exclu). Entre parenthèses : le nombre de robots. **Attention : moins de 90 jours, les frais de démarrage pèsent lourd.**

| Métier | Bordeaux | Clermont-Ferrand | Lille | Limoges | Lyon | Marseille | Montpellier | Nantes | Nice | Paris | Reims | Rennes | Strasbourg | Toulouse | Médiane |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| maladroit |  | -476 % (2) |  |  |  |  |  |  |  |  |  |  |  |  | **-476 %** |
| passif |  |  |  |  |  |  |  |  | +0 % (2) |  |  |  |  |  | **+0 %** |
| producteur · acier-electromenager |  |  | +20 % (2) |  |  |  |  |  |  |  |  |  |  |  | **+20 %** |
| producteur · betterave-sucre |  |  |  |  |  |  |  |  |  |  | +44 % (2) |  |  |  | **+44 %** |
| producteur · bois-meubles |  |  |  |  |  |  |  | +54 % (2) |  |  |  |  |  |  | **+54 %** |
| producteur · cereales-pain |  |  |  |  |  |  |  |  |  | +3 % (2) |  |  |  |  | **+3 %** |
| producteur · ciment-beton |  |  |  |  | +17 % (2) |  |  |  |  |  |  |  |  |  | **+17 %** |
| producteur · electricite |  |  |  |  |  |  | -11 % (2) |  |  |  |  |  |  |  | **-11 %** |
| producteur · elevage-viande |  |  |  | +61 % (2) |  |  |  |  |  |  |  |  |  |  | **+61 %** |
| producteur · lait-fromage |  |  |  |  |  |  |  |  |  |  |  | +44 % (2) |  |  | **+44 %** |
| producteur · papier-emballages |  |  |  |  |  |  |  |  |  |  |  |  | +73 % (2) |  | **+73 %** |
| producteur · petrole |  |  |  |  |  | +201 % (2) |  |  |  |  |  |  |  |  | **+201 %** |
| producteur · sable-verre |  |  |  |  |  |  |  |  |  |  |  |  |  | +86 % (2) | **+86 %** |
| producteur · vigne-vin | +16 % (2) |  |  |  |  |  |  |  |  |  |  |  |  |  | **+16 %** |
| speculateur |  |  | -64 % (2) |  |  |  |  | -14 % (2) |  |  |  |  |  |  | **-28 %** |
| transporteur |  |  |  |  | +184 % (2) | +373 % (2) |  |  |  | +80 % (2) |  | -2 % (2) |  |  | **+156 %** |

| Métier | Robots | Médiane | 10e centile | 90e centile | Pire | Meilleur |
|---|---|---|---|---|---|---|
| producteur | 24 | **+33,0 %** | +2,8 % | +95,1 % | -11,5 % | +208,1 % |
| transporteur | 8 | **+155,7 %** | -39,8 % | +331,8 % | -72,6 % | +477,3 % |
| speculateur | 4 | **-27,8 %** | -73,9 % | -13,7 % | -88,3 % | -13,0 % |
| passif | 2 | **+0,0 %** | +0,0 % | +0,0 % | +0,0 % | +0,0 % |
| maladroit | 2 | **-475,8 %** | -501,2 % | -450,4 % | -507,5 % | -444,1 % |

### Filières : entrée débutant (estimation aux prix de fin de période)

| Filière | Entrée accessible la moins chère (médiane des graines) | Marge | Capital | Meilleure marge (médiane) | Graines avec entrée |
|---|---|---|---|---|---|
| Céréales et pain | boulangerie à Dijon | 14,0 % | 62 959 € | 39,3 % | 2/2 |
| Bois et meubles | menuiserie à Clermont-Ferrand | 22,4 % | 90 665 € | 23,1 % | 2/2 |
| Pétrole, carburant et plastique | plasturgie à Le Havre | 28,2 % | 90 908 € | 28,2 % | 2/2 |
| Lait et fromage | fromagerie à Grenoble | 20,1 % | 73 120 € | 20,4 % | 2/2 |
| Betterave et sucre | ferme-betteraves à Lille | 20,3 % | 74 114 € | 23,4 % | 2/2 |
| Vigne et vin | chai à Dijon | 15,0 % | 69 058 € | 18,0 % | 2/2 |
| Élevage et viande | abattoir à Toulouse | 13,4 % | 96 012 € | 13,9 % | 2/2 |
| Acier et électroménager | atelier-electromenager à Le Havre | 24,7 % | 88 987 € | 24,7 % | 2/2 |
| Calcaire, ciment et béton | centrale-beton à Lille | 12,1 % | 61 945 € | 25,7 % | 2/2 |
| Sable et verre | sabliere à Lille | 37,2 % | 61 954 € | 37,2 % | 2/2 |
| Bois, papier et emballages | cartonnerie à Bordeaux | 15,9 % | 96 808 € | 17,6 % | 2/2 |
| Électricité | parc-solaire à Toulouse | 41,7 % | 77 443 € | 46,6 % | 2/2 |

### Masse monétaire : sources, puits, saisonnalité

Référence (moyenne J14–J21) ; écart maximal et pente par graine : g1 non évalué (période trop courte) ; g2 non évalué (période trop courte).

| Mois | Masse (écart à la moyenne, médiane des graines) | Revenus extérieurs des habitants (€/j) | Dépenses hors filières (€/j) | Importations (€/j) | Accise sur les carburants (€/j) | Accise reversée par l'État (€/j) | Taxe sur les transactions (€/j) | Solde net (€/j) |
|---|---|---|---|---|---|---|---|---|
| 2026-02 | -5,5 % | 35 782 226 € | -23 377 123 € | -21 075 397 € | -15 057 098 € | 7 560 756 € | -612 242 € | -17 262 969 € |

Les flux sont signés : + une source (argent qui entre), − un puits (argent qui sort). Solde net par jour = variation de la masse.

- Sources et puits moyens par jour : revenus extérieurs des habitants +35 782 226 €, dépenses hors filières −22 813 746 €, importations −21 662 102 €, accise sur les carburants −15 275 018 €, accise reversée par l'état +7 731 769 €, taxe sur les transactions −616 404 €, entretien des véhicules −293 855 €.
- Saisonnalité : amplitude des moyennes mensuelles — de la moyenne ; pente — par 90 jours (derniers 90 jours : —). Voir la section « Masse monétaire ».

### Approvisionnement par ville (essentiels) : hors / pendant / récupération

Part servie (consommé ÷ besoin), médiane des graines : moyenne hors événement, pire jour hors événement, pire jour pendant un événement. En gras : sous la cible.

| Ville | carburant hors (moy. / pire) | électricité hors (moy. / pire) | pain hors (moy. / pire) | carburant pendant (pire) | électricité pendant (pire) | pain pendant (pire) |
|---|---|---|---|---|---|---|
| Paris | 91 % / 90 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Lille | 95 % / 94 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Le Havre | 100 % / 100 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Strasbourg | 92 % / 92 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Rennes | 100 % / 100 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Nantes | 92 % / 92 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Bordeaux | 96 % / 93 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Toulouse | 93 % / 91 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Marseille | 91 % / 91 % | 100 % / 99 % | 100 % / 100 % | — | — | — |
| Lyon | 94 % / 92 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Clermont-Ferrand | 100 % / 100 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Dijon | 100 % / 100 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Dunkerque | 99 % / 99 % | 100 % / 99 % | 100 % / 100 % | — | — | — |
| Metz | 97 % / 96 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Reims | 97 % / 93 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Grenoble | 100 % / 100 % | 100 % / 100 % | 100 % / 100 % | — | — | — |
| Montpellier | 93 % / 92 % | 99 % / 99 % | 100 % / 100 % | — | — | — |
| Nice | 92 % / 92 % | 98 % / 97 % | 100 % / 100 % | — | — | — |
| Brest | 95 % / 94 % | 95 % / 93 % | 100 % / 100 % | — | — | — |
| Limoges | 99 % / 98 % | 91 % / 89 % | 100 % / 100 % | — | — | — |

Récupérations après événement (essentiels passés sous le seuil) : 0 cas ; durée de retour médiane — j ; jamais revenus avant la fin : 0.

### Prix

Référence : prix de départ calculé par les règles. Hors événement : 0 marché-jours hors bornes (médiane des graines) sur 1 206 ; 0 marché(s).

Pendant un événement : 0 marché-jours hors bornes (médiane). Retour après événement : 0 marchés écartés de plus de la tolérance ; retour médian — j, jamais revenus : 0.

### Électricité et congestion

Jours avec au moins une ligne saturée (médiane) : 5 sur 5 ; écart de prix de gros entre villes : jusqu'à ×1,12, en fin de période ×1,1.

| Ligne | Graine | Jours saturés (dont hors événement) | Plus longue suite hors événement | Capacité départ → fin | Renforts |
|---|---|---|---|---|---|
| Grenoble – Nice | 1 | 5 (5) | 5 j dès J1 | 250 → 250 MW | 0 |
| Bordeaux – Limoges | 1 | 5 (5) | 5 j dès J1 | 200 → 200 MW | 0 |
| Le Havre – Rennes | 1 | 5 (5) | 5 j dès J1 | 200 → 200 MW | 0 |
| Grenoble – Nice | 2 | 5 (5) | 5 j dès J1 | 250 → 250 MW | 0 |
| Bordeaux – Limoges | 2 | 5 (5) | 5 j dès J1 | 200 → 200 MW | 0 |
| Le Havre – Rennes | 2 | 5 (5) | 5 j dès J1 | 200 → 200 MW | 0 |
| Lyon – Clermont-Ferrand | 2 | 4 (4) | 3 j dès J3 | 700 → 700 MW | 0 |
| Paris – Clermont-Ferrand | 1 | 3 (3) | 2 j dès J3 | 200 → 200 MW | 0 |

### Fret

Lots de négociants PNJ livrés par des joueurs (médiane des graines) : 105 (51 093 €) ; lots partis en convoi PNJ : 9 551.

### Entreprises PNJ

| Mesure (sur la période) | Médiane | Min | Max |
|---|---|---|---|
| creations | 1 | 1 | 1 |
| extensions | 0 | 0 | 0 |
| fermetures | 0 | 0 | 0 |
| reprises | 0 | 0 | 0 |
| faillites | 0 | 0 | 0 |
| concurrents | 0 | 0 | 0 |

| Tempérament | Sociétés | Faillites | Ouvertures | Agrandissements | Fermetures | Reprises |
|---|---|---|---|---|---|---|
| Prudent | 28 | 0 | 84 | 0 | 0 | 0 |
| Agressif sur les prix | 19 | 0 | 60 | 0 | 0 | 0 |
| Bâtisseur | 24 | 0 | 54 | 0 | 0 | 0 |
| Opportuniste | 19 | 0 | 56 | 0 | 0 | 0 |
| Local et fidèle | 21 | 0 | 55 | 0 | 0 | 0 |
| Spécialiste d'une filière | 21 | 0 | 55 | 0 | 0 | 0 |

Quelques décisions (graine 1) : J5 Papeteries Vincent ouvre un 2e site à Lyon (cartonnerie), face à la pénurie de emballages..

### Événements : amplitude, propagation, récupération

Par type (toutes graines et tous scénarios, isolés compris) : écart de prix maximal sur les marchés directs (par rapport aux 7 jours d'avant), marchés indirects qui ont bougé de plus de la tolérance, essentiel au plus bas, durée de retour des prix (médiane / max, jours après la fin).

| Événement | Survenus | Écart direct (médiane) | Indirects touchés (médiane) | Essentiel au plus bas | Retour des prix (méd. / max) |
|---|---|---|---|---|---|
| Pénurie de carburant (`penurie-carburant`) | 2 | 5 % | 0.5 | 67 % | — |

### Scénarios et balayage : effet sur les objectifs

| Objectif | Monde principal | Isolé : Pénurie de carburant |
|---|---|---|
| Argent et matière exactement conservés | ✅ exact | ✅ exact |
| Rendement annuel médian d'un joueur compétent, par métier | ⚪ | ⚪ |
| Écart entre métiers | ⚪ | ⚪ |
| Effet ville : aucun robot hors norme | ⚪ | ⚪ |
| Une entrée débutant par filière | ✅ 12 filières | ✅ 12 filières |
| Masse monétaire stable | ⚪ | ⚪ |
| Essentiels servis hors événement | ✅ pire moyenne 90,3 %, pire jour 89,0 % | ✅ pire moyenne 90,7 %, pire jour 89,2 % |
| Essentiels : retour à la normale après un événement | ⚪ | ⚪ |
| Prix bornés hors événement | ✅ 0,00 % des marché-jours hors bornes (0 marchés, médiane) | ✅ 0,00 % des marché-jours hors bornes (0 marchés, médiane) |
| Prix bornés pendant un événement | ⚪ | ✅ 0,00 % des marché-jours hors bornes (0 marchés, médiane) |
| Prix : retour à la normale après un événement | ⚪ | ⚪ |
| Congestion électrique hors événement | ✅ 5 jour(s) d'affilée au pire | ✅ 5 jour(s) d'affilée au pire |
| Vie des entreprises PNJ | ⚪ | ⚪ |
| Performance du moteur | ✅ 6,70 ms/pas, 2,27 Mo (base non mesurée) | ✅ 6,83 ms/pas, 2,31 Mo (base non mesurée) |

### Performance

Pas moyen 6,49 ms (pire simulation 6,83 ms ; pas le plus long 44 ms) ; état 2 202 Ko ; 0,52 jour simulé/s par simulation ; décisions des robots 0,1 s par simulation. Base non mesurée (option « mesurer la base » décochée).

Estimation pour le préréglage « standard » (365 jours × 8 graines, robots standard) à la vitesse mesurée ici : **26 min** sur un PC de 8 cœurs (7 utilisés), **13 min** sur 16 cœurs (8 utilisés : une simulation par graine ; une simulation ne se partage pas entre cœurs).


## Annexes

- `donnees.json` : toutes les données de ce rapport, structurées (objectifs, problèmes, diagnostics, séries).
- `annexes/diagnostics.md` : tous les diagnostics capturés (chaînes d'approvisionnement), par simulation.
- `annexes/simulation-<scénario>~g<graine>.json` : le résumé complet de chaque simulation.
- `config.json` : la configuration exacte (pour relancer ce passage à l'identique).
