'use strict';
/*
 * Marché de l'occasion : revendre un terrain, un local (avec son bâtiment) ou un véhicule ACHETÉ.
 *
 * Deux acheteurs possibles :
 *   - un acheteur PNJ, tout de suite, avec une décote expliquée :
 *       terrain ou local : prix de l'emplacement × (1 − revente.decoteTerrainPnj)
 *                          + revente.partBatimentPnj × valeur nette du bâtiment (le repreneur le transforme) ;
 *                          payé par les habitants de la ville (transfert « cessions_pnj ») ;
 *       véhicule : valeur nette comptable × (1 − revente.decoteVehiculePnj), racheté par un garage
 *                  hors du jeu (source « reventes_occasion », toujours moins que le prix d'achat) ;
 *   - un autre joueur, au prix convenu : le vendeur publie une offre (valable revente.dureeOffreJours
 *     jours, éventuellement réservée à un joueur), l'acheteur l'accepte avec une de ses entreprises.
 *
 * Comptabilité : le prix encaissé n'est pas un chiffre d'affaires ; seule la plus ou moins-value
 * (prix − valeur nette comptable) entre dans le résultat (compta.ceder). L'acheteur, lui,
 * enregistre un investissement (au bilan, amorti s'il s'agit d'un bâtiment ou d'un véhicule).
 *
 * Le bien doit être vide : pas de stock, pas d'ordre ouvert, pas de navette.
 */
const argent = require('./argent');
const compta = require('./compta');
const E = require('./entreprises');
const lieux = require('./lieux');
const matiere = require('./matiere');
const ordres = require('./ordres');
// (chargé à l'usage : immobilier dépend lui aussi de ce module)
const immobilier = () => require('./immobilier');

const J = 86400000;

const vncVehicule = (v) => (v.mode === 'achat' ? Math.max(0, Math.round(v.valeurAchat - v.amorti)) : 0);
const vncSite = (s) => (s ? Math.max(0, Math.round(s.valeurConstruction - s.amorti)) : 0);

function prixPnjVehicule(regles, v) {
  return Math.round(vncVehicule(v) * (1 - regles.parametres.revente.decoteVehiculePnj));
}

function prixPnjEmplacement(etat, regles, e) {
  const R = regles.parametres.revente;
  const s = e.site ? etat.sites[e.site] : null;
  return Math.round(e.prixAchat * (1 - R.decoteTerrainPnj) + vncSite(s) * R.partBatimentPnj);
}

/** Détail du prix proposé par un acheteur PNJ (pour l'infobulle et le bouton). */
function offrePnj(etat, regles, genre, bien) {
  const R = regles.parametres.revente;
  if (genre === 'vehicule') {
    return { prix: prixPnjVehicule(regles, bien), vnc: vncVehicule(bien), decote: R.decoteVehiculePnj };
  }
  const s = bien.site ? etat.sites[bien.site] : null;
  return { prix: prixPnjEmplacement(etat, regles, bien), terrain: bien.prixAchat, batiment: vncSite(s), vnc: (bien.valeurAchat || 0) + vncSite(s), decote: R.decoteTerrainPnj, partBatiment: R.partBatimentPnj };
}

// ------------------------------------------------------------------ Vérifications

function verifierVehicule(etat, ent, v) {
  if (!v || v.ent !== ent.id) throw new Error('Véhicule introuvable parmi les vôtres.');
  if (v.mode !== 'achat') throw new Error('Un véhicule loué ne se vend pas : rendez-le au loueur.');
  if (v.statut !== 'parque') throw new Error('Le véhicule doit être garé.');
  if (!lieux.estVide(v)) throw new Error("Videz d'abord le véhicule (marchandise, fret).");
  if (v.navette) throw new Error("Arrêtez d'abord la navette de ce véhicule.");
  if (ordres.ordresDuLieu(etat, ent, v.id).length) throw new Error("Annulez d'abord les ordres passés depuis ce véhicule.");
}

function verifierEmplacement(etat, ent, e) {
  if (!e || e.ent !== ent.id) throw new Error('Emplacement introuvable parmi les vôtres.');
  if (e.mode !== 'achat') throw new Error('Un emplacement loué ne se vend pas : résiliez la location.');
  if (!e.site) return;
  const s = etat.sites[e.site];
  if (s.statut === 'construction') throw new Error('Attendez la fin des travaux.');
  if (!lieux.estVide(s) || Object.keys(s.engages).length || s.reserve.m3 > 0) throw new Error(`Videz d'abord ${s.nom} (stocks, marchandise attendue).`);
  if (ordres.ordresDuLieu(etat, ent, s.id).length) throw new Error(`Annulez d'abord les ordres passés depuis ${s.nom}.`);
  for (const v of Object.values(etat.vehicules)) {
    if (v.navette && (v.navette.de === s.id || v.navette.vers === s.id)) throw new Error(`Le véhicule ${v.nom} fait une navette avec ce site : arrêtez-la d'abord.`);
  }
}

