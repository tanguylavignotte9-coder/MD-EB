'use strict';
/*
 * Moteur de simulation à pas fixe.
 *
 * - Le temps est découpé en pas de `temps.pasMinutes` minutes, alignés sur l'horloge
 *   (avec un pas de 5 min : 12h00, 12h05, 12h10...).
 * - Un pas ne dépend que de l'état précédent et de l'heure du pas : la simulation est
 *   déterministe (l'aléatoire vient d'un générateur dont l'état est sauvegardé).
 * - Le moteur ne lit JAMAIS l'heure système : c'est l'appelant qui lui dit « avance jusqu'à t ».
 *   En production, t = l'heure réelle. En test, on lui donne t = dans 30 jours, et il calcule
 *   les 8 640 pas d'un coup, en quelques secondes.
 * - Rattrapage : si le serveur a été éteint, au démarrage on avance simplement jusqu'à
 *   maintenant, par lots (une sauvegarde après chaque lot). Les camions en route arrivent,
 *   les sites produisent et les règles automatiques s'appliquent pendant le rattrapage
 *   exactement comme en temps réel.
 *
 * Depuis P2 (version 2 de l'état) : entreprises des joueurs, emplacements, sites, véhicules,
 * bourse de fret. Le coût d'un pas reste proportionnel à l'activité : on ne parcourt que les
 * entreprises, leurs sites, leurs véhicules et leurs règles.
 */
const argent = require('./argent');
const carnet = require('./carnet');
const ordres = require('./ordres');
const { creerProducteur, agirProducteur, agirCentrale, nouveauJourPnj } = require('./producteurs');
const distribution = require('./distribution');
const douanes = require('./douanes');
const convois = require('./convois');
const reseau = require('./reseau');
const matiere = require('./matiere');
const { creerPopulation, agirPopulation, reverserAccise, nouveauJour, epargneReference } = require('./population');
const { heureLocale } = require('../temps-paris');
const aleatoire = require('../aleatoire');
const E = require('./entreprises');
const compta = require('./compta');
const lieux = require('./lieux');
const immobilier = require('./immobilier');
const production = require('./production');
const transport = require('./transport');
const fret = require('./fret');
const automatisation = require('./automatisation');
const { ACTIONS } = require('./actions');
const effets = require('./effets');
const evenements = require('./evenements');
const actus = require('./actus');
const concurrents = require('./concurrents');
const liquidation = require('./liquidation');
const cessions = require('./cessions');
const societes = require('./societes');
const { ecrireChemin } = require('../regles');
const { chargesFixesJour, definirComptoir } = require('../derivation');
const negoce = require('./negoce');
const { EPS_FIN } = require('../constantes');

const VERSION_ETAT = 7;

// Structures ajoutées en P2 (création d'un monde, ou migration d'un monde de P1).
function ajouterStructuresP2(regles, etat) {
  etat.seq = { entreprise: 0, site: 0, vehicule: 0, emplacement: 0, regle: 0, fret: 0 };
  etat.idsEntreprises = [];
  etat.emplacements = {};
  etat.sites = {};
  etat.vehicules = {};
  etat.fret = { offres: [] };
  // Flux aléatoire séparé pour la bourse de fret : le monde sans joueur reste celui de P1.
  etat.rngFret = (regles.parametres.monde.graine ^ 0x5bd1e995) >>> 0;
  immobilier.creerEmplacements(regles, etat);
}

/*
 * Migration d'une partie de P1 (version 1) vers P2 (version 2).
 * Le monde (marchés, prix, habitants, PNJ, grand livre) est conservé. Les joueurs perdent leur
 * stock « en compte » (qui n'existe plus) et leurs ordres ouverts sont annulés (l'argent réservé
 * est rendu) ; leur fortune est complétée jusqu'au nouveau capital de départ, pour que tout le
 * monde ait les mêmes conditions de départ.
 */
function migrerV1(regles, etat) {
  ajouterStructuresP2(regles, etat);
  const capital = etat.conditionsDepart && Number.isInteger(etat.conditionsDepart.capital) ? etat.conditionsDepart.capital : regles.parametres.argent.capitalDepartJoueur;
  for (const a of Object.values(etat.agents)) {
    if (a.type !== 'joueur') continue;
    ordres.annulerTousLesOrdres(etat, a);
    a.stocks = {};
    a.engages = {};
    const recu = a.capitalRecu ?? 1000000;
    if (capital > recu) argent.creer(etat, 'capital_joueurs', a, capital - recu);
    a.capitalRecu = Math.max(capital, recu);
  }
  etat.version = 2;
}

// Structures ajoutées en P3 : monde vivant, fin de vie des entreprises, réglages de l'administrateur.
function ajouterStructuresP3(regles, etat) {
  evenements.creerStructures(regles, etat);
  etat.actus = [];
  etat.seqActu = 0;
  etat.prixReleve = {};
  etat.cessions = { offres: [], seq: 0 };
  etat.entreprisesFermees = [];
  etat.concurrents = { seq: 0, derniereCreationT: null };
  etat.reglages = {};
}

