'use strict';
/*
 * Construction des « vues » envoyées au navigateur.
 *
 * Chaque nombre affiché est une valeur expliquée (voir explication.js) : valeur, unité,
 * décomposition ligne par ligne et lien vers la page du wiki qui l'explique.
 * Ce module ne modifie jamais la simulation : il ne fait que la lire.
 */
const { explique, ligne, euros } = require('./explication');
const { heureLocale } = require('./temps-paris');
const ordres = require('./moteur/ordres');
const carnet = require('./moteur/carnet');
const argent = require('./moteur/argent');
const { coutUnitaire } = require('./moteur/producteurs');
const population = require('./moteur/population');
const E = require('./moteur/entreprises');
const lieux = require('./moteur/lieux');
const effets = require('./moteur/effets');

const H24 = 86400000;
const pct = (x) => Math.round(x * 1000) / 10;
const arrondi = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

class Indicateurs {
  constructor(app) {
    this.app = app; // { regles, simulation, stockage, horloge, connectes() }
  }

  get regles() { return this.app.regles; }
  get etat() { return this.app.simulation.etat; }

  heure(t) {
    return heureLocale(t, this.regles.parametres.temps.fuseau);
  }

  uniteProduit(produit) {
    return `€/${this.regles.ressourceParId[produit].symbole}`;
  }

  nomAgent(id, compteIdLecteur = null) {
    const a = this.etat.agents[id];
    if (!a) return id;
    if (a.type === 'population') return `Habitants de ${this.regles.villeParId[a.ville].nom}`;
    if (a.type === 'pnj') return `${this.regles.producteurParId[id].nom} (PNJ)`;
    if (a.type === 'joueur') return a.compteId === compteIdLecteur ? 'Vous' : a.pseudo;
    if (a.type === 'entreprise') {
      if (a.concurrent) return `${a.nom} (PNJ)`;
      return a.compteId === compteIdLecteur ? `${a.nom} (vous)` : a.nom;
    }
    return id;
  }

  // ---------------------------------------------------------------- Horloge

  horloge(t) {
    const h = this.heure(t);
    const sim = this.app.simulation;
    const T = this.regles.parametres.temps;
    const nuit = T.heuresNuit.includes(h.heure);
    return {
      t,
      texte: explique(h.texte, '', [
        ligne(`Fuseau horaire : ${T.fuseau} (heure d'été incluse)`),
        ligne('Le jeu est en temps réel : une minute de jeu = une minute réelle.'),
        ligne(`La simulation avance par pas de ${T.pasMinutes} min.`),
        ligne(`Dernier pas calculé : ${this.heure(sim.etat.dernierPas).texte}`),
        ligne(`Prochain pas : ${this.heure(sim.prochainPas()).texte.slice(-5)}`),
        ligne(nuit ? "C'est la nuit : les habitants consomment peu." : "C'est le jour : les habitants consomment normalement."),
      ], 'le-temps', 'Heure de Paris'),
      pasMs: this.regles.pasMs,
      prochainPas: sim.prochainPas(),
    };
  }

  // ------------------------------------------------------------------- Prix

  moyenne24h(ville, produit, t) {
    const marche = this.etat.marches[ordres.cleMarche(ville, produit)];
    let v = 0;
    let val = 0;
    for (const b of this.app.stockage.bougies(ville, produit, t - H24)) {
      v += b.v;
      val += b.val;
    }
    if (marche.bougie && marche.bougie.debut >= t - H24) {
      v += marche.bougie.v;
      val += marche.bougie.val;
    }
    return { volume: v, prixMoyen: v > 0 ? val / v : null };
  }

