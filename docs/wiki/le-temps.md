# Le temps dans MD$EB

## Temps réel strict

**Une minute dans le jeu = une minute dans la vraie vie.** L'heure du jeu est l'heure légale de Paris (fuseau Europe/Paris, heure d'été comprise). Le samedi du jeu est le vrai samedi, la nuit du jeu est la vraie nuit.

L'horloge en haut de l'écran donne l'heure du serveur. Touchez-la pour voir le dernier et le prochain pas de simulation.

## Les pas de simulation

Le monde n'est pas recalculé en continu : il avance par **pas de {{temps.pasMinutes}} minutes**, alignés sur l'horloge (12 h 00, 12 h 05, 12 h 10...). À chaque pas :

1. les [événements](wiki:les-evenements) commencent ou se terminent ; une fois par heure, les entreprises concurrentes s'installent ou se retirent et les liquidations avancent ;
2. les cours mondiaux (ceux de l'étranger, voir [Les ports et l'étranger](wiki:les-ports-et-l-etranger)) bougent un peu ;
3. les habitants et les entreprises installées retirent leurs ordres du pas précédent (les comptoirs de négoce, ports et transporteurs ne le font qu'une fois par heure) ;
4. le [réseau électrique](wiki:le-reseau-electrique-et-la-congestion) fixe le prix de l'heure, puis les établissements agissent **de l'amont vers l'aval**, dans l'ordre des [filières](wiki:les-filieres) (matières premières, puis produits intermédiaires, puis produits finis). Chacun achète ses intrants, produit, puis met sa production en vente ;
5. une fois par heure : ports et postes frontière, comptoirs de négoce (et leurs dépôts) et transporteurs ;
6. les habitants de chaque ville consomment et passent leurs ordres d'achat ;
7. enfin, les entreprises des joueurs (camions, sites, salaires, règles automatiques), les convois des transporteurs et la bourse de fret avancent.

**Vos ordres, eux, sont traités immédiatement**, à tout moment : pas besoin d'attendre un pas.

## Le jour et la nuit

Les habitants ne consomment pas de la même façon à toute heure :

- **le pain** part surtout le matin (7 h–9 h) et le soir (17 h–20 h) ;
- **le carburant** suit les trajets domicile-travail ;
- **les meubles** ne s'achètent que pendant les heures d'ouverture des magasins, beaucoup le samedi, presque pas le dimanche.

La nuit, les producteurs voient leurs stocks grossir : leurs prix baissent un peu. Le matin, les stocks fondent : les prix remontent. Voir [La population](wiki:la-population).

## Quand le serveur est éteint

Le serveur tourne sur un PC. S'il est éteint quelques heures, le monde n'est pas figé : **au redémarrage, le serveur recalcule tous les pas manqués**, très vite (une journée de jeu se calcule en une fraction de seconde), puis reprend en temps réel. Au-delà de {{temps.rattrapageMaxJours}} jours d'arrêt, seuls les {{temps.rattrapageMaxJours}} derniers jours sont recalculés.

## Sauvegardes

La partie est enregistrée après chaque pas et après chaque ordre d'un joueur. Une copie de sécurité est faite au démarrage du serveur et chaque jour à {{sauvegardes.heureLocale}} h du matin.
