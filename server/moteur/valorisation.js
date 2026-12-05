'use strict';
/*
 * Valeur PRUDENTE des stocks d'une entreprise, pour le patrimoine et le classement.
 *
 * Le bilan comptable valorise les stocks à leur coût d'achat (règle comptable). Mais ce coût
 * peut être très loin de ce que la marchandise vaut aujourd'hui (un spéculateur qui a acheté
 * bas, un stock de pain qui ne trouvera pas preneur...). Le patrimoine affiché utilise donc
 * une valeur de marché prudente :
 *
 *   prix prudent = le plus bas entre le dernier cours et la meilleure demande d'achat de la ville
 *                  × (1 − taxe sur les transactions) × (1 − décote de liquidité)
 *   produit consommé par les habitants (pain, carburant, meubles) sans demande affichée : les
 *                  habitants sont des acheteurs permanents → dernier cours × (1 − taxe) × (1 − décote de liquidité)
 *   sans aucun acheteur sur le marché : dernier cours × (1 − décote « sans acheteur »)
 *
 * C'est à peu près ce qu'on encaisserait en vendant tout de suite, sans brader.
 */
const lieux = require('./lieux');
const ordres = require('./ordres');
const { EPS } = require('../constantes');

/** Prix prudent d'une unité (centimes, non arrondi) et sa décomposition. */
function prixPrudent(etat, regles, ville, produit) {
  const V = regles.parametres.valorisation;
  const taxe = regles.parametres.argent.taxeTransaction;
  const m = etat.marches[ordres.cleMarche(ville, produit)];
  if (!m) return { prix: 0, base: 0, source: 'aucun' };
  const dernier = m.dernierPrix;
  const demande = m.achats[0] ? m.achats[0].prix : null;
  if (demande !== null) {
    const base = dernier !== null ? Math.min(dernier, demande) : demande;
    return { prix: base * (1 - taxe) * (1 - V.decoteLiquidite), base, dernier, demande, source: 'marche' };
  }
  if (dernier !== null && regles.ressourceParId[produit].consommation) {
    return { prix: dernier * (1 - taxe) * (1 - V.decoteLiquidite), base: dernier, dernier, demande: null, source: 'habitants' };
  }
  if (dernier !== null) return { prix: dernier * (1 - V.decoteSansAcheteur), base: dernier, dernier, demande: null, source: 'sans-acheteur' };
  return { prix: 0, base: 0, dernier: null, demande: null, source: 'aucun' };
}

// Ville où se trouve un lieu (pour un véhicule en route : sa destination).
function villeDuLieu(l) {
  if (l.ville) return l.ville;
  return l.trajet ? l.trajet.vers : null;
}

/**
 * Valeur prudente de tous les stocks d'une entreprise.
 * Retourne { total, cout, lignes: [{ produit, quantite, ville, prix, valeur }] } (centimes).
 */
function valeurStocksPrudente(etat, regles, ent) {
  const parCle = {};
  let cout = 0;
  const ajouter = (ville, produit, q, valeurCout) => {
    if (!(q > EPS) || !ville) return;
    const cle = `${ville}|${produit}`;
    parCle[cle] = parCle[cle] || { ville, produit, quantite: 0 };
    parCle[cle].quantite += q;
    cout += valeurCout;
  };
  const lieuxEnt = [...ent.sites.map((id) => etat.sites[id]), ...ent.vehicules.map((id) => etat.vehicules[id])];
  for (const l of lieuxEnt) {
    const ville = villeDuLieu(l);
    for (const p of Object.keys(l.stocks)) ajouter(ville, p, lieux.stock(l, p), l.valeurs[p] || 0);
    if (l.reservoir && l.reservoir.q > EPS) ajouter(ville, 'carburant', l.reservoir.q, l.reservoir.valeur);
  }
  // Marchandise confiée à un transporteur (valorisée dans la ville d'arrivée).
  for (const o of etat.fret.offres) if (o.expediteur === ent.id && o.statut === 'en_route') ajouter(o.destination, o.produit, o.quantite, o.valeurMarchandise);
  let total = 0;
  const lignes = Object.values(parCle).map((x) => {
    const p = prixPrudent(etat, regles, x.ville, x.produit);
    const valeur = x.quantite * p.prix;
    total += valeur;
    return { ...x, prix: p.prix, valeur, source: p.source };
  });
  return { total: Math.round(total), cout: Math.round(cout), lignes };
}

/**
 * Patrimoine d'un joueur (classement, journal, tableau de bord) :
 *   fortune personnelle + pour chaque entreprise (trésorerie + stocks au prix prudent
 *   + immobilisations nettes). Une trésorerie négative (découvert) compte en moins.
 */
function patrimoine(etat, regles, joueur) {
  const E = require('./entreprises');
  const parEntreprise = [];
  let total = joueur.argent;
  for (const ent of E.entreprisesDe(etat, joueur.compteId)) {
    const st = valeurStocksPrudente(etat, regles, ent);
    const im = E.immobilisations(etat, ent).net;
    const valeur = ent.argent + st.total + im;
    total += valeur;
    parEntreprise.push({ ent, tresorerie: ent.argent, stocks: st.total, stocksCout: st.cout, immobilisations: im, valeur });
  }
  return { total, fortune: joueur.argent, parEntreprise };
}

module.exports = { valeurStocksPrudente, patrimoine };
