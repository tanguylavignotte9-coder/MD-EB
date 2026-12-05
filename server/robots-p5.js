'use strict';
/*
 * Joueurs-robots du jalon P5 (scripts/simuler-p5.js) : ceux de P4, qui entretiennent en plus leurs sites.
 *
 * Depuis P5 les sites s'usent. Un joueur prévoyant pose, pour chaque site en service, les règles d'achat
 * des matériaux d'entretien (action « programmerEntretien », la même que l'interface) ; l'entretien
 * lui-même est ensuite automatique (entretienAuto, activé par défaut). Les robots le font une fois par site.
 */
const { creerRobotsP4 } = require('./robots-p4');

function creerRobotsP5(sim) {
  const robots = creerRobotsP4(sim);
  for (const rb of Object.values(robots)) {
    const programmes = new Set();
    const base = rb.fournirChantiers.bind(rb);
    rb.fournirChantiers = () => {
      base();
      for (const id of rb.entreprises) {
        const ent = rb.etat.agents[id];
        if (!ent) continue;
        for (const sid of ent.sites) {
          const s = rb.etat.sites[sid];
          if (!s || s.statut !== 'actif' || programmes.has(sid)) continue;
          programmes.add(sid);
          rb.agir('programmerEntretien', { site: sid });
        }
      }
    };
  }
  return robots;
}

module.exports = { creerRobotsP5 };
