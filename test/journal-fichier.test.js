'use strict';
// Journal du serveur sur disque : taille bornée par rotation (le jeu doit tourner des mois).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { JournalFichier } = require('../server/journal-fichier');

test('journal du serveur : rotation, nombre de fichiers et place disque bornés', () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'mdeb-logs-'));
  try {
    const j = new JournalFichier(dossier, { tailleMax: 1000, gardes: 3 });
    for (let i = 0; i < 500; i++) j.ecrire(`ligne ${i} ${'x'.repeat(40)}`);
    const noms = fs.readdirSync(dossier).sort();
    assert.deepEqual(noms, ['serveur.1.log', 'serveur.2.log', 'serveur.3.log', 'serveur.log']);
    let total = 0;
    for (const n of noms) {
      const taille = fs.statSync(path.join(dossier, n)).size;
      assert.ok(taille <= 1000, `${n} : ${taille} octets`);
      total += taille;
    }
    assert.ok(total <= 4000);
    // La dernière ligne est dans serveur.log, les plus anciennes ont été effacées.
    assert.match(fs.readFileSync(path.join(dossier, 'serveur.log'), 'utf8'), /ligne 499 /);
    assert.doesNotMatch(fs.readFileSync(path.join(dossier, 'serveur.3.log'), 'utf8'), /ligne 0 /);
    // Un nouveau démarrage reprend la taille du fichier existant.
    const j2 = new JournalFichier(dossier, { tailleMax: 1000, gardes: 3 });
    assert.equal(j2.taille, fs.statSync(path.join(dossier, 'serveur.log')).size);
  } finally {
    fs.rmSync(dossier, { recursive: true, force: true });
  }
});
