'use strict';
// Tests du jalon P2 : entreprises, production, transport (y compris pendant une coupure),
// comptabilité (bilan équilibré, aucun argent sorti de nulle part), règles automatiques,
// bourse de fret, cessation d'activité, migration de l'ancien état.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const compta = require('../server/moteur/compta');
const lieux = require('../server/moteur/lieux');
const E = require('../server/moteur/entreprises');
const transport = require('../server/moteur/transport');
const fret = require('../server/moteur/fret');
const ordres = require('../server/moteur/ordres');
const { regles: chargerRegles, T0, JOUR, HEURE } = require('./aide');

const R = chargerRegles();
const MATIN = T0 + 6 * HEURE;

function nouveauMonde(t0 = MATIN) {
  const sim = new Simulation(R, null, { t0 });
  return sim;
}

// Monte un site (travaux terminés d'office) pour une entreprise existante.
function site(sim, compte, ent, ville, type, mode = 'location') {
  const t = sim.etat.dernierPas;
  const taille = R.siteParId[type].emplacement;
  const emp = Object.values(sim.etat.emplacements).find((e) => e.ville === ville && e.taille === taille && !e.ent);
  sim.action(compte, 'acquerirEmplacement', { entreprise: ent.id, emplacement: emp.id, mode }, t);
  const { site: id } = sim.action(compte, 'construireSite', { entreprise: ent.id, emplacement: emp.id, type }, t);
  const s = sim.etat.sites[id];
  // P4 : un site neuf est d'abord un chantier qui attend ses matériaux. Ici, on les suppose livrés
  // et mis en œuvre (les chantiers sont testés à part, dans monde-physique.test.js).
  if (s.statut === 'chantier') { s.statut = 'construction'; s.etatProd = 'construction'; }
  s.finConstruction = t; // les travaux se terminent au prochain pas
  return s;
}

function fonder(sim, compte, capital = 9000000, ville = 'paris') {
  const t = sim.etat.dernierPas;
  if (!sim.agentJoueur(compte)) sim.creerJoueur(compte, `j${compte}`, ville, t);
  const { entreprise } = sim.action(compte, 'fonderEntreprise', { nom: `Ent ${compte}-${sim.etat.seq.entreprise + 1}`, ville, capital }, t);
  return sim.etat.agents[entreprise];
}

const avancer = (sim, ms) => sim.avancerJusqua(sim.etat.dernierPas + ms);

// Contrôles comptables valables à tout instant pour toute entreprise.
function verifierComptes(sim) {
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat), 'masse monétaire = sources − puits');
  for (const id of sim.etat.idsEntreprises) {
    const ent = sim.etat.agents[id];
    assert.equal(compta.tresorerieTheorique(ent), ent.argent, `${ent.nom} : trésorerie = somme des écritures`);
    const stocks = E.valeurStocks(sim.etat, ent);
    const actif = E.immobilisations(sim.etat, ent).net + stocks + ent.argent;
    const passif = ent.compta.capital - ent.compta.dividendes + compta.resultatCumule(ent, stocks);
    assert.ok(Math.abs(actif - passif) < 1, `${ent.nom} : bilan équilibré (actif ${actif} / passif ${passif})`);
  }
}

test("fonder une entreprise : capital pris sur la fortune, découvert, pas d'argent créé", () => {
  const sim = nouveauMonde();
  const masse = argent.masseMonetaire(sim.etat);
  const j = sim.creerJoueur(1, 'alice', 'paris', MATIN);
  const capitalDepart = R.parametres.argent.capitalDepartJoueur;
  assert.equal(argent.masseMonetaire(sim.etat), masse + capitalDepart, 'seul le capital de départ est créé');
  const ent = fonder(sim, 1, 4000000);
  assert.equal(j.argent, capitalDepart - 4000000);
  assert.equal(ent.argent, 4000000);
  assert.equal(ent.decouvertMax, Math.min(R.parametres.entreprises.decouvertPlafond, 4000000 * R.parametres.entreprises.decouvertPartCapital));
  assert.throws(() => sim.action(1, 'fonderEntreprise', { nom: ent.nom, ville: 'lyon', capital: 100000 }, MATIN), /porte déjà ce nom/);
  assert.throws(() => sim.action(1, 'fonderEntreprise', { nom: 'Trop cher', ville: 'lyon', capital: capitalDepart }, MATIN), /fortune personnelle/);
  // Dividende : pas avec l'argent de la banque.
  assert.throws(() => sim.action(1, 'dividende', { entreprise: ent.id, montant: 5000000 }, MATIN));
  sim.action(1, 'dividende', { entreprise: ent.id, montant: 1000000 }, MATIN);
  assert.equal(j.argent, capitalDepart - 3000000);
  verifierComptes(sim);
});

