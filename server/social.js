'use strict';
/*
 * Le côté social de la partie : classement, profils publics des entreprises, palmarès des
 * parties précédentes et messagerie entre joueurs.
 *
 * Compétition purement économique : un profil public ne montre jamais de donnée confidentielle
 * (ni trésorerie, ni stocks, ni prix, ni règles automatiques) ; le classement ne montre que des
 * totaux.
 */
const { explique, ligne, euros } = require('./explication');
const E = require('./moteur/entreprises');
const valorisation = require('./moteur/valorisation');
const S = require('./securite');
const { J } = require('./constantes');


// Les catégories du classement. valeur(x) lit la ligne calculée pour un joueur.
const CATEGORIES = [
  { id: 'patrimoine', nom: 'Patrimoine', unite: '€', explication: "Fortune personnelle + trésorerie, stocks (au prix de marché prudent) et biens (valeur nette) de vos entreprises." },
  { id: 'progression', nom: 'Rendement', unite: '%', explication: 'Patrimoine ÷ capital de départ reçu − 1 : ce que vous avez fait de votre mise.' },
  { id: 'ca', nom: "Chiffre d'affaires (30 j)", unite: '€', explication: "Ventes de marchandises + prestations de transport de toutes vos entreprises, sur les 30 derniers jours clos." },
  { id: 'resultat', nom: 'Résultat (30 j)', unite: '€', explication: 'Somme des résultats quotidiens de vos entreprises sur les 30 derniers jours clos (produits − charges − amortissements + variation des stocks).' },
  { id: 'fret', nom: 'Plus grand transporteur (30 j)', unite: '€', explication: 'Prestations de transport (bourse de fret) livrées par vos véhicules sur les 30 derniers jours clos.' },
];

class Social {
  constructor(app) {
    this.app = app;
    const M = app.regles.parametres.messages;
    this.limites = { minute: new S.Limiteur(M.parMinute, 60000), jour: new S.Limiteur(M.parJour, J) };
  }

  get regles() { return this.app.regles; }
  get etat() { return this.app.simulation.etat; }

  // --------------------------------------------------------------- Classement

  /** Chiffres de chaque joueur (mêmes formules pour tous). */
  lignes() {
    const R = this.regles;
    const res = [];
    for (const j of Object.values(this.etat.agents)) {
      if (j.type !== 'joueur') continue;
      const p = valorisation.patrimoine(this.etat, R, j);
      let ca = 0;
      let resultat = 0;
      let fret = 0;
      for (const ent of E.entreprisesDe(this.etat, j.compteId)) {
        for (const h of ent.historique || []) { ca += h.ca; resultat += h.res; fret += h.fret; }
      }
      res.push({
        compteId: j.compteId, pseudo: j.pseudo, patrimoine: p.total, ca, resultat, fret,
        progression: j.capitalRecu > 0 ? p.total / j.capitalRecu - 1 : 0, entreprises: p.parEntreprise.map((x) => x.ent.id),
      });
    }
    return res;
  }

  classement(compteId) {
    const lignes = this.lignes();
    const categories = CATEGORIES.map((c) => {
      const tri = [...lignes].sort((a, b) => b[c.id] - a[c.id] || a.pseudo.localeCompare(b.pseudo, 'fr'));
      return {
        id: c.id, nom: c.nom,
        aide: explique(null, '', [ligne(c.explication), ligne('Seuls les joueurs sont classés ici ; toutes les entreprises le sont par chiffre d\'affaires dans la liste d\'à côté.')], 'le-classement', c.nom),
        rangs: tri.map((x, i) => ({
          rang: i + 1, pseudo: x.pseudo, moi: x.compteId === compteId, entreprises: x.entreprises,
          valeur: c.unite === '%' ? Math.round(x[c.id] * 1000) / 10 : euros(x[c.id]), unite: c.unite,
        })),
      };
    });
    // Toutes les entreprises (celles des joueurs et les autres), par chiffre d'affaires des 30 derniers jours :
    // pour voir qui occupe quel marché. Même mesure pour tous (ventes + prestations de transport).
    const R = this.regles;
    const entreprises = [
      ...this.etat.idsEntreprises.map((id) => this.etat.agents[id]).map((ent) => ({
        id: ent.id, nom: ent.nom, joueur: !ent.concurrent, dirigeant: this.dirigeant(ent), lien: `#/classement/profil/${ent.id}`,
        ca: euros((ent.historique || []).reduce((s, h) => s + h.ca, 0)),
      })),
      ...Object.values(this.etat.societes.liste).filter((soc) => soc.statut === 'active').map((soc) => ({
        id: soc.id, nom: soc.nom, joueur: false, dirigeant: `${soc.dirigeant} (${R.villeParId[soc.ville].nom})`, lien: `#/annuaire/${soc.id}`,
        ca: euros((soc.ca30 || []).reduce((s, x) => s + x, 0)),
      })),
    ].sort((a, b) => b.ca - a.ca || a.nom.localeCompare(b.nom, 'fr')).slice(0, 50);
    return { categories, entreprises, palmares: this.app.stockage.palmares() };
  }

  /** Podium de fin de partie, archivé dans le palmarès avant une remise à zéro. */
  podiumFinal() {
    const lignes = this.lignes();
    const res = {};
    for (const c of CATEGORIES) {
      res[c.id] = [...lignes].sort((a, b) => b[c.id] - a[c.id]).slice(0, 5).map((x) => ({
        pseudo: x.pseudo, valeur: c.unite === '%' ? Math.round(x[c.id] * 1000) / 10 : euros(x[c.id]), unite: c.unite,
      }));
    }
    return { categories: CATEGORIES.map((c) => ({ id: c.id, nom: c.nom })), podiums: res, joueurs: lignes.length };
  }

