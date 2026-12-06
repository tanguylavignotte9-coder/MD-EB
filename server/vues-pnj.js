'use strict';
/*
 * Vues publiques des entreprises (annuaire, profils) et du réseau électrique (carte) — P5.
 *
 * Tout ce qui sort d'ici est PUBLIC : un joueur voit ce que ferait un observateur du monde (histoire,
 * sites, prix, réputation, décisions marquantes). Chaque prix et chaque décision d'une entreprise s'explique
 * par une infobulle (format de explication.js).
 *
 * Immersion (patch « immersion et négoce ») : à l'écran, une société du monde (code : « PNJ », sociétés à
 * « tempérament ») est simplement « une entreprise », avec une « réputation ». L'annuaire réunit les
 * entreprises du monde et celles des joueurs (« dirigée par <pseudo> »).
 */
const { explique, ligne, euros } = require('./explication');
const usureMod = require('./moteur/usure');
const reseauMod = require('./moteur/reseau');
const { J } = require('./constantes');
const { arrondi, pct } = require('./utilitaires');

// Les métiers d'une entreprise, tels qu'affichés.
const METIERS = { production: 'Production', transport: 'Transport', negoce: 'Négoce' };
const metierDe = (soc) => (soc.transport ? 'transport' : soc.negoce ? 'negoce' : 'production');
// L'état d'un site ou d'un comptoir, tel qu'affiché.
const STATUTS_SITE = { actif: 'en activité', chantier: 'en chantier', liquidation: 'en liquidation', abandonne: 'fermé, à vendre' };


class VuesPnj {
  constructor(app) {
    this.app = app;
  }

  get regles() { return this.app.regles; }
  get etat() { return this.app.simulation.etat; }

  /**
   * L'annuaire : toutes les entreprises, du monde et des joueurs (cartes courtes, même présentation).
   * Le chiffre d'affaires sur 30 jours est celui du classement (mêmes règles pour tous).
   */
  liste(t) {
    const R = this.regles;
    const etat = this.etat;
    const societes = Object.values(etat.societes.liste).map((s) => {
      const tp = R.temperamentParId[s.temperament];
      const vivants = s.sites.map((id) => etat.agents[id]).filter((a) => a && (a.statut === 'actif' || a.statut === 'chantier'));
      const metier = metierDe(s);
      return {
        id: s.id, nom: s.nom, dirigeant: s.dirigeant, ville: s.ville, nomVille: R.villeParId[s.ville].nom,
        reputation: s.temperament, nomReputation: tp ? tp.nom : '—', joueur: false,
        metier, nomMetier: METIERS[metier], statut: s.statut, sites: vivants.length, anciennete: Math.max(0, Math.floor((t - s.creeT) / J)),
        ca30: (s.ca30 || []).reduce((x, y) => x + y, 0) / 100, lien: `#/annuaire/${s.id}`,
      };
    });
    const entreprises = etat.idsEntreprises.map((id) => etat.agents[id]).filter(Boolean).map((e) => {
      const j = e.concurrent ? null : etat.agents[`j:${e.compteId}`];
      const metier = e.sites.length ? 'production' : e.vehicules.length ? 'transport' : 'production';
      return {
        id: e.id, nom: e.nom, dirigeant: e.concurrent ? `Investisseurs de ${R.villeParId[e.siege].nom}` : (j ? j.pseudo : '?'),
        ville: e.siege, nomVille: R.villeParId[e.siege].nom, reputation: null, nomReputation: e.concurrent ? '—' : 'entreprise de joueur',
        joueur: !e.concurrent, metier, nomMetier: METIERS[metier], statut: e.statut === 'active' ? 'active' : 'faillite',
        sites: e.sites.length, anciennete: Math.max(0, Math.floor((t - e.creeLe) / J)),
        ca30: (e.historique || []).reduce((x, h) => x + h.ca, 0), lien: `#/classement/profil/${e.id}`,
      };
    });
    return [...societes, ...entreprises].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  }

