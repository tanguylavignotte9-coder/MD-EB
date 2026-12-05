'use strict';
/*
 * Négociants PNJ (P4) : ils font voyager la marchandise d'une ville à l'autre.
 *
 * Dans chaque ville qui consomme plus d'un produit qu'elle n'en produit (voir derivation.js),
 * un négociant :
 *  1. achète le produit sur le marché d'une ville productrice (ou d'un port) : chaque heure, il
 *     choisit la source la moins chère, transport compris, et commande de quoi garder environ
 *     distribution.stockCibleHeures de ses ventes (en comptant ce qui est déjà en route) ;
 *  2. expédie ce qu'il a acheté, par lots d'un camion : chaque lot est publié sur la bourse de fret
 *     (les transporteurs joueurs ont quelques heures pour le prendre), sinon le transporteur PNJ de
 *     la ville de départ l'emmène en convoi (convois.js). Il paie le transport à la livraison ;
 *  3. revend sur le marché de sa ville, au coût rendu (achat + transport) + sa marge, corrigé
 *     selon son stock comme un producteur.
 *
 * Il agit une fois par heure (ses ordres restent dans le carnet pendant l'heure) : c'est assez
 * pour un négociant, et cela garde le calcul léger.
 */
const ordres = require('./ordres');
const matiere = require('./matiere');
const fret = require('./fret');
const { agentPnjVide, appliquerPertesPnj, gererTresorerie, compter } = require('./producteurs');
const { vehiculePnj, unitesParVehicule } = require('../derivation');
const { H, EPS } = require('../constantes');
const { borner } = require('../utilitaires');


function creerDistributeur(regles, def) {
  const prix = regles.prixDepart[def.ville][def.produit];
  const D = regles.parametres.distribution;
  const a = agentPnjVide(def);
  Object.assign(a, {
    produit: def.produit,
    horaire: true,
    prixVente: prix,
    coutRendu: prix / (1 + D.marge),
    venteMoyenne: def.demandeJour / 24, // par heure
    enRoute: 0,
    attente: {},
    sourceChoisie: null,
  });
  // Au départ (comme une douane) : le stock visé, plus de quoi tenir jusqu'à l'arrivée des premières
  // commandes. Un négociant en régime a toujours ce délai d'acheminement « en route » ; sans lui, tous
  // les négociants commanderaient ce délai d'un coup au premier pas, et l'onde remonterait les filières.
  a.stocks[def.ville][def.produit] = def.cibleStock + stockAcheminement(regles, a.venteMoyenne);
  return a;
}

/** Ventes pendant le délai d'acheminement (regroupement en lot, bourse de fret, route) : ce qu'un négociant compte « en route ». */
function delaiAcheminementH(regles) {
  const D = regles.parametres.distribution;
  return D.attenteMaxH + regles.parametres.fretPnj.delaiPublicationH + D.acheminementMargeH;
}
function stockAcheminement(regles, venteParHeure) {
  return venteParHeure * delaiAcheminementH(regles);
}

// Meilleure offre de vente d'un marché (prix), hors ordres de l'agent lui-même et des autres
// négociants (un négociant achète aux producteurs et aux ports, pas à ses confrères).
function meilleurPrixVente(marche, agentId) {
  for (const o of marche.ventes) if (o.agent !== agentId && !o.agent.startsWith('dist:')) return o.prix;
  return null;
}

// Lots ouverts (pas encore pris) d'un négociant.
function lotsOuverts(etat, agent) {
  let n = 0;
  for (const o of etat.fret.offres) if (o.expediteur === agent.id && o.statut === 'ouverte') n += 1;
  return n;
}

