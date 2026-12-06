'use strict';
/*
 * LES ENTREPRISES DE NÉGOCE (patch « immersion et négoce »).
 *
 * Une entreprise de négoce est une entreprise du monde comme les autres (societes.js : identité,
 * réputation, journal public) dont les sites sont des COMPTOIRS : chacun achète un produit dans une
 * autre ville, le fait transporter et le revend dans sa ville (distribution.js, une fois par heure),
 * en rangeant son stock dans un vrai dépôt (réserve ou entrepôt : loyer, usure, entretien, frais,
 * électricité, amortissement). Ce module fait vivre ces entreprises, une fois par jour (revue) :
 *
 *   1. Résultats : marge du comptoir sur ses ventes de la veille (prix de vente contre coût rendu et
 *      charges du dépôt), lissée ; jours de pertes ; jours où le dépôt était plein.
 *   2. Fermeture : un comptoir qui perd de l'argent plus longtemps que la patience de sa réputation
 *      (ou que ses actionnaires ne veulent plus renflouer) ferme : liquidation de son stock, puis son
 *      dépôt est proposé d'occasion (aux joueurs et aux autres entreprises), puis démoli. Une
 *      entreprise qui n'a plus aucun comptoir fait faillite.
 *   3. Agrandissement : un dépôt plein (ses commandes sont limitées par la place) qui gagne de
 *      l'argent s'agrandit (chantier à matériaux livrés, comme un établissement).
 *   4. Opportunités : là où les acheteurs d'une ville paient durablement plus que ce que coûterait
 *      la marchandise rendue d'une autre ville (achat + transport + charges d'un dépôt), une
 *      entreprise de négoce ouvre un comptoir, ou reprend un dépôt fermé. C'est ce qui garde le monde
 *      approvisionné : une pénurie fait monter les prix, donc attire le négoce. (Ce mécanisme remplace
 *      la part « de secours » achetée d'office par les négociants jusqu'à la version 1.0.)
 *
 * Rien n'est créé de rien : le capital vient de l'épargne des habitants (capital_societes), la
 * marchandise est achetée sur des marchés, les dépôts sont construits avec des matériaux livrés.
 */
const aleatoire = require('../aleatoire');
const argent = require('./argent');
const ordres = require('./ordres');
const matiere = require('./matiere');
const cessions = require('./cessions');
const sites = require('./pnj-sites');
const distribution = require('./distribution');
const { definirComptoir, chargesComptoir, fretConvoiUnitaire, villesCommerce, deProduit, depotComptoir } = require('../derivation');
const { J } = require('../constantes');
const S = () => require('./societes');

