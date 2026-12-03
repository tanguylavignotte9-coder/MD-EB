# Décisions de conception

Référence : `docs/VISION.md`. Chaque fois que rien n'était tranché, j'ai pris l'option la plus simple compatible avec les 5 piliers (tout est physique, tout est explicable, le monde vit sans nous, on gère sans cliquer, PvPvE). Tous les nombres ci-dessous sont **réglables** dans `regles/` sans toucher au code.

# Jalon P2 — Entreprendre et transporter

## Écarts à la vision corrigés

| Écart constaté (P1) | Correction (P2) |
|---|---|
| Stock « en compte » attaché au joueur, sans lieu (inventaire magique, pilier 1) | Toute marchandise est dans un **site** ou un **véhicule**. Le joueur n'a plus de stock ; il ne peut plus passer d'ordre en son nom propre, seulement via une entreprise et un lieu dans la ville du marché. |
| Stock de départ offert (céréales, farine) | Supprimé : conditions de départ = un capital, rien d'autre. |
| Capital de départ fixé dans les règles, non réglable par l'admin (§12) | Réglable par l'admin (`/api/admin/conditions`). Une hausse **complète** la fortune de ceux qui ont reçu moins : tout le monde, y compris les nouveaux arrivants, a reçu exactement la même somme. |
| `VISION.md` absent pendant P1 (piliers déduits de la consigne) | Les piliers de P1 étaient les mêmes en substance ; les décisions P1 ci-dessous restent valables sauf mention contraire. |

## Migration d'une partie P1

| Décision | Raison |
|---|---|
| Le monde est conservé (prix, habitants, PNJ, grand livre) ; l'état passe en version 2 au premier chargement | Aucune partie perdue. |
| Les stocks « en compte » des joueurs sont **supprimés** et leurs ordres annulés (l'argent réservé est rendu) ; leur fortune est complétée jusqu'au nouveau capital | Ces stocks n'avaient pas de lieu physique ; les déplacer arbitrairement dans un site aurait été une téléportation. La perte est faible (quelques sacs) et compensée par le capital, identique pour tous. |

## Entreprises et argent

| Décision | Raison |
|---|---|
| Capital de départ du joueur : **100 000 €** (fortune personnelle), sans stock | Assez pour fonder une petite boulangerie ou louer deux camions, pas assez pour tout faire. |
| Au plus **3 entreprises** par joueur, capital minimum **1 000 €**, pris sur la fortune personnelle | Permet de séparer les métiers sans multiplier les comptes. |
| Chaque entreprise a sa trésorerie et un **découvert autorisé** = 50 % du capital, plafonné à 50 000 €, au taux de **12 %/an** (intérêts calculés à chaque pas, versés au puits « intérêts ») | Simple, lisible, et coûteux si on en abuse. |
| Au-delà du découvert : **cessation d'activité** (sites arrêtés, règles suspendues, notification). Après **48 h**, ventes forcées des stocks au prix du marché. Un **apport** qui ramène la trésorerie à ≥ 0 relance l'entreprise | Une entreprise mal gérée perd de l'argent, sans faillite ni rachat (prévus plus tard par la vision). |
| Dividendes et apports libres entre la fortune et l'entreprise, chacun tracé | Le joueur reste maître de son argent. |
| **Plafond d'achat anti-accaparement par joueur** (toutes ses entreprises ensemble) : 30 % de la demande journalière de la ville pour ce produit, au moins 100 unités/jour | Les robots ont montré qu'un plafond par entreprise se contournait en fondant trois entreprises. |
| **60 actions par minute** et par joueur (ordres, constructions, départs…) | Protège le serveur exposé par le tunnel, sans gêner un joueur humain. |

## Immobilier, production, employés

| Décision | Raison |
|---|---|
| Deux sortes d'**emplacements** : locaux (en ville) et terrains (zone d'activités), en nombre limité selon la population ; prix = base × (population ÷ 500 000)^0,3 × niveau de revenu × petite variation | Les grandes villes ont plus de places mais plus chères. |
| Achat ou location ; l'argent va aux **habitants de la ville** (propriétaires locaux). Un terrain acheté est un actif non amorti, **non revendable en P2** | Pas de puits caché ; la revente viendra avec les rachats. |
| Construction en **temps réel** (quelques heures à plusieurs jours selon le type) | Pilier « tout prend du temps ». |
| Production = recette × employés présents ; **salaire 110 €/jour**, versé en continu à la population de la ville | Les salaires sont la principale entrée d'argent des habitants (vision §4.3). |
| Le **pain est périssable** (30 %/jour du stock non réservé à la vente) | Une boulangerie doit vendre au jour le jour ; pas de spéculation sur le pain. |
| Transferts entre deux lieux de la **même ville** instantanés, avec un coût de manutention (3 €/t) | Le transport intra-urbain n'apporte rien au jeu en P2. |

