'use strict';
/*
 * Validation des actions envoyées par les navigateurs (POST /api/action).
 *
 * Le jeu est exposé sur Internet : chaque champ est vérifié ici (type, format, bornes) AVANT
 * d'arriver au moteur. Les champs inconnus sont ignorés. Le moteur (server/moteur/actions.js)
 * vérifie ensuite que le joueur agit bien sur SES entreprises.
 */
const S = require('./securite');

const ID = {
  entreprise: /^e:\d{1,9}$/, site: /^s\d{1,9}$/, vehicule: /^v\d{1,9}$/, lieu: /^[sv]\d{1,9}$/,
  emplacement: /^m\d{1,9}$/, offre: /^f\d{1,9}$/, regle: /^r\d{1,9}$/, cession: /^c\d{1,9}$/,
};

function id(type) {
  return (v, nom) => {
    if (typeof v !== 'string' || !ID[type].test(v)) throw new S.ErreurValidation(`${nom} : identifiant incorrect.`);
    return v;
  };
}

function nom(v, champ) {
  if (typeof v !== 'string') throw new S.ErreurValidation(`${champ} : texte attendu.`);
  const t = v.trim().replace(/\s+/g, ' ');
  if (t.length < 2 || t.length > 40 || /[<>\u0000-\u001f\u007f]/.test(t)) throw new S.ErreurValidation(`${champ} : 2 à 40 caractères, sans < ni >.`);
  return t;
}

const euros = (max = 10_000_000) => (v, champ) => {
  try { return S.validerPrixEuros(v, max); } catch (e) { throw new S.ErreurValidation(`${champ} : ${e.message}`); }
};
const entier = (min, max) => (v, champ) => S.validerEntier(v, min, max, champ);
const choix = (liste) => (v, champ) => S.validerChoix(v, liste, champ);
const booleen = (v, champ) => {
  if (typeof v !== 'boolean') throw new S.ErreurValidation(`${champ} : vrai ou faux attendu.`);
  return v;
};
const pourcentage = (v, champ) => S.validerEntier(v, 0, 100, champ) / 100;
const facultatif = (f) => Object.assign((v, champ) => f(v, champ), { facultatif: true });

