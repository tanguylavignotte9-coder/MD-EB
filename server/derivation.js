'use strict';
/*
 * Dérivation du monde PNJ (P4) : à partir des fichiers de regles/, on calcule
 *
 *  1. les ÉTABLISSEMENTS PNJ : fermes, usines, centrales du « socle » de chaque ville (villes.json),
 *     plus une boulangerie et une centrale à béton dans chaque ville (recettes « partout ») ;
 *  2. leur production journalière : la demande NATIONALE de chaque produit (habitants + intrants des
 *     autres établissements), répartie entre ses établissements au prorata de leur poids. On part des
 *     produits finis et on remonte les filières (de l'aval vers l'amont) ;
 *  3. les NÉGOCIANTS PNJ : dans chaque ville qui consomme plus d'un produit qu'elle n'en produit,
 *     un négociant l'achète dans les villes excédentaires (ou un port) et le fait transporter ;
 *  4. les PORTS et POSTES FRONTIÈRE (douanes) : importations (pétrole, charbon, uranium, minerai...)
 *     et exportations, au prix mondial ;
 *  5. les TRANSPORTEURS PNJ (un par ville) et le RÉSEAU électrique ;
 *  6. un prix de départ par ville et par produit, pour amorcer les marchés.
 *
 * Tout est calculé une fois au chargement des règles : rien ici ne dépend de la partie en cours.
 * Ajouter une ville ou un produit = modifier les fichiers JSON ; ce module s'adapte.
 */

const { EPS, TOLERANCE_RELATIVE } = require('./constantes');
function erreur(message) {
  throw new Error(`Règles invalides : ${message}`);
}

// Villes d'import ou d'export d'un produit : 'port', 'frontiere' ou des identifiants de villes.
function villesCommerce(r, liste) {
  const X = r.parametres.exterieur;
  const res = new Set();
  for (const x of liste || []) {
    if (x === 'port') for (const v of X.villesPorts) res.add(v);
    else if (x === 'frontiere') for (const v of X.villesFrontieres) res.add(v);
    else res.add(x);
  }
  for (const v of res) if (!r.villeParId[v]) erreur(`ville de commerce extérieur inconnue « ${v} »`);
  return [...res];
}

// Type de véhicule qu'utilisent les transporteurs PNJ pour un produit (selon son conditionnement).
function vehiculePnj(r, produit) {
  const p = r.ressourceParId[produit];
  return r.vehiculeParId[r.parametres.transporteursPnj.vehiculeParConditionnement[p.conditionnement]] || null;
}

// Nombre d'unités d'un produit qui tiennent dans un véhicule (poids ET volume).
function unitesParVehicule(r, type, produit) {
  const p = r.ressourceParId[produit];
  return Math.min(type.chargeT / p.poidsT, type.volumeM3 / p.volumeM3);
}

/*
 * Coût de transport d'une unité sur `km` kilomètres, par camion complet, au tarif de la bourse de fret
 * (c'est ce que paie un négociant PNJ). Centimes par unité.
 */
function fretUnitaire(r, produit, km) {
  if (km <= 0) return 0;
  const type = vehiculePnj(r, produit);
  if (!type) return 0;
  const F = r.parametres.fret;
  const u = unitesParVehicule(r, type, produit);
  const tonnes = u * r.ressourceParId[produit].poidsT;
  const total = F.fixe + (F.tarifTkmBase + F.tarifTkmPetitsLots / (tonnes + 1)) * tonnes * km;
  return total / u;
}


/*
 * Coût d'une unité transportée par CONVOI, camion complet, de `de` à `vers` : le coût de revient du
 * transporteur de la ville de départ (fret.coutRevientLot : carburant, chauffeur, camion, entretien,
 * aller et retour), c'est-à-dire ce que paie un comptoir de négoce quand personne ne prend son lot plus
 * tôt (plafond de l'enchère). Carburant au prix `prixCarburant`, ou à celui du marché si `etat` est donné.
 * Centimes par unité. (Avant le patch « immersion et négoce », le prix de départ comptait le barème de
 * la bourse de fret, en moyenne 16 % plus bas : les comptoirs vendaient à perte.)
 */
function fretConvoiUnitaire(r, produit, de, vers, prixCarburant, etat = null) {
  if (de === vers) return 0;
  const type = vehiculePnj(r, produit);
  if (!type) return 0;
  const p = r.ressourceParId[produit];
  const u = Math.max(1, Math.floor(unitesParVehicule(r, type, produit)));
  const cr = require('./moteur/fret').coutRevientLot(r, etat, de, vers, produit, u * p.poidsT, u * p.volumeM3, etat ? null : prixCarburant);
  return cr.total / u;
}

/*
 * Coût de revient d'une unité aux prix de départ (salaires + intrants + électricité + taxe), centimes.
 * Sert à dimensionner la trésorerie d'un établissement PNJ, au départ du monde comme pour un
 * établissement créé en cours de partie (P5).
 */
function coutRecetteDepart(r, rec, ville) {
  const prix = r.prixDepart;
  let c = rec.salaireParUnite + (rec.taxeParUnite || 0);
  for (const [i, q] of Object.entries(rec.entrees)) c += q * prix[ville][i];
  if (rec.electriciteKWh) c += rec.electriciteKWh / 1000 * prix[ville].electricite;
  return c;
}

/*
 * Facteurs du prix d'un emplacement (immobilier.json) : taille de la ville, revenu, et une petite
 * variation propre à l'emplacement n° `numero` (sans numéro : la variation MOYENNE, celle d'un
 * emplacement « type » de la ville). Partagé par l'immobilier des joueurs et le loyer des PNJ.
 */
