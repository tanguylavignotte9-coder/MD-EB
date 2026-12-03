// Écran « Finances » : trésorerie, compte de résultat (jour / semaine / mois), bilan simplifié,
// marges par site, par véhicule et par produit, journal des écritures. Chaque nombre a son infobulle.
//
// Adresses : #/finances (première entreprise) · #/finances/e:1 · #/finances/e:1/semaine
import { api, surMessage } from '../api.js';
import { h, vider, formater } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, limiter, select } from './commun.js';

const PERIODES = [{ id: 'jour', nom: "Aujourd'hui" }, { id: 'semaine', nom: '7 jours' }, { id: 'mois', nom: '30 jours' }];

export async function vueFinances(conteneur, params) {
  const liste = await api.get('/api/entreprises');
  if (!liste.entreprises.length) {
    vider(conteneur, h('div', { class: 'titre-page' }, h('h1', {}, 'Finances')),
      h('section', { class: 'bloc' }, h('p', { class: 'vide-texte' }, "Vous n'avez pas encore d'entreprise. ", h('a', { href: '#/entreprises' }, 'Fonder une entreprise →'))));
    return null;
  }
  const id = liste.entreprises.some((e) => e.id === params[0]) ? params[0] : liste.entreprises[0].id;
  const periode = PERIODES.some((p) => p.id === params[1]) ? params[1] : 'jour';
  const selEnt = select(liste.entreprises.map((e) => ({ id: e.id, nom: e.nom })), id, { 'aria-label': 'Entreprise', onchange: (e) => { location.hash = `#/finances/${e.target.value}/${periode}`; } });

  const dessiner = async () => {
    const d = await api.get(`/api/finances/${id}?periode=${periode}`);
    const cr = d.compteDeResultat;
    const b = d.bilan;
    const ligneBilan = (nom, v, classe = null) => h('tr', { class: classe }, td(nom), td(val(v), 'n'));
    const marges = (titre, liste2, vide) => h('div', {}, h('h3', {}, titre),
      tableau(['', { texte: 'Marge', classe: 'n' }], liste2.map((m) => h('tr', {}, td(m.nom), td(val(m.marge, { signe: true }), 'n'))), vide));
    vider(conteneur,
      h('div', { class: 'titre-page' }, h('h1', {}, 'Finances'), selEnt,
        h('div', { class: 'onglets-page' }, PERIODES.map((p) => h('a', { href: `#/finances/${id}/${p.id}`, class: p.id === periode ? 'actif' : null }, p.nom))),
        h('span', {}, 'Trésorerie : ', val(d.tresorerie))),
      h('div', { class: 'grille' },
        h('section', { class: 'bloc s6' },
          h('h2', {}, 'Compte de résultat', h('small', {}, h('a', { href: '#/wiki/la-comptabilite' }, 'comprendre'))),
          tableau(['Poste', { texte: 'Montant', classe: 'n' }],
            [...cr.lignes.map((l) => h('tr', {}, td(l.nom), td(val(l.montant, { signe: true }), `n ${l.montant.v >= 0 ? 'achat' : 'vente'}`))),
              h('tr', { class: 'total' }, td('Total des produits'), td(val(cr.produits), 'n')),
              h('tr', { class: 'total' }, td('Total des charges'), td(val(cr.charges), 'n')),
              h('tr', { class: 'total grand' }, td('Résultat'), td(val(cr.resultat, { signe: true }), 'n'))],
            'Aucune opération sur la période.')),
        h('section', { class: 'bloc s6' },
          h('h2', {}, 'Bilan simplifié', h('small', {}, b.equilibre ? '✓ équilibré' : '⚠ déséquilibré')),
          h('div', { class: 'bilan' },
            h('div', {}, h('h3', {}, 'Actif'), h('table', {}, h('tbody', {},
              ligneBilan('Immobilisations', b.immobilisations), ligneBilan('Stocks', b.stocks), ligneBilan('Trésorerie', b.tresorerieActif), ligneBilan('Total', b.totalActif, 'total')))),
            h('div', {}, h('h3', {}, 'Passif'), h('table', {}, h('tbody', {},
              ligneBilan('Capital (net des dividendes)', b.capital), ligneBilan('Résultats cumulés', b.resultats), ligneBilan('Découvert', b.decouvert), ligneBilan('Total', b.totalPassif, 'total'))))),
          h('p', { class: 'petit' }, 'Contrôle : ', val(d.controle))),
        h('section', { class: 'bloc' },
          h('h2', {}, 'Marges', h('small', {}, PERIODES.find((p) => p.id === periode).nom)),
          h('div', { class: 'grille-marges' },
            marges('Par site', d.marges.sites, 'Aucun site.'),
            marges('Par véhicule', d.marges.vehicules, 'Aucun véhicule.'),
            marges('Par produit (ventes − coût des marchandises vendues)', d.marges.produits, 'Aucune vente.'))),
        h('section', { class: 'bloc' },
          h('h2', {}, 'Journal', h('small', {}, 'derniers mouvements importants')),
          tableau(['Quand', 'Opération', { texte: 'Montant', classe: 'n' }],
            d.journal.map((j) => h('tr', {}, td(j.heure, 'doux petit'), td(j.libelle), td(formater(j.montant, '€'), j.montant >= 0 ? 'n achat' : 'n vente'))),
            'Aucun mouvement.'))));
  };
  await dessiner();
  const recharger = limiter(() => dessiner().catch(() => {}), 3000);
  return surMessage((m) => { if (m.type === 'pas') recharger(); });
}