  /** Les explications d'un prix de vente d'établissement : coût de revient, marge visée, stock, réputation, baisse ciblée. */
  explicationPrix(a, def) {
    if (def && def.genre === 'distributeur') return this.explicationPrixComptoir(a, def);
    const R = this.regles;
    const P = R.parametres.producteurs;
    const tp = R.temperamentParId[a.temp] || null;
    const u = `€/${R.ressourceParId[a.produit].symbole}`;
    const ville = R.villeParId[a.ville].nom;
    return explique(euros(a.prixVente), u, [
      ligne('Coût de revient (intrants, électricité, salaires, entretien et usure provisionnés, loyer des emplacements, amortissement du site)', euros(a.coutUnitaire), u),
      ligne(`Marge visée : ${pct(P.margeCible)} % de base${tp ? `, × ${tp.marge} (${tp.motif})` : ''}`, pct(P.margeCible * (tp ? tp.marge : 1)), '%', '×'),
      ligne(`Stock : ${a.ratioStock !== undefined ? pct(a.ratioStock) : '—'} % de la cible — plus il est bas, plus le prix monte`, arrondi(a.facteurStock || 1, 3), '', '×'),
      a.facteurTemperament && a.facteurTemperament !== 1 ? ligne(a.baisseEnCours
        ? `Prix bas : ${tp ? tp.motif : 'baisse ciblée'} face à un nouveau concurrent à ${ville} (−${pct(a.baisseEnCours)} %)`
        : `Prix ajusté : ${tp ? tp.motif : 'réaction de l\'entreprise'} (rumeur, entente avec un partenaire)`, arrondi(a.facteurTemperament, 3), '', '×') : null,
      ligne(`Prix plafonné à ${pct(P.plafondPrix)} % du coût ; sur un produit essentiel, la marge ne dépasse jamais ${pct(P.margeMaxEssentiels)} %.`),
      ligne('Prix de vente demandé', euros(a.prixVente), u, '='),
    ], 'les-entreprises-et-leur-reputation', `Prix — ${a.nom}`);
  }

  /** Les explications du prix d'un comptoir de négoce : marchandise rendue, charges du dépôt, marge, stock. */
  explicationPrixComptoir(a, def) {
    const R = this.regles;
    const D = R.parametres.distribution;
    const P = R.parametres.producteurs;
    const tp = R.temperamentParId[a.temp] || null;
    const u = `€/${R.ressourceParId[a.produit].symbole}`;
    if (a.statut === 'liquidation') {
      return explique(euros(a.prixVente), u, [
        ligne(`Le comptoir ferme (${a.motifFermeture || 'décision de l\'entreprise'}) : son stock est soldé, même sous son coût.`),
        ligne('Prix de solde demandé', euros(a.prixVente), u, '='),
      ], 'les-entreprises-de-negoce', `Prix — ${a.nom}`);
    }
    return explique(euros(a.prixVente), u, [
      ligne('Marchandise rendue au dépôt (achat dans la ville d\'origine + transport, moyenne des lots reçus)', euros(a.coutRendu), u),
      ligne(`Charges du dépôt par unité vendue (loyer, frais fixes, électricité, entretien provisionné, amortissement) — ${R.siteParId[def.siteType].nom.toLowerCase()} de ${arrondi(def.capaciteM3 * (a.echelle || 1), 0)} m³`, euros(def.chargesParUnite), u, '+'),
      ligne('Coût complet : le comptoir ne vend jamais en dessous (sauf s\'il ferme)', euros(a.coutRendu + def.chargesParUnite), u, '='),
      ligne(`Marge visée : ${pct(D.marge)} % de base${tp ? `, × ${tp.marge} (${tp.motif})` : ''}`, pct(a.margeVisee !== undefined ? a.margeVisee : D.marge), '%', '×'),
      ligne(`Stock et marchandise en route : ${a.ratioStock !== undefined ? pct(a.ratioStock) : '—'} % de ce que vise le comptoir — plus c'est bas, plus le prix monte`, arrondi(a.facteurStock || 1, 3), '', '×'),
      a.limitePlace ? ligne('Dépôt plein : le comptoir commande moins (il ne casse pas ses prix pour faire de la place).') : null,
      ligne(`Prix plafonné à ${pct(P.plafondPrix)} % du coût complet.`),
      ligne('Prix de vente demandé', euros(a.prixVente), u, '='),
    ].filter(Boolean), 'les-entreprises-de-negoce', `Prix — ${a.nom}`);
  }

