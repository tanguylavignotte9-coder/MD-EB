'use strict';
/*
 * Sociétés PNJ (P5) : les entreprises qui possèdent les établissements d'approvisionnement.
 *
 * Chaque société a une IDENTITÉ (nom, dirigeant fictif, ville d'origine, année de création, courte
 * histoire) et un TEMPÉRAMENT (regles/temperaments.json) qui oriente ses prix, ses stocks, ses
 * investissements, sa patience, sa réaction à un voisin ou à une rumeur. Tout est tiré au sort à
 * la création du monde avec un générateur à graine : même monde, mêmes sociétés.
 *
 * Une fois par jour (heureRevue), chaque société « fait le point » :
 *   1. Tension des produits : un produit est « tendu » quand la satisfaction des habitants est
 *      sous tensionSatisfaction ou que son prix dépasse tensionPrix × le prix de départ. Une
 *      pénurie qui DURE (tensionJoursMin jours × le délai du tempérament) pousse à investir.
 *   2. Investissement : agrandir un site saturé, sinon bâtir un nouveau site (chantier à
 *      matériaux livrés, voir pnj-sites.js) dans une ville qui a de la place (zones) ; les
 *      investisseurs sont les habitants de la ville (capital_societes).
 *   3. Pertes : un site dont la marge reste sous fermetureMarge pendant patienceJours jours, ou
 *      qui engloutit les renflouements, est fermé (liquidation de son stock, mise en vente
 *      d'occasion, puis démolition). Un dernier site d'un métier est repris par des investisseurs
 *      plutôt que fermé : le monde ne perd jamais un métier d'un coup, et rien n'est créé par magie.
 *   4. Reprises : une société peut racheter un site fermé ; un joueur aussi (marché de l'occasion).
 *   5. Voisins : l'arrivée d'un concurrent (joueur ou PNJ) dans la ville, sur son produit, provoque
 *      la réaction du tempérament (baisse ciblée de prix, recherche d'un autre marché, alliance,
 *      stock) ; la société s'en souvient oubliRivalJours jours.
 *
 * Les décisions marquantes sont écrites dans le journal de la société (public) et, pour les plus
 * importantes, dans le fil d'actus du jeu.
 */
const aleatoire = require('../aleatoire');
const argent = require('./argent');
const ordres = require('./ordres');
const matiere = require('./matiere');
const sites = require('./pnj-sites');
const { creerProducteur, coutUnitaire, TEMPERAMENT_NEUTRE } = require('./producteurs');
const { definirEtablissement, villesCommerce, fretUnitaire } = require('../derivation');
const distribution = require('./distribution');
const cessions = require('./cessions');
const { siteImplantable } = require('../regles');
const { J } = require('../constantes');

// Vente d'un site fermé à un joueur : la société le retire de ses sites (voir cessions.accepter).
function retirerSiteVendu(ctx, a) {
  const { etat, regles } = ctx;
  const def = regles.pnjParId[a.id];
  const soc = etat.societes.liste[a.societe];
  zoneLiberer(etat, a.ville, regles.siteParId[def.siteType].emplacement);
  if (a.argent > 0) argent.transferer(etat, a, etat.agents[`pop:${a.ville}`], a.argent, 'liquidations_pnj');
  soc.sites = soc.sites.filter((x) => x !== a.id);
  delete etat.agents[a.id];
  delete etat.defsDyn[a.id];
  oublierDef(regles, a.id);
  noter(ctx, soc, `${def.nom} est racheté par un joueur.`);
  if (!soc.sites.length) { soc.statut = 'faillite'; soc.faillT = ctx.t; }
}


const nombrePrefixe = (rang) => (rang === 1 ? '1er' : `${rang}e`);

// ---------------------------------------------------------------- Création du monde

function tirer(etat, liste) { return liste[Math.floor(aleatoire.suivant(etat, 'rngSoc') * liste.length)]; }

function tirerTemperament(regles, etat) {
  const total = regles.temperaments.reduce((s, t) => s + t.poids, 0);
  let x = aleatoire.suivant(etat, 'rngSoc') * total;
  for (const t of regles.temperaments) { x -= t.poids; if (x < 0) return t; }
  return regles.temperaments[0];
}

// Identité d'une société : nom, dirigeant, histoire. `recette` = son métier principal (ou 'transport').
function genererIdentite(regles, etat, recette, villeId, temperament, anneeMonde) {
  const I = regles.identites;
  const prefs = (I.prefixes && (I.prefixes[recette] || I.prefixes.defaut)) || ['Société'];
  const ville = regles.villeParId[villeId];
  let nom;
  for (let essai = 0; essai < 20; essai++) {
    const pref = tirer(etat, prefs);
    const famille = tirer(etat, I.noms);
    nom = `${pref} ${famille}${essai > 4 ? ` ${tirer(etat, I.formes)}` : ''}`;
    if (!etat.societes.noms[nom]) { etat.societes.noms[nom] = 1; break; }
  }
  const prenom = tirer(etat, I.prenoms);
  const dirigeant = `${prenom} ${tirer(etat, I.noms)}`;
  const annee = anneeMonde - regles.parametres.pnj.ageSocieteMinAns - Math.floor(aleatoire.suivant(etat, 'rngSoc') * regles.parametres.pnj.ageSocieteEtendueAns);
  const debut = tirer(etat, I.debuts).replace('{annee}', annee).replace('{ville}', ville.nom).replace('{dirigeant}', dirigeant).replace('{metier}', tirer(etat, I.metiers));
  const histoire = `${debut} ${I.evolutions[temperament.id] || ''}`.trim();
  return { nom, dirigeant, annee, histoire };
}

