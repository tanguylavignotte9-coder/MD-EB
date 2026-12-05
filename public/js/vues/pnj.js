// Entreprises PNJ : liste filtrable (par tempérament, métier, statut) et profil public d'une société
// (histoire, tempérament, sites avec usure, flotte, décisions marquantes). Chaque prix s'explique au survol.
import { api } from '../api.js';
import { h, vider, formater } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td } from './commun.js';

export async function vuePnj(conteneur, morceaux) {
  if (morceaux[0]) return vueProfilPnj(conteneur, morceaux[0]);
  const liste = await api.get('/api/pnj');
  const temperaments = [...new Map(liste.map((s) => [s.temperament, s.nomTemperament])).entries()];
  let filtreTemp = '';
  let filtreStatut = 'active';
  let texte = '';
  const zone = h('div');
  const dessiner = () => {
    const vus = liste.filter((s) => (!filtreTemp || s.temperament === filtreTemp) && (!filtreStatut || s.statut === filtreStatut)
      && (!texte || `${s.nom} ${s.nomVille} ${s.dirigeant}`.toLowerCase().includes(texte.toLowerCase())));
    vider(zone,
      tableau(['Société', 'Ville', 'Tempérament', { texte: 'Sites', classe: 'n' }, { texte: 'Âge (jours)', classe: 'n' }, 'Statut'],
        vus.map((s) => h('tr', {},
          td(h('a', { href: `#/pnj/${s.id}` }, s.nom)), td(s.nomVille), td(s.nomTemperament),
          td(String(s.sites), 'n'), td(formater(s.anciennete), 'n'),
          td(h('span', { class: `pastille ${s.statut === 'active' ? 'ok' : 'ko'}` }, s.statut === 'active' ? 'en activité' : 'en faillite')))),
        'Aucune société ne correspond.'),
      h('p', { class: 'petit doux' }, `${vus.length} société(s) sur ${liste.length}.`));
  };
  const selTemp = h('select', { 'aria-label': 'Tempérament', onchange: (e) => { filtreTemp = e.target.value; dessiner(); } },
    h('option', { value: '' }, 'Tous les tempéraments'), temperaments.map(([id, nom]) => h('option', { value: id }, nom)));
  const selStatut = h('select', { 'aria-label': 'Statut', onchange: (e) => { filtreStatut = e.target.value; dessiner(); } },
    h('option', { value: 'active', selected: true }, 'En activité'), h('option', { value: 'faillite' }, 'En faillite'), h('option', { value: '' }, 'Toutes'));
  const champ = h('input', { type: 'search', placeholder: 'Rechercher', 'aria-label': 'Rechercher une société', oninput: (e) => { texte = e.target.value; dessiner(); } });
  dessiner();
  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, 'Entreprises PNJ'), h('a', { href: '#/wiki/les-entreprises-pnj-et-leurs-temperaments' }, 'Comment elles décident ?')),
    h('section', { class: 'bloc' },
      h('p', { class: 'doux' }, "Ce sont les vraies entreprises qui font tourner le monde : elles s'usent, s'entretiennent, investissent, ferment, se font racheter. Chacune a son tempérament."),
      h('div', { class: 'selecteurs' }, selTemp, selStatut, champ), zone));
}

async function vueProfilPnj(conteneur, id) {
  const p = await api.get(`/api/pnj/${id}`);
  const statutSite = { actif: 'en activité', chantier: 'en chantier', liquidation: 'en liquidation', abandonne: 'fermé, à vendre' };
  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, p.nom), h('span', { class: `pastille ${p.statut === 'active' ? 'ok' : 'ko'}` }, p.statut === 'active' ? 'en activité' : 'en faillite'), h('a', { href: '#/pnj' }, '← entreprises PNJ')),
    h('div', { class: 'grille' },
      h('section', { class: 'bloc s5' },
        h('h2', {}, 'Identité'),
        h('div', { class: 'chiffres' },
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Dirigeant·e'), h('span', {}, p.dirigeant)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Siège'), h('span', {}, p.nomVille)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Créée en'), h('span', {}, String(p.annee))),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Tempérament'), h('span', {}, p.temperament ? val(p.temperament.explication, { texte: p.temperament.nom }) : '—')),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Trésorerie'), h('span', {}, val(p.tresorerie)))),
        h('p', {}, p.histoire),
        p.temperament ? h('p', { class: 'doux' }, p.temperament.description) : null,
        h('p', { class: 'petit' }, `Sites ouverts : ${p.stats.sitesOuverts} · agrandissements : ${p.stats.extensions} · fermetures : ${p.stats.fermetures} · reprises : ${p.stats.reprises}`),
        p.allies.length ? h('p', { class: 'petit' }, 'Partenaires d\'achats : ', p.allies.map((a, i) => [i ? ', ' : '', h('a', { href: `#/pnj/${a.id}` }, a.nom)])) : null),
      h('section', { class: 'bloc s7' },
        h('h2', {}, p.transport ? 'Flotte' : 'Sites'),
        p.transport ? [
          h('p', {}, `${p.transport.vehicules} véhicules · ${p.transport.achetes} achetés · ${p.transport.renouveles} renouvelés · ${p.transport.revisions} révisions.`),
          tableau(['Type', { texte: 'Nombre', classe: 'n' }, { texte: 'Usure moyenne', classe: 'n' }, { texte: 'Km moyens', classe: 'n' }],
            p.transport.groupes.map((g) => h('tr', {}, td(g.nom), td(String(g.n), 'n'), td(formater(g.usure, '%'), 'n'), td(formater(g.age), 'n'))), 'Aucun véhicule.'),
        ] : tableau(['Site', 'Ville', 'Produit', 'Statut', { texte: 'Usure', classe: 'n' }, { texte: 'Prix', classe: 'n' }],
          p.sites.map((s) => h('tr', {},
            td(s.nom), td(s.nomVille), td(s.nomProduit || '—'), td(statutSite[s.statut] || s.statut),
            td(s.usure ? val(s.usure.explication, { texte: `${formater(s.usure.pct, '%')}${s.usure.attente ? ' ⚠' : ''}` }) : '—', 'n'),
            td(s.prix ? val(s.prix) : '—', 'n'))), 'Aucun site.'))),
    h('section', { class: 'bloc' },
      h('h2', {}, 'Décisions marquantes'),
      p.journal.length ? h('ul', { class: 'liste-simple' }, p.journal.map((e) => h('li', {}, h('span', { class: 'doux petit' }, `${e.jour} — `), e.texte))) : h('p', { class: 'vide-texte' }, 'Rien à signaler pour le moment.')));
}
