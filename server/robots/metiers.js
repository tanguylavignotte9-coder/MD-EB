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
const evenements = require('../moteur/evenements');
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
  margeVente: 1.02, // plancher de la vente « alignée » : coût de revient × 1,02
  effectifDepart: 0.75, // effectif de départ, en part de l'effectif maximum (sauf option)
  invenduTropHaut: 0.3, // le soir, invendu > 30 % d'une journée : un employé de moins
  invenduTropBas: 0.05, // invendu < 5 % : un employé de plus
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
  }

  get def() { return this.R.siteParId[this.type]; }
  get rec() { return this.R.recetteParId[this.def.recette]; }

  // Coût de revient complet d'une unité (intrants au cours + électricité au prix public du réseau
  // + taxes + salaires à l'effectif actuel).
  coutRevient(site) {
    const def = this.def;
    const prixKWh = this.etat.reseau ? this.etat.reseau.prixDetail / 1000 : 0;
    let c = (this.rec.electriciteKWh || 0) * prixKWh + (this.rec.taxeParUnite || 0);
    for (const [e, qe] of Object.entries(this.rec.entrees)) c += qe * (cours(this.etat, site.ville, e) || 0) * PRODUCTEUR.majorationCoursIntrants;
    const emp = Math.max(1, site.employes);
    c += (emp * this.R.parametres.entreprises.salaireJourEmploye) / (def.capaciteJour * (emp / def.employesMax));
    return c;
  }

  poserRegles(site) {
    const def = this.def;
    const parJour = def.capaciteJour * (site.employes / def.employesMax);
    for (const r of [...this.ent.regles]) if (r.lieu === site.id) this.agir('supprimerRegle', { entreprise: this.ent.id, regle: r.id });
    for (const [e, qe] of Object.entries(this.rec.entrees)) {
      const p = cours(this.etat, site.ville, e);
      if (p) this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: e, lieu: site.id, prix: euros(p * PRODUCTEUR.prixAchatIntrants), stockCible: Math.ceil(qe * parJour * PRODUCTEUR.stockIntrantsJours) });
    }
    // (Une centrale ne vend pas au carnet : le réseau lui achète toute sa production.)
    if (this.R.ressourceParId[this.rec.sortie].conditionnement !== 'reseau') {
      this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: this.rec.sortie, lieu: site.id, prix: euros(this.coutRevient(site) * PRODUCTEUR.margeVente), stockMin: 0, mode: 'aligne' });
    }
  }

  gerer(heure) {
    const s = this.site;
    if (!s || !this.ent || this.ent.statut !== 'active' || s.statut !== 'actif') return;
    const def = this.def;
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
      let n = s.employes;
      if (invendu > capJour * PRODUCTEUR.invenduTropHaut && n > 1) n -= 1;
      else if (invendu < capJour * PRODUCTEUR.invenduTropBas && n < def.employesMax) n += 1;
      if (n !== s.employes) this.agir('employes', { site: s.id, nombre: n });
      this.poserRegles(s);
    }
    if (heure % (24 * 7) === HEURE_DIVIDENDE && this.ent.argent > this.ent.compta.capital * DIVIDENDE_SEUIL) {
      this.agir('dividende', { entreprise: this.ent.id, montant: euros((this.ent.argent - this.ent.compta.capital * DIVIDENDE_GARDE) / 2) });
    }
  }
}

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
      // P4 : le véhicule doit convenir à la marchandise (citerne, citerne alimentaire, benne...).
      const convient = (x) => type.conditionnements.includes(x.produit ? this.R.ressourceParId[x.produit].conditionnement : 'general');
      for (const o of offres.filter((x) => x.origine === v.ville && convient(x) && x.t <= libre.t && x.m3 <= libre.m3)) {
        const e = transport.estimerTrajet(this.etat, this.R, this.ent, v, o.destination);
        if (this.t + e.duree.heures * H > o.echeanceT) continue;
        const marge = o.remuneration - e.total * TRANSPORTEUR.couvertureCout;
        const parHeure = marge / e.duree.heures;
        if (marge > 0 && (!meilleure || parHeure > meilleure.parHeure)) meilleure = { o, parHeure, cout: e.total };
      }
      if (meilleure) {
        if (this.agir('accepterFret', { offre: meilleure.o.id, vehicule: v.id, partir: true })) { this.missions += 1; this.attente[v.id] = 0; this.compterMarge(v, meilleure.o.remuneration - meilleure.cout); }
        continue;
      }
      this.attente[v.id] = (this.attente[v.id] || 0) + 1;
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
    const marge = o.remuneration - (vide.total + plein.total) * TRANSPORTEUR.couvertureCout;
    const parHeure = marge / (vide.duree.heures + plein.duree.heures);
    if (marge > 0 && (!meilleure || parHeure > meilleure.parHeure)) meilleure = { ville: o.origine, parHeure, coutVide: vide.total };
  }
  return meilleure;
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
    const normal = (p) => {
      const h = this.cours[p] || (this.cours[p] = []);
      const c = cours(this.etat, this.ville, p);
      if (c) h.push(c);
      if (h.length > SPECULATEUR_EVENEMENTS.historiqueH) h.shift();
      return h.length >= SPECULATEUR_EVENEMENTS.historiqueMinH ? h.reduce((x, y) => x + y, 0) / h.length : null;
    };
    for (const p of ['carburant', 'bois', 'cereales', 'farine', 'planches', 'meubles']) normal(p);
    const moyenne = (p) => { const h = this.cours[p]; return h && h.length >= SPECULATEUR_EVENEMENTS.historiqueMinH ? h.reduce((x, y) => x + y, 0) / h.length : null; };

    // Ce que voit un joueur : les événements publics (rumeurs, en cours, terminés) de sa ville ou nationaux.
    const visibles = evenements.publics(this.etat).filter((e) => e.villes.length === 0 || e.villes.includes(this.ville));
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
        const prix = cours(this.etat, this.ville, p);
        const norm = moyenne(p);
        // Le prix a déjà monté (au-dessus de la moyenne de la semaine) : trop tard.
        if (!prix || !norm || prix > norm * SPECULATEUR_EVENEMENTS.achatMaxNormal) continue;
        // Presque toute la trésorerie libre sur le pari : c'est un métier risqué.
        const budget = Math.max(0, this.ent.argent - this.ent.argentEngage) * SPECULATEUR_EVENEMENTS.partBudget;
        const q = Math.floor(Math.min(budget / (prix * SPECULATEUR_EVENEMENTS.achatMaxNormal), lieux.quantiteQuiTient(R, s, p)));
        if (q < 1) continue;
        this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: p, lieu: s.id, prix: euros(prix * SPECULATEUR_EVENEMENTS.achatMaxNormal), stockCible: q });
        this.positions[p] = { evenement: ev.id, depuis: heure, prixEntree: prix, vente: false };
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
        if (stock < 1 && heure - pos.depuis >= SPECULATEUR_EVENEMENTS.abandonAchatH) { this.retirerRegles(p); delete this.positions[p]; continue; }
        if (stock < 1) continue;
        const cout = lieux.coutMoyen(s, p);
        const gain = prix / cout - 1;
        // Sortie : +8 % atteints (on vend dans la crise, jamais sous +6 %), fin de l'événement, ou 8 jours.
        if (gain >= SPECULATEUR_EVENEMENTS.gainVise || fini || heure - pos.depuis > SPECULATEUR_EVENEMENTS.positionMaxJours * 24) {
          this.vendre(p, gain >= SPECULATEUR_EVENEMENTS.gainVise ? cout * SPECULATEUR_EVENEMENTS.margeGain : Math.max(cout * SPECULATEUR_EVENEMENTS.margeMin, prix * SPECULATEUR_EVENEMENTS.sousCours));
          pos.vente = true;
          pos.venteDepuis = heure;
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

module.exports = { Producteur, Transporteur, SpeculateurMoyenne, SpeculateurEvenements, Passif, Maladroit };