function nouvelleSociete(regles, etat, { recette, ville, temperament, anneeMonde, creeT, transport = false }) {
  const S = etat.societes;
  S.seq += 1;
  const id = `soc:${S.seq}`;
  const ident = genererIdentite(regles, etat, transport ? 'transport' : recette, ville, temperament, anneeMonde);
  const soc = {
    id, ...ident, ville, temperament: temperament.id, metier: recette, transport, statut: 'active', creeT,
    sites: [], journal: [], rivaux: {}, evite: {}, allies: [],
    stats: { sitesOuverts: 0, extensions: 0, fermetures: 0, reprises: 0 },
  };
  S.liste[id] = soc;
  return soc;
}

function anneeDuMonde(regles, t) {
  return Number(new Date(t).toLocaleString('en-CA', { timeZone: regles.parametres.temps.fuseau, year: 'numeric' }).slice(0, 4));
}

/**
 * Crée les sociétés d'un monde neuf (ou migré) : regroupe les établissements d'un même métier
 * situés dans des villes voisines (1 à 3 sites), puis une société par transporteur.
 * `agents` : les agents des établissements et transporteurs, déjà créés dans etat.agents.
 */
function creerSocietes(regles, etat) {
  etat.societes = { seq: 0, liste: {}, noms: {}, curseur: 0 };
  etat.rngSoc = (regles.parametres.monde.graine ^ 0x7f4a7c15) >>> 0;
  etat.tension = {};
  etat.defsDyn = {};
  const annee = anneeDuMonde(regles, etat.creeLe);
  const P = regles.parametres.pnj;
  // Établissements par métier, dans l'ordre des identifiants (déterministe).
  const parRecette = {};
  for (const def of regles.etablissements) (parRecette[def.recette] = parRecette[def.recette] || []).push(def);
  for (const recId of Object.keys(parRecette).sort()) {
    const defs = parRecette[recId].sort((a, b) => a.ville.localeCompare(b.ville));
    const restants = [...defs];
    while (restants.length) {
      const premier = restants.shift();
      const taille = P.taillesGroupe[Math.floor(aleatoire.suivant(etat, 'rngSoc') * P.taillesGroupe.length)];
      const groupe = [premier];
      const proches = restants.filter((d) => regles.distances[premier.ville][d.ville] <= P.rayonGroupeKm).sort((a, b) => regles.distances[premier.ville][a.ville] - regles.distances[premier.ville][b.ville]);
      for (const d of proches.slice(0, taille - 1)) { groupe.push(d); restants.splice(restants.indexOf(d), 1); }
      const soc = nouvelleSociete(regles, etat, { recette: recId, ville: premier.ville, temperament: tirerTemperament(regles, etat), anneeMonde: annee, creeT: etat.creeLe });
      for (const d of groupe) rattacher(etat, soc, etat.agents[d.id]);
    }
  }
  for (const def of regles.transporteurs) {
    const soc = nouvelleSociete(regles, etat, { recette: 'transport', ville: def.ville, temperament: tirerTemperament(regles, etat), anneeMonde: annee, creeT: etat.creeLe, transport: true });
    rattacher(etat, soc, etat.agents[def.id]);
  }
  creerZones(regles, etat);
}

function rattacher(etat, soc, agent) {
  agent.societe = soc.id;
  agent.temp = soc.temperament;
  if (!soc.sites.includes(agent.id)) soc.sites.push(agent.id);
  soc.stats.sitesOuverts = Math.max(soc.stats.sitesOuverts, soc.sites.length);
}

// ---------------------------------------------------------------- Zones industrielles (emplacements des PNJ)

/*
 * Chaque ville a des « zones » pour ses établissements PNJ : autant d'emplacements (locaux,
 * terrains) que ses établissements en occupent, plus pnj.zonesMarge. Les emplacements des joueurs
 * (etat.emplacements) restent à eux : un PNJ n'en prend jamais, sauf quand sa zone est pleine ET
 * qu'il reste plus de pnj.reserveJoueursParTaille emplacements libres pour les joueurs : alors
 * l'un d'eux est converti en zone (la ville en laisse toujours au moins reserveJoueursParTaille).
 */
function creerZones(regles, etat) {
  etat.zones = {};
  const P = regles.parametres.pnj;
  for (const v of regles.villes) {
    etat.zones[v.id] = {};
    for (const taille of Object.keys(regles.immobilier.emplacements)) {
      if (taille.startsWith('_')) continue;
      const besoin = (regles.besoinsEmplacementsPnj[v.id] || {})[taille] || 0;
      etat.zones[v.id][taille] = { total: besoin + P.zonesMarge, pris: 0 };
    }
  }
  for (const def of regles.etablissements) {
    const a = etat.agents[def.id];
    if (a && a.statut !== 'abandonne') etat.zones[def.ville][regles.siteParId[def.siteType].emplacement].pris += 1;
  }
}

function emplacementsLibresJoueurs(etat, ville, taille) {
  return Object.values(etat.emplacements).filter((e) => e.ville === ville && e.taille === taille && !e.ent);
}

/** Peut-on installer un nouveau site de cette taille dans cette ville ? (sans le faire) */
function zoneDisponible(etat, regles, ville, taille) {
  const z = etat.zones[ville] && etat.zones[ville][taille];
  if (!z) return false;
  if (z.pris < z.total) return true;
  return emplacementsLibresJoueurs(etat, ville, taille).length > regles.parametres.pnj.reserveJoueursParTaille;
}

function zonePrendre(etat, regles, ville, taille) {
  const z = etat.zones[ville][taille];
  if (z.pris >= z.total) {
    const libres = emplacementsLibresJoueurs(etat, ville, taille).sort((a, b) => b.numero - a.numero);
    delete etat.emplacements[libres[0].id];
    z.total += 1;
  }
  z.pris += 1;
}

function zoneLiberer(etat, ville, taille) {
  const z = etat.zones[ville][taille];
  z.pris = Math.max(0, z.pris - 1);
}

