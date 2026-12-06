'use strict';
/*
 * Joueurs-robots — les MÉTIERS (stratégies de jeu), utilisés par les 20 robots standard du banc
 * (standard.js) et par la grille de robots (grille.js) :
 *
 *   - Producteur : un site, des règles d'achat des intrants et de vente « alignée » jamais sous le
 *     coût de revient (électricité comprise, au prix public du réseau) ; effectif ajusté chaque soir ;
 *   - Transporteur : vit de la bourse de fret (lots des négociants PNJ, missions des habitants),
 *     avec les véhicules qui conviennent aux marchandises (citerne, citerne alimentaire, benne) ;
 *   - SpeculateurMoyenne : achète sous la moyenne des 72 dernières heures, revend au-dessus ;
 *   - SpeculateurEvenements : lit le journal (rumeurs, événements) et la fiche de chaque événement ;
 *     achète le produit qui va manquer, revend pendant la crise ou à la fin ;
 *   - Passif : fonde une entreprise et ne fait plus rien ;
 *   - Maladroit : plein effectif, prix de vente absurde, faillite puis refondation d'une petite affaire.
 *
 * (Ce sont les robots des jalons P3 et P4 ; leur comportement n'a pas changé.)
 */
const { Robot } = require('./base');
const lieux = require('../moteur/lieux');
const transport = require('../moteur/transport');
const fret = require('../moteur/fret');
const evenements = require('../moteur/evenements');
const ordres = require('../moteur/ordres');
const { viabiliteSite, RAVITAILLEMENT } = require('./viabilite');
const { H } = require('../constantes');
const { euros } = require('../utilitaires');

// ------------------------------------------------------------------ Réglages des robots
// Ce ne sont PAS des règles du jeu (elles sont dans regles/) : c'est la façon de jouer de chaque
// métier, comme un joueur choisit ses prix. Les changer change les mesures du banc, pas le jeu.

const CAPITAL_METIER = 90000; // capital de départ (€) d'un transporteur ou d'un spéculateur
// Dividende hebdomadaire (à l'heure HEURE_DIVIDENDE de la semaine) si la trésorerie dépasse
// DIVIDENDE_SEUIL × le capital : la moitié de ce qui dépasse DIVIDENDE_GARDE × le capital.
const HEURE_DIVIDENDE = 20;
const DIVIDENDE_SEUIL = 0.6;
const DIVIDENDE_GARDE = 0.5;
const PRODUCTEUR = {
  majorationCoursIntrants: 1.01, // coût de revient : intrants comptés au cours × 1,01
  prixAchatIntrants: 1.08, // règle d'achat des intrants : jusqu'au cours × 1,08
  stockIntrantsJours: 0.5, // stock visé d'intrants : une demi-journée de production
  margeVente: 1.02, // plancher de la vente « alignée » : coût VARIABLE × 1,02 (intrants, électricité, taxes). Les salaires
  //                   sont dus chaque jour, que l'on vende ou non : un joueur compétent vend dès que le prix couvre ce
  //                   que coûte une unité de plus, et règle son effectif (tour d'équilibrage n° 2 ; avant, le plancher
  //                   comptait les salaires : sous un concurrent moins cher, le robot gardait son stock et licenciait).
  effectifDepart: 0.75, // effectif de départ, en part de l'effectif maximum (sauf option)
  invenduTropHaut: 0.3, // le soir, invendu > 30 % d'une journée : un employé de moins...
  joursVentes: 7, // ... si, en plus, les ventes des 7 derniers jours sont restées sous 70 % de la capacité (1 − 0,3) : on juge
  //                 sur une semaine, car certains produits ne se vendent pas le week-end (béton, acier, planches : profil
  //                 « chantiers ») ; un joueur ne licencie pas chaque samedi soir (tour d'équilibrage n° 2)
  invenduTropBas: 0.05, // invendu < 5 % : un employé de plus...
  productionPourEmbaucher: 0.9, // ... seulement si le site a produit hier au moins 90 % de sa capacité (sinon le
  //                               stock est bas parce que le site est à l'arrêt, pas parce que tout se vend)
  surenchereRavitaillement: 1.08, // intrant acheté dans une autre ville : jusqu'à 1,08 × la meilleure offre
  margeRavitaillementJours: 0.5, // on repart chercher un intrant lointain quand il en reste moins que la durée
  //                               de l'aller-retour plus une demi-journée
  remplissageAchat: 0.95, // le véhicule repart quand il a 95 % du lot (ou après RAVITAILLEMENT.attenteAchatH heures)
};
const TRANSPORTEUR = {
  usureRevision: 0.98, // révision quand l'usure atteint 98 %
  couvertureCout: 1.5, // une mission vaut la peine si sa rémunération dépasse 1,5 × son coût
  attenteMaxH: 6, // après 6 h sans mission, le véhicule va là où il y a des offres
  rayonRechercheKm: 500, // ... à moins de 500 km
  bilanJours: 14, // tous les 14 jours, chaque véhicule loué fait son bilan : ce qu'il a rapporté (missions − coût
  //                 des trajets, à vide compris) couvre-t-il sa location et son chauffeur ? Sinon il est rendu (s'il en reste un autre).
};
const SPECULATEUR_MOYENNE = {
  historiqueH: 72, // moyenne des cours sur les 72 dernières heures
  periodeH: 6, // il revoit ses ordres toutes les 6 h
  observationH: 48, // ... après 48 h d'observation
  partEntrepot: 4, // au plus un quart de l'entrepôt par produit
  achatSousMoyenne: 0.968, // achète à 0,968 × la moyenne
  venteAuDessus: 1.025, // revend au moins à 1,025 × la moyenne et 1,025 × son coût
};
const SPECULATEUR_EVENEMENTS = {
  effetBaisse: 0.8, // un événement qui fait baisser la production d'au moins 20 %...
  effetHausse: 1.2, // ... ou monter la demande, un coût ou un cours d'au moins 20 % vaut un pari
  historiqueH: 168, // cours suivis sur une semaine
  historiqueMinH: 24, // moyenne utilisable après 24 h
  fiabiliteMin: 0.7, // une rumeur est crue si sa fiabilité est d'au moins 70 %
  achatMaxNormal: 1.03, // n'achète pas au-delà de 1,03 × le cours normal
  partBudget: 0.85, // engage au plus 85 % de sa trésorerie libre
  abandonAchatH: 12, // ordre d'achat pas servi en 12 h : il renonce
  gainVise: 0.08, // vend dès 8 % de gain...
  positionMaxJours: 8, // ... ou au bout de 8 jours, ou à la fin de l'événement
  margeGain: 1.06, // prix de vente quand le gain est atteint : coût × 1,06
  margeMin: 1.01, // sinon au moins coût × 1,01...
  sousCours: 0.99, // ... ou 0,99 × le cours
  relanceVenteH: 36, // si ça ne part pas : toutes les 36 h...
  venteForceeH: 72, // ... (après 72 h, ou à la fin de l'événement)...
  braderCours: 0.98, // ... on se cale à 0,98 × le cours
  // Tour d'équilibrage n° 3 : il se souvient de ses paris. Un pari (type d'événement, produit) qui, en moyenne
  // de ses apprendreApres dernières sorties, a rapporté moins de gainMoyenMin (taxes et loyer de la réserve à
  // peine payés) n'est plus rejoué. Un joueur prévoyant fait pareil : il ne parie plus sur le carburant
  // quand les producteurs PNJ, dont la marge sur un essentiel est plafonnée, le tiennent près de son coût.
  apprendreApres: 2,
  gainMoyenMin: 0.03,
};
const CAPITAL_PASSIF = 50000; // capital (€) de l'entreprise fondée par le robot passif
const MALADROIT = { capitalRefondation: 20000, effectif: 15, prixAchat: 1.5, prixVente: 2.5, stockPlanches: 40 };

