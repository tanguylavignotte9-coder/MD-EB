'use strict';
/*
 * Immersion (patch « immersion et négoce ») : aucun mot de jeu vidéo dans ce que voit un joueur.
 *
 * Mots interdits à l'écran : PNJ, non-joueur, tempérament, socle, robot, agent, graine. Dans le code, les
 * noms internes restent (pnj, temperament, agents...) ; c'est le TEXTE affiché qui compte. Correspondance
 * « nom dans le code → mot affiché » : docs/GLOSSAIRE.md.
 *
 * Ce qui est vérifié :
 *   - les textes de l'interface (public/ : chaînes des écrans et index.html) ;
 *   - les textes produits par le serveur : vues, infobulles, journal, notifications, messages d'erreur
 *     (chaînes des fichiers du serveur et du moteur qui fabriquent du texte pour les joueurs) ;
 *   - le wiki : pages rédigées (docs/wiki/) ET pages générées (villes, produits, recettes, paramètres...) ;
 *   - les textes des fichiers de règles affichés en jeu (noms, descriptions, explications des réglages).
 * Une chaîne n'est comptée comme texte que si elle contient une espace (« pnj », `pnj:${ville}` sont des
 * identifiants) ou commence par une majuscule. Les noms de code écrits `entre accents graves`, les chemins
 * de paramètres (pnj.reserveJoueursParTaille), les {{paramètres}} du wiki et les adresses de liens sont ignorés.
 *
 * Hors du champ, et pourquoi :
 *   - server/regles.js et server/derivation.js : messages d'erreur au démarrage, pour qui modifie les
 *     fichiers de règles (ils nomment les fichiers et les clés du code) ;
 *   - server/banc/, server/robots/, scripts/ : le banc d'équilibrage garde son vocabulaire technique ;
 *   - les « _commentaire » des fichiers de règles autres que parametres.json : documentation des fichiers,
 *     jamais affichée (ceux de parametres.json le sont, sur la page « paramètres » du wiki).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { regles: chargerRegles } = require('./aide');
const { Wiki } = require('../server/wiki');

const RACINE = path.join(__dirname, '..');
const MOTS = /\b(pnj|non[- ]joueurs?|temp[ée]raments?|socle|robots?|agents?|graines?)\b/i;

// Exceptions justifiées : { fichier, extrait, raison }. (Aucune pour l'instant.)
const EXCEPTIONS = [];

// Fichiers du serveur dont les chaînes sont du texte pour les joueurs (écrans, infobulles, journal, erreurs).
const SERVEUR = ['server/indicateurs.js', 'server/vues-pnj.js', 'server/vues-entreprises.js', 'server/social.js', 'server/wiki.js',
  'server/explication.js', 'server/actions-api.js', 'server/application.js', 'server/serveur-http.js', 'server/utilitaires.js',
  'server/administration.js', 'server/temps-reel.js'];

/** Les chaînes littérales d'un fichier JavaScript (les ${…} des gabarits remplacés par « … »), avec leur ligne. */
function chaines(src) {
  const res = [];
  let i = 0;
  const n = src.length;
  let precedent = '';
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 2; continue; }
    // Expression régulière littérale : sautée (après un opérateur ou une parenthèse ouvrante).
    if (c === '/' && /[(,=:[!&|?{};]/.test(precedent)) {
      let j = i + 1;
      let classe = false;
      while (j < n && (classe || src[j] !== '/')) { if (src[j] === '\\') j += 1; else if (src[j] === '[') classe = true; else if (src[j] === ']') classe = false; j += 1; }
      i = j + 1;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      let s = '';
      while (j < n) {
        const d = src[j];
        if (d === '\\') { s += src[j + 1]; j += 2; continue; }
        if (c === '`' && d === '$' && src[j + 1] === '{') {
          let k = j + 2;
          let p = 1;
          while (k < n && p) { if (src[k] === '{') p += 1; else if (src[k] === '}') p -= 1; k += 1; }
          s += '…';
          j = k;
          continue;
        }
        if (d === c) break;
        s += d;
        j += 1;
      }
      res.push({ s, ligne: src.slice(0, i).split('\n').length });
      i = j + 1;
      precedent = 'x';
      continue;
    }
    if (!/\s/.test(c)) precedent = c;
    i += 1;
  }
  return res;
}

