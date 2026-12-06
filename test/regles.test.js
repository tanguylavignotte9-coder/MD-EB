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

// P4 : le monde passe d'une douzaine à une vingtaine de villes (bornes adaptées, même vérification des distances).
test('une vingtaine de villes, distances routières complètes et réalistes', () => {
  assert.ok(R.villes.length >= 18 && R.villes.length <= 24);
  for (const a of R.villes) {
    for (const b of R.villes) {
      if (a === b) continue;
      const route = R.distances[a.id][b.id];
      const oiseau = volOiseau(a, b);
      // La route est plus longue que le vol d'oiseau, mais pas absurdement. (P4 : 1,7 au lieu de 1,6,
      // car Grenoble–Nice traverse les Alpes : 335 km de route réels pour 205 km à vol d'oiseau.)
      assert.ok(route >= oiseau * 0.98 && route <= oiseau * 1.7, `${a.id}–${b.id} : ${route} km pour ${oiseau.toFixed(0)} km à vol d'oiseau`);
    }
  }
});

// P4 : une ville ne produit plus tout elle-même (vraie géographie). Chaque produit que ses
// habitants ou ses producteurs consomment doit y être disponible PHYSIQUEMENT : produit sur place,
// apporté par un négociant (qui l'achète dans une autre ville) ou importé par son port / sa frontière.
test('chaque ville est approvisionnée en tout ce dont elle a besoin (production locale, négociant ou douane)', () => {
  assert.deepEqual(R.socleInutile, [], 'établissements du socle sans débouché');
  for (const v of R.villes) {
    const locaux = new Set(R.producteursParVille[v.id].map((d) => d.produit));
    const apportes = new Set((R.distributeursParVille[v.id] || []).map((d) => d.produit));
    const douane = R.douaneParVille[v.id];
    const importes = new Set(douane ? Object.keys(douane.imports) : []);
    for (const [p, q] of Object.entries(R.demandeJour[v.id])) {
      if (!(q > 0) || R.ressourceParId[p].conditionnement === 'reseau') continue;
      assert.ok(locaux.has(p) || apportes.has(p) || importes.has(p), `${v.id} sans ${p}`);
    }
    for (const d of R.producteursParVille[v.id]) assert.ok(d.capaciteParPas > 0 && d.tresorerieCible > 0);
    for (const d of R.distributeursParVille[v.id] || []) assert.ok(d.sources.length > 0, `${v.id} : négociant ${d.produit} sans source`);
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
  // (P4 : « électricité » a maintenant sa page ; on cherche un mot qui n'existe nulle part.)
  assert.ok(w.rechercher('xylophone').length === 0);
  assert.ok(w.rechercher('épargne').some((r) => r.id === 'la-population'));
});

test('le Markdown du wiki ne laisse passer aucun HTML ni lien dangereux', () => {
  const html = versHtml('# Titre <script>alert(1)</script>\n\n[piège](javascript:alert(1)) [ok](wiki:bienvenue) <img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('href="#/wiki/bienvenue"'));
});

// V1 : une seule source de vérité pour les paramètres. Le schéma (server/schema-parametres.json)
// liste tout ce que le code attend ; un paramètre manquant est refusé au chargement, avec un message clair.
test('V1 — le schéma des paramètres correspond exactement à regles/parametres.json', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { schemaDe } = require('../server/regles');
  const fichier = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'regles', 'parametres.json'), 'utf8'));
  assert.deepEqual(schemaDe(fichier), require('../server/schema-parametres.json'), 'après avoir ajouté un paramètre, lancez « npm run schema »');
});

test('V1 — un paramètre manquant ou mal typé est refusé au chargement des règles, avec un message en français', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { chargerRegles: charger } = require('../server/regles');
  const source = path.join(__dirname, '..', 'regles');
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'mdeb-regles-'));
  try {
    for (const f of fs.readdirSync(source)) fs.copyFileSync(path.join(source, f), path.join(dossier, f));
    const P = JSON.parse(fs.readFileSync(path.join(source, 'parametres.json'), 'utf8'));
    delete P.pnj.rayonGroupeKm;
    delete P.reseau.tresorerieInitiale;
    fs.writeFileSync(path.join(dossier, 'parametres.json'), JSON.stringify(P));
    assert.throws(() => charger({ dossier }), (e) => /paramètres manquants dans regles\/parametres\.json : « pnj\.rayonGroupeKm », « reseau\.tresorerieInitiale »/.test(e.message));
    P.pnj.rayonGroupeKm = '450';
    P.reseau.tresorerieInitiale = 2000000000;
    fs.writeFileSync(path.join(dossier, 'parametres.json'), JSON.stringify(P));
    assert.throws(() => charger({ dossier }), /« pnj\.rayonGroupeKm » doit être de type nombre \(trouvé : texte\)/);
  } finally {
    fs.rmSync(dossier, { recursive: true, force: true });
  }
});

test('tour 3 — un établissement PNJ paie la main-d\'œuvre d\'un joueur à 85 % de sa productivité (même convention pour tous les sites)', () => {
  // Salaire PNJ par unité ≈ salaire d'un joueur à plein effectif par unité ÷ 0,85. La sablière en était sortie
  // (capacité passée de 65 à 95 en P5 sans revoir le salaire PNJ : rapport 0,58), et le sable devenait la filière
  // la plus rentable (+139 %/an au tour 2) : le joueur produisait 1,46 fois moins cher que le PNJ.
  const R = chargerRegles();
  const salaireJour = R.parametres.entreprises.salaireJourEmploye;
  for (const s of R.sites) {
    if (!s.recette || s.pnjSeulement) continue;
    const rec = R.recetteParId[s.recette];
    const rapport = (s.employesMax * salaireJour / s.capaciteJour) / rec.salaireParUnite;
    assert.ok(rapport >= 0.79 && rapport <= 0.9, `${s.id} : rapport joueur / PNJ ${rapport.toFixed(2)}`);
  }
});

test('tour 3 — un établissement PNJ paie le loyer de k emplacements et amortit son site, et son prix de départ les couvre', () => {
  const R = chargerRegles();
  const def = R.etablissements.find((d) => d.id === 'pnj:paris:centrale-beton');
  const site = R.siteParId[def.siteType];
  const loyerType = R.immobilier.emplacements[site.emplacement].loyerJour;
  // k sites de joueur = k emplacements, au loyer d'un emplacement type de Paris (plus cher que la référence).
  assert.ok(def.loyerJour > def.k * loyerType);
  assert.ok(def.loyerParUnite > 0 && def.amortissementParUnite > 0);
  const rec = R.recetteParId[def.recette];
  let cout = rec.salaireParUnite + (rec.taxeParUnite || 0) + rec.electriciteKWh / 1000 * R.prixDepart.paris.electricite;
  for (const [i, q] of Object.entries(rec.entrees)) cout += q * R.prixDepart.paris[i];
  const complet = cout + def.provisionParUnite + def.loyerParUnite + def.amortissementParUnite;
  // Prix de départ = coût complet × (1 + marge), à un centime et aux arrondis des matériaux près.
  assert.ok(Math.abs(R.prixDepart.paris.beton / (complet * (1 + R.parametres.producteurs.margeCible)) - 1) < 0.01);
});
