# La faillite (et la fermeture)

## La cessation d'activité

Quand la trésorerie d'une entreprise passe **sous le découvert autorisé** ({{pct:entreprises.decouvertPartCapital}} du capital apporté, au plus {{eur:entreprises.decouvertPlafond}}), elle est en **cessation d'activité** : sites arrêtés, règles suspendues, achats impossibles. Vous êtes prévenu par une notification.

Pour repartir : un **apport** depuis votre fortune personnelle, ou des ventes, qui ramènent la trésorerie à zéro ou plus. Au bout de {{entreprises.heuresAvantVentesForcees}} h, des ventes forcées commencent.

## La liquidation

Après **{{faillite.heuresAvantLiquidation}} heures** de cessation sans redressement, l'entreprise est **liquidée**, dans cet ordre :

1. ordres, règles et offres de fret annulés ; la marchandise en route revient à son propriétaire ;
2. les **stocks** sont vendus au mieux sur le marché, jamais sous {{pct:faillite.prixPlancherLiquidation}} du dernier cours (le reste est perdu) ;
3. les **véhicules et terrains achetés** sont revendus à un repreneur professionnel (avec la décote expliquée dans [Revendre ses biens](wiki:revendre-ses-biens)) ; les **locations** sont rendues ;
4. les **dettes** sont remboursées : la banque (le découvert) d'abord avec la trésorerie, puis avec la **caution du dirigeant** (votre fortune personnelle), puis avec vos **autres entreprises** ;
5. ce qui ne peut pas être payé est **effacé par la banque** — c'est une perte bancaire, tracée dans les comptes du monde (catégorie « Dettes effacées par la banque ») ;
6. s'il reste de l'argent (boni de liquidation), il vous revient.

L'entreprise disparaît ; sa fiche reste dans les archives (les {{faillite.entreprisesFermeesGardees}} dernières) et le journal en parle.

## Fermer soi-même

Vous pouvez aussi **fermer une entreprise** qui va bien (écran *Occasion*, en recopiant son nom) : c'est la même liquidation, mais l'argent restant vous revient.

## Et après ?

Vous gardez votre compte, votre fortune restante et vos autres entreprises. Vous pouvez **refonder** une entreprise dès que vous avez le capital minimum ({{eur:entreprises.capitalMinimum}}), dans la limite de {{entreprises.nombreMaxParJoueur}} entreprises.
