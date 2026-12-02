// Carte de France : villes cliquables, prix d'un produit au choix, fiche détaillée de la ville.
import { api, surMessage } from '../api.js';
import { h, s, vider } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, limiter } from './commun.js';
import { CONTOUR, CORSE, projeter } from '../carte-france.js';

const NOMS_TAGS = { cereales: 'Terres à blé', bois: 'Forêts', port: 'Port pétrolier', raffinerie: 'Raffinerie' };

function chemin(points) {
  return points.map(([lat, lon], i) => {
    const [x, y] = projeter(lat, lon);
    return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ') + 'Z';
}

export async function vueCarte(conteneur, params) {
  let villeChoisie = params[0] || null;
  let produit = sessionStorage.getItem('mdeb-carte-produit') || 'pain';
  let monde = await api.get('/api/monde');
  if (!monde.ressources.some((p) => p.id === produit)) produit = monde.ressources[0].id;

  const zoneCarte = h('div', { class: 'bloc s7' });
  const zoneVille = h('div', { class: 'bloc s5' });

  const dessinerCarte = () => {
    const svg = s('svg', { class: 'carte-france', viewBox: '0 0 600 540', role: 'img', 'aria-label': 'Carte de France des villes du jeu' },
      s('path', { class: 'terre', d: chemin(CONTOUR) }),
      s('path', { class: 'terre', d: chemin(CORSE) }));
    // Les villes les plus peuplées sont dessinées en dernier (au-dessus).
    const positions = Object.fromEntries(monde.villes.map((v) => [v.id, projeter(v.lat, v.lon)]));
    for (const v of [...monde.villes].sort((a, b) => a.habitants.v - b.habitants.v)) {
      const [x, y] = positions[v.id];
      // Étiquette à gauche si une autre ville est juste à droite (ex. Clermont-Ferrand / Lyon).
      const gauche = monde.villes.some((o) => o.id !== v.id && positions[o.id][0] > x && positions[o.id][0] - x < 130 && Math.abs(positions[o.id][1] - y) < 28);
      const r = 4 + Math.sqrt(v.habitants.v / 1e6) * 6;
      const prix = v.prix[produit];
      const groupe = s('g', {
        class: `ville${v.id === villeChoisie ? ' choisie' : ''}`, tabindex: '0', role: 'button', 'aria-label': v.nom,
        onclick: () => { location.hash = `#/carte/${v.id}`; },
        onkeydown: (e) => { if (e.key === 'Enter') location.hash = `#/carte/${v.id}`; },
      },
      s('circle', { cx: x, cy: y, r }),
      s('text', { x: gauche ? x - r - 3 : x + r + 3, y: y - 1, 'text-anchor': gauche ? 'end' : 'start' }, v.nom),
      s('text', { class: 'prix', x: gauche ? x - r - 3 : x + r + 3, y: y + 12, 'text-anchor': gauche ? 'end' : 'start' }, prix && prix.v !== null ? `${prix.v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${prix.u}` : ''));
      svg.append(groupe);
    }
    const choix = h('select', { 'aria-label': 'Produit affiché', onchange: (e) => { produit = e.target.value; sessionStorage.setItem('mdeb-carte-produit', produit); dessinerCarte(); } },
      monde.ressources.map((p) => h('option', { value: p.id, selected: p.id === produit }, p.nom)));
    vider(zoneCarte,
      h('h2', {}, 'La France', h('small', {}, 'touchez une ville')),
      h('div', { class: 'selecteurs' }, h('label', { class: 'doux petit' }, 'Prix affichés : ', choix)),
      svg);
  };

  const dessinerVille = async () => {
    if (!villeChoisie) {
      vider(zoneVille, h('h2', {}, 'Villes'),
        tableau(['Ville', { texte: 'Habitants', classe: 'n' }, { texte: "Pouvoir d'achat", classe: 'n' }],
          monde.villes.map((v) => h('tr', { class: 'cliquable', onclick: () => { location.hash = `#/carte/${v.id}`; } },
            td(h('a', { href: `#/carte/${v.id}` }, v.nom)), td(val(v.habitants), 'n'), td(val(v.pouvoirAchat), 'n')))));
      return;
    }
    const v = await api.get(`/api/ville/${encodeURIComponent(villeChoisie)}`);
    const p = v.population;
    vider(zoneVille,
      h('h2', {}, v.nom, h('small', {}, h('a', { href: `#/wiki/villes/${v.id}` }, 'fiche wiki'))),
      h('p', { class: 'doux' }, v.description),
      h('div', { class: 'etiquettes' }, v.tags.map((t) => h('span', { class: 'etiquette' }, NOMS_TAGS[t] || t))),
      h('div', { class: 'chiffres' },
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Habitants'), val(p.habitants)),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, "Pouvoir d'achat"), val(p.pouvoirAchat)),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Épargne des habitants'), val(p.epargne))),
      h('h3', {}, 'Marchés'),
      tableau(['Produit', { texte: 'Prix', classe: 'n' }, { texte: '24 h', classe: 'n' }],
        v.marches.map((m) => h('tr', { class: 'cliquable', onclick: () => { location.hash = `#/marches/${v.id}/${m.produit}`; } },
          td(h('a', { href: `#/marches/${v.id}/${m.produit}` }, m.nom)), td(val(m.prix), 'n'), td(val(m.variation, { signe: true }), 'n')))),
      h('h3', {}, 'Besoins des habitants'),
      tableau(['Produit', { texte: 'Par jour', classe: 'n' }, { texte: 'En ce moment', classe: 'n' }, { texte: 'Satisfaction', classe: 'n' }],
        Object.entries(p.besoins).map(([id, b]) => h('tr', {},
          td(monde.ressources.find((r) => r.id === id).nom), td(val(b.besoinJour), 'n'), td(val(b.besoinMaintenant), 'n'), td(val(b.satisfaction), 'n')))),
      h('h3', {}, 'Producteurs (PNJ)'),
      tableau(['Producteur', { texte: 'Coût', classe: 'n' }, { texte: 'Prix demandé', classe: 'n' }, { texte: 'Stock', classe: 'n' }, { texte: 'Activité', classe: 'n' }],
        v.producteurs.map((x) => h('tr', {}, td(x.nom), td(val(x.cout), 'n'), td(val(x.prixVente), 'n'), td(val(x.stock), 'n'), td(val(x.utilisation), 'n')))),
      h('h3', {}, 'Distances routières'),
      h('p', { class: 'petit' }, v.distances.map((d, i) => [i ? ' · ' : '', h('a', { href: `#/carte/${d.ville}` }, d.nom), ` ${d.km} km`])));
  };

  vider(conteneur, h('div', { class: 'grille' }, zoneCarte, zoneVille));
  dessinerCarte();
  await dessinerVille();

  const recharger = limiter(async () => {
    try {
      monde = await api.get('/api/monde');
      dessinerCarte();
      await dessinerVille();
    } catch { /* on réessaiera au prochain pas */ }
  }, 2000);
  return surMessage((m) => { if (m.type === 'pas') recharger(); });
}
