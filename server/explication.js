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
 *
 * Le composant d'infobulle du client sait afficher n'importe quel objet de ce format.
 */

function explique(v, u, lignes = [], wiki = null, titre = null) {
  const e = { v, u, l: lignes.filter(Boolean) };
  if (wiki) e.w = wiki;
  if (titre) e.d = titre;
  return e;
}

// Ligne de décomposition. op : '+', '−', '×', '=' (facultatif, purement visuel).
function ligne(t, v = null, u = null, op = null) {
  const l = { t };
  if (v !== null && v !== undefined) l.v = v;
  if (u) l.u = u;
  if (op) l.o = op;
  return l;
}

// Centimes → euros (nombre), arrondi au centime.
const euros = (c) => Math.round(c) / 100;

module.exports = { explique, ligne, euros };
