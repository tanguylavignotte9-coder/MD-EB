'use strict';
/*
 * Banc d'équilibrage — ÉTIQUETAGE des mesures autour des événements.
 *
 * Chaque mesure (ville × produit × jour) reçoit une étiquette :
 *   'direct'       pendant un événement qui la vise directement ;
 *   'indirect'     pendant un événement qui la touche par ricochet (aval de la filière, villes voisines) ;
 *   'recuperation' dans les N jours qui suivent la fin d'un événement qui l'a touchée ;
 *   'hors'         sinon : le monde « normal », où tout problème est STRUCTUREL.
 * Quand plusieurs s'appliquent, la plus forte gagne (direct > indirect > récupération > hors), et on
 * garde la liste des événements en cause.
 *
 * La règle de propagation (réglable dans regles/objectifs-equilibrage.json, section « propagation ») :
 *   1. produits DIRECTS d'un événement : ceux que ses effets nomment (production, demande), la sortie
 *      d'une recette dont le coût ou la capacité change, les produits liés à un cours mondial ; TOUS
 *      les produits pour une grève des transports ou des dockers ; l'électricité pour une ligne en panne ;
 *      villes DIRECTES : celles de l'événement (toutes pour un événement national) ;
 *   2. INDIRECT par l'aval : les produits fabriqués à partir d'un produit direct (recettes, électricité
 *      comprise), sur `profondeurAval` étages, dans les villes directes ;
 *   3. INDIRECT par le voisinage : dans les villes à moins de `rayonKm` km d'une ville directe, les produits
 *      directs et leur aval (pas pour un événement national : toutes les villes sont déjà directes) ;
 *   4. si `amont` vaut true : aussi les intrants des produits directs (dans les villes directes) ;
 *   4 bis. si `electriciteNationale` vaut true et que l'événement touche l'électricité (centrale, ligne,
 *      demande d'électricité) : l'électricité et son aval sont « indirects » dans TOUTES les villes. Le réseau
 *      est maillé et le moteur répartit la puissance sur toute la France : un arrêt de centrale au Havre
 *      se traduit par un délestage à Limoges, Brest ou Nice (tour d'équilibrage n° 2 ; avant, ces jours
 *      étaient comptés « hors événement », comme un défaut structurel) ;
 *   5. RÉCUPÉRATION : les (ville, produit) directs ou indirects, pendant `joursRecuperation` jours après la fin.
 *
 * NIVEAU NORMAL d'un marché avant un événement (tour d'équilibrage n° 3, `referencePropre`) : la moyenne
 * des derniers jours où ce marché n'était sous l'influence d'AUCUN événement (ni direct, ni indirect, ni en
 * récupération). Avant, on prenait les 7 jours précédant l'événement, même si un autre événement gonflait
 * déjà le prix : le béton de Grenoble, à 94 € pour un prix de départ de 91 €, était jugé « jamais revenu »
 * parce que son niveau « d'avant » (156 €) venait d'un boom immobilier et d'une grève des dockers.
 */

const { J } = require('../constantes');
const CODES = { hors: 0, recuperation: 1, indirect: 2, direct: 3 };
const NOMS = ['hors', 'recuperation', 'indirect', 'direct'];

/** Produits directement visés par un événement (d'après ses effets). */
function produitsDirects(R, ev) {
  const res = new Set();
  for (const x of ev.effets) {
    if (x.produit) res.add(x.produit);
    if (x.recette && R.recetteParId[x.recette]) res.add(R.recetteParId[x.recette].sortie);
    if (x.type === 'cours') {
      for (const p of R.ressources) if (p.exterieur && p.exterieur.indiceCours === x.cours) res.add(p.id);
      for (const r of R.recettes) if (r.indiceCours === x.cours) res.add(r.sortie);
    }
    if (x.type === 'transport' || x.type === 'douane') for (const p of R.ressources) res.add(p.id);
    if (x.type === 'ligne' && R.ressourceParId.electricite) res.add('electricite');
  }
  return res;
}

