'use strict';
/*
 * Écran d'administration (réservé aux comptes administrateurs ; le contrôle est fait par le
 * serveur HTTP sur CHAQUE requête, voir serveur-http.js).
 *
 *   - santé du monde : masse monétaire, sources et puits, temps de calcul d'un pas, taille de
 *     l'état et de la base, joueurs connectés ;
 *   - réglages économiques en direct (regles/reglages.json) : validés, historisés, réversibles ;
 *   - événements : déclencher, programmer, annuler ;
 *   - comptes : réinitialiser un mot de passe, suspendre, nommer un administrateur ;
 *   - sauvegardes : créer, télécharger, restaurer ;
 *   - remise à zéro du monde (double confirmation, sauvegarde automatique, palmarès archivé) ;
 *   - annonce à tous les joueurs (publiée dans le journal).
 */
const fs = require('node:fs');
const path = require('node:path');
const argent = require('./moteur/argent');
const evenements = require('./moteur/evenements');
const actus = require('./moteur/actus');
const sauvegardes = require('./sauvegardes');
const { lireChemin, ecrireChemin } = require('./regles');
const { euros } = require('./explication');
const S = require('./securite');

const PHRASE_REMISE_A_ZERO = 'REMETTRE LE MONDE A ZERO';
const arrondi = (x, n = 4) => Math.round(x * 10 ** n) / 10 ** n;

function refuser(message, statut = 400) {
  const e = new Error(message);
  e.statut = statut;
  return e;
}

class Administration {
  constructor(app) {
    this.app = app;
    this.demarreLe = app.horloge.maintenant();
  }

  get regles() { return this.app.regles; }
  get sim() { return this.app.simulation; }

  // -------------------------------------------------------------------- Santé

  sante(t) {
    const etat = this.sim.etat;
    const f = etat.flux;
    const C = argent.CATEGORIES;
    const masse = argent.masseMonetaire(etat);
    const flux = (jour) => Object.entries(C).map(([cat, def]) => ({ categorie: cat, nom: def.nom, type: def.type, montant: euros(jour[cat] || 0) }));
    const m = this.sim.mesure;
    const recents = m.derniers.length ? m.derniers : [0];
    const parType = { joueurs: 0, entreprises: 0, concurrents: 0 };
    for (const a of Object.values(etat.agents)) {
      if (a.type === 'joueur') parType.joueurs += 1;
      else if (a.type === 'entreprise') parType[a.concurrent ? 'concurrents' : 'entreprises'] += 1;
    }
    const st = this.app.stockage.statistiques();
    return {
      t,
      masse: euros(masse),
      ecart: euros(masse - argent.soldeTheorique(etat)),
      sources: euros(Object.entries(C).filter(([, d]) => d.type === 'source').reduce((s, [c]) => s + (f.totaux[c] || 0), 0)),
      puits: euros(Object.entries(C).filter(([, d]) => d.type === 'puits').reduce((s, [c]) => s + (f.totaux[c] || 0), 0)),
      hier: flux(f.hier),
      aujourdhui: flux(f.duJour),
      pas: {
        moyenMs: arrondi(recents.reduce((a, b) => a + b, 0) / recents.length, 2),
        maxMs: arrondi(Math.max(...recents), 2),
        nombre: m.pas,
        explication: `Sur les ${recents.length} derniers pas calculés (un pas toutes les ${this.regles.parametres.temps.pasMinutes} min).`,
      },
      etatOctets: st.etatOctets || JSON.stringify(etat).length,
      baseOctets: st.octets,
      tables: st.tables,
      connectes: this.app.connectes(),
      compte: parType,
      evenementsEnCours: etat.evenements.liste.filter((e) => evenements.EN_COURS.includes(e.statut)).length,
      demarreLe: this.demarreLe,
      dernierPas: etat.dernierPas,
      tempsSaute: etat.tempsSaute || 0,
      partie: Number(this.app.stockage.lireMeta('partie') || 1),
      // P4 : le monde physique (réseau électrique, convois PNJ, rapport de migration éventuel).
      physique: {
        reseau: etat.reseau ? {
          prixGros: etat.reseau.prixGros, prixDetail: etat.reseau.prixDetail,
          hier: etat.reseau.hier ? { produit: etat.reseau.hier.produit, livre: etat.reseau.hier.livre, pertes: etat.reseau.hier.pertes, delestage: etat.reseau.hier.delestage } : null,
        } : null,
        convoisEnRoute: (etat.convois || []).length,
        convoisHier: etat.statsConvois ? etat.statsConvois.hier : null,
        lotsOuverts: ((etat.fret && etat.fret.offres) || []).filter((o) => o.statut === 'ouverte' && o.pnj).length,
        migrationP4: etat.migrationP4 || null,
      },
    };
  }

  // ---------------------------------------------------------------- Réglages