function facteursEmplacement(r, ville, numero = null) {
  const I = r.parametres.immobilier;
  const taille = (ville.population / I.populationReference) ** I.exposantTaille;
  const variation = numero === null ? I.variationMin + I.variationAmplitude / 2 : I.variationMin + I.variationAmplitude * (((numero * 37) % 11) / 10);
  return { taille, revenu: ville.revenuRelatif, variation, total: taille * ville.revenuRelatif * variation };
}

/*
 * Charges fixes journalières d'un établissement de k « sites de joueur » de ce type, dans cette ville
 * (centimes par jour), avec les prix `prix` (prix[ville][produit]) pour les matériaux :
 *   - entretien : l'usure typique remise à neuf (matériaux et main-d'œuvre, usure.js) ;
 *   - frais : assurances, taxes locales (pnj.fraisFixesParJour de la valeur des travaux) ;
 *   - loyer (tour d'équilibrage n° 3) : k emplacements de la ville, au loyer d'un emplacement type
 *     (même prix qu'un joueur), versé aux habitants ;
 *   - amortissement (tour 3) : la valeur de construction (travaux + matériaux) de k sites, étalée sur la
 *     durée d'amortissement du type de site, comme pour un joueur. Ce n'est pas une dépense : c'est le
 *     capital à reconstituer, compté dans le coût de revient (donc dans le prix) ; l'argent ainsi gagné
 *     revient aux propriétaires (les habitants) en dividendes.
 * Avant le tour 3, les établissements PNJ ne payaient ni emplacement ni capital : un avantage sur les
 * joueurs (jusqu'à 13 % du prix de la betterave, 7 % de celui du bétail).
 */
function chargesFixesJour(r, site, villeId, k, prix) {
  const U = r.parametres.usure;
  const usureJour = (U.parJourRepos + U.parJourActivite * U.utilisationTypique) * site.usureFacteur;
  let remiseANeuf = site.construction.cout * U.coutPartConstruction;
  let valeur = site.construction.cout;
  for (const [m, q] of Object.entries(site.construction.materiaux || {})) {
    remiseANeuf += q * U.materiauxPartConstruction * prix[villeId][m];
    valeur += q * prix[villeId][m];
  }
  const emp = r.immobilier.emplacements[site.emplacement];
  return {
    entretien: k * usureJour * remiseANeuf,
    frais: k * site.construction.cout * r.parametres.pnj.fraisFixesParJour,
    loyer: k * emp.loyerJour * facteursEmplacement(r, r.villeParId[villeId]).total,
    amortissement: k * valeur / (site.amortissementAns * 365),
  };
}

/*
 * NÉGOCE (patch « immersion et négoce ») : chaque comptoir d'une entreprise de négoce (un produit
 * acheté ailleurs et revendu dans sa ville) a un vrai DÉPÔT : le plus petit type de site de
 * negoce.depots (une réserve en ville, sinon un entrepôt × k) qui contient son stock visé (stock de
 * ventes + ce qui se vendra pendant l'acheminement + un camion qui arrive), × negoce.margeCapacite.
 * Il paie les mêmes charges qu'un site de joueur : loyer, frais fixes, entretien de l'usure,
 * amortissement de la construction et électricité du stockage (au m³ occupé).
 */

/** Heures entre une commande et l'arrivée de la marchandise : regroupement en lot, bourse de fret, route. */
function delaiAcheminementH(r) {
  const D = r.parametres.distribution;
  return D.attenteMaxH + r.parametres.fretPnj.delaiPublicationH + D.acheminementMargeH;
}

/** Stock visé d'un comptoir qui vend `venteJour` unités par jour (au moins quelques unités). */
function stockCibleComptoir(r, venteJour) {
  const D = r.parametres.distribution;
  return Math.max(D.stockCibleMin, (venteJour / 24) * D.stockCibleHeures);
}

/** Le dépôt d'un comptoir : type de site, nombre k de sites de joueur équivalents, volume utile (m³). */
function depotComptoir(r, produit, venteJour) {
  const N = r.parametres.negoce;
  const p = r.ressourceParId[produit];
  const type = vehiculePnj(r, produit);
  const camion = type ? unitesParVehicule(r, type, produit) : 0;
  const unites = stockCibleComptoir(r, venteJour) + (venteJour / 24) * delaiAcheminementH(r) + camion;
  const volume = unites * p.volumeM3 * N.margeCapacite;
  const types = N.depots.map((id) => r.siteParId[id]);
  const site = types.find((s) => s.stockageM3 >= volume) || types[types.length - 1];
  return { site, k: Math.max(1, volume / site.stockageM3), volumeM3: volume };
}

/** Charges d'un comptoir par jour (centimes), avec leur total par unité vendue. */
function chargesComptoir(r, ville, produit, venteJour, prix, depotImpose = null) {
  const d = depotImpose ? { site: depotImpose.site, k: depotImpose.k, volumeM3: depotImpose.k * depotImpose.site.stockageM3 } : depotComptoir(r, produit, venteJour);
  const ch = chargesFixesJour(r, d.site, ville, d.k, prix);
  // Électricité du stockage : volume occupé en moyenne (le stock visé) × kWh par m³ et par jour.
  const occupe = stockCibleComptoir(r, venteJour) * r.ressourceParId[produit].volumeM3;
  ch.electricite = occupe * (d.site.electriciteKWhM3Jour || 0) / 1000 * prix[ville].electricite;
  const total = ch.entretien + ch.frais + ch.loyer + ch.amortissement + ch.electricite;
  return { ...d, ...ch, total, parUnite: venteJour > 0 ? total / venteJour : 0 };
}

// « de farine », « d'acier » : complément de nom d'un produit.
function deProduit(nom) {
  const n = nom.toLowerCase();
  return /^[aeiouyhéèêâîôû]/.test(n) ? `d'${n}` : `de ${n}`;
}

