'use strict';
/*
 * Outils de sécurité : limitation du nombre de tentatives et validation des entrées.
 *
 * Le jeu est exposé sur Internet via le tunnel : on part du principe que n'importe qui
 * peut envoyer n'importe quoi. Tout ce qui vient du client est vérifié ici, côté serveur.
 */
const { EPS_VIDE } = require('./constantes');

/*
 * Limiteur à fenêtre glissante, en mémoire : « au plus N évènements par clé et par période ».
 * (Remis à zéro au redémarrage du serveur, ce qui est acceptable pour un jeu entre amis.)
 */
class Limiteur {
  constructor(max, periodeMs) {
    this.max = max;
    this.periodeMs = periodeMs;
    this.evenements = new Map(); // clé → [instants]
  }

  _liste(cle, t) {
    let l = this.evenements.get(cle);
    if (!l) {
      l = [];
      this.evenements.set(cle, l);
    }
    while (l.length && l[0] <= t - this.periodeMs) l.shift();
    return l;
  }

  // Encore autorisé ? (ne compte rien)
  autorise(cle, t) {
    return this._liste(cle, t).length < this.max;
  }

  // Enregistre un évènement ; retourne false si la limite est dépassée.
  compter(cle, t) {
    const l = this._liste(cle, t);
    if (l.length >= this.max) return false;
    l.push(t);
    return true;
  }

  // Secondes à attendre avant le prochain essai.
  attente(cle, t) {
    const l = this._liste(cle, t);
    if (l.length < this.max) return 0;
    return Math.ceil((l[0] + this.periodeMs - t) / 1000);
  }

  effacer(cle) {
    this.evenements.delete(cle);
  }

  // Ménage périodique (évite que la mémoire grossisse).
  nettoyer(t) {
    for (const [cle, l] of this.evenements) {
      while (l.length && l[0] <= t - this.periodeMs) l.shift();
      if (!l.length) this.evenements.delete(cle);
    }
  }
}

class ErreurValidation extends Error {
  constructor(message) {
    super(message);
    this.statut = 400;
  }
}

const PSEUDO = /^[A-Za-z0-9_-]{3,20}$/;

function validerPseudo(v) {
  if (typeof v !== 'string' || !PSEUDO.test(v)) {
    throw new ErreurValidation('Pseudo : 3 à 20 caractères, lettres sans accent, chiffres, « - » ou « _ ».');
  }
  return v;
}

function validerMotDePasse(v) {
  if (typeof v !== 'string' || v.length < 8 || v.length > 200) {
    throw new ErreurValidation('Mot de passe : entre 8 et 200 caractères.');
  }
  return v;
}

function validerChoix(v, valeursPermises, nom) {
  if (typeof v !== 'string' || !valeursPermises.includes(v)) throw new ErreurValidation(`${nom} inconnu(e).`);
  return v;
}

function validerEntier(v, min, max, nom) {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw new ErreurValidation(`${nom} : nombre entier entre ${min} et ${max} attendu.`);
  }
  return v;
}

// Un prix en euros (au plus 2 décimales) → centimes.
function validerPrixEuros(v, maxEuros) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > maxEuros) {
    throw new ErreurValidation(`Prix : nombre positif inférieur à ${maxEuros} € attendu.`);
  }
  const centimes = Math.round(v * 100);
  if (Math.abs(centimes - v * 100) > EPS_VIDE) throw new ErreurValidation('Prix : au plus deux décimales.');
  if (centimes < 1) throw new ErreurValidation('Prix : au moins 0,01 €.');
  return centimes;
}

module.exports = { Limiteur, ErreurValidation, validerPseudo, validerMotDePasse, validerChoix, validerEntier, validerPrixEuros };
