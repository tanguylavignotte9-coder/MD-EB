# Le classement

Menu *Classement*. Les joueurs sont classés selon cinq critères, mis à jour en continu :

- **Patrimoine** : fortune personnelle + trésorerie, stocks et biens de toutes vos entreprises.
- **Rendement** : patrimoine ÷ capital de départ reçu − 1 — ce que vous avez fait de votre mise.
- **Chiffre d'affaires (30 j)** : ventes et prestations de transport des 30 derniers jours clos.
- **Résultat (30 j)** : somme des résultats quotidiens de vos entreprises sur 30 jours.
- **Transport (30 j)** : prestations de fret livrées.

Seuls les joueurs sont classés ; toutes les entreprises (celles des joueurs, les usines, maisons de négoce, transporteurs et concurrents) apparaissent dans la liste des entreprises, par chiffre d'affaires des 30 derniers jours, et dans l'[annuaire](#/annuaire).

## Les stocks au prix « prudent »

Le bilan comptable compte les stocks à leur **coût d'achat**. Le patrimoine, lui, les compte à ce qu'on en tirerait **en les vendant tout de suite**, sans brader :

- le plus bas entre le **dernier cours** et la **meilleure offre d'achat** de la ville, moins la taxe ({{pct:argent.taxeTransaction}}) et une décote de liquidité de **{{pct:valorisation.decoteLiquidite}}** ;
- pour un produit que les habitants consomment (pain, carburant, meubles), les habitants sont des acheteurs permanents : dernier cours, moins la taxe et la décote de liquidité ;
- sans aucun acheteur : dernier cours moins **{{pct:valorisation.decoteSansAcheteur}}**.

Les biens (bâtiments, véhicules achetés) sont comptés à leur valeur nette comptable. Survolez votre patrimoine (Accueil) pour le détail.

## Le palmarès

Quand l'administrateur remet le monde à zéro, le podium de chaque critère est **archivé** et reste visible dans le classement, partie après partie.

## Les fiches publiques

Chaque entreprise a une fiche publique : dirigeant, siège, ancienneté, activités, villes, taille. **Rien de confidentiel** : ni trésorerie, ni marges, ni clients.
