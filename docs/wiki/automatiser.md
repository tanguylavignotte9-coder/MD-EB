# Automatiser son entreprise

Dans MD$EB, **on gère, on ne clique pas**. Le monde tourne 24 h sur 24 : une boulangerie qui attend que vous soyez connecté pour acheter sa farine passera ses nuits à l'arrêt. Les **règles automatiques** (ordres permanents) font le travail répétitif à votre place.

Écran **Entreprises** → une entreprise → « Règles ». Jusqu'à {{entreprises.reglesMaxParEntreprise}} règles par entreprise ; chacune s'active ou se met en pause d'un geste. Les règles sont évaluées à chaque pas de {{temps.pasMinutes}} minutes, après les habitants et les producteurs.

## Maintenir un stock (achat)

> « Maintenir 40 sacs de farine dans la boulangerie de Paris, en payant au plus 9,00 € le sac. »

Si le stock est sous la cible, la règle achète ce qui manque sur le marché de la ville, à un prix **au plus égal** au maximum. Elle paie le prix des vendeurs, jamais plus : l'ordre est retiré au pas suivant, avant que les producteurs ne remettent en vente. Elle s'arrête si la place ou la trésorerie manquent.

## Écouler un stock (vente)

> « Vendre le pain de la boulangerie au-delà de 20 kg, un centime sous la concurrence, jamais sous 2,40 €. »

Tout ce qui dépasse le **stock à garder** est mis en vente :

- **prix fixe** : au prix indiqué ;
- **aligné** : un centime sous le meilleur vendeur concurrent, sans descendre sous le prix minimum.

## Réapprovisionner un site (transfert)

> « Si la boulangerie a moins de 10 sacs de farine, la remonter à 60 depuis l'entrepôt. »

Entre deux sites de la **même ville**. Entre deux villes, utilisez une **navette** ([Le transport](wiki:le-transport)).

## La règle anti-accaparement

Un joueur ne peut pas acheter, sur un marché, plus de **{{pct:entreprises.antiAccaparementPartDemande}} de la demande quotidienne** de la ville pour ce produit (au moins {{entreprises.antiAccaparementPlancher}} unités) par jour, **toutes ses entreprises ensemble**. Fonder plusieurs entreprises ne permet donc pas de contourner la limite, et un joueur très riche ne peut pas vider durablement un marché pour faire monter les prix.

## Les notifications

Le jeu vous prévient, dans l'application, quand :

- un camion arrive, une navette est bloquée ;
- un de vos ordres (passé à la main) est exécuté ;
- un site s'arrête (et pourquoi) ;
- des travaux se terminent ;
- la trésorerie devient basse, ou l'entreprise entre en cessation d'activité.

La cloche en haut de l'écran indique les notifications non lues.

## En cas de cessation d'activité

Les règles sont suspendues. Voir [Fonder une entreprise](wiki:fonder-une-entreprise).
