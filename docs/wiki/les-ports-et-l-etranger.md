# Les ports et l'étranger

La France de MD$EB n'est pas une île : elle importe du pétrole, du charbon, de l'uranium, du minerai, et exporte du vin, du fromage, des céréales... Mais **rien n'entre ni ne sort ailleurs que par un port ou un poste frontière**.

## Les portes

- **Ports** : {{exterieur.delaiPortH}} h de délai (un bateau) — Le Havre, Nantes, Bordeaux, Marseille, Dunkerque, Brest.
- **Postes frontière** : {{exterieur.delaiFrontiereH}} h de délai (un camion étranger) — Lille, Strasbourg, Metz, Nice.

Chaque porte a son importateur-exportateur, qui ne fait que deux choses.

## Importer

Il commande à l'étranger au **prix mondial** × le cours mondial du moment × (1 + {{pct:exterieur.fraisImport}} de frais). L'argent sort de l'économie (puits « importations »). La marchandise arrive après le délai, puis elle est vendue sur le marché de la ville :

- les produits importés **en masse** (pétrole brut, charbon, uranium, une partie du minerai) sont vendus au prix de revient + {{pct:exterieur.margeImport}} ;
- les autres (planches, acier, meubles, électroménager...) ne sont importés qu'en **petite quantité de sécurité**, vendue plus cher (+{{pct:exterieur.margeSecurite}}). Ils plafonnent les prix intérieurs en cas de pénurie, sans concurrencer les producteurs français en temps normal.

## Exporter

Il achète sur le marché de la ville au prix mondial − {{pct:exterieur.fraisExport}} de frais, dans une limite par jour. La marchandise quitte le pays et l'argent de l'étranger entre dans l'économie (source « exportations »). C'est un **prix plancher** pour les producteurs français : si le vin est bradé à Bordeaux, l'étranger l'achète.

## Pour les joueurs

- Acheter à l'importateur d'un port et revendre à l'intérieur (en transportant soi-même) : une activité de négoce à part entière.
- Vendre sa production à l'exportateur quand le marché intérieur est saturé.
- Une **grève des dockers** bloque un port : rien n'entre, rien ne sort. Les prix montent dans l'arrière-pays... c'est une [rumeur](wiki:les-evenements) à surveiller.

Les prix mondiaux de chaque produit sont sur sa fiche (par exemple [le pétrole brut](wiki:ressources/petrole)).
