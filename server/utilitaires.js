'use strict';
/*
 * Petites fonctions de calcul partagées par le moteur, le serveur, le banc et les robots.
 * (Avant la V1, chacune était recopiée dans plusieurs fichiers.)
 */

/** x ramené entre min et max. */
const borner = (x, min, max) => Math.min(max, Math.max(min, x));

/** Centimes → euros (nombre, sans arrondi au centime près : 1234 → 12,34). */
const euros = (c) => Math.round(c) / 100;

/** Arrondi à n décimales (2 par défaut). */
const arrondi = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

/** Part (0,123) → pourcentage à une décimale (12,3). */
const pct = (x) => Math.round(x * 1000) / 10;

/** Arrondi à 3 décimales, qui laisse passer null, undefined, NaN et l'infini (rapports du banc). */
const r3 = (x) => (x == null || !Number.isFinite(x) ? x : Math.round(x * 1000) / 1000);

module.exports = { borner, euros, arrondi, pct, r3 };