/** Construit la table des schémas à partir des règles (listes de villes, produits, types...). */
function schemas(R) {
  const ville = choix(R.villes.map((v) => v.id));
  const produit = choix(R.ressources.map((p) => p.id));
  const chargement = (v, champ) => {
    if (!Array.isArray(v) || v.length > 8) throw new S.ErreurValidation(`${champ} : liste de 8 produits au plus.`);
    return v.map((c, i) => {
      if (!c || typeof c !== 'object') throw new S.ErreurValidation(`${champ} : ligne ${i + 1} incorrecte.`);
      return { produit: produit(c.produit, 'Produit'), qte: entier(1, 1_000_000)(c.qte, 'Quantité') };
    });
  };
  return {
    fonderEntreprise: { nom, ville, capital: euros() },
    apport: { entreprise: id('entreprise'), montant: euros() },
    dividende: { entreprise: id('entreprise'), montant: euros() },
    acquerirEmplacement: { entreprise: id('entreprise'), emplacement: id('emplacement'), mode: choix(['achat', 'location']) },
    libererEmplacement: { entreprise: id('entreprise'), emplacement: id('emplacement') },
    construireSite: { entreprise: id('entreprise'), emplacement: id('emplacement'), type: choix(R.sites.filter((s) => !s.pnjSeulement).map((s) => s.id)), nom: facultatif(nom) },
    entretenirSite: { site: id('site'), part: facultatif(pourcentage) },
    programmerEntretien: { site: id('site') },
    entretienAuto: { site: id('site'), actif: booleen },
    employes: { site: id('site'), nombre: entier(0, 1000) },
    acquerirVehicule: { entreprise: id('entreprise'), type: choix(R.vehicules.map((v) => v.id)), mode: choix(['achat', 'location']), ville, nom: facultatif(nom) },
    rendreVehicule: { vehicule: id('vehicule') },
    transferer: { depuis: id('lieu'), vers: id('lieu'), produit, quantite: entier(1, 10_000_000) },
    partir: { vehicule: id('vehicule'), vers: ville, destination: facultatif(id('site')) },
    revision: { vehicule: id('vehicule') },
    navette: { vehicule: id('vehicule'), de: id('site'), vers: id('site'), aller: chargement, retour: chargement, remplissageMin: pourcentage },
    arreterNavette: { vehicule: id('vehicule') },
    publierFret: { entreprise: id('entreprise'), depuis: id('site'), vers: id('site'), produit, quantite: entier(1, 10_000_000), remuneration: euros(1_000_000), delaiH: entier(1, 24 * 14) },
    annulerFret: { offre: id('offre') },
    accepterFret: { offre: id('offre'), vehicule: id('vehicule'), partir: facultatif(booleen) },
    ajouterRegle: {
      entreprise: id('entreprise'), type: choix(['achat', 'vente', 'transfert']), produit,
      lieu: facultatif(id('lieu')), depuis: facultatif(id('site')), vers: facultatif(id('site')),
      prix: facultatif(euros()), stockCible: facultatif(entier(0, 10_000_000)), stockMin: facultatif(entier(0, 10_000_000)),
      seuil: facultatif(entier(0, 10_000_000)), mode: facultatif(choix(['fixe', 'aligne'])),
    },
    supprimerRegle: { entreprise: id('entreprise'), regle: id('regle') },
    basculerRegle: { entreprise: id('entreprise'), regle: id('regle'), actif: booleen },
    ordre: { entreprise: id('entreprise'), lieu: id('lieu'), ville, produit, sens: choix(['achat', 'vente']), quantite: entier(1, 10_000_000), prix: euros() },
    annulerOrdre: { ordre: entier(1, 1e12) },
    // P3 : revente des biens, fermeture d'une entreprise.
    vendreBienPnj: { entreprise: id('entreprise'), vehicule: facultatif(id('vehicule')), emplacement: facultatif(id('emplacement')) },
    proposerCession: { entreprise: id('entreprise'), vehicule: facultatif(id('vehicule')), emplacement: facultatif(id('emplacement')), prix: euros(), acheteur: facultatif(entier(1, 1e9)) },
    annulerCession: { entreprise: id('entreprise'), offre: id('cession') },
    accepterCession: { entreprise: id('entreprise'), offre: id('cession') },
    fermerEntreprise: { entreprise: id('entreprise'), confirmation: nom },
  };
}

// Champs obligatoires selon le type de règle.
const REQUIS_REGLE = { achat: ['lieu', 'prix', 'stockCible'], vente: ['lieu', 'prix', 'stockMin'], transfert: ['depuis', 'vers', 'seuil', 'stockCible'] };
const NOMS_CHAMPS = { lieu: 'Lieu', prix: 'Prix', stockCible: 'Stock visé', stockMin: 'Stock à garder', depuis: 'Site de départ', vers: "Site d'arrivée", seuil: 'Seuil' };

/** Valide le corps d'une requête d'action. Retourne { nom, params }. */
function validerAction(table, corps) {
  const nomAction = typeof corps.action === 'string' ? corps.action : '';
  const schema = Object.prototype.hasOwnProperty.call(table, nomAction) ? table[nomAction] : null;
  if (!schema) throw new S.ErreurValidation('Action inconnue.');
  const params = {};
  for (const [champ, f] of Object.entries(schema)) {
    const v = corps[champ];
    if (v === undefined || v === null || v === '') {
      if (f.facultatif) continue;
      throw new S.ErreurValidation(`Champ manquant : ${champ}.`);
    }
    params[champ] = f(v, champ);
  }
  if (nomAction === 'ajouterRegle') {
    for (const c of REQUIS_REGLE[params.type]) if (params[c] === undefined) throw new S.ErreurValidation(`Champ manquant : ${NOMS_CHAMPS[c]}.`);
  }
  if (nomAction === 'ordre') {
    params.qte = params.quantite;
    delete params.quantite;
  }
  return { nom: nomAction, params };
}

module.exports = { schemas, validerAction };
