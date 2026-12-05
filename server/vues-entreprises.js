'use strict';
/*
 * Vues des entreprises des joueurs (P2) : entreprises, sites, immobilier, logistique,
 * bourse de fret, finances (compte de résultat, bilan, marges), notifications.
 *
 * Comme pour P1 (indicateurs.js), chaque nombre envoyé au navigateur est une valeur expliquée :
 * valeur + unité + décomposition + lien vers la page du wiki. Ce module ne modifie jamais le monde.
 */
const { explique, ligne, euros } = require('./explication');
const { heureLocale } = require('./temps-paris');
const E = require('./moteur/entreprises');
const compta = require('./moteur/compta');
const lieux = require('./moteur/lieux');
const ordres = require('./moteur/ordres');
const transport = require('./moteur/transport');
const fret = require('./moteur/fret');
const production = require('./moteur/production');
const immobilier = require('./moteur/immobilier');
const { siteImplantable } = require('./regles');
const valorisation = require('./moteur/valorisation');
const cessions = require('./moteur/cessions');
const evenements = require('./moteur/evenements');
const usureMod = require('./moteur/usure');
const { H, J, EPS, EPS_VIDE } = require('./constantes');
const { arrondi, pct } = require('./utilitaires');

const fmtH = (h) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

class VuesEntreprises {
  constructor(app) {
    this.app = app;
  }

  get regles() { return this.app.regles; }
  get etat() { return this.app.simulation.etat; }

  heure(t) { return heureLocale(t, this.regles.parametres.temps.fuseau); }
  nomVille(id) { return this.regles.villeParId[id] ? this.regles.villeParId[id].nom : id; }
  nomProduit(id) { return this.regles.ressourceParId[id].nom; }
  sym(id) { return this.regles.ressourceParId[id].symbole; }
  // Prix indicatif d'un produit dans une ville : dernier échange, sinon meilleure offre, sinon prix de départ.
  prixMarche(ville, produit) {
    const m = this.etat.marches[ordres.cleMarche(ville, produit)];
    if (m && m.dernierPrix) return m.dernierPrix;
    if (m && m.ventes.length) return m.ventes[0].prix;
    return this.regles.prixDepart[ville][produit] || 0;
  }

  entrepriseDe(compteId, id) {
    const ent = E.entreprise(this.etat, id);
    if (!ent || ent.compteId !== compteId) return null;
    return ent;
  }

  // ----------------------------------------------------------- Résumés

  tresorerie(ent) {
    const dispo = ent.argent - ent.argentEngage;
    return explique(euros(ent.argent), '€', [
      ligne('Trésorerie (solde du compte de l\'entreprise)', euros(ent.argent), '€'),
      ligne('Bloqué (ordres d\'achat ouverts, offres de fret publiées)', euros(ent.argentEngage), '€', '−'),
      ligne('Disponible', euros(dispo), '€', '='),
      ligne('Découvert autorisé par la banque', euros(ent.decouvertMax), '€', '+'),
      ligne('Utilisable pour une dépense', euros(dispo + ent.decouvertMax), '€', '='),
      ligne(`Découvert = ${pct(this.regles.parametres.entreprises.decouvertPartCapital)} % du capital apporté (plafonné à ${euros(this.regles.parametres.entreprises.decouvertPlafond)} €), intérêts ${pct(this.regles.parametres.entreprises.tauxDecouvertAn)} % par an.`),
      ent.statut === 'cessation' ? ligne("⚠ Cessation d'activité : la trésorerie a dépassé le découvert autorisé.") : null,
    ], 'fonder-une-entreprise', `Trésorerie — ${ent.nom}`);
  }

  // Résultat du jour en cours (avec la variation des stocks depuis minuit).
  resultatDuJour(ent) {
    const c = ent.compta;
    const variation = E.valeurStocks(this.etat, ent) - c.stocksDebutJour;
    const lignes = [];
    let total = variation;
    for (const [poste, def] of Object.entries(compta.POSTES)) {
      const m = poste === 'variation_stocks' ? variation : c.duJour[poste] || 0;
      if (poste !== 'variation_stocks') total += m;
      if (Math.abs(m) >= 0.5) lignes.push(ligne(def.nom, euros(m), '€', m >= 0 ? '+' : '−'));
    }
    lignes.push(ligne('Résultat depuis minuit', euros(total), '€', '='));
    return explique(euros(total), '€', lignes, 'la-comptabilite', `Résultat du jour — ${ent.nom}`);
  }

  fortune(joueur) {
    return explique(euros(joueur.argent - joueur.argentEngage), '€', [
      ligne('Fortune personnelle (hors entreprises)', euros(joueur.argent), '€'),
      ligne("Elle sert à fonder des entreprises (capital) ou à les renflouer (apport). Les dividendes de vos entreprises y arrivent."),
    ], 'fonder-une-entreprise', 'Fortune personnelle');
  }

  /** Valeur d'une entreprise pour son propriétaire = capitaux propres (actif − dettes). */
  capitauxPropres(ent) {
    const stocks = E.valeurStocks(this.etat, ent);
    const im = E.immobilisations(this.etat, ent);
    return ent.argent + stocks + im.net;
  }

  /*
   * Patrimoine (tableau de bord, classement) : les stocks y sont comptés à leur valeur de marché
   * PRUDENTE (ce qu'on en tirerait en vendant tout de suite), pas à leur coût d'achat comme au bilan.
   */
  patrimoine(joueur) {
    const R = this.regles;
    const p = valorisation.patrimoine(this.etat, R, joueur);
    const V = R.parametres.valorisation;
    const lignes = [ligne('Fortune personnelle', euros(p.fortune), '€')];
    for (const x of p.parEntreprise) {
      lignes.push(ligne(`${x.ent.nom} : trésorerie`, euros(x.tresorerie), '€', '+'));
      if (x.stocks || x.stocksCout) lignes.push(ligne(`${x.ent.nom} : stocks au prix prudent (coût d'achat : ${euros(x.stocksCout).toLocaleString('fr-FR')} €)`, euros(x.stocks), '€', '+'));
      if (x.immobilisations) lignes.push(ligne(`${x.ent.nom} : terrains, bâtiments, véhicules (valeur nette)`, euros(x.immobilisations), '€', '+'));
    }
    lignes.push(ligne('Patrimoine', euros(p.total), '€', '='));
    lignes.push(ligne(`Prix prudent d'un stock = le plus bas entre le dernier cours et la meilleure demande d'achat de la ville, moins la taxe et ${pct(V.decoteLiquidite)} % de décote (${pct(V.decoteSansAcheteur)} % s'il n'y a aucun acheteur).`));
    return explique(euros(p.total), '€', lignes, 'le-classement', 'Patrimoine');
  }

