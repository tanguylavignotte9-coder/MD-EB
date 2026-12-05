'use strict';
/*
 * Format standard des valeurs expliquées (cœur de l'explicabilité).
 *
 * Toute valeur calculée par le serveur et affichée au joueur est envoyée sous la forme :
 *   { v: 3.42, u: '€/kg', l: [ { t: 'Dernier échange', v: 3.42, u: '€/kg' }, ... ], w: 'origine-des-prix' }
 *     v = valeur (nombre, ou texte pour une date/heure)
 *     u = unité affichée
 *     l = lignes de décomposition (texte + valeur facultative) ; une ligne sans v est un commentaire
 *     w = identifiant de la page du wiki qui explique cette valeur
 *     d = (facultatif) titre court de la valeur
 *   Une ligne peut avoir son propre lien w (par exemple vers la fiche de l'événement en cours).
 *
 * Le composant d'infobulle du client sait afficher n'importe quel objet de ce format.
 */

const { euros } = require('./utilitaires');
function explique(v, u, lignes = [], wiki = null, titre = null) {
  const e = { v, u, l: lignes.filter(Boolean) };
  if (wiki) e.w = wiki;
  if (titre) e.d = titre;
  return e;
}

// Ligne de décomposition. op : '+', '−', '×', '=' (facultatif, purement visuel).
// wiki (facultatif) : page du wiki propre à cette ligne (un événement en cours, la saison...).
function ligne(t, v = null, u = null, op = null, wiki = null) {
  const l = { t };
  if (v !== null && v !== undefined) l.v = v;
  if (u) l.u = u;
  if (op) l.o = op;
  if (wiki) l.w = wiki;
  return l;
}

// Centimes → euros (nombre), arrondi au centime.

module.exports = { explique, ligne, euros };
