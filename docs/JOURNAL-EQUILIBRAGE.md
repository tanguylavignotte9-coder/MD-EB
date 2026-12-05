# Journal d'équilibrage

Registre de **chaque** changement d'équilibrage, dans l'ordre. Règle : une hypothèse = un changement ; l'effet attendu est écrit **avant** le passage, l'effet mesuré **après** (voir `docs/EQUILIBRAGE.md`). Un changement qui ne passe pas par un mécanisme réaliste (relever un chiffre pour masquer un manque) n'est pas accepté.

## Modèle d'entrée

```
### AAAA-MM-JJ — titre court
- Problème (rapport, objectif, diagnostic) :
- Cause supposée (mécanisme) :
- Changement (réglage, avant → après) :
- Effet attendu (chiffré) :
- Passages : référence `<id>` → essai `<id>` (même graines, même durée)
- Effet mesuré, effets de bord :
- Décision : reporté dans regles/ | abandonné | à creuser
```

## Registre

### 2026-12-05 — À creuser au prochain tour : délestage électrique à la pointe d'hiver

- **Constat** (démo de 5 jours, février, graines 1 et 2) : l'électricité de Limoges est servie à 88–92 %, sans aucune ligne saturée vers Limoges. Le délestage touche Limoges, Brest et Nice.
- **Ce n'est pas causé par le tour 1** : avant le tour, Limoges était déjà à 88–93 %, avec des lignes saturées.
- **Cause probable, à confirmer** :
  - à la pointe du soir de février, la production totale des centrales ne couvre pas la demande ;
  - le manque retombe toujours sur les dernières villes servies dans l'ordre du moteur (`regles.villes` : Limoges est la dernière).
- **Pistes** :
  - dimensionner le parc de centrales sur la pointe d'hiver ;
  - répartir un délestage national au prorata, plutôt que selon l'ordre des villes.
- **Mesure du banc** : instrumentation = 5,6 % du temps de calcul sur la démo (crochet des échanges 0,35 ms par pas) ; pas du moteur seul ≈ 7 ms. La hausse du pas, de 5,7 ms (P5) à 9,8 ms, ne vient donc pas surtout de l'instrumentation.

### 2026-12-05 — Robot transporteur : il jouait mal (correction du robot, pas une règle du jeu)

- **Constat** (« complet test 1 ») : un fourgon du robot de Paris a rapporté 26 k€ pour 142 k€ de coûts, dont 51 k€ de carburant pour 25,7 k€ de fret.
- **Cause** : après 6 h sans mission, le robot partait à vide vers la ville où le **total** des offres était le plus fort. Il ne vérifiait pas que ces offres tenaient dans le véhicule, qu'elles seraient encore ouvertes à son arrivée (les lots de négociant partent en convoi PNJ au bout de 4 h), qu'il pourrait les livrer à l'heure, ni que le trajet à vide était payé. Il gardait aussi des véhicules loués qui ne couvraient jamais leur location et leur chauffeur.
- **Correction** (`server/robots/metiers.js`) :
  - il ne part à vide que vers une offre qu'il peut prendre et livrer à l'heure, et qui paie le trajet à vide plus la mission (même couverture de coût de 1,5) ;
  - tous les 14 jours, un véhicule loué qui n'a pas couvert sa location et son chauffeur est rendu, s'il en reste un autre.
- **Mesure** (8 jours, graines 1 et 2, robots transporteurs à Paris, Rennes et Lyon, fourgon et semi-remorque, sans événement) :
  - carburant du fourgon : 1 000 à 1 130 € avant, pour 230 à 940 € de fret (perte sur le seul carburant) ; 50 à 420 € après, pour 180 à 1 270 € de fret ;
  - rendement des robots sur 8 jours : 0 à 3 % avant, 1,5 à 5,4 % après ;
  - sur 20 jours (graine 1), les fourgons sont rendus au premier bilan (J14) et les robots finissent à +5,6 % à +8,4 %.