  resume(compteId) {
    const joueur = this.app.simulation.agentJoueur(compteId);
    if (!joueur) return null;
    const ents = E.entreprisesDe(this.etat, compteId);
    return {
      fortune: this.fortune(joueur),
      patrimoine: this.patrimoine(joueur),
      capitalDepart: euros(this.regles.parametres.argent.capitalDepartJoueur),
      parametres: {
        nombreMax: this.regles.parametres.entreprises.nombreMaxParJoueur,
        capitalMinimum: euros(this.regles.parametres.entreprises.capitalMinimum),
      },
      entreprises: ents.map((ent) => ({
        id: ent.id, nom: ent.nom, siege: ent.siege, nomSiege: this.nomVille(ent.siege), statut: ent.statut,
        tresorerie: this.tresorerie(ent),
        resultatJour: this.resultatDuJour(ent),
        nbSites: ent.sites.length, nbVehicules: ent.vehicules.length, nbRegles: ent.regles.length,
        sites: ent.sites.map((id) => this.etat.sites[id]).map((s) => ({ id: s.id, nom: s.nom, ville: s.ville, etatProd: s.etatProd, texte: production.RAISONS[s.etatProd] || s.etatProd })),
      })),
      nonLues: this.app.stockage.nbNonLues(compteId),
    };
  }

  // ----------------------------------------------------------- Lieux

  stockLieu(l) {
    return Object.keys(l.stocks).filter((p) => l.stocks[p] > EPS_VIDE).map((p) => {
      const q = l.stocks[p];
      const eng = lieux.engage(l, p);
      const cm = lieux.coutMoyen(l, p);
      const pertes = this.regles.ressourceParId[p].pertesParJour;
      return {
        produit: p, nom: this.nomProduit(p), symbole: this.sym(p), disponible: Math.floor(lieux.disponible(l, p) + EPS),
        quantite: explique(arrondi(q, 1), this.sym(p), [
          ligne('En stock', arrondi(q, 2), this.sym(p)),
          ligne('Réservé (ordres de vente, fret)', arrondi(eng, 2), this.sym(p), '−'),
          ligne('Disponible', arrondi(q - eng, 2), this.sym(p), '='),
          ligne('Coût moyen d\'une unité (prix payé, taxe comprise, ou coût des intrants)', euros(cm), `€/${this.sym(p)}`),
          ligne('Valeur du stock', euros(l.valeurs[p] || 0), '€'),
          pertes ? ligne(`Produit périssable : ${pct(pertes)} % du stock non réservé se perd chaque jour.`) : null,
        ], 'la-comptabilite', `${this.nomProduit(p)} — ${l.nom}`),
      };
    });
  }

  occupation(l) {
    const c = lieux.capacite(this.regles, l);
    const o = lieux.occupation(this.regles, l);
    const ratio = Math.max(o.m3 / c.m3, Number.isFinite(c.t) ? o.t / c.t : 0);
    const lignes = [ligne('Volume occupé (marchandises + place réservée)', arrondi(o.m3, 1), 'm³'), ligne('Volume disponible au total', c.m3, 'm³')];
    if (Number.isFinite(c.t)) lignes.push(ligne('Poids chargé', arrondi(o.t, 2), 't'), ligne('Charge utile', c.t, 't'));
    lignes.push(ligne('Remplissage (le plus contraignant du poids et du volume)', pct(ratio), '%', '='));
    return explique(pct(ratio), '%', lignes, lieux.estVehicule(l) ? 'le-transport' : 'l-immobilier', `Remplissage — ${l.nom}`);
  }

  /** Un chantier qui attend ses matériaux : ce qui est là, ce qui manque (infobulle). */
  chantier(s) {
    const manque = immobilier.materiauxManquants(this.regles, s);
    const lignes = Object.entries(manque).map(([p, m]) => ligne(`${this.nomProduit(p)} : ${arrondi(m.presents, 1)} sur ${m.requis} ${this.sym(p)}${m.manque > EPS ? ` — il manque ${arrondi(m.manque, 1)} ${this.sym(p)}` : ' ✓'}`));
    const reste = Object.values(manque).filter((m) => m.manque > EPS).length;
    lignes.push(ligne(reste ? 'Les travaux commenceront dès que tous les matériaux seront livrés sur le chantier (achat sur le marché de la ville avec ce chantier comme lieu de livraison, ou par camion).' : 'Tout est là : les travaux commencent.'));
    return {
      manque: Object.entries(manque).filter(([, m]) => m.manque > EPS).map(([p, m]) => ({ produit: p, nom: this.nomProduit(p), symbole: this.sym(p), manque: arrondi(m.manque, 1), requis: m.requis })),
      etat: explique(reste ? `${reste} matériau(x) manquant(s)` : 'complet', '', lignes, 'construire-un-site', `Chantier — ${s.nom}`),
    };
  }

  /*
   * P5 : usure, rendement et entretien d'un site (joueurs ET PNJ : mêmes règles). Tout est expliqué par infobulle.
   */
  usureSite(s, type) {
    const R = this.regles;
    const U = R.parametres.usure;
    const usure = s.usure || 0;
    const rend = usureMod.rendement(R, usure);
    const part = Math.min(U.partEntretien, usure);
    const need = usureMod.besoins(R, type, part);
    const parJour = usureMod.usureParJour(R, type, U.utilisationTypique);
    return {
      pct: pct(usure),
      niveau: usure >= U.alerte ? 'alerte' : usure > U.seuilGene ? 'gene' : 'bon',
      texte: usureMod.etatTexte(R, usure),
      explication: explique(pct(usure), '%', [
        ligne("Usure : 0 % = neuf, 100 % = le site s'arrête."),
        ligne(`À un taux d'utilisation courant de ${pct(U.utilisationTypique)} %, ce type de site s'use d'environ`, pct(parJour), '% par jour'),
        ligne(`Jusqu'à ${pct(U.seuilGene)} % d'usure, aucun effet ; au-delà le rendement baisse jusqu'à ${pct(U.rendementMin)} % à 100 %.`),
        ligne('Rendement actuel (production réelle ÷ capacité)', pct(rend), '%'),
        ligne(`Un entretien remet à neuf ${pct(U.partEntretien)} % d'usure et consomme des matériaux (${Object.entries(need.materiaux).map(([p, q]) => `${q} ${this.nomProduit(p).toLowerCase()}`).join(', ') || 'aucun'}) et ${euros(need.cout)} € de main-d'œuvre versée aux habitants.`),
        ligne(s.entretienAuto === false ? "L'entretien automatique est désactivé." : `Entretien automatique : déclenché à ${pct(U.seuilEntretienAuto)} % d'usure, si les matériaux sont en stock.`),
      ], 'l-usure-et-l-entretien', `Usure — ${s.nom}`),
      rendement: pct(rend),
      entretienAuto: s.entretienAuto !== false,
      entretiens: s.entretiens || 0,
      prochainEntretien: { part: pct(part), materiaux: Object.entries(need.materiaux).map(([p, q]) => ({ produit: p, nom: this.nomProduit(p), symbole: this.sym(p), quantite: q, presents: arrondi(lieux.disponible(s, p), 1) })), coutMainOeuvre: euros(need.cout) },
    };
  }