const euros = (c) => `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const cle = (ville, produit) => `${ville}|${produit}`;

/** Les comptoirs de ce monde : [définition, agent]. */
function comptoirs(etat, regles) {
  const res = [];
  for (const def of regles.distributeurs) { const a = etat.agents[def.id]; if (a) res.push([def, a]); }
  return res;
}

/** Nombre d'emplacements qu'occupe un dépôt (k sites de joueur, arrondi, au moins 1). */
const emplacementsDepot = (def) => sites.nombreEmplacements(def);
const tailleDepot = (regles, def) => regles.siteParId[def.siteType].emplacement;

// ---------------------------------------------------------------- Création du monde

/*
 * Au départ, les comptoirs de chaque ville sont regroupés par famille de produits (alimentaire,
 * matériaux, énergie, industrie) en entreprises de negoce.taillesGroupe comptoirs (taille tirée au
 * sort avec la graine du monde).
 */
function creerSocietesNegoce(regles, etat, anneeMonde) {
  const N = regles.parametres.negoce;
  const { nouvelleSociete, tirerTemperament, rattacher } = S();
  for (const v of regles.villes) {
    const parFamille = {};
    for (const d of regles.distributeursParVille[v.id]) {
      if (!etat.agents[d.id] || etat.agents[d.id].societe) continue;
      const f = regles.familleNegoce[d.produit];
      (parFamille[f] = parFamille[f] || []).push(d);
    }
    for (const fam of Object.keys(parFamille).sort()) {
      const restants = parFamille[fam].sort((a, b) => a.produit.localeCompare(b.produit));
      while (restants.length) {
        const taille = N.taillesGroupe[Math.floor(aleatoire.suivant(etat, 'rngSoc') * N.taillesGroupe.length)];
        const groupe = restants.splice(0, taille);
        const soc = nouvelleSociete(regles, etat, { recette: `negoce-${fam}`, ville: v.id, temperament: tirerTemperament(regles, etat), anneeMonde, creeT: etat.creeLe, negoce: fam });
        for (const d of groupe) rattacher(etat, soc, etat.agents[d.id]);
      }
    }
  }
}

// ---------------------------------------------------------------- 1. Résultats

function majResultats(ctx) {
  const { etat, regles } = ctx;
  const P = regles.parametres.pnj;
  for (const [def, a] of comptoirs(etat, regles)) {
    if (a.statut !== 'actif') { a.heuresPlein = 0; continue; }
    const h = (a.compte && a.compte.hier) || {};
    const ventes = h.ventes || 0;
    const charges = (h.loyer || 0) + (h.frais || 0) + (h.entretien || 0) + (h.electricite || 0) + def.amortissementJour * sites.echelle(a);
    const cout = a.coutRendu * (h.qVendue || 0) + charges;
    // Chiffre d'affaires et coûts sont lissés SÉPARÉMENT : un client qui achète en gros tous les trois jours
    // (une centrale à béton et son sable) ne fait pas d'un jour sans vente un jour « à −100 % ».
    if (a.coutLisse === undefined) {
      a.caLisse = def.demandeJour * sites.echelle(a) * a.prixVente;
      a.coutLisse = a.caLisse * (1 - P.margeLisseeDepart);
    }
    a.caLisse = a.caLisse * (1 - P.lissageResultats) + ventes * P.lissageResultats;
    a.coutLisse = a.coutLisse * (1 - P.lissageResultats) + cout * P.lissageResultats;
    a.margeLisse = a.caLisse > 0 ? (a.caLisse - a.coutLisse) / a.caLisse : -1;
    a.joursSansVente = ventes > 0 ? 0 : (a.joursSansVente || 0) + 1;
    a.joursPerte = a.margeLisse < P.fermetureMarge || a.joursSansVente >= P.joursInactiviteFermeture ? (a.joursPerte || 0) + 1 : 0;
    // Dépôt « plein » : ses commandes ont été limitées par la place au moins la moitié des heures de la veille.
    a.joursPlein = (a.heuresPlein || 0) >= 12 ? (a.joursPlein || 0) + 1 : 0;
    a.heuresPlein = 0;
    a.recapCumul = (a.recapCumul || 0) * (1 - 1 / P.memoireRecapitalisationsJours);
  }
}

// ---------------------------------------------------------------- 2. Fermeture et vie d'un dépôt fermé

function fermerComptoir(ctx, a, def, motif) {
  const { etat, regles, t } = ctx;
  const soc = etat.societes.liste[a.societe];
  a.statut = 'liquidation';
  a.fermeT = t;
  a.motifFermeture = motif;
  a.joursPerte = 0;
  a.joursPlein = 0;
  if (soc) {
    soc.stats.fermetures += 1;
    S().noter(ctx, soc, `${def.nom} ferme : ${motif}.`, { titre: `${soc.nom} ferme ${def.nom}`, texte: `Motif : ${motif}. Son stock est soldé, puis le dépôt sera proposé d'occasion.`, ville: a.ville });
  }
}

