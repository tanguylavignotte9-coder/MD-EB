'use strict';
// Outils communs aux tests.
const { chargerRegles } = require('../server/regles');
const { Stockage } = require('../server/stockage');
const { Application } = require('../server/application');

// Lundi 5 janvier 2026, 0 h heure de Paris.
const T0 = Date.UTC(2026, 0, 4, 23, 0);
const JOUR = 86400000;
const HEURE = 3600000;

// Horloge factice : le test décide de l'heure.
function horlogeFactice(t = T0) {
  return { t, maintenant() { return this.t; }, avancer(ms) { this.t += ms; } };
}

function regles(parametres) {
  return chargerRegles({ parametres });
}

// Application complète, base en mémoire, serveur HTTP sur un port libre.
async function demarrerApp(options = {}) {
  const horloge = options.horloge || horlogeFactice();
  const app = new Application({
    regles: options.regles || regles(options.parametres),
    stockage: options.stockage || new Stockage(':memory:'),
    horloge,
    dossierSauvegardes: options.dossierSauvegardes || null,
    journal: () => {},
  });
  app.demarrer();
  let base = null;
  if (options.http !== false) {
    const adr = await app.ecouter(0, '127.0.0.1');
    base = `http://127.0.0.1:${adr.port}`;
  }
  return { app, horloge, base };
}

// Petit client HTTP qui garde le cookie de session.
function client(base) {
  let cookie = '';
  const appel = async (methode, chemin, corps, entetes = {}) => {
    const r = await fetch(base + chemin, {
      method: methode,
      headers: { 'content-type': 'application/json', 'x-mdeb': '1', ...(cookie ? { cookie } : {}), ...entetes },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    let donnees = null;
    try { donnees = await r.json(); } catch { /* pas de JSON */ }
    return { statut: r.status, donnees, entetes: r.headers };
  };
  return {
    get: (c, e) => appel('GET', c, undefined, e),
    post: (c, corps = {}, e) => appel('POST', c, corps, e),
    get cookie() { return cookie; },
  };
}

module.exports = { T0, JOUR, HEURE, horlogeFactice, regles, demarrerApp, client };