## Transport

| Décision | Raison |
|---|---|
| 4 véhicules (fourgon, porteur, semi, citerne), capacité en **tonnes et en m³** ; les liquides (carburant) voyagent **uniquement en citerne** | Assez de choix sans tableur. |
| Achat ou location à la journée ; chauffeur payé par jour d'utilisation ; entretien au km et **révision** obligatoire tous les N km | Coûts visibles et explicables. |
| Distances routières réelles entre préfectures ; règles de conduite simplifiées : **pause 45 min toutes les 4 h 30**, **9 h de conduite** puis **11 h de repos** | Un Paris–Marseille prend vraiment plus d'une journée en porteur. |
| Le carburant est **physique** : d'abord le réservoir, puis le carburant stocké par l'entreprise dans la ville de départ, sinon acheté à la pompe (au marché local) ; consommation augmentée par l'usure | La chaîne pétrole relie toutes les autres (vision §4.1). |
| Chargement et déchargement **instantanés**, payés en manutention (3 €/t) aux habitants | Le temps de trajet suffit à rendre le transport coûteux ; une attente de quai n'apporterait rien de plus en P2. |
| **Navettes** : un véhicule répète un aller-retour avec chargement et déchargement automatiques | Pilier « on gère, on ne clique pas ». |
| Les trajets se calculent **pas à pas** et donnent le même résultat après une panne et un rattrapage | Testé. |

## Bourse de fret

| Décision | Raison |
|---|---|
| Des **expéditeurs PNJ** publient des offres (2 par million d'habitants et par heure, 8 au plus par ville) ; le transporteur est payé par la **population de destination** | Pas de création d'argent : le fret est une dépense des habitants. |
| Tarif ≈ 50 € fixe + **0,07 €/t·km** (avec un aléa de −15 % à +20 %), majoré pour les petits lots ; pénalité de 50 % en cas de retard | Avec 0,06 €, un transporteur bien géré ne gagnait que 0,5 à 3,7 % par mois ; à 0,07 € il gagne environ 13 %. |
| Les joueurs peuvent aussi publier des offres de fret (payées par leur entreprise) | Un boulanger sans camion peut faire transporter. |
| Le hasard du fret a son **propre générateur** | Ajouter du fret ne modifie pas le reste du monde (simulations comparables). |

## Prix des PNJ

| Décision | Raison |
|---|---|
| Le prix demandé par un producteur PNJ suit son stock **lissé sur 24 h** (et non instantané) | Sans lissage, le cycle hebdomadaire des meubles laissait un spéculateur gagner 32 % par mois sans risque ; avec, 0,6 %. |

## Comptabilité, automatisation, notifications

| Décision | Raison |
|---|---|
| Comptabilité **par nature** (achats, salaires, loyers, carburant…), coût des matières **incorporé aux stocks** (coût moyen pondéré) | Le compte de résultat ne plonge pas quand on achète du stock. |
| Chaque mouvement d'argent d'une entreprise est une **écriture** ; les marges sont ventilées par site, véhicule et produit | Vision §4.3 ; vérifié chaque jour par la simulation (trésorerie = somme des écritures, bilan équilibré). |
| Bilan simplifié : immobilisations nettes + stocks + trésorerie = capital − dividendes + résultats cumulés | Lisible par un amateur. |
| **Règles permanentes** d'achat et de vente (prix limite, stock cible / minimum, prix fixe ou aligné sur le marché), 30 au plus par entreprise ; un achat se place comme un ordre ordinaire | Les règles ne contournent aucune limite (plafond, réservation). |
| Notifications dans l'application seulement (pas d'e-mail ni de notification système), 200 gardées par joueur | Simple ; pas de service externe. |

## Technique

| Décision | Raison |
|---|---|
| L'état reste **un seul document JSON** sauvegardé toutes les 5 minutes | Mesuré : 471 Ko et 6 ms par sauvegarde avec 6 joueurs actifs (voir `RAPPORT-SIMULATION-P2.md`). À revoir si la partie grossit beaucoup. |
| Joueurs-robots (`server/robots.js`) passant par **exactement** la même validation que le navigateur | Les simulations testent les vraies règles, pas un raccourci. |

# Jalon P1 — Le monde et ses marchés

> Les lignes de P1 qui concernent le stock « en compte », le stock de départ ou le capital de 10 000 € sont **remplacées** par les décisions P2 ci-dessus.

### Temps et moteur

| Décision | Raison |
|---|---|
| Pas fixe de **5 minutes** | Assez fin pour voir les heures de pointe, assez gros pour être frugal (288 pas/jour, quelques ms chacun). |
| Rattrapage plafonné à **60 jours** | Au-delà, le monde reprend à l'instant présent (le temps manquant est noté) : évite des minutes de calcul après un très long arrêt. |
| Hasard à graine (mulberry32), état sauvegardé | Déterminisme : rejouable et testable. |
| Argent en **centimes entiers** | Aucune dérive d'arrondi ; l'identité comptable est exacte au centime. |