function fermetures(ctx) {
  const { etat, regles } = ctx;
  const P = regles.parametres.pnj;
  for (const [def, a] of comptoirs(etat, regles)) {
    if (a.statut !== 'actif') continue;
    const tp = distribution.reputationDe(regles, a);
    const cible = Math.max(1, Math.round(def.tresorerieCible * sites.echelle(a)));
    if ((a.joursPerte || 0) >= tp.patienceJours) fermerComptoir(ctx, a, def, (a.joursSansVente || 0) >= P.joursInactiviteFermeture ? `plus aucune vente depuis ${a.joursSansVente} jours` : `il perd de l'argent depuis ${a.joursPerte} jours`);
    else if ((a.recapCumul || 0) > P.recapitalisationsMax * cible && (a.margeLisse || 0) < 0) fermerComptoir(ctx, a, def, 'ses actionnaires ne veulent plus le renflouer');
  }
}

// Fin de liquidation : ce qui reste est perdu (péremption, invendus), la caisse revient aux actionnaires (les habitants), le dépôt est mis en vente.
function abandonner(ctx, a, def) {
  const { etat, regles, t } = ctx;
  ordres.annulerTousLesOrdres(etat, a);
  for (const st of Object.values(a.stocks)) for (const [p, q] of Object.entries(st)) if (q > 0) { matiere.perdre(etat, p, q); st[p] = 0; }
  const caisse = Math.max(0, a.argent - a.argentEngage);
  if (caisse > 0) argent.transferer(etat, a, etat.agents[`pop:${a.ville}`], caisse, 'liquidations_pnj');
  a.statut = 'abandonne';
  a.abandonT = t;
  a.projet = null;
  const type = regles.siteParId[def.siteType];
  const valeur = type.construction.cout * def.k * sites.echelle(a) * (1 - 0.5 * (a.usure || 0));
  a.prixOccasion = Math.max(100, Math.round(valeur * (1 - regles.parametres.pnj.decoteSite)));
  cessions.proposerSitePnj(ctx, a);
}

/** Démolition d'un dépôt que personne n'a racheté : l'emplacement est libéré, le comptoir disparaît. */
function demolir(ctx, a, def, depotConstruit = true) {
  const { etat, regles } = ctx;
  const soc = etat.societes.liste[a.societe];
  cessions.retirerOffreSitePnj(etat, a.id);
  ordres.annulerTousLesOrdres(etat, a);
  for (const st of Object.values(a.stocks)) for (const [p, q] of Object.entries(st)) if (q > 0) { matiere.perdre(etat, p, q); st[p] = 0; }
  liberer(etat, regles, def);
  const pop = etat.agents[`pop:${a.ville}`];
  if (a.argent > 0) argent.transferer(etat, a, pop, a.argent, 'liquidations_pnj');
  else if (a.argent < 0) argent.transferer(etat, pop, a, -a.argent, 'liquidations_pnj', true);
  delete etat.agents[a.id];
  delete etat.defsDyn[a.id];
  S().oublierDef(regles, a.id);
  if (soc) {
    soc.sites = soc.sites.filter((x) => x !== a.id);
    if (depotConstruit) S().noter(ctx, soc, `${def.nom} est démoli faute d'acheteur.`);
    faillitesEventuelle(ctx, soc);
  }
}

function faillitesEventuelle(ctx, soc) {
  if (soc.sites.length || soc.statut !== 'active') return;
  soc.statut = 'faillite';
  soc.faillT = ctx.t;
  S().noter(ctx, soc, `${soc.nom} dépose le bilan : plus aucun comptoir.`, { titre: `Faillite de ${soc.nom}`, texte: `${soc.dirigeant} dépose le bilan. Ses comptoirs ont été fermés.`, ville: soc.ville });
}

function liberer(etat, regles, def) {
  for (let i = 0; i < emplacementsDepot(def); i++) S().zoneLiberer(etat, def.ville, tailleDepot(regles, def));
}

