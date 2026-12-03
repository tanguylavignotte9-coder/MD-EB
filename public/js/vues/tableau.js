// Tableau de bord : horloge, patrimoine, joueurs connectés, mouvements de prix, économie.
import { api, surMessage } from '../api.js';
import { h, vider, formater } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, tableauOrdres, limiter, majCloche } from './commun.js';

export async function vueTableau(conteneur) {
  const dessiner = async () => {
    const [d, n] = await Promise.all([api.get('/api/tableau'), api.get('/api/notifications')]);
    const j = d.joueur;
    vider(conteneur,
      h('div', { class: 'titre-page' },
        h('h1', {}, `Bonjour ${j.pseudo}`),
        h('span', { class: 'doux' }, 'Heure de Paris : ', val(d.horloge.texte))),
      parcoursGuide(d.parcours, dessiner),
      h('div', { class: 'grille' },
        h('section', { class: 'bloc s8' },
          h('h2', {}, 'Mon compte', h('small', {}, `inscrit à ${j.nomVilleDepart}`)),
          h('div', { class: 'chiffres' },
            h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Patrimoine'), h('span', { class: 'grand' }, val(j.patrimoine))),
            h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Fortune personnelle'), h('span', { class: 'grand' }, val(j.argent))),
            h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Ordres ouverts'), h('span', { class: 'grand' }, String(j.ordres.length)))),
          h('h3', {}, 'Mes entreprises'),
          j.entreprises.length ? tableau(['Entreprise', 'État', { texte: 'Trésorerie', classe: 'n' }, { texte: "Résultat aujourd'hui", classe: 'n' }, 'Sites'],
            j.entreprises.map((e) => h('tr', { class: 'cliquable', onclick: () => { location.hash = `#/entreprises/${e.id}`; } },
              td(h('a', { href: `#/entreprises/${e.id}` }, e.nom)),
              td(e.statut === 'active' ? 'Active' : '⚠ Cessation', e.statut === 'active' ? null : 'erreur'),
              td(val(e.tresorerie), 'n'), td(val(e.resultatJour, { signe: true }), 'n'),
              td(e.sites.length ? e.sites.map((x) => h('span', { class: `pastille ${x.etatProd.startsWith('arret') || x.etatProd === 'cessation' ? 'ko' : x.etatProd.startsWith('ralenti') ? 'moyen' : 'ok'}`, title: `${x.nom} : ${x.texte}` }, x.nom)) : h('span', { class: 'doux' }, 'aucun')))))
            : h('p', {}, "Vous n'avez pas encore d'entreprise. ", h('a', { class: 'bouton mini', href: '#/entreprises' }, 'Fonder une entreprise'), ' ', h('a', { href: '#/wiki/ma-premiere-semaine' }, 'Guide : ma première semaine')),
          h('h3', {}, 'Notifications', n.nonLues ? h('small', {}, ` ${n.nonLues} non lue(s) · `, h('button', { class: 'bouton-discret', onclick: async () => { await api.post('/api/notifications/lues'); majCloche(0); dessiner(); } }, 'tout marquer comme lu')) : null),
          n.notifications.length ? h('ul', { class: 'notifs' }, n.notifications.slice(0, 12).map((x) => h('li', { class: x.lue ? 'lue' : null },
            h('span', { class: 'doux petit' }, x.heure), ' ', x.lien ? h('a', { href: x.lien }, x.texte) : x.texte)))
            : h('p', { class: 'vide-texte' }, 'Aucune notification.'),
          h('h3', {}, 'Mes ordres ouverts'),
          tableauOrdres(j.ordres, dessiner),
          h('h3', {}, 'Mes dernières transactions'),
          tableau(['Quand', 'Entreprise', 'Marché', 'Sens', { texte: 'Quantité', classe: 'n' }, { texte: 'Prix', classe: 'n' }, { texte: 'Taxe', classe: 'n' }, 'Avec'],
            j.historique.map((e) => h('tr', {},
              td(e.heure, 'doux petit'), td(e.entreprise || '—'), td(`${e.produit} · ${e.ville}`), td(e.sens === 'achat' ? 'Achat' : 'Vente', e.sens),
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
    if (m.type === 'pas' || m.type === 'marche' || m.type === 'connectes' || m.type === 'notification') recharger();
  });
}

// ---------------------------------------------------------------- Parcours guidé (P3)
// Trois étapes, cochées d'après ce que le joueur a vraiment fait (calculé par le serveur).
// « Passer » le masque sur cet appareil ; il disparaît de lui-même une fois tout fait.
const CLE_MASQUE = 'mdeb-parcours-masque';
const ETAPES = [
  { id: 'entreprise', titre: 'Fonder votre entreprise', texte: 'Choisissez un nom, une ville et le capital que vous y apportez.', lien: '#/entreprises', bouton: 'Fonder' },
  { id: 'achat', titre: 'Faire un premier achat', texte: 'Louez un local, aménagez une réserve ou un site, puis achetez une marchandise sur le marché de la ville.', lien: '#/marches', bouton: 'Aller aux marchés' },
  { id: 'trajet', titre: 'Faire un premier trajet', texte: 'Louez un véhicule et acceptez une mission de la bourse de fret (ou transportez votre propre marchandise).', lien: '#/logistique', bouton: 'Logistique' },
];

function parcoursGuide(p, redessiner) {
  if (!p || (p.entreprise && p.achat && p.trajet)) return null;
  try { if (localStorage.getItem(CLE_MASQUE)) return null; } catch { /* navigation privée */ }
  const prochaine = ETAPES.find((e) => !p[e.id]);
  return h('section', { class: 'bloc parcours' },
    h('h2', {}, 'Premiers pas', h('small', {}, h('button', { class: 'bouton-discret sombre', onclick: () => {
      try { localStorage.setItem(CLE_MASQUE, '1'); } catch { /* rien */ }
      redessiner();
    } }, 'Passer'))),
    h('ol', { class: 'etapes' }, ETAPES.map((e) => h('li', { class: p[e.id] ? 'faite' : e === prochaine ? 'en-cours' : null },
      h('strong', {}, `${p[e.id] ? '✔ ' : ''}${e.titre}`),
      e === prochaine ? h('div', {}, h('span', { class: 'petit' }, e.texte), ' ', h('a', { class: 'bouton mini', href: e.lien }, e.bouton)) : null))),
    h('p', { class: 'petit doux' }, 'Besoin d\'aide ? ', h('a', { href: '#/wiki/ma-premiere-semaine' }, 'Guide : ma première semaine')));
}
