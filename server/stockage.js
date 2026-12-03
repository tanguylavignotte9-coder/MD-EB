'use strict';
/*
 * Persistance sur disque avec SQLite (module node:sqlite intégré à Node.js :
 * rien à compiler, rien à installer).
 *
 * Contenu de la base (fichier ./data/mdeb.sqlite) :
 *   etat              : l'état complet de la simulation (une seule ligne, en JSON)
 *   comptes, sessions : joueurs et connexions
 *   bougies           : historique des prix (une ligne par marché et par heure)
 *   echanges_joueurs  : toutes les transactions des joueurs
 *   flux_journaliers  : grand livre de l'argent, jour par jour
 *   compta_jours      : comptabilité des entreprises des joueurs, jour par jour, par poste
 *                       (et par objet analytique : site, véhicule, produit)
 *   notifications     : messages de l'app aux joueurs (camion arrivé, site à l'arrêt...)
 *
 * Chaque modification (pas de simulation, ordre d'un joueur, inscription) est enregistrée
 * dans UNE transaction : en cas de coupure brutale, on retrouve soit l'avant, soit l'après,
 * jamais un mélange.
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (cle TEXT PRIMARY KEY, valeur TEXT);
CREATE TABLE IF NOT EXISTS etat (id INTEGER PRIMARY KEY CHECK (id = 1), t INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS comptes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pseudo TEXT NOT NULL UNIQUE COLLATE NOCASE,
  hash TEXT NOT NULL,
  sel TEXT NOT NULL,
  admin INTEGER NOT NULL DEFAULT 0,
  cree_le INTEGER NOT NULL,
  derniere_connexion INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  jeton_hash TEXT PRIMARY KEY,
  compte_id INTEGER NOT NULL REFERENCES comptes(id),
  cree_le INTEGER NOT NULL,
  expire_le INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS bougies (
  ville TEXT NOT NULL, produit TEXT NOT NULL, debut INTEGER NOT NULL,
  o INTEGER, h INTEGER, b INTEGER, c INTEGER, volume INTEGER, valeur INTEGER,
  PRIMARY KEY (ville, produit, debut)
);
CREATE TABLE IF NOT EXISTS echanges_joueurs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  t INTEGER NOT NULL, compte_id INTEGER NOT NULL, ville TEXT NOT NULL, produit TEXT NOT NULL,
  sens TEXT NOT NULL, quantite INTEGER NOT NULL, prix INTEGER NOT NULL, taxe INTEGER NOT NULL, contrepartie TEXT
);
CREATE INDEX IF NOT EXISTS echanges_joueurs_compte ON echanges_joueurs (compte_id, t);
CREATE TABLE IF NOT EXISTS flux_journaliers (
  jour TEXT NOT NULL, categorie TEXT NOT NULL, montant INTEGER NOT NULL,
  PRIMARY KEY (jour, categorie)
);
CREATE TABLE IF NOT EXISTS compta_jours (
  entreprise TEXT NOT NULL, jour TEXT NOT NULL, objet TEXT NOT NULL, poste TEXT NOT NULL, montant REAL NOT NULL,
  PRIMARY KEY (entreprise, jour, objet, poste)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  t INTEGER NOT NULL, compte_id INTEGER NOT NULL, entreprise TEXT, type TEXT NOT NULL,
  texte TEXT NOT NULL, lien TEXT, lue INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS notifications_compte ON notifications (compte_id, id);
`;

class Stockage {
  /** @param chemin fichier SQLite, ou ':memory:' pour les tests */
  constructor(chemin) {
    if (chemin !== ':memory:') fs.mkdirSync(path.dirname(chemin), { recursive: true });
    this.chemin = chemin;
    this.db = new DatabaseSync(chemin);
    if (chemin !== ':memory:') this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    // Migration P1 → P2 : les échanges indiquent l'entreprise concernée.
    const colonnes = this.db.prepare('PRAGMA table_info(echanges_joueurs)').all().map((c) => c.name);
    if (!colonnes.includes('entreprise')) this.db.exec('ALTER TABLE echanges_joueurs ADD COLUMN entreprise TEXT');
    this.req = {};
    // Mesure du coût des sauvegardes (rapport de simulation).
    this.mesure = { ecritures: 0, ms: 0, octets: 0 };
  }

  // Requête préparée mise en cache.
  r(sql) {
    if (!this.req[sql]) this.req[sql] = this.db.prepare(sql);
    return this.req[sql];
  }

  transaction(fn) {
    this.db.exec('BEGIN');
    try {
      const res = fn();
      this.db.exec('COMMIT');
      return res;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  fermer() {
    this.db.close();
  }

  // ------------------------------------------------------------- Simulation

  chargerEtat() {
    const ligne = this.r('SELECT json FROM etat WHERE id = 1').get();
    return ligne ? JSON.parse(ligne.json) : null;
  }

  /**
   * Sauvegarde l'état et vide les tampons d'écriture de la simulation.
   * À appeler DANS une transaction (voir sauverSimulation).
   */
  _ecrireSimulation(simulation) {
    const debut = process.hrtime.bigint();
    const etat = simulation.etat;
    const json = JSON.stringify(etat);
    this.r('INSERT INTO etat (id, t, json) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET t = excluded.t, json = excluded.json')
      .run(etat.dernierPas, json);
    const tampons = simulation.aEcrire;
    const insBougie = this.r(`INSERT INTO bougies (ville, produit, debut, o, h, b, c, volume, valeur) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ville, produit, debut) DO UPDATE SET h = max(h, excluded.h), b = min(b, excluded.b), c = excluded.c,
      volume = volume + excluded.volume, valeur = valeur + excluded.valeur`);
    for (const b of tampons.bougies) insBougie.run(b.ville, b.produit, b.debut, b.o, b.h, b.b, b.c, b.v, b.val);
    const insEchange = this.r(`INSERT INTO echanges_joueurs (t, compte_id, entreprise, ville, produit, sens, quantite, prix, taxe, contrepartie)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const e of tampons.echangesJoueurs) insEchange.run(e.t, e.compteId, e.entreprise || null, e.ville, e.produit, e.sens, e.quantite, e.prix, e.taxe, e.contrepartie);
    const insCompta = this.r(`INSERT INTO compta_jours (entreprise, jour, objet, poste, montant) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(entreprise, jour, objet, poste) DO UPDATE SET montant = montant + excluded.montant`);
    for (const c of tampons.comptaJours) {
      for (const [poste, m] of Object.entries(c.postes)) if (m) insCompta.run(c.entreprise, c.jour, '', poste, m);
      for (const [objet, postes] of Object.entries(c.analytique)) {
        for (const [poste, m] of Object.entries(postes)) if (m) insCompta.run(c.entreprise, c.jour, objet, poste, m);
      }
    }
    const insNotif = this.r('INSERT INTO notifications (t, compte_id, entreprise, type, texte, lien) VALUES (?, ?, ?, ?, ?, ?)');
    const ecrites = [];
    for (const n of tampons.notifications) {
      const r = insNotif.run(n.t, n.compteId, n.entreprise, n.type, n.texte, n.lien);
      ecrites.push({ ...n, id: Number(r.lastInsertRowid) });
    }
    const insFlux = this.r('INSERT INTO flux_journaliers (jour, categorie, montant) VALUES (?, ?, ?) ON CONFLICT(jour, categorie) DO UPDATE SET montant = excluded.montant');
    for (const j of tampons.journees) {
      for (const [cat, m] of Object.entries(j.flux)) insFlux.run(j.jour, cat, m);
      for (const [cat, m] of Object.entries(j.internes)) insFlux.run(j.jour, `interne:${cat}`, m);
    }
    tampons.bougies.length = 0;
    tampons.echangesJoueurs.length = 0;
    tampons.journees.length = 0;
    tampons.comptaJours.length = 0;
    tampons.notifications.length = 0;
    this.mesure.ecritures += 1;
    this.mesure.ms += Number(process.hrtime.bigint() - debut) / 1e6;
    this.mesure.octets = json.length;
    return ecrites;
  }

  /** Sauvegarde dans une transaction ; retourne les notifications écrites (pour les envoyer). */
  sauverSimulation(simulation, enPlus = null) {
    return this.transaction(() => {
      if (enPlus) enPlus();
      return this._ecrireSimulation(simulation);
    });
  }

  // ----------------------------------------------------------- Comptabilité

  /** Lignes de comptabilité d'une entreprise depuis un jour donné (inclus). */
  comptaDepuis(entreprise, jourMin) {
    return this.r('SELECT jour, objet, poste, montant FROM compta_jours WHERE entreprise = ? AND jour >= ?').all(entreprise, jourMin);
  }

  // ----------------------------------------------------------- Notifications

  notifications(compteId, limite = 50) {
    return this.r('SELECT id, t, entreprise, type, texte, lien, lue FROM notifications WHERE compte_id = ? ORDER BY id DESC LIMIT ?').all(compteId, limite);
  }

  nbNonLues(compteId) {
    return this.r('SELECT COUNT(*) AS n FROM notifications WHERE compte_id = ? AND lue = 0').get(compteId).n;
  }

  marquerLues(compteId) {
    this.r('UPDATE notifications SET lue = 1 WHERE compte_id = ? AND lue = 0').run(compteId);
  }

  // On ne garde que les N dernières notifications de chaque joueur.
  purgerNotifications(garder) {
    this.r(`DELETE FROM notifications WHERE id IN (SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY compte_id ORDER BY id DESC) AS rang FROM notifications) WHERE rang > ?)`).run(garder);
  }

  bougies(ville, produit, depuis) {
    return this.r('SELECT debut, o, h, b, c, volume AS v, valeur AS val FROM bougies WHERE ville = ? AND produit = ? AND debut >= ? ORDER BY debut')
      .all(ville, produit, depuis);
  }

  // Dernière bougie fermée au plus tard à l'instant t (pour comparer « il y a 24 h »).
  bougieAvant(ville, produit, t) {
    return this.r('SELECT debut, c FROM bougies WHERE ville = ? AND produit = ? AND debut <= ? ORDER BY debut DESC LIMIT 1').get(ville, produit, t) || null;
  }

  echangesJoueur(compteId, limite = 50) {
    return this.r('SELECT t, entreprise, ville, produit, sens, quantite, prix, taxe, contrepartie FROM echanges_joueurs WHERE compte_id = ? ORDER BY id DESC LIMIT ?')
      .all(compteId, limite);
  }

  fluxJournaliers(nbJours = 30) {
    return this.r('SELECT jour, categorie, montant FROM flux_journaliers WHERE jour IN (SELECT DISTINCT jour FROM flux_journaliers ORDER BY jour DESC LIMIT ?) ORDER BY jour')
      .all(nbJours);
  }

  // ----------------------------------------------------------------- Comptes

  nbComptes() {
    return this.r('SELECT COUNT(*) AS n FROM comptes').get().n;
  }

  creerCompte(pseudo, hash, sel, admin, t) {
    const res = this.r('INSERT INTO comptes (pseudo, hash, sel, admin, cree_le) VALUES (?, ?, ?, ?, ?)').run(pseudo, hash, sel, admin ? 1 : 0, t);
    return Number(res.lastInsertRowid);
  }

  compteParPseudo(pseudo) {
    return this.r('SELECT * FROM comptes WHERE pseudo = ?').get(pseudo) || null;
  }

  compteParId(id) {
    return this.r('SELECT id, pseudo, admin, cree_le FROM comptes WHERE id = ?').get(id) || null;
  }

  marquerConnexion(id, t) {
    this.r('UPDATE comptes SET derniere_connexion = ? WHERE id = ?').run(t, id);
  }

  creerSession(jetonHash, compteId, t, expire) {
    this.r('INSERT INTO sessions (jeton_hash, compte_id, cree_le, expire_le) VALUES (?, ?, ?, ?)').run(jetonHash, compteId, t, expire);
  }

  session(jetonHash) {
    return this.r('SELECT * FROM sessions WHERE jeton_hash = ?').get(jetonHash) || null;
  }

  prolongerSession(jetonHash, expire) {
    this.r('UPDATE sessions SET expire_le = ? WHERE jeton_hash = ?').run(expire, jetonHash);
  }

  supprimerSession(jetonHash) {
    this.r('DELETE FROM sessions WHERE jeton_hash = ?').run(jetonHash);
  }

  purgerSessions(t) {
    this.r('DELETE FROM sessions WHERE expire_le < ?').run(t);
  }

  // ------------------------------------------------------------- Sauvegardes

  /** Copie cohérente de la base (même pendant que le serveur tourne). */
  copierVers(chemin) {
    this.db.prepare('VACUUM INTO ?').run(chemin);
  }
}

module.exports = { Stockage };
