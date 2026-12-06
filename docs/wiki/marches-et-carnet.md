# Les marchés et le carnet d'ordres

## Un marché par ville et par produit

Chaque ville a un marché pour chacun des produits : {{structure.villes}} villes × {{structure.produits}} produits = {{structure.marches}} marchés. Les marchés sont **indépendants** : le pain de Lyon n'est pas le pain de Paris : pour profiter d'un écart de prix entre deux villes, il faut transporter la marchandise soi-même ([Le transport](wiki:le-transport)) ou la confier à un transporteur ([La bourse de fret](wiki:la-bourse-de-fret)).

## Le carnet d'ordres

Le carnet d'ordres est la liste de tous ceux qui veulent acheter ou vendre, et à quel prix.

- **En haut, en rouge : les ordres de vente** (« je vends 500 kg à 2,90 € au minimum »). Le plus bas est la **meilleure offre de vente**.
- **En bas, en vert : les ordres d'achat** (« j'achète 200 kg à 2,70 € au maximum »). Le plus haut est la **meilleure demande d'achat**.
- Entre les deux, l'**écart** (le « spread ») : tant qu'il existe, personne n'échange.

Touchez une quantité pour voir **qui** est derrière : un producteur, un comptoir de négoce, les habitants, ou des joueurs.

## Passer un ordre

Vous indiquez : **acheter ou vendre**, une **quantité** et un **prix limite**.

- **Ordre d'achat** au prix limite P : vous achetez à P **ou moins**.
- **Ordre de vente** au prix limite P : vous vendez à P **ou plus**.

Dès que vous validez :

1. votre ordre est confronté au camp d'en face, du meilleur prix au moins bon ;
2. chaque échange se fait **au prix de l'ordre qui attendait déjà** dans le carnet. Si vous voulez acheter à 3,00 € et qu'un vendeur attend à 2,85 €, vous payez 2,85 € ;
3. ce qui n'a pas pu être échangé **reste dans le carnet** et attend une contrepartie. Vous pouvez l'annuler à tout moment.

À prix égal, le premier arrivé est servi en premier.

## Ce qui est bloqué

Pour ne jamais promettre ce qu'on n'a pas :

- un ordre d'achat **bloque l'argent** nécessaire (prix × quantité + taxe) ;
- un ordre de vente **bloque la marchandise**.

Annuler l'ordre libère tout. Si l'achat se fait moins cher que prévu, la différence est libérée aussi.

## La taxe sur les transactions

Chaque échange est taxé ({{pct:argent.taxeTransaction}} actuellement), **une fois côté acheteur et une fois côté vendeur**. Cet argent est détruit (c'est un « puits », voir [L'argent : sources et puits](wiki:argent-sources-puits)).

## Les autres acteurs

- Les **producteurs** (usines, fermes, centrales) vendent leur production et achètent leurs intrants (un moulin achète des céréales, une boulangerie de la farine...).
- Les **habitants** achètent pain, carburant et meubles.

Ils retirent et replacent leurs ordres à chaque pas de {{temps.pasMinutes}} minutes. Entre deux pas, leurs ordres restent dans le carnet : **vous pouvez vendre directement aux habitants** si votre prix est meilleur que celui des producteurs !

## Le graphique et les derniers échanges

Le graphique montre le **cours de clôture de chaque heure** (le prix du dernier échange de l'heure) et, en gris, les **volumes** échangés. Le prix affiché pour un marché est toujours celui du **dernier échange**.

Voir aussi : [D'où viennent les prix](wiki:origine-des-prix).
