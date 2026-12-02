'use strict';
/*
 * Moteur de simulation à pas fixe.
 *
 * - Le temps est découpé en pas de `temps.pasMinutes` minutes, alignés sur l'horloge
 *   (avec un pas de 5 min : 12h00, 12h05, 12h10...).
 * - Un pas ne dépend que de l'état précédent et de l'heure du pas : la simulation est
 *   déterministe (l'aléatoire vient d'un générateur dont l'état est sauvegardé).
 * - Le moteur ne lit JAMAIS l'heure système : c'est l'appelant qui lui dit « avance jusqu'à t ».
 *   En production, t = l'heure réelle. En test, on lui donne t = dans 30 jours, et il calcule
 *   les 8 640 pas d'un coup, en quelques secondes.
 * - Rattrapage : si le serveur a été éteint, au démarrage on avance simplement jusqu'à
 *   maintenant, par lots (une sauvegarde après chaque lot).
 */
const argent = require('./argent');
const carnet = require('./carnet');
const ordres = require('./ordres');
const { creerProducteur, agirProducteur } = require('./producteurs');
const { creerPopulation, agirPopulation, nouveauJour, epargneReference } = require('./population');
const { heureLocale } = require('../temps-paris');
const aleatoire = require('../aleatoire');

const VERSION_ETAT = 1;

class Simulation {
  /**
   * @param regles  règles chargées (server/regles.js)
   * @param etat    état sauvegardé, ou null pour créer un nouveau monde
   * @param options { t0: instant de création si nouveau monde }
   */
  constructor(regles, etat, options = {}) {
    this.regles = regles;
    this.fuseau = regles.parametres.temps.fuseau;
    this.etat = etat || Simulation.creerMonde(regles, options.t0 ?? 0);
    if (this.etat.version !== VERSION_ETAT) throw new Error(`Version de sauvegarde inconnue (${this.etat.version})`);
    // Ce qui doit être écrit en base à la prochaine sauvegarde.
    this.aEcrire = { bougies: [], echangesJoueurs: [], journees: [] };
    // Fonctions appelées par le serveur (notifications temps réel).
    this.surEchange = null;
  }

  static creerMonde(regles, t0) {
    const etat = {
      version: VERSION_ETAT,
      creeLe: t0,
      rng: regles.parametres.monde.graine >>> 0,
      dernierPas: Math.floor(t0 / regles.pasMs) * regles.pasMs,
      nbPas: 0,
      seqOrdre: 0,
      agents: {},
      marches: {},
      flux: argent.creerGrandLivre(),
      cours: {},
    };
    for (const nom of Object.keys(regles.parametres.conjoncture || {})) if (!nom.startsWith('_')) etat.cours[nom] = 1;
    etat.flux.jour = heureLocale(etat.dernierPas, regles.parametres.temps.fuseau).date;
    for (const v of regles.villes) {
      for (const p of regles.ressources) etat.marches[ordres.cleMarche(v.id, p.id)] = carnet.creerMarche(v.id, p.id);
    }
    for (const v of regles.villes) {
      const pop = creerPopulation(regles, v);
      etat.agents[pop.id] = pop;
      argent.creer(etat, 'dotation_initiale', pop, epargneReference(regles, v));
      for (const def of regles.producteursParVille[v.id]) {
        const a = creerProducteur(regles, def);
        etat.agents[a.id] = a;
        argent.creer(etat, 'dotation_initiale', a, def.tresorerieCible);
      }
    }
    return etat;
  }

  // Contexte transmis aux fonctions du moteur.
  contexte(t, extra = {}) {
    return {
      etat: this.etat,
      regles: this.regles,
      t,
      surEchange: (e) => this._echange(e),
      bougiesFermees: this.aEcrire.bougies,
      ...extra,
    };
  }

  _echange(e) {
    for (const a of [e.acheteur, e.vendeur]) {
      if (a.type !== 'joueur') continue;
      const estAcheteur = a === e.acheteur;
      this.aEcrire.echangesJoueurs.push({
        t: e.t, compteId: a.compteId, ville: e.marche.ville, produit: e.marche.produit,
        sens: estAcheteur ? 'achat' : 'vente', quantite: e.q, prix: e.prix, taxe: estAcheteur ? e.taxeA : e.taxeV,
        contrepartie: estAcheteur ? e.vendeur.id : e.acheteur.id,
      });
    }
    if (this.surEchange) this.surEchange(e);
  }

  prochainPas() {
    return this.etat.dernierPas + this.regles.pasMs;
  }

  /** Exécute UN pas (celui qui commence à prochainPas()). */
  executerPas() {
    const regles = this.regles;
    const etat = this.etat;
    const t = this.prochainPas();
    const h = heureLocale(t, this.fuseau);

    // Changement de jour (heure de Paris) : on archive les compteurs journaliers.
    if (h.date !== etat.flux.jour) {
      const archive = argent.changerDeJour(etat, h.date);
      if (archive) this.aEcrire.journees.push(archive);
      for (const v of regles.villes) nouveauJour(etat.agents[`pop:${v.id}`]);
    }

    const ctx = this.contexte(t, { dtH: regles.parametres.temps.pasMinutes / 60, heure: h.heure, jourSemaine: h.jourSemaine });

    // Phase 0 : les cours mondiaux évoluent un peu.
    this.majConjoncture();

    // Phase 1 : habitants et PNJ retirent leurs ordres du pas précédent
    // (les ordres des joueurs, eux, restent dans les carnets).
    for (const a of Object.values(etat.agents)) {
      if (a.type !== 'joueur') ordres.annulerTousLesOrdres(etat, a);
    }

    // Phase 2 : dans chaque ville, les producteurs agissent de l'amont vers l'aval,
    // puis les habitants passent leurs ordres d'achat.
    for (const v of regles.villes) {
      for (const def of regles.producteursParVille[v.id]) agirProducteur(ctx, etat.agents[def.id], def);
      agirPopulation(ctx, etat.agents[`pop:${v.id}`]);
    }

    etat.dernierPas = t;
    etat.nbPas += 1;
    return h;
  }

