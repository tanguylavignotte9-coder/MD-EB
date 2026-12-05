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

### 2026-12-05 — Bilan du tour 1 (passage « tour 1 - demarrage reseau pnj »)

Passage : beta, commit `a72135b`, complet, grille de robots, graines 1 à 5, 365 jours.

- **A — démarrage** : aucun marché hors bornes hors événement, sauf un cas (viande à Rennes, ×2,14 à J3). **Mais** le pire jour des essentiels hors événement est à 32,4 % sur 2 graines (55,9 % avant). Cause : un mauvais étiquetage, voir « Tour 2, 1.c ».
- **B — réseau** : la congestion hors événement dure 1 à 2 jours au pire, sans renfort. **Gardé.**
- **C — décisions des PNJ** : 4 fermetures et 2 reprises par an. **Gardé.** Une réserve : la Carrière de Grenoble, reprise à J304, a fermé à J360 après 35 jours de pertes. Voir « Tour 2, critère de reprise ».

### 2026-12-05 — Tour 2, 1.a : producteurs à −100 % (qualité de la mesure)

- **Problème** : des robots producteurs liquidés, à −100 %.
- **Cause établie** (chronologie des sites, essais de 8 jours) :
  - les chantiers se terminent ;
  - les sites restent ensuite « à l'arrêt, faute d'intrants » : l'intrant n'est vendu par personne dans la ville (pas de producteur, de négociant ni de port), et le robot n'achetait que sur place ;
  - erreur du robot en plus : il embauchait alors que son site était arrêté. Son stock de produits était bas parce qu'il ne produisait rien, pas parce que tout se vendait.
  - **Le jeu n'empêche rien** : un joueur compétent fait venir l'intrant par la route.
- **Correction du robot** (`server/robots/metiers.js`) :
  - un intrant absent de la ville est amené par la route depuis la ville la plus proche qui le vend, avec un véhicule loué le temps du trajet. Le robot achète à 1,08 × la meilleure offre, repart à 95 % du lot ou après 6 h, et décharge à son site ;
  - il n'embauche que si son site a produit hier au moins 90 % de sa capacité.
  - Vérifié en 8 jours : abattoirs de Paris, Lyon, Marseille et Lille (bétail de Dijon, Clermont, Toulouse), atelier d'électroménager de Paris (plastique du Havre), plasturgie de Lyon (pétrole de Marseille), cartonnerie, menuiserie et abattoir de Marseille. Tous produisent.
- **Cases « non viables »**, calculées à partir des règles avant de lancer le robot (`server/robots/viabilite.js`), exclues des objectifs et listées dans le rapport avec leur raison. Le critère : un intrant doit venir d'ailleurs **et** le résultat d'une journée est négatif aux prix de départ, transport compris.
  - Fromagerie : Paris (lait du Havre, 197 km en citerne alimentaire, 709 €/j de transport, −280 €/j), Lyon (Grenoble, 110 km, −123 €/j), Marseille (Grenoble, 305 km, plus les emballages, −431 €/j), Lille (Le Havre, 295 km, −364 €/j).
  - Chai : Paris (raisin et bouteilles de Reims, 145 km, −128 €/j), Marseille (Montpellier, 170 km, −95 €/j), Rennes (Bordeaux, 450 km, −231 €/j), Lille (Reims, 205 km, −94 €/j).
  - « Ressource naturelle absente » : le site ne peut pas s'installer. Exemples : pétrole à Paris, Lille et Rennes ; betterave à Lyon, Marseille et Rennes ; sable à Marseille et Rennes ; parc solaire hors de Marseille.
  - « Plus d'emplacement libre » : un artefact de la grille (12 producteurs par ville), pas une règle.
