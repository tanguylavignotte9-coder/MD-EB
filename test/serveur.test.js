'use strict';
// Tests du serveur exposé sur Internet : comptes, sessions, validation des entrées,
// limitation des tentatives, accès aux fichiers, temps réel.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const WebSocket = require('ws');
const { demarrerApp, client, JOUR } = require('./aide');

async function avecApp(fn, options) {
  const { app, horloge, base } = await demarrerApp(options);
  try {
    await fn({ app, horloge, base });
  } finally {
    await app.arreter();
  }
}

// Requête brute (sans normalisation de l'adresse par fetch).
function brut(base, chemin) {
  const u = new URL(base);
  return new Promise((resoudre, rejeter) => {
    http.get({ host: u.hostname, port: u.port, path: chemin }, (r) => {
      r.resume();
      r.on('end', () => resoudre(r.statusCode));
    }).on('error', rejeter);
  });
}

test('inscription : le premier compte est admin, pseudo unique, mot de passe haché', () => avecApp(async ({ app, base }) => {
  const a = client(base);
  const r1 = await a.post('/api/inscription', { pseudo: 'Alice', motDePasse: 'correct horse', ville: 'lyon' });
  assert.equal(r1.statut, 200);
  assert.equal(r1.donnees.compte.admin, true);
  const cookie = r1.entetes.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const r2 = await client(base).post('/api/inscription', { pseudo: 'Bob', motDePasse: 'motdepasse', ville: 'paris' });
  assert.equal(r2.donnees.compte.admin, false);
  const r3 = await client(base).post('/api/inscription', { pseudo: 'alice', motDePasse: 'motdepasse' });
  assert.equal(r3.statut, 409, 'pseudo déjà pris (sans tenir compte des majuscules)');
  const ligne = app.stockage.compteParPseudo('Alice');
  assert.ok(!JSON.stringify(ligne).includes('correct horse'));
  // Le joueur a reçu son capital et son stock de départ dans la ville choisie.
  const moi = await a.get('/api/moi');
  assert.equal(moi.donnees.argent.v, 10000);
  assert.equal(moi.donnees.stocks[0].ville, 'lyon');
}));

test('validation des entrées côté serveur', () => avecApp(async ({ base }) => {
  const c = client(base);
  for (const corps of [
    { pseudo: 'a', motDePasse: 'motdepasse' },
    { pseudo: '<script>', motDePasse: 'motdepasse' },
    { pseudo: 'Valide', motDePasse: 'court' },
    { pseudo: 'Valide', motDePasse: 'motdepasse', ville: 'atlantide' },
    { pseudo: ['Valide'], motDePasse: 'motdepasse' },
  ]) {
    const r = await c.post('/api/inscription', corps);
    assert.equal(r.statut, 400, JSON.stringify(corps));
  }
  await c.post('/api/inscription', { pseudo: 'Valide', motDePasse: 'motdepasse' });
  for (const corps of [
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: -5, prix: 3 },
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 1.5, prix: 3 },
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 5, prix: 3.001 },
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 5, prix: 'trois' },
    { ville: 'paris', produit: 'caviar', sens: 'achat', quantite: 5, prix: 3 },
    { ville: 'paris', produit: 'pain', sens: 'voler', quantite: 5, prix: 3 },
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 5, prix: 1e12 },
  ]) {
    const r = await c.post('/api/ordres', corps);
    assert.equal(r.statut, 400, JSON.stringify(corps));
  }
  const r = await fetch(`${base}/api/ordres`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mdeb': '1', cookie: c.cookie }, body: '{pas du json' });
  assert.equal(r.status, 400);
  const gros = await fetch(`${base}/api/inscription`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mdeb': '1' }, body: JSON.stringify({ x: 'a'.repeat(20000) }) }).catch(() => ({ status: 413 }));
  assert.equal(gros.status, 413);
}));

