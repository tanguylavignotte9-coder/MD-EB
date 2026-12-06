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
const reseauMod = require('./moteur/reseau');
const { arrondi, pct } = require('./utilitaires');
const { EPS } = require('./constantes');

const H24 = 86400000;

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
    if (a.type === 'pnj') return this.regles.pnjParId[id] ? this.regles.pnjParId[id].nom : (a.nom || id);
    if (a.type === 'reseau') return 'Réseau électrique';
    if (a.type === 'joueur') return a.compteId === compteIdLecteur ? 'Vous' : a.pseudo;
    if (a.type === 'entreprise') {
      if (a.concurrent) return a.nom;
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
    if (R.ressourceParId[produit].conditionnement === 'reseau') {
      const res = this.etat.reseau;
      lignes.push(ligne(`Prix de gros de l'heure (coût de la centrale la plus chère appelée l'heure précédente + ${pct(R.parametres.reseau.marge)} %)`, euros(res.prixGros), u));
      lignes.push(ligne(`Prix rendu = gros ÷ (1 − ${pct(R.parametres.reseau.pertes)} % de pertes en ligne) + acheminement ${euros(R.parametres.reseau.acheminement)} €`, euros(res.prixDetail), u, '='));
    }
    for (const def of this.vendeursPnj(ville, produit)) {
      const a = this.etat.agents[def.id];
      if (!a) continue;
      if (def.genre === 'distributeur') lignes.push(ligne(`Coût complet du comptoir de négoce (${def.nom}) : achat + transport + charges du dépôt`, euros(a.coutRendu + def.chargesParUnite), u));
      else if (def.genre === 'douane') lignes.push(ligne(`Coût d'importation (${def.nom}) : prix mondial + frais`, euros(a.coutRendu[produit] || 0), u));
      else lignes.push(ligne(`Coût de revient du producteur local (${def.nom})`, euros(a.coutUnitaire), u));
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
    for (const def of R.producteursParVille[ville].filter((d) => d.produit === produit)) {
      const rec = R.recetteParId[def.recette];
      ajouter('cout', rec.id, `coût de revient (${rec.nom.toLowerCase()})`);
      ajouter('capacite', rec.id, `capacité (${rec.nom.toLowerCase()})`);
    }
    const ext = R.ressourceParId[produit].exterieur;
    if (ext && ext.indiceCours) ajouter('cours', ext.indiceCours, `cours mondial (${ext.indiceCours})`);
    if (R.douaneParVille[ville]) ajouter('douane', null, 'port ou frontière');
    if (R.distributeursParVille[ville] && R.distributeursParVille[ville].some((d) => d.produit === produit)) ajouter('transport', null, 'acheminement');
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

  // ------------------------------------------------------- PNJ du monde (P4)

  /** Les PNJ qui vendent ce produit dans cette ville : établissements, négociant, douane. */
  vendeursPnj(ville, produit) {
    const R = this.regles;
    const res = (R.producteursParVille[ville] || []).filter((d) => d.produit === produit && d.genre !== 'centrale');
    for (const d of R.distributeursParVille[ville] || []) if (d.produit === produit) res.push(d);
    const dou = R.douaneParVille[ville];
    if (dou && dou.imports[produit]) res.push(dou);
    return res;
  }

  /** Les PNJ qui achètent ce produit dans cette ville. */
  acheteursPnj(ville, produit) {
    const R = this.regles;
    const noms = (R.producteursParVille[ville] || []).filter((d) => R.recetteParId[d.recette].entrees[produit]).map((d) => d.nom);
    for (const d of R.distributeurs) if (d.produit === produit && d.sources.some((x) => x.ville === ville)) noms.push(`${d.nom} (pour ${R.villeParId[d.ville].nom})`);
    const dou = R.douaneParVille[ville];
    if (dou && dou.exports[produit]) noms.push(`${dou.nom} (exportation)`);
    if (produit === 'carburant' && R.transporteurParVille[ville]) noms.push(R.transporteurParVille[ville].nom);
    return noms;
  }

  /** Fiche d'un établissement, comptoir, port ou transporteur, quel que soit son genre (mêmes champs pour l'affichage). */
  pnj(def) {
    if (def.genre === 'distributeur') return this.negociant(def);
    if (def.genre === 'douane') return this.douane(def);
    if (def.genre === 'transporteur') return this.transporteur(def);
    return this.producteur(def);
  }

  negociant(def) {
    const R = this.regles;
    const a = this.etat.agents[def.id];
    const D = R.parametres.distribution;
    const u = this.uniteProduit(def.produit);
    const sym = R.ressourceParId[def.produit].symbole;
    const src = a.sourceChoisie;
    return {
      id: def.id, nom: def.nom, genre: 'negociant', nomRecette: 'Comptoir de négoce (achat dans une autre ville, transport, revente)', produit: def.produit,
      societe: a.societe ? { id: a.societe, nom: (this.etat.societes.liste[a.societe] || {}).nom } : null,
      cout: explique(euros(a.coutRendu + def.chargesParUnite), u, [
        ligne('Marchandise rendue au dépôt (moyenne de son stock) = prix payé à la source + transport payé', euros(a.coutRendu), u),
        ligne(`Charges du dépôt par unité (loyer, frais, électricité, entretien, amortissement)`, euros(def.chargesParUnite), u, '+'),
        ligne('Coût complet', euros(a.coutRendu + def.chargesParUnite), u, '='),
        src ? ligne(`Source choisie en ce moment : ${R.villeParId[src.ville].nom} (${euros(src.prix)} € + transport ≈ ${euros(src.fretU)} €)`, euros(src.total), u) : ligne('Pas de réapprovisionnement en cours.'),
        ligne(`Sources possibles : ${def.sources.map((x) => `${R.villeParId[x.ville].nom} (${x.km} km)`).join(', ')}`),
      ], 'les-entreprises-de-negoce', `Coût — ${def.nom}`),
      prixVente: this.app.vuesPnj.explicationPrix(a, def),
      stock: explique(Math.floor(ordres.stock(a, def.ville, def.produit)), sym, [
        ligne('Stock dans la ville', Math.floor(ordres.stock(a, def.ville, def.produit)), sym),
        ligne('En route (camions de joueurs ou convois des transporteurs)', Math.floor(a.enRoute), sym),
        ligne(`Stock visé : ${D.stockCibleHeures} h de ventes`),
      ], 'les-entreprises-de-negoce', `Stock — ${def.nom}`),
      utilisation: explique(Math.round(a.venteMoyenne * 24), `${sym}/jour`, [ligne('Ventes moyennes (24 h glissantes)', Math.round(a.venteMoyenne * 24), `${sym}/jour`)], 'les-entreprises-de-negoce', `Ventes — ${def.nom}`),
      tresorerie: explique(euros(a.argent), '€', [ligne('Trésorerie visée', euros(def.tresorerieCible), '€')], 'argent-sources-puits', `Trésorerie — ${def.nom}`),
    };
  }

  douane(def) {
    const R = this.regles;
    const a = this.etat.agents[def.id];
    const lignesPrix = Object.keys(def.imports).map((p) => ligne(`${R.ressourceParId[p].nom} importé : vendu`, euros(a.prixVente[p] || 0), this.uniteProduit(p)));
    const lignesExport = Object.keys(def.exports).map((p) => ligne(`${R.ressourceParId[p].nom} : l'étranger achète à`, euros(a.prixExport[p] || 0), this.uniteProduit(p)));
    return {
      id: def.id, nom: def.nom, genre: 'douane', nomRecette: def.port ? 'Port (importations et exportations)' : 'Poste frontière', produit: null,
      cout: explique(Object.keys(def.imports).length, 'produits importés', lignesPrix.length ? lignesPrix : [ligne('Aucune importation ici.')], 'les-ports-et-l-etranger', `Importations — ${def.nom}`),
      prixVente: explique(Object.keys(def.exports).length, 'produits exportés', lignesExport.length ? lignesExport : [ligne('Aucune exportation ici.')], 'les-ports-et-l-etranger', `Exportations — ${def.nom}`),
      stock: explique((a.commandes || []).length, 'commandes en route', (a.commandes || []).slice(0, 8).map((c) => ligne(`${R.ressourceParId[c.produit].nom} : ${Math.round(c.q)} ${R.ressourceParId[c.produit].symbole}, arrivée ${this.heure(c.arriveeT).texte}`)), 'les-ports-et-l-etranger', `Commandes à l'étranger — ${def.nom}`),
      utilisation: explique(a.bloque ? 'bloqué' : 'ouvert', '', [ligne(a.bloque ? 'Grève des dockers : rien n\'entre ni ne sort.' : `Délai d'arrivée : ${def.delaiH} h.`)], 'les-ports-et-l-etranger', def.nom),
      tresorerie: explique(euros(a.argent), '€', [ligne('Trésorerie visée', euros(def.tresorerieCible), '€')], 'argent-sources-puits', `Trésorerie — ${def.nom}`),
    };
  }

  transporteur(def) {
    const R = this.regles;
    const a = this.etat.agents[def.id];
    const convois = (this.etat.convois || []).filter((c) => c.transporteur === def.id);
    return {
      id: def.id, nom: def.nom, genre: 'transporteur', nomRecette: 'Transport routier (convois)', produit: 'carburant',
      cout: explique(convois.length, 'convoi(s) en route', convois.slice(0, 8).map((c) => ligne(`${c.vehicules} × ${R.vehiculeParId[c.type].nom} vers ${R.villeParId[c.destination].nom}, arrivée ${this.heure(c.arriveeT).texte}`)), 'les-transporteurs', `Convois — ${def.nom}`),
      prixVente: explique(null, '', [ligne(`Il prend les lots que les joueurs n'ont pas pris dans les ${R.parametres.fretPnj.delaiPublicationH} h.`)], 'les-transporteurs', def.nom),
      stock: explique(Math.floor(ordres.stock(a, def.ville, 'carburant')), 'hL', [ligne('Carburant en stock (ses camions le brûlent vraiment)', Math.floor(ordres.stock(a, def.ville, 'carburant')), 'hL')], 'les-transporteurs', `Carburant — ${def.nom}`),
      utilisation: explique(arrondi(a.consoMoyenne * 24, 0), 'hL/jour', [ligne('Consommation moyenne de carburant', arrondi(a.consoMoyenne * 24, 0), 'hL/jour')], 'les-transporteurs', def.nom),
      tresorerie: explique(euros(a.argent), '€', [ligne('Trésorerie visée', euros(def.tresorerieCible), '€')], 'argent-sources-puits', `Trésorerie — ${def.nom}`),
    };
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
      genre: def.genre,
      recette: rec.id,
      nomRecette: rec.nom,
      produit: def.produit,
      cout: explique(euros(c.total), u, lignesCout, `recettes/${rec.id}`, `Coût de revient — ${def.nom}`),
      prixVente: explique(euros(a.prixVente), u, [
        ligne('Coût de revient', euros(c.total), u),
        ligne(`Marge visée`, pct(P.margeCible), '%', '×'),
        ligne(`Correction selon le stock (stock moyen des ${P.lissagePrixHeures} dernières heures = ${pct(a.ratioStock || 1)} % de la cible)`, arrondi(a.facteurStock || 1, 3), '', '×'),
        ligne(`Borné entre ${P.plancherPrix} et ${P.plafondPrix} fois le coût de revient`),
        ligne('Prix demandé', euros(a.prixVente), u, '='),
      ], 'origine-des-prix', `Prix demandé — ${def.nom}`),
      stock: explique(Math.floor(stock), sym, [
        ligne('Stock actuel', Math.floor(stock), sym),
        ligne(`Stock visé (${P.stockCibleHeures} h de ventes moyennes)`, Math.round(a.cibleStock || def.cibleStock || 0), sym),
        ligne('Sous la cible, le prix monte ; au-dessus, il baisse.'),
      ], 'origine-des-prix', `Stock — ${def.nom}`),
      utilisation: explique(pct(a.utilisation), '%', [
        ligne('Ventes moyennes (24 h glissantes) par pas', arrondi(a.venteMoyenne, 1), sym),
        ligne(`Capacité par pas (${rec.facteurCapacite || P.facteurCapacite} × la demande moyenne qu'il sert)`, arrondi(def.capaciteParPas, 1), sym),
        ligne(`Production prévue = ventes moyennes + rattrapage du stock en ${P.correctionStockHeures} h`),
        ligne('Production du dernier pas', arrondi(a.productionPas, 1), sym),
      ], 'origine-des-prix', `Utilisation de la capacité — ${def.nom}`),
      tresorerie: explique(euros(a.argent), '€', [
        ligne('Trésorerie visée', euros(def.tresorerieCible), '€'),
        ligne("Au-delà, le surplus est reversé aux habitants (dividendes) ; en dessous de 20 %, les habitants renflouent."),
      ], 'argent-sources-puits', `Trésorerie — ${def.nom}`),
    };
  }

  // ------------------------------------------------------- Réseau électrique

  reseau(ville) {
    const R = this.regles;
    const res = this.etat.reseau;
    if (!res) return null;
    const RP = R.parametres.reseau;
    const u = '€/MWh';
    const hier = res.hier || {};
    return {
      prixGros: explique(euros(res.prixGros), u, [
        ligne("Coût moyen de la centrale la plus chère appelée pendant l'heure précédente", euros(Math.round(res.prixGros / (1 + RP.marge))), u),
        ligne('Marge des producteurs', pct(RP.marge), '%', '×'),
        ligne('Prix de gros', euros(res.prixGros), u, '='),
      ], 'l-electricite', 'Prix de gros de l\'électricité'),
      prixRendu: explique(euros(res.prixDetail), u, [
        ligne('Prix de gros', euros(res.prixGros), u),
        ligne(`Pertes en ligne : il faut produire 1 ÷ (1 − ${pct(RP.pertes)} %) MWh pour en livrer 1`, arrondi(1 / (1 - RP.pertes), 3), '', '×'),
        ligne('Acheminement (lignes, versé aux habitants de la ville)', euros(RP.acheminement), u, '+'),
        ligne('Prix rendu (ce que paient sites, établissements et habitants)', euros(res.prixDetail), u, '='),
      ], 'l-electricite', 'Prix de l\'électricité rendue'),
      capacite: explique(arrondi(reseauMod.capaciteVille(R, ville) * R.pasParHeure, 1), 'MWh/h', [
        ligne(`Raccordement de la ville = ${RP.raccordementFacteur} × sa consommation moyenne`, arrondi(reseauMod.capaciteVille(R, ville) * R.pasParHeure, 1), 'MWh/h'),
        ligne('Au-delà, ou si les centrales manquent de puissance, le réseau déleste : on reçoit moins.'),
      ], 'l-electricite', 'Raccordement'),
      hier: explique(arrondi(hier.produit || 0, 0), 'MWh', [
        ligne('Produit hier (toutes centrales)', arrondi(hier.produit || 0, 0), 'MWh'),
        ligne('Pertes en ligne', arrondi(hier.pertes || 0, 0), 'MWh', '−'),
        ligne('Livré', arrondi(hier.livre || 0, 0), 'MWh', '='),
        ligne('Délestage (demande non servie)', arrondi(hier.delestage || 0, 1), 'MWh'),
      ], 'l-electricite', 'Le réseau hier'),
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

  // ------------------------------------------------- Liste des marchés (P4)

  /*
   * Les ~600 marchés (ville × produit) en une liste légère, pour l'écran Marchés : filtres par
   * catégorie, filière et ville, recherche, favoris (gardés dans le navigateur). Le détail de
   * chaque nombre (infobulles) est sur la page du marché.
   */
  marchesListe(compteId) {
    const R = this.regles;
    const etat = this.etat;
    const releve = etat.prixReleve || {};
    const typeVendeur = (id) => {
      if (id === reseauMod.ID) return 'reseau';
      if (id.startsWith('pnj:')) return 'producteur';
      if (id.startsWith('dist:')) return 'negociant';
      if (id.startsWith('douane:')) return 'port';
      const a = etat.agents[id];
      return a && a.concurrent ? 'concurrent' : 'joueur';
    };
    const lignes = [];
    for (const v of R.villes) {
      for (const p of R.ressources) {
        const cle = ordres.cleMarche(v.id, p.id);
        const m = etat.marches[cle];
        const vente = m.ventes[0];
        const achat = m.achats[0];
        const reseauVille = p.conditionnement === 'reseau';
        lignes.push({
          v: v.id, p: p.id,
          prix: m.dernierPrix === null ? null : euros(m.dernierPrix),
          releve: releve[cle] ? euros(releve[cle]) : null,
          offre: reseauVille ? euros(etat.reseau.prixDetail) : vente ? euros(vente.prix) : null,
          demande: achat ? euros(achat.prix) : null,
          vendeur: reseauVille ? 'reseau' : vente ? typeVendeur(vente.agent) : null,
        });
      }
    }
    const agent = compteId ? this.app.simulation.agentJoueur(compteId) : null;
    return {
      villes: R.villes.map((v) => ({ id: v.id, nom: v.nom })),
      produits: R.ressources.map((p) => ({ id: p.id, nom: p.nom, symbole: p.symbole, unite: p.unite, categorie: p.categorie, filieres: R.filieresDuProduit[p.id], groupe: p.consommation ? p.consommation.groupe : null })),
      filieres: R.filieres.map((f) => ({ id: f.id, nom: f.nom })),
      categories: [{ id: 'brute', nom: 'Matières premières' }, { id: 'intermediaire', nom: 'Produits intermédiaires' }, { id: 'finale', nom: 'Produits finis' }],
      villeDepart: agent ? agent.villeDepart : null,
      lignes,
    };
  }

  // ------------------------------------------------------- Filières (P4)

  /*
   * Écran « Filières », généré depuis regles/filieres.json : pour chaque filière, ses produits de
   * l'amont vers l'aval (recette, où on les produit, prix moyen du moment) et ses sites débutants
   * (coût total, matériaux compris, au prix moyen des marchés).
   */
  filieres() {
    const R = this.regles;
    const etat = this.etat;
    const prixMoyen = (p) => {
      const prix = R.villes.map((v) => etat.marches[ordres.cleMarche(v.id, p)].dernierPrix).filter((x) => x !== null);
      return prix.length ? prix.reduce((a, b) => a + b, 0) / prix.length : (R.prixDepart[R.villes[0].id] || {})[p] || null;
    };
    const ressource = (p) => R.ressourceParId[p];
    const produit = (p) => {
      const r = ressource(p);
      const recette = R.recettes.find((x) => x.sortie === p);
      const villesProd = [...new Set(R.etablissements.filter((d) => d.produit === p).map((d) => d.ville))];
      const pm = prixMoyen(p);
      return {
        id: p, nom: r.nom, symbole: r.symbole, categorie: r.categorie,
        prixMoyen: explique(pm === null ? null : euros(Math.round(pm)), this.uniteProduit(p), [
          ligne(`Moyenne des derniers prix dans les ${R.villes.length} villes (celles où il y a eu des échanges)`, pm === null ? null : euros(Math.round(pm)), this.uniteProduit(p)),
        ], `ressources/${p}`, `Prix moyen — ${r.nom}`),
        recette: recette ? {
          id: recette.id, nom: recette.nom, agent: recette.agent,
          entrees: Object.entries(recette.entrees).map(([e, q]) => ({ produit: e, nom: ressource(e).nom, q, symbole: ressource(e).symbole })),
          electriciteKWh: recette.electriciteKWh || 0,
          sites: R.sites.filter((s) => s.recette === recette.id).map((s) => ({ id: s.id, nom: s.nom })),
        } : null,
        importe: Boolean(r.exterieur && r.exterieur.partImport),
        villes: villesProd.map((v) => ({ id: v, nom: R.villeParId[v].nom })),
      };
    };
    const siteDebutant = (id) => {
      const s = R.siteParId[id];
      const mat = Object.entries(s.construction.materiaux || {}).map(([m, q]) => ({ m, q, prix: prixMoyen(m) || 0 }));
      const coutMat = mat.reduce((a, x) => a + x.q * x.prix, 0);
      const total = s.construction.cout + coutMat;
      const villes = R.villes.filter((v) => !(s.implantation && s.implantation.si) || v.tags.includes(s.implantation.si));
      return {
        id: s.id, nom: s.nom, emplacement: R.immobilier.emplacements[s.emplacement].nom,
        cout: explique(euros(Math.round(total)), '€', [
          ligne('Travaux et équipements', euros(s.construction.cout), '€'),
          ...mat.map((x) => ligne(`${ressource(x.m).nom} : ${x.q} ${ressource(x.m).symbole} livrés sur le chantier, au prix moyen du moment`, euros(Math.round(x.q * x.prix)), '€', '+')),
          ligne('Total (emplacement loué, loyer en plus chaque jour)', euros(Math.round(total)), '€', '='),
        ], 'construire-un-site', `Coût d'entrée — ${s.nom}`),
        villes: villes.map((v) => ({ id: v.id, nom: v.nom })),
      };
    };
    return {
      filieres: R.filieres.map((f) => ({
        id: f.id, nom: f.nom, description: f.description,
        produits: f.produits.map(produit),
        debutant: f.debutant.map(siteDebutant),
      })),
    };
  }

  ville(villeId, t) {
    const R = this.regles;
    const v = R.villeParId[villeId];
    return {
      id: v.id, nom: v.nom, description: v.description, tags: v.tags,
      population: this.population(villeId, t),
      producteurs: [
        ...R.producteursParVille[villeId],
        ...(R.distributeursParVille[villeId] || []),
        ...(R.douaneParVille[villeId] ? [R.douaneParVille[villeId]] : []),
        ...(R.transporteurParVille[villeId] ? [R.transporteurParVille[villeId]] : []),
      ].map((def) => this.pnj(def)),
      reseau: this.reseau(villeId),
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
        const def = this.vendeursPnj(ville, produit)[0];
        return def ? this.pnj(def) : null;
      })(),
      vendeursPnj: this.vendeursPnj(ville, produit).map((d) => d.nom),
      demande: R.ressourceParId[produit].consommation ? this.population(ville, t).besoins[produit] : null,
      acheteursPnj: this.acheteursPnj(ville, produit),
      categorie: p.categorie,
      filieres: (R.filieresDuProduit[produit] || []).map((f) => ({ id: f, nom: R.filiereParId[f].nom })),
      reseau: p.conditionnement === 'reseau' ? this.reseau(ville) : null,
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
            .filter((l) => l.ville === ville && (lieux.estVehicule(l) ? l.statut === 'parque' : l.statut === 'actif' || l.statut === 'chantier') && lieux.accepte(R, l, produit))
            .map((l) => ({ id: l.id, nom: l.nom, vehicule: lieux.estVehicule(l), disponible: Math.floor(lieux.disponible(l, produit) + EPS), placeLibre: Math.floor(lieux.quantiteQuiTient(R, l, produit)) })),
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
    for (const a of Object.values(this.etat.agents)) parType[a.concurrent ? 'concurrent' : (a.type === 'reseau' ? 'pnj' : a.type)] += a.argent;
    return {
      masse: explique(euros(masse), '€', lignesTot, 'argent-sources-puits', 'Masse monétaire'),
      repartition: explique(euros(masse), '€', [
        ligne('Habitants', euros(parType.population), '€'),
        ligne('Établissements, comptoirs de négoce, ports, transporteurs et réseau électrique', euros(parType.pnj), '€'),
        ligne('Joueurs (fortunes personnelles)', euros(parType.joueur), '€'),
        ligne('Entreprises des joueurs (trésoreries, découverts compris)', euros(parType.entreprise), '€'),
        ligne('Entreprises concurrentes nées en cours de partie', euros(parType.concurrent), '€'),
      ], 'argent-sources-puits', 'Qui détient l\'argent ?'),
      aujourdhui: detail(f.duJour),
      hier: detail(f.hier),
      internesHier: Object.entries(argent.INTERNES).map(([cat, nom]) => ({ nom, montant: explique(euros(f.internesHier[cat] || 0), '€', [ligne("Transfert interne : ne crée ni ne détruit d'argent.")], 'argent-sources-puits', nom) })),
      cours: Object.entries(this.etat.cours || {}).map(([nom, valeur]) => ({
        nom: this.regles.ressourceParId[nom] ? this.regles.ressourceParId[nom].nom : nom,
        valeur: explique(arrondi(valeur, 3), '', [
          ligne('Indice du cours mondial (1 = niveau normal)', arrondi(valeur, 3)),
          ligne("Il multiplie le prix mondial de ce produit (importations et exportations par les ports et les frontières)."),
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