// ---------------------------------------------------------------- Définitions dynamiques

/** Ajoute (ou retire) la définition d'un établissement créé en cours de partie aux règles de CE monde. */
function enregistrerDef(regles, def) {
  if (regles.pnjParId[def.id]) return;
  regles.pnjParId[def.id] = def;
  if (def.genre === 'distributeur') {
    regles.distributeurs.push(def);
    regles.distributeursParVille[def.ville].push(def);
    return;
  }
  regles.etablissements.push(def);
  regles.etablissements.sort((a, b) => regles.rang[a.produit] - regles.rang[b.produit] || a.id.localeCompare(b.id));
  regles.producteursParVille[def.ville].push(def);
  regles.producteursParVille[def.ville].sort((a, b) => regles.rang[a.produit] - regles.rang[b.produit]);
}

function oublierDef(regles, id) {
  const def = regles.pnjParId[id];
  if (!def) return;
  delete regles.pnjParId[id];
  regles.etablissements.splice(regles.etablissements.indexOf(def), 1);
  const l = regles.producteursParVille[def.ville];
  l.splice(l.indexOf(def), 1);
}

/** Règles de CE monde : copie des listes que les sociétés modifient (elles ne doivent jamais fuir vers un autre monde). */
function reglesDuMonde(regles, etat) {
  const r = { ...regles };
  r.etablissements = [...regles.etablissements];
  r.pnjParId = { ...regles.pnjParId };
  r.producteursParVille = Object.fromEntries(Object.entries(regles.producteursParVille).map(([k, v]) => [k, [...v]]));
  r.distributeurs = [...regles.distributeurs];
  r.distributeursParVille = Object.fromEntries(Object.entries(regles.distributeursParVille).map(([k, v]) => [k, [...v]]));
  for (const def of Object.values(etat.defsDyn || {})) enregistrerDef(r, def);
  return r;
}

// ---------------------------------------------------------------- Sécurité d'approvisionnement

/*
 * Quand une ville n'a plus aucun site actif pour un produit (fermeture, faillite), le produit ne
 * disparaît pas des rayons : des NÉGOCIANTS de repli s'y installent. Ce ne sont pas des créations
 * magiques : le négociant est financé par l'épargne des habitants, achète la marchandise aux
 * producteurs des autres villes (ou à un port, si le produit s'importe), paie le transport (bourse
 * de fret, camions) et revend au prix rendu + sa marge, comme tous les négociants (distribution.js).
 * Tant que le produit est produit quelque part, ou importable, la ville reste approvisionnée.
 */
function assurerApprovisionnement(ctx, ville, produit) {
  const { etat, regles } = ctx;
  const p = regles.ressourceParId[produit];
  if (p.conditionnement === 'reseau') return null;
  if (regles.etablissements.some((d) => d.ville === ville && d.produit === produit && etat.agents[d.id] && etat.agents[d.id].statut === 'actif')) return null;
  const id = `dist:${ville}:${produit}`;
  if (etat.agents[id]) return null;
  const D = regles.parametres.distribution;
  const proches = (liste) => [...new Set(liste)].filter((s) => s !== ville).sort((a, b) => regles.distances[ville][a] - regles.distances[ville][b]);
  const producteurs = regles.etablissements.filter((d) => d.produit === produit && etat.agents[d.id] && etat.agents[d.id].statut === 'actif').map((d) => d.ville);
  const choix = proches(producteurs).slice(0, D.sourcesMax);
  const port = proches(villesCommerce(regles, p.exterieur && p.exterieur.import)).find((s) => !choix.includes(s));
  if (port) choix.push(port);
  if (!choix.length) return null;
  const demande = regles.demandeJour[ville][produit] || 0;
  if (!(demande > 0)) return null;
  const def = {
    id, genre: 'distributeur', ville, produit, nom: `Négociant en ${p.nom.toLowerCase()} de ${regles.villeParId[ville].nom}`,
    demandeJour: demande, sources: choix.map((s) => ({ ville: s, km: regles.distances[ville][s], fretUnitaire: fretUnitaire(regles, produit, regles.distances[ville][s]) })),
    cibleStock: Math.max(D.stockCibleMin, (demande / 24) * D.stockCibleHeures), tresorerieCible: Math.round(demande * regles.prixDepart[ville][produit] * D.tresorerieJoursVentes),
  };
  const agent = distribution.creerDistributeur(regles, def);
  agent.stocks[ville][produit] = 0; // il commence avec un rayon vide : il devra acheter et transporter
  const pop = etat.agents[`pop:${ville}`];
  const capital = Math.min(def.tresorerieCible, Math.floor(ordres.argentDisponible(pop) * regles.parametres.pnj.partEpargneMax * regles.parametres.pnj.capitalNegociantFacteur));
  if (capital > 0) argent.transferer(etat, pop, agent, capital, 'capital_societes');
  etat.agents[id] = agent;
  etat.defsDyn[id] = def;
  enregistrerDef(regles, def);
  etat.societes.reperes = (etat.societes.reperes || 0) + 1;
  ctx.actu({ type: 'societe', titre: `${regles.villeParId[ville].nom} : un négociant prend le relais pour ${p.nom.toLowerCase()}`, texte: `Plus aucun site ne produit de ${p.nom.toLowerCase()} sur place : ${def.nom} s'installe et fait venir la marchandise.`, ville, lien: `#/marches/${ville}/${produit}` });
  return agent;
}

// ---------------------------------------------------------------- Journal

function noter(ctx, soc, texte, actu = null) {
  const P = ctx.regles.parametres.pnj;
  soc.journal.unshift({ t: ctx.t, texte });
  if (soc.journal.length > P.journalGarde) soc.journal.length = P.journalGarde;
  if (actu) ctx.actu({ type: 'societe', titre: actu.titre || texte, texte: actu.texte || '', ville: actu.ville || null, lien: `#/pnj/${soc.id}` });
}