test('protection contre les requêtes forgées depuis un autre site', () => avecApp(async ({ base }) => {
  const sansEntete = await fetch(`${base}/api/inscription`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pseudo: 'Pirate', motDePasse: 'motdepasse' }) });
  assert.equal(sansEntete.status, 403);
  const autreSite = await client(base).post('/api/inscription', { pseudo: 'Pirate', motDePasse: 'motdepasse' }, { origin: 'https://site-malveillant.example' });
  assert.equal(autreSite.statut, 403);
  const formulaire = await fetch(`${base}/api/inscription`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-mdeb': '1' }, body: 'pseudo=Pirate' });
  assert.equal(formulaire.status, 415);
}));

test('connexion : mauvais mot de passe, puis blocage après trop d\'essais', () => avecApp(async ({ base, horloge }) => {
  await client(base).post('/api/inscription', { pseudo: 'Carole', motDePasse: 'bonmotdepasse' });
  const c = client(base);
  assert.equal((await c.post('/api/connexion', { pseudo: 'Carole', motDePasse: 'mauvais!!' })).statut, 401);
  assert.equal((await c.post('/api/connexion', { pseudo: 'Inconnu', motDePasse: 'mauvais!!' })).statut, 401);
  for (let i = 0; i < 4; i++) await c.post('/api/connexion', { pseudo: 'Carole', motDePasse: 'mauvais!!' });
  const bloque = await c.post('/api/connexion', { pseudo: 'Carole', motDePasse: 'bonmotdepasse' });
  assert.equal(bloque.statut, 429, 'même le bon mot de passe est refusé pendant le blocage');
  horloge.avancer(16 * 60000);
  const ok = await c.post('/api/connexion', { pseudo: 'Carole', motDePasse: 'bonmotdepasse' });
  assert.equal(ok.statut, 200);
  assert.equal((await c.get('/api/tableau')).statut, 200);
  await c.post('/api/deconnexion');
  assert.equal((await c.get('/api/tableau')).statut, 401);
}));

test('limitation des inscriptions par adresse', () => avecApp(async ({ base }) => {
  const statuts = [];
  for (let i = 0; i < 4; i++) statuts.push((await client(base).post('/api/inscription', { pseudo: `Joueur${i}`, motDePasse: 'motdepasse' })).statut);
  assert.deepEqual(statuts, [200, 200, 200, 429]);
}));

test('les pages réservées exigent une connexion', () => avecApp(async ({ base }) => {
  const c = client(base);
  for (const chemin of ['/api/tableau', '/api/monde', '/api/moi', '/api/marche/paris/pain', '/api/ville/paris', '/api/economie']) {
    assert.equal((await c.get(chemin)).statut, 401, chemin);
  }
  assert.equal((await c.get('/api/wiki')).statut, 200, 'le wiki est public');
  assert.equal((await c.post('/api/ordres', { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 1, prix: 1 })).statut, 401);
}));

test("aucun accès aux fichiers du PC en dehors de l'application", () => avecApp(async ({ base }) => {
  assert.equal(await brut(base, '/'), 200);
  assert.equal(await brut(base, '/js/app.js'), 200);
  for (const chemin of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/%2e%2e/etc/passwd', '/../data/mdeb.sqlite', '/js/../../server/main.js', '/.git/config', '/C:/Windows/win.ini', '/server/main.js', '/index.html%00.js']) {
    assert.equal(await brut(base, chemin), 404, chemin);
  }
  const r = await fetch(`${base}/`);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
}));

