'use strict';
/*
 * Joueurs-robots — les 20 ROBOTS STANDARD du banc d'équilibrage (robots « standard »), comptes 9201 à 9220.
 *
 * Un producteur débutant par filière (12, chacun dans une ville où sa filière a ses intrants),
 * 4 transporteurs, 2 spéculateurs, 1 passif, 1 maladroit. Leurs sites neufs sont des chantiers :
 * ils y font livrer les matériaux (Robot.fournirChantiers, appelé chaque heure).
 *
 * Depuis P5 les sites s'usent : un joueur prévoyant pose, pour chaque site en service, les règles
 * d'achat des matériaux d'entretien (action « programmerEntretien », la même que l'interface) ;
 * l'entretien lui-même est ensuite automatique (entretienAuto, activé par défaut). Les robots
 * renouvellent ce réglage une fois par semaine (ajouterEntretien, utilisé aussi par la grille).
 */
const { Producteur, Transporteur, SpeculateurMoyenne, SpeculateurEvenements, Passif, Maladroit } = require('./metiers');

// Renouvellement du réglage d'entretien de chaque site : une fois par semaine (pour suivre les prix du marché).
const ENTRETIEN_RENOUVELLEMENT_MS = 7 * 86400000;
// Les comptes des robots standard sont numérotés à partir de PREMIER_COMPTE + 1 (9201 à 9220).
const PREMIER_COMPTE = 9200;
// Capital (€) d'un producteur débutant : juste de quoi bâtir son site et fonctionner quelques jours.
const CAPITAL_PRODUCTEUR = 99000;

/** Ajoute à chaque robot la programmation hebdomadaire de l'entretien de ses sites. */
function ajouterEntretien(robots) {
  for (const rb of Object.values(robots)) {
    const programmes = new Map(); // site -> dernier réglage (ms) : on le renouvelle chaque semaine pour suivre les prix du marché
    const base = rb.fournirChantiers.bind(rb);
    rb.fournirChantiers = () => {
      base();
      for (const id of rb.entreprises) {
        const ent = rb.etat.agents[id];
        if (!ent) continue;
        for (const sid of ent.sites) {
          const s = rb.etat.sites[sid];
          if (!s || s.statut !== 'actif') continue;
          const t = rb.t; // (P6 : corrigé, c'était rb.etat.t, toujours indéfini : l'entretien était reprogrammé chaque heure)
          if (programmes.has(sid) && t - programmes.get(sid) < ENTRETIEN_RENOUVELLEMENT_MS) continue;
          programmes.set(sid, t);
          rb.agir('programmerEntretien', { site: sid });
        }
      }
    };
  }
  return robots;
}

/** Les 20 robots standard (comptes 9201 à 9220), avec l'entretien de leurs sites. */
function creerRobotsStandard(sim) {
  let n = PREMIER_COMPTE;
  const id = () => { n += 1; return n; };
  // Producteur débutant d'une filière : capital juste suffisant (site, matériaux, quelques jours de fonctionnement).
  const prod = (pseudo, ville, type, capital, filiere, opts = {}) => {
    const r = new Producteur(sim, id(), pseudo, ville, type, capital, opts);
    r.filiere = filiere;
    return r;
  };
  const liste = [
    prod('boulanger-paris', 'paris', 'boulangerie', CAPITAL_PRODUCTEUR, 'cereales-pain'),
    prod('menuisier-nantes', 'nantes', 'menuiserie', CAPITAL_PRODUCTEUR, 'bois-meubles'),
    prod('plasturgiste-marseille', 'marseille', 'plasturgie', CAPITAL_PRODUCTEUR, 'petrole'),
    prod('fromager-rennes', 'rennes', 'fromagerie', CAPITAL_PRODUCTEUR, 'lait-fromage'),
    prod('betteravier-reims', 'reims', 'ferme-betteraves', CAPITAL_PRODUCTEUR, 'betterave-sucre'),
    prod('vigneron-bordeaux', 'bordeaux', 'chai', CAPITAL_PRODUCTEUR, 'vigne-vin'),
    prod('boucher-limoges', 'limoges', 'abattoir', CAPITAL_PRODUCTEUR, 'elevage-viande'),
    prod('electromenager-lille', 'lille', 'atelier-electromenager', CAPITAL_PRODUCTEUR, 'acier-electromenager'),
    prod('betonnier-lyon', 'lyon', 'centrale-beton', CAPITAL_PRODUCTEUR, 'ciment-beton'),
    prod('sablier-toulouse', 'toulouse', 'sabliere', CAPITAL_PRODUCTEUR, 'sable-verre'),
    prod('cartonnier-strasbourg', 'strasbourg', 'cartonnerie', CAPITAL_PRODUCTEUR, 'papier-emballages'),
    prod('solaire-montpellier', 'montpellier', 'parc-solaire', CAPITAL_PRODUCTEUR, 'electricite'),
    new Transporteur(sim, id(), 'transport-paris', 'paris', ['fourgon', 'porteur', 'semi-remorque']),
    new Transporteur(sim, id(), 'transport-lyon', 'lyon', ['semi-remorque', 'camion-citerne']),
    new Transporteur(sim, id(), 'transport-rennes', 'rennes', ['citerne-alimentaire', 'semi-remorque']),
    new Transporteur(sim, id(), 'transport-marseille', 'marseille', ['camion-benne', 'semi-remorque']),
    new SpeculateurMoyenne(sim, id(), 'speculateur-lille', 'lille', ['farine', 'meubles', 'planches', 'sucre']),
    new SpeculateurEvenements(sim, id(), 'opportuniste-nantes', 'nantes'),
    new Passif(sim, id(), 'passif-nice', 'nice'),
    // Le maladroit de P3 : menuiserie à plein effectif, prix de vente absurde, faillite puis refondation.
    new Maladroit(sim, id(), 'maladroit-clermont', 'clermont-ferrand'),
  ];
  return ajouterEntretien(Object.fromEntries(liste.map((r) => [r.pseudo, r])));
}

module.exports = { creerRobotsStandard, ajouterEntretien };
