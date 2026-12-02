'use strict';
/*
 * Sauvegardes automatiques de la base dans ./backups.
 *
 * - Une sauvegarde au démarrage du serveur, puis une par jour (à l'heure de Paris fixée
 *   par sauvegardes.heureLocale).
 * - On garde les N plus récentes (sauvegardes.nombreAGarder), les plus anciennes sont effacées.
 * - Chaque sauvegarde est un fichier SQLite complet et autonome : pour restaurer, il suffit
 *   de le copier à la place de data/mdeb.sqlite, serveur arrêté (voir README et restore.bat).
 */
const fs = require('node:fs');
const path = require('node:path');

const MOTIF = /^mdeb-\d{4}-\d{2}-\d{2}_\d{2}h\d{2}(-[a-z]+)?\.sqlite$/;

function nomFichier(h, suffixe = '') {
  return `mdeb-${h.date}_${String(h.heure).padStart(2, '0')}h${String(h.minute).padStart(2, '0')}${suffixe ? `-${suffixe}` : ''}.sqlite`;
}

function lister(dossier) {
  if (!fs.existsSync(dossier)) return [];
  return fs.readdirSync(dossier).filter((f) => MOTIF.test(f)).sort();
}

/**
 * Crée une sauvegarde et supprime les plus anciennes.
 * @returns chemin du fichier créé
 */
function sauvegarder(stockage, dossier, h, garder, suffixe = '') {
  fs.mkdirSync(dossier, { recursive: true });
  const chemin = path.join(dossier, nomFichier(h, suffixe));
  if (fs.existsSync(chemin)) fs.unlinkSync(chemin); // même minute : on remplace
  stockage.copierVers(chemin);
  const fichiers = lister(dossier);
  for (const vieux of fichiers.slice(0, Math.max(0, fichiers.length - garder))) {
    fs.unlinkSync(path.join(dossier, vieux));
  }
  return chemin;
}

module.exports = { sauvegarder, lister };