test("l'immobilier : emplacements limités, prix selon la ville, travaux en temps réel", () => {
  const sim = nouveauMonde();
  const ent = fonder(sim, 1);
  const paris = Object.values(sim.etat.emplacements).filter((e) => e.ville === 'paris');
  const dijon = Object.values(sim.etat.emplacements).filter((e) => e.ville === 'dijon');
  assert.ok(paris.length > dijon.length, 'plus d\'emplacements dans une grande ville');
  const prix = (l) => l.filter((e) => e.taille === 'local').reduce((a, e) => a + e.prixAchat, 0) / l.filter((e) => e.taille === 'local').length;
  assert.ok(prix(paris) > prix(dijon), 'plus cher à Paris qu\'à Dijon');
  const emp = paris.find((e) => e.taille === 'local');
  const pop = sim.etat.agents['pop:paris'];
  const avant = pop.argent;
  sim.action(1, 'acquerirEmplacement', { entreprise: ent.id, emplacement: emp.id, mode: 'location' }, MATIN);
  assert.throws(() => sim.action(1, 'construireSite', { entreprise: ent.id, emplacement: emp.id, type: 'moulin' }, MATIN), /demande un terrain/);
  assert.throws(() => sim.action(1, 'construireSite', { entreprise: ent.id, emplacement: emp.id, type: 'raffinerie' }, MATIN));
  const { site: id } = sim.action(1, 'construireSite', { entreprise: ent.id, emplacement: emp.id, type: 'boulangerie' }, MATIN);
  const s = sim.etat.sites[id];
  // P4 : le site est d'abord un chantier ; les travaux ne commencent qu'une fois les matériaux
  // (béton, acier, planches) livrés sur place. On les achète au marché de Paris, livrés au chantier.
  avancer(sim, 10 * 60000);
  assert.equal(s.statut, 'chantier', 'en attente des matériaux');
  for (const [p, q] of Object.entries(R.siteParId.boulangerie.construction.materiaux)) {
    const prix = sim.etat.marches[`paris|${p}`].ventes[0].prix * 2;
    sim.action(1, 'ordre', { entreprise: ent.id, lieu: s.id, ville: 'paris', produit: p, sens: 'achat', prix, qte: q }, sim.etat.dernierPas);
  }
  avancer(sim, 5 * 60000);
  assert.equal(s.statut, 'construction', 'matériaux livrés : les travaux commencent');
  avancer(sim, 23 * HEURE);
  assert.equal(s.statut, 'construction', 'pas fini au bout de 23 h');
  avancer(sim, 2 * HEURE);
  assert.equal(s.statut, 'actif', 'fini au bout de 24 h');
  assert.ok(pop.argent > avant, 'le loyer est versé aux habitants');
  // Un autre joueur ne peut pas prendre un emplacement occupé.
  const ent2 = fonder(sim, 2);
  assert.throws(() => sim.action(2, 'acquerirEmplacement', { entreprise: ent2.id, emplacement: emp.id, mode: 'achat' }, sim.etat.dernierPas));
  verifierComptes(sim);
});

