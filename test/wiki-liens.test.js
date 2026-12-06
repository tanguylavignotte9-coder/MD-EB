'use strict';
// Vérifications automatiques du wiki (jalon P3) :
//   1. chaque élément des règles (ville, produit, recette, site, véhicule, événement, saisons,
//      paramètres, réglages de l'administrateur) a sa fiche ;
//   2. chaque lien vers le wiki mène à une page qui existe : liens entre pages, liens écrits
//      dans l'interface et dans le serveur, ET toutes les infobulles réellement envoyées aux
//      joueurs pendant une petite partie (on espionne la fonction explique()).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// L'espion doit être posé AVANT le chargement du serveur (les modules importent explique/ligne).
const explication = require('../server/explication');
const vus = new Set();
const { explique: expliqueOriginal, ligne: ligneOriginale } = explication;
explication.explique = (v, u, lignes, wiki, titre) => { if (wiki) vus.add(wiki); return expliqueOriginal(v, u, lignes, wiki, titre); };
explication.ligne = (t, v, u, op, wiki) => { if (wiki) vus.add(wiki); return ligneOriginale(t, v, u, op, wiki); };

const { demarrerApp, client, HEURE } = require('./aide');
const { chargerRegles } = require('../server/regles');
const { Wiki } = require('../server/wiki');

const R = chargerRegles();
const wiki = new Wiki(R);
const existe = (id) => Boolean(wiki.page(id));

function fichiers(dossier, ext) {
  const res = [];
  for (const e of fs.readdirSync(dossier, { withFileTypes: true })) {
    const p = path.join(dossier, e.name);
    if (e.isDirectory()) res.push(...fichiers(p, ext));
    else if (e.name.endsWith(ext)) res.push(p);
  }
  return res;
}

test('wiki : chaque élément des règles a sa fiche', () => {
  const manquantes = [];
  const attendre = (id) => { if (!existe(id)) manquantes.push(id); };
  for (const v of R.villes) attendre(`villes/${v.id}`);
  for (const p of R.ressources) attendre(`ressources/${p.id}`);
  for (const r of R.recettes) attendre(`recettes/${r.id}`);
  for (const s of R.sites) attendre(`sites/${s.id}`);
  for (const v of R.vehicules) attendre(`vehicules/${v.id}`);
  for (const e of R.evenements) attendre(`evenements/${e.id}`);
  for (const id of ['les-saisons', 'parametres', 'evenements', 'les-evenements', 'les-concurrents', 'la-speculation', 'la-faillite', 'le-classement', 'nouveautes', 'revendre-ses-biens', 'la-messagerie', 'administrer-le-monde']) attendre(id);
  assert.deepEqual(manquantes, [], `fiches manquantes : ${manquantes.join(', ')}`);
  // Chaque paramètre (donc chaque limite) figure dans la page de référence, réglages compris.
  const ref = wiki.pages.get('parametres').md;
  const absents = [];
  for (const [section, valeurs] of Object.entries(R.parametres)) {
    if (!valeurs || typeof valeurs !== 'object') continue;
    for (const cle of Object.keys(valeurs)) if (!cle.startsWith('_') && !ref.includes(`| \`${cle}\` |`)) absents.push(`${section}.${cle}`);
  }
  for (const g of R.reglages) if (!ref.includes(`| \`${g.chemin.split('.').pop()}\` |`)) absents.push(g.chemin);
  assert.deepEqual(absents, [], `paramètres absents du wiki : ${absents.join(', ')}`);
});