  prix(ville, produit, t, detaille = true) {
    const R = this.regles;
    const marche = this.etat.marches[ordres.cleMarche(ville, produit)];
    const u = this.uniteProduit(produit);
    const titre = `${R.ressourceParId[produit].nom} à ${R.villeParId[ville].nom}`;
    if (!detaille) return explique(marche.dernierPrix === null ? null : euros(marche.dernierPrix), u, [], 'origine-des-prix', titre);
    const lignes = [];
    if (marche.dernierPrix !== null) {
      const e = marche.echanges[0];
      lignes.push(ligne(`Dernier échange à ${this.heure(marche.dernierEchangeT).texte.slice(-5)}${e ? ` (${e.q.toLocaleString('fr-FR')} ${R.ressourceParId[produit].symbole})` : ''}`, euros(marche.dernierPrix), u));
    } else {
      lignes.push(ligne("Aucun échange n'a encore eu lieu sur ce marché."));
    }
    const mv = carnet.meilleureVente(marche);
    const ma = carnet.meilleurAchat(marche);
    lignes.push(mv ? ligne(`Meilleure offre de vente (${this.nomAgent(mv.agent)})`, euros(mv.prix), u) : ligne('Personne ne vend en ce moment.'));
    lignes.push(ma ? ligne(`Meilleure demande d'achat (${this.nomAgent(ma.agent)})`, euros(ma.prix), u) : ligne("Personne n'achète en ce moment."));
    const m24 = this.moyenne24h(ville, produit, t);
    if (m24.prixMoyen !== null) lignes.push(ligne('Prix moyen des dernières 24 h (pondéré par les quantités)', euros(m24.prixMoyen), u));
    const def = R.producteursParVille[ville].find((p) => p.produit === produit);
    if (def) {
      const a = this.etat.agents[def.id];
      lignes.push(ligne(`Coût de revient du producteur local (${def.nom})`, euros(a.coutUnitaire), u));
    }
    const conso = R.ressourceParId[produit].consommation;
    if (conso) {
      const pop = this.etat.agents[`pop:${ville}`];
      lignes.push(ligne('Prix maximum accepté par les habitants (part essentielle)', euros(conso.valeurPercue * pop.pouvoirAchat * conso.tranches[0].prix), u));
    }
    lignes.push(...this.conjoncture(ville, produit, t));
    lignes.push(ligne("Le prix affiché est celui du dernier échange : il résulte de la rencontre d'un acheteur et d'un vendeur."));
    return explique(marche.dernierPrix === null ? null : euros(marche.dernierPrix), u, lignes, 'origine-des-prix', titre);
  }

  /**
   * Ce qui pèse sur ce marché en ce moment : saison et événements en cours (demande des habitants,
   * production, coût du producteur local, cours mondial, transport). Une ligne par cause, avec
   * le lien vers sa fiche du wiki.
   */
  conjoncture(ville, produit, t) {
    const R = this.regles;
    const etat = this.etat;
    const causes = [];
    const ajouter = (genre, cle, quoi) => {
      for (const c of effets.explication(R, etat, t, genre, ville, cle)) causes.push(ligne(`${c.texte} : ${quoi}`, arrondi(c.facteur, 2), '', '×', c.wiki));
    };
    if (R.ressourceParId[produit].consommation) ajouter('demande', produit, 'demande des habitants');
    ajouter('production', produit, 'production locale');
    const def = R.producteursParVille[ville].find((p) => p.produit === produit);
    if (def) {
      const rec = R.recetteParId[def.recette];
      ajouter('cout', rec.id, `coût de revient (${rec.nom.toLowerCase()})`);
      if (rec.indiceCours) ajouter('cours', rec.indiceCours, `cours mondial (${rec.indiceCours})`);
      if (rec.transport) ajouter('transport', null, 'acheminement');
    }
    if (!causes.length) return [];
    return [ligne('En ce moment :'), ...causes];
  }

  variation24h(ville, produit, t) {
    const marche = this.etat.marches[ordres.cleMarche(ville, produit)];
    const avant = this.app.stockage.bougieAvant(ville, produit, t - H24);
    if (marche.dernierPrix === null || !avant) {
      return explique(null, '%', [ligne("Pas assez d'historique (il faut au moins 24 h d'échanges).")], 'origine-des-prix', 'Variation sur 24 h');
    }
    const v = (marche.dernierPrix - avant.c) / avant.c;
    return explique(pct(v), '%', [
      ligne('Prix actuel', euros(marche.dernierPrix), this.uniteProduit(produit)),
      ligne(`Prix il y a 24 h (clôture de ${this.heure(avant.debut).texte.slice(-5)} la veille)`, euros(avant.c), this.uniteProduit(produit)),
      ligne('Variation = (actuel − ancien) ÷ ancien', pct(v), '%', '='),
    ], 'origine-des-prix', 'Variation sur 24 h');
  }

  // ------------------------------------------------------- Producteurs PNJ