- **Conséquence pour le banc** : le rendement des transporteurs du prochain passage n'est pas comparable à « complet test 1 ». Le robot jouait mal ; ce n'était pas le métier qui était peu rentable.
- **Robots exclus** : transport-paris et transport-rennes ne manquaient pas leur installation. Ils étaient ruinés en fin de passage, n'avaient plus de véhicule, et l'ancien jugement « à la fin » les excluait (biais du survivant). L'installation est maintenant jugée à la création du monde, pour chaque graine, avec la raison d'un échec. Un robot ruiné reste compté, avec sa perte.

### 2026-12-05 — Objectifs du banc : spéculateur et masse monétaire (décisions, pas de réglage du jeu)

- **Spéculateur** : il est jugé seulement dans les scénarios **avec événements** (`metiersAvecEvenements`). Sans événement, son rendement est mesuré et affiché, mais il n'est pas évalué. Raison : sans événement, la spéculation n'a pas d'objet. Dans « complet test 1 », il faisait échouer les objectifs « métiers » de la référence sans événement.
- **Masse monétaire** : l'objectif `masse.stabilite` est scindé en deux.
  - `masse.derive` : pente sur l'année ≤ 3 % par 90 jours.
  - `masse.saisonnalite` : amplitude des moyennes mensuelles ≤ 12 % de la moyenne de l'année.
  - L'écart à une référence de janvier n'est plus un critère : une saison régulière n'est pas une instabilité.
- Effet attendu : seuls les jugements changent, le monde simulé est le même. La comparaison avec « complet test 1 » signale ces objectifs comme « sans équivalent ».

### 2026-12-05 — Tour 1, cause A : démarrage instable (négociants sans stock « en route »)

