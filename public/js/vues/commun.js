// Morceaux d'interface partagés entre plusieurs écrans.
import { api } from '../api.js';
import { h, formater, notifier } from '../dom.js';
import { val } from '../infobulle.js';

// Recharge un écran au plus une fois toutes les `delai` ms (évite les rafales).
export function limiter(fn, delai = 1500) {
  let minuterie = null;
  return () => {
    if (minuterie) return;
    minuterie = setTimeout(() => { minuterie = null; fn(); }, delai);
  };
}

export function tableau(entetes, lignes, vide = 'Rien pour le moment.') {
  if (!lignes.length) return h('p', { class: 'vide-texte' }, vide);
  return h('div', { class: 'table-defile' }, h('table', {},
    h('thead', {}, h('tr', {}, entetes.map((e) => (typeof e === 'string' ? h('th', {}, e) : h('th', { class: e.classe }, e.texte))))),
    h('tbody', {}, lignes)));
}

export function td(contenu, classe = null) {
  return h('td', { class: classe }, contenu);
}

// Tableau des ordres ouverts d'un joueur, avec bouton d'annulation.
export function tableauOrdres(ordres, apresAnnulation, avecMarche = true) {
  return tableau(
    [...(avecMarche ? ['Marché'] : []), 'Sens', { texte: 'Prix', classe: 'n' }, { texte: 'Reste', classe: 'n' }, 'Passé le', ''],
    ordres.map((o) => h('tr', {},
      avecMarche ? td(h('a', { href: `#/marches/${o.ville}/${o.produit}` }, `${o.nomProduit} · ${o.nomVille}`)) : null,
      td(o.sens === 'achat' ? 'Achat' : 'Vente', o.sens),
      td(formater(o.prix, '€'), 'n'),
      td(`${formater(o.qte)} / ${formater(o.qteInit)} ${o.symbole}`, 'n'),
      td(o.heure, 'doux petit'),
      td(h('button', { class: 'bouton secondaire mini', onclick: async (e) => {
        e.target.disabled = true;
        try {
          await api.post(`/api/ordres/${o.id}/annuler`);
          notifier('Ordre annulé.');
          apresAnnulation();
        } catch (err) {
          notifier(err.message, true);
          e.target.disabled = false;
        }
      } }, 'Annuler')))),
    'Aucun ordre ouvert.');
}

export { val };
