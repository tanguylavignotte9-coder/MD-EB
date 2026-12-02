// Graphique de l'historique des prix (cours de clôture de chaque heure + volumes), en SVG.
// Survol (PC) ou glissé du doigt (mobile) : affiche le prix et l'heure du point visé.
import { h, s, formater } from './dom.js';

const H = 220;
const M = { g: 56, d: 10, h: 10, b: 24 };
const formatJour = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: '2-digit' });
const formatHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });

// largeur : largeur réelle en pixels (pour que les textes gardent une taille lisible sur mobile).
export function graphique(bougies, unite, largeur = 800) {
  const L = Math.max(280, Math.round(largeur));
  if (bougies.length < 2) return h('p', { class: 'vide-texte' }, "Pas encore assez d'historique pour tracer un graphique (il faut au moins deux heures d'échanges).");
  const t0 = bougies[0].t;
  const t1 = bougies[bougies.length - 1].t;
  let pmin = Math.min(...bougies.map((b) => b.b));
  let pmax = Math.max(...bougies.map((b) => b.h));
  if (pmax - pmin < pmax * 0.02) { pmin *= 0.99; pmax *= 1.01; }
  const vmax = Math.max(...bougies.map((b) => b.v), 1);
  const x = (t) => M.g + ((t - t0) / Math.max(1, t1 - t0)) * (L - M.g - M.d);
  const y = (p) => M.h + (1 - (p - pmin) / (pmax - pmin)) * (H - M.h - M.b - 30);
  const yVol = (v) => H - M.b - (v / vmax) * 28;

  const svg = s('svg', { class: 'graphique', viewBox: `0 0 ${L} ${H}`, role: 'img', 'aria-label': `Historique des prix en ${unite}` });
  // Graduations de prix.
  for (let i = 0; i <= 4; i++) {
    const p = pmin + ((pmax - pmin) * i) / 4;
    svg.append(s('line', { class: 'axe', x1: M.g, x2: L - M.d, y1: y(p), y2: y(p) }));
    svg.append(s('text', { class: 'axe-texte', x: M.g - 4, y: y(p) + 3, 'text-anchor': 'end' }, formater(p, '')));
  }
  // Repères de jours (minuit à Paris, approximé par les bougies de 0 h).
  const vus = new Set();
  for (const b of bougies) {
    const j = formatJour.format(new Date(b.t));
    if (vus.has(j)) continue;
    vus.add(j);
    svg.append(s('text', { class: 'axe-texte', x: x(b.t), y: H - 6 }, j));
  }
  // Volumes.
  const largeurBarre = Math.max(1, (L - M.g - M.d) / bougies.length - 1);
  for (const b of bougies) svg.append(s('rect', { class: 'volume', x: x(b.t) - largeurBarre / 2, y: yVol(b.v), width: largeurBarre, height: H - M.b - yVol(b.v) }));
  // Courbe des prix.
  const d = bougies.map((b, i) => `${i ? 'L' : 'M'}${x(b.t).toFixed(1)},${y(b.c).toFixed(1)}`).join(' ');
  svg.append(s('path', { class: 'zone-prix', d: `${d} L${x(t1)},${H - M.b - 30} L${x(t0)},${H - M.b - 30} Z` }));
  svg.append(s('path', { class: 'ligne-prix', d }));
  // Curseur.
  const curseur = s('line', { class: 'curseur', y1: M.h, y2: H - M.b, visibility: 'hidden' });
  const fond = s('rect', { class: 'bulle', rx: 4, width: 200, height: 34, visibility: 'hidden' });
  const texte1 = s('text', { class: 'bulle-texte', visibility: 'hidden' });
  const texte2 = s('text', { class: 'bulle-texte', visibility: 'hidden' });
  svg.append(curseur, fond, texte1, texte2);
  const montrer = (evenement) => {
    const r = svg.getBoundingClientRect();
    const px = ((evenement.clientX - r.left) / r.width) * L;
    let meilleur = bougies[0];
    for (const b of bougies) if (Math.abs(x(b.t) - px) < Math.abs(x(meilleur.t) - px)) meilleur = b;
    const cx = x(meilleur.t);
    const bx = Math.min(L - 205, Math.max(M.g, cx + 6));
    for (const el of [curseur, fond, texte1, texte2]) el.setAttribute('visibility', 'visible');
    curseur.setAttribute('x1', cx);
    curseur.setAttribute('x2', cx);
    fond.setAttribute('x', bx);
    fond.setAttribute('y', M.h);
    texte1.setAttribute('x', bx + 6); texte1.setAttribute('y', M.h + 14);
    texte2.setAttribute('x', bx + 6); texte2.setAttribute('y', M.h + 28);
    texte1.textContent = `${formatHeure.format(new Date(meilleur.t))} · ${formater(meilleur.c, unite)}`;
    texte2.textContent = `bas ${formater(meilleur.b, '')} · haut ${formater(meilleur.h, '')} · vol. ${formater(meilleur.v)}`;
  };
  const cacher = () => { for (const el of [curseur, fond, texte1, texte2]) el.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', montrer);
  svg.addEventListener('pointerdown', montrer);
  svg.addEventListener('pointerleave', cacher);
  return svg;
}