/*
 * Migration d'une partie de P2 (version 2) vers P3 (version 3) : rien n'est perdu, on ajoute
 * seulement les nouvelles structures. Le monde existant n'a pas de « période calme » : les
 * événements peuvent commencer dès le redémarrage (il a déjà vécu).
 */
function migrerV2(regles, etat) {
  ajouterStructuresP3(regles, etat);
  for (const id of etat.idsEntreprises) {
    const ent = etat.agents[id];
    if (ent.compta.cessions === undefined) ent.compta.cessions = 0;
    ent.historique = ent.historique || [];
  }
  etat.version = 3;
}

// ---------------------------------------------------------------- P4 : un monde entièrement physique

// Tous les PNJ « physiques » du monde, dans l'ordre où ils agissent.
function tousLesPnj(regles) {
  return [...regles.etablissements, ...regles.douanes, ...regles.distributeurs, ...regles.transporteurs];
}

// Ceux qui n'existent pas encore dans l'état.
function pnjACreer(regles, etat) {
  return tousLesPnj(regles).filter((def) => !etat.agents[def.id]);
}

function creerAgentPnj(regles, def) {
  if (def.genre === 'distributeur') return distribution.creerDistributeur(regles, def);
  if (def.genre === 'douane') return douanes.creerDouane(regles, def);
  if (def.genre === 'transporteur') return convois.creerTransporteur(regles, def);
  return creerProducteur(regles, def);
}

function ajouterStructuresP4(regles, etat) {
  etat.convois = [];
  etat.seq.convoi = 0;
  etat.statsConvois = { jour: { convois: 0, vehicules: 0, lots: 0 }, hier: null };
  for (const nom of Object.keys(regles.parametres.conjoncture)) if (!nom.startsWith('_') && etat.cours[nom] === undefined) etat.cours[nom] = 1;
}

/*
 * Migration d'une partie de P3 (version 3) vers P4 (version 4). Voir docs/DECISIONS.md (D-P4-migration).
 *
 * Gardé tel quel : comptes, joueurs, entreprises (y compris concurrents PNJ), sites, véhicules,
 * stocks des joueurs, emplacements, ordres des joueurs, grand livre, événements, actus.
 * Reconstruit : les PNJ du monde (établissements, négociants, douanes, transporteurs, réseau).
 *   1. Les anciens PNJ dont l'identifiant existe encore (même ville, même recette) sont gardés,
 *      avec leur argent et leur stock ; on leur ajoute les champs nouveaux.
 *   2. Les autres sont dissous : leur stock est confié au PNJ qui vend ce produit dans la même
 *      ville (négociant, établissement, douane) — sinon il est perdu (compté en pertes au bilan
 *      matière) ; leur argent va dans une « cagnotte ».
 *   3. Les nouveaux PNJ reçoivent leur trésorerie de départ prise dans la cagnotte, puis, s'il en
 *      manque, dans l'épargne des habitants (au plus la moitié). AUCUN argent n'est créé ni détruit :
 *      si l'argent disponible ne suffit pas, toutes les trésoreries de départ sont réduites d'autant.
 *   4. Les nouvelles villes reçoivent leurs habitants, leurs marchés et leurs emplacements ; l'épargne
 *      de départ de ces habitants est financée comme la trésorerie des nouveaux PNJ (point 3).
 *   5. Les anciennes missions de fret « des habitants » encore ouvertes sont retirées (elles ne
 *      transportaient rien) ; celles en route sont livrées normalement.
 *   6. Le bilan matière démarre après la migration (stock initial = ce qui existe alors).
 */
