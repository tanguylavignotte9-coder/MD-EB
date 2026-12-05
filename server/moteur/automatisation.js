'use strict';
/*
 * Ordres permanents et règles automatiques : « le joueur gère, il ne clique pas ».
 *
 * Trois sortes de règles, évaluées à chaque pas (après les habitants et les PNJ) :
 *
 *  - ACHAT « maintenir un stock » : si le stock du lieu est sous la cible, acheter de quoi
 *    la retrouver, à un prix au plus égal au prix maximum. L'ordre est passé à chaque pas
 *    et retiré au pas suivant (comme les PNJ) : on paie le prix des vendeurs, jamais plus.
 *
 *  - VENTE « écouler » : mettre en vente tout ce qui dépasse le stock à garder, au prix minimum
 *    (mode « fixe ») ou un centime sous la meilleure offre concurrente sans descendre sous le
 *    prix minimum (mode « aligné »). L'ordre reste dans le carnet et n'est remplacé que si le
 *    prix ou la quantité changent.
 *
 *  - TRANSFERT « réapprovisionner » : si le stock d'un site passe sous un seuil, y apporter
 *    de la marchandise depuis un autre site de la même ville (manutention payée).
 *    Entre deux villes, c'est le rôle des navettes (transport.js).
 *
 * En cessation d'activité, les règles sont suspendues. Au bout de quelques heures, les stocks
 * sont mis en vente d'office au prix de la meilleure demande (ventes forcées).
 */
const ordres = require('./ordres');
const lieux = require('./lieux');
const transport = require('./transport');
const { EPS, EPS_VIDE } = require('../constantes');

const TYPES = ['achat', 'vente', 'transfert'];

function trouverOrdre(etat, ent, id) {
  if (!id || !ent.ordres[id]) return null;
  const m = etat.marches[ent.ordres[id]];
  return m.achats.find((o) => o.id === id) || m.ventes.find((o) => o.id === id) || null;
}

/** Retire les ordres d'achat des règles (début de pas : on ne laisse pas un PNJ nous vendre à notre prix maximum). */
function retirerOrdresAchat(etat, ent) {
  for (const r of ent.regles) {
    if (r.type === 'achat' && r.ordre) {
      ordres.annulerOrdre(etat, ent, r.ordre);
      r.ordre = null;
    }
  }
}

function suspendre(etat, ent) {
  for (const r of ent.regles) {
    if (r.ordre) {
      ordres.annulerOrdre(etat, ent, r.ordre);
      r.ordre = null;
    }
  }
}

function noter(r, message) {
  r.etat = message;
}

function appliquerAchat(ctx, ent, r) {
  const { etat, regles } = ctx;
  const l = lieux.lieu(etat, r.lieu);
  // (P4 : un chantier peut acheter ses matériaux de construction.)
  const chantierOk = l && l.statut === 'chantier' && lieux.accepte(regles, l, r.produit);
  if (!l || (lieux.estVehicule(l) ? l.statut !== 'parque' : l.statut !== 'actif' && !chantierOk)) return noter(r, 'En attente : lieu indisponible.');
  const manque = r.stockCible - lieux.stock(l, r.produit);
  if (manque < 1) return noter(r, 'Stock suffisant.');
  const quota = chantierOk ? { reste: ordres.resteChantier(etat, regles, ent, l, r.produit) } : ordres.quotaAchat(etat, regles, ent, l.ville, r.produit);
  const argentPossible = Math.floor(Math.max(0, ordres.argentDisponible(ent)) / (r.prix * (1 + regles.parametres.argent.taxeTransaction) + 1));
  const q = Math.floor(Math.min(manque, quota.reste, lieux.quantiteQuiTient(regles, l, r.produit), argentPossible));
  if (q < 1) return noter(r, quota.reste < 1 ? 'Plafond anti-accaparement atteint pour aujourd\'hui.' : argentPossible < 1 ? 'Trésorerie insuffisante.' : 'Plus de place dans le lieu.');
  const res = ordres.placerOrdre(ctx, ent, { ville: l.ville, produit: r.produit, sens: 'achat', prix: r.prix, qte: q, lieu: l.id, regle: r.id });
  const fait = res.echanges.reduce((s, e) => s + e.quantite, 0);
  r.ordre = res.ordre.qte > 0 ? res.ordre.id : null;
  r.faitJour = (r.faitJour || 0) + fait;
  noter(r, fait > 0 ? `Acheté ${fait} au dernier pas.` : 'Ordre en attente : personne ne vend à ce prix.');
}

