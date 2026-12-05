'use strict';
/*
 * Entreprises PNJ concurrentes : le monde ne reste pas immobile.
 *
 * Des « investisseurs locaux » (les habitants d'une ville) regardent une fois par jour où la marge
 * est bonne. Quand elle dépasse concurrents.margeMin, ils fondent une entreprise, louent un
 * emplacement, aménagent un site, recrutent et posent deux règles automatiques (acheter les
 * intrants, écouler la production). Quand l'affaire perd de l'argent, ils se retirent : la
 * société est fermée par la procédure normale de liquidation (liquidation.js).
 *
 * Une entreprise PNJ est une entreprise comme celle d'un joueur (type « entreprise ») : mêmes
 * fonctions pour louer, construire, recruter, acheter et vendre, même plafond anti-accaparement,
 * même comptabilité, même cessation d'activité. Seules différences :
 *   - son capital vient des habitants de sa ville (transfert « capital_concurrents », tracé) ;
 *   - ses bénéfices au-delà du capital leur reviennent (dividendes) ;
 *   - elle n'a pas de compte joueur : compteId négatif (-1, -2...) ; elle ne reçoit pas de
 *     notification et aucun joueur ne peut agir sur elle.
 *
 * Pour occuper le terrain sans écraser les joueurs : au plus concurrents.max dans le monde,
 * maxParVille par ville, une création au plus tous les joursEntreCreations jours, jamais le
 * dernier emplacement libre (emplacementsLibresMin), effectif limité (partEffectifMax), et rien
 * pendant la période calme d'un monde neuf (evenements.joursCalmeDebut).
 */
const argent = require('./argent');
const reseau = require('./reseau');
const compta = require('./compta');
const E = require('./entreprises');
const immobilier = require('./immobilier');
const production = require('./production');
const automatisation = require('./automatisation');
const ordres = require('./ordres');
const aleatoire = require('../aleatoire');
const evenements = require('./evenements');
const { heureLocale } = require('../temps-paris');
const { J } = require('../constantes');


function liste(etat) {
  return etat.idsEntreprises.map((id) => etat.agents[id]).filter((e) => e && e.concurrent);
}

// Prix de référence d'un produit dans une ville : dernier cours, sinon meilleure offre.
function prixRef(etat, ville, produit, sens) {
  const m = etat.marches[ordres.cleMarche(ville, produit)];
  if (!m) return null;
  if (m.dernierPrix) return m.dernierPrix;
  const o = sens === 'achat' ? m.ventes[0] : m.achats[0];
  return o ? o.prix : null;
}

function emplacementsLibres(etat, ville, taille) {
  return Object.values(etat.emplacements).filter((e) => e.ville === ville && e.taille === taille && !e.ent)
    .sort((a, b) => a.loyerJour - b.loyerJour);
}

/**
 * Marge estimée d'un site de ce type dans cette ville, à l'effectif PNJ et aux prix du moment.
 * Retourne null si l'implantation est impossible ou les prix inconnus.
 */