  producteur(def) {
    const R = this.regles;
    const a = this.etat.agents[def.id];
    const rec = R.recetteParId[def.recette];
    const u = this.uniteProduit(def.produit);
    const sym = R.ressourceParId[def.produit].symbole;
    const c = coutUnitaire(R, a, def, this.etat, this.app.simulation.effets);
    const P = R.parametres.producteurs;
    const lignesCout = c.postes.map((p) => {
      if (p.intrant) {
        return ligne(`${p.nom} : ${arrondi(p.quantite, 3)} ${R.ressourceParId[p.intrant].symbole} × ${euros(p.prixUnitaire).toLocaleString('fr-FR')} € (coût moyen d'achat)`, euros(p.montant), u, '+');
      }
      return ligne(p.nom, euros(p.montant), u, '+');
    });
    lignesCout.push(ligne('Coût de revient', euros(c.total), u, '='));
    const stock = ordres.stock(a, def.ville, def.produit);
    return {
      id: def.id,
      nom: def.nom,
      recette: rec.id,
      nomRecette: rec.nom,
      produit: def.produit,
      cout: explique(euros(c.total), u, lignesCout, `recettes/${rec.id}`, `Coût de revient — ${def.nom}`),
      prixVente: explique(euros(a.prixVente), u, [
        ligne('Coût de revient', euros(c.total), u),
        ligne(`Marge visée`, pct(P.margeCible), '%', '×'),
        ligne(`Correction selon le stock (stock moyen des ${P.lissagePrixHeures || 0} dernières heures = ${pct(a.ratioStock || 1)} % de la cible)`, arrondi(a.facteurStock || 1, 3), '', '×'),
        ligne(`Borné entre ${P.plancherPrix} et ${P.plafondPrix} fois le coût de revient`),
        ligne('Prix demandé', euros(a.prixVente), u, '='),
      ], 'origine-des-prix', `Prix demandé — ${def.nom}`),
      stock: explique(Math.floor(stock), sym, [
        ligne('Stock actuel', Math.floor(stock), sym),
        ligne(`Stock visé (${P.stockCibleHeures} h de demande moyenne)`, Math.round(def.cibleStock), sym),
        ligne('Sous la cible, le prix monte ; au-dessus, il baisse.'),
      ], 'origine-des-prix', `Stock — ${def.nom}`),
      utilisation: explique(pct(a.utilisation), '%', [
        ligne('Ventes moyennes (24 h glissantes) par pas', arrondi(a.venteMoyenne, 1), sym),
        ligne(`Capacité par pas (${P.facteurCapacite} × la demande moyenne de la ville)`, arrondi(def.capaciteParPas, 1), sym),
        ligne(`Production prévue = ventes moyennes + rattrapage du stock en ${P.correctionStockHeures} h`),
        ligne('Production du dernier pas', arrondi(a.productionPas, 1), sym),
      ], 'origine-des-prix', `Utilisation de la capacité — ${def.nom}`),
      tresorerie: explique(euros(a.argent), '€', [
        ligne('Trésorerie visée', euros(def.tresorerieCible), '€'),
        ligne("Au-delà, le surplus est reversé aux habitants (dividendes) ; en dessous de 20 %, les habitants renflouent."),
      ], 'argent-sources-puits', `Trésorerie — ${def.nom}`),
    };
  }

  // -------------------------------------------------------------- Population

