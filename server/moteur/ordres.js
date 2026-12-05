'use strict';
/*
 * Passer, annuler et régler des ordres, pour tous les agents (joueurs, habitants, PNJ).
 *
 * Réservations : un ordre d'achat bloque l'argent nécessaire (prix × quantité + taxe),
 * un ordre de vente bloque la marchandise. On ne peut donc jamais promettre ce qu'on n'a pas.
 *   agent.argentEngage           : argent bloqué par les ordres d'achat ouverts
 *   agent.engages[ville][produit] : marchandise bloquée par les ordres de vente ouverts
 *   agent.ordres[id] = clé du marché, pour retrouver ses ordres
 *
 * Entreprises des joueurs (P2) : la marchandise n'est plus « en compte ». Chaque ordre d'une
 * entreprise désigne un LIEU (ordre.lieu = un site ou un véhicule garé dans la ville du marché) :
 * la marchandise achetée y arrive, la marchandise vendue en part. Un ordre d'achat réserve aussi
 * la place nécessaire dans ce lieu. Chaque échange est passé en comptabilité (compta.js).
 * Règle anti-accaparement : une entreprise ne peut pas acheter, sur un marché et en une journée,
 * plus d'une part de la consommation journalière de la ville (voir quotaAchat).
 */
const carnet = require('./carnet');
const argent = require('./argent');
const lieux = require('./lieux');
const compta = require('./compta');
const { EPS, EPS_RESTE } = require('../constantes');

const cleMarche = (ville, produit) => `${ville}|${produit}`;

function stock(agent, ville, produit) {
  return (agent.stocks[ville] && agent.stocks[ville][produit]) || 0;
}
function ajouterStock(agent, ville, produit, q) {
  if (!agent.stocks[ville]) agent.stocks[ville] = {};
  agent.stocks[ville][produit] = (agent.stocks[ville][produit] || 0) + q;
}
function engage(agent, ville, produit) {
  return (agent.engages[ville] && agent.engages[ville][produit]) || 0;
}
function ajouterEngage(agent, ville, produit, q) {
  if (!agent.engages[ville]) agent.engages[ville] = {};
  agent.engages[ville][produit] = (agent.engages[ville][produit] || 0) + q;
  if (agent.engages[ville][produit] === 0) delete agent.engages[ville][produit];
}

// Le découvert autorisé (entreprises) compte dans l'argent disponible.
const argentDisponible = (agent) => agent.argent - agent.argentEngage + (agent.decouvertMax || 0);
const stockDisponible = (agent, ville, produit) => stock(agent, ville, produit) - engage(agent, ville, produit);

function taxe(regles, montant) {
  return Math.round(montant * regles.parametres.argent.taxeTransaction);
}
// Argent à bloquer pour un ordre d'achat (arrondi au centime supérieur).
function reservation(regles, prix, qte) {
  return prix * qte + Math.ceil(prix * qte * regles.parametres.argent.taxeTransaction);
}

/*
 * Règlement d'un échange. Appelé par le carnet d'ordres.
 * ctx : { etat, regles, marche, t, surEchange }
 */
