// Classement des joueurs (patrimoine, rendement, CA, résultat, transport), toutes les entreprises par
// chiffre d'affaires (celles des joueurs et les autres) et palmarès des parties précédentes.
// Plus la fiche publique d'une entreprise de joueur ou d'une entreprise concurrente.
import { api } from '../api.js';
import { h, vider, formater } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td } from './commun.js';

export async function vueClassement(conteneur, morceaux) {
  if (morceaux[0] === 'profil' && morceaux[1]) return vueProfil(conteneur, morceaux[1]);
  const d = await api.get('/api/classement');
  let choix = d.categories[0].id;
  const zone = h('div');
  let filtre = ''; // '' = toutes les entreprises, 'joueurs' = entreprises de joueurs
  const zoneEnt = h('div');
  const dessinerEnt = () => vider(zoneEnt,
    tableau(['Entreprise', 'Dirigée par', { texte: 'CA 30 j', classe: 'n' }],
      d.entreprises.filter((e) => !filtre || e.joueur).map((e) => h('tr', {},
        td(h('a', { href: e.lien }, e.nom)),
        td(e.joueur ? e.dirigeant : h('span', { class: 'doux' }, e.dirigeant)),
        td(formater(e.ca, '€'), 'n'))),
      'Aucune entreprise.'));

  const dessiner = () => {
    const cat = d.categories.find((c) => c.id === choix);
    vider(zone,
      h('div', { class: 'onglets-page' }, d.categories.map((c) => h('a', {
        href: '#/classement', class: c.id === choix ? 'actif' : null,
        onclick: (e) => { e.preventDefault(); choix = c.id; dessiner(); },
      }, c.nom))),
      h('p', { class: 'doux petit' }, 'Comment est-ce calculé ? ', val(cat.aide, { texte: 'ⓘ détails' }), ' · ', h('a', { href: '#/wiki/le-classement' }, 'le classement (wiki)')),
      tableau(['Rang', 'Joueur', { texte: cat.nom, classe: 'n' }],
        cat.rangs.map((r) => h('tr', { class: r.moi ? 'mien' : null },
          td(r.rang <= 3 ? ['🥇', '🥈', '🥉'][r.rang - 1] : String(r.rang)),
          td(h('span', {}, r.pseudo, r.moi ? h('span', { class: 'doux' }, ' (vous)') : null,
            r.entreprises.length ? h('span', { class: 'petit' }, ' · ', r.entreprises.map((id, i) => [i ? ', ' : '', h('a', { href: `#/classement/profil/${id}` }, 'fiche')])) : null)),
          td(r.unite === '%' ? `${r.valeur > 0 ? '+' : ''}${formater(r.valeur, '%')}` : formater(r.valeur, r.unite), 'n'))),
        'Aucun joueur pour le moment.'));
  };
  dessiner();
  dessinerEnt();

  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, 'Classement'), h('span', { class: 'doux' }, 'mis à jour à chaque pas')),
    h('div', { class: 'grille' },
      h('section', { class: 'bloc s7' }, h('h2', {}, 'Les joueurs'), zone),
      h('section', { class: 'bloc s5' },
        h('h2', {}, 'Les entreprises', h('small', {}, "chiffre d'affaires des 30 derniers jours")),
        h('div', { class: 'selecteurs' }, h('select', { 'aria-label': 'Entreprises affichées', onchange: (e) => { filtre = e.target.value; dessinerEnt(); } },
          h('option', { value: '' }, 'Toutes les entreprises'), h('option', { value: 'joueurs' }, 'Entreprises de joueurs'))),
        zoneEnt,
        h('p', { class: 'petit doux' }, 'Les autres entreprises (usines, maisons de négoce, transporteurs, concurrents) suivent les mêmes règles que vous. ', h('a', { href: '#/annuaire' }, 'L\'annuaire'), ' · ', h('a', { href: '#/wiki/les-concurrents' }, 'En savoir plus'))),
      h('section', { class: 'bloc' },
        h('h2', {}, 'Palmarès des parties précédentes'),
        d.palmares.length ? d.palmares.map((p) => h('div', {},
          h('h3', {}, `Partie n°${p.partie}`, h('small', { class: 'doux' }, ` · ${new Date(p.debut).toLocaleDateString('fr-FR')} → ${new Date(p.fin).toLocaleDateString('fr-FR')} · ${p.joueurs} joueur(s)`)),
          h('div', { class: 'cartes' }, p.categories.map((c) => h('div', { class: 'carte-site' },
            h('strong', {}, c.nom),
            h('ol', { class: 'petit' }, (p.podiums[c.id] || []).map((x) => h('li', {}, `${x.pseudo} — ${x.unite === '%' ? formater(x.valeur, '%') : formater(x.valeur, x.unite)}`))))))))
          : h('p', { class: 'vide-texte' }, "Pas encore de partie terminée : le palmarès est rempli quand l'administrateur remet le monde à zéro."))));
}

async function vueProfil(conteneur, id) {
  const p = await api.get(`/api/profil/${id}`);
  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, p.nom), h('span', { class: `pastille ${p.joueur ? 'ok' : 'moyen'}` }, p.joueur ? 'Entreprise de joueur' : 'Entreprise concurrente'), h('a', { href: '#/classement' }, '← classement')),
    h('section', { class: 'bloc' },
      h('h2', {}, 'Fiche publique', h('small', {}, 'aucune donnée confidentielle (trésorerie, marges, clients) n\'est montrée')),
      h('div', { class: 'chiffres' },
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Dirigée par'), h('span', {}, p.dirigeant)),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Siège'), h('span', {}, p.siege)),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Ancienneté'), h('span', {}, `${p.anciennete} jour(s)`)),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Taille'), h('span', {}, val(p.taille))),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Statut'), h('span', {}, p.statut))),
      h('h3', {}, 'Activités'),
      p.secteurs.length ? h('p', {}, p.secteurs.join(' · ')) : h('p', { class: 'vide-texte' }, 'Pas encore de site.'),
      h('h3', {}, 'Présente à'),
      p.villes.length ? h('p', {}, p.villes.join(' · ')) : h('p', { class: 'vide-texte' }, '—'),
      !p.joueur ? h('p', { class: 'petit doux' }, 'Ce concurrent suit exactement les mêmes règles que vous. ', h('a', { href: '#/wiki/les-concurrents' }, 'Les concurrents (wiki)')) : null));
}