// Prix de référence d'un produit dans une ville (dernier cours, sinon meilleure offre).
function cours(etat, ville, produit) {
  const m = etat.marches[`${ville}|${produit}`];
  return m.dernierPrix || (m.ventes[0] && m.ventes[0].prix) || (m.achats[0] && m.achats[0].prix) || null;
}

// ------------------------------------------------------------------ Producteur

class Producteur extends Robot {
  constructor(sim, id, pseudo, ville, type, capital, opts = {}) {
    super(sim, id, pseudo, ville);
    this.metier = 'producteur';
    this.ville = ville;
    this.type = type;
    this.opts = opts;
    this.ent = this.fonder(`${pseudo} SARL`, ville, capital);
    this.site = this.ent ? this.installer(this.ent, ville, type, opts.mode || 'location') : null;
    this.pret = false;
    // Intrants absents de la ville : amenés par la route, depuis la ville la plus proche qui les vend,
    // dans un véhicule loué le temps du trajet (tour d'équilibrage n° 2 ; avant, le robot n'achetait
    // que dans sa ville et restait à l'arrêt, faute d'intrant, jusqu'à la faillite).
    this.distants = {};
    if (this.site) for (const d of viabiliteSite(this.R, type, ville, opts.effectif || PRODUCTEUR.effectifDepart).intrantsDistants) this.distants[d.produit] = { ...d, typeVehicule: d.vehicule, etape: 'attente', vehicule: null, depuis: null, tournees: 0 };
    // Chronologie du site, heure par heure : [{ etat, de, a }] (jours en chantier, en production, à l'arrêt et pourquoi).
    this.chronologie = [];
  }

  // Note l'état du site à l'heure h (chantier, construction, actif, arret_intrants, ... ; « fermé » après la liquidation).
  noterChronologie(h) {
    const s = this.site;
    if (!s) return;
    const enVie = this.ent && this.etat.agents[this.ent.id] && this.ent.statut === 'active' && this.etat.sites[s.id];
    const etat = !enVie ? (this.ent && this.ent.statut !== 'active' ? this.ent.statut : 'ferme') : s.statut === 'actif' ? s.etatProd : s.statut;
    const der = this.chronologie[this.chronologie.length - 1];
    if (der && der.etat === etat) der.a = h;
    else this.chronologie.push({ etat, de: h, a: h });
  }

  get def() { return this.R.siteParId[this.type]; }
  get rec() { return this.R.recetteParId[this.def.recette]; }

