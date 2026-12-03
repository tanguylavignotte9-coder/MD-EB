'use strict';
// Tests du jalon P3 (serveur) : écran d'administration (droits vérifiés côté serveur), réglages
// en direct, événements, comptes, sauvegardes et restauration, remise à zéro, messagerie,
// classement et profils publics, compactage de l'historique, migration de la base.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { demarrerApp, client, JOUR, HEURE } = require('./aide');
const { Stockage } = require('../server/stockage');
const argent = require('../server/moteur/argent');

const PARAMS = { securite: { inscriptionsMaxParIpParHeure: 50 } };

async function avecApp(fn, options = {}) {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'mdeb-p3-'));
  const { app, horloge, base } = await demarrerApp({ parametres: PARAMS, dossierSauvegardes: dossier, ...options });
  try {
    await fn({ app, horloge, base, dossier });
  } finally {
    await app.arreter();
    fs.rmSync(dossier, { recursive: true, force: true });
  }
}

async function inscrire(base, pseudo) {
  const c = client(base);
  const r = await c.post('/api/inscription', { pseudo, motDePasse: 'motdepasse' });
  assert.equal(r.statut, 200, JSON.stringify(r.donnees));
  return c;
}

test("administration : toutes les routes sont refusées à un joueur ordinaire (et sans connexion)", async () => {
  await avecApp(async ({ base }) => {
    await inscrire(base, 'Admin');
    const joueur = await inscrire(base, 'Joueur');
    const anonyme = client(base);
    const routes = [
      ['get', '/api/admin/sante'], ['get', '/api/admin/reglages'], ['post', '/api/admin/reglages', { chemin: 'argent.taxeTransaction', valeur: 1 }],
      ['get', '/api/admin/evenements'], ['post', '/api/admin/evenements', { type: 'fete-locale', ville: 'paris' }],
      ['post', '/api/admin/evenements/annuler', { id: 'ev1' }], ['get', '/api/admin/comptes'], ['post', '/api/admin/comptes/1', { suspendu: true }],
      ['post', '/api/admin/comptes/1/mot-de-passe'], ['get', '/api/admin/sauvegardes'], ['get', '/api/admin/sauvegardes/fichier?nom=x'],
      ['post', '/api/admin/sauvegardes/restaurer', { nom: 'x' }], ['post', '/api/admin/reinitialiser', { confirmation: 'REMETTRE LE MONDE A ZERO' }],
      ['post', '/api/admin/annonce', { titre: 'Coucou', texte: 'x' }],
    ];
    for (const [m, chemin, corps] of routes) {
      assert.equal((await joueur[m](chemin, corps)).statut, 403, `${chemin} refusé au joueur`);
      assert.equal((await anonyme[m](chemin, corps)).statut, 401, `${chemin} refusé sans connexion`);
    }
  });
});

test('administration : santé du monde, réglage en direct validé, historisé et réversible', async () => {
  await avecApp(async ({ app, base }) => {
    const admin = await inscrire(base, 'Admin');
    const s = await admin.get('/api/admin/sante');
    assert.equal(s.statut, 200);
    assert.equal(s.donnees.ecart, 0, 'aucun écart de masse monétaire');
    assert.ok(s.donnees.etatOctets > 0 && s.donnees.pas && s.donnees.tables);
    const P = app.regles.parametres;
    const avant = P.argent.taxeTransaction;
    assert.equal((await admin.post('/api/admin/reglages', { chemin: 'argent.taxeTransaction', valeur: 99 })).statut, 400, 'hors bornes');
    assert.equal((await admin.post('/api/admin/reglages', { chemin: 'argent.inconnu', valeur: 1 })).statut, 400);
    assert.equal((await admin.post('/api/admin/reglages', { chemin: 'argent.taxeTransaction', valeur: '1' })).statut, 400, 'un nombre est attendu');
    const r = await admin.post('/api/admin/reglages', { chemin: 'argent.taxeTransaction', valeur: 1, motif: 'test' });
    assert.equal(r.statut, 200);
    assert.equal(P.argent.taxeTransaction, 0.01, 'appliqué tout de suite');
    assert.equal(app.simulation.etat.reglages['argent.taxeTransaction'], 0.01, 'gardé dans la partie');
    const liste = await admin.get('/api/admin/reglages');
    assert.equal(liste.donnees.historique[0].motif, 'test');
    assert.ok(liste.donnees.reglages.find((g) => g.chemin === 'argent.taxeTransaction').modifie);
    await admin.post('/api/admin/reglages', { chemin: 'argent.taxeTransaction', valeur: null });
    assert.equal(P.argent.taxeTransaction, avant, 'retour à la valeur du fichier');
  });
});

