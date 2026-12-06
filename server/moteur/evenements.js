'use strict';
/*
 * Événements du monde : mauvaise récolte, envolée du pétrole, grève, vague de froid, fête locale...
 * Le catalogue est dans regles/evenements.json.
 *
 * Cycle de vie d'un événement :
 *   (rumeur) → actif → terminé
 *     - Certains événements sont précédés d'une RUMEUR, publiée dans le journal quelques heures
 *       ou jours avant. Une rumeur n'est pas toujours vraie (sa « fiabilité ») : à l'heure dite,
 *       soit l'événement commence, soit la rumeur est démentie. C'est le pari du spéculateur.
 *     - Pendant qu'il est actif, ses effets chiffrés s'appliquent (voir effets.js).
 *   L'administrateur peut aussi en déclencher un tout de suite, en programmer un pour plus tard
 *   (toujours vrai), ou en annuler un.
 *
 * Hasard : un flux aléatoire à part (etat.rngEvenements), tiré une fois par heure de jeu.
 * Le monde reste donc déterministe : même état + même instant = mêmes événements.
 */
const aleatoire = require('../aleatoire');
const effets = require('./effets');
const { remplir } = require('./actus');
const { heureLocale } = require('../temps-paris');
const { H } = require('../constantes');

const EN_COURS = ['rumeur', 'programme', 'actif'];

const tirer = (etat) => aleatoire.suivant(etat, 'rngEvenements');
const entre = (etat, [a, b]) => a + tirer(etat) * (b - a);

function creerStructures(regles, etat) {
  etat.evenements = { liste: [], seq: 0 };
  etat.rngEvenements = (regles.parametres.monde.graine ^ 0x27d4eb2d) >>> 0;
  effets.recalculer(etat);
}

// Villes où un type d'événement peut se produire.
function villesPossibles(regles, type) {
  return regles.villes.filter((v) => !type.si || v.tags.includes(type.si));
}

function nomVilles(regles, ev) {
  return ev.villes.map((v) => regles.villeParId[v].nom).join(', ');
}

function nouveau(ctx, type, { ville = null, ligne = null, dureeH, debutT, origine, vrai = true, rumeur = null }) {
  const { etat, regles, t } = ctx;
  etat.evenements.seq += 1;
  // P5 : un événement de portée « ligne » touche une ligne à haute tension (ses deux villes sont indiquées).
  const villes = type.portee === 'ville' ? [ville] : type.portee === 'ligne' ? [regles.ligneParId[ligne].de, regles.ligneParId[ligne].vers] : [];
  const valeurs = { ville: ville ? regles.villeParId[ville].nom : 'France' };
  if (ligne) { valeurs.ligne = `${regles.villeParId[regles.ligneParId[ligne].de].nom} – ${regles.villeParId[regles.ligneParId[ligne].vers].nom}`; valeurs.ville = regles.villeParId[regles.ligneParId[ligne].de].nom; }
  const cause = remplir(type.causes[Math.floor(tirer(etat) * type.causes.length)], valeurs);
  const ev = {
    id: `ev${etat.evenements.seq}`, type: type.id, nom: type.nom, villes, ligne, origine, vrai,
    annonceT: t, debutT, finT: debutT + Math.round(dureeH * H), dureeH: Math.round(dureeH),
    cause, rumeur: rumeur ? remplir(rumeur, valeurs) : null,
    effets: type.effets.map((e) => ({ ...e })),
    statut: debutT > t ? (rumeur ? 'rumeur' : 'programme') : 'actif',
  };
  etat.evenements.liste.push(ev);
  return ev;
}

/** Début d'un événement : effets, journal, et pour une « ouverture d'usine », un concurrent PNJ. */
function demarrer(ctx, ev) {
  const { regles } = ctx;
  ev.statut = 'actif';
  ev.debutReelT = ctx.t;
  const lieu = ev.villes.length ? ` — ${nomVilles(regles, ev)}` : '';
  ctx.actu({ type: 'evenement', titre: `${ev.nom}${lieu}`, texte: `${ev.cause} ${decrireEffets(regles, ev)}`, ville: ev.villes[0] || null, lien: `#/wiki/evenements/${ev.type}` });
  if (ev.effets.some((e) => e.type === 'concurrent') && ctx.ouvrirConcurrent) {
    const r = ctx.ouvrirConcurrent(ev.villes[0]);
    if (!r) ctx.actu({ type: 'evenement', titre: `Projet d'usine abandonné à ${nomVilles(regles, ev)}`, texte: 'Les investisseurs n\'ont pas trouvé d\'emplacement ou de marché qui leur convienne.', ville: ev.villes[0] });
  }
}

