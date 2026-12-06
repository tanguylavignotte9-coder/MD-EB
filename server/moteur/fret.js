'use strict';
/*
 * Bourse de fret : des expéditeurs publient des missions de transport payées
 * (marchandise, ville de départ, ville d'arrivée, échéance, rémunération) ;
 * une société de transport les accepte avec un de ses véhicules garé dans la ville de départ.
 *
 * Deux sortes d'offres :
 *  - offres PNJ (depuis P4) : les VRAIS lots des négociants PNJ (distribution.js) — une marchandise
 *    physique achetée dans une ville et attendue dans une autre. Pendant fretPnj.delaiPublicationH
 *    heures, seuls les transporteurs joueurs peuvent les prendre ; ensuite, le transporteur PNJ de
 *    la ville de départ peut les emmener en convoi (convois.js). Un joueur peut ne prendre qu'une
 *    partie d'un lot (ce qui tient dans son véhicule) : le reste reste proposé. Le négociant paie à
 *    la livraison.
 *    PRIX DU LOT (tour d'équilibrage n° 2) : il se forme par une ENCHÈRE MONTANTE. Le plafond est le prix
 *    du transporteur PNJ de la ville (coutRevientLot : sa part d'un de ses camions du bon type, aller et
 *    retour à vide, amortissement, chauffeur, entretien, carburant au cours du jour, forfait de
 *    chargement, plus sa marge) : c'est l'autre solution du négociant. Il propose d'abord fretPnj.partDepartEnchere
 *    × ce plafond, puis monte régulièrement jusqu'au plafond à l'heure où le convoi PNJ peut le prendre.
 *    Un transporteur joueur prend le lot quand le prix couvre SES coûts : le moins cher (pas de retour à
 *    vide, véhicule adapté) l'emporte, et le négociant paie le prix du marché, pas un barème fixe.
 *    (Avant : barème fixe × un aléa de 0,85 à 1,2 tiré à la publication ; les joueurs prenaient d'abord
 *    les lots surpayés.) (Les anciennes offres « marchandises diverses » payées par les habitants ne sont
 *    plus créées ; celles d'une partie migrée de P3 vont à leur terme.)
 *  - offres de joueurs : une entreprise fait transporter un de SES produits d'un de ses sites
 *    vers un autre. La rémunération est bloquée sur sa trésorerie à la publication et versée
 *    au transporteur à la livraison. La marchandise reste à l'expéditeur pendant le trajet.
 *
 * Livré après l'échéance : le transporteur ne touche que fret.partRetard de la rémunération.
 */
const lieux = require('./lieux');
const compta = require('./compta');
const E = require('./entreprises');
const ordres = require('./ordres');
const { peutTransporter, NOMS_CONDITIONNEMENTS } = require('../regles');
// distribution.js utilise ce module : on le charge à la demande pour éviter une dépendance circulaire.
const distribution = () => require('./distribution');
const { H, EPS } = require('../constantes');

const OFFRES_MAX_PAR_ENTREPRISE = 10;

// Durée de référence d'un trajet pour fixer les échéances (camion porteur).
function dureeReference(regles, km) {
  const T = regles.parametres.transport;
  const conduite = km / regles.parametres.fret.vitesseReferenceKmH;
  const repos = Math.max(0, Math.floor((conduite - EPS) / T.conduiteMaxJourH));
  const pauses = Math.max(0, Math.floor((conduite - EPS) / T.conduiteAvantPauseH) - repos);
  return conduite + pauses * T.pauseH + repos * T.reposH;
}

/** Rémunération de référence d'une mission, avec sa décomposition. */
function tarif(regles, tonnes, km) {
  const F = regles.parametres.fret;
  const parTkm = F.tarifTkmBase + F.tarifTkmPetitsLots / (tonnes + 1);
  return { fixe: F.fixe, parTkm, total: F.fixe + parTkm * tonnes * km };
}

/*
 * Coût de revient d'un lot pour le transporteur PNJ de la ville de départ (centimes), avec sa
 * décomposition. Le lot occupe `part` d'un camion du type qui convient (poids ou volume, au plus 1).
 * Le camion fait l'aller et le retour à vide (comme un convoi, voir convois.js) ; c'est un camion que
 * le transporteur POSSÈDE (sa flotte couvre l'essentiel de ses besoins) : amortissement du prix neuf
 * et révision au km au lieu d'une location, chauffeur, entretien, carburant au prix de la meilleure
 * offre de la ville de départ. Plus le forfait de chargement (fret.fixe), et la marge du transporteur
 * (fretPnj.margeTransporteurPnj). C'est le prix auquel le négociant peut toujours faire partir son lot.
 */