/*
 * Définition d'un comptoir de négoce : c = { ville, produit, demandeJour (ventes visées par jour),
 * sources [{ ville, km, fretUnitaire }], id (facultatif), depot (facultatif : { site, k }, un dépôt
 * existant qu'il reprend) }. Ses charges sont calculées aux prix de
 * départ du monde (comme un établissement) ; elles entrent dans son coût, donc dans son prix.
 */
function definirComptoir(r, c) {
  const D = r.parametres.distribution;
  const ch = chargesComptoir(r, c.ville, c.produit, c.demandeJour, r.prixDepart, c.depot || null);
  const parU = (x) => (c.demandeJour > 0 ? x / c.demandeJour : 0);
  return {
    id: c.id || `dist:${c.ville}:${c.produit}`, genre: 'distributeur', ville: c.ville, produit: c.produit,
    nom: `${ch.site.nom} ${deProduit(r.ressourceParId[c.produit].nom)} de ${r.villeParId[c.ville].nom}`,
    demandeJour: c.demandeJour, sources: c.sources,
    cibleStock: stockCibleComptoir(r, c.demandeJour),
    siteType: ch.site.id, k: ch.k, capaciteM3: ch.k * ch.site.stockageM3,
    fraisFixesJour: Math.round(ch.frais),
    loyerJour: Math.round(ch.loyer),
    amortissementJour: Math.round(ch.amortissement),
    // Charges par unité vendue, comptées dans son coût (donc dans son prix) : entretien et frais
    // (provision), loyer, amortissement, électricité du stockage.
    provisionParUnite: parU(ch.entretien + ch.frais),
    loyerParUnite: parU(ch.loyer),
    amortissementParUnite: parU(ch.amortissement),
    electriciteParUnite: parU(ch.electricite),
    chargesParUnite: ch.parUnite,
    tresorerieCible: Math.round(c.demandeJour * r.prixDepart[c.ville][c.produit] * D.tresorerieJoursVentes + ch.total * D.tresorerieJoursVentes),
  };
}

/*
 * Définition d'un établissement PNJ : e = { ville, recette, jour (production visée par jour),
 * taille (capacité nominale par jour, facultative), poids, local, id (facultatif) }.
 * P5 : k = nombre de « sites de joueur » équivalents (production ÷ capacité d'un site du type
 * correspondant) ; il sert à calculer le chantier, l'entretien et les frais fixes de l'établissement,
 * qui suivent les règles des joueurs à l'échelle de sa taille. provisionParUnite = entretien moyen et
 * frais fixes par unité produite, inclus dans son coût de revient (donc dans ses prix).
 */
function definirEtablissement(r, e) {
  const P = r.parametres.producteurs;
  const pasJ = r.pasParJour;
  const rec = r.recetteParId[e.recette];
  const v = r.villeParId[e.ville];
  const parJour = e.jour;
  const facteur = rec.facteurCapacite || P.facteurCapacite;
  const coutU = coutRecetteDepart(r, rec, e.ville);
  const site = r.siteDeRecette[rec.id];
  const k = Math.max(1, parJour / site.capaciteJour);
  const ch = chargesFixesJour(r, site, e.ville, k, r.prixDepart);
  const entretienJour = ch.entretien;
  const fraisFixesJour = ch.frais;
  const parU = (x) => (parJour > 0 ? x / parJour : 0);
  const def = {
    id: e.id || `pnj:${e.ville}:${rec.id}`, genre: rec.centrale ? 'centrale' : 'etablissement', ville: e.ville, recette: rec.id, produit: rec.sortie,
    nom: e.nom || `${rec.agent} de ${v.nom}`, poids: e.poids, local: Boolean(e.local),
    siteType: site.id, k,
    provisionParUnite: parJour > 0 ? (entretienJour + fraisFixesJour) / parJour : 0,
    fraisFixesJour: Math.round(fraisFixesJour),
    // Tour 3 : loyer (payé chaque jour aux habitants, × l'échelle du site) et amortissement (dans le coût de revient).
    loyerJour: Math.round(ch.loyer),
    loyerParUnite: parU(ch.loyer),
    amortissementJour: Math.round(ch.amortissement),
    amortissementParUnite: parU(ch.amortissement),
    demandeJour: parJour,
    capaciteParPas: ((e.taille || parJour) / pasJ) * facteur,
    cibleStock: rec.centrale ? 0 : (parJour / 24) * (r.ressourceParId[rec.sortie].pertesParJour > P.seuilPerissableParJour ? P.stockCibleHeuresPerissables : P.stockCibleHeures),
    ciblesIntrants: {},
    tresorerieCible: Math.round(parJour * (coutU + parU(entretienJour + fraisFixesJour + ch.loyer)) * facteur * P.tresorerieJours),
  };
  for (const [i, q] of Object.entries(rec.entrees)) def.ciblesIntrants[i] = (parJour / 24) * P.intrantsCibleHeures * q;
  return def;
}

