# La bourse de fret

La bourse de fret met en relation des **expéditeurs**, qui ont quelque chose à faire transporter, et des **transporteurs**, qui ont des camions. Une société de transport peut vivre uniquement de la bourse de fret.

## Les offres

Chaque offre indique :

- la **marchandise** (nature, tonnage, volume) ;
- la ville de **départ** et la ville d'**arrivée**, avec la distance ;
- l'**échéance** : l'heure limite de livraison, et l'heure limite pour prendre l'offre en charge ;
- la **rémunération**.

## Qui publie des offres ?

- **Les habitants** (particuliers et petits commerces) : palettes, matériaux, colis, électroménager... Des offres apparaissent régulièrement, plus souvent dans les grandes villes. Elles sont **payées par les habitants de la ville d'arrivée** à la livraison : c'est un transfert, aucun argent n'est créé. Leur tarif est un forfait plus un prix à la tonne-kilomètre, plus élevé pour les petits lots, à ±20 % près selon l'expéditeur.
- **Les comptoirs de négoce** : ils font venir dans leur ville ce qu'ils revendent (farine, planches, carburant, lait...). Chaque lot vous est réservé pendant **{{fretPnj.delaiPublicationH}} heures** ; passé ce délai, le [transporteur](wiki:les-transporteurs) de la ville de départ l'emmène. Leur prix se forme par une **enchère montante** (voir plus bas).
- **Les joueurs** : une entreprise peut faire transporter un de ses produits d'un de ses sites vers un autre. La rémunération proposée est **bloquée sur sa trésorerie** dès la publication, et la marchandise est réservée. L'expéditeur reste propriétaire de la marchandise pendant le trajet.

## Le prix d'un lot de négociant : une enchère montante

Le comptoir sait ce que lui coûterait le transporteur de la ville de départ : c'est le **plafond** de l'enchère. Il correspond au coût de revient de ce transporteur pour ce lot :

- sa part d'un camion du bon type (un lot d'une demi-remorque paie la moitié du camion) ;
- l'aller **et le retour à vide** : carburant au cours du jour de la ville de départ, entretien, révision au kilomètre ;
- le chauffeur et l'amortissement du camion pendant les jours de route, divisés par {{pct:fretPnj.tauxUtilisation}} % (un camion attend aussi des chargements) ;
- le forfait de chargement ({{eur:fret.fixe}}) ;
- plus la marge du transporteur, {{pct:fretPnj.margeTransporteurPnj}} %. Une grève des transports relève ce plafond.

À la publication, le comptoir propose **{{pct:fretPnj.partDepartEnchere}} %** du plafond. Le prix monte ensuite régulièrement jusqu'au plafond, atteint à la fin des {{fretPnj.delaiPublicationH}} heures réservées aux joueurs. Le convoi du transporteur, lui, est payé au plafond. Vous prenez le lot **au prix du moment** : le prendre tout de suite, c'est gagner moins mais faire rouler son camion ; attendre, c'est gagner plus, au risque qu'un concurrent le prenne avant.

Conséquence : un petit lot ne paie que sa part d'un camion. Pour gagner de l'argent, il faut remplir ses camions, et ne pas coûter plus cher qu'un transporteur qui possède les siens.

## Prendre une offre

Il faut un véhicule **garé dans la ville de départ**, assez grand, et du bon type (citerne pour les liquides). En acceptant, la marchandise est chargée aussitôt ; vous pouvez partir dans la foulée.

À l'arrivée dans la ville de destination, la marchandise est livrée et vous êtes payé :

- **à l'heure** : la rémunération complète ;
- **en retard** : la moitié seulement.

Une offre non prise avant sa limite expire. Une offre de joueur peut être annulée tant que personne ne l'a prise (l'argent bloqué est rendu).

## Est-ce rentable ?

Comparez la rémunération au **coût du trajet** (carburant, entretien, chauffeur pendant le trajet — bouton « Estimer » de la Logistique) et n'oubliez pas le **retour** : un camion qui revient à vide coûte presque autant. Le bon transporteur enchaîne les offres et place ses camions là où elles apparaissent.

Voir aussi : [Le transport](wiki:le-transport).
