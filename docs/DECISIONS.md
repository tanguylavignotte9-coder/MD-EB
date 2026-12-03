# Décisions de conception

Référence : `docs/VISION.md`. Chaque fois que rien n'était tranché, j'ai pris l'option la plus simple compatible avec les 5 piliers (tout est physique, tout est explicable, le monde vit sans nous, on gère sans cliquer, PvPvE). Tous les nombres ci-dessous sont **réglables** dans `regles/` sans toucher au code.

# Jalon P3 — Le monde vivant et l'admin

## Constats corrigés

| Constat (fin P2) | Correction (P3) |
|---|---|
| La spéculation ne rapporte presque rien | Des **événements** (rumeurs fiables à 70–90 %, annonces programmées) créent des écarts de prix prévisibles mais risqués. Le robot spéculateur de la simulation gagne **+14 %** en 90 jours avec la plus forte volatilité (voir le rapport). |
| Le transporteur bat le boulanger intégré | Cause mesurée : l'intégré ne pouvait pas construire son moulin (trop cher pour le capital de départ) ; construction du moulin ramenée à 80 000 € et de la scierie à 95 000 €. Ajustements fins ensuite : capacité de la boulangerie 720 → 620 et du moulin 550 → 500 (sinon la boulangerie écrasait tout), partie fixe du fret 50 → 65 € (sinon le transport décrochait). Producteurs +15,7 %, transporteurs +16 %, spéculateurs +14,1 % : aucun métier ne domine (écart ≤ 2×, vérifié par la simulation). |
| Règles invisibles | Chaque limite a son infobulle et sa page ; la page **Paramètres** du wiki liste **toutes** les valeurs de `regles/parametres.json` et des réglages. Un test vérifie que chaque paramètre y figure, que chaque élément des règles a sa fiche et que **chaque lien** (pages, interface, serveur, infobulles réellement envoyées) mène à une page existante. |
| État et historiques sans limite | Compactage quotidien (bougies horaires → journalières après 35 jours, analytique résumée, vieux messages, notifications et échanges effacés), `VACUUM` le dimanche ; listes en mémoire plafonnées. État mesuré : 603 Ko au jour 90, +1,5 % sur les 30 derniers jours. |
| Entreprises en cessation qui accumulent les dettes ; terrains impossibles à revendre | **Liquidation** automatique après `faillite.heuresAvantLiquidation` heures de cessation ; **marché de l'occasion** (revente à un PNJ avec décote, ou à un joueur au prix convenu) ; fermeture volontaire. |
| Stocks valorisés au coût d'achat | **Valorisation prudente** dans le patrimoine et le classement (le bilan comptable reste au coût). |
| Pas d'écran d'administration | Écran **Admin** complet, utilisable sur smartphone (voir `docs/ADMIN.md`). |

## Monde vivant

