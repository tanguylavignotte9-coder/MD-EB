# Le temps dans MD$EB

## Temps réel strict

**Une minute dans le jeu = une minute dans la vraie vie.** L'heure du jeu est l'heure légale de Paris (fuseau Europe/Paris, heure d'été comprise). Le samedi du jeu est le vrai samedi, la nuit du jeu est la vraie nuit.

L'horloge en haut de l'écran donne l'heure du serveur. Touchez-la pour voir le dernier et le prochain pas de simulation.

## Les pas de simulation

Le monde n'est pas recalculé en continu : il avance par **pas de 5 minutes**, alignés sur l'horloge (12 h 00, 12 h 05, 12 h 10...). À chaque pas :

1. les cours mondiaux (pétrole, céréales, bois) bougent un peu ;
2. les habitants et les producteurs PNJ retirent leurs ordres du pas précédent ;
3. dans chaque ville, les producteurs agissent **de l'amont vers l'aval** : pétrole, carburant, céréales et bois, farine et planches, pain et meubles. Chacun achète ses intrants, produit, puis met sa production en vente ;
4. enfin, les habitants consomment ce qu'ils ont acheté et passent leurs nouveaux ordres d'achat.

**Vos ordres, eux, sont traités immédiatement**, à tout moment : pas besoin d'attendre un pas.

## Le jour et la nuit

Les habitants ne consomment pas de la même façon à toute heure :

- **le pain** part surtout le matin (7 h–9 h) et le soir (17 h–20 h) ;
- **le carburant** suit les trajets domicile-travail ;
- **les meubles** ne s'achètent que pendant les heures d'ouverture des magasins, beaucoup le samedi, presque pas le dimanche.

La nuit, les producteurs voient leurs stocks grossir : leurs prix baissent un peu. Le matin, les stocks fondent : les prix remontent. Voir [La population](wiki:la-population).

## Quand le serveur est éteint

Le serveur tourne sur un PC. S'il est éteint quelques heures, le monde n'est pas figé : **au redémarrage, le serveur recalcule tous les pas manqués**, très vite (une journée de jeu se calcule en une fraction de seconde), puis reprend en temps réel. Au-delà de 60 jours d'arrêt, seuls les 60 derniers jours sont recalculés.

## Sauvegardes

La partie est enregistrée après chaque pas et après chaque ordre d'un joueur. Une copie de sécurité est faite au démarrage du serveur et chaque jour à 4 h du matin.
