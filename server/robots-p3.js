'use strict';
/*
 * Vingt joueurs-robots pour la simulation accélérée du jalon P3 (scripts/simuler-p3.js).
 *
 * Comme en P2 (server/robots.js), un robot joue comme un humain : il passe par les MÊMES actions
 * que l'interface (validées par actions-api.js puis exécutées par le moteur), ne lit que ce qu'un
 * joueur peut voir (prix, carnets, offres de fret, journal économique et fiches des événements du
 * wiki, ses propres comptes) et « se connecte » une fois par heure de jeu.
 *
 * Les métiers :
 *   - producteurs : boulangers, meuniers, menuisier, scieur — un site, des règles d'achat des
 *     intrants et de vente « alignée » jamais sous le coût de revient ; effectif ajusté chaque soir ;
 *   - boulanger intégré : moulin + boulangerie dans la même ville, transfert automatique de farine ;
 *   - transporteurs : vivent de la bourse de fret (véhicules loués) ;
 *   - spéculateurs « moyenne » : achètent sous la moyenne des 72 dernières heures, revendent au-dessus ;
 *   - spéculateurs « événements » : lisent le journal (rumeurs, événements) et la fiche de chaque
 *     événement ; achètent le produit qui va manquer, revendent pendant la crise ou à la fin ;
 *   - passifs, et un maladroit qui fait faillite puis refonde une petite affaire.
 */
const { Robot } = require('./robots');
const lieux = require('./moteur/lieux');
const transport = require('./moteur/transport');
const evenements = require('./moteur/evenements');

const H = 3600000;
const euros = (c) => Math.round(c) / 100;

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
    for (const [e, qe] of Object.entries(this.rec.entrees)) c += qe * (cours(this.etat, site.ville, e) || 0) * 1.01;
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
      if (p) this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: e, lieu: site.id, prix: euros(p * 1.08), stockCible: Math.ceil(qe * parJour * 0.5) });
    }
    // (Une centrale ne vend pas au carnet : le réseau lui achète toute sa production.)
    if (this.R.ressourceParId[this.rec.sortie].conditionnement !== 'reseau') {
      this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: this.rec.sortie, lieu: site.id, prix: euros(this.coutRevient(site) * 1.02), stockMin: 0, mode: 'aligne' });
    }
  }

  gerer(heure) {
    const s = this.site;
    if (!s || !this.ent || this.ent.statut !== 'active' || s.statut !== 'actif') return;
    const def = this.def;
    if (!this.pret) {
      this.agir('employes', { site: s.id, nombre: Math.max(1, Math.round(def.employesMax * (this.opts.effectif || 0.75))) });
      this.poserRegles(s);
      this.pret = true;
      return;
    }
    if (heure % 24 === 23) {
      // Effectif ajusté à ce qui se vend ; prix d'achat et plancher de vente recalés sur les cours.
      const capJour = def.capaciteJour * (s.employes / def.employesMax);
      const invendu = lieux.stock(s, this.rec.sortie);
      let n = s.employes;
      if (invendu > capJour * 0.3 && n > 1) n -= 1;
      else if (invendu < capJour * 0.05 && n < def.employesMax) n += 1;
      if (n !== s.employes) this.agir('employes', { site: s.id, nombre: n });
      this.poserRegles(s);
    }
    if (heure % (24 * 7) === 20 && this.ent.argent > this.ent.compta.capital * 0.6) {
      this.agir('dividende', { entreprise: this.ent.id, montant: euros((this.ent.argent - this.ent.compta.capital * 0.5) / 2) });
    }
  }
}

// ------------------------------------------------------------- Boulanger intégré

class Integre extends Robot {
  constructor(sim, id, pseudo, ville) {
    super(sim, id, pseudo, ville);
    this.metier = 'producteur';
    this.ville = ville;
    this.ent = this.fonder(`${pseudo} Intégré`, ville, 99900);
    this.moulin = this.installer(this.ent, ville, 'moulin');
    this.boulangerie = this.installer(this.ent, ville, 'boulangerie');
    this.pret = false;
  }