test('un ordre passé via l\'API est exécuté, persistant et visible dans le carnet', () => avecApp(async ({ app, base, horloge }) => {
  horloge.avancer(JOUR / 3); // 8 h du matin : les boulangeries ont du pain en vente
  app.tic();
  const c = client(base);
  await c.post('/api/inscription', { pseudo: 'Denis', motDePasse: 'motdepasse', ville: 'paris' });
  const marche = await c.get('/api/marche/paris/pain');
  const meilleur = marche.donnees.carnet.ventes[0].prix.v;
  const r = await c.post('/api/ordres', { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 50, prix: meilleur + 0.5 });
  assert.equal(r.statut, 200);
  assert.equal(r.donnees.execute, 50);
  assert.equal(r.donnees.echanges[0].prix, meilleur, 'exécuté au prix du vendeur');
  const r2 = await c.post('/api/ordres', { ville: 'paris', produit: 'cereales', sens: 'vente', quantite: 3, prix: 99.99 });
  assert.equal(r2.donnees.reste, 3);
  const apres = await c.get('/api/marche/paris/cereales');
  assert.equal(apres.donnees.moi.ordres.length, 1);
  assert.ok(apres.donnees.carnet.ventes.some((n) => n.moi));
  // Toutes les valeurs affichées sont des valeurs expliquées (valeur, unité, lignes, lien wiki).
  for (const e of [apres.donnees.prix, apres.donnees.moi.stock, apres.donnees.moi.argent, apres.donnees.producteur.cout]) {
    assert.ok('v' in e && 'u' in e && Array.isArray(e.l) && e.l.length > 0 && typeof e.w === 'string', JSON.stringify(e).slice(0, 80));
  }
  const id = apres.donnees.moi.ordres[0].id;
  assert.equal((await c.post(`/api/ordres/${id}/annuler`)).statut, 200);
  assert.equal((await c.post(`/api/ordres/${id}/annuler`)).statut, 400);
  const moi = await c.get('/api/moi');
  assert.equal(moi.donnees.historique.length, 1);
  assert.equal(moi.donnees.historique[0].sens, 'achat');
}));

test('temps réel : connexion refusée sans session, acceptée avec, nouvelles diffusées', () => avecApp(async ({ app, base, horloge }) => {
  const url = base.replace('http', 'ws') + '/ws';
  const refus = await new Promise((resoudre) => {
    const ws = new WebSocket(url);
    ws.on('unexpected-response', (_req, res) => resoudre(res.statusCode));
    ws.on('open', () => resoudre('ouvert'));
    ws.on('error', () => {});
  });
  assert.equal(refus, 401);

  const c = client(base);
  await c.post('/api/inscription', { pseudo: 'Emma', motDePasse: 'motdepasse' });
  const ws = new WebSocket(url, { headers: { cookie: c.cookie } });
  const messages = [];
  await new Promise((resoudre, rejeter) => {
    ws.on('message', (m) => {
      messages.push(JSON.parse(m));
      if (messages.some((x) => x.type === 'pas')) resoudre();
    });
    ws.on('open', () => {
      horloge.avancer(5 * 60000);
      app.tic();
    });
    ws.on('error', rejeter);
  });
  assert.ok(messages.some((m) => m.type === 'connectes' && m.pseudos.includes('Emma')));
  const pas = messages.find((m) => m.type === 'pas');
  assert.ok(typeof pas.prix['paris|pain'] === 'number');
  assert.deepEqual(app.connectes(), ['Emma']);
  ws.close();
  const autre = new WebSocket(url, { headers: { cookie: c.cookie, origin: 'https://site-malveillant.example' } });
  const statut = await new Promise((resoudre) => {
    autre.on('unexpected-response', (_req, res) => resoudre(res.statusCode));
    autre.on('open', () => resoudre('ouvert'));
    autre.on('error', () => {});
  });
  assert.equal(statut, 403);
}));

test("sauvegarde manuelle réservée à l'administrateur", async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'mdeb-sauv-'));
  try {
    await avecApp(async ({ base }) => {
      const admin = client(base);
      await admin.post('/api/inscription', { pseudo: 'Admin', motDePasse: 'motdepasse' });
      const joueur = client(base);
      await joueur.post('/api/inscription', { pseudo: 'Joueur', motDePasse: 'motdepasse' });
      assert.equal((await joueur.post('/api/admin/sauvegarde')).statut, 403);
      const r = await admin.post('/api/admin/sauvegarde');
      assert.equal(r.statut, 200);
      assert.ok(fs.existsSync(path.join(dossier, r.donnees.fichier)));
    }, { dossierSauvegardes: dossier });
  } finally {
    fs.rmSync(dossier, { recursive: true, force: true });
  }
});
