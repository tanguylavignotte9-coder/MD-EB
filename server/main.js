'use strict';
/*
 * Point d'entrée du serveur MD$EB (lancé par start.bat, ou « npm start »).
 *
 *   1. lit les règles (dossier regles/) ;
 *   2. ouvre la base (data/mdeb.sqlite) et fait une sauvegarde de sécurité ;
 *   3. rattrape le temps écoulé si le serveur était éteint ;
 *   4. écoute sur http://127.0.0.1:3000 (modifiable dans regles/parametres.json, section serveur).
 *
 * Ctrl+C dans la fenêtre arrête proprement le serveur.
 */
const path = require('node:path');
const fs = require('node:fs');
const { chargerRegles } = require('./regles');
const { Stockage } = require('./stockage');
const { Application } = require('./application');
const sauvegardes = require('./sauvegardes');
const { heureLocale } = require('./temps-paris');

const RACINE = path.join(__dirname, '..');
const FICHIER_BASE = path.join(RACINE, 'data', 'mdeb.sqlite');
const DOSSIER_SAUVEGARDES = path.join(RACINE, 'backups');

function journal(message) {
  const h = new Date().toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris' });
  console.log(`[${h}] ${message}`);
}

async function principal() {
  const regles = chargerRegles();
  const existait = fs.existsSync(FICHIER_BASE);
  const stockage = new Stockage(FICHIER_BASE);

  if (existait && stockage.chargerEtat()) {
    const h = heureLocale(Date.now(), regles.parametres.temps.fuseau);
    const chemin = sauvegardes.sauvegarder(stockage, DOSSIER_SAUVEGARDES, h, regles.parametres.sauvegardes.nombreAGarder, 'demarrage');
    journal(`Sauvegarde de sécurité : backups/${path.basename(chemin)}`);
  }

  const app = new Application({ regles, stockage, dossierSauvegardes: DOSSIER_SAUVEGARDES, journal });
  app.demarrer();

  const port = Number(process.env.MDEB_PORT) || regles.parametres.serveur.port;
  const hote = process.env.MDEB_HOTE || regles.parametres.serveur.hote;
  try {
    await app.ecouter(port, hote);
  } catch (e) {
    if (e.code === 'EADDRINUSE') {
      console.error(`\nLe port ${port} est déjà utilisé. MD$EB tourne peut-être déjà dans une autre fenêtre ?`);
      console.error(`Sinon, changez "port" dans regles/parametres.json (section "serveur").\n`);
      process.exit(2);
    }
    throw e;
  }
  journal(`MD$EB est prêt : http://localhost:${port}`);
  journal('Laissez cette fenêtre ouverte. Ctrl+C pour arrêter proprement.');

  let enArret = false;
  const arreter = async (signal) => {
    if (enArret) return;
    enArret = true;
    journal(`Arrêt demandé (${signal}), sauvegarde en cours...`);
    try {
      await app.arreter();
      journal('Partie sauvegardée. À bientôt !');
    } finally {
      process.exit(0);
    }
  };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, () => arreter(s));
}

principal().catch((e) => {
  console.error('\nImpossible de démarrer MD$EB :');
  console.error(e.message || e);
  if (process.env.MDEB_DEBUG) console.error(e.stack);
  process.exit(1);
});
