# L'électricité

Depuis la version 0.4, l'électricité est un **produit comme les autres** : elle est fabriquée par des centrales, transportée par un réseau et payée par ceux qui la consomment. Elle a pourtant deux particularités : **elle ne se stocke pas** et **elle ne voyage pas en camion**.

## Qui la produit ?

- Les **centrales installées** : nucléaires (combustible : uranium), barrages, parcs solaires et centrales au charbon.
- Les **centrales des joueurs** : un parc solaire ou une centrale hydraulique (voir les [sites](wiki:sites)).

## Le réseau

Chaque fois qu'un site, un établissement ou les habitants tirent de l'électricité, le réseau appelle les centrales dans cet ordre :

1. d'abord celles des **joueurs** : elles vendent tout ce qu'elles produisent ;
2. puis les autres centrales, **de la moins chère à la plus chère** (soleil et barrages, nucléaire, puis charbon aux heures de pointe).

Il faut produire un peu plus que ce qui est livré : **{{pct:reseau.pertes}}** se perdent dans les lignes.

Chaque ville a un **raccordement** limité ({{reseau.raccordementFacteur}} fois sa consommation moyenne). Si une ville tire trop, ou si les centrales manquent de puissance (centrale à l'arrêt, sécheresse, nuit sans vent...), le réseau **déleste** : on reçoit moins que demandé. Un site délesté produit moins ; son infobulle le dit.

## Le prix

- **Prix de gros** : le coût de la centrale la plus chère appelée pendant l'heure précédente, plus {{pct:reseau.marge}} de marge. Aux heures de pointe d'un soir d'hiver, les centrales au charbon tournent : le prix monte.
- **Prix rendu** (ce que tout le monde paie) = prix de gros ÷ (1 − pertes) + **acheminement** ({{eur:reseau.acheminement}} par MWh, versé aux habitants de la ville pour les lignes).

Le marché « Électricité » de chaque ville affiche ce prix et les quantités tirées. On n'y passe pas d'ordre : on est raccordé, on ne négocie pas.

## Qui la consomme ?

- chaque **site de production**, selon sa recette (par exemple, une aciérie électrique consomme beaucoup) ;
- chaque **entrepôt** et **réserve** (froid, ventilation, éclairage), selon le volume occupé ;
- les **établissements installés** et les comptoirs de négoce, exactement comme les joueurs ;
- les **habitants** (éclairage, chauffage d'appoint) : c'est un produit essentiel, mais quand il est très cher ils coupent l'appoint.

Le coût de l'électricité apparaît dans le coût de revient de chaque site (survolez-le).

## Produire de l'électricité

Un parc solaire produit le jour (davantage l'été) et rien la nuit ; une centrale hydraulique produit davantage au printemps (fonte des neiges). Chaque MWh est payé au prix de gros de l'heure. Voir aussi [Les saisons](wiki:les-saisons).