function terminer(ctx, ev, anticipe = false) {
  ev.statut = 'termine';
  ev.finReelleT = ctx.t;
  if (ev.effets.every((e) => e.type === 'concurrent')) return;
  const lieu = ev.villes.length ? ` — ${nomVilles(ctx.regles, ev)}` : '';
  ctx.actu({ type: 'evenement', titre: `Fin : ${ev.nom.toLowerCase()}${lieu}`, texte: anticipe ? "L'événement prend fin plus tôt que prévu. Les prix vont revenir peu à peu à la normale." : 'La situation revient à la normale. Les prix vont suivre, peu à peu.', ville: ev.villes[0] || null });
}

/** Phrase qui résume les effets chiffrés (pour le journal et les infobulles). */
function decrireEffets(regles, ev) {
  const morceaux = [];
  for (const e of ev.effets) {
    const pc = `${e.facteur >= 1 ? '+' : '−'}${Math.round(Math.abs(e.facteur - 1) * 100)} %`;
    if (e.type === 'production') morceaux.push(`production de ${regles.ressourceParId[e.produit].nom.toLowerCase()} ${pc}`);
    else if (e.type === 'cout') morceaux.push(`coût de la ${regles.recetteParId[e.recette].nom.toLowerCase()} ${pc}`);
    else if (e.type === 'cours') morceaux.push(`cours mondial « ${e.cours} » ${pc}`);
    else if (e.type === 'demande') morceaux.push(`demande de ${regles.ressourceParId[e.produit].nom.toLowerCase()} ${pc}`);
    else if (e.type === 'transport') morceaux.push(`tarifs du fret et des acheminements ${pc}`);
    else if (e.type === 'ligne') morceaux.push(e.facteur === 0 ? 'ligne hors service' : `capacité de la ligne ${pc}`);
    else if (e.type === 'concurrent') morceaux.push('une entreprise concurrente s\'installe');
  }
  return morceaux.length ? `Effets : ${morceaux.join(', ')}.` : '';
}

/** Âge du monde en jours (pour la période de calme du début). */
function ageJours(etat, t) {
  return (t - (etat.creeLe || 0)) / 86400000;
}

function calme(ctx) {
  return ageJours(ctx.etat, ctx.t) < ctx.regles.parametres.evenements.joursCalmeDebut;
}

/** Tirage au sort horaire des nouveaux événements. */
function tirage(ctx) {
  const { etat, regles, t } = ctx;
  const P = regles.parametres.evenements;
  if (!(P.frequence > 0) || calme(ctx)) return;
  const mois = Number(heureLocale(t, regles.parametres.temps.fuseau).date.split('-')[1]);
  for (const type of regles.evenements) {
    // Un tirage par type et par heure, même si l'événement est impossible : la suite des tirages
    // ne dépend pas de l'état du monde (plus facile à comprendre et à tester).
    const x = tirer(etat);
    if (!type.mois.includes(mois)) continue;
    if (x >= (type.probaJour * P.frequence) / 24) continue;
    if (etat.evenements.liste.filter((e) => EN_COURS.includes(e.statut)).length >= P.maxSimultanes) return;
    let ville = null;
    let ligne = null;
    if (type.portee === 'ligne') {
      const prises = new Set(etat.evenements.liste.filter((e) => EN_COURS.includes(e.statut) && e.ligne).map((e) => e.ligne));
      const possibles = regles.lignes.filter((l) => !prises.has(l.id));
      if (!possibles.length) continue;
      ligne = possibles[Math.floor(tirer(etat) * possibles.length)].id;
    } else if (type.portee === 'ville') {
      const deja = new Set(etat.evenements.liste.filter((e) => e.type === type.id && EN_COURS.includes(e.statut)).flatMap((e) => e.villes));
      const possibles = villesPossibles(regles, type).filter((v) => !deja.has(v.id));
      if (!possibles.length) continue;
      ville = possibles[Math.floor(tirer(etat) * possibles.length)].id;
    } else if (etat.evenements.liste.some((e) => e.type === type.id && EN_COURS.includes(e.statut))) continue;
    const dureeH = entre(etat, type.dureeH);
    const R = type.rumeur;
    if (R && tirer(etat) < R.probabilite) {
      const avance = entre(etat, R.avanceH);
      const vrai = tirer(etat) < R.fiabilite;
      const ev = nouveau(ctx, type, { ville, ligne, dureeH, debutT: t + Math.round(avance * H), origine: 'hasard', vrai, rumeur: R.texte });
      ctx.actu({ type: 'rumeur', titre: `Rumeur : ${type.nom.toLowerCase()}${ville ? ` à ${regles.villeParId[ville].nom}` : ''} ?`, texte: `${ev.rumeur} (Une rumeur n'est pas toujours fondée.)`, ville, lien: `#/wiki/evenements/${type.id}` });
    } else {
      const ev = nouveau(ctx, type, { ville, ligne, dureeH, debutT: t, origine: 'hasard' });
      demarrer(ctx, ev);
    }
  }
}