function cycleDesFermes(ctx) {
  const { etat, regles, t } = ctx;
  const P = regles.parametres.pnj;
  for (const [def, a] of comptoirs(etat, regles)) {
    if (a.statut === 'chantier' && a.projet && !a.projet.finT && t - a.projet.debutT >= regles.parametres.negoce.chantierAbandonJours * J) {
      // Les matériaux du chantier ne viennent pas : le projet est abandonné (ce qui a été acheté est soldé).
      a.chantierAbandonne = true;
      a.projet = null;
      fermerComptoir(ctx, a, def, `les matériaux du chantier ne sont pas arrivés en ${regles.parametres.negoce.chantierAbandonJours} jours`);
    } else if (a.statut === 'liquidation') {
      const enRoute = etat.fret.offres.some((o) => o.expediteur === a.id && o.statut === 'en_route');
      if (enRoute || (t - a.fermeT < P.liquidationJours * J && distribution.resteAffaires(etat, a))) continue;
      // (un chantier abandonné n'a pas de dépôt à vendre : l'emplacement est rendu)
      if (a.chantierAbandonne) demolir(ctx, a, def, false);
      else abandonner(ctx, a, def);
    } else if (a.statut === 'abandonne' && t - a.abandonT >= P.offreSiteJours * J) demolir(ctx, a, def);
  }
}

// ---------------------------------------------------------------- 3. Agrandissement

function extensions(ctx) {
  const { etat, regles, t } = ctx;
  const P = regles.parametres.pnj;
  for (const [def, a] of comptoirs(etat, regles)) {
    if (a.statut !== 'actif' || a.projet || (a.joursPlein || 0) < P.extensionJours) continue;
    if ((a.joursPerte || 0) > 0 || !(a.margeLisse >= P.extensionMargeMin)) continue;
    const soc = etat.societes.liste[a.societe];
    const besoin = sites.besoinsConstruction(regles, def, P.extensionPart, def.k * sites.echelle(a));
    const budget = coutProjet(etat, regles, a.ville, besoin);
    const pop = etat.agents[`pop:${a.ville}`];
    if (budget > Math.floor(ordres.argentDisponible(pop) * P.partEpargneMax)) continue;
    argent.transferer(etat, pop, a, budget, 'capital_societes');
    a.projet = { genre: 'extension', materiaux: besoin.materiaux, cout: besoin.cout, heures: besoin.heures, budget, part: P.extensionPart, debutT: t, finT: null };
    a.joursPlein = 0;
    if (soc) {
      soc.stats.extensions += 1;
      S().noter(ctx, soc, `${def.nom} s'agrandit de ${Math.round(P.extensionPart * 100)} % : le dépôt est plein depuis des jours et le comptoir gagne de l'argent.`);
    }
  }
}

function coutProjet(etat, regles, ville, besoin) {
  let c = besoin.cout;
  for (const [p, q] of Object.entries(besoin.materiaux)) c += q * sites.prixReference(etat, regles, ville, p) * regles.parametres.pnj.majorationEstimationMateriaux;
  return Math.round(c);
}

// ---------------------------------------------------------------- 4. Opportunités

// Meilleure offre de vente d'un marché, hors comptoirs de négoce (on n'achète pas à ses confrères).
function meilleureOffre(marche) {
  for (const o of marche.ventes) if (!o.agent.startsWith('dist:')) return o.prix;
  return null;
}

/** Villes où un comptoir de cette ville pourrait acheter ce produit : producteurs actifs les plus proches, plus le port le plus proche. */
function sourcesPour(ctx, ville, produit) {
  const { etat, regles } = ctx;
  const D = regles.parametres.distribution;
  const p = regles.ressourceParId[produit];
  const proches = (liste) => [...new Set(liste)].filter((s) => s !== ville).sort((a, b) => regles.distances[ville][a] - regles.distances[ville][b]);
  const producteurs = regles.etablissements.filter((d) => d.produit === produit && etat.agents[d.id] && etat.agents[d.id].statut === 'actif').map((d) => d.ville);
  const choix = proches(producteurs).slice(0, D.sourcesMax);
  const port = proches(villesCommerce(regles, p.exterieur && p.exterieur.import)).find((s) => !choix.includes(s));
  if (port) choix.push(port);
  // (transport au coût d'un convoi, carburant au prix du jour dans la ville de départ)
  return choix.map((s) => ({ ville: s, km: regles.distances[ville][s], fretUnitaire: fretConvoiUnitaire(regles, produit, s, ville, null, etat) }));
}