  // Coût de revient complet d'une unité (intrants au cours + électricité au prix public du réseau
  // + taxes + salaires à l'effectif actuel).
  coutRevient(site, variableSeul = false) {
    const def = this.def;
    const prixKWh = this.etat.reseau ? this.etat.reseau.prixDetail / 1000 : 0;
    let c = (this.rec.electriciteKWh || 0) * prixKWh + (this.rec.taxeParUnite || 0);
    for (const [e, qe] of Object.entries(this.rec.entrees)) {
      const d = this.distants[e];
      // Intrant lointain : au cours de la ville source, plus le transport à l'unité.
      const p = d ? (cours(this.etat, d.source, e) || 0) + d.coutJour / Math.max(1e-9, qe * this.def.capaciteJour * (Math.max(1, site.employes) / this.def.employesMax)) : (cours(this.etat, site.ville, e) || 0);
      c += qe * p * PRODUCTEUR.majorationCoursIntrants;
    }
    if (variableSeul) return c;
    const emp = Math.max(1, site.employes);
    c += (emp * this.R.parametres.entreprises.salaireJourEmploye) / (def.capaciteJour * (emp / def.employesMax));
    return c;
  }

  poserRegles(site) {
    const def = this.def;
    const parJour = def.capaciteJour * (site.employes / def.employesMax);
    for (const r of [...this.ent.regles]) if (r.lieu === site.id) this.agir('supprimerRegle', { entreprise: this.ent.id, regle: r.id });
    for (const [e, qe] of Object.entries(this.rec.entrees)) {
      if (this.distants[e]) continue; // amené par la route (ravitailler)
      const p = cours(this.etat, site.ville, e);
      if (p) this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: e, lieu: site.id, prix: euros(p * PRODUCTEUR.prixAchatIntrants), stockCible: Math.ceil(qe * parJour * PRODUCTEUR.stockIntrantsJours) });
    }
    // (Une centrale ne vend pas au carnet : le réseau lui achète toute sa production.)
    if (this.R.ressourceParId[this.rec.sortie].conditionnement !== 'reseau') {
      this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: this.rec.sortie, lieu: site.id, prix: euros(this.coutRevient(site, true) * PRODUCTEUR.margeVente), stockMin: 0, mode: 'aligne' });
    }
  }

  gerer(heure) {
    this.noterChronologie(heure);
    const s = this.site;
    if (!s || !this.ent || this.ent.statut !== 'active' || s.statut !== 'actif') return;
    const def = this.def;
    for (const e of Object.keys(this.distants)) this.ravitailler(e);
    if (!this.pret) {
      this.agir('employes', { site: s.id, nombre: Math.max(1, Math.round(def.employesMax * (this.opts.effectif || PRODUCTEUR.effectifDepart))) });
      this.poserRegles(s);
      this.pret = true;
      return;
    }
    if (heure % 24 === 23) {
      // Effectif ajusté à ce qui se vend ; prix d'achat et plancher de vente recalés sur les cours.
      const capJour = def.capaciteJour * (s.employes / def.employesMax);
      const invendu = lieux.stock(s, this.rec.sortie);
      // Ventes du jour ≈ stock de la veille + production du jour − stock du soir (pertes comprises).
      this.ventes = this.ventes || [];
      if (this.stockVeille !== undefined) this.ventes.push(Math.max(0, this.stockVeille + s.production.jour - invendu));
      if (this.ventes.length > PRODUCTEUR.joursVentes) this.ventes.shift();
      this.stockVeille = invendu;
      const ventesMoy = this.ventes.length >= PRODUCTEUR.joursVentes ? this.ventes.reduce((a, b) => a + b, 0) / this.ventes.length : 0;
      const ventesFaibles = this.ventes.length >= PRODUCTEUR.joursVentes && ventesMoy < capJour * (1 - PRODUCTEUR.invenduTropHaut);
      let n = s.employes;
      if (invendu > capJour * PRODUCTEUR.invenduTropHaut && ventesFaibles && n > 1) n -= 1;
      else if (invendu < capJour * PRODUCTEUR.invenduTropBas && n < def.employesMax && s.production.hier >= capJour * PRODUCTEUR.productionPourEmbaucher) n += 1;
      if (n !== s.employes) this.agir('employes', { site: s.id, nombre: n });
      this.poserRegles(s);
    }
    if (heure % (24 * 7) === HEURE_DIVIDENDE && this.ent.argent > this.ent.compta.capital * DIVIDENDE_SEUIL) {
      this.agir('dividende', { entreprise: this.ent.id, montant: euros((this.ent.argent - this.ent.compta.capital * DIVIDENDE_GARDE) / 2) });
    }
  }
}

/*
 * Ravitaillement par la route d'un intrant absent de la ville, comme un joueur prévoyant :
 *   attente : il en reste moins d'un jour (0,3 jour s'il se perd vite) → louer le véhicule choisi par
 *             viabilite.js et partir à vide vers la ville source ;
 *   aller   : arrivé → acheter le lot sur le marché de la ville source, chargé dans le véhicule
 *             (jusqu'à 1,08 × la meilleure offre, dans la limite du plafond anti-accaparement) ;
 *   achat   : le lot est chargé (ou RAVITAILLEMENT.attenteAchatH heures ont passé) → annuler le reste,
 *             rentrer et décharger au site ;
 *   retour  : arrivé et déchargé → rendre le véhicule (la location s'arrête).
 */
