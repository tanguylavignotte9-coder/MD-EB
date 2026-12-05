'use strict';
/*
 * Banc d'équilibrage — EMPREINTE d'un passage : ce qu'il faut pour le rejouer à l'identique.
 *
 *   commit git        lu directement dans le dossier .git (git n'a pas besoin d'être installé) ;
 *   regles/           une empreinte SHA-256 par fichier, et une pour l'ensemble ;
 *   code              une empreinte de server/ (moteur, robots, banc) : un code modifié sans commit se voit ;
 *   configuration     une empreinte de la configuration (sans le nom, la note ni le nombre de cœurs,
 *                     qui ne changent pas le résultat).
 * Même commit + mêmes règles + même configuration + même graine = même résultat, bit pour bit.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { RACINE } = require('./config');

const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');

function lireSiExiste(f) {
  try { return fs.readFileSync(f, 'utf8').trim(); } catch { return null; }
}

/** Commit et branche courants, d'après .git (HEAD, refs, packed-refs). */
function commitGit(racine = RACINE) {
  const git = path.join(racine, '.git');
  const head = lireSiExiste(path.join(git, 'HEAD'));
  if (!head) return { commit: null, branche: null, note: 'pas de dépôt git trouvé' };
  if (!head.startsWith('ref:')) return { commit: head.slice(0, 40), branche: '(détachée)' };
  const ref = head.slice(4).trim();
  const branche = ref.replace('refs/heads/', '');
  let commit = lireSiExiste(path.join(git, ...ref.split('/')));
  if (!commit) {
    const packed = lireSiExiste(path.join(git, 'packed-refs')) || '';
    const ligne = packed.split('\n').find((l) => l.endsWith(` ${ref}`));
    commit = ligne ? ligne.split(' ')[0] : null;
  }
  return { commit, branche };
}

function fichiersDe(dossier, filtre) {
  const res = [];
  const parcourir = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) parcourir(f);
      else if (filtre(e.name)) res.push(f);
    }
  };
  parcourir(dossier);
  return res;
}

/** Empreintes des fichiers de regles/ : { fichiers: { nom: sha }, global }. */
function empreinteRegles(dossier = path.join(RACINE, 'regles')) {
  const fichiers = {};
  for (const f of fichiersDe(dossier, (n) => n.endsWith('.json'))) fichiers[path.relative(dossier, f).replace(/\\/g, '/')] = sha(fs.readFileSync(f)).slice(0, 16);
  return { fichiers, global: sha(JSON.stringify(fichiers)).slice(0, 16) };
}

/** Empreinte du code du serveur (moteur, robots, banc), pour voir un code modifié sans commit. */
function empreinteCode(racine = RACINE) {
  const fichiers = fichiersDe(path.join(racine, 'server'), (n) => n.endsWith('.js'));
  const h = crypto.createHash('sha256');
  for (const f of fichiers) { h.update(path.relative(racine, f).replace(/\\/g, '/')); h.update(fs.readFileSync(f)); }
  return h.digest('hex').slice(0, 16);
}

// La configuration, sans ce qui ne change pas le résultat.
function configCanonique(config) {
  const c = JSON.parse(JSON.stringify(config));
  for (const k of ['nom', 'note', 'coeurs', 'coeursEffectifs', 'prereglage']) delete c[k];
  const trier = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, trier(o[k])])) : Array.isArray(o) ? o.map(trier) : o);
  return JSON.stringify(trier(c));
}

function empreinte(config, dossierRegles) {
  const git = commitGit();
  const regles = empreinteRegles(dossierRegles);
  const code = empreinteCode();
  const configH = sha(configCanonique(config)).slice(0, 16);
  return { ...git, regles, code, config: configH, global: sha(`${git.commit}|${regles.global}|${code}|${configH}`).slice(0, 16) };
}

module.exports = { empreinte, commitGit, empreinteRegles, empreinteCode, configCanonique };
