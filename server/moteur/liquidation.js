'use strict';
/*
 * Fin de vie d'une entreprise : LIQUIDATION.
 *
 * Trois façons d'y arriver :
 *   - faillite : l'entreprise est en cessation d'activité depuis faillite.heuresAvantLiquidation
 *     heures (personne n'a remis d'argent) ;
 *   - fermeture volontaire : le joueur ferme lui-même son entreprise ;
 *   - retrait : un concurrent PNJ qui perd de l'argent jette l'éponge (concurrents.js).
 *
 * La procédure attend que les véhicules en route soient arrivés et que la marchandise confiée
 * à un transporteur soit livrée, puis, en une fois :
 *   1. annule les ordres, les règles, les navettes et les offres de fret ;
 *   2. vend les stocks sur le marché de leur ville, aux acheteurs présents, jamais sous
 *      faillite.prixPlancherLiquidation × le dernier cours ; ce qui ne trouve pas preneur est perdu ;
 *   3. revend les biens achetés à un acheteur PNJ (avec décote, voir cessions.js) et rend les locations ;
 *   4. rembourse le découvert, dans cet ordre : trésorerie, caution du dirigeant (sa fortune
 *      personnelle), ses autres entreprises ; le reste est effacé par la banque (source tracée
 *      « dettes_effacees ») — ainsi aucune dette ne grossit pour toujours ;
 *   5. rend le boni éventuel au dirigeant (ou aux habitants pour un concurrent PNJ) ;
 *   6. archive l'entreprise (etat.entreprisesFermees) et la retire du monde.
 * Le joueur peut ensuite fonder une nouvelle entreprise.
 */
const argent = require('./argent');
const compta = require('./compta');
const E = require('./entreprises');
const lieux = require('./lieux');
const matiere = require('./matiere');
const ordres = require('./ordres');
const cessions = require('./cessions');
const { H, EPS } = require('../constantes');


const RAISONS = {
  faillite: 'faillite (cessation d\'activité prolongée)',
  fermeture: 'fermeture décidée par son dirigeant',
  retrait: 'retrait des investisseurs (pertes)',
};

/** Ouvre la procédure (l'entreprise s'arrête aussitôt ; la liquidation suit dès que possible). */
function demander(ctx, ent, raison) {
  if (ent.liquidation) return;
  ent.liquidation = { raison, depuisT: ctx.t };
  ent.statut = 'liquidation';
  ordres.annulerTousLesOrdres(ctx.etat, ent);
  for (const r of ent.regles) { r.actif = false; r.ordre = null; }
  ctx.notifier(ent.compteId, {
    type: 'liquidation', entreprise: ent.id, lien: '#/wiki/la-faillite',
    texte: `${ent.nom} entre en liquidation (${RAISONS[raison]}). Elle sera fermée dès que ses véhicules seront garés : stocks vendus, biens revendus, dettes remboursées.`,
  });
}

// Peut-on liquider maintenant ? (aucun véhicule en route, aucune marchandise confiée en route)
function pret(etat, ent) {
  if (ent.vehicules.some((id) => etat.vehicules[id].statut === 'route')) return false;
  return !etat.fret.offres.some((o) => o.expediteur === ent.id && o.statut === 'en_route');
}

// Rend les missions de fret chargées dans un véhicule garé (il ne partira plus).
function rendreFret(ctx, veh) {
  const { etat, t } = ctx;
  for (const item of veh.fret) {
    const o = etat.fret.offres.find((x) => x.id === item.offre);
    if (!o) continue;
    o.statut = 'annulee';
    o.finT = t;
    if (!o.expediteur.startsWith('pop:')) {
      const exp = etat.agents[o.expediteur];
      if (exp && o.pnj) {
        // Lot d'un négociant PNJ : la marchandise retourne dans son stock de départ (elle ne disparaît pas).
        exp.argentEngage -= o.remuneration;
        ordres.ajouterStock(exp, o.origine, o.produit, o.quantite);
        exp.enRoute = Math.max(0, (exp.enRoute || 0) - o.quantite);
      } else if (exp) {
        exp.argentEngage -= o.remuneration;
        const A = etat.sites[o.lieuOrigine];
        if (A) lieux.ajouter(A, o.produit, o.quantite, o.valeurMarchandise);
        ctx.notifier(exp.compteId, { type: 'fret', entreprise: exp.id, texte: `Le transporteur de « ${o.nature} » ferme : la marchandise est revenue dans ${A ? A.nom : 'votre site'}.`, lien: '#/logistique/fret' });
      }
    }
  }
  veh.fret = [];
}