Producteur.prototype.ravitailler = function ravitailler(e) {
  const d = this.distants[e];
  const s = this.site;
  const R = this.R;
  const qe = this.rec.entrees[e];
  const parJour = qe * this.def.capaciteJour * (Math.max(1, s.employes) / this.def.employesMax);
  const v = d.vehicule && this.etat.vehicules[d.vehicule];
  const annuler = () => { for (const o of ordres.ordresDuLieu(this.etat, this.ent, v.id)) this.agir('annulerOrdre', { ordre: o.id }); };
  if (d.etape === 'attente') {
    if (lieux.stock(s, e) >= Math.min(d.lot, parJour * (d.heures / 24 + PRODUCTEUR.margeRavitaillementJours))) return;
    const r = this.agir('acquerirVehicule', { entreprise: this.ent.id, type: d.typeVehicule, mode: 'location', ville: s.ville });
    if (!r) return;
    d.vehicule = r.vehicule;
    if (this.agir('partir', { vehicule: r.vehicule, vers: d.source })) { d.etape = 'aller'; d.depuis = this.t; d.tournees += 1; }
    else { this.agir('rendreVehicule', { vehicule: r.vehicule }); d.vehicule = null; }
    return;
  }
  if (!v) { d.etape = 'attente'; d.vehicule = null; return; }
  if (v.statut !== 'parque') return;
  if (d.etape === 'aller' && v.ville === d.source) { d.etape = 'achat'; d.depuis = this.t; }
  if (d.etape === 'achat') {
    const lot = Math.min(d.lot, lieux.quantiteQuiTient(R, v, e) + lieux.stock(v, e));
    const charge = lieux.stock(v, e);
    if (charge >= lot * PRODUCTEUR.remplissageAchat || this.t - d.depuis >= RAVITAILLEMENT.attenteAchatH * H) {
      annuler();
      if (this.agir('partir', { vehicule: v.id, vers: s.ville, destination: s.id })) d.etape = 'retour';
      return;
    }
    // Ordre renouvelé chaque heure, au prix de la meilleure offre du moment (+ 8 %).
    annuler();
    const m = this.etat.marches[`${d.source}|${e}`];
    if (!m.ventes.length) return;
    const quota = ordres.quotaAchat(this.etat, R, this.ent, d.source, e).reste;
    const q = Math.floor(Math.min(Math.ceil(lot - charge - 1e-9), quota, lieux.quantiteQuiTient(R, v, e)));
    if (q >= 1) this.agir('ordre', { entreprise: this.ent.id, lieu: v.id, ville: d.source, produit: e, sens: 'achat', quantite: q, prix: Math.ceil(m.ventes[0].prix * PRODUCTEUR.surenchereRavitaillement) / 100 });
    return;
  }
  if (d.etape === 'retour' && v.ville === s.ville) {
    // Déchargé à l'arrivée ; ce qui n'a pas tenu dans le site attend dans le véhicule.
    if (lieux.estVide(v)) { if (this.agir('rendreVehicule', { vehicule: v.id })) { d.vehicule = null; d.etape = 'attente'; } }
    else if (lieux.stock(v, e) >= 1) this.agir('transferer', { depuis: v.id, vers: s.id, produit: e, quantite: Math.floor(Math.min(lieux.stock(v, e), lieux.quantiteQuiTient(R, s, e))) || 1 });
  }
};

// ------------------------------------------------------------------ Transporteur

class Transporteur extends Robot {
  constructor(sim, id, pseudo, ville, types) {
    super(sim, id, pseudo, ville);
    this.metier = 'transporteur';
    this.ent = this.fonder(`${pseudo} Transports`, ville, CAPITAL_METIER);
    this.attente = {};
    this.bilan = {}; // par véhicule : { depuis, marge } (marge des missions sur la période du bilan)
    this.missions = 0;
    this.rendus = 0;
    for (const type of types) this.agir('acquerirVehicule', { entreprise: this.ent.id, type, mode: 'location', ville });
  }

