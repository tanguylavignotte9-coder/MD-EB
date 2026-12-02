# La population

Chaque ville a des **habitants** (population municipale réelle, arrondie). Ils sont représentés par un seul acteur collectif par ville, qui achète les produits de consommation : **le pain, le carburant et les meubles**.

## Combien ils consomment

Pour chaque produit, le besoin est :

> habitants × besoin par habitant et par jour × profil de l'heure × profil du jour

| Produit | Besoin par habitant et par jour |
|---|---|
| Pain | 0,12 kg |
| Carburant | 0,015 hL (1,5 litre) |
| Meubles | 0,0015 meuble (environ un tous les deux ans) |

Les **profils** décrivent les rythmes de vie : beaucoup de pain le matin, du carburant aux heures de trajet, des meubles seulement quand les magasins sont ouverts (surtout le samedi, presque rien le dimanche). Sur une journée, le total est toujours égal au besoin journalier. Un peu de hasard (±5 %) s'y ajoute à chaque pas.

Les valeurs exactes sont dans les fiches des [produits](wiki:ressources).

## Combien ils acceptent de payer

Chaque produit a une **valeur perçue** : le prix qu'un habitant au pouvoir d'achat moyen juge normal. Le besoin est découpé en **tranches** :

| Pain | Part du besoin | Prix maximum |
|---|---|---|
| Essentiel | 60 % | 1,4 × valeur perçue |
| Normal | 30 % | 1,1 × valeur perçue |
| Si c'est bon marché | 10 % | 0,85 × valeur perçue |

Chaque prix maximum est multiplié par le **pouvoir d'achat** de la ville. Les meubles ont des tranches plus serrées : c'est un achat qu'on reporte facilement si le prix monte.

## Le pouvoir d'achat

> pouvoir d'achat = racine carrée de (épargne des habitants ÷ épargne de référence), entre 0,6 et 1,4

L'**épargne de référence** vaut 20 € par habitant, multipliés par le niveau de revenu de la ville (Paris 1,3 ; Le Havre 0,85...). Des habitants plus riches que d'habitude acceptent de payer un peu plus ; plus pauvres, un peu moins.

## D'où vient leur argent, où va-t-il

- **Salaires** et **dividendes** versés par les producteurs PNJ de la ville ;
- **revenus extérieurs** : tout ce que le jeu ne simule pas (services, administrations...). C'est une **source** d'argent ;
- **dépenses hors filières** : logement, loisirs... Les habitants dépensent progressivement l'épargne qui dépasse leur épargne de référence. C'est un **puits** d'argent.

Voir [L'argent : sources et puits](wiki:argent-sources-puits).

## La satisfaction

Un besoin non satisfait (pas assez de marchandise, ou trop chère) est **perdu** : on ne mange pas deux fois plus le lendemain. Le **taux de satisfaction** de chaque produit (moyenne glissante sur quelques heures) indique la part du besoin réellement achetée. Une satisfaction basse signale une pénurie… ou une occasion pour un joueur de vendre.