function migrerV3(regles, etat) {
  const rapport = { gardes: 0, dissous: 0, crees: 0, stocksConfies: 0, stocksPerdus: {}, nouvellesVilles: [], argentRedistribue: 0, facteurTresorerie: 1 };
  // 4. Nouvelles villes : marchés, habitants.
  for (const v of regles.villes) {
    for (const p of regles.ressources) {
      const cle = ordres.cleMarche(v.id, p.id);
      if (!etat.marches[cle]) etat.marches[cle] = carnet.creerMarche(v.id, p.id);
    }
    if (!etat.agents[`pop:${v.id}`]) {
      const pop = creerPopulation(regles, v);
      etat.agents[pop.id] = pop;
      rapport.nouvellesVilles.push(v.id);
    }
  }
  for (const v of regles.villes) {
    const pop = etat.agents[`pop:${v.id}`];
    for (const id of regles.produitsConsommes) {
      for (const champ of ['resteBesoin', 'besoinPas', 'consoJour', 'besoinJour']) if (pop[champ][id] === undefined) pop[champ][id] = 0;
      if (pop.satisfaction[id] === undefined) pop.satisfaction[id] = 1;
    }
  }
  // 1-2. Anciens PNJ.
  const pot = { id: 'migration', argent: 0 };
  const orphelins = [];
  for (const a of Object.values(etat.agents)) {
    if (a.type !== 'pnj') continue;
    ordres.annulerTousLesOrdres(etat, a);
    const def = regles.pnjParId[a.id];
    if (def && def.genre !== 'distributeur' && def.genre !== 'douane' && def.genre !== 'transporteur') {
      // Établissement gardé : nouveaux champs.
      const neuf = creerAgentPnj(regles, def);
      for (const [k, val] of Object.entries(neuf)) if (a[k] === undefined) a[k] = val;
      a.genre = def.genre;
      a.stocks[def.ville] = a.stocks[def.ville] || {};
      for (const vv of Object.keys(a.stocks)) {
        if (vv === def.ville) continue;
        for (const [p, q] of Object.entries(a.stocks[vv])) if (q > 0) orphelins.push({ ville: vv, produit: p, q });
        delete a.stocks[vv];
      }
      rapport.gardes += 1;
      continue;
    }
    for (const [vv, parProduit] of Object.entries(a.stocks || {})) {
      for (const [p, q] of Object.entries(parProduit)) if (q > 0) orphelins.push({ ville: vv, produit: p, q });
    }
    if (a.argent > 0) argent.transferer(etat, a, pot, a.argent, null, true);
    else if (a.argent < 0) argent.transferer(etat, pot, a, -a.argent, null, true);
    delete etat.agents[a.id];
    rapport.dissous += 1;
  }
  // 3. Nouveaux PNJ (le réseau électrique, s'il n'existe pas déjà).
  if (!etat.agents.reseau) reseau.creer(regles, etat, false);
  // Les habitants des nouvelles villes reçoivent leur épargne de départ de la même façon.
  const nouveaux = [
    ...rapport.nouvellesVilles.map((id) => ({ id: `pop:${id}`, tresorerieCible: epargneReference(regles, regles.villeParId[id]), existe: true })),
    ...pnjACreer(regles, etat),
  ];
  const besoin = nouveaux.reduce((s, d) => s + d.tresorerieCible, 0);
  let disponible = pot.argent;
  const pops = regles.villes.map((v) => etat.agents[`pop:${v.id}`]).filter((p) => !rapport.nouvellesVilles.includes(p.ville));
  const epargnePops = pops.reduce((s, p) => s + Math.max(0, p.argent - p.argentEngage), 0);
  if (disponible < besoin) {
    const prendre = Math.min(besoin - disponible, Math.floor(epargnePops / 2));
    for (const p of pops) {
      const part = Math.floor(prendre * Math.max(0, p.argent - p.argentEngage) / Math.max(1, epargnePops));
      if (part > 0) argent.transferer(etat, p, pot, part, null, true);
    }
    disponible = pot.argent;
  }
  rapport.facteurTresorerie = besoin > 0 ? Math.min(1, disponible / besoin) : 1;
  for (const def of nouveaux) {
    const a = def.existe ? etat.agents[def.id] : creerAgentPnj(regles, def);
    etat.agents[a.id] = a;
    const m = Math.min(pot.argent, Math.floor(def.tresorerieCible * rapport.facteurTresorerie));
    if (m > 0) argent.transferer(etat, pot, a, m, null, true);
    rapport.crees += 1;
  }
  rapport.argentRedistribue = besoin;
  // Le reste de la cagnotte (arrondis, ou anciens PNJ plus riches que les nouveaux) va aux habitants.
  if (pot.argent > 0) {
    const reste = pot.argent;
    pops.forEach((p, i) => {
      const part = i === pops.length - 1 ? pot.argent : Math.floor(reste / pops.length);
      if (part > 0) argent.transferer(etat, pot, p, part, null, true);
    });
  }
  // 2 (suite). Stocks des PNJ dissous : confiés au PNJ qui vend ce produit dans la ville.
  for (const o of orphelins) {
    const recepteur = (regles.distributeursParVille[o.ville] || []).find((d) => d.produit === o.produit)
      || (regles.producteursParVille[o.ville] || []).find((d) => d.produit === o.produit)
      || (regles.douaneParVille[o.ville] && regles.douaneParVille[o.ville].imports[o.produit] ? regles.douaneParVille[o.ville] : null);
    if (recepteur && etat.agents[recepteur.id]) {
      ordres.ajouterStock(etat.agents[recepteur.id], o.ville, o.produit, o.q);
      rapport.stocksConfies += 1;
    } else {
      rapport.stocksPerdus[o.produit] = (rapport.stocksPerdus[o.produit] || 0) + o.q;
    }
  }
  // 4 (suite). Emplacements des nouvelles villes, nouvelles structures.
  immobilier.creerEmplacements(regles, etat, rapport.nouvellesVilles.map((id) => regles.villeParId[id]));
  ajouterStructuresP4(regles, etat);
  // 5. Anciennes missions de fret des habitants.
  for (const o of etat.fret.offres) if (o.statut === 'ouverte' && o.expediteur.startsWith('pop:')) o.statut = 'annulee';
  etat.fret.offres = etat.fret.offres.filter((o) => o.statut !== 'annulee');
  // 6. Bilan matière.
  matiere.creer(etat, regles);
  etat.migrationP4 = rapport;
  etat.version = 4;
  if (Math.abs(pot.argent) > 0) throw new Error('Migration : la cagnotte devrait être vide');
}