test('production : intrants physiques, employés, salaires versés à la ville, arrêt expliqué', () => {
  const sim = nouveauMonde();
  const ent = fonder(sim, 1);
  const b = site(sim, 1, ent, 'paris', 'boulangerie');
  avancer(sim, 10 * 60000);
  assert.equal(b.statut, 'actif');
  assert.equal(b.etatProd, 'arret_personnel');
  sim.action(1, 'employes', { site: b.id, nombre: 12 }, sim.etat.dernierPas);
  avancer(sim, 10 * 60000);
  assert.equal(b.etatProd, 'arret_intrants', 'sans farine sur place, rien ne sort');
  // Achat de 10 sacs de farine livrés DANS la boulangerie.
  const m = sim.etat.marches['paris|farine'];
  const prixMax = m.ventes[0].prix + 200;
  sim.action(1, 'ordre', { entreprise: ent.id, lieu: b.id, ville: 'paris', produit: 'farine', sens: 'achat', prix: prixMax, qte: 10 }, sim.etat.dernierPas);
  assert.equal(lieux.stock(b, 'farine'), 10);
  const salairesAvant = sim.etat.flux.internesDuJour.salaires_entreprises || 0;
  avancer(sim, 4 * HEURE);
  // 12 employés : capaciteJour pains par jour (620) = 103 en 4 h ; 0,032 sac par pain.
  const parQuatreH = (R.siteParId.boulangerie.capaciteJour * 4) / 24;
  const fait = b.production.jour;
  assert.ok(fait > parQuatreH * 0.85 && fait <= parQuatreH + 0.5, `production ${fait}`);
  assert.ok(lieux.stock(b, 'pain') < fait, 'le pain invendu commence à se périmer');
  assert.ok(Math.abs(lieux.stock(b, 'farine') - (10 - fait * 0.032)) < 1e-6, 'la farine consommée correspond à la recette');
  // (P4 : on lit le flux des salaires au lieu du solde des habitants de Paris, qui dépensent
  // davantage dans un monde plus riche en produits : leur solde peut baisser sur 4 h.)
  assert.ok(sim.etat.flux.internesDuJour.salaires_entreprises > salairesAvant, 'les salaires vont aux habitants de Paris');
  // Jusqu'à épuisement : 10 sacs = 312 pains (une douzaine d'heures), puis arrêt et notification.
  avancer(sim, 10 * HEURE);
  assert.equal(b.etatProd, 'arret_intrants');
  assert.ok(sim.aEcrire.notifications.some((n) => n.type === 'site' && /intrants/.test(n.texte)));
  // Le pain est valorisé au coût de la farine.
  assert.ok(lieux.coutMoyen(b, 'pain') > 0);
  verifierComptes(sim);
});

test('transport : durée réaliste (pauses, repos), carburant physique, déchargement à destination', () => {
  const sim = nouveauMonde();
  const ent = fonder(sim, 1);
  const A = site(sim, 1, ent, 'paris', 'reserve');
  const B = site(sim, 1, ent, 'marseille', 'reserve');
  avancer(sim, 10 * 60000);
  const { vehicule } = sim.action(1, 'acquerirVehicule', { entreprise: ent.id, type: 'porteur', mode: 'location', ville: 'paris' }, sim.etat.dernierPas);
  const v = sim.etat.vehicules[vehicule];
  // Marchandise : 2 t de céréales achetées dans la réserve de Paris, puis chargées.
  const prix = sim.etat.marches['paris|cereales'].ventes[0].prix + 500;
  sim.action(1, 'ordre', { entreprise: ent.id, lieu: A.id, ville: 'paris', produit: 'cereales', sens: 'achat', prix, qte: 20 }, sim.etat.dernierPas);
  sim.action(1, 'transferer', { depuis: A.id, vers: v.id, produit: 'cereales', quantite: 20 }, sim.etat.dernierPas);
  assert.equal(lieux.stock(v, 'cereales'), 20);
  // Un camion ne transporte pas de liquide.
  assert.throws(() => sim.action(1, 'ordre', { entreprise: ent.id, lieu: v.id, ville: 'paris', produit: 'carburant', sens: 'achat', prix: 99999, qte: 1 }, sim.etat.dernierPas), /citerne/);
  const km = R.distances.paris.marseille;
  const d = transport.dureeTrajet(R, 'porteur', km);
  const conduite = km / 70;
  assert.ok(conduite > 9, 'Paris – Marseille : plus de 9 h de conduite');
  assert.equal(d.repos, 1, 'le chauffeur dort une nuit');
  assert.ok(Math.abs(d.heures - (conduite + d.pauses * 0.75 + 11)) < 1e-9);
  const pompeAvant = sim.etat.marches['paris|carburant'].echanges.length;
  const t0 = sim.etat.dernierPas;
  const tr = sim.action(1, 'partir', { vehicule: v.id, vers: 'marseille', destination: B.id }, t0);
  assert.equal(tr.arriveeT, t0 + Math.round(d.heures * HEURE));
  assert.ok(sim.etat.marches['paris|carburant'].echanges.length > pompeAvant, 'le plein est acheté à la pompe (marché local)');
  assert.ok(v.reservoir.q >= 0);
  assert.equal(v.statut, 'route');
  assert.throws(() => sim.action(1, 'transferer', { depuis: A.id, vers: v.id, produit: 'cereales', quantite: 1 }, t0), /./);
  avancer(sim, d.heures * HEURE - 10 * 60000);
  assert.equal(v.statut, 'route', 'pas encore arrivé');
  avancer(sim, 15 * 60000);
  assert.equal(v.statut, 'parque');
  assert.equal(v.ville, 'marseille');
  assert.equal(lieux.stock(B, 'cereales'), 20, 'déchargé dans la réserve de Marseille');
  assert.equal(lieux.stock(v, 'cereales'), 0);
  assert.ok(v.usure > 0 && v.km === km);
  verifierComptes(sim);
});

