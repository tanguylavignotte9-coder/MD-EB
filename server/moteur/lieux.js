'use strict';
/*
 * Les « lieux » : là où une entreprise de joueur garde physiquement sa marchandise.
 *
 * Depuis P2, il n'y a plus de stock « en compte » : chaque unité est dans
 *   - un SITE (entrepôt, boulangerie, moulin...)  identifiant « s12 »
 *   - ou un VÉHICULE (dans sa benne ou sa citerne)  identifiant « v3 »
 *
 * Un lieu a la même forme dans les deux cas :
 *   stocks  { produit: quantité }            ce qui est là
 *   valeurs { produit: valeur en centimes }  ce que ce stock a coûté (coût moyen pondéré)
 *   engages { produit: quantité }            réservé (ordre de vente ouvert, offre de fret)
 *   reserve { t, m3 }                        place réservée (ordre d'achat ouvert)
 *
 * La place est limitée : un site par son volume de stockage (m³), un véhicule par sa charge
 * utile (t) ET son volume (m³). Un véhicule ne prend que les conditionnements qu'il sait porter
 * (liquides en citerne, lait en citerne alimentaire, vrac en benne...). L'électricité ne se stocke
 * nulle part. Un site en CHANTIER (P4) ne reçoit que ses matériaux de construction.
 */
const { peutTransporter, NOMS_CONDITIONNEMENTS } = require('../regles');

const EPS = 1e-9;

function lieu(etat, id) {
  if (typeof id !== 'string') return null;
  if (id[0] === 's') return etat.sites[id] || null;
  if (id[0] === 'v') return etat.vehicules[id] || null;
  return null;
}

const estVehicule = (l) => l.id[0] === 'v';

// Ville où se trouve le lieu (null pour un véhicule en route).
function villeDe(l) {
  return l.ville || null;
}

function nouveauStock() {
  return { stocks: {}, valeurs: {}, engages: {}, reserve: { t: 0, m3: 0 } };
}

const stock = (l, p) => l.stocks[p] || 0;
const engage = (l, p) => l.engages[p] || 0;
const disponible = (l, p) => Math.max(0, stock(l, p) - engage(l, p));
// Coût moyen d'une unité en stock (centimes).
const coutMoyen = (l, p) => (stock(l, p) > EPS ? (l.valeurs[p] || 0) / stock(l, p) : 0);

// Capacités maximales d'un lieu.
function capacite(regles, l) {
  if (estVehicule(l)) {
    const type = regles.vehiculeParId[l.type];
    return { t: type.chargeT, m3: type.volumeM3 };
  }
  const type = regles.siteParId[l.type];
  return { t: Infinity, m3: l.statut === 'chantier' ? type.chantierM3 : type.stockageM3 };
}

// Place occupée : marchandises + fret transporté pour d'autres + place réservée.
function occupation(regles, l) {
  let t = l.reserve.t;
  let m3 = l.reserve.m3;
  for (const [p, q] of Object.entries(l.stocks)) {
    const r = regles.ressourceParId[p];
    t += q * r.poidsT;
    m3 += q * r.volumeM3;
  }
  for (const f of l.fret || []) {
    t += f.t;
    m3 += f.m3;
  }
  return { t, m3 };
}

function placeLibre(regles, l) {
  const c = capacite(regles, l);
  const o = occupation(regles, l);
  return { t: Math.max(0, c.t - o.t), m3: Math.max(0, c.m3 - o.m3) };
}

// Le lieu accepte-t-il ce produit ? (conditionnement du véhicule ; électricité nulle part ; chantier : ses matériaux)
function accepte(regles, l, produit) {
  const r = regles.ressourceParId[produit];
  if (r.conditionnement === 'reseau') return false;
  if (estVehicule(l)) return peutTransporter(regles.vehiculeParId[l.type], r);
  if (l.statut === 'chantier') return Boolean(regles.siteParId[l.type].construction.materiaux[produit]);
  return true;
}