// ---------------------------------------------------------------- Revue quotidienne

function temperamentDe(regles, soc) {
  return regles.temperamentParId[soc.temperament] || TEMPERAMENT_NEUTRE;
}

function agentsActifs(etat, regles) {
  return regles.etablissements.map((d) => etat.agents[d.id]).filter((a) => a && a.genre !== 'centrale');
}

// Mise à jour de la tension nationale de chaque produit fabriqué par un établissement.
function majTension(ctx) {
  const { etat, regles } = ctx;
  const P = regles.parametres.pnj;
  const produits = new Set(regles.etablissements.map((d) => d.produit));
  for (const p of produits) {
    let somme = 0;
    let poids = 0;
    let sat = 0;
    let poidsSat = 0;
    let poidsTendu = 0; // demande des villes où la pénurie est locale (une région en manque suffit à pousser un investissement)
    for (const v of regles.villes) {
      const m = etat.marches[ordres.cleMarche(v.id, p)];
      const base = regles.prixDepart[v.id][p];
      const d = regles.demandeJour[v.id][p] || 0;
      if (m.dernierPrix && base && d > 0) { somme += d * m.dernierPrix / base; poids += d; }
      const pop = etat.agents[`pop:${v.id}`];
      if (pop.satisfaction && pop.satisfaction[p] !== undefined && d > 0) { sat += d * pop.satisfaction[p]; poidsSat += d; }
      const satV = pop.satisfaction && pop.satisfaction[p];
      if (d > 0 && ((satV !== undefined && satV < P.tensionSatisfaction - P.tensionEcartVille) || (m.dernierPrix && base && m.dernierPrix / base > P.tensionPrix))) poidsTendu += d;
    }
    const partTendue = (regles.demandeTotale && regles.demandeTotale[p]) ? poidsTendu / regles.demandeTotale[p] : (poids > 0 ? poidsTendu / poids : 0);
    const t = etat.tension[p] || { j: 0, ratio: 1, sat: 1 };
    t.ratio = poids > 0 ? somme / poids : 1;
    t.sat = poidsSat > 0 ? sat / poidsSat : 1;
    const tendu = t.sat < P.tensionSatisfaction || t.ratio > P.tensionPrix || partTendue >= P.tensionPartRegionale;
    t.j = tendu ? t.j + 1 : Math.max(0, t.j - 1);
    etat.tension[p] = t;
  }
}

// Marge du jour de chaque établissement (lissée), jours de pertes, jours de saturation.
function majResultats(ctx) {
  const { etat, regles } = ctx;
  const P = regles.parametres.pnj;
  for (const a of agentsActifs(etat, regles)) {
    if (a.statut === 'chantier' || a.statut === 'abandonne') continue;
    const h = (a.compte && a.compte.hier) || {};
    const ventes = h.ventes || 0;
    a.caLisse = (a.caLisse === undefined ? ventes : a.caLisse * (1 - P.lissageResultats) + ventes * P.lissageResultats);
    // Marge sur les unités VENDUES : chiffre d'affaires − coût de revient complet (salaires, intrants, énergie, entretien, frais fixes) de ces unités.
    // (On ne compte pas les achats de stocks ni la production invendue : ils ne sont ni un gain ni une perte.)
    const margeJ = ventes > 0 ? (ventes - a.coutUnitaire * (h.qVendue || 0)) / ventes : 0;
    a.margeLisse = a.margeLisse === undefined ? P.margeLisseeDepart : a.margeLisse * (1 - P.lissageResultats) + margeJ * P.lissageResultats;
    if (a.statut === 'actif') {
      const def = regles.pnjParId[a.id];
      const inactif = (h.production || 0) < P.seuilInactivite * def.demandeJour * sites.echelle(a);
      a.joursInactif = inactif ? (a.joursInactif || 0) + 1 : 0;
      a.joursPerte = a.margeLisse < P.fermetureMarge || a.joursInactif >= P.joursInactiviteFermeture ? (a.joursPerte || 0) + 1 : 0;
      a.joursSature = (a.utilisation || 0) >= P.extensionUtilisationMin ? (a.joursSature || 0) + 1 : 0;
    }
    a.recapCumul = (a.recapCumul || 0) * (1 - 1 / P.memoireRecapitalisationsJours);
  }
}

function nbSitesDuMetier(etat, regles, produit) {
  return regles.etablissements.filter((d) => d.produit === produit && etat.agents[d.id] && etat.agents[d.id].statut === 'actif').length;
}

// --- Fermeture et liquidation ---

function fermerSite(ctx, a, def, motif) {
  const { etat, regles, t } = ctx;
  const soc = etat.societes.liste[a.societe];
  const dernier = nbSitesDuMetier(etat, regles, a.produit) <= 1;
  if (dernier) {
    // Dernier site de ce métier dans le monde : des investisseurs le reprennent (jamais de trou d'approvisionnement d'un coup).
    a.joursPerte = 0;
    a.recapCumul = 0;
    a.margeLisse = regles.parametres.pnj.margeLisseeReprise;
    // (un renflouement, pas une reprise : le site ne change pas de propriétaire)
    soc.stats.renflouements = (soc.stats.renflouements || 0) + 1;
    noter(ctx, soc, `${def.nom} (${regles.villeParId[a.ville].nom}) frôle la faillite : des investisseurs locaux la renflouent, c'est le dernier site de ${regles.ressourceParId[a.produit].nom.toLowerCase()} du pays.`, { titre: `${def.nom} sauvée par des investisseurs`, texte: `Dernier site du pays pour ${regles.ressourceParId[a.produit].nom.toLowerCase()}, ${soc.nom} a été renfloué.`, ville: a.ville });
    return;
  }
  a.statut = 'liquidation';
  a.fermeT = t;
  oublierActivite(a);
  assurerApprovisionnement(ctx, a.ville, a.produit);
  a.motifFermeture = motif;
  soc.stats.fermetures += 1;
  noter(ctx, soc, `${def.nom} (${regles.villeParId[a.ville].nom}) ferme : ${motif}.`, { titre: `${soc.nom} ferme ${def.nom}`, texte: `Motif : ${motif}. Le site sera proposé d'occasion.`, ville: a.ville });
}