/** Un pas : débuts, fins, démentis, tirage horaire. */
function pasEvenements(ctx, minute) {
  const { etat, t } = ctx;
  let change = false;
  for (const ev of etat.evenements.liste) {
    if ((ev.statut === 'rumeur' || ev.statut === 'programme') && t >= ev.debutT) {
      if (ev.vrai) demarrer(ctx, ev);
      else {
        ev.statut = 'dementi';
        ev.finReelleT = t;
        ctx.actu({ type: 'rumeur', titre: `Démenti : pas de ${ev.nom.toLowerCase()}${ev.villes.length ? ` à ${nomVilles(ctx.regles, ev)}` : ''}`, texte: 'La rumeur était sans fondement. Ceux qui avaient parié dessus en sont pour leurs frais.', ville: ev.villes[0] || null });
      }
      change = true;
    } else if (ev.statut === 'actif' && t >= ev.finT) {
      terminer(ctx, ev);
      change = true;
    }
  }
  const nbAvant = etat.evenements.liste.length;
  if (minute === 0) tirage(ctx);
  if (change || etat.evenements.liste.length !== nbAvant) {
    effets.recalculer(etat);
    menage(ctx);
  }
}

// On garde les événements en cours et les derniers terminés (historiqueGarde).
function menage(ctx) {
  const { etat, regles } = ctx;
  const garde = regles.parametres.evenements.historiqueGarde;
  const finis = etat.evenements.liste.filter((e) => !EN_COURS.includes(e.statut));
  if (finis.length > garde) {
    const aOublier = new Set(finis.slice(0, finis.length - garde));
    etat.evenements.liste = etat.evenements.liste.filter((e) => !aOublier.has(e));
  }
}

/**
 * L'administrateur déclenche (ou programme) un événement.
 * p = { type, ville?, dureeH?, dansH? (0 = tout de suite), rumeur? (publier une rumeur avant) }
 */
function declencher(ctx, p) {
  const { etat, regles, t } = ctx;
  const type = regles.evenementParId[p.type];
  if (!type) throw new Error('Type d\'événement inconnu.');
  let ville = null;
  let ligne = null;
  if (type.portee === 'ligne') {
    // L'administrateur désigne une ville : on prend la première ligne qui y arrive (ou une ligne « de~vers »).
    ligne = p.ligne && regles.ligneParId[p.ligne] ? p.ligne : (regles.lignes.find((l) => l.de === p.ville || l.vers === p.ville) || {}).id;
    if (!ligne) throw new Error('Choisissez une ville desservie par une ligne à haute tension.');
  } else if (type.portee === 'ville') {
    ville = p.ville || null;
    const possibles = villesPossibles(regles, type);
    if (!ville || !possibles.some((v) => v.id === ville)) throw new Error(`Choisissez une ville possible pour cet événement : ${possibles.map((v) => v.nom).join(', ')}.`);
  }
  const dureeH = p.dureeH || Math.round((type.dureeH[0] + type.dureeH[1]) / 2);
  const dansH = p.dansH || 0;
  const ev = nouveau(ctx, type, { ville, ligne, dureeH, debutT: t + dansH * H, origine: 'admin', rumeur: dansH > 0 && p.rumeur && type.rumeur ? type.rumeur.texte : null });
  if (ev.statut === 'actif') demarrer(ctx, ev);
  else if (ev.statut === 'rumeur') ctx.actu({ type: 'rumeur', titre: `Rumeur : ${type.nom.toLowerCase()}${ville ? ` à ${regles.villeParId[ville].nom}` : ''} ?`, texte: `${ev.rumeur} (Une rumeur n'est pas toujours fondée.)`, ville, lien: `#/wiki/evenements/${type.id}` });
  effets.recalculer(etat);
  return ev;
}

/** L'administrateur annule un événement programmé ou en cours. */
function annuler(ctx, id) {
  const ev = ctx.etat.evenements.liste.find((e) => e.id === id);
  if (!ev || !EN_COURS.includes(ev.statut)) throw new Error('Événement introuvable ou déjà terminé.');
  if (ev.statut === 'actif') terminer(ctx, ev, true);
  else {
    ev.statut = 'annule';
    ev.finReelleT = ctx.t;
    if (ev.rumeur) ctx.actu({ type: 'rumeur', titre: `Démenti : pas de ${ev.nom.toLowerCase()}${ev.villes.length ? ` à ${nomVilles(ctx.regles, ev)}` : ''}`, texte: 'La rumeur est officiellement démentie.', ville: ev.villes[0] || null });
  }
  effets.recalculer(ctx.etat);
  menage(ctx);
  return ev;
}

/** Événements visibles des joueurs : en cours, rumeurs, et derniers terminés (sans dire si une rumeur est vraie). */
function publics(etat) {
  return etat.evenements.liste.filter((e) => e.statut !== 'programme' && e.statut !== 'annule' || e.rumeur);
}

module.exports = { creerStructures, pasEvenements, declencher, annuler, decrireEffets, publics, villesPossibles, calme, EN_COURS };
