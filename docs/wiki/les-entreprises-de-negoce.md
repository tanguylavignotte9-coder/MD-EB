# Les entreprises de négoce

Une ville ne produit pas tout. Ce qui lui manque, des **maisons de négoce** le font venir d'ailleurs : elles achètent là où le produit est fait (ou dans un port), le font transporter et le revendent sur le marché de la ville. Ce sont des entreprises comme les autres, dans l'[annuaire](#/annuaire) : nom, dirigeant·e, siège, histoire, [réputation](wiki:les-entreprises-et-leur-reputation), comptes publiés et journal.

## Une maison, plusieurs comptoirs

Une entreprise de négoce tient plusieurs **comptoirs** dans sa ville, un par produit, d'une même famille : produits alimentaires, matériaux, énergie ou produits industriels (au plus {{negoce.comptoirsMaxParSociete}} comptoirs par maison). « Négoce agricole Faure » fait venir à Grenoble le fromage et la viande ; « Comptoir des matériaux Imbert » le béton et les planches.

## Un vrai dépôt

Chaque comptoir a son **dépôt** (une réserve ou un entrepôt) sur de vrais emplacements de la ville, assez grand pour son stock, la marchandise des camions en route et un camion de plus, avec une marge de {{pct:negoce.margeCapacite}}. Comme votre entrepôt, il :

- paie le **loyer** de ses emplacements aux habitants, des **frais fixes** et l'**électricité** de ce qu'il stocke ;
- **s'use** selon son remplissage et s'**entretient** (matériaux achetés en ville) ;
- compte l'**amortissement** de sa construction.

## Son prix

Survolez le prix d'un comptoir sur un marché ou sur son profil :

1. **marchandise rendue** : prix payé dans la ville d'origine + transport (moyenne des lots reçus) ;
2. **+ charges du dépôt** par unité vendue : c'est le **coût complet** ; le comptoir ne vend **jamais en dessous**, sauf s'il ferme et solde son stock ;
3. **× marge** : {{pct:distribution.marge}} de base, plus ou moins selon la réputation de la maison ;
4. **× stock** : plus son stock et sa marchandise en route sont bas, plus il monte son prix. Dépôt plein, il commande moins (il ne casse pas ses prix pour faire de la place).

Les lots partent sur la [bourse de fret](wiki:la-bourse-de-fret) : réservés aux joueurs {{fretPnj.delaiPublicationH}} h, puis emmenés par le [transporteur](wiki:les-transporteurs) de la ville de départ.

## Une vie d'entreprise

- **Gagner ou perdre** : un comptoir qui perd de l'argent trop longtemps (selon la patience de sa maison) **ferme** : son stock est soldé, puis son dépôt est proposé d'occasion {{pnj.offreSiteJours}} jours — vous pouvez le racheter — avant d'être démoli.
- **Grandir** : un dépôt plein qui gagne de l'argent **s'agrandit**.
- **Faillite** : une maison qui n'a plus de comptoir disparaît.
- **Saisir une affaire** : quand une ville paie un produit plus cher, depuis {{negoce.joursOpportunite}} jours au moins (plus ou moins selon la réputation), que ce qu'il coûterait rendu d'ailleurs, dépôt compris, avec au moins {{pct:negoce.margeOuverture}} de marge, une maison de la ville **ouvre un comptoir** — ou une nouvelle maison est fondée. Elle reprend de préférence un **dépôt fermé** de la ville (racheté et réaménagé, sans travaux) ; sinon elle construit, si les matériaux du chantier sont en vente dans la ville. Un chantier qui n'a toujours pas ses matériaux après {{negoce.chantierAbandonJours}} jours est abandonné.
- **Quand une usine ferme** : si le dernier producteur d'un produit ferme dans une ville, les maisons de négoce examinent l'affaire dès le lendemain. Le produit revient alors au prix réel du transport : un produit lourd venu de loin (le béton) coûte nettement plus cher qu'en sortie d'usine.

Le capital d'un nouveau comptoir vient de l'épargne des habitants de la ville (au plus {{pct:pnj.partEpargneMax}} de leur épargne) : aucun argent n'est créé.

## Et vous ?

Les maisons de négoce sont vos **concurrentes** : si vous vendez moins cher qu'elles, ce sont vos ventes qui passent ; si une ville manque d'un produit, la place est à prendre, pour elles comme pour vous. Elles sont aussi vos **clientes** : leurs lots font vivre les transporteurs joueurs.

Voir aussi : [Les entreprises et leur réputation](wiki:les-entreprises-et-leur-reputation), [Les transporteurs](wiki:les-transporteurs), [Origine des prix](wiki:origine-des-prix).
