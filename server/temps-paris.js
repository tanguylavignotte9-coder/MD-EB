'use strict';
/*
 * Heure locale de Paris à partir d'un instant (millisecondes depuis 1970, UTC).
 * Le jeu est en temps réel strict : l'heure du jeu EST l'heure de Paris.
 * On s'appuie sur la base de fuseaux horaires intégrée à Node (heure d'été comprise).
 */
const formateurs = {};

function formateur(fuseau) {
  if (!formateurs[fuseau]) {
    formateurs[fuseau] = new Intl.DateTimeFormat('fr-FR', {
      timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'long', hourCycle: 'h23',
    });
  }
  return formateurs[fuseau];
}

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

/**
 * Décompose un instant en heure locale.
 * @returns {{t:number, heure:number, minute:number, jourSemaine:number, nomJour:string, date:string, texte:string}}
 *   jourSemaine : 0 = lundi … 6 = dimanche ; date : 'AAAA-MM-JJ'.
 */
function heureLocale(t, fuseau = 'Europe/Paris') {
  const parties = {};
  for (const p of formateur(fuseau).formatToParts(new Date(t))) parties[p.type] = p.value;
  const nomJour = parties.weekday;
  return {
    t,
    heure: Number(parties.hour),
    minute: Number(parties.minute),
    jourSemaine: JOURS.indexOf(nomJour),
    nomJour,
    date: `${parties.year}-${parties.month}-${parties.day}`,
    texte: `${nomJour} ${parties.day}/${parties.month}/${parties.year} ${parties.hour}:${parties.minute}`,
  };
}

module.exports = { heureLocale, JOURS };
