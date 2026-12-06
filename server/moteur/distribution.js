'use strict';
/*
 * Comptoirs de négoce (P4, entreprises de négoce depuis le patch « immersion et négoce ») : ils font
 * voyager la marchandise d'une ville à l'autre.
 *
 * Un comptoir appartient à une ENTREPRISE DE NÉGOCE (societes.js, negoce.js) et vend un produit dans
 * sa ville, qui en consomme plus qu'elle n'en produit. Une fois par heure, il :
 *  1. achète le produit sur le marché d'une ville productrice (ou d'un port) : il choisit la source la
 *     moins chère, transport compris, et commande de quoi garder environ distribution.stockCibleHeures
 *     de ses ventes (× sa réputation), en comptant ce qui est déjà en route, sans jamais dépasser la
 *     place de son dépôt ;
 *  2. expédie ce qu'il a acheté, par lots d'un camion : chaque lot est publié sur la bourse de fret
 *     (les transporteurs joueurs ont quelques heures pour le prendre), sinon le transporteur de la
 *     ville de départ l'emmène en convoi (convois.js). Il paie le transport à la livraison ;
 *  3. revend sur le marché de sa ville, au coût complet (achat + transport + charges de son dépôt)
 *     + sa marge (× sa réputation), corrigé selon son stock comme un producteur ;
 *  4. fait vivre son DÉPÔT comme un site de joueur : usure (selon son remplissage), entretien
 *     (matériaux achetés dans sa ville), loyer, frais fixes, électricité du stockage.
 *
 * Entre son achat et le départ du lot (au plus distribution.attenteMaxH heures), la marchandise attend
 * son enlèvement sur le quai du vendeur, dans la ville source.
 *
 * Statuts : 'actif', 'chantier' (dépôt en construction : il n'achète ni ne vend), 'liquidation' (il
 * vend ce qui reste, n'achète plus), 'abandonne' (dépôt en vente d'occasion).
 */
const ordres = require('./ordres');
const matiere = require('./matiere');
const fret = require('./fret');
const reseau = require('./reseau');
const sites = require('./pnj-sites');
const U = require('./usure');
const { agentPnjVide, appliquerPertesPnj, gererTresorerie, compter, TEMPERAMENT_NEUTRE } = require('./producteurs');
const { vehiculePnj, unitesParVehicule, delaiAcheminementH } = require('../derivation');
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
    coutRendu: Math.max(1, prix / (1 + D.marge) - def.chargesParUnite),
    venteMoyenne: def.demandeJour / 24, // par heure
    enRoute: 0,
    attente: {},
    sourceChoisie: null,
    // Patch « immersion et négoce » : un vrai dépôt (usure, agrandissements, entreprise propriétaire, réputation).
    statut: 'actif', usure: 0, echelle: 1, societe: null, temp: null,
  });
  // Au départ (comme une douane) : le stock visé, plus de quoi tenir jusqu'à l'arrivée des premières
  // commandes. Un comptoir en régime a toujours ce délai d'acheminement « en route » ; sans lui, tous
  // les comptoirs commanderaient ce délai d'un coup au premier pas, et l'onde remonterait les filières.
  a.stocks[def.ville][def.produit] = def.cibleStock + stockAcheminement(regles, a.venteMoyenne);
  return a;
}

function stockAcheminement(regles, venteParHeure) {
  return venteParHeure * delaiAcheminementH(regles);
}

const reputationDe = (regles, agent) => (regles.temperamentParId && regles.temperamentParId[agent.temp]) || TEMPERAMENT_NEUTRE;

/** Place du dépôt (en unités du produit) : volume × échelle × rendement de l'usure. */
function capaciteUnites(regles, agent, def) {
  return def.capaciteM3 * sites.echelle(agent) * U.rendement(regles, agent.usure || 0) / regles.ressourceParId[def.produit].volumeM3;
}

/** Coût complet d'une unité : coût rendu (achat + transport) + charges du dépôt par unité. */
function coutComplet(agent, def) {
  return agent.coutRendu + def.chargesParUnite;
}

