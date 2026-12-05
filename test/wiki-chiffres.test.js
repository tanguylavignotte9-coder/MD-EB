'use strict';
// Vérifications des CHIFFRES du wiki (V1) :
//   1. chaque {{paramètre}} des pages rédigées (docs/wiki/) existe dans les règles et est remplacé ;
//   2. aucun nombre STRUCTUREL du monde (nombre de villes, de produits, de filières, de marchés...)
//      n'est écrit en dur : il faut écrire {{structure.villes}}, etc. (voir server/wiki.js).
// La page « nouveautes » est exclue du point 2 : elle raconte l'histoire (« la v0.4 passe à 20 villes »).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chargerRegles } = require('../server/regles');
const { Wiki, nombresDuMonde } = require('../server/wiki');

const DOSSIER = path.join(__dirname, '..', 'docs', 'wiki');
const R = chargerRegles();
const pagesRedigees = fs.readdirSync(DOSSIER).filter((f) => f.endsWith('.md'));
const PAGES_HISTORIQUES = ['nouveautes.md'];

test('wiki : chaque {{paramètre}} existe et est remplacé', () => {
  // Le chargement du wiki échoue sur un paramètre inconnu : on le vérifie page par page pour un message clair.
  for (const f of pagesRedigees) {
    const dossier = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wiki-'));
    fs.copyFileSync(path.join(DOSSIER, f), path.join(dossier, f));
    assert.doesNotThrow(() => new Wiki(R, dossier), `${f} : paramètre inconnu`);
    fs.rmSync(dossier, { recursive: true, force: true });
  }
  const wiki = new Wiki(R);
  for (const f of pagesRedigees) {
    const p = wiki.pages.get(f.slice(0, -3));
    assert.ok(p, `page ${f} absente`);
    assert.ok(!/\{\{[^}]*\}\}/.test(p.md), `${f} : un {{…}} n'a pas été remplacé`);
  }
});

test('wiki : un paramètre inconnu arrête le chargement', () => {
  const dossier = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wiki-'));
  fs.writeFileSync(path.join(dossier, 'essai.md'), '# Essai\n\nIl y a {{structure.licornes}} licornes.');
  assert.throws(() => new Wiki(R, dossier), /paramètre inconnu \{\{structure\.licornes\}\}/);
  fs.rmSync(dossier, { recursive: true, force: true });
});

test('wiki : aucun nombre structurel écrit en dur', () => {
  const n = nombresDuMonde(R);
  // mot de la page -> clé de nombresDuMonde
  const MOTS = {
    villes: 'villes', produits: 'produits', filières: 'filieres', filieres: 'filieres', marchés: 'marches',
    recettes: 'recettes', 'types de sites': 'typesSite', véhicules: 'vehicules', 'types de véhicules': 'vehicules',
    tempéraments: 'temperaments', événements: 'evenements', ports: 'ports', lignes: 'lignes',
  };
  const EN_LETTRES = {
    deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12,
    treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50,
  };
  const mots = Object.keys(MOTS).sort((a, b) => b.length - a.length).join('|');
  const re = new RegExp(`(\\d[\\d  ]*|${Object.keys(EN_LETTRES).join('|')})\\s+(?:\\*\\*)?(${mots})\\b`, 'gi');
  const fautes = [];
  for (const f of pagesRedigees) {
    if (PAGES_HISTORIQUES.includes(f)) continue;
    const lignes = fs.readFileSync(path.join(DOSSIER, f), 'utf8').split('\n');
    lignes.forEach((ligne, i) => {
      for (const m of ligne.matchAll(re)) {
        const brut = m[1].toLowerCase();
        const valeur = EN_LETTRES[brut] ?? Number(brut.replace(/[  ]/g, ''));
        const cle = MOTS[m[2].toLowerCase()];
        if (valeur === n[cle]) fautes.push(`${f}:${i + 1} « ${m[0]} » : écrire {{structure.${cle}}}`);
      }
    });
  }
  assert.deepEqual(fautes, [], `nombres structurels écrits en dur :\n${fautes.join('\n')}`);
});