function deriverMonde(r) {
  const P = r.parametres.producteurs;
  const X = r.parametres.exterieur;
  const D = r.parametres.distribution;
  const R = r.parametres.reseau;

  // --- 1. Établissements du socle -------------------------------------------------------------
  const etablissements = [];
  for (const v of r.villes) {
    for (const [recId, poids] of Object.entries(v.socle || {})) {
      const rec = r.recetteParId[recId];
      if (!rec) erreur(`${v.id} : recette inconnue « ${recId} » dans le socle`);
      if (rec.type === 'import') erreur(`${v.id} : une recette d'importation ne peut pas être dans le socle (${recId})`);
      if (rec.partout) erreur(`${v.id} : « ${recId} » est déjà dans chaque ville (partout), inutile de l'écrire dans le socle`);
      if (!(poids > 0)) erreur(`${v.id} : poids incorrect pour ${recId}`);
      etablissements.push({ ville: v.id, recette: recId, produit: rec.sortie, poids });
    }
    for (const rec of r.recettes) if (rec.partout) etablissements.push({ ville: v.id, recette: rec.id, produit: rec.sortie, poids: 1, local: true });
  }

  // --- 2. Demande et production, de l'aval vers l'amont ---------------------------------------
  // P5 : on calcule deux fois. La première passe donne la production de chaque établissement ; on
  // en déduit les matériaux que leur ENTRETIEN consomme (usure.js), ajoutés à la demande de leur
  // ville dans la seconde passe : le monde est dimensionné pour fournir aussi cette demande.
  const demande = {}; // demande[ville][produit] par jour
  const menages = {};
  const entretienDemande = {}; // entretienDemande[ville][materiau] par jour
  for (const v of r.villes) entretienDemande[v.id] = {};
  const importations = {}; // importations[ville][produit] par jour (importateurs de masse)
  const nationale = {};
  const produitsAvalAmont = [...r.ressources].sort((a, b) => r.rang[b.id] - r.rang[a.id]);
  for (let passe = 0; passe < 2; passe += 1) {
  for (const v of r.villes) {
    demande[v.id] = {};
    menages[v.id] = {};
    importations[v.id] = {};
    for (const p of r.ressources) {
      const c = p.consommation;
      const q = c ? v.population * c.besoinParHabitantJour : 0;
      demande[v.id][p.id] = q + (entretienDemande[v.id][p.id] || 0);
      menages[v.id][p.id] = q;
    }
  }
  for (const e of etablissements) { e.jour = 0; e.taille = 0; }
  for (const p of produitsAvalAmont) {
    const tous = etablissements.filter((e) => e.produit === p.id);
    const total = r.villes.reduce((s, v) => s + demande[v.id][p.id], 0);
    nationale[p.id] = total;
    if (total <= 0) {
      for (const e of tous) e.jour = 0;
      continue;
    }
    const ext = p.exterieur || {};
    let partImport = ext.partImport || 0;
    if (!tous.length) {
      if (ext.import && ext.import.length) partImport = 1;
      else erreur(`personne ne fournit « ${p.id} » (ni établissement, ni importation)`);
    }
    // Importations de masse, réparties à parts égales entre les ports d'entrée.
    if (partImport > 0) {
      const portes = villesCommerce(r, ext.import);
      if (!portes.length) erreur(`« ${p.id} » est importé mais n'a aucun point d'entrée`);
      for (const v of portes) importations[v][p.id] = (importations[v][p.id] || 0) + total * partImport / portes.length;
    }
    const domestique = total * (1 - partImport);
    // Répartition entre établissements.
    //  - centrales : selon leur part dans le mix électrique, puis leur poids (le réseau est national) ;
    //  - « partout » (boulangerie, centrale à béton) : la demande de leur ville ;
    //  - les autres : chaque ville est servie par SES établissements de ce produit (au prorata du
    //    poids s'il y en a plusieurs), sinon par la ville productrice la plus proche (à distance
    //    égale : la plus grosse). Un établissement que la géographie rend inutile (personne ne lui
    //    achète) n'est pas créé : voir docs/DECISIONS.md (D-P4-socle).
    const centrales = tous.filter((e) => r.recetteParId[e.recette].centrale);
    const autres = tous.filter((e) => !e.local && !r.recetteParId[e.recette].centrale);
    for (const e of autres) e.jour = 0;
    const villesProd = [...new Set(autres.map((e) => e.ville))];
    const poidsVille = (v) => autres.filter((e) => e.ville === v).reduce((s, e) => s + e.poids, 0);
    if (autres.length) {
      for (const v of r.villes) {
        const q = demande[v.id][p.id] * (1 - partImport);
        if (!(q > 0)) continue;
        let source = villesProd.includes(v.id) ? v.id : null;
        if (!source) {
          source = [...villesProd].sort((a, b) => r.distances[v.id][a] - r.distances[v.id][b] || poidsVille(b) - poidsVille(a))[0];
        }
        const ici = autres.filter((e) => e.ville === source);
        const somme = poidsVille(source);
        for (const e of ici) e.jour += q * e.poids / somme;
      }
      // Taille de l'outil : le poids donne la part de la production nationale que l'établissement
      // PEUT assurer ; sa capacité est le plus grand de cette part et de ce qu'on lui achètera.
      const sommePoids = autres.reduce((s, e) => s + e.poids, 0);
      for (const e of autres) e.taille = Math.max(e.jour, domestique * e.poids / sommePoids);
    }
    for (const e of tous) {
      const rec = r.recetteParId[e.recette];
      if (e.local) e.jour = demande[e.ville][p.id] * (1 - partImport);
      else if (rec.centrale) {
        const memes = centrales.filter((x) => x.recette === e.recette);
        const somme = memes.reduce((s, x) => s + x.poids, 0);
        const parts = [...new Set(centrales.map((x) => x.recette))].reduce((s, id) => s + r.recetteParId[id].part, 0);
        e.jour = domestique * (rec.part / parts) * (e.poids / somme);
      }
      // Ses intrants (et son électricité) s'ajoutent à la demande de SA ville.
      for (const [i, q] of Object.entries(rec.entrees)) demande[e.ville][i] += e.jour * q;
      if (rec.electriciteKWh) demande[e.ville].electricite += e.jour * rec.electriciteKWh / 1000;
    }
  }

  // Matériaux d'entretien de la passe suivante : taille de chaque établissement × usure typique.
  if (passe === 0) {
    const U = r.parametres.usure;
    for (const e of etablissements) {
      const site = r.siteDeRecette[e.recette];
      if (!site || !(e.jour > 0)) continue;
      const k = Math.max(1, e.jour / site.capaciteJour);
      const parAn = (U.parJourRepos + U.parJourActivite * U.utilisationTypique) * site.usureFacteur;
      for (const [m, q] of Object.entries(site.construction.materiaux || {})) {
        entretienDemande[e.ville][m] = (entretienDemande[e.ville][m] || 0) + k * q * U.materiauxPartConstruction * parAn;
      }
    }
  }
  }
  r.entretienDemande = entretienDemande;

  // Établissements inutiles (aucune demande ne leur revient) : retirés du monde, et notés.
  r.socleInutile = etablissements.filter((e) => !(e.jour > 0)).map((e) => `${e.ville}:${e.recette}`);
  for (let i = etablissements.length - 1; i >= 0; i -= 1) if (!(etablissements[i].jour > 0)) etablissements.splice(i, 1);

  // --- 3. Offre locale, excédents et déficits par ville ----------------------------------------
  const offre = {};
  for (const v of r.villes) {
    offre[v.id] = {};
    for (const p of r.ressources) offre[v.id][p.id] = importations[v.id][p.id] || 0;
  }
  for (const e of etablissements) offre[e.ville][e.produit] += e.jour;

  // Villes qui peuvent vendre un produit aux autres : excédentaires ou ports d'importation.
  const sourcesPossibles = {};
  for (const p of r.ressources) {
    if (p.conditionnement === 'reseau') continue;
    const s = new Set();
    for (const v of r.villes) if (offre[v.id][p.id] > demande[v.id][p.id] * (1 + TOLERANCE_RELATIVE)) s.add(v.id);
    for (const v of villesCommerce(r, p.exterieur && p.exterieur.import)) s.add(v);
    sourcesPossibles[p.id] = [...s];
  }

  // --- 4. Prix de départ, de l'amont vers l'aval ------------------------------------------------
  // Électricité : prix de gros = coût de la centrale « marginale » à charge moyenne (voir reseau.js).
  // Tour 3 : deux passes. La première donne le prix des matériaux (béton, acier, planches) ; la seconde
  // ajoute au coût de chaque établissement ses charges fixes par unité (entretien, frais, loyer,
  // amortissement : chargesFixesJour), évaluées avec ces prix. Le prix de départ est ainsi celui que
  // l'établissement demandera dès le premier pas (coût de revient complet + marge).
  let prix = {};
  let fixesParUnite = new Map(); // établissement → charges fixes par unité (vide à la première passe)
  const fixesNegoce = new Map(); // « ville|produit » → charges du dépôt de négoce par unité (vide à la première passe)
  for (let passePrix = 0; passePrix < 2; passePrix += 1) {
  if (passePrix === 1) {
    // Négoce : charges du dépôt par unité, pour chaque ville qui manque d'un produit (aux prix de la 1re passe).
    for (const v of r.villes) {
      for (const p of r.ressources) {
        const manque = demande[v.id][p.id] - offre[v.id][p.id];
        if (p.conditionnement === 'reseau' || !(manque > demande[v.id][p.id] * TOLERANCE_RELATIVE)) continue;
        fixesNegoce.set(`${v.id}|${p.id}`, chargesComptoir(r, v.id, p.id, manque, prix).parUnite);
      }
    }
    for (const e of etablissements) {
      const rec = r.recetteParId[e.recette];
      const site = r.siteDeRecette[rec.id];
      if (rec.centrale || !site || !(e.jour > 0)) continue;
      const ch = chargesFixesJour(r, site, e.ville, Math.max(1, e.jour / site.capaciteJour), prix);
      fixesParUnite.set(e, (ch.entretien + ch.frais + ch.loyer + ch.amortissement) / e.jour);
    }
  }
  const prixPrecedents = prix;
  prix = {};
  for (const v of r.villes) prix[v.id] = {};
  // Transport d'une unité par le négoce : au barème à la 1re passe, au coût d'un convoi à la 2e (carburant aux prix de la 1re).
  const fretNegoce = (produit, de, vers) => (passePrix === 0 ? fretUnitaire(r, produit, r.distances[de][vers]) : fretConvoiUnitaire(r, produit, de, vers, prixPrecedents[de].carburant));
  const produitsAmontAval = [...produitsAvalAmont].reverse();
  const coutRecette = (rec, ville) => {
    let c = rec.salaireParUnite + (rec.taxeParUnite || 0);
    for (const [i, q] of Object.entries(rec.entrees)) c += q * prix[ville][i];
    if (rec.electriciteKWh) c += rec.electriciteKWh / 1000 * prix[ville].electricite;
    return c;
  };
  const prixImport = (p, marge) => Math.round((p.exterieur.prixMondial * (1 + X.fraisImport) + (p.exterieur.accise || 0)) * (1 + marge));
  r.reseauDepart = null;
  for (const p of produitsAmontAval) {
    if (p.conditionnement === 'reseau') {
      // Coûts moyens des centrales, puis centrale marginale à charge moyenne.
      const types = [...new Set(etablissements.filter((e) => e.produit === p.id).map((e) => e.recette))].map((id) => {
        const rec = r.recetteParId[id];
        const villes = etablissements.filter((e) => e.recette === id);
        let cout = rec.salaireParUnite;
        for (const [i, q] of Object.entries(rec.entrees)) cout += q * villes.reduce((s, e) => s + prix[e.ville][i], 0) / villes.length;
        return { id, cout, capacite: rec.part * (rec.facteurCapacite || 1) };
      }).sort((a, b) => a.cout - b.cout);
      const parts = types.reduce((s, x) => s + r.recetteParId[x.id].part, 0);
      let cumul = 0;
      let marginal = types.length ? types[types.length - 1] : { cout: 0 };
      for (const x of types) {
        cumul += x.capacite / parts;
        if (cumul >= 1) { marginal = x; break; }
      }
      const gros = Math.max(1, Math.round(marginal.cout * (1 + R.marge)));
      const detail = Math.round(gros / (1 - R.pertes) + R.acheminement);
      r.reseauDepart = { prixGros: gros, prixDetail: detail, marginale: marginal.id };
      for (const v of r.villes) prix[v.id][p.id] = detail;
      continue;
    }
    // a) Prix des producteurs locaux et des ports.
    const local = {};
    for (const v of r.villes) {
      const ici = etablissements.filter((e) => e.ville === v.id && e.produit === p.id && e.jour > 0);
      let best = null;
      for (const e of ici) {
        const c = (coutRecette(r.recetteParId[e.recette], v.id) + (fixesParUnite.get(e) || 0)) * (1 + P.margeCible);
        if (best === null || c < best) best = c;
      }
      if (importations[v.id][p.id]) {
        const c = prixImport(p, X.margeImport);
        if (best === null || c < best) best = c;
      }
      if (best !== null) local[v.id] = Math.max(1, Math.round(best));
    }
    // Ports de « sécurité » (importations occasionnelles, plus chères).
    const secu = {};
    for (const v of villesCommerce(r, p.exterieur && p.exterieur.import)) if (local[v] === undefined) secu[v] = prixImport(p, X.margeSecurite);
    // b) Ailleurs : le négociant achète à la source la moins chère, transport compris.
    for (const v of r.villes) {
      if (local[v.id] !== undefined) { prix[v.id][p.id] = local[v.id]; continue; }
      let best = null;
      for (const s of sourcesPossibles[p.id]) {
        const base = local[s] !== undefined ? local[s] : secu[s];
        if (base === undefined) continue;
        const c = (base + fretNegoce(p.id, s, v.id) + (fixesNegoce.has(`${v.id}|${p.id}`) ? fixesNegoce.get(`${v.id}|${p.id}`) : 0)) * (1 + D.marge);
        if (best === null || c < best) best = c;
      }
      if (best === null) best = secu[v.id] || (p.exterieur ? prixImport(p, X.margeSecurite) : 1);
      prix[v.id][p.id] = Math.max(1, Math.round(best));
    }
  }
  }

  // --- 5. Définitions des agents PNJ ------------------------------------------------------------
  r.etablissements = [];
  r.producteursParVille = {};
  r.distributeursParVille = {};
  r.douaneParVille = {};
  r.transporteurParVille = {};
  r.pnjParId = {};
  r.demandeJour = demande;
  r.demandeMenages = menages;
  r.demandeNationale = nationale;
  r.offreJour = offre;
  r.prixDepart = prix;
  for (const v of r.villes) {
    r.producteursParVille[v.id] = [];
    r.distributeursParVille[v.id] = [];
  }
  for (const e of etablissements) {
    const def = definirEtablissement(r, e);
    r.etablissements.push(def);
    r.producteursParVille[e.ville].push(def);
    r.pnjParId[def.id] = def;
  }
  // Ordre d'action : de l'amont vers l'aval.
  r.etablissements.sort((a, b) => r.rang[a.produit] - r.rang[b.produit] || a.id.localeCompare(b.id));
  for (const v of r.villes) r.producteursParVille[v.id].sort((a, b) => r.rang[a.produit] - r.rang[b.produit]);

  // Comptoirs de négoce : déficit local d'un produit transportable (la ville consomme plus qu'elle
  // ne produit). Depuis le patch « immersion et négoce », plus de part « de secours » : une ville qui
  // se suffit n'a pas de comptoir au départ ; si elle vient à manquer, la hausse de ses prix attire
  // une entreprise de négoce (negoce.js, opportunités).
  r.distributeurs = [];
  for (const v of r.villes) {
    for (const p of r.ressources) {
      if (p.conditionnement === 'reseau') continue;
      const manque = demande[v.id][p.id] - offre[v.id][p.id];
      if (!(manque > demande[v.id][p.id] * TOLERANCE_RELATIVE)) continue;
      // Sources : les villes productrices excédentaires les plus proches (au plus sourcesMax), plus
      // le port d'importation le plus proche (son stock de sécurité, en cas de pénurie).
      const proches = (liste) => liste.filter((s) => s !== v.id).sort((a, b) => r.distances[v.id][a] - r.distances[v.id][b]);
      const portes = villesCommerce(r, p.exterieur && p.exterieur.import);
      const excedent = sourcesPossibles[p.id].filter((s) => offre[s][p.id] > demande[s][p.id] * (1 + TOLERANCE_RELATIVE));
      const choix = proches(excedent).slice(0, D.sourcesMax);
      // (un port qui a lui-même un comptoir pour ce produit ne sert pas de secours : on se
      // rachèterait la marchandise entre négociants)
      const port = proches(portes).find((s) => !choix.includes(s) && !(demande[s][p.id] - offre[s][p.id] > demande[s][p.id] * TOLERANCE_RELATIVE));
      if (port) choix.push(port);
      const sources = choix.map((s) => ({ ville: s, km: r.distances[v.id][s], fretUnitaire: fretConvoiUnitaire(r, p.id, s, v.id, prix[s].carburant) }));
      if (!sources.length) erreur(`${v.id} manque de « ${p.id} » mais aucune ville ne peut lui en vendre`);
      const def = definirComptoir(r, { ville: v.id, produit: p.id, demandeJour: manque, sources });
      r.distributeurs.push(def);
      r.distributeursParVille[v.id].push(def);
      r.pnjParId[def.id] = def;
    }
  }

  // Douanes : ports et postes frontière.
  r.douanes = [];
  const pointsCommerce = new Set([...X.villesPorts, ...X.villesFrontieres]);
  for (const vid of pointsCommerce) {
    const v = r.villeParId[vid];
    if (!v) erreur(`port ou frontière inconnu « ${vid} »`);
    const imports = {};
    const exports = {};
    for (const p of r.ressources) {
      const ext = p.exterieur;
      if (!ext) continue;
      if (villesCommerce(r, ext.import).includes(vid)) {
        const masse = importations[vid][p.id] || 0;
        imports[p.id] = { masse, securite: !masse };
      }
      if (villesCommerce(r, ext.export).includes(vid)) {
        const n = villesCommerce(r, ext.export).length;
        exports[p.id] = { maxJour: X.exportMaxPartDemande * (nationale[p.id] || 0) / n };
      }
    }
    if (!Object.keys(imports).length && !Object.keys(exports).length) continue;
    const port = X.villesPorts.includes(vid);
    let tresorerie = 0;
    for (const [pid, i] of Object.entries(imports)) {
      const p = r.ressourceParId[pid];
      const parJour = i.masse || demande[vid][pid] * X.stockSecuriteHeures / 24;
      tresorerie += parJour * p.exterieur.prixMondial * (X.delaiPortH / 24 + X.tresorerieJoursMarge);
    }
    for (const [pid, e] of Object.entries(exports)) tresorerie += e.maxJour * r.ressourceParId[pid].exterieur.prixMondial * 2;
    const def = {
      id: `douane:${vid}`, genre: 'douane', ville: vid, port,
      nom: port ? `Port de ${v.nom}` : `Poste frontière de ${v.nom}`,
      delaiH: port ? X.delaiPortH : X.delaiFrontiereH,
      imports, exports, tresorerieCible: Math.round(tresorerie),
    };
    r.douanes.push(def);
    r.douaneParVille[vid] = def;
    r.pnjParId[def.id] = def;
  }

  // Transporteurs PNJ : un par ville.
  r.transporteurs = [];
  for (const v of r.villes) {
    const def = { id: `transp:${v.id}`, genre: 'transporteur', ville: v.id, nom: `Transports routiers de ${v.nom}`, tresorerieCible: Math.round(r.parametres.transporteursPnj.tresorerieParRacineCentMilleHab * Math.sqrt(v.population / 100000)) };
    r.transporteurs.push(def);
    r.transporteurParVille[v.id] = def;
    r.pnjParId[def.id] = def;
  }
  r.pnjParId.reseau = { id: 'reseau', genre: 'reseau', nom: 'Réseau électrique national' };

  // Compatibilité : ancien nom de l'index.
  r.producteurParId = r.pnjParId;

  // P5 : flotte de départ des transporteurs, lignes électriques, besoins d'emplacements.
  deriverFlottes(r);
  deriverLignes(r);
  deriverBesoinsEmplacements(r);
}

