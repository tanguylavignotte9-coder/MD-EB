'use strict';
/*
 * Ports et postes frontière (P4) : le SEUL passage entre la France du jeu et l'étranger.
 *
 * Chaque port (Le Havre, Nantes, Bordeaux, Marseille, Dunkerque, Brest) et chaque poste frontière
 * (Lille, Strasbourg, Metz, Nice) a un négociant PNJ, « la douane », qui agit une fois par heure :
 *
 *  IMPORTER — il commande à l'étranger au prix mondial × cours mondial × (1 + frais d'importation)
 *    (+ l'accise pour le carburant) : cet argent sort de l'économie (puits « importations »).
 *    La marchandise arrive après exterieur.delaiPortH heures (un bateau) ou delaiFrontiereH (un
 *    camion étranger), puis elle est vendue sur le marché de la ville, au prix de revient + marge.
 *      - produits importés en masse (pétrole, charbon, uranium, une partie du minerai) : il garde
 *        un stock de quelques jours de ses ventes ;
 *      - les autres : un petit stock de sécurité, vendu plus cher (margeSecurite). Il plafonne les
 *        prix intérieurs sans concurrencer les producteurs français en temps normal.
 *  EXPORTER — il achète sur le marché de la ville au prix mondial × (1 − frais d'exportation), dans
 *    une limite par jour ; la marchandise quitte le pays et l'argent de l'étranger entre dans
 *    l'économie (source « exportations »). C'est un prix plancher pour les producteurs français.
 *
 * Une grève des dockers (effet « douane ») bloque les arrivées et les départs dans la ville.
 */
const argent = require('./argent');
const ordres = require('./ordres');
const matiere = require('./matiere');
const { agentPnjVide, appliquerPertesPnj, gererTresorerie, compter } = require('./producteurs');

const H = 3600000;
const borner = (x, min, max) => Math.min(max, Math.max(min, x));

// Coût d'une unité importée aujourd'hui (centimes) : prix mondial × cours × (1 + frais) + accise.
function coutImport(ctx, produit) {
  const { etat, regles } = ctx;
  const ext = regles.ressourceParId[produit].exterieur;
  const X = regles.parametres.exterieur;
  const cours = ext.indiceCours ? (etat.cours[ext.indiceCours] || 1) * (ctx.effets ? ctx.effets.cours(ext.indiceCours) : 1) : 1;
  const hors = ext.prixMondial * cours * (1 + X.fraisImport);
  return { hors, accise: ext.accise || 0, total: hors + (ext.accise || 0), cours };
}

// Prix auquel l'étranger achète une unité (ce que la douane offre sur le marché).
function prixExport(ctx, produit) {
  const { etat, regles } = ctx;
  const ext = regles.ressourceParId[produit].exterieur;
  const cours = ext.indiceCours ? (etat.cours[ext.indiceCours] || 1) * (ctx.effets ? ctx.effets.cours(ext.indiceCours) : 1) : 1;
  return Math.max(1, Math.floor(ext.prixMondial * cours * (1 - regles.parametres.exterieur.fraisExport)));
}

function cibleImport(regles, def, agent, p) {
  const X = regles.parametres.exterieur;
  const i = def.imports[p];
  if (i.masse) return Math.max(i.masse / 24 * X.stockCibleHeures * 0.2, (agent.venteMoyenne[p] || 0) * X.stockCibleHeures);
  return (regles.demandeJour[def.ville][p] || 0) / 24 * X.stockSecuriteHeures;
}

function creerDouane(regles, def) {
  const X = regles.parametres.exterieur;
  const a = agentPnjVide(def);
  Object.assign(a, { horaire: true, commandes: [], prixVente: {}, coutRendu: {}, venteMoyenne: {}, ventesProduit: {}, aExporter: {}, prixExport: {}, valeurExport: {} });
  for (const [p, i] of Object.entries(def.imports)) {
    const ext = regles.ressourceParId[p].exterieur;
    a.coutRendu[p] = ext.prixMondial * (1 + X.fraisImport) + (ext.accise || 0);
    a.venteMoyenne[p] = i.masse ? i.masse / 24 : 0;
    // Au départ : le stock visé, plus de quoi tenir jusqu'à l'arrivée des premières commandes.
    a.stocks[def.ville][p] = cibleImport(regles, def, a, p) + (i.masse ? i.masse / 24 * def.delaiH : 0);
  }
  return a;
}