// Les règles qui visaient un lieu cédé sont désactivées.
function desactiverRegles(ent, lieuId) {
  for (const r of ent.regles) if (r.lieu === lieuId || r.depuis === lieuId || r.vers === lieuId) r.actif = false;
}

function retirerVehicule(etat, ent, v) {
  delete etat.vehicules[v.id];
  ent.vehicules = ent.vehicules.filter((x) => x !== v.id);
  desactiverRegles(ent, v.id);
}

function viderEmplacement(etat, ent, e) {
  if (e.site) {
    desactiverRegles(ent, e.site);
    ent.sites = ent.sites.filter((x) => x !== e.site);
    delete etat.sites[e.site];
  }
  ent.emplacements = ent.emplacements.filter((x) => x !== e.id);
  Object.assign(e, { ent: null, mode: null, site: null, depuis: null, valeurAchat: 0 });
}

// ------------------------------------------------------------------ Vente à un acheteur PNJ

function vendreVehiculePnj(ctx, ent, v) {
  const { etat, regles, t } = ctx;
  if (ent.statut === 'liquidation') throw new Error('Entreprise en liquidation.');
  verifierVehicule(etat, ent, v);
  const prix = prixPnjVehicule(regles, v);
  if (v.reservoir.valeur > 0) compta.ecrire(ent, 'conso_carburant', -v.reservoir.valeur, [v.id]);
  if (v.reservoir.q > 0) matiere.perdre(etat, 'carburant', v.reservoir.q);
  if (prix > 0) argent.creer(etat, 'reventes_occasion', ent, prix);
  compta.ceder(ent, prix, vncVehicule(v), `Vente d'occasion : ${v.nom}`, t);
  retirerVehicule(etat, ent, v);
  E.verifierSante(ctx, ent);
  return { prix };
}

function vendreEmplacementPnj(ctx, ent, e) {
  const { etat, regles, t } = ctx;
  if (ent.statut === 'liquidation') throw new Error('Entreprise en liquidation.');
  verifierEmplacement(etat, ent, e);
  const prix = prixPnjEmplacement(etat, regles, e);
  const pop = etat.agents[`pop:${e.ville}`];
  if (pop.argent - pop.argentEngage < prix) throw new Error(`Aucun acheteur à ${regles.villeParId[e.ville].nom} n'a les moyens en ce moment.`);
  const vnc = (e.valeurAchat || 0) + vncSite(e.site ? etat.sites[e.site] : null);
  argent.transferer(etat, pop, ent, prix, 'cessions_pnj');
  compta.ceder(ent, prix, vnc, `Vente : ${regles.immobilier.emplacements[e.taille].nom.toLowerCase()} n°${e.numero} à ${regles.villeParId[e.ville].nom}`, t);
  viderEmplacement(etat, ent, e);
  E.verifierSante(ctx, ent);
  return { prix };
}

// Pendant une liquidation : vente forcée (à un PNJ) ou fin de location. Retourne le montant encaissé.
function liquiderVehicule(ctx, ent, v) {
  const { etat, regles, t } = ctx;
  let prix = 0;
  if (v.mode === 'achat') {
    prix = prixPnjVehicule(regles, v);
    if (prix > 0) argent.creer(etat, 'reventes_occasion', ent, prix);
    compta.ceder(ent, prix, vncVehicule(v), `Vente d'occasion : ${v.nom}`, t);
  }
  if (v.reservoir && v.reservoir.q > 0) matiere.perdre(etat, 'carburant', v.reservoir.q);
  retirerVehicule(etat, ent, v);
  return prix;
}