/*
 * Migration d'une partie de P4 (version 4) vers P5 (version 5). Rien n'est créé ni détruit :
 *   - chaque établissement PNJ existant est rattaché à une SOCIÉTÉ (identité et tempérament tirés
 *     au sort avec la graine du monde, métiers voisins regroupés), il devient un site neuf
 *     (usure 0, échelle 1) ; les transporteurs PNJ aussi ;
 *   - les zones industrielles des villes sont créées d'après les établissements présents ;
 *   - les comptes, entreprises, sites, véhicules, emplacements, prix et stocks sont gardés tels quels ;
 *   - les sites des joueurs repartent à l'usure 0 (ils n'en avaient pas) ;
 *   - la flotte des transporteurs PNJ est reconstruite par groupes de véhicules identiques à partir
 *     de leurs véhicules loués d'avant (voir convois.js).
 */
function migrerV4(regles, etat) {
  societes.creerSocietes(regles, etat);
  for (const def of regles.etablissements) {
    const a = etat.agents[def.id];
    if (!a) continue;
    for (const [k, v] of Object.entries({ statut: 'actif', usure: 0, echelle: 1 })) if (a[k] === undefined) a[k] = v;
    a.nom = def.nom;
  }
  for (const s of Object.values(etat.sites)) if (s.usure === undefined) { s.usure = 0; s.entretienAuto = true; }
  convois.migrerFlottes(regles, etat);
  if (reseau.migrerV5) reseau.migrerV5(regles, etat);
  etat.migrationP5 = { societes: Object.keys(etat.societes.liste).length };
  etat.version = 5;
}

/*
 * Migration de la version 5 vers la version 6 (tour d'équilibrage n° 3) : les établissements PNJ paient
 * le loyer de leurs emplacements et amortissent leur site. Les établissements du monde de départ sont
 * redérivés des règles (rien à faire) ; ceux que les sociétés ont créés en cours de partie sont gardés
 * dans etat.defsDyn : on leur ajoute ces charges, calculées comme à leur création. Rien d'autre ne change
 * (aucun argent créé ni détruit : le premier loyer sera payé au pas suivant).
 */
function migrerV5(regles, etat) {
  for (const def of Object.values(etat.defsDyn || {})) {
    if (def.genre !== 'etablissement' && def.genre !== 'centrale') continue;
    const site = regles.siteParId[def.siteType];
    const ch = chargesFixesJour(regles, site, def.ville, def.k, regles.prixDepart);
    const parU = (x) => (def.demandeJour > 0 ? x / def.demandeJour : 0);
    def.loyerJour = Math.round(ch.loyer);
    def.loyerParUnite = parU(ch.loyer);
    def.amortissementJour = Math.round(ch.amortissement);
    def.amortissementParUnite = parU(ch.amortissement);
  }
  etat.version = 6;
}

/*
 * Migration de la version 6 vers la version 7 (patch « immersion et négoce ») : les négociants deviennent
 * les COMPTOIRS d'entreprises de négoce. Rien n'est créé ni détruit :
 *   - chaque négociant existant garde son identifiant, son argent, ses stocks, ses lots de fret en route
 *     et ses ordres ; il reçoit un dépôt neuf (usure 0) et ses charges (loyer, frais, amortissement...),
 *     payées à partir du pas suivant ;
 *   - les anciens négociants « de secours » (absents du monde de départ depuis ce patch) et ceux créés en
 *     cours de partie deviennent des comptoirs « créés en partie » (etat.defsDyn), dimensionnés sur leurs
 *     ventes réelles : ils vivront ou fermeront selon leurs résultats, comme les autres ;
 *   - ils sont regroupés, par ville et famille de produits, en entreprises de négoce (identité et
 *     réputation tirées au sort avec la graine du monde) ;
 *   - les zones des villes reçoivent les emplacements de leurs dépôts (l'ancien terrain réservé au négoce
 *     est rendu) ; les emplacements des joueurs ne changent pas.
 */
function migrerV6(regles, etat) {
  const derives = new Set(regles.distributeurs.map((d) => d.id));
  etat.defsDyn = etat.defsDyn || {};
  const aMigrer = Object.values(etat.agents).filter((a) => a.type === 'pnj' && a.genre === 'distributeur' && !a.societe).sort((a, b) => a.id.localeCompare(b.id));
  const D = regles.parametres.distribution;
  for (const a of aMigrer) {
    if (!derives.has(a.id)) {
      const ancien = etat.defsDyn[a.id] || {};
      const demandeJour = Math.max(D.stockCibleMin, ancien.demandeJour || a.venteMoyenne * 24 || 0);
      const sources = ancien.sources && ancien.sources.length ? ancien.sources : negoce.sourcesPour({ etat, regles }, a.ville, a.produit);
      etat.defsDyn[a.id] = definirComptoir(regles, { id: a.id, ville: a.ville, produit: a.produit, demandeJour, sources });
    }
    for (const [k, v] of Object.entries({ statut: 'actif', usure: 0, echelle: 1, temp: null })) if (a[k] === undefined) a[k] = v;
    a.restes = a.restes || {};
  }
  const r = societes.reglesDuMonde(regles, etat);
  negoce.creerSocietesNegoce(r, etat, societes.anneeDuMonde(r, etat.creeLe));
  // Zones : les dépôts des comptoirs migrés ; l'ancien terrain « négoce » de chaque ville est rendu s'il est libre.
  const villes = new Set();
  for (const a of aMigrer) {
    const def = r.pnjParId[a.id];
    const z = etat.zones[a.ville][negoce.tailleDepot(r, def)];
    const n = negoce.emplacementsDepot(def);
    z.total += n;
    z.pris += n;
    villes.add(a.ville);
  }
  for (const v of villes) if (etat.zones[v].terrain.total - 1 >= etat.zones[v].terrain.pris) etat.zones[v].terrain.total -= 1;
  etat.negoce = etat.negoce || { seq: 0, opportunites: {} };
  etat.migrationNegoce = { comptoirs: aMigrer.length, creesEnPartie: aMigrer.filter((a) => !derives.has(a.id)).length };
  etat.version = 7;
}