/*
 * L'opportunité d'un comptoir de `produit` à `ville`, aux prix du jour : ce que paient les acheteurs de
 * la ville (dernier échange ou meilleure offre d'achat, la plus haute des deux) contre le coût rendu
 * le plus bas (meilleure offre de vente d'une ville source + transport) + les charges d'un dépôt
 * dimensionné pour negoce.partDemandeVisee de la demande de la ville. null si rien à acheter.
 */
function evaluer(ctx, ville, produit) {
  const { etat, regles } = ctx;
  const N = regles.parametres.negoce;
  const m = etat.marches[ordres.cleMarche(ville, produit)];
  const offreAchat = m.achats.length ? m.achats[0].prix : 0;
  const prix = Math.max(m.dernierPrix || 0, offreAchat);
  if (!(prix > 0)) return null;
  const sources = sourcesPour(ctx, ville, produit);
  let meilleure = null;
  for (const src of sources) {
    const pv = meilleureOffre(etat.marches[ordres.cleMarche(src.ville, produit)]);
    if (pv === null) continue;
    const total = pv + src.fretUnitaire * (ctx.effets ? ctx.effets.transport(src.ville) : 1);
    if (!meilleure || total < meilleure.rendu) meilleure = { ville: src.ville, achat: pv, rendu: total };
  }
  if (!meilleure) return null;
  const demandeVisee = (regles.demandeJour[ville][produit] || 0) * N.partDemandeVisee;
  if (!(demandeVisee > 0)) return null;
  const charges = chargesComptoir(regles, ville, produit, demandeVisee, regles.prixDepart).parUnite;
  const cout = meilleure.rendu + charges;
  return { prix, cout, charges, marge: (prix - cout) / prix, source: meilleure.ville, achat: meilleure.achat, rendu: meilleure.rendu, sources, demandeVisee };
}

/** Un comptoir existe-t-il déjà (en activité, en chantier ou en liquidation) pour ce produit dans cette ville ? */
function comptoirPresent(etat, regles, ville, produit) {
  return (regles.distributeursParVille[ville] || []).some((d) => d.produit === produit && etat.agents[d.id] && etat.agents[d.id].statut !== 'abandonne');
}

/*
 * Le dernier site qui produisait `produit` à `ville` ferme : l'occasion est connue de tous (societes.js).
 * Le compteur de l'opportunité passe au seuil ; elle sera saisie à la prochaine revue si la marge y est.
 */
function signalerFermeture(ctx, ville, produit) {
  const { etat, regles } = ctx;
  const p = regles.ressourceParId[produit];
  if (p.conditionnement === 'reseau' || !((regles.demandeJour[ville][produit] || 0) > 0)) return;
  if (regles.etablissements.some((d) => d.ville === ville && d.produit === produit && etat.agents[d.id] && etat.agents[d.id].statut === 'actif')) return;
  const k = cle(ville, produit);
  const o = etat.negoce.opportunites[k] || { j: 0, marge: 0 };
  o.j = Math.max(o.j, regles.parametres.negoce.joursOpportunite);
  o.fermeture = true;
  etat.negoce.opportunites[k] = o;
}

