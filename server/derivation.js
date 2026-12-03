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

function deriverMonde(r) {
  const P = r.parametres.producteurs;
  const X = r.parametres.exterieur;
  const D = r.parametres.distribution;
  const R = r.parametres.reseau;
  const pasJ = r.pasParJour;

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
  const demande = {}; // demande[ville][produit] par jour
  const menages = {};
  for (const v of r.villes) {
    demande[v.id] = {};
    menages[v.id] = {};
    for (const p of r.ressources) {
      const c = p.consommation;
      const q = c ? v.population * c.besoinParHabitantJour : 0;
      demande[v.id][p.id] = q;
      menages[v.id][p.id] = q;
    }
  }
  const importations = {}; // importations[ville][produit] par jour (importateurs de masse)
  for (const v of r.villes) importations[v.id] = {};
  const nationale = {};
  const produitsAvalAmont = [...r.ressources].sort((a, b) => r.rang[b.id] - r.rang[a.id]);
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
    for (const v of r.villes) if (offre[v.id][p.id] > demande[v.id][p.id] * 1.0001) s.add(v.id);
    for (const v of villesCommerce(r, p.exterieur && p.exterieur.import)) s.add(v);
    sourcesPossibles[p.id] = [...s];
  }

  // --- 4. Prix de départ, de l'amont vers l'aval ------------------------------------------------
  // Électricité : prix de gros = coût de la centrale « marginale » à charge moyenne (voir reseau.js).
  const prix = {};
  for (const v of r.villes) prix[v.id] = {};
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
        const c = coutRecette(r.recetteParId[e.recette], v.id) * (1 + P.margeCible);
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
        const c = (base + fretUnitaire(r, p.id, r.distances[s][v.id])) * (1 + D.marge);
        if (best === null || c < best) best = c;
      }
      if (best === null) best = secu[v.id] || (p.exterieur ? prixImport(p, X.margeSecurite) : 1);
      prix[v.id][p.id] = Math.max(1, Math.round(best));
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
    const rec = r.recetteParId[e.recette];
    const v = r.villeParId[e.ville];
    const parJour = e.jour;
    const facteur = rec.facteurCapacite || P.facteurCapacite;
    const coutU = coutRecette(rec, e.ville);
    const def = {
      id: `pnj:${e.ville}:${rec.id}`, genre: rec.centrale ? 'centrale' : 'etablissement', ville: e.ville, recette: rec.id, produit: rec.sortie,
      nom: `${rec.agent} de ${v.nom}`, poids: e.poids, local: Boolean(e.local),
      demandeJour: parJour,
      capaciteParPas: ((e.taille || parJour) / pasJ) * facteur,
      cibleStock: rec.centrale ? 0 : (parJour / 24) * (r.ressourceParId[rec.sortie].pertesParJour > 0.05 ? P.stockCibleHeuresPerissables : P.stockCibleHeures),
      ciblesIntrants: {},
      tresorerieCible: Math.round(parJour * coutU * facteur * P.tresorerieJours),
    };
    for (const [i, q] of Object.entries(rec.entrees)) def.ciblesIntrants[i] = (parJour / 24) * P.intrantsCibleHeures * q;
    r.etablissements.push(def);
    r.producteursParVille[e.ville].push(def);
    r.pnjParId[def.id] = def;
  }
  // Ordre d'action : de l'amont vers l'aval.
  r.etablissements.sort((a, b) => r.rang[a.produit] - r.rang[b.produit] || a.id.localeCompare(b.id));
  for (const v of r.villes) r.producteursParVille[v.id].sort((a, b) => r.rang[a.produit] - r.rang[b.produit]);

  // Négociants : déficit local d'un produit transportable.
  r.distributeurs = [];
  for (const v of r.villes) {
    for (const p of r.ressources) {
      if (p.conditionnement === 'reseau') continue;
      const deficit = demande[v.id][p.id] - offre[v.id][p.id];
      if (!(deficit > demande[v.id][p.id] * 1e-4) || deficit <= 0) continue;
      // Sources : les villes productrices excédentaires les plus proches (au plus sourcesMax), plus
      // le port d'importation le plus proche (son stock de sécurité, en cas de pénurie).
      const proches = (liste) => liste.filter((s) => s !== v.id).sort((a, b) => r.distances[v.id][a] - r.distances[v.id][b]);
      const portes = villesCommerce(r, p.exterieur && p.exterieur.import);
      const excedent = sourcesPossibles[p.id].filter((s) => offre[s][p.id] > demande[s][p.id] * 1.0001);
      const choix = proches(excedent).slice(0, D.sourcesMax);
      // (un port qui a lui-même un négociant pour ce produit ne sert pas de secours : on se
      // rachèterait la marchandise entre négociants)
      const port = proches(portes).find((s) => !choix.includes(s) && !(demande[s][p.id] - offre[s][p.id] > demande[s][p.id] * 1e-4));
      if (port) choix.push(port);
      const sources = choix.map((s) => ({ ville: s, km: r.distances[v.id][s], fretUnitaire: fretUnitaire(r, p.id, r.distances[v.id][s]) }));
      if (!sources.length) erreur(`${v.id} manque de « ${p.id} » mais aucune ville ne peut lui en vendre`);
      const def = {
        id: `dist:${v.id}:${p.id}`, genre: 'distributeur', ville: v.id, produit: p.id,
        nom: `Négociant en ${p.nom.toLowerCase()} de ${v.nom}`,
        demandeJour: deficit, sources,
        // (au moins quelques unités : une petite demande doit quand même trouver de quoi acheter)
        cibleStock: Math.max(3, (deficit / 24) * D.stockCibleHeures),
        tresorerieCible: Math.round(deficit * prix[v.id][p.id] * 4),
      };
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
      tresorerie += parJour * p.exterieur.prixMondial * (X.delaiPortH / 24 + 3);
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
    const def = { id: `transp:${v.id}`, genre: 'transporteur', ville: v.id, nom: `Transports routiers de ${v.nom}`, tresorerieCible: Math.round(1500000 * Math.sqrt(v.population / 100000)) };
    r.transporteurs.push(def);
    r.transporteurParVille[v.id] = def;
    r.pnjParId[def.id] = def;
  }
  r.pnjParId.reseau = { id: 'reseau', genre: 'reseau', nom: 'Réseau électrique national' };

  // Compatibilité : ancien nom de l'index.
  r.producteurParId = r.pnjParId;
}

module.exports = { deriverMonde, villesCommerce, vehiculePnj, unitesParVehicule, fretUnitaire };