test("administration : déclencher et annuler un événement, annonce dans le journal", async () => {
  await avecApp(async ({ app, base }) => {
    const admin = await inscrire(base, 'Admin');
    assert.equal((await admin.post('/api/admin/evenements', { type: 'mauvaise-recolte', ville: 'marseille' })).statut, 400);
    const r = await admin.post('/api/admin/evenements', { type: 'greve-transports', ville: 'lyon', dureeH: 12 });
    assert.equal(r.statut, 200);
    assert.equal(r.donnees.statut, 'actif');
    assert.equal(app.simulation.effets.transport('lyon'), 1, 'les facteurs du pas en cours ne changent pas en plein pas');
    const liste = await admin.get('/api/admin/evenements');
    assert.ok(liste.donnees.catalogue.length >= 10);
    assert.equal(liste.donnees.liste[0].statut, 'actif');
    assert.equal((await admin.post('/api/admin/evenements/annuler', { id: r.donnees.id })).statut, 200);
    assert.equal((await admin.post('/api/admin/annonce', { titre: 'Bienvenue', texte: 'La partie commence.' })).statut, 200);
    const actus = await admin.get('/api/actus');
    assert.ok(actus.donnees.actus.some((a) => a.type === 'annonce' && a.titre === 'Bienvenue'));
    assert.ok(actus.donnees.actus.some((a) => a.type === 'evenement'));
  });
});

test('administration : suspendre un compte, réinitialiser un mot de passe, nommer un administrateur', async () => {
  await avecApp(async ({ app, base }) => {
    const admin = await inscrire(base, 'Admin');
    const joueur = await inscrire(base, 'Joueur');
    const comptes = (await admin.get('/api/admin/comptes')).donnees;
    const j = comptes.find((c) => c.pseudo === 'Joueur');
    assert.equal((await admin.post(`/api/admin/comptes/${comptes[0].id}`, { suspendu: true })).statut, 400, 'pas soi-même');
    assert.equal((await admin.post(`/api/admin/comptes/${j.id}`, { suspendu: true })).statut, 200);
    assert.equal((await joueur.get('/api/moi')).statut, 401, 'session fermée');
    const c2 = client(base);
    assert.equal((await c2.post('/api/connexion', { pseudo: 'Joueur', motDePasse: 'motdepasse' })).statut, 403, 'connexion refusée');
    await admin.post(`/api/admin/comptes/${j.id}`, { suspendu: false });
    const mdp = await admin.post(`/api/admin/comptes/${j.id}/mot-de-passe`);
    assert.equal(mdp.statut, 200);
    assert.ok(mdp.donnees.motDePasse.length >= 10);
    assert.equal((await c2.post('/api/connexion', { pseudo: 'Joueur', motDePasse: 'motdepasse' })).statut, 401, 'ancien mot de passe refusé');
    assert.equal((await c2.post('/api/connexion', { pseudo: 'Joueur', motDePasse: mdp.donnees.motDePasse })).statut, 200);
    assert.equal((await c2.get('/api/admin/sante')).statut, 403);
    await admin.post(`/api/admin/comptes/${j.id}`, { admin: true });
    assert.equal((await c2.get('/api/admin/sante')).statut, 200, 'nouvel administrateur');
    assert.equal((await c2.post(`/api/admin/comptes/${j.id}`, { admin: false })).statut, 400, 'on ne se destitue pas soi-même');
    assert.ok(app.stockage.listeComptes().every((c) => c.id !== j.id || c.admin === 1));
  });
});

test('administration : sauvegarde, téléchargement, restauration à chaud', async () => {
  await avecApp(async ({ app, base, horloge }) => {
    const admin = await inscrire(base, 'Admin');
    const r = await admin.post('/api/admin/sauvegarde');
    assert.equal(r.statut, 200);
    const dl = await fetch(`${base}/api/admin/sauvegardes/fichier?nom=${encodeURIComponent(r.donnees.fichier)}`, { headers: { cookie: admin.cookie } });
    assert.equal(dl.status, 200);
    assert.ok((await dl.arrayBuffer()).byteLength > 10000);
    assert.equal((await admin.get('/api/admin/sauvegardes/fichier?nom=..%2F..%2Fetc%2Fpasswd')).statut, 404, 'aucun autre fichier');
    // On avance d'un jour, un joueur s'inscrit, puis on restaure : le monde revient en arrière.
    horloge.avancer(JOUR);
    app.tic();
    await inscrire(base, 'Tardif');
    const pasAvant = app.simulation.etat.nbPas;
    horloge.avancer(60000);
    const res = await admin.post('/api/admin/sauvegardes/restaurer', { nom: r.donnees.fichier });
    assert.equal(res.statut, 200, JSON.stringify(res.donnees));
    assert.ok(app.stockage.compteParPseudo('Tardif') === null, 'le compte créé après la sauvegarde a disparu');
    assert.ok(app.simulation.etat.nbPas >= pasAvant, 'puis le monde a rattrapé le temps écoulé');
    assert.equal((await admin.get('/api/admin/sante')).statut, 200, 'la session de l\'administrateur est gardée');
    const liste = (await admin.get('/api/admin/sauvegardes')).donnees.fichiers;
    assert.ok(liste.some((f) => /avantrestauration/.test(f.nom)), 'sauvegarde automatique avant restauration');
    assert.equal(argent.masseMonetaire(app.simulation.etat), argent.soldeTheorique(app.simulation.etat));
  });
});

