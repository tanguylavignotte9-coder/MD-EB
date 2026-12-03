'use strict';
/*
 * Joueurs-robots pour la simulation accélérée du jalon P2.
 *
 * Chaque robot joue comme un humain : il passe par les MÊMES actions que l'interface
 * (validées par server/actions-api.js puis exécutées par le moteur), et ne lit que ce
 * qu'un joueur peut voir (prix, offres de fret, ses propres comptes). Il « se connecte »
 * une fois par heure de jeu pour gérer son affaire.
 *
 *  1. boulanger    : boulangerie à Paris, règles d'achat de farine et de vente du pain,
 *                    ajuste ses effectifs aux ventes, ouvre une 2e boulangerie s'il prospère ;
 *  2. transporteur : un porteur et un fourgon loués, ne vit QUE de la bourse de fret ;
 *  3. speculateur  : une réserve à Paris, achète sous la moyenne, revend au-dessus ;
 *  4. passif       : fonde une entreprise et ne fait plus rien ;
 *  5. maladroit    : menuiserie à Dijon, plein effectif, prix de vente absurde, camion inutile ;
 *  6. accapareur   : joueur très riche (5 M€, argent créé pour le test et tracé comme capital
 *                    de départ) qui tente de vider le marché de la farine de Dijon.
 */
const { schemas, validerAction } = require('./actions-api');
const E = require('./moteur/entreprises');
const compta = require('./moteur/compta');
const lieux = require('./moteur/lieux');
const transport = require('./moteur/transport');
const argent = require('./moteur/argent');
const ordres = require('./moteur/ordres');
const immobilier = require('./moteur/immobilier');

const H = 3600000;

class Robot {
  constructor(sim, compteId, pseudo, ville) {
    this.sim = sim;
    this.R = sim.regles;
    this.compteId = compteId;
    this.pseudo = pseudo;
    this.table = schemas(sim.regles);
    this.erreurs = {};
    this.entreprises = [];
    sim.creerJoueur(compteId, pseudo, ville, sim.etat.dernierPas);
  }

  get etat() { return this.sim.etat; }
  get t() { return this.sim.etat.dernierPas; }
  get joueur() { return this.sim.agentJoueur(this.compteId); }

  /** Une action, exactement comme depuis le navigateur. Les refus sont comptés, pas fatals. */
  agir(action, corps = {}) {
    try {
      const { nom, params } = validerAction(this.table, { action, ...corps });
      return this.sim.action(this.compteId, nom, params, this.t);
    } catch (e) {
      const cle = `${action} : ${e.message}`;
      this.erreurs[cle] = (this.erreurs[cle] || 0) + 1;
      return null;
    }
  }

  fonder(nom, ville, capitalEuros) {
    const r = this.agir('fonderEntreprise', { nom, ville, capital: capitalEuros });
    if (r) this.entreprises.push(r.entreprise);
    return r && this.etat.agents[r.entreprise];
  }

  emplacementLibre(ville, taille) {
    return Object.values(this.etat.emplacements).filter((e) => e.ville === ville && e.taille === taille && !e.ent).sort((a, b) => a.loyerJour - b.loyerJour)[0];
  }

  /** Loue l'emplacement le moins cher et lance les travaux. */
  installer(ent, ville, type, mode = 'location') {
    const e = this.emplacementLibre(ville, this.R.siteParId[type].emplacement);
    if (!e || !this.agir('acquerirEmplacement', { entreprise: ent.id, emplacement: e.id, mode })) return null;
    const r = this.agir('construireSite', { entreprise: ent.id, emplacement: e.id, type });
    return r && this.etat.sites[r.site];
  }