  gerer(heure) {
    const { moulin: m, boulangerie: b, ent } = this;
    if (!m || !b || !ent || ent.statut !== 'active' || m.statut !== 'actif' || b.statut !== 'actif') return;
    const v = this.ville;
    const regles = () => {
      for (const r of [...ent.regles]) this.agir('supprimerRegle', { entreprise: ent.id, regle: r.id });
      const cer = cours(this.etat, v, 'cereales');
      const far = cours(this.etat, v, 'farine');
      this.agir('ajouterRegle', { entreprise: ent.id, type: 'achat', produit: 'cereales', lieu: m.id, prix: euros(cer * 1.08), stockCible: 250 });
      this.agir('ajouterRegle', { entreprise: ent.id, type: 'transfert', produit: 'farine', depuis: m.id, vers: b.id, seuil: 40, stockCible: 120 });
      // Le surplus de farine (au-delà de 200 sacs) part sur le marché.
      this.agir('ajouterRegle', { entreprise: ent.id, type: 'vente', produit: 'farine', lieu: m.id, prix: euros(far * 0.98), stockMin: 200, mode: 'aligne' });
      this.agir('ajouterRegle', { entreprise: ent.id, type: 'vente', produit: 'pain', lieu: b.id, prix: 2.0, stockMin: 0, mode: 'aligne' });
    };
    if (!this.pret) {
      this.agir('employes', { site: m.id, nombre: 4 });
      this.agir('employes', { site: b.id, nombre: 9 });
      regles();
      this.pret = true;
      return;
    }
    if (heure % 24 === 23) {
      const capJour = (this.R.siteParId.boulangerie.capaciteJour * b.employes) / 12;
      const invendu = lieux.stock(b, 'pain');
      let n = b.employes;
      if (invendu > capJour * 0.3 && n > 2) n -= 1;
      else if (invendu < capJour * 0.05 && n < 12) n += 1;
      if (n !== b.employes) this.agir('employes', { site: b.id, nombre: n });
      regles();
    }
    if (heure % (24 * 7) === 20 && ent.argent > ent.compta.capital * 0.6) this.agir('dividende', { entreprise: ent.id, montant: euros((ent.argent - ent.compta.capital * 0.5) / 2) });
  }
}

// ------------------------------------------------------------------ Transporteur

class Transporteur extends Robot {
  constructor(sim, id, pseudo, ville, types) {
    super(sim, id, pseudo, ville);
    this.metier = 'transporteur';
    this.ent = this.fonder(`${pseudo} Transports`, ville, 90000);
    this.attente = {};
    this.missions = 0;
    for (const type of types) this.agir('acquerirVehicule', { entreprise: this.ent.id, type, mode: 'location', ville });
  }

  gerer(heure) {
    if (!this.ent || this.ent.statut !== 'active') return;
    const offres = this.etat.fret.offres.filter((o) => o.statut === 'ouverte' && o.limitePriseT > this.t);
    for (const vid of this.ent.vehicules) {
      const v = this.etat.vehicules[vid];
      if (v.statut !== 'parque') continue;
      if (v.usure >= 0.98) { this.agir('revision', { vehicule: v.id }); continue; }
      const type = this.R.vehiculeParId[v.type];
      const libre = lieux.placeLibre(this.R, v);
      let meilleure = null;
      // P4 : le véhicule doit convenir à la marchandise (citerne, citerne alimentaire, benne...).
      const convient = (x) => type.conditionnements.includes(x.produit ? this.R.ressourceParId[x.produit].conditionnement : 'general');
      for (const o of offres.filter((x) => x.origine === v.ville && convient(x) && x.t <= libre.t && x.m3 <= libre.m3)) {
        const e = transport.estimerTrajet(this.etat, this.R, this.ent, v, o.destination);
        if (this.t + e.duree.heures * H > o.echeanceT) continue;
        const marge = o.remuneration - e.total * 1.5;
        const parHeure = marge / e.duree.heures;
        if (marge > 0 && (!meilleure || parHeure > meilleure.parHeure)) meilleure = { o, parHeure };
      }
      if (meilleure) {
        if (this.agir('accepterFret', { offre: meilleure.o.id, vehicule: v.id, partir: true })) { this.missions += 1; this.attente[v.id] = 0; }
        continue;
      }
      this.attente[v.id] = (this.attente[v.id] || 0) + 1;
      if (this.attente[v.id] >= 6) {
        const parVille = {};
        for (const o of offres) if (convient(o) && this.R.distances[v.ville][o.origine] <= 500 && o.origine !== v.ville) parVille[o.origine] = (parVille[o.origine] || 0) + o.remuneration;
        const cible = Object.entries(parVille).sort((a, b) => b[1] - a[1])[0];
        if (cible && this.agir('partir', { vehicule: v.id, vers: cible[0] })) this.attente[v.id] = 0;
      }
    }
    if (heure % (24 * 7) === 20 && this.ent.argent > this.ent.compta.capital * 0.6) {
      this.agir('dividende', { entreprise: this.ent.id, montant: euros((this.ent.argent - this.ent.compta.capital * 0.5) / 2) });
    }
  }
}