/*
 * Réglages de l'administrateur (regles/reglages.json) : les valeurs modifiées en jeu sont gardées
 * dans etat.reglages et appliquées par-dessus regles/parametres.json. On repart toujours des
 * valeurs du fichier, pour qu'un réglage annulé revienne bien à sa valeur d'origine.
 */
function appliquerReglages(regles, etat) {
  for (const [chemin, g] of Object.entries(regles.reglageParChemin || {})) {
    const v = etat.reglages && Object.prototype.hasOwnProperty.call(etat.reglages, chemin) ? etat.reglages[chemin] : g.defaut;
    ecrireChemin(regles.parametres, chemin, v);
  }
}

class Simulation {
  /**
   * @param regles  règles chargées (server/regles.js)
   * @param etat    état sauvegardé, ou null pour créer un nouveau monde
   * @param options { t0: instant de création si nouveau monde }
   */
  constructor(regles, etat, options = {}) {
    this.regles = regles;
    this.fuseau = regles.parametres.temps.fuseau;
    this.etat = etat || Simulation.creerMonde(regles, options.t0 ?? 0);
    if (this.etat.version === 1) migrerV1(regles, this.etat);
    if (this.etat.version === 2) migrerV2(regles, this.etat);
    if (this.etat.version === 3) migrerV3(regles, this.etat);
    if (this.etat.version === 4) migrerV4(regles, this.etat);
    if (this.etat.version === 5) migrerV5(regles, this.etat);
    if (this.etat.version === 6) migrerV6(regles, this.etat);
    // P5 : les sociétés PNJ ajoutent et retirent des établissements en cours de partie : ce monde a sa propre copie des listes.
    this.regles = societes.reglesDuMonde(regles, this.etat);
    if (this.etat.version !== VERSION_ETAT) throw new Error(`Version de sauvegarde inconnue (${this.etat.version})`);
    // Ce qui doit être écrit en base à la prochaine sauvegarde.
    this.aEcrire = { bougies: [], echangesJoueurs: [], journees: [], comptaJours: [], notifications: [], actus: [] };
    // Mesure du temps de calcul des pas (rapport de simulation, écran d'administration).
    this.mesure = { pas: 0, ms: 0, max: 0, derniers: [] };
    appliquerReglages(regles, this.etat);
    // Facteurs des saisons et des événements pour le pas en cours (recalculés à chaque pas).
    this.effets = effets.facteurs(regles, this.etat, this.etat.dernierPas);
    // Fonctions appelées par le serveur (notifications temps réel).
    this.surEchange = null;
  }

  static creerMonde(regles, t0) {
    const etat = {
      version: VERSION_ETAT,
      creeLe: t0,
      rng: regles.parametres.monde.graine >>> 0,
      dernierPas: Math.floor(t0 / regles.pasMs) * regles.pasMs,
      nbPas: 0,
      seqOrdre: 0,
      agents: {},
      marches: {},
      flux: argent.creerGrandLivre(),
      cours: {},
    };
    for (const nom of Object.keys(regles.parametres.conjoncture)) if (!nom.startsWith('_')) etat.cours[nom] = 1;
    etat.flux.jour = heureLocale(etat.dernierPas, regles.parametres.temps.fuseau).date;
    for (const v of regles.villes) {
      for (const p of regles.ressources) etat.marches[ordres.cleMarche(v.id, p.id)] = carnet.creerMarche(v.id, p.id);
    }
    for (const v of regles.villes) {
      const pop = creerPopulation(regles, v);
      etat.agents[pop.id] = pop;
      argent.creer(etat, 'dotation_initiale', pop, epargneReference(regles, v));
    }
    // P4 : établissements, négociants, douanes et transporteurs PNJ, réseau électrique.
    for (const def of pnjACreer(regles, etat)) {
      const a = creerAgentPnj(regles, def);
      etat.agents[a.id] = a;
      argent.creer(etat, 'dotation_initiale', a, def.tresorerieCible);
    }
    reseau.creer(regles, etat);
    ajouterStructuresP2(regles, etat);
    ajouterStructuresP3(regles, etat);
    ajouterStructuresP4(regles, etat);
    societes.creerSocietes(regles, etat);
    convois.initFlottes(regles, etat);
    matiere.creer(etat, regles);
    return etat;
  }

