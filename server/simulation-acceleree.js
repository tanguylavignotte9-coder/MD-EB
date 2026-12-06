'use strict';
/*
 * Simulation accélérée sans joueur : fait tourner le monde N jours d'un coup et relève,
 * chaque jour à midi (heure de Paris), quelques indicateurs.
 *
 * Utilisée par le test automatique « 30 jours » (test/simulation-30-jours.test.js). Pour étudier
 * l'équilibre du monde, utiliser le banc d'équilibrage (docs/EQUILIBRAGE.md).
 */
const { Simulation } = require('./moteur/simulation');
const argent = require('./moteur/argent');
const matiere = require('./moteur/matiere');
const { J: JOUR } = require('./constantes');


/**
 * @param regles  règles chargées
 * @param jours   nombre de jours à simuler
 * @param t0      instant de départ (par défaut : lundi 5 janvier 2026, minuit à Paris)
 */
function simulerJours(regles, jours, t0 = Date.UTC(2026, 0, 4, 23, 0)) {
  const sim = new Simulation(regles, null, { t0 });
  const masseInitiale = argent.masseMonetaire(sim.etat);
  const releves = [];
  const debut = Date.now();
  // Un relevé par jour à 12 h, heure de Paris (13 h après t0) ; le dernier à la fin de la période.
  for (let j = 0; j <= jours; j++) {
    const t = t0 + j * JOUR + 13 * 3600000;
    sim.avancerJusqua(Math.min(t, t0 + jours * JOUR), { tailleLot: 1e9 });
    releves.push(relever(sim, regles, j));
  }
  sim.avancerJusqua(t0 + jours * JOUR, { tailleLot: 1e9 });
  return { sim, releves, masseInitiale, dureeMs: Date.now() - debut, nbPas: sim.etat.nbPas };
}

function relever(sim, regles, jour) {
  const etat = sim.etat;
  const prix = {};
  for (const [cle, m] of Object.entries(etat.marches)) prix[cle] = m.dernierPrix;
  const satisfaction = {};
  for (const v of regles.villes) satisfaction[v.id] = { ...etat.agents[`pop:${v.id}`].satisfaction };
  return {
    jour,
    t: etat.dernierPas,
    masse: argent.masseMonetaire(etat),
    soldeTheorique: argent.soldeTheorique(etat),
    flux: { ...etat.flux.totaux },
    fluxHier: { ...etat.flux.hier },
    cours: { ...etat.cours },
    prix,
    satisfaction,
    // Événements en cours (pour distinguer un emballement d'un choc voulu : tempête, grève...).
    evenements: ((etat.evenements && etat.evenements.liste) || []).filter((e) => e.statut === 'actif').map((e) => ({ type: e.type, villes: e.villes, effets: e.effets })),
  };
}

// Les marchés (« ville|produit ») qu'un événement touche directement.
function marchesTouches(regles, ev) {
  const produits = new Set();
  for (const x of ev.effets) {
    if (x.produit) produits.add(x.produit);
    if (x.recette && regles.recetteParId[x.recette]) produits.add(regles.recetteParId[x.recette].sortie);
    if (x.type === 'cours') {
      for (const p of regles.ressources) if (p.exterieur && p.exterieur.indiceCours === x.cours) produits.add(p.id);
      for (const r of regles.recettes) if (r.indiceCours === x.cours) produits.add(r.sortie);
    }
    if (x.type === 'transport' || x.type === 'douane') for (const p of regles.ressources) produits.add(p.id);
  }
  const villes = ev.villes && ev.villes.length ? ev.villes : regles.villes.map((v) => v.id);
  const res = new Set();
  for (const v of villes) for (const p of produits) res.add(`${v}|${p}`);
  return res;
}

module.exports = { simulerJours };

/*
 * Vérifications de santé de l'économie après une simulation accélérée.
 * Retourne une liste [{ nom, ok, detail }].
 */
