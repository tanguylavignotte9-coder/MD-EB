'use strict';
/*
 * Banc d'équilibrage — ANALYSE d'une simulation terminée (dans le processus qui l'a calculée).
 *
 * Transforme les relevés bruts (un par jour) en un RÉSUMÉ compact : les valeurs dont les objectifs
 * ont besoin, séparées hors événement / pendant / récupération, et les diagnostics (chaînes
 * d'approvisionnement, décomposition des gains des robots, sources et puits de la masse monétaire).
 * C'est ce résumé qui est renvoyé à l'orchestrateur, puis agrégé sur toutes les graines (analyse.js).
 */
const argent = require('../moteur/argent');
const concurrents = require('../moteur/concurrents');
const { heureLocale } = require('../temps-paris');
const { etiqueter, referencePropre } = require('./etiquetage');
const { euros, r3 } = require('../utilitaires');

// Seuils de l'analyse (ce ne sont pas des règles du jeu) :
// une pente (tendance) se calcule sur au moins JOURS_MIN_PENTE jours et s'exprime par HORIZON_PENTE_JOURS jours.
const JOURS_MIN_PENTE = 14;
const HORIZON_PENTE_JOURS = 90;

const moyenne = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const ecartType = (xs) => { const m = moyenne(xs); return xs.length ? Math.sqrt(moyenne(xs.map((x) => (x - m) ** 2))) : 0; };

function obj(objectifs, id) {
  return objectifs.objectifs.find((o) => o.id === id) || {};
}

// Pente d'une série (régression linéaire), en part de la moyenne par 90 jours.
function pente90(xs) {
  const n = xs.length;
  if (n < JOURS_MIN_PENTE) return null; // moins de deux semaines : une pente extrapolée à 90 jours n'a pas de sens
  const mx = (n - 1) / 2;
  const my = moyenne(xs);
  let a = 0; let b = 0;
  xs.forEach((y, i) => { a += (i - mx) * (y - my); b += (i - mx) ** 2; });
  return ((a / b) * HORIZON_PENTE_JOURS) / my;
}