  // Contexte transmis aux fonctions du moteur.
  contexte(t, extra = {}) {
    const ctx = {
      etat: this.etat,
      regles: this.regles,
      t,
      effets: this.effets,
      surEchange: (e) => this._echange(e),
      bougiesFermees: this.aEcrire.bougies,
      notifier: (compteId, n) => this.notifier(compteId, n, t),
      actu: (a) => actus.publier(this.etat, this.regles, a, t, this.aEcrire.actus),
      ...extra,
    };
    ctx.ouvrirConcurrent = (ville) => concurrents.ouvrir(ctx, ville);
    return ctx;
  }

  /** Notification pour un joueur (écrite en base, envoyée en temps réel). Les entreprises PNJ n'en reçoivent pas. */
  notifier(compteId, n, t) {
    if (!(compteId > 0)) return;
    this.aEcrire.notifications.push({ t, compteId, type: n.type, entreprise: n.entreprise || null, texte: n.texte, lien: n.lien || null });
  }

  _echange(e) {
    for (const a of [e.acheteur, e.vendeur]) {
      if (a.type !== 'joueur' && a.type !== 'entreprise') continue;
      const estAcheteur = a === e.acheteur;
      const ordre = estAcheteur ? e.achat : e.vente;
      this.aEcrire.echangesJoueurs.push({
        t: e.t, compteId: a.compteId, entreprise: a.type === 'entreprise' ? a.id : null, ville: e.marche.ville, produit: e.marche.produit,
        sens: estAcheteur ? 'achat' : 'vente', quantite: e.q, prix: e.prix, taxe: estAcheteur ? e.taxeA : e.taxeV,
        contrepartie: estAcheteur ? e.vendeur.id : e.acheteur.id,
      });
      // Ordre passé à la main : on prévient le joueur. (Les ordres des règles automatiques, eux,
      // s'exécutent en silence : leur bilan est visible sur la règle.)
      if (a.type === 'entreprise' && ordre && !ordre.regle) {
        const r = this.regles.ressourceParId[e.marche.produit];
        this.notifier(a.compteId, {
          type: 'ordre', entreprise: a.id,
          texte: `${a.nom} : ${estAcheteur ? 'achat' : 'vente'} de ${e.q} ${r.symbole} de ${r.nom.toLowerCase()} à ${(e.prix / 100).toFixed(2)} € (${this.regles.villeParId[e.marche.ville].nom})${ordre.qte > 0 ? ` — reste ${ordre.qte} en attente` : ''}.`,
          lien: `#/marches/${e.marche.ville}/${e.marche.produit}`,
        }, e.t);
      }
    }
    if (this.surEchange) this.surEchange(e);
  }

  prochainPas() {
    return this.etat.dernierPas + this.regles.pasMs;
  }

