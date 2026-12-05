'use strict';
/*
 * Joueurs-robots — la BASE commune à tous les robots (classe Robot).
 *
 * Un robot joue comme un humain : il passe par les MÊMES actions que l'interface (validées par
 * server/actions-api.js puis exécutées par le moteur), ne lit que ce qu'un joueur peut voir (prix,
 * carnets, offres de fret, journal économique, fiches du wiki, ses propres comptes) et « se connecte »
 * une fois par heure de jeu (gerer). Les robots servent au banc d'équilibrage (server/banc/) et aux tests ;
 * ils ne jouent jamais dans une vraie partie.
 *
 * Les autres fichiers de ce dossier :
 *   metiers.js    les métiers (stratégies) : producteur, transporteur, spéculateurs, passif, maladroit ;
 *   standard.js   la composition des 20 robots standard du banc, et l'entretien de leurs sites ;
 *   grille.js     la composition de la grille de robots du banc (métiers × villes) ;
 *   essai.js      six robots aux comportements extrêmes et une simulation courte, pour test/robots.test.js.
 */
const { schemas, validerAction } = require('../actions-api');
const E = require('../moteur/entreprises');
const compta = require('../moteur/compta');
const ordres = require('../moteur/ordres');
const immobilier = require('../moteur/immobilier');
const { EPS } = require('../constantes');

// Réglage du robot (pas une règle du jeu) : les matériaux d'un chantier sont achetés jusqu'à
// 1,3 × la meilleure offre du marché, pour être servis vite.
const SURENCHERE_MATERIAUX_CHANTIER = 1.3;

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
          const q = Math.ceil(m.manque - enCommande - EPS);
          if (q < 1) continue;
          const marche = this.etat.marches[`${s.ville}|${p}`];
          if (!marche.ventes.length) continue;
          this.agir('ordre', { entreprise: ent.id, lieu: s.id, ville: s.ville, produit: p, sens: 'achat', quantite: q, prix: Math.ceil(marche.ventes[0].prix * SURENCHERE_MATERIAUX_CHANTIER) / 100 });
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

module.exports = { Robot };
