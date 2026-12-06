# Administrer le monde

Page réservée à l'**administrateur** (le premier compte créé, et ceux qu'il nomme). Toutes ces actions sont vérifiées par le serveur : un joueur ordinaire ne peut rien en faire, même en bricolant son navigateur. Le guide complet est dans `docs/ADMIN.md`.

- **Santé du monde** : masse monétaire et écart comptable (il doit rester à 0 €), temps de calcul d'un pas, taille de l'état et de la base, connectés.
- **Événements** : déclencher tout de suite, programmer (avec ou sans rumeur), annuler.
- **Réglages en direct** : taxe, revenus des habitants, marge des entreprises installées, fréquence des événements... Chaque valeur est bornée, chaque changement est noté dans l'historique et réversible (bouton « Défaut »).
- **Comptes** : nouveau mot de passe, suspension, nommer ou retirer un administrateur.
- **Sauvegardes** : créer, télécharger, restaurer (une sauvegarde de l'état actuel est faite avant).
- **Annonce** : un message à tous les joueurs, dans le journal.
- **Remise à zéro** : double confirmation ; sauvegarde automatique et palmarès archivé avant ; tout le monde repart avec le même capital. Les comptes, les messages, le palmarès et les réglages sont gardés.