  /**
   * P4 : un site neuf est un chantier qui attend ses matériaux (béton, acier, planches...).
   * Comme un joueur, le robot les achète au marché de la ville, livrés directement au chantier
   * (prix limite : 30 % au-dessus de la meilleure offre). Appelé chaque heure, avant gerer().
   */
  fournirChantiers() {
    for (const id of this.entreprises) {
      const ent = this.etat.agents[id];
      if (!ent) continue;
      for (const sid of ent.sites) {
        const s = this.etat.sites[sid];
        if (s.statut !== 'chantier') continue;
        const ouverts = ordres.ordresDuLieu(this.etat, ent, s.id);
        for (const [p, m] of Object.entries(immobilier.materiauxManquants(this.R, s))) {
          const enCommande = ouverts.filter((o) => o.produit === p).reduce((a, o) => a + o.qte, 0);
          const q = Math.ceil(m.manque - enCommande - 1e-9);
          if (q < 1) continue;
          const marche = this.etat.marches[`${s.ville}|${p}`];
          if (!marche.ventes.length) continue;
          this.agir('ordre', { entreprise: ent.id, lieu: s.id, ville: s.ville, produit: p, sens: 'achat', quantite: q, prix: Math.ceil(marche.ventes[0].prix * 1.3) / 100 });
        }
      }
    }
  }

  meilleurPrix(ville, produit, sens = 'vente') {
    const m = this.etat.marches[`${ville}|${produit}`];
    const o = sens === 'vente' ? m.ventes.find((x) => !this.entreprises.includes(x.agent)) : m.achats.find((x) => !this.entreprises.includes(x.agent));
    return o ? o.prix : m.dernierPrix;
  }

  /** Richesse = fortune personnelle + capitaux propres de ses entreprises (les entreprises liquidées ne comptent plus). */
  richesse() {
    let total = this.joueur.argent;
    for (const id of this.entreprises) {
      const ent = this.etat.agents[id];
      if (!ent) continue;
      total += ent.argent + E.valeurStocks(this.etat, ent) + E.immobilisations(this.etat, ent).net;
    }
    return total;
  }

  bilan() {
    return this.entreprises.filter((id) => this.etat.agents[id]).map((id) => {
      const ent = this.etat.agents[id];
      const stocks = E.valeurStocks(this.etat, ent);
      return { id, nom: ent.nom, statut: ent.statut, tresorerie: ent.argent, stocks, immobilisations: E.immobilisations(this.etat, ent).net, resultat: compta.resultatCumule(ent, stocks), capital: ent.compta.capital, dividendes: ent.compta.dividendes };
    });
  }

  gerer() {}
}

// ------------------------------------------------------------------ 1. Boulanger

class Boulanger extends Robot {
  constructor(sim) {
    super(sim, 9001, 'robot-boulanger', 'paris');
    this.ent = this.fonder('Robot Boulangeries', 'paris', 95000);
    this.boulangeries = [];
    this.ouvrir('paris');
  }

  ouvrir(ville) {
    const s = this.installer(this.ent, ville, 'boulangerie');
    if (s) this.boulangeries.push({ id: s.id, ville, regles: false, effectif: 8, venduHier: 0 });
  }

  gerer(heure) {
    for (const b of this.boulangeries) {
      const s = this.etat.sites[b.id];
      if (s.statut !== 'actif') continue;
      const farine = this.meilleurPrix(b.ville, 'farine');
      if (!b.regles) {
        this.agir('employes', { site: s.id, nombre: b.effectif });
        this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: 'farine', lieu: s.id, prix: Math.round(farine * 1.08) / 100, stockCible: 40 });
        // Prix plancher : coût complet approximatif (farine + salaires + énergie + loyer) d'un kg.
        this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: 'pain', lieu: s.id, prix: 2.2, stockMin: 0, mode: 'aligne' });
        b.regles = true;
      }
      // Gestion quotidienne à 23 h : effectif ajusté à ce qui se vend ; prix d'achat de la farine suivi.
      if (heure % 24 === 23) {
        const regleAchat = this.ent.regles.find((r) => r.type === 'achat' && r.lieu === s.id);
        if (regleAchat && Math.abs(regleAchat.prix - farine * 1.08) > farine * 0.05) {
          this.agir('supprimerRegle', { entreprise: this.ent.id, regle: regleAchat.id });
          this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: 'farine', lieu: s.id, prix: Math.round(farine * 1.08) / 100, stockCible: 40 });
        }
        const capJour = (this.R.siteParId.boulangerie.capaciteJour * s.employes) / 12;
        const invendu = lieux.stock(s, 'pain');
        if (invendu > capJour * 0.25 && s.employes > 2) b.effectif = s.employes - 1;
        else if (invendu < capJour * 0.05 && s.employes < 12) b.effectif = s.employes + 1;
        if (b.effectif !== s.employes) this.agir('employes', { site: s.id, nombre: b.effectif });
      }
    }
    // Croissance : une 2e boulangerie quand la trésorerie le permet ; dividendes le dimanche.
    if (heure % 24 === 12 && this.boulangeries.length < 2 && this.ent.argent > 9000000 && heure > 5 * 24) this.ouvrir('lyon');
    if (heure % (24 * 7) === 20 && this.ent.argent > 6000000) this.agir('dividende', { entreprise: this.ent.id, montant: Math.floor((this.ent.argent - 5000000) / 200) });
  }
}