function estimer(ctx, ville, typeId) {
  const { etat, regles } = ctx;
  const C = regles.parametres.concurrents;
  const P = regles.parametres;
  const type = regles.siteParId[typeId];
  if (!type || !type.recette) return null;
  const v = regles.villeParId[ville];
  if (type.implantation && type.implantation.si && !v.tags.includes(type.implantation.si)) return null;
  const rec = regles.recetteParId[type.recette];
  // Une centrale (P4) ne vend pas au carnet : le réseau lui paie le prix de gros, et elle ne
  // produit qu'avec le soleil (ou l'eau) : sa production moyenne suit son profil horaire.
  const centrale = regles.ressourceParId[rec.sortie].conditionnement === 'reseau';
  const prixSortie = centrale ? (etat.reseau ? etat.reseau.prixGros : null) : prixRef(etat, ville, rec.sortie, 'vente');
  if (!prixSortie) return null;
  const employes = Math.max(1, Math.floor(type.employesMax * C.partEffectifMax));
  let parJour = type.capaciteJour * (employes / type.employesMax);
  if (centrale && rec.profilCapacite) {
    const profil = regles.profilsHoraires[rec.profilCapacite];
    parJour *= profil.reduce((a, b) => a + b, 0) / profil.length;
  }
  let intrants = 0;
  for (const [e, qe] of Object.entries(rec.entrees || {})) {
    const p = prixRef(etat, ville, e, 'achat');
    if (!p) return null;
    intrants += qe * p * (1 + P.argent.taxeTransaction);
  }
  const libres = emplacementsLibres(etat, ville, type.emplacement);
  if (!libres.length) return null;
  const loyer = libres[0].loyerJour;
  const fixesJour = employes * P.entreprises.salaireJourEmploye + loyer;
  // Électricité (P4) : au prix rendu du réseau.
  const electricite = (type.electriciteKWh || 0) / 1000 * (etat.reseau ? reseau.prixDetailVille(regles, etat, ville) : 0);
  // Matériaux du chantier (P4), au prix du marché de la ville.
  let materiaux = 0;
  for (const [m, q] of Object.entries(type.construction.materiaux || {})) {
    const p = prixRef(etat, ville, m, 'achat');
    if (!p) return null;
    materiaux += q * p * (1 + P.argent.taxeTransaction);
  }
  const variable = intrants + electricite + (rec.taxeParUnite || 0);
  const coutUnitaire = variable + fixesJour / parJour;
  const recette = prixSortie * (centrale ? 1 : 1 - P.argent.taxeTransaction);
  return {
    ville, type: typeId, rec, employes, parJour, prixSortie, coutUnitaire, intrants,
    marge: (recette - coutUnitaire) / recette,
    besoinCapital: Math.round(type.construction.cout + materiaux + C.joursCapital * (variable * parJour + fixesJour)),
    libres: libres.length,
  };
}

function nomConcurrent(ctx) {
  const { etat, regles } = ctx;
  const formes = regles.actus.formesConcurrents || ['Société'];
  const noms = regles.actus.nomsConcurrents || ['Dupont'];
  for (let i = 0; i < 20; i += 1) {
    const forme = formes[Math.floor(aleatoire.suivant(etat, 'rngEvenements') * formes.length)];
    const nom = noms[Math.floor(aleatoire.suivant(etat, 'rngEvenements') * noms.length)];
    const complet = `${forme} ${nom}`;
    if (!Object.values(etat.agents).some((a) => a.type === 'entreprise' && a.nom.toLowerCase() === complet.toLowerCase())) return complet;
  }
  return `Société n°${etat.concurrents.seq + 1}`;
}

// Le meilleur projet possible (ville imposée ou non), ou null.
function meilleurProjet(ctx, villeImposee = null) {
  const { etat, regles } = ctx;
  const C = regles.parametres.concurrents;
  const parVille = {};
  const parType = {};
  for (const c of liste(etat)) {
    parVille[c.siege] = (parVille[c.siege] || 0) + 1;
    const s = etat.sites[c.sites[0]];
    if (s) parType[s.type] = (parType[s.type] || 0) + 1;
  }
  let meilleur = null;
  const villes = villeImposee ? [regles.villeParId[villeImposee]] : regles.villes;
  for (const v of villes) {
    if (!v || (parVille[v.id] || 0) >= C.maxParVille) continue;
    const pop = etat.agents[`pop:${v.id}`];
    for (const typeId of C.typesSites) {
      if ((parType[typeId] || 0) >= (C.maxParType || Infinity)) continue;
      const est = estimer(ctx, v.id, typeId);
      if (!est || est.libres < C.emplacementsLibresMin + 1) continue;
      if (est.besoinCapital > C.partEpargneMax * Math.max(0, pop.argent - pop.argentEngage)) continue;
      // Main-d'œuvre disponible dans la ville.
      if (production.employesVille(etat, v.id) + est.employes > production.maxEmployesVille(regles, v.id)) continue;
      if (est.marge < C.margeMin) continue;
      if (!meilleur || est.marge > meilleur.marge) meilleur = est;
    }
  }
  return meilleur;
}