// Pourquoi un lieu refuse un produit (message pour le joueur).
function raisonRefus(regles, l, produit) {
  const r = regles.ressourceParId[produit];
  if (r.conditionnement === 'reseau') return "L'électricité ne se stocke pas : elle arrive par le réseau.";
  if (estVehicule(l)) return `${r.nom} : il faut ${NOMS_CONDITIONNEMENTS[r.conditionnement]}.`;
  if (l.statut === 'chantier') return 'Un chantier ne reçoit que ses matériaux de construction.';
  return 'Ce lieu ne peut pas recevoir ce produit.';
}

// Combien d'unités de ce produit tiennent encore (nombre réel, éventuellement fractionnaire).
function quantiteQuiTient(regles, l, produit) {
  if (!accepte(regles, l, produit)) return 0;
  const r = regles.ressourceParId[produit];
  const libre = placeLibre(regles, l);
  return Math.max(0, Math.min(libre.t / r.poidsT, libre.m3 / r.volumeM3));
}

function ajouter(l, produit, q, valeur) {
  if (!(q > 0)) return;
  l.stocks[produit] = (l.stocks[produit] || 0) + q;
  l.valeurs[produit] = (l.valeurs[produit] || 0) + valeur;
}

/** Retire q unités ; retourne la valeur retirée (au coût moyen). */
function retirer(l, produit, q) {
  if (!(q > 0)) return 0;
  const avant = stock(l, produit);
  if (q > avant + 1e-6) throw new Error(`Stock insuffisant de ${produit} dans ${l.id}`);
  const valeur = avant > EPS ? (l.valeurs[produit] || 0) * Math.min(1, q / avant) : 0;
  const reste = avant - q;
  if (reste <= 1e-7) {
    delete l.stocks[produit];
    delete l.valeurs[produit];
  } else {
    l.stocks[produit] = reste;
    l.valeurs[produit] = (l.valeurs[produit] || 0) - valeur;
  }
  return valeur;
}

function ajouterEngage(l, produit, q) {
  const v = (l.engages[produit] || 0) + q;
  if (v <= 1e-7) delete l.engages[produit];
  else l.engages[produit] = v;
}

function reserverPlace(regles, l, produit, q) {
  const r = regles.ressourceParId[produit];
  l.reserve.t += q * r.poidsT;
  l.reserve.m3 += q * r.volumeM3;
  if (l.reserve.t < 1e-7) l.reserve.t = 0;
  if (l.reserve.m3 < 1e-7) l.reserve.m3 = 0;
}

// Valeur totale de la marchandise du lieu (hors fret appartenant à d'autres).
function valeurTotale(l) {
  let v = 0;
  for (const x of Object.values(l.valeurs)) v += x;
  return v;
}

const estVide = (l) => Object.keys(l.stocks).length === 0 && !(l.fret && l.fret.length);

/** Déplace q unités d'un lieu à un autre, avec leur valeur. Retourne la valeur déplacée. */
function deplacer(de, vers, produit, q) {
  const v = retirer(de, produit, q);
  ajouter(vers, produit, q, v);
  return v;
}

/*
 * Péremption : une part du stock disparaît chaque jour (pain : 30 %).
 * Seule la partie non réservée se perd (une marchandise en vente reste vendable).
 * Retourne la valeur perdue. `etat` (facultatif) : pour le bilan matière.
 */
function appliquerPertes(regles, l, dtJ, etat = null) {
  let perdu = 0;
  for (const p of Object.keys(l.stocks)) {
    const taux = regles.ressourceParId[p].pertesParJour;
    if (!taux) continue;
    const libre = disponible(l, p);
    const q = libre * (1 - (1 - taux) ** dtJ);
    if (q > 1e-9) {
      perdu += retirer(l, p, q);
      if (etat) require('./matiere').perdre(etat, p, q);
    }
  }
  return perdu;
}

module.exports = {
  lieu, estVehicule, villeDe, nouveauStock, stock, engage, disponible, coutMoyen, capacite, occupation,
  placeLibre, accepte, raisonRefus, quantiteQuiTient, ajouter, retirer, ajouterEngage, reserverPlace, valeurTotale,
  estVide, deplacer, appliquerPertes,
};