// ------------------------------------------------------------------ 2. Transporteur

class Transporteur extends Robot {
  constructor(sim) {
    super(sim, 9002, 'robot-transporteur', 'paris');
    this.ent = this.fonder('Robot Transports', 'paris', 90000);
    this.attente = {};
    this.missions = 0;
    for (const type of ['porteur', 'fourgon', 'semi-remorque']) this.agir('acquerirVehicule', { entreprise: this.ent.id, type, mode: 'location', ville: 'paris' });
  }

  gerer() {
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
        // Retour à vide compté pour moitié : il y aura peut-être une offre dans l'autre sens.
        const marge = o.remuneration - e.total * 1.5;
        const parHeure = marge / e.duree.heures;
        if (marge > 0 && (!meilleure || parHeure > meilleure.parHeure)) meilleure = { o, parHeure };
      }
      if (meilleure) {
        if (this.agir('accepterFret', { offre: meilleure.o.id, vehicule: v.id, partir: true })) { this.missions += 1; this.attente[v.id] = 0; }
        continue;
      }
      // Rien d'intéressant ici depuis 6 h : on va là où il y a des offres (au plus 500 km).
      this.attente[v.id] = (this.attente[v.id] || 0) + 1;
      if (this.attente[v.id] >= 6) {
        const parVille = {};
        for (const o of offres) if (convient(o) && this.R.distances[v.ville][o.origine] <= 500 && o.origine !== v.ville) parVille[o.origine] = (parVille[o.origine] || 0) + o.remuneration;
        const cible = Object.entries(parVille).sort((a, b) => b[1] - a[1])[0];
        if (cible && this.agir('partir', { vehicule: v.id, vers: cible[0] })) this.attente[v.id] = 0;
      }
    }
  }
}

// ------------------------------------------------------------------ 3. Spéculateur

class Speculateur extends Robot {
  constructor(sim) {
    super(sim, 9003, 'robot-speculateur', 'paris');
    this.ent = this.fonder('Robot Négoce', 'paris', 90000);
    this.site = this.installer(this.ent, 'paris', 'reserve');
    this.historique = { cereales: [], farine: [], meubles: [], planches: [] };
  }

  gerer(heure) {
    for (const [p, h] of Object.entries(this.historique)) {
      const prix = this.etat.marches[`paris|${p}`].dernierPrix;
      if (prix) h.push(prix);
      if (h.length > 72) h.shift();
    }
    if (!this.site || this.site.statut !== 'actif' || heure % 6 !== 0 || heure < 48) return;
    // Toutes les 6 h : on remplace les règles par de nouvelles, calées sur la moyenne des 72 dernières heures.
    for (const r of [...this.ent.regles]) this.agir('supprimerRegle', { entreprise: this.ent.id, regle: r.id });
    const budget = Math.max(0, this.ent.argent) / 4;
    for (const [p, h] of Object.entries(this.historique)) {
      const moyenne = h.reduce((a, b) => a + b, 0) / h.length;
      const cible = Math.floor(Math.min(budget / moyenne, lieux.quantiteQuiTient(this.R, this.site, p) / 4));
      if (cible >= 1) this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: p, lieu: this.site.id, prix: Math.max(0.01, Math.floor(moyenne * 0.96) / 100), stockCible: cible });
      const cout = lieux.coutMoyen(this.site, p);
      const plancher = Math.max(moyenne * 1.03, cout * 1.04);
      if (lieux.stock(this.site, p) >= 1) this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: p, lieu: this.site.id, prix: Math.ceil(plancher) / 100, stockMin: 0, mode: 'aligne' });
    }
  }
}

