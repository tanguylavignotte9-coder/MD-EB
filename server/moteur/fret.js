'use strict';
/*
 * Bourse de fret : des expéditeurs publient des missions de transport payées
 * (marchandise, ville de départ, ville d'arrivée, échéance, rémunération) ;
 * une société de transport les accepte avec un de ses véhicules garé dans la ville de départ.
 *
 * Deux sortes d'offres :
 *  - offres PNJ : « marchandises diverses » (palettes, colis, matériaux...) que le jeu ne simule
 *    pas en détail. Elles sont payées à la livraison par les habitants de la ville de destination
 *    (un transfert : aucun argent n'est créé). Elles apparaissent au hasard, plus souvent dans
 *    les grandes villes, et expirent si personne ne les prend à temps.
 *  - offres de joueurs : une entreprise fait transporter un de SES produits d'un de ses sites
 *    vers un autre. La rémunération est bloquée sur sa trésorerie à la publication et versée
 *    au transporteur à la livraison. La marchandise reste à l'expéditeur pendant le trajet.
 *
 * Livré après l'échéance : le transporteur ne touche que fret.partRetard de la rémunération.
 */
const lieux = require('./lieux');
const compta = require('./compta');
const E = require('./entreprises');
const aleatoire = require('../aleatoire');

const H = 3600000;
const OFFRES_MAX_PAR_ENTREPRISE = 10;

// Durée de référence d'un trajet pour fixer les échéances (camion porteur).
function dureeReference(regles, km) {
  const T = regles.parametres.transport;
  const conduite = km / 70;
  const repos = Math.max(0, Math.floor((conduite - 1e-9) / T.conduiteMaxJourH));
  const pauses = Math.max(0, Math.floor((conduite - 1e-9) / T.conduiteAvantPauseH) - repos);
  return conduite + pauses * T.pauseH + repos * T.reposH;
}

/** Rémunération de référence d'une mission, avec sa décomposition. */
function tarif(regles, tonnes, km) {
  const F = regles.parametres.fret;
  const parTkm = F.tarifTkmBase + F.tarifTkmPetitsLots / (tonnes + 1);
  return { fixe: F.fixe, parTkm, total: F.fixe + parTkm * tonnes * km };
}

function tirer(etat) {
  return aleatoire.suivant(etat, 'rngFret');
}

function nouvelId(etat) {
  etat.seq.fret += 1;
  return `f${etat.seq.fret}`;
}

/** Une offre PNJ au départ d'une ville. */
function creerOffrePnj(ctx, origine) {
  const { etat, regles, t } = ctx;
  const F = regles.parametres.fret;
  // Destination : plus probable si la ville est grande et proche.
  const candidates = regles.villes.filter((v) => v.id !== origine.id);
  const poids = candidates.map((v) => v.population / regles.distances[origine.id][v.id]);
  let x = tirer(etat) * poids.reduce((a, b) => a + b, 0);
  let dest = candidates[candidates.length - 1];
  for (let i = 0; i < candidates.length; i++) {
    x -= poids[i];
    if (x <= 0) { dest = candidates[i]; break; }
  }
  // Tonnage.
  let y = tirer(etat) * F.poidsTonnages.reduce((a, b) => a + b, 0);
  let tonnes = F.tonnages[F.tonnages.length - 1];
  for (let i = 0; i < F.tonnages.length; i++) {
    y -= F.poidsTonnages[i];
    if (y <= 0) { tonnes = F.tonnages[i]; break; }
  }
  const km = regles.distances[origine.id][dest.id];
  const duree = dureeReference(regles, km);
  const delai = duree * (F.delaiMinFacteur + tirer(etat) * (F.delaiMaxFacteur - F.delaiMinFacteur)) + F.delaiMargeH;
  const alea = F.aleaMin + tirer(etat) * (F.aleaMax - F.aleaMin);
  const nature = F.natures[Math.floor(tirer(etat) * F.natures.length)];
  // Grève des transports au départ : les expéditeurs paient plus cher (effets.js).
  const facteurMonde = ctx.effets ? ctx.effets.transport(origine.id) : 1;
  const remuneration = Math.round(tarif(regles, tonnes, km).total * alea * facteurMonde);
  const offre = {
    id: nouvelId(etat), origine: origine.id, destination: dest.id, nature, produit: null, quantite: null,
    t: tonnes, m3: Math.round((tonnes / F.densiteTM3) * 10) / 10, km, remuneration, alea, ...(facteurMonde !== 1 ? { facteurMonde } : {}),
    publieT: t, echeanceT: t + Math.round(delai * H), limitePriseT: t + Math.round((delai - duree) * H),
    expediteur: `pop:${dest.id}`, statut: 'ouverte', transporteur: null, vehicule: null,
  };
  etat.fret.offres.push(offre);
  return offre;
}