  population(ville, t) {
    const R = this.regles;
    const v = R.villeParId[ville];
    const pop = this.etat.agents[`pop:${ville}`];
    const ref = population.epargneReference(R, v);
    const A = R.parametres.argent;
    const h = this.heure(t);
    const res = {
      habitants: explique(v.population, 'hab.', [
        ligne('Population municipale (INSEE, arrondie)', v.population, 'hab.'),
        ligne(`Niveau de revenu : ${v.revenuRelatif} × la moyenne`),
      ], `villes/${ville}`, `Habitants de ${v.nom}`),
      epargne: explique(euros(pop.argent), '€', [
        ligne('Épargne des habitants', euros(pop.argent), '€'),
        ligne(`Épargne de référence = ${v.population.toLocaleString('fr-FR')} hab. × ${euros(A.epargneReferenceParHabitant)} € × ${v.revenuRelatif}`, euros(ref), '€'),
        ligne("Au-dessus de la référence, l'excédent part en dépenses hors filières (puits)."),
      ], 'la-population', `Épargne des habitants de ${v.nom}`),
      pouvoirAchat: explique(arrondi(pop.pouvoirAchat, 3), '', [
        ligne('Épargne ÷ épargne de référence', arrondi(pop.argent / ref, 3)),
        ligne('Racine carrée (adoucit l\'effet)', arrondi(Math.sqrt(Math.max(0, pop.argent) / ref), 3)),
        ligne(`Borné entre ${A.pouvoirAchatMin} et ${A.pouvoirAchatMax}`),
        ligne("Multiplie les prix maximum que les habitants acceptent de payer."),
      ], 'la-population', `Pouvoir d'achat — ${v.nom}`),
      besoins: {},
    };
    for (const id of R.produitsConsommes) {
      const p = R.ressourceParId[id];
      const th = population.besoinTheorique(R, v, id, h.heure, h.jourSemaine);
      const tranches = population.tranchesDemande(R, id, 100, pop.pouvoirAchat);
      res.besoins[id] = {
        besoinJour: explique(Math.round(th.parJour), p.symbole, [
          ligne(`${v.population.toLocaleString('fr-FR')} hab. × ${p.consommation.besoinParHabitantJour} ${p.symbole} par jour`, Math.round(th.parJour), p.symbole),
        ], `ressources/${id}`, `Besoin journalier en ${p.nom.toLowerCase()}`),
        besoinMaintenant: explique(Math.round(th.parPas * R.pasParHeure), `${p.symbole}/h`, [
          ligne('Besoin moyen par heure', arrondi(th.parJour / 24, 1), `${p.symbole}/h`),
          ligne(`Profil de l'heure (${h.heure} h)`, arrondi(th.profilHeure, 2), '', '×'),
          ligne(`Profil du jour (${h.nomJour})`, arrondi(th.profilJour, 2), '', '×'),
          ligne('Besoin à cette heure-ci', Math.round(th.parPas * R.pasParHeure), `${p.symbole}/h`, '='),
          ligne(`Plus ou moins ${pct(R.parametres.population.bruitDemande)} % de hasard à chaque pas.`),
        ], 'la-population', `Besoin actuel en ${p.nom.toLowerCase()}`),
        satisfaction: explique(pct(pop.satisfaction[id]), '%', [
          ligne('Besoins d\'hier', Math.round(pop.besoinHier[id] || 0), p.symbole),
          ligne('Achats d\'hier', Math.round(pop.consoHier[id] || 0), p.symbole),
          ligne("Part du besoin effectivement achetée (moyenne glissante ~6 h)", pct(pop.satisfaction[id]), '%'),
          ligne('Un besoin non satisfait est perdu : il ne se reporte pas.'),
        ], 'la-population', `Satisfaction — ${p.nom}`),
        prixMax: explique(euros(tranches[0].prix), this.uniteProduit(id), tranches.map((tr) =>
          ligne(`${pct(tr.part)} % du besoin jusqu'à ${tr.coef} × valeur perçue (${euros(p.consommation.valeurPercue)} €) × pouvoir d'achat`, euros(tr.prix), this.uniteProduit(id))),
        'la-population', `Ce que les habitants acceptent de payer — ${p.nom}`),
      };
    }
    return res;
  }

  // ------------------------------------------------------------------ Monde

  monde(t, compteId) {
    const R = this.regles;
    return {
      villes: R.villes.map((v) => {
        const pop = this.etat.agents[`pop:${v.id}`];
        return {
          id: v.id, nom: v.nom, lat: v.lat, lon: v.lon, tags: v.tags, description: v.description,
          habitants: explique(v.population, 'hab.', [ligne('Population municipale (INSEE, arrondie)', v.population, 'hab.')], `villes/${v.id}`, v.nom),
          pouvoirAchat: explique(arrondi(pop.pouvoirAchat, 2), '', [ligne('Voir la fiche de la ville pour le détail.')], 'la-population', `Pouvoir d'achat — ${v.nom}`),
          prix: Object.fromEntries(R.ressources.map((p) => [p.id, this.prix(v.id, p.id, t, false)])),
        };
      }),
      ressources: R.ressources.map((p) => ({ id: p.id, nom: p.nom, unite: p.unite, symbole: p.symbole, categorie: p.categorie })),
      distances: R.distances,
      moi: compteId ? { villeDepart: (this.app.simulation.agentJoueur(compteId) || {}).villeDepart } : null,
    };
  }