// --------------------------------------------------------- Spéculateur « moyenne »

class SpeculateurMoyenne extends Robot {
  constructor(sim, id, pseudo, ville, produits) {
    super(sim, id, pseudo, ville);
    this.metier = 'speculateur';
    this.ville = ville;
    this.ent = this.fonder(`${pseudo} Négoce`, ville, 90000);
    this.site = this.ent ? this.installer(this.ent, ville, 'reserve') : null;
    this.historique = Object.fromEntries(produits.map((p) => [p, []]));
  }

  gerer(heure) {
    for (const [p, h] of Object.entries(this.historique)) {
      const prix = this.etat.marches[`${this.ville}|${p}`].dernierPrix;
      if (prix) h.push(prix);
      if (h.length > 72) h.shift();
    }
    if (!this.site || this.site.statut !== 'actif' || this.ent.statut !== 'active' || heure % 6 !== 0 || heure < 48) return;
    for (const r of [...this.ent.regles]) this.agir('supprimerRegle', { entreprise: this.ent.id, regle: r.id });
    const budget = Math.max(0, this.ent.argent - this.ent.argentEngage) / Object.keys(this.historique).length;
    for (const [p, h] of Object.entries(this.historique)) {
      if (!h.length) continue;
      const moyenne = h.reduce((a, b) => a + b, 0) / h.length;
      const cible = Math.floor(Math.min(budget / moyenne, lieux.quantiteQuiTient(this.R, this.site, p) / 4));
      if (cible >= 1) this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: p, lieu: this.site.id, prix: Math.max(0.01, Math.floor(moyenne * 0.968) / 100), stockCible: cible });
      const cout = lieux.coutMoyen(this.site, p);
      const plancher = Math.max(moyenne * 1.025, cout * 1.025);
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
    if ((e.type === 'production' && e.facteur <= 0.8) || (e.type === 'demande' && e.facteur >= 1.2)) res.add(e.produit);
    if (e.type === 'cout' && e.facteur >= 1.2) res.add(R.recetteParId[e.recette].sortie);
    if (e.type === 'cours' && e.facteur >= 1.2) {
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
    this.ent = this.fonder(`${pseudo} Opportunités`, ville, 90000);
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
      if (h.length > 168) h.shift();
      return h.length >= 24 ? h.reduce((x, y) => x + y, 0) / h.length : null;
    };
    for (const p of ['carburant', 'bois', 'cereales', 'farine', 'planches', 'meubles']) normal(p);
    const moyenne = (p) => { const h = this.cours[p]; return h && h.length >= 24 ? h.reduce((x, y) => x + y, 0) / h.length : null; };

    // Ce que voit un joueur : les événements publics (rumeurs, en cours, terminés) de sa ville ou nationaux.
    const visibles = evenements.publics(this.etat).filter((e) => e.villes.length === 0 || e.villes.includes(this.ville));
    for (const ev of visibles) {
      // On entre AVANT la hausse, sur la rumeur ou l'annonce : une fois l'événement commencé,
      // le prix a déjà bougé. Les rumeurs peu fiables (fiabilité sur la fiche du wiki) sont ignorées.
      const fiche = R.evenementParId[ev.type];
      const tot = (ev.statut === 'rumeur' && fiche.rumeur && fiche.rumeur.fiabilite >= 0.7) || ev.statut === 'programme';
      if (!tot) continue;
      for (const p of produitsHaussiers(R, ev.type)) {
        const cle = `${ev.id}|${p}`;
        if (this.positions[p] || this.deja.has(cle)) continue;
        this.deja.add(cle);
        const prix = cours(this.etat, this.ville, p);
        const norm = moyenne(p);
        // Le prix a déjà monté (au-dessus de la moyenne de la semaine) : trop tard.
        if (!prix || !norm || prix > norm * 1.03) continue;
        // Presque toute la trésorerie libre sur le pari : c'est un métier risqué.
        const budget = Math.max(0, this.ent.argent - this.ent.argentEngage) * 0.85;
        const q = Math.floor(Math.min(budget / (prix * 1.03), lieux.quantiteQuiTient(R, s, p)));
        if (q < 1) continue;
        this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: p, lieu: s.id, prix: euros(prix * 1.03), stockCible: q });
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
        if (stock < 1 && heure - pos.depuis >= 12) { this.retirerRegles(p); delete this.positions[p]; continue; }
        if (stock < 1) continue;
        const cout = lieux.coutMoyen(s, p);
        const gain = prix / cout - 1;
        // Sortie : +8 % atteints (on vend dans la crise, jamais sous +6 %), fin de l'événement, ou 8 jours.
        if (gain >= 0.08 || fini || heure - pos.depuis > 8 * 24) {
          this.vendre(p, gain >= 0.08 ? cout * 1.06 : Math.max(cout * 1.01, prix * 0.99));
          pos.vente = true;
          pos.venteDepuis = heure;
          this.trace.push({ h: heure, sort: p, prix, cout, stock, fini });
        }
      } else if (stock < 1) {
        this.retirerRegles(p);
        delete this.positions[p];
      } else if (heure > pos.venteDepuis && (heure - pos.venteDepuis) % 36 === 0 && (fini || heure - pos.venteDepuis >= 72)) {
        // Ça ne part pas : toutes les 36 h, on se cale juste sous le cours du moment (on accepte une perte).
        this.vendre(p, prix * 0.98);
      }
    }
  }
}

