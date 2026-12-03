'use strict';
/*
 * Bilan matière (P4) : comme l'argent, la marchandise ne peut apparaître ou disparaître que par
 * des portes bien identifiées. Pour chaque produit :
 *
 *     stock final = stock initial + production + importations − consommation − exportations − pertes
 *
 *   production    : fabriquée par un établissement PNJ ou un site de joueur (y compris l'électricité
 *                   injectée dans le réseau, et le brut d'un terminal pétrolier de joueur, compté en importation)
 *   consommation  : intrants transformés, achats des habitants, carburant brûlé par les camions,
 *                   matériaux mis en œuvre sur un chantier, électricité tirée du réseau
 *   importations / exportations : passages par un port ou un poste frontière
 *   pertes        : péremption, pertes en ligne du réseau, stocks perdus lors d'une liquidation,
 *                   carburant rendu avec un véhicule de location
 *
 * Le « stock » compté est tout ce qui existe physiquement : stocks des PNJ (dans chaque ville),
 * des sites et des véhicules des entreprises (réservoirs compris), et marchandise en route
 * (missions de fret, convois). Les tests et la simulation de 90 jours vérifient l'égalité.
 */

const RUBRIQUES = ['production', 'consommation', 'importations', 'exportations', 'pertes'];

function creer(etat, regles) {
  const m = { initial: stocksMonde(etat, regles) };
  for (const r of RUBRIQUES) m[r] = {};
  etat.matiere = m;
  return m;
}

/** Ajoute q unités d'un produit à une rubrique (production, consommation...). */
function compter(etat, rubrique, produit, q) {
  if (!etat.matiere || !(q > 0)) return;
  const t = etat.matiere[rubrique];
  t[produit] = (t[produit] || 0) + q;
}

// Raccourcis lisibles.
const produire = (etat, p, q) => compter(etat, 'production', p, q);
const consommer = (etat, p, q) => compter(etat, 'consommation', p, q);
const importer = (etat, p, q) => compter(etat, 'importations', p, q);
const exporter = (etat, p, q) => compter(etat, 'exportations', p, q);
const perdre = (etat, p, q) => compter(etat, 'pertes', p, q);

/*
 * Quand un test (ou un outil d'administration) dépose ou retire de la marchandise « à la main »,
 * on décale le stock initial d'autant : le bilan reste juste.
 */
function ajusterInitial(etat, produit, q) {
  if (!etat.matiere) return;
  etat.matiere.initial[produit] = (etat.matiere.initial[produit] || 0) + q;
}

/** Tout ce qui existe physiquement dans le monde, par produit. */
function stocksMonde(etat, regles) {
  const total = {};
  for (const p of regles.ressources) total[p.id] = 0;
  const ajouter = (p, q) => { if (q) total[p] = (total[p] || 0) + q; };
  for (const a of Object.values(etat.agents)) {
    if (a.type === 'entreprise' || a.type === 'joueur') continue;
    for (const parProduit of Object.values(a.stocks || {})) {
      for (const [p, q] of Object.entries(parProduit)) ajouter(p, q);
    }
  }
  for (const s of Object.values(etat.sites || {})) for (const [p, q] of Object.entries(s.stocks)) ajouter(p, q);
  for (const v of Object.values(etat.vehicules || {})) {
    for (const [p, q] of Object.entries(v.stocks)) ajouter(p, q);
    if (v.reservoir) ajouter('carburant', v.reservoir.q);
  }
  for (const o of (etat.fret && etat.fret.offres) || []) {
    // (les anciennes missions « des habitants » d'avant P4 ne transportent rien de physique)
    if (o.statut === 'en_route' && o.produit && o.quantite && !o.expediteur.startsWith('pop:')) ajouter(o.produit, o.quantite);
  }
  return total;
}

/**
 * Bilan par produit : { produit: { initial, production, importations, consommation, exportations, pertes, attendu, final, ecart } }.
 */
function bilan(etat, regles) {
  const m = etat.matiere;
  const final = stocksMonde(etat, regles);
  const res = {};
  for (const p of regles.ressources) {
    const l = { initial: m.initial[p.id] || 0, final: final[p.id] || 0 };
    for (const r of RUBRIQUES) l[r] = m[r][p.id] || 0;
    l.attendu = l.initial + l.production + l.importations - l.consommation - l.exportations - l.pertes;
    l.ecart = l.final - l.attendu;
    // Écart relatif au plus gros flux (les sommes de nombres à virgule ont une précision limitée).
    const echelle = Math.max(1, l.initial, l.production, l.importations, l.consommation, l.final);
    l.ecartRelatif = Math.abs(l.ecart) / echelle;
    res[p.id] = l;
  }
  return res;
}

/** Le bilan est-il juste (à la précision des calculs près) ? Retourne la liste des produits en écart. */
function ecarts(etat, regles, tolerance = 1e-7) {
  const b = bilan(etat, regles);
  return Object.entries(b).filter(([, l]) => l.ecartRelatif > tolerance).map(([p, l]) => ({ produit: p, ...l }));
}

module.exports = { creer, compter, produire, consommer, importer, exporter, perdre, ajusterInitial, stocksMonde, bilan, ecarts, RUBRIQUES };
