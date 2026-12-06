# Les transporteurs

Dans MD$EB, **toute marchandise voyage vraiment** : quand Lyon mange du pain fait avec la farine d'un moulin de Paris, cette farine a fait le trajet dans un camion, qui a brûlé du carburant et payé un chauffeur.

## Qui expédie ?

Dans chaque ville qui consomme plus d'un produit qu'elle n'en fabrique, des [comptoirs de négoce](wiki:les-entreprises-de-negoce) :

1. achètent le produit dans une ville productrice ou un port, là où il revient le moins cher **transport compris** ;
2. l'expédient par lots d'un camion ;
3. le revendent sur le marché de leur ville, à leur coût complet (achat, transport, charges du dépôt) plus une marge de base de {{pct:distribution.marge}}.

## Les lots sur la bourse de fret

Chaque lot est d'abord proposé sur la [bourse de fret](wiki:la-bourse-de-fret) **aux transporteurs joueurs** pendant **{{fretPnj.delaiPublicationH}} heures**. C'est la principale source de missions : de vraies marchandises (farine, planches, carburant, lait...), avec une rémunération qui monte, par enchère, jusqu'au coût de revient du transporteur de la ville (voir la [bourse de fret](wiki:la-bourse-de-fret)), et une échéance confortable.

- Il faut le bon camion : citerne pour le carburant, citerne alimentaire pour le lait, benne pour le béton et le vrac, camion ordinaire pour le reste.
- Un lot trop gros pour votre camion ? Vous prenez ce qui tient, le reste reste proposé.
- Vous êtes payé par le comptoir à la livraison (moins si vous êtes en retard).

## Les convois

Si personne ne prend un lot à temps, le **transporteur** de la ville de départ (une [entreprise de transport](wiki:les-flottes-et-le-fret) avec sa flotte) l'emmène en convoi. Rien n'est gratuit ni instantané :

- autant de camions que nécessaire, du bon type ;
- des chauffeurs payés aux habitants de la ville de départ ;
- du **carburant physique**, acheté sur le marché de la ville et brûlé pour l'aller ET le retour à vide (il garde un stock d'environ {{transporteursPnj.carburantStockHeures}} h de consommation ; sans carburant, le convoi attend) ;
- la même durée de trajet qu'un camion de joueur (pauses et repos compris).

Un convoi coûte donc exactement ce que coûteraient les mêmes camions à un joueur. Un transporteur joueur bien organisé (camion plein, retour chargé) fait mieux : c'est là qu'est sa marge.

## Où les voir ?

- Sur la fiche d'une ville (écran Carte) : ses comptoirs de négoce, son transporteur, ses convois en route.
- Sur un marché : les infobulles d'un comptoir indiquent sa source, son coût complet et son prix.
- Dans l'[annuaire](#/annuaire) : les entreprises de transport et de négoce, leur réputation et leur journal.
