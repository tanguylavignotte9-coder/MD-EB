'use strict';
/*
 * Constantes TECHNIQUES partagées : conversions d'unités de temps et tolérances de calcul.
 *
 * Rien ici ne règle le jeu : les règles (prix, délais, seuils, lissages...) sont toutes dans regles/.
 * Ces valeurs ne doivent pas changer : une tolérance différente changerait les résultats au bit près.
 */

// Durées en millisecondes.
const MINUTE = 60000;
const H = 3600000; // une heure
const J = 86400000; // un jour

// Tolérances de calcul (nombres à virgule flottante).
const EPS = 1e-9; // « zéro » pour les quantités et montants calculés
const EPS_FIN = 1e-12; // « zéro » des calculs du réseau électrique et de la production
const EPS_RESTE = 1e-7; // reste négligeable d'un stock ou d'une réservation (tonnes, m³)
const EPS_VIDE = 1e-6; // stock considéré comme vide (transferts, affichage)
const TOLERANCE_RELATIVE = 1e-4; // écart relatif négligeable (0,01 %) entre deux quantités

module.exports = { MINUTE, H, J, EPS, EPS_FIN, EPS_RESTE, EPS_VIDE, TOLERANCE_RELATIVE };