// Produits fabriqués à partir de `produit` (un étage d'aval). L'électricité compte comme un intrant.
function aval(R, produit) {
  const res = new Set();
  for (const r of R.recettes) {
    if (r.sortie === produit) continue;
    if (r.entrees[produit] || (produit === 'electricite' && r.electriciteKWh > 0 && !r.centrale)) res.add(r.sortie);
  }
  return res;
}

function amont(R, produit) {
  const res = new Set();
  for (const r of R.recettes) if (r.sortie === produit) for (const e of Object.keys(r.entrees)) res.add(e);
  return res;
}

/*
 * Zone d'influence d'un événement : { direct: Set('ville|produit'), indirect: Set(...) }.
 */
function zone(R, ev, P) {
  const toutes = R.villes.map((v) => v.id);
  const villesD = ev.villes && ev.villes.length ? ev.villes : toutes;
  const national = !(ev.villes && ev.villes.length);
  const prodD = produitsDirects(R, ev);
  // Aval sur profondeurAval étages.
  const prodAval = new Set();
  let front = [...prodD];
  for (let k = 0; k < (P.profondeurAval || 0); k++) {
    const suivant = [];
    for (const p of front) for (const q of aval(R, p)) if (!prodD.has(q) && !prodAval.has(q)) { prodAval.add(q); suivant.push(q); }
    front = suivant;
  }
  if (P.amont) for (const p of prodD) for (const q of amont(R, p)) if (!prodD.has(q)) prodAval.add(q);
  const direct = new Set();
  const indirect = new Set();
  for (const v of villesD) {
    for (const p of prodD) direct.add(`${v}|${p}`);
    for (const p of prodAval) indirect.add(`${v}|${p}`);
  }
  if (!national && P.electriciteNationale && prodD.has('electricite')) {
    const elec = new Set(['electricite']);
    let f = ['electricite'];
    for (let k = 0; k < (P.profondeurAval || 0); k++) { const suiv = []; for (const p of f) for (const q of aval(R, p)) if (!elec.has(q)) { elec.add(q); suiv.push(q); } f = suiv; }
    for (const v of toutes) for (const p of elec) if (!direct.has(`${v}|${p}`)) indirect.add(`${v}|${p}`);
  }
  if (!national && P.rayonKm > 0) {
    for (const v of toutes) {
      if (villesD.includes(v)) continue;
      if (!villesD.some((d) => R.distances[d][v] <= P.rayonKm)) continue;
      for (const p of prodD) indirect.add(`${v}|${p}`);
      for (const p of prodAval) indirect.add(`${v}|${p}`);
    }
  }
  return { direct, indirect, produitsDirects: [...prodD], produitsAval: [...prodAval], villesDirectes: villesD };
}

/*
 * Étiquettes de toute une simulation.
 *   evenements : [{ id, debutT, finT, villes, effets, ... }] (événements réellement survenus)
 *   debutsJours : debutsJours[d] = instant de début du jour d (d = 1..N), debutsJours[N+1] = fin
 * Retourne un objet avec :
 *   code(cle, d)        → 0..3 (voir CODES)
 *   etiquette(cle, d)   → { etiquette, evenements: [ids] }
 *   zones               → zone de chaque événement
 *   joursEvenement(id)  → [premier jour, dernier jour] touchés par l'événement
 */
