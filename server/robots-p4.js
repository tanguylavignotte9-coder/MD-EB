'use strict';
/*
 * Vingt joueurs-robots pour la simulation accélérée du jalon P4 (scripts/simuler-p4.js).
 *
 * Ce sont les robots du jalon P3 (server/robots-p3.js), mis à jour pour le monde physique :
 *   - leurs sites neufs sont des CHANTIERS : ils y font livrer béton, acier, planches...
 *     (Robot.fournirChantiers, appelé chaque heure) ;
 *   - leur coût de revient compte l'électricité au prix public du réseau ;
 *   - les transporteurs ont les véhicules qui conviennent aux marchandises (citerne, citerne
 *     alimentaire, benne) et vivent des lots des négociants PNJ comme des missions des habitants.
 *
 * Répartition : un producteur débutant par filière (12, chacun dans une ville où sa filière a
 * ses intrants), 4 transporteurs, 2 spéculateurs, 1 passif, 1 maladroit.
 */
const { Producteur, Transporteur, SpeculateurMoyenne, SpeculateurEvenements, Maladroit } = require('./robots-p3');
const { Robot } = require('./robots');

class Passif extends Robot {
  constructor(sim, id, pseudo, ville) {
    super(sim, id, pseudo, ville);
    this.metier = 'passif';
    this.ent = this.fonder(`${pseudo} Dormant`, ville, 50000);
  }
}

/** Les 20 robots de la simulation P4 (comptes 9201 à 9220). */
function creerRobotsP4(sim) {
  let n = 9200;
  const id = () => { n += 1; return n; };
  // Producteur débutant d'une filière : capital juste suffisant (site, matériaux, quelques jours de fonctionnement).
  const prod = (pseudo, ville, type, capital, filiere, opts = {}) => {
    const r = new Producteur(sim, id(), pseudo, ville, type, capital, opts);
    r.filiere = filiere;
    return r;
  };
  const liste = [
    prod('boulanger-paris', 'paris', 'boulangerie', 99000, 'cereales-pain'),
    prod('menuisier-nantes', 'nantes', 'menuiserie', 99000, 'bois-meubles'),
    prod('plasturgiste-marseille', 'marseille', 'plasturgie', 99000, 'petrole'),
    prod('fromager-rennes', 'rennes', 'fromagerie', 99000, 'lait-fromage'),
    prod('betteravier-reims', 'reims', 'ferme-betteraves', 99000, 'betterave-sucre'),
    prod('vigneron-bordeaux', 'bordeaux', 'chai', 99000, 'vigne-vin'),
    prod('boucher-limoges', 'limoges', 'abattoir', 99000, 'elevage-viande'),
    prod('electromenager-lille', 'lille', 'atelier-electromenager', 99000, 'acier-electromenager'),
    prod('betonnier-lyon', 'lyon', 'centrale-beton', 99000, 'ciment-beton'),
    prod('sablier-toulouse', 'toulouse', 'sabliere', 99000, 'sable-verre'),
    prod('cartonnier-strasbourg', 'strasbourg', 'cartonnerie', 99000, 'papier-emballages'),
    prod('solaire-montpellier', 'montpellier', 'parc-solaire', 99000, 'electricite'),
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
  return Object.fromEntries(liste.map((r) => [r.pseudo, r]));
}

module.exports = { creerRobotsP4 };