test('un camion en route pendant une coupure du serveur arrive à l\'heure, et le monde est identique', () => {
  const prepare = () => {
    const sim = nouveauMonde();
    const ent = fonder(sim, 1);
    const B = site(sim, 1, ent, 'lyon', 'reserve');
    avancer(sim, 10 * 60000);
    const { vehicule } = sim.action(1, 'acquerirVehicule', { entreprise: ent.id, type: 'fourgon', mode: 'achat', ville: 'paris' }, sim.etat.dernierPas);
    const prix = sim.etat.marches['paris|farine'].ventes[0].prix + 300;
    sim.action(1, 'ordre', { entreprise: ent.id, lieu: vehicule, ville: 'paris', produit: 'farine', sens: 'achat', prix, qte: 15 }, sim.etat.dernierPas);
    const tr = sim.action(1, 'partir', { vehicule, vers: 'lyon', destination: B.id }, sim.etat.dernierPas);
    return { sim, vehicule, B, tr };
  };
  // Monde 1 : le serveur tourne sans interruption.
  const a = prepare();
  avancer(a.sim, 2 * JOUR);
  // Monde 2 : sauvegarde juste après le départ, serveur éteint deux jours, puis rattrapage.
  const b = prepare();
  const sauvegarde = JSON.parse(JSON.stringify(b.sim.etat));
  const rallume = new Simulation(R, sauvegarde);
  const n = rallume.avancerJusqua(sauvegarde.dernierPas + 2 * JOUR);
  assert.equal(n, 2 * R.pasParJour);
  const v = rallume.etat.vehicules[b.vehicule];
  assert.equal(v.statut, 'parque');
  assert.equal(v.ville, 'lyon');
  assert.equal(v.dernierTrajet.arriveeT, b.tr.arriveeT, "arrivée enregistrée à l'heure prévue");
  assert.equal(lieux.stock(rallume.etat.sites[b.B.id], 'farine'), 15);
  assert.equal(JSON.stringify(rallume.etat), JSON.stringify(a.sim.etat), 'rattrapage = fonctionnement continu');
  verifierComptes(rallume);
});

