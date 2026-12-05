'use strict';
/*
 * Actions des joueurs sur leurs entreprises.
 *
 * Le serveur HTTP valide la FORME des paramètres (types, bornes : voir server/actions-api.js) ;
 * ici on vérifie le FOND : l'entreprise, le site, le véhicule appartiennent-ils bien au joueur ?
 * L'action est-elle possible dans l'état actuel du monde ? Chaque refus lève une Error au
 * message lisible, affiché tel quel au joueur.
 *
 * Règle de sécurité : un joueur ne peut agir QUE sur ses propres entreprises.
 */
const E = require('./entreprises');
const immobilier = require('./immobilier');
const production = require('./production');
const transport = require('./transport');
const fret = require('./fret');
const automatisation = require('./automatisation');
const ordres = require('./ordres');
const lieux = require('./lieux');
const cessions = require('./cessions');
const liquidation = require('./liquidation');
const entretien = require('./entretien');

function entrepriseDe(etat, compteId, id) {
  const ent = E.entreprise(etat, id);
  if (!ent || ent.compteId !== compteId) throw new Error('Entreprise introuvable parmi les vôtres.');
  return ent;
}

function siteDe(etat, compteId, id) {
  const s = etat.sites[id];
  if (!s) throw new Error('Site introuvable.');
  return { site: s, ent: entrepriseDe(etat, compteId, s.ent) };
}

function vehiculeDe(etat, compteId, id) {
  const v = etat.vehicules[id];
  if (!v) throw new Error('Véhicule introuvable.');
  return { veh: v, ent: entrepriseDe(etat, compteId, v.ent) };
}

function lieuDe(etat, compteId, id) {
  const l = lieux.lieu(etat, id);
  if (!l) throw new Error('Lieu introuvable.');
  return { lieu: l, ent: entrepriseDe(etat, compteId, l.ent) };
}

