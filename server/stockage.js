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
 *   actus             : le journal économique (fil d'actus)                         [P3]
 *   messages          : messagerie entre joueurs (privée et canal général)          [P3]
 *   palmares          : classements finaux des parties précédentes (gardés aux remises à zéro) [P3]
 *   reglages_historique : modifications des paramètres par l'administrateur        [P3]
 *
 * Compactage (une fois par jour, voir compacter()) : le détail récent est gardé, le reste est
 * résumé ou effacé selon parametres.historique — la base ne grossit plus sans limite :
 *   - bougies horaires → bougies journalières après bougiesHorairesJours ;
 *   - comptabilité analytique (par site, véhicule, produit) effacée après comptaDetailJours
 *     (les totaux par poste restent) ; totaux quotidiens regroupés par mois après comptaJournaliereJours ;
 *   - échanges des joueurs, notifications, messages privés effacés après N jours ;
 *   - actus et canal général : seulement les N derniers.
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
CREATE TABLE IF NOT EXISTS actus (
  id INTEGER PRIMARY KEY, t INTEGER NOT NULL, type TEXT NOT NULL, titre TEXT NOT NULL, texte TEXT,
  ville TEXT, produit TEXT, lien TEXT
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL,
  de INTEGER NOT NULL, vers INTEGER, texte TEXT NOT NULL, lu INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS messages_vers ON messages (vers, id);
CREATE INDEX IF NOT EXISTS messages_de ON messages (de, id);
CREATE TABLE IF NOT EXISTS palmares (
  id INTEGER PRIMARY KEY AUTOINCREMENT, partie INTEGER NOT NULL, debut INTEGER, fin INTEGER NOT NULL, json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reglages_historique (
  id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, compte_id INTEGER, chemin TEXT NOT NULL,
  avant REAL, apres REAL, motif TEXT
);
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
    // Migration P2 → P3 : comptes suspendus, bougies horaires ou journalières.
    const colComptes = this.db.prepare('PRAGMA table_info(comptes)').all().map((c) => c.name);
    if (!colComptes.includes('suspendu')) this.db.exec('ALTER TABLE comptes ADD COLUMN suspendu INTEGER NOT NULL DEFAULT 0');
    const colBougies = this.db.prepare('PRAGMA table_info(bougies)').all().map((c) => c.name);
    if (!colBougies.includes('pas')) this.db.exec('ALTER TABLE bougies ADD COLUMN pas INTEGER NOT NULL DEFAULT 3600000');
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
    const insActu = this.r('INSERT OR REPLACE INTO actus (id, t, type, titre, texte, ville, produit, lien) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const a of tampons.actus || []) insActu.run(a.id, a.t, a.type, a.titre, a.texte, a.ville, a.produit, a.lien);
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
    const actus = tampons.actus ? tampons.actus.splice(0) : [];
    this.actusEcrites = actus;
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
    return this.r('SELECT debut, o, h, b, c, volume AS v, valeur AS val, pas FROM bougies WHERE ville = ? AND produit = ? AND debut >= ? ORDER BY debut')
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
    return this.r('SELECT id, pseudo, admin, suspendu, cree_le, derniere_connexion FROM comptes WHERE id = ?').get(id) || null;
  }

  listeComptes() {
    return this.r('SELECT id, pseudo, admin, suspendu, cree_le, derniere_connexion FROM comptes ORDER BY id').all();
  }

  modifierCompte(id, champs) {
    if ('admin' in champs) this.r('UPDATE comptes SET admin = ? WHERE id = ?').run(champs.admin ? 1 : 0, id);
    if ('suspendu' in champs) this.r('UPDATE comptes SET suspendu = ? WHERE id = ?').run(champs.suspendu ? 1 : 0, id);
    if ('hash' in champs) this.r('UPDATE comptes SET hash = ?, sel = ? WHERE id = ?').run(champs.hash, champs.sel, id);
  }

  supprimerSessionsDe(compteId) {
    this.r('DELETE FROM sessions WHERE compte_id = ?').run(compteId);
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

  // ------------------------------------------------------------- Journal économique

  actus(limite = 50, avantId = null) {
    if (avantId) return this.r('SELECT * FROM actus WHERE id < ? ORDER BY id DESC LIMIT ?').all(avantId, limite);
    return this.r('SELECT * FROM actus ORDER BY id DESC LIMIT ?').all(limite);
  }

  // ------------------------------------------------------------------ Messages

  ecrireMessage(t, de, vers, texte) {
    const r = this.r('INSERT INTO messages (t, de, vers, texte) VALUES (?, ?, ?, ?)').run(t, de, vers, texte);
    return Number(r.lastInsertRowid);
  }

  messagesGeneraux(limite = 50) {
    return this.r(`SELECT m.id, m.t, m.de, c.pseudo AS dePseudo, m.texte FROM messages m JOIN comptes c ON c.id = m.de
      WHERE m.vers IS NULL ORDER BY m.id DESC LIMIT ?`).all(limite);
  }

  /** Conversations privées d'un joueur : dernier message et non-lus, par interlocuteur. */
  conversations(compteId) {
    return this.r(`SELECT m.autre, c.pseudo, MAX(m.id) AS dernier, MAX(m.t) AS t,
      SUM(CASE WHEN m.vers = ? AND m.lu = 0 THEN 1 ELSE 0 END) AS nonLus
      FROM (SELECT id, t, lu, vers, CASE WHEN de = ? THEN vers ELSE de END AS autre FROM messages WHERE vers IS NOT NULL AND (de = ? OR vers = ?)) m
      JOIN comptes c ON c.id = m.autre GROUP BY m.autre ORDER BY dernier DESC`).all(compteId, compteId, compteId, compteId);
  }

  messagesPrives(compteId, autre, limite = 100) {
    return this.r(`SELECT id, t, de, vers, texte FROM messages WHERE (de = ? AND vers = ?) OR (de = ? AND vers = ?) ORDER BY id DESC LIMIT ?`)
      .all(compteId, autre, autre, compteId, limite);
  }

  marquerMessagesLus(compteId, autre) {
    this.r('UPDATE messages SET lu = 1 WHERE vers = ? AND de = ? AND lu = 0').run(compteId, autre);
  }

  nbMessagesNonLus(compteId) {
    return this.r('SELECT COUNT(*) AS n FROM messages WHERE vers = ? AND lu = 0').get(compteId).n;
  }

  // ----------------------------------------------------------------- Palmarès

  archiverPalmares(partie, debut, fin, donnees) {
    this.r('INSERT INTO palmares (partie, debut, fin, json) VALUES (?, ?, ?, ?)').run(partie, debut, fin, JSON.stringify(donnees));
  }

  palmares() {
    return this.r('SELECT partie, debut, fin, json FROM palmares ORDER BY id DESC').all().map((p) => ({ ...p, ...JSON.parse(p.json), json: undefined }));
  }

  // ------------------------------------------------------------------ Réglages

  noterReglage(t, compteId, chemin, avant, apres, motif) {
    this.r('INSERT INTO reglages_historique (t, compte_id, chemin, avant, apres, motif) VALUES (?, ?, ?, ?, ?, ?)').run(t, compteId, chemin, avant, apres, motif);
  }

  historiqueReglages(limite = 100) {
    return this.r(`SELECT h.id, h.t, h.chemin, h.avant, h.apres, h.motif, c.pseudo FROM reglages_historique h
      LEFT JOIN comptes c ON c.id = h.compte_id ORDER BY h.id DESC LIMIT ?`).all(limite);
  }

  // ------------------------------------------------------------- Compactage

  /**
   * Compactage quotidien (voir l'en-tête). H = parametres.historique, t = maintenant,
   * jourDe(t) = date 'AAAA-MM-JJ' à Paris, debutJour(t) = minuit (Paris) du jour de t.
   * Retourne le nombre de lignes supprimées ou regroupées, par table.
   */
  compacter(H, t, jourDe, debutJour) {
    const J = 86400000;
    const res = {};
    this.transaction(() => {
      // 1. Bougies horaires anciennes → une bougie par jour (ouverture, plus haut, plus bas, clôture, volumes).
      const limite = debutJour(t - H.bougiesHorairesJours * J);
      const anciennes = this.r('SELECT ville, produit, debut, o, h, b, c, volume, valeur FROM bougies WHERE pas = 3600000 AND debut < ? ORDER BY ville, produit, debut').all(limite);
      const parJour = new Map();
      for (const b of anciennes) {
        const d = debutJour(b.debut);
        const cle = `${b.ville}|${b.produit}|${d}`;
        const x = parJour.get(cle);
        if (!x) parJour.set(cle, { ville: b.ville, produit: b.produit, debut: d, o: b.o, h: b.h, b: b.b, c: b.c, volume: b.volume, valeur: b.valeur });
        else Object.assign(x, { h: Math.max(x.h, b.h), b: Math.min(x.b, b.b), c: b.c, volume: x.volume + b.volume, valeur: x.valeur + b.valeur });
      }
      this.r('DELETE FROM bougies WHERE pas = 3600000 AND debut < ?').run(limite);
      const ins = this.r(`INSERT INTO bougies (ville, produit, debut, o, h, b, c, volume, valeur, pas) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 86400000)
        ON CONFLICT(ville, produit, debut) DO UPDATE SET h = max(h, excluded.h), b = min(b, excluded.b), c = excluded.c,
        volume = volume + excluded.volume, valeur = valeur + excluded.valeur, pas = 86400000`);
      for (const x of parJour.values()) ins.run(x.ville, x.produit, x.debut, x.o, x.h, x.b, x.c, x.volume, x.valeur);
      res.bougies = anciennes.length;
      // 1 bis (P5). Bougies journalières de plus d'un an → une bougie par semaine ; de plus de trois ans → une par mois
      // (le monde tourne des années : la base reste bornée, seul le détail ancien s'efface).
      res.bougiesHebdo = this.regrouperBougies(86400000, 7 * 86400000, debutJour(t - (H.bougiesJournalieresJours || 365) * J), (d) => {
        // semaine commençant le lundi (le 5 janvier 1970 est un lundi)
        return Math.floor((d + 4 * J + 12 * 3600000) / (7 * J));
      });
      res.bougiesMois = this.regrouperBougies(7 * 86400000, 30 * 86400000, debutJour(t - (H.bougiesHebdoJours || 1095) * J), (d) => jourDe(d).slice(0, 7));
      res.bougiesMois += this.regrouperBougies(86400000, 30 * 86400000, debutJour(t - (H.bougiesHebdoJours || 1095) * J), (d) => jourDe(d).slice(0, 7));
      // 2. Comptabilité : détail analytique effacé, totaux quotidiens regroupés par mois au-delà de comptaJournaliereJours.
      res.comptaDetail = Number(this.r("DELETE FROM compta_jours WHERE objet <> '' AND length(jour) = 10 AND jour < ?").run(jourDe(t - H.comptaDetailJours * J)).changes);
      const jourMois = jourDe(t - H.comptaJournaliereJours * J);
      this.r(`INSERT INTO compta_jours (entreprise, jour, objet, poste, montant)
        SELECT entreprise, substr(jour, 1, 7), '', poste, SUM(montant) FROM compta_jours WHERE objet = '' AND length(jour) = 10 AND jour < ? GROUP BY entreprise, substr(jour, 1, 7), poste
        ON CONFLICT(entreprise, jour, objet, poste) DO UPDATE SET montant = montant + excluded.montant`).run(jourMois);
      res.comptaMois = Number(this.r("DELETE FROM compta_jours WHERE objet = '' AND length(jour) = 10 AND jour < ?").run(jourMois).changes);
      // 3. Ce qui ne sert plus après quelques semaines.
      res.echanges = Number(this.r('DELETE FROM echanges_joueurs WHERE t < ?').run(t - H.echangesJours * J).changes);
      res.notifications = Number(this.r('DELETE FROM notifications WHERE t < ?').run(t - H.notificationsJours * J).changes);
      res.messagesPrives = Number(this.r('DELETE FROM messages WHERE vers IS NOT NULL AND t < ?').run(t - H.messagesPrivesJours * J).changes);
      res.messagesGeneraux = Number(this.r('DELETE FROM messages WHERE vers IS NULL AND id NOT IN (SELECT id FROM messages WHERE vers IS NULL ORDER BY id DESC LIMIT ?)').run(H.messagesGenerauxGardes).changes);
      res.actus = Number(this.r('DELETE FROM actus WHERE id NOT IN (SELECT id FROM actus ORDER BY id DESC LIMIT ?)').run(H.actusGardees).changes);
    });
    return res;
  }

  /*
   * Regroupe les bougies de pas `de` plus anciennes que `limite` en bougies de pas `vers` : une par
   * (ville, produit, groupe), où cleGroupe(debut) donne le groupe (semaine, mois). Retourne le nombre de lignes retirées.
   */
  regrouperBougies(de, vers, limite, cleGroupe) {
    const anciennes = this.r('SELECT ville, produit, debut, o, h, b, c, volume, valeur FROM bougies WHERE pas = ? AND debut < ? ORDER BY ville, produit, debut').all(de, limite);
    if (!anciennes.length) return 0;
    const groupes = new Map();
    for (const b of anciennes) {
      const cle = `${b.ville}|${b.produit}|${cleGroupe(b.debut)}`;
      const x = groupes.get(cle);
      if (!x) groupes.set(cle, { ville: b.ville, produit: b.produit, debut: b.debut, o: b.o, h: b.h, b: b.b, c: b.c, volume: b.volume, valeur: b.valeur });
      else Object.assign(x, { h: Math.max(x.h, b.h), b: Math.min(x.b, b.b), c: b.c, volume: x.volume + b.volume, valeur: x.valeur + b.valeur });
    }
    this.r('DELETE FROM bougies WHERE pas = ? AND debut < ?').run(de, limite);
    const ins = this.r(`INSERT INTO bougies (ville, produit, debut, o, h, b, c, volume, valeur, pas) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ville, produit, debut) DO UPDATE SET h = max(h, excluded.h), b = min(b, excluded.b), c = excluded.c,
      volume = volume + excluded.volume, valeur = valeur + excluded.valeur, pas = excluded.pas`);
    for (const x of groupes.values()) ins.run(x.ville, x.produit, x.debut, x.o, x.h, x.b, x.c, x.volume, x.valeur, vers);
    return anciennes.length - groupes.size;
  }

  /** Récupère la place libérée par le compactage (hebdomadaire ; quelques secondes au plus). */
  vacuum() {
    if (this.chemin !== ':memory:') this.db.exec('VACUUM');
  }

  /** Nombre de lignes par table et taille du fichier (écran d'administration). */
  statistiques() {
    const tables = {};
    for (const nom of ['bougies', 'echanges_joueurs', 'flux_journaliers', 'compta_jours', 'notifications', 'actus', 'messages', 'comptes', 'sessions', 'palmares']) {
      tables[nom] = this.r(`SELECT COUNT(*) AS n FROM ${nom}`).get().n;
    }
    let octets = 0;
    if (this.chemin !== ':memory:') {
      for (const suffixe of ['', '-wal']) {
        try { octets += fs.statSync(this.chemin + suffixe).size; } catch { /* absent */ }
      }
    }
    return { tables, octets, etatOctets: this.mesure.octets };
  }

  /** Remise à zéro du monde : on garde les comptes, les sessions, les messages, le palmarès et l'historique des réglages. */
  viderMonde() {
    this.transaction(() => {
      for (const table of ['etat', 'bougies', 'echanges_joueurs', 'flux_journaliers', 'compta_jours', 'notifications', 'actus']) this.db.exec(`DELETE FROM ${table}`);
    });
  }

  /**
   * Restaure une sauvegarde SANS arrêter le serveur : son contenu remplace celui de la base,
   * table par table, dans une transaction. Les sessions en cours sont gardées (sauf celles de
   * comptes qui n'existaient pas encore dans la sauvegarde).
   * La sauvegarde est d'abord ouverte avec ce même code, ce qui met son schéma à jour.
   */
  restaurerDepuis(fichier) {
    const copie = `${fichier}.restauration`;
    fs.copyFileSync(fichier, copie);
    try {
      new Stockage(copie).fermer(); // met à jour le schéma de la copie (anciennes sauvegardes)
      this.db.prepare('ATTACH DATABASE ? AS src').run(copie);
      try {
        this.transaction(() => {
          this.db.exec('PRAGMA defer_foreign_keys = ON');
          for (const table of ['etat', 'comptes', 'bougies', 'echanges_joueurs', 'flux_journaliers', 'compta_jours', 'notifications', 'actus', 'messages', 'palmares', 'reglages_historique', 'meta']) {
            const cols = this.db.prepare(`PRAGMA src.table_info(${table})`).all().map((c) => c.name);
            if (!cols.length) continue;
            this.db.exec(`DELETE FROM main.${table}`);
            const liste = cols.join(', ');
            this.db.exec(`INSERT INTO main.${table} (${liste}) SELECT ${liste} FROM src.${table}`);
          }
          this.db.exec('DELETE FROM main.sessions WHERE compte_id NOT IN (SELECT id FROM main.comptes)');
        });
      } finally {
        this.db.exec('DETACH DATABASE src');
      }
    } finally {
      for (const f of [copie, `${copie}-wal`, `${copie}-shm`]) fs.rmSync(f, { force: true });
    }
    this.req = {};
  }

  lireMeta(cle) {
    const l = this.r('SELECT valeur FROM meta WHERE cle = ?').get(cle);
    return l ? l.valeur : null;
  }

  ecrireMeta(cle, valeur) {
    this.r('INSERT INTO meta (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(cle, String(valeur));
  }

  // ------------------------------------------------------------- Sauvegardes

  /** Copie cohérente de la base (même pendant que le serveur tourne). */
  copierVers(chemin) {
    this.db.prepare('VACUUM INTO ?').run(chemin);
  }
}

module.exports = { Stockage };