  /*
   * Cours mondiaux : marche aléatoire qui revient lentement vers 1 (processus d'Ornstein-Uhlenbeck
   * sur le logarithme du cours), bornée entre min et max.
   */
  majConjoncture() {
    const conj = this.regles.parametres.conjoncture || {};
    const dtJ = this.regles.parametres.temps.pasMinutes / 1440;
    for (const [nom, c] of Object.entries(conj)) {
      if (nom.startsWith('_')) continue;
      // Tirage gaussien (méthode de Box-Muller) à partir du générateur déterministe.
      const u1 = Math.max(1e-12, aleatoire.suivant(this.etat));
      const u2 = aleatoire.suivant(this.etat);
      const gauss = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      let x = Math.log(this.etat.cours[nom] || 1);
      x += -c.rappelJour * x * dtJ + c.volatiliteJour * Math.sqrt(dtJ) * gauss;
      this.etat.cours[nom] = Math.min(c.max, Math.max(c.min, Math.exp(x)));
    }
  }

  /**
   * Avance jusqu'à l'instant t (tous les pas dont l'heure est ≤ t).
   * options.surLot(nbPasFaits) est appelée tous les `tailleLot` pas (sauvegarde, journal).
   * Retourne le nombre de pas exécutés.
   */
  avancerJusqua(t, options = {}) {
    const T = this.regles.parametres.temps;
    const tailleLot = options.tailleLot || T.tailleLotRattrapage;
    const maxMs = T.rattrapageMaxJours * 86400000;
    if (t - this.etat.dernierPas > maxMs) {
      // Coupure trop longue : on ne recalcule que les derniers jours (le reste est « sauté »).
      const nouveau = Math.floor((t - maxMs) / this.regles.pasMs) * this.regles.pasMs;
      this.etat.tempsSaute = (this.etat.tempsSaute || 0) + (nouveau - this.etat.dernierPas);
      this.etat.dernierPas = nouveau;
    }
    let n = 0;
    while (this.prochainPas() <= t) {
      this.executerPas();
      n += 1;
      if (options.surLot && n % tailleLot === 0) options.surLot(n);
    }
    if (options.surLot && n % tailleLot !== 0) options.surLot(n);
    return n;
  }

  // ---------------------------------------------------------------- Joueurs

  agentJoueur(compteId) {
    return this.etat.agents[`j:${compteId}`] || null;
  }

  creerJoueur(compteId, pseudo, villeDepart, t) {
    const id = `j:${compteId}`;
    if (this.etat.agents[id]) return this.etat.agents[id];
    const J = this.regles.parametres.joueurs;
    const agent = {
      id, type: 'joueur', compteId, pseudo, villeDepart, creeLe: t,
      argent: 0, argentEngage: 0, stocks: {}, engages: {}, ordres: {},
    };
    this.etat.agents[id] = agent;
    argent.creer(this.etat, 'capital_joueurs', agent, this.regles.parametres.argent.capitalDepartJoueur);
    for (const [p, q] of Object.entries(J.stockDepart || {})) {
      if (this.regles.ressourceParId[p]) ordres.ajouterStock(agent, villeDepart, p, q);
    }
    return agent;
  }

  /** Ordre d'un joueur (déjà validé en forme par le serveur HTTP). */
  passerOrdreJoueur(compteId, demande, t) {
    const agent = this.agentJoueur(compteId);
    if (!agent) throw new Error('Joueur inconnu.');
    const marche = this.etat.marches[ordres.cleMarche(demande.ville, demande.produit)];
    if (!marche) throw new Error('Marché inconnu.');
    // Pas d'échange avec soi-même : on refuse un ordre qui croiserait un de nos ordres.
    const enFace = demande.sens === 'achat' ? marche.ventes : marche.achats;
    const croiseSoi = enFace.some((o) => o.agent === agent.id && (demande.sens === 'achat' ? o.prix <= demande.prix : o.prix >= demande.prix));
    if (croiseSoi) throw new Error("Cet ordre croiserait un de vos propres ordres : annulez-le d'abord.");
    return ordres.placerOrdre(this.contexte(t), agent, demande);
  }

  annulerOrdreJoueur(compteId, ordreId) {
    const agent = this.agentJoueur(compteId);
    if (!agent) throw new Error('Joueur inconnu.');
    const cle = agent.ordres[ordreId];
    const o = ordres.annulerOrdre(this.etat, agent, ordreId);
    if (!o) throw new Error('Ordre introuvable (déjà exécuté ou annulé ?).');
    return { ordre: o, marche: this.etat.marches[cle] };
  }
}

module.exports = { Simulation, VERSION_ETAT };