test('remise à zéro : confirmation exigée, sauvegarde, palmarès archivé, mêmes conditions pour tous', async () => {
  await avecApp(async ({ app, base, horloge }) => {
    const admin = await inscrire(base, 'Admin');
    const joueur = await inscrire(base, 'Joueur');
    const f = await joueur.post('/api/action', { action: 'fonderEntreprise', nom: 'Ma Boîte', ville: 'paris', capital: 50000 });
    assert.equal(f.statut, 200);
    horloge.avancer(2 * JOUR);
    app.tic();
    assert.equal((await admin.post('/api/admin/reinitialiser', { confirmation: 'oui' })).statut, 400);
    const r = await admin.post('/api/admin/reinitialiser', { confirmation: 'REMETTRE LE MONDE A ZERO' });
    assert.equal(r.statut, 200);
    assert.equal(r.donnees.partie, 2);
    assert.ok(/avantreset/.test(r.donnees.sauvegarde));
    const etat = app.simulation.etat;
    assert.equal(etat.idsEntreprises.length, 0);
    const capital = app.regles.parametres.argent.capitalDepartJoueur;
    for (const a of Object.values(etat.agents).filter((x) => x.type === 'joueur')) assert.equal(a.argent, capital);
    assert.equal(Object.values(etat.agents).filter((x) => x.type === 'joueur').length, 2);
    const cl = await joueur.get('/api/classement');
    assert.equal(cl.donnees.palmares.length, 1);
    assert.equal(cl.donnees.palmares[0].partie, 1);
    assert.equal(argent.masseMonetaire(etat), argent.soldeTheorique(etat));
    assert.equal((await joueur.get('/api/moi')).statut, 200, 'les joueurs restent connectés');
  });
});

test('messagerie : canal général et privé, limites, aucun HTML interprété ; classement et profil public', async () => {
  await avecApp(async ({ base }) => {
    const a = await inscrire(base, 'Alice');
    const b = await inscrire(base, 'Bob');
    assert.equal((await a.post('/api/messages', { texte: 'Bonjour à tous <b>!</b>' })).statut, 200);
    assert.equal((await a.post('/api/messages', { vers: 'Bob', texte: 'Salut Bob' })).statut, 200);
    assert.equal((await a.post('/api/messages', { vers: 'Personne', texte: 'x' })).statut, 400);
    assert.equal((await a.post('/api/messages', { texte: 'x'.repeat(501) })).statut, 400);
    assert.equal((await a.post('/api/messages', { texte: '   ' })).statut, 400);
    const mb = await b.get('/api/messages');
    assert.equal(mb.statut, 200, JSON.stringify(mb.donnees));
    assert.equal(mb.donnees.general[0].texte, 'Bonjour à tous <b>!</b>', 'gardé tel quel : le navigateur l\'affiche comme du texte');
    assert.equal(mb.donnees.nonLus, 1);
    const conv = await b.get('/api/messages/Alice');
    assert.equal(conv.donnees.messages[0].texte, 'Salut Bob');
    assert.equal((await b.get('/api/messages')).donnees.nonLus, 0, 'lu');
    // Limite par minute.
    let refus = 0;
    for (let i = 0; i < 6; i++) if ((await b.post('/api/messages', { texte: `m${i}` })).statut === 429) refus += 1;
    assert.ok(refus >= 1, 'trop de messages en une minute');
    // Classement et profil public (sans donnée confidentielle).
    const f = await a.post('/api/action', { action: 'fonderEntreprise', nom: 'Alice SA', ville: 'lyon', capital: 30000 });
    const cl = await b.get('/api/classement');
    assert.equal(cl.statut, 200);
    assert.deepEqual(cl.donnees.categories.map((c) => c.id), ['patrimoine', 'progression', 'ca', 'resultat', 'fret']);
    const p = await b.get(`/api/profil/${f.donnees.entreprise}`);
    assert.equal(p.donnees.dirigeant, 'Alice');
    assert.equal(p.donnees.siege, 'Lyon');
    const texte = JSON.stringify(p.donnees);
    assert.ok(!/tresorerie|argent|stock|regles|capital/i.test(texte), `profil sans donnée confidentielle : ${texte}`);
  });
});

