'use strict';
/*
 * Le journal économique (fil d'actus) : des articles courts, écrits par le moteur lui-même
 * à partir de ce qui se passe dans le monde.
 *
 *  - événements : rumeur, début, fin, démenti (evenements.js) ;
 *  - concurrents PNJ qui s'installent ou se retirent (concurrents.js) ;
 *  - faillites et fermetures d'entreprises (liquidation.js) ;
 *  - chronique quotidienne (heureChronique) : les plus gros mouvements de prix sur 24 h,
 *    les joueurs qui franchissent un palier de patrimoine, parfois un fait divers ;
 *  - le lundi : le podium de la semaine ;
 *  - les annonces de l'administrateur.
 *
 * Les articles récents sont gardés dans l'état (etat.actus) ; tous sont aussi écrits en base
 * (table actus, compactée) pour l'historique.
 */
const aleatoire = require('../aleatoire');
const E = require('./entreprises');
const { valeurStocksPrudente } = require('./valorisation');

const euros0 = (c) => `${Math.round(c / 100).toLocaleString('fr-FR')} €`;

/** Publie un article. a = { type, titre, texte, ville?, produit?, lien? } */
function publier(etat, regles, a, t, tampon) {
  etat.seqActu = (etat.seqActu || 0) + 1;
  const article = { id: etat.seqActu, t, type: a.type, titre: a.titre, texte: a.texte || '', ville: a.ville || null, produit: a.produit || null, lien: a.lien || null };
  etat.actus.unshift(article);
  const garde = regles.parametres.actus.gardees;
  if (etat.actus.length > garde) etat.actus.length = garde;
  if (tampon) tampon.push(article);
  return article;
}

function remplir(texte, valeurs) {
  return texte.replace(/\{(\w+)\}/g, (m, k) => (valeurs[k] !== undefined ? valeurs[k] : m));
}

/** Patrimoine (prudent) d'un joueur : fortune + pour chaque entreprise trésorerie + stocks prudents + immobilisations nettes. */
function patrimoineJoueur(etat, regles, joueur) {
  let total = joueur.argent;
  for (const ent of E.entreprisesDe(etat, joueur.compteId)) {
    total += ent.argent + valeurStocksPrudente(etat, regles, ent).total + E.immobilisations(etat, ent).net;
  }
  return total;
}

/** Chronique quotidienne : mouvements de prix, paliers de patrimoine, fait divers, podium du lundi. */
function chronique(ctx, jourSemaine) {
  const { etat, regles, t } = ctx;
  const A = regles.parametres.actus;
  // 1. Les plus gros mouvements de prix depuis la chronique précédente.
  const releve = etat.prixReleve || {};
  const mouvements = [];
  for (const [cle, m] of Object.entries(etat.marches)) {
    const avant = releve[cle];
    if (m.dernierPrix && avant) {
      const v = m.dernierPrix / avant - 1;
      if (Math.abs(v) >= A.seuilVariationPrix) mouvements.push({ cle, v, m });
    }
  }
  mouvements.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  for (const x of mouvements.slice(0, 2)) {
    const ville = regles.villeParId[x.m.ville].nom;
    const p = regles.ressourceParId[x.m.produit];
    const pc = `${x.v > 0 ? '+' : ''}${(x.v * 100).toFixed(0)} %`;
    ctx.actu({
      type: 'prix', ville: x.m.ville, produit: x.m.produit, lien: `#/marches/${x.m.ville}/${x.m.produit}`,
      titre: x.v > 0 ? `${p.nom} : flambée à ${ville} (${pc})` : `${p.nom} : chute à ${ville} (${pc})`,
      texte: `Le ${p.nom.toLowerCase()} s'échange à ${(x.m.dernierPrix / 100).toFixed(2)} € le ${p.symbole} à ${ville}, contre ${(releve[x.cle] / 100).toFixed(2)} € hier à la même heure.`,
    });
  }
  etat.prixReleve = {};
  for (const [cle, m] of Object.entries(etat.marches)) if (m.dernierPrix) etat.prixReleve[cle] = m.dernierPrix;

  // 2. Paliers de patrimoine et podium du lundi.
  const joueurs = Object.values(etat.agents).filter((a) => a.type === 'joueur');
  const patrimoines = joueurs.map((j) => ({ j, p: patrimoineJoueur(etat, regles, j) }));
  for (const { j, p } of patrimoines) {
    const atteint = A.paliersPatrimoine.filter((x) => p >= x).length;
    if (atteint > (j.palier || 0)) {
      if (j.palier !== undefined || atteint > 0) {
        ctx.actu({ type: 'joueur', titre: `${j.pseudo} dépasse les ${euros0(A.paliersPatrimoine[atteint - 1])}`, texte: `Le patrimoine de ${j.pseudo} atteint ${euros0(p)}. Ses concurrents prennent des notes.`, lien: '#/classement' });
      }
      j.palier = atteint;
    }
  }
  if (jourSemaine === 0 && patrimoines.length >= 2) {
    const top = patrimoines.sort((a, b) => b.p - a.p).slice(0, 3);
    ctx.actu({ type: 'classement', titre: 'Le podium de la semaine', texte: top.map((x, i) => `${i + 1}. ${x.j.pseudo} (${euros0(x.p)})`).join(' · '), lien: '#/classement' });
  }

  // 3. Un fait divers, de temps en temps (aucun effet sur l'économie).
  const faits = regles.actus.faitsDivers || [];
  if (faits.length && aleatoire.suivant(etat, 'rngEvenements') < A.probaFaitDiversJour) {
    const texte = faits[Math.floor(aleatoire.suivant(etat, 'rngEvenements') * faits.length)];
    const ville = regles.villes[Math.floor(aleatoire.suivant(etat, 'rngEvenements') * regles.villes.length)];
    ctx.actu({ type: 'fait-divers', titre: 'Fait divers', texte: remplir(texte, { ville: ville.nom }), ville: ville.id });
  }
}

module.exports = { publier, remplir, chronique, patrimoineJoueur, euros0 };