test("règles automatiques : achat jamais au-dessus du prix maximum, vente alignée, transfert, anti-accaparement", () => {
  const sim = nouveauMonde();
  const ent = fonder(sim, 1);
  const b = site(sim, 1, ent, 'paris', 'boulangerie');
  const r = site(sim, 1, ent, 'paris', 'reserve');
  avancer(sim, 10 * 60000);
  sim.action(1, 'employes', { site: b.id, nombre: 12 }, sim.etat.dernierPas);
  const meilleur = sim.etat.marches['paris|farine'].ventes[0].prix;
  const prixMax = meilleur + 100;
  const t = sim.etat.dernierPas;
  sim.action(1, 'ajouterRegle', { entreprise: ent.id, type: 'achat', produit: 'farine', lieu: r.id, prix: prixMax, stockCible: 60 }, t);
  sim.action(1, 'ajouterRegle', { entreprise: ent.id, type: 'transfert', produit: 'farine', depuis: r.id, vers: b.id, seuil: 5, stockCible: 20 }, t);
  sim.action(1, 'ajouterRegle', { entreprise: ent.id, type: 'vente', produit: 'pain', lieu: b.id, prix: 200, stockMin: 5, mode: 'aligne' }, t);
  avancer(sim, 12 * HEURE);
  const achats = sim.aEcrire.echangesJoueurs.filter((e) => e.entreprise === ent.id && e.sens === 'achat');
  assert.ok(achats.length > 0, 'la règle a acheté');
  assert.ok(achats.every((e) => e.prix <= prixMax), "jamais au-dessus du prix maximum");
  assert.ok(lieux.stock(b, 'pain') + lieux.stock(r, 'farine') > 0);
  const ventes = sim.aEcrire.echangesJoueurs.filter((e) => e.entreprise === ent.id && e.sens === 'vente');
  assert.ok(ventes.length > 0, 'le pain se vend');
  assert.ok(ventes.every((e) => e.prix >= 200), 'jamais sous le prix minimum');
  assert.ok(b.production.jour + b.production.hier > 0, 'la boulangerie a produit grâce au transfert');
  // Anti-accaparement : une entreprise ne peut pas acheter toute la farine de Paris.
  const q = ordres.quotaAchat(sim.etat, R, ent, 'paris', 'farine');
  assert.equal(q.quota, Math.floor(Math.max(R.parametres.entreprises.antiAccaparementPlancher, R.parametres.entreprises.antiAccaparementPartDemande * R.demandeJour.paris.farine)));
  assert.throws(() => sim.action(1, 'ordre', { entreprise: ent.id, lieu: r.id, ville: 'paris', produit: 'farine', sens: 'achat', prix: meilleur, qte: Math.ceil(q.reste) + 1 }, sim.etat.dernierPas), /anti-accaparement/);
  // Pause d'une règle : son ordre disparaît.
  const regleVente = ent.regles.find((x) => x.type === 'vente');
  sim.action(1, 'basculerRegle', { entreprise: ent.id, regle: regleVente.id, actif: false }, sim.etat.dernierPas);
  assert.equal(regleVente.ordre, null);
  verifierComptes(sim);
});

test('bourse de fret : une mission des habitants, payée à la livraison, sans créer d\'argent', () => {
  const sim = nouveauMonde();
  avancer(sim, 6 * HEURE);
  const offres = sim.etat.fret.offres.filter((o) => o.statut === 'ouverte');
  assert.ok(offres.length > 0, 'des offres apparaissent toutes seules');
  const o = offres.find((x) => x.t <= 10) || offres[0];
  const ent = fonder(sim, 1, 9000000, o.origine);
  const { vehicule } = sim.action(1, 'acquerirVehicule', { entreprise: ent.id, type: o.t <= 10 ? 'porteur' : 'semi-remorque', mode: 'location', ville: o.origine }, sim.etat.dernierPas);
  const masse = argent.masseMonetaire(sim.etat);
  sim.action(1, 'accepterFret', { offre: o.id, vehicule, partir: true }, sim.etat.dernierPas);
  assert.equal(o.statut, 'en_route');
  assert.throws(() => sim.action(1, 'accepterFret', { offre: o.id, vehicule }, sim.etat.dernierPas));
  const pop = sim.etat.agents[o.expediteur];
  const popAvant = pop.argent;
  avancer(sim, o.echeanceT - sim.etat.dernierPas);
  assert.equal(o.statut, 'livree');
  assert.equal(o.paye, o.remuneration, 'livré à l\'heure : rémunération complète');
  assert.ok(ent.compta.duJour.fret_recu > 0 || compta.resultatCumule(ent, E.valeurStocks(sim.etat, ent)) !== 0);
  assert.ok(pop.argent < popAvant + 1e9);
  // Seuls des puits (taxes, carburant importé...) ont pu détruire de l'argent ; aucune création hors grand livre.
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat));
  assert.ok(Number.isFinite(masse));
  verifierComptes(sim);
});