function coutRevientLot(regles, etat, origine, destination, produit, tonnes, m3, prixCarburantImpose = null) {
  const { vehiculePnj } = require('../derivation');
  const { dureeTrajet } = require('./transport');
  const type = vehiculePnj(regles, produit);
  const km = regles.distances[origine][destination];
  const part = Math.min(1, Math.max(tonnes / type.chargeT, m3 / type.volumeM3));
  const jours = 2 * dureeTrajet(regles, type.id, km).heures / 24;
  // (sans état : le prix imposé, utilisé par la dérivation du monde, avant que les marchés existent)
  const m = etat ? etat.marches[`${origine}|carburant`] : null;
  const prixCarburant = prixCarburantImpose || (m && m.ventes.length ? m.ventes[0].prix : null) || (m && m.dernierPrix) || regles.prixDepart[origine].carburant;
  // Le chauffeur et le camion coûtent aussi les jours où le camion attend un chargement : ramenés aux
  // seuls jours de route, ils sont divisés par le taux d'utilisation du camion (fretPnj.tauxUtilisation).
  const u = regles.parametres.fretPnj.tauxUtilisation;
  const c = {
    carburant: part * 2 * km * type.consoHL100 / 100 * prixCarburant,
    chauffeur: part * type.chauffeurJour * jours / u,
    vehicule: part * (type.prixAchat / (type.amortissementAns * 365) * jours / u + 2 * km * type.coutRevision / type.kmRevision),
    entretien: part * 2 * km * type.entretienKm,
  };
  const fixe = regles.parametres.fret.fixe;
  const cout = fixe + c.carburant + c.chauffeur + c.vehicule + c.entretien;
  const marge = regles.parametres.fretPnj.margeTransporteurPnj;
  return { type: type.id, part, km, jours, tauxUtilisation: u, prixCarburant, fixe, ...c, cout, marge, total: Math.max(1, Math.round(cout * (1 + marge))) };
}

/** Monte la rémunération proposée d'un lot PNJ jusqu'à `cible` (dans la limite de l'argent libre du négociant). */
function monterPrix(etat, offre, cible) {
  const delta = Math.min(cible, offre.plafond) - offre.remuneration;
  if (delta <= 0) return;
  const a = etat.agents[offre.expediteur];
  const possible = Math.min(delta, Math.max(0, ordres.argentDisponible(a)));
  if (possible > 0) { a.argentEngage += possible; offre.remuneration += possible; }
}

/** Prix proposé à l'instant t pour un lot PNJ ouvert (enchère montante vers le plafond). */
function prixEnchere(regles, offre, t) {
  const p0 = regles.parametres.fretPnj.partDepartEnchere;
  const duree = offre.limitePnjT - offre.publieT;
  const avance = duree > 0 ? Math.min(1, Math.max(0, (t - offre.publieT) / duree)) : 1;
  return Math.max(1, Math.round(offre.plafond * (p0 + (1 - p0) * avance)));
}

function nouvelId(etat) {
  etat.seq.fret += 1;
  return `f${etat.seq.fret}`;
}

// Une offre vient-elle d'un PNJ (négociant, ou anciennes offres des habitants) ?
const estPnj = (offre) => Boolean(offre.pnj) || offre.expediteur.startsWith('pop:');

/**
 * Un négociant PNJ publie un lot : `quantite` unités de `produit` qu'il a dans la ville `origine`,
 * à livrer dans sa ville `destination`. La marchandise et la rémunération sont bloquées.
 * Retourne l'offre, ou null si le négociant n'a pas de quoi payer le transport.
 */
