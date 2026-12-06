'use strict';
/*
 * Joueurs-robots — VIABILITÉ d'un site de producteur dans une ville, calculée À PARTIR DES RÈGLES,
 * avant de lancer le robot (tour d'équilibrage n° 2).
 *
 * Question posée : un joueur compétent peut-il faire tourner ce site ici ?
 *   1. Le site doit pouvoir s'y installer (ressource naturelle : implantation.si).
 *   2. Chaque intrant doit être disponible : soit vendu dans la ville (un établissement PNJ le produit,
 *      un négociant l'y amène, un port l'importe), soit amené par la route depuis la ville la plus
 *      proche qui le vend, avec un véhicule loué le temps du trajet (comme le fait le robot producteur).
 *   3. Aux prix de départ des règles (server/derivation.js), le résultat d'une journée — ventes moins
 *      intrants (transport compris), électricité, salaires et loyer — doit être positif.
 * Si un intrant manque dans la ville et que le faire venir coûte plus que la marge, la case est
 * « non viable » : un joueur compétent ne s'installerait pas là. Le banc ne lance pas le robot et la
 * case est exclue des objectifs (la raison est écrite dans le rapport).
 *
 * Les mêmes calculs servent au robot (approvisionnement par la route) : voir metiers.js.
 */
const { siteImplantable } = require('../regles');
const { prixEmplacement } = require('../moteur/immobilier');
const { dureeTrajet } = require('../moteur/transport');

// Réglages du robot (ce ne sont pas des règles du jeu) : un ravitaillement par la route.
const RAVITAILLEMENT = {
  joursStock: 7, // un trajet rapporte au plus 7 jours de consommation...
  joursStockPerissable: 1, // ... 1 jour seulement pour une marchandise qui se perd vite
  pertesPerissable: 0.05, // « se perd vite » : plus de 5 % de pertes par jour
  rayonKm: 700, // on ne va pas chercher un intrant à plus de 700 km
  attenteAchatH: 6, // le temps d'acheter sur place (compté dans la location)
  partStockageSite: 0.5, // un chargement occupe au plus la moitié du stockage du site
};

/** Le produit est-il vendu dans la ville au départ (PNJ producteur, négociant ou port) ? */
function disponibleDansVille(R, ville, produit) {
  if ((R.producteursParVille[ville] || []).some((e) => e.produit === produit)) return true;
  if ((R.distributeursParVille[ville] || []).some((d) => d.produit === produit)) return true;
  const d = R.douaneParVille[ville];
  return Boolean(d && d.imports && d.imports[produit] && d.imports[produit].masse > 0);
}

/** Quelqu'un achète-t-il ce produit dans la ville au départ (demande locale, négociant d'ailleurs, exportation) ? */
function acheteurDansVille(R, ville, produit) {
  if ((R.demandeJour[ville][produit] || 0) > 0) return true;
  if (R.distributeurs.some((d) => d.produit === produit && d.sources.some((s) => s.ville === ville))) return true;
  const d = R.douaneParVille[ville];
  return Boolean(d && d.exports && d.exports[produit]);
}

/**
 * Meilleur moyen d'amener `parJour` unités de `produit` jusqu'à `ville` (site de type `site`) :
 * la ville source la plus proche, le véhicule le moins cher à l'unité. Retourne
 * { source, km, vehicule, lot (unités entières), heures (aller-retour et achat), coutTrajet, coutUnitaire, joursLocation, coutJour } ou null.
 */
function meilleurRavitaillement(R, ville, produit, parJour, site, prix = R.prixDepart) {
  const res = R.ressourceParId[produit];
  const sources = R.villes.map((v) => v.id).filter((v) => v !== ville && disponibleDansVille(R, v, produit) && R.distances[ville][v] <= RAVITAILLEMENT.rayonKm)
    .sort((a, b) => R.distances[ville][a] - R.distances[ville][b]);
  if (!sources.length) return null;
  const source = sources[0];
  const km = R.distances[ville][source];
  const perissable = (res.pertesParJour || 0) > RAVITAILLEMENT.pertesPerissable;
  const jours = perissable ? RAVITAILLEMENT.joursStockPerissable : RAVITAILLEMENT.joursStock;
  const carburant = (prix[ville] && prix[ville].carburant) || 0;
  let meilleur = null;
  for (const v of R.vehicules) {
    if (!v.conditionnements.includes(res.conditionnement)) continue;
    const parCharge = Math.min(v.chargeT / res.poidsT, v.volumeM3 / res.volumeM3, (site.stockageM3 * RAVITAILLEMENT.partStockageSite) / res.volumeM3);
    if (parCharge < 1) continue; // on achète par unités entières
    const lot = Math.max(1, Math.floor(Math.min(parCharge, parJour * jours)));
    const heures = 2 * dureeTrajet(R, v.id, km).heures + RAVITAILLEMENT.attenteAchatH;
    const joursLocation = Math.ceil(heures / 24);
    const coutTrajet = joursLocation * (v.locationJour + v.chauffeurJour) + 2 * km * (v.consoHL100 / 100 * carburant + v.entretienKm);
    // Un trajet tous les lot / parJour jours.
    const trajetsParJour = parJour / lot;
    const c = { source, km, vehicule: v.id, lot, heures, coutTrajet, coutUnitaire: coutTrajet / lot, joursLocation, coutJour: coutTrajet * trajetsParJour, perissable };
    if (!meilleur || c.coutUnitaire < meilleur.coutUnitaire) meilleur = c;
  }
  return meilleur;
}