function opportunites(ctx) {
  const { etat, regles } = ctx;
  const N = regles.parametres.negoce;
  const O = etat.negoce.opportunites;
  const vues = new Set();
  for (const v of regles.villes) {
    for (const p of regles.ressources) {
      if (p.conditionnement === 'reseau' || !((regles.demandeJour[v.id][p.id] || 0) > 0)) continue;
      if (comptoirPresent(etat, regles, v.id, p.id)) continue;
      const k = cle(v.id, p.id);
      const ev = evaluer(ctx, v.id, p.id);
      const o = O[k] || { j: 0 };
      if (ev && ev.marge >= N.margeOuverture) {
        Object.assign(o, { j: o.j + 1, marge: ev.marge, prix: ev.prix, cout: ev.cout, source: ev.source });
        O[k] = o;
        vues.add(k);
      } else if (O[k]) {
        o.j = Math.max(0, o.j - 1);
        if (ev) Object.assign(o, { marge: ev.marge, prix: ev.prix, cout: ev.cout, source: ev.source });
        if (!o.j) delete O[k]; else vues.add(k);
      }
    }
  }
  for (const k of Object.keys(O)) if (!vues.has(k)) delete O[k];
  // Ouvertures, des opportunités les plus anciennes puis les plus rentables.
  let ouvertures = 0;
  const liste = Object.entries(O).sort(([ka, a], [kb, b]) => b.j - a.j || b.marge - a.marge || ka.localeCompare(kb));
  for (const [k, o] of liste) {
    if (ouvertures >= N.ouverturesMaxParJour) break;
    if (!(o.marge >= N.margeOuverture)) continue;
    const [ville, produit] = k.split('|');
    const soc = choisirSociete(ctx, ville, produit);
    const tp = soc ? S().temperamentDe(regles, soc) : null;
    if (o.j < Math.ceil(N.joursOpportunite * (tp ? tp.delaiProjet : 1))) continue;
    if (ouvrirComptoir(ctx, soc, ville, produit)) { ouvertures += 1; delete O[k]; }
  }
}

/** L'entreprise de négoce de la ville qui saisit l'occasion : même famille de produits d'abord ; null = une nouvelle entreprise sera fondée. */
function choisirSociete(ctx, ville, produit) {
  const { etat, regles } = ctx;
  const N = regles.parametres.negoce;
  const fam = regles.familleNegoce[produit];
  const actifs = (soc) => soc.sites.filter((id) => etat.agents[id] && etat.agents[id].statut !== 'abandonne').length;
  const candidates = Object.values(etat.societes.liste).filter((s) => s.negoce && s.statut === 'active' && s.ville === ville && actifs(s) < N.comptoirsMaxParSociete)
    .sort((a, b) => (a.negoce === fam ? 0 : 1) - (b.negoce === fam ? 0 : 1) || a.id.localeCompare(b.id));
  return candidates.length && candidates[0].negoce === fam ? candidates[0] : null;
}

/** Fonde une nouvelle entreprise de négoce dans cette ville (investisseurs locaux). */
function fonderSociete(ctx, ville, produit) {
  const { etat, regles, t } = ctx;
  const { nouvelleSociete, tirerTemperament, anneeDuMonde } = S();
  const fam = regles.familleNegoce[produit];
  const soc = nouvelleSociete(regles, etat, { recette: `negoce-${fam}`, ville, temperament: tirerTemperament(regles, etat), anneeMonde: anneeDuMonde(regles, t), creeT: t, negoce: fam });
  // (une entreprise fondée aujourd'hui : son histoire commence cette année)
  soc.annee = anneeDuMonde(regles, t);
  soc.histoire = `Fondée en ${soc.annee} à ${regles.villeParId[ville].nom} par ${soc.dirigeant}, pour approvisionner la ville en ${regles.ressourceParId[produit].nom.toLowerCase()}.`;
  return soc;
}

/*
 * Ouvre un comptoir : définition (dépôt dimensionné pour partDemandeVisee de la demande de la ville),
 * chantier du dépôt sur une zone de la ville, capital apporté par les habitants (le chantier et la
 * trésorerie visée). Retourne true si c'est fait.
 */