### Économie

| Décision | Raison |
|---|---|
| **12 villes** : Paris, Lille, Le Havre, Strasbourg, Rennes, Nantes, Bordeaux, Toulouse, Marseille, Lyon, Clermont-Ferrand, Dijon | Couverture du territoire, ports pétroliers (Le Havre, Marseille), raffineries, plaines céréalières (Beauce/Nord), forêts (Landes, Vosges, Massif central). |
| Populations = **aires urbaines** réelles, arrondies | Ordres de grandeur réalistes de la demande. |
| Unités : pétrole en baril, carburant en hectolitre, céréales en quintal, farine en sac de 25 kg, pain en kg, bois et planches en m³, meubles à l'unité | Unités du commerce réel, compréhensibles. |
| Producteurs **PNJ** dans chaque ville où la géographie le permet, + **importateurs** (plus chers, coût de transport selon la distance) | L'économie tourne sans joueur, et chaque ville est approvisionnée. Les importateurs plafonnent les prix (pas de pénurie absurde). |
| Prix PNJ = coût × (1 + marge) ajusté selon le stock (plancher 0,85 × coût, plafond 3 × coût) ; production = ventes moyennes + correction du stock | Règle simple et explicable ; la première version (réaction brutale) oscillait fortement, celle-ci est stable. |
| Habitants : demande par **tranches** de prix (« indispensable », « normal », « si c'est bon marché »), modulée par l'heure, le jour et le **pouvoir d'achat** (racine de l'épargne/épargne de référence, borné 0,6–1,4) | Demande élastique et explicable en une infobulle. |
| **Sources** d'argent : dotation initiale, capital des joueurs, revenus extérieurs des habitants. **Puits** : dépenses hors filières, importations, accise sur les carburants, taxe de 0,3 % sur les transactions | Tout est tracé et réglable dans `regles/parametres.json`. La masse monétaire se stabilise (+6 % au bout de 30 jours, dérive < 1 % sur les 10 derniers jours). |
| **Cours mondiaux** (pétrole, céréales, bois) qui varient lentement autour de 1 | Les prix bougent un peu d'eux-mêmes, de façon réaliste, sans dériver. |
| Les PNJ versent leur trésorerie excédentaire en dividendes aux habitants de leur ville, et sont recapitalisés par eux s'ils manquent d'argent | Circuit fermé : l'argent des entreprises ne s'accumule pas et ne disparaît pas. |

### Joueurs et marchés

| Décision | Raison |
|---|---|
| Capital de départ **10 000 €**, plus 20 q de céréales et 10 sacs de farine **en compte à Paris** (ville par défaut, modifiable à l'inscription) | Permet d'acheter et de vendre dès la première minute. Réglable. |
| Ordres **à cours limité** uniquement, exécution au prix de l'ordre déjà présent, priorité prix puis ancienneté | Fonctionnement standard d'une bourse, simple à expliquer. |
| L'argent ou le stock d'un ordre est **réservé** tant que l'ordre est ouvert | Impossible de vendre deux fois la même chose. |
| Un joueur ne peut pas croiser ses propres ordres | Empêche la manipulation des prix affichés. |
| Pas de transport en P1 : le stock d'un joueur reste dans la ville où il a été acheté | Conforme à la consigne. |

### Comptes et sécurité

| Décision | Raison |
|---|---|
| Pseudo 3–20 caractères, mot de passe ≥ 8 caractères | Simple, suffisant entre amis. |
| Session de 30 jours, prolongée à chaque visite | Pas besoin de se reconnecter sur son téléphone. |
| Le **premier compte** créé est administrateur (rôle stocké, sans écran dédié en P1) | Conforme à la consigne ; les outils d'administration viendront plus tard. |
| Serveur sur `127.0.0.1` seulement | L'extérieur ne passe que par le tunnel. |

### Interface

| Décision | Raison |
|---|---|
| Thème sombre sobre et dense, une colonne sur mobile | « Professionnel » et lisible sur téléphone. |
| Carte de France en SVG dessinée à la main (contour simplifié) | Pas de service de cartes externe, pas de dépendance, fonctionne hors ligne. |
| Graphiques en SVG maison (bougies horaires, 7 jours) | Pas de bibliothèque de graphiques à charger. |
| Pas d'écran d'administration | Hors périmètre P1. |

### Non vérifié dans l'environnement de développement

Les lanceurs Windows (`start.bat`, `tunnel.bat`, `restore.bat` et les scripts PowerShell) n'ont **pas pu être exécutés** : le développement s'est fait sous Linux, sans PowerShell. Ils sont à tester en premier (voir la liste de vérification manuelle de la Pull Request).