  gerer(heure) {
    if (!this.ent || this.ent.statut !== 'active') return;
    const offres = this.etat.fret.offres.filter((o) => o.statut === 'ouverte' && o.limitePriseT > this.t);
    for (const vid of this.ent.vehicules) {
      const v = this.etat.vehicules[vid];
      if (v.statut !== 'parque') continue;
      if (v.usure >= TRANSPORTEUR.usureRevision) { this.agir('revision', { vehicule: v.id }); continue; }
      const type = this.R.vehiculeParId[v.type];
      const libre = lieux.placeLibre(this.R, v);
      let meilleure = null;
      let aAttendre = false; // un lot vaudra la peine dans l'heure qui précède le convoi PNJ : on reste
      // P4 : le véhicule doit convenir à la marchandise (citerne, citerne alimentaire, benne...).
      const convient = (x) => type.conditionnements.includes(x.produit ? this.R.ressourceParId[x.produit].conditionnement : 'general');
      for (const o of offres.filter((x) => x.origine === v.ville && convient(x) && x.t <= libre.t && x.m3 <= libre.m3)) {
        const e = transport.estimerTrajet(this.etat, this.R, this.ent, v, o.destination);
        if (this.t + e.duree.heures * H > o.echeanceT) continue;
        // Enchère montante (tour d'équilibrage n° 2) : le prix d'un lot de négociant monte jusqu'à l'heure où
        // le convoi PNJ peut le prendre. Un joueur prévoyant compare : le prendre maintenant, ou attendre la
        // dernière heure pour un meilleur prix (son véhicule reste alors immobile, et un concurrent peut le
        // prendre avant). Il attend seulement si la marge par heure, attente comprise, est meilleure.
        const marge = o.remuneration - e.total * TRANSPORTEUR.couvertureCout;
        const attenteH = o.pnj && o.limitePnjT ? Math.max(0, (o.limitePnjT - H - this.t) / H) : 0;
        if (attenteH > 0 && this.t + (attenteH + 1) * H + e.duree.heures * H <= o.echeanceT) {
          const plus = this.valeurLot(o, this.t) - e.total * TRANSPORTEUR.couvertureCout;
          if (plus > 0 && plus / (e.duree.heures + attenteH) > Math.max(0, marge) / e.duree.heures) { aAttendre = true; continue; }
        }
        const parHeure = marge / e.duree.heures;
        if (marge > 0 && (!meilleure || parHeure > meilleure.parHeure)) meilleure = { o, parHeure, cout: e.total };
      }
      if (meilleure) {
        if (this.agir('accepterFret', { offre: meilleure.o.id, vehicule: v.id, partir: true })) { this.missions += 1; this.attente[v.id] = 0; this.compterMarge(v, meilleure.o.remuneration - meilleure.cout); }
        continue;
      }
      if (!aAttendre) this.attente[v.id] = (this.attente[v.id] || 0) + 1;
      // Bilan du véhicule : un véhicule loué qui ne paie pas sa location et son chauffeur est rendu.
      const b = this.bilan[v.id] || (this.bilan[v.id] = { depuis: this.t, marge: 0 });
      if (this.t - b.depuis >= TRANSPORTEUR.bilanJours * 24 * H) {
        const fixes = (type.locationJour + type.chauffeurJour) * TRANSPORTEUR.bilanJours;
        if (v.mode === 'location' && b.marge < fixes && this.ent.vehicules.length > 1 && lieux.estVide(v) && this.agir('rendreVehicule', { vehicule: v.id })) { this.rendus += 1; continue; }
        this.bilan[v.id] = { depuis: this.t, marge: 0 };
      }
      if (this.attente[v.id] >= TRANSPORTEUR.attenteMaxH) {
        const cible = this.villeAvecTravail(v, type, libre, offres, convient);
        if (cible && this.agir('partir', { vehicule: v.id, vers: cible.ville })) { this.attente[v.id] = 0; this.compterMarge(v, -cible.coutVide); }
      }
    }
    if (heure % (24 * 7) === HEURE_DIVIDENDE && this.ent.argent > this.ent.compta.capital * DIVIDENDE_SEUIL) {
      this.agir('dividende', { entreprise: this.ent.id, montant: euros((this.ent.argent - this.ent.compta.capital * DIVIDENDE_GARDE) / 2) });
    }
  }
}

/*
 * Où aller à vide ? Comme un transporteur prévoyant : seulement vers une ville où une offre
 *  - convient au véhicule (conditionnement, tonnes et m³ libres),
 *  - sera encore ouverte à l'arrivée (un lot de négociant part en convoi PNJ à limitePnjT),
 *  - peut être livrée à l'heure en partant de là,
 *  - et paie le trajet à vide PLUS la mission avec la même couverture de coût qu'une mission sur place.
 * On choisit la meilleure marge par heure (trajet à vide compris). Rien de tel : on attend sur place.
 * (Avant le tour d'équilibrage n° 1, le robot allait vers la ville au plus gros total d'offres, même
 * inaccessibles ou trop petites : un fourgon roulait à vide et dépensait plus en carburant qu'il ne gagnait.)
 */
Transporteur.prototype.villeAvecTravail = function villeAvecTravail(v, type, libre, offres, convient) {
  let meilleure = null;
  const vides = {};
  for (const o of offres) {
    if (o.origine === v.ville || !convient(o) || o.t > libre.t || o.m3 > libre.m3) continue;
    if (this.R.distances[v.ville][o.origine] > TRANSPORTEUR.rayonRechercheKm) continue;
    const vide = vides[o.origine] || (vides[o.origine] = transport.estimerTrajet(this.etat, this.R, this.ent, v, o.origine));
    const arrivee = this.t + vide.duree.heures * H;
    const fermeture = o.limitePnjT ? Math.min(o.limitePnjT, o.limitePriseT) : o.limitePriseT;
    if (arrivee > fermeture) continue;
    const plein = transport.estimerTrajet(this.etat, this.R, this.ent, { ...v, ville: o.origine }, o.destination);
    if (arrivee + plein.duree.heures * H > o.echeanceT) continue;
    const marge = this.valeurLot(o, arrivee) - (vide.total + plein.total) * TRANSPORTEUR.couvertureCout;
    const parHeure = marge / (vide.duree.heures + plein.duree.heures);
    if (marge > 0 && (!meilleure || parHeure > meilleure.parHeure)) meilleure = { ville: o.origine, parHeure, coutVide: vide.total };
  }
  return meilleure;
};
/*
 * Ce que rapportera un lot si on le prend à l'instant `t` : pour un lot de négociant en enchère, le prix
 * affiché à la dernière heure avant le convoi PNJ (au plus tôt à t) ; sinon sa rémunération.
 */
