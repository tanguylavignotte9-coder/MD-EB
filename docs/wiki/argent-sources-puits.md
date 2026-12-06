# L'argent : sources et puits

Dans MD$EB, **l'argent ne peut pas apparaître ni disparaître sans raison**. Toute création (une **source**) et toute destruction (un **puits**) est enregistrée dans un grand livre. Tout le reste n'est qu'un transfert entre acteurs (salaires, achats, dividendes...).

On peut donc toujours vérifier, au centime près :

> masse monétaire = total des sources − total des puits

Le tableau de bord affiche cette égalité ; si un écart apparaissait, un avertissement le signalerait.

## Les sources

| Source | Explication |
|---|---|
| Dotation initiale | l'argent présent à la création du monde (épargne des habitants, trésorerie des entreprises installées) |
| Capital de départ des joueurs | versé à chaque nouvel inscrit |
| Revenus extérieurs des habitants | les revenus des secteurs que le jeu ne simule pas |

## Les puits

| Puits | Explication |
|---|---|
| Dépenses hors filières | les habitants dépensent l'épargne qui dépasse leur épargne de référence |
| Importations | ce qui est payé hors du jeu : pétrole brut, grains et grumes achetés à l'extérieur, transport |
| Accise sur les carburants | 90 € par hectolitre, prélevés par l'État |
| Taxe sur les transactions | prélevée sur chaque échange, côté acheteur et côté vendeur |

## Les transferts internes (pour information)

- **Salaires** : les producteurs paient les habitants de leur ville pour chaque unité produite.
- **Achats des habitants** : les habitants paient les producteurs.
- **Dividendes** : un établissement ou un comptoir qui a plus que sa trésorerie visée ({{producteurs.tresorerieJours}} jours de coûts pour un producteur) reverse le surplus aux habitants.
- **Recapitalisations** : un établissement ou un comptoir presque à sec est renflouée par les habitants.

## Pourquoi l'économie ne s'emballe pas

- Les habitants ne gardent pas indéfiniment l'argent en trop : au-delà de leur épargne de référence, ils le dépensent hors filières. Leur épargne reste donc proche de cette référence.
- Les entreprises installées ne thésaurisent pas : elles reversent leurs surplus.
- Les prix des producteurs restent liés à leurs coûts.

Une simulation de 30 jours sans joueur est lancée par les tests automatiques : elle vérifie que les prix restent bornés et que la masse monétaire reste stable.

## Les réglages

Tous ces montants se règlent dans `regles/parametres.json` (section `argent`). Voir [Les paramètres de l'économie](wiki:parametres).