  // -------------------------------------------------------- Profils publics

  dirigeant(ent) {
    if (ent.concurrent) return `Investisseurs de ${this.regles.villeParId[ent.siege].nom}`;
    const j = this.etat.agents[`j:${ent.compteId}`];
    return j ? j.pseudo : '?';
  }

  /** Profil public d'une entreprise : rien de confidentiel. */
  profil(id, t) {
    const R = this.regles;
    const ent = E.entreprise(this.etat, id);
    if (!ent) return null;
    const sites = ent.sites.map((s) => this.etat.sites[s]);
    const secteurs = [...new Set(sites.map((s) => R.siteParId[s.type].nom))];
    if (ent.vehicules.length) secteurs.push('Transport');
    const effectif = sites.reduce((n, s) => n + s.employes, 0) + ent.vehicules.length;
    const villes = [...new Set([...sites.map((s) => s.ville), ...ent.vehicules.map((v) => this.etat.vehicules[v].villeAttache)])];
    return {
      id: ent.id, nom: ent.nom, joueur: !ent.concurrent, dirigeant: this.dirigeant(ent),
      siege: R.villeParId[ent.siege].nom, secteurs,
      taille: explique(effectif, 'personnes', [
        ligne('Sites', sites.length), ligne('Véhicules', ent.vehicules.length),
        ligne('Employés des sites + chauffeurs', effectif, 'personnes'),
      ], 'le-classement', `Taille — ${ent.nom}`),
      villes: villes.map((v) => R.villeParId[v].nom),
      anciennete: Math.floor((t - ent.creeLe) / J),
      statut: ent.statut === 'active' ? 'En activité' : ent.statut === 'cessation' ? "En cessation d'activité" : 'En liquidation',
    };
  }

  /** Annuaire : toutes les entreprises du monde (profils courts). */
  annuaire(t) {
    return this.etat.idsEntreprises.map((id) => this.profil(id, t)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  }

  // --------------------------------------------------------------- Messagerie

  /**
   * Envoie un message. vers = pseudo du destinataire, ou null pour le canal général.
   * Limites (parametres.messages) : longueur, nombre par minute et par jour.
   */
  envoyer(compte, vers, texte, t) {
    const M = this.regles.parametres.messages;
    if (typeof texte !== 'string') throw new S.ErreurValidation('Message vide.');
    // Pas de caractères de contrôle (sauf retour à la ligne), espaces compactés. Le navigateur
    // affiche le texte tel quel (jamais interprété comme du HTML).
    const propre = texte.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (!propre) throw new S.ErreurValidation('Message vide.');
    if (propre.length > M.longueurMax) throw new S.ErreurValidation(`Message trop long (${M.longueurMax} caractères au plus).`);
    let dest = null;
    if (vers !== null && vers !== undefined && vers !== '') {
      const c = typeof vers === 'string' && vers.length <= 40 ? this.app.stockage.compteParPseudo(vers) : null;
      if (!c) throw new S.ErreurValidation('Destinataire inconnu.');
      if (c.id === compte.id) throw new S.ErreurValidation('Vous ne pouvez pas vous écrire à vous-même.');
      dest = c;
    }
    if (!this.limites.minute.autorise(compte.id, t) || !this.limites.jour.autorise(compte.id, t)) {
      const e = new Error(`Doucement : au plus ${M.parMinute} messages par minute et ${M.parJour} par jour.`);
      e.statut = 429;
      throw e;
    }
    this.limites.minute.compter(compte.id, t);
    this.limites.jour.compter(compte.id, t);
    const id = this.app.stockage.ecrireMessage(t, compte.id, dest ? dest.id : null, propre);
    const message = { type: 'message', id, t, de: compte.pseudo, vers: dest ? dest.pseudo : null, texte: propre };
    if (this.app.tempsReel) {
      if (dest) { this.app.tempsReel.envoyerA(dest.id, message); this.app.tempsReel.envoyerA(compte.id, message); }
      else this.app.tempsReel.diffuser(message);
    }
    return { id };
  }

  messagerie(compteId) {
    const st = this.app.stockage;
    const moi = st.compteParId(compteId);
    return {
      moi: moi ? moi.pseudo : null,
      general: st.messagesGeneraux(60).reverse().map((m) => ({ id: m.id, t: m.t, de: m.dePseudo, moi: m.de === compteId, texte: m.texte })),
      conversations: st.conversations(compteId).map((c) => ({ pseudo: c.pseudo, t: c.t, nonLus: c.nonLus })),
      nonLus: st.nbMessagesNonLus(compteId),
      limites: { parMinute: this.regles.parametres.messages.parMinute, parJour: this.regles.parametres.messages.parJour, longueurMax: this.regles.parametres.messages.longueurMax },
    };
  }

  conversation(compteId, pseudo) {
    const st = this.app.stockage;
    const autre = typeof pseudo === 'string' && pseudo.length <= 40 ? st.compteParPseudo(pseudo) : null;
    if (!autre) return null;
    st.marquerMessagesLus(compteId, autre.id);
    return {
      pseudo: autre.pseudo,
      messages: st.messagesPrives(compteId, autre.id, 100).reverse().map((m) => ({ id: m.id, t: m.t, moi: m.de === compteId, texte: m.texte })),
    };
  }
}

module.exports = { Social, CATEGORIES };
