# L'usure et l'entretien

Tout s'use : les **sites** (les vôtres comme ceux des autres entreprises, dépôts de négoce compris) et les **véhicules**. Les mêmes règles s'appliquent à tout le monde.

## Les sites

- L'**usure** va de 0 % (neuf) à 100 % (le site s'arrête). Elle monte chaque jour de {{pct:usure.parJourRepos}} % (le simple passage du temps) plus {{pct:usure.parJourActivite}} % × le taux d'utilisation du site, le tout × un facteur propre au type de site (une centrale nucléaire s'use bien plus lentement qu'une boulangerie).
- Jusqu'à {{pct:usure.seuilGene}} %, aucun effet. Au-delà, le **rendement** baisse en ligne droite jusqu'à {{pct:usure.rendementMin}} % de la capacité à 100 % d'usure ; puis le site s'arrête.
- Un **entretien** remet à neuf {{pct:usure.partEntretien}} % d'usure. Il consomme des **matériaux** (béton, acier, planches... la même liste que la construction) et de la **main-d'œuvre** payée aux habitants de la ville. Il y a donc une **demande permanente** de béton, d'acier et de planches.
- L'entretien est **automatique** dès {{pct:usure.seuilEntretienAuto}} % d'usure *si les matériaux sont dans le site*. Sinon le site attend (et s'use). Le bouton « Prévoir les matériaux » pose des règles d'achat qui les commandent pour vous ; l'infobulle de l'usure montre le détail du prochain entretien.

## Les véhicules

Voir [Le transport](wiki:le-transport) : l'usure fait grimper la consommation, la **révision** est obligatoire tous les {{flotte.vieKmRevisions}} fois l'intervalle du véhicule, le véhicule usé se revend moins cher. Les transporteurs des villes suivent les mêmes règles : voir [Les flottes et le fret](wiki:les-flottes-et-le-fret).

## Les autres entreprises

Ils **achètent leurs matériaux sur le marché** (un peu au-dessus du prix, jamais plus de {{pnj.plafondAchatMateriaux}} fois le prix de départ), paient la main-d'œuvre et, s'ils ne trouvent pas de matériaux ou d'argent, s'usent comme vous. Un site qui n'est plus entretenu ralentit puis s'arrête : un joueur qui fournit les matériaux de la ville fait donc de bonnes affaires.

Voir aussi : [Les entreprises et leur réputation](wiki:les-entreprises-et-leur-reputation), [Construire un site](wiki:construire-un-site), [Revendre ses biens](wiki:revendre-ses-biens).
