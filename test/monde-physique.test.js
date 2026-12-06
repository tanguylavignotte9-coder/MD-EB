'use strict';
// Tests du jalon P4 : un monde entièrement physique.
//  - les PNJ producteurs sont de vrais établissements (stocks dans leur ville, intrants consommés) ;
//  - les négociants publient leurs lots sur la bourse de fret ; un joueur peut les prendre, sinon
//    un convoi PNJ les emmène (carburant brûlé, chauffeurs payés) ;
//  - l'étranger ne passe que par les ports et les postes frontière ;
//  - l'électricité est produite par des centrales et distribuée par un réseau (capacité, pertes) ;
//  - un chantier attend ses matériaux ;
//  - la migration d'une partie v0.3.0 ne crée ni ne détruit d'argent ;
//  - le rattrapage dans ce monde plus grand donne exactement le même monde ;
//  - bilan matière exact pour chaque produit.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { Simulation, VERSION_ETAT } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const matiere = require('../server/moteur/matiere');
const lieux = require('../server/moteur/lieux');
const immobilier = require('../server/moteur/immobilier');
const reseau = require('../server/moteur/reseau');
const evenements = require('../server/moteur/evenements');
const { coutConvoi } = require('../server/moteur/convois');
const { dureeTrajet } = require('../server/moteur/transport');
const { regles: chargerRegles, T0, JOUR, HEURE } = require('./aide');

const R = chargerRegles();
const MATIN = T0 + 6 * HEURE;
const avancer = (sim, ms) => sim.avancerJusqua(sim.etat.dernierPas + ms);

function fonder(sim, compte, capital = 9000000, ville = 'paris') {
  const t = sim.etat.dernierPas;
  if (!sim.agentJoueur(compte)) sim.creerJoueur(compte, `j${compte}`, ville, t);
  const { entreprise } = sim.action(compte, 'fonderEntreprise', { nom: `Ent ${compte}-${sim.etat.seq.entreprise + 1}`, ville, capital }, t);
  return sim.etat.agents[entreprise];
}

function verifierArgentEtMatiere(sim) {
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat), 'masse monétaire = sources − puits');
  assert.deepEqual(matiere.ecarts(sim.etat, R).map((e) => `${e.produit} : écart ${e.ecart}`), [], 'bilan matière exact');
}

// Un seul monde de référence (1 jour) pour plusieurs vérifications : c'est le calcul le plus long.
let mondeUnJour = null;
function monde() {
  if (!mondeUnJour) {
    mondeUnJour = new Simulation(R, null, { t0: MATIN });
    avancer(mondeUnJour, JOUR);
  }
  return mondeUnJour;
}

test('établissements PNJ physiques : stocks dans leur seule ville, intrants consommés, production réelle', () => {
  const sim = monde();
  const meunerie = R.etablissements.find((d) => d.recette === 'meunerie');
  const a = sim.etat.agents[meunerie.id];
  assert.deepEqual(Object.keys(a.stocks), [meunerie.ville], 'un établissement n\'a de stock que dans sa ville');
  assert.ok(sim.etat.matiere.production.farine > 0, 'de la farine a été produite');
  // La farine produite a consommé des céréales (0,7 q par sac environ) : la consommation de céréales
  // vient des moulins (habitants : ils ne mangent pas de céréales crues).
  assert.ok(sim.etat.matiere.consommation.cereales >= sim.etat.matiere.production.farine * R.recetteParId.meunerie.entrees.cereales * 0.99);
  // Les habitants n'ont de stock nulle part (ils consomment ce qu'ils achètent) et n'achètent que dans leur ville.
  for (const v of R.villes) {
    const pop = sim.etat.agents[`pop:${v.id}`];
    for (const [ville] of Object.entries(pop.stocks || {})) assert.equal(ville, v.id);
  }
  // Une ville sans établissement d'un produit le reçoit physiquement par un négociant.
  const d = R.distributeurs.find((x) => x.produit === 'carburant');
  assert.ok(!R.producteursParVille[d.ville].some((x) => x.produit === 'carburant'));
  assert.ok(sim.etat.marches[`${d.ville}|carburant`].echanges.length > 0 || sim.etat.marches[`${d.ville}|carburant`].dernierPrix > 0, `du carburant se vend à ${d.ville}`);
  verifierArgentEtMatiere(sim);
});

