# Les transporteurs PNJ

Dans MD$EB, **toute marchandise voyage vraiment** : quand Lyon mange du pain fait avec la farine d'un moulin de Paris, cette farine a fait le trajet dans un camion, qui a brûlé du carburant et payé un chauffeur.

## Les négociants

Dans chaque ville qui consomme plus d'un produit qu'elle n'en fabrique, un **négociant PNJ** :

1. achète le produit dans une ville productrice ou un port, là où il revient le moins cher **transport compris** ;
2. l'expédie par lots d'un camion ;
3. le revend sur le marché de sa ville, au coût rendu (achat + transport) + {{pct:distribution.marge}}.

## Les lots sur la bourse de fret

Chaque lot est d'abord proposé sur la [bourse de fret](wiki:la-bourse-de-fret) **aux transporteurs joueurs** pendant **{{fretPnj.delaiPublicationH}} heures**. C'est la principale source de missions : de vraies marchandises (farine, planches, carburant, lait...), avec une rémunération qui monte, par enchère, jusqu'au coût de revient du transporteur PNJ (voir la [bourse de fret](wiki:la-bourse-de-fret)), et une échéance confortable.

- Il faut le bon camion : citerne pour le carburant, citerne alimentaire pour le lait, benne pour le béton et le vrac, camion ordinaire pour le reste.
- Un lot trop gros pour votre camion ? Vous prenez ce qui tient, le reste reste proposé.
- Vous êtes payé par le négociant à la livraison (moins si vous êtes en retard).

## Les convois PNJ

Si personne ne prend un lot à temps, le **transporteur PNJ** de la ville de départ l'emmène en convoi. Rien n'est gratuit ni instantané :

- autant de camions que nécessaire, du bon type, loués (location et entretien : argent qui sort de l'économie) ;
- des chauffeurs payés aux habitants de la ville de départ ;
- du **carburant physique**, acheté sur le marché de la ville et brûlé pour l'aller ET le retour à vide (il garde un stock d'environ {{transporteursPnj.carburantStockHeures}} h de consommation ; sans carburant, le convoi attend) ;
- la même durée de trajet qu'un camion de joueur (pauses et repos compris).

Un convoi coûte donc exactement ce que coûteraient les mêmes camions à un joueur. Un transporteur joueur bien organisé (camion plein, retour chargé) fait mieux : c'est là qu'est sa marge.

## Où les voir ?

- Sur la fiche d'une ville (écran Carte) : son négociant, son transporteur, ses convois en route.
- Sur un marché : les infobulles du négociant indiquent sa source et son coût rendu.