  reglages() {
    const R = this.regles;
    return {
      reglages: R.reglages.map((g) => ({
        chemin: g.chemin, nom: g.nom, unite: g.unite, min: g.min, max: g.max, pas: g.pas, explication: g.explication,
        valeur: arrondi(lireChemin(R.parametres, g.chemin) * g.echelle), defaut: arrondi(g.defaut * g.echelle),
        modifie: Object.prototype.hasOwnProperty.call(this.sim.etat.reglages, g.chemin),
      })),
      historique: this.app.stockage.historiqueReglages(50).map((h) => {
        const g = R.reglageParChemin[h.chemin];
        const ech = g ? g.echelle : 1;
        return { t: h.t, chemin: h.chemin, nom: g ? g.nom : h.chemin, unite: g ? g.unite : '', avant: arrondi(h.avant * ech), apres: arrondi(h.apres * ech), motif: h.motif, par: h.pseudo };
      }),
    };
  }

  /**
   * Modifie un paramètre. valeur = valeur AFFICHÉE (dans l'unité de l'écran), ou null pour
   * revenir à la valeur du fichier regles/parametres.json.
   */
  modifierReglage(compte, chemin, valeur, motif, t) {
    const R = this.regles;
    const g = typeof chemin === 'string' ? R.reglageParChemin[chemin] : null;
    if (!g) throw refuser('Paramètre inconnu.');
    const motifPropre = typeof motif === 'string' ? motif.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 200) : '';
    const avant = lireChemin(R.parametres, chemin);
    let brut;
    if (valeur === null) {
      brut = g.defaut;
      delete this.sim.etat.reglages[chemin];
    } else {
      if (typeof valeur !== 'number' || !Number.isFinite(valeur)) throw refuser('Valeur incorrecte : un nombre est attendu.');
      if (valeur < g.min || valeur > g.max) throw refuser(`Valeur hors bornes : entre ${g.min} et ${g.max} ${g.unite}.`);
      brut = valeur / g.echelle;
      if (g.entier) {
        if (!Number.isInteger(valeur)) throw refuser('Un nombre entier est attendu.');
        brut = Math.round(brut);
      }
      this.sim.etat.reglages[chemin] = brut;
    }
    ecrireChemin(R.parametres, chemin, brut);
    this.app.stockage.noterReglage(t, compte.id, chemin, avant, brut, motifPropre || (valeur === null ? 'Retour à la valeur par défaut' : null));
    this.app.sauver();
    this.app.journal(`Réglage « ${g.nom} » : ${arrondi(avant * g.echelle)} → ${arrondi(brut * g.echelle)} ${g.unite} (par ${compte.pseudo}).`);
    return { chemin, valeur: arrondi(brut * g.echelle) };
  }

  // -------------------------------------------------------------- Événements

  evenements() {
    const R = this.regles;
    return {
      catalogue: R.evenements.map((e) => ({
        id: e.id, nom: e.nom, portee: e.portee, dureeH: e.dureeH, rumeur: Boolean(e.rumeur),
        villes: evenements.villesPossibles(R, e).map((v) => ({ id: v.id, nom: v.nom })),
        effets: evenements.decrireEffets(R, e),
      })),
      liste: [...this.sim.etat.evenements.liste].reverse().map((e) => ({
        id: e.id, type: e.type, nom: e.nom, villes: e.villes.map((v) => R.villeParId[v].nom), statut: e.statut,
        origine: e.origine, vrai: e.vrai, debutT: e.debutT, finT: e.finT, cause: e.cause, rumeur: e.rumeur,
        effets: evenements.decrireEffets(R, e),
      })),
      calme: evenements.calme(this.sim.contexte(this.sim.etat.dernierPas)),
    };
  }

  declencherEvenement(compte, corps, t) {
    const R = this.regles;
    const type = S.validerChoix(corps.type, R.evenements.map((e) => e.id), 'Type');
    const p = { type };
    if (corps.ville !== undefined && corps.ville !== null && corps.ville !== '') p.ville = S.validerChoix(corps.ville, R.villes.map((v) => v.id), 'Ville');
    if (corps.dureeH !== undefined && corps.dureeH !== null && corps.dureeH !== '') p.dureeH = S.validerEntier(corps.dureeH, 1, 24 * 30, 'Durée');
    if (corps.dansH !== undefined && corps.dansH !== null && corps.dansH !== '') p.dansH = S.validerEntier(corps.dansH, 0, 24 * 30, 'Délai');
    p.rumeur = corps.rumeur === true;
    let ev;
    try {
      ev = evenements.declencher(this.sim.contexte(t), p);
    } catch (e) {
      throw refuser(e.message);
    }
    this.app.sauver();
    this.app.journal(`Événement « ${ev.nom} » ${ev.statut === 'actif' ? 'déclenché' : 'programmé'} par ${compte.pseudo}.`);
    return { id: ev.id, statut: ev.statut };
  }

  annulerEvenement(compte, id, t) {
    if (typeof id !== 'string' || !/^ev\d{1,9}$/.test(id)) throw refuser('Identifiant incorrect.');
    let ev;
    try {
      ev = evenements.annuler(this.sim.contexte(t), id);
    } catch (e) {
      throw refuser(e.message);
    }
    this.app.sauver();
    this.app.journal(`Événement « ${ev.nom} » annulé par ${compte.pseudo}.`);
    return { id, statut: ev.statut };
  }

  // ------------------------------------------------------------------ Comptes

  comptes() {
    const etat = this.sim.etat;
    const social = this.app.social;
    const lignes = Object.fromEntries(social.lignes().map((l) => [l.compteId, l]));
    const enLigne = new Set(this.app.connectes());
    return this.app.stockage.listeComptes().map((c) => ({
      id: c.id, pseudo: c.pseudo, admin: Boolean(c.admin), suspendu: Boolean(c.suspendu), creeLe: c.cree_le,
      derniereConnexion: c.derniere_connexion, enLigne: enLigne.has(c.pseudo),
      patrimoine: lignes[c.id] ? euros(lignes[c.id].patrimoine) : null,
      entreprises: (etat.idsEntreprises || []).filter((id) => etat.agents[id].compteId === c.id).length,
    }));
  }

  compteCible(id) {
    const c = Number.isInteger(id) ? this.app.stockage.compteParId(id) : null;
    if (!c) throw refuser('Compte inconnu.');
    return c;
  }

  async reinitialiserMotDePasse(admin, id) {
    const c = this.compteCible(id);
    const provisoire = await this.app.comptes.reinitialiserMotDePasse(c.id);
    if (this.app.tempsReel) this.app.tempsReel.deconnecter(c.id);
    this.app.journal(`Mot de passe de ${c.pseudo} réinitialisé par ${admin.pseudo}.`);
    return { pseudo: c.pseudo, motDePasse: provisoire };
  }

  modifierCompte(admin, id, champs) {
    const c = this.compteCible(id);
    const res = {};
    if ('suspendu' in champs) {
      if (typeof champs.suspendu !== 'boolean') throw refuser('Valeur incorrecte.');
      if (c.id === admin.id) throw refuser('Vous ne pouvez pas suspendre votre propre compte.');
      this.app.stockage.modifierCompte(c.id, { suspendu: champs.suspendu });
      if (champs.suspendu) {
        this.app.stockage.supprimerSessionsDe(c.id);
        if (this.app.tempsReel) this.app.tempsReel.deconnecter(c.id);
      }
      res.suspendu = champs.suspendu;
      this.app.journal(`${c.pseudo} ${champs.suspendu ? 'suspendu' : 'rétabli'} par ${admin.pseudo}.`);
    }
    if ('admin' in champs) {
      if (typeof champs.admin !== 'boolean') throw refuser('Valeur incorrecte.');
      if (c.id === admin.id && !champs.admin) throw refuser("Vous ne pouvez pas retirer vos propres droits (il faut toujours au moins un administrateur) : demandez-le à un autre administrateur.");
      this.app.stockage.modifierCompte(c.id, { admin: champs.admin });
      res.admin = champs.admin;
      this.app.journal(`${c.pseudo} ${champs.admin ? 'nommé' : 'n\'est plus'} administrateur (par ${admin.pseudo}).`);
    }
    return res;
  }

  // -------------------------------------------------------------- Sauvegardes

  sauvegardes() {
    const dossier = this.app.dossierSauvegardes;
    if (!dossier) return { fichiers: [], dossier: null };
    return {
      dossier: path.basename(dossier),
      fichiers: sauvegardes.lister(dossier).reverse().map((f) => {
        const info = fs.statSync(path.join(dossier, f));
        return { nom: f, octets: info.size, t: info.mtimeMs };
      }),
    };
  }

  /** Chemin d'une sauvegarde existante (le nom est vérifié : aucun autre fichier n'est lisible). */
  fichierSauvegarde(nom) {
    const dossier = this.app.dossierSauvegardes;
    if (!dossier || typeof nom !== 'string' || !sauvegardes.lister(dossier).includes(nom)) throw refuser('Sauvegarde introuvable.', 404);
    return path.join(dossier, nom);
  }

  restaurer(admin, nom) {
    const fichier = this.fichierSauvegarde(nom);
    const avant = this.app.sauvegarderMaintenant('avantrestauration');
    this.app.restaurer(fichier);
    this.app.journal(`Sauvegarde ${nom} restaurée par ${admin.pseudo} (l'état d'avant est dans ${path.basename(avant)}).`);
    return { restauree: nom, avant: path.basename(avant) };
  }

  // ------------------------------------------------------- Remise à zéro

  reinitialiser(admin, confirmation, t) {
    if (confirmation !== PHRASE_REMISE_A_ZERO) throw refuser(`Pour confirmer, tapez exactement : ${PHRASE_REMISE_A_ZERO}`);
    const res = this.app.reinitialiserMonde(t);
    this.app.journal(`Monde remis à zéro par ${admin.pseudo} (partie n°${res.partie}).`);
    return res;
  }

  // ------------------------------------------------------------------ Annonce

  annonce(admin, titre, texte, t) {
    const propre = (x, max) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
    const ti = propre(titre, 80);
    const te = propre(texte, 600);
    if (ti.length < 3) throw refuser('Titre trop court.');
    const article = actus.publier(this.sim.etat, this.regles, { type: 'annonce', titre: ti, texte: te }, t, this.sim.aEcrire.actus);
    this.app.sauver();
    return { id: article.id };
  }
}

module.exports = { Administration, PHRASE_REMISE_A_ZERO };