function ouvrirComptoir(ctx, socExistante, ville, produit) {
  const { etat, regles, t } = ctx;
  const P = regles.parametres.pnj;
  const ev = evaluer(ctx, ville, produit);
  if (!ev) return false;
  // 1. Un dépôt fermé de la ville, racheté et réaménagé : aucun chantier.
  const ferme = depotFerme(ctx, ville, produit, ev);
  if (ferme) return reconvertir(ctx, socExistante, ferme, ville, produit, ev);
  // 2. Sinon, un dépôt neuf, si ses matériaux sont en vente dans la ville.
  const def = definirComptoir(regles, { id: `dist:${ville}:${produit}:${etat.negoce.seq + 1}`, ville, produit, demandeJour: ev.demandeVisee, sources: ev.sources });
  const taille = tailleDepot(regles, def);
  const n = emplacementsDepot(def);
  const z = etat.zones[ville][taille];
  if (z.pris + n > z.total && !S().zoneDisponible(etat, regles, ville, taille)) return false;
  const besoin = sites.besoinsConstruction(regles, def, 1, def.k);
  if (Object.keys(besoin.materiaux).some((m) => !etat.marches[ordres.cleMarche(ville, m)].ventes.length)) return false;
  const budget = coutProjet(etat, regles, ville, besoin) + def.tresorerieCible;
  const pop = etat.agents[`pop:${ville}`];
  if (budget > Math.floor(ordres.argentDisponible(pop) * P.partEpargneMax)) return false;
  etat.negoce.seq += 1;
  const soc = socExistante || fonderSociete(ctx, ville, produit);
  const a = distribution.creerDistributeur(regles, def);
  a.stocks[ville][produit] = 0; // un dépôt neuf : aucun stock créé de rien
  a.coutRendu = ev.rendu;
  a.prixVente = ev.prix;
  a.statut = 'chantier';
  a.projet = { genre: 'nouveau', materiaux: besoin.materiaux, cout: besoin.cout, heures: besoin.heures, budget, part: 1, debutT: t, finT: null };
  etat.agents[def.id] = a;
  etat.defsDyn[def.id] = def;
  S().enregistrerDef(regles, def);
  for (let i = 0; i < n; i++) S().zonePrendre(etat, regles, ville, taille);
  argent.transferer(etat, pop, a, budget, 'capital_societes');
  S().rattacher(etat, soc, a);
  soc.stats.sitesOuverts += 1;
  const nomV = regles.villeParId[ville].nom;
  const nomP = regles.ressourceParId[produit].nom.toLowerCase();
  S().noter(ctx, soc, `${soc.nom} ouvre un comptoir ${deProduit(nomP)} à ${nomV} : les acheteurs y paient ${euros(ev.prix)}, la marchandise revient à ${euros(ev.cout)} rendue de ${regles.villeParId[ev.source].nom}, dépôt compris.`, {
    titre: socExistante ? `${soc.nom} ouvre un comptoir à ${nomV}` : `Nouvelle entreprise de négoce à ${nomV} : ${soc.nom}`,
    texte: `Les prix ${deProduit(nomP)} à ${nomV} attirent le négoce : ${def.nom} est en chantier et fera venir la marchandise de ${regles.villeParId[ev.source].nom}.`, ville,
  });
  return true;
}

/** Le dépôt fermé de la ville le mieux adapté : le plus petit assez grand, sinon le plus grand. null s'il n'y en a pas. */
function depotFerme(ctx, ville, produit, ev) {
  const { etat, regles } = ctx;
  const voulu = depotComptoir(regles, produit, ev.demandeVisee).volumeM3;
  const fermes = (regles.distributeursParVille[ville] || []).map((d) => [d, etat.agents[d.id]]).filter(([, a]) => a && a.statut === 'abandonne')
    .map(([d, a]) => ({ def: d, agent: a, volume: d.capaciteM3 * sites.echelle(a) })).sort((x, y) => x.volume - y.volume || x.def.id.localeCompare(y.def.id));
  if (!fermes.length) return null;
  return fermes.find((f) => f.volume >= voulu) || fermes[fermes.length - 1];
}

/*
 * Reprise et réaménagement d'un dépôt fermé : l'ancien comptoir disparaît (sa liquidation est finie :
 * plus de stock, sa caisse est rendue), le nouveau s'installe dans le même dépôt (même type, même taille,
 * même usure) sur les mêmes emplacements. Le prix du dépôt passe des nouveaux investisseurs aux anciens
 * propriétaires : ce sont tous des habitants de la ville. Le capital d'exploitation est apporté par eux.
 */