// Tout ce qui reste en stock (dans n'importe quelle ville) est perdu : ferraille, péremption. La matière reste comptée.
function perdreStocks(etat, a) {
  for (const stocks of Object.values(a.stocks || {})) {
    for (const [p, q] of Object.entries(stocks)) {
      if (q > 0) { matiere.perdre(etat, p, q); stocks[p] = 0; }
    }
  }
}

// Fin de liquidation : caisse rendue aux habitants, site mis en vente d'occasion.
function abandonnerSite(ctx, a, def) {
  const { etat, regles, t } = ctx;
  const pop = etat.agents[`pop:${a.ville}`];
  ordres.annulerTousLesOrdres(etat, a);
  // Intrants restants : perdus (ferraille, péremption), comptés comme pertes de matière.
  perdreStocks(etat, a);
  const caisse = Math.max(0, a.argent - a.argentEngage);
  if (caisse > 0) argent.transferer(etat, a, pop, caisse, 'liquidations_pnj');
  a.statut = 'abandonne';
  a.abandonT = t;
  const type = regles.siteParId[def.siteType];
  const valeur = type.construction.cout * def.k * sites.echelle(a) * (1 - 0.5 * (a.usure || 0));
  a.prixOccasion = Math.max(100, Math.round(valeur * (1 - regles.parametres.pnj.decoteSite)));
  cessions.proposerSitePnj(ctx, a);
}

// Démolition : plus aucun acheteur.
function demolirSite(ctx, a, def) {
  const { etat, regles } = ctx;
  const soc = etat.societes.liste[a.societe];
  cessions.retirerOffreSitePnj(etat, a.id);
  ordres.annulerTousLesOrdres(etat, a);
  perdreStocks(etat, a); // (une livraison tardive a pu arriver depuis l'abandon)
  zoneLiberer(etat, a.ville, regles.siteParId[def.siteType].emplacement);
  const pop = etat.agents[`pop:${a.ville}`];
  if (a.argent > 0) argent.transferer(etat, a, pop, a.argent, 'liquidations_pnj');
  else if (a.argent < 0) argent.transferer(etat, pop, a, -a.argent, 'liquidations_pnj', true);
  soc.sites = soc.sites.filter((x) => x !== a.id);
  delete etat.agents[a.id];
  delete etat.defsDyn[a.id];
  oublierDef(regles, a.id);
  noter(ctx, soc, `${def.nom} est démoli faute d'acheteur.`);
  if (!soc.sites.length) {
    soc.statut = 'faillite';
    soc.faillT = ctx.t;
    noter(ctx, soc, `${soc.nom} dépose le bilan : plus aucun site.`, { titre: `Faillite de ${soc.nom}`, texte: `${soc.dirigeant} dépose le bilan. Ses sites ont été fermés puis démolis ou vendus.`, ville: soc.ville });
  }
}

// Les compteurs d'activité (jours à plein, jours inactifs, jours de pertes) décrivent l'exploitation
// d'UN propriétaire : ils repartent de zéro quand le site ferme ou change de main. (Avant la V1.1, un
// repreneur héritait des « jours à plein » de l'exploitant précédent et agrandissait le site une semaine
// après l'avoir racheté, alors qu'il perdait de l'argent.)
function oublierActivite(a) {
  a.joursSature = 0;
  a.joursInactif = 0;
  a.joursPerte = 0;
}

/*
 * Marge qu'un exploitant peut attendre de ce site AUX PRIX DU JOUR : prix de son produit dans sa ville
 * contre son coût de revient complet, intrants comptés au prix du marché local (comme le calculerait
 * un joueur qui étudie le rachat). Sert à la reprise d'un site fermé.
 */
function margeAttendue(ctx, a, def) {
  const { etat, regles } = ctx;
  const rec = regles.recetteParId[a.recette];
  const m = etat.marches[ordres.cleMarche(a.ville, a.produit)];
  const prix = m.dernierPrix || regles.prixDepart[a.ville][a.produit];
  const prixIntrants = {};
  for (const e of Object.keys(rec.entrees)) prixIntrants[e] = sites.prixReference(etat, regles, a.ville, e);
  const cout = coutUnitaire(regles, { recette: a.recette, prixMoyenAchat: prixIntrants }, def, etat, ctx.effets).total;
  return prix > 0 ? (prix - cout) / prix : -1;
}

// --- Reprise d'un site fermé par une autre société ---

// Une reprise a deux conditions : le pays manque de ce produit (tension), ET le site serait rentable
// aux prix du jour (un site fermé pour pertes ne se rachète pas tant que ses prix ne le permettent pas).
function valeurPlaceReprise(ctx, a, def) {
  const { etat } = ctx;
  const t = etat.tension[a.produit];
  const P = ctx.regles.parametres.pnj;
  const tendu = t && (t.ratio > P.repriseTensionPrix || t.sat < P.repriseTensionSatisfaction || t.j > 0);
  return Boolean(tendu) && margeAttendue(ctx, a, def) >= P.repriseMargeMin;
}