- Problème (rapport « complet test 1 ») : J4–J6, des prix hors bornes (jusqu'à ×4,13 et ×2,62 le prix de départ) ; pire jour des essentiels 55,9 % (pain à Rennes).
- Cause (confirmée par le code et des essais de 7 jours, graines 1 à 5) : un négociant en régime a toujours environ 40 h de ventes **en route** (attente du lot 12 h + publication sur la bourse 4 h + marge de route 24 h). Dans un monde neuf, il n'a rien en route : au premier pas, **tous** les négociants commandent ces 40 h d'un coup. L'onde remonte les filières. Par exemple, l'élevage bovin de Limoges tourne à plein, le négociant de céréales est vide de h78 à h114, et l'élevage surenchérit jusqu'à ×3,2. Les ports, eux, partaient déjà avec ce stock.
- Changement (mécanisme, pas de réglage) : un négociant démarre comme un port, avec le stock visé plus les ventes pendant le délai d'acheminement (`server/moteur/distribution.js`, `creerDistributeur`). Un négociant créé en cours de partie part toujours de zéro : aucune marchandise n'est créée.
- Effet attendu (chiffré) :
  - sur 7 jours, graines 1 à 5, le pire prix reste sous ×1,25 (mesuré : ×1,25 au pire, contre ×4,13 avant) ;
  - aucun marché hors bornes J1–J7 ;
  - aucun essentiel sous 80 % (mesuré : pire jour ≥ 80 %, contre 55,9 %).
- Effet de bord à surveiller : une dérive résiduelle de +10 à +20 % sur quelques prix, parce que le coût réel des négociants dépasse les prix de départ dérivés. Elle ne sort pas des bornes.
- Passages : référence « complet test 1 » → essai « tour 1 - demarrage reseau pnj » (graines 1 à 5, 365 jours, à lancer sur le PC de jeu).
- Décision : reporté dans le moteur.

### 2026-12-05 — Tour 1, cause B : réseau de départ sous-dimensionné

- Problème : Bordeaux–Limoges et Le Havre–Rennes sont saturées dès J1, puis renforcées de 200 à 489 MW.
- Cause (confirmée) : la capacité de chaque ligne était calculée sur une estimation du flux « à la pointe de 19 h ». Cette estimation ne suivait pas l'ordre de mérite réel, où les usines sont servies avant les ménages et chaque ville prend la centrale la moins chère encore libre. Exemples d'écarts :
  - Bordeaux–Limoges : 0 MW estimé contre 445 MW mesurés ;
  - Le Havre–Rennes : 51 contre 231 ;
  - Limoges–Clermont : 273 contre 951.
- Changement :
  - `server/derivation.js` calcule maintenant le flux maximal de chaque ligne sur les 24 heures de chacun des 12 mois, en suivant la même répartition que le moteur (`fluxReferenceMW`). Les nouvelles estimations sont à ±15 % des flux mesurés.
  - `reseau.margeCapacite` passe de 3,4 à 2. L'ancienne marge compensait une mauvaise estimation ; avec la bonne, une marge de 2 couvre les pics de saison et les écarts restants (Bordeaux–Nantes 155 estimés contre environ 300 mesurés).
  - Les paramètres inutilisés `reseau.pointe` et `reseau.heurePointe` sont supprimés.
  - Le parc total passe de 7,76 à 7,40 millions de MW·km (−5 %).
- Effet attendu (chiffré) :
  - 0 ligne saturée à J1 (mesuré : 0 pas saturé sur les 33 lignes, sur 3 essais de 2 à 3 jours, en janvier et en juillet) ;
  - aucun renforcement les premiers jours ;
  - l'objectif « congestion hors événement » reste atteint.
- Décision : reporté dans `regles/` et dans la dérivation.

### 2026-12-05 — Tour 1, cause C : décisions des PNJ incohérentes

- Problème : la Verrerie de Paris est reprise à J343, agrandie à J350, fermée à J353, puis reprise à J356. Sur l'année : 21 fermetures et 16 reprises, hors fourchettes (1–15 et 0–10).
- Cause (confirmée par le code) :
  1. un site saturé s'agrandissait même s'il perdait de l'argent ;
  2. le compteur « jours à plein » de l'ancien exploitant passait au repreneur, d'où un agrandissement une semaine après la reprise ;
  3. une reprise ne dépendait que de la pénurie nationale, pas de la rentabilité du site aux prix du jour ;
  4. le renflouement du dernier site d'un produit était compté comme une reprise.
- Changement :
  - extension seulement si `margeLisse ≥ pnj.extensionMargeMin` (nouveau, 0,03) et sans perte récente ;
  - reprise seulement si la marge attendue aux prix du jour, intrants compris, atteint `pnj.repriseMargeMin` (nouveau, 0,05) ;
  - les compteurs d'activité sont remis à zéro à la fermeture et à la reprise ;
  - les renflouements sont comptés à part (`stats.renflouements`).
- Effet attendu (chiffré) :
  - plus aucun cycle reprise → extension → fermeture en moins de 15 jours ;
  - fermetures sous 15 par an et reprises sous 10 par an (médiane) ;
  - les renflouements apparaissent à part dans le rapport.
- Décision : reporté dans `regles/` et dans le moteur.

### 2026-12-05 — V1 : stabilisation (aucun changement d'équilibrage)

- Aucune valeur modifiée : empreinte identique à la 0.6 (`5c95fba96ed98ae6`, `npm run empreinte`).
- Environ 75 constantes qui étaient écrites dans le code sont désormais dans `regles/parametres.json` (liste dans `docs/DECISIONS.md`, « Version 1.0 ») : elles deviennent **réglables au banc** (réglages d'essai, balayages). Pistes utiles pour la suite : lissages des négociants (`distribution.*`), seuils de vie des PNJ (`pnj.seuilInactivite`, `pnj.joursInactiviteFermeture`), trésoreries de départ (`transporteursPnj.tresorerieParRacineCentMilleHab`, `reseau.tresorerieInitiale`).

### 2026-12-05 — P6 : mise en place du banc (aucun changement d'équilibrage)

- Aucun réglage de `regles/` modifié. Création de `regles/objectifs-equilibrage.json` (les cibles).
- Bug corrigé (pas un réglage) : dans `server/robots-p5.js`, l'entretien des robots lisait `rb.etat.t` (toujours indéfini) au lieu de `rb.t` ; il était reprogrammé à chaque heure. Effet : les robots standard renouvellent maintenant leur entretien une fois par semaine comme prévu en P4 ; leurs résultats peuvent donc différer légèrement du rapport P5.
- Prochaine étape : passages **standard** et **référence sans événement** sur le PC de jeu (procédure dans `docs/EQUILIBRAGE.md`).

## Inventaire des « rustines » existantes

Des réglages ou mécanismes ajoutés pour **compenser** un effet plutôt que pour modéliser une cause. Ils ne sont pas forcément faux, mais chacun doit être revu : la cause qu'il compense est-elle traitée ? Le banc permet de les désactiver (réglage d'essai à 0, ou mécanisme décoché) pour mesurer ce qu'ils cachent.

| Rustine | Où | Cause compensée | Comment la mesurer au banc | Piste pour traiter la cause |
|---|---|---|---|---|
| **Accise reversée** aux habitants : 60 % de l'accise sur les carburants | `argent.partAcciseReversee` = 0,6 (P5, dettes de P4) | L'accise est un puits très fort (≈ 16,7 M€/jour mesurés au banc, contre ≈ 35,8 M€/jour de revenus des habitants) ; sans reversement la masse monétaire baisse durablement | Réglage d'essai `argent.partAcciseReversee` = 0 ; section « Masse monétaire » (sources et puits par mois) | Un État qui dépense ce qu'il prélève (services, salaires publics) au lieu d'un reversement fixe ; ou une accise plus proche du réel rapportée au prix |
| **Négociants de secours** : 20 % de la demande achetés directement par les distributeurs | `distribution.partSecours` = 0,2 (P5) | Une ville dont la production locale dépasse à peine la consommation se vide lors d'un creux (récolte saisonnière, site usé) : cas vu, Rennes sans céréales | Scénario « sans négociants de secours », ou balayage `distribution.partSecours` 0 ; 0,1 ; 0,2 | Des stocks de sécurité chez les producteurs et distributeurs (comportement réel), et des négociants de déficit qui anticipent la saison |
| **Stock cible des ports** : 96 h | `exterieur.stockCibleHeures` = 96 (retour P5) | Délai d'import de 72 h : avec moins, les ports se vident quand les négociants voisins se servent, et le carburant manque en aval | Balayage `exterieur.stockCibleHeures` 48 ; 96 ; 144 ; section « Approvisionnement » et diagnostics des négociants | Une commande qui tient compte de la demande des voisins et du délai (point de commande = consommation × délai + sécurité) |
| **Épargne de référence** : 2 000 € par habitant | `argent.epargneReferenceParHabitant` = 2000 (retour P5) | Niveau auquel les habitants dépensent « normalement » : fixe la masse monétaire d'équilibre | Balayage autour de la valeur ; masse et prix | Lier la consommation au revenu (flux) plutôt qu'à un stock d'épargne fixé |
| **Plafond du prix des essentiels** : coût × 1,07 | `producteurs.margeMaxEssentiels` = 0,07 (P5) | Le carburant se rationnait dans les ports : prix qui s'envolent avant que l'offre ne réagisse | Réglage d'essai à 1 (sans plafond utile) ; prix pendant/hors événement | Réaction plus rapide de l'offre (imports, négociants) plutôt qu'un plafond |
| **Plafond d'achat des matériaux PNJ** : 1,6 × le prix de départ | `pnj.plafondAchatMateriaux` (P5) | Spirale de prix du béton (900 000 € dans un essai) entre acheteurs PNJ et vendeurs qui s'alignent | Réglage d'essai élevé ; prix du béton, de l'acier | Des vendeurs dont le prix suit le coût et le stock, pas l'acheteur |
| **Coûts de construction réduits** (moulin, scierie, plasturgie, abattoir) | `sites.*.construction` (P3, P4) | Métiers fermés aux débutants (capital de départ < 100 000 €) | Objectif « entrée débutant par filière » | Des sites de petite taille, ou de la location, plutôt qu'un prix arbitraire |
| **Lots de fret PNJ gardés 4 h** au lieu de 24 h | `fret.gardeLotsPnjH` = 4 (P5, dettes de P4 ; paramètre depuis la V1) | Taille de l'état (sous 3 Mo) | Objectif « performance » | Purge par compaction : technique, sans effet sur l'économie |
| **Robots spéculateurs** : achat à 0,968 × la moyenne, revente ≥ 1,025 × (P5, « marges fines » ; 0,965 et 1,03 en P4) | `server/robots/metiers.js`, `SPECULATEUR_MOYENNE` | Rendre le métier comparable aux autres | — (concerne la mesure, pas le jeu) | À garder : c'est un joueur « prévoyant », pas une règle du jeu |