Transporteur.prototype.valeurLot = function valeurLot(o, t) {
  if (!o.pnj || !o.plafond || !o.limitePnjT) return o.remuneration;
  return Math.max(o.remuneration, fret.prixEnchere(this.R, o, Math.max(t, o.limitePnjT - H)));
};
Transporteur.prototype.compterMarge = function compterMarge(v, montant) {
  const b = this.bilan[v.id] || (this.bilan[v.id] = { depuis: this.t, marge: 0 });
  b.marge += montant;
};

// --------------------------------------------------------- Spéculateur « moyenne »

class SpeculateurMoyenne extends Robot {
  constructor(sim, id, pseudo, ville, produits) {
    super(sim, id, pseudo, ville);
    this.metier = 'speculateur';
    this.ville = ville;
    this.ent = this.fonder(`${pseudo} Négoce`, ville, CAPITAL_METIER);
    this.site = this.ent ? this.installer(this.ent, ville, 'reserve') : null;
    this.historique = Object.fromEntries(produits.map((p) => [p, []]));
  }

  gerer(heure) {
    for (const [p, h] of Object.entries(this.historique)) {
      const prix = this.etat.marches[`${this.ville}|${p}`].dernierPrix;
      if (prix) h.push(prix);
      if (h.length > SPECULATEUR_MOYENNE.historiqueH) h.shift();
    }
    if (!this.site || this.site.statut !== 'actif' || this.ent.statut !== 'active' || heure % SPECULATEUR_MOYENNE.periodeH !== 0 || heure < SPECULATEUR_MOYENNE.observationH) return;
    for (const r of [...this.ent.regles]) this.agir('supprimerRegle', { entreprise: this.ent.id, regle: r.id });
    const budget = Math.max(0, this.ent.argent - this.ent.argentEngage) / Object.keys(this.historique).length;
    for (const [p, h] of Object.entries(this.historique)) {
      if (!h.length) continue;
      const moyenne = h.reduce((a, b) => a + b, 0) / h.length;
      const cible = Math.floor(Math.min(budget / moyenne, lieux.quantiteQuiTient(this.R, this.site, p) / SPECULATEUR_MOYENNE.partEntrepot));
      if (cible >= 1) this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: p, lieu: this.site.id, prix: Math.max(0.01, Math.floor(moyenne * SPECULATEUR_MOYENNE.achatSousMoyenne) / 100), stockCible: cible });
      const cout = lieux.coutMoyen(this.site, p);
      const plancher = Math.max(moyenne * SPECULATEUR_MOYENNE.venteAuDessus, cout * SPECULATEUR_MOYENNE.venteAuDessus);
      if (lieux.stock(this.site, p) >= 1) this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: p, lieu: this.site.id, prix: Math.ceil(plancher) / 100, stockMin: 0, mode: 'aligne' });
    }
  }
}

// ------------------------------------------------------ Spéculateur « événements »

/*
 * Ce qu'un événement fait monter, d'après sa fiche du wiki (publique) : le produit dont la
 * production baisse, dont la demande monte, ou qui sort d'une recette dont le coût monte.
 */
function produitsHaussiers(R, type) {
  const res = new Set();
  for (const e of R.evenementParId[type].effets) {
    // Seuls les effets forts (±20 % au moins) valent un pari.
    if ((e.type === 'production' && e.facteur <= SPECULATEUR_EVENEMENTS.effetBaisse) || (e.type === 'demande' && e.facteur >= SPECULATEUR_EVENEMENTS.effetHausse)) res.add(e.produit);
    if (e.type === 'cout' && e.facteur >= SPECULATEUR_EVENEMENTS.effetHausse) res.add(R.recetteParId[e.recette].sortie);
    if (e.type === 'cours' && e.facteur >= SPECULATEUR_EVENEMENTS.effetHausse) {
      for (const rec of R.recettes) if (rec.indiceCours === e.cours) res.add(rec.sortie);
      if (e.cours === 'petrole') res.add('carburant'); // le carburant est raffiné à partir du pétrole
    }
  }
  res.delete('pain'); // périssable : ne se stocke pas
  res.delete('petrole');
  return [...res];
}

class SpeculateurEvenements extends Robot {
  constructor(sim, id, pseudo, ville) {
    super(sim, id, pseudo, ville);
    this.metier = 'speculateur';
    this.ville = ville;
    this.ent = this.fonder(`${pseudo} Opportunités`, ville, CAPITAL_METIER);
    this.site = this.ent ? this.installer(this.ent, ville, 'reserve') : null;
    this.positions = {}; // produit → { evenement, depuis, prixEntree, vente }
    this.deja = new Set(); // « événement|produit » déjà joués : on ne rejoue pas le même pari
    this.paris = 0;
    this.trace = []; // chaque pari : ouverture, sortie (pour le rapport)
    this.bilans = {}; // « type d'événement|produit » → gains à la sortie des derniers paris
  }

