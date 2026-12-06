'use strict';
/*
 * Banc d'équilibrage — AGRÉGATION de toutes les simulations d'un passage.
 *
 *   1. pour chaque scénario, chaque objectif de regles/objectifs-equilibrage.json est évalué sur
 *      la DISTRIBUTION de toutes les graines (médiane, 10e et 90e centiles, pire cas) ; la statistique
 *      qui décide est celle du champ « decision » de l'objectif ;
 *   2. un objectif qui n'a pas de sens dans un scénario (mécanisme désactivé, durée trop courte) n'est
 *      pas évalué, et la raison est donnée ;
 *   3. les échecs deviennent des PROBLÈMES précis (une ville et un produit, un robot, une ligne...),
 *      classés par gravité = poids de l'objectif × ampleur du dépassement × part des graines touchées ;
 *      chacun porte son diagnostic et ses « lieux » (villes, produits, jours) ;
 *   4. les problèmes qui partagent un lieu (même ville, même produit, mêmes jours) sont rapprochés.
 */

const { r3 } = require('../utilitaires');
// Durée minimale (jours) pour évaluer un rendement annuel des robots (seuil de l'analyse, pas une règle du jeu).
const JOURS_MIN_RENDEMENT = 30;

const quantile = (xs, q) => {
  const s = xs.filter((x) => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * q;
  const a = Math.floor(i);
  return s[a] + (s[Math.min(s.length - 1, a + 1)] - s[a]) * (i - a);
};
const pc = (x, d = 1) => (x == null || !Number.isFinite(x) ? '—' : `${x >= 0 ? '+' : ''}${(x * 100).toFixed(d).replace('.', ',')} %`);
const pc0 = (x, d = 1) => (x == null || !Number.isFinite(x) ? '—' : `${(x * 100).toFixed(d).replace('.', ',')} %`);

/** Distribution d'une liste de valeurs : médiane, p10, p90, min, max, n. */
function distribution(xs) {
  const v = xs.filter((x) => x !== null && x !== undefined && Number.isFinite(x));
  if (!v.length) return { n: 0, mediane: null, p10: null, p90: null, min: null, max: null };
  return { n: v.length, mediane: r3(quantile(v, 0.5)), p10: r3(quantile(v, 0.1)), p90: r3(quantile(v, 0.9)), min: r3(Math.min(...v)), max: r3(Math.max(...v)) };
}

// Statistique qui décide (sur une distribution où « plus haut = pire » si sens = 'haut').
function decisive(dist, decision, sens) {
  if (!dist || !dist.n) return null;
  if (decision === 'mediane') return dist.mediane;
  if (decision === 'p90') return sens === 'haut' ? dist.p90 : dist.p10;
  return sens === 'haut' ? dist.max : dist.min;
}

function nomVille(R, v) { return R.villeParId[v] ? R.villeParId[v].nom : v; }
function nomProduit(R, p) { return R.ressourceParId[p] ? R.ressourceParId[p].nom.toLowerCase() : p; }
function nomMarche(R, cle) { const [v, p] = cle.split('|'); return `${nomProduit(R, p)} · ${nomVille(R, v)}`; }

/*
 * Évalue un objectif pour un scénario.
 * Retourne { id, nom, scenario, periode, statut, raison?, valeur, seuil, distribution, grainesEnEchec, detail, problemes: [...] }
 */
function evaluer(o, scenario, runs, R) {
  const res = { id: o.id, nom: o.nom, scenario: scenario.id, periode: 'toute la période', statut: 'non évalué', valeur: null, seuil: '', distribution: null, grainesEnEchec: null, detail: '', problemes: [] };
  const manque = (o.exige || []).filter((m) => !scenario.mecanismes[m]);
  if (manque.length) { res.raison = `mécanisme désactivé dans ce scénario : ${manque.join(', ')}`; return res; }
  const n = runs.length;
  const jours = runs[0].jours;
  const echec = (k) => `${k}/${n}`;
  const probleme = (p) => res.problemes.push({ objectif: o.id, scenario: scenario.id, poids: o.poids || 1, ...p });

  switch (o.id) {
    case 'conservation': {
      const ko = runs.filter((r) => !r.conservation.ok);
      res.statut = ko.length ? 'non atteint' : 'atteint';
      res.valeur = ko.length ? `${ko.length} simulation(s) en écart` : 'exact';
      res.seuil = 'aucun écart, chaque jour, au centime';
      res.grainesEnEchec = echec(ko.length);
      res.detail = ko.length ? ko.slice(0, 3).map((r) => `${r.id} : ${[...r.conservation.argent.map((x) => `J${x.jour} masse ${x.masse} ≠ sources−puits ${x.solde} ou comptes ${x.somme}`), ...r.conservation.matiere.map((x) => `J${x.jour} matière ${x.produits.map((y) => y.produit).join(', ')}`), ...r.conservation.compta.map((x) => `J${x.jour} ${x.entreprise} ${x.probleme}`)].slice(0, 3).join(' ; ')}`).join(' | ') : `${n} simulations × ${jours} jours exactes`;
      return res;
    }
    case 'metiers.rendement':
    case 'metiers.ecart':
    case 'metiers.effetVille': {
      if (jours < JOURS_MIN_RENDEMENT) { res.raison = `durée trop courte (moins de ${JOURS_MIN_RENDEMENT} jours) pour un rendement annuel`; return res; }
      const tous = runs.flatMap((r) => r.robots.filter((x) => x.installe).map((x) => ({ ...x, graine: r.graine, run: r.id })));
      // Métiers qui n'ont d'objet qu'avec des événements (le spéculateur) : sans événement, mesurés mais pas évalués.
      const horsJugement = scenario.mecanismes.evenements ? [] : (o.metiersAvecEvenements || []);
      const robots = tous.filter((x) => !horsJugement.includes(x.metier));
      const mesures = horsJugement.map((m) => { const d = distribution(tous.filter((x) => x.metier === m).map((x) => x.rendementAnnuel)); return d.n ? `${m} : mesuré ${pc(d.mediane)} par an (médiane de ${d.n} robots), non évalué sans événement` : null; }).filter(Boolean);
      if (mesures.length) res.horsEvaluation = mesures;
      // Diagnostic d'un métier : rendement par ville, sources de gain (postes du compte de résultat, médiane
      // par robot), robots exclus (non installés) avec la graine et la raison.
      const detailMetier = (m) => {
        const xs = robots.filter((x) => x.metier === m);
        const parVille = {};
        for (const x of xs) (parVille[x.ville] = parVille[x.ville] || []).push(x.rendementAnnuel);
        const postes = {};
        for (const x of xs) for (const [k, v] of Object.entries((x.decomposition && x.decomposition.postes) || {})) (postes[k] = postes[k] || []).push(v);
        const exclus = runs.flatMap((r) => r.robots.filter((x) => x.metier === m && !x.installe).map((x) => `${x.nom} (graine ${r.graine} : ${x.raisonNonInstalle || 'raison inconnue'})`));
        const ruines = runs.flatMap((r) => r.robots.filter((x) => x.metier === m && x.installe && x.finEntreprise).map((x) => `${x.nom} (graine ${r.graine} : ${x.finEntreprise})`));
        return {
          parVille: Object.fromEntries(Object.entries(parVille).map(([v, rs]) => [v, { mediane: r3(quantile(rs, 0.5)), n: rs.length }]).sort((a, b) => b[1].mediane - a[1].mediane)),
          sources: Object.fromEntries(Object.entries(postes).map(([k, vs]) => [k, Math.round(quantile(vs.concat(Array(Math.max(0, xs.length - vs.length)).fill(0)), 0.5))]).filter(([, v]) => v).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 10)),
          robots: xs.length, exclus, ruines,
        };
      };
      if (!robots.length) { res.raison = tous.length ? `aucun robot évalué dans ce scénario (${mesures.join(' ; ')})` : 'aucun robot installé'; return res; }
      const parMetier = {};
      for (const m of (o.metiers || ['producteur', 'transporteur', 'speculateur']).filter((x) => !horsJugement.includes(x))) parMetier[m] = distribution(robots.filter((x) => x.metier === m).map((x) => x.rendementAnnuel));
      if (o.id === 'metiers.rendement') {
        res.seuil = `entre ${pc(o.min, 0)} et ${pc(o.max, 0)} par an (médiane)`;
        const presents = Object.entries(parMetier).filter(([, d]) => d.n);
        const hors = presents.filter(([, d]) => d.mediane < o.min || d.mediane > o.max);
        res.statut = hors.length ? 'non atteint' : 'atteint';
        res.valeur = presents.map(([m, d]) => `${m} ${pc(d.mediane)}`).join(', ');
        res.distribution = parMetier;
        res.detail = presents.map(([m, d]) => `${m} : ${d.n} robots, p10 ${pc(d.p10)}, p90 ${pc(d.p90)}, de ${pc(d.min)} à ${pc(d.max)}`).join(' ; ');
        for (const [m, d] of hors) {
          const ex = d.mediane < o.min ? (o.min - d.mediane) / Math.max(0.1, o.min) : (d.mediane - o.max) / Math.max(0.1, o.max);
          probleme({ titre: `Métier ${m} ${d.mediane < o.min ? 'pas assez' : 'trop'} rentable : médiane ${pc(d.mediane)} par an (cible ${pc(o.min, 0)} à ${pc(o.max, 0)})`, ampleur: ex, part: 1, type: 'metier', metier: m, detailMetier: detailMetier(m), lieux: { villes: [], produits: [] } });
        }
      } else if (o.id === 'metiers.ecart') {
        const meds = Object.entries(parMetier).filter(([, d]) => d.n).map(([m, d]) => [m, d.mediane]);
        if (meds.length < 2) { res.raison = 'moins de deux métiers représentés'; return res; }
        const best = meds.reduce((a, b) => (b[1] > a[1] ? b : a));
        const worst = meds.reduce((a, b) => (b[1] < a[1] ? b : a));
        const rapport = worst[1] > 0 ? best[1] / worst[1] : Infinity;
        res.seuil = `≤ ${o.rapportMax}`;
        res.valeur = Number.isFinite(rapport) ? rapport.toFixed(2).replace('.', ',') : `moins bon métier ≤ 0 (${worst[0]} ${pc(worst[1])})`;
        res.statut = rapport <= o.rapportMax ? 'atteint' : 'non atteint';
        res.detail = `meilleur : ${best[0]} ${pc(best[1])} ; moins bon : ${worst[0]} ${pc(worst[1])}`;
        if (res.statut === 'non atteint') probleme({ titre: `Écart entre métiers : ${best[0]} ${pc(best[1])} contre ${worst[0]} ${pc(worst[1])} (rapport ${res.valeur}, limite ${o.rapportMax})`, ampleur: Number.isFinite(rapport) ? rapport / o.rapportMax - 1 : 2, part: 1, type: 'metier', metier: worst[0], detailMetier: detailMetier(worst[0]), detailMeilleur: { metier: best[0], ...detailMetier(best[0]) }, lieux: { villes: [], produits: [] } });
      } else {
        res.seuil = `aucun robot au-dessus de ${pc(o.alerteHaut, 0)} ni sous ${pc(o.alerteBas, 0)} par an`;
        const metiers = new Set((o.metiers || ['producteur', 'transporteur', 'speculateur']).filter((x) => !horsJugement.includes(x)));
        const vises = robots.filter((x) => metiers.has(x.metier));
        const hors = vises.filter((x) => x.rendementAnnuel > o.alerteHaut || x.rendementAnnuel < o.alerteBas);
        const grainesKO = new Set(hors.map((x) => x.graine));
        res.statut = hors.length ? 'non atteint' : 'atteint';
        res.valeur = `${hors.length} robot(s) hors norme sur ${vises.length}`;
        res.grainesEnEchec = echec(grainesKO.size);
        const spread = {};
        for (const m of [...metiers]) { const d = distribution(vises.filter((x) => x.metier === m).map((x) => x.rendementAnnuel)); if (d.n) spread[m] = d; }
        res.distribution = spread;
        res.detail = Object.entries(spread).map(([m, d]) => `${m} : écart p90 − p10 = ${pc(d.p90 - d.p10)}`).join(' ; ');
        // Un problème par robot (nom) hors norme, regroupé sur les graines.
        const parNom = {};
        for (const x of hors) (parNom[x.nom] = parNom[x.nom] || []).push(x);
        for (const [nom, xs] of Object.entries(parNom)) {
          const pire = xs.reduce((a, b) => (Math.abs(b.rendementAnnuel) > Math.abs(a.rendementAnnuel) ? b : a));
          const haut = pire.rendementAnnuel > o.alerteHaut;
          const ex = haut ? (pire.rendementAnnuel - o.alerteHaut) / o.alerteHaut : (o.alerteBas - pire.rendementAnnuel) / Math.abs(o.alerteBas);
          const memeMetier = vises.filter((y) => y.metier === pire.metier && y.nom !== nom);
          const ailleurs = {};
          for (const y of memeMetier) (ailleurs[y.ville] = ailleurs[y.ville] || []).push(y.rendementAnnuel);
          const produits = new Set();
          const dec = pire.decomposition || {};
          if (dec.missions) Object.keys(dec.missions.parProduit || {}).slice(0, 3).forEach((p) => produits.add(p));
          Object.keys(dec.parProduit || {}).slice(0, 3).forEach((p) => produits.add(p));
          const villes = new Set([pire.ville]);
          if (dec.missions) Object.keys(dec.missions.parOrigine || {}).slice(0, 2).forEach((v) => villes.add(v));
          probleme({
            titre: `Robot ${nom} (${pire.metier}${pire.filiere ? `, ${pire.filiere}` : ''}, ${nomVille(R, pire.ville)}) ${haut ? 'trop' : 'pas assez'} rentable : ${pc(pire.rendementAnnuel)} par an (${xs.length}/${n} graines hors norme)`,
            ampleur: ex, part: new Set(xs.map((x) => x.graine)).size / n, type: 'robot', robot: pire, exclus: detailMetier(pire.metier).exclus,
            comparaison: Object.fromEntries(Object.entries(ailleurs).map(([v, rs]) => [v, r3(quantile(rs, 0.5))])),
            lieux: { villes: [...villes], produits: [...produits] },
          });
        }
      }
      if (mesures.length) res.detail = [res.detail, ...mesures].filter(Boolean).join(' ; ');
      return res;
    }
    case 'filieres.entreeDebutant': {
      res.seuil = `dans chaque filière, un site débutant < ${o.capitalMax.toLocaleString('fr-FR')} € avec ${pc0(o.margeMin, 0)} à ${pc0(o.margeMax, 0)} de marge`;
      const ids = runs[0].filieres.map((f) => f.id);
      const ko = [];
      for (const id of ids) {
        const fs = runs.map((r) => r.filieres.find((f) => f.id === id));
        const ok = fs.filter((f) => f.accessible).length;
        const part = 1 - ok / n;
        const passe = o.decision === 'pire' ? ok === n : ok / n >= 0.5;
        if (!passe) {
          const f = fs[0];
          const trop = fs.flatMap((x) => x.tropRentables);
          const m = distribution(fs.map((x) => x.meilleure && x.meilleure.marge));
          ko.push(f.nom);
          const ex = trop.length ? (m.mediane - o.margeMax) / o.margeMax : f.meilleure ? Math.max(0.1, (o.margeMin - m.mediane) / o.margeMin) : 1;
          probleme({ titre: `Filière « ${f.nom} » : pas d'entrée débutant dans la fourchette (${trop.length ? `trop rentable : meilleure marge ${pc0(m.mediane)}` : `meilleure marge ${pc0(m.mediane)}`})`, ampleur: Math.max(0.05, ex), part, type: 'filiere', filiere: fs, lieux: { villes: f.meilleure ? [f.meilleure.ville] : [], produits: [] } });
        }
      }
      res.statut = ko.length ? 'non atteint' : 'atteint';
      res.valeur = ko.length ? `${ko.length} filière(s) sans entrée : ${ko.join(', ')}` : `${ids.length} filières`;
      return res;
    }
    case 'masse.derive': {
      if (jours < (o.joursMin || 30)) { res.raison = `durée trop courte (moins de ${o.joursMin || 30} jours)`; return res; }
      const pentes = distribution(runs.map((r) => (r.masse.pente90j == null ? null : Math.abs(r.masse.pente90j))));
      const p = decisive(pentes, o.decision, 'haut');
      if (p === null) { res.raison = 'pente non mesurable (période trop courte après les jours ignorés)'; return res; }
      res.seuil = `pente ≤ ${pc0(o.penteMax90j, 0)} par 90 jours (après J${o.joursIgnores || 0})`;
      res.valeur = `pente ${pc0(p)} / 90 j`;
      res.distribution = { pente: pentes };
      const ko = runs.filter((r) => r.masse.pente90j != null && Math.abs(r.masse.pente90j) > o.penteMax90j);
      res.grainesEnEchec = echec(ko.length);
      res.statut = p <= o.penteMax90j ? 'atteint' : 'non atteint';
      res.detail = `pente : médiane ${pc0(pentes.mediane)}, pire ${pc0(pentes.max)} ; par graine : ${runs.map((r) => `g${r.graine} ${pc(r.masse.pente90j)}`).join(', ')}`;
      if (res.statut === 'non atteint') {
        const pire = runs.reduce((u, v) => (Math.abs(v.masse.pente90j || 0) > Math.abs(u.masse.pente90j || 0) ? v : u));
        probleme({ titre: `Masse monétaire : dérive de ${pc(pire.masse.pente90j)} par 90 jours (graine ${pire.graine}, limite ${pc0(o.penteMax90j, 0)})`, ampleur: p / o.penteMax90j - 1, part: ko.length / n, type: 'masse', run: pire, lieux: { villes: [], produits: [] } });
      }
      return res;
    }
    case 'masse.saisonnalite': {
      const amps = distribution(runs.map((r) => r.masse.saisonnalite));
      const a = decisive(amps, o.decision, 'haut');
      if (a === null) { res.raison = `moins de ${o.moisMin || 3} mois mesurables`; return res; }
      res.seuil = `amplitude des moyennes mensuelles ≤ ${pc0(o.amplitudeMax, 0)} de la moyenne`;
      res.valeur = `amplitude ${pc0(a)}`;
      res.distribution = { amplitude: amps };
      const ko = runs.filter((r) => r.masse.saisonnalite != null && r.masse.saisonnalite > o.amplitudeMax);
      res.grainesEnEchec = echec(ko.length);
      res.statut = a <= o.amplitudeMax ? 'atteint' : 'non atteint';
      res.detail = runs.map((r) => `g${r.graine} ${pc0(r.masse.saisonnalite)}${r.masse.moisHaut ? ` (haut ${r.masse.moisHaut}, bas ${r.masse.moisBas})` : ''}`).join(' ; ');
      if (res.statut === 'non atteint') {
        const pire = runs.reduce((u, v) => ((v.masse.saisonnalite || 0) > (u.masse.saisonnalite || 0) ? v : u));
        probleme({ titre: `Masse monétaire : saisonnalité de ${pc0(pire.masse.saisonnalite)} (plus haut ${pire.masse.moisHaut}, plus bas ${pire.masse.moisBas}, graine ${pire.graine} ; limite ${pc0(o.amplitudeMax, 0)})`, ampleur: a / o.amplitudeMax - 1, part: ko.length / n, type: 'masse', run: pire, lieux: { villes: [], produits: [] } });
      }
      return res;
    }
    case 'essentiels.horsEvenement': {
      res.periode = 'hors événement';
      res.seuil = `moyenne ≥ ${pc0(o.moyenneMin, 0)} par ville, chaque jour ≥ ${pc0(o.jourMin, 0)}`;
      const pireMoy = distribution(runs.map((r) => Math.min(...r.essentiels.parVilleProduit.filter((x) => x.moyenne !== null).map((x) => x.moyenne))));
      const pireJour = distribution(runs.map((r) => Math.min(...r.essentiels.parVilleProduit.filter((x) => x.min !== null).map((x) => x.min))));
      const cas = runs.map((r) => r.essentiels.parVilleProduit.reduce((a, x) => a + x.joursSousJourMin, 0));
      const m = decisive(pireMoy, o.decision, 'bas'); const j = decisive(pireJour, o.decision, 'bas');
      if (m === null && j === null) { res.raison = 'aucun jour hors événement après la période de chauffe (durée trop courte, ou événements partout)'; return res; }
      res.valeur = `pire moyenne ${pc0(m)}, pire jour ${pc0(j)}`;
      res.distribution = { pireMoyenne: pireMoy, pireJour, casSousJourMin: distribution(cas) };
      // Où et quand est le pire jour (toutes graines), et quels événements couraient ce jour-là ailleurs.
      const lePire = runs.flatMap((r) => r.essentiels.parVilleProduit.filter((x) => x.min !== null).map((x) => ({ ...x, graine: r.graine }))).reduce((a, b) => (!a || b.min < a.min ? b : a), null);
      if (lePire) {
        res.pireJourLieu = { ville: lePire.ville, produit: lePire.produit, jour: lePire.minJour, graine: lePire.graine, servi: lePire.min, evenementsAilleurs: lePire.evenementsAilleurs || [] };
        res.valeur += ` (${nomProduit(R, lePire.produit)} à ${nomVille(R, lePire.ville)}, J${lePire.minJour}, graine ${lePire.graine}${(lePire.evenementsAilleurs || []).length ? ` ; en cours ou en récupération ailleurs : ${lePire.evenementsAilleurs.slice(0, 3).join(', ')}` : ''})`;
      }
      const ko = runs.filter((r) => r.essentiels.parVilleProduit.some((x) => (x.moyenne !== null && x.moyenne < o.moyenneMin) || (x.min !== null && x.min < o.jourMin)));
      res.grainesEnEchec = echec(ko.length);
      res.statut = (m === null || m >= o.moyenneMin) && (j === null || j >= o.jourMin) ? 'atteint' : 'non atteint';
      const total = runs[0].essentiels.parVilleProduit.reduce((a, x) => a + x.jours, 0);
      res.detail = `${cas.reduce((a, b) => a + b, 0)} ville-jours sous ${pc0(o.jourMin, 0)} hors événement (sur ≈ ${(total * n).toLocaleString('fr-FR')}) ; moyennes : ${runs[0].essentiels.produits.map((p) => `${nomProduit(R, p)} ${pc0(quantile(runs.map((r) => r.essentiels.moyennes[p].hors), 0.5))}`).join(', ')}`;
      // Un problème par (ville, produit) fautif.
      const parCle = {};
      for (const r of runs) for (const x of r.essentiels.parVilleProduit) {
        if (!((x.moyenne !== null && x.moyenne < o.moyenneMin) || (x.min !== null && x.min < o.jourMin))) continue;
        const k = `${x.ville}|${x.produit}`;
        (parCle[k] = parCle[k] || []).push({ ...x, run: r });
      }
      for (const [k, xs] of Object.entries(parCle)) {
        const pire = xs.reduce((a, b) => ((b.min ?? 1) < (a.min ?? 1) ? b : a));
        const ex = Math.max((o.jourMin - (pire.min ?? 1)) / o.jourMin, (o.moyenneMin - (pire.moyenne ?? 1)) / o.moyenneMin, 0.02);
        const jours2 = xs.reduce((a, x) => a + x.joursSousJourMin, 0);
        const incidents = (pire.run.incidents || []).filter((i) => `${i.ville}|${i.produit}` === k && i.etiquette === 'hors');
        const diag = incidents.find((i) => i.jour === pire.minJour) || incidents[0] || null;
        probleme({
          titre: `${nomProduit(R, pire.produit)[0].toUpperCase()}${nomProduit(R, pire.produit).slice(1)} mal servi à ${nomVille(R, pire.ville)} hors événement : ${pc0(pire.min)} au pire (J${pire.minJour}, graine ${pire.run.graine}), moyenne ${pc0(pire.moyenne)} ; ${jours2} jour(s) sous ${pc0(o.jourMin, 0)}, ${xs.length}/${n} graines`,
          ampleur: ex * (1 + Math.log10(1 + jours2)), part: xs.length / n, type: 'approvisionnement', diagnostic: diag,
          lieux: { villes: [pire.ville], produits: [pire.produit], jours: xs.map((x) => ({ graine: x.run.graine, jour: x.minJour })) },
        });
      }
      return res;
    }
    case 'essentiels.recuperation':
    case 'prix.recuperation': {
      res.periode = 'après un événement';
      const ess = o.id === 'essentiels.recuperation';
      const cas = runs.flatMap((r) => (ess ? r.essentiels.recuperations : r.prix.recuperations).filter((x) => x.observable).map((x) => ({ ...x, run: r })));
      if (!cas.length) { res.raison = ess ? 'aucun essentiel n\'est passé sous le seuil pendant un événement (ou la fin de l\'événement est trop proche de la fin de la simulation)' : 'aucun marché ne s\'est écarté de plus de la tolérance pendant un événement'; res.statut = 'non évalué'; return res; }
      const ko = cas.filter((x) => x.joursRetour === null || x.joursRetour > o.joursMax);
      const parRun = runs.map((r) => ko.filter((x) => x.run === r).length / Math.max(1, cas.filter((x) => x.run === r).length));
      const d = distribution(parRun);
      const v = decisive(d, o.decision, 'haut');
      res.seuil = ess ? `retour ≥ ${pc0(o.seuil, 0)} en ${o.joursMax} jours au plus` : `retour dans ±${pc0(o.tolerance, 0)} du niveau normal en moins de ${o.joursMax} jours`;
      res.valeur = `${ko.length} retour(s) trop lent(s) sur ${cas.length} (part décisive ${pc0(v)})`;
      res.distribution = { partTropLents: d, joursRetour: distribution(cas.map((x) => (x.joursRetour === null ? NaN : x.joursRetour))) };
      res.grainesEnEchec = echec(runs.filter((r) => ko.some((x) => x.run === r)).length);
      res.statut = v === 0 || v === null ? 'atteint' : 'non atteint';
      res.detail = `durée de retour : médiane ${res.distribution.joursRetour.mediane ?? '—'} j, max ${res.distribution.joursRetour.max ?? '—'} j ; ${ko.filter((x) => x.joursRetour === null).length} jamais revenus avant la fin`;
      if (!ess) {
        // Tour 3 : comparaison avec l'ancienne référence (7 jours avant l'événement, même pollués par un autre événement).
        const tous = runs.flatMap((r) => r.prix.recuperations.map((x) => ({ ...x, run: r })));
        const anciens = tous.filter((x) => x.ancien && x.ancien.observable);
        const anciensKo = anciens.filter((x) => x.ancien.joursRetour === null || x.ancien.joursRetour > o.joursMax);
        const cleCas = (x) => `${x.run.graine}|${x.run.scenario}|${x.evenement}|${x.marche}`;
        const encoreKo = new Set(ko.map(cleCas));
        const fauxPositifs = anciensKo.filter((x) => !encoreKo.has(cleCas(x)));
        res.comparaisonReference = {
          ancienne: { cas: anciens.length, tropLents: anciensKo.length, jamais: anciensKo.filter((x) => x.ancien.joursRetour === null).length },
          nouvelle: { cas: cas.length, tropLents: ko.length, jamais: ko.filter((x) => x.joursRetour === null).length },
          fauxPositifs: fauxPositifs.length,
          dontEcartes: fauxPositifs.filter((x) => x.ecarte).length,
          dontInterrompus: fauxPositifs.filter((x) => x.interrompu).length,
          fauxJamais: fauxPositifs.filter((x) => x.ancien.joursRetour === null).length,
        };
        const c = res.comparaisonReference;
        res.detail += ` ; référence = niveau normal (derniers jours sans aucun événement sur ce marché). Avec l'ancienne référence (7 jours avant, même pendant un autre événement) : ${c.ancienne.tropLents} trop lents dont ${c.ancienne.jamais} jamais revenus ; ${c.fauxPositifs} faux positifs (${c.dontEcartes} jamais vraiment écartés du niveau normal, ${c.dontInterrompus} interrompus par un autre événement, ${c.fauxJamais} « jamais revenus »)`;
      }
      const parCle = {};
      for (const x of ko) { const k = `${x.type}|${ess ? `${x.ville}|${x.produit}` : x.marche}`; (parCle[k] = parCle[k] || []).push(x); }
      for (const xs of Object.values(parCle).sort((a, b) => b.length - a.length).slice(0, 8)) {
        const x = xs[0];
        const [v, p] = ess ? [x.ville, x.produit] : x.marche.split('|');
        probleme({
          titre: `Après « ${x.type} » : ${nomProduit(R, p)} à ${nomVille(R, v)} ${x.joursRetour === null ? 'ne revient pas à la normale avant la fin' : `met ${x.joursRetour} jours à revenir`} (${x.etiquette}, ${xs.length} cas)`,
          ampleur: x.joursRetour === null ? 1 : (x.joursRetour - o.joursMax) / o.joursMax, part: new Set(xs.map((y) => y.run.graine)).size / n, type: ess ? 'recuperation' : 'prix', cas: xs.slice(0, 3).map((y) => ({ graine: y.run.graine, evenement: y.evenement, ecartMax: y.ecartMax, minPendant: y.minPendant, joursRetour: y.joursRetour })),
          // Pour un prix : le diagnostic capturé joursMax jours après la fin de l'événement (s'il existe), sinon le premier incident.
          diagnostic: (!ess && (x.run.incidents || []).find((i) => i.recuperation && i.recuperation.evenement === x.evenement && i.ville === v && i.produit === p))
            || (x.run.incidents || []).find((i) => i.ville === v && i.produit === p) || null,
          lieux: { villes: [v], produits: [p] },
        });
      }
      return res;
    }
    case 'prix.horsEvenement':
    case 'prix.pendantEvenement': {
      const hors = o.id === 'prix.horsEvenement';
      res.periode = hors ? 'hors événement' : 'pendant événement';
      res.seuil = `entre ×${String(o.min).replace('.', ',')} et ×${String(o.max).replace('.', ',')} de la référence`;
      const parts = runs.map((r) => { const x = hors ? r.prix.hors : r.prix.pendant; return x.n ? x.dehors / x.n : 0; });
      const nbM = runs.map((r) => (hors ? r.prix.hors.marchesDehors : new Set(r.prix.pendant.pires.map((x) => x.marche)).size));
      const d = distribution(parts);
      const v = decisive(d, o.decision, 'haut');
      res.valeur = `${pc0(v, 2)} des marché-jours hors bornes (${quantile(nbM, 0.5)} marchés, médiane)`;
      res.distribution = { partMarcheJours: d, marches: distribution(nbM) };
      res.grainesEnEchec = echec(parts.filter((x) => x > 0).length);
      res.statut = !v ? 'atteint' : 'non atteint';
      if (!hors && !runs.some((r) => r.prix.pendant.n)) { res.statut = 'non évalué'; res.raison = 'aucun marché touché par un événement'; return res; }
      const tous = runs.flatMap((r) => (hors ? r.prix.hors.pires : r.prix.pendant.pires).map((x) => ({ ...x, run: r, ratio: x.pire || x.ratio, jour: x.pireJour || x.jour })));
      const parMarche = {};
      for (const x of tous) (parMarche[x.marche] = parMarche[x.marche] || []).push(x);
      res.detail = Object.entries(parMarche).sort((a, b) => b[1].length - a[1].length).slice(0, 6).map(([k, xs]) => `${nomMarche(R, k)} ×${xs[0].ratio.toFixed(2).replace('.', ',')}`).join(', ');
      for (const [k, xs] of Object.entries(parMarche)) {
        const pire = xs.reduce((a, b) => (Math.abs(Math.log(b.ratio)) > Math.abs(Math.log(a.ratio)) ? b : a));
        const ex = pire.ratio > o.max ? pire.ratio / o.max - 1 : o.min / pire.ratio - 1;
        const [vv, pp] = k.split('|');
        probleme({
          titre: `Prix ${pire.ratio > o.max ? 'trop haut' : 'trop bas'} ${hors ? 'hors événement' : 'pendant un événement'} : ${nomMarche(R, k)} à ×${pire.ratio.toFixed(2).replace('.', ',')} de sa référence (J${pire.jour}, graine ${pire.run.graine}${pire.jours ? `, ${pire.jours} jour(s)` : ''}), ${new Set(xs.map((x) => x.run.graine)).size}/${n} graines`,
          ampleur: ex * (hors ? 1 : 0.5), part: new Set(xs.map((x) => x.run.graine)).size / n, type: 'prix',
          diagnostic: (pire.run.incidents || []).find((i) => i.ville === vv && i.produit === pp && i.raison.startsWith('prix')) || null,
          lieux: { villes: [vv], produits: [pp], jours: xs.map((x) => ({ graine: x.run.graine, jour: x.jour })) },
        });
      }
      return res;
    }
    case 'congestion.horsEvenement': {
      res.periode = 'hors événement';
      res.seuil = `≤ ${o.joursConsecutifsMax} jours saturés d'affilée`;
      const maxs = runs.map((r) => (r.congestion.lignes.length ? r.congestion.lignes[0].maxConsecutifsHors : 0));
      const d = distribution(maxs);
      const v = decisive(d, o.decision, 'haut');
      res.valeur = `${v} jour(s) d'affilée au pire`;
      res.distribution = { maxConsecutifs: d, joursAvecSaturation: distribution(runs.map((r) => r.congestion.joursAvecSaturation)) };
      res.grainesEnEchec = echec(maxs.filter((x) => x > o.joursConsecutifsMax).length);
      res.statut = v <= o.joursConsecutifsMax ? 'atteint' : 'non atteint';
      res.detail = `jours avec au moins une ligne saturée : médiane ${res.distribution.joursAvecSaturation.mediane} ; écart de prix de gros entre villes : jusqu'à ×${(quantile(runs.map((r) => r.congestion.ecartPrixMax), 0.5) ?? 0).toFixed(2).replace('.', ',')} (médiane des graines)`;
      const parLigne = {};
      for (const r of runs) for (const l of r.congestion.lignes) if (l.maxConsecutifsHors > o.joursConsecutifsMax) (parLigne[l.id] = parLigne[l.id] || []).push({ ...l, run: r });
      for (const xs of Object.values(parLigne)) {
        const pire = xs.reduce((a, b) => (b.maxConsecutifsHors > a.maxConsecutifsHors ? b : a));
        probleme({
          titre: `Ligne ${nomVille(R, pire.de)} – ${nomVille(R, pire.vers)} saturée ${pire.maxConsecutifsHors} jours d'affilée hors événement (à partir de J${pire.debut}, graine ${pire.run.graine}) ; ${xs.length}/${n} graines`,
          ampleur: pire.maxConsecutifsHors / o.joursConsecutifsMax - 1, part: xs.length / n, type: 'congestion', ligne: pire,
          diagnostic: (pire.run.incidents || []).find((i) => (i.ville === pire.de || i.ville === pire.vers) && i.produit === 'electricite') || null,
          lieux: { villes: [pire.de, pire.vers], produits: ['electricite'], jours: xs.map((x) => ({ graine: x.run.graine, jour: x.debut, jusqua: x.debut + x.maxConsecutifsHors })) },
        });
      }
      return res;
    }
    case 'pnj.vie': {
      if (jours < (o.joursMin || 60)) { res.raison = `durée trop courte (moins de ${o.joursMin || 60} jours)`; return res; }
      const an = (x) => (x * 365) / jours;
      const mesures = { creations: 'creationsParAn', fermetures: 'fermeturesParAn', faillites: 'faillitesParAn', reprises: 'reprisesParAn' };
      const dists = {};
      const ko = [];
      for (const [k, seuil] of Object.entries(mesures)) {
        const d = distribution(runs.map((r) => an(r.pnj[k])));
        dists[k] = d;
        const v = decisive(d, o.decision, d.mediane > o[seuil][1] ? 'haut' : 'bas');
        if (v < o[seuil][0] || v > o[seuil][1]) ko.push(`${k} ${v.toFixed(1).replace('.', ',')} par an (fourchette ${o[seuil][0]} à ${o[seuil][1]})`);
      }
      res.seuil = Object.entries(mesures).map(([k, s]) => `${k} ${o[s][0]}–${o[s][1]}/an`).join(', ');
      res.valeur = Object.entries(dists).map(([k, d]) => `${k} ${(d.mediane ?? 0).toFixed(1).replace('.', ',')}`).join(', ');
      res.distribution = dists;
      res.statut = ko.length ? 'non atteint' : 'atteint';
      res.detail = ko.join(' ; ') || 'dans les fourchettes';
      if (ko.length) probleme({ titre: `Vie des PNJ hors fourchette : ${ko.join(' ; ')}`, ampleur: 0.5, part: 1, type: 'pnj', runs: runs.slice(0, 1), lieux: { villes: [], produits: [] } });
      return res;
    }
    case 'performance': {
      const ms = distribution(runs.map((r) => r.perf.msParPas));
      const oct = distribution(runs.map((r) => r.perf.octetsEtat));
      const base = runs.some((r) => r.perf.projectionLignesAn !== null) ? distribution(runs.map((r) => r.perf.projectionLignesAn)) : null;
      res.seuil = `< ${o.msParPasMax} ms par pas, état < ${(o.etatOctetsMax / 1e6).toFixed(1).replace('.', ',')} Mo${base ? `, base < ${o.lignesParAnMax.toLocaleString('fr-FR')} lignes/an` : ''}`;
      res.valeur = `${(ms.max ?? 0).toFixed(2).replace('.', ',')} ms/pas, ${(oct.max / 1e6).toFixed(2).replace('.', ',')} Mo${base ? `, ${Math.round(base.max).toLocaleString('fr-FR')} lignes/an` : ' (base non mesurée)'}`;
      res.distribution = { msParPas: ms, octetsEtat: oct, lignesParAn: base };
      const ok = ms.max < o.msParPasMax && oct.max < o.etatOctetsMax && (!base || base.max < o.lignesParAnMax);
      res.statut = ok ? 'atteint' : 'non atteint';
      res.detail = `pas le plus long : ${distribution(runs.map((r) => r.perf.msParPasMax)).max} ms ; vitesse : ${distribution(runs.map((r) => r.perf.joursParSeconde)).mediane} jour/s par cœur`;
      if (!ok) probleme({ titre: `Performance : ${res.valeur} (limites ${res.seuil})`, ampleur: Math.max(ms.max / o.msParPasMax, oct.max / o.etatOctetsMax) - 1, part: 1, type: 'performance', lieux: { villes: [], produits: [] } });
      return res;
    }
    default:
      res.raison = `objectif inconnu du banc (« ${o.id} ») : vérifiez regles/objectifs-equilibrage.json`;
      return res;
  }
}

