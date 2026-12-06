'use strict';
/*
 * Joueurs-robots — la GRILLE de robots du banc d'équilibrage (robots « grille ») : métiers × villes.
 *
 * Plusieurs robots par métier dans plusieurs villes, tous avec les mêmes moyens (même capital, mêmes
 * véhicules pour les transporteurs, mêmes produits pour les spéculateurs) : ce qui les sépare, c'est
 * la ville. Producteurs : un par filière et par ville, sur le premier site débutant de la filière
 * possible dans cette ville. Comptes à partir de 9501.
 *
 * Cases « non viables » (tour d'équilibrage n° 2) : décidées AVANT de lancer le robot, à partir des
 * règles seules (robots/viabilite.js) — aucun site débutant de la filière ne peut s'installer dans la
 * ville (ressource naturelle absente), ou un intrant y est absent et le faire venir par la route coûte
 * plus que la marge. Pas de robot : la case est exclue des objectifs, avec sa raison.
 */
const { siteImplantable } = require('../regles');
const { viabiliteSite } = require('./viabilite');
const { Producteur, Transporteur, SpeculateurMoyenne, SpeculateurEvenements, PRODUCTEUR } = require('./metiers');
const { ajouterEntretien } = require('./standard');

// Premier numéro de compte des robots de la grille (moins 1).
const PREMIER_COMPTE = 9500;
// Capital d'un producteur de la grille (en euros) : celui des producteurs standard.
const CAPITAL_PRODUCTEUR = 99000;
// Véhicules des transporteurs quand la configuration n'en choisit pas.
const VEHICULES_DEFAUT = ['semi-remorque', 'camion-citerne'];
// Produits suivis par les spéculateurs « moyenne » de la grille.
const PRODUITS_SPECULATEUR = ['farine', 'meubles', 'planches', 'sucre'];

/** Crée les robots de la grille g = { metiers, villes, parCase, filieres, vehicules }. Retourne { robots, nonInstalles, nonViables }. */
function creerRobotsGrille(sim, g) {
  const R = sim.regles;
  let n = PREMIER_COMPTE;
  const id = () => { n += 1; return n; };
  const liste = [];
  const nonInstalles = [];
  const nonViables = []; // { case, filiere, ville, type, raison }
  const filieres = (g.filieres && g.filieres.length ? g.filieres : R.filieres.map((f) => f.id)).map((f) => R.filieres.find((x) => x.id === f));
  for (const ville of g.villes) {
    for (let k = 1; k <= g.parCase; k++) {
      const suffixe = g.parCase > 1 ? `-${k}` : '';
      for (const m of g.metiers) {
        if (m === 'producteur') {
          for (const f of filieres) {
            const type = f.debutant.find((tid) => siteImplantable(R.siteParId[tid], R.villeParId[ville]));
            if (!type) {
              if (k === 1) nonViables.push({ case: `${f.id}@${ville}`, filiere: f.id, ville, type: null, raison: `aucun site débutant possible (ressource naturelle absente : ${f.debutant.map((tid) => R.siteParId[tid].implantation && R.siteParId[tid].implantation.si).filter(Boolean).join(', ') || '—'})` });
              continue;
            }
            const v = viabiliteSite(R, type, ville, PRODUCTEUR.effectifDepart);
            if (!v.viable) { if (k === 1) nonViables.push({ case: `${f.id}@${ville}`, filiere: f.id, ville, type, raison: v.raison }); continue; }
            const r = new Producteur(sim, id(), `prod-${f.id}-${ville}${suffixe}`, ville, type, CAPITAL_PRODUCTEUR);
            r.filiere = f.id;
            liste.push(r);
          }
        } else if (m === 'transporteur') {
          liste.push(new Transporteur(sim, id(), `transport-${ville}${suffixe}`, ville, g.vehicules && g.vehicules.length ? g.vehicules : VEHICULES_DEFAUT));
        } else if (m === 'speculateur-moyenne') {
          liste.push(new SpeculateurMoyenne(sim, id(), `specmoy-${ville}${suffixe}`, ville, PRODUITS_SPECULATEUR));
        } else if (m === 'speculateur-evenements') {
          liste.push(new SpeculateurEvenements(sim, id(), `specev-${ville}${suffixe}`, ville));
        }
      }
    }
  }
  for (const r of liste) {
    r.ville = r.ville || r.ent && r.ent.siege;
    if ((r.metier === 'producteur' || r.metier === 'speculateur') && !r.site) nonInstalles.push(`${r.pseudo} (plus d'emplacement libre)`);
  }
  return { robots: ajouterEntretien(Object.fromEntries(liste.map((r) => [r.pseudo, r]))), nonInstalles, nonViables };
}

module.exports = { creerRobotsGrille };
