# Le réseau électrique et la congestion

Depuis la version 0.5 l'électricité voyage sur de **vraies lignes à haute tension** entre les villes (menu *Réseau*). Voir la carte : chaque ligne a une **capacité** (en MW), une **longueur**, une **usure**.

À la création du monde, chaque ligne est dimensionnée sur le **flux le plus fort qu'elle porte** au fil d'une année (chaque heure de chaque mois : usines, puis ménages, servis par les centrales les moins chères), multiplié par une marge de {{reseau.margeCapacite}}, avec un minimum de {{reseau.capaciteMinMW}} MW. Un monde neuf n'a donc pas de ligne saturée dès le premier jour.

## Comment ça circule

1. Chaque ville tire son électricité des centrales de l'**ordre de mérite** (la moins chère d'abord), **limité par la capacité des lignes** qui les relient.
2. Chaque ligne perd une part de l'énergie **proportionnelle à la distance** ({{pct:reseau.pertesParCentKm}} par centaine de kilomètres) ; la ville paie ces pertes.
3. Un **péage** (proportionnel à la distance, {{reseau.peageParMWhCentKm}} centimes le MWh par centaine de km) est versé à **Haute Tension de France**, le gestionnaire du réseau (une entreprise fictive). Il s'en sert pour **entretenir** les lignes (acier et béton achetés sur le marché de Paris) et **renforcer** les lignes saturées.

## La congestion

Quand une ligne est **saturée**, l'électricité bon marché ne passe plus : la région isolée doit utiliser ses propres centrales, plus chères, et **les prix de gros divergent** de part et d'autre. Sur la carte, la ligne passe à l'orange ; les villes du côté cher passent au rouge. Survolez une ville ou une ligne : l'infobulle explique l'écart.

La congestion se **résout** : le gestionnaire renforce les lignes saturées plusieurs jours de suite, ou la cause disparaît (fin d'un pic, centrale relancée).

## Pannes et travaux

Deux événements touchent une ligne : la **panne** (quelques heures à quelques jours, la ligne ne transporte presque rien) et les **travaux** (capacité réduite). Voir [Les événements](wiki:les-evenements). Pendant une panne, une région peut se retrouver coupée du reste et ses prix s'envolent.

## Et vous ?

Un joueur **producteur d'électricité** (parc solaire...) gagne le prix de la ville où il est branché : bien placé, côté « cher » d'une ligne saturée, il gagne plus. Le **financement d'un renforcement de ligne par les joueurs** contre une part du péage n'existe pas encore (idée pour plus tard).

Voir aussi : [L'électricité](wiki:l-electricite).