function liquiderEmplacement(ctx, ent, e) {
  const { etat, regles, t } = ctx;
  let prix = 0;
  if (e.mode === 'achat') {
    const pop = etat.agents[`pop:${e.ville}`];
    prix = Math.min(prixPnjEmplacement(etat, regles, e), Math.max(0, pop.argent - pop.argentEngage));
    const vnc = (e.valeurAchat || 0) + vncSite(e.site ? etat.sites[e.site] : null);
    if (prix > 0) argent.transferer(etat, pop, ent, prix, 'cessions_pnj');
    compta.ceder(ent, prix, vnc, `Vente : emplacement n°${e.numero} à ${regles.villeParId[e.ville].nom}`, t);
  }
  viderEmplacement(etat, ent, e);
  return prix;
}

// ------------------------------------------------------------------ Vente entre joueurs

/** Publie une offre de vente. p = { vehicule? | emplacement?, prix, acheteur? (compteId) } */
function proposer(ctx, ent, p) {
  const { etat, regles, t } = ctx;
  const R = regles.parametres.revente;
  if (ent.statut === 'liquidation') throw new Error('Entreprise en liquidation.');
  if (!Number.isInteger(p.prix) || p.prix <= 0) throw new Error('Prix incorrect.');
  const ouvertes = etat.cessions.offres.filter((o) => o.vendeur === ent.id);
  if (ouvertes.length >= R.offresMaxParEntreprise) throw new Error(`Au plus ${R.offresMaxParEntreprise} biens en vente par entreprise.`);
  let genre;
  let bien;
  if (p.vehicule) { genre = 'vehicule'; bien = etat.vehicules[p.vehicule]; verifierVehicule(etat, ent, bien); }
  else if (p.emplacement) { genre = 'emplacement'; bien = etat.emplacements[p.emplacement]; verifierEmplacement(etat, ent, bien); }
  else throw new Error('Choisissez un véhicule ou un emplacement.');
  if (ouvertes.some((o) => o.bien === bien.id)) throw new Error('Ce bien est déjà en vente.');
  if (p.acheteur !== undefined && p.acheteur !== null && !etat.agents[`j:${p.acheteur}`]) throw new Error('Joueur acheteur inconnu.');
  etat.cessions.seq += 1;
  const o = {
    id: `c${etat.cessions.seq}`, vendeur: ent.id, compteVendeur: ent.compteId, genre, bien: bien.id, prix: p.prix,
    acheteur: p.acheteur ?? null, publieT: t, expireT: t + R.dureeOffreJours * J,
  };
  etat.cessions.offres.push(o);
  return o;
}

function annuler(ctx, ent, id) {
  const o = ctx.etat.cessions.offres.find((x) => x.id === id);
  if (!o || o.vendeur !== ent.id) throw new Error('Offre introuvable parmi les vôtres.');
  ctx.etat.cessions.offres = ctx.etat.cessions.offres.filter((x) => x !== o);
}