  site(s, ent) {
    const R = this.regles;
    const type = R.siteParId[s.type];
    const P = R.parametres.entreprises;
    const rec = type.recette ? R.recetteParId[type.recette] : null;
    const emp = this.etat.emplacements[s.emplacement];
    const vue = {
      id: s.id, nom: s.nom, type: s.type, nomType: type.nom, categorie: type.categorie, ville: s.ville, nomVille: this.nomVille(s.ville),
      statut: s.statut, etatProd: s.etatProd, texteEtat: production.RAISONS[s.etatProd] || s.etatProd,
      finConstruction: s.statut === 'construction' ? s.finConstruction : null,
      chantier: s.statut === 'chantier' ? this.chantier(s) : null,
      employes: s.employes, employesMax: type.employesMax,
      stocks: this.stockLieu(s), occupation: this.occupation(s),
      emplacement: emp ? { id: emp.id, mode: emp.mode, loyerJour: euros(emp.loyerJour) } : null,
      salaires: explique(euros(s.employes * P.salaireJourEmploye), '€/jour', [
        ligne(`${s.employes} employé(s) × ${euros(P.salaireJourEmploye)} € par jour (salaire chargé)`, euros(s.employes * P.salaireJourEmploye), '€/jour'),
        ligne(`Versés en continu aux habitants de ${this.nomVille(s.ville)} : leur épargne et leur pouvoir d'achat augmentent.`),
        ent.statut !== 'active' ? ligne("Suspendus pendant la cessation d'activité (chômage technique).") : null,
      ], 'les-employes', `Salaires — ${s.nom}`),
      ordres: ordres.ordresDuLieu(this.etat, ent, s.id).map((o) => this.app.indicateurs.ordreVue(o)),
    };
    if (s.statut === 'actif' && s.usure !== undefined) vue.usure = this.usureSite(s, type);
    if (rec) {
      const cap = type.capaciteJour * (s.employes / type.employesMax);
      const out = rec.sortie;
      vue.recette = { id: rec.id, nom: rec.nom, sortie: out, nomSortie: this.nomProduit(out), entrees: Object.entries(rec.entrees).map(([p, q]) => ({ produit: p, nom: this.nomProduit(p), parUnite: q, symbole: this.sym(p) })) };
      vue.capacite = explique(arrondi(cap, 1), `${this.sym(out)}/jour`, [
        ligne(`Capacité à plein effectif (${type.employesMax} employés)`, type.capaciteJour, `${this.sym(out)}/jour`),
        ligne(`Effectif actuel : ${s.employes} / ${type.employesMax}`, arrondi(s.employes / type.employesMax, 3), '', '×'),
        ligne('Capacité actuelle', arrondi(cap, 1), `${this.sym(out)}/jour`, '='),
        ...Object.entries(rec.entrees).map(([p, q]) => ligne(`Intrant nécessaire : ${q} ${this.sym(p)} de ${this.nomProduit(p).toLowerCase()} par ${this.sym(out)}, soit par jour`, arrondi(q * cap, 1), this.sym(p))),
        ligne('Les intrants doivent être PHYSIQUEMENT dans le site.'),
      ], 'produire', `Capacité — ${s.nom}`);
      const coutTravail = s.employes > 0 ? (s.employes * P.salaireJourEmploye) / cap : 0;
      const externe = production.coutExterne(this.etat, rec);
      const prixElec = this.etat.reseau ? this.etat.reseau.prixDetail : 0;
      const elec = (rec.electriciteKWh || 0) / 1000 * prixElec;
      vue.coutUnitaire = explique(euros(coutTravail + elec + externe + rec.taxeParUnite + Object.entries(rec.entrees).reduce((a, [p, q]) => a + q * (lieux.coutMoyen(s, p) || 0), 0)), `€/${this.sym(out)}`, [
        ...Object.entries(rec.entrees).map(([p, q]) => ligne(`${this.nomProduit(p)} : ${q} ${this.sym(p)} × ${euros(lieux.coutMoyen(s, p))} € (coût moyen en stock)`, euros(q * lieux.coutMoyen(s, p)), `€/${this.sym(out)}`, '+')),
        ligne('Salaires ÷ production à pleine capacité actuelle', euros(coutTravail), `€/${this.sym(out)}`, '+'),
        rec.electriciteKWh ? ligne(`Électricité : ${rec.electriciteKWh} kWh × ${euros(prixElec / 1000)} €/kWh (prix rendu du réseau en ce moment)`, euros(elec), `€/${this.sym(out)}`, '+', 'l-electricite') : null,
        externe ? ligne("Achat à l'étranger (cours mondial)", euros(externe), `€/${this.sym(out)}`, '+') : null,
        rec.taxeParUnite ? ligne(rec.nomTaxe || 'Taxe', euros(rec.taxeParUnite), `€/${this.sym(out)}`, '+') : null,
        ligne('Hors loyer et amortissement du site.'),
      ], 'produire', `Coût de production — ${s.nom}`);
      vue.productionHier = explique(arrondi(s.production.hier, 1), this.sym(out), [ligne('Produit hier', arrondi(s.production.hier, 1), this.sym(out)), ligne("Produit aujourd'hui (depuis minuit)", arrondi(s.production.jour, 1), this.sym(out))], 'produire', `Production — ${s.nom}`);
    }
    return vue;
  }

  vehicule(v, ent, t) {
    const R = this.regles;
    const type = R.vehiculeParId[v.type];
    const vue = {
      id: v.id, nom: v.nom, type: v.type, nomType: type.nom, mode: v.mode, entreprise: ent.id, nomEntreprise: ent.nom,
      statut: v.statut, ville: v.ville, nomVille: v.ville ? this.nomVille(v.ville) : null, conditionnements: type.conditionnements,
      stocks: this.stockLieu(v), occupation: this.occupation(v),
      fret: v.fret.map((f) => {
        const o = this.etat.fret.offres.find((x) => x.id === f.offre);
        return o ? { id: o.id, nature: o.nature, destination: o.destination, nomDestination: this.nomVille(o.destination), echeanceT: o.echeanceT, remuneration: euros(o.remuneration) } : null;
      }).filter(Boolean),
      usure: explique(pct(v.usure), '%', [
        ligne('Kilomètres parcourus', Math.round(v.km), 'km'),
        ligne(`Révision obligatoire tous les ${type.kmRevision.toLocaleString('fr-FR')} km (100 %)`),
        ligne(`Surconsommation due à l'usure`, pct(R.parametres.transport.penaliteUsureConso * Math.min(1, v.usure)), '%'),
        ligne(`Révision : ${euros(type.coutRevision)} €, ${type.heuresRevision} h`),
      ], 'le-transport', `Usure — ${v.nom}`),
      reservoir: explique(arrondi(v.reservoir.q, 2), 'hL', [ligne('Carburant restant dans le réservoir (reste du dernier plein)', arrondi(v.reservoir.q, 2), 'hL'), ligne('Valeur', euros(v.reservoir.valeur), '€')], 'le-transport', `Réservoir — ${v.nom}`),
      coutJour: explique(euros(type.chauffeurJour + (v.mode === 'location' ? type.locationJour : v.valeurAmortissable / (v.amortissementAns * 365))), '€/jour', [
        ligne('Chauffeur (salaire chargé, versé en continu)', euros(type.chauffeurJour), '€/jour'),
        v.mode === 'location' ? ligne('Location', euros(type.locationJour), '€/jour', '+') : ligne(`Amortissement (${euros(v.valeurAchat)} € sur ${v.amortissementAns} ans)`, euros(v.valeurAmortissable / (v.amortissementAns * 365)), '€/jour', '+'),
        ligne('Coûts fixes par jour, que le véhicule roule ou non. En plus : carburant et entretien au km.'),
      ], 'le-transport', `Coût fixe — ${v.nom}`),
      navette: v.navette ? {
        de: v.navette.de, vers: v.navette.vers,
        nomDe: (this.etat.sites[v.navette.de] || {}).nom, nomVers: (this.etat.sites[v.navette.vers] || {}).nom,
        aller: v.navette.aller, retour: v.navette.retour, remplissageMin: pct(v.navette.remplissageMin), blocage: v.navette.blocage, attente: v.navette.attente || null, tours: Math.floor(v.navette.tours),
      } : null,
      finRevision: v.finRevision,
      ordres: ordres.ordresDuLieu(this.etat, ent, v.id).map((o) => this.app.indicateurs.ordreVue(o)),
    };
    if (v.trajet) {
      const tr = v.trajet;
      const d = transport.dureeTrajet(R, v.type, tr.km);
      const avancement = Math.min(1, Math.max(0, (t - tr.departT) / (tr.arriveeT - tr.departT)));
      vue.trajet = {
        de: tr.de, vers: tr.vers, nomDe: this.nomVille(tr.de), nomVers: this.nomVille(tr.vers), departT: tr.departT, arriveeT: tr.arriveeT, km: tr.km,
        destination: tr.destination ? (this.etat.sites[tr.destination] || {}).nom : null,
        arrivee: explique(this.heure(tr.arriveeT).texte, '', [
          ligne(`Départ de ${this.nomVille(tr.de)} : ${this.heure(tr.departT).texte}`),
          ligne(`Distance routière : ${tr.km} km`),
          ligne(`Conduite : ${tr.km} km ÷ ${type.vitesseKmH} km/h`, arrondi(d.conduite, 2), 'h'),
          d.pauses ? ligne(`${d.pauses} pause(s) de ${R.parametres.transport.pauseH * 60} min`, arrondi(d.pauses * R.parametres.transport.pauseH, 2), 'h', '+') : null,
          d.repos ? ligne(`${d.repos} repos de ${R.parametres.transport.reposH} h (le chauffeur dort)`, d.repos * R.parametres.transport.reposH, 'h', '+') : null,
          ligne('Durée totale', fmtH(d.heures), '', '='),
          ligne(`Avancement : ${pct(avancement)} %`),
        ], 'le-transport', `Arrivée prévue — ${v.nom}`),
        avancement,
      };
    }
    return vue;
  }