function reprendreSite(ctx, a, def, soc) {
  const { etat, regles, t } = ctx;
  const prix = a.prixOccasion;
  const popA = etat.agents[`pop:${soc.ville}`];
  const popV = etat.agents[`pop:${a.ville}`];
  if (prix > Math.floor(ordres.argentDisponible(popA) * regles.parametres.pnj.partEpargneMax)) return false;
  const ancienne = etat.societes.liste[a.societe];
  argent.transferer(etat, popA, popV, prix, 'sites_occasion');
  // Nouveau capital d'exploitation apporté par les investisseurs de la société repreneuse.
  const capital = Math.min(Math.round(def.tresorerieCible * regles.parametres.pnj.capitalReprisePart), Math.floor(ordres.argentDisponible(popA) * regles.parametres.pnj.partEpargneMax));
  if (capital > 0) argent.transferer(etat, popA, a, capital, 'capital_societes');
  ancienne.sites = ancienne.sites.filter((x) => x !== a.id);
  cessions.retirerOffreSitePnj(etat, a.id);
  a.statut = 'actif';
  a.societe = soc.id;
  a.temp = soc.temperament;
  oublierActivite(a);
  a.recapCumul = 0;
  a.margeLisse = regles.parametres.pnj.margeLisseeReprise;
  a.baisse = null;
  soc.sites.push(a.id);
  soc.stats.reprises += 1;
  noter(ctx, soc, `${soc.nom} reprend ${def.nom} à ${regles.villeParId[a.ville].nom} pour ${(prix / 100).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €.`, { titre: `${soc.nom} reprend ${def.nom}`, texte: `Site fermé par ${ancienne.nom}, racheté d'occasion.`, ville: a.ville });
  if (!ancienne.sites.length) {
    ancienne.statut = 'faillite';
    ancienne.faillT = t;
  }
  return true;
}

// --- Investissements ---

function projetsEnCours(etat, regles) {
  let n = 0;
  for (const d of regles.etablissements) { const a = etat.agents[d.id]; if (a && (a.statut === 'chantier' || a.projet)) n += 1; }
  return n;
}

function societeEligible(ctx, soc, produit) {
  const { etat, regles } = ctx;
  if (soc.statut !== 'active' || soc.transport) return false;
  const tp = temperamentDe(regles, soc);
  const t = etat.tension[produit];
  if (!t || t.j < Math.ceil(regles.parametres.pnj.tensionJoursMin * tp.delaiProjet)) return false;
  if (tp.specialiste) return soc.sites.some((id) => etat.agents[id] && etat.agents[id].produit === produit);
  return true;
}

function coutDuProjet(ctx, ville, def, besoin) {
  const { etat, regles } = ctx;
  let c = besoin.cout;
  for (const [p, q] of Object.entries(besoin.materiaux)) c += q * sites.prixReference(etat, regles, ville, p) * regles.parametres.pnj.majorationEstimationMateriaux;
  return Math.round(c);
}

function lancerExtension(ctx, a, def, soc) {
  const { etat, regles } = ctx;
  const P = regles.parametres.pnj;
  if (a.projet) return false;
  const besoin = sites.besoinsConstruction(regles, def, P.extensionPart, def.k * sites.echelle(a));
  const budget = coutDuProjet(ctx, a.ville, def, besoin);
  const pop = etat.agents[`pop:${a.ville}`];
  if (budget > Math.floor(ordres.argentDisponible(pop) * P.partEpargneMax)) return false;
  argent.transferer(etat, pop, a, budget, 'capital_societes');
  a.projet = { genre: 'extension', materiaux: besoin.materiaux, cout: besoin.cout, heures: besoin.heures, budget, part: P.extensionPart, debutT: ctx.t, finT: null };
  a.joursSature = 0;
  soc.stats.extensions += 1;
  noter(ctx, soc, `${def.nom} (${regles.villeParId[a.ville].nom}) s'agrandit de ${Math.round(P.extensionPart * 100)} % : le site tourne à plein depuis des jours et gagne de l'argent.`);
  return true;
}

function recettePourProduit(regles, produit, soc, etat) {
  const connues = soc.sites.map((id) => etat.agents[id]).filter((a) => a && a.produit === produit).map((a) => a.recette);
  if (connues.length) return regles.recetteParId[connues[0]];
  return regles.recettes.find((r) => r.sortie === produit && regles.siteDeRecette[r.id] && !r.centrale && !r.partout && r.type !== 'import' && !regles.siteDeRecette[r.id].pnjSeulement) || null;
}

function choisirVille(ctx, soc, rec) {
  const { etat, regles, t } = ctx;
  const tp = temperamentDe(regles, soc);
  const taille = regles.siteDeRecette[rec.id].emplacement;
  const type = regles.siteDeRecette[rec.id];
  let meilleur = null;
  for (const v of regles.villes) {
    if (tp.rayonKm && regles.distances[soc.ville][v.id] > tp.rayonKm) continue;
    if (soc.evite[v.id] && soc.evite[v.id] > t) continue;
    if (!zoneDisponible(etat, regles, v.id, taille)) continue;
    if (!siteImplantable(type, v)) continue;
    if (soc.sites.some((id) => etat.agents[id] && etat.agents[id].ville === v.id && etat.agents[id].recette === rec.id)) continue;
    const m = etat.marches[ordres.cleMarche(v.id, rec.sortie)];
    const base = regles.prixDepart[v.id][rec.sortie];
    const ratio = m.dernierPrix && base ? m.dernierPrix / base : 1;
    const score = ratio * 100 + (v.id === soc.ville ? regles.parametres.pnj.bonusVilleSiege : 0) - regles.distances[soc.ville][v.id] / regles.parametres.pnj.distancePenaliteKm;
    if (!meilleur || score > meilleur.score) meilleur = { ville: v.id, score };
  }
  return meilleur ? meilleur.ville : null;
}

