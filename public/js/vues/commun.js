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
export function tableauOrdres(ordres, apresAnnulation, avecMarche = true, avecEntreprise = true) {
  return tableau(
    [...(avecMarche ? ['Marché'] : []), ...(avecEntreprise ? ['Entreprise'] : []), 'Sens', { texte: 'Prix', classe: 'n' }, { texte: 'Reste', classe: 'n' }, 'Passé le', ''],
    ordres.map((o) => h('tr', {},
      avecMarche ? td(h('a', { href: `#/marches/${o.ville}/${o.produit}` }, `${o.nomProduit} · ${o.nomVille}`)) : null,
      avecEntreprise ? td(`${o.entreprise || ''}${o.regle ? ' ⚙' : ''}`, o.regle ? 'doux' : null) : null,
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

// ---------------------------------------------------------------- P2 : actions et petits formulaires

/** Envoie une action au serveur (POST /api/action). Affiche le message d'erreur s'il y en a un. */
export async function agir(action, params = {}, messageOk = null) {
  try {
    const r = await api.post('/api/action', { action, ...params });
    if (r.avertissement) notifier(r.avertissement, true);
    else if (messageOk) notifier(typeof messageOk === 'function' ? messageOk(r) : messageOk);
    return r;
  } catch (e) {
    notifier(e.message, true);
    return null;
  }
}

/** Bouton qui se désactive pendant l'action et appelle ensuite `apres`. */
export function boutonAction(texte, fn, classe = 'bouton secondaire mini') {
  const b = h('button', { type: 'button', class: classe, onclick: async () => {
    b.disabled = true;
    try { await fn(); } finally { b.disabled = false; }
  } }, texte);
  return b;
}

export function champ(libelle, el) {
  return h('label', {}, libelle, el);
}

export function select(options, valeur = null, attrs = {}) {
  return h('select', attrs, options.map((o) => h('option', { value: o.id, selected: o.id === valeur }, o.nom)));
}

export function nombreInput(valeur = '', attrs = {}) {
  return h('input', { type: 'number', inputmode: 'decimal', value: String(valeur), ...attrs });
}

/** Petit panneau repliable (pour les formulaires rares, gardés hors de vue sur téléphone). */
export function replie(titre, ...contenu) {
  return h('details', { class: 'replie' }, h('summary', {}, titre), h('div', { class: 'replie-corps' }, contenu));
}

// La cloche des notifications dans l'en-tête.
export function majCloche(n) {
  const el = document.getElementById('cloche');
  if (!el) return;
  el.hidden = false;
  el.dataset.n = n > 0 ? String(n > 99 ? '99+' : n) : '';
  el.classList.toggle('active', n > 0);
}

export const ETATS_SITE = (etat) => (etat.startsWith('arret') || etat === 'cessation' ? 'ko' : etat.startsWith('ralenti') || etat === 'construction' ? 'moyen' : 'ok');

// Pastille du nombre de messages privés non lus sur l'onglet « Messages ».
// majBadgeMessages(n) fixe le nombre ; majBadgeMessages(null, 1) en ajoute un.
export function majBadgeMessages(n, ajout = 0) {
  const el = document.querySelector('#nav a[data-route="messages"]');
  if (!el) return;
  const valeur = n === null ? (Number(el.dataset.n) || 0) + ajout : n;
  el.dataset.n = valeur > 0 ? String(valeur) : '';
  el.classList.toggle('a-lire', valeur > 0);
}
