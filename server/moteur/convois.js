'use strict';
/*
 * Transporteurs PNJ et convois (P4).
 *
 * Chaque ville a un transporteur PNJ. Une fois par heure, il regarde les lots des négociants au
 * départ de sa ville que les joueurs n'ont pas pris à temps (fretPnj.delaiPublicationH) et les
 * emmène, regroupés par destination, en CONVOI : autant de véhicules loués que nécessaire, du type
 * qui convient au produit (semi-remorque, citerne, citerne alimentaire, benne).
 *
 * Un convoi coûte EXACTEMENT ce que coûteraient ses camions à un joueur, aller et retour à vide :
 *   - carburant PHYSIQUE : 2 × km × consommation aux 100 km × nombre de camions, pris dans le stock
 *     de carburant du transporteur (qu'il achète sur le marché de sa ville) et brûlé ;
 *   - chauffeurs : salaire journalier × durée aller-retour, versé aux habitants de la ville de départ ;
 *   - location et entretien des camions (puits « locations de véhicules » et « entretien »).
 * La durée du trajet est celle d'un camion de joueur (pauses et repos compris). Un convoi ne part
 * que si le transporteur a son carburant. À l'arrivée, le négociant paie la rémunération du lot.
 */
const argent = require('./argent');
const ordres = require('./ordres');
const matiere = require('./matiere');
const fret = require('./fret');
const { dureeTrajet } = require('./transport');
const { agentPnjVide, appliquerPertesPnj, gererTresorerie, compter } = require('./producteurs');
const { vehiculePnj } = require('../derivation');

const H = 3600000;

function creerTransporteur(regles, def) {
  const a = agentPnjVide(def);
  a.horaire = true;
  // Consommation moyenne de carburant (hL par heure), pour dimensionner son stock.
  a.consoMoyenne = 2;
  a.stocks[def.ville].carburant = a.consoMoyenne * regles.parametres.transporteursPnj.carburantStockHeures;
  a.consoHeure = 0;
  return a;
}

/** Coût d'un convoi (aller-retour), avec sa décomposition. */
function coutConvoi(regles, typeId, n, km) {
  const type = regles.vehiculeParId[typeId];
  const d = dureeTrajet(regles, typeId, km);
  const jours = 2 * d.heures / 24;
  return {
    duree: d,
    carburantHL: n * 2 * km * type.consoHL100 / 100,
    chauffeurs: n * type.chauffeurJour * jours,
    location: n * type.locationJour * jours,
    entretien: n * 2 * km * type.entretienKm,
  };
}

// Paiement d'un montant réel (fractions accumulées dans agent.restes, comme les entreprises).
function payerReel(etat, agent, montant, cle, versOuPuits, interne) {
  agent.restes = agent.restes || {};
  const total = (agent.restes[cle] || 0) + montant;
  const m = Math.floor(total);
  agent.restes[cle] = total - m;
  if (m <= 0) return 0;
  if (typeof versOuPuits === 'string') argent.detruire(etat, versOuPuits, agent, m, true);
  else argent.transferer(etat, agent, versOuPuits, m, interne, true);
  return m;
}