  ville(villeId, t) {
    const R = this.regles;
    const v = R.villeParId[villeId];
    return {
      id: v.id, nom: v.nom, description: v.description, tags: v.tags,
      population: this.population(villeId, t),
      producteurs: R.producteursParVille[villeId].map((def) => this.producteur(def)),
      marches: R.ressources.map((p) => ({ produit: p.id, nom: p.nom, prix: this.prix(villeId, p.id, t), variation: this.variation24h(villeId, p.id, t) })),
      distances: R.villes.filter((x) => x.id !== villeId).map((x) => ({ ville: x.id, nom: x.nom, km: R.distances[villeId][x.id] })).sort((a, b) => a.km - b.km),
    };
  }

  // ----------------------------------------------------------------- Marché

  marche(ville, produit, t, compteId) {
    const R = this.regles;
    const marche = this.etat.marches[ordres.cleMarche(ville, produit)];
    const p = R.ressourceParId[produit];
    const u = this.uniteProduit(produit);
    const niveau = (n, sens) => {
      const parQui = n.ordres.map((o) => ligne(this.nomAgent(o.agent, compteId), o.qte, p.symbole));
      return {
        prix: explique(euros(n.prix), u, [ligne(sens === 'vente' ? 'Prix demandé par les vendeurs à ce niveau' : 'Prix offert par les acheteurs à ce niveau', euros(n.prix), u)], 'marches-et-carnet', `${sens === 'vente' ? 'Vente' : 'Achat'} à ${euros(n.prix)} €`),
        qte: explique(n.qte, p.symbole, [ligne('Qui ?'), ...parQui], 'marches-et-carnet', 'Quantité à ce prix'),
        moi: n.ordres.some((o) => this.etat.agents[o.agent] && this.etat.agents[o.agent].compteId === compteId),
      };
    };
    const jours = R.parametres.historique.joursGraphique;
    const bougies = this.app.stockage.bougies(ville, produit, t - jours * H24);
    if (marche.bougie) bougies.push({ ...marche.bougie });
    const m24 = this.moyenne24h(ville, produit, t);
    const agent = compteId ? this.app.simulation.agentJoueur(compteId) : null;
    const res = {
      ville, produit,
      nomVille: R.villeParId[ville].nom,
      nomProduit: p.nom, unite: p.unite, symbole: p.symbole, description: p.description,
      prix: this.prix(ville, produit, t),
      variation: this.variation24h(ville, produit, t),
      volume24h: explique(m24.volume, p.symbole, [ligne('Quantité totale échangée sur ce marché depuis 24 h', m24.volume, p.symbole)], 'marches-et-carnet', 'Volume sur 24 h'),
      carnet: {
        ventes: carnet.niveaux(marche.ventes, 12).map((n) => niveau(n, 'vente')),
        achats: carnet.niveaux(marche.achats, 12).map((n) => niveau(n, 'achat')),
      },
      echanges: marche.echanges.slice(0, 15).map((e) => ({
        heure: this.heure(e.t).texte.slice(-5), q: e.q, prix: euros(e.prix),
        acheteur: this.nomAgent(e.a, compteId), vendeur: this.nomAgent(e.v, compteId),
      })),
      bougies: bougies.map((b) => ({ t: b.debut, o: euros(b.o), h: euros(b.h), b: euros(b.b), c: euros(b.c), v: b.v })),
      taxe: R.parametres.argent.taxeTransaction,
      producteur: (() => {
        const def = R.producteursParVille[ville].find((x) => x.produit === produit);
        return def ? this.producteur(def) : null;
      })(),
      demande: R.ressourceParId[produit].consommation ? this.population(ville, t).besoins[produit] : null,
      acheteursPnj: R.producteursParVille[ville].filter((d) => R.recetteParId[d.recette].entrees[produit]).map((d) => d.nom),
    };
    if (agent) {
      // Pour le formulaire d'ordre : vos entreprises et vos lieux (sites, véhicules garés) dans cette ville.
      const ents = E.entreprisesDe(this.etat, agent.compteId);
      res.moi = {
        entreprises: ents.map((ent) => ({
          id: ent.id, nom: ent.nom, statut: ent.statut,
          tresorerie: this.app.vues.tresorerie(ent),
          quota: (() => { const q = ordres.quotaAchat(this.etat, R, ent, ville, produit); return { reste: Math.max(0, Math.floor(q.reste)), quota: Math.floor(q.quota), part: Math.round(R.parametres.entreprises.antiAccaparementPartDemande * 100), plancher: R.parametres.entreprises.antiAccaparementPlancher }; })(),
          lieux: [...ent.sites.map((sid) => this.etat.sites[sid]), ...ent.vehicules.map((vid) => this.etat.vehicules[vid])]
            .filter((l) => l.ville === ville && (lieux.estVehicule(l) ? l.statut === 'parque' : l.statut === 'actif') && lieux.accepte(R, l, produit))
            .map((l) => ({ id: l.id, nom: l.nom, vehicule: lieux.estVehicule(l), disponible: Math.floor(lieux.disponible(l, produit) + 1e-9), placeLibre: Math.floor(lieux.quantiteQuiTient(R, l, produit)) })),
        })),
        ordres: ents.flatMap((ent) => ordres.ordresOuverts(this.etat, ent).filter((o) => o.ville === ville && o.produit === produit).map((o) => ({ ...this.ordreVue(o), entreprise: ent.nom, regle: o.regle || null }))),
      };
    }
    return res;
  }