// ------------------------------------------------------------- Passif, maladroit

class Passif extends Robot {
  constructor(sim, id, pseudo, ville) {
    super(sim, id, pseudo, ville);
    this.metier = 'passif';
    this.ent = this.fonder(`${pseudo} Dormant`, ville, 50000);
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
        const capital = Math.floor(Math.min(20000, (this.joueur.argent - 100) / 100));
        if (capital >= 1000) this.fonder(`${this.pseudo} Le Retour`, this.ville, capital);
      }
      return;
    }
    if (this.pret || !this.site || this.site.statut !== 'actif') return;
    this.agir('employes', { site: this.site.id, nombre: 15 });
    const planches = this.meilleurPrix(this.ville, 'planches');
    this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: 'planches', lieu: this.site.id, prix: Math.round(planches * 1.5) / 100, stockCible: 40 });
    const meubles = this.meilleurPrix(this.ville, 'meubles');
    this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: 'meubles', lieu: this.site.id, prix: Math.round(meubles * 2.5) / 100, stockMin: 0, mode: 'fixe' });
    this.pret = true;
  }
}

/** Les 20 robots de la simulation P3 (comptes 9101 à 9120). */
function creerRobotsP3(sim) {
  let n = 9100;
  const id = () => { n += 1; return n; };
  const liste = [
    new Producteur(sim, id(), 'boulanger-paris', 'paris', 'boulangerie', 95000),
    new Producteur(sim, id(), 'boulanger-lyon', 'lyon', 'boulangerie', 95000),
    new Producteur(sim, id(), 'boulanger-marseille', 'marseille', 'boulangerie', 95000),
    new Producteur(sim, id(), 'boulanger-lille', 'lille', 'boulangerie', 95000),
    new Integre(sim, id(), 'integre-toulouse', 'toulouse'),
    new Producteur(sim, id(), 'meunier-paris', 'paris', 'moulin', 98000),
    new Producteur(sim, id(), 'meunier-lyon', 'lyon', 'moulin', 98000),
    new Producteur(sim, id(), 'menuisier-nantes', 'nantes', 'menuiserie', 98000),
    new Producteur(sim, id(), 'scieur-bordeaux', 'bordeaux', 'scierie', 99000),
    new Transporteur(sim, id(), 'transport-paris', 'paris', ['porteur', 'fourgon', 'semi-remorque']),
    new Transporteur(sim, id(), 'transport-lyon', 'lyon', ['porteur', 'fourgon', 'semi-remorque']),
    new Transporteur(sim, id(), 'transport-marseille', 'marseille', ['porteur', 'fourgon', 'semi-remorque']),
    new Transporteur(sim, id(), 'transport-nantes', 'nantes', ['porteur', 'fourgon', 'semi-remorque']),
    new SpeculateurMoyenne(sim, id(), 'speculateur-lille', 'lille', ['cereales', 'farine', 'meubles', 'planches']),
    new SpeculateurMoyenne(sim, id(), 'speculateur-lyon', 'lyon', ['farine', 'meubles', 'planches', 'carburant']),
    new SpeculateurEvenements(sim, id(), 'opportuniste-lyon', 'lyon'),
    new SpeculateurEvenements(sim, id(), 'opportuniste-nantes', 'nantes'),
    new Passif(sim, id(), 'passif-lille', 'lille'),
    new Passif(sim, id(), 'passif-nice', 'marseille'),
    new Maladroit(sim, id(), 'maladroit-clermont', 'clermont-ferrand'),
  ];
  return Object.fromEntries(liste.map((r) => [r.pseudo, r]));
}

module.exports = { creerRobotsP3, produitsHaussiers, Producteur, Transporteur, SpeculateurMoyenne, SpeculateurEvenements, Maladroit };