/**
 * Fonde une entreprise PNJ (dans `ville` si elle est donnée, sinon là où la marge est la meilleure).
 * Retourne l'entreprise, ou null si aucun projet ne tient la route.
 */
function ouvrir(ctx, ville = null) {
  const { etat, regles, t } = ctx;
  const C = regles.parametres.concurrents;
  if (liste(etat).length >= C.max) return null;
  const projet = meilleurProjet(ctx, ville);
  if (!projet) return null;
  const pop = etat.agents[`pop:${projet.ville}`];
  etat.concurrents.seq += 1;
  etat.seq.entreprise += 1;
  const id = `e:${etat.seq.entreprise}`;
  const ent = {
    id, type: 'entreprise', compteId: -etat.concurrents.seq, concurrent: true, proprietaire: pop.id,
    nom: nomConcurrent(ctx), siege: projet.ville, creeLe: t,
    argent: 0, argentEngage: 0, decouvertMax: 0, stocks: {}, engages: {}, ordres: {},
    statut: 'active', cessationDepuis: null,
    sites: [], vehicules: [], emplacements: [], regles: [],
    achatsJour: {}, restes: {}, alertes: {}, historique: [],
    compta: compta.creerCompta(etat.flux.jour),
  };
  etat.agents[id] = ent;
  etat.idsEntreprises.push(id);
  argent.transferer(etat, pop, ent, projet.besoinCapital, 'capital_concurrents');
  compta.apporterCapital(ent, projet.besoinCapital, t);
  E.majDecouvert(regles, ent);
  // Les mêmes gestes qu'un joueur : louer, aménager, recruter, poser des règles.
  const emp = emplacementsLibres(etat, projet.ville, regles.siteParId[projet.type].emplacement)[0];
  immobilier.acquerir(ctx, ent, emp.id, 'location');
  const site = immobilier.construire(ctx, ent, emp.id, projet.type, null);
  production.definirEmployes(ctx, ent, site, projet.employes);
  // P4 : d'abord le chantier (acheter les matériaux, livrés sur place), ensuite la production.
  ent.reglesProduction = { employes: projet.employes, parJour: projet.parJour };
  if (site.statut === 'chantier') {
    for (const [m, q] of Object.entries(regles.siteParId[projet.type].construction.materiaux || {})) {
      automatisation.ajouterRegle(ctx, ent, { type: 'achat', produit: m, lieu: site.id, stockCible: q, prix: 1 });
    }
  } else {
    poserReglesProduction(ctx, ent, site);
  }
  ajusterPrix(ctx, ent);
  ent.projet = { marge: projet.marge, coutUnitaire: Math.round(projet.coutUnitaire) };
  etat.concurrents.derniereCreationT = t;
  const nomV = regles.villeParId[projet.ville].nom;
  ctx.actu({
    type: 'concurrent', ville: projet.ville, produit: projet.rec.sortie, lien: `#/profil/${id}`,
    titre: `${ent.nom} s'installe à ${nomV}`,
    texte: `Des investisseurs de ${nomV} ouvrent une ${regles.siteParId[projet.type].nom.toLowerCase()} (marge espérée ${Math.round(projet.marge * 100)} %). Ils vendront leur ${regles.ressourceParId[projet.rec.sortie].nom.toLowerCase()} sur le marché local à partir de ${regles.siteParId[projet.type].construction.heures} h.`,
  });
  return ent;
}

// Règles de production d'un concurrent : acheter les intrants, écouler la production.
function poserReglesProduction(ctx, ent, site) {
  const { regles } = ctx;
  const rec = regles.recetteParId[regles.siteParId[site.type].recette];
  for (const r of [...ent.regles]) automatisation.supprimerRegle(ctx, ent, r.id);
  for (const [e, qe] of Object.entries(rec.entrees || {})) {
    automatisation.ajouterRegle(ctx, ent, { type: 'achat', produit: e, lieu: site.id, stockCible: Math.ceil(qe * ent.reglesProduction.parJour), prix: 1 });
  }
  automatisation.ajouterRegle(ctx, ent, { type: 'vente', produit: rec.sortie, lieu: site.id, stockMin: 0, mode: 'aligne', prix: 1 });
  ent.reglesProduction.posees = true;
  ajusterPrix(ctx, ent);
}