// Ce qui n'est pas du texte : `code`, {{paramètres}}, adresses de liens, chemins de paramètres et noms de fichiers.
const nettoyer = (t) => t.replace(/`[^`]*`/g, ' ').replace(/\{\{[^}]*\}\}/g, ' ').replace(/\]\([^)]*\)/g, '] ')
  .replace(/\b[\w-]+\.[a-zA-Z][\w.]*/g, ' ');

const fautes = [];
function verifier(fichier, ligne, texte) {
  const propre = nettoyer(texte);
  const m = MOTS.exec(propre);
  if (!m) return;
  if (EXCEPTIONS.some((e) => e.fichier === fichier && texte.includes(e.extrait))) return;
  fautes.push(`${fichier}:${ligne} « ${m[0]} » dans : ${texte.trim().slice(0, 140)}`);
}
function verifierJs(fichier) {
  const src = fs.readFileSync(path.join(RACINE, fichier), 'utf8');
  for (const { s, ligne } of chaines(src)) if (/\s/.test(s.trim()) || /^[A-ZÉ]/.test(s)) verifier(fichier, ligne, s);
}
const fichiersDe = (dossier, ext) => fs.readdirSync(path.join(RACINE, dossier), { recursive: true })
  .filter((f) => f.endsWith(ext)).map((f) => path.join(dossier, f).replace(/\\/g, '/'));

test('aucun mot de jeu vidéo dans les textes de l\'interface (public/)', () => {
  fautes.length = 0;
  for (const f of fichiersDe('public', '.js')) verifierJs(f);
  const html = fs.readFileSync(path.join(RACINE, 'public/index.html'), 'utf8');
  html.split('\n').forEach((l, i) => verifier('public/index.html', i + 1, l.replace(/<[^>]*>/g, ' ')));
  assert.deepEqual(fautes, []);
});

test('aucun mot de jeu vidéo dans les textes du serveur (vues, infobulles, journal, erreurs)', () => {
  fautes.length = 0;
  for (const f of [...SERVEUR, ...fichiersDe('server/moteur', '.js')]) verifierJs(f);
  assert.deepEqual(fautes, []);
});

test('aucun mot de jeu vidéo dans le wiki (pages rédigées et pages générées)', () => {
  fautes.length = 0;
  for (const f of fichiersDe('docs/wiki', '.md')) {
    fs.readFileSync(path.join(RACINE, f), 'utf8').split('\n').forEach((l, i) => verifier(f, i + 1, l));
  }
  const R = chargerRegles();
  const wiki = new Wiki(R);
  // Sur la page des paramètres, les noms des clés de chaque section sont des noms de code (affichés en code).
  const cles = new Set(Object.values(R.parametres).flatMap((v) => (v && typeof v === 'object' ? Object.keys(v) : [])));
  for (const p of wiki.pages.values()) {
    p.md.split('\n').forEach((l, i) => verifier(`wiki:${p.id}`, i + 1, l.split(/\s+/).filter((mot) => !cles.has(mot.replace(/[^\w]/g, ''))).join(' ')));
  }
  assert.deepEqual(fautes, []);
});

test('aucun mot de jeu vidéo dans les textes des règles affichés en jeu', () => {
  fautes.length = 0;
  const R = chargerRegles();
  for (const nom of fs.readdirSync(path.join(RACINE, 'regles')).filter((f) => f.endsWith('.json'))) {
    if (nom === 'objectifs-equilibrage.json') continue; // banc d'équilibrage seulement
    const J = JSON.parse(fs.readFileSync(path.join(RACINE, 'regles', nom), 'utf8'));
    const parcourir = (o, chemin, section) => {
      if (typeof o === 'string') {
        if (!/\s/.test(o)) return;
        const cles = section && R.parametres[section] ? Object.keys(R.parametres[section]) : [];
        verifier(`regles/${nom}`, chemin, o.split(/\s+/).filter((mot) => !cles.includes(mot.replace(/[^\w]/g, ''))).join(' '));
      } else if (Array.isArray(o)) o.forEach((x, i) => parcourir(x, `${chemin}[${i}]`, section));
      else if (o && typeof o === 'object') {
        for (const [k, v] of Object.entries(o)) {
          if (k.startsWith('_') && !(nom === 'parametres.json' && k === '_commentaire')) continue;
          parcourir(v, `${chemin}.${k}`, nom === 'parametres.json' && !chemin ? k : section);
        }
      }
    };
    parcourir(J, '', null);
  }
  assert.deepEqual(fautes, []);
});