/** Une entreprise publie une mission pour transporter un de ses produits entre deux de ses sites. */
function publierOffre(ctx, ent, { depuis, vers, produit, quantite, remuneration, delaiH }) {
  const { etat, regles, t } = ctx;
  const A = etat.sites[depuis];
  const B = etat.sites[vers];
  if (!A || !B || A.ent !== ent.id || B.ent !== ent.id) throw new Error('Choisissez deux de vos sites.');
  if (A.ville === B.ville) throw new Error('Les deux sites doivent être dans deux villes différentes.');
  if (A.statut !== 'actif') throw new Error(`${A.nom} n'est pas en service.`);
  const r = regles.ressourceParId[produit];
  if (!r) throw new Error('Produit inconnu.');
  if (!Number.isInteger(quantite) || quantite <= 0) throw new Error('Quantité incorrecte.');
  if (quantite > lieux.disponible(A, produit) + 1e-9) throw new Error(`Stock disponible insuffisant dans ${A.nom}.`);
  if (!Number.isInteger(remuneration) || remuneration <= 0) throw new Error('Rémunération incorrecte.');
  if (E.argentDisponible(ent) < remuneration) throw new Error('Trésorerie insuffisante pour bloquer la rémunération.');
  if (etat.fret.offres.filter((o) => o.expediteur === ent.id && o.statut === 'ouverte').length >= OFFRES_MAX_PAR_ENTREPRISE) throw new Error(`Au plus ${OFFRES_MAX_PAR_ENTREPRISE} offres ouvertes par entreprise.`);
  const km = regles.distances[A.ville][B.ville];
  const duree = dureeReference(regles, km);
  if (!(delaiH >= duree + 1)) throw new Error(`Délai trop court : il faut au moins ${Math.ceil(duree + 1)} h pour ce trajet.`);
  const tonnes = quantite * r.poidsT;
  const offre = {
    id: nouvelId(etat), origine: A.ville, destination: B.ville, nature: `${r.nom} (${quantite} ${r.symbole})`, produit, quantite,
    t: Math.round(tonnes * 1000) / 1000, m3: Math.round(quantite * r.volumeM3 * 100) / 100, km, remuneration,
    publieT: t, echeanceT: t + Math.round(delaiH * H), limitePriseT: t + Math.round((delaiH - duree) * H),
    expediteur: ent.id, lieuOrigine: A.id, lieuDestination: B.id, statut: 'ouverte', transporteur: null, vehicule: null, valeurMarchandise: 0,
  };
  ent.argentEngage += remuneration;
  lieux.ajouterEngage(A, produit, quantite);
  etat.fret.offres.push(offre);
  return offre;
}

// Libère ce qu'une offre de joueur bloquait (argent et marchandise).
function liberer(etat, offre) {
  if (offre.expediteur.startsWith('pop:')) return;
  const ent = etat.agents[offre.expediteur];
  ent.argentEngage -= offre.remuneration;
  const A = etat.sites[offre.lieuOrigine];
  if (A) lieux.ajouterEngage(A, offre.produit, -offre.quantite);
}

function annulerOffre(ctx, ent, offre) {
  if (!offre || offre.expediteur !== ent.id) throw new Error('Offre introuvable parmi les vôtres.');
  if (offre.statut !== 'ouverte') throw new Error('Cette offre a déjà été prise par un transporteur.');
  liberer(ctx.etat, offre);
  offre.statut = 'annulee';
  offre.finT = ctx.t;
}

/** Un transporteur accepte une offre : la marchandise est chargée dans son véhicule garé à l'origine. */
function accepterOffre(ctx, ent, offre, veh) {
  const { etat, regles, t } = ctx;
  if (!offre || offre.statut !== 'ouverte') throw new Error("Cette offre n'est plus disponible.");
  if (t > offre.limitePriseT) throw new Error("Trop tard : cette offre ne peut plus être livrée à l'heure.");
  if (offre.expediteur === ent.id) throw new Error('Vous ne pouvez pas transporter votre propre offre.');
  if (ent.statut !== 'active') throw new Error("Entreprise en cessation d'activité.");
  if (veh.ent !== ent.id) throw new Error('Véhicule introuvable parmi les vôtres.');
  if (veh.statut !== 'parque' || veh.ville !== offre.origine) throw new Error(`Le véhicule doit être garé à ${regles.villeParId[offre.origine].nom}.`);
  const type = regles.vehiculeParId[veh.type];
  const liquide = offre.produit ? regles.ressourceParId[offre.produit].liquide : false;
  if (type.citerne !== liquide) throw new Error(liquide ? 'Il faut un camion-citerne pour ce chargement.' : 'Un camion-citerne ne transporte que des liquides.');
  const libre = lieux.placeLibre(regles, veh);
  if (offre.t > libre.t + 1e-9 || offre.m3 > libre.m3 + 1e-9) throw new Error(`Pas assez de place dans ${veh.nom} (${offre.t} t et ${offre.m3} m³ nécessaires).`);
  if (offre.produit) {
    const A = etat.sites[offre.lieuOrigine];
    lieux.ajouterEngage(A, offre.produit, -offre.quantite);
    offre.valeurMarchandise = lieux.retirer(A, offre.produit, offre.quantite);
  }
  veh.fret.push({ offre: offre.id, t: offre.t, m3: offre.m3, destination: offre.destination });
  offre.statut = 'en_route';
  offre.transporteur = ent.id;
  offre.vehicule = veh.id;
  offre.priseT = t;
  if (!offre.expediteur.startsWith('pop:')) {
    const exp = etat.agents[offre.expediteur];
    ctx.notifier(exp.compteId, { type: 'fret', entreprise: exp.id, texte: `Votre offre de fret « ${offre.nature} » vers ${regles.villeParId[offre.destination].nom} a été prise par ${ent.nom}.`, lien: '#/logistique/fret' });
  }
}

