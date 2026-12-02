# Décisions prises pour le jalon P1

Le cahier des charges désignait `docs/VISION.md` comme référence. **Ce fichier n'existait pas dans le dépôt** au moment du développement (le dépôt était vide).
J'ai donc travaillé à partir de la consigne du jalon P1 et retenu, comme « 5 piliers » implicites, ceux qu'elle exprime :

1. **Temps réel persistant** : le monde tourne en continu, heure de Paris, même sans joueur.
2. **Prix émergents** : aucun prix n'est fixé par le jeu ; ils naissent des carnets d'ordres.
3. **Explicabilité totale** : chaque valeur affichée a une infobulle et une page de wiki.
4. **Accessible entre amis, PC et mobile** : double-clic pour lancer, tunnel pour inviter.
5. **Sobriété** : simulation frugale, rien qui tourne pour rien.

👉 **À vérifier par vous** : si `VISION.md` existe ailleurs, il faudra confronter ces décisions à son contenu.

Chaque fois que rien n'était tranché, j'ai pris l'option la plus simple compatible avec ces piliers.

## Temps et moteur

| Décision | Raison |
|---|---|
| Pas fixe de **5 minutes** | Assez fin pour voir les heures de pointe, assez gros pour être frugal (288 pas/jour, quelques ms chacun). |
| Rattrapage plafonné à **60 jours** | Au-delà, le monde reprend à l'instant présent (le temps manquant est noté) : évite des minutes de calcul après un très long arrêt. |
| Hasard à graine (mulberry32), état sauvegardé | Déterminisme : rejouable et testable. |
| Argent en **centimes entiers** | Aucune dérive d'arrondi ; l'identité comptable est exacte au centime. |

## Économie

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

## Joueurs et marchés

| Décision | Raison |
|---|---|
| Capital de départ **10 000 €**, plus 20 q de céréales et 10 sacs de farine **en compte à Paris** (ville par défaut, modifiable à l'inscription) | Permet d'acheter et de vendre dès la première minute. Réglable. |
| Ordres **à cours limité** uniquement, exécution au prix de l'ordre déjà présent, priorité prix puis ancienneté | Fonctionnement standard d'une bourse, simple à expliquer. |
| L'argent ou le stock d'un ordre est **réservé** tant que l'ordre est ouvert | Impossible de vendre deux fois la même chose. |
| Un joueur ne peut pas croiser ses propres ordres | Empêche la manipulation des prix affichés. |
| Pas de transport en P1 : le stock d'un joueur reste dans la ville où il a été acheté | Conforme à la consigne. |

## Comptes et sécurité

| Décision | Raison |
|---|---|
| Pseudo 3–20 caractères, mot de passe ≥ 8 caractères | Simple, suffisant entre amis. |
| Session de 30 jours, prolongée à chaque visite | Pas besoin de se reconnecter sur son téléphone. |
| Le **premier compte** créé est administrateur (rôle stocké, sans écran dédié en P1) | Conforme à la consigne ; les outils d'administration viendront plus tard. |
| Serveur sur `127.0.0.1` seulement | L'extérieur ne passe que par le tunnel. |

## Interface

| Décision | Raison |
|---|---|
| Thème sombre sobre et dense, une colonne sur mobile | « Professionnel » et lisible sur téléphone. |
| Carte de France en SVG dessinée à la main (contour simplifié) | Pas de service de cartes externe, pas de dépendance, fonctionne hors ligne. |
| Graphiques en SVG maison (bougies horaires, 7 jours) | Pas de bibliothèque de graphiques à charger. |
| Pas d'écran d'administration | Hors périmètre P1. |

## Non vérifié dans l'environnement de développement

Les lanceurs Windows (`start.bat`, `tunnel.bat`, `restore.bat` et les scripts PowerShell) n'ont **pas pu être exécutés** : le développement s'est fait sous Linux, sans PowerShell. Ils sont à tester en premier (voir la liste de vérification manuelle de la Pull Request).