function publierLotPnj(ctx, agent, origine, destination, produit, quantite) {
  const { etat, regles, t } = ctx;
  const FP = regles.parametres.fretPnj;
  const r = regles.ressourceParId[produit];
  const km = regles.distances[origine][destination];
  const tonnes = quantite * r.poidsT;
  const m3 = quantite * r.volumeM3;
  // Plafond = coût de revient du transporteur PNJ (× le facteur des événements : grève des transports...).
  const facteurMonde = ctx.effets ? ctx.effets.transport(origine) : 1;
  const cr = coutRevientLot(regles, etat, origine, destination, produit, tonnes, m3);
  const plafond = Math.max(1, Math.round(cr.total * facteurMonde));
  // Le négociant doit pouvoir payer le plafond (s'il monte jusque-là).
  if (ordres.argentDisponible(agent) < plafond) return null;
  const duree = dureeReference(regles, km);
  const echeanceT = t + Math.round((duree * FP.delaiFacteur + FP.delaiMargeH) * H);
  const offre = {
    id: nouvelId(etat), origine, destination, nature: `${r.nom} (${quantite} ${r.symbole})`, produit, quantite,
    t: Math.round(tonnes * 1000) / 1000, m3: Math.round(m3 * 100) / 100, km, plafond,
    // Décomposition du plafond (pour l'explication affichée au joueur), en centimes.
    coutPnj: { type: cr.type, part: Math.round(cr.part * 1000) / 1000, fixe: cr.fixe, carburant: Math.round(cr.carburant), chauffeur: Math.round(cr.chauffeur), vehicule: Math.round(cr.vehicule), entretien: Math.round(cr.entretien) },
    ...(facteurMonde !== 1 ? { facteurMonde } : {}),
    publieT: t, echeanceT, limitePriseT: echeanceT - Math.round(duree * H), limitePnjT: t + Math.round(FP.delaiPublicationH * H),
    expediteur: agent.id, pnj: true, statut: 'ouverte', transporteur: null, vehicule: null,
  };
  // Rémunération proposée = prix de l'enchère ; l'argent engagé suit toujours la rémunération proposée.
  offre.remuneration = prixEnchere(regles, offre, t);
  const remuneration = offre.remuneration;
  ordres.ajouterEngage(agent, origine, produit, quantite);
  agent.argentEngage += remuneration;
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
  if (quantite > lieux.disponible(A, produit) + EPS) throw new Error(`Stock disponible insuffisant dans ${A.nom}.`);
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

// Libère ce qu'une offre bloquait (argent et marchandise).
function liberer(etat, offre) {
  if (offre.expediteur.startsWith('pop:')) return;
  if (offre.pnj) {
    const a = etat.agents[offre.expediteur];
    a.argentEngage -= offre.remuneration;
    ordres.ajouterEngage(a, offre.origine, offre.produit, -offre.quantite);
    return;
  }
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

/** Un comptoir de négoce qui ferme retire un lot pas encore pris : marchandise et argent sont débloqués. */
function retirerLotPnj(ctx, offre) {
  liberer(ctx.etat, offre);
  offre.statut = 'annulee';
  offre.finT = ctx.t;
}

/*
 * Lot PNJ trop gros pour le véhicule : on le coupe en deux. La partie qui tient (en unités entières)
 * est prise ; le reste reste proposé, avec une rémunération au prorata.
 */
function couperLot(ctx, offre, quantite) {
  const { etat, regles } = ctx;
  const r = regles.ressourceParId[offre.produit];
  const reste = offre.quantite - quantite;
  const remReste = Math.round(offre.remuneration * reste / offre.quantite);
  const autre = {
    ...offre, id: nouvelId(etat), nature: `${r.nom} (${reste} ${r.symbole})`, quantite: reste,
    t: Math.round(reste * r.poidsT * 1000) / 1000, m3: Math.round(reste * r.volumeM3 * 100) / 100, remuneration: remReste,
  };
  if (offre.plafond) { autre.plafond = Math.round(offre.plafond * reste / offre.quantite); offre.plafond -= autre.plafond; }
  offre.quantite = quantite;
  offre.nature = `${r.nom} (${quantite} ${r.symbole})`;
  offre.t = Math.round(quantite * r.poidsT * 1000) / 1000;
  offre.m3 = Math.round(quantite * r.volumeM3 * 100) / 100;
  offre.remuneration -= remReste;
  etat.fret.offres.push(autre);
  return autre;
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
  const ressource = offre.produit ? regles.ressourceParId[offre.produit] : null;
  if (ressource ? !peutTransporter(type, ressource) : !type.conditionnements.includes('general')) {
    throw new Error(`Il faut ${NOMS_CONDITIONNEMENTS[ressource ? ressource.conditionnement : 'general']} pour ce chargement.`);
  }
  const libre = lieux.placeLibre(regles, veh);
  if (offre.pnj && (offre.t > libre.t + EPS || offre.m3 > libre.m3 + EPS)) {
    // Lot d'un négociant : on prend ce qui tient, le reste reste proposé.
    const tient = Math.floor(Math.min(libre.t / ressource.poidsT, libre.m3 / ressource.volumeM3) + EPS);
    if (tient < 1) throw new Error(`Plus de place dans ${veh.nom}.`);
    couperLot(ctx, offre, tient);
  }
  if (offre.t > libre.t + EPS || offre.m3 > libre.m3 + EPS) throw new Error(`Pas assez de place dans ${veh.nom} (${offre.t} t et ${offre.m3} m³ nécessaires).`);
  if (offre.pnj) {
    distribution().chargerLot(etat.agents[offre.expediteur], offre);
  } else if (offre.produit) {
    const A = etat.sites[offre.lieuOrigine];
    lieux.ajouterEngage(A, offre.produit, -offre.quantite);
    offre.valeurMarchandise = lieux.retirer(A, offre.produit, offre.quantite);
  }
  veh.fret.push({ offre: offre.id, t: offre.t, m3: offre.m3, destination: offre.destination });
  offre.statut = 'en_route';
  offre.transporteur = ent.id;
  offre.vehicule = veh.id;
  offre.priseT = t;
  if (!estPnj(offre)) {
    const exp = etat.agents[offre.expediteur];
    ctx.notifier(exp.compteId, { type: 'fret', entreprise: exp.id, texte: `Votre offre de fret « ${offre.nature} » vers ${regles.villeParId[offre.destination].nom} a été prise par ${ent.nom}.`, lien: '#/logistique/fret' });
  }
}

/** Livraison d'un lot PNJ : la marchandise entre chez le négociant, qui paie le transporteur. */
function livrerLotPnj(ctx, offre, du, payer) {
  const { etat } = ctx;
  const dist = etat.agents[offre.expediteur];
  dist.argentEngage -= offre.remuneration;
  distribution().recevoirLot(ctx, dist, offre, du);
  payer(dist, du);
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
    if (offre.pnj) {
      livrerLotPnj(ctx, offre, du, (dist, montant) => E.encaisser(ctx, ent, dist, montant, { interne: 'fret_pnj', poste: 'fret_recu', objets: [veh.id], libelle, forcer: true }));
      offre.paye = du;
    } else if (offre.expediteur.startsWith('pop:')) {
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

/** Un pas : enchères des lots PNJ, expiration des offres, ménage. */
function pasFret(ctx) {
  const { etat, t, regles } = ctx;
  for (const o of etat.fret.offres) {
    // Enchère montante d'un lot PNJ encore ouvert : la rémunération proposée monte vers le plafond
    // (l'argent engagé du négociant suit ; s'il n'a plus de quoi, le prix ne monte plus).
    if (o.statut === 'ouverte' && o.pnj && o.plafond) monterPrix(etat, o, prixEnchere(regles, o, t));
    // Un lot PNJ n'expire pas : passé le délai, seul le transporteur PNJ peut encore le prendre.
    if (o.statut === 'ouverte' && !o.pnj && t > o.limitePriseT) {
      liberer(etat, o);
      o.statut = 'expiree';
      o.finT = t;
      if (!estPnj(o)) {
        const exp = etat.agents[o.expediteur];
        ctx.notifier(exp.compteId, { type: 'fret', entreprise: exp.id, texte: `Personne n'a pris votre offre de fret « ${o.nature} » à temps : elle est retirée (argent et marchandise débloqués).`, lien: '#/logistique/fret' });
      }
    }
  }
  // Ménage : on oublie les offres terminées depuis plus de 24 h.
  if (etat.fret.offres.length > 0 && etat.nbPas % 12 === 0) {
    etat.fret.offres = etat.fret.offres.filter((o) => o.statut === 'ouverte' || o.statut === 'en_route' || t - o.finT < (o.pnj ? ctx.regles.parametres.fret.gardeLotsPnjH : ctx.regles.parametres.fret.gardeOffresH) * H); // P5 : un lot PNJ terminé ne sert qu'à l'affichage de la bourse : 4 h suffisent (l'état tient sous 3 Mo)
  }
}

module.exports = { tarif, coutRevientLot, prixEnchere, monterPrix, dureeReference, publierLotPnj, retirerLotPnj, publierOffre, annulerOffre, accepterOffre, livrerDansVille, livrerLotPnj, pasFret };