  site(a, def) {
    const R = this.regles;
    const type = def ? R.siteParId[def.siteType] : null;
    const v = {
      id: a.id, nom: a.nom, ville: a.ville, nomVille: R.villeParId[a.ville].nom, statut: a.statut || 'actif', nomStatut: STATUTS_SITE[a.statut || 'actif'],
      comptoir: Boolean(def && def.genre === 'distributeur'),
      produit: a.produit || null, nomProduit: a.produit ? R.ressourceParId[a.produit].nom : null, echelle: a.echelle || 1,
    };
    if (a.statut === 'chantier' && a.projet) {
      v.chantier = { genre: a.projet.genre, livre: Boolean(a.projet.finT), fin: a.projet.finT || null, materiaux: Object.entries(a.projet.materiaux).map(([p, q]) => ({ produit: p, nom: R.ressourceParId[p].nom, quantite: q })) };
    }
    if (a.statut === 'actif' && type && a.usure !== undefined) {
      const U = R.parametres.usure;
      const rend = usureMod.rendement(R, a.usure);
      v.usure = {
        pct: pct(a.usure), rendement: pct(rend), entretiens: a.entretiens || 0, attente: a.attenteEntretien || null,
        niveau: a.usure >= U.alerte ? 'alerte' : a.usure > U.seuilGene ? 'gene' : 'bon',
        explication: explique(pct(a.usure), '%', [
          ligne("Ce site s'use et s'entretient comme celui d'un joueur : même règle, mêmes matériaux achetés sur le marché de sa ville."),
          ligne(`Rendement actuel : ${pct(rend)} % de sa capacité (gêne dès ${pct(U.seuilGene)} % d'usure).`),
          ligne(`Entretien déclenché à ${pct(U.seuilEntretienAuto)} % d'usure.`),
          a.attenteEntretien ? ligne(`Entretien en attente : ${a.attenteEntretien}.`) : null,
        ].filter(Boolean), 'l-usure-et-l-entretien', `Usure — ${a.nom}`),
      };
    }
    if (a.produit && (a.statut === 'actif' || (v.comptoir && a.statut === 'liquidation')) && a.prixVente) v.prix = this.explicationPrix(a, def);
    if (v.comptoir && def) {
      v.depot = { type: R.siteParId[def.siteType].nom, volumeM3: arrondi(def.capaciteM3 * (a.echelle || 1), 0), remplissage: pct(a.remplissage || 0) };
      v.sources = (def.sources || []).map((x) => R.villeParId[typeof x === 'string' ? x : x.ville].nom);
      if (a.statut === 'liquidation' || a.statut === 'abandonne') v.motif = a.motifFermeture || null;
    }
    return v;
  }

  /** Profil public d'une société PNJ, ou null. */
  profil(id, t) {
    const R = this.regles;
    const soc = this.etat.societes.liste[id];
    if (!soc) return null;
    const tp = R.temperamentParId[soc.temperament];
    const metier = metierDe(soc);
    const agents = soc.sites.map((sid) => this.etat.agents[sid]).filter(Boolean);
    const sites = agents.map((a) => this.site(a, R.pnjParId[a.id]));
    const transport = soc.transport ? this.flotte(agents[0]) : null;
    const resultat = agents.reduce((s, a) => s + (a.argent || 0), 0);
    return {
      id: soc.id, nom: soc.nom, dirigeant: soc.dirigeant, annee: soc.annee, histoire: soc.histoire,
      ville: soc.ville, nomVille: R.villeParId[soc.ville].nom, statut: soc.statut, metier, nomMetier: METIERS[metier],
      famille: soc.negoce || null, ca30: euros((soc.ca30 || []).reduce((x, y) => x + y, 0)),
      anciennete: Math.max(0, Math.floor((t - soc.creeT) / J)),
      reputation: tp ? {
        id: tp.id, nom: tp.nom, description: tp.description,
        explication: explique(tp.nom, '', [
          ligne(tp.description),
          ligne('Marge visée (× la marge de base)', tp.marge, '', '×'),
          ligne('Stock visé (× la normale)', tp.stock, '', '×'),
          ligne('Patience avant de fermer un site ou un comptoir qui perd de l\'argent', tp.patienceJours, 'jours'),
          ligne('Délai avant d\'investir face à une pénurie ou d\'ouvrir un comptoir (× la normale)', tp.delaiProjet, '', '×'),
          ligne(`Réaction à un nouveau concurrent voisin : ${({ stock: 'se constitue des réserves', prix: 'baisse ses prix chez lui', ailleurs: 'cherche un autre marché', alliance: 'noue une entente d\'achats réservés' })[tp.reaction.type] || tp.reaction.type}.`),
        ], 'les-entreprises-et-leur-reputation', `Réputation — ${tp.nom}`),
      } : null,
      sites, transport,
      stats: soc.stats,
      tresorerie: explique(euros(resultat), '€', [ligne(`Trésorerie cumulée de ses ${metier === 'negoce' ? 'comptoirs' : 'sites'} (comptes publiés : visibles de tous)`, euros(resultat), '€')], metier === 'negoce' ? 'les-entreprises-de-negoce' : 'les-entreprises-et-leur-reputation', `Trésorerie — ${soc.nom}`),
      allies: soc.allies.map((x) => this.etat.societes.liste[x]).filter(Boolean).map((x) => ({ id: x.id, nom: x.nom })),
      journal: soc.journal.slice(0, 30).map((e) => ({ t: e.t, jour: this.app.indicateurs.heure(e.t).texte, texte: e.texte })),
    };
  }