function analyserSimulation(brut, objectifs) {
  const { job, monde, robots, robotsSuivi, releves, debutsJours, evenements, incidents, tailles, conservation, marches, villes, essentiels, perf, pnj0 } = brut;
  const { sim } = monde;
  const R = sim.regles;
  const etat = sim.etat;
  const N = releves.length;
  const P = objectifs.propagation;
  const chauffe = (objectifs.periodeChauffe && objectifs.periodeChauffe.joursIgnores) || 0;
  const lab = etiqueter(R, evenements, debutsJours, P);
  const fuseau = R.parametres.temps.fuseau;
  const dateDuJour = (d) => heureLocale(debutsJours[d], fuseau).date;
  const nomEv = Object.fromEntries(evenements.map((e) => [e.id, e]));

  // ------------------------------------------------------------ Essentiels
  const oEss = obj(objectifs, 'essentiels.horsEvenement');
  const oRec = obj(objectifs, 'essentiels.recuperation');
  const parVP = [];
  const satMoy = {};
  for (const p of essentiels) {
    const t = { hors: [], pendant: [], recuperation: [] };
    for (const v of villes) {
      const cle = `${v}|${p}`;
      const hors = [];
      let min = Infinity; let minJour = null; let sous = 0; let minP = Infinity;
      for (let d = 1; d <= N; d++) {
        const s = releves[d - 1].servi[v][p];
        if (s === null) continue;
        const c = lab.code(cle, d);
        if (c === 0) {
          if (d <= chauffe) continue;
          hors.push(s); t.hors.push(s);
          if (s < min) { min = s; minJour = d; }
          if (s < oEss.jourMin) sous += 1;
        } else if (c === 1) t.recuperation.push(s);
        else { t.pendant.push(s); if (s < minP) minP = s; }
      }
      // Pour le pire jour « hors » : les événements en cours CE jour-là, n'importe où (tour d'équilibrage n° 2 :
      // pour voir si un pire jour structurel n'est pas l'effet lointain d'un événement mal étiqueté).
      const ailleurs = minJour === null ? [] : evenements.filter((e) => lab.jours[e.id] && minJour >= lab.jours[e.id][0] && minJour <= lab.jours[e.id][1] + (lab.joursRecuperation || 0)).map((e) => `${e.type}${e.villes.length ? `@${e.villes.join('/')}` : ''} (J${lab.jours[e.id][0]}–J${lab.jours[e.id][1]})`);
      parVP.push({ ville: v, produit: p, moyenne: r3(moyenne(hors)), min: Number.isFinite(min) ? r3(min) : null, minJour, evenementsAilleurs: ailleurs, jours: hors.length, joursSousJourMin: sous, minPendant: Number.isFinite(minP) ? r3(minP) : null });
    }
    satMoy[p] = { hors: r3(moyenne(t.hors)), pendant: r3(moyenne(t.pendant)), recuperation: r3(moyenne(t.recuperation)) };
  }
  // Récupération des essentiels après chaque événement.
  const recEss = [];
  for (const ev of evenements) {
    const z = lab.zones[ev.id]; const jj = lab.jours[ev.id];
    if (!z || !jj) continue;
    const [d1, d2] = jj;
    for (const cle of [...z.direct, ...z.indirect]) {
      const [v, p] = cle.split('|');
      if (!essentiels.includes(p)) continue;
      let minP = Infinity;
      for (let d = d1; d <= d2; d++) { const s = releves[d - 1].servi[v][p]; if (s !== null && s < minP) minP = s; }
      if (!(minP < oRec.seuil)) continue;
      let retour = null;
      for (let d = d2 + 1; d <= N; d++) { const s = releves[d - 1].servi[v][p]; if (s !== null && s >= oRec.seuil) { retour = d - d2; break; } }
      const observable = retour !== null || N - d2 >= oRec.joursMax;
      recEss.push({ evenement: ev.id, type: ev.type, ville: v, produit: p, etiquette: z.direct.has(cle) ? 'direct' : 'indirect', minPendant: r3(minP), joursRetour: retour, observable });
    }
  }

  // ------------------------------------------------------------ Prix
  const oPH = obj(objectifs, 'prix.horsEvenement');
  const oPP = obj(objectifs, 'prix.pendantEvenement');
  const oPR = obj(objectifs, 'prix.recuperation');
  const prixDe = (i, d) => releves[d - 1].prix[i];
  const ref = marches.map((k, i) => {
    const [v, p] = k.split('|');
    if (oPH.reference === 'periode') {
      const [a, b] = oPH.referenceJours || [7, 14];
      const xs = []; for (let d = Math.max(1, a); d <= Math.min(N, b); d++) { const x = prixDe(i, d); if (!Number.isNaN(x)) xs.push(x); }
      return moyenne(xs);
    }
    return R.prixDepart[v] ? R.prixDepart[v][p] || null : null;
  });
  const prixHors = { n: 0, dehors: 0, pires: [], parMarche: {} };
  const prixPendant = { n: 0, dehors: 0, pires: [] };
  marches.forEach((k, i) => {
    if (!ref[i]) return;
    for (let d = 1; d <= N; d++) {
      const x = prixDe(i, d);
      if (Number.isNaN(x)) continue;
      const ratio = x / ref[i];
      const c = lab.code(k, d);
      if (c === 0) {
        if (d <= chauffe) continue;
        prixHors.n += 1;
        if (ratio < oPH.min || ratio > oPH.max) {
          prixHors.dehors += 1;
          const m = prixHors.parMarche[k] || (prixHors.parMarche[k] = { marche: k, jours: 0, pire: ratio, pireJour: d, premierJour: d });
          m.jours += 1;
          if (Math.abs(Math.log(ratio)) > Math.abs(Math.log(m.pire))) { m.pire = ratio; m.pireJour = d; }
        }
      } else if (c >= 2) {
        prixPendant.n += 1;
        if (ratio < oPP.min || ratio > oPP.max) { prixPendant.dehors += 1; prixPendant.pires.push({ marche: k, jour: d, ratio: r3(ratio), evenements: lab.etiquette(k, d).evenements }); }
      }
    }
  });
  prixHors.pires = Object.values(prixHors.parMarche).sort((a, b) => Math.abs(Math.log(b.pire)) - Math.abs(Math.log(a.pire))).slice(0, 15).map((m) => ({ ...m, pire: r3(m.pire) }));
  prixHors.marchesDehors = Object.keys(prixHors.parMarche).length;
  delete prixHors.parMarche;
  prixPendant.pires = prixPendant.pires.sort((a, b) => Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio))).slice(0, 10);
  const idx = Object.fromEntries(marches.map((k, i) => [k, i]));
  const recPrix = [];
  const amplitudes = {};
  for (const ev of evenements) {
    const z = lab.zones[ev.id]; const jj = lab.jours[ev.id];
    if (!z || !jj) continue;
    const [d1, d2] = jj;
    const amp = { directMax: 0, directMarche: null, indirectMax: 0, indirectMarche: null, indirectBouges: 0, essentielMin: null, essentielOu: null, retoursPrix: [], retoursEssentiels: [] };
    for (const cle of [...z.direct, ...z.indirect]) {
      const i = idx[cle];
      if (i === undefined) continue;
      const avant = []; for (let d = Math.max(1, d1 - 7); d < d1; d++) { const x = prixDe(i, d); if (!Number.isNaN(x)) avant.push(x); }
      const pre = moyenne(avant);
      if (!pre) continue;
      let ecart = 0;
      for (let d = d1; d <= d2; d++) { const x = prixDe(i, d); if (!Number.isNaN(x)) ecart = Math.max(ecart, Math.abs(x / pre - 1)); }
      const direct = z.direct.has(cle);
      if (direct && ecart > amp.directMax) { amp.directMax = ecart; amp.directMarche = cle; }
      if (!direct) { if (ecart > amp.indirectMax) { amp.indirectMax = ecart; amp.indirectMarche = cle; } if (ecart > oPR.tolerance) amp.indirectBouges += 1; }
      // Ancienne mesure (jusqu'au tour 2) : niveau d'avant = 7 jours précédant le début, même pollués par un autre
      // événement. Gardée seulement pour la comparaison (combien de « retours lents » étaient des faux positifs).
      let ancien = null;
      if (ecart > oPR.tolerance) {
        let r = null;
        for (let d = d2 + 1; d <= N; d++) { const x = prixDe(i, d); if (!Number.isNaN(x) && Math.abs(x / pre - 1) <= oPR.tolerance) { r = d - d2; break; } }
        ancien = { joursRetour: r, observable: r !== null || N - d2 >= oPR.joursMax };
      }
      // Mesure du tour 3 : niveau NORMAL = derniers jours sans aucune influence d'événement (sinon le prix de départ).
      const propre = referencePropre((d) => prixDe(i, d), (d) => !lab.influence(cle, d), d1, { debut: chauffe + 1 });
      const normal = propre ? propre.niveau : ref[i];
      let ecartN = 0;
      if (normal) for (let d = d1; d <= d2; d++) { const x = prixDe(i, d); if (!Number.isNaN(x)) ecartN = Math.max(ecartN, Math.abs(x / normal - 1)); }
      if (!normal || (ecartN <= oPR.tolerance && !ancien)) continue;
      let retour = null;
      let interrompu = false;
      if (ecartN > oPR.tolerance) {
        for (let d = d2 + 1; d <= N; d++) {
          const x = prixDe(i, d);
          if (!Number.isNaN(x) && Math.abs(x / normal - 1) <= oPR.tolerance) { retour = d - d2; break; }
          // Un autre événement touche ce marché avant son retour : le retard n'est plus attribuable à celui-ci.
          if (lab.autreEnCours(cle, d, ev.id)) { interrompu = true; break; }
        }
      }
      const juge = ecartN > oPR.tolerance;
      const observable = juge && !interrompu && (retour !== null || N - d2 >= oPR.joursMax);
      recPrix.push({
        evenement: ev.id, type: ev.type, marche: cle, etiquette: direct ? 'direct' : 'indirect', ecartMax: r3(ecartN), joursRetour: retour, observable,
        niveauNormal: Math.round(normal), source: propre ? 'jours sans événement' : 'prix de départ', interrompu, ecarte: !juge, ancien,
      });
      if (observable) amp.retoursPrix.push(retour); // null = jamais revenu dans la période
    }
    for (const x of recEss.filter((y) => y.evenement === ev.id)) {
      if (amp.essentielMin === null || x.minPendant < amp.essentielMin) { amp.essentielMin = x.minPendant; amp.essentielOu = `${x.ville}|${x.produit}`; }
      if (x.observable) amp.retoursEssentiels.push(x.joursRetour);
    }
    // Durées de retour : « jamais » (null) compte comme la plus longue ; max et médiane valent null quand c'est « jamais revenu ».
    const resume = (xs) => {
      if (!xs.length) return null;
      const tri = [...xs].sort((a, b) => (a === null ? 1 : b === null ? -1 : a - b));
      return { n: xs.length, jamais: xs.filter((x) => x === null).length, max: tri[tri.length - 1], mediane: tri[Math.floor(tri.length / 2)] };
    };
    amplitudes[ev.id] = { ...amp, directMax: r3(amp.directMax), indirectMax: r3(amp.indirectMax), retoursPrix: resume(amp.retoursPrix), retoursEssentiels: resume(amp.retoursEssentiels) };
  }

  // ------------------------------------------------------------ Masse monétaire
  // Deux objectifs (tour d'équilibrage n° 1) : la DÉRIVE (pente sur toute la période) et la SAISONNALITÉ
  // (amplitude des moyennes mensuelles). L'écart à un mois de référence n'est plus un critère.
  const oM = obj(objectifs, 'masse.derive');
  const oS = obj(objectifs, 'masse.saisonnalite');
  const serie = releves.map((r) => r.masse);
  const ignores = oM.joursIgnores || 0;
  const masse = { serie, evaluable: N >= (oM.joursMin || 30), joursIgnores: ignores };
  const apres = serie.slice(ignores);
  const p90 = pente90(apres); const p90f = pente90(serie.slice(-Math.min(90, apres.length)));
  masse.pente90j = p90 == null ? null : r3(p90);
  masse.pente90jFin = p90f == null ? null : r3(p90f);
  const cats = Object.keys(argent.CATEGORIES).filter((c) => c !== 'dotation_initiale' && c !== 'capital_joueurs');
  const signe = (c) => (argent.CATEGORIES[c].type === 'source' ? 1 : -1);
  const parMois = new Map();
  for (let d = 1; d <= N; d++) {
    const m = dateDuJour(d).slice(0, 7);
    if (!parMois.has(m)) parMois.set(m, { mois: m, jours: 0, masse: 0, joursApres: 0, masseApres: 0, flux: {} });
    const x = parMois.get(m);
    x.jours += 1; x.masse += serie[d - 1];
    if (d > ignores) { x.joursApres += 1; x.masseApres += serie[d - 1]; }
    for (const c of cats) x.flux[c] = (x.flux[c] || 0) + signe(c) * (releves[d - 1].flux[c] || 0);
  }
  const moisListe = [...parMois.values()].map((x) => ({ mois: x.mois, jours: x.jours, masse: Math.round(x.masse / x.jours), flux: Object.fromEntries(Object.entries(x.flux).filter(([, v]) => v).map(([c, v]) => [c, Math.round(v / x.jours)])) }));
  const moyAnnuelle = moyenne(apres.length ? apres : serie);
  masse.moyenne = Math.round(moyAnnuelle);
  masse.parMois = moisListe.map((x) => ({ ...x, ecartMoyenne: r3(x.masse / moyAnnuelle - 1) }));
  // Saisonnalité : seulement les mois (après la période ignorée) assez remplis pour avoir une moyenne.
  const moisSaison = [...parMois.values()].filter((x) => x.joursApres >= (oS.joursMinParMois || 1)).map((x) => ({ mois: x.mois, masse: x.masseApres / x.joursApres }));
  masse.moisSaison = moisSaison.length;
  if (moisSaison.length >= (oS.moisMin || 3)) {
    const haut = moisSaison.reduce((u, v) => (v.masse > u.masse ? v : u));
    const bas = moisSaison.reduce((u, v) => (v.masse < u.masse ? v : u));
    masse.saisonnalite = r3((haut.masse - bas.masse) / moyAnnuelle);
    masse.moisHaut = haut.mois; masse.moisBas = bas.mois;
  } else masse.saisonnalite = null;
  const fluxTotal = {};
  for (const c of cats) { let s = 0; for (let d = 1; d <= N; d++) s += releves[d - 1].flux[c] || 0; if (s) fluxTotal[c] = { total: s, parJour: Math.round(s / N), type: argent.CATEGORIES[c].type }; }
  masse.flux = fluxTotal;
  // Décomposition de la dérive : de la fin de la période ignorée au dernier jour, qui a fait bouger la masse ?
  if (N > ignores + 1) {
    const dec = {};
    for (let d = ignores + 2; d <= N; d++) for (const c of cats) dec[c] = (dec[c] || 0) + signe(c) * (releves[d - 1].flux[c] || 0);
    masse.decomposition = { de: ignores + 1, a: N, variation: serie[N - 1] - serie[ignores], parCategorie: Object.fromEntries(Object.entries(dec).filter(([, v]) => v).sort((u, v) => Math.abs(v[1]) - Math.abs(u[1]))) };
  }
  masse.serie = serie.map((x) => Math.round(x / 100)); // en euros, pour le fichier de données

  // ------------------------------------------------------------ Congestion
  const oC = obj(objectifs, 'congestion.horsEvenement');
  const lignes = [];
  let joursAvecSat = 0;
  for (let d = 1; d <= N; d++) if (releves[d - 1].lignesSat.length) joursAvecSat += 1;
  for (const l of R.lignes) {
    let run = 0; let maxRun = 0; let debutMax = null; let debutRun = null; let total = 0; let totalHors = 0;
    for (let d = 1; d <= N; d++) {
      const sat = releves[d - 1].lignesSat.includes(l.id);
      const hors = lab.code(`${l.de}|electricite`, d) === 0 && lab.code(`${l.vers}|electricite`, d) === 0 && !evenements.some((e) => e.ligne === l.id && lab.jours[e.id] && d >= lab.jours[e.id][0] && d <= lab.jours[e.id][1]);
      if (sat) total += 1;
      if (sat && hors) { totalHors += 1; if (!run) debutRun = d; run += 1; if (run > maxRun) { maxRun = run; debutMax = debutRun; } } else run = 0;
    }
    if (total) lignes.push({ id: l.id, de: l.de, vers: l.vers, maxConsecutifsHors: maxRun, debut: debutMax, joursSatHors: totalHors, joursSat: total, cap: etat.reseau.lignes[l.id].cap, capInitiale: l.capaciteMW, renforts: etat.reseau.lignes[l.id].renforts });
  }
  lignes.sort((a, b) => b.maxConsecutifsHors - a.maxConsecutifsHors || b.joursSat - a.joursSat);
  const congestion = { lignes: lignes.slice(0, 12), joursAvecSaturation: joursAvecSat, ecartPrixMax: r3(Math.max(...releves.map((r) => r.elecEcart))), ecartPrixFin: r3(releves[N - 1].elecEcart), seuil: oC.joursConsecutifsMax };

  // ------------------------------------------------------------ Robots
  const resRobots = [];
  for (const [nom, rb2] of Object.entries(robots)) {
    const s = robotsSuivi[nom];
    const pat = s.patrimoine;
    const capital = rb2.joueur.capitalRecu;
    const final = pat[pat.length - 1];
    const rendement = final / capital - 1;
    const variations = []; for (let i = 1; i < pat.length; i++) variations.push(pat[i] / pat[i - 1] - 1);
    const parProduit = {};
    for (const [o, lignesA] of Object.entries(s.analytique)) {
      if (!o.startsWith('p:')) continue;
      const p = o.slice(2);
      const ventes = lignesA.ventes || 0; const cmv = -(lignesA.cmv || 0); const achats = -(lignesA.achats || 0);
      parProduit[p] = { ventes: euros(ventes), coutVendu: euros(Math.abs(lignesA.cmv || 0)), margeBrute: euros(ventes - Math.abs(lignesA.cmv || 0)), achats: euros(Math.abs(achats)) };
      void cmv;
    }
    const m = s.missions;
    const grouper = (cle) => {
      const g = {};
      for (const x of m) { const k = cle(x); const e = g[k] || (g[k] = { n: 0, paye: 0, km: 0 }); e.n += 1; e.paye += x.paye; e.km += x.km; }
      return Object.fromEntries(Object.entries(g).sort((a, b) => b[1].paye - a[1].paye).slice(0, 8).map(([k, e]) => [k, { n: e.n, paye: euros(e.paye), parKm: e.km ? Math.round(e.paye / e.km) / 100 : null }]));
    };
    const vehicules = {};
    for (const [o, lignesA] of Object.entries(s.analytique)) {
      if (!o.startsWith('v')) continue;
      vehicules[o] = Object.fromEntries(Object.entries(lignesA).map(([p, v]) => [p, euros(v)]));
    }
    // Installation jugée à la création du monde, pour cette graine (voir banc/monde.js) ; une faillite ensuite ne l'exclut pas.
    const inst = rb2.installation || { installe: true, raison: null };
    const installe = inst.installe;
    const finEntreprise = rb2.ent && rb2.ent.statut !== 'active' ? rb2.ent.statut : null;
    // Chronologie du site d'un producteur (tour d'équilibrage n° 2) : jours dans chaque état, et les étapes.
    const chronologie = rb2.chronologie && rb2.chronologie.length ? {
      jours: rb2.chronologie.reduce((acc, c) => { acc[c.etat] = r3((acc[c.etat] || 0) + (c.a - c.de + 1) / 24); return acc; }, {}),
      etapes: rb2.chronologie.filter((c) => c.a - c.de + 1 >= 24).slice(0, 12).map((c) => ({ etat: c.etat, deJour: Math.floor((c.de - 1) / 24) + 1, aJour: Math.floor((c.a - 1) / 24) + 1 })),
      ravitaillements: rb2.distants ? Object.values(rb2.distants).map((d) => ({ produit: d.produit, source: d.source, vehicule: d.typeVehicule, tournees: d.tournees })) : [],
    } : null;
    // Producteur (tour 3) : prix réalisé, coût complet par unité vendue (ventes − résultat), capital du site, part de la
    // demande de la ville. Le résultat est la somme des postes du compte de résultat (stocks compris).
    let economie = null;
    if (rb2.metier === 'producteur' && rb2.site && rb2.def && rb2.def.recette) {
      const produit = R.recetteParId[rb2.def.recette].sortie;
      const v = s.vendu[produit] || { q: 0, valeur: 0 };
      const resultat = Object.values(s.postes).reduce((a, b) => a + b, 0);
      const site = etat.sites[rb2.site.id] || rb2.site;
      const demande = (R.demandeJour[rb2.villeBanc] || {})[produit] || 0;
      const pnj = R.etablissements.filter((d) => d.produit === produit && d.ville === rb2.villeBanc).map((d) => etat.agents[d.id]).filter((a) => a && a.statut === 'actif');
      economie = {
        produit, qVendueJour: r3(v.q / N),
        prixRealise: v.q > 0 ? euros(v.valeur / v.q) : null,
        coutComplet: v.q > 0 ? euros((v.valeur - resultat) / v.q) : null,
        coutPnj: pnj.length ? euros(pnj.reduce((a, x) => a + x.coutUnitaire, 0) / pnj.length) : null,
        prixDepart: euros((R.prixDepart[rb2.villeBanc] || {})[produit] || 0),
        capitalSite: euros(site.valeurConstruction || 0),
        capaciteJour: rb2.def.capaciteJour,
        partDemandeVille: demande > 0 ? r3(rb2.def.capaciteJour / demande) : null,
      };
    }
    // Spéculateur sur événements (tour 3) : chacun de ses paris (ouverture → sortie), pour décomposer son résultat.
    let paris = null;
    if (Array.isArray(rb2.trace)) {
      paris = [];
      const ouverts = {};
      for (const t of rb2.trace) {
        if (t.ouvre) ouverts[t.ouvre] = t;
        else if (t.sort) {
          const o = ouverts[t.sort] || {};
          paris.push({ produit: t.sort, evenement: o.ev || null, gain: r3(t.prix / t.cout - 1), servi: r3(o.q ? t.stock / o.q : 1), heures: o.h != null ? t.h - o.h : null, finEvenement: t.fini });
          delete ouverts[t.sort];
        } else if (t.ignore) paris.push({ produit: t.ignore, evenement: t.ev, ignore: true });
        else if (t.abandon) { const o = ouverts[t.abandon] || {}; paris.push({ produit: t.abandon, evenement: o.ev || null, abandon: true }); delete ouverts[t.abandon]; }
      }
      for (const o of Object.values(ouverts)) paris.push({ produit: o.ouvre, evenement: o.ev, enCours: true });
    }
    resRobots.push({
      nom, metier: rb2.metier, filiere: rb2.filiere || null, economie, paris, ville: rb2.villeBanc, type: rb2.type || null, installe, raisonNonInstalle: inst.raison, finEntreprise,
      capital: euros(capital), final: euros(final), rendement: r3(rendement), rendementAnnuel: r3(rendement * 365 / N), volatilite: r3(ecartType(variations)),
      decomposition: {
        postes: Object.fromEntries(Object.entries(s.postes).filter(([, v]) => v).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([p, v]) => [p, euros(v)])),
        parProduit: Object.fromEntries(Object.entries(parProduit).sort((a, b) => Math.abs(b[1].margeBrute) - Math.abs(a[1].margeBrute)).slice(0, 8)),
        missions: m.length ? { n: m.length, paye: euros(m.reduce((a, x) => a + x.paye, 0)), parProduit: grouper((x) => x.produit), parRoute: grouper((x) => `${x.origine}→${x.destination}`), parType: grouper((x) => x.type), parOrigine: grouper((x) => x.origine), enRetard: m.filter((x) => !x.aLHeure).length } : null,
        vehicules: Object.keys(vehicules).length ? vehicules : null,
      },
      erreurs: Object.entries(rb2.erreurs || {}).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${k} (${n})`),
      chronologie,
    });
  }

  // ------------------------------------------------------------ Filières : entrées débutant
  const oF = obj(objectifs, 'filieres.entreeDebutant');
  const ctx = sim.contexte(etat.dernierPas);
  const filieres = [];
  for (const f of R.filieres) {
    const entrees = [];
    for (const typeId of f.debutant) for (const v of villes) {
      const e = concurrents.estimer(ctx, v, typeId);
      if (e) entrees.push({ type: typeId, ville: v, marge: r3(e.marge), besoinCapital: euros(e.besoinCapital) });
    }
    entrees.sort((a, b) => b.marge - a.marge);
    const accessibles = entrees.filter((e) => e.besoinCapital <= oF.capitalMax && e.marge >= oF.margeMin && e.marge <= oF.margeMax).sort((a, b) => a.besoinCapital - b.besoinCapital);
    filieres.push({ id: f.id, nom: f.nom, meilleure: entrees[0] || null, pire: entrees[entrees.length - 1] || null, accessible: accessibles[0] || null, nbAccessibles: accessibles.length, nbEntrees: entrees.length, tropRentables: entrees.filter((e) => e.besoinCapital <= oF.capitalMax && e.marge > oF.margeMax).slice(0, 3) });
  }

  // ------------------------------------------------------------ PNJ
  const pf = releves[N - 1].pnj;
  const socs = Object.values(etat.societes.liste);
  const parTemperament = R.temperaments.map((tp) => {
    const ss = socs.filter((x) => x.temperament === tp.id && !x.transport && !x.negoce);
    const st = ss.reduce((a, x) => ({ o: a.o + x.stats.sitesOuverts, e: a.e + x.stats.extensions, f: a.f + x.stats.fermetures, r: a.r + x.stats.reprises }), { o: 0, e: 0, f: 0, r: 0 });
    return { id: tp.id, nom: tp.nom, societes: ss.length, actives: ss.filter((x) => x.statut === 'active').length, faillites: ss.filter((x) => x.statut === 'faillite').length, ouvertures: st.o, extensions: st.e, fermetures: st.f, reprises: st.r };
  });
  // Vie des entreprises par métier : production (établissements), transport (flottes), négoce (comptoirs).
  const metierDe = (x) => (x.transport ? 'transport' : x.negoce ? 'negoce' : 'production');
  const parMetier = ['production', 'transport', 'negoce'].map((m) => {
    const ss = socs.filter((x) => metierDe(x) === m);
    const somme = (k) => ss.reduce((a, x) => a + (x.stats[k] || 0), 0);
    return { id: m, societes: ss.length, actives: ss.filter((x) => x.statut === 'active').length, faillites: ss.filter((x) => x.statut === 'faillite').length, ouvertures: somme('sitesOuverts'), extensions: somme('extensions'), fermetures: somme('fermetures'), reprises: somme('reprises') };
  });
  const cpt = releves.map((r) => r.pnj.comptoirs || { tresorerie: 0 });
  const negoce = {
    actifsDebut: cpt[0].actif || 0, actifsFin: cpt[N - 1].actif || 0, actifsMin: Math.min(...cpt.map((c) => c.actif || 0)),
    chantiersFin: cpt[N - 1].chantier || 0, fermesFin: (cpt[N - 1].liquidation || 0) + (cpt[N - 1].abandonne || 0),
    tresorerieFin: cpt[N - 1].tresorerie, partMasseFin: releves[N - 1].masse ? cpt[N - 1].tresorerie / releves[N - 1].masse : 0,
  };
  const journal = socs.flatMap((x) => x.journal.map((e) => ({ t: e.t, texte: e.texte }))).filter((e) => /faillite|ferm|reprend|reprise|ouvr|agrandi/i.test(e.texte)).sort((a, b) => a.t - b.t);
  const pnj = {
    creations: pf.ouverts - pnj0.ouverts, extensions: pf.extensions, fermetures: pf.fermetures, reprises: pf.reprises, renflouements: pf.renflouements || 0, faillites: pf.faillites - pnj0.faillites, actives: pf.actives, total: pf.total,
    parTemperament, parMetier, negoce, journal: journal.slice(-12).map((e) => ({ jour: lab.jourDe(e.t), texte: e.texte })),
    concurrents: etat.idsEntreprises.map((id) => etat.agents[id]).filter((e) => e && e.concurrent).length,
  };

  // ------------------------------------------------------------ Événements
  const evs = evenements.map((e) => ({
    id: e.id, type: e.type, nom: e.nom, villes: e.villes, ligne: e.ligne, origine: e.origine, statut: e.statut,
    jours: lab.jours[e.id] || null, dureeH: Math.round((e.finT - e.debutT) / 3600000),
    zone: lab.zones[e.id] ? { produitsDirects: lab.zones[e.id].produitsDirects, produitsAval: lab.zones[e.id].produitsAval, nbDirect: lab.zones[e.id].direct.size, nbIndirect: lab.zones[e.id].indirect.size } : null,
    amplitude: amplitudes[e.id] || null,
  }));

  // ------------------------------------------------------------ Diagnostics : étiquette de chaque incident
  for (const x of incidents) {
    const e = lab.etiquette(`${x.ville}|${x.produit}`, x.jour);
    x.etiquette = e.etiquette;
    x.evenements = e.evenements.map((id) => `${nomEv[id] ? nomEv[id].nom : id} (${id})`);
    x.date = dateDuJour(x.jour);
  }

  // ------------------------------------------------------------ Performance et conservation
  const tFin = tailles[tailles.length - 1];
  const t30 = tailles.length > 1 ? tailles[tailles.length - 2] : null;
  const avecBase = tailles.filter((x) => x.lignes !== undefined);
  const perfRes = {
    ...perf, msParPas: r3(perf.msParPas), msParPasMax: r3(perf.msParPasMax), joursParSeconde: r3(N / (perf.ms / 1000)),
    octetsEtat: tFin ? tFin.octets : null, octetsEtatAvant: t30 ? t30.octets : null,
    lignesBase: avecBase.length ? avecBase[avecBase.length - 1].lignes : null,
    projectionLignesAn: avecBase.length >= 2 ? Math.round((avecBase[avecBase.length - 1].lignes - avecBase[0].lignes) / Math.max(1, avecBase[avecBase.length - 1].jour - avecBase[0].jour) * 365) : null,
  };
  const nbConservation = conservation.argent.length + conservation.matiere.length + conservation.compta.length;

  return {
    id: `${job.scenario.id}~g${job.graine}`, scenario: job.scenario.id, graine: job.graine, graineMonde: monde.reglagesAppliques['monde.graine'], jours: N, dateDepart: job.dateDepart,
    reglagesAppliques: monde.reglagesAppliques, empreinteEtatFinal: brut.empreinteEtatFinal, nonInstalles: monde.nonInstalles, nonViables: monde.nonViables || [],
    perf: perfRes,
    conservation: { ok: nbConservation === 0, nb: nbConservation, argent: conservation.argent.slice(0, 5), matiere: conservation.matiere.slice(0, 5), compta: conservation.compta.slice(0, 5) },
    essentiels: { produits: essentiels, parVilleProduit: parVP, moyennes: satMoy, recuperations: recEss },
    prix: { reference: oPH.reference || 'depart', hors: prixHors, pendant: prixPendant, recuperations: recPrix },
    masse, congestion, robots: resRobots, filieres, pnj, evenements: evs,
    fret: brut.fretStats, incidents,
    injecte: brut.injecte,
  };
}

module.exports = { analyserSimulation, moyenne };