test('négociants : lots publiés sur la bourse de fret, pris par un joueur ou emmenés en convoi PNJ (coût exact)', () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  avancer(sim, 8 * HEURE);
  const lots = sim.etat.fret.offres.filter((o) => o.pnj);
  assert.ok(lots.length > 0, 'les négociants publient des lots');
  // Un convoi PNJ coûte exactement ce que coûteraient ses camions à un joueur (aller-retour à vide).
  const convoi = sim.etat.convois[0];
  assert.ok(convoi, 'des convois PNJ sont en route');
  const c = coutConvoi(R, convoi.type, convoi.vehicules, convoi.km, convoi.loues, convoi.usureMoy);
  assert.ok(Math.abs(c.carburantHL - convoi.carburantHL) < 0.01, 'carburant aller-retour');
  assert.equal(convoi.arriveeT - convoi.departT, Math.round(dureeTrajet(R, convoi.type, convoi.km).heures * HEURE), 'durée de trajet d\'un camion de joueur');
  // Un lot ouvert : réservé aux joueurs pendant fretPnj.delaiPublicationH heures.
  const ouvert = lots.find((o) => o.statut === 'ouverte' && R.vehiculeParId['semi-remorque'].conditionnements.includes(R.ressourceParId[o.produit].conditionnement) && o.t <= 25);
  assert.ok(ouvert, 'au moins un lot ouvert transportable en semi-remorque');
  assert.equal(ouvert.limitePnjT - ouvert.publieT, R.parametres.fretPnj.delaiPublicationH * HEURE);
  // Un joueur transporteur prend le lot dans la ville de départ.
  const ent = fonder(sim, 1, 9000000, ouvert.origine);
  const { vehicule } = sim.action(1, 'acquerirVehicule', { entreprise: ent.id, type: 'semi-remorque', mode: 'location', ville: ouvert.origine }, sim.etat.dernierPas);
  const expediteur = sim.etat.agents[ouvert.expediteur];
  const stockAvant = expediteur.stocks[ouvert.destination] ? expediteur.stocks[ouvert.destination][ouvert.produit] || 0 : 0;
  sim.action(1, 'accepterFret', { offre: ouvert.id, vehicule, partir: true }, sim.etat.dernierPas);
  assert.equal(ouvert.statut, 'en_route');
  assert.ok(sim.etat.vehicules[vehicule].fret.some((f) => f.offre === ouvert.id), 'le lot est dans le camion du joueur (la marchandise reste au négociant pendant le trajet)');
  const tresoAvant = ent.argent;
  avancer(sim, 2 * JOUR);
  assert.equal(ouvert.statut, 'livree');
  assert.ok(ent.argent > tresoAvant - 200000, 'rémunération encaissée à la livraison');
  assert.ok(expediteur.stocks[ouvert.destination][ouvert.produit] >= 0);
  assert.notEqual(stockAvant, undefined);
  // Les autres lots non pris sont partis en convoi PNJ : carburant brûlé, chauffeurs payés.
  const parConvoi = sim.etat.fret.offres.filter((o) => o.pnj && o.transporteur && o.transporteur.startsWith('transp:'));
  assert.ok(parConvoi.length > 0, 'des convois PNJ sont partis');
  assert.ok(parConvoi.every((o) => o.priseT >= o.limitePnjT), 'un convoi ne prend un lot qu\'après le délai réservé aux joueurs');
  assert.ok(sim.etat.statsConvois.hier || sim.etat.statsConvois.jour.convois > 0);
  verifierArgentEtMatiere(sim);
});