const ACTIONS = {
  fonderEntreprise(ctx, joueur, p) {
    const ent = E.creerEntreprise(ctx, joueur, p);
    return { entreprise: ent.id };
  },
  apport(ctx, joueur, p) {
    E.apporter(ctx, joueur, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.montant);
  },
  dividende(ctx, joueur, p) {
    E.verserDividende(ctx, joueur, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.montant);
  },
  acquerirEmplacement(ctx, joueur, p) {
    immobilier.acquerir(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.emplacement, p.mode);
  },
  libererEmplacement(ctx, joueur, p) {
    immobilier.liberer(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.emplacement);
  },
  construireSite(ctx, joueur, p) {
    const s = immobilier.construire(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.emplacement, p.type, p.nom || null);
    return { site: s.id };
  },
  employes(ctx, joueur, p) {
    const { site, ent } = siteDe(ctx.etat, joueur.compteId, p.site);
    production.definirEmployes(ctx, ent, site, p.nombre);
  },
  // ---- P5 : usure et entretien des sites.
  entretenirSite(ctx, joueur, p) {
    const { site, ent } = siteDe(ctx.etat, joueur.compteId, p.site);
    return entretien.entretenirSite(ctx, ent, site, p.part === undefined ? null : p.part);
  },
  programmerEntretien(ctx, joueur, p) {
    const { site, ent } = siteDe(ctx.etat, joueur.compteId, p.site);
    return { regles: entretien.programmerEntretien(ctx, ent, site) };
  },
  entretienAuto(ctx, joueur, p) {
    const { site } = siteDe(ctx.etat, joueur.compteId, p.site);
    site.entretienAuto = p.actif;
  },
  acquerirVehicule(ctx, joueur, p) {
    const v = transport.acquerirVehicule(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.type, p.mode, p.ville, p.nom || null);
    return { vehicule: v.id };
  },
  rendreVehicule(ctx, joueur, p) {
    const { veh, ent } = vehiculeDe(ctx.etat, joueur.compteId, p.vehicule);
    transport.rendreVehicule(ctx, ent, veh);
  },
  transferer(ctx, joueur, p) {
    const a = lieuDe(ctx.etat, joueur.compteId, p.depuis);
    const b = lieuDe(ctx.etat, joueur.compteId, p.vers);
    if (a.ent !== b.ent) throw new Error('Les deux lieux doivent appartenir à la même entreprise.');
    return { quantite: transport.transferer(ctx, a.ent, a.lieu, b.lieu, p.produit, p.quantite) };
  },
  partir(ctx, joueur, p) {
    const { veh, ent } = vehiculeDe(ctx.etat, joueur.compteId, p.vehicule);
    if (veh.navette) throw new Error("Ce véhicule fait une navette : arrêtez-la d'abord.");
    const tr = transport.partir(ctx, ent, veh, p.vers, p.destination || null);
    return { arriveeT: tr.arriveeT };
  },
  revision(ctx, joueur, p) {
    const { veh, ent } = vehiculeDe(ctx.etat, joueur.compteId, p.vehicule);
    transport.lancerRevision(ctx, ent, veh);
  },
  navette(ctx, joueur, p) {
    const { veh, ent } = vehiculeDe(ctx.etat, joueur.compteId, p.vehicule);
    transport.definirNavette(ctx, ent, veh, p);
  },
  arreterNavette(ctx, joueur, p) {
    const { veh } = vehiculeDe(ctx.etat, joueur.compteId, p.vehicule);
    transport.arreterNavette(veh);
  },
  publierFret(ctx, joueur, p) {
    const o = fret.publierOffre(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p);
    return { offre: o.id };
  },
  annulerFret(ctx, joueur, p) {
    const offre = ctx.etat.fret.offres.find((o) => o.id === p.offre);
    if (!offre || offre.pnj || offre.expediteur.startsWith('pop:')) throw new Error('Offre introuvable parmi les vôtres.');
    fret.annulerOffre(ctx, entrepriseDe(ctx.etat, joueur.compteId, offre.expediteur), offre);
  },
  accepterFret(ctx, joueur, p) {
    const { veh, ent } = vehiculeDe(ctx.etat, joueur.compteId, p.vehicule);
    const offre = ctx.etat.fret.offres.find((o) => o.id === p.offre);
    if (veh.navette) throw new Error("Ce véhicule fait une navette : arrêtez-la d'abord.");
    fret.accepterOffre(ctx, ent, offre, veh);
    if (p.partir) {
      try {
        const tr = transport.partir(ctx, ent, veh, offre.destination, null);
        return { arriveeT: tr.arriveeT };
      } catch (e) {
        return { avertissement: `Mission acceptée et chargée, mais le départ a échoué : ${e.message}` };
      }
    }
    return {};
  },
  ajouterRegle(ctx, joueur, p) {
    const r = automatisation.ajouterRegle(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p);
    return { regle: r.id };
  },
  supprimerRegle(ctx, joueur, p) {
    automatisation.supprimerRegle(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.regle);
  },
  basculerRegle(ctx, joueur, p) {
    automatisation.basculerRegle(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.regle, p.actif);
  },
  ordre(ctx, joueur, p) {
    const ent = entrepriseDe(ctx.etat, joueur.compteId, p.entreprise);
    // Pas d'échange avec soi-même : on refuse un ordre qui croiserait un ordre de la même entreprise.
    const marche = ctx.etat.marches[ordres.cleMarche(p.ville, p.produit)];
    if (!marche) throw new Error('Marché inconnu.');
    const enFace = p.sens === 'achat' ? marche.ventes : marche.achats;
    const soeurs = new Set(E.entreprisesDe(ctx.etat, joueur.compteId).map((e) => e.id));
    if (enFace.some((o) => soeurs.has(o.agent) && (p.sens === 'achat' ? o.prix <= p.prix : o.prix >= p.prix))) {
      throw new Error("Cet ordre croiserait un de vos propres ordres (ou celui d'une de vos autres entreprises) : annulez-le d'abord. Pas d'échange avec soi-même.");
    }
    const r = ordres.placerOrdre(ctx, ent, { ville: p.ville, produit: p.produit, sens: p.sens, prix: p.prix, qte: p.qte, lieu: p.lieu });
    return {
      ordre: r.ordre.qte > 0 ? r.ordre.id : null,
      execute: r.echanges.reduce((s, e) => s + e.quantite, 0),
      reste: r.ordre.qte,
      echanges: r.echanges.map((e) => ({ quantite: e.quantite, prix: e.prix / 100 })),
      marche: { ville: p.ville, produit: p.produit },
    };
  },
  // ---- P3 : revente des biens, fermeture.
  vendreBienPnj(ctx, joueur, p) {
    const ent = entrepriseDe(ctx.etat, joueur.compteId, p.entreprise);
    if (p.vehicule) return cessions.vendreVehiculePnj(ctx, ent, ctx.etat.vehicules[p.vehicule]);
    if (p.emplacement) return cessions.vendreEmplacementPnj(ctx, ent, ctx.etat.emplacements[p.emplacement]);
    throw new Error('Choisissez un véhicule ou un emplacement.');
  },
  proposerCession(ctx, joueur, p) {
    const o = cessions.proposer(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p);
    return { offre: o.id };
  },
  annulerCession(ctx, joueur, p) {
    cessions.annuler(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.offre);
  },
  accepterCession(ctx, joueur, p) {
    return cessions.accepter(ctx, entrepriseDe(ctx.etat, joueur.compteId, p.entreprise), p.offre);
  },
  fermerEntreprise(ctx, joueur, p) {
    const ent = entrepriseDe(ctx.etat, joueur.compteId, p.entreprise);
    // Double confirmation : le nom exact de l'entreprise doit être retapé.
    if (String(p.confirmation || '').trim() !== ent.nom) throw new Error("Pour confirmer, tapez exactement le nom de l'entreprise.");
    liquidation.demander(ctx, ent, 'fermeture');
    if (liquidation.pret(ctx.etat, ent)) {
      const bilan = liquidation.executer(ctx, ent);
      return { ferme: true, bilan };
    }
    return { ferme: false, message: 'Liquidation lancée : elle aura lieu dès que vos véhicules en route seront arrivés.' };
  },
  annulerOrdre(ctx, joueur, p) {
    for (const ent of E.entreprisesDe(ctx.etat, joueur.compteId)) {
      const cle = ent.ordres[p.ordre];
      if (!cle) continue;
      const o = ordres.annulerOrdre(ctx.etat, ent, p.ordre);
      // Si c'était l'ordre d'une règle, la règle l'oubliera (elle en replacera un si elle est active).
      for (const r of ent.regles) if (r.ordre === p.ordre) r.ordre = null;
      const [ville, produit] = cle.split('|');
      return { ordre: o && o.id, marche: { ville, produit } };
    }
    throw new Error('Ordre introuvable (déjà exécuté ou annulé ?).');
  },
};

module.exports = { ACTIONS, entrepriseDe, siteDe, vehiculeDe, lieuDe };