  ordreVue(o) {
    const R = this.regles;
    return {
      id: o.id, ville: o.ville, produit: o.produit, sens: o.sens,
      nomVille: R.villeParId[o.ville].nom, nomProduit: R.ressourceParId[o.produit].nom, symbole: R.ressourceParId[o.produit].symbole,
      prix: euros(o.prix), qte: o.qte, qteInit: o.qteInit, heure: this.heure(o.t).texte,
    };
  }

  // ----------------------------------------------------------------- Joueur

  /*
   * Depuis P2, le joueur n'a plus de stock « en compte » : il a une fortune personnelle et des
   * entreprises. Les marchandises sont dans les sites et les véhicules (voir vues-entreprises.js).
   */
  joueur(compteId, t) {
    const R = this.regles;
    const agent = this.app.simulation.agentJoueur(compteId);
    if (!agent) return null;
    const resume = this.app.vues.resume(compteId);
    return {
      pseudo: agent.pseudo,
      villeDepart: agent.villeDepart,
      nomVilleDepart: R.villeParId[agent.villeDepart] ? R.villeParId[agent.villeDepart].nom : agent.villeDepart,
      patrimoine: resume.patrimoine,
      argent: resume.fortune,
      entreprises: resume.entreprises,
      nonLues: resume.nonLues,
      ordres: E.entreprisesDe(this.etat, compteId).flatMap((ent) => ordres.ordresOuverts(this.etat, ent).map((o) => ({ ...this.ordreVue(o), entreprise: ent.nom, regle: o.regle || null }))),
      historique: this.app.stockage.echangesJoueur(compteId, 30).map((e) => ({
        heure: this.heure(e.t).texte, ville: R.villeParId[e.ville].nom, produit: R.ressourceParId[e.produit].nom, symbole: R.ressourceParId[e.produit].symbole,
        sens: e.sens, quantite: e.quantite, prix: euros(e.prix), taxe: euros(e.taxe), contrepartie: this.nomAgent(e.contrepartie, compteId),
        entreprise: e.entreprise && this.etat.agents[e.entreprise] ? this.etat.agents[e.entreprise].nom : null,
      })),
    };
  }

  // ---------------------------------------------------------------- Économie