// Durée d'un trajet en heures (même formule que transport.dureeTrajet, sans dépendre du moteur).
function dureeHeures(r, typeId, km) {
  const T = r.parametres.transport;
  const type = r.vehiculeParId[typeId];
  const conduite = km / type.vitesseKmH;
  const repos = Math.max(0, Math.floor((conduite - EPS) / T.conduiteMaxJourH));
  const pauses = Math.max(0, Math.floor((conduite - EPS) / T.conduiteAvantPauseH) - repos);
  return conduite + pauses * T.pauseH + repos * T.reposH;
}

/*
 * P5 — Flotte de départ de chaque transporteur PNJ : nombre de véhicules de chaque type qu'il lui
 * faut pour emmener les lots des négociants au départ de sa ville (voyages par jour × durée
 * aller-retour), à raison de flotte.flotteDepart de ce besoin. Le reste est loué, comme avant.
 */
function deriverFlottes(r) {
  const F = r.parametres.flotte;
  const besoin = {}; // besoin[ville][type] = véhicules occupés en moyenne
  for (const d of r.distributeurs) {
    const type = vehiculePnj(r, d.produit);
    if (!type || !d.sources.length) continue;
    const par = unitesParVehicule(r, type, d.produit);
    for (const src of d.sources) {
      const voyagesJour = d.demandeJour / d.sources.length / par;
      const aller = dureeHeures(r, type.id, src.km);
      const b = (besoin[src.ville] = besoin[src.ville] || {});
      b[type.id] = (b[type.id] || 0) + voyagesJour * 2 * aller / 24;
    }
  }
  for (const t of r.transporteurs) {
    t.flotteDepart = {};
    for (const [typeId, n] of Object.entries(besoin[t.ville] || {})) {
      const k = Math.floor(n * F.margeDimensionnement * F.flotteDepart);
      if (k > 0) t.flotteDepart[typeId] = k;
    }
  }
}

