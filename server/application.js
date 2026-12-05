'use strict';
/*
 * L'application complète : assemble les règles, la base, la simulation, les comptes,
 * le wiki, le serveur HTTP et le temps réel.
 *
 * Tout ce qui dépend du « monde extérieur » est injecté, pour pouvoir tout tester vite :
 *   - horloge : { maintenant() } → l'heure réelle en production, une heure factice en test ;
 *   - stockage : un fichier SQLite en production, ':memory:' en test.
 *
 * Fonctionnement en production (sobre) :
 *   - au démarrage, on rattrape le temps écoulé depuis le dernier pas (par lots) ;
 *   - ensuite, UNE minuterie se réveille à l'heure exacte du prochain pas (toutes les 5 min),
 *     calcule le pas, sauvegarde, prévient les navigateurs, et se rendort.
 *   - entre deux pas, le serveur ne fait rien tant que personne ne joue.
 *   - une fois par jour (heure des sauvegardes) : sauvegarde, puis compactage de l'historique ;
 *     le dimanche, la base est réorganisée (VACUUM) pour récupérer la place.
 */
const path = require('node:path');
const { Simulation } = require('./moteur/simulation');
const { Comptes } = require('./comptes');
const { Indicateurs } = require('./indicateurs');
const { VuesEntreprises } = require('./vues-entreprises');
const { Wiki } = require('./wiki');
const { TempsReel } = require('./temps-reel');
const { creerServeurHttp } = require('./serveur-http');
const { heureLocale } = require('./temps-paris');
const sauvegardes = require('./sauvegardes');
const { euros } = require('./explication');
const { Social } = require('./social');
const { VuesPnj } = require('./vues-pnj');
const { Administration } = require('./administration');

const HORLOGE_REELLE = { maintenant: () => Date.now() };

class Application {
  constructor({ regles, stockage, horloge = HORLOGE_REELLE, dossierSauvegardes = null, journal = console.log }) {
    this.regles = regles;
    this.stockage = stockage;
    this.horloge = horloge;
    this.dossierSauvegardes = dossierSauvegardes;
    this.journal = journal;
    this.minuterie = null;
  }

  /** Charge (ou crée) le monde et rattrape le temps perdu. */
  demarrer() {
    const t = this.horloge.maintenant();
    const etat = this.stockage.chargerEtat();
    if (etat) {
      this.simulation = new Simulation(this.regles, etat);
      this.journal(`Partie chargée. Dernier pas : ${heureLocale(etat.dernierPas, this.regles.parametres.temps.fuseau).texte}.`);
    } else {
      this.simulation = new Simulation(this.regles, null, { t0: t });
      this.journal('Nouveau monde créé.');
      this.stockage.sauverSimulation(this.simulation);
    }
    this.rattraper();

    this.comptes = new Comptes(this.stockage, this.regles);
    this.indicateurs = new Indicateurs(this);
    this.vues = new VuesEntreprises(this);
    this.wiki = new Wiki(this.regles);
    this.social = new Social(this);
    this.vuesPnj = new VuesPnj(this);
    this.administration = new Administration(this);
    this.tempsReel = new TempsReel({
      authentifier: (req) => this.compteDeRequete(req),
      limiteur: this.regles.parametres.securite.connexionsTempsReelMaxParIp,
      horloge: this.horloge,
      journal: this.journal,
    });
    this.tempsReel.surChangement = () => this.tempsReel.diffuser({ type: 'connectes', pseudos: this.tempsReel.connectes() });
    this.serveur = creerServeurHttp(this);
    return this;
  }

  /** Rattrapage : calcule tous les pas manqués depuis la dernière sauvegarde. */
  rattraper() {
    const t = this.horloge.maintenant();
    const sim = this.simulation;
    const enRetard = Math.floor((t - sim.etat.dernierPas) / this.regles.pasMs);
    if (enRetard <= 0) return 0;
    const debut = Date.now();
    if (enRetard > 12) this.journal(`Rattrapage de ${enRetard} pas (${(enRetard * this.regles.parametres.temps.pasMinutes / 60).toFixed(1)} h de jeu)...`);
    const n = sim.avancerJusqua(t, {
      surLot: (fait) => {
        this.stockage.sauverSimulation(sim);
        if (enRetard > 12) this.journal(`  ... ${fait} / ${enRetard} pas`);
      },
    });
    if (enRetard > 12) this.journal(`Rattrapage terminé en ${((Date.now() - debut) / 1000).toFixed(1)} s.`);
    return n;
  }

