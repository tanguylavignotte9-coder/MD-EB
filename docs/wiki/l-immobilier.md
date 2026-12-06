# L'immobilier

Une marchandise est toujours **quelque part** : dans un site, dans un véhicule. Pour avoir un site, il faut d'abord un **emplacement**.

## Des emplacements en nombre limité

Chaque ville propose un nombre limité d'emplacements, de deux tailles :

- **Local** (environ 300 m² en ville) : boulangerie, menuiserie, réserve ;
- **Terrain** (environ 1 hectare en zone d'activités) : moulin, ferme, scierie, raffinerie, entrepôt, dépôt de véhicules...

Les grandes villes en ont davantage. Quand tous sont pris, il faut attendre qu'un joueur en libère un. La liste est dans l'écran **Entreprises** → « Immobilier », ville par ville ; la **Carte** indique combien il en reste.

## Acheter ou louer

| | Achat | Location |
|---|---|---|
| Ce que ça coûte | le prix d'achat, une fois | un loyer, payé en continu |
| Comptabilité | un actif (terrain), non amorti | une charge de chaque jour |
| Pour s'en aller | revendre l'emplacement, à un repreneur professionnel ou à un joueur ([Revendre ses biens](wiki:revendre-ses-biens)) | libérer l'emplacement (site vide) |

Le prix dépend de la ville : **prix de base × (habitants ÷ {{immobilier.populationReference}})^{{immobilier.exposantTaille}} × niveau de revenu de la ville × situation de l'emplacement** (un facteur propre à chaque emplacement, tiré une fois pour toutes entre {{immobilier.variationMin}} et {{immobilier.variationMin}} + {{immobilier.variationAmplitude}}). Survolez un prix pour le calcul.

L'argent de l'achat et des loyers va aux **habitants de la ville** (les propriétaires) : il ne disparaît pas, il fait vivre la ville.

## Aménager un site

Sur un emplacement, vous aménagez **un site**, d'un des types de la liste [Les sites](wiki:sites) :

- des **sites de production**, un par étape de chacune des {{structure.filieres}} filières ([Produire](wiki:produire)) ;
- des **entrepôts** et **réserves** pour stocker ;
- un **dépôt de véhicules** (plein en priorité, entretien moins cher).

Les travaux coûtent de l'argent (payé à des fournisseurs hors du jeu : il sort de l'économie) et prennent du **temps réel** : de 12 heures pour une réserve à une semaine pour une raffinerie. Pendant les travaux, le site n'existe pas encore : impossible d'y livrer quoi que ce soit.

Certains sites ne s'installent que dans les villes qui ont l'atout nécessaire (blé, forêt, port, raffinerie).

## Le stockage

Chaque site a un **volume** (en m³). Chaque produit occupe une place qui dépend de sa nature (un sac de farine de 25 kg : 0,04 m³ ; un meuble : 0,6 m³...). Un achat ou une livraison qui ne tient pas est refusé : la place est **réservée** dès que l'ordre d'achat est passé.

Les entrepôts, réserves et dépôts paient une **énergie de stockage** par m³ occupé et par jour.

Voir aussi : [Fonder une entreprise](wiki:fonder-une-entreprise), [Les employés et les salaires](wiki:les-employes).