// Meilleure offre de vente d'un marché (prix), hors ordres de l'agent lui-même et des autres
// comptoirs (un comptoir achète aux producteurs et aux ports, pas à ses confrères).
function meilleurPrixVente(marche, agentId) {
  for (const o of marche.ventes) if (o.agent !== agentId && !o.agent.startsWith('dist:')) return o.prix;
  return null;
}

// Lots ouverts (pas encore pris) d'un comptoir.
function lotsOuverts(etat, agent) {
  let n = 0;
  for (const o of etat.fret.offres) if (o.expediteur === agent.id && o.statut === 'ouverte') n += 1;
  return n;
}

/*
 * La vie du dépôt pendant une heure : usure selon son remplissage, entretien, frais fixes, loyer,
 * électricité du stockage (au m³ occupé, comme l'entrepôt d'un joueur).
 */
function vieDuDepot(ctx, agent, def) {
  const { regles } = ctx;
  const c1 = { ...ctx, dtH: 1 };
  const type = regles.siteParId[def.siteType];
  const p = regles.ressourceParId[def.produit];
  const occupe = Math.max(0, ordres.stock(agent, agent.ville, def.produit)) * p.volumeM3;
  const volume = def.capaciteM3 * sites.echelle(agent);
  if (agent.statut === 'actif') {
    agent.remplissage = volume > 0 ? occupe / volume : 0;
    agent.usure = Math.min(1, (agent.usure || 0) + U.usureDuPas(regles, type, agent.remplissage, 1 / 24).total);
    sites.entretenir(c1, agent, def);
  }
  sites.fraisFixes(c1, agent, def);
  sites.payerLoyer(c1, agent, def);
  if (type.electriciteKWhM3Jour && occupe > 0) {
    const mwh = occupe * type.electriciteKWhM3Jour / 24 / 1000;
    compter(agent, 'electricite', reseau.payerPnj(ctx, agent, agent.ville, reseau.fournir(ctx, agent.ville, mwh)));
  }
}

/** Une heure de la vie d'un comptoir (ses ordres de l'heure précédente ont été retirés). */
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

  const statut = agent.statut || 'actif';
  if (statut === 'abandonne') return;
  if (statut === 'chantier') { sites.pasChantier({ ...ctx, dtH: 1 }, agent, def); return; }
  if (agent.projet) sites.pasChantier({ ...ctx, dtH: 1 }, agent, def);
  vieDuDepot(ctx, agent, def);
  if (statut === 'liquidation') { pasLiquidation(ctx, agent, def); return; }
  const tp = reputationDe(regles, agent);

  // 2. Expéditions : ce qui a été acheté dans une ville source part par lots d'un camion.
  const type = vehiculePnj(regles, p);
  const parCamion = Math.max(1, Math.floor(unitesParVehicule(regles, type, p)));
  // Lots ouverts au plus : le paramètre, ou davantage pour un gros comptoir (de quoi couvrir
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

  // 3. Prix de vente : coût complet + marge (× la réputation), corrigé selon le stock (lissé sur ~24 h).
  //    Le stock qui compte est la POSITION du comptoir (dépôt + en route + acheté pas encore parti),
  //    rapportée à ce qu'il vise (stock + ventes pendant l'acheminement) : c'est aussi ce qui décide ses
  //    commandes. (Avant le patch « immersion et négoce », seul le dépôt comptait : au départ du monde, le
  //    stock d'acheminement le faisait paraître plein et il vendait sous son coût pendant des jours.)
  const stock = ordres.stock(agent, ville, p);
  const cible = Math.max(D.stockCibleMin, def.cibleStock * D.partCibleStockMin, agent.venteMoyenne * D.stockCibleHeures * tp.stock);
  agent.cibleStock = cible;
  const acheminementH = delaiAcheminementH(regles);
  let position = stock + agent.enRoute;
  for (const s of Object.keys(agent.stocks)) if (s !== ville) position += ordres.stock(agent, s, p);
  const vise = cible + agent.venteMoyenne * acheminementH;
  const ratioInstant = borner(position / Math.max(vise, EPS), 0, 2);
  const lissage = 1 - Math.exp(-1 / P.lissagePrixHeures);
  agent.ratioStock = agent.ratioStock === undefined ? ratioInstant : agent.ratioStock + lissage * (ratioInstant - agent.ratioStock);
  // (moitié moins sensible qu'un producteur : ses arrivages se font par camions entiers)
  agent.facteurStock = 1 + 0.5 * P.sensibilitePrixStock * (1 - agent.ratioStock);
  const cout = coutComplet(agent, def);
  agent.margeVisee = D.marge * tp.marge;
  // Un comptoir ne vend pas sous son coût complet (sauf en liquidation) : trop plein, il commande moins.
  agent.prixVente = Math.max(1, Math.round(borner(cout * (1 + agent.margeVisee) * agent.facteurStock, cout, cout * P.plafondPrix)));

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
  //    bourse de fret, une journée de route au plus), sans dépasser la place du dépôt.
  const voulu = Math.ceil(vise - position);
  const place = Math.floor(capaciteUnites(regles, agent, def) - position);
  const besoin = Math.min(voulu, place);
  agent.limitePlace = voulu > 0 && place < voulu;
  if (agent.limitePlace) agent.heuresPlein = (agent.heuresPlein || 0) + 1;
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
  gererTresorerie(ctx, agent, def.tresorerieCible * sites.echelle(agent), 1);
}