// Vend au mieux ce qui est dans un lieu ; retourne { vendu (€ encaissés), perdu (valeur au coût) }.
function vendreStocks(ctx, ent, l) {
  const { etat, regles } = ctx;
  const F = regles.parametres.faillite;
  let encaisse = 0;
  for (const p of Object.keys(l.stocks)) {
    const q = Math.floor(lieux.disponible(l, p) + EPS);
    const m = etat.marches[ordres.cleMarche(l.ville, p)];
    if (q < 1 || !m || !l.ville) continue;
    const plancher = Math.max(1, Math.ceil((m.dernierPrix || 1) * F.prixPlancherLiquidation));
    const avant = ent.argent;
    try {
      const r = ordres.placerOrdre(ctx, ent, { ville: l.ville, produit: p, sens: 'vente', prix: plancher, qte: q, lieu: l.id, regle: 'liquidation' });
      if (r.ordre.qte > 0) ordres.annulerOrdre(etat, ent, r.ordre.id);
    } catch (e) {
      // Lieu inutilisable (site en travaux, véhicule en révision) : le stock sera perdu.
    }
    encaisse += ent.argent - avant;
  }
  // Ce qui reste (invendu, fractions, carburant du réservoir) est perdu.
  let perdu = 0;
  for (const p of Object.keys(l.stocks)) {
    const q = lieux.stock(l, p);
    perdu += lieux.retirer(l, p, q);
    matiere.perdre(etat, p, q);
  }
  l.engages = {};
  if (l.reservoir) {
    perdu += l.reservoir.valeur;
    matiere.perdre(etat, 'carburant', l.reservoir.q);
    l.reservoir = { q: 0, valeur: 0 };
  }
  return { encaisse, perdu };
}