function regler(ctx, achat, vente, q, prix) {
  const { etat, regles, marche } = ctx;
  const acheteur = etat.agents[achat.agent];
  const vendeur = etat.agents[vente.agent];
  const montant = prix * q;
  const taxeA = taxe(regles, montant);
  const taxeV = taxe(regles, montant);

  // Libération de la réservation correspondant à la quantité échangée.
  const restantApres = achat.qte - q;
  const libere = restantApres === 0 ? achat.reserve : Math.min(achat.reserve, reservation(regles, achat.prix, q));
  achat.reserve -= libere;
  acheteur.argentEngage -= libere;
  if (vendeur.type !== 'entreprise') ajouterEngage(vendeur, marche.ville, marche.produit, -q);

  // Argent : l'acheteur paie, le vendeur encaisse, les taxes sont détruites.
  argent.transferer(etat, acheteur, vendeur, montant, acheteur.type === 'population' ? 'achats_habitants' : null);
  argent.detruire(etat, 'taxe_transactions', acheteur, taxeA);
  // La taxe du vendeur est prise sur ce qu'il vient d'encaisser : toujours possible, même pour
  // une entreprise au-delà de son découvert (ventes forcées d'une entreprise en cessation).
  argent.detruire(etat, 'taxe_transactions', vendeur, taxeV, true);

  // Coût moyen pondéré des intrants d'un producteur PNJ (sert à calculer son coût de revient).
  if (acheteur.type === 'pnj') {
    const avant = Math.max(0, stock(acheteur, marche.ville, marche.produit));
    const ancien = acheteur.prixMoyenAchat[marche.produit] || prix;
    acheteur.prixMoyenAchat[marche.produit] = (avant * ancien + q * prix) / (avant + q);
    if (acheteur.compte) acheteur.compte.jour.achats = (acheteur.compte.jour.achats || 0) + montant + taxeA;
    // Une douane n'achète que pour exporter.
    if (acheteur.genre === 'douane' && acheteur.aExporter) {
      acheteur.aExporter[marche.produit] = (acheteur.aExporter[marche.produit] || 0) + q;
      acheteur.valeurExport[marche.produit] = (acheteur.valeurExport[marche.produit] || 0) + montant;
    }
  }
  if (vendeur.type === 'pnj' && vendeur.compte) {
    vendeur.compte.jour.ventes = (vendeur.compte.jour.ventes || 0) + montant - taxeV;
    vendeur.compte.jour.qVendue = (vendeur.compte.jour.qVendue || 0) + q;
  }

  // Marchandise.
  if (vendeur.type === 'entreprise') reglerVendeurEntreprise(ctx, vendeur, vente, q, montant, taxeV);
  else ajouterStock(vendeur, marche.ville, marche.produit, -q);
  if (acheteur.type === 'entreprise') reglerAcheteurEntreprise(ctx, acheteur, achat, q, montant, taxeA);
  else ajouterStock(acheteur, marche.ville, marche.produit, q);

  // Mémoire du marché.
  enregistrerEchange(ctx, q, prix, acheteur, vendeur);
  if (acheteur.type === 'pnj') acheteur.achatsPas[marche.produit] = (acheteur.achatsPas[marche.produit] || 0) + q;
  if (vendeur.type === 'pnj') {
    vendeur.ventesPas += q;
    if (vendeur.ventesProduit) vendeur.ventesProduit[marche.produit] = (vendeur.ventesProduit[marche.produit] || 0) + q;
  }
  if (ctx.surEchange) ctx.surEchange({ marche, q, prix, acheteur, vendeur, taxeA, taxeV, t: ctx.t, achat, vente });
}

// Une entreprise vend : la marchandise quitte son lieu, au coût moyen (coût des marchandises vendues).
function reglerVendeurEntreprise(ctx, ent, vente, q, montant, taxeV) {
  const { etat, marche } = ctx;
  const l = lieux.lieu(etat, vente.lieu);
  lieux.ajouterEngage(l, marche.produit, -q);
  const valeur = lieux.retirer(l, marche.produit, q);
  const objets = [l.id, `p:${marche.produit}`];
  const nom = ctx.regles.ressourceParId[marche.produit].nom;
  compta.ecrire(ent, 'ventes', montant, objets, vente.regle ? null : `Vente de ${q} ${ctx.regles.ressourceParId[marche.produit].symbole} de ${nom.toLowerCase()} à ${ctx.regles.villeParId[marche.ville].nom}`, ctx.t);
  compta.ecrire(ent, 'taxes', -taxeV, objets);
  compta.ecrire(ent, 'cmv', -valeur, objets);
}

