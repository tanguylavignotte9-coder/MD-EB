'use strict';
/*
 * Effets du monde vivant : SAISONS et ÉVÉNEMENTS en cours, réunis en un seul jeu de
 * facteurs multiplicatifs que le reste du moteur consulte.
 *
 *   demande(ville, produit)     consommation des habitants          (saisons + événements)
 *   production(ville, produit)  capacité des producteurs            (événements)
 *   cout(ville, recette)        coût de production des PNJ           (saisons + événements)
 *   cours(nom)                  cours mondial (pétrole, céréales...) (événements)
 *   transport(ville)            rémunération du fret au départ de la ville (événements)
 *   capacite(ville, recette)    puissance des centrales électriques (saisons + événements)
 *   douane(ville)               arrivées et départs au port ou à la frontière (grève des dockers)
 *   ligne(id)                   capacité d'une ligne à haute tension (panne, travaux) — P5
 *
 * Un facteur vaut 1 quand rien ne se passe. Chaque facteur peut être EXPLIQUÉ : la fonction
 * `explication` renvoie la liste des causes (saison du mois, événement en cours) pour les infobulles.
 *
 * Les facteurs des événements sont recalculés seulement quand un événement commence ou finit
 * (etat.effets) ; ceux des saisons une fois par pas (ils changent très lentement).
 */
const { heureLocale } = require('../temps-paris');

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/*
 * Facteur saisonnier d'une série de 12 valeurs mensuelles, interpolé jour par jour :
 * la valeur d'un mois s'applique au 15 ; entre deux 15, on passe de l'une à l'autre en ligne droite.
 */
function interpoler(valeurs, date) {
  const [, m, j] = date.split('-').map(Number);
  const i = m - 1;
  if (j >= 15) {
    const suivant = valeurs[(i + 1) % 12];
    return valeurs[i] + (suivant - valeurs[i]) * ((j - 15) / 30);
  }
  const precedent = valeurs[(i + 11) % 12];
  return precedent + (valeurs[i] - precedent) * ((j + 15) / 30);
}

/** Facteurs saisonniers du jour : { cout: {recette: f}, demande: {produit: f} }. */
function saison(regles, t) {
  const date = heureLocale(t, regles.parametres.temps.fuseau).date;
  const res = { date, cout: {}, demande: {}, capacite: {} };
  for (const section of ['cout', 'demande', 'capacite']) {
    for (const [cle, valeurs] of Object.entries(regles.saisons[section] || {})) {
      if (cle.startsWith('_')) continue;
      res[section][cle] = interpoler(valeurs, date);
    }
  }
  return res;
}

/*
 * Effets des événements actifs, rangés par clé. Appelé quand la liste des événements change.
 * etat.effets = { production: {'ville|produit': f}, cout: {'ville|recette': f}, cours: {nom: f},
 *                 demande: {'ville|produit': f}, transport: {ville: f} }
 * Pour une portée « monde », la clé de ville est '*'.
 */
function recalculer(etat) {
  const ef = { production: {}, cout: {}, cours: {}, demande: {}, transport: {}, capacite: {}, douane: {}, ligne: {} };
  const mult = (table, cle, f) => { table[cle] = (table[cle] || 1) * f; };
  for (const ev of etat.evenements.liste) {
    if (ev.statut !== 'actif') continue;
    const villes = ev.villes.length ? ev.villes : ['*'];
    for (const e of ev.effets) {
      for (const v of villes) {
        if (e.type === 'production') mult(ef.production, `${v}|${e.produit}`, e.facteur);
        else if (e.type === 'cout') mult(ef.cout, `${v}|${e.recette}`, e.facteur);
        else if (e.type === 'demande') mult(ef.demande, `${v}|${e.produit}`, e.facteur);
        else if (e.type === 'transport') mult(ef.transport, v, e.facteur);
        else if (e.type === 'capacite') mult(ef.capacite, `${v}|${e.recette}`, e.facteur);
        else if (e.type === 'douane') mult(ef.douane, v, e.facteur);
      }
      if (e.type === 'ligne' && ev.ligne) mult(ef.ligne, ev.ligne, e.facteur);
      if (e.type === 'cours') mult(ef.cours, e.cours, e.facteur);
    }
  }
  etat.effets = ef;
}