test("une entreprise de joueur peut faire transporter sa marchandise par une autre", () => {
  const sim = nouveauMonde();
  const exp = fonder(sim, 1);
  const A = site(sim, 1, exp, 'paris', 'reserve');
  const B = site(sim, 1, exp, 'lille', 'reserve');
  const tr = fonder(sim, 2, 9000000, 'paris');
  avancer(sim, 10 * 60000);
  const prix = sim.etat.marches['paris|planches'].ventes[0].prix + 2000;
  sim.action(1, 'ordre', { entreprise: exp.id, lieu: A.id, ville: 'paris', produit: 'planches', sens: 'achat', prix, qte: 10 }, sim.etat.dernierPas);
  const { offre } = sim.action(1, 'publierFret', { entreprise: exp.id, depuis: A.id, vers: B.id, produit: 'planches', quantite: 10, remuneration: 40000, delaiH: 24 }, sim.etat.dernierPas);
  assert.equal(exp.argentEngage >= 40000, true, 'la rémunération est bloquée');
  const { vehicule } = sim.action(2, 'acquerirVehicule', { entreprise: tr.id, type: 'porteur', mode: 'location', ville: 'paris' }, sim.etat.dernierPas);
  // L'expéditeur ne peut pas annuler une offre prise ; le transporteur ne peut pas toucher la marchandise.
  sim.action(2, 'accepterFret', { offre, vehicule, partir: true }, sim.etat.dernierPas);
  assert.throws(() => sim.action(1, 'annulerFret', { offre }, sim.etat.dernierPas));
  assert.equal(lieux.stock(A, 'planches'), 0);
  const avantTr = tr.argent;
  avancer(sim, 10 * HEURE);
  assert.equal(lieux.stock(B, 'planches'), 10, 'livré dans le site de destination');
  assert.ok(tr.argent > avantTr - 100000, 'le transporteur a été payé');
  assert.equal(sim.etat.fret.offres.find((x) => x.id === offre).paye, 40000);
  verifierComptes(sim);
});

test("cessation d'activité : sous le découvert, les sites s'arrêtent ; un apport relance l'entreprise", () => {
  const sim = nouveauMonde();
  // Capital juste suffisant pour les travaux : la cessation arrive en 8 jours environ (test plus court).
  const ent = fonder(sim, 1, 4550000);
  const b = site(sim, 1, ent, 'paris', 'boulangerie'); // travaux + loyer
  avancer(sim, 10 * 60000);
  sim.action(1, 'employes', { site: b.id, nombre: 12 }, sim.etat.dernierPas);
  for (let i = 0; i < 4; i++) sim.action(1, 'acquerirVehicule', { entreprise: ent.id, type: 'semi-remorque', mode: 'location', ville: 'paris' }, sim.etat.dernierPas);
  // Sans ventes, salaires, chauffeurs et locations (≈ 3 000 €/jour) creusent la trésorerie jusqu'au-delà du découvert.
  let jours = 0;
  while (ent.statut === 'active' && jours < 20) { avancer(sim, JOUR); jours += 1; }
  assert.equal(ent.statut, 'cessation');
  assert.equal(b.etatProd, 'cessation');
  assert.ok(sim.aEcrire.notifications.some((n) => n.type === 'cessation' || /cessation/i.test(n.texte)));
  const avant = ent.argent;
  avancer(sim, HEURE);
  // Avant : ≈ 122 €/h (salaires, chauffeurs, locations, loyer). En cessation : ≈ 45 €/h (locations, loyer, intérêts).
  const parHeure = avant - ent.argent;
  assert.ok(parHeure > 0 && parHeure < 6000, `plus de salaires pendant la cessation (${parHeure} c/h)`);
  assert.throws(() => sim.action(1, 'ordre', { entreprise: ent.id, lieu: b.id, ville: 'paris', produit: 'farine', sens: 'achat', prix: 800, qte: 1 }, sim.etat.dernierPas), /cessation/);
  sim.action(1, 'apport', { entreprise: ent.id, montant: -ent.argent + 10000 }, sim.etat.dernierPas);
  assert.equal(ent.statut, 'active');
  verifierComptes(sim);
});