/**
 * Viabilité d'un site `typeId` à `ville`, aux prix de départ, avec `partEffectif` de l'effectif maximum.
 * Retourne { viable, raison, resultatJour, intrantsDistants: [{ produit, source, km, vehicule, coutJour }] }.
 */
function viabiliteSite(R, typeId, ville, partEffectif) {
  const type = R.siteParId[typeId];
  const v = R.villeParId[ville];
  if (!siteImplantable(type, v)) return { viable: false, raison: `ressource naturelle absente (il faut l'atout « ${type.implantation.si} »)`, intrantsDistants: [] };
  const rec = R.recetteParId[type.recette];
  const prix = R.prixDepart[ville];
  const taxe = R.parametres.argent.taxeTransaction;
  const employes = Math.max(1, Math.round(type.employesMax * partEffectif));
  const parJour = type.capaciteJour * employes / type.employesMax;
  const centrale = R.ressourceParId[rec.sortie].conditionnement === 'reseau';
  if (centrale) return { viable: true, raison: null, intrantsDistants: [] }; // une centrale vend au réseau, sans intrant acheté
  // Il faut un acheteur sur place (tour d'équilibrage n° 3) : habitants ou établissements de la ville, un
  // négociant d'une autre ville qui vient s'y fournir, ou un port qui l'exporte. Sinon le site produit dans
  // le vide (la cartonnerie de Marseille du tour 2 a stocké ses emballages jusqu'à la liquidation).
  if (!acheteurDansVille(R, ville, rec.sortie)) return { viable: false, raison: `personne n'achète ${R.ressourceParId[rec.sortie].nom.toLowerCase()} à ${v.nom} (ni habitants, ni établissements, ni négociant d'une autre ville, ni exportation) : il faudrait tout vendre ailleurs`, intrantsDistants: [] };
  let couts = parJour * ((rec.electriciteKWh || 0) * (prix.electricite || 0) / 1000 + (rec.taxeParUnite || 0));
  couts += employes * R.parametres.entreprises.salaireJourEmploye + prixEmplacement(R, v, type.emplacement, 1).loyerJour;
  const distants = [];
  for (const [e, qe] of Object.entries(rec.entrees)) {
    if (disponibleDansVille(R, ville, e)) { couts += qe * parJour * (prix[e] || 0) * (1 + taxe); continue; }
    const r = meilleurRavitaillement(R, ville, e, qe * parJour, type);
    if (!r) return { viable: false, raison: `${R.ressourceParId[e].nom.toLowerCase()} absent de la ville et d'aucune ville à moins de ${RAVITAILLEMENT.rayonKm} km`, intrantsDistants: distants };
    couts += qe * parJour * R.prixDepart[r.source][e] * (1 + taxe) + r.coutJour;
    distants.push({ produit: e, source: r.source, km: r.km, vehicule: r.vehicule, lot: r.lot, heures: r.heures, perissable: r.perissable, coutJour: Math.round(r.coutJour) });
  }
  const resultatJour = Math.round(parJour * (prix[rec.sortie] || 0) * (1 - taxe) - couts);
  if (distants.length && resultatJour < 0) {
    const d = distants.map((x) => `${R.ressourceParId[x.produit].nom.toLowerCase()} absent de ${v.nom}, à faire venir de ${R.villeParId[x.source].nom} (${x.km} km, ${x.vehicule}, ${Math.round(x.coutJour / 100)} €/jour de transport)`).join(' ; ');
    return { viable: false, raison: `${d} : résultat estimé ${Math.round(resultatJour / 100)} €/jour aux prix de départ`, resultatJour, intrantsDistants: distants };
  }
  return { viable: true, raison: null, resultatJour, intrantsDistants: distants };
}

module.exports = { RAVITAILLEMENT, disponibleDansVille, acheteurDansVille, meilleurRavitaillement, viabiliteSite };