function lancerNouveauSite(ctx, soc, produit) {
  const { etat, regles, t } = ctx;
  const P = regles.parametres.pnj;
  const rec = recettePourProduit(regles, produit, soc, etat);
  if (!rec) return false;
  const site = regles.siteDeRecette[rec.id];
  const villeId = choisirVille(ctx, soc, rec);
  if (!villeId) return false;
  const demandeNationale = regles.villes.reduce((s, v) => s + (regles.demandeJour[v.id][produit] || 0), 0);
  const jour = Math.max(site.capaciteJour * 0.5, demandeNationale * P.partDemandeNouveauSite);
  etat.societes.seqSite = (etat.societes.seqSite || 0) + 1;
  const id = `pnj:${villeId}:${rec.id}:${etat.societes.seqSite}`;
  const rang = soc.sites.length + 1;
  const def = definirEtablissement(regles, {
    id, ville: villeId, recette: rec.id, produit: rec.sortie, jour, poids: 0, local: false,
    nom: `${rec.agent} de ${regles.villeParId[villeId].nom} (${soc.nom.split(' ').slice(-1)[0]})`,
  });
  const besoin = sites.besoinsConstruction(regles, def, 1, def.k);
  const budget = coutDuProjet(ctx, villeId, def, besoin) + Math.round(def.tresorerieCible * 0.5);
  const pop = etat.agents[`pop:${villeId}`];
  if (budget > Math.floor(ordres.argentDisponible(pop) * P.partEpargneMax)) return false;
  const a = creerProducteur(regles, def);
  for (const k of Object.keys(a.stocks[villeId])) a.stocks[villeId][k] = 0; // un chantier : aucun stock créé de rien
  a.statut = 'chantier';
  a.societe = soc.id;
  a.temp = soc.temperament;
  a.projet = { genre: 'nouveau', materiaux: besoin.materiaux, cout: besoin.cout, heures: besoin.heures, budget, part: 1, debutT: t, finT: null };
  a.venteMoyenne = 0;
  a.venteLente = 0;
  etat.agents[id] = a;
  etat.defsDyn[id] = def;
  enregistrerDef(regles, def);
  zonePrendre(etat, regles, villeId, site.emplacement);
  argent.transferer(etat, pop, a, budget, 'capital_societes');
  soc.sites.push(id);
  soc.stats.sitesOuverts += 1;
  noter(ctx, soc, `${soc.nom} ouvre ${rang === 1 ? 'un premier site' : `un ${nombrePrefixe(rang)} site`} à ${regles.villeParId[villeId].nom} (${rec.agent.toLowerCase()}), face à la pénurie de ${regles.ressourceParId[produit].nom.toLowerCase()}.`, {
    titre: `${soc.nom} ouvre ${rang === 1 ? 'un site' : `un ${nombrePrefixe(rang)} site`} à ${regles.villeParId[villeId].nom}`,
    texte: `Les matériaux du chantier sont commandés sur le marché local ; la production démarrera à la fin des travaux (${besoin.heures} h après la livraison).`, ville: villeId,
  });
  return true;
}

function investir(ctx) {
  const { etat, regles, t } = ctx;
  const P = regles.parametres.pnj;
  const produits = Object.keys(etat.tension).filter((p) => etat.tension[p].j > 0).sort((a, b) => etat.tension[b].j - etat.tension[a].j || a.localeCompare(b));
  const socs = Object.values(etat.societes.liste).filter((s) => s.statut === 'active' && !s.transport).sort((a, b) => a.id.localeCompare(b.id));
  if (!socs.length) return;
  for (const p of produits) {
    if (projetsEnCours(etat, regles) >= P.projetsMaxSimultanes) return;
    const dernier = etat.societes.dernierProjet && etat.societes.dernierProjet[p];
    if (dernier && t - dernier < P.joursEntreProjets * J) continue;
    // 1. Agrandir un site saturé ET rentable (un site qui tourne à plein en vendant à perte ne s'agrandit pas).
    const satures = regles.etablissements.map((d) => etat.agents[d.id]).filter((a) => a && a.produit === p && a.statut === 'actif' && !a.projet && (a.joursSature || 0) >= P.extensionJours && a.genre !== 'centrale'
      && !((a.joursPerte || 0) > 0) && a.margeLisse !== undefined && a.margeLisse >= P.extensionMargeMin);
    let fait = false;
    for (const a of satures) {
      const soc = etat.societes.liste[a.societe];
      if (!soc || soc.statut !== 'active' || !societeEligible(ctx, soc, p)) continue;
      if (lancerExtension(ctx, a, regles.pnjParId[a.id], soc)) { fait = true; break; }
    }
    // 2. Sinon, un nouveau site, bâti par la société éligible la plus « prête » (rotation).
    if (!fait) {
      const n = socs.length;
      for (let i = 0; i < n && !fait; i++) {
        const soc = socs[(etat.societes.curseur + i) % n];
        if (!societeEligible(ctx, soc, p)) continue;
        // Un nouveau site seulement si le produit est TOUJOURS tendu après les projets déjà lancés.
        if (lancerNouveauSite(ctx, soc, p)) { fait = true; etat.societes.curseur = (etat.societes.curseur + i + 1) % n; }
      }
    }
    if (fait) {
      etat.societes.dernierProjet = etat.societes.dernierProjet || {};
      etat.societes.dernierProjet[p] = t;
    }
  }
}

// --- Voisins : réaction à l'arrivée d'un concurrent ---

function rivauxPresents(etat, regles) {
  // Sites des entreprises (joueurs et concurrents PNJ) qui produisent, par ville|produit.
  const res = {};
  for (const s of Object.values(etat.sites)) {
    if (s.statut === 'chantier' || s.statut === 'construction') continue;
    const type = regles.siteParId[s.type];
    const rec = type && type.recette ? regles.recetteParId[type.recette] : null;
    if (!rec) continue;
    res[`${s.ville}|${rec.sortie}`] = (res[`${s.ville}|${rec.sortie}`] || 0) + 1;
  }
  return res;
}