/** Une heure de la vie d'une douane (ses ordres de l'heure précédente ont été retirés). */
function agirDouane(ctx, agent, def) {
  const { etat, regles, t } = ctx;
  const X = regles.parametres.exterieur;
  const P = regles.parametres.producteurs;
  const ville = def.ville;
  const ouvert = ctx.effets ? ctx.effets.douane(ville) > 0 : true;
  const taux = regles.parametres.argent.taxeTransaction;
  agent.bloque = !ouvert;

  // 1. Ventes de l'heure, péremption.
  const alpha = 1 - Math.exp(-1 / 24);
  for (const p of Object.keys(def.imports)) {
    agent.venteMoyenne[p] = (agent.venteMoyenne[p] || 0) + alpha * ((agent.ventesProduit[p] || 0) - (agent.venteMoyenne[p] || 0));
    agent.ventesProduit[p] = 0;
  }
  agent.ventesPas = 0;
  agent.achatsPas = {};
  appliquerPertesPnj(etat, regles, agent, ville, 1 / 24);

  // 2. Exportations : ce qui a été acheté pendant l'heure quitte le pays.
  if (ouvert) {
    for (const [p, q] of Object.entries(agent.aExporter)) {
      if (!(q > 0)) continue;
      const montant = Math.round(agent.valeurExport[p] || 0);
      ordres.ajouterStock(agent, ville, p, -q);
      matiere.exporter(etat, p, q);
      if (montant > 0) argent.creer(etat, 'exportations', agent, montant);
      compter(agent, 'exportations', montant);
      agent.aExporter[p] = 0;
      agent.valeurExport[p] = 0;
    }
  }

  // 3. Arrivées des bateaux et camions étrangers.
  if (ouvert && agent.commandes.length) {
    const restantes = [];
    for (const c of agent.commandes) {
      if (c.arriveeT > t) { restantes.push(c); continue; }
      const avant = Math.max(0, ordres.stock(agent, ville, c.produit));
      agent.coutRendu[c.produit] = (avant * (agent.coutRendu[c.produit] || c.coutUnitaire) + c.q * c.coutUnitaire) / (avant + c.q);
      ordres.ajouterStock(agent, ville, c.produit, c.q);
      matiere.importer(etat, c.produit, c.q);
    }
    agent.commandes = restantes;
  }

  // 4. Importations : commandes, prix, mise en vente.
  for (const [p, i] of Object.entries(def.imports)) {
    const c = coutImport(ctx, p);
    const stock = Math.max(0, ordres.stock(agent, ville, p));
    const cible = cibleImport(regles, def, agent, p);
    let enCommande = 0;
    for (const cmd of agent.commandes) if (cmd.produit === p) enCommande += cmd.q;
    // On commande de quoi garder `cible` en stock, plus ce qui se vendra pendant le voyage.
    const enRouteVoulu = i.masse ? (agent.venteMoyenne[p] || 0) * def.delaiH : 0;
    if (ouvert && stock + enCommande < cible + enRouteVoulu) {
      const q = Math.min(Math.ceil(cible + enRouteVoulu - stock - enCommande), Math.floor(Math.max(0, ordres.argentDisponible(agent)) / c.total));
      if (q > 0) {
        const hors = Math.round(c.hors * q);
        const accise = Math.round(c.accise * q);
        argent.detruire(etat, 'importations', agent, hors);
        if (accise > 0) argent.detruire(etat, 'accise', agent, accise);
        compter(agent, 'importations', hors + accise);
        agent.commandes.push({ produit: p, q, coutUnitaire: (hors + accise) / q, commandeT: t, arriveeT: t + Math.round(def.delaiH * H) });
      }
    }
    // Prix : importateur de masse = coût rendu + marge, corrigé selon le stock ; sécurité = plafond fixe.
    let prix;
    if (i.masse) {
      // Correction selon le stock, lissée comme celle des producteurs.
      const ratioInstant = borner(stock / Math.max(cible, 1e-9), 0, 2);
      agent.ratioStock = agent.ratioStock || {};
      const lissage = 1 - Math.exp(-1 / P.lissagePrixHeures);
      agent.ratioStock[p] = agent.ratioStock[p] === undefined ? ratioInstant : agent.ratioStock[p] + lissage * (ratioInstant - agent.ratioStock[p]);
      const f = 1 + P.sensibilitePrixStock * (1 - agent.ratioStock[p]);
      prix = (agent.coutRendu[p] || c.total) * (1 + X.margeImport) * f;
    } else {
      prix = Math.max(agent.coutRendu[p] || c.total, c.total) * (1 + X.margeSecurite);
    }
    agent.prixVente[p] = Math.max(1, Math.round(prix));
    const aVendre = Math.floor(ordres.stockDisponible(agent, ville, p));
    if (aVendre > 0) ordres.placerOrdre(ctx, agent, { ville, produit: p, sens: 'vente', prix: agent.prixVente[p], qte: aVendre });
  }

  // 5. Exportations : offre d'achat au prix mondial, dans la limite du jour.
  if (ouvert) {
    for (const [p, e] of Object.entries(def.exports)) {
      const prix = prixExport(ctx, p);
      agent.prixExport[p] = prix;
      const q = Math.min(Math.floor(e.maxJour / 24), Math.floor(Math.max(0, ordres.argentDisponible(agent)) / (prix * (1 + taux) + 1)));
      if (q > 0) ordres.placerOrdre(ctx, agent, { ville, produit: p, sens: 'achat', prix, qte: q });
    }
  }

  // 6. Trésorerie.
  gererTresorerie(ctx, agent, def.tresorerieCible, 1);
}

/** Appelé au règlement d'un échange où la douane achète : la marchandise est mise de côté pour l'export. */
function noterAchatExport(agent, produit, q, montant) {
  agent.aExporter[produit] = (agent.aExporter[produit] || 0) + q;
  agent.valeurExport[produit] = (agent.valeurExport[produit] || 0) + montant;
}

module.exports = { creerDouane, agirDouane, noterAchatExport, coutImport, prixExport };