  /** Estimation détaillée d'un trajet (durée, coûts) pour un véhicule garé. */
  estimation(compteId, vid, vers) {
    const v = this.etat.vehicules[vid];
    if (!v) return null;
    const ent = this.entrepriseDe(compteId, v.ent);
    if (!ent || v.statut !== 'parque' || !this.regles.villeParId[vers] || vers === v.ville) return null;
    const R = this.regles;
    const type = R.vehiculeParId[v.type];
    const e = transport.estimerTrajet(this.etat, R, ent, v, vers);
    return {
      duree: explique(fmtH(e.duree.heures), '', [
        ligne(`Conduite : ${e.km} km ÷ ${type.vitesseKmH} km/h`, arrondi(e.duree.conduite, 2), 'h'),
        e.duree.pauses ? ligne(`${e.duree.pauses} pause(s) de 45 min`, arrondi(e.duree.pauses * 0.75, 2), 'h', '+') : null,
        e.duree.repos ? ligne(`${e.duree.repos} repos de ${R.parametres.transport.reposH} h`, e.duree.repos * R.parametres.transport.reposH, 'h', '+') : null,
        ligne('Durée totale', fmtH(e.duree.heures), '', '='),
      ], 'le-transport', 'Durée du trajet'),
      cout: explique(euros(e.total), '€', [
        ligne(`Carburant : ${arrondi(e.carburantHL, 2)} hL × ${euros(e.prixCarburant)} € (prix à la pompe ici)`, euros(e.coutCarburant), '€'),
        ligne(`  = ${e.km} km × ${type.consoHL100} hL/100 km × (1 + usure ${pct(Math.min(1, v.usure))} % × ${R.parametres.transport.penaliteUsureConso})`),
        ligne(`Entretien : ${e.km} km × ${euros(type.entretienKm)} €${e.reductionDepot ? ` − ${pct(e.reductionDepot)} % (dépôt)` : ''}`, euros(e.entretien), '€', '+'),
        ligne(`Chauffeur pendant le trajet : ${euros(type.chauffeurJour)} €/jour × ${arrondi(e.duree.heures, 1)} h`, euros(e.chauffeur), '€', '+'),
        ligne('Coût du trajet (hors location ou amortissement du véhicule)', euros(e.total), '€', '='),
        ligne("Le carburant vient d'abord du réservoir, puis de vos stocks dans la ville, puis de la pompe (marché local)."),
      ], 'le-transport', 'Coût estimé du trajet'),
      km: e.km,
    };
  }

  regleVue(r) {
    const nomLieu = (id) => { const l = lieux.lieu(this.etat, id); return l ? l.nom : '—'; };
    const p = this.nomProduit(r.produit);
    let texte;
    if (r.type === 'achat') texte = `Maintenir ${r.stockCible} ${this.sym(r.produit)} de ${p.toLowerCase()} dans ${nomLieu(r.lieu)}, en payant au plus ${euros(r.prix).toFixed(2)} €`;
    else if (r.type === 'vente') texte = `Vendre le ${p.toLowerCase()} de ${nomLieu(r.lieu)} au-delà de ${r.stockMin} ${this.sym(r.produit)}, ${r.mode === 'aligne' ? `un centime sous la concurrence, jamais sous ${euros(r.prix).toFixed(2)} €` : `à ${euros(r.prix).toFixed(2)} €`}`;
    else texte = `Si ${nomLieu(r.vers)} a moins de ${r.seuil} ${this.sym(r.produit)} de ${p.toLowerCase()}, le remonter à ${r.stockCible} depuis ${nomLieu(r.depuis)}`;
    return { id: r.id, type: r.type, actif: r.actif, texte, etat: r.etat, faitJour: arrondi(r.faitJour || 0, 1), faitHier: arrondi(r.faitHier || 0, 1), symbole: this.sym(r.produit) };
  }

  entreprise(compteId, id, t) {
    const ent = this.entrepriseDe(compteId, id);
    if (!ent) return null;
    const etat = this.etat;
    return {
      id: ent.id, nom: ent.nom, siege: ent.siege, nomSiege: this.nomVille(ent.siege), statut: ent.statut, creeLe: this.heure(ent.creeLe).texte,
      tresorerie: this.tresorerie(ent),
      resultatJour: this.resultatDuJour(ent),
      capital: explique(euros(ent.compta.capital), '€', [ligne('Capital apporté depuis votre fortune personnelle (création + apports)', euros(ent.compta.capital), '€'), ligne('Dividendes déjà versés', euros(ent.compta.dividendes), '€')], 'fonder-une-entreprise', 'Capital'),
      sites: ent.sites.map((sid) => this.site(etat.sites[sid], ent)),
      emplacements: ent.emplacements.map((eid) => etat.emplacements[eid]).map((e) => ({
        id: e.id, ville: e.ville, nomVille: this.nomVille(e.ville), taille: e.taille, nomTaille: this.regles.immobilier.emplacements[e.taille].nom, numero: e.numero,
        mode: e.mode, site: e.site, loyerJour: explique(euros(e.loyerJour), '€/jour', [ligne('Loyer versé en continu aux habitants (propriétaires)')], 'l-immobilier', 'Loyer'),
      })),
      vehicules: ent.vehicules.map((vid) => this.vehicule(etat.vehicules[vid], ent, t)),
      regles: ent.regles.map((r) => this.regleVue(r)),
      ordres: ordres.ordresOuverts(etat, ent).map((o) => ({ ...this.app.indicateurs.ordreVue(o), lieu: o.lieu, regle: o.regle || null })),
      journal: ent.compta.journal.slice(0, 25).map((j) => ({ heure: j.t ? this.heure(j.t).texte : '', libelle: j.libelle, montant: euros(j.montant) })),
    };
  }