function reagirAuxVoisins(ctx) {
  const { etat, regles, t } = ctx;
  const P = regles.parametres.pnj;
  const presents = rivauxPresents(etat, regles);
  for (const soc of Object.values(etat.societes.liste)) {
    if (soc.statut !== 'active' || soc.transport) continue;
    // Oubli des vieux rivaux.
    for (const [cle, r] of Object.entries(soc.rivaux)) if (t - r.t > P.oubliRivalJours * J || !presents[cle]) delete soc.rivaux[cle];
    const tp = temperamentDe(regles, soc);
    for (const id of soc.sites) {
      const a = etat.agents[id];
      if (!a || a.statut !== 'actif') continue;
      const cle = `${a.ville}|${a.produit}`;
      if (!presents[cle] || soc.rivaux[cle]) continue;
      soc.rivaux[cle] = { t, ville: a.ville, produit: a.produit, reaction: tp.reaction.type };
      const R = tp.reaction;
      const villeNom = regles.villeParId[a.ville].nom;
      const produitNom = regles.ressourceParId[a.produit].nom.toLowerCase();
      if (R.type === 'baisse') {
        a.baisse = { taux: R.baisse, jusquaT: t + R.dureeJours * J, plancher: R.plancher };
        noter(ctx, soc, `Un nouveau concurrent s'installe à ${villeNom} sur ${produitNom} : ${soc.nom} baisse ses prix de ${Math.round(R.baisse * 100)} % pendant ${R.dureeJours} jours.`);
      } else if (R.type === 'ailleurs') {
        soc.evite[a.ville] = t + P.oubliRivalJours * J;
        noter(ctx, soc, `Un concurrent s'installe à ${villeNom} sur ${produitNom} : ${soc.nom} cherche un autre marché pour ses prochains projets.`);
      } else if (R.type === 'alliance') {
        const alliee = Object.values(etat.societes.liste).find((s) => s.id !== soc.id && s.statut === 'active' && !s.transport && !soc.allies.includes(s.id) && s.sites.some((x) => etat.agents[x] && regles.distances[a.ville][etat.agents[x].ville] <= P.rayonAllianceKm));
        if (alliee) {
          soc.allies.push(alliee.id);
          alliee.allies.push(soc.id);
          a.prixAmi = P.prixAmi;
          noter(ctx, soc, `Un concurrent s'installe à ${villeNom} : ${soc.nom} s'allie à ${alliee.nom} (achats préférentiels entre voisins, prix d'ami de −1,5 %).`, { titre: `${soc.nom} et ${alliee.nom} s'allient`, texte: `Face à un nouveau concurrent à ${villeNom}, deux sociétés voisines se serrent les coudes.`, ville: a.ville });
        }
      } else if (R.type === 'stock') {
        a.stockJusquaT = t + P.reactionStockJours * J;
        noter(ctx, soc, `Un concurrent s'installe à ${villeNom} sur ${produitNom} : ${soc.nom} garde ses prix et constitue du stock.`);
      }
    }
  }
}

// --- Cycle de vie des sites fermés ---

function cycleDesSitesFermes(ctx) {
  const { etat, regles, t } = ctx;
  const P = regles.parametres.pnj;
  for (const def of [...regles.etablissements]) {
    const a = etat.agents[def.id];
    if (!a) continue;
    if (a.statut === 'liquidation' && (t - a.fermeT >= P.liquidationJours * J || !sites.resteStock(a))) abandonnerSite(ctx, a, def);
    else if (a.statut === 'abandonne') {
      // Une société intéressée (tension sur ce produit) peut racheter le site.
      if (valeurPlaceReprise(ctx, a, def)) {
        const candidats = Object.values(etat.societes.liste).filter((s) => s.statut === 'active' && !s.transport && s.id !== a.societe && (!temperamentDe(regles, s).specialiste || s.sites.some((x) => etat.agents[x] && etat.agents[x].produit === a.produit))).sort((x, y) => x.id.localeCompare(y.id));
        for (const s of candidats) {
          const tp = temperamentDe(regles, s);
          if (tp.rayonKm && regles.distances[s.ville][a.ville] > tp.rayonKm) continue;
          if (t - a.abandonT < 2 * J) break; // les joueurs ont d'abord quelques jours pour se décider
          if (reprendreSite(ctx, a, def, s)) break;
        }
      }
      if (a.statut === 'abandonne' && t - a.abandonT >= P.offreSiteJours * J) demolirSite(ctx, a, def);
    }
  }
}

function fermetures(ctx) {
  const { etat, regles } = ctx;
  const P = regles.parametres.pnj;
  for (const def of [...regles.etablissements]) {
    const a = etat.agents[def.id];
    if (!a || a.statut !== 'actif' || a.genre === 'centrale') continue;
    const soc = etat.societes.liste[a.societe];
    if (!soc) continue;
    const tp = temperamentDe(regles, soc);
    const cible = Math.max(1, Math.round(def.tresorerieCible * sites.echelle(a)));
    if ((a.joursPerte || 0) >= tp.patienceJours) fermerSite(ctx, a, def, `elle perd de l'argent depuis ${a.joursPerte} jours`);
    else if ((a.recapCumul || 0) > P.recapitalisationsMax * cible && (a.margeLisse || 0) < 0) fermerSite(ctx, a, def, 'les habitants ne veulent plus la renflouer');
  }
}

/** Revue quotidienne des sociétés (appelée à heureRevue). */
function revueQuotidienne(ctx) {
  majTension(ctx);
  majResultats(ctx);
  fermetures(ctx);
  cycleDesSitesFermes(ctx);
  reagirAuxVoisins(ctx);
  investir(ctx);
}

module.exports = {
  creerSocietes, reglesDuMonde, revueQuotidienne, retirerSiteVendu,
  // exposés pour les tests
  societeEligible, investir, fermerSite, reprendreSite, zoneDisponible, margeAttendue, valeurPlaceReprise,
};