  // Ce pari a-t-il assez rapporté les dernières fois ? (sans historique : on essaie)
  vautLaPeine(type, p) {
    const b = this.bilans[`${type}|${p}`];
    if (!b || b.length < SPECULATEUR_EVENEMENTS.apprendreApres) return true;
    const derniers = b.slice(-SPECULATEUR_EVENEMENTS.apprendreApres);
    return derniers.reduce((x, y) => x + y, 0) / derniers.length >= SPECULATEUR_EVENEMENTS.gainMoyenMin;
  }

  retirerRegles(p) {
    for (const r of [...this.ent.regles]) if (r.produit === p) this.agir('supprimerRegle', { entreprise: this.ent.id, regle: r.id });
  }

  vendre(p, plancher) {
    this.retirerRegles(p);
    if (lieux.stock(this.site, p) >= 1) this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: p, lieu: this.site.id, prix: euros(plancher), stockMin: 0, mode: 'aligne' });
  }

  gerer(heure) {
    if (!this.site || this.site.statut !== 'actif' || this.ent.statut !== 'active') return;
    const R = this.R;
    const s = this.site;
    // Prix « normal » d'un produit : moyenne des relevés horaires de la dernière semaine.
    this.cours = this.cours || {};
    // Ce que voit un joueur : les événements publics (rumeurs, en cours, terminés) de sa ville ou nationaux.
    const visibles = evenements.publics(this.etat).filter((e) => e.villes.length === 0 || e.villes.includes(this.ville));
    // Produits qu'un événement annoncé ou en cours pousse déjà : leur cours du moment n'est pas « normal ».
    const agites = new Set(visibles.filter((e) => ['rumeur', 'programme', 'actif'].includes(e.statut)).flatMap((e) => produitsHaussiers(R, e.type)));
    const normal = (p) => {
      const h = this.cours[p] || (this.cours[p] = []);
      const c = cours(this.etat, this.ville, p);
      // Tour d'équilibrage n° 3 : le prix normal ne retient que les heures calmes. Avant, la moyenne de la semaine
      // gardait le prix gonflé par l'événement précédent, et le robot rachetait au plus haut (carburant à 175 € à
      // Paris, juste après une vague de froid, pour un prix normal de 150 €).
      if (c && !agites.has(p)) h.push(c);
      if (h.length > SPECULATEUR_EVENEMENTS.historiqueH) h.shift();
      return h.length >= SPECULATEUR_EVENEMENTS.historiqueMinH ? h.reduce((x, y) => x + y, 0) / h.length : null;
    };
    // Cours suivis : tous les produits sur lesquels un événement peut valoir un pari et que sa réserve peut
    // stocker (avant le tour d'équilibrage n° 2 : une liste fixe de 6 produits — vin, fromage, béton, acier,
    // bétail, raisin... n'étaient jamais suivis, et les paris correspondants étaient abandonnés faute de « prix normal »).
    if (!this.suivis) this.suivis = [...new Set(R.evenements.flatMap((t) => produitsHaussiers(R, t.id)))].filter((p) => lieux.accepte(R, s, p));
    for (const p of this.suivis) normal(p);
    const moyenne = (p) => { const h = this.cours[p]; return h && h.length >= SPECULATEUR_EVENEMENTS.historiqueMinH ? h.reduce((x, y) => x + y, 0) / h.length : null; };

    for (const ev of visibles) {
      // On entre AVANT la hausse, sur la rumeur ou l'annonce : une fois l'événement commencé,
      // le prix a déjà bougé. Les rumeurs peu fiables (fiabilité sur la fiche du wiki) sont ignorées.
      const fiche = R.evenementParId[ev.type];
      const tot = (ev.statut === 'rumeur' && fiche.rumeur && fiche.rumeur.fiabilite >= SPECULATEUR_EVENEMENTS.fiabiliteMin) || ev.statut === 'programme';
      if (!tot) continue;
      for (const p of produitsHaussiers(R, ev.type)) {
        const cle = `${ev.id}|${p}`;
        if (this.positions[p] || this.deja.has(cle)) continue;
        this.deja.add(cle);
        if (!this.vautLaPeine(ev.type, p)) { this.trace.push({ h: heure, ignore: p, ev: ev.type, raison: 'paris précédents trop maigres' }); continue; }
        const prix = cours(this.etat, this.ville, p);
        const norm = moyenne(p);
        // Le prix a déjà monté (au-dessus de la moyenne de la semaine) : trop tard.
        if (!prix || !norm || prix > norm * SPECULATEUR_EVENEMENTS.achatMaxNormal) continue;
        // Presque toute la trésorerie libre sur le pari : c'est un métier risqué.
        const budget = Math.max(0, this.ent.argent - this.ent.argentEngage) * SPECULATEUR_EVENEMENTS.partBudget;
        const q = Math.floor(Math.min(budget / (prix * SPECULATEUR_EVENEMENTS.achatMaxNormal), lieux.quantiteQuiTient(R, s, p)));
        if (q < 1) continue;
        this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: p, lieu: s.id, prix: euros(prix * SPECULATEUR_EVENEMENTS.achatMaxNormal), stockCible: q });
        this.positions[p] = { evenement: ev.id, type: ev.type, depuis: heure, prixEntree: prix, vente: false, cible: q, achatFini: false };
        this.paris += 1;
        this.trace.push({ h: heure, ouvre: p, ev: ev.type, statut: ev.statut, prix, q });
      }
    }
    for (const [p, pos] of Object.entries(this.positions)) {
      const ev = this.etat.evenements.liste.find((e) => e.id === pos.evenement);
      const fini = !ev || !['rumeur', 'programme', 'actif'].includes(ev.statut);
      const stock = lieux.stock(s, p);
      const prix = cours(this.etat, this.ville, p) || pos.prixEntree;
      if (!pos.vente) {
        // Ordre d'achat pas servi à temps : on renonce.
        if (stock < 1 && heure - pos.depuis >= SPECULATEUR_EVENEMENTS.abandonAchatH) { this.retirerRegles(p); delete this.positions[p]; this.trace.push({ h: heure, abandon: p, raison: 'achat pas servi' }); continue; }
        if (stock < 1) continue;
        // Tour 3 : on ne juge la position qu'une fois l'achat terminé (lot complet, ou délai d'achat écoulé : on
        // garde ce qui a été servi). Avant, le premier lot servi moins cher que le dernier cours affichait « +8 % »,
        // et la vente retirait l'ordre d'achat : le pari sur le boom immobilier de Paris s'est fermé après 1 m³ de béton.
        if (!pos.achatFini) {
          if (stock < pos.cible - 0.5 && heure - pos.depuis < SPECULATEUR_EVENEMENTS.abandonAchatH && !fini) continue;
          pos.achatFini = true;
          this.retirerRegles(p);
        }
        const cout = lieux.coutMoyen(s, p);
        const gain = prix / cout - 1;
        // Sortie : +8 % atteints (on vend dans la crise, jamais sous +6 %), fin de l'événement, ou 8 jours.
        if (gain >= SPECULATEUR_EVENEMENTS.gainVise || fini || heure - pos.depuis > SPECULATEUR_EVENEMENTS.positionMaxJours * 24) {
          this.vendre(p, gain >= SPECULATEUR_EVENEMENTS.gainVise ? cout * SPECULATEUR_EVENEMENTS.margeGain : Math.max(cout * SPECULATEUR_EVENEMENTS.margeMin, prix * SPECULATEUR_EVENEMENTS.sousCours));
          pos.vente = true;
          pos.venteDepuis = heure;
          (this.bilans[`${pos.type}|${p}`] = this.bilans[`${pos.type}|${p}`] || []).push(gain);
          this.trace.push({ h: heure, sort: p, prix, cout, stock, fini });
        }
      } else if (stock < 1) {
        this.retirerRegles(p);
        delete this.positions[p];
      } else if (heure > pos.venteDepuis && (heure - pos.venteDepuis) % SPECULATEUR_EVENEMENTS.relanceVenteH === 0 && (fini || heure - pos.venteDepuis >= SPECULATEUR_EVENEMENTS.venteForceeH)) {
        // Ça ne part pas : toutes les 36 h, on se cale juste sous le cours du moment (on accepte une perte).
        this.vendre(p, prix * SPECULATEUR_EVENEMENTS.braderCours);
      }
    }
  }
}

