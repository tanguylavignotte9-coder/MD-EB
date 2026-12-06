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

### 2026-12-06 — Patch A : les négociants deviennent des entreprises de négoce (pas un réglage : un mécanisme)
- Problème : les négociants étaient des agents sans dépôt ni charges, et la « part de secours » (`distribution.partSecours` = 0,2) était une rustine : 20 % de la demande d'une ville achetés au loin même quand la production locale suffisait.
- Changement (mécanisme) : comptoirs à dépôt réel et coût complet, regroupés en entreprises de négoce qui vivent, ferment, s'agrandissent et ouvrent sur une opportunité durable (`regles/parametres.json`, section `negoce`). `distribution.partSecours` supprimé ; `pnj.capitalNegociantFacteur` et `pnj.capitalChantierJours` (inutilisés) supprimés.
- Nouveaux paramètres (valeurs de départ, **non équilibrées**) : `negoce.margeCapacite` 1,5 ; `taillesGroupe` [2, 3, 4] ; `comptoirsMaxParSociete` 6 ; `margeOuverture` 0,08 ; `joursOpportunite` 2 ; `partDemandeVisee` 0,5 ; `ouverturesMaxParJour` 4 ; `chantierAbandonJours` 10.
- Corrections trouvées en route : (1) le fret des négociants était estimé au barème, 16 % sous le coût réel d'un convoi en médiane (jusqu'à × 2,9) → coût réel dans la dérivation ; (2) un comptoir neuf se croyait en surstock (ratio calculé sur le seul stock local) → ratio sur la position (stock + en route) ; (3) un comptoir vendait sous son coût pour vider son dépôt → plancher au coût complet, il commande moins ; (4) un client qui achète en gros faisait fermer un comptoir rentable (jours sans vente comptés « −100 % ») → chiffre d'affaires et coûts lissés séparément.
- Mesures (graine 1, monde sans joueur) : 245 négociants avant (9 à 14 par ville) → **215 comptoirs** (9 à 13 par ville, les 30 « de secours seulement » ont disparu), **100 entreprises de négoce** (4 à 7 par ville) ; en 30 jours, 6 à 18 ouvertures ou reprises, 216 comptoirs en activité à J30 ; masse = sources − puits à chaque jour ; temps de calcul **6,1 → 5,0 ms par pas** (3 jours) à 5,1 ms (30 jours).
- Effet de bord à mesurer au banc : quand la dernière usine d'un produit lourd ferme (béton à Marseille), un comptoir ouvre dès le lendemain mais le béton revient à ~170 € rendu de Montpellier (fret lourd) contre ~110 € produit sur place : les habitants en achètent beaucoup moins. C'est le vrai coût du transport ; s'il pèse trop, la piste est l'investissement (une société qui rebâtit l'usine), pas un secours.
- Passages : à lancer, « patch A - immersion negoce » comparé à « tour 3 - loyer pnj filieres speculation ».
- Décision : reporté dans regles/ (mécanisme) ; les valeurs de la section `negoce` sont à équilibrer au prochain tour.

### 2026-12-06 — Bilan du tour 2 (passage « tour 2 - fret beton robots »)

Passage : beta, commit `18ac888`, complet, grille de robots, graines 1 à 5, 365 jours.

| Changement du tour 2 | Attendu | Mesuré | Verdict |
|---|---|---|---|
| Fret par enchère (transporteurs) | 0 à +40 %/an | **+58,9 %/an**, homogène (+57 à +75 % selon les villes) | Dans la cible (20–80 %). **Gardé** |
| Robot producteur (ravitaillement, embauche, plancher) | plus de −100 % « mal joués » | robots à −100 % : de plus de 40 à **1** (papier-emballages à Marseille, liquidé à chaque graine) ; 20 cases non viables écartées | **Gardé**. Le dernier cas est expliqué au tour 3 (personne n'achète d'emballages à Marseille) |
| Béton (diagnostic) | médiane −5 à +25 % | **−4 %**, Paris **−25 %** | Amélioré, pas résolu : voir « Tour 3, A » |
| Spéculateur « événements » sur tous les produits | au-dessus de 0 % | **+0,0 %** | Pas résolu : voir « Tour 3, B » |
| Étiquetage de l'électricité (réseau maillé) | pire jour des essentiels hors événement > 80 % | **85,3 %** | **Gardé** |
| Monde sans événement | métiers équilibrés | rapport des métiers **1,04** | **Gardé** |

**Pourquoi le transport dépasse la prévision (+58,9 % contre 0 à +40 %).** La prévision venait des essais de 10 jours (+2 % et −9 %/an), corrigés par « le 10 jours sous-estime l'année d'environ ×2 » (ancien code : +65 % sur 10 jours, +129 % sur l'année). Cette correction était fausse dans sa forme : l'écart entre 10 jours et un an n'est pas un **facteur** mais un **décalage** d'environ +64 points (frais de démarrage : location des camions dès le premier jour, premiers trajets à vide pour se placer, peu de lots les premiers jours, le tout annualisé sur 10 jours). Doubler un résultat proche de zéro donne encore zéro ; ajouter le décalage donne −3,5 + 64 ≈ **+60 %**, ce qui est le résultat mesuré. Rien à corriger dans le jeu ; la leçon va dans la méthode : un essai court se corrige par un décalage mesuré sur un passage connu, pas par un facteur.

### 2026-12-06 — Tour 3, 1 : retour des prix après un événement (qualité de la mesure)

- **Problème** : 826 retours « trop lents » et 170 « jamais revenus ». Exemple du rapport : béton à Grenoble « jamais revenu » à 94 € contre 156 € « avant », alors que son prix de départ est 91 € et que les habitants sont servis à 100 %.
- **Cause** : le « niveau d'avant » était la moyenne des 7 jours précédant le début, **même pendant un autre événement** ou sa récupération (à Grenoble : boom immobilier puis grève des dockers). Le prix revenait à la normale, mais pas au niveau gonflé.
- **Changement (banc seulement, aucun effet sur le jeu)** : référence = **niveau normal** du marché = moyenne de ses 7 derniers jours sans **aucune** influence d'événement (ni pendant, ni dans la fenêtre de récupération ; 60 jours en arrière au plus, après les jours de mise en route), à défaut le prix de départ (`server/banc/etiquetage.js`, `referencePropre`). Un retour **interrompu** par un autre événement sur le même marché n'est plus jugé (le retard ne lui est plus attribuable). Le diagnostic des retours lents (`execution.js`) utilise la même référence. Le rapport donne, pour chaque passage, les deux comptes (ancienne et nouvelle référence) et le nombre de faux positifs (jamais écartés du niveau normal, interrompus, « jamais revenus »). Test : le cas Grenoble (boom puis grève) donne bien le niveau normal d'avant le boom.
- **Mesure ici** (50 jours, 1 graine, événements ×2, sans robots) : 262 couples (événement, marché) ; 198 jugés « écartés » avec l'ancienne référence, 226 avec la nouvelle. **36** n'étaient écartés que d'une référence déformée (faux écarts), **64** étaient vraiment écartés de leur niveau normal mais masqués par une référence déjà déformée (faux calmes), **53** retours interrompus par un autre événement. Aucun retour trop lent dans les deux cas sur 50 jours.
- **Non mesurable ici** : combien des 826 et des 170 disparaissent. Il faut les données du passage annuel (le PC de jeu). La ligne « Niveau de référence du retour » du prochain rapport le donne directement.
- **Décision** : appliqué (outil de mesure, pas une règle du jeu).

### 2026-12-06 — Tour 3, A : les établissements PNJ paient leur emplacement et leur capital

- **Problème** : écart de rendement entre filières, de −18 % (papier-emballages) à +139 % (sable-verre) ; béton −4 % (Paris −25 %).
- **Cause 1 (règle « mêmes règles pour tous » non tenue)** : un établissement PNJ du socle occupait une zone industrielle **gratuite**, sur un seul emplacement quelle que soit sa taille (k sites de joueur), et ne comptait pas l'amortissement de sa construction. Seuls les concurrents PNJ payaient un loyer. Son prix (coût × (1 + marge)) ignorait donc le coût du capital qu'un joueur, lui, paie.
- **Changement (mécanisme)** :
  - Loyer : k emplacements de la ville, au loyer d'un emplacement type de sa taille (variation moyenne), **versé aux habitants** comme le loyer d'un joueur (`pnj-sites.payerLoyer`, flux interne « loyers ») ; pas de loyer pendant un chantier ni après l'abandon ; au plus un jour d'arriéré.
  - Amortissement : k × (coût de construction + matériaux au prix de départ) ÷ (durée de vie × 365) par jour.
  - Les deux entrent dans le **coût de revient** (infobulle du prix PNJ : deux lignes de plus), donc dans le prix, le plancher, la marge lissée (agrandir, fermer) et la marge attendue d'une reprise.
  - Prix de départ (`derivation.js`) : deuxième passe qui ajoute les charges fixes par unité (entretien, frais, loyer, amortissement) avant la marge. La trésorerie de départ couvre aussi le loyer.
  - Migration de l'état v5 → v6 : les établissements créés en partie reçoivent ces champs (test).
- **Correction liée (cohérence d'une règle existante)** : `recettes.sabliere.salaireParUnite` **1000 → 680** c. Convention : le salaire PNJ par unité ≈ salaire d'un joueur à plein effectif ÷ 0,85. Depuis que P5 a relevé la capacité de la sablière (65 → 95 t/j), son ratio était tombé à 0,58 (les autres : 0,79 à 0,9) ; le sable PNJ était surpayé. Test ajouté sur la convention pour tous les sites.
- **Correction liée (robots, pas le jeu)** : une case de la grille est « non viable » si personne n'achète le produit dans la ville (ni habitants, ni distributeur qui s'y fournit, ni douane qui exporte). Seule la cartonnerie de Marseille est concernée : elle produisait dans le vide, d'où le −100 % de chaque graine.
- **Effet sur la masse monétaire** : le loyer est un transfert interne (entreprises PNJ → habitants), **≈ 744 000 €/jour** (4,3 % des salaires, 2,2 % des achats des habitants) ; il ne crée ni ne détruit d'argent. Masse au jour 1 : 574,9 → 585,2 M€ (+1,8 % : trésorerie de départ des PNJ un peu plus haute). Dérive J15 → J45 (pilotes de 45 jours, 2 graines) : −2,2 / −2,7 % avant, −1,8 / −3,4 % après : pas d'écart au-delà du bruit.
- **Effet sur les prix de départ** (moyenne des villes) : céréales +7 %, betterave +2,5 % (Paris +20,5 %), **sable −11 %** (salaire de la sablière), farine +8,7 %, pâte à papier +8,5 %, emballages +9,6 %, acier +8,2 %, ciment +6,9 %, pain +5,2 % (Paris +9,2 %), viande +10,1 %, fromage +8 %, sucre +10,2 %, vin +8,7 %, meubles +4,9 %, électroménager +6,3 %, béton +4,1 % (Paris +9,4 %), carburant +0,8 %, plastique +1,6 %, électricité 0. Part (loyer + amortissement) dans le prix d'un PNJ : betterave 11,5 %, sable 9,9 %, bétail et raisin 6,7 %, lait 6,1 %, calcaire 5,9 %, céréales 4,8 %… carburant 0,2 %.
- **Analyse par filière** (calcul statique à partir des règles, robot à pleine capacité aux prix de départ ; puis pilotes de 45 jours) :

  | Filière | Site débutant | Capacité / demande de la ville | Marge complète du joueur | Capital du site | Rendement statique (capital 99 k€) | Rendement mesuré (tour 2, 365 j) |
  |---|---|---|---|---|---|---|
  | sable-verre | sablière | 4 à 32 % | 19–20 % | 56 k€ | 73–77 %/an | **+139 %** |
  | lait-fromage | fromagerie (Rennes) | 3 % | 15 % | 51 k€ | 186 %/an | **+136 %** (Rennes) |
  | bois-meubles | menuiserie | 0 à 4 % | 20–25 % | 75 k€ | 213–269 %/an | **+103 %** |
  | élevage-viande | abattoir (Rennes ; ailleurs le bétail vient de loin) | 5 % | 12 % | 69 k€ | 242 %/an | **+101 %** |
  | céréales-pain | boulangerie | 0 à 2 % | 18–19 % | 52 k€ | 132–136 %/an | +56 % |
  | acier-électroménager | atelier | 0 à 4 % | 21–27 % | 79 k€ | 136–190 %/an | +37 % |
  | betterave-sucre | ferme à betteraves | 2 à 39 % | 20–21 % | 69 k€ | 82–86 %/an | +22 % |
  | ciment-béton | centrale à béton | 1 à 7 % | 13–14 % | 49 k€ | 126–141 %/an | **−4 %** (Paris −25 %) |
  | papier-emballages | cartonnerie | **18 à 95 %** | 13 % | 75 k€ | 189–193 %/an | **−18 %** |

  - Lecture : **à pleine capacité, toutes les filières rapportent 70 à 270 %/an** aux prix de départ (après loyer et amortissement). L'écart mesuré ne vient donc pas de la structure des coûts, mais de ce que le robot **vend réellement** sur l'année (volume et prix réalisé). Deux causes communes :
    1. **Le coût du capital absent chez les PNJ** (cause 1, corrigée ici) : le prix PNJ des filières à forte part de terrain et de capital était trop bas pour un joueur qui paie tout.
    2. **La profondeur du marché** : un site débutant fait 0 à 5 % de la demande de la ville en pain, meubles, fromage, viande (le joueur vend tout au prix du PNJ : filières « trop rentables ») mais 18 à 95 % en emballages (sa production fait baisser le prix ; le PNJ, dont le stock monte, baisse le sien jusqu'au plancher) : filière « trop faible ». Ce n'est pas un défaut du jeu (un petit marché rapporte moins à qui l'inonde, c'est l'économie voulue) : **pas de rustine**. Le béton à Paris (−25 %) reste à expliquer : un PNJ très gros (123 emplacements, 17 189 €/jour de loyer) et des concurrents PNJ ; le nouveau tableau du rapport le dira. Le sable fait exception à la cause 2 (marge statique basse, +139 % mesuré) : son prix PNJ était gonflé par le salaire de la sablière (corrigé, prix −11 %).
  - **Ajout au banc** : tableau « Économie des producteurs par filière » (prix réalisé ÷ prix de départ, ÷ coût complet, ÷ coût du PNJ ; capital ; capacité ÷ demande de la ville ; rotation du capital ; rendement) pour vérifier ces deux causes sur le passage annuel.
- **Pilotes de 45 jours** (2 graines, ancienne règle → nouvelle ; rendement annualisé médian ; 45 jours surestiment la mise en route) : céréales-pain 53 → 81 %, bois-meubles 102 → 118 %, betterave-sucre 63 → 106 %, élevage-viande −49 → −17 %, acier-électroménager 68 → 83 %, ciment-béton 24 → 48 %, sable-verre 151 → 66 %, papier-emballages 54 → 77 %, pétrole 65 → 75 %, vigne-vin 58 → 96 %, électricité 8 → 15 %, lait-fromage 124 → 148 %. Producteurs (médiane) 53 → 73 %.
- **Effet attendu sur le passage annuel** (graines 1 à 5) : béton −4 → **+5 à +20 %** (Paris −25 → −10 à +5 %) ; papier-emballages −18 → **−5 à +15 %** (Marseille exclue, prix +9,6 %) ; sable-verre +139 → **+60 à +100 %** ; betterave-sucre +22 → +35 à +55 % ; céréales-pain +56 → +65 à +85 % ; acier-électroménager +37 → +45 à +60 % ; bois-meubles +103 → +105 à +125 % ; lait-fromage +136 → +140 à +160 % ; élevage-viande +101 → +100 à +120 %. Médiane des producteurs : en hausse de 10 à 20 points. **Risque** : dépasser la borne haute de la cible (80 %) ; si c'est le cas, la cause est la profondeur des gros marchés (cause 2), pas la marge PNJ.
- **Décision** : reporté dans `regles/` (salaire de la sablière) et dans le moteur (loyer, amortissement). À mesurer au passage annuel.

### 2026-12-06 — Tour 3 : baisse ciblée d'un PNJ suspendue quand son stock est sous sa cible

- **Problème** (test « 30 jours sans joueur », révélé par le loyer PNJ) : vin à Montpellier à 6,60 € au jour 26 (départ 2,59 €), le temps d'une heure.
- **Cause** : le chai de Montpellier (tempérament « agressif ») baissait ses prix de 8 % contre un concurrent PNJ alors que son stock était déjà sous sa cible ; au pic de vente de la semaine, les négociants des autres villes ont vidé son stock (0 au jour 26), et les habitants ont payé le vendeur suivant. Le concurrent arrive maintenant plus tôt (prix PNJ plus hauts, donc marge estimée plus haute) ; sans lui, le stock tombait déjà à 39 000 bouteilles au même pic.
- **Changement (cohérence des décisions, pas de nouveau paramètre)** : la baisse ciblée (et son plancher abaissé) ne s'applique que si le stock lissé est au moins à sa cible (`producteurs.js`).
- **Mesuré** : au jour 26, stock du chai 8 000 au lieu de 0, pas de rupture ; le test repasse.
- **À creuser** : le stock visé suit les ventes lissées et n'anticipe pas le pic de la semaine (le chai frôle la rupture chaque semaine, avant comme après). Piste : une cible qui couvre le pic hebdomadaire de ventes plutôt que la moyenne.

### 2026-12-06 — Tour 3, B : le spéculateur ne gagne rien (+0,0 %)

- **Décomposition** (pilotes de 45 jours, graines 1 et 2, avant et après les corrections ; gain = cours ÷ coût du stock − 1 à la décision de vendre, avant taxes de 0,3 % par échange et loyer) :

  | Pari | Où | Gain | Commentaire |
  |---|---|---|---|
  | Boom immobilier → béton | Paris | **+8 %** sur 1 m³ (avant) → **+112 %** sur 103 m³ (après) | bug du robot corrigé (voir plus bas) |
  | Gel des vignes → raisin | Lyon | **+38 %** | ordre servi à 24–47 % seulement (profondeur du marché, plafond d'achat) |
  | Salon de la maison → meubles | Lyon | **+8 à +9 %** | |
  | Vague de froid / envolée du pétrole → carburant | Marseille | **+35 à +91 %** (−8 % une fois) | le port se vide : le prix s'envole |
  | Vague de froid / envolée du pétrole → carburant | Paris, Lyon | **−3 à +5 %** (souvent +1 à +2 %) | essentiel : marge PNJ plafonnée à coût × 1,07 ; le pétrole ne fait que 34 % du coût (accise) et passe lentement dans le prix (stocks achetés avant) |

  - Loyer de la réserve : 35 à 98 €/jour (Lille à Paris), soit 13 à 36 %/an d'un capital de 100 000 € : le poste fixe le plus lourd.
- **Part du robot** (corrigée) :
  1. **Mesure** : la moitié des spéculateurs ne s'installaient pas (Rennes, Lille : 3 locaux, pris par les producteurs de la grille ; parfois Lyon) et comptaient pour 0 % : c'est ce qui fixait la médiane à **exactement +0,0 %**. Ils sont maintenant « non installés » (exclus de la graine, raison donnée).
  2. **Prix normal pollué** : la moyenne de la semaine gardait le prix gonflé de l'événement précédent ; le robot rachetait au plus haut (carburant à 175 € à Paris pour un normal de 150 €). Le prix normal ne retient plus que les heures où aucun événement annoncé ne pousse le produit.
  3. **Pari fermé trop tôt** : le premier lot servi moins cher que le cours affichait +8 % et la vente supprimait l'ordre d'achat (boom de Paris fermé après 1 m³ de béton). La position n'est jugée qu'une fois l'achat terminé (lot complet ou délai écoulé).
  4. **Paris répétés qui ne paient pas** : le robot rejouait le carburant à Paris et à Lyon à chaque vague de froid. Il se souvient maintenant de ses sorties : un pari (type d'événement, produit) dont les 2 dernières sorties ont rapporté en moyenne moins de 3 % n'est plus rejoué (comme un joueur prévoyant). Test ajouté.
- **Part du jeu** : aucune correction. Le jeu laisse gagner qui lit bien (béton du boom, raisin gelé, meubles du salon, carburant des ports) et perdre qui se trompe (carburant à Paris : il paie taxes et loyer pour rien). Le plafond des essentiels (rustine recensée) supprime le gain sur le carburant là où les PNJ ont du stock : c'est voulu (protéger les habitants) ; sa cause (offre trop lente) reste dans l'inventaire. Le lissage des prix PNJ et le coût de stockage (énergie de la réserve : quelques dizaines d'euros) ne pèsent pas. Le loyer de la réserve est un vrai coût, le même que pour tout local.
- **Ajout au banc** : tableau « Paris du spéculateur sur événements » (par événement et produit : nombre, gain médian, min/max, part servie, durée, ignorés, abandonnés).
- **Effet attendu** (passage annuel) : spéculateur « événements » de +0,0 % à **+10 à +40 %/an** en médiane (Marseille et Paris gagnent sur les gros paris ; Paris et Lyon cessent de perdre sur le carburant après 2 essais) ; dispersion forte (−30 à +150 %), normale pour un métier de pari. Spéculateur « moyenne » : inchangé (−20 à −45 % sur 45 jours, surtout le loyer) ; il n'achète que sous la moyenne : à revoir au tour suivant si le passage annuel le confirme.
- **Décision** : appliqué (robots et banc ; aucune règle du jeu modifiée).

### 2026-12-06 — Tour 3 : emplacements réservés aux joueurs (vérification, aucun changement)

- 155 emplacements pour les joueurs dans les 20 villes : **84 locaux, 71 terrains** (Paris 14 / 10, Marseille 7 / 5, Lyon et Toulouse 5 / 4, 4 villes à 4 / 3, les 12 autres à 3 / 3). Le nombre est fixe (il ne grandit pas). Les établissements PNJ du socle ne les prennent pas (zones à part) ; un concurrent PNJ (6 au plus dans le monde, 1 par ville) en laisse toujours 2 libres.
- **20 joueurs** : au plus 3 entreprises chacun ; avec 1 à 3 sites par joueur, 20 à 60 emplacements sur 155. **Suffisant au total.** Mais la place est **locale** : dans 12 villes, 3 locaux et 3 terrains seulement ; 3 joueurs suffisent à remplir les locaux de Rennes (c'est ce que fait la grille du banc : les spéculateurs n'y trouvent plus de réserve). À surveiller dans le vrai jeu (occupation par ville) quand on traitera les « emplacements libres ».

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
| ~~**Négociants de secours** : 20 % de la demande achetés directement par les distributeurs~~ (supprimée au patch A) | ~~`distribution.partSecours` = 0,2~~ (P5) | Une ville dont la production locale dépasse à peine la consommation se vide lors d'un creux (récolte saisonnière, site usé) : cas vu, Rennes sans céréales | Scénario « sans nouvelles entreprises de négoce » (pour mesurer ce que les ouvertures de comptoirs apportent) | **Traitée** : une ville qui manque durablement attire un comptoir de négoce parce que c'est rentable (opportunité), et le dernier producteur qui ferme déclenche l'examen dès le lendemain. Aucun filet de sécurité ne reste. |
| **Stock cible des ports** : 96 h | `exterieur.stockCibleHeures` = 96 (retour P5) | Délai d'import de 72 h : avec moins, les ports se vident quand les négociants voisins se servent, et le carburant manque en aval | Balayage `exterieur.stockCibleHeures` 48 ; 96 ; 144 ; section « Approvisionnement » et diagnostics des négociants | Une commande qui tient compte de la demande des voisins et du délai (point de commande = consommation × délai + sécurité) |
| **Épargne de référence** : 2 000 € par habitant | `argent.epargneReferenceParHabitant` = 2000 (retour P5) | Niveau auquel les habitants dépensent « normalement » : fixe la masse monétaire d'équilibre | Balayage autour de la valeur ; masse et prix | Lier la consommation au revenu (flux) plutôt qu'à un stock d'épargne fixé |
| **Plafond du prix des essentiels** : coût × 1,07 | `producteurs.margeMaxEssentiels` = 0,07 (P5) | Le carburant se rationnait dans les ports : prix qui s'envolent avant que l'offre ne réagisse | Réglage d'essai à 1 (sans plafond utile) ; prix pendant/hors événement | Réaction plus rapide de l'offre (imports, négociants) plutôt qu'un plafond |
| **Plafond d'achat des matériaux PNJ** : 1,6 × le prix de départ | `pnj.plafondAchatMateriaux` (P5) | Spirale de prix du béton (900 000 € dans un essai) entre acheteurs PNJ et vendeurs qui s'alignent | Réglage d'essai élevé ; prix du béton, de l'acier | Des vendeurs dont le prix suit le coût et le stock, pas l'acheteur |
| **Coûts de construction réduits** (moulin, scierie, plasturgie, abattoir) | `sites.*.construction` (P3, P4) | Métiers fermés aux débutants (capital de départ < 100 000 €) | Objectif « entrée débutant par filière » | Des sites de petite taille, ou de la location, plutôt qu'un prix arbitraire |
| **Lots de fret PNJ gardés 4 h** au lieu de 24 h | `fret.gardeLotsPnjH` = 4 (P5, dettes de P4 ; paramètre depuis la V1) | Taille de l'état (sous 3 Mo) | Objectif « performance » | Purge par compaction : technique, sans effet sur l'économie |
| ~~Barème du fret relevé 7 → 7,5 c/t·km~~ (levée au tour 2 pour les lots des négociants) | `fret.tarifTkmBase` (P4) | Les transporteurs perdaient de l'argent à 7 | — | Traitée : le prix d'un lot de négociant se forme par enchère vers le coût de revient du transporteur PNJ. Le barème ne sert plus qu'à l'estimation de la dérivation (`derivation.fretUnitaire`, à aligner au tour 3) |
| **Taux d'utilisation des camions PNJ** dans le prix du fret | `fretPnj.tauxUtilisation` = 0,75 (tour 2) | Le transporteur PNJ ne paie ni chauffeur ni camion à l'arrêt, un joueur si | Balayage 0,6 ; 0,75 ; 1 | Une comptabilité du transporteur PNJ qui paie ses chauffeurs et ses camions en continu, comme un joueur |
| **Robots spéculateurs** : achat à 0,968 × la moyenne, revente ≥ 1,025 × (P5, « marges fines » ; 0,965 et 1,03 en P4) | `server/robots/metiers.js`, `SPECULATEUR_MOYENNE` | Rendre le métier comparable aux autres | — (concerne la mesure, pas le jeu) | À garder : c'est un joueur « prévoyant », pas une règle du jeu |
