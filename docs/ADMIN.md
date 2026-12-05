# Guide de l'administrateur

Ce guide est pour la personne qui fait tourner le serveur MD$EB sur son PC Windows et qui administre le monde. Les joueurs, eux, n'ont besoin que de l'adresse du jeu.

## 1. Faire tourner le jeu pendant des mois

### Lancer

- **`start.bat`** (double-clic) : télécharge Node.js portable la première fois, puis démarre le serveur et ouvre le navigateur. Le **premier compte créé est administrateur**.
- Laissez la fenêtre ouverte. `Ctrl+C` arrête proprement (la partie est sauvegardée).
- Si le serveur **plante**, `start.bat` le **relance tout seul** au bout de 10 secondes ; la partie reprend depuis la dernière sauvegarde (quelques minutes au pire). Après 5 plantages en 10 minutes, il abandonne et affiche un message : lisez alors le journal.
- Le PC s'est éteint, Windows a redémarré ? Relancez `start.bat` : le monde **rattrape** le temps écoulé (jusqu'à 60 jours ; au-delà, le temps est sauté, et l'écran d'administration l'indique).

Conseil : pour que le jeu redémarre après un redémarrage de Windows, placez un raccourci vers `start.bat` dans le dossier *Démarrage* (touche Windows + R, tapez `shell:startup`, Entrée, puis glissez-y un raccourci). Aucun droit administrateur n'est nécessaire.

### Le journal du serveur

- Tout ce qu'affiche la fenêtre est aussi écrit dans **`logs\serveur.log`** (avec la date).
- Quand ce fichier dépasse 2 Mo, il devient `serveur.1.log` (puis `serveur.2.log`...). On garde 5 anciens fichiers : **12 Mo au plus**, jamais plus. Réglable dans `regles/parametres.json`, section `serveur` (`journalTailleMaxOctets`, `journalFichiersGardes`).
- Un plantage est noté avec le mot **PLANTAGE** et le détail de l'erreur.

### La place sur le disque

