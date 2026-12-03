'use strict';
/*
 * Entreprises des joueurs : création, apports, dividendes, paiements, découvert, cessation.
 *
 * Une entreprise est un agent du monde (type « entreprise ») : elle a sa propre trésorerie,
 * séparée de la fortune personnelle du joueur, et passe des ordres sur les marchés comme
 * les habitants et les producteurs PNJ.
 *
 * Découvert : la banque autorise une trésorerie négative jusqu'à decouvertMax
 * (une part du capital apporté, plafonnée), avec des intérêts. Au-delà, l'entreprise est
 * en CESSATION D'ACTIVITÉ : ses sites s'arrêtent (employés au chômage technique), ses règles
 * automatiques sont suspendues, aucun nouveau trajet ne part ; au bout de quelques heures,
 * ses stocks sont mis en vente d'office (ventes forcées). Elle reprend son activité dès que sa
 * trésorerie redevient positive (par un apport du joueur ou ses ventes).
 */
const argent = require('./argent');
const compta = require('./compta');
const lieux = require('./lieux');

function entreprise(etat, id) {
  const a = etat.agents[id];
  return a && a.type === 'entreprise' ? a : null;
}

function entreprisesDe(etat, compteId) {
  return (etat.idsEntreprises || []).map((id) => etat.agents[id]).filter((e) => e.compteId === compteId);
}

const argentDisponible = (agent) => agent.argent - agent.argentEngage + (agent.decouvertMax || 0);

function majDecouvert(regles, ent) {
  const E = regles.parametres.entreprises;
  ent.decouvertMax = Math.min(E.decouvertPlafond, Math.round(ent.compta.capital * E.decouvertPartCapital));
}

/** Fonde une entreprise : le capital est prélevé sur la fortune personnelle du joueur. */
function creerEntreprise(ctx, joueur, { nom, ville, capital }) {
  const { etat, regles, t } = ctx;
  const E = regles.parametres.entreprises;
  if (!regles.villeParId[ville]) throw new Error('Ville inconnue.');
  if (entreprisesDe(etat, joueur.compteId).length >= E.nombreMaxParJoueur) throw new Error(`Vous avez déjà ${E.nombreMaxParJoueur} entreprises (le maximum).`);
  if (!Number.isInteger(capital) || capital < E.capitalMinimum) throw new Error(`Capital minimum : ${E.capitalMinimum / 100} €.`);
  if (capital > joueur.argent - joueur.argentEngage) throw new Error('Votre fortune personnelle ne suffit pas pour ce capital.');
  const nomPropre = String(nom).trim();
  if (Object.values(etat.agents).some((a) => a.type === 'entreprise' && a.nom.toLowerCase() === nomPropre.toLowerCase())) {
    throw new Error('Une entreprise porte déjà ce nom.');
  }
  etat.seq.entreprise += 1;
  const id = `e:${etat.seq.entreprise}`;
  const ent = {
    id, type: 'entreprise', compteId: joueur.compteId, nom: nomPropre, siege: ville, creeLe: t,
    argent: 0, argentEngage: 0, decouvertMax: 0, stocks: {}, engages: {}, ordres: {},
    statut: 'active', cessationDepuis: null,
    sites: [], vehicules: [], emplacements: [], regles: [],
    achatsJour: {}, restes: {}, alertes: {},
    compta: compta.creerCompta(etat.flux.jour),
  };
  etat.agents[id] = ent;
  etat.idsEntreprises.push(id);
  argent.transferer(etat, joueur, ent, capital, 'capital_entreprises');
  compta.apporterCapital(ent, capital, t);
  majDecouvert(regles, ent);
  return ent;
}

function apporter(ctx, joueur, ent, montant) {
  if (!Number.isInteger(montant) || montant <= 0) throw new Error('Montant incorrect.');
  if (montant > joueur.argent - joueur.argentEngage) throw new Error('Votre fortune personnelle ne suffit pas.');
  argent.transferer(ctx.etat, joueur, ent, montant, 'capital_entreprises');
  compta.apporterCapital(ent, montant, ctx.t);
  majDecouvert(ctx.regles, ent);
  verifierSante(ctx, ent);
}

function verserDividende(ctx, joueur, ent, montant) {
  if (!Number.isInteger(montant) || montant <= 0) throw new Error('Montant incorrect.');
  if (ent.statut !== 'active') throw new Error("Une entreprise en cessation d'activité ne peut pas verser de dividende.");
  // Pas de dividende financé par le découvert.
  if (ent.argent - ent.argentEngage - montant < 0) throw new Error('Trésorerie disponible insuffisante (le découvert ne peut pas financer un dividende).');
  argent.transferer(ctx.etat, ent, joueur, montant, 'dividendes_entreprises');
  compta.verserDividende(ent, montant, ctx.t);
}

/**
 * Paie un montant (centimes entiers) à un agent (opts.vers) ou à un puits (opts.puits).
 * Retourne false si la trésorerie (découvert compris) ne suffit pas, sauf si opts.forcer.
 */
function payer(ctx, ent, montant, opts) {
  if (!(montant > 0)) return true;
  if (!opts.forcer && argentDisponible(ent) < montant) return false;
  if (opts.vers) argent.transferer(ctx.etat, ent, opts.vers, montant, opts.interne || null, Boolean(opts.forcer));
  else argent.detruire(ctx.etat, opts.puits, ent, montant, Boolean(opts.forcer));
  compta.ecrire(ent, opts.poste, -montant, opts.objets || [], opts.libelle || null, ctx.t);
  return true;
}