test('compactage : bougies horaires → journalières, détail comptable et vieux messages effacés, la base reste bornée', async () => {
  await avecApp(async ({ app, horloge }) => {
    const st = app.stockage;
    const t = horloge.maintenant();
    // Faux historique : 40 jours de bougies horaires sur un marché, 70 jours de compta analytique.
    st.transaction(() => {
      for (let h = 0; h < 40 * 24; h++) {
        st.r('INSERT OR IGNORE INTO bougies (ville, produit, debut, o, h, b, c, volume, valeur) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run('paris', 'pain', t - 41 * JOUR + h * HEURE, 300, 310, 290, 300 + (h % 5), 10, 3000);
      }
      st.r("INSERT INTO compta_jours (entreprise, jour, objet, poste, montant) VALUES ('e:1', '2000-01-01', 's1', 'ventes', 5)").run();
      st.r("INSERT INTO compta_jours (entreprise, jour, objet, poste, montant) VALUES ('e:1', '2000-01-01', '', 'ventes', 5)").run();
      st.r("INSERT INTO compta_jours (entreprise, jour, objet, poste, montant) VALUES ('e:1', '2000-01-02', '', 'ventes', 7)").run();
      st.r('INSERT INTO messages (t, de, vers, texte) VALUES (?, 1, 2, ?)').run(t - 400 * JOUR, 'vieux');
    });
    const avant = st.r("SELECT COUNT(*) AS n, SUM(volume) AS v FROM bougies WHERE ville = 'paris' AND produit = 'pain'").get();
    const res = app.compacter(t);
    assert.ok(res.bougies > 100);
    const apres = st.r("SELECT COUNT(*) AS n, SUM(volume) AS v FROM bougies WHERE ville = 'paris' AND produit = 'pain'").get();
    // Les 5 à 6 jours au-delà de bougiesHorairesJours (35) passent de 24 lignes à 1.
    assert.ok(apres.n <= avant.n - 5 * 23, `moins de lignes (${avant.n} → ${apres.n})`);
    assert.equal(apres.v, avant.v, 'aucun volume perdu');
    assert.ok(st.r('SELECT COUNT(*) AS n FROM bougies WHERE pas = 86400000').get().n >= 5);
    assert.equal(st.r("SELECT COUNT(*) AS n FROM compta_jours WHERE objet = 's1'").get().n, 0, 'détail analytique effacé');
    assert.equal(st.r("SELECT montant FROM compta_jours WHERE jour = '2000-01'").get().montant, 12, 'totaux regroupés par mois, sans perte');
    assert.equal(st.r("SELECT COUNT(*) AS n FROM messages WHERE texte = 'vieux'").get().n, 0);
    // Une seconde passe ne change plus rien.
    const res2 = app.compacter(t);
    assert.equal(res2.bougies + res2.comptaDetail + res2.comptaMois, 0);
  });
});

test("migration de la base : une sauvegarde P2 (sans les nouvelles tables ni colonnes) s'ouvre et se restaure", () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'mdeb-migr-'));
  try {
    const fichier = path.join(dossier, 'ancienne.sqlite');
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(fichier);
    db.exec(`CREATE TABLE comptes (id INTEGER PRIMARY KEY AUTOINCREMENT, pseudo TEXT NOT NULL UNIQUE COLLATE NOCASE, hash TEXT NOT NULL, sel TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, cree_le INTEGER NOT NULL, derniere_connexion INTEGER);
      CREATE TABLE bougies (ville TEXT NOT NULL, produit TEXT NOT NULL, debut INTEGER NOT NULL, o INTEGER, h INTEGER, b INTEGER, c INTEGER, volume INTEGER, valeur INTEGER, PRIMARY KEY (ville, produit, debut));
      INSERT INTO comptes (pseudo, hash, sel, admin, cree_le) VALUES ('Ancien', 'x', 'y', 1, 0);
      INSERT INTO bougies VALUES ('paris', 'pain', 0, 1, 1, 1, 1, 1, 1);`);
    db.close();
    const st = new Stockage(fichier);
    assert.equal(st.compteParPseudo('Ancien').suspendu, 0, 'colonne ajoutée');
    assert.equal(st.bougies('paris', 'pain', 0)[0].pas, 3600000);
    assert.equal(st.messagesGeneraux().length, 0, 'nouvelles tables créées');
    const vive = new Stockage(':memory:');
    vive.restaurerDepuis(fichier);
    assert.equal(vive.compteParPseudo('Ancien').pseudo, 'Ancien');
    st.fermer();
    vive.fermer();
  } finally {
    fs.rmSync(dossier, { recursive: true, force: true });
  }
});
