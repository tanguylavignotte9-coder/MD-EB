// Réseau électrique à haute tension : carte des lignes (couleur = charge, rouge = saturée, pointillé = panne),
// prix de gros par ville, et explication de la congestion. Lisible sur smartphone (carte + liste).
import { api, surMessage } from '../api.js';
import { h, s, vider, formater } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, limiter } from './commun.js';
import { CONTOUR, CORSE, projeter } from '../carte-france.js';

const chemin = (points) => points.map(([lat, lon], i) => { const [x, y] = projeter(lat, lon); return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`; }).join(' ') + 'Z';
const LIBELLE = { ok: 'normale', saturee: 'saturée', panne: 'en panne', travaux: 'en travaux' };

export async function vueReseau(conteneur) {
  const monde = await api.get('/api/monde');
  const pos = Object.fromEntries(monde.villes.map((v) => [v.id, projeter(v.lat, v.lon)]));
  const zone = h('div');
  const dessiner = async () => {
    const d = await api.get('/api/reseau-electrique');
    const prixMax = Math.max(...d.prix.map((x) => x.gros));
    const prixMin = Math.min(...d.prix.map((x) => x.gros));
    const svg = s('svg', { class: 'carte-france', viewBox: '0 0 600 540', role: 'img', 'aria-label': 'Carte du réseau électrique à haute tension' },
      s('path', { class: 'terre', d: chemin(CONTOUR) }), s('path', { class: 'terre', d: chemin(CORSE) }));
    for (const l of d.lignes) {
      const [x1, y1] = pos[l.de]; const [x2, y2] = pos[l.vers];
      svg.append(s('line', { class: `ligne-ht ${l.etat}`, x1, y1, x2, y2, 'stroke-width': 1 + Math.min(4, l.capaciteMW / 600) }, s('title', {}, `${l.nom} : ${LIBELLE[l.etat]}, ${l.capaciteMW} MW`)));
    }
    for (const v of d.prix) {
      const [x, y] = pos[v.ville];
      const chaud = prixMax > prixMin ? (v.gros - prixMin) / (prixMax - prixMin) : 0;
      svg.append(s('circle', { class: 'noeud-elec', cx: x, cy: y, r: 6, fill: `hsl(${Math.round(120 - 120 * chaud)} 65% 45%)` }, s('title', {}, `${v.nom} : ${formater(v.gros)} €/MWh (gros)`)));
    }
    vider(zone,
      h('div', { class: 'grille' },
        h('section', { class: 'bloc s7' },
          h('h2', {}, 'Lignes à haute tension', h('small', {}, 'vert = bon marché, rouge = cher ; ligne rouge = saturée ; pointillé = panne')),
          svg,
          h('p', { class: 'petit' }, val(d.resume), ' · ', h('a', { href: '#/wiki/le-reseau-electrique-et-la-congestion' }, 'Le réseau et la congestion (wiki)'))),
        h('section', { class: 'bloc s5' },
          h('h2', {}, 'Prix de gros par ville'),
          tableau(['Ville', { texte: 'Gros €/MWh', classe: 'n' }, { texte: 'Rendu €/MWh', classe: 'n' }],
            [...d.prix].sort((a, b) => b.gros - a.gros).map((v) => h('tr', {}, td(v.nom), td(formater(v.gros), 'n'), td(formater(v.rendu), 'n'))), '—'),
          h('p', { class: 'petit doux' }, `Hier : ${formater(d.hier.produit)} MWh produits, ${formater(d.hier.livre)} livrés, ${formater(d.hier.pertes)} perdus en ligne, ${formater(d.hier.delestage)} délestés.`),
          d.gestionnaire ? h('p', { class: 'petit doux' }, `Gestionnaire : ${d.gestionnaire.nom} (péage d'acheminement, entretien et renforcement des lignes).`) : null)),
      h('section', { class: 'bloc' },
        h('h2', {}, 'Les lignes'),
        tableau(['Ligne', { texte: 'km', classe: 'n' }, { texte: 'Capacité', classe: 'n' }, { texte: 'Charge', classe: 'n' }, { texte: 'Usure', classe: 'n' }, 'État'],
          [...d.lignes].sort((a, b) => b.saturation - a.saturation).map((l) => h('tr', {},
            td(val(l.explication, { texte: l.nom })), td(String(l.km), 'n'), td(`${formater(l.capaciteMW)} MW`, 'n'), td(formater(l.chargePct, '%'), 'n'), td(formater(l.usure, '%'), 'n'),
            td(h('span', { class: `pastille ${l.etat === 'ok' ? 'ok' : l.etat === 'saturee' ? 'moyen' : 'ko'}` }, LIBELLE[l.etat])))), '—'),
        h('p', { class: 'petit doux' }, "Idée pour plus tard : financer soi-même le renforcement d'une ligne saturée contre une part du péage (aujourd'hui, seul le gestionnaire du réseau renforce).")));
  };
  vider(conteneur, h('div', { class: 'titre-page' }, h('h1', {}, 'Réseau électrique'), h('a', { href: '#/wiki/le-reseau-electrique-et-la-congestion' }, 'Comment ça marche ?')), zone);
  await dessiner();
  const recharger = limiter(() => dessiner().catch(() => {}), 20000);
  return surMessage((m) => { if (m.type === 'pas' || m.type === 'horloge') recharger(); });
}