function prixAligne(etat, ent, marche, prixMin) {
  const concurrent = marche.ventes.find((o) => o.agent !== ent.id);
  if (!concurrent) return Math.max(prixMin, marche.dernierPrix || prixMin);
  return Math.max(prixMin, concurrent.prix - 1);
}

function appliquerVente(ctx, ent, r) {
  const { etat } = ctx;
  const l = lieux.lieu(etat, r.lieu);
  if (!l || (lieux.estVehicule(l) ? l.statut !== 'parque' : l.statut !== 'actif')) {
    if (r.ordre) { ordres.annulerOrdre(etat, ent, r.ordre); r.ordre = null; }
    return noter(r, 'En attente : lieu indisponible.');
  }
  const marche = etat.marches[ordres.cleMarche(l.ville, r.produit)];
  const actuel = trouverOrdre(etat, ent, r.ordre);
  const dejaEnVente = actuel ? actuel.qte : 0;
  const q = Math.floor(lieux.disponible(l, r.produit) + dejaEnVente - r.stockMin + EPS);
  const prix = r.mode === 'aligne' ? prixAligne(etat, ent, marche, r.prix) : r.prix;
  if (actuel && actuel.prix === prix && actuel.qte === q) return noter(r, `En vente : ${q} à ${(prix / 100).toFixed(2)} €.`);
  if (actuel) ordres.annulerOrdre(etat, ent, actuel.id);
  r.ordre = null;
  if (q < 1) return noter(r, 'Rien à vendre au-dessus du stock à garder.');
  const res = ordres.placerOrdre(ctx, ent, { ville: l.ville, produit: r.produit, sens: 'vente', prix, qte: q, lieu: l.id, regle: r.id });
  const fait = res.echanges.reduce((s, e) => s + e.quantite, 0);
  r.faitJour = (r.faitJour || 0) + fait;
  r.ordre = res.ordre.qte > 0 ? res.ordre.id : null;
  noter(r, `En vente : ${res.ordre.qte} à ${(prix / 100).toFixed(2)} €.`);
}

function appliquerTransfert(ctx, ent, r) {
  const { etat, regles } = ctx;
  const de = etat.sites[r.depuis];
  const vers = etat.sites[r.vers];
  if (!de || !vers || de.statut !== 'actif' || vers.statut !== 'actif') return noter(r, 'En attente : site indisponible.');
  const stock = lieux.stock(vers, r.produit);
  if (stock >= r.seuil) return noter(r, 'Stock suffisant.');
  const q = Math.min(r.stockCible - stock, lieux.disponible(de, r.produit), lieux.quantiteQuiTient(regles, vers, r.produit));
  if (q < EPS_VIDE) return noter(r, `Rien à transférer (${de.nom} est vide ou ${vers.nom} est plein).`);
  try {
    const fait = transport.transferer(ctx, ent, de, vers, r.produit, q, { partiel: true, forcer: true });
    r.faitJour = (r.faitJour || 0) + fait;
    noter(r, `Transféré ${Math.round(fait * 10) / 10} au dernier pas.`);
  } catch (e) {
    noter(r, e.message);
  }
}

/** Ventes forcées d'une entreprise en cessation d'activité (une fois par heure). */
function ventesForcees(ctx, ent) {
  const { etat } = ctx;
  const lieuxEnt = [...ent.sites.map((id) => etat.sites[id]), ...ent.vehicules.map((id) => etat.vehicules[id])];
  for (const l of lieuxEnt) {
    if (lieux.estVehicule(l) ? l.statut !== 'parque' : l.statut !== 'actif') continue;
    for (const p of Object.keys(l.stocks)) {
      const q = Math.floor(lieux.disponible(l, p));
      const marche = etat.marches[ordres.cleMarche(l.ville, p)];
      const demande = marche.achats.find((o) => o.agent !== ent.id);
      if (q < 1 || !demande) continue;
      ordres.placerOrdre(ctx, ent, { ville: l.ville, produit: p, sens: 'vente', prix: demande.prix, qte: q, lieu: l.id, regle: 'liquidation' });
    }
  }
}