- **Rapport** : chaque robot liquidé a maintenant sa **chronologie** de site (jours de chantier, de production, d'arrêt et la raison de chaque arrêt de plus de 24 h, ravitaillements par la route).
- **Décision** : correction du robot (mesure), aucune règle du jeu modifiée.

### 2026-12-05 — Tour 2, 1.b : spéculateurs à 0,0 %

- **Constat** :
  - le spéculateur « moyenne » achète et revend (stocks de farine, de meubles, de planches) ;
  - le spéculateur « événements » ne pariait jamais sur le vin, le fromage, le béton, l'acier, le bétail ou le raisin : il ne suivait qu'une liste fixe de 6 produits ;
  - la médiane du métier valait 0 parce que la moitié des robots restait exactement à 0.
- **Correction du robot** : il suit tous les produits dont un événement (de tout type) annonce la hausse, dans la limite de sa réserve.
- **Mesure** : une rumeur de boom immobilier à Lyon déclenche un pari sur le béton, qui rapporte 4,5 k€ en 4 jours.
- **Décision** : correction du robot, aucune règle du jeu modifiée.

### 2026-12-05 — Tour 2, 1.c : pire jour des essentiels à 32,4 % « hors événement »

- **Cause** (mécanisme confirmé, essai de février) : un arrêt de centrale au Havre fait délester Nice (87–92 %), Brest (82–87 %) et Limoges (82–84 %). Le réseau est maillé et le moteur répartit la puissance sur toute la France, mais l'étiquetage ne comptait que le Havre et ses voisines comme touchées. Ces jours-là étaient donc étiquetés « hors événement », comme un défaut structurel.
- **Changement de l'étiquetage** (`server/banc/etiquetage.js`, nouvelle règle 4 bis, `propagation.electriciteNationale` = true dans `regles/objectifs-equilibrage.json`) : un événement qui touche l'électricité rend l'électricité et son aval « indirects » dans **toutes** les villes. Test ajouté.
- **Non établi ici** : le jour, la ville et le produit exacts du 32,4 %, faute des données du passage. Le rapport indique désormais le lieu du pire jour (produit, ville, jour, graine, événements en cours ailleurs).
- **Effet attendu** : le pire jour hors événement remonte au-dessus de 80 %, sauf défaut structurel réel, qui serait alors nommé.

### 2026-12-05 — Tour 2, A : transport trop rentable (+129 %/an)

- **Problème** : transporteurs à +129 %/an, homogène (cible 20–80 %). Le relèvement `fret.tarifTkmBase` 7 → 7,5 c/t·km de P4 était une rustine.
- **Cause confirmée** (code et essais de 10 jours) : la rémunération d'un lot de négociant était un barème fixe (forfait + t·km, majoré pour les petits lots) × un aléa de 0,85 à 1,2, sans lien avec ce que coûte le transport.
  - Les petits lots étaient surpayés : 0,66 à 1 €/t·km pour un fourgon, contre 0,10 pour une semi-remorque. Le plafond par le coût de revient les paie 0,62 à 0,84 × l'ancien barème.
  - Les lots à 1,2 d'aléa étaient choisis en premier.
  - Rien ne reliait le prix à la concurrence du convoi PNJ, qui part de toute façon au bout de 4 h.
- **Changement** (mécanisme ; `server/moteur/fret.js`, `convois.js`) : le prix se forme par **enchère montante**.
  - Plafond = coût de revient du transporteur PNJ de la ville de départ : sa part d'un camion du bon type qu'il possède, aller et retour à vide, carburant au cours du jour, entretien, révision, chauffeur et amortissement divisés par le taux d'utilisation, plus le forfait de chargement, × (1 + marge).
  - Le négociant propose d'abord une part du plafond, puis monte jusqu'au plafond à la fin de la réservation aux joueurs. Le convoi PNJ est payé au plafond, s'il reste au négociant de quoi payer.
  - L'aléa disparaît pour ces lots. Le barème `fret.tarif*` ne sert plus qu'à l'estimation de la dérivation et aux anciennes offres des habitants.
  - Nouveaux paramètres :

    | Paramètre | Valeur | Ce qu'il fixe |
    |---|---|---|
    | `fretPnj.partDepartEnchere` | 0,9 | Part du plafond proposée à la publication |
    | `fretPnj.margeTransporteurPnj` | 0,05 | Marge du transporteur PNJ |
    | `fretPnj.tauxUtilisation` | 0,75 | Le camion attend aussi des chargements |
- **Robot transporteur** : il compare le prix tout de suite et le prix à la dernière heure (immobilisation comprise), et attend seulement si c'est plus rentable à l'heure.
- **Mesures** (10 jours, transporteurs seuls, sans événement ; le 10 jours sous-estime l'année d'environ ×2 : l'ancien code donnait +65 %/an sur 10 jours contre +129 % sur le passage complet) :

  | Réglage | Robots (annualisé) | Convois PNJ, €/t·km payés par les négociants |
  |---|---|---|
  | Ancien barème | +65 %/an | 0,095 |
  | Départ 0,6, marge 0,10, sans taux d'utilisation | −89 à −132 %/an | 0,107 |
  | Départ 0,9, marge 0,05, sans taux d'utilisation | −19 à −66 %/an | 0,102 |
  | **Retenu** : départ 0,9, marge 0,05, utilisation 0,75 | **+2 %/an** (graine 1), **−9 %/an** (graine 2) | **0,107** |

  - Petits lots en fourgon : 0,57 à 0,94 €/t·km après le changement.
- **Effet sur les négociants** : ils paient environ **+12 %** par t·km pour les convois PNJ (9,3 M€ contre 8,3 M€ en 10 jours sur la graine 1). Leur transport suit maintenant le coût réel, ce qui pèse un peu sur leur prix de revente (coût rendu + marge).
- **Effet attendu sur le passage complet** : transporteurs entre 0 et +40 %/an (le 10 jours sous-estime). Si c'est sous 20 %, voir la cause suivante plutôt que de relever un chiffre.
- **Cause restante, non traitée** (pour le tour 3) : le transporteur PNJ ne paie son chauffeur que pendant les convois, et ses camions à l'arrêt ne lui coûtent rien, alors qu'un joueur paie location et chauffeur 24 h sur 24. Le taux d'utilisation en tient compte dans le prix, mais pas dans la comptabilité du PNJ. Un joueur qui loue (240 €/j la semi-remorque) contre un PNJ qui possède (amortissement 48 €/j) reste désavantagé ; un joueur riche qui achète ses camions ne l'est pas.

### 2026-12-05 — Tour 2, B : le béton perd (−7 % à −36 %) malgré une marge estimée de 11 à 20 %

Hypothèses vérifiées (code et essais de 8 à 12 jours à Paris et à Rennes, janvier, mars et août) :

| Hypothèse | Verdict | Ce qui l'établit |
|---|---|---|
| Volume réellement vendu | **Confirmée, c'est la cause principale** | Le béton suit le profil hebdomadaire « chantiers » : il ne se vend pas le week-end (5 % le samedi, 1 % le dimanche). Le robot jugeait ses invendus chaque soir : il licenciait le samedi et le dimanche, réembauchait lentement, et sa production tombait de 22 à 8–12 m³/jour. Ses salaires et son loyer se répartissaient alors sur moins de béton. L'estimation statique ne voit pas la semaine. |
| Plancher de vente du robot | **Confirmée** | Plancher = coût **complet** × 1,02 : sous le prix du PNJ, le robot gardait son stock au lieu de vendre au-dessus de son coût variable. Or ses salaires sont dus de toute façon. |
| Demande liée à la construction et à l'entretien | Infirmée | La demande des habitants (BTP) suffit : stock du robot proche de 0 en semaine. |
| Salaires fixes | Infirmée | Le joueur paie 25 €/m³ à 4 employés sur 6, le PNJ 30 €/m³. |
| Plafond d'achat des matériaux PNJ (1,6×) | Infirmée pour cette perte | Le prix du béton reste 0,8 à 1,1 × le prix de départ, loin du plafond. |
| Concurrence PNJ | **Confirmée, en partie** | Le prix du marché suit celui de la centrale PNJ, dont le coût ne compte **aucun loyer** (`derivation.definirEtablissement` : salaires, entretien, assurances, sans emplacement). Un joueur paie son terrain : 5 €/m³ à Paris, 2 €/m³ à Rennes, à pleine capacité. |

- **Changement** (robot, mesure) :
  - plancher de vente = coût **variable** (intrants, électricité, taxes) × 1,02 ;
  - un employé de moins seulement si l'invendu du soir dépasse 30 % d'une journée **et** si les ventes des 7 derniers jours sont restées sous 70 % de la capacité.
- **Mesure** (12 jours, mars) :
  - avant : la production tombait à 12–17 m³/jour, avec −46 €/jour de trésorerie à Paris ;
  - après : 5 employés et 22 m³/jour tenus, stock du week-end vendu le lundi, trésorerie +14 €/jour à Paris et +75 €/jour à Rennes.
- **Effet attendu** (passage complet) : béton entre −5 et +25 %/an selon le loyer de la ville (Paris le plus bas).
- **Non appliqué** : faire payer leur loyer aux établissements PNJ. Ce serait le plus petit changement réaliste côté jeu, mais il touche **toutes** les filières (le loyer vaut 0,1 à 14 % du prix selon le site et la ville). Proposé pour le tour 3.

### 2026-12-05 — Tour 2 : critère de reprise d'un site PNJ (remarque du tour 1, C)

- **Vérifié** : `societes.margeAttendue` juge une reprise au **dernier prix** du produit dans la ville. Or ce prix est souvent gonflé par la pénurie que la fermeture elle-même a créée. Il évalue les intrants au prix de référence et suppose toute la production vendue.
- La Carrière de Grenoble (reprise à J304, fermée à J360) correspond à ce cas. Les annexes du passage n'étaient pas disponibles pour le confirmer jour par jour.
- **Non corrigé** (tour 3). Piste : juger la reprise au prix moyen des semaines **avant** la fermeture (ou au prix qui couvre le coût du PNJ concurrent), pas au prix de pénurie.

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
| ~~Barème du fret relevé 7 → 7,5 c/t·km~~ (levée au tour 2 pour les lots des négociants) | `fret.tarifTkmBase` (P4) | Les transporteurs perdaient de l'argent à 7 | — | Traitée : le prix d'un lot de négociant se forme par enchère vers le coût de revient du transporteur PNJ. Le barème ne sert plus qu'à l'estimation de la dérivation (`derivation.fretUnitaire`, à aligner au tour 3) |
| **Taux d'utilisation des camions PNJ** dans le prix du fret | `fretPnj.tauxUtilisation` = 0,75 (tour 2) | Le transporteur PNJ ne paie ni chauffeur ni camion à l'arrêt, un joueur si | Balayage 0,6 ; 0,75 ; 1 | Une comptabilité du transporteur PNJ qui paie ses chauffeurs et ses camions en continu, comme un joueur |
| **Robots spéculateurs** : achat à 0,968 × la moyenne, revente ≥ 1,025 × (P5, « marges fines » ; 0,965 et 1,03 en P4) | `server/robots/metiers.js`, `SPECULATEUR_MOYENNE` | Rendre le métier comparable aux autres | — (concerne la mesure, pas le jeu) | À garder : c'est un joueur « prévoyant », pas une règle du jeu |
