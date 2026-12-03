// Composant d'infobulle générique : il sait afficher N'IMPORTE QUELLE valeur expliquée envoyée
// par le serveur ({ v, u, l: [lignes], w: page du wiki, d: titre }).
//
//  - Sur PC : la bulle apparaît au survol, et reste ouverte si on clique.
//  - Sur mobile : un appui ouvre la bulle (en bas de l'écran), un appui ailleurs la ferme.
//  - Au clavier : Tab pour atteindre la valeur, Entrée pour ouvrir, Échap pour fermer.
import { h, vider, formater } from './dom.js';

const bulle = () => document.getElementById('infobulle');
let cible = null; // élément dont la bulle est affichée
let epinglee = false; // ouverte par un clic/appui (ne se ferme pas en quittant la souris)
const survolPossible = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

function contenu(expl) {
  const lignes = (expl.l || []).map((l) => {
    const total = l.o === '=';
    return h('tr', { class: total ? 'total' : null },
      h('td', { class: 'op' }, l.o && l.o !== '=' ? l.o : ''),
      // Une ligne peut avoir sa propre page du wiki (ex. l'événement qui fait monter un prix).
      h('td', { colspan: l.v === undefined ? 2 : null }, l.w ? h('a', { href: `#/wiki/${l.w}`, onclick: () => fermer() }, l.t) : l.t),
      l.v === undefined ? null : h('td', { class: 'n' }, formater(l.v, l.u || '')));
  });
  return [
    expl.d ? h('div', { class: 'ib-titre' }, expl.d) : null,
    h('div', { class: 'ib-valeur' }, formater(expl.v, expl.u)),
    lignes.length ? h('table', {}, h('tbody', {}, lignes)) : null,
    h('div', { class: 'ib-pied' },
      expl.w ? h('a', { href: `#/wiki/${expl.w}`, onclick: () => fermer() }, '📖 Comprendre cette valeur (wiki)') : h('span'),
      h('button', { class: 'ib-fermer', type: 'button', onclick: () => fermer() }, 'Fermer')),
  ];
}

function placer(el) {
  const b = bulle();
  if (window.matchMedia('(hover: none), (max-width: 720px)').matches) return; // en bas d'écran (CSS)
  const r = el.getBoundingClientRect();
  const largeur = b.offsetWidth;
  const hauteur = b.offsetHeight;
  let x = Math.min(window.innerWidth - largeur - 8, Math.max(8, r.left));
  let y = r.bottom + 6;
  if (y + hauteur > window.innerHeight - 8) y = Math.max(8, r.top - hauteur - 6);
  b.style.left = `${x}px`;
  b.style.top = `${y}px`;
}

function ouvrir(el, epingler) {
  if (!el.expl) return;
  cible = el;
  epinglee = epingler;
  const b = bulle();
  vider(b, contenu(el.expl));
  b.hidden = false;
  b.style.left = '0px';
  b.style.top = '0px';
  placer(el);
}

export function fermer() {
  bulle().hidden = true;
  cible = null;
  epinglee = false;
}

/**
 * Crée l'élément qui affiche une valeur expliquée.
 * options.texte : texte à afficher à la place de la valeur formatée
 * options.classe : classe CSS en plus (ex. 'hausse')
 */
export function val(expl, options = {}) {
  if (!expl || typeof expl !== 'object') return h('span', { class: 'val vide' }, '—');
  let classe = 'val';
  if (expl.v === null || expl.v === undefined) classe += ' vide';
  if (options.classe) classe += ` ${options.classe}`;
  if (options.signe && typeof expl.v === 'number') classe += expl.v > 0 ? ' hausse' : expl.v < 0 ? ' baisse' : '';
  // options.signe : variation, on affiche « + » devant les hausses.
  const texte = options.texte ?? `${options.signe && typeof expl.v === 'number' && expl.v > 0 ? '+' : ''}${formater(expl.v, expl.u)}`;
  const el = h('span', { class: classe, tabindex: '0', role: 'button', 'aria-label': `${expl.d || 'Valeur'} : ${texte}. Détails` }, texte);
  el.expl = expl;
  return el;
}

// Un seul jeu d'écouteurs pour toute la page (fonctionne aussi pour les éléments ajoutés plus tard).
export function installer() {
  document.addEventListener('mouseover', (e) => {
    if (!survolPossible || epinglee) return;
    const el = e.target.closest('.val');
    if (el && el !== cible) ouvrir(el, false);
  });
  document.addEventListener('mouseout', (e) => {
    if (!survolPossible || epinglee || !cible) return;
    const vers = e.relatedTarget;
    if (vers && (cible.contains(vers) || bulle().contains(vers))) return;
    if (cible.contains(e.target) || bulle().contains(e.target)) fermer();
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('.val');
    if (el) {
      e.preventDefault();
      e.stopPropagation();
      if (cible === el && epinglee) fermer();
      else ouvrir(el, true);
      return;
    }
    if (!bulle().contains(e.target)) fermer();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') fermer();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('val')) {
      e.preventDefault();
      ouvrir(e.target, true);
    }
  });
  window.addEventListener('scroll', () => { if (cible && !epinglee) fermer(); }, { passive: true });
  window.addEventListener('hashchange', fermer);
}