test('bourse de fret : le prix d\'un lot de négociant monte (enchère) vers le coût de revient du transporteur PNJ, payé au convoi', () => {
  const fret = require('../server/moteur/fret');
  const FP = R.parametres.fretPnj;
  const sim = new Simulation(R, null, { t0: MATIN });
  avancer(sim, 2 * HEURE);
  const lot = sim.etat.fret.offres.find((o) => o.pnj && o.statut === 'ouverte' && o.publieT === sim.etat.dernierPas - HEURE) || sim.etat.fret.offres.find((o) => o.pnj && o.statut === 'ouverte');
  assert.ok(lot && lot.plafond > 0, 'un lot ouvert avec un plafond');
  // Le plafond est le coût de revient du transporteur PNJ, avec sa marge.
  const cr = fret.coutRevientLot(R, sim.etat, lot.origine, lot.destination, lot.produit, lot.t, lot.m3);
  assert.ok(cr.chauffeur > 0 && cr.vehicule > 0 && cr.carburant > 0);
  assert.ok(Math.abs(cr.cout * (1 + FP.margeTransporteurPnj) - cr.total) <= 1);
  // Au départ : partDepartEnchere × le plafond ; à l'heure du convoi : le plafond.
  assert.equal(fret.prixEnchere(R, lot, lot.publieT), Math.round(lot.plafond * FP.partDepartEnchere));
  assert.equal(fret.prixEnchere(R, lot, lot.limitePnjT), lot.plafond);
  const avant = lot.remuneration;
  avancer(sim, 2 * HEURE);
  if (lot.statut === 'ouverte') assert.ok(lot.remuneration > avant, 'le prix proposé monte pendant la réservation aux joueurs');
  avancer(sim, 6 * HEURE);
  const parConvoi = sim.etat.fret.offres.filter((o) => o.pnj && o.plafond && o.transporteur && o.transporteur.startsWith('transp:'));
  assert.ok(parConvoi.length > 0);
  // Payé au plafond, sauf si le négociant n'a plus d'argent libre (il ne peut pas payer plus qu'il n'a).
  assert.ok(parConvoi.every((o) => o.remuneration <= o.plafond));
  assert.ok(parConvoi.filter((o) => o.remuneration === o.plafond).length >= 0.9 * parConvoi.length, 'le convoi PNJ est payé au plafond');
  verifierArgentEtMatiere(sim);
});

test('ports et frontières : seul passage avec l\'étranger (importations détruites, exportations créées)', () => {
  const sim = monde();
  // Seules les villes à port ou poste frontière ont une douane.
  for (const v of R.villes) {
    const aDouane = Boolean(R.douaneParVille[v.id]);
    assert.equal(aDouane, v.tags.includes('port') || v.tags.includes('frontiere'), v.id);
  }
  const fl = sim.etat.flux.totaux;
  assert.ok(fl.importations > 0, 'les importations sortent de l\'argent de l\'économie (puits)');
  // Le pétrole est commandé par les ports : des bateaux sont en route (exterieur.delaiPortH heures de mer).
  const enMer = R.douanes.filter((d) => d.imports.petrole).flatMap((d) => sim.etat.agents[d.id].commandes.filter((c) => c.produit === 'petrole'));
  assert.ok(enMer.length > 0 && enMer.every((c) => c.arriveeT - c.commandeT === R.parametres.exterieur.delaiPortH * HEURE || c.arriveeT - c.commandeT === R.parametres.exterieur.delaiFrontiereH * HEURE), 'le pétrole arrive physiquement, par bateau');
  assert.ok(fl.exportations > 0, 'les exportations font entrer l\'argent de l\'étranger (source)');
  assert.ok(!R.etablissements.some((d) => d.produit === 'petrole'), 'aucun puits de pétrole en France');
  verifierArgentEtMatiere(sim);
});

test('grève des dockers : les bateaux attendent au large, rien n\'entre par ce port tant qu\'elle dure', () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  const port = R.douanes.find((d) => d.imports.petrole && d.imports.petrole.masse > 0);
  const douane = sim.etat.agents[port.id];
  // Les premiers bateaux, commandés au premier pas, arrivent après exterieur.delaiPortH heures.
  avancer(sim, (port.delaiH - 2) * HEURE);
  assert.ok(douane.commandes.length > 0, 'des bateaux sont en route');
  const ctx = sim.contexte(sim.etat.dernierPas);
  evenements.declencher(ctx, { type: 'greve-dockers', ville: port.ville, dureeH: 24 });
  avancer(sim, 6 * HEURE);
  assert.equal(douane.bloque, true);
  assert.ok(douane.commandes.some((c) => c.arriveeT <= sim.etat.dernierPas), 'des bateaux arrivés attendent la fin de la grève');
  avancer(sim, 24 * HEURE);
  assert.equal(douane.bloque, false);
  assert.ok(douane.commandes.every((c) => c.arriveeT > sim.etat.dernierPas), 'la grève finie, ils sont déchargés');
  verifierArgentEtMatiere(sim);
});

