# Les concurrents

Vous n'êtes pas seuls à entreprendre : des **investisseurs locaux** fondent eux aussi des entreprises quand une activité leur paraît rentable. Elles sont dirigées par « les investisseurs de » leur ville ; on les trouve dans l'[annuaire](#/annuaire) et dans le [classement](#/classement) des entreprises.

## Les mêmes règles que vous

Une entreprise concurrente est une entreprise comme la vôtre : capital (apporté par l'épargne des habitants de sa ville), emplacement loué, travaux, employés payés, achats sur le marché avec le même plafond anti-accaparement, loyers, comptabilité, découvert, cessation et liquidation. **Aucun avantage caché** : elle ne crée pas d'argent, ne voit pas vos ordres et ne triche pas sur les prix.

## Quand en apparaît-il un ?

Une fois par jour, à {{concurrents.heureExamen}} h, les investisseurs regardent les villes :

- ils estiment la **marge** d'un site (prix du produit − intrants au prix du marché − salaires, énergie et loyer) ; il faut au moins **{{pct:concurrents.margeMin}}** ;
- ils ne s'installent que s'il reste au moins **{{concurrents.emplacementsLibresMin}} emplacements libres** du même genre pour les joueurs après eux ;
- ils n'apportent pas plus de **{{pct:concurrents.partEpargneMax}}** de l'épargne des habitants ;
- au plus **{{concurrents.max}} concurrents** dans le monde, **{{concurrents.maxParVille}} par ville**, **{{concurrents.maxParType}} du même type** de site, et un nouveau au plus tous les **{{concurrents.joursEntreCreations}} jours** ;
- jamais pendant les {{evenements.joursCalmeDebut}} premiers jours d'un monde neuf.

Ils emploient au plus {{pct:concurrents.partEffectifMax}} de l'effectif maximum de leur site. L'événement « Ouverture d'une usine » en fait aussi venir un dans une ville précise.

## Et s'ils perdent de l'argent ?

Après {{concurrents.joursAvantBilan}} jours d'existence, un concurrent dont le résultat des {{concurrents.joursPertesBilan}} derniers jours est inférieur à {{pct:concurrents.seuilRetrait}} de son capital **se retire** : il est liquidé comme n'importe quelle entreprise, et ses emplacements redeviennent libres. Un concurrent qui gagne bien verse des dividendes aux habitants de sa ville.

Autrement dit : si vous tenez un marché avec de bons prix, aucun concurrent ne viendra ; si vous laissez une marge énorme sur la table, quelqu'un viendra la prendre.

Voir aussi : [Les événements](wiki:les-evenements), [La faillite](wiki:la-faillite).
