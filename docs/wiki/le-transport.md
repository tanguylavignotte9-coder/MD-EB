# Le transport

Une marchandise achetée à Rouen est **à Rouen**. Pour la vendre à Paris, il faut la **transporter**. Les fiches des véhicules sont dans [Les véhicules](wiki:vehicules).

## Acheter ou louer un véhicule

Écran **Logistique** → « Nouveau véhicule » : type, ville où il est mis à disposition, achat ou location.

- **Acheté** : payé une fois, puis amorti chaque jour dans la comptabilité.
- **Loué** : un loyer par jour. On peut le rendre quand il est garé et vide.

Chaque véhicule a :

- une **charge utile** (tonnes) et un **volume** (m³) : le plus contraignant des deux limite le chargement ;
- une **consommation** de carburant aux 100 km, qui augmente quand il s'use ;
- un **chauffeur** salarié, payé chaque jour, que le camion roule ou non ;
- un **entretien** au kilomètre, et une **révision** obligatoire tous les 30 000 à 50 000 km (le véhicule est immobilisé quelques heures).

Chaque véhicule ne transporte qu'un type de marchandise : le **camion-citerne** les liquides (pétrole, carburant), la **citerne alimentaire** le lait, le **camion-benne** le vrac (charbon, minerai, betteraves, calcaire, sable, ciment, béton) ; fourgons, porteurs et semi-remorques prennent tout le reste (sacs, palettes, caisses). La fiche de chaque produit indique son conditionnement.

## Charger et décharger

Un véhicule garé dans une ville est un **lieu**, comme un site : on peut y **transférer** de la marchandise depuis un site de la même ville (et l'inverse), ou acheter et vendre directement depuis le camion sur le marché local. Chaque tonne déplacée paie la **manutention** ({{eur:entreprises.manutentionParTonne}} la tonne, versés aux habitants).

## Un trajet

Choisissez la destination : le jeu affiche la **durée** et le **coût** estimés avant le départ (touchez « Estimer »).

La durée suit des règles simplifiées mais plausibles :

- distance routière réelle ÷ vitesse moyenne du véhicule ;
- une **pause de {{hmin:transport.pauseH}}** toutes les {{hmin:transport.conduiteAvantPauseH}} de conduite ;
- au-delà de **{{hmin:transport.conduiteMaxJourH}} de conduite**, le chauffeur s'arrête **{{hmin:transport.reposH}}** pour dormir.

Paris → Lyon (465 km) en semi-remorque : environ 6 h 39 de conduite + 1 pause = **7 h 24**. Paris → Marseille : il faut une nuit de repos.

## Le carburant

Le carburant est une vraie marchandise. Au départ, le véhicule prend ce qu'il lui faut pour le trajet :

1. d'abord ce qui reste dans son **réservoir** ;
2. puis dans les **stocks de votre entreprise dans la ville** (le dépôt de véhicules en priorité) ;
3. enfin à la **pompe**, c'est-à-dire sur le marché du carburant de la ville, au prix du moment.

S'il n'y a pas de carburant à vendre, le camion ne part pas.

## Suivre ses camions

La **Carte** montre vos camions sur la route (position estimée) et leur heure d'arrivée. Une notification vous prévient de chaque arrivée. Le voyage continue même si le serveur est éteint : au redémarrage, le camion est arrivé à l'heure prévue.

## Les navettes

Une **navette** fait des allers-retours tout seule entre deux de vos sites, dans deux villes différentes :

- à chaque arrivée, elle décharge tout dans le site ;
- elle charge ce que vous avez prévu pour l'étape suivante (par exemple : 20 t de céréales à l'aller, 400 sacs de farine au retour) ;
- elle part dès qu'elle est remplie au **taux minimum** choisi (par exemple 80 %), pour ne pas rouler à vide.

Si elle est bloquée (site arrêté, pas de carburant, trésorerie...), elle vous prévient.

Voir aussi : [La bourse de fret](wiki:la-bourse-de-fret).