/** Encaisse un montant payé par un autre agent. */
function encaisser(ctx, ent, de, montant, opts) {
  if (!(montant > 0)) return;
  argent.transferer(ctx.etat, de, ent, montant, opts.interne || null, Boolean(opts.forcer));
  compta.ecrire(ent, opts.poste, montant, opts.objets || [], opts.libelle || null, ctx.t);
}

/*
 * Paiement continu (salaires, loyers, intérêts...) : le montant de chaque pas est rarement un
 * nombre entier de centimes. On accumule les fractions dans `porteur.restes[cle]` et on paie
 * la partie entière : sur une journée, le total payé est exact au centime près.
 * Ces charges sont obligatoires : elles sont débitées même au-delà du découvert (forcer).
 */
function payerContinu(ctx, ent, porteur, cle, montantReel, opts) {
  if (!(montantReel > 0)) return 0;
  porteur.restes = porteur.restes || {};
  const total = (porteur.restes[cle] || 0) + montantReel;
  const m = Math.floor(total);
  porteur.restes[cle] = total - m;
  if (m > 0) payer(ctx, ent, m, { ...opts, forcer: true });
  return m;
}

/** Valeur de tous les stocks de l'entreprise (sites, véhicules, réservoirs, marchandises confiées à un transporteur). */
function valeurStocks(etat, ent) {
  let v = 0;
  for (const id of ent.sites) v += lieux.valeurTotale(etat.sites[id]);
  for (const id of ent.vehicules) {
    const veh = etat.vehicules[id];
    v += lieux.valeurTotale(veh) + veh.reservoir.valeur;
  }
  for (const o of etat.fret.offres) if (o.expediteur === ent.id && o.statut === 'en_route') v += o.valeurMarchandise;
  return v;
}

/** Valeur nette des immobilisations (terrains + bâtiments + véhicules, moins les amortissements). */
function immobilisations(etat, ent) {
  const r = { terrains: 0, batiments: 0, vehicules: 0, brut: 0, amortis: 0 };
  for (const id of ent.emplacements) {
    const e = etat.emplacements[id];
    if (e.mode === 'achat') r.terrains += e.valeurAchat;
  }
  for (const id of ent.sites) {
    const s = etat.sites[id];
    r.batiments += s.valeurConstruction - s.amorti;
    r.brut += s.valeurConstruction;
    r.amortis += s.amorti;
  }
  for (const id of ent.vehicules) {
    const v = etat.vehicules[id];
    if (v.mode !== 'achat') continue;
    r.vehicules += v.valeurAchat - v.amorti;
    r.brut += v.valeurAchat;
    r.amortis += v.amorti;
  }
  // Sites abandonnés (emplacement loué rendu) : totalement amortis, gardés pour la valeur brute.
  r.brut += r.terrains + (ent.sitesFermes || 0);
  r.amortis += ent.sitesFermes || 0;
  r.net = r.terrains + r.batiments + r.vehicules;
  return r;
}

/*
 * Amortissement linéaire : le prix d'un bâtiment ou d'un véhicule acheté est réparti en charges
 * sur sa durée de vie (charge non payée en argent : elle ne touche pas la trésorerie).
 */
function amortir(ctx, ent, bien, objet, dtJ) {
  if (!bien.valeurAmortissable || bien.amorti >= bien.valeurAmortissable) return;
  const parJour = bien.valeurAmortissable / (bien.amortissementAns * 365);
  const d = Math.min(parJour * dtJ, bien.valeurAmortissable - bien.amorti);
  bien.amorti += d;
  compta.ecrire(ent, 'amortissements', -d, [objet]);
}

/** Cessation d'activité, reprise, alerte de trésorerie basse. */
function verifierSante(ctx, ent) {
  const E = ctx.regles.parametres.entreprises;
  if (ent.statut === 'active' && ent.argent < -ent.decouvertMax) {
    ent.statut = 'cessation';
    ent.cessationDepuis = ctx.t;
    ctx.notifier(ent.compteId, { type: 'cessation', entreprise: ent.id, texte: `${ent.nom} est en cessation d'activité : la trésorerie a dépassé le découvert autorisé. Sites à l'arrêt, règles suspendues. Faites un apport pour repartir.`, lien: `#/finances/${ent.id}` });
  } else if (ent.statut === 'cessation' && ent.argent >= 0) {
    ent.statut = 'active';
    ent.cessationDepuis = null;
    ctx.notifier(ent.compteId, { type: 'reprise', entreprise: ent.id, texte: `${ent.nom} reprend son activité : la trésorerie est redevenue positive.`, lien: `#/entreprises/${ent.id}` });
  }
  const dispo = ent.argent - ent.argentEngage;
  if (ent.statut === 'active' && dispo < E.seuilTresorerieBasse && !ent.alertes.tresorerie) {
    ent.alertes.tresorerie = true;
    ctx.notifier(ent.compteId, { type: 'tresorerie', entreprise: ent.id, texte: `Trésorerie basse pour ${ent.nom} : ${(dispo / 100).toFixed(2)} € disponibles.`, lien: `#/finances/${ent.id}` });
  } else if (dispo > 2 * E.seuilTresorerieBasse) {
    ent.alertes.tresorerie = false;
  }
}

/** Charges financières d'un pas : intérêts du découvert. */
function interets(ctx, ent, dtJ) {
  if (ent.argent >= 0) return;
  const taux = ctx.regles.parametres.entreprises.tauxDecouvertAn;
  payerContinu(ctx, ent, ent, 'interets', -ent.argent * taux * dtJ / 365, { puits: 'interets', poste: 'interets' });
}

module.exports = {
  entreprise, entreprisesDe, argentDisponible, majDecouvert, creerEntreprise, apporter, verserDividende,
  payer, encaisser, payerContinu, valeurStocks, immobilisations, amortir, verifierSante, interets,
};
