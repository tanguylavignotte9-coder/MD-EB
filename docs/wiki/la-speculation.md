# La spéculation

Spéculer, c'est **acheter, stocker, puis revendre plus tard ou ailleurs** — plus cher. C'est un métier à part entière dans MD$EB, plus risqué que la production ou le transport, mais qui peut rapporter autant ou davantage.

## Ce qu'il faut

- Une entreprise et un **lieu de stockage** : une [réserve](wiki:sites/reserve) (local) ou un [entrepôt](wiki:sites/entrepot) (terrain). Les marchandises ne flottent pas dans les airs.
- De la **trésorerie** : votre stock immobilise votre argent.
- De l'**information** : le [journal](#/journal), les rumeurs, les fiches des [événements](wiki:evenements) et le calendrier des [saisons](wiki:les-saisons).

## Où est la marge ?

1. **Les événements** : une rumeur de mauvaise récolte, de pénurie ou d'envolée du pétrole annonce une hausse. Achetez **avant** (sur la rumeur), revendez **pendant** la crise. Si la rumeur est démentie, vous revendez à peu près au prix d'achat, moins les frais.
2. **Les saisons** : les céréales sont moins chères après la moisson qu'au printemps ; le carburant plus demandé l'hiver. Le gain est plus lent, mais prévisible.
3. **Les écarts entre villes** : acheter là où c'est abondant, faire transporter, vendre là où ça manque (voir [La bourse de fret](wiki:la-bourse-de-fret)).
4. **Les à-coups du marché** : un gros vendeur pressé fait baisser un prix quelques heures ; un acheteur patient en profite.

## Ce que ça coûte (et les limites)

- Le **loyer** du local et l'**énergie** du stockage, chaque jour (voir la fiche du site).
- La **taxe sur les transactions** : {{pct:argent.taxeTransaction}} à l'achat **et** à la vente.
- La **péremption** des produits frais (le pain se perd vite : ne le stockez pas).
- **Plafond anti-accaparement** : un joueur (toutes ses entreprises ensemble) n'achète pas plus de **{{pct:entreprises.antiAccaparementPartDemande}} de la demande quotidienne** d'un produit dans une ville par jour (au moins {{entreprises.antiAccaparementPlancher}} unités). On ne peut donc pas vider un marché ni créer une pénurie artificielle. Le formulaire d'achat affiche ce qu'il vous reste.
- Vos **ordres de vente** ne croisent jamais vos propres ordres d'achat (pas d'échange avec soi-même).

## Le risque

Le prix peut baisser au lieu de monter, la rumeur peut être fausse, un concurrent peut vendre avant vous. Dans le [classement](wiki:le-classement), votre stock est compté au **prix prudent** (ce que vous en tireriez en le vendant tout de suite), pas au prix payé : une spéculation ratée se voit tout de suite.

Lors des essais de la version 0.3 (simulation de 90 jours, 20 joueurs simulés), un spéculateur qui joue les événements gagne **autant qu'un producteur ou un transporteur en moyenne, mais avec bien plus de hauts et de bas**.
