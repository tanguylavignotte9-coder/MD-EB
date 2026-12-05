# Fonder une entreprise

Dans MD$EB, on ne joue pas « en son nom propre » : on fonde des **entreprises**, et ce sont elles qui achètent, produisent, transportent et vendent.

## Votre fortune personnelle

À l'inscription, chaque joueur reçoit le **même capital de départ** ({{eur:argent.capitalDepartJoueur}} actuellement), quel que soit le moment où il arrive dans la partie. L'administrateur peut ajuster ce montant en cours de partie : les joueurs déjà inscrits qui ont reçu moins reçoivent alors la différence, pour que tout le monde reste à égalité.

Cet argent est votre **fortune personnelle**. Il ne sert à rien tant qu'il n'est pas investi dans une entreprise.

## Créer une entreprise

Écran **Entreprises** → « Fonder une entreprise ». Il faut :

- un **nom** (unique dans la partie) ;
- un **siège** (une ville : c'est surtout une indication, vos sites peuvent être partout) ;
- un **capital**, prélevé sur votre fortune personnelle (au moins {{eur:entreprises.capitalMinimum}}).

Vous pouvez avoir jusqu'à **{{entreprises.nombreMaxParJoueur}} entreprises** (voir [les paramètres](wiki:parametres)). Chacune a sa propre **trésorerie**, sa propre comptabilité, ses propres sites et véhicules. Une entreprise de boulangerie et une société de transport, par exemple.

## Apports et dividendes

- **Apport** : vous remettez de l'argent de votre fortune dans l'entreprise (le capital augmente).
- **Dividende** : l'entreprise vous reverse de l'argent. Uniquement si elle est active et sur sa trésorerie positive : on ne se verse pas de dividende avec le découvert de la banque.

## Le découvert

La banque accorde à chaque entreprise un **découvert** : la trésorerie peut descendre sous zéro jusqu'à **{{pct:entreprises.decouvertPartCapital}} du capital apporté** (au plus {{eur:entreprises.decouvertPlafond}}). Les intérêts ({{pct:entreprises.tauxDecouvertAn}} par an) sont prélevés en continu, tant que la trésorerie est négative.

Survolez la trésorerie d'une entreprise pour voir : solde, argent bloqué par vos ordres, découvert autorisé, montant utilisable.

## La cessation d'activité

Si la trésorerie passe **sous le découvert autorisé**, l'entreprise est en **cessation d'activité** :

- les salaires des employés et des chauffeurs sont suspendus (chômage technique) : les sites s'arrêtent ;
- les règles automatiques sont suspendues et plus aucun achat n'est possible ;
- les loyers, les locations de véhicules et les intérêts continuent de courir ;
- au bout de **{{entreprises.heuresAvantVentesForcees}} heures**, les stocks sont **mis en vente d'office**, une fois par heure, au prix de la meilleure demande du marché local.

Pour en sortir, il suffit de ramener la trésorerie au-dessus de zéro : par un **apport**, ou par des ventes. Vous êtes prévenu par une notification dès que la trésorerie devient basse.

Une entreprise qui reste trop longtemps en cessation de paiements est liquidée : voir [La faillite](wiki:la-faillite). Pour fermer volontairement une entreprise ou revendre ses biens : [Revendre ses biens](wiki:revendre-ses-biens).

Voir aussi : [L'immobilier](wiki:l-immobilier), [La comptabilité](wiki:la-comptabilite), [Ma première semaine](wiki:ma-premiere-semaine).