/** Un joueur achète le bien avec une de ses entreprises. */
function accepter(ctx, acheteur, id) {
  const { etat, regles, t } = ctx;
  const o = etat.cessions.offres.find((x) => x.id === id);
  if (!o) throw new Error("Cette offre n'existe plus.");
  if (o.acheteur !== null && o.acheteur !== acheteur.compteId) throw new Error('Cette offre est réservée à un autre joueur.');
  if (o.compteVendeur === acheteur.compteId) throw new Error('Vous ne pouvez pas racheter votre propre bien.');
  if (acheteur.statut !== 'active') throw new Error("Votre entreprise doit être en activité.");
  const vendeur = etat.agents[o.vendeur];
  if (!vendeur) throw new Error("Le vendeur n'existe plus.");
  if (E.argentDisponible(acheteur) < o.prix) throw new Error('Trésorerie insuffisante (découvert compris).');
  const nomV = regles.villeParId;
  let libelle;
  if (o.genre === 'site-pnj') {
    const def = regles.pnjParId[vendeur.id];
    const type = regles.siteParId[def.siteType];
    if (def.k > 1.0001) throw new Error("Ce site est bien trop grand pour un joueur : il ne peut être repris que par une société.");
    argent.transferer(etat, acheteur, etat.agents[`pop:${vendeur.ville}`], o.prix, 'sites_occasion');
    immobilier().creerSiteOccasion(ctx, acheteur, type, vendeur.ville, vendeur.usure || 0, o.prix, def.nom);
    require('./societes').retirerSiteVendu(ctx, vendeur);
    libelle = def.nom;
  } else if (o.genre === 'vehicule') {
    const v = etat.vehicules[o.bien];
    verifierVehicule(etat, vendeur, v);
    argent.transferer(etat, acheteur, vendeur, o.prix, vendeur.type === 'pnj' ? 'vehicules_occasion' : 'cessions_joueurs');
    if (vendeur.type === 'entreprise') compta.ceder(vendeur, o.prix, vncVehicule(v), `Vente de ${v.nom} à ${acheteur.nom}`, t);
    compta.investir(acheteur, o.prix, `Achat d'occasion : ${v.nom} (à ${vendeur.nom || vendeur.id})`, t);
    retirerVehicule(etat, vendeur, v);
    Object.assign(v, { ent: acheteur.id, valeurAchat: o.prix, valeurAmortissable: o.prix, amorti: 0, restes: {}, revisionAuto: true, pnj: false });
    etat.vehicules[v.id] = v;
    acheteur.vehicules.push(v.id);
    libelle = v.nom;
  } else {
    const e = etat.emplacements[o.bien];
    verifierEmplacement(etat, vendeur, e);
    const s = e.site ? etat.sites[e.site] : null;
    argent.transferer(etat, acheteur, vendeur, o.prix, 'cessions_joueurs');
    compta.ceder(vendeur, o.prix, (e.valeurAchat || 0) + vncSite(s), `Vente de l'emplacement n°${e.numero} à ${acheteur.nom}`, t);
    compta.investir(acheteur, o.prix, `Achat : emplacement n°${e.numero} à ${nomV[e.ville].nom} (à ${vendeur.nom})`, t);
    // Le prix payé se répartit entre le terrain (au plus son prix de marché) et le bâtiment.
    const terrain = Math.min(o.prix, e.prixAchat);
    vendeur.emplacements = vendeur.emplacements.filter((x) => x !== e.id);
    e.ent = acheteur.id;
    e.valeurAchat = terrain;
    e.depuis = t;
    acheteur.emplacements.push(e.id);
    if (s) {
      desactiverRegles(vendeur, s.id);
      vendeur.sites = vendeur.sites.filter((x) => x !== s.id);
      Object.assign(s, { ent: acheteur.id, valeurConstruction: o.prix - terrain, valeurAmortissable: o.prix - terrain, amorti: 0, employes: 0, restes: {}, production: { pas: 0, jour: 0, hier: 0 } });
      acheteur.sites.push(s.id);
    }
    libelle = `emplacement n°${e.numero} à ${nomV[e.ville].nom}${s ? ` (${s.nom})` : ''}`;
  }
  etat.cessions.offres = etat.cessions.offres.filter((x) => x !== o);
  if (vendeur.type === 'entreprise') {
    ctx.notifier(vendeur.compteId, { type: 'cession', entreprise: vendeur.id, texte: `${acheteur.nom} a acheté ${libelle} pour ${(o.prix / 100).toFixed(2)} €.`, lien: `#/finances/${vendeur.id}` });
    E.verifierSante(ctx, vendeur);
  }
  E.verifierSante(ctx, acheteur);
  return { genre: o.genre, bien: o.bien };
}

// ------------------------------------------------------------------ P5 : sites PNJ fermés, vendus d'occasion

/** Un établissement PNJ fermé est proposé d'occasion (aux joueurs, ou à une autre société PNJ). */
function proposerSitePnj(ctx, a) {
  const { etat, regles, t } = ctx;
  etat.cessions.seq += 1;
  etat.cessions.offres.push({
    id: `c${etat.cessions.seq}`, vendeur: a.id, compteVendeur: null, genre: 'site-pnj', bien: a.id, prix: a.prixOccasion,
    acheteur: null, publieT: t, expireT: t + regles.parametres.pnj.offreSiteJours * J,
  });
}

function retirerOffreSitePnj(etat, id) {
  etat.cessions.offres = etat.cessions.offres.filter((o) => !(o.genre === 'site-pnj' && o.bien === id));
}

function retirerOffresDe(etat, ent) {
  etat.cessions.offres = etat.cessions.offres.filter((o) => o.vendeur !== ent.id);
}

/** Une fois par heure : les offres expirées disparaissent. */
function pasHoraire(ctx) {
  const c = ctx.etat.cessions;
  if (c.offres.length) c.offres = c.offres.filter((o) => o.expireT > ctx.t && ctx.etat.agents[o.vendeur]);
}

module.exports = {
  vncVehicule, vncSite, prixPnjVehicule, prixPnjEmplacement, offrePnj, vendreVehiculePnj, vendreEmplacementPnj,
  liquiderVehicule, liquiderEmplacement, proposerSitePnj, retirerOffreSitePnj, proposer, annuler, accepter, retirerOffresDe, pasHoraire,
};
