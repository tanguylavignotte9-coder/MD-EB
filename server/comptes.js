'use strict';
/*
 * Comptes et sessions.
 *
 * - Mots de passe : hachés avec scrypt (intégré à Node.js) et un sel aléatoire propre à chaque
 *   compte. Le mot de passe lui-même n'est jamais enregistré.
 * - Sessions : un jeton aléatoire de 256 bits dans un cookie HttpOnly (illisible par le
 *   JavaScript de la page) et SameSite=Strict (jamais envoyé depuis un autre site).
 *   En base, on ne garde que l'empreinte SHA-256 du jeton : une fuite de la base ne permet
 *   pas de se connecter.
 * - Le premier compte créé est administrateur. Il peut en nommer d'autres (écran d'administration).
 * - Un compte suspendu par l'administrateur ne peut plus se connecter ; ses sessions sont fermées.
 */
const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const PARAMS_SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

async function hacher(motDePasse, selHex) {
  const sel = selHex ? Buffer.from(selHex, 'hex') : crypto.randomBytes(16);
  const hash = await scrypt(motDePasse.normalize('NFC'), sel, 64, PARAMS_SCRYPT);
  return { hash: hash.toString('hex'), sel: sel.toString('hex') };
}

async function verifier(motDePasse, hashHex, selHex) {
  const { hash } = await hacher(motDePasse, selHex);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(hashHex, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const empreinte = (jeton) => crypto.createHash('sha256').update(jeton).digest('hex');

class Comptes {
  constructor(stockage, regles) {
    this.stockage = stockage;
    this.dureeMs = regles.parametres.securite.dureeSessionJours * 86400000;
  }

  /** Crée le compte. Retourne { compte, premier } ; lance une erreur si le pseudo est pris. */
  async inscrire(pseudo, motDePasse, t, avantCommit) {
    if (this.stockage.compteParPseudo(pseudo)) {
      const e = new Error('Ce pseudo est déjà pris.');
      e.statut = 409;
      throw e;
    }
    const { hash, sel } = await hacher(motDePasse);
    // Le contrôle et l'insertion sont refaits dans la transaction (deux inscriptions simultanées).
    return this.stockage.transaction(() => {
      if (this.stockage.compteParPseudo(pseudo)) {
        const e = new Error('Ce pseudo est déjà pris.');
        e.statut = 409;
        throw e;
      }
      const premier = this.stockage.nbComptes() === 0;
      const id = this.stockage.creerCompte(pseudo, hash, sel, premier, t);
      const compte = { id, pseudo, admin: premier ? 1 : 0 };
      if (avantCommit) avantCommit(compte);
      return { compte, premier };
    });
  }

  /** Vérifie pseudo + mot de passe. Retourne le compte ou null. */
  async authentifier(pseudo, motDePasse) {
    const c = this.stockage.compteParPseudo(pseudo);
    if (!c) {
      // On calcule quand même un hachage : le temps de réponse ne révèle pas si le pseudo existe.
      await hacher(motDePasse, '00'.repeat(16));
      return null;
    }
    if (!(await verifier(motDePasse, c.hash, c.sel))) return null;
    if (c.suspendu) {
      const e = new Error('Ce compte est suspendu. Contactez l\'administrateur de la partie.');
      e.statut = 403;
      throw e;
    }
    return { id: c.id, pseudo: c.pseudo, admin: c.admin };
  }

  /**
   * L'administrateur réinitialise le mot de passe d'un joueur qui l'a oublié : un mot de passe
   * provisoire est tiré au hasard, affiché UNE fois à l'administrateur (qui le transmet), et les
   * sessions du joueur sont fermées.
   */
  async reinitialiserMotDePasse(compteId) {
    const provisoire = crypto.randomBytes(9).toString('base64url');
    const { hash, sel } = await hacher(provisoire);
    this.stockage.modifierCompte(compteId, { hash, sel });
    this.stockage.supprimerSessionsDe(compteId);
    return provisoire;
  }

  ouvrirSession(compteId, t) {
    const jeton = crypto.randomBytes(32).toString('base64url');
    this.stockage.creerSession(empreinte(jeton), compteId, t, t + this.dureeMs);
    this.stockage.marquerConnexion(compteId, t);
    return jeton;
  }

  /** Compte associé au jeton, ou null. Prolonge la session (expiration glissante). */
  compteDeSession(jeton, t) {
    if (typeof jeton !== 'string' || jeton.length < 20 || jeton.length > 100) return null;
    const h = empreinte(jeton);
    const s = this.stockage.session(h);
    if (!s) return null;
    if (s.expire_le < t) {
      this.stockage.supprimerSession(h);
      return null;
    }
    // On ne réécrit l'expiration qu'une fois par heure au plus (économie d'écritures).
    if (s.expire_le - t < this.dureeMs - 3600000) this.stockage.prolongerSession(h, t + this.dureeMs);
    const compte = this.stockage.compteParId(s.compte_id);
    if (!compte || compte.suspendu) return null;
    return compte;
  }

  fermerSession(jeton) {
    if (typeof jeton === 'string') this.stockage.supprimerSession(empreinte(jeton));
  }
}

module.exports = { Comptes, hacher, verifier };