  /** Exécute UN pas (celui qui commence à prochainPas()). */
  executerPas() {
    const debut = process.hrtime.bigint();
    const regles = this.regles;
    const etat = this.etat;
    const t = this.prochainPas();
    const h = heureLocale(t, this.fuseau);

    // Changement de jour (heure de Paris) : on archive les compteurs journaliers.
    if (h.date !== etat.flux.jour) {
      const archive = argent.changerDeJour(etat, h.date);
      if (archive) this.aEcrire.journees.push(archive);
      reverserAccise(regles, etat);
      for (const v of regles.villes) nouveauJour(etat.agents[`pop:${v.id}`]);
      for (const def of tousLesPnj(regles)) nouveauJourPnj(etat.agents[def.id]);
      reseau.nouveauJour(etat);
      etat.statsConvois.hier = etat.statsConvois.jour;
      etat.statsConvois.jour = { convois: 0, vehicules: 0, lots: 0 };
      this.nouveauJourEntreprises(h.date);
    }

    const dtH = regles.parametres.temps.pasMinutes / 60;
    this.effets = effets.facteurs(regles, etat, t);
    const ctx = this.contexte(t, { dtH, heure: h.heure, jourSemaine: h.jourSemaine });

    // Phase 0 bis : événements du monde (débuts, fins, rumeurs, tirage horaire).
    evenements.pasEvenements(ctx, h.minute);
    if (h.minute === 0) {
      // Une fois par heure : les concurrents PNJ s'installent ou se retirent, les liquidations avancent.
      concurrents.pasHoraire(ctx);
      liquidation.pasHoraire(ctx);
      cessions.pasHoraire(ctx);
      if (h.heure === regles.parametres.actus.heureChronique) actus.chronique(ctx, h.jourSemaine);
      if (h.heure === regles.parametres.pnj.heureRevue) societes.revueQuotidienne(ctx);
      if (h.heure === 3) reseau.revueJour(ctx);
    }

    // Phase 0 : les cours mondiaux évoluent un peu.
    this.majConjoncture();

    // Phase 1 : habitants et PNJ retirent leurs ordres du pas précédent
    // (les ordres passés à la main par les joueurs, eux, restent dans les carnets ;
    // les ordres d'achat des règles automatiques sont retirés comme ceux des PNJ).
    // Les négociants, douanes et transporteurs PNJ n'agissent qu'une fois par heure : leurs
    // ordres restent dans les carnets pendant toute l'heure.
    // (Au tout premier pas d'un monde neuf ou migré, ils agissent aussi, sans attendre l'heure pile.)
    const heurePile = h.minute === 0 || !etat.horairesLances;
    etat.horairesLances = true;
    for (const a of Object.values(etat.agents)) {
      if (a.type === 'population' || (a.type === 'pnj' && (!a.horaire || heurePile))) ordres.annulerTousLesOrdres(etat, a);
      else if (a.type === 'entreprise') automatisation.retirerOrdresAchat(etat, a);
    }

    // Phase 2 : le réseau électrique fait le point (prix de l'heure, puissance des centrales),
    // puis les établissements PNJ agissent de l'amont vers l'aval (toutes villes confondues).
    reseau.preparer(ctx, h.minute);
    for (const def of regles.etablissements) {
      if (def.genre === 'centrale') agirCentrale(ctx, etat.agents[def.id], def);
      else agirProducteur(ctx, etat.agents[def.id], def);
    }
    // Une fois par heure : douanes (ports, frontières), négociants, transporteurs PNJ.
    if (heurePile) {
      for (const def of regles.douanes) douanes.agirDouane(ctx, etat.agents[def.id], def);
      for (const def of regles.distributeurs) distribution.agirDistributeur(ctx, etat.agents[def.id], def);
      for (const def of regles.transporteurs) convois.agirTransporteur(ctx, etat.agents[def.id], def);
      reseau.agirGestionnaire(ctx);
    }
    // Les habitants achètent ce qui est en vente dans LEUR ville (et tirent leur électricité).
    for (const v of regles.villes) agirPopulation(ctx, etat.agents[`pop:${v.id}`]);

    // Phase 3 : les entreprises des joueurs (camions, sites, charges, règles automatiques),
    // le réseau paie les centrales, les convois PNJ avancent, puis la bourse de fret.
    this.pasEntreprises(ctx, dtH / 24);
    reseau.cloturer(ctx);
    convois.pasConvois(ctx);
    fret.pasFret(ctx, dtH);

    etat.dernierPas = t;
    etat.nbPas += 1;
    const ms = Number(process.hrtime.bigint() - debut) / 1e6;
    this.mesure.pas += 1;
    this.mesure.ms += ms;
    if (ms > this.mesure.max) this.mesure.max = ms;
    this.mesure.derniers.push(ms);
    if (this.mesure.derniers.length > 288) this.mesure.derniers.shift();
    return h;
  }

  /** Phase 3 d'un pas : toutes les entreprises des joueurs. */
  pasEntreprises(ctx, dtJ) {
    const etat = this.etat;
    // Copie de la liste : une entreprise liquidée pendant le pas en sort.
    for (const id of [...etat.idsEntreprises]) {
      const ent = etat.agents[id];
      if (!ent) continue;
      for (const vid of ent.vehicules) transport.pasVehicule(ctx, ent, etat.vehicules[vid], dtJ);
      immobilier.pasImmobilier(ctx, ent, dtJ);
      for (const sid of ent.sites) production.pasSite(ctx, ent, etat.sites[sid], dtJ);
      // Péremption (pain...) dans les sites et les véhicules.
      for (const sid of ent.sites) lieux.appliquerPertes(this.regles, etat.sites[sid], dtJ, etat);
      for (const vid of ent.vehicules) lieux.appliquerPertes(this.regles, etat.vehicules[vid], dtJ, etat);
      E.interets(ctx, ent, dtJ);
      automatisation.pasAutomatisation(ctx, ent);
      E.verifierSante(ctx, ent);
    }
  }

  /** Changement de jour : clôture comptable de chaque entreprise, remise à zéro des compteurs. */
  nouveauJourEntreprises(date) {
    const etat = this.etat;
    for (const id of etat.idsEntreprises) {
      const ent = etat.agents[id];
      const archive = compta.cloturerJour(ent, E.valeurStocks(etat, ent), date);
      this.aEcrire.comptaJours.push(archive);
      // Résumé des 30 derniers jours (classement, décisions des concurrents PNJ).
      const p = archive.postes;
      let res = 0;
      for (const m of Object.values(p)) res += m;
      ent.historique = ent.historique || [];
      ent.historique.push({ j: archive.jour, ca: (p.ventes || 0) + (p.fret_recu || 0), fret: p.fret_recu || 0, res: Math.round(res) });
      if (ent.historique.length > 30) ent.historique.shift();
      ent.achatsJour = {};
      for (const sid of ent.sites) {
        const s = etat.sites[sid];
        s.production.hier = s.production.jour;
        s.production.jour = 0;
      }
      for (const r of ent.regles) { r.faitHier = r.faitJour || 0; r.faitJour = 0; }
    }
  }

