# Nouveautés

## Prochaine version — « Les entreprises de négoce »

- **Les maisons de négoce** : ce qu'une ville ne produit pas, des entreprises de négoce le font venir d'ailleurs. Chacune tient plusieurs **comptoirs** avec un vrai **dépôt** (loyer, électricité, usure, entretien) ; un comptoir ne vend jamais sous son coût complet, ferme s'il perd de l'argent, s'agrandit s'il est plein et rentable. Quand une ville paie durablement un produit plus cher qu'il ne coûterait rendu d'ailleurs, une maison y **ouvre un comptoir**, de préférence dans un dépôt fermé qu'elle rachète. Voir [Les entreprises de négoce](wiki:les-entreprises-de-negoce).
- **L'annuaire des entreprises** (menu *Annuaire*) : toutes les entreprises du pays, usines, maisons de négoce, transporteurs, concurrents et entreprises des joueurs (« dirigée par… »), avec leur métier, leur réputation et leur chiffre d'affaires sur 30 jours. Le classement des entreprises les montre toutes ; filtre « toutes les entreprises / entreprises de joueurs ».
- **La réputation** de chaque entreprise, comme dans la presse économique : « gestion prudente », « politique commerciale agressive »… Elle se lit sur le profil et explique les prix (« prix bas : politique commerciale agressive face à un nouveau concurrent à Lyon »). Voir [Les entreprises et leur réputation](wiki:les-entreprises-et-leur-reputation).
- **Pages renommées** : « Les entreprises et leur réputation », « Les transporteurs », « Les flottes et le fret » (les anciens liens marchent toujours).
- Votre partie continue : entreprises, stocks, camions et lots en route sont gardés.

## Version 1.0 — « Version stable »

Le jeu est le même qu'en 0.6 : **aucune règle n'a changé**, à configuration égale le monde évolue exactement comme avant (vérifié au bit près).

- **Toutes les règles sont dans les fichiers de règles** : une centaine de constantes qui étaient écrites dans le programme sont désormais visibles (et réglables) dans [les paramètres](wiki:parametres). Le serveur refuse de démarrer si un paramètre manque.
- **Quatre nouveaux réglages** pour l'administrateur : réserves des producteurs pendant une rumeur, patience d'un établissement inactif, prix limite des matériaux d'entretien, vitesse de référence du fret.
- **Le wiki ne peut plus se tromper de chiffres** : les nombres qui viennent des règles (et le nombre de villes, de produits, de filières, de marchés) sont lus directement dans les règles.
- Pages du wiki remises à jour (marchés, temps, transport, immobilier, population, premiers pas).

## Version 0.6 — « Le banc d'équilibrage »

Pour l'administrateur : un **banc d'essai** (banc.bat) qui fait jouer des joueurs simulés dans des copies du monde, en accéléré, et mesure si l'économie atteint ses objectifs (rendement des métiers, prix, masse monétaire, approvisionnement...). Rien ne change pour les joueurs.

## Version 0.5 — « Des entreprises qui vivent vraiment »