  // ----------------------------------------------------------- Immobilier

  immobilier(ville, compteId) {
    const R = this.regles;
    const v = R.villeParId[ville];
    const etat = this.etat;
    const emplacements = Object.values(etat.emplacements).filter((e) => e.ville === ville).map((e) => {
      const p = immobilier.prixEmplacement(R, v, e.taille, e.numero);
      const proprio = e.ent ? etat.agents[e.ent] : null;
      const lignes = (base, valeur, u) => [
        ligne(`Prix de base d'un ${R.immobilier.emplacements[e.taille].nom.toLowerCase()}`, euros(base), u),
        ligne(`Taille de la ville : (${v.population.toLocaleString('fr-FR')} hab. ÷ 500 000)^0,3`, arrondi(p.facteurs.taille, 3), '', '×'),
        ligne('Niveau de revenu de la ville', v.revenuRelatif, '', '×'),
        ligne("Situation de l'emplacement (entre 0,9 et 1,1)", arrondi(p.facteurs.variation, 2), '', '×'),
        ligne('Prix', euros(valeur), u, '='),
        ligne('Versé aux habitants de la ville (propriétaires).'),
      ];
      return {
        id: e.id, taille: e.taille, nomTaille: R.immobilier.emplacements[e.taille].nom, numero: e.numero,
        prixAchat: explique(euros(e.prixAchat), '€', lignes(R.immobilier.emplacements[e.taille].prixAchat, e.prixAchat, '€'), 'l-immobilier', `Prix d'achat — n°${e.numero}`),
        loyerJour: explique(euros(e.loyerJour), '€/jour', lignes(R.immobilier.emplacements[e.taille].loyerJour, e.loyerJour, '€/jour'), 'l-immobilier', `Loyer — n°${e.numero}`),
        libre: !e.ent, occupant: proprio ? proprio.nom : null, mien: proprio ? proprio.compteId === compteId : false,
        site: e.site ? R.siteParId[etat.sites[e.site].type].nom : null,
      };
    });
    const max = production.maxEmployesVille(R, ville);
    const pris = production.employesVille(etat, ville);
    return {
      ville, nomVille: v.nom, tags: v.tags,
      emplacements,
      typesSites: R.sites.filter((s) => !s.pnjSeulement).map((s) => ({
        id: s.id, nom: s.nom, emplacement: s.emplacement, categorie: s.categorie, possible: siteImplantable(s, v),
        condition: s.implantation && s.implantation.si ? s.implantation.si : null,
        cout: explique(euros(s.construction.cout), '€', [
          ligne('Travaux et équipements (payés à des fournisseurs hors du jeu)', euros(s.construction.cout), '€'),
          ...Object.entries(s.construction.materiaux || {}).map(([m, q]) => ligne(`Matériau à livrer sur le chantier : ${this.nomProduit(m).toLowerCase()}, environ ${euros(this.prixMarche(ville, m) * q)} € au prix du marché`, q, this.sym(m))),
          ligne(`Durée des travaux : ${s.construction.heures} h, comptées à partir de la livraison de tous les matériaux`),
          ligne(`Amorti sur ${s.amortissementAns} ans`),
        ], 'construire-un-site', `Aménager : ${s.nom}`),
        heures: s.construction.heures,
        debutant: Boolean(s.debutant),
        materiaux: Object.entries(s.construction.materiaux || {}).map(([m, q]) => ({ produit: m, nom: this.nomProduit(m), q, symbole: this.sym(m) })),
      })),
      mainOeuvre: explique(max - pris, 'pers.', [
        ligne(`Main-d'œuvre disponible pour les entreprises des joueurs (${pct(R.parametres.entreprises.partPopulationEmployable)} % des habitants)`, max, 'pers.'),
        ligne('Déjà employés par les joueurs', pris, 'pers.', '−'),
        ligne('Encore recrutables', max - pris, 'pers.', '='),
      ], 'les-employes', `Main-d'œuvre — ${v.nom}`),
    };
  }

  // ----------------------------------------------------------- Logistique

  logistique(compteId, t) {
    const ents = E.entreprisesDe(this.etat, compteId);
    const vehicules = [];
    const sites = [];
    for (const ent of ents) {
      for (const vid of ent.vehicules) vehicules.push(this.vehicule(this.etat.vehicules[vid], ent, t));
      for (const sid of ent.sites) {
        const s = this.etat.sites[sid];
        sites.push({ id: s.id, nom: s.nom, ville: s.ville, nomVille: this.nomVille(s.ville), entreprise: ent.id, statut: s.statut, stocks: this.stockLieu(s).map((x) => ({ produit: x.produit, nom: x.nom, disponible: x.disponible, symbole: x.symbole })) });
      }
    }
    const types = this.regles.vehicules.map((v) => ({
      id: v.id, nom: v.nom, conditionnements: v.conditionnements, chargeT: v.chargeT, volumeM3: v.volumeM3,
      prixAchat: euros(v.prixAchat), locationJour: euros(v.locationJour), chauffeurJour: euros(v.chauffeurJour),
    }));
    return { vehicules, sites, types, entreprises: ents.map((e) => ({ id: e.id, nom: e.nom, siege: e.siege })) };
  }

  /* Explication du prix d'un lot de négociant (enchère montante vers le coût de revient du transporteur PNJ). */
  lignesEnchere(o, exp) {
    const R = this.regles;
    const FP = R.parametres.fretPnj;
    const c = o.coutPnj || {};
    const type = R.vehiculeParId[c.type];
    const lignes = [
      ligne(`Plafond = prix du transporteur PNJ de ${this.nomVille(o.origine)} (${type ? type.nom.toLowerCase() : 'camion'} rempli à ${pct(c.part || 0)} %, aller et retour à vide) :`, null, '', '', 'les-transporteurs-pnj'),
      ligne('Chargement (forfait)', euros(c.fixe || 0), '€'),
      ligne('Carburant', euros(c.carburant || 0), '€', '+'),
      ligne(`Chauffeur (jours de route ÷ ${pct(FP.tauxUtilisation)} % d'utilisation)`, euros(c.chauffeur || 0), '€', '+'),
      ligne('Camion : amortissement et révision', euros(c.vehicule || 0), '€', '+'),
      ligne('Entretien', euros(c.entretien || 0), '€', '+'),
      ligne('Marge du transporteur PNJ', `${pct(FP.margeTransporteurPnj)} %`, '', '×'),
    ];
    if (o.facteurMonde) lignes.push(ligne('Effet des événements (grève...)', arrondi(o.facteurMonde, 2), '', '×'));
    lignes.push(
      ligne('Plafond', euros(o.plafond), '€', '='),
      ligne(`Enchère : le négociant propose d'abord ${pct(FP.partDepartEnchere)} % du plafond, puis le prix monte jusqu'au plafond à ${this.heure(o.limitePnjT).texte.slice(-5)}. Prix actuel :`, euros(o.remuneration), '€'),
      ligne(`Payée à la livraison par ${exp}. En retard : ${pct(R.parametres.fret.partRetard)} % seulement.`),
      ligne(`Réservé aux joueurs jusqu'à ${this.heure(o.limitePnjT).texte.slice(-5)} ; ensuite, le transporteur PNJ l'emmène en convoi, payé au plafond.`, null, '', '', 'les-transporteurs-pnj'),
      ligne('Lot trop gros pour votre camion ? Vous prenez ce qui tient, le reste reste proposé.'),
    );
    return lignes;
  }