| Décision | Raison |
|---|---|
| Événements **déterministes** : tirés une fois par heure avec le générateur à graine de l'état, catalogue dans `regles/evenements.json` (probabilité, durée, villes, effets multiplicatifs, rumeur) | Rejouable, testable, réglable sans code. |
| Une **rumeur** précède la plupart des événements (fiabilité affichée : 70–90 %) ; les annonces de l'administrateur sont toujours vraies | Donne un avantage à qui lit le journal, sans certitude : la spéculation devient un pari raisonné. |
| **Période calme** de 14 jours pour un monde neuf ou remis à zéro (ni événement aléatoire, ni concurrent PNJ) | Laisse aux joueurs le temps de s'installer. 14 plutôt que 30 : sinon un tiers des premiers mois serait figé. |
| **Saisons** = 12 facteurs mensuels par produit (demande) et par recette (coût), interpolés jour par jour (`regles/saisons.json`) | Le plus simple qui donne des variations lentes et explicables (« février : +8 % de demande de carburant »). |
| Tous les effets (saisons + événements) passent par **un seul module** de facteurs (`effets.js`), qui sait aussi les expliquer | Une seule source de vérité pour le moteur et pour les infobulles. |
| **Concurrents PNJ** = de vraies entreprises (mêmes règles que les joueurs), créées par les habitants quand la marge dépasse un seuil, retirées si elles perdent trop | PvPvE honnête : ni triche, ni avantage. Bornés (max dans le monde, 1 par ville, jamais le dernier emplacement libre, effectif limité). |
| **Journal économique** : articles générés (événements, rumeurs, gros mouvements de prix, nouveaux concurrents, faillites, paliers de patrimoine, annonces de l'admin), les 60 derniers gardés en mémoire | Le monde raconte ce qui s'y passe ; textes dans `regles/actus.json`. |

## Fin de vie et occasion

| Décision | Raison |
|---|---|
| Ordre de la liquidation : attendre les véhicules en route → annuler ordres/règles/navettes → vendre les stocks sur place (jamais sous 50 % du dernier cours, le reste est perdu) → revendre les biens à un PNJ, rendre les locations → rembourser le découvert (trésorerie, puis caution du dirigeant, puis ses autres entreprises) → effacer le reste (perte bancaire tracée) → boni au dirigeant → archiver | Aucune dette ne grossit indéfiniment ; aucune marchandise ne se téléporte ; l'argent reste traçable. |
| Le dirigeant est **caution** de son entreprise | Sinon, fonder et faire faillite en boucle serait un moyen de créer de l'argent. |
| Revente à un PNJ : terrain au prix du marché −15 %, plus 30 % de la valeur nette du bâtiment ; véhicule à sa valeur nette comptable −30 % | Toujours possible et immédiat, mais moins intéressant qu'une vente entre joueurs : il y a un vrai marché de l'occasion. |
| Après liquidation, le joueur peut **refonder** une entreprise avec ce qui lui reste (pas de capital offert) | Conditions identiques pour tous ; une faillite coûte. |

## Social

| Décision | Raison |
|---|---|
| Classements : patrimoine (valorisation prudente), rendement sur le capital reçu, chiffre d’affaires, résultat et fret sur 30 jours | Plusieurs façons de briller ; aucun classement ne récompense autre chose que l'économie. |
| **Valorisation prudente** : stock × min(dernier cours, meilleure demande) − taxe − décote de liquidité ; sans acheteur affiché, un produit consommé par les habitants est valorisé comme s'ils l'achetaient ; sinon une forte décote | On ne gonfle pas son patrimoine avec un stock invendable ; le pain d'un boulanger garde sa valeur. |
| **Messagerie** : canal général + messages privés, limites par minute et par jour, longueur bornée, texte brut échappé | Simple, sûr, sans modération automatique (entre amis ; l'admin peut suspendre). |
| **Profils publics** (entreprises, villes, palmarès) ; **palmarès** archivé à chaque remise à zéro | Mémoire des parties successives. |

## Administration

| Décision | Raison |
|---|---|
| Droits vérifiés **côté serveur** sur chaque requête `/api/admin/*` | Un joueur qui forge la requête est refusé (testé). |
| Réglages en direct (`regles/reglages.json` : chemin, bornes, pas) stockés **dans l'état** (donc sauvegardés), avec historique et retour à la valeur par défaut | Réversible et traçable ; `regles/` reste la valeur par défaut. |
| **Remise à zéro** : phrase à recopier + confirmation, sauvegarde automatique avant, palmarès archivé ; on garde comptes, messages, palmarès et réglages ; chaque joueur repart avec le même capital | Rien n'est perdu par erreur ; tout le monde repart à égalité. |
| **Restauration** depuis l'écran admin sans arrêter le serveur (la sauvegarde courante est faite juste avant ; les navigateurs se rechargent) ; `restore.bat` reste disponible serveur arrêté | Utilisable depuis un téléphone. |

## Tenir des mois

| Décision | Raison |
|---|---|
| État du monde = un seul document JSON borné ; historiques dans des tables compactées chaque nuit | Simple à sauvegarder et restaurer ; la taille ne dépend pas de la durée de la partie. |
| Journal du serveur dans `logs/serveur.log`, rotation à 2 Mo, 5 fichiers gardés | Diagnostic possible sans remplir le disque. |
| `start.bat` **relance** le serveur après un plantage (code de sortie 1), abandonne après 5 plantages en 10 minutes ; aucun service Windows ni droit administrateur | Le jeu reprend seul ; une boucle de plantages ne tourne pas indéfiniment. |
| **Tunnel fixe facultatif** : si `tools\tunnel-jeton.txt` existe, `tunnel.bat` lance le tunnel Cloudflare nommé ; sinon le tunnel rapide, inchangé | Adresse stable pour ceux qui ont un domaine, sans rien imposer aux autres. |

## Accueil et wiki

| Décision | Raison |
|---|---|
| **Parcours guidé** en 3 étapes sur l'accueil (fonder, acheter, livrer), masquable | Le nouveau joueur sait quoi faire en premier, sans tutoriel bloquant. |
| Pages du wiki écrites à la main avec des **valeurs tirées des règles** (`{{chemin}}`, `{{pct:chemin}}`, `{{eur:chemin}}`) ; un chemin inconnu empêche le démarrage | Le wiki ne peut pas mentir sur un nombre. |
| Une fiche générée par événement, et une page des saisons | Tout ce qui agit sur les prix est documenté. |

## Réglages modifiés pour l'équilibrage

| Réglage | Avant | Après | Raison |
|---|---|---|---|
| `fret.fixe` | 50 € | 65 € | Une fois la production rééquilibrée, les transporteurs gagnaient moins que les producteurs. |
| `sites.boulangerie.capaciteJour` | 720 kg | 620 kg | 12 employés faisaient le pain 20 % moins cher que les PNJ : la boulangerie écrasait les autres métiers. |
| `sites.moulin.capaciteJour` | 550 sacs | 500 sacs | Même écart de productivité, ramené. |
| `sites.moulin.construction` | 150 000 € | 80 000 € | Inaccessible avec le capital de départ : un métier entier fermé aux débutants. |
| `sites.scierie.construction` | 180 000 € | 95 000 € | Idem pour le bois. |
| `evenements.frequence` | 1 | 2 | Assez d'occasions de spéculer (44 événements en 90 jours). |
| `evenements.joursCalmeDebut` | 30 | 14 | Voir plus haut. |
| Événement *envolée du pétrole* : cours | ×1,35 | ×1,45 | Écart de prix suffisant pour payer le risque. |
| Événement *vague de froid* | bois ×0,7 | bois ×0,6, pétrole ×1,25 | Effet lisible sur plusieurs filières. |

## Vérifications de simulation modifiées

| Vérification | Changement | Raison |
|---|---|---|
| `simuler-p2` : statut du robot maladroit | Affiche « liquidée » quand son entreprise n'existe plus (au lieu de planter) | Conséquence voulue de la liquidation P3 ; le critère lui-même (le maladroit perd de l'argent sans casser le monde) est inchangé. |
| Tests `entreprises` et `monde-vivant` | Valeurs attendues lues dans les règles au lieu d'être écrites en dur | Les règles ont changé pour l'équilibrage ; le comportement testé est le même. |

Aucune vérification n'a été assouplie. `simuler-p3` est nouvelle (voir `docs/RAPPORT-SIMULATION-P3.md`).

## Non vérifié dans l'environnement de développement

Comme pour P1 et P2, les lanceurs Windows (`start.bat` avec relance automatique, `tunnel.bat` avec tunnel fixe) n'ont pas pu être exécutés sous Linux : ils sont en tête de la liste de vérification manuelle.

# Jalon P2 — Entreprendre et transporter

## Écarts à la vision corrigés

| Écart constaté (P1) | Correction (P2) |
|---|---|
| Stock « en compte » attaché au joueur, sans lieu (inventaire magique, pilier 1) | Toute marchandise est dans un **site** ou un **véhicule**. Le joueur n'a plus de stock ; il ne peut plus passer d'ordre en son nom propre, seulement via une entreprise et un lieu dans la ville du marché. |
| Stock de départ offert (céréales, farine) | Supprimé : conditions de départ = un capital, rien d'autre. |
| Capital de départ fixé dans les règles, non réglable par l'admin (§12) | Réglable par l'admin (`/api/admin/conditions`). Une hausse **complète** la fortune de ceux qui ont reçu moins : tout le monde, y compris les nouveaux arrivants, a reçu exactement la même somme. |
| `VISION.md` absent pendant P1 (piliers déduits de la consigne) | Les piliers de P1 étaient les mêmes en substance ; les décisions P1 ci-dessous restent valables sauf mention contraire. |

## Migration d'une partie P1

| Décision | Raison |
|---|---|
| Le monde est conservé (prix, habitants, PNJ, grand livre) ; l'état passe en version 2 au premier chargement | Aucune partie perdue. |
| Les stocks « en compte » des joueurs sont **supprimés** et leurs ordres annulés (l'argent réservé est rendu) ; leur fortune est complétée jusqu'au nouveau capital | Ces stocks n'avaient pas de lieu physique ; les déplacer arbitrairement dans un site aurait été une téléportation. La perte est faible (quelques sacs) et compensée par le capital, identique pour tous. |

## Entreprises et argent

| Décision | Raison |
|---|---|
| Capital de départ du joueur : **100 000 €** (fortune personnelle), sans stock | Assez pour fonder une petite boulangerie ou louer deux camions, pas assez pour tout faire. |
| Au plus **3 entreprises** par joueur, capital minimum **1 000 €**, pris sur la fortune personnelle | Permet de séparer les métiers sans multiplier les comptes. |
| Chaque entreprise a sa trésorerie et un **découvert autorisé** = 50 % du capital, plafonné à 50 000 €, au taux de **12 %/an** (intérêts calculés à chaque pas, versés au puits « intérêts ») | Simple, lisible, et coûteux si on en abuse. |
| Au-delà du découvert : **cessation d'activité** (sites arrêtés, règles suspendues, notification). Après **48 h**, ventes forcées des stocks au prix du marché. Un **apport** qui ramène la trésorerie à ≥ 0 relance l'entreprise | Une entreprise mal gérée perd de l'argent, sans faillite ni rachat (prévus plus tard par la vision). |
| Dividendes et apports libres entre la fortune et l'entreprise, chacun tracé | Le joueur reste maître de son argent. |
| **Plafond d'achat anti-accaparement par joueur** (toutes ses entreprises ensemble) : 30 % de la demande journalière de la ville pour ce produit, au moins 100 unités/jour | Les robots ont montré qu'un plafond par entreprise se contournait en fondant trois entreprises. |
| **60 actions par minute** et par joueur (ordres, constructions, départs…) | Protège le serveur exposé par le tunnel, sans gêner un joueur humain. |

## Immobilier, production, employés

| Décision | Raison |
|---|---|
| Deux sortes d'**emplacements** : locaux (en ville) et terrains (zone d'activités), en nombre limité selon la population ; prix = base × (population ÷ 500 000)^0,3 × niveau de revenu × petite variation | Les grandes villes ont plus de places mais plus chères. |
| Achat ou location ; l'argent va aux **habitants de la ville** (propriétaires locaux). Un terrain acheté est un actif non amorti, **non revendable en P2** | Pas de puits caché ; la revente viendra avec les rachats. |
| Construction en **temps réel** (quelques heures à plusieurs jours selon le type) | Pilier « tout prend du temps ». |
| Production = recette × employés présents ; **salaire 110 €/jour**, versé en continu à la population de la ville | Les salaires sont la principale entrée d'argent des habitants (vision §4.3). |
| Le **pain est périssable** (30 %/jour du stock non réservé à la vente) | Une boulangerie doit vendre au jour le jour ; pas de spéculation sur le pain. |
| Transferts entre deux lieux de la **même ville** instantanés, avec un coût de manutention (3 €/t) | Le transport intra-urbain n'apporte rien au jeu en P2. |

## Transport

| Décision | Raison |
|---|---|
| 4 véhicules (fourgon, porteur, semi, citerne), capacité en **tonnes et en m³** ; les liquides (carburant) voyagent **uniquement en citerne** | Assez de choix sans tableur. |
| Achat ou location à la journée ; chauffeur payé par jour d'utilisation ; entretien au km et **révision** obligatoire tous les N km | Coûts visibles et explicables. |
| Distances routières réelles entre préfectures ; règles de conduite simplifiées : **pause 45 min toutes les 4 h 30**, **9 h de conduite** puis **11 h de repos** | Un Paris–Marseille prend vraiment plus d'une journée en porteur. |
| Le carburant est **physique** : d'abord le réservoir, puis le carburant stocké par l'entreprise dans la ville de départ, sinon acheté à la pompe (au marché local) ; consommation augmentée par l'usure | La chaîne pétrole relie toutes les autres (vision §4.1). |
| Chargement et déchargement **instantanés**, payés en manutention (3 €/t) aux habitants | Le temps de trajet suffit à rendre le transport coûteux ; une attente de quai n'apporterait rien de plus en P2. |
| **Navettes** : un véhicule répète un aller-retour avec chargement et déchargement automatiques | Pilier « on gère, on ne clique pas ». |
| Les trajets se calculent **pas à pas** et donnent le même résultat après une panne et un rattrapage | Testé. |

## Bourse de fret

| Décision | Raison |
|---|---|
| Des **expéditeurs PNJ** publient des offres (2 par million d'habitants et par heure, 8 au plus par ville) ; le transporteur est payé par la **population de destination** | Pas de création d'argent : le fret est une dépense des habitants. |
| Tarif ≈ 50 € fixe + **0,07 €/t·km** (avec un aléa de −15 % à +20 %), majoré pour les petits lots ; pénalité de 50 % en cas de retard | Avec 0,06 €, un transporteur bien géré ne gagnait que 0,5 à 3,7 % par mois ; à 0,07 € il gagne environ 13 %. |
| Les joueurs peuvent aussi publier des offres de fret (payées par leur entreprise) | Un boulanger sans camion peut faire transporter. |
| Le hasard du fret a son **propre générateur** | Ajouter du fret ne modifie pas le reste du monde (simulations comparables). |

## Prix des PNJ

| Décision | Raison |
|---|---|
| Le prix demandé par un producteur PNJ suit son stock **lissé sur 24 h** (et non instantané) | Sans lissage, le cycle hebdomadaire des meubles laissait un spéculateur gagner 32 % par mois sans risque ; avec, 0,6 %. |

## Comptabilité, automatisation, notifications

| Décision | Raison |
|---|---|
| Comptabilité **par nature** (achats, salaires, loyers, carburant…), coût des matières **incorporé aux stocks** (coût moyen pondéré) | Le compte de résultat ne plonge pas quand on achète du stock. |
| Chaque mouvement d'argent d'une entreprise est une **écriture** ; les marges sont ventilées par site, véhicule et produit | Vision §4.3 ; vérifié chaque jour par la simulation (trésorerie = somme des écritures, bilan équilibré). |
| Bilan simplifié : immobilisations nettes + stocks + trésorerie = capital − dividendes + résultats cumulés | Lisible par un amateur. |
| **Règles permanentes** d'achat et de vente (prix limite, stock cible / minimum, prix fixe ou aligné sur le marché), 30 au plus par entreprise ; un achat se place comme un ordre ordinaire | Les règles ne contournent aucune limite (plafond, réservation). |
| Notifications dans l'application seulement (pas d'e-mail ni de notification système), 200 gardées par joueur | Simple ; pas de service externe. |

## Technique

| Décision | Raison |
|---|---|
| L'état reste **un seul document JSON** sauvegardé toutes les 5 minutes | Mesuré : 471 Ko et 6 ms par sauvegarde avec 6 joueurs actifs (voir `RAPPORT-SIMULATION-P2.md`). À revoir si la partie grossit beaucoup. |
| Joueurs-robots (`server/robots.js`) passant par **exactement** la même validation que le navigateur | Les simulations testent les vraies règles, pas un raccourci. |

# Jalon P1 — Le monde et ses marchés

> Les lignes de P1 qui concernent le stock « en compte », le stock de départ ou le capital de 10 000 € sont **remplacées** par les décisions P2 ci-dessus.

### Temps et moteur

| Décision | Raison |
|---|---|
| Pas fixe de **5 minutes** | Assez fin pour voir les heures de pointe, assez gros pour être frugal (288 pas/jour, quelques ms chacun). |
| Rattrapage plafonné à **60 jours** | Au-delà, le monde reprend à l'instant présent (le temps manquant est noté) : évite des minutes de calcul après un très long arrêt. |
| Hasard à graine (mulberry32), état sauvegardé | Déterminisme : rejouable et testable. |
| Argent en **centimes entiers** | Aucune dérive d'arrondi ; l'identité comptable est exacte au centime. |

### Économie

| Décision | Raison |
|---|---|
| **12 villes** : Paris, Lille, Le Havre, Strasbourg, Rennes, Nantes, Bordeaux, Toulouse, Marseille, Lyon, Clermont-Ferrand, Dijon | Couverture du territoire, ports pétroliers (Le Havre, Marseille), raffineries, plaines céréalières (Beauce/Nord), forêts (Landes, Vosges, Massif central). |
| Populations = **aires urbaines** réelles, arrondies | Ordres de grandeur réalistes de la demande. |
| Unités : pétrole en baril, carburant en hectolitre, céréales en quintal, farine en sac de 25 kg, pain en kg, bois et planches en m³, meubles à l'unité | Unités du commerce réel, compréhensibles. |
| Producteurs **PNJ** dans chaque ville où la géographie le permet, + **importateurs** (plus chers, coût de transport selon la distance) | L'économie tourne sans joueur, et chaque ville est approvisionnée. Les importateurs plafonnent les prix (pas de pénurie absurde). |
| Prix PNJ = coût × (1 + marge) ajusté selon le stock (plancher 0,85 × coût, plafond 3 × coût) ; production = ventes moyennes + correction du stock | Règle simple et explicable ; la première version (réaction brutale) oscillait fortement, celle-ci est stable. |
| Habitants : demande par **tranches** de prix (« indispensable », « normal », « si c'est bon marché »), modulée par l'heure, le jour et le **pouvoir d'achat** (racine de l'épargne/épargne de référence, borné 0,6–1,4) | Demande élastique et explicable en une infobulle. |
| **Sources** d'argent : dotation initiale, capital des joueurs, revenus extérieurs des habitants. **Puits** : dépenses hors filières, importations, accise sur les carburants, taxe de 0,3 % sur les transactions | Tout est tracé et réglable dans `regles/parametres.json`. La masse monétaire se stabilise (+6 % au bout de 30 jours, dérive < 1 % sur les 10 derniers jours). |
| **Cours mondiaux** (pétrole, céréales, bois) qui varient lentement autour de 1 | Les prix bougent un peu d'eux-mêmes, de façon réaliste, sans dériver. |
| Les PNJ versent leur trésorerie excédentaire en dividendes aux habitants de leur ville, et sont recapitalisés par eux s'ils manquent d'argent | Circuit fermé : l'argent des entreprises ne s'accumule pas et ne disparaît pas. |

### Joueurs et marchés

| Décision | Raison |
|---|---|
| Capital de départ **10 000 €**, plus 20 q de céréales et 10 sacs de farine **en compte à Paris** (ville par défaut, modifiable à l'inscription) | Permet d'acheter et de vendre dès la première minute. Réglable. |
| Ordres **à cours limité** uniquement, exécution au prix de l'ordre déjà présent, priorité prix puis ancienneté | Fonctionnement standard d'une bourse, simple à expliquer. |
| L'argent ou le stock d'un ordre est **réservé** tant que l'ordre est ouvert | Impossible de vendre deux fois la même chose. |
| Un joueur ne peut pas croiser ses propres ordres | Empêche la manipulation des prix affichés. |
| Pas de transport en P1 : le stock d'un joueur reste dans la ville où il a été acheté | Conforme à la consigne. |

### Comptes et sécurité

| Décision | Raison |
|---|---|
| Pseudo 3–20 caractères, mot de passe ≥ 8 caractères | Simple, suffisant entre amis. |
| Session de 30 jours, prolongée à chaque visite | Pas besoin de se reconnecter sur son téléphone. |
| Le **premier compte** créé est administrateur (rôle stocké, sans écran dédié en P1) | Conforme à la consigne ; les outils d'administration viendront plus tard. |
| Serveur sur `127.0.0.1` seulement | L'extérieur ne passe que par le tunnel. |

### Interface

| Décision | Raison |
|---|---|
| Thème sombre sobre et dense, une colonne sur mobile | « Professionnel » et lisible sur téléphone. |
| Carte de France en SVG dessinée à la main (contour simplifié) | Pas de service de cartes externe, pas de dépendance, fonctionne hors ligne. |
| Graphiques en SVG maison (bougies horaires, 7 jours) | Pas de bibliothèque de graphiques à charger. |
| Pas d'écran d'administration | Hors périmètre P1. |

### Non vérifié dans l'environnement de développement

Les lanceurs Windows (`start.bat`, `tunnel.bat`, `restore.bat` et les scripts PowerShell) n'ont **pas pu être exécutés** : le développement s'est fait sous Linux, sans PowerShell. Ils sont à tester en premier (voir la liste de vérification manuelle de la Pull Request).
