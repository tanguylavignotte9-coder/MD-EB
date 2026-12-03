'use strict';
/*
 * Journal du serveur écrit dans un fichier, de taille bornée (le jeu doit tourner des mois).
 *
 * logs/serveur.log reçoit chaque ligne. Quand il dépasse tailleMax octets, il est renommé
 * serveur.1.log, l'ancien serveur.1.log devient serveur.2.log, etc. ; au-delà de `gardes`
 * fichiers, le plus ancien est effacé. Place maximale : (gardes + 1) × tailleMax.
 *
 * Une erreur d'écriture (disque plein, fichier verrouillé) ne doit jamais arrêter le jeu :
 * elle est ignorée (la ligne reste visible dans la fenêtre).
 */
const fs = require('node:fs');
const path = require('node:path');

class JournalFichier {
  constructor(dossier, { tailleMax = 2_000_000, gardes = 5, nom = 'serveur' } = {}) {
    this.dossier = dossier;
    this.tailleMax = tailleMax;
    this.gardes = gardes;
    this.nom = nom;
    this.fichier = path.join(dossier, `${nom}.log`);
    try {
      fs.mkdirSync(dossier, { recursive: true });
      this.taille = fs.existsSync(this.fichier) ? fs.statSync(this.fichier).size : 0;
    } catch {
      this.taille = 0;
    }
  }

  ancien(n) {
    return path.join(this.dossier, `${this.nom}.${n}.log`);
  }

  tourner() {
    try {
      const dernier = this.ancien(this.gardes);
      if (fs.existsSync(dernier)) fs.rmSync(dernier);
      for (let n = this.gardes - 1; n >= 1; n--) if (fs.existsSync(this.ancien(n))) fs.renameSync(this.ancien(n), this.ancien(n + 1));
      if (this.gardes >= 1) fs.renameSync(this.fichier, this.ancien(1));
      else fs.rmSync(this.fichier);
    } catch { /* on continue avec le même fichier */ }
    this.taille = 0;
  }

  ecrire(ligne) {
    const texte = `${ligne}\n`;
    const octets = Buffer.byteLength(texte);
    if (this.taille > 0 && this.taille + octets > this.tailleMax) this.tourner();
    try {
      fs.appendFileSync(this.fichier, texte);
      this.taille += octets;
    } catch { /* disque plein, fichier verrouillé : tant pis pour le fichier */ }
  }
}

module.exports = { JournalFichier };