  connectes() {
    return this.tempsReel ? this.tempsReel.connectes() : [];
  }

  /** Enregistre l'état (après chaque action d'un joueur et chaque pas) et envoie les notifications. */
  sauver() {
    const notifs = this.stockage.sauverSimulation(this.simulation);
    if (this.tempsReel) {
      for (const n of notifs) this.tempsReel.envoyerA(n.compteId, { type: 'notification', id: n.id, texte: n.texte, lien: n.lien, notifType: n.type });
      // Nouveaux articles du journal : poussés à tous les navigateurs ouverts.
      for (const a of this.stockage.actusEcrites || []) this.tempsReel.diffuser({ type: 'actu', actu: a });
    }
  }

  notifierMarche(ville, produit) {
    const m = this.simulation.etat.marches[`${ville}|${produit}`];
    this.tempsReel.diffuser({ type: 'marche', ville, produit, prix: m.dernierPrix === null ? null : euros(m.dernierPrix) });
  }

  /** Calcule les pas en retard, sauvegarde, prévient les navigateurs. */
  tic() {
    const n = this.simulation.avancerJusqua(this.horloge.maintenant());
    if (n === 0) return 0;
    this.sauver();
    this.sauvegardeQuotidienne();
    const prix = {};
    for (const [cle, m] of Object.entries(this.simulation.etat.marches)) prix[cle] = m.dernierPrix === null ? null : euros(m.dernierPrix);
    this.tempsReel.diffuser({ type: 'pas', t: this.simulation.etat.dernierPas, prochainPas: this.simulation.prochainPas(), prix });
    return n;
  }

  // Minuterie : se réveille juste après l'heure du prochain pas.
  planifier() {
    const attente = Math.max(1000, this.simulation.prochainPas() - this.horloge.maintenant() + 200);
    this.minuterie = setTimeout(() => {
      try {
        this.tic();
      } catch (e) {
        this.journal(`ERREUR pendant un pas de simulation : ${e.stack || e}`);
      }
      this.planifier();
    }, attente);
  }

  sauvegarderMaintenant(suffixe = '') {
    if (!this.dossierSauvegardes) throw new Error('Pas de dossier de sauvegarde configuré.');
    const h = heureLocale(this.horloge.maintenant(), this.regles.parametres.temps.fuseau);
    const chemin = sauvegardes.sauvegarder(this.stockage, this.dossierSauvegardes, h, this.regles.parametres.sauvegardes.nombreAGarder, suffixe);
    this.journal(`Sauvegarde créée : ${path.basename(chemin)}`);
    return chemin;
  }

  sauvegardeQuotidienne() {
    const h = heureLocale(this.horloge.maintenant(), this.regles.parametres.temps.fuseau);
    const etat = this.simulation.etat;
    if (h.heure >= this.regles.parametres.sauvegardes.heureLocale && etat.derniereSauvegardeQuotidienne !== h.date) {
      etat.derniereSauvegardeQuotidienne = h.date;
      this.stockage.purgerNotifications(this.regles.parametres.entreprises.notificationsGardees);
      this.sauver();
      if (this.dossierSauvegardes) this.sauvegarderMaintenant();
      // Après la sauvegarde (qui garde tout le détail de la veille) : compactage de l'historique.
      this.compacter();
      if (h.jourSemaine === 6) this.stockage.vacuum();
    }
  }