  /*
   * Cours mondiaux : marche aléatoire qui revient lentement vers 1 (processus d'Ornstein-Uhlenbeck
   * sur le logarithme du cours), bornée entre min et max.
   */
  majConjoncture() {
    const conj = this.regles.parametres.conjoncture;
    const dtJ = this.regles.parametres.temps.pasMinutes / 1440;
    for (const [nom, c] of Object.entries(conj)) {
      if (nom.startsWith('_')) continue;
      // Tirage gaussien (méthode de Box-Muller) à partir du générateur déterministe.
      const u1 = Math.max(EPS_FIN, aleatoire.suivant(this.etat));
      const u2 = aleatoire.suivant(this.etat);
      const gauss = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      let x = Math.log(this.etat.cours[nom] || 1);
      x += -c.rappelJour * x * dtJ + c.volatiliteJour * Math.sqrt(dtJ) * gauss;
      this.etat.cours[nom] = Math.min(c.max, Math.max(c.min, Math.exp(x)));
    }
  }

  /**
   * Avance jusqu'à l'instant t (tous les pas dont l'heure est ≤ t).
   * options.surLot(nbPasFaits) est appelée tous les `tailleLot` pas (sauvegarde, journal).
   * Retourne le nombre de pas exécutés.
   */
  avancerJusqua(t, options = {}) {
    const T = this.regles.parametres.temps;
    const tailleLot = options.tailleLot || T.tailleLotRattrapage;
    const maxMs = T.rattrapageMaxJours * 86400000;
    if (t - this.etat.dernierPas > maxMs) {
      // Coupure trop longue : on ne recalcule que les derniers jours (le reste est « sauté »).
      const nouveau = Math.floor((t - maxMs) / this.regles.pasMs) * this.regles.pasMs;
      this.etat.tempsSaute = (this.etat.tempsSaute || 0) + (nouveau - this.etat.dernierPas);
      this.etat.dernierPas = nouveau;
    }
    let n = 0;
    while (this.prochainPas() <= t) {
      this.executerPas();
      n += 1;
      if (options.surLot && n % tailleLot === 0) options.surLot(n);
    }
    if (options.surLot && n % tailleLot !== 0) options.surLot(n);
    return n;
  }

  // ---------------------------------------------------------------- Joueurs

  agentJoueur(compteId) {
    return this.etat.agents[`j:${compteId}`] || null;
  }

  /*
   * Nouveau joueur : il reçoit le capital de départ sur sa fortune personnelle, exactement
   * comme tous les autres, quel que soit le moment où il arrive (VISION §12).
   */
  creerJoueur(compteId, pseudo, villeDepart, t) {
    const id = `j:${compteId}`;
    if (this.etat.agents[id]) return this.etat.agents[id];
    const capital = this.capitalDepart();
    const agent = {
      id, type: 'joueur', compteId, pseudo, villeDepart, creeLe: t,
      argent: 0, argentEngage: 0, stocks: {}, engages: {}, ordres: {}, capitalRecu: capital,
    };
    this.etat.agents[id] = agent;
    argent.creer(this.etat, 'capital_joueurs', agent, capital);
    return agent;
  }

  /** Capital de départ en vigueur (réglage de l'administrateur, sinon regles/parametres.json). */
  capitalDepart() {
    const c = this.etat.conditionsDepart;
    return c && Number.isInteger(c.capital) ? c.capital : this.regles.parametres.argent.capitalDepartJoueur;
  }

  /**
   * L'administrateur change le capital de départ. Pour que tous les joueurs restent à égalité
   * (VISION §12), ceux qui ont reçu moins reçoivent la différence ; une baisse ne reprend rien
   * aux joueurs déjà inscrits (elle ne vaut que pour les suivants... qui seraient alors
   * désavantagés : l'interface le signale à l'administrateur).
   */
  changerCapitalDepart(capital) {
    this.etat.conditionsDepart = { capital };
    let completes = 0;
    for (const a of Object.values(this.etat.agents)) {
      if (a.type !== 'joueur') continue;
      const recu = a.capitalRecu ?? 0;
      if (capital > recu) {
        argent.creer(this.etat, 'capital_joueurs', a, capital - recu);
        a.capitalRecu = capital;
        completes += 1;
      }
    }
    return { capital, completes };
  }

  /**
   * Action d'un joueur sur ses entreprises (paramètres déjà validés en forme par le serveur).
   * Lève une Error au message lisible si l'action est impossible.
   */
  action(compteId, nom, params, t) {
    const joueur = this.agentJoueur(compteId);
    if (!joueur) throw new Error('Joueur inconnu.');
    const fn = ACTIONS[nom];
    if (!fn) throw new Error('Action inconnue.');
    const ctx = this.contexte(t);
    const res = fn(ctx, joueur, params) || {};
    for (const id of this.etat.idsEntreprises) {
      const ent = this.etat.agents[id];
      if (ent.compteId === compteId) E.verifierSante(ctx, ent);
    }
    return res;
  }

  /** Ordre passé à la main, au nom d'une entreprise, depuis un de ses lieux (compatibilité P1). */
  passerOrdreJoueur(compteId, demande, t) {
    return this.action(compteId, 'ordre', demande, t);
  }

  annulerOrdreJoueur(compteId, ordreId, t = this.etat.dernierPas) {
    return this.action(compteId, 'annulerOrdre', { ordre: ordreId }, t);
  }
}

module.exports = { Simulation, VERSION_ETAT };