  offreVue(o, compteId, t) {
    const R = this.regles;
    const ta = fret.tarif(R, o.t, o.km);
    const d = fret.dureeReference(R, o.km);
    const agentExp = this.etat.agents[o.expediteur];
    const exp = o.expediteur.startsWith('pop:') ? `Habitants de ${this.nomVille(o.expediteur.slice(4))}`
      : o.pnj ? `${(R.pnjParId[o.expediteur] || { nom: o.expediteur }).nom} (PNJ)` : (agentExp ? agentExp.nom : o.expediteur);
    const mien = !o.pnj && !o.expediteur.startsWith('pop:') && Boolean(agentExp) && agentExp.compteId === compteId;
    const cond = o.produit ? R.ressourceParId[o.produit].conditionnement : 'general';
    return {
      id: o.id, nature: o.nature, origine: o.origine, destination: o.destination, nomOrigine: this.nomVille(o.origine), nomDestination: this.nomVille(o.destination),
      km: o.km, t: o.t, m3: o.m3, conditionnement: cond, pnj: Boolean(o.pnj), produit: o.produit || null, quantite: o.quantite || null, expediteur: exp, mien, statut: o.statut,
      limitePnjT: o.pnj ? o.limitePnjT : null,
      remuneration: explique(euros(o.remuneration), '€', o.pnj && o.plafond ? this.lignesEnchere(o, exp) : o.pnj ? [
        ligne('Forfait', euros(ta.fixe), '€'),
        ligne(`${o.t} t × ${o.km} km × ${arrondi(ta.parTkm / 100, 4)} €/t·km (les petits lots paient plus à la tonne)`, euros(ta.parTkm * o.t * o.km), '€', '+'),
        ligne('Ajustement selon le négociant', arrondi(o.alea || 1, 2), '', '×'),
        ligne('Rémunération', euros(o.remuneration), '€', '='),
        ligne(`Payée à la livraison par ${exp}. En retard : ${pct(R.parametres.fret.partRetard)} % seulement.`),
        ligne(`Réservé aux joueurs jusqu'à ${this.heure(o.limitePnjT).texte.slice(-5)} ; ensuite, le transporteur PNJ de ${this.nomVille(o.origine)} l'emmène en convoi.`, null, '', '', 'les-transporteurs-pnj'),
        ligne(`Lot trop gros pour votre camion ? Vous prenez ce qui tient, le reste reste proposé.`),
      ] : o.expediteur.startsWith('pop:') ? [
        ligne('Forfait', euros(ta.fixe), '€'),
        ligne(`${o.t} t × ${o.km} km × ${arrondi(ta.parTkm / 100, 4)} €/t·km (les petits lots paient plus à la tonne)`, euros(ta.parTkm * o.t * o.km), '€', '+'),
        ligne('Ajustement selon l\'expéditeur', arrondi(o.alea || 1, 2), '', '×'),
        ligne('Rémunération', euros(o.remuneration), '€', '='),
        ligne(`Payée à la livraison par les habitants de ${this.nomVille(o.destination)}. En retard : ${pct(R.parametres.fret.partRetard)} % seulement.`),
      ] : [ligne(`Proposée par ${exp}, bloquée sur sa trésorerie jusqu'à la livraison.`), ligne(`En retard : ${pct(R.parametres.fret.partRetard)} % seulement.`)], 'la-bourse-de-fret', `Rémunération — ${o.nature}`),
      echeance: explique(this.heure(o.echeanceT).texte, '', [
        ligne(`À livrer à ${this.nomVille(o.destination)} avant cette heure.`),
        ligne(`À prendre en charge avant : ${this.heure(o.limitePriseT).texte}`),
        ligne(`Durée de référence du trajet (camion à 70 km/h, pauses comprises) : ${fmtH(d)}`),
        ligne(`Temps restant : ${fmtH(Math.max(0, (o.echeanceT - t) / H))}`),
      ], 'la-bourse-de-fret', 'Échéance'),
      echeanceT: o.echeanceT, limitePriseT: o.limitePriseT,
      transporteur: o.transporteur ? this.etat.agents[o.transporteur].nom : null,
    };
  }

  fret(compteId, t) {
    const offres = this.etat.fret.offres;
    const mesEnts = new Set(E.entreprisesDe(this.etat, compteId).map((e) => e.id));
    return {
      ouvertes: offres.filter((o) => o.statut === 'ouverte').sort((a, b) => a.limitePriseT - b.limitePriseT).map((o) => this.offreVue(o, compteId, t)),
      miennes: offres.filter((o) => mesEnts.has(o.expediteur) || mesEnts.has(o.transporteur)).slice(-30).reverse().map((o) => this.offreVue(o, compteId, t)),
      vehiculesGares: E.entreprisesDe(this.etat, compteId).flatMap((ent) => ent.vehicules.map((vid) => this.etat.vehicules[vid])
        .filter((v) => v.statut === 'parque' && !v.navette)
        .map((v) => ({ id: v.id, nom: v.nom, ville: v.ville, conditionnements: this.regles.vehiculeParId[v.type].conditionnements, libre: lieux.placeLibre(this.regles, v) }))),
    };
  }

  // ----------------------------------------------------------- Finances