function etiqueter(R, evenements, debutsJours, P) {
  const N = debutsJours.length - 2;
  const tables = new Map(); // cle → Uint8Array(N + 1)
  const causes = new Map(); // `${cle}|${d}` → [ids]
  const zones = {};
  const jours = {};
  const jourDe = (t) => {
    // Le jour d contient t si debutsJours[d] <= t < debutsJours[d + 1].
    let lo = 1; let hi = N;
    if (t < debutsJours[1]) return 0;
    if (t >= debutsJours[N + 1]) return N + 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (debutsJours[m] <= t) lo = m; else hi = m - 1; }
    return lo;
  };
  const intervalles = new Map(); // cle → [{ id, d1, d2, fin }] : jours actifs d1..d2, récupération jusqu'à fin
  const noterIntervalle = (cle, x) => { let l = intervalles.get(cle); if (!l) { l = []; intervalles.set(cle, l); } l.push(x); };
  const poser = (cle, d, code, id) => {
    if (d < 1 || d > N) return;
    let tab = tables.get(cle);
    if (!tab) { tab = new Uint8Array(N + 1); tables.set(cle, tab); }
    if (code > tab[d]) { tab[d] = code; causes.set(`${cle}|${d}`, [id]); } else if (code === tab[d]) { const c = causes.get(`${cle}|${d}`); if (c && !c.includes(id)) c.push(id); }
  };
  for (const ev of evenements) {
    if (!(ev.debutT < ev.finT)) continue;
    const z = zone(R, ev, P);
    zones[ev.id] = z;
    const d1 = Math.max(1, jourDe(ev.debutT));
    const d2 = Math.min(N, jourDe(ev.finT - 1));
    jours[ev.id] = [d1, d2];
    const iv = { id: ev.id, d1, d2, fin: Math.min(N, d2 + (P.joursRecuperation || 0)) };
    for (const cle of z.direct) noterIntervalle(cle, iv);
    for (const cle of z.indirect) noterIntervalle(cle, iv);
    for (let d = d1; d <= d2; d++) {
      for (const cle of z.direct) poser(cle, d, CODES.direct, ev.id);
      for (const cle of z.indirect) poser(cle, d, CODES.indirect, ev.id);
    }
    for (let d = d2 + 1; d <= Math.min(N, d2 + (P.joursRecuperation || 0)); d++) {
      for (const cle of z.direct) poser(cle, d, CODES.recuperation, ev.id);
      for (const cle of z.indirect) poser(cle, d, CODES.recuperation, ev.id);
    }
  }
  return {
    N,
    joursRecuperation: P.joursRecuperation || 0,
    code: (cle, d) => { const tab = tables.get(cle); return tab ? tab[d] : 0; },
    etiquette: (cle, d) => { const tab = tables.get(cle); const c = tab ? tab[d] : 0; return { etiquette: NOMS[c], evenements: c ? causes.get(`${cle}|${d}`) || [] : [] }; },
    zones,
    jours,
    jourDe,
    // Le marché est-il, ce jour-là, sous l'influence d'un événement (récupération comprise) ?
    influence: (cle, d) => (intervalles.get(cle) || []).some((x) => d >= x.d1 && d <= x.fin),
    // Un AUTRE événement que `id` est-il en cours (direct ou indirect, sans la récupération) sur ce marché ce jour-là ?
    autreEnCours: (cle, d, id) => (intervalles.get(cle) || []).some((x) => x.id !== id && d >= x.d1 && d <= x.d2),
  };
}

/*
 * Niveau normal d'un marché avant le jour d1 : moyenne des `joursRef` derniers jours (au plus `reculMax`
 * jours en arrière, jamais avant le jour `debut`) où le marché n'était sous l'influence d'aucun événement.
 *   prixDe(d) → prix du jour d (NaN si aucun échange) ; libre(d) → true si aucun événement ne l'influence.
 * Retourne { niveau, jours } ou null si aucun jour « propre » n'est trouvé.
 */
function referencePropre(prixDe, libre, d1, { joursRef = 7, reculMax = 60, debut = 1 } = {}) {
  const xs = [];
  for (let d = d1 - 1; d >= Math.max(debut, d1 - reculMax) && xs.length < joursRef; d--) {
    if (!libre(d)) continue;
    const x = prixDe(d);
    if (!Number.isNaN(x) && x != null) xs.push(x);
  }
  if (!xs.length) return null;
  return { niveau: xs.reduce((a, b) => a + b, 0) / xs.length, jours: xs.length };
}

module.exports = { etiqueter, zone, produitsDirects, referencePropre, J };