test('wiki : les liens entre pages, de l\'interface et du serveur mènent à des pages existantes', () => {
  const casses = [];
  for (const p of wiki.pages.values()) {
    for (const m of p.md.matchAll(/\(wiki:([a-z0-9/-]+)\)/g)) if (!existe(m[1])) casses.push(`${p.id} → ${m[1]}`);
    for (const m of p.md.matchAll(/\(#\/wiki\/([a-z0-9/-]+)\)/g)) if (!existe(m[1])) casses.push(`${p.id} → ${m[1]}`);
  }
  const racine = path.join(__dirname, '..');
  for (const f of [...fichiers(path.join(racine, 'public', 'js'), '.js'), ...fichiers(path.join(racine, 'server'), '.js')]) {
    const src = fs.readFileSync(f, 'utf8');
    const nom = path.relative(racine, f);
    // Liens écrits en dur : '#/wiki/xxx' (hors gabarits ${...}) et w: 'xxx' / wiki: 'xxx'.
    for (const m of src.matchAll(/#\/wiki\/([a-z0-9-]+(?:\/[a-z0-9-]+)?)(?=['"`)])/g)) if (!existe(m[1])) casses.push(`${nom} → ${m[1]}`);
    for (const m of src.matchAll(/\b(?:w|wiki): '([a-z0-9-]+(?:\/[a-z0-9-]+)?)'/g)) if (!existe(m[1])) casses.push(`${nom} → ${m[1]}`);
    // Dernier argument « page du wiki » des explique(..., 'page', 'Titre') écrits en dur.
    for (const m of src.matchAll(/\],\s*'([a-z0-9-]+(?:\/[a-z0-9-]+)?)'(?:,|\))/g)) if (!existe(m[1])) casses.push(`${nom} → ${m[1]}`);
  }
  assert.deepEqual(casses, [], `liens cassés :\n${casses.join('\n')}`);
});

test('wiki : toutes les infobulles envoyées pendant une partie mènent à une page existante', async () => {
  const { app, horloge, base } = await demarrerApp({ parametres: { securite: { inscriptionsMaxParIpParHeure: 50 } } });
  try {
    const admin = client(base);
    await admin.post('/api/inscription', { pseudo: 'Admin', motDePasse: 'motdepasse' });
    const c = client(base);
    await c.post('/api/inscription', { pseudo: 'Joueuse', motDePasse: 'motdepasse' });
    const f = await c.post('/api/action', { action: 'fonderEntreprise', nom: 'Joueuse SA', ville: 'paris', capital: 60000 });
    const ent = f.donnees.entreprise;
    await c.post('/api/action', { action: 'acquerirVehicule', entreprise: ent, type: 'fourgon', mode: 'achat', ville: 'paris' });
    await admin.post('/api/admin/evenements', { type: 'envolee-petrole' });
    await admin.post('/api/admin/evenements', { type: 'fete-locale', ville: 'paris' });
    horloge.avancer(26 * HEURE);
    app.tic();
    const routes = ['/api/etat', '/api/tableau', '/api/monde', '/api/moi', '/api/economie', '/api/ville/paris', '/api/marche/paris/pain', '/api/marche/paris/carburant',
      '/api/entreprises', `/api/entreprise/${ent}`, '/api/immobilier/paris', '/api/logistique', '/api/fret', `/api/finances/${ent}`, '/api/carte-entreprises',
      '/api/classement', '/api/annuaire', `/api/profil/${ent}`, '/api/actus', '/api/occasion'];
    const liens = new Set(vus);
    const parcourir = (x) => {
      if (Array.isArray(x)) x.forEach(parcourir);
      else if (x && typeof x === 'object') {
        for (const [k, v] of Object.entries(x)) {
          if ((k === 'w' || k === 'wiki') && typeof v === 'string') liens.add(v);
          else if (k === 'lien' && typeof v === 'string' && v.startsWith('#/wiki/')) liens.add(v.slice(7));
          else parcourir(v);
        }
      }
    };
    for (const r of routes) {
      const rep = await c.get(r);
      assert.equal(rep.statut, 200, `${r} : ${JSON.stringify(rep.donnees)}`);
      parcourir(rep.donnees);
    }
    assert.ok(liens.size > 20, `assez de liens vus (${liens.size})`);
    const casses = [...liens].filter((id) => !existe(id));
    assert.deepEqual(casses, [], `infobulles menant à une page inexistante : ${casses.join(', ')}`);
  } finally {
    await app.arreter();
  }
});

test('pages renommées (immersion) : l\'ancien nom mène toujours à la nouvelle page', () => {
  const { Wiki, REDIRECTIONS } = require('../server/wiki');
  const w = new Wiki(require('./aide').regles());
  for (const [ancien, nouveau] of Object.entries(REDIRECTIONS)) {
    assert.ok(w.pages.has(nouveau), `${nouveau} existe`);
    assert.ok(!w.pages.has(ancien), `${ancien} n'est plus une page à part`);
    assert.equal(w.page(ancien).id, nouveau, `${ancien} → ${nouveau}`);
  }
  assert.ok(w.page('les-entreprises-de-negoce'), 'la page du négoce existe');
});