// Une entreprise achète : la marchandise arrive dans son lieu (ou dans le réservoir d'un véhicule).
function reglerAcheteurEntreprise(ctx, ent, achat, q, montant, taxeA) {
  const { etat, regles, marche } = ctx;
  const l = lieux.lieu(etat, achat.lieu);
  const r = regles.ressourceParId[marche.produit];
  ent.achatsJour[`${marche.ville}|${marche.produit}`] = (ent.achatsJour[`${marche.ville}|${marche.produit}`] || 0) + q;
  if (achat.reservoir) {
    // Carburant acheté à la pompe pour un trajet : il va dans le réservoir du véhicule.
    l.reservoir.q += q;
    l.reservoir.valeur += montant + taxeA;
    compta.ecrire(ent, 'carburant', -montant, [], `Plein de ${q} hL à ${regles.villeParId[marche.ville].nom}`, ctx.t);
  } else {
    liberer(l, achat.unite, q);
    lieux.ajouter(l, marche.produit, q, montant + taxeA);
    compta.ecrire(ent, 'achats', -montant, [], achat.regle ? null : `Achat de ${q} ${r.symbole} de ${r.nom.toLowerCase()} à ${regles.villeParId[marche.ville].nom}`, ctx.t);
  }
  compta.ecrire(ent, 'taxes', -taxeA, []);
}

/*
 * Anti-accaparement : quantité qu'un JOUEUR peut encore acheter aujourd'hui sur ce marché,
 * toutes ses entreprises confondues (sinon il suffirait de fonder trois entreprises pour
 * tripler le plafond).
 * = part × consommation journalière de la ville (habitants + producteurs PNJ), avec un plancher,
 *   moins ce que ses entreprises ont déjà acheté aujourd'hui et ce que leurs ordres d'achat ouverts réservent.
 */
function quotaAchat(etat, regles, ent, ville, produit) {
  const E = regles.parametres.entreprises;
  const quota = Math.max(E.antiAccaparementPlancher, Math.floor(E.antiAccaparementPartDemande * (regles.demandeJour[ville][produit] || 0)));
  const cle = cleMarche(ville, produit);
  let ouvert = 0;
  let deja = 0;
  const soeurs = (etat.idsEntreprises || [ent.id]).map((id) => etat.agents[id]).filter((a) => a && a.compteId === ent.compteId);
  for (const a of soeurs) {
    deja += a.achatsJour[cle] || 0;
    for (const [id, c] of Object.entries(a.ordres)) {
      if (c !== cle) continue;
      const o = etat.marches[cle].achats.find((x) => x.id === Number(id));
      if (o) ouvert += o.qte;
    }
  }
  return { quota, deja, ouvert, reste: Math.max(0, quota - deja - ouvert) };
}

// Vérifie qu'un lieu peut servir pour un ordre d'une entreprise sur ce marché.
// Un chantier (P4) peut recevoir ses matériaux de construction (ordres d'achat), rien d'autre.
function verifierLieu(etat, regles, agent, lieuId, ville, produit, reservoir = false, sens = 'achat') {
  const l = lieux.lieu(etat, lieuId);
  if (!l || l.ent !== agent.id) throw new Error('Lieu inconnu : choisissez un de vos sites ou véhicules.');
  if (lieux.estVehicule(l) && l.statut !== 'parque') throw new Error("Ce véhicule n'est pas garé : il ne peut ni charger ni vendre.");
  if (l.ville !== ville) throw new Error(`Ce lieu n'est pas à ${regles.villeParId[ville].nom}.`);
  const chantierOk = l.statut === 'chantier' && sens === 'achat';
  if (!lieux.estVehicule(l) && l.statut !== 'actif' && !chantierOk) throw new Error("Ce site n'est pas encore en service.");
  if (!reservoir && !lieux.accepte(regles, l, produit)) throw new Error(lieux.raisonRefus(regles, l, produit));
  return l;
}

function enregistrerEchange(ctx, q, prix, acheteur, vendeur) {
  const { marche, t, regles } = ctx;
  marche.dernierPrix = prix;
  marche.dernierEchangeT = t;
  marche.echanges.unshift({ t, q, prix, a: acheteur.id, v: vendeur.id });
  const max = regles.parametres.historique.derniersEchanges;
  if (marche.echanges.length > max) marche.echanges.length = max;
  // Bougie (cours d'ouverture, plus haut, plus bas, clôture, volume) de la période en cours.
  const duree = regles.parametres.historique.bougieMinutes * 60000;
  const debut = Math.floor(t / duree) * duree;
  let b = marche.bougie;
  if (b && b.debut !== debut) {
    if (ctx.bougiesFermees) ctx.bougiesFermees.push({ ville: marche.ville, produit: marche.produit, ...b });
    b = null;
  }
  if (!b) b = marche.bougie = { debut, o: prix, h: prix, b: prix, c: prix, v: 0, val: 0 };
  b.h = Math.max(b.h, prix);
  b.b = Math.min(b.b, prix);
  b.c = prix;
  b.v += q;
  b.val += prix * q;
}