/** Un pas d'automatisation pour une entreprise. */
function pasAutomatisation(ctx, ent) {
  const { etat, regles, t } = ctx;
  if (ent.statut !== 'active') {
    suspendre(etat, ent);
    const H = regles.parametres.entreprises.heuresAvantVentesForcees;
    if (t - ent.cessationDepuis >= H * 3600000 && new Date(t).getUTCMinutes() === 0) ventesForcees(ctx, ent);
    return;
  }
  for (const r of ent.regles) {
    if (!r.actif) {
      if (r.ordre) { ordres.annulerOrdre(etat, ent, r.ordre); r.ordre = null; }
      continue;
    }
    if (r.type === 'achat') appliquerAchat(ctx, ent, r);
    else if (r.type === 'vente') appliquerVente(ctx, ent, r);
    else if (r.type === 'transfert') appliquerTransfert(ctx, ent, r);
  }
}

/** Ajoute une règle (paramètres déjà validés en forme par le serveur). */
function ajouterRegle(ctx, ent, def) {
  const { etat, regles } = ctx;
  if (!TYPES.includes(def.type)) throw new Error('Type de règle inconnu.');
  if (ent.regles.length >= regles.parametres.entreprises.reglesMaxParEntreprise) throw new Error('Trop de règles pour cette entreprise.');
  if (!regles.ressourceParId[def.produit]) throw new Error('Produit inconnu.');
  const r = { type: def.type, produit: def.produit, actif: true, ordre: null, etat: 'Nouvelle règle.', faitJour: 0 };
  if (def.type === 'transfert') {
    const de = etat.sites[def.depuis];
    const vers = etat.sites[def.vers];
    if (!de || !vers || de.ent !== ent.id || vers.ent !== ent.id) throw new Error('Choisissez deux de vos sites.');
    if (de.id === vers.id) throw new Error('Choisissez deux sites différents.');
    if (de.ville !== vers.ville) throw new Error('Les deux sites doivent être dans la même ville (entre deux villes, utilisez une navette).');
    Object.assign(r, { depuis: de.id, vers: vers.id, seuil: def.seuil, stockCible: Math.max(def.seuil, def.stockCible) });
  } else {
    const l = lieux.lieu(etat, def.lieu);
    if (!l || l.ent !== ent.id) throw new Error('Choisissez un de vos sites ou véhicules.');
    if (!lieux.accepte(regles, l, def.produit)) throw new Error('Ce lieu ne peut pas recevoir ce produit.');
    Object.assign(r, { lieu: l.id, prix: def.prix });
    if (def.type === 'achat') r.stockCible = def.stockCible;
    else { r.stockMin = def.stockMin; r.mode = def.mode === 'aligne' ? 'aligne' : 'fixe'; }
  }
  etat.seq.regle += 1;
  r.id = `r${etat.seq.regle}`;
  ent.regles.push(r);
  return r;
}

function supprimerRegle(ctx, ent, id) {
  const r = ent.regles.find((x) => x.id === id);
  if (!r) throw new Error('Règle introuvable.');
  if (r.ordre) ordres.annulerOrdre(ctx.etat, ent, r.ordre);
  ent.regles = ent.regles.filter((x) => x !== r);
}

function basculerRegle(ctx, ent, id, actif) {
  const r = ent.regles.find((x) => x.id === id);
  if (!r) throw new Error('Règle introuvable.');
  r.actif = Boolean(actif);
  if (!r.actif && r.ordre) {
    ordres.annulerOrdre(ctx.etat, ent, r.ordre);
    r.ordre = null;
  }
  return r;
}

module.exports = { TYPES, pasAutomatisation, retirerOrdresAchat, ajouterRegle, supprimerRegle, basculerRegle };