- La partie est dans `data\mdeb.sqlite`. Elle ne grossit pas indéfiniment : chaque nuit, après la sauvegarde, l'**historique est compacté** (bougies de prix horaires résumées en bougies journalières après 35 jours, détail comptable résumé, vieux messages, notifications et échanges effacés — durées dans `regles/parametres.json`, section `historique`). Le dimanche, la base est réorganisée pour rendre la place libérée.
- L'état du monde en mémoire reste petit (environ 600 Ko avec 20 joueurs, mesuré sur 90 jours de simulation) : il ne dépend pas de la durée de la partie.
- Les sauvegardes (`backups\`) : une par nuit et une à chaque démarrage, les 14 dernières sont gardées.

## 2. Ouvrir le jeu à vos amis

### Tunnel rapide (par défaut)

Double-cliquez sur **`tunnel.bat`** (après `start.bat`). Une adresse `https://….trycloudflare.com` s'affiche et est copiée : envoyez-la. Elle **change à chaque lancement** de `tunnel.bat`. Aucun compte n'est nécessaire.

### Adresse fixe (facultatif)

Pour garder la même adresse pendant des mois, il faut un **compte Cloudflare gratuit** et un **nom de domaine** géré par Cloudflare (quelques euros par an).

1. Sur <https://one.dash.cloudflare.com>, menu **Networks → Tunnels → Create a tunnel**, type *Cloudflared*, donnez-lui un nom (« mdeb »).
2. À l'étape d'installation, Cloudflare montre une commande contenant un long **jeton** (après `--token`). Copiez **seulement le jeton** dans un fichier texte **`tools\tunnel-jeton.txt`** (dans le dossier du jeu).
3. Étape *Public hostname* : choisissez un sous-domaine (par exemple `jeu.mondomaine.fr`), type **HTTP**, URL **`127.0.0.1:3000`**.
4. Écrivez l'adresse complète (`https://jeu.mondomaine.fr`) dans **`tools\tunnel-adresse.txt`**.
5. Double-cliquez sur `tunnel.bat` : il utilise ce tunnel. Pour revenir au tunnel rapide, supprimez `tools\tunnel-jeton.txt`.

Le jeton est un secret : ne le partagez pas (le dossier `tools\` n'est jamais envoyé sur GitHub).

## 3. L'écran d'administration (menu « Admin »)

Visible seulement par les administrateurs, et **chaque action est vérifiée par le serveur** : un joueur ordinaire reçoit un refus même s'il forge la requête. Il est utilisable sur smartphone.

| Section | Ce qu'on y fait |
|---|---|
| **Santé du monde** | Masse monétaire et **écart comptable** (doit rester à **0 €** : sinon, c'est un bug, prévenez le développeur), temps d'un pas (normalement 2 à 6 ms ; un peu plus à chaque heure pile, quand négociants et transporteurs PNJ agissent), taille de l'état et de la base, connectés, nombre de joueurs, d'entreprises et de concurrents PNJ, sources et puits d'argent d'hier et d'aujourd'hui. Depuis P4, le volet **Monde physique** donne le prix de l'électricité, la production et les pertes du réseau d'hier, les convois PNJ en route, les lots des négociants en attente sur la bourse de fret et, si la partie a été migrée, le **rapport de migration**. |
| **Événements** | Déclencher un événement tout de suite, le **programmer** dans N heures (avec ou sans rumeur dans le journal — vos rumeurs disent toujours vrai), choisir la ville et la durée, **annuler** un événement en cours. Pendant les 14 premiers jours d'un monde neuf, il n'y a pas d'événement aléatoire, mais vous pouvez en déclencher. |
| **Réglages en direct** | Taxe, revenus des habitants, marge des PNJ, fréquence des événements, concurrents... Chaque valeur a des **bornes** (refus au-delà), le changement s'applique au **prochain pas** sans redémarrer, il est noté dans l'**historique** (qui, quand, avant, après, motif), et le bouton **Défaut** le défait. |
| **Comptes** | Générer un **nouveau mot de passe** (à transmettre en privé ; les sessions du joueur sont fermées), **suspendre** / réactiver (le joueur ne peut plus se connecter ; ses entreprises continuent), **nommer** ou retirer un administrateur. Vous ne pouvez ni vous suspendre ni vous retirer vos propres droits. |
| **Sauvegardes** | Sauvegarder maintenant, **télécharger** un fichier (pour le garder ailleurs), **restaurer** (double confirmation ; l'état actuel est sauvegardé juste avant, sous le nom `…-avantrestauration`). Les joueurs connectés voient leur écran se recharger. |
| **Annonce** | Un message à tous, publié dans le journal et affiché en bandeau aux connectés. |
| **Remise à zéro** | Recopiez la phrase demandée puis confirmez. Avant : **sauvegarde automatique** (`…-avantreset`) et **palmarès archivé**. Après : monde neuf, chaque joueur inscrit repart avec le **même capital**, dans sa ville d'origine. Gardés : comptes, messages, palmarès, vos réglages. |

La restauration depuis `restore.bat` (serveur arrêté) marche toujours, comme avant.

## 4. Que surveiller ?

- **Écart comptable ≠ 0 €** : bug, faites une sauvegarde et prévenez le développeur.
- **Temps d'un pas > 100 ms** de façon durable : anormal, regardez le journal.
- **Base > 200 Mo** : anormal (le compactage devrait l'en empêcher).
- **`PLANTAGE` dans `logs\serveur.log`** : notez la date et l'erreur.
- Un joueur se plaint de messages désagréables : suspendez le compte, puis discutez-en.
- **Une ville manque d'un produit essentiel** (prix très haut, plaintes) : regardez le marché dans *Marchés* (qui le vend : producteur, négociant, port ?) et les événements en cours (grève des dockers, arrêt de centrale...). Le réglage `fret` et les marges des négociants se règlent en direct.

### Depuis la version 0.5 (P5)

- **Entreprises PNJ** : menu *PNJ* (liste, profils, décisions). Un PNJ qui ferme, investit ou fait faillite l'écrit dans le *Journal*. Les sociétés PNJ en faillite sont normales (quelques-unes par an) ; ce qui ne l'est pas : un produit essentiel absent de toute une région pendant plusieurs jours (regardez *Marchés*, puis *Réseau* pour l'électricité).
- **Réseau électrique** : menu *Réseau*. Une ligne orange est saturée (les prix divergent de part et d'autre), une ligne rouge pointillée est en panne. Le gestionnaire (Haute Tension de France) renforce tout seul les lignes saturées. Vous pouvez déclencher une `panne-ligne` ou des `travaux-ligne` depuis *Événements* en choisissant une ville desservie.
- **Réglages ajoutés** : accise reversée aux habitants (équilibre de la masse monétaire), marge maximale des PNJ sur les produits essentiels, emplacements réservés aux joueurs.
- **Taille** : l'état reste sous 3 Mo ; la base ne grossit plus de façon illimitée (les bougies de plus d'un an sont regroupées par semaine, celles de plus de trois ans par mois).

### Depuis la version 1.0 (V1)

- **Rien ne change dans le jeu** : même monde, mêmes règles, même partie (aucune migration). Mettre à jour : voir le README, « Mettre à jour le jeu et changer de branche » (le PC de jeu suit la branche `main`).
- **Quatre réglages en plus** dans *Réglages en direct* : réserves des producteurs PNJ pendant une rumeur, patience d'un PNJ inactif avant fermeture, prix limite des matériaux d'entretien, vitesse de référence du fret.
- **Si le serveur refuse de démarrer** avec « Règles invalides : paramètres manquants dans regles/parametres.json » : un fichier de règles modifié à la main a perdu une ligne (ou une valeur est mal écrite, par exemple `"450"` au lieu de `450`). Le message nomme le paramètre ; remettez-le (sa valeur d'origine est sur GitHub), puis relancez `start.bat`.

## 5. Avant d'ouvrir le jeu aux joueurs

- [ ] `start.bat` démarre, le navigateur s'ouvre, le premier compte (le vôtre) est administrateur.
- [ ] Dans *Admin → Santé*, l'écart comptable est à 0 €.
- [ ] `tunnel.bat` donne une adresse qui s'ouvre depuis un smartphone en 4G (pas en Wi-Fi).
- [ ] Une sauvegarde a été faite et **téléchargée** ailleurs (clé USB, cloud).
- [ ] Un raccourci vers `start.bat` est dans le dossier *Démarrage* de Windows (facultatif).
- [ ] Le PC ne se met pas en veille (Paramètres → Système → Alimentation : « Jamais » sur secteur).
- [ ] Vous avez lu la page *Nouveautés* du wiki pour savoir quoi annoncer.
- [ ] **Passage à la version 1.0** : rien à faire, la partie 0.6 (ou 0.5) continue telle quelle.
- [ ] **Passage à la version 0.5** : une partie 0.4 est migrée automatiquement au premier démarrage (comptes, entreprises, argent et stocks gardés ; les entreprises PNJ reçoivent identité et tempérament). Pour un monde **parfaitement sain dès le premier jour** (sociétés PNJ d'origine, zones industrielles, flottes neuves), faites : *Admin → Sauvegardes → Sauvegarder maintenant*, téléchargez le fichier, puis *Admin → Remise à zéro*. Ne le faites qu'une fois, juste avant d'ouvrir.