/**
 * Jeu de facteurs pour un pas (ou pour une explication) : événements + saison.
 * Les fonctions renvoient 1 quand rien ne s'applique.
 */
function facteurs(regles, etat, t) {
  const vide = { production: {}, cout: {}, cours: {}, demande: {}, transport: {}, capacite: {}, douane: {}, ligne: {} };
  const ef = { ...vide, ...(etat.effets || {}) };
  const s = saison(regles, t);
  const lire = (table, ville, cle) => (table[`${ville}|${cle}`] || 1) * (table[`*|${cle}`] || 1);
  return {
    saison: s,
    demande: (ville, produit) => lire(ef.demande, ville, produit) * (s.demande[produit] || 1),
    production: (ville, produit) => lire(ef.production, ville, produit),
    cout: (ville, recette) => lire(ef.cout, ville, recette) * (s.cout[recette] || 1),
    cours: (nom) => ef.cours[nom] || 1,
    transport: (ville) => (ef.transport[ville] || 1) * (ef.transport['*'] || 1),
    capacite: (ville, recette) => lire(ef.capacite, ville, recette) * (s.capacite[recette] || 1),
    douane: (ville) => (ef.douane[ville] ?? 1) * (ef.douane['*'] ?? 1),
    // P5 : facteur de capacité d'une ligne à haute tension (panne = 0, travaux = 0,5).
    ligne: (id) => ef.ligne[id] ?? 1,
  };
}

/**
 * Causes d'un facteur, pour une infobulle : [{ texte, facteur, wiki }].
 * genre : 'demande' | 'production' | 'cout' | 'cours' | 'transport' ; cle = produit, recette ou nom du cours.
 */
function explication(regles, etat, t, genre, ville, cle) {
  const res = [];
  const s = saison(regles, t);
  const moisNom = MOIS[Number(s.date.split('-')[1]) - 1];
  if (genre === 'demande' && s.demande[cle] && Math.abs(s.demande[cle] - 1) > 0.005) {
    res.push({ texte: `Saison (${moisNom})`, facteur: s.demande[cle], wiki: 'les-saisons' });
  }
  if (genre === 'cout' && s.cout[cle] && Math.abs(s.cout[cle] - 1) > 0.005) {
    res.push({ texte: `Saison (${moisNom})`, facteur: s.cout[cle], wiki: 'les-saisons' });
  }
  if (genre === 'capacite' && s.capacite[cle] && Math.abs(s.capacite[cle] - 1) > 0.005) {
    res.push({ texte: `Saison (${moisNom})`, facteur: s.capacite[cle], wiki: 'les-saisons' });
  }
  for (const ev of (etat.evenements && etat.evenements.liste) || []) {
    if (ev.statut !== 'actif') continue;
    if (ev.villes.length && ville && !ev.villes.includes(ville) && genre !== 'ligne') continue;
    for (const e of ev.effets) {
      const ok = (genre === 'demande' && e.type === 'demande' && e.produit === cle)
        || (genre === 'production' && e.type === 'production' && e.produit === cle)
        || (genre === 'cout' && e.type === 'cout' && e.recette === cle)
        || (genre === 'cours' && e.type === 'cours' && e.cours === cle)
        || (genre === 'transport' && e.type === 'transport')
        || (genre === 'capacite' && e.type === 'capacite' && e.recette === cle)
        || (genre === 'douane' && e.type === 'douane')
        || (genre === 'ligne' && e.type === 'ligne' && ev.ligne === cle);
      if (ok) res.push({ texte: `${ev.nom}${ev.villes.length ? ` (${ev.villes.map((v) => regles.villeParId[v].nom).join(', ')})` : ''}`, facteur: e.facteur, wiki: `evenements/${ev.type}`, evenement: ev.id });
    }
  }
  return res;
}

module.exports = { saison, recalculer, facteurs, explication, interpoler, MOIS };
