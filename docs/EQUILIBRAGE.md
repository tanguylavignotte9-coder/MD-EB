# Banc d'équilibrage — mode d'emploi et méthode

Le banc fait tourner **le même moteur que le jeu**, en accéléré, sur plusieurs graines et plusieurs scénarios en parallèle, puis écrit un **rapport** qui dit quels objectifs sont atteints, lesquels ne le sont pas, et **pourquoi** (diagnostic). Il ne corrige rien : c'est vous qui décidez d'un changement, puis le banc vérifie qu'il a produit l'effet annoncé.

Il ne touche jamais à la partie (`data/`), aux sauvegardes (`backups/`) ni aux règles (`regles/`) : il lit `regles/` et n'écrit que dans `equilibrage/`. Il peut tourner pendant que le serveur du jeu tourne (il le ralentit : laissez des cœurs libres).

## Lancer

- **Interface** : double-cliquer sur **`banc.bat`**. Il vérifie Node.js (le télécharge dans `tools\` s'il manque, comme `start.bat`), démarre un petit serveur sur `http://127.0.0.1:3210` (ou le port libre suivant ; jamais accessible par le tunnel ni depuis un autre appareil) et ouvre le navigateur. Pour arrêter : **Quitter le banc** dans la page, ou Ctrl+C dans la fenêtre.
- **Ligne de commande** :
  - `node scripts/banc.js --prereglage rapide` (ou `standard`, `complet`, `reference`, `demo`) ;
  - `node scripts/banc.js --config equilibrage/configs/ma-config.json` ;
  - options : `--valider` (vérifie et estime la durée, sans lancer), `--coeurs N`, `--serie`, `--comparer <id>` ou `--comparer aucun`, `--nom`, `--note` ; Ctrl+C arrête proprement.
  - `npm run banc -- --prereglage rapide` fait la même chose.

Les résultats vont dans `equilibrage/rapports/<date>-<heure>-<nom>/` : `RAPPORT.md` (moins de 100 Ko), `donnees.json` (tout le détail), `config.json` (la configuration exacte, pour refaire le passage), `annexes/diagnostics.md` et `annexes/simulation-*.json`. Ces dossiers ne sont pas versionnés.

## Les trois écrans

1. **Configurer** — partir d'un préréglage, d'une configuration enregistrée, de celle d'un passage précédent ou d'un **bloc collé** (« Coller une configuration ») ; tout régler (voir ci-dessous) ; la vérification et l'**estimation de durée** se mettent à jour à chaque changement ; **Lancer** ; **Enregistrer la configuration** (dans `equilibrage/configs/`). Les objectifs sont affichés en lecture seule.
2. **Suivre** — avancement global (jours simulés, écoulé, temps restant, vitesse totale et par cœur) et par simulation (scénario × graine : jour, ms par pas, statut) ; **Arrêter** stoppe tous les calculs (aucun rapport n'est écrit ; `config.json` reste, pour relancer).
3. **Résultats** — liste des passages (nom, date, préréglage, statut, objectifs atteints, conservation) ; le rapport s'affiche dans la page ; **Comparer avec** un autre passage au choix ; **Copier le rapport** (Markdown, à coller dans une discussion) ; **Ouvrir le dossier** ; **Reprendre cette configuration** (relance à l'identique en un clic) ; **Annexe : diagnostics**.

## Coller et copier une configuration (bloc « mdeb-banc »)

Sur l'écran **Configurer** :

- **Copier la configuration** met dans le presse-papiers un bloc JSON qui décrit tout le formulaire.
- **Coller une configuration** lit un tel bloc, le vérifie avec les mêmes contrôles que le formulaire, **remplit** le formulaire et liste ce qui a changé.
  - Coller **ne lance jamais** le passage : on vérifie, puis on clique sur Lancer.
  - Si le navigateur refuse l'accès au presse-papiers, une zone de texte s'ouvre : on y colle le bloc (Ctrl+V), puis on clique sur Appliquer.

En ligne de commande, le même bloc s'utilise avec `node scripts/banc.js --config bloc.json` (ajouter `--valider` pour seulement vérifier).

```json
{
  "mdeb-banc": 1,
  "nom": "tour 1 - demarrage reseau pnj",
  "note": "hypothèse et effet attendu",
  "prereglage": "complet",
  "jours": 365,
  "dateDepart": "2026-01-01",
  "graines": [1, 2, 3, 4, 5],
  "evenements": {"mode": "hasard", "types": [], "frequence": 1, "isoles": false, "isolesJour": 21, "isolesVille": null},
  "saisons": true,
  "robots": {"mode": "grille", "metiers": ["producteur", "transporteur"], "villes": ["paris", "lyon"], "parCase": 1, "filieres": [], "vehicules": ["semi-remorque"]},
  "mecanismes": {"concurrents": true, "negoce": true, "congestion": true},
  "scenarios": {"sansEvenement": true, "sansConcurrents": false, "sansNegoce": false, "sansCongestion": false},
  "reglagesEssai": {},
  "balayage": null,
  "options": {"mesurerBase": false},
  "comparerAvec": "complet test 1"
}
```

Règles du format :

- **Marqueur obligatoire** : `"mdeb-banc": 1`.
- **Clés facultatives** : une clé absente prend la valeur du préréglage de base (`prereglage`), sinon la valeur par défaut du banc.
- **Clé inconnue refusée** : le message nomme la clé et les clés possibles.
- **Graines** : `graines` est une liste exacte, ou un nombre (`3` donne les graines 1, 2 et 3).
- **Cœurs** : `coeurs` est facultatif. Absent, le banc garde le réglage de ce PC ; la copie ne le met pas.
- **Comparaison** : `comparerAvec` est le **nom** d'un passage (le plus récent passage terminé de ce nom), `"precedent"`, ou `null` pour aucune comparaison. Si aucun passage de ce nom n'existe sur ce PC, le banc le dit et laisse le choix vide (aucune comparaison).

**Consigne permanente** : à la fin de chaque tour d'équilibrage, Claude Code donne le bloc du prochain passage, prêt à coller, dans un bloc de code.

## Les options de configuration

| Option | Valeurs |
|---|---|
| Préréglages | **rapide** (90 j, 3 graines), **standard** (365 j, 8 graines), **complet** (365 j, 16 graines + les 4 scénarios de comparaison), **référence** (365 j, 8 graines, sans événement), **démonstration** (5 j, 2 graines : vérifier que tout marche) |
| Durée, date de départ | 1 à 1 095 jours ; date AAAA-MM-JJ (minuit, heure de Paris) |
| Graines | un nombre (1, 2, 3…) ou une liste exacte ; graine du monde = `(monde.graine + n × 7919)`, comme en P5 |
| Événements | **aucun** / **au hasard** (comme en jeu) / **seulement ceux cochés** ; multiplicateur de fréquence ; **événements isolés** : chaque type coché injecté seul, au jour choisi (et dans la ville choisie pour un événement local), dans un monde sans autre événement — un scénario par type |
| Saisons | oui / non (non = coefficients saisonniers à 1) |
| Robots | **aucun** / **standard** (les 20 robots de la P5) / **grille** : métiers (producteur, transporteur, spéculateur sur la moyenne, spéculateur sur les événements) × villes × nombre par case, filières et véhicules au choix ; tous avec les mêmes moyens, seule la ville change |
| Mécanismes | concurrents ; nouvelles entreprises de négoce (ouvertures et reprises de comptoirs en cours de partie) ; congestion électrique (chacun activable). Les anciennes clés `secours` / `sansSecours` d'un bloc sont encore lues comme `negoce` / `sansNegoce`. |
| Scénarios de comparaison | sans événement, sans concurrents, sans nouvelles entreprises de négoce, sans congestion : ajoutés au monde principal, mêmes graines |
| Réglages d'essai | n'importe quelle valeur numérique ou vrai/faux de `regles/parametres.json` (hors sections techniques), avec sa valeur actuelle et son explication ; bornes de l'écran d'administration quand elles existent ; ils figurent dans l'empreinte et l'en-tête du rapport |
| Balayage | un réglage × 2 à 10 valeurs : une variante du monde principal par valeur |
| Cœurs | 0 = automatique (tous sauf un) |
| Mesurer la base | facultatif : sauvegarde SQLite en mémoire pour mesurer la taille de la base (plus lent) |

Les objectifs sont dans **`regles/objectifs-equilibrage.json`** (cibles, statistique qui décide — médiane, p90 ou pire graine —, poids, mécanismes nécessaires, règle de propagation des événements). Un objectif qui n'a pas de sens dans un scénario (rendement des métiers sans robots, masse sur moins de 30 jours, récupération sans événement…) est **non évalué**, et le rapport dit pourquoi.

Deux règles d'évaluation décidées au tour d'équilibrage n° 1 :

- **Spéculateur** : il n'est jugé (rendement, écart entre métiers, effet ville) que dans les scénarios **avec événements** (champ `metiersAvecEvenements`). Sans événement, son rendement est mesuré et affiché (« mesuré, non évalué sans événement »), mais il ne fait ni réussir ni échouer un objectif.
- **Masse monétaire** : deux objectifs séparés.
  - **Dérive** (`masse.derive`) : la pente sur toute la période ne dépasse pas `penteMax90j` par 90 jours.
  - **Saisonnalité** (`masse.saisonnalite`) : l'écart entre le mois le plus haut et le mois le plus bas, rapporté à la moyenne de la période, ne dépasse pas `amplitudeMax`.
  - L'écart à un mois de référence (janvier) n'est plus un critère.

## Lire le rapport

1. **Bandeau rouge** en tête si l'argent ou la matière n'est pas exactement conservé : c'est un **bug**, à corriger avant toute conclusion.
2. **Empreinte** : commit, empreinte du code et des règles, configuration complète, réglages d'essai, graines, durée. Deux passages de même empreinte donnent le même résultat, bit pour bit (en parallèle comme en série).
3. **Objectifs** par scénario, avec la distribution sur les graines (médiane, p10, p90, pire), le nombre de graines en échec, et **hors événement / pendant / récupération séparés**.
4. **Les 5 problèmes principaux**, chacun avec son **diagnostic** (chaîne d'approvisionnement capturée le jour où le problème apparaît : stocks, offres, comptoir de négoce (et son état) et lots en route, lignes électriques ; décomposition des gains d'un robot ; sources et puits d'argent) et les **problèmes liés** (même ville, même produit, mêmes jours).
5. **Comparaison** automatique avec le passage précédent (ou celui choisi) : objectifs améliorés ou dégradés, fichiers de `regles/` modifiés, réglages et configuration différents ; elle dit quand les passages ne sont pas comparables.
6. Les sections détaillées : métiers (grille ville × métier), filières, masse monétaire (sources, puits, saisonnalité), approvisionnement, prix, électricité, fret, entreprises du monde (vie des entreprises **par métier : production, transport, négoce** ; comptoirs de négoce en activité au départ, à la fin et au plus bas, en chantier, fermés, et leur trésorerie en part de la masse monétaire), événements, scénarios et balayage, performance.

Diagnostics ajoutés au tour d'équilibrage n° 1 :

- **Problème de métier** (rendement, écart, effet ville) :
  - le rendement médian par ville ;
  - les sources de gain et de coût : postes du compte de résultat, médiane par robot ;
  - les robots exclus, avec la graine et la raison ;
  - les robots ruinés en cours de passage. Ils restent comptés : l'installation se juge à la création du monde, pour chaque graine.
- **Retour lent des prix** : `joursMax` jours après la fin d'un événement, pour les marchés qu'il visait et qui ne sont pas revenus, le banc capture :
  - le prix et le niveau normal du marché (depuis le tour 3, voir plus bas) ;
  - les meilleures offres, avec le **coût du stock de chaque vendeur** ;
  - l'offre totale et le nombre de vendeurs ;
  - les **sites PNJ du produit fermés pendant l'événement**, et ceux remis en service depuis.
- **« jamais revenu »** remplace une durée infinie quand un marché n'est pas revenu à la normale avant la fin.
- **Performance** : part du temps de calcul due à l'**instrumentation du banc**, c'est-à-dire ce que le jeu ne calcule pas :
  - crochet des échanges, chronométré sur un échange sur 32 ;
  - relevés quotidiens ;
  - suivi des robots.

  Le rapport donne aussi le pas du moteur seul.
- **PNJ** : les renflouements du dernier site d'un produit sont comptés à part des reprises.

Diagnostics ajoutés au tour d'équilibrage n° 2 :

- **Cases non viables** : avant de lancer un robot producteur, le banc vérifie à partir des règles qu'un joueur compétent peut faire tourner ce site dans cette ville (`server/robots/viabilite.js`).
  - Le site doit pouvoir s'implanter (ressource naturelle).
  - Chaque intrant doit être vendu dans la ville, ou amené par la route depuis la ville la plus proche qui le vend.
  - Le résultat d'une journée aux prix de départ, transport compris, doit être positif si un intrant vient d'ailleurs.
  - Sinon, la case n'est pas jouée, elle est exclue des objectifs, et le rapport donne sa raison.
- **Chronologie du site** de chaque robot producteur, et en particulier des robots liquidés :
  - jours de chantier, de production, d'arrêt (avec la raison de chaque arrêt de plus de 24 h) ;
  - ravitaillements par la route.
- **Lieu du pire jour des essentiels** hors événement : produit, ville, jour, graine, et événements en cours ailleurs ce jour-là.

Diagnostics ajoutés au tour d'équilibrage n° 3 :

- **Niveau normal** d'un marché, référence du retour des prix après un événement : moyenne de ses 7 derniers jours sans **aucune** influence d'événement (ni pendant, ni récupération), à défaut le prix de départ. Avant, c'était la moyenne des 7 jours précédant le début, même gonflée par un autre événement : de faux « retours lents ». Un retour interrompu par un autre événement sur le même marché n'est pas jugé. La section « Prix » compte les faux positifs de l'ancienne référence.
- **Économie des producteurs par filière** (section « Métiers ») : prix réalisé ÷ prix de départ, ÷ coût complet du robot, ÷ coût de revient du PNJ local ; capital du site ; capacité du site ÷ demande de la ville ; rotation du capital ; rendement. Pour séparer un problème de coûts d'un problème de débouchés.
- **Paris du spéculateur sur événements** (section « Métiers ») : par événement et produit, nombre de paris, gain à la sortie, part de l'achat servie, durée, paris ignorés (le robot ne rejoue pas un pari qui a peu rapporté) et abandonnés.
- **Cases non viables** : aussi quand personne n'achète le produit dans la ville (ni habitants, ni distributeur qui s'y fournit, ni douane). Un spéculateur qui ne trouve pas de local pour sa réserve est « non installé ».

### Hors événement, pendant, récupération

Chaque mesure (ville × produit × jour) est étiquetée : **direct** (l'événement la vise), **indirect** (par ricochet), **récupération** (les `joursRecuperation` jours après la fin), sinon **hors**. La règle (réglable dans `regles/objectifs-equilibrage.json`, section `propagation`) : produits directs = ceux que les effets de l'événement nomment ; indirect = l'aval de la filière sur `profondeurAval` étages (l'électricité compte comme intrant) et les villes à moins de `rayonKm` km ; `amont` ajoute les intrants ; `electriciteNationale` : un événement qui touche l'électricité rend l'électricité et son aval « indirects » dans toutes les villes, car le réseau est maillé. Un problème **hors** événement est **structurel** : c'est là qu'il faut chercher d'abord.

## La méthode

1. **La cause d'abord, pas le symptôme.** Lire le diagnostic jusqu'au bout de la chaîne : un carburant mal servi à Nice vient-il du négociant (stock, lots en route, délai d'import), du port qui le fournit, d'un acheteur qui le vide ? Une correction n'est acceptable que si elle passe par un **mécanisme réaliste** (on ne relève pas un chiffre pour masquer un manque).
2. **Une hypothèse = un changement.** Écrire dans la note du passage l'hypothèse et l'**effet attendu, chiffré** (« Bordeaux–Limoges à 400 MW : Limoges ne descend plus sous 90 % ; aucun autre objectif ne se dégrade »).
3. **D'abord en réglage d'essai** (ou en balayage pour trouver l'ordre de grandeur), jamais directement dans `regles/`. Comparer avec le passage de référence (mêmes graines, même durée).
4. **Vérifier l'effet annoncé**, et les effets de bord (comparaison : objectifs dégradés, problèmes apparus).
5. Seulement alors, reporter la valeur dans `regles/`, refaire un passage complet et **noter le tout dans `docs/JOURNAL-EQUILIBRAGE.md`** (hypothèse, changement, effet attendu, effet mesuré, passages).
6. Toujours un passage **référence sans événement** à côté : il sépare ce qui est structurel de ce qui vient des événements.
7. **Un essai court ne s'extrapole pas par un facteur.** Les frais de démarrage pèsent lourd sur 10 ou 45 jours ; l'écart avec l'année est plutôt un **décalage** (tour 2 : transporteurs à +65 %/an sur 10 jours, +129 % sur l'année ; l'essai à −3,5 % a donné +58,9 % sur l'année, pas « ×2 »). Pour prévoir, mesurer ce décalage sur un passage connu.

## Premier passage « standard » (procédure)

1. Fermer les programmes lourds. Le serveur du jeu peut rester allumé (laisser alors 2 cœurs libres).
2. Double-cliquer sur `banc.bat` ; dans **Configurer**, choisir **Préréglage : Standard** ; nom : `reference-p5` ; note : « état des lieux de la P5, aucun changement » ; cœurs : 0 (automatique).
3. Lire l'estimation de durée, puis **Lancer**. Laisser la fenêtre ouverte ; on peut fermer l'onglet et revenir (l'adresse reste la même).
4. À la fin : **Voir le rapport**, puis **Copier le rapport** pour le partager.
5. Lancer ensuite le préréglage **Référence sans événement** (même graines) pour séparer structurel et événements.

## Vitesse

Mesurée à chaque passage (fichier `equilibrage/vitesse-mesuree.json`, utilisé pour les estimations suivantes) et indiquée dans le rapport, avec l'estimation du préréglage standard sur 8 et 16 cœurs.

Mesuré en développement (4 cœurs, 3 calculs en même temps, 20 robots standard) : **0,45 à 0,55 jour simulé par seconde et par cœur** (≈ 7,6 ms par pas de 5 minutes ; ≈ 0,6 sans robots). Une simulation de 365 jours prend donc 11 à 13 min sur un cœur, et **une simulation ne se partage pas entre cœurs** : le standard (8 simulations) demande 2 vagues sur 8 cœurs (7 utilisés), soit **environ 26 min**, et une seule vague sur 16 cœurs, soit **environ 13 min** (au-delà de 8 cœurs, le standard ne va pas plus vite ; le complet, 80 simulations, en profite pleinement : environ 1 h 30 à 2 h sur 16 cœurs).