function verifier(regles, res) {
  const { releves, masseInitiale, sim } = res;
  const v = [];
  const ajouter = (nom, ok, detail) => v.push({ nom, ok: Boolean(ok), detail });

  // 1. Pas d'argent créé de nulle part : identité comptable exacte, chaque jour.
  const ecarts = releves.filter((r) => r.masse !== r.soldeTheorique);
  ajouter("Aucun argent créé de nulle part (masse = sources − puits, chaque jour, au centime)", ecarts.length === 0,
    ecarts.length ? `${ecarts.length} jour(s) en écart` : `${releves.length} relevés exacts`);

  // 2. La masse monétaire reste dans une bande raisonnable et se stabilise.
  const ratios = releves.map((r) => r.masse / masseInitiale);
  const min = Math.min(...ratios);
  const max = Math.max(...ratios);
  ajouter('Masse monétaire entre 80 % et 125 % de la masse initiale', min >= 0.8 && max <= 1.25,
    `de ${(min * 100).toFixed(1)} % à ${(max * 100).toFixed(1)} %`);
  if (releves.length > 11) {
    const recent = releves.slice(-11);
    const derive = Math.abs(recent.at(-1).masse / recent[0].masse - 1);
    ajouter('Masse monétaire stable sur les 10 derniers jours (dérive < 5 %)', derive < 0.05, `dérive ${(derive * 100).toFixed(2)} %`);
  }

  // 3. Prix bornés : chaque marché approvisionné par un PNJ (établissement ou, depuis P4, négociant)
  //    reste entre 0,5 et 2 fois son prix de départ.
  let horsBornes = [];
  let sansPrix = [];
  for (const ville of regles.villes) {
    for (const def of [...regles.producteursParVille[ville.id], ...(regles.distributeursParVille[ville.id] || [])]) {
      const cle = `${ville.id}|${def.produit}`;
      const depart = regles.prixDepart[ville.id][def.produit];
      for (const r of releves.slice(1)) {
        const p = r.prix[cle];
        // Un marché sans échange un jour donné n'est signalé qu'à partir de J2 : au premier jour d'un monde neuf, les
        // négociants ont déjà leur stock d'acheminement (distribution.js) et ne rachètent que leurs ventes, à la
        // source la moins chère ; une source éloignée (lait de Brest, betterave de Reims) peut ne rien vendre à J1.
        // Les bornes de prix, elles, sont vérifiées dès J1.
        if (p === null || p === undefined) { if (r.jour >= 2) sansPrix.push(`${cle} (J${r.jour})`); continue; }
        if (!(p >= 0.5 * depart && p <= 2 * depart)) horsBornes.push(`${cle} J${r.jour} : ${p} c (départ ${depart} c)`);
      }
    }
  }
  sansPrix = [...new Set(sansPrix.map((x) => x.split(' ')[0]))];
  ajouter('Tous les marchés approvisionnés ont des échanges', sansPrix.length === 0, sansPrix.length ? sansPrix.join(', ') : 'oui');
  ajouter("Prix bornés (entre 0,5 et 2 fois le prix de départ, chaque jour)", horsBornes.length === 0, horsBornes.length ? horsBornes.slice(0, 5).join(' ; ') : 'aucun dépassement');

  // 4. Pas d'emballement en fin de période : variation < 30 % entre le prix moyen des 10 derniers jours et
  // celui des 10 jours d'avant (patch négoce). Avant, on comparait deux relevés d'un seul jour : un marché où
  // un acheteur vide le stock d'un coup tous les quelques jours (bouteilles de Lyon, bétail de Rennes) oscille
  // de ±20 % d'un jour à l'autre sans s'emballer, et le verdict dépendait du jour où tombait le relevé.
  if (releves.length > 20) {
    const moyenne = (rs) => {
      const prix = {};
      for (const cle of Object.keys(rs[rs.length - 1].prix)) {
        const xs = rs.map((r) => r.prix[cle]).filter(Boolean);
        if (xs.length === rs.length) prix[cle] = Math.round(xs.reduce((x, y) => x + y, 0) / xs.length);
      }
      return { prix, evenements: rs.flatMap((r) => r.evenements || []) };
    };
    const a = moyenne(releves.slice(-20, -10));
    const b = moyenne(releves.slice(-10));
    // Depuis P4 (monde vivant + 600 marchés) : un mouvement de plus de 30 % sur un marché qu'un
    // événement en cours touche directement (tempête, grève, envolée des métaux...) est expliqué,
    // donc listé à part au lieu de compter comme un emballement.
    const touches = new Set();
    for (const ev of [...(a.evenements || []), ...(b.evenements || [])]) for (const m of marchesTouches(regles, ev)) touches.add(m);
    const emballes = [];
    const expliques = [];
    for (const cle of Object.keys(b.prix)) {
      if (a.prix[cle] && b.prix[cle] && Math.abs(b.prix[cle] / a.prix[cle] - 1) > 0.3) (touches.has(cle) ? expliques : emballes).push(`${cle} : ${a.prix[cle]} → ${b.prix[cle]}`);
    }
    ajouter("Pas d'emballement sur les 10 derniers jours (prix moyen : variation < 30 % par rapport aux 10 jours d'avant, hors marchés touchés par un événement)", emballes.length === 0,
      (emballes.length ? emballes.join(' ; ') : 'aucun') + (expliques.length ? ` (expliqués par un événement : ${expliques.join(' ; ')})` : ''));
  }

  // 5. L'économie ne s'effondre pas : les habitants trouvent de quoi vivre.
  const fin = releves.at(-1);
  const seuils = { pain: 0.95, carburant: 0.8, meubles: 0.6 };
  const insatisfaits = [];
  for (const [ville, sat] of Object.entries(fin.satisfaction)) {
    for (const [p, s] of Object.entries(sat)) if (s < (seuils[p] ?? 0.5)) insatisfaits.push(`${ville} ${p} ${(s * 100).toFixed(0)} %`);
  }
  ajouter('Habitants approvisionnés en fin de période (pain ≥ 95 %, carburant ≥ 80 %, meubles ≥ 60 %)', insatisfaits.length === 0, insatisfaits.length ? insatisfaits.join(', ') : 'oui');

  // 6 (P4). Bilan matière exact pour chaque produit : final = initial + production + importations
  //    − consommation − exportations − pertes.
  const ecartsMatiere = matiere.ecarts(sim.etat, regles);
  ajouter('Bilan matière exact pour chaque produit (rien n\'apparaît ni ne disparaît)', ecartsMatiere.length === 0,
    ecartsMatiere.length ? ecartsMatiere.map((e) => `${e.produit} : écart ${e.ecart.toFixed(3)}`).join(', ') : `${regles.ressources.length} produits exacts`);

  // 7. Aucun compte négatif, aucune valeur aberrante.
  const anomalies = Object.values(sim.etat.agents).filter((a) => !Number.isInteger(a.argent) || a.argent < 0 || a.argentEngage < 0 || a.argentEngage > a.argent);
  ajouter('Aucun solde négatif ni valeur aberrante', anomalies.length === 0, anomalies.length ? anomalies.map((a) => a.id).join(', ') : 'oui');
  return v;
}

module.exports.verifier = verifier;