// ------------------------------------------------------------------ 4. Passif

class Passif extends Robot {
  constructor(sim) {
    super(sim, 9004, 'robot-passif', 'lyon');
    this.ent = this.fonder('Robot Dormant', 'lyon', 50000);
  }
}

// ------------------------------------------------------------------ 5. Maladroit

class Maladroit extends Robot {
  constructor(sim) {
    super(sim, 9005, 'robot-maladroit', 'dijon');
    this.ent = this.fonder('Robot Catastrophe', 'dijon', 95000);
    this.site = this.installer(this.ent, 'dijon', 'menuiserie');
    this.agir('acquerirVehicule', { entreprise: this.ent.id, type: 'semi-remorque', mode: 'location', ville: 'dijon' });
    this.pret = false;
  }

  gerer() {
    if (this.pret || !this.site || this.site.statut !== 'actif') return;
    this.agir('employes', { site: this.site.id, nombre: 15 });
    const planches = this.meilleurPrix('dijon', 'planches');
    this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'achat', produit: 'planches', lieu: this.site.id, prix: Math.round(planches * 1.5) / 100, stockCible: 40 });
    // Erreur : prix de vente fixe 2,5 fois trop haut, personne n'achètera.
    const meubles = this.meilleurPrix('dijon', 'meubles');
    this.agir('ajouterRegle', { entreprise: this.ent.id, type: 'vente', produit: 'meubles', lieu: this.site.id, prix: Math.round(meubles * 2.5) / 100, stockMin: 0, mode: 'fixe' });
    this.pret = true;
  }
}

// ------------------------------------------------------------------ 6. Accapareur (joueur très riche)

class Accapareur extends Robot {
  constructor(sim) {
    super(sim, 9006, 'robot-accapareur', 'dijon');
    // Fortune exceptionnelle pour le test, créée comme un capital de départ (donc tracée).
    argent.creer(sim.etat, 'capital_joueurs', this.joueur, 500000000);
    this.joueur.capitalRecu += 500000000;
    // Trois entreprises (le maximum) pour essayer de contourner le plafond anti-accaparement.
    this.sites = [];
    for (let i = 1; i <= 3; i++) {
      const ent = this.fonder(`Robot Monopole ${i}`, 'dijon', 1500000);
      if (!ent) continue;
      const s = this.installer(ent, 'dijon', 'entrepot', 'achat');
      if (s) this.sites.push({ ent, s, regle: false });
    }
  }

  gerer(heure) {
    // Les 15 premiers jours : tout acheter, à n'importe quel prix (10 × le cours), sans jamais revendre.
    // Ensuite : tout revendre d'un coup.
    for (const x of this.sites) {
      if (x.s.statut !== 'actif') continue;
      if (!x.regle && heure < 15 * 24) {
        const prix = this.meilleurPrix('dijon', 'farine');
        this.agir('ajouterRegle', { entreprise: x.ent.id, type: 'achat', produit: 'farine', lieu: x.s.id, prix: Math.round(prix * 10) / 100, stockCible: 1000000 });
        x.regle = true;
      }
      if (heure === 15 * 24) {
        for (const r of [...x.ent.regles]) this.agir('supprimerRegle', { entreprise: x.ent.id, regle: r.id });
        this.agir('ajouterRegle', { entreprise: x.ent.id, type: 'vente', produit: 'farine', lieu: x.s.id, prix: 0.5, stockMin: 0, mode: 'aligne' });
      }
    }
  }
}

function creerRobots(sim) {
  return {
    boulanger: new Boulanger(sim),
    transporteur: new Transporteur(sim),
    speculateur: new Speculateur(sim),
    passif: new Passif(sim),
    maladroit: new Maladroit(sim),
    accapareur: new Accapareur(sim),
  };
}

