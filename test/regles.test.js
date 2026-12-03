'use strict';
// Cohérence des fichiers de règles et du wiki généré.
const test = require('node:test');
const assert = require('node:assert/strict');
const { regles: chargerRegles } = require('./aide');
const { Wiki } = require('../server/wiki');
const { versHtml } = require('../server/markdown');

const R = chargerRegles();

// Distance à vol d'oiseau (km).
function volOiseau(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
}

test('une douzaine de villes, distances routières complètes et réalistes', () => {
  assert.ok(R.villes.length >= 10 && R.villes.length <= 15);
  for (const a of R.villes) {
    for (const b of R.villes) {
      if (a === b) continue;
      const route = R.distances[a.id][b.id];
      const oiseau = volOiseau(a, b);
      // La route est plus longue que le vol d'oiseau, mais pas absurdement.
      assert.ok(route >= oiseau * 0.98 && route <= oiseau * 1.6, `${a.id}–${b.id} : ${route} km pour ${oiseau.toFixed(0)} km à vol d'oiseau`);
    }
  }
});

test('chaque ville peut produire tout ce dont elle a besoin (directement ou par importation)', () => {
  for (const v of R.villes) {
    const produits = R.producteursParVille[v.id].map((d) => d.produit);
    for (const p of ['pain', 'farine', 'cereales', 'meubles', 'planches', 'bois', 'carburant']) assert.ok(produits.includes(p), `${v.id} sans ${p}`);
    for (const d of R.producteursParVille[v.id]) assert.ok(d.capaciteParPas > 0 && d.tresorerieCible > 0);
  }
});

test('les trois filières se croisent : le carburant est un intrant des matières premières', () => {
  assert.ok(R.recetteParId['culture-cereales'].entrees.carburant > 0);
  assert.ok(R.recetteParId['exploitation-forestiere'].entrees.carburant > 0);
  assert.ok(R.rang.pain > R.rang.farine && R.rang.farine > R.rang.cereales && R.rang.cereales > R.rang.carburant);
});

test('les habitants peuvent se payer les produits au prix de départ (sinon le monde démarre mort)', () => {
  for (const v of R.villes) {
    for (const p of R.produitsConsommes) {
      const c = R.ressourceParId[p].consommation;
      assert.ok(R.prixDepart[v.id][p] < c.valeurPercue * c.tranches[0].prix * R.parametres.argent.pouvoirAchatMin * 1.4,
        `${p} à ${v.id} : ${R.prixDepart[v.id][p]}`);
    }
  }
});

test('le wiki contient les pages rédigées demandées et une fiche par ville, produit et recette', () => {
  const w = new Wiki(R);
  for (const id of ['bienvenue', 'lire-une-infobulle', 'le-temps', 'marches-et-carnet', 'origine-des-prix', 'la-population']) assert.ok(w.page(id), id);
  // Pages rédigées du jalon P2.
  for (const id of ['fonder-une-entreprise', 'l-immobilier', 'produire', 'les-employes', 'le-transport', 'la-bourse-de-fret', 'la-comptabilite', 'automatiser', 'ma-premiere-semaine']) assert.ok(w.page(id), id);
  // Fiches générées : une par type de site et par véhicule.
  for (const s of R.sites) assert.ok(w.page(`sites/${s.id}`), s.id);
  for (const v of R.vehicules) assert.ok(w.page(`vehicules/${v.id}`), v.id);
  for (const v of R.villes) assert.ok(w.page(`villes/${v.id}`));
  for (const p of R.ressources) assert.ok(w.page(`ressources/${p.id}`));
  for (const r of R.recettes) assert.ok(w.page(`recettes/${r.id}`));
});

test('tous les liens internes du wiki mènent à une page existante', () => {
  const w = new Wiki(R);
  const morts = [];
  for (const p of w.pages.values()) {
    for (const m of p.html.matchAll(/href="#\/wiki\/([^"]+)"/g)) if (!w.page(m[1])) morts.push(`${p.id} → ${m[1]}`);
  }
  assert.deepEqual(morts, []);
});

test('la recherche du wiki trouve les pages, sans tenir compte des accents', () => {
  const w = new Wiki(R);
  assert.equal(w.rechercher('carnet ordres')[0].id, 'marches-et-carnet');
  assert.ok(w.rechercher('electricite').length === 0);
  assert.ok(w.rechercher('épargne').some((r) => r.id === 'la-population'));
});

test('le Markdown du wiki ne laisse passer aucun HTML ni lien dangereux', () => {
  const html = versHtml('# Titre <script>alert(1)</script>\n\n[piège](javascript:alert(1)) [ok](wiki:bienvenue) <img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('href="#/wiki/bienvenue"'));
});