/*
 * Prix des règles d'un concurrent, revus chaque jour : il achète ses intrants jusqu'à
 * margePrixAchat au-dessus du cours, et ne vend jamais sous son coût de revient + margePrixVente.
 */
function ajusterPrix(ctx, ent) {
  const { etat, regles } = ctx;
  const C = regles.parametres.concurrents;
  const site = etat.sites[ent.sites[0]];
  if (!site) return;
  const est = estimer(ctx, site.ville, site.type);
  for (const r of ent.regles) {
    if (r.type === 'achat') {
      const p = prixRef(etat, site.ville, r.produit, 'achat');
      if (p) r.prix = Math.max(1, Math.round(p * (1 + C.margePrixAchat)));
    } else if (r.type === 'vente' && est) {
      // Coût de revient complet, sans le loyer de l'emplacement libre le moins cher (le sien est déjà payé).
      r.prix = Math.max(1, Math.round(est.coutUnitaire * (1 + C.margePrixVente)));
    }
  }
}

/** Bilan quotidien : prix, dividendes aux habitants, retrait si l'affaire perd trop. */
function revue(ctx, ent) {
  const { etat, regles, t } = ctx;
  const C = regles.parametres.concurrents;
  if (ent.statut !== 'active') return;
  ajusterPrix(ctx, ent);
  const pop = etat.agents[ent.proprietaire];
  // Dividendes : ce qui dépasse tresorerieGardeeCapital × le capital revient aux habitants.
  const surplus = ent.argent - ent.argentEngage - Math.round(C.tresorerieGardeeCapital * ent.compta.capital);
  if (surplus > 0 && pop) {
    argent.transferer(etat, ent, pop, surplus, 'dividendes_concurrents');
    compta.verserDividende(ent, surplus, t);
  }
  if (t - ent.creeLe < C.joursAvantBilan * J) return;
  const recents = (ent.historique || []).slice(-C.joursPertesBilan);
  const res = recents.reduce((s, x) => s + x.res, 0);
  if (res < C.seuilRetrait * ent.compta.capital) {
    ent.retrait = true;
    // (chargé ici : liquidation.js dépend lui-même de modules qui dépendent de celui-ci)
    require('./liquidation').demander(ctx, ent, 'retrait');
    ctx.actu({
      type: 'concurrent', ville: ent.siege, lien: `#/profil/${ent.id}`,
      titre: `${ent.nom} jette l'éponge à ${regles.villeParId[ent.siege].nom}`,
      texte: `Avec ${Math.round(-res / 100).toLocaleString('fr-FR')} € de pertes en deux semaines, les investisseurs ferment l'entreprise. Ses stocks seront vendus et son emplacement rendu.`,
    });
  }
}

/** Une fois par heure : revue des concurrents et, à l'heure d'examen, création éventuelle. */
function pasHoraire(ctx) {
  const { etat, regles, t } = ctx;
  const C = regles.parametres.concurrents;
  // Chantier terminé : on passe des règles « matériaux » aux règles de production.
  for (const ent of liste(etat)) {
    const site = etat.sites[ent.sites[0]];
    if (site && ent.reglesProduction && !ent.reglesProduction.posees && site.statut !== 'chantier' && ent.statut === 'active') poserReglesProduction(ctx, ent, site);
  }
  if (heureLocale(t, regles.parametres.temps.fuseau).heure !== C.heureExamen) return;
  for (const ent of liste(etat)) revue(ctx, ent);
  if (C.max <= 0 || evenements.calme(ctx)) return;
  if (etat.concurrents.derniereCreationT !== null && t - etat.concurrents.derniereCreationT < C.joursEntreCreations * J) return;
  ouvrir(ctx);
}

module.exports = { liste, estimer, ouvrir, pasHoraire, meilleurProjet };