test('réseau électrique : produit = livré + pertes, capacité de raccordement, prix qui varie dans la journée', () => {
  const sim = monde();
  const h = sim.etat.reseau.hier;
  assert.ok(h && h.produit > 0, 'les centrales ont produit hier');
  assert.ok(Math.abs(h.produit - h.livre - h.pertes) < 1e-6 * h.produit, 'produit = livré + pertes');
  // P5 : pertes = pertes dans les lignes à haute tension (selon la distance) + pertes de distribution locale (au taux du réseau).
  assert.ok(h.pertesLignes > 0, 'les lignes à haute tension perdent de l\'énergie');
  assert.ok(Math.abs((h.pertes - h.pertesLignes) / (h.produit - h.pertesLignes) - R.parametres.reseau.pertes) < 1e-9, 'pertes de distribution au taux du réseau');
  assert.ok(h.prixMax > h.prixMin, 'le prix de l\'électricité varie au fil de la journée');
  // Une ville ne peut pas tirer plus que son raccordement pendant un pas.
  const ctx = sim.contexte(sim.etat.dernierPas);
  reseau.preparer(ctx, 5);
  const cap = reseau.capaciteVille(R, 'paris');
  const livre = reseau.fournir(ctx, 'paris', cap * 10);
  assert.ok(livre <= cap + 1e-9, 'raccordement plafonné');
  // L'électricité n'a pas de stock : on ne peut pas l'acheter au carnet.
  const ent = fonder(sim, 7, 9000000, 'paris');
  assert.throws(() => sim.action(7, 'ordre', { entreprise: ent.id, lieu: 'x', ville: 'paris', produit: 'electricite', sens: 'achat', prix: 100, qte: 1 }, sim.etat.dernierPas), /réseau/);
});

test('chantier : attend ses matériaux (liste de ce qui manque), puis les met en œuvre ; rien d\'autre n\'y entre', () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  avancer(sim, 10 * 60000);
  const ent = fonder(sim, 1, 9000000);
  const t = sim.etat.dernierPas;
  const emp = Object.values(sim.etat.emplacements).find((e) => e.ville === 'paris' && e.taille === 'local' && !e.ent);
  sim.action(1, 'acquerirEmplacement', { entreprise: ent.id, emplacement: emp.id, mode: 'location' }, t);
  const { site: id } = sim.action(1, 'construireSite', { entreprise: ent.id, emplacement: emp.id, type: 'boulangerie' }, t);
  const s = sim.etat.sites[id];
  assert.equal(s.statut, 'chantier');
  const requis = R.siteParId.boulangerie.construction.materiaux;
  let manque = immobilier.materiauxManquants(R, s);
  for (const [p, q] of Object.entries(requis)) assert.equal(manque[p].manque, q);
  // Le chantier refuse ce qui n'est pas un de ses matériaux.
  assert.throws(() => sim.action(1, 'ordre', { entreprise: ent.id, lieu: s.id, ville: 'paris', produit: 'farine', sens: 'achat', prix: 99999, qte: 1 }, t), /matériaux/);
  // Une partie seulement : il attend toujours.
  const prix = (p) => sim.etat.marches[`paris|${p}`].ventes[0].prix * 2;
  sim.action(1, 'ordre', { entreprise: ent.id, lieu: s.id, ville: 'paris', produit: 'beton', sens: 'achat', prix: prix('beton'), qte: requis.beton }, t);
  avancer(sim, 2 * HEURE);
  assert.equal(s.statut, 'chantier', 'il manque encore de l\'acier et des planches');
  manque = immobilier.materiauxManquants(R, s);
  assert.equal(manque.beton.manque, 0);
  assert.ok(manque.acier.manque > 0);
  // Pas plus que ce qui manque.
  assert.throws(() => sim.action(1, 'ordre', { entreprise: ent.id, lieu: s.id, ville: 'paris', produit: 'acier', sens: 'achat', prix: prix('acier'), qte: requis.acier + 5 }, sim.etat.dernierPas), /plus besoin que/);
  const consoAvant = sim.etat.matiere.consommation.beton || 0;
  for (const p of ['acier', 'planches']) sim.action(1, 'ordre', { entreprise: ent.id, lieu: s.id, ville: 'paris', produit: p, sens: 'achat', prix: prix(p), qte: requis[p] }, sim.etat.dernierPas);
  avancer(sim, 10 * 60000);
  assert.equal(s.statut, 'construction', 'tous les matériaux sont là : les travaux commencent');
  assert.equal(lieux.stock(s, 'beton'), 0, 'les matériaux sont mis en œuvre (ils quittent le stock)');
  assert.ok((sim.etat.matiere.consommation.beton || 0) - consoAvant >= requis.beton - 1e-9, 'et comptés comme consommés');
  assert.ok(s.valeurMateriaux > 0, 'leur valeur s\'ajoute au bâtiment');
  avancer(sim, (R.siteParId.boulangerie.construction.heures + 1) * HEURE);
  assert.equal(s.statut, 'actif');
  verifierArgentEtMatiere(sim);
});