// ------------------------------------------------------------- Passif, maladroit

class Passif extends Robot {
  constructor(sim, id, pseudo, ville) {
    super(sim, id, pseudo, ville);
    this.metier = 'passif';
    this.ent = this.fonder(`${pseudo} Dormant`, ville, CAPITAL_PASSIF);
  }
}

class Maladroit extends Robot {
  constructor(sim, id, pseudo, ville) {
    super(sim, id, pseudo, ville);
    this.metier = 'maladroit';
    this.ville = ville;
    this.ent = this.fonder(`${pseudo} Catastrophe`, ville, 60000);
    this.site = this.installer(this.ent, ville, 'menuiserie');
    this.agir('acquerirVehicule', { entreprise: this.ent.id, type: 'semi-remorque', mode: 'location', ville });
    this.pret = false;
    this.refonde = false;
  }

  gerer() {
    // Après la faillite (entreprise liquidée), il refonde une petite affaire et ne fait plus de bêtise.
    if (!this.etat.agents[this.ent.id]) {
      if (!this.refonde) {
        this.refonde = true;
        const capital = Math.floor(Math.min(MALADROIT.capitalRefondation, (this.joueur.argent - 100) / 100));
        if (capital >= 1000) this.fonder(`${this.pseudo} Le Retour`, this.ville, capital);
      }
      return;
    }
    if (this.pret || !this.site || this.site.statut !== 'actif') return;
    this.agir('employes', { site: this.site.id, nombre: MALADROIT.effectif });
    const planches = this.meilleurPrix(this.ville, 'planches');
    this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: 'planches', lieu: this.site.id, prix: Math.round(planches * MALADROIT.prixAchat) / 100, stockCible: MALADROIT.stockPlanches });
    const meubles = this.meilleurPrix(this.ville, 'meubles');
    this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: 'meubles', lieu: this.site.id, prix: Math.round(meubles * MALADROIT.prixVente) / 100, stockMin: 0, mode: 'fixe' });
    this.pret = true;
  }
}

module.exports = { PRODUCTEUR, Producteur, Transporteur, SpeculateurMoyenne, SpeculateurEvenements, Passif, Maladroit };
