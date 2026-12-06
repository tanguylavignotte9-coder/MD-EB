# Les flottes et le fret

Le transporteur d'une ville est une **vraie entreprise de transport** : il possède (ou loue) une **flotte**, a un **dépôt** dans sa ville, paie des **chauffeurs**, brûle du **carburant** acheté sur le marché de sa ville, fait réviser ses véhicules, les use et les **renouvelle** — avec les mêmes règles que vous.

## Une flotte « par groupes »

Les véhicules **identiques et du même âge** sont suivis ensemble : nombre, kilométrage moyen, usure moyenne. Les coûts (carburant, entretien, révision, amortissement), les durées et l'usure restent **exacts** : un groupe de 6 camions coûte six fois un camion.

- **Achat** : il achète quand les véhicules loués dépassent une part de ceux qu'il utilise (au plus {{flotte.achatMaxParJour}} véhicules par type et par jour). Une entreprise à la gestion prudente renouvelle tôt, une entreprise à la politique commerciale agressive garde ses véhicules longtemps.
- **Location** : en dépannage seulement, aux conditions des joueurs.
- **Révision** : dès que l'usure atteint {{pct:flotte.reviseSeuil}}, le véhicule part en révision (indisponible).
- **Renouvellement** : un véhicule garé qui a vécu une grande part de sa vie est remplacé par un neuf, et le vieux est **vendu d'occasion** — il apparaît sur l'écran [Occasion](#/occasion) : **vous pouvez acheter un camion d'occasion à un transporteur**, avec son kilométrage et son usure — ou mis à la ferraille.

## Le fret

Les lots des [comptoirs de négoce](wiki:les-entreprises-de-negoce) sont d'abord publiés **aux joueurs** ({{fretPnj.delaiPublicationH}} h réservées). Passé ce délai, les transporteurs les prennent et **se font concurrence** : le moins cher, à la bonne distance et avec un véhicule libre gagne le lot. Aucune entreprise ne sabote ni n'espionne : la concurrence est **purement économique**.

Voir aussi : [Les transporteurs](wiki:les-transporteurs), [La bourse de fret](wiki:la-bourse-de-fret), [L'usure et l'entretien](wiki:l-usure-et-l-entretien).