/** Une heure de la vie d'un négociant (ses ordres de l'heure précédente ont été retirés). */
function agirDistributeur(ctx, agent, def) {
  const { etat, regles, t } = ctx;
  const D = regles.parametres.distribution;
  const P = regles.parametres.producteurs;
  const taux = regles.parametres.argent.taxeTransaction;
  const p = def.produit;
  const ville = def.ville;

  // 1. Ventes de l'heure écoulée (moyenne glissante sur ~3 jours : un négociant voit au-delà
  //    du rythme de la semaine), péremption.
  const alpha = 1 - Math.exp(-1 / regles.parametres.distribution.lissageVentesHeures);
  agent.venteMoyenne += alpha * (agent.ventesPas - agent.venteMoyenne);
  agent.ventesPas = 0;
  agent.achatsPas = {};
  for (const v of Object.keys(agent.stocks)) appliquerPertesPnj(etat, regles, agent, v, 1 / 24);

  // 2. Expéditions : ce qui a été acheté dans une ville source part par lots d'un camion.
  const type = vehiculePnj(regles, p);
  const parCamion = Math.max(1, Math.floor(unitesParVehicule(regles, type, p)));
  // Lots ouverts au plus : le paramètre, ou davantage pour un gros négociant (de quoi couvrir
  // 1,5 fois ses ventes pendant que les lots attendent un transporteur).
  const FP = regles.parametres.fretPnj;
  const lotsMax = Math.max(FP.lotsOuvertsMaxParNegociant, Math.ceil(FP.lotsCouvertureVentes * Math.max(def.demandeJour, agent.venteMoyenne * 24) / parCamion * (FP.delaiPublicationH + FP.lotsMargeAttenteH) / 24));
  for (const s of Object.keys(agent.stocks)) {
    if (s === ville) continue;
    let dispo = Math.floor(ordres.stockDisponible(agent, s, p) + EPS);
    if (dispo <= 0) { delete agent.attente[s]; continue; }
    if (agent.attente[s] === undefined) agent.attente[s] = t;
    const assez = dispo >= parCamion * D.lotMinPartVehicule || t - agent.attente[s] >= D.attenteMaxH * H;
    if (!assez) continue;
    const attenteFinie = t - agent.attente[s] >= D.attenteMaxH * H;
    while (dispo > 0 && lotsOuverts(etat, agent) < lotsMax) {
      // Un reste de moins d'un demi-camion attend le prochain achat (sauf si l'attente est finie) :
      // un tout petit lot coûte très cher au kilo.
      if (dispo < parCamion * D.lotMinPartVehicule && !attenteFinie) break;
      const lot = Math.min(dispo, parCamion);
      if (!fret.publierLotPnj(ctx, agent, s, ville, p, lot)) break;
      dispo -= lot;
    }
    if (dispo <= 0) delete agent.attente[s];
    else agent.attente[s] = t;
  }

  // 3. Prix de vente : coût rendu + marge, corrigé selon le stock (lissé sur ~24 h).
  const stock = ordres.stock(agent, ville, p);
  const cible = Math.max(D.stockCibleMin, def.cibleStock * D.partCibleStockMin, agent.venteMoyenne * D.stockCibleHeures);
  const ratioInstant = borner(stock / Math.max(cible, EPS), 0, 2);
  const lissage = 1 - Math.exp(-1 / P.lissagePrixHeures);
  agent.ratioStock = agent.ratioStock === undefined ? ratioInstant : agent.ratioStock + lissage * (ratioInstant - agent.ratioStock);
  // (moitié moins sensible qu'un producteur : ses arrivages se font par camions entiers)
  agent.facteurStock = 1 + 0.5 * P.sensibilitePrixStock * (1 - agent.ratioStock);
  const cout = agent.coutRendu;
  agent.prixVente = Math.max(1, Math.round(borner(cout * (1 + D.marge) * agent.facteurStock, cout * P.plancherPrix, cout * P.plafondPrix)));

  // 4. Mise en vente de tout le stock disponible dans sa ville (deux tranches, comme les producteurs).
  const aVendre = Math.floor(ordres.stockDisponible(agent, ville, p));
  if (aVendre > 0) {
    const deuxieme = Math.floor(aVendre * P.partDeuxiemeTranche);
    ordres.placerOrdre(ctx, agent, { ville, produit: p, sens: 'vente', prix: agent.prixVente, qte: aVendre - deuxieme });
    if (deuxieme > 0) {
      const prix2 = Math.max(agent.prixVente + 1, Math.round(agent.prixVente * (1 + P.ecartDeuxiemeTranche)));
      ordres.placerOrdre(ctx, agent, { ville, produit: p, sens: 'vente', prix: prix2, qte: deuxieme });
    }
  }

  // 5. Réapprovisionnement à la source la moins chère, transport compris. On vise le stock cible
  //    PLUS ce qui se vendra pendant l'acheminement (regroupement en lot, publication sur la
  //    bourse de fret, une journée de route au plus).
  let position = stock + agent.enRoute;
  for (const s of Object.keys(agent.stocks)) if (s !== ville) position += ordres.stock(agent, s, p);
  const acheminementH = delaiAcheminementH(regles);
  const besoin = Math.ceil(cible + agent.venteMoyenne * acheminementH - position);
  agent.sourceChoisie = null;
  if (besoin > 0) {
    let meilleure = null;
    for (const src of def.sources) {
      const marche = etat.marches[ordres.cleMarche(src.ville, p)];
      const prixSource = meilleurPrixVente(marche, agent.id);
      if (prixSource === null) continue;
      const fretU = src.fretUnitaire * (ctx.effets ? ctx.effets.transport(src.ville) : 1);
      const total = prixSource + fretU;
      if (!meilleure || total < meilleure.total) meilleure = { ville: src.ville, prix: prixSource, fretU, total };
    }
    if (meilleure) {
      agent.sourceChoisie = meilleure;
      const prixOrdre = Math.max(1, Math.ceil(meilleure.prix * regles.parametres.distribution.surenchereAchat));
      const q = Math.min(besoin, Math.floor(ordres.argentDisponible(agent) / (prixOrdre * (1 + taux) + 1)));
      if (q > 0) ordres.placerOrdre(ctx, agent, { ville: meilleure.ville, produit: p, sens: 'achat', prix: prixOrdre, qte: q });
    }
  }

  // 6. Trésorerie (dividendes, recapitalisation) avec les habitants de sa ville.
  gererTresorerie(ctx, agent, def.tresorerieCible, 1);
}