/*
 * Une heure de LIQUIDATION d'un comptoir qui ferme : il n'achète plus ; ses lots pas encore pris sont
 * retirés de la bourse de fret (la marchandise reste sur le quai du vendeur), et tout ce qu'il possède
 * est soldé sur le marché de la ville où il se trouve, un peu sous son prix habituel (jamais sous la
 * moitié de son coût).
 */
function pasLiquidation(ctx, agent, def) {
  const { etat, regles } = ctx;
  for (const o of etat.fret.offres) if (o.expediteur === agent.id && o.statut === 'ouverte') fret.retirerLotPnj(ctx, o);
  const N = regles.parametres.pnj;
  for (const [ville, stocks] of Object.entries(agent.stocks)) {
    for (const p of Object.keys(stocks)) {
      const dispo = Math.floor(ordres.stockDisponible(agent, ville, p));
      if (dispo <= 0) continue;
      const base = p === def.produit ? agent.prixVente * N.soldePrixVente : (agent.prixMoyenAchat[p] || sites.prixReference(etat, regles, ville, p)) * N.soldePrixAchat;
      const prix = Math.max(1, Math.floor(Math.max(base, p === def.produit ? coutComplet(agent, def) * 0.5 : 0)));
      ordres.placerOrdre(ctx, agent, { ville, produit: p, sens: 'vente', prix, qte: dispo });
    }
  }
}

/** Reste-t-il quelque chose à liquider (stock dans une ville, ou un lot sur la route) ? */
function resteAffaires(etat, agent) {
  if (Object.values(agent.stocks).some((st) => Object.values(st).some((q) => q >= 1))) return true;
  return etat.fret.offres.some((o) => o.expediteur === agent.id && (o.statut === 'ouverte' || o.statut === 'en_route'));
}

/** Un lot arrive (livré par un joueur ou par un convoi) : la marchandise entre dans le dépôt du comptoir. */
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

/** La marchandise d'un lot quitte le stock du comptoir dans la ville de départ (chargée dans un camion). */
function chargerLot(agent, offre) {
  ordres.ajouterEngage(agent, offre.origine, offre.produit, -offre.quantite);
  ordres.ajouterStock(agent, offre.origine, offre.produit, -offre.quantite);
  agent.enRoute += offre.quantite;
  offre.prixAchat = agent.prixMoyenAchat[offre.produit] || agent.coutRendu;
}

module.exports = { creerDistributeur, agirDistributeur, recevoirLot, chargerLot, coutComplet, capaciteUnites, resteAffaires, reputationDe, matiere };