/**
 * Place un ordre pour un agent. Vérifie les réservations, confronte au carnet.
 * Retourne { ordre, echanges } ou lance une Error au message lisible (pour les joueurs).
 */
function placerOrdre(ctx, agent, { ville, produit, sens, prix, qte, lieu = null, regle = null, reservoir = false }) {
  const { etat, regles } = ctx;
  if (!Number.isInteger(qte) || qte <= 0) throw new Error('La quantité doit être un entier positif.');
  if (!Number.isInteger(prix) || prix <= 0) throw new Error('Le prix doit être positif.');
  const marche = etat.marches[cleMarche(ville, produit)];
  if (!marche) throw new Error('Marché inconnu.');
  if (agent.type === 'joueur') throw new Error("Depuis P2, on achète et on vend au nom d'une entreprise, depuis un de ses sites ou véhicules.");
  const ent = agent.type === 'entreprise';
  if (ent && regles.ressourceParId[produit].conditionnement === 'reseau') throw new Error("L'électricité ne s'achète pas au carnet : vos sites sont raccordés au réseau et paient ce qu'ils consomment (et vos centrales y vendent ce qu'elles produisent).");
  let l = null;
  if (ent) {
    if (agent.statut !== 'active' && sens === 'achat') throw new Error("Entreprise en cessation d'activité : achats impossibles.");
    l = verifierLieu(etat, regles, agent, lieu, ville, produit, reservoir, sens);
  }

  let reserve = 0;
  if (sens === 'achat') {
    reserve = reservation(regles, prix, qte);
    if (reserve > argentDisponible(agent)) throw new Error('Argent disponible insuffisant (pensez aux ordres déjà ouverts et à la taxe).');
    if (ent) {
      // P4 : les matériaux livrés à un chantier (mis en œuvre dans le bâtiment, jamais revendus)
      // échappent au plafond anti-accaparement, dans la limite de ce qui manque au chantier.
      const manqueChantier = l.statut === 'chantier' ? resteChantier(etat, regles, agent, l, produit) : null;
      if (manqueChantier !== null && qte > manqueChantier + EPS) throw new Error(`Ce chantier n'a plus besoin que de ${Math.max(0, Math.floor(manqueChantier))} unités de ce matériau (ordres ouverts compris).`);
      const qa = quotaAchat(etat, regles, agent, ville, produit);
      if (manqueChantier === null && qte > qa.reste) throw new Error(`Règle anti-accaparement : vous pouvez encore acheter ${qa.reste} unités sur ce marché aujourd'hui (plafond ${qa.quota} par jour).`);
      if (!reservoir && qte > lieux.quantiteQuiTient(regles, l, produit) + EPS) throw new Error('Pas assez de place dans ce lieu pour cette quantité.');
    }
  } else if (sens === 'vente') {
    const dispo = ent ? lieux.disponible(l, produit) : stockDisponible(agent, ville, produit);
    if (qte > dispo + EPS) throw new Error(ent ? 'Stock disponible insuffisant dans ce lieu.' : 'Stock disponible insuffisant dans cette ville.');
  } else {
    throw new Error('Sens inconnu.');
  }

  etat.seqOrdre += 1;
  const ordre = { id: etat.seqOrdre, agent: agent.id, sens, prix, qte, qteInit: qte, t: ctx.t };
  if (ent) {
    ordre.lieu = l.id;
    if (regle) ordre.regle = regle;
    if (reservoir) ordre.reservoir = true;
  }
  if (sens === 'achat') {
    ordre.reserve = reserve;
    agent.argentEngage += reserve;
    if (ent && !reservoir) {
      const r = regles.ressourceParId[produit];
      ordre.unite = { t: r.poidsT, m3: r.volumeM3 };
      lieux.reserverPlace(regles, l, produit, qte);
    }
  } else if (ent) {
    lieux.ajouterEngage(l, produit, qte);
  } else {
    ajouterEngage(agent, ville, produit, qte);
  }

  const echanges = carnet.ajouterOrdre(marche, ordre, (a, v, q, p) => regler({ ...ctx, marche }, a, v, q, p));
  // Ordres soldés (le nôtre et ceux d'en face) : on nettoie les index.
  for (const e of echanges) {
    for (const o of [e.achat, e.vente]) {
      if (o.qte === 0) delete etat.agents[o.agent].ordres[o.id];
    }
  }
  if (ordre.qte > 0) agent.ordres[ordre.id] = marche.ville + '|' + marche.produit;
  return { ordre, echanges, marche };
}