/** Un lot arrive (livré par un joueur ou par un convoi PNJ) : la marchandise entre dans le stock du négociant. */
function recevoirLot(ctx, agent, offre, fretPaye) {
  const ville = offre.destination;
  const q = offre.quantite;
  // Coût moyen pondéré, lissé : l'ancien coût pèse au moins une journée de ventes (un petit lot
  // arrivé sur un stock vide ne fait pas bondir le prix).
  const avant = Math.max(0, ordres.stock(agent, ville, offre.produit), agent.venteMoyenne * ctx.regles.parametres.distribution.poidsCoutAncienHeures);
  const prixAchat = offre.prixAchat || agent.prixMoyenAchat[offre.produit] || agent.coutRendu;
  const coutLot = prixAchat + fretPaye / q;
  agent.coutRendu = (avant * agent.coutRendu + q * coutLot) / (avant + q);
  ordres.ajouterStock(agent, ville, offre.produit, q);
  agent.enRoute = Math.max(0, agent.enRoute - q);
  compter(agent, 'fret', fretPaye);
}

/** La marchandise d'un lot quitte le stock du négociant dans la ville de départ (chargée dans un camion). */
function chargerLot(agent, offre) {
  ordres.ajouterEngage(agent, offre.origine, offre.produit, -offre.quantite);
  ordres.ajouterStock(agent, offre.origine, offre.produit, -offre.quantite);
  agent.enRoute += offre.quantite;
  offre.prixAchat = agent.prixMoyenAchat[offre.produit] || agent.coutRendu;
}

module.exports = { creerDistributeur, agirDistributeur, recevoirLot, chargerLot, matiere };