  economie() {
    const f = this.etat.flux;
    const C = argent.CATEGORIES;
    const masse = argent.masseMonetaire(this.etat);
    const lignesTot = [];
    for (const [cat, def] of Object.entries(C)) {
      lignesTot.push(ligne(`${def.type === 'source' ? 'Source' : 'Puits'} — ${def.nom}`, euros(f.totaux[cat]), '€', def.type === 'source' ? '+' : '−'));
    }
    lignesTot.push(ligne('Masse monétaire = sources − puits', euros(masse), '€', '='));
    const ecart = masse - argent.soldeTheorique(this.etat);
    if (ecart !== 0) lignesTot.push(ligne(`⚠ Écart inexpliqué de ${euros(ecart)} € (anomalie à signaler)`));
    const detail = (jour) => Object.entries(C).map(([cat, def]) => ({
      categorie: cat, nom: def.nom, type: def.type,
      montant: explique(euros(jour[cat] || 0), '€', [ligne(def.description)], 'argent-sources-puits', def.nom),
    }));
    const parType = { population: 0, pnj: 0, joueur: 0, entreprise: 0, concurrent: 0 };
    for (const a of Object.values(this.etat.agents)) parType[a.concurrent ? 'concurrent' : a.type] += a.argent;
    return {
      masse: explique(euros(masse), '€', lignesTot, 'argent-sources-puits', 'Masse monétaire'),
      repartition: explique(euros(masse), '€', [
        ligne('Habitants', euros(parType.population), '€'),
        ligne('Entreprises PNJ', euros(parType.pnj), '€'),
        ligne('Joueurs (fortunes personnelles)', euros(parType.joueur), '€'),
        ligne('Entreprises des joueurs (trésoreries, découverts compris)', euros(parType.entreprise), '€'),
        ligne('Entreprises PNJ concurrentes', euros(parType.concurrent), '€'),
      ], 'argent-sources-puits', 'Qui détient l\'argent ?'),
      aujourdhui: detail(f.duJour),
      hier: detail(f.hier),
      internesHier: Object.entries(argent.INTERNES).map(([cat, nom]) => ({ nom, montant: explique(euros(f.internesHier[cat] || 0), '€', [ligne("Transfert interne : ne crée ni ne détruit d'argent.")], 'argent-sources-puits', nom) })),
      cours: Object.entries(this.etat.cours || {}).map(([nom, valeur]) => ({
        nom: this.regles.ressourceParId[nom] ? this.regles.ressourceParId[nom].nom : nom,
        valeur: explique(arrondi(valeur, 3), '', [
          ligne('Indice du cours mondial (1 = niveau normal)', arrondi(valeur, 3)),
          ligne('Il multiplie le prix des achats hors simulation de ce produit.'),
          ligne('Il varie un peu au hasard chaque jour et revient lentement vers 1.'),
        ], 'origine-des-prix', `Cours mondial — ${nom}`),
      })),
    };
  }

  // --------------------------------------------------------------- Tableau

  mouvementsNotables(t, nombre = 6) {
    const R = this.regles;
    const res = [];
    for (const v of R.villes) {
      for (const p of R.ressources) {
        const m = this.etat.marches[ordres.cleMarche(v.id, p.id)];
        if (m.dernierPrix === null) continue;
        const avant = this.app.stockage.bougieAvant(v.id, p.id, t - H24);
        if (!avant) continue;
        res.push({ ville: v.id, produit: p.id, ecart: (m.dernierPrix - avant.c) / avant.c });
      }
    }
    res.sort((a, b) => Math.abs(b.ecart) - Math.abs(a.ecart));
    return res.slice(0, nombre).map((x) => ({
      ville: x.ville, produit: x.produit, nomVille: R.villeParId[x.ville].nom, nomProduit: R.ressourceParId[x.produit].nom,
      prix: this.prix(x.ville, x.produit, t), variation: this.variation24h(x.ville, x.produit, t),
    }));
  }

  tableau(compteId, t) {
    const connectes = this.app.connectes();
    return {
      horloge: this.horloge(t),
      joueur: this.joueur(compteId, t),
      connectes: explique(connectes.length, 'joueur(s)', connectes.length ? connectes.map((p) => ligne(p)) : [ligne('Personne pour le moment.')], 'bienvenue', 'Joueurs connectés'),
      mouvements: this.mouvementsNotables(t),
      economie: this.economie(),
      parcours: this.parcours(compteId),
    };
  }

  /**
   * Parcours guidé du débutant (trois étapes), déduit de ce que le joueur a VRAIMENT fait :
   * fonder une entreprise, acheter une première marchandise, faire un premier trajet.
   */
  parcours(compteId) {
    const etat = this.app.simulation.etat;
    const ents = etat.idsEntreprises.map((id) => etat.agents[id]).filter((e) => e.compteId === compteId);
    return {
      entreprise: ents.length > 0,
      achat: ents.some((e) => (e.compta.totaux.achats || 0) < 0),
      trajet: ents.some((e) => e.vehicules.some((v) => etat.vehicules[v] && etat.vehicules[v].km > 0)),
    };
  }
}

module.exports = { Indicateurs };