- **Les entreprises installées ont une vie** : nom, dirigeante ou dirigeant, histoire, **réputation** (gestion prudente, politique commerciale agressive, esprit bâtisseur, opportuniste, maison locale, spécialiste). Elles investissent, agrandissent, ferment, se font racheter, font faillite. Voir [Les entreprises et leur réputation](wiki:les-entreprises-et-leur-reputation) et le menu **Annuaire**.
- **Tout s'use** : sites des joueurs et des autres entreprises, avec entretien (matériaux + main-d'œuvre) et perte de rendement. Voir [L'usure et l'entretien](wiki:l-usure-et-l-entretien).
- **Les transporteurs ont de vraies flottes** (achat, location, révision, renouvellement) ; leurs véhicules usagés se rachètent sur l'écran **Occasion**, comme les sites fermés. Voir [Les flottes et le fret](wiki:les-flottes-et-le-fret).
- **Un vrai réseau électrique** à haute tension : capacité des lignes, pertes selon la distance, péage, congestion, pannes et travaux. Voir [Le réseau électrique et la congestion](wiki:le-reseau-electrique-et-la-congestion) et le menu **Réseau**.
- **Emplacements réservés** : chaque ville garde des emplacements libres pour les joueurs.
- **Filtres** dans le classement et sur la carte (sièges des entreprises).
- **Équilibrage** : l'État reverse une partie de l'accise pour freiner la fuite de la masse monétaire (elle n'est pas encore stable : c'est un objectif du banc d'équilibrage) ; marge plafonnée sur les essentiels, historique des prix aminci au-delà d'un an, entrée accessible sous 100 000 € dans chaque filière.

## Version 0.4 — « Un monde entièrement physique et plus grand »

- **20 villes** françaises, avec les distances routières réelles : Dunkerque, Metz, Reims, Grenoble, Montpellier, Nice, Brest et Limoges rejoignent la carte. Voir [Les villes](wiki:villes).
- **Une trentaine de produits** en [filières](wiki:les-filieres) : lait et fromage, viande, vin, sucre, papier et cartons, béton, acier, verre, plastique, électroménager... Chaque filière a un site débutant.
- **Tout est physique** : les producteurs sont de vrais établissements (stocks, salariés, électricité) ; les marchandises voyagent vraiment, par les joueurs ou par les convois des transporteurs. Voir [Les transporteurs](wiki:les-transporteurs).
- **L'électricité** est produite par des centrales et distribuée par un réseau, à un prix qui varie dans la journée. Voir [L'électricité](wiki:l-electricite).
- **Construire demande des matériaux** livrés sur le chantier (béton, acier, planches). Voir [Construire un site](wiki:construire-un-site).
- **L'étranger** : on n'importe et n'exporte que par les ports et les postes frontière. Voir [Les ports et l'étranger](wiki:les-ports-et-l-etranger).
- **La bourse de fret** propose les lots réels des négociants (aujourd'hui les comptoirs de négoce) ; nouveaux véhicules : citerne alimentaire et camion-benne.
- **Marchés** : filtres par catégorie, filière et ville, recherche et favoris. Nouvel écran **Filières**.
- **Nouveaux événements** : épizootie, gel des vignes, vendanges exceptionnelles, arrêt de centrale, sécheresse, canicule, grève des dockers, boom immobilier, salon des vins, envolée des métaux.

## Version 0.3 — « Le monde vivant »

- **Événements** : mauvaises récoltes, pénuries, grèves, vagues de froid, salons... annoncés par des rumeurs plus ou moins fiables. Voir [Les événements](wiki:les-evenements).
- **Saisons** : céréales, bois, carburant, meubles et pain suivent le calendrier. Voir [Les saisons](wiki:les-saisons).
- **Entreprises concurrentes** : des investisseurs locaux ouvrent des entreprises là où la marge est bonne, avec les mêmes règles que vous. Voir [Les concurrents](wiki:les-concurrents).
- **Le journal** : le fil des nouvelles du monde (menu *Journal*).
- **Faillite et liquidation** : une entreprise en cessation trop longtemps est liquidée, dettes remboursées dans un ordre clair. Voir [La faillite](wiki:la-faillite).
- **Occasion** : revendre terrains, locaux et véhicules à un repreneur professionnel ou à un joueur ; fermer une entreprise. Voir [Revendre ses biens](wiki:revendre-ses-biens).
- **Classement** et **palmarès**, **fiches publiques** des entreprises. Voir [Le classement](wiki:le-classement).
- **Messagerie** : canal général et messages privés. Voir [La messagerie](wiki:la-messagerie).
- **Premiers pas** : un petit parcours guidé sur l'accueil.
- **Équilibrage** : producteurs, transporteurs et spéculateurs gagnent des montants comparables ; moulins et scieries sont accessibles avec le capital de départ.
- **Administration** : écran complet pour l'administrateur (santé du monde, réglages en direct, événements, comptes, sauvegardes).

## Version 0.2 — « Entreprendre »

Entreprises, immobilier, production, véhicules, bourse de fret, comptabilité, règles automatiques.

## Version 0.1 — « Le monde »

La France en temps réel, les marchés, les prix expliqués, le wiki.