  finances(compteId, id, periode, t) {
    const ent = this.entrepriseDe(compteId, id);
    if (!ent) return null;
    const nbJours = periode === 'mois' ? 30 : periode === 'semaine' ? 7 : 1;
    const jourMin = this.heure(t - (nbJours - 1) * J).date;
    const lignesBase = this.app.stockage.comptaDepuis(ent.id, jourMin).filter((l) => l.jour !== ent.compta.jour);
    const stocks = E.valeurStocks(this.etat, ent);
    // Agrégation : postes du compte de résultat (objet '') et analytique (objet = site, véhicule, produit).
    const postes = {};
    const analytique = {};
    const ajouter = (objet, poste, m) => {
      if (!objet) postes[poste] = (postes[poste] || 0) + m;
      else {
        analytique[objet] = analytique[objet] || {};
        analytique[objet][poste] = (analytique[objet][poste] || 0) + m;
      }
    };
    for (const l of lignesBase) ajouter(l.objet, l.poste, l.montant);
    for (const [p, m] of Object.entries(ent.compta.duJour)) ajouter('', p, m);
    ajouter('', 'variation_stocks', stocks - ent.compta.stocksDebutJour);
    for (const [o, ps] of Object.entries(ent.compta.analytiqueJour)) for (const [p, m] of Object.entries(ps)) ajouter(o, p, m);

    const titrePeriode = { jour: "aujourd'hui (depuis minuit)", semaine: 'sur 7 jours', mois: 'sur 30 jours' }[periode] || '';
    const lignesCR = [];
    let produits = 0;
    let charges = 0;
    for (const [poste, def] of Object.entries(compta.POSTES)) {
      const m = postes[poste] || 0;
      if (Math.abs(m) < 0.5) continue;
      if (m >= 0) produits += m; else charges += m;
      lignesCR.push({ poste, nom: def.nom, type: def.type, montant: explique(euros(m), '€', [ligne(def.description), ligne(`Total ${titrePeriode}`, euros(m), '€')], 'la-comptabilite', def.nom) });
    }
    const resultat = produits + charges;
    const im = E.immobilisations(this.etat, ent);
    const cp = ent.compta.capital - ent.compta.dividendes;
    const resCumule = compta.resultatCumule(ent, stocks);
    const actif = im.net + stocks + Math.max(0, ent.argent);
    const passif = cp + resCumule + Math.max(0, -ent.argent);
    const theorique = compta.tresorerieTheorique(ent);

    const marge = (objet, nom, wiki) => {
      const a = analytique[objet] || {};
      const total = Object.values(a).reduce((x, y) => x + y, 0);
      const lignes = Object.entries(a).filter(([, m]) => Math.abs(m) >= 0.5).map(([p, m]) => ligne((compta.POSTES[p] || compta.ANALYTIQUES[p]).nom, euros(m), '€', m >= 0 ? '+' : '−'));
      lignes.push(ligne(`Marge ${titrePeriode}`, euros(total), '€', '='));
      return { objet, nom, marge: explique(euros(total), '€', lignes, wiki, `Marge — ${nom}`) };
    };
    const marges = {
      sites: ent.sites.map((sid) => marge(sid, this.etat.sites[sid].nom, 'la-comptabilite')),
      vehicules: ent.vehicules.map((vid) => marge(vid, this.etat.vehicules[vid].nom, 'la-comptabilite')),
      produits: Object.keys(analytique).filter((o) => o.startsWith('p:')).map((o) => marge(o, this.nomProduit(o.slice(2)), 'la-comptabilite')),
    };

    return {
      id: ent.id, nom: ent.nom, statut: ent.statut, periode,
      tresorerie: this.tresorerie(ent),
      compteDeResultat: {
        lignes: lignesCR,
        produits: explique(euros(produits), '€', [ligne('Ventes, fret et variation positive des stocks')], 'la-comptabilite', 'Total des produits'),
        charges: explique(euros(charges), '€', [ligne('Achats, salaires, énergie, carburant, loyers, entretien, taxes, intérêts, amortissements...')], 'la-comptabilite', 'Total des charges'),
        resultat: explique(euros(resultat), '€', [ligne('Total des produits', euros(produits), '€'), ligne('Total des charges', euros(charges), '€', '+'), ligne(`Résultat ${titrePeriode}`, euros(resultat), '€', '=')], 'la-comptabilite', 'Résultat'),
      },
      bilan: {
        immobilisations: explique(euros(im.net), '€', [
          ligne('Terrains et locaux achetés (non amortis)', euros(im.terrains), '€'),
          ligne('Bâtiments et aménagements (valeur nette)', euros(im.batiments), '€', '+'),
          ligne('Véhicules achetés (valeur nette)', euros(im.vehicules), '€', '+'),
          ligne('Valeur brute', euros(im.brut), '€'),
          ligne('Amortissements cumulés', euros(im.amortis), '€', '−'),
        ], 'la-comptabilite', 'Immobilisations'),
        stocks: explique(euros(stocks), '€', [ligne('Marchandises dans vos sites, vos véhicules, vos réservoirs et chez les transporteurs, au coût moyen.')], 'la-comptabilite', 'Stocks'),
        tresorerieActif: explique(euros(Math.max(0, ent.argent)), '€', [ligne('Trésorerie positive')], 'la-comptabilite', 'Trésorerie'),
        totalActif: explique(euros(actif), '€', [ligne('Immobilisations + stocks + trésorerie')], 'la-comptabilite', 'Total actif'),
        capital: explique(euros(cp), '€', [ligne('Capital apporté', euros(ent.compta.capital), '€'), ligne('Dividendes versés', euros(ent.compta.dividendes), '€', '−')], 'la-comptabilite', 'Capital net des dividendes'),
        resultats: explique(euros(resCumule), '€', [ligne('Somme des résultats depuis la création')], 'la-comptabilite', 'Résultats cumulés'),
        decouvert: explique(euros(Math.max(0, -ent.argent)), '€', [ligne('Dette envers la banque quand la trésorerie est négative')], 'la-comptabilite', 'Découvert bancaire'),
        totalPassif: explique(euros(passif), '€', [ligne('Capital + résultats cumulés + découvert'), ligne(Math.abs(actif - passif) < 1 ? 'Le bilan est équilibré : actif = passif.' : `⚠ Écart de ${euros(actif - passif)} € (anomalie à signaler)`)], 'la-comptabilite', 'Total passif'),
        equilibre: Math.abs(actif - passif) < 1,
      },
      controle: explique(euros(theorique), '€', [
        ligne('Capital apporté', euros(ent.compta.capital), '€'),
        ligne('Dividendes', euros(ent.compta.dividendes), '€', '−'),
        ligne('Investissements (terrains, travaux, véhicules)', euros(ent.compta.investissements), '€', '−'),
        ligne('Somme de toutes les écritures payées en argent', euros(compta.totalMonetaire(ent)), '€', '+'),
        ligne('Trésorerie selon la comptabilité', euros(theorique), '€', '='),
        ligne(theorique === ent.argent ? 'Identique au solde réel : chaque euro est tracé.' : `⚠ Écart avec le solde réel (${euros(ent.argent)} €)`),
      ], 'la-comptabilite', 'Contrôle : chaque euro est tracé'),
      marges,
      journal: ent.compta.journal.slice(0, 40).map((j) => ({ heure: j.t ? this.heure(j.t).texte : '', libelle: j.libelle, montant: euros(j.montant) })),
    };
  }

  // ----------------------------------------------------------- Carte

  carte(compteId, t) {
    const sites = [];
    const vehicules = [];
    for (const ent of E.entreprisesDe(this.etat, compteId)) {
      for (const sid of ent.sites) {
        const s = this.etat.sites[sid];
        sites.push({ id: s.id, nom: s.nom, type: s.type, ville: s.ville, entreprise: ent.id, etatProd: s.etatProd });
      }
      for (const vid of ent.vehicules) {
        const v = this.etat.vehicules[vid];
        vehicules.push({
          id: v.id, nom: v.nom, statut: v.statut, ville: v.ville, entreprise: ent.id,
          trajet: v.trajet ? { de: v.trajet.de, vers: v.trajet.vers, departT: v.trajet.departT, arriveeT: v.trajet.arriveeT, arrivee: this.heure(v.trajet.arriveeT).texte } : null,
        });
      }
    }
    // Pour chaque ville : emplacements libres et occupés (information publique).
    const occupation = {};
    for (const e of Object.values(this.etat.emplacements)) {
      const o = occupation[e.ville] || (occupation[e.ville] = { libres: 0, total: 0 });
      o.total += 1;
      if (!e.ent) o.libres += 1;
    }
    return { sites, vehicules, occupation, t };
  }

