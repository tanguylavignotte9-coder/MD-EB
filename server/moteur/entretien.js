'use strict';
/*
 * Entretien des sites des entreprises (joueurs ET concurrents PNJ) — voir usure.js pour les règles.
 *
 *  - entretenirSite : le joueur (ou l'entretien automatique) remet à neuf une part de l'usure.
 *    Les matériaux doivent déjà être dans le stock du site ; la main-d'œuvre est payée aux
 *    habitants de la ville ; les matériaux consommés sont une charge (ils quittent le stock).
 *  - entretienAuto : à chaque pas, un site dont l'usure dépasse « seuilEntretienAuto » est
 *    entretenu par tranches de « partEntretien », SI les matériaux sont en stock. Sinon il attend :
 *    pour ne jamais en manquer, le joueur pose une règle d'achat des matériaux sur le site
 *    (action « programmerEntretien »).
 *  - programmerEntretien : pose les règles d'achat des matériaux d'entretien d'un site.
 */
const U = require('./usure');
const E = require('./entreprises');
const lieux = require('./lieux');
const matiere = require('./matiere');
const automatisation = require('./automatisation');
const ordres = require('./ordres');
const { EPS } = require('../constantes');

/** Manque-t-il des matériaux sur place pour cet entretien ? Retourne la liste des manques. */
function manques(regles, site, need) {
  return Object.entries(need.materiaux)
    .filter(([p, q]) => lieux.disponible(site, p) + EPS < q)
    .map(([p, q]) => ({ produit: p, requis: q, presents: lieux.disponible(site, p) }));
}

/** Effectue un entretien. Lève une Error lisible si c'est impossible. Retourne ce qui a été fait. */
function entretenirSite(ctx, ent, site, part = null) {
  const { etat, regles, t } = ctx;
  if (site.statut !== 'actif') throw new Error("Le site n'est pas en service.");
  if (ent.statut !== 'active') throw new Error("Entreprise en cessation d'activité.");
  const P = regles.parametres.usure;
  const type = regles.siteParId[site.type];
  const aFaire = Math.min(part === null ? P.partEntretien : part, site.usure);
  if (!(aFaire > 0.0005)) throw new Error("Ce site n'a pas besoin d'entretien.");
  const need = U.besoins(regles, type, aFaire);
  const m = manques(regles, site, need);
  if (m.length) {
    throw new Error(`Matériaux manquants sur ${site.nom} : ${m.map((x) => `${x.requis - Math.floor(x.presents)} ${regles.ressourceParId[x.produit].symbole} de ${regles.ressourceParId[x.produit].nom.toLowerCase()}`).join(', ')}.`);
  }
  if (!E.payer(ctx, ent, need.cout, {
    vers: etat.agents[`pop:${site.ville}`], interne: 'entretien_sites', poste: 'entretien', objets: [site.id],
    libelle: `Entretien de ${site.nom} (−${Math.round(aFaire * 100)} % d'usure)`,
  })) throw new Error("Trésorerie insuffisante pour payer la main-d'œuvre de l'entretien.");
  for (const [p, q] of Object.entries(need.materiaux)) {
    lieux.retirer(site, p, q);
    matiere.consommer(etat, p, q);
  }
  site.usure = Math.max(0, site.usure - aFaire);
  site.dernierEntretienT = t;
  site.entretiens = (site.entretiens || 0) + 1;
  return { part: aFaire, cout: need.cout, materiaux: need.materiaux };
}

/** Entretien automatique d'un site, à chaque pas (silencieux : l'attente de matériaux est notée sur le site). */
function entretienAuto(ctx, ent, site) {
  const { regles } = ctx;
  const P = regles.parametres.usure;
  if (site.statut !== 'actif' || site.entretienAuto === false || ent.statut !== 'active') return;
  if (site.usure < P.seuilEntretienAuto) { site.attenteEntretien = null; return; }
  const type = regles.siteParId[site.type];
  const part = Math.min(P.partEntretien, site.usure);
  const need = U.besoins(regles, type, part);
  const m = manques(regles, site, need);
  if (m.length) {
    site.attenteEntretien = `en attente de ${m.map((x) => `${regles.ressourceParId[x.produit].nom.toLowerCase()}`).join(', ')}`;
    return;
  }
  try { entretenirSite(ctx, ent, site, part); site.attenteEntretien = null; } catch (e) { site.attenteEntretien = e.message; }
}

/** Pose les règles d'achat des matériaux d'entretien d'un site (de quoi faire 2 entretiens). */
function programmerEntretien(ctx, ent, site) {
  const { regles, etat } = ctx;
  const P = regles.parametres.usure;
  const type = regles.siteParId[site.type];
  const need = U.besoins(regles, type, P.partEntretien * 2);
  const posees = [];
  for (const [p, q] of Object.entries(need.materiaux)) {
    const existante = ent.regles.find((r) => r.type === 'achat' && r.lieu === site.id && r.produit === p);
    const m = etat.marches[ordres.cleMarche(site.ville, p)];
    const ref = (m && m.dernierPrix) || regles.prixDepart[site.ville][p] || 100;
    const prix = Math.max(1, Math.round(ref * regles.parametres.usure.majorationAchatMateriaux));
    if (existante) {
      existante.stockCible = Math.max(existante.stockCible, q);
      existante.prix = prix;
      existante.actif = true;
    } else {
      automatisation.ajouterRegle(ctx, ent, { type: 'achat', produit: p, lieu: site.id, stockCible: q, prix });
    }
    posees.push(p);
  }
  return posees;
}

module.exports = { entretenirSite, entretienAuto, programmerEntretien };