  /** Compactage de l'historique (voir Stockage.compacter et parametres.historique). */
  compacter(t = this.horloge.maintenant()) {
    const fuseau = this.regles.parametres.temps.fuseau;
    const jourDe = (x) => heureLocale(x, fuseau).date;
    // Minuit (heure de Paris) du jour de x : on recule de l'heure et des minutes locales.
    const debutJour = (x) => {
      const h = heureLocale(x, fuseau);
      return Math.floor(x / 60000) * 60000 - (h.heure * 60 + h.minute) * 60000;
    };
    const debut = Date.now();
    const res = this.stockage.compacter(this.regles.parametres.historique, t, jourDe, debutJour);
    const total = Object.values(res).reduce((a, b) => a + b, 0);
    if (total > 0) this.journal(`Compactage de l'historique : ${total} ligne(s) résumée(s) ou effacée(s) en ${Date.now() - debut} ms.`);
    return res;
  }

  /** Recharge la simulation depuis la base (après une restauration ou une remise à zéro). */
  recharger() {
    this.simulation = new Simulation(this.regles, this.stockage.chargerEtat());
    this.rattraper();
    if (this.tempsReel) this.tempsReel.diffuser({ type: 'recharger' });
  }

  /** Restaure une sauvegarde sans arrêter le serveur. */
  restaurer(fichier) {
    // On écrit d'abord ce qui est en attente, pour que rien ne se mélange.
    this.sauver();
    this.stockage.restaurerDepuis(fichier);
    this.recharger();
  }

  /**
   * Remise à zéro du monde : sauvegarde automatique, palmarès archivé, puis un monde neuf avec
   * les mêmes conditions de départ pour tous les joueurs inscrits (même capital, même ville de
   * départ qu'avant). Les comptes, les messages, le palmarès et les réglages de l'administrateur
   * sont gardés.
   */
  reinitialiserMonde(t = this.horloge.maintenant()) {
    const ancien = this.simulation.etat;
    const fichier = this.dossierSauvegardes ? path.basename(this.sauvegarderMaintenant('avantreset')) : null;
    const partie = Number(this.stockage.lireMeta('partie') || 1);
    this.stockage.archiverPalmares(partie, ancien.creeLe, t, this.social.podiumFinal());
    const villes = {};
    for (const a of Object.values(ancien.agents)) if (a.type === 'joueur') villes[a.compteId] = a.villeDepart;
    const sim = new Simulation(this.regles, null, { t0: t });
    sim.etat.reglages = { ...ancien.reglages };
    if (ancien.conditionsDepart) sim.etat.conditionsDepart = { ...ancien.conditionsDepart };
    this.stockage.viderMonde();
    this.simulation = new Simulation(this.regles, sim.etat);
    const defaut = this.regles.parametres.joueurs.villeDepartDefaut;
    for (const c of this.stockage.listeComptes()) {
      const ville = this.regles.villeParId[villes[c.id]] ? villes[c.id] : defaut;
      this.simulation.creerJoueur(c.id, c.pseudo, ville, t);
    }
    this.stockage.ecrireMeta('partie', partie + 1);
    this.simulation.contexte(t).actu({ type: 'annonce', titre: `Nouvelle partie (n°${partie + 1})`, texte: 'Le monde repart de zéro. Chacun reçoit le même capital de départ. Le palmarès de la partie précédente est gardé dans le classement.', lien: '#/classement' });
    this.sauver();
    if (this.tempsReel) this.tempsReel.diffuser({ type: 'recharger' });
    return { partie: partie + 1, sauvegarde: fichier };
  }

  ecouter(port, hote) {
    return new Promise((resoudre, rejeter) => {
      this.serveur.once('error', rejeter);
      this.serveur.listen(port, hote, () => {
        this.planifier();
        resoudre(this.serveur.address());
      });
    });
  }

  /** Arrêt propre : dernière sauvegarde, fermeture de tout. */
  async arreter() {
    if (this.minuterie) clearTimeout(this.minuterie);
    this.minuterie = null;
    if (this.tempsReel) this.tempsReel.fermer();
    if (this.serveur) {
      this.serveur.closeAllConnections?.();
      await new Promise((r) => this.serveur.close(() => r()));
    }
    if (this.simulation) this.sauver();
    this.stockage.fermer();
  }
}

module.exports = { Application, HORLOGE_REELLE };
