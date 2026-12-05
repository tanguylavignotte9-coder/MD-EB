'use strict';
/*
 * Joueurs-robots du jalon P5 (scripts/simuler-p5.js) : ceux de P4, qui entretiennent en plus leurs sites.
 *
 * Depuis P5 les sites s'usent. Un joueur prévoyant pose, pour chaque site en service, les règles d'achat
 * des matériaux d'entretien (action « programmerEntretien », la même que l'interface) ; l'entretien
 * lui-même est ensuite automatique (entretienAuto, activé par défaut). Les robots le font une fois par site.
 *
 * ajouterEntretien sert aussi aux robots de la grille du banc d'équilibrage (server/banc/monde.js).
 */
const { creerRobotsP4 } = require('./robots-p4');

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
          if (programmes.has(sid) && t - programmes.get(sid) < 7 * 86400000) continue;
          programmes.set(sid, t);
          rb.agir('programmerEntretien', { site: sid });
        }
      }
    };
  }
  return robots;
}

function creerRobotsP5(sim) {
  return ajouterEntretien(creerRobotsP4(sim));
}

module.exports = { creerRobotsP5, ajouterEntretien };
