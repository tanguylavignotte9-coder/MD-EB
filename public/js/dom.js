// Petits outils pour fabriquer l'interface sans framework.
// h('div', { class: 'bloc' }, 'texte', autreElement) crée un élément.
// Le texte est toujours inséré comme TEXTE (jamais interprété comme du HTML) : pas d'injection possible.

export function h(tag, attrs = {}, ...enfants) {
  const el = document.createElement(tag);
  for (const [cle, valeur] of Object.entries(attrs || {})) {
    if (valeur === null || valeur === undefined || valeur === false) continue;
    if (cle.startsWith('on') && typeof valeur === 'function') el.addEventListener(cle.slice(2), valeur);
    else if (cle === 'class') el.className = valeur;
    else if (cle === 'dataset') Object.assign(el.dataset, valeur);
    else el.setAttribute(cle, valeur === true ? '' : valeur);
  }
  ajouter(el, enfants);
  return el;
}

function ajouter(el, enfants) {
  for (const e of enfants.flat(Infinity)) {
    if (e === null || e === undefined || e === false) continue;
    el.append(e instanceof Node ? e : document.createTextNode(String(e)));
  }
}

export function vider(el, ...enfants) {
  el.replaceChildren();
  ajouter(el, enfants);
  return el;
}

// Éléments SVG (carte, graphiques).
export function s(tag, attrs = {}, ...enfants) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [cle, valeur] of Object.entries(attrs || {})) {
    if (valeur === null || valeur === undefined) continue;
    if (cle.startsWith('on') && typeof valeur === 'function') el.addEventListener(cle.slice(2), valeur);
    else el.setAttribute(cle, valeur);
  }
  ajouter(el, enfants);
  return el;
}

// ---------------------------------------------------------------- Nombres « à la française »
const formats = {};
function fmt(min, max) {
  const cle = `${min}-${max}`;
  if (!formats[cle]) formats[cle] = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: min, maximumFractionDigits: max });
  return formats[cle];
}

/** Met en forme un nombre selon son unité. */
export function formater(v, u = '') {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'string') return u ? `${v} ${u}` : v;
  if (u === '€' || u.startsWith('€/')) return `${fmt(2, 2).format(v)} ${u}`;
  if (u === '%') return `${fmt(0, 1).format(v)} %`;
  const absolu = Math.abs(v);
  const decimales = absolu >= 100 ? 0 : absolu >= 1 ? 2 : 3;
  return `${fmt(0, decimales).format(v)}${u ? ` ${u}` : ''}`;
}

export function euros(v) {
  return formater(v, '€');
}

export function nombre(v, decimales = 0) {
  return fmt(0, decimales).format(v);
}

export function notifier(message, erreur = false) {
  const el = document.getElementById('notification');
  el.textContent = message;
  el.classList.toggle('erreur-notif', erreur);
  el.hidden = false;
  clearTimeout(notifier.minuterie);
  notifier.minuterie = setTimeout(() => { el.hidden = true; }, erreur ? 6000 : 3500);
}
