// Tableau de bord : horloge, patrimoine, joueurs connectés, mouvements de prix, économie.
import { api, surMessage } from '../api.js';
import { h, vider, formater } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, tableauOrdres, limiter } from './commun.js';

export async function vueTableau(conteneur) {
  const dessiner = async () => {
    const d = await api.get('/api/tableau');
    const j = d.joueur;
    vider(conteneur,
      h('div', { class: 'titre-page' },
        h('h1', {}, `Bonjour ${j.pseudo}`),
        h('span', { class: 'doux' }, 'Heure de Paris : ', val(d.horloge.texte))),
      h('div', { class: 'grille' },
        h('section', { class: 'bloc s8' },
          h('h2', {}, 'Mon compte', h('small', {}, `compte ouvert à ${j.nomVilleDepart}`)),
          h('div', { class: 'chiffres' },
            h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Patrimoine'), h('span', { class: 'grand' }, val(j.patrimoine))),
            h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Argent disponible'), h('span', { class: 'grand' }, val(j.argent))),
            h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Ordres ouverts'), h('span', { class: 'grand' }, String(j.ordres.length)))),
          h('h3', {}, 'Mes stocks'),
          tableau(['Ville', 'Produit', { texte: 'Disponible', classe: 'n' }, { texte: 'Dernier prix', classe: 'n' }, ''],
            j.stocks.map((s) => h('tr', {},
              td(s.nomVille), td(s.nomProduit), td(val(s.stock), 'n'), td(val(s.prix), 'n'),
              td(h('a', { href: `#/marches/${s.ville}/${s.produit}` }, 'Marché →')))),
            'Aucun stock. Achetez sur un marché pour commencer.'),
          h('h3', {}, 'Mes ordres ouverts'),
          tableauOrdres(j.ordres, dessiner),
          h('h3', {}, 'Mes dernières transactions'),
          tableau(['Quand', 'Marché', 'Sens', { texte: 'Quantité', classe: 'n' }, { texte: 'Prix', classe: 'n' }, { texte: 'Taxe', classe: 'n' }, 'Avec'],
            j.historique.map((e) => h('tr', {},
              td(e.heure, 'doux petit'), td(`${e.produit} · ${e.ville}`), td(e.sens === 'achat' ? 'Achat' : 'Vente', e.sens),
              td(`${formater(e.quantite)} ${e.symbole}`, 'n'), td(formater(e.prix, '€'), 'n'), td(formater(e.taxe, '€'), 'n'), td(e.contrepartie))),
            'Aucune transaction pour le moment.')),
        h('section', { class: 'bloc s4' },
          h('h2', {}, 'Joueurs connectés'),
          h('p', { class: 'grand' }, val(d.connectes)),
          h('h2', {}, 'Économie', h('small', {}, h('a', { href: '#/wiki/argent-sources-puits' }, 'comprendre'))),
          h('div', { class: 'chiffres' },
            h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Masse monétaire'), h('span', {}, val(d.economie.masse))),
            h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Qui la détient'), h('span', {}, val(d.economie.repartition)))),
          h('h3', {}, "Aujourd'hui"),
          tableau(['', { texte: 'Montant', classe: 'n' }],
            d.economie.aujourdhui.map((c) => h('tr', {}, td(`${c.type === 'source' ? '＋' : '－'} ${c.nom}`), td(val(c.montant), 'n')))),
          h('h3', {}, 'Cours mondiaux'),
          tableau(['', { texte: 'Indice', classe: 'n' }], d.economie.cours.map((c) => h('tr', {}, td(c.nom), td(val(c.valeur), 'n'))))),
        h('section', { class: 'bloc' },
          h('h2', {}, 'Mouvements de prix notables', h('small', {}, 'sur 24 h')),
          tableau(['Marché', { texte: 'Prix', classe: 'n' }, { texte: 'Variation', classe: 'n' }],
            d.mouvements.map((m) => h('tr', { class: 'cliquable', onclick: () => { location.hash = `#/marches/${m.ville}/${m.produit}`; } },
              td(h('a', { href: `#/marches/${m.ville}/${m.produit}` }, `${m.nomProduit} · ${m.nomVille}`)),
              td(val(m.prix), 'n'), td(val(m.variation, { signe: true }), 'n'))),
            "Pas encore assez d'historique : les variations apparaîtront après 24 h de jeu."))));
  };
  await dessiner();
  const recharger = limiter(() => dessiner().catch(() => {}), 2000);
  return surMessage((m) => {
    if (m.type === 'pas' || m.type === 'marche' || m.type === 'connectes') recharger();
  });
}