function reconvertir(ctx, socExistante, ferme, ville, produit, ev) {
  const { etat, regles, t } = ctx;
  const P = regles.parametres.pnj;
  const pop = etat.agents[`pop:${ville}`];
  const def = definirComptoir(regles, { id: `dist:${ville}:${produit}:${etat.negoce.seq + 1}`, ville, produit, demandeJour: ev.demandeVisee, sources: ev.sources, depot: { site: regles.siteParId[ferme.def.siteType], k: ferme.def.k } });
  const capital = def.tresorerieCible;
  if (capital > Math.floor(ordres.argentDisponible(pop) * P.partEpargneMax)) return false;
  etat.negoce.seq += 1;
  const ancien = ferme.agent;
  const ancienne = etat.societes.liste[ancien.societe];
  cessions.retirerOffreSitePnj(etat, ancien.id);
  ordres.annulerTousLesOrdres(etat, ancien);
  for (const st of Object.values(ancien.stocks)) for (const [p, q] of Object.entries(st)) if (q > 0) { matiere.perdre(etat, p, q); st[p] = 0; }
  if (ancien.argent > 0) argent.transferer(etat, ancien, pop, ancien.argent, 'liquidations_pnj');
  else if (ancien.argent < 0) argent.transferer(etat, pop, ancien, -ancien.argent, 'liquidations_pnj', true);
  delete etat.agents[ancien.id];
  delete etat.defsDyn[ancien.id];
  S().oublierDef(regles, ancien.id);
  if (ancienne) { ancienne.sites = ancienne.sites.filter((x) => x !== ancien.id); faillitesEventuelle(ctx, ancienne); }
  const soc = socExistante || fonderSociete(ctx, ville, produit);
  const a = distribution.creerDistributeur(regles, def);
  a.stocks[ville][produit] = 0;
  Object.assign(a, { usure: ancien.usure || 0, echelle: ancien.echelle || 1, coutRendu: ev.rendu, prixVente: ev.prix, depuisT: t });
  etat.agents[def.id] = a;
  etat.defsDyn[def.id] = def;
  S().enregistrerDef(regles, def);
  argent.transferer(etat, pop, a, capital, 'capital_societes');
  S().rattacher(etat, soc, a);
  soc.stats.reprises += 1;
  const nomV = regles.villeParId[ville].nom;
  const nomP = regles.ressourceParId[produit].nom.toLowerCase();
  S().noter(ctx, soc, `${soc.nom} rachète ${ferme.def.nom} (${euros(ancien.prixOccasion || 0)}) et y installe un comptoir ${deProduit(nomP)} : les acheteurs de ${nomV} paient ${euros(ev.prix)}, la marchandise revient à ${euros(ev.cout)} rendue de ${regles.villeParId[ev.source].nom}.`, {
    titre: `${soc.nom} reprend un dépôt à ${nomV}`, texte: `${ferme.def.nom}, fermé${ancienne ? ` par ${ancienne.nom}` : ''}, devient ${def.nom}.`, ville,
  });
  return true;
}

// ---------------------------------------------------------------- Revue

/** Revue quotidienne des entreprises de négoce (appelée par societes.revueQuotidienne). */
function revue(ctx) {
  if (!ctx.etat.negoce) ctx.etat.negoce = { seq: 0, opportunites: {} };
  majResultats(ctx);
  fermetures(ctx);
  cycleDesFermes(ctx);
  extensions(ctx);
  opportunites(ctx);
}

/** Vente d'un dépôt fermé à un joueur (cessions.js) : zones libérées. */
function depotVendu(etat, regles, def) {
  liberer(etat, regles, def);
}

module.exports = { creerSocietesNegoce, revue, signalerFermeture, evaluer, sourcesPour, depotVendu, emplacementsDepot, tailleDepot, fermerComptoir };