// Annule un ordre et libère ce qu'il bloquait. Retourne l'ordre ou null.
// Libère la place réservée par un ordre d'achat (q unités de poids/volume `unite`).
function liberer(l, unite, q) {
  l.reserve.t = Math.max(0, l.reserve.t - unite.t * q);
  l.reserve.m3 = Math.max(0, l.reserve.m3 - unite.m3 * q);
  if (l.reserve.t < EPS_RESTE) l.reserve.t = 0;
  if (l.reserve.m3 < EPS_RESTE) l.reserve.m3 = 0;
}

function annulerOrdre(etat, agent, id) {
  const cle = agent.ordres[id];
  if (!cle) return null;
  const marche = etat.marches[cle];
  const ordre = carnet.retirerOrdre(marche, id);
  delete agent.ordres[id];
  if (!ordre) return null;
  if (ordre.sens === 'achat') agent.argentEngage -= ordre.reserve;
  if (agent.type === 'entreprise') {
    const l = lieux.lieu(etat, ordre.lieu);
    if (l && ordre.sens === 'vente') lieux.ajouterEngage(l, marche.produit, -ordre.qte);
    if (l && ordre.sens === 'achat' && ordre.unite) liberer(l, ordre.unite, ordre.qte);
  } else if (ordre.sens === 'vente') {
    ajouterEngage(agent, marche.ville, marche.produit, -ordre.qte);
  }
  return ordre;
}

function annulerTousLesOrdres(etat, agent) {
  for (const id of Object.keys(agent.ordres)) annulerOrdre(etat, agent, Number(id));
}

// Liste des ordres ouverts d'un agent (pour l'affichage).
function ordresOuverts(etat, agent) {
  const res = [];
  for (const [id, cle] of Object.entries(agent.ordres)) {
    const m = etat.marches[cle];
    const o = [...m.achats, ...m.ventes].find((x) => x.id === Number(id));
    if (o) res.push({ ...o, ville: m.ville, produit: m.produit });
  }
  return res.sort((a, b) => b.id - a.id);
}

// Ordres ouverts d'un agent passés depuis un lieu donné (un véhicule ne part pas avec des ordres ouverts).
function ordresDuLieu(etat, agent, lieuId) {
  return ordresOuverts(etat, agent).filter((o) => o.lieu === lieuId);
}

// Ce qui manque encore à un chantier pour un matériau, déduction faite des ordres d'achat ouverts.
function resteChantier(etat, regles, agent, l, produit) {
  const requis = regles.siteParId[l.type].construction.materiaux[produit] || 0;
  let ouvert = 0;
  for (const o of ordresDuLieu(etat, agent, l.id)) if (o.produit === produit && o.sens === 'achat') ouvert += o.qte;
  return Math.max(0, requis - lieux.stock(l, produit) - ouvert);
}

module.exports = {
  cleMarche, stock, ajouterStock, engage, ajouterEngage, argentDisponible, stockDisponible, enregistrerEchange,
  reservation, taxe, placerOrdre, annulerOrdre, annulerTousLesOrdres, ordresOuverts, ordresDuLieu, resteChantier, quotaAchat,
};