/*
 * P5 — Lignes à haute tension : chemins les plus courts entre villes (en km), pertes et péage le
 * long du chemin, et capacité des lignes qui n'en ont pas (flux de la pointe du soir × marge).
 */
function deriverLignes(r) {
  const R = r.parametres.reseau;
  const ids = r.villes.map((v) => v.id);
  const voisins = {};
  for (const id of ids) voisins[id] = [];
  r.lignes.forEach((l, i) => { voisins[l.de].push({ vers: l.vers, ligne: i }); voisins[l.vers].push({ vers: l.de, ligne: i }); });
  // Dijkstra depuis chaque ville (20 villes : négligeable).
  r.cheminsElec = {};
  for (const a of ids) {
    const dist = { [a]: 0 };
    const prec = {};
    const faits = new Set();
    for (;;) {
      let u = null;
      for (const id of Object.keys(dist)) if (!faits.has(id) && (u === null || dist[id] < dist[u])) u = id;
      if (u === null) break;
      faits.add(u);
      for (const { vers, ligne } of voisins[u]) {
        const d = dist[u] + r.lignes[ligne].km;
        if (dist[vers] === undefined || d < dist[vers] - EPS) { dist[vers] = d; prec[vers] = { de: u, ligne }; }
      }
    }
    r.cheminsElec[a] = {};
    for (const b of ids) {
      const aretes = [];
      for (let x = b; x !== a; x = prec[x].de) aretes.unshift(prec[x].ligne);
      let garde = 1;
      let peage = 0;
      for (const i of aretes) {
        garde *= 1 - R.pertesParCentKm * r.lignes[i].km / 100;
        peage += R.peageParMWhCentKm * r.lignes[i].km / 100;
      }
      // pertes = part de l'énergie injectée perdue en route ; peage = centimes par MWh LIVRÉ
      r.cheminsElec[a][b] = { km: dist[b], aretes, pertes: 1 - garde, peage };
    }
  }
  // Capacité des lignes sans valeur : le flux le plus fort de l'année, calculé comme le fait le moteur
  // (reseau.fournir), heure par heure d'une journée type de chaque mois :
  //   - les centrales PNJ sont appelées dans l'ordre de mérite (coût croissant), avec leur profil
  //     horaire (soleil) et leur saison ;
  //   - les consommateurs tirent dans l'ordre du moteur : d'abord les établissements (leur production
  //     de départ, régulière sur la journée), puis les habitants de chaque ville (profil horaire, jour
  //     de semaine le plus chargé, saison) ;
  //   - chaque tirage prend la centrale disponible la moins chère et emprunte le chemin le plus court.
  // Capacité = ce flux maximal × margeCapacite (au moins capaciteMinMW). Avant la V1.1, le flux était
  // estimé à la seule pointe du soir, ville par ville et sans les établissements : il ignorait des
  // lignes entières (Bordeaux – Limoges : 0 MW estimé, plus de 400 MW réels).
  const centrales = r.etablissements.filter((e) => e.genre === 'centrale').map((e) => {
    const rec = r.recetteParId[e.recette];
    let cout = rec.salaireParUnite + (e.provisionParUnite || 0);
    for (const [i, q] of Object.entries(rec.entrees)) cout += q * r.prixDepart[e.ville][i];
    return { ville: e.ville, recette: rec.id, capH: e.capaciteParPas * r.pasParHeure, profil: rec.profilCapacite ? r.profilsHoraires[rec.profilCapacite] : null, cout };
  }).filter((p) => p.capH > 0).sort((a, b) => a.cout - b.cout);
  const industriels = r.etablissements.filter((e) => !r.recetteParId[e.recette].centrale && r.recetteParId[e.recette].electriciteKWh)
    .map((e) => ({ ville: e.ville, mwhH: e.demandeJour / 24 * r.recetteParId[e.recette].electriciteKWh / 1000 }));
  const conso = r.ressourceParId.electricite && r.ressourceParId.electricite.consommation;
  const profilMenages = conso ? r.profilsHoraires[conso.profilHoraire] : new Array(24).fill(1);
  const hebdoMax = conso ? Math.max(...r.profilsHebdo[conso.profilHebdo]) : 1;
  const saison = (section, cle, m) => { const x = r.saisons && r.saisons[section] && r.saisons[section][cle]; return Array.isArray(x) ? x[m] : 1; };
  const flux = new Array(r.lignes.length).fill(0);
  for (let m = 0; m < 12; m++) {
    for (let h = 0; h < 24; h++) {
      const dispo = centrales.map((p) => p.capH * (p.profil ? p.profil[h] : 1) * saison('capacite', p.recette, m));
      const fluxH = new Array(r.lignes.length).fill(0);
      const tirer = (ville, mwh) => {
        let aArriver = mwh / (1 - R.pertes);
        for (let k = 0; k < centrales.length && aArriver > EPS; k++) {
          if (dispo[k] <= EPS) continue;
          const ch = r.cheminsElec[centrales[k].ville][ville];
          const q = Math.min(dispo[k], aArriver / (1 - ch.pertes));
          dispo[k] -= q;
          aArriver -= q * (1 - ch.pertes);
          for (const i of ch.aretes) fluxH[i] += q;
        }
      };
      for (const e of industriels) tirer(e.ville, e.mwhH);
      for (const v of r.villes) tirer(v.id, (r.demandeMenages[v.id].electricite || 0) / 24 * profilMenages[h] * hebdoMax * saison('demande', 'electricite', m));
      fluxH.forEach((f, i) => { if (f > flux[i]) flux[i] = f; });
    }
  }
  r.lignes.forEach((l, i) => {
    l.fluxReferenceMW = flux[i];
    l.capaciteMW = l.capaciteMW || Math.max(R.capaciteMinMW, Math.ceil(flux[i] * R.margeCapacite / 10) * 10);
  });
  r.ligneParId = Object.fromEntries(r.lignes.map((l, i) => [l.id, { ...l, index: i }]));
}