/** Une heure de la vie d'un transporteur PNJ (ses ordres de l'heure précédente ont été retirés). */
function agirTransporteur(ctx, agent, def) {
  const { etat, regles, t } = ctx;
  const TP = regles.parametres.transporteursPnj;
  const ville = def.ville;
  const alpha = 1 - Math.exp(-1 / 24);
  agent.consoMoyenne += alpha * (agent.consoHeure - agent.consoMoyenne);
  agent.consoHeure = 0;
  agent.achatsPas = {};
  appliquerPertesPnj(etat, regles, agent, ville, 1 / 24);

  // 1. Lots en attente au départ de la ville, que les joueurs n'ont pas pris à temps.
  const groupes = {};
  for (const o of etat.fret.offres) {
    if (o.statut !== 'ouverte' || !o.pnj || o.origine !== ville || t < o.limitePnjT) continue;
    const type = vehiculePnj(regles, o.produit);
    const cle = `${o.destination}|${type.id}`;
    (groupes[cle] = groupes[cle] || { destination: o.destination, type, offres: [], t: 0, m3: 0 }).offres.push(o);
    groupes[cle].t += o.t;
    groupes[cle].m3 += o.m3;
  }
  let carburantVoulu = 0;
  for (const g of Object.values(groupes)) {
    const n = Math.max(1, Math.ceil(Math.max(g.t / g.type.chargeT, g.m3 / g.type.volumeM3) - 1e-9));
    const km = regles.distances[ville][g.destination];
    const c = coutConvoi(regles, g.type.id, n, km);
    if (ordres.stockDisponible(agent, ville, 'carburant') < c.carburantHL) {
      carburantVoulu += c.carburantHL;
      continue; // pas assez de carburant : le convoi attendra (et les joueurs peuvent encore prendre les lots)
    }
    partirConvoi(ctx, agent, def, g, n, km, c);
  }

  // 2. Carburant : on vise un stock de quelques heures de consommation, plus ce qui manque aux convois en attente.
  const cible = agent.consoMoyenne * TP.carburantStockHeures + carburantVoulu;
  const stock = ordres.stock(agent, ville, 'carburant');
  const besoin = Math.ceil(cible - stock);
  if (besoin > 0) {
    const marche = etat.marches[ordres.cleMarche(ville, 'carburant')];
    const meilleure = marche.ventes.find((o) => o.agent !== agent.id);
    if (meilleure) {
      const prix = Math.ceil(meilleure.prix * 1.02);
      const taux = regles.parametres.argent.taxeTransaction;
      const q = Math.min(besoin, Math.floor(ordres.argentDisponible(agent) / (prix * (1 + taux) + 1)));
      if (q > 0) ordres.placerOrdre(ctx, agent, { ville, produit: 'carburant', sens: 'achat', prix, qte: q });
    }
  }

  // 3. Trésorerie.
  gererTresorerie(ctx, agent, def.tresorerieCible, 1);
}

function partirConvoi(ctx, agent, def, g, n, km, c) {
  const { etat, regles, t } = ctx;
  const ville = def.ville;
  // Carburant brûlé (aller et retour à vide).
  ordres.ajouterStock(agent, ville, 'carburant', -c.carburantHL);
  matiere.consommer(etat, 'carburant', c.carburantHL);
  agent.consoHeure += c.carburantHL;
  // Chauffeurs, location, entretien.
  const pop = etat.agents[`pop:${ville}`];
  compter(agent, 'salaires', payerReel(etat, agent, c.chauffeurs, 'chauffeurs', pop, 'salaires'));
  compter(agent, 'locations', payerReel(etat, agent, c.location, 'location', 'locations_vehicules'));
  compter(agent, 'entretien', payerReel(etat, agent, c.entretien, 'entretien', 'entretien'));
  etat.seq.convoi = (etat.seq.convoi || 0) + 1;
  const convoi = {
    id: `c${etat.seq.convoi}`, transporteur: agent.id, origine: ville, destination: g.destination, type: g.type.id, vehicules: n, km,
    departT: t, arriveeT: t + Math.round(c.duree.heures * H), offres: [], t: Math.round(g.t * 1000) / 1000, m3: Math.round(g.m3 * 10) / 10,
    carburantHL: Math.round(c.carburantHL * 100) / 100,
  };
  for (const o of g.offres) {
    const dist = etat.agents[o.expediteur];
    require('./distribution').chargerLot(dist, o);
    o.statut = 'en_route';
    o.transporteur = agent.id;
    o.vehicule = convoi.id;
    o.priseT = t;
    convoi.offres.push(o.id);
  }
  etat.convois.push(convoi);
  return convoi;
}

/** À chaque pas : les convois arrivés livrent leurs lots ; le négociant paie le transporteur. */
function pasConvois(ctx) {
  const { etat, t } = ctx;
  if (!etat.convois.length) return;
  const restants = [];
  for (const c of etat.convois) {
    if (c.arriveeT > t) { restants.push(c); continue; }
    const transporteur = etat.agents[c.transporteur];
    for (const id of c.offres) {
      const o = etat.fret.offres.find((x) => x.id === id);
      if (!o) continue;
      fret.livrerLotPnj(ctx, o, o.remuneration, (dist, montant) => {
        argent.transferer(etat, dist, transporteur, montant, 'fret_pnj', true);
        compter(transporteur, 'fret', montant);
      });
      o.statut = 'livree';
      o.finT = t;
      o.aLHeure = t <= o.echeanceT;
      o.paye = o.remuneration;
    }
    etat.statsConvois = etat.statsConvois || { jour: { convois: 0, vehicules: 0, lots: 0 }, hier: null };
    etat.statsConvois.jour.convois += 1;
    etat.statsConvois.jour.vehicules += c.vehicules;
    etat.statsConvois.jour.lots += c.offres.length;
  }
  etat.convois = restants;
}

module.exports = { creerTransporteur, agirTransporteur, pasConvois, coutConvoi };
