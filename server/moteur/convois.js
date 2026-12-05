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
 *
 * P5 — de vraies entreprises de transport. Un transporteur PNJ POSSÈDE une flotte, rangée par GROUPES
 * de véhicules identiques (même type, âge voisin) : kilométrage et usure d'un groupe sont ceux d'un
 * véhicule de joueur (un groupe de n véhicules coûte, s'use et consomme exactement n fois un véhicule).
 *   - Un convoi prend d'abord les véhicules possédés les moins usés (qui peuvent faire l'aller-retour
 *     avant la révision obligatoire) ; il LOUE seulement le reste, aux conditions des joueurs.
 *   - L'usure monte avec les km ; la consommation de carburant aussi (comme pour un joueur). Un groupe
 *     usé à reviseSeuil part en RÉVISION (prix et durée du véhicule).
 *   - Une fois par jour : il ACHÈTE des véhicules neufs si son parc possédé est sous son besoin de
 *     pointe (de la semaine) × (1 + réserve du tempérament) ; il RENOUVELLE ceux qui ont atteint la
 *     part de vie du tempérament : le vieux véhicule est mis en vente sur le marché de l'occasion
 *     (les joueurs peuvent l'acheter), puis part à la casse (payé par les habitants) s'il ne trouve
 *     pas preneur.
 */
const argent = require('./argent');
const ordres = require('./ordres');
const matiere = require('./matiere');
const fret = require('./fret');
const { dureeTrajet } = require('./transport');
const { agentPnjVide, appliquerPertesPnj, gererTresorerie, compter } = require('./producteurs');
const { vehiculePnj } = require('../derivation');
const aleatoire = require('../aleatoire');
const lieux = require('./lieux');

const H = 3600000;
const J = 86400000;

// ---------------------------------------------------------------- Flotte : groupes de véhicules identiques

const vieKm = (regles, typeId) => regles.vehiculeParId[typeId].kmRevision * regles.parametres.flotte.vieKmRevisions;

function creerTransporteur(regles, def) {
  const a = agentPnjVide(def);
  a.horaire = true;
  // Consommation moyenne de carburant (hL par heure), pour dimensionner son stock.
  a.consoMoyenne = 2;
  a.stocks[def.ville].carburant = a.consoMoyenne * regles.parametres.transporteursPnj.carburantStockHeures;
  a.consoHeure = 0;
  // P5 : la flotte. groupes[type] = [{ n, km, usure }] ; revisions = [{ type, n, km, finT }] ;
  // vehicules = véhicules mis en vente d'occasion (objets de etat.vehicules) ; pic[type] = besoin de pointe.
  a.flotte = {};
  a.revisions = [];
  a.vehicules = [];
  a.regles = [];
  a.pic = {};
  a.achetes = 0;
  a.renouveles = 0;
  a.revisionsFaites = 0;
  return a;
}

// Taille d'une « tranche d'âge » : deux groupes du même type dont les âges diffèrent de moins d'une tranche fusionnent.
const tranche = (regles, typeId) => vieKm(regles, typeId) / 8;

/** Ajoute n véhicules (km moyen, usure moyenne) au parc : fusion avec le groupe de même type et d'âge voisin. */
function ajouterAuParc(regles, agent, typeId, n, km, usure) {
  if (n <= 0) return;
  const liste = (agent.flotte[typeId] = agent.flotte[typeId] || []);
  const g = liste.find((x) => Math.floor(x.km / tranche(regles, typeId)) === Math.floor(km / tranche(regles, typeId)));
  if (g) {
    const total = g.n + n;
    g.km = (g.km * g.n + km * n) / total;
    g.usure = (g.usure * g.n + usure * n) / total;
    g.n = total;
  } else {
    liste.push({ n, km, usure });
  }
}

const nbPossedes = (agent, typeId) => (agent.flotte[typeId] || []).reduce((s, g) => s + g.n, 0)
  + agent.revisions.filter((r) => r.type === typeId).reduce((s, r) => s + r.n, 0);

/** Flotte de départ : des véhicules d'âges variés (jusqu'à flotte.ageDepartMax de leur vie). */
function initFlottes(regles, etat) {
  const F = regles.parametres.flotte;
  for (const def of regles.transporteurs) {
    const a = etat.agents[def.id];
    for (const [typeId, n] of Object.entries(def.flotteDepart || {})) {
      let reste = n;
      const parts = n >= 3 ? 3 : 1;
      for (let i = 0; i < parts; i++) {
        const m = i === parts - 1 ? reste : Math.floor(n / parts);
        reste -= m;
        const age = F.ageDepartMax * (0.15 + 0.85 * aleatoire.suivant(etat, 'rngSoc'));
        const km = Math.round(vieKm(regles, typeId) * age);
        ajouterAuParc(regles, a, typeId, m, km, (km % regles.vehiculeParId[typeId].kmRevision) / regles.vehiculeParId[typeId].kmRevision);
      }
    }
  }
}

/** Migration P4 → P5 : les transporteurs reçoivent une flotte de départ ; les convois en route restent « loués ». */
function migrerFlottes(regles, etat) {
  for (const def of regles.transporteurs) {
    const a = etat.agents[def.id];
    if (!a) continue;
    const neuf = creerTransporteur(regles, def);
    for (const [k, v] of Object.entries(neuf)) if (a[k] === undefined) a[k] = v;
  }
  initFlottes(regles, etat);
}

/** Coût d'un convoi (aller-retour), avec sa décomposition. `loues` = nombre de véhicules loués ; `usureMoy` = usure moyenne des autres. */
function coutConvoi(regles, typeId, n, km, loues = n, usureMoy = 0) {
  const type = regles.vehiculeParId[typeId];
  const d = dureeTrajet(regles, typeId, km);
  const jours = 2 * d.heures / 24;
  const pen = 1 + regles.parametres.transport.penaliteUsureConso * Math.min(1, usureMoy);
  return {
    duree: d,
    carburantHL: n * 2 * km * type.consoHL100 / 100 * pen,
    chauffeurs: n * type.chauffeurJour * jours,
    location: loues * type.locationJour * jours,
    entretien: n * 2 * km * type.entretienKm,
  };
}

/*
 * Choisit les véhicules d'un convoi : d'abord les véhicules possédés les moins usés qui peuvent faire
 * l'aller-retour avant leur révision ; le reste sera loué. Ne retire rien : retourne un plan.
 */
function planVehicules(regles, agent, typeId, n, km) {
  const type = regles.vehiculeParId[typeId];
  const usureAR = 2 * km / type.kmRevision;
  const parts = [];
  let reste = n;
  for (const g of [...(agent.flotte[typeId] || [])].sort((a, b) => a.usure - b.usure)) {
    if (reste <= 0) break;
    if (g.usure + usureAR > 1 + 1e-9) continue;
    const m = Math.min(reste, g.n);
    parts.push({ g, n: m });
    reste -= m;
  }
  return { parts, loues: reste };
}

function prendreVehicules(agent, typeId, plan) {
  const sorties = [];
  for (const { g, n } of plan.parts) {
    sorties.push({ n, km: g.km, usure: g.usure });
    g.n -= n;
  }
  agent.flotte[typeId] = (agent.flotte[typeId] || []).filter((g) => g.n > 0);
  return sorties;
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

const temperamentFlotte = (regles, agent) => {
  const t = regles.temperamentParId && regles.temperamentParId[agent.temp];
  return t && t.flotte ? t.flotte : { renouvellement: 0.75, reserve: 0.1 };
};

// ---------------------------------------------------------------- Entretien de la flotte (chaque heure)

function pasFlotte(ctx, agent, def) {
  const { etat, regles, t } = ctx;
  const F = regles.parametres.flotte;
  const ville = def.ville;
  // Véhicules sortis de révision.
  const restantes = [];
  for (const r of agent.revisions) {
    if (r.finT <= t) ajouterAuParc(regles, agent, r.type, r.n, r.km, 0);
    else restantes.push(r);
  }
  agent.revisions = restantes;
  // Besoin de pointe : plus grand nombre de véhicules sortis en même temps (mémoire d'environ une semaine).
  const enRoute = {};
  for (const c of etat.convois) if (c.transporteur === agent.id) enRoute[c.type] = (enRoute[c.type] || 0) + c.vehicules;
  for (const typeId of new Set([...Object.keys(agent.flotte), ...Object.keys(enRoute), ...Object.keys(agent.pic)])) {
    agent.pic[typeId] = Math.max(enRoute[typeId] || 0, (agent.pic[typeId] || 0) * (1 - 1 / 168));
    if (agent.pic[typeId] < 0.05 && !agent.flotte[typeId]) delete agent.pic[typeId];
  }
  // Révisions : un groupe usé jusqu'au seuil part en révision.
  const pop = etat.agents[`pop:${ville}`];
  for (const [typeId, liste] of Object.entries(agent.flotte)) {
    const type = regles.vehiculeParId[typeId];
    for (const g of [...liste]) {
      if (g.usure < F.reviseSeuil) continue;
      const cout = g.n * type.coutRevision;
      if (ordres.argentDisponible(agent) < cout) continue; // pas de quoi payer la révision : le groupe reste garé, usé
      payerReel(etat, agent, cout, 'revision', 'entretien');
      compter(agent, 'entretien', cout);
      agent.revisions.push({ type: typeId, n: g.n, km: g.km, finT: t + type.heuresRevision * H });
      agent.revisionsFaites += g.n;
      liste.splice(liste.indexOf(g), 1);
    }
    if (!liste.length) delete agent.flotte[typeId];
  }
  // Véhicules d'occasion invendus : à la casse (la ferraille est payée par les habitants).
  const offres = etat.cessions.offres;
  agent.vehicules = agent.vehicules.filter((vid) => {
    const veh = etat.vehicules[vid];
    if (!veh) return false;
    if (offres.some((o) => o.genre === 'vehicule' && o.bien === vid)) return true;
    const prix = Math.round(regles.vehiculeParId[veh.type].prixAchat * F.ferraillePart);
    if (prix > 0) argent.transferer(etat, pop, agent, Math.min(prix, Math.max(0, pop.argent - pop.argentEngage)), 'ferraille');
    delete etat.vehicules[vid];
    return false;
  });
  void ctx;
}

/* Une fois par jour : renouvellement des vieux véhicules, achat de véhicules neufs. */
function revueFlotte(ctx, agent, def) {
  const { etat, regles, t } = ctx;
  const F = regles.parametres.flotte;
  const tf = temperamentFlotte(regles, agent);
  // 1. Renouvellement : les groupes trop vieux sont mis en vente puis remplacés par des neufs (achat ci-dessous).
  for (const [typeId, liste] of Object.entries(agent.flotte)) {
    const type = regles.vehiculeParId[typeId];
    const vie = vieKm(regles, typeId);
    for (const g of [...liste]) {
      if (g.km < tf.renouvellement * vie) continue;
      let n = g.n;
      // Les premiers sont proposés d'occasion (dans la limite des offres du transporteur), le reste va à la casse.
      while (n > 0 && agent.vehicules.length < F.offresMaxParTransporteur) {
        proposerOccasion(ctx, agent, def, typeId, g);
        n -= 1;
      }
      if (n > 0) {
        const pop = etat.agents[`pop:${def.ville}`];
        const prix = Math.min(Math.round(type.prixAchat * F.ferraillePart * n), Math.max(0, pop.argent - pop.argentEngage));
        if (prix > 0) argent.transferer(etat, pop, agent, prix, 'ferraille');
      }
      liste.splice(liste.indexOf(g), 1);
      agent.renouveles += g.n;
    }
    if (!liste.length) delete agent.flotte[typeId];
  }
  // 2. Achat : le parc possédé doit couvrir le besoin de pointe × (1 + réserve).
  for (const [typeId, pic] of Object.entries(agent.pic)) {
    const type = regles.vehiculeParId[typeId];
    const cible = Math.ceil(pic * (1 + tf.reserve) - 1e-9);
    let manque = Math.min(F.achatMaxParJour, cible - nbPossedes(agent, typeId));
    while (manque > 0) {
      const marge = Math.round(def.tresorerieCible * 0.3);
      if (ordres.argentDisponible(agent) < type.prixAchat + marge) break;
      argent.detruire(etat, 'equipements', agent, type.prixAchat);
      compter(agent, 'equipements', type.prixAchat);
      ajouterAuParc(regles, agent, typeId, 1, 0, 0);
      agent.achetes += 1;
      manque -= 1;
    }
  }
  void t;
}

// Un vieux véhicule est mis en vente sur le marché de l'occasion (comme n'importe quel véhicule de joueur).
function proposerOccasion(ctx, agent, def, typeId, g) {
  const { etat, regles, t } = ctx;
  const F = regles.parametres.flotte;
  const type = regles.vehiculeParId[typeId];
  const vie = vieKm(regles, typeId);
  etat.seq.vehicule += 1;
  const id = `v${etat.seq.vehicule}`;
  const residuel = Math.max(0.05, 1 - g.km / vie);
  const prix = Math.max(100, Math.round(type.prixAchat * residuel * (1 - F.decoteOccasion)));
  const veh = {
    id, ent: agent.id, type: typeId, nom: `${type.nom} d'occasion n°${etat.seq.vehicule}`, mode: 'achat', ville: def.ville, villeAttache: def.ville,
    statut: 'parque', trajet: null, km: Math.round(g.km), usure: g.usure, finRevision: null, revisionAuto: true,
    reservoir: { q: 0, valeur: 0 }, ...lieux.nouveauStock(), fret: [], navette: null,
    valeurAchat: prix, valeurAmortissable: prix, amortissementAns: type.amortissementAns || 5, amorti: 0,
    restes: {}, stats: { trajets: 0 }, creeLe: t, pnj: true,
  };
  etat.vehicules[id] = veh;
  agent.vehicules.push(id);
  etat.cessions.seq += 1;
  etat.cessions.offres.push({
    id: `c${etat.cessions.seq}`, vendeur: agent.id, compteVendeur: null, genre: 'vehicule', bien: id, prix,
    acheteur: null, publieT: t, expireT: t + F.dureeOffreOccasionJours * J,
  });
}

// ---------------------------------------------------------------- Convois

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
  pasFlotte(ctx, agent, def);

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
    const plan = planVehicules(regles, agent, g.type.id, n, km);
    const usureMoy = plan.parts.length ? plan.parts.reduce((s, x) => s + x.g.usure * x.n, 0) / Math.max(1, n - plan.loues) : 0;
    const c = coutConvoi(regles, g.type.id, n, km, plan.loues, usureMoy);
    if (ordres.stockDisponible(agent, ville, 'carburant') < c.carburantHL) {
      carburantVoulu += c.carburantHL;
      continue; // pas assez de carburant : le convoi attendra (et les joueurs peuvent encore prendre les lots)
    }
    partirConvoi(ctx, agent, def, g, n, km, c, plan, usureMoy);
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

  // 3. Revue quotidienne de la flotte, puis trésorerie.
  if (ctx.heure === regles.parametres.flotte.revueHeure) revueFlotte(ctx, agent, def);
  gererTresorerie(ctx, agent, def.tresorerieCible, 1);
}

function partirConvoi(ctx, agent, def, g, n, km, c, plan, usureMoy) {
  const { etat, regles, t } = ctx;
  const ville = def.ville;
  // Véhicules possédés qui partent (ils reviendront plus usés), les autres sont loués.
  const sorties = prendreVehicules(agent, g.type.id, plan);
  // Carburant brûlé (aller et retour à vide).
  ordres.ajouterStock(agent, ville, 'carburant', -c.carburantHL);
  matiere.consommer(etat, 'carburant', c.carburantHL);
  agent.consoHeure += c.carburantHL;
  // Chauffeurs, location (véhicules loués seulement), entretien.
  const pop = etat.agents[`pop:${ville}`];
  compter(agent, 'salaires', payerReel(etat, agent, c.chauffeurs, 'chauffeurs', pop, 'salaires'));
  compter(agent, 'locations', payerReel(etat, agent, c.location, 'location', 'locations_vehicules'));
  compter(agent, 'entretien', payerReel(etat, agent, c.entretien, 'entretien', 'entretien'));
  etat.seq.convoi = (etat.seq.convoi || 0) + 1;
  const convoi = {
    id: `c${etat.seq.convoi}`, transporteur: agent.id, origine: ville, destination: g.destination, type: g.type.id, vehicules: n, loues: plan.loues, km,
    departT: t, arriveeT: t + Math.round(c.duree.heures * H), offres: [], t: Math.round(g.t * 1000) / 1000, m3: Math.round(g.m3 * 10) / 10,
    carburantHL: Math.round(c.carburantHL * 100) / 100, usureMoy: Math.round(usureMoy * 1000) / 1000,
    parts: sorties.map((x) => [x.n, Math.round(x.km), Math.round(x.usure * 1000) / 1000]),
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
  void regles;
  return convoi;
}

/** À chaque pas : les convois arrivés livrent leurs lots ; le négociant paie le transporteur. */
function pasConvois(ctx) {
  const { etat, regles, t } = ctx;
  if (!etat.convois.length) return;
  const restants = [];
  for (const c of etat.convois) {
    if (c.arriveeT > t) { restants.push(c); continue; }
    const transporteur = etat.agents[c.transporteur];
    // Les véhicules possédés rentrent au parc, 2 × km plus vieux et plus usés.
    if (c.parts) {
      const type = regles.vehiculeParId[c.type];
      for (const [n, km, usure] of c.parts) ajouterAuParc(regles, transporteur, c.type, n, km + 2 * c.km, Math.min(1, usure + 2 * c.km / type.kmRevision));
    }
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

/** Résumé de la flotte d'un transporteur (écrans, profil public). */
function resumeFlotte(regles, agent) {
  const types = {};
  for (const [typeId, liste] of Object.entries(agent.flotte || {})) {
    const type = regles.vehiculeParId[typeId];
    const n = liste.reduce((s, g) => s + g.n, 0);
    types[typeId] = {
      nom: type.nom, n, groupes: liste.length,
      kmMoyen: n ? Math.round(liste.reduce((s, g) => s + g.km * g.n, 0) / n) : 0,
      usureMoyenne: n ? liste.reduce((s, g) => s + g.usure * g.n, 0) / n : 0,
      vieKm: vieKm(regles, typeId),
    };
  }
  return { types, enRevision: (agent.revisions || []).reduce((s, r) => s + r.n, 0), enVente: (agent.vehicules || []).length, achetes: agent.achetes || 0, renouveles: agent.renouveles || 0 };
}

module.exports = { creerTransporteur, agirTransporteur, pasConvois, coutConvoi, initFlottes, migrerFlottes, resumeFlotte, vieKm };