/*
 * P5 — Emplacements occupés par les PNJ dans chaque ville (par taille) : un par établissement
 * (taille de son type de site), les dépôts des comptoirs de négoce, un terrain pour la douane, un dépôt pour
 * le transporteur, et le siège du gestionnaire du réseau. Sert à ajouter les zones industrielles.
 */
function deriverBesoinsEmplacements(r) {
  const b = {};
  for (const v of r.villes) b[v.id] = { local: 0, terrain: 0 };
  for (const e of r.etablissements) b[e.ville][r.siteDeRecette[e.recette].emplacement] += 1;
  for (const d of r.distributeurs) b[d.ville][r.siteParId[d.siteType].emplacement] += Math.max(1, Math.round(d.k));
  for (const d of r.douanes) b[d.ville].terrain += 1;
  for (const t of r.transporteurs) b[t.ville].terrain += 1;
  b[r.identites.gestionnaireReseau.siege].local += 1;
  r.besoinsEmplacementsPnj = b;
}

module.exports = { deriverMonde, villesCommerce, vehiculePnj, unitesParVehicule, fretUnitaire, fretConvoiUnitaire, definirEtablissement, definirComptoir, chargesComptoir, depotComptoir, delaiAcheminementH, stockCibleComptoir, deProduit, facteursEmplacement, chargesFixesJour };
