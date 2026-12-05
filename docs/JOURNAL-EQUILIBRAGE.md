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