  notifications(compteId) {
    return this.app.stockage.notifications(compteId, 60).map((n) => ({ id: n.id, heure: this.heure(n.t).texte, type: n.type, texte: n.texte, lien: n.lien, lue: !!n.lue }));
  }

  // ------------------------------------------------------- Événements (P3)

  /** Événements visibles des joueurs : en cours, rumeurs, derniers terminés. Jamais « vrai ou faux » d'une rumeur. */
  evenementsPublics() {
    const R = this.regles;
    return evenements.publics(this.etat).slice(-20).reverse().map((e) => ({
      id: e.id, type: e.type, nom: e.nom, statut: e.statut === 'programme' ? 'rumeur' : e.statut,
      villes: e.villes.map((v) => R.villeParId[v].nom),
      cause: e.statut === 'rumeur' || e.statut === 'programme' || e.statut === 'dementi' ? null : e.cause,
      rumeur: e.rumeur, effets: e.statut === 'actif' || e.statut === 'termine' ? evenements.decrireEffets(R, e) : null,
      debut: this.heure(e.debutT).texte, fin: this.heure(e.finT).texte, wiki: `evenements/${e.type}`,
    }));
  }

  // ------------------------------------------------- Marché de l'occasion (P3)

  /**
   * Pour chaque bien ACHETÉ de vos entreprises : ce qu'en donne un acheteur PNJ (décote expliquée).
   * Plus les offres des autres joueurs, que vous pouvez accepter avec une de vos entreprises.
   */
  occasion(compteId, t) {
    const R = this.regles;
    const P = R.parametres.revente;
    const ents = E.entreprisesDe(this.etat, compteId);
    const mesBiens = [];
    for (const ent of ents) {
      for (const id of ent.vehicules) {
        const v = this.etat.vehicules[id];
        if (v.mode !== 'achat') continue;
        const o = cessions.offrePnj(this.etat, R, 'vehicule', v);
        mesBiens.push({
          entreprise: ent.id, nomEntreprise: ent.nom, genre: 'vehicule', id: v.id, nom: v.nom, ville: this.nomVille(v.ville || v.villeAttache),
          prixPnj: explique(euros(o.prix), '€', [
            ligne('Prix d\'achat', euros(v.valeurAchat), '€'),
            ligne('Amortissements', euros(v.amorti), '€', '−'),
            ligne('Valeur nette comptable', euros(o.vnc), '€', '='),
            ligne(`Décote du garage (acheteur PNJ)`, pct(P.decoteVehiculePnj), '%', '−'),
            ligne('Prix proposé', euros(o.prix), '€', '='),
            ligne('Plus ou moins-value (prix − valeur nette) : entre au compte de résultat.', euros(o.prix - o.vnc), '€'),
            ligne('Le véhicule doit être garé, vide, sans navette ni ordre ouvert.'),
          ], 'revendre-ses-biens', `Revente — ${v.nom}`),
        });
      }
      for (const id of ent.emplacements) {
        const e = this.etat.emplacements[id];
        if (e.mode !== 'achat') continue;
        const o = cessions.offrePnj(this.etat, R, 'emplacement', e);
        const s = e.site ? this.etat.sites[e.site] : null;
        mesBiens.push({
          entreprise: ent.id, nomEntreprise: ent.nom, genre: 'emplacement', id: e.id,
          nom: `${R.immobilier.emplacements[e.taille].nom} n°${e.numero}${s ? ` (${s.nom})` : ''}`, ville: this.nomVille(e.ville),
          prixPnj: explique(euros(o.prix), '€', [
            ligne('Prix actuel de l\'emplacement', euros(o.terrain), '€'),
            ligne('Décote de l\'acheteur PNJ', pct(o.decote), '%', '×'),
            s ? ligne(`Bâtiment : valeur nette ${euros(o.batiment).toLocaleString('fr-FR')} € × ${pct(o.partBatiment)} % (le repreneur le transformera)`, euros(o.batiment * o.partBatiment), '€', '+') : null,
            ligne('Prix proposé (payé par les habitants de la ville)', euros(o.prix), '€', '='),
            ligne('Valeur nette au bilan', euros(o.vnc), '€'),
            ligne('Plus ou moins-value', euros(o.prix - o.vnc), '€'),
            s ? ligne('Le site doit être vide (stocks, ordres, navettes).') : null,
          ], 'revendre-ses-biens', 'Revente d\'un emplacement'),
        });
      }
    }
    const offres = this.etat.cessions.offres.filter((o) => o.acheteur === null || o.acheteur === compteId || o.compteVendeur === compteId).map((o) => {
      const vendeur = this.etat.agents[o.vendeur];
      if (o.genre === 'site-pnj') {
        // P5 : un site PNJ fermé, proposé d'occasion (prix = valeur nette décotée).
        const a = this.etat.agents[o.bien];
        if (!a) return null;
        const type = R.siteParId[(R.pnjParId[a.id] || {}).siteType];
        return {
          id: o.id, genre: 'site-pnj', prix: euros(o.prix), vendeur: vendeur ? vendeur.nom : a.nom, mienne: false, entrepriseVendeur: null, reservee: false,
          expire: this.heure(o.expireT).texte, pnj: true,
          nom: `${type ? type.nom : 'Site'} fermé de ${a.nom} (usure ${pct(a.usure || 0)} %)`, ville: this.nomVille(a.ville),
        };
      }
      const bien = o.genre === 'vehicule' ? this.etat.vehicules[o.bien] : this.etat.emplacements[o.bien];
      if (!vendeur || !bien) return null;
      const s = o.genre === 'emplacement' && bien.site ? this.etat.sites[bien.site] : null;
      return {
        id: o.id, genre: o.genre, prix: euros(o.prix), vendeur: vendeur.nom, mienne: o.compteVendeur === compteId, pnj: vendeur.type === 'pnj',
        usure: o.genre === 'vehicule' ? pct(bien.usure || 0) : null,
        entrepriseVendeur: o.compteVendeur === compteId ? o.vendeur : null,
        reservee: o.acheteur !== null, expire: this.heure(o.expireT).texte,
        nom: o.genre === 'vehicule' ? `${R.vehiculeParId[bien.type].nom} (${bien.nom}, ${Math.round(bien.km).toLocaleString('fr-FR')} km, usure ${pct(bien.usure || 0)} %)` : `${R.immobilier.emplacements[bien.taille].nom} n°${bien.numero}${s ? ` avec ${R.siteParId[s.type].nom.toLowerCase()}` : ''}`,
        ville: this.nomVille(o.genre === 'vehicule' ? bien.ville || bien.villeAttache : bien.ville),
      };
    }).filter(Boolean);
    return {
      mesBiens, offres,
      entreprises: ents.map((e) => ({ id: e.id, nom: e.nom, statut: e.statut, tresorerie: this.tresorerie(e) })),
      regles: { dureeOffreJours: P.dureeOffreJours, offresMax: P.offresMaxParEntreprise },
    };
  }
}

module.exports = { VuesEntreprises };