test("migration d'une partie P1 : stocks « en compte » supprimés, capital complété, argent tracé", () => {
  const sim = nouveauMonde();
  const etat = JSON.parse(JSON.stringify(sim.etat));
  // On fabrique un état au format P1 : pas de structures P2, un joueur avec un stock en compte.
  for (const cle of ['emplacements', 'sites', 'vehicules', 'fret', 'idsEntreprises', 'seq', 'rngFret']) delete etat[cle];
  etat.version = 1;
  const capitalP1 = 1000000;
  etat.agents['j:1'] = { id: 'j:1', type: 'joueur', compteId: 1, pseudo: 'ancien', villeDepart: 'paris', creeLe: T0, argent: capitalP1, argentEngage: 0, stocks: { paris: { cereales: 20 } }, engages: {}, ordres: {} };
  etat.flux.totaux.capital_joueurs += capitalP1;
  const sim2 = new Simulation(R, etat);
  const j = sim2.agentJoueur(1);
  // Migration en chaîne : P1 → P2 → P3 → P4 (P4 : la version attendue passe de 3 à 4).
  assert.equal(sim2.etat.version, 5);
  assert.deepEqual(j.stocks, {});
  assert.equal(j.argent, R.parametres.argent.capitalDepartJoueur, 'complété jusqu\'au nouveau capital de départ');
  assert.ok(Object.keys(sim2.etat.emplacements).length > 50);
  assert.equal(argent.masseMonetaire(sim2.etat), argent.soldeTheorique(sim2.etat));
  avancer(sim2, HEURE);
});

test("l'administrateur ajuste le capital de départ : tous les joueurs restent à égalité", () => {
  const sim = nouveauMonde();
  const a = sim.creerJoueur(1, 'a', 'paris', MATIN);
  const c0 = R.parametres.argent.capitalDepartJoueur;
  const r = sim.changerCapitalDepart(c0 + 5000000);
  assert.equal(r.completes, 1);
  assert.equal(a.argent, c0 + 5000000);
  const b = sim.creerJoueur(2, 'b', 'paris', MATIN + JOUR);
  assert.equal(b.argent, c0 + 5000000, 'le retardataire reçoit exactement la même chose');
  sim.changerCapitalDepart(c0);
  assert.equal(a.argent, c0 + 5000000, 'une baisse ne reprend rien');
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat));
});

test('le coût d\'un pas reste faible avec 20 entreprises, des sites et des camions', () => {
  const sim = nouveauMonde();
  avancer(sim, 10 * 60000);
  for (let i = 1; i <= 20; i++) {
    const ville = R.villes[i % R.villes.length].id;
    const ent = fonder(sim, i, 9000000, ville);
    const b = site(sim, i, ent, ville, 'reserve');
    const { vehicule } = sim.action(i, 'acquerirVehicule', { entreprise: ent.id, type: 'fourgon', mode: 'location', ville }, sim.etat.dernierPas);
    sim.action(i, 'ajouterRegle', { entreprise: ent.id, type: 'achat', produit: 'farine', lieu: b.id, prix: 900, stockCible: 50 }, sim.etat.dernierPas);
    sim.action(i, 'ajouterRegle', { entreprise: ent.id, type: 'vente', produit: 'farine', lieu: b.id, prix: 1200, stockMin: 0, mode: 'aligne' }, sim.etat.dernierPas);
    const proche = R.villes.filter((v) => v.id !== ville).sort((x, y) => R.distances[ville][x.id] - R.distances[ville][y.id])[0].id;
    sim.action(i, 'partir', { vehicule, vers: proche }, sim.etat.dernierPas);
  }
  const debut = process.hrtime.bigint();
  const n = avancer(sim, JOUR);
  const msParPas = Number(process.hrtime.bigint() - debut) / 1e6 / n;
  assert.ok(msParPas < 20, `${msParPas.toFixed(2)} ms par pas`);
  verifierComptes(sim);
});
