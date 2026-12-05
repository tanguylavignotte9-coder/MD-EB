'use strict';
// Vérifications de la DOCUMENTATION (V1) : le dépôt doit se suffire à lui-même, donc ses liens
// doivent mener quelque part.
//   1. chaque lien Markdown relatif ([texte](chemin) ou [texte](chemin#ancre)) des documents
//      (README, CLAUDE, CHANGELOG, docs/ et ses sous-dossiers) mène à un fichier ou un dossier
//      qui existe, et l'ancre éventuelle à un titre du document visé ;
//   2. dans les documents « vivants » (pas l'historique), chaque chemin de fichier du dépôt cité
//      entre accents graves (`server/regles.js`, `docs/REGLES.md`...) existe.
// Les liens du wiki ([texte](wiki:page)) sont vérifiés par test/wiki-liens.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RACINE = path.join(__dirname, '..');

function fichiersMd(dossier) {
  const res = [];
  for (const e of fs.readdirSync(dossier, { withFileTypes: true })) {
    const p = path.join(dossier, e.name);
    if (e.isDirectory()) res.push(...fichiersMd(p));
    else if (e.name.endsWith('.md')) res.push(p);
  }
  return res;
}

const DOCUMENTS = [
  ...['README.md', 'CLAUDE.md', 'CHANGELOG.md'].map((f) => path.join(RACINE, f)),
  ...fichiersMd(path.join(RACINE, 'docs')),
];

// Les documents qui décrivent le présent (l'historique, lui, cite des fichiers qui n'existent plus).
const VIVANTS = ['README.md', 'CLAUDE.md', 'docs/README.md', 'docs/ARCHITECTURE.md', 'docs/REGLES.md',
  'docs/METHODE.md', 'docs/GLOSSAIRE.md', 'docs/ADMIN.md', 'docs/EQUILIBRAGE.md', 'docs/VISION.md'];

const relatif = (f) => path.relative(RACINE, f).split(path.sep).join('/');

// Ancre d'un titre, à la façon de GitHub : minuscules, ponctuation retirée, espaces → tirets.
function ancre(titre) {
  return titre.trim().toLowerCase()
    .replace(/[`*_]/g, '')
    .replace(/[^\p{L}\p{N} -]/gu, '')
    .replace(/ /g, '-');
}

function ancresDe(fichier) {
  const texte = fs.readFileSync(fichier, 'utf8').replace(/```[\s\S]*?```/g, '');
  return new Set([...texte.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => ancre(m[1])));
}

// Le texte sans les blocs de code (on n'y vérifie pas les liens).
const sansCode = (texte) => texte.replace(/```[\s\S]*?```/g, '');

test('documentation : chaque lien relatif mène à un fichier existant (et à un titre existant)', () => {
  const fautes = [];
  for (const doc of DOCUMENTS) {
    const texte = sansCode(fs.readFileSync(doc, 'utf8'));
    for (const m of texte.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      const cible = m[1];
      if (/^(https?:|mailto:|wiki:|#\/)/.test(cible)) continue; // #/journal... : un écran du jeu, pas un fichier
      const [chemin, ancreVisee] = cible.split('#');
      const fichier = chemin ? path.resolve(path.dirname(doc), decodeURI(chemin)) : doc;
      if (!fs.existsSync(fichier)) { fautes.push(`${relatif(doc)} : « ${cible} » n'existe pas`); continue; }
      if (ancreVisee && fichier.endsWith('.md') && !ancresDe(fichier).has(decodeURIComponent(ancreVisee))) {
        fautes.push(`${relatif(doc)} : l'ancre « #${ancreVisee} » n'existe pas dans ${relatif(fichier)}`);
      }
    }
  }
  assert.deepEqual(fautes, [], `liens cassés :\n${fautes.join('\n')}`);
});

test('documentation : les fichiers du dépôt cités dans les documents vivants existent', () => {
  const DOSSIERS = /^(server|scripts|regles|docs|test|public|equilibrage)\//;
  // Produits à l'exécution, non versionnés (voir .gitignore) : ils n'existent pas dans un dépôt neuf.
  const GENERES = /^equilibrage\/(rapports\/|vitesse-mesuree\.json)/;
  const fautes = [];
  for (const nom of VIVANTS) {
    const texte = fs.readFileSync(path.join(RACINE, nom), 'utf8');
    for (const m of texte.matchAll(/`([^`\s]+)`/g)) {
      const chemin = m[1].replace(/\\/g, '/').replace(/[.,;:]$/, '');
      if (!DOSSIERS.test(chemin) || GENERES.test(chemin) || /[*<>{}]/.test(chemin)) continue; // motifs (`test/*.test.js`, `<id>`) : ignorés
      if (!fs.existsSync(path.join(RACINE, chemin))) fautes.push(`${nom} : « ${chemin} » n'existe pas`);
    }
  }
  assert.deepEqual(fautes, [], `fichiers cités introuvables :\n${fautes.join('\n')}`);
});