/** Exécute la liquidation (toutes les étapes, en une fois). */
function executer(ctx, ent) {
  const { etat, regles, t } = ctx;
  const bilan = { ventes: 0, pertes: 0, cessions: 0, caution: 0, efface: 0, boni: 0 };
  // 1. Ordres, règles, navettes, fret.
  ordres.annulerTousLesOrdres(etat, ent);
  ent.regles = [];
  for (const o of etat.fret.offres) {
    if (o.expediteur === ent.id && o.statut === 'ouverte') {
      ent.argentEngage -= o.remuneration;
      const A = etat.sites[o.lieuOrigine];
      if (A) lieux.ajouterEngage(A, o.produit, -o.quantite);
      o.statut = 'annulee';
      o.finT = t;
    }
  }
  for (const id of ent.vehicules) {
    const v = etat.vehicules[id];
    v.navette = null;
    rendreFret(ctx, v);
  }
  cessions.retirerOffresDe(etat, ent);
  // 2. Stocks.
  for (const l of [...ent.vehicules.map((id) => etat.vehicules[id]), ...ent.sites.map((id) => etat.sites[id])]) {
    const r = vendreStocks(ctx, ent, l);
    bilan.ventes += r.encaisse;
    bilan.pertes += r.perdu;
  }
  // 3. Biens : revente à un acheteur PNJ ou fin de location.
  for (const id of [...ent.vehicules]) bilan.cessions += cessions.liquiderVehicule(ctx, ent, etat.vehicules[id]);
  for (const id of [...ent.emplacements]) bilan.cessions += cessions.liquiderEmplacement(ctx, ent, etat.emplacements[id]);
  // 4. Dettes.
  const proprietaire = ent.concurrent ? etat.agents[ent.proprietaire] : etat.agents[`j:${ent.compteId}`];
  if (ent.argent < 0 && proprietaire) {
    const m = Math.min(-ent.argent, Math.max(0, proprietaire.argent - proprietaire.argentEngage));
    if (m > 0) { argent.transferer(etat, proprietaire, ent, m, 'cautions'); bilan.caution += m; }
  }
  if (ent.argent < 0 && !ent.concurrent) {
    for (const soeur of E.entreprisesDe(etat, ent.compteId)) {
      if (soeur === ent || ent.argent >= 0 || soeur.statut !== 'active') continue;
      const m = Math.min(-ent.argent, Math.max(0, soeur.argent - soeur.argentEngage));
      if (m <= 0) continue;
      E.payer(ctx, soeur, m, { vers: ent, interne: 'cautions', poste: 'cautions', libelle: `Caution : découvert de ${ent.nom} (liquidée)` });
      bilan.caution += m;
    }
  }
  if (ent.argent < 0) {
    bilan.efface = -ent.argent;
    argent.creer(etat, 'dettes_effacees', ent, bilan.efface);
    compta.ecrire(ent, 'dettes_effacees', bilan.efface, [], 'Dette effacée par la banque', t);
  }
  // 5. Boni de liquidation.
  if (ent.argent > 0 && proprietaire) {
    bilan.boni = ent.argent;
    argent.transferer(etat, ent, proprietaire, ent.argent, 'liquidations');
  }
  // 6. Archive et retrait du monde.
  const raison = ent.liquidation ? ent.liquidation.raison : 'faillite';
  etat.entreprisesFermees.unshift({
    id: ent.id, nom: ent.nom, compteId: ent.compteId, concurrent: Boolean(ent.concurrent), siege: ent.siege,
    creeLe: ent.creeLe, fermeLe: t, raison, capital: ent.compta.capital, dividendes: ent.compta.dividendes, ...bilan,
  });
  const garde = regles.parametres.faillite.entreprisesFermeesGardees;
  if (etat.entreprisesFermees.length > garde) etat.entreprisesFermees.length = garde;
  delete etat.agents[ent.id];
  etat.idsEntreprises = etat.idsEntreprises.filter((x) => x !== ent.id);
  const euros = (c) => `${Math.round(c / 100).toLocaleString('fr-FR')} €`;
  ctx.notifier(ent.compteId, {
    type: 'liquidation', lien: '#/entreprises',
    texte: `${ent.nom} est fermée. Stocks vendus : ${euros(bilan.ventes)} ; biens revendus : ${euros(bilan.cessions)} ; payé par votre caution : ${euros(bilan.caution)} ; dette effacée par la banque : ${euros(bilan.efface)} ; boni rendu : ${euros(bilan.boni)}. Vous pouvez fonder une nouvelle entreprise.`,
  });
  if (!ent.concurrent && raison === 'faillite') {
    const j = etat.agents[`j:${ent.compteId}`];
    ctx.actu({ type: 'faillite', ville: ent.siege, titre: `Faillite de ${ent.nom}`, texte: `L'entreprise${j ? ` de ${j.pseudo}` : ''}, fondée à ${regles.villeParId[ent.siege].nom}, est liquidée après ${Math.round((t - ent.creeLe) / 86400000)} jours d'existence.`, lien: '#/wiki/la-faillite' });
  }
  return bilan;
}

/** Une fois par heure : faillites à ouvrir, liquidations prêtes à exécuter. */
function pasHoraire(ctx) {
  const { etat, regles, t } = ctx;
  const F = regles.parametres.faillite;
  for (const id of [...etat.idsEntreprises]) {
    const ent = etat.agents[id];
    if (!ent) continue;
    if (ent.statut === 'cessation' && t - ent.cessationDepuis >= F.heuresAvantLiquidation * H) demander(ctx, ent, 'faillite');
    if (ent.liquidation && pret(etat, ent)) executer(ctx, ent);
  }
}

module.exports = { demander, executer, pasHoraire, pret, RAISONS };