  /** Flotte d'une société de transport : groupes de véhicules identiques (usure moyenne, km). */
  flotte(a) {
    const R = this.regles;
    if (!a || !a.flotte) return null;
    const groupes = [];
    for (const [typeId, liste] of Object.entries(a.flotte)) {
      const type = R.vehiculeParId[typeId];
      const n = liste.reduce((s, g) => s + g.n, 0);
      if (!n) continue;
      const usure = liste.reduce((s, g) => s + g.usure * g.n, 0) / n;
      groupes.push({ type: typeId, nom: type.nom, n, usure: pct(usure), age: arrondi(liste.reduce((s, g) => s + g.km * g.n, 0) / n, 0) });
    }
    return { vehicules: groupes.reduce((s, g) => s + g.n, 0), groupes, achetes: a.achetes || 0, renouveles: a.renouveles || 0, revisions: a.revisionsFaites || 0 };
  }

  // ------------------------------------------------------------ Réseau électrique

  /** La carte du réseau à haute tension : lignes, charge, pannes, prix par ville et explication de la congestion. */
  reseau(t) {
    const R = this.regles;
    const res = this.etat.reseau;
    const RP = R.parametres.reseau;
    const jour = res.hier || res.jour || {};
    const evs = this.etat.evenements.liste.filter((e) => e.statut === 'actif' && (e.type === 'panne-ligne' || e.type === 'travaux-ligne'));
    const lignes = R.lignes.map((l) => {
      const s = res.lignes[l.id];
      const ev = evs.find((e) => e.ligne === l.id);
      const charge = s.charge || 0;
      const sat = s.saturation || 0;
      const de = R.villeParId[l.de].nom;
      const vers = R.villeParId[l.vers].nom;
      return {
        id: l.id, de: l.de, vers: l.vers, nom: `${de} – ${vers}`, km: l.km, capaciteMW: s.cap, chargePct: pct(Math.min(1, charge)),
        saturation: pct(sat), usure: pct(s.usure), renforts: s.renforts, entretiens: s.entretiens,
        etat: ev ? (ev.type === 'panne-ligne' ? 'panne' : 'travaux') : sat > RP.seuilSaturation ? 'saturee' : 'ok',
        explication: explique(`${s.cap} MW`, '', [
          ligne(`Ligne ${de} – ${vers}, ${l.km} km`),
          ligne('Capacité (usure déduite par le gestionnaire)', s.cap, 'MW'),
          ligne(`Pertes en ligne : ${arrondi(RP.pertesParCentKm * l.km / 100 * 100, 2)} % environ (proportionnelles à la distance)`),
          ligne(`Péage versé au gestionnaire (${this.regles.parametres.reseau.peageParMWhCentKm ? euros(RP.peageParMWhCentKm * l.km / 100) : 0} €/MWh)`),
          ligne(`Taux de charge en moyenne lissée : ${pct(Math.min(1, charge))} % ; saturation ${pct(sat)} %`),
          ev ? ligne(ev.type === 'panne-ligne' ? 'EN PANNE : la ligne ne transporte presque rien jusqu\'à sa réparation.' : 'Travaux en cours : capacité réduite.', null, null, null, `evenements/${ev.type}`) : null,
          s.renforts ? ligne(`Renforcée ${s.renforts} fois par le gestionnaire du réseau`) : null,
        ].filter(Boolean), 'le-reseau-electrique-et-la-congestion', `Ligne ${de} – ${vers}`),
      };
    });
    const prix = R.villes.map((v) => ({ ville: v.id, nom: v.nom, gros: euros(res.prixGrosVille[v.id]), rendu: euros(reseauMod.prixDetailVille(R, this.etat, v.id)) }));
    const moy = prix.reduce((s, x) => s + x.gros, 0) / prix.length;
    const sat = lignes.filter((l) => l.etat === 'saturee' || l.etat === 'panne');
    return {
      lignes, prix,
      resume: explique(`${sat.length} ligne(s) sous tension`, '', [
        ligne('Prix de gros moyen des villes', arrondi(moy, 2), '€/MWh'),
        ligne(`Une ligne saturée ne laisse plus passer d'électricité bon marché : la région qu'elle isole doit utiliser ses propres centrales, plus chères. Les prix des deux côtés divergent.`),
        ligne(`Écart actuel entre la ville la plus chère et la moins chère : ×${arrondi(Math.max(...prix.map((x) => x.gros)) / Math.max(0.01, Math.min(...prix.map((x) => x.gros))), 2)}`),
      ], 'le-reseau-electrique-et-la-congestion', 'Congestion du réseau'),
      hier: { produit: arrondi(jour.produit || 0, 0), livre: arrondi(jour.livre || 0, 0), pertes: arrondi(jour.pertes || 0, 0), delestage: arrondi(jour.delestage || 0, 1) },
      gestionnaire: this.etat.agents[reseauMod.GESTIONNAIRE] ? { nom: this.etat.agents[reseauMod.GESTIONNAIRE].nom, tresorerie: euros(this.etat.agents[reseauMod.GESTIONNAIRE].argent) } : null,
    };
  }
}

module.exports = { VuesPnj };
