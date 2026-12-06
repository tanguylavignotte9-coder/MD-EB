# Les entreprises PNJ et leurs tempéraments

Depuis la version 0.5, les établissements PNJ (moulins, scieries, raffineries, centrales, négociants, transporteurs...) sont de **vraies sociétés**. Chacune a une identité, un tempérament, une mémoire et une vie : elle grandit, s'use, investit, ferme, est reprise. Voir [le menu PNJ](#/pnj).

## Identité

Nom, **dirigeant·e fictif·ve**, ville d'origine, date de création et une courte histoire sont tirés au sort au début du monde, avec la graine du monde : *même monde, mêmes sociétés*. Une société regroupe un à trois sites d'un même métier dans des villes voisines.

## Les {{structure.temperaments}} tempéraments

Définis dans `regles/temperaments.json` (modifiables sans toucher au code). Ils influencent les **prix** (marge visée), les **stocks** (réserves), la **patience** avant de fermer un site qui perd de l'argent, le **délai** avant d'investir face à une pénurie, la **réaction** à un voisin et la **flotte** d'un transporteur :

| Tempérament | En bref |
|---|---|
| Prudent | gros stocks, marge confortable, n'investit qu'après une longue pénurie, ferme vite ce qui perd |
| Agressif sur les prix | marge faible, baisse ses prix chez lui dès qu'un nouveau concurrent arrive |
| Bâtisseur | investit tôt, agrandit dès que le site tourne à plein |
| Opportuniste | profite des rumeurs et des événements, change vite de ville |
| Local et fidèle | ne quitte pas sa région, noue des **ententes d'achats réservés** avec ses voisins |
| Spécialiste d'une filière | ne se développe que dans son métier |

## Mémoire et réactions

- **Un voisin s'installe** (un joueur ou un autre PNJ du même métier) : selon son tempérament, la société **baisse ses prix** dans la ville pendant quelques jours (jamais sous son coût de revient, et seulement tant que son stock est à sa cible : on ne casse pas ses prix pour des clients qu'on ne peut pas servir), se **constitue des réserves**, **cherche un autre marché** ou **s'allie** à un fournisseur (prix d'ami : {{pct:pnj.prixAmi}} du prix sur leurs échanges).
- **Elle se souvient** : une ville où elle a perdu de l'argent est évitée un moment.
- Les décisions marquantes (ouverture, agrandissement, fermeture, reprise, faillite) sont écrites dans le **journal** de la société et, pour les plus importantes, dans le [journal du monde](#/journal).

## Où s'installent-elles ?

Comme vous : sur de **vrais emplacements**. Chaque ville garde toujours {{pnj.reserveJoueursParTaille}} emplacements libres de chaque taille **réservés aux joueurs** : un PNJ ne peut pas les prendre. Au début du monde, on ajoute des **zones industrielles** pour que les joueurs aient toute la place. Ces zones ne sont pas gratuites : un établissement PNJ y paie le loyer de tous ses emplacements (autant que de sites de joueur de même capacité), au prix des emplacements de sa ville, versé aux habitants ; et il compte l'amortissement de sa construction dans son coût de revient. Mêmes coûts que vous.

## Investir, fermer, être repris

- **Investir** : une pénurie *durable* (satisfaction des habitants sous {{pct:pnj.tensionSatisfaction}} ou prix au-dessus de {{pnj.tensionPrix}} fois le prix de départ) pousse une société à ouvrir un **chantier** : les matériaux sont achetés sur le marché de la ville, livrés, puis les travaux durent le temps indiqué. Les habitants de la ville apportent le capital. Rien n'est créé de rien.
- **S'agrandir** : un site qui tourne à plein depuis des jours **et gagne de l'argent** (marge d'au moins {{pct:pnj.extensionMargeMin}}, aucune perte récente) s'agrandit. Un site saturé qui vend à perte ne s'agrandit pas : produire plus perdrait plus.
- **Fermer** : un site qui perd de l'argent trop longtemps est fermé : il vend son stock, puis est **proposé d'occasion** (prix = valeur nette décotée) sur l'écran *Occasion* — où **vous** pouvez le racheter — ou démoli.
- **Reprendre** : un site abandonné n'est repris par une société que si le pays manque du produit **et** si le site gagnerait de l'argent aux prix du jour (marge attendue d'au moins {{pct:pnj.repriseMargeMin}}, intrants comptés). Le repreneur repart de zéro : il n'hérite pas des compteurs de l'ancien exploitant (jours à plein, jours de perte). Le dernier site d'un produit, lui, ne ferme jamais : des investisseurs le **renflouent** (compté à part, ce n'est pas une reprise).
- **Faillite** : une société sans site disparaît ; ses sites repris par une autre société ou un joueur gardent leur usure.
- **Sécurité d'approvisionnement** : quand une filière s'effondre, un **négociant-importateur** passe par un port, ou des investisseurs reprennent un site abandonné. Jamais de marchandise tombée du ciel : l'importation se paie à l'étranger.

## Expliquer un prix PNJ

Survolez le prix de n'importe quel site d'une société : coût de revient, marge visée × tempérament, effet du stock, baisse ciblée éventuelle, plafonds. Voir [Lire une infobulle](wiki:lire-une-infobulle).

Voir aussi : [L'usure et l'entretien](wiki:l-usure-et-l-entretien), [Les flottes PNJ et le fret](wiki:les-flottes-pnj-et-le-fret), [Les concurrents](wiki:les-concurrents).