/*
 * Rapproche les problèmes qui partagent un lieu. Pour chaque paire : même ville + même produit (fort),
 * même ville ou même produit (faible), mêmes jours (renfort : même graine, jours à moins de 7 jours).
 */
function rapprocher(problemes) {
  for (const p of problemes) p.lies = [];
  for (let i = 0; i < problemes.length; i++) {
    for (let j = i + 1; j < problemes.length; j++) {
      const a = problemes[i]; const b = problemes[j];
      const villes = a.lieux.villes.filter((v) => b.lieux.villes.includes(v));
      const produits = a.lieux.produits.filter((p) => b.lieux.produits.includes(p));
      if (!villes.length && !produits.length) continue;
      const raisons = [];
      if (villes.length) raisons.push(`même ville (${villes.join(', ')})`);
      if (produits.length) raisons.push(`même produit (${produits.join(', ')})`);
      let jours = false;
      for (const x of a.lieux.jours || []) for (const y of b.lieux.jours || []) if (x.graine === y.graine && Math.abs(x.jour - y.jour) <= 7) jours = true;
      if (jours) raisons.push('mêmes jours');
      const force = (villes.length ? 2 : 0) + (produits.length ? 2 : 0) + (jours ? 2 : 0) + (villes.length && produits.length ? 2 : 0);
      if (force < 2) continue;
      a.lies.push({ id: b.id, force, raisons });
      b.lies.push({ id: a.id, force, raisons });
    }
  }
  for (const p of problemes) p.lies.sort((x, y) => y.force - x.force);
}