test('migration d\'une partie v0.3.0 : comptes, entreprises, sites, véhicules et argent gardés, rien créé ni détruit', () => {
  const etat = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'fixtures', 'partie-v3.json.gz'))));
  assert.equal(etat.version, 3);
  const somme = (e) => Object.values(e.agents).reduce((s, a) => s + a.argent, 0);
  const avant = somme(etat);
  const masseAvant = argent.masseMonetaire(etat);
  const soldeAvant = argent.soldeTheorique(etat);
  const joueurs = Object.values(etat.agents).filter((a) => a.type === 'entreprise' || a.type === 'joueur').map((a) => [a.id, a.argent, JSON.stringify(a.stocks || {})]);
  const sites = JSON.stringify(etat.sites);
  const vehicules = Object.keys(etat.vehicules).sort();
  const emplacements = Object.keys(etat.emplacements).length;
  const sim = new Simulation(R, etat);
  assert.equal(sim.etat.version, VERSION_ETAT);
  assert.equal(somme(sim.etat), avant, 'pas un centime créé ni détruit');
  assert.equal(argent.masseMonetaire(sim.etat), masseAvant);
  assert.equal(argent.soldeTheorique(sim.etat), soldeAvant, 'aucune écriture de création ou destruction');
  for (const [id, m, stocks] of joueurs) {
    assert.equal(sim.etat.agents[id].argent, m, `${id} garde son argent`);
    assert.equal(JSON.stringify(sim.etat.agents[id].stocks || {}), stocks);
  }
  // P5 : la migration ajoute seulement l'usure (0) et l'entretien automatique à chaque site ; tout le reste est identique.
  const sansP5 = JSON.parse(JSON.stringify(sim.etat.sites));
  for (const s of Object.values(sansP5)) { assert.equal(s.usure, 0); assert.equal(s.entretienAuto, true); delete s.usure; delete s.entretienAuto; }
  assert.equal(JSON.stringify(sansP5), sites, 'sites intacts');
  assert.deepEqual(Object.keys(sim.etat.vehicules).sort(), vehicules, 'véhicules intacts');
  assert.ok(Object.keys(sim.etat.emplacements).length > emplacements, 'emplacements ajoutés pour les nouvelles villes seulement');
  const rapport = sim.etat.migrationP4;
  assert.ok(rapport.nouvellesVilles.length >= 8, 'nouvelles villes créées');
  assert.ok(rapport.crees > 0 && rapport.facteurTresorerie > 0);
  // Le monde migré tourne, sans créer d'argent, bilan matière exact.
  avancer(sim, JOUR);
  verifierArgentEtMatiere(sim);
});

test('rattrapage dans le monde P4 : deux jours calculés d\'un coup = deux jours au fil de l\'eau', () => {
  const a = new Simulation(R, null, { t0: MATIN });
  const b = new Simulation(R, null, { t0: MATIN });
  avancer(a, 6 * HEURE);
  avancer(b, 6 * HEURE);
  const sauvegarde = JSON.parse(JSON.stringify(b.etat));
  // a : le serveur tourne, pas après pas ; b : coupure de deux jours, puis rattrapage depuis la sauvegarde.
  for (let i = 0; i < 48; i++) avancer(a, HEURE);
  const c = new Simulation(R, sauvegarde);
  c.avancerJusqua(MATIN + 6 * HEURE + 2 * JOUR);
  assert.equal(JSON.stringify(c.etat), JSON.stringify(a.etat));
  verifierArgentEtMatiere(c);
});