/** À l'arrivée d'un véhicule : livre et fait payer les missions destinées à cette ville. */
function livrerDansVille(ctx, veh) {
  const { etat, regles, t } = ctx;
  const F = regles.parametres.fret;
  const livrees = [];
  const ent = etat.agents[veh.ent];
  veh.fret = veh.fret.filter((item) => {
    if (item.destination !== veh.ville) return true;
    const offre = etat.fret.offres.find((o) => o.id === item.offre);
    if (!offre) return false;
    const aLHeure = t <= offre.echeanceT;
    const du = aLHeure ? offre.remuneration : Math.round(offre.remuneration * F.partRetard);
    const libelle = `Fret livré : ${offre.nature} → ${regles.villeParId[offre.destination].nom}${aLHeure ? '' : ' (en retard)'}`;
    if (offre.expediteur.startsWith('pop:')) {
      const pop = etat.agents[offre.expediteur];
      const paye = Math.min(du, Math.max(0, pop.argent - pop.argentEngage));
      E.encaisser(ctx, ent, pop, paye, { interne: 'fret_habitants', poste: 'fret_recu', objets: [veh.id], libelle });
      offre.paye = paye;
    } else {
      const exp = etat.agents[offre.expediteur];
      exp.argentEngage -= offre.remuneration;
      // La marchandise arrive dans le site de destination de l'expéditeur (même s'il est plein).
      const B = etat.sites[offre.lieuDestination];
      if (B) lieux.ajouter(B, offre.produit, offre.quantite, offre.valeurMarchandise);
      E.payer(ctx, exp, du, { vers: ent, interne: 'fret_entreprises', poste: 'fret_paye', objets: [`p:${offre.produit}`], forcer: true, libelle: `Transport de ${offre.nature} par ${ent.nom}` });
      compta.ecrire(ent, 'fret_recu', du, [veh.id], libelle, t);
      offre.paye = du;
      ctx.notifier(exp.compteId, { type: 'fret', entreprise: exp.id, texte: `${offre.nature} livré à ${regles.villeParId[offre.destination].nom}${aLHeure ? '' : ' (en retard : vous ne payez que la moitié)'}.`, lien: `#/entreprises/${exp.id}` });
    }
    offre.statut = 'livree';
    offre.finT = t;
    offre.aLHeure = aLHeure;
    livrees.push(offre);
    return false;
  });
  return livrees;
}

/** Un pas : expiration des offres, ménage, nouvelles offres PNJ. */
function pasFret(ctx, dtH) {
  const { etat, regles, t } = ctx;
  const F = regles.parametres.fret;
  const ouvertesParVille = {};
  for (const o of etat.fret.offres) {
    if (o.statut === 'ouverte' && t > o.limitePriseT) {
      liberer(etat, o);
      o.statut = 'expiree';
      o.finT = t;
      if (!o.expediteur.startsWith('pop:')) {
        const exp = etat.agents[o.expediteur];
        ctx.notifier(exp.compteId, { type: 'fret', entreprise: exp.id, texte: `Personne n'a pris votre offre de fret « ${o.nature} » à temps : elle est retirée (argent et marchandise débloqués).`, lien: '#/logistique/fret' });
      }
    }
    if (o.statut === 'ouverte' && o.expediteur.startsWith('pop:')) ouvertesParVille[o.origine] = (ouvertesParVille[o.origine] || 0) + 1;
  }
  // Ménage : on oublie les offres terminées depuis plus de 24 h.
  if (etat.fret.offres.length > 0 && etat.nbPas % 12 === 0) {
    etat.fret.offres = etat.fret.offres.filter((o) => o.statut === 'ouverte' || o.statut === 'en_route' || t - o.finT < 24 * H);
  }
  for (const v of regles.villes) {
    if ((ouvertesParVille[v.id] || 0) >= F.offresOuvertesMaxParVille) continue;
    const lambda = (v.population / 1e6) * F.offresParMillionHabitantsHeure * dtH;
    if (tirer(etat) < 1 - Math.exp(-lambda)) creerOffrePnj(ctx, v);
  }
}

module.exports = { tarif, dureeReference, creerOffrePnj, publierOffre, annulerOffre, accepterOffre, livrerDansVille, pasFret, OFFRES_MAX_PAR_ENTREPRISE };