/*
 * Agrège toutes les simulations d'un passage. resultats : résumés renvoyés par analyse-simulation.js.
 */
function agreger(validation, resultats, objectifs, R) {
  const { config, scenarios } = validation;
  const parScenario = {};
  for (const s of scenarios) parScenario[s.id] = resultats.filter((r) => r.scenario === s.id).sort((a, b) => a.graine - b.graine);
  const evaluations = [];
  let problemes = [];
  for (const s of scenarios) {
    const runs = parScenario[s.id];
    if (!runs.length) continue;
    for (const o of objectifs.objectifs) {
      const ev = evaluer(o, s, runs, R);
      // Écart à l'objectif (0 si atteint) : la plus grande ampleur de ses problèmes. Sert à la comparaison entre passages.
      ev.ecart = ev.statut === 'non atteint' ? r3(Math.max(0.01, ...ev.problemes.map((p) => p.ampleur || 0))) : 0;
      problemes.push(...ev.problemes);
      delete ev.problemes;
      evaluations.push(ev);
    }
  }
  // Gravité : poids × ampleur (bornée) × part des graines touchées. Les problèmes du monde principal
  // (ou des variantes du balayage) passent avant ceux des scénarios de comparaison et des événements isolés.
  for (const p of problemes) {
    const facteurScenario = p.scenario === 'principal' || p.scenario.startsWith('balayage') ? 1 : p.scenario.startsWith('isole') ? 0.4 : 0.7;
    p.gravite = r3((p.poids || 1) * Math.min(3, Math.max(0.05, p.ampleur || 0)) * Math.max(0.1, p.part || 0) * facteurScenario * (p.objectif === 'conservation' ? 100 : 1));
  }
  problemes.sort((a, b) => b.gravite - a.gravite);
  problemes = problemes.slice(0, 60);
  problemes.forEach((p, i) => { p.id = i + 1; });
  rapprocher(problemes);
  const conservationOk = resultats.every((r) => r.conservation.ok);
  return { evaluations, problemes, parScenario, conservationOk, config };
}

module.exports = { agreger, evaluer, distribution, quantile, pc, pc0, nomVille, nomProduit, nomMarche, r3 };
