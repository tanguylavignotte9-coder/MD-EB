// Carte de France : villes cliquables, prix d'un produit au choix, fiche détaillée de la ville.
import { api, surMessage } from '../api.js';
import { h, s, vider } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, limiter, ETATS_SITE } from './commun.js';
import { maintenant } from '../app.js';
import { CONTOUR, CORSE, projeter } from '../carte-france.js';

const NOMS_TAGS = {
  cereales: 'Terres à blé', bois: 'Forêts', port: 'Port', raffinerie: 'Raffinerie', frontiere: 'Poste frontière', lait: 'Pâturages (lait)',
  elevage: 'Élevage', vigne: 'Vignobles', betterave: 'Betteraves', calcaire: 'Carrières de calcaire', sable: 'Sablières', minerai: 'Mines de fer',
  soleil: 'Ensoleillement', hydraulique: 'Barrages',
};

// Place les étiquettes des villes sans qu'elles se chevauchent (20 villes, écran de téléphone) :
// pour chaque ville, de la plus peuplée à la moins peuplée, on essaie à droite, à gauche, dessous,
// dessus ; si aucune place n'est libre, on n'affiche que le point (le nom reste au survol).
function placerEtiquettes(villes, positions) {
  const boites = [];
  const res = {};
  const chevauche = (b) => boites.some((o) => b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1);
  for (const v of [...villes].sort((a, b) => b.habitants.v - a.habitants.v)) {
    const [x, y] = positions[v.id];
    const r = 4 + Math.sqrt(v.habitants.v / 1e6) * 6;
    const largeur = Math.max(v.nom.length, 9) * 6.2;
    const essais = [
      { ancre: 'start', tx: x + r + 3, ty: y - 1, b: { x1: x + r + 2, x2: x + r + 4 + largeur, y1: y - 11, y2: y + 15 } },
      { ancre: 'end', tx: x - r - 3, ty: y - 1, b: { x1: x - r - 4 - largeur, x2: x - r - 2, y1: y - 11, y2: y + 15 } },
      { ancre: 'middle', tx: x, ty: y + r + 11, b: { x1: x - largeur / 2, x2: x + largeur / 2, y1: y + r + 1, y2: y + r + 27 } },
      { ancre: 'middle', tx: x, ty: y - r - 16, b: { x1: x - largeur / 2, x2: x + largeur / 2, y1: y - r - 27, y2: y - r - 1 } },
    ];
    const ok = essais.find((e) => !chevauche(e.b));
    if (ok) boites.push(ok.b);
    boites.push({ x1: x - r, x2: x + r, y1: y - r, y2: y + r });
    res[v.id] = ok || null;
  }
  return res;
}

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
  // Mes sites et mes camions (positions estimées entre deux villes, heure d'arrivée).
  let moi = await api.get('/api/carte-entreprises').catch(() => ({ sites: [], vehicules: [], occupation: {} }));
  let calqueCamions = null;
  // P5 : calque « sièges des entreprises » (nombre d'entreprises en activité dont le siège est dans la ville).
  let montrerPnj = sessionStorage.getItem('mdeb-carte-pnj') === '1';
  const pnj = await api.get('/api/pnj').catch(() => []);
  const pnjParVille = {};
  for (const x of pnj) if (x.statut === 'active') pnjParVille[x.ville] = (pnjParVille[x.ville] || 0) + 1;
  if (!monde.ressources.some((p) => p.id === produit)) produit = monde.ressources[0].id;

  const zoneCarte = h('div', { class: 'bloc s7' });
  const zoneVille = h('div', { class: 'bloc s5' });

  const dessinerCarte = () => {
    const svg = s('svg', { class: 'carte-france', viewBox: '0 0 600 540', role: 'img', 'aria-label': 'Carte de France des villes du jeu' },
      s('path', { class: 'terre', d: chemin(CONTOUR) }),
      s('path', { class: 'terre', d: chemin(CORSE) }));
    // Les villes les plus peuplées sont dessinées en dernier (au-dessus).
    const positions = Object.fromEntries(monde.villes.map((v) => [v.id, projeter(v.lat, v.lon)]));
    const etiquettes = placerEtiquettes(monde.villes, positions);
    for (const v of [...monde.villes].sort((a, b) => a.habitants.v - b.habitants.v)) {
      const [x, y] = positions[v.id];
      const e = etiquettes[v.id];
      const r = 4 + Math.sqrt(v.habitants.v / 1e6) * 6;
      const prix = v.prix[produit];
      const groupe = s('g', {
        class: `ville${v.id === villeChoisie ? ' choisie' : ''}`, tabindex: '0', role: 'button', 'aria-label': v.nom,
        onclick: () => { location.hash = `#/carte/${v.id}`; },
        onkeydown: (e) => { if (e.key === 'Enter') location.hash = `#/carte/${v.id}`; },
      },
      s('circle', { cx: x, cy: y, r }, s('title', {}, v.nom)),
      e ? s('text', { x: e.tx, y: e.ty, 'text-anchor': e.ancre }, v.nom) : null,
      e ? s('text', { class: 'prix', x: e.tx, y: e.ty + 12, 'text-anchor': e.ancre }, prix && prix.v !== null ? `${prix.v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${prix.u}` : '') : null);
      svg.append(groupe);
    }
    // Mes sites : petits carrés autour de la ville (couleur = état).
    const parVille = {};
    for (const site of moi.sites) (parVille[site.ville] = parVille[site.ville] || []).push(site);
    for (const [ville, liste] of Object.entries(parVille)) {
      const [x, y] = positions[ville];
      liste.forEach((site, i) => {
        svg.append(s('rect', { class: `site-carte ${ETATS_SITE(site.etatProd)}`, x: x - 14 + (i % 5) * 7, y: y + 8 + Math.floor(i / 5) * 7, width: 5, height: 5,
          onclick: () => { location.hash = `#/entreprises/${site.entreprise}/site/${site.id}`; } }, s('title', {}, `${site.nom} (${site.type})`)));
      });
    }
    if (montrerPnj) {
      for (const [ville, n] of Object.entries(pnjParVille)) {
        const [x, y] = positions[ville];
        svg.append(s('g', { class: 'pastille-pnj', onclick: () => { location.hash = '#/annuaire'; } },
          s('circle', { cx: x + 14, cy: y - 14, r: 8, fill: '#d9822b' }, s('title', {}, `${n} entreprise(s) dont le siège est ici`)),
          s('text', { x: x + 14, y: y - 11, 'text-anchor': 'middle', fill: '#fff', 'font-size': 9 }, String(n))));
      }
    }
    calqueCamions = s('g', { class: 'camions' });
    svg.append(calqueCamions);
    placerCamions(positions);
    const choix = h('select', { 'aria-label': 'Produit affiché', onchange: (e) => { produit = e.target.value; sessionStorage.setItem('mdeb-carte-produit', produit); dessinerCarte(); } },
      monde.ressources.map((p) => h('option', { value: p.id, selected: p.id === produit }, p.nom)));
    vider(zoneCarte,
      h('h2', {}, 'La France', h('small', {}, 'touchez une ville')),
      h('div', { class: 'selecteurs' }, h('label', { class: 'doux petit' }, 'Prix affichés : ', choix),
        h('label', { class: 'doux petit' }, h('input', { type: 'checkbox', checked: montrerPnj, onchange: (e) => { montrerPnj = e.target.checked; sessionStorage.setItem('mdeb-carte-pnj', montrerPnj ? '1' : '0'); dessinerCarte(); } }), ' Sièges des entreprises')),
      svg);
  };

  // Position estimée d'un camion : interpolation linéaire entre les deux villes selon l'heure.
  function placerCamions(positions) {
    if (!calqueCamions) return;
    const t = maintenant();
    vider(calqueCamions);
    for (const v of moi.vehicules) {
      let x;
      let y;
      let titre;
      if (v.trajet) {
        const a = positions[v.trajet.de];
        const b = positions[v.trajet.vers];
        const f = Math.min(1, Math.max(0, (t - v.trajet.departT) / (v.trajet.arriveeT - v.trajet.departT)));
        x = a[0] + (b[0] - a[0]) * f;
        y = a[1] + (b[1] - a[1]) * f;
        titre = `${v.nom} → ${monde.villes.find((c) => c.id === v.trajet.vers).nom}, arrivée ${v.trajet.arrivee}`;
        calqueCamions.append(s('line', { class: 'route', x1: a[0], y1: a[1], x2: b[0], y2: b[1] }));
      } else {
        if (!v.ville) continue;
        [x, y] = positions[v.ville];
        x += 10;
        y -= 12;
        titre = `${v.nom} (garé)`;
      }
      calqueCamions.append(s('text', { class: `camion${v.trajet ? ' en-route' : ''}`, x, y, 'text-anchor': 'middle',
        onclick: () => { location.hash = `#/logistique/${v.id}`; } }, '🚚', s('title', {}, titre)));
    }
  }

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
      moi.occupation[v.id] ? h('p', {}, `Emplacements libres : ${moi.occupation[v.id].libres} / ${moi.occupation[v.id].total} · `,
        h('a', { href: '#/entreprises' }, 'immobilier →')) : null,
      moi.sites.filter((x) => x.ville === v.id).length ? h('p', {}, 'Mes sites ici : ',
        moi.sites.filter((x) => x.ville === v.id).map((x) => h('a', { class: `pastille ${ETATS_SITE(x.etatProd)}`, href: `#/entreprises/${x.entreprise}/site/${x.id}` }, x.nom))) : null,
      h('h3', {}, 'Marchés'),
      tableau(['Produit', { texte: 'Prix', classe: 'n' }, { texte: '24 h', classe: 'n' }],
        v.marches.map((m) => h('tr', { class: 'cliquable', onclick: () => { location.hash = `#/marches/${v.id}/${m.produit}`; } },
          td(h('a', { href: `#/marches/${v.id}/${m.produit}` }, m.nom)), td(val(m.prix), 'n'), td(val(m.variation, { signe: true }), 'n')))),
      h('h3', {}, 'Besoins des habitants'),
      tableau(['Produit', { texte: 'Par jour', classe: 'n' }, { texte: 'En ce moment', classe: 'n' }, { texte: 'Satisfaction', classe: 'n' }],
        Object.entries(p.besoins).map(([id, b]) => h('tr', {},
          td(monde.ressources.find((r) => r.id === id).nom), td(val(b.besoinJour), 'n'), td(val(b.besoinMaintenant), 'n'), td(val(b.satisfaction), 'n')))),
      h('h3', {}, 'Producteurs et comptoirs de la ville'),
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
      moi = await api.get('/api/carte-entreprises').catch(() => moi);
      dessinerCarte();
      await dessinerVille();
    } catch { /* on réessaiera au prochain pas */ }
  }, 2000);
  // Les camions avancent sur la carte toutes les 20 secondes (calcul local, sans requête).
  const minuterie = setInterval(() => placerCamions(Object.fromEntries(monde.villes.map((v) => [v.id, projeter(v.lat, v.lon)]))), 20000);
  const desabonner = surMessage((m) => { if (m.type === 'pas' || m.type === 'notification') recharger(); });
  return () => { clearInterval(minuterie); desabonner(); };
}