/**
 * Simulation accélérée avec les robots : N jours de jeu calculés d'un coup.
 * Les robots gèrent leurs affaires une fois par heure de jeu ; on relève chaque jour à minuit
 * la richesse de chacun, quelques prix, la masse monétaire, le coût du calcul et de la sauvegarde.
 *
 * @param options.robots  false pour un monde témoin sans robot (même graine, même monde)
 * @param options.stockage  un Stockage (':memory:') pour mesurer le coût de la sauvegarde
 */
function simulerAvecRobots(regles, jours, options = {}) {
  const { Simulation } = require('./moteur/simulation');
  const t0 = options.t0 || Date.UTC(2026, 0, 4, 23, 0);
  const sim = new Simulation(regles, null, { t0 });
  const robots = options.robots === false ? {} : creerRobots(sim);
  const suivis = options.prix || [['paris', 'pain'], ['paris', 'farine'], ['lyon', 'pain'], ['dijon', 'farine'], ['dijon', 'pain'], ['dijon', 'meubles'], ['paris', 'carburant']];
  const releves = [];
  const temps = { pasMs: 0, pas: 0, pasMax: 0, robotsMs: 0, sauvegardeMs: 0, sauvegardes: 0, octets: 0 };
  const releverJour = (jour) => {
    const etat = sim.etat;
    const masse = argent.masseMonetaire(etat);
    let somme = 0;
    for (const a of Object.values(etat.agents)) somme += a.argent;
    const r = {
      jour, masse, soldeTheorique: argent.soldeTheorique(etat), sommeComptes: somme,
      prix: Object.fromEntries(suivis.map(([v, p]) => [`${v}|${p}`, etat.marches[`${v}|${p}`].dernierPrix])),
      satisfaction: Object.fromEntries(regles.villes.map((v) => [v.id, { ...etat.agents[`pop:${v.id}`].satisfaction }])),
      robots: {}, controles: [],
    };
    for (const [nom, rb] of Object.entries(robots)) {
      r.robots[nom] = { richesse: rb.richesse(), fortune: rb.joueur.argent, entreprises: rb.bilan() };
      for (const id of rb.entreprises) {
        const ent = etat.agents[id];
        if (!ent) continue; // liquidée (depuis P3)
        const stocks = E.valeurStocks(etat, ent);
        const actif = E.immobilisations(etat, ent).net + stocks + ent.argent;
        const passif = ent.compta.capital - ent.compta.dividendes + compta.resultatCumule(ent, stocks);
        if (compta.tresorerieTheorique(ent) !== ent.argent) r.controles.push(`${ent.nom} : trésorerie ≠ écritures`);
        if (Math.abs(actif - passif) >= 1) r.controles.push(`${ent.nom} : bilan déséquilibré de ${actif - passif} c`);
      }
    }
    return r;
  };
  releves.push(releverJour(0));
  const debut = Date.now();
  for (let heure = 1; heure <= jours * 24; heure++) {
    const avant = sim.mesure.ms;
    const nAvant = sim.mesure.pas;
    sim.avancerJusqua(t0 + heure * H, { tailleLot: 1e9 });
    temps.pasMs += sim.mesure.ms - avant;
    temps.pas += sim.mesure.pas - nAvant;
    const d0 = process.hrtime.bigint();
    for (const rb of Object.values(robots)) { rb.fournirChantiers(); rb.gerer(heure); }
    temps.robotsMs += Number(process.hrtime.bigint() - d0) / 1e6;
    if (options.stockage && heure % 6 === 0) {
      const s0 = process.hrtime.bigint();
      options.stockage.sauverSimulation(sim);
      temps.sauvegardeMs += Number(process.hrtime.bigint() - s0) / 1e6;
      temps.sauvegardes += 1;
      temps.octets = options.stockage.mesure.octets;
    }
    if (heure % 24 === 0) releves.push(releverJour(heure / 24));
  }
  temps.pasMax = sim.mesure.max;
  return { sim, robots, releves, temps, dureeMs: Date.now() - debut };
}

module.exports = { creerRobots, Robot, simulerAvecRobots };
