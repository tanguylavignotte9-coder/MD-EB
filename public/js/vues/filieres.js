// Filières (P4) : écran généré depuis regles/filieres.json. Pour chaque filière, ses produits de
// l'amont vers l'aval (recette, où on les produit, prix moyen du moment) et ses sites débutants.
import { api } from '../api.js';
import { h, vider, formater } from '../dom.js';
import { val } from '../infobulle.js';

const CATEGORIES = { brute: 'matière première', intermediaire: 'intermédiaire', finale: 'produit fini' };

export async function vueFilieres(conteneur, params) {
  const d = await api.get('/api/filieres');
  const choisie = d.filieres.find((f) => f.id === params[0]) || null;

  const carteProduit = (p) => h('div', { class: 'etape-filiere' },
    h('div', {}, h('a', { href: `#/wiki/ressources/${p.id}` }, h('strong', {}, p.nom)), h('span', { class: 'badge' }, CATEGORIES[p.categorie] || p.categorie)),
    h('div', { class: 'petit' }, 'Prix moyen : ', val(p.prixMoyen)),
    p.recette ? h('div', { class: 'petit doux' },
      `${p.recette.agent || p.recette.nom} : `,
      p.recette.entrees.length ? p.recette.entrees.map((e, i) => [i ? ' + ' : '', `${formater(e.q)} ${e.symbole} de `, h('a', { href: `#/wiki/ressources/${e.produit}` }, e.nom.toLowerCase())]) : 'sans intrant',
      p.recette.electriciteKWh ? ` + ${formater(p.recette.electriciteKWh)} kWh` : '',
      ` → 1 ${p.symbole}`,
      p.recette.sites.length ? [' · site : ', p.recette.sites.map((s, i) => [i ? ', ' : '', h('a', { href: `#/wiki/sites/${s.id}` }, s.nom.toLowerCase())])] : null)
      : h('div', { class: 'petit doux' }, p.importe ? "Importé de l'étranger par les ports et les frontières." : 'Matière première.'),
    p.villes.length ? h('div', { class: 'petit doux' }, 'Produit à : ', p.villes.map((v, i) => [i ? ', ' : '', h('a', { href: `#/marches/${v.id}/${p.id}` }, v.nom)])) : null);

  const blocFiliere = (f) => h('section', { class: 'bloc' },
    h('h2', {}, h('a', { href: `#/filieres/${f.id}` }, f.nom), h('small', {}, h('a', { href: `#/wiki/filieres/${f.id}` }, 'fiche du wiki'))),
    h('p', {}, f.description),
    h('div', { class: 'chaine-filiere' }, f.produits.map((p, i) => [i ? h('span', { class: 'fleche', 'aria-hidden': 'true' }, '↓') : null, carteProduit(p)])),
    h('h3', {}, 'Pour débuter'),
    f.debutant.map((s) => h('p', {}, h('a', { href: `#/wiki/sites/${s.id}` }, h('strong', {}, s.nom)), ` (${s.emplacement.toLowerCase()} loué) — coût d'entrée : `, val(s.cout),
      h('br'), h('span', { class: 'petit doux' }, s.villes.length >= 15 ? 'Possible dans presque toutes les villes.' : `Possible à : ${s.villes.map((v) => v.nom).join(', ')}.`))));

  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, choisie ? `Filière : ${choisie.nom}` : 'Les filières'),
      h('span', { class: 'doux' }, 'Des matières premières aux produits finis. Les produits se croisent : électricité, carburant, emballages et acier servent partout. '),
      h('a', { href: '#/wiki/les-filieres' }, 'Les filières (wiki) →')),
    choisie ? [blocFiliere(choisie), h('p', {}, h('a', { href: '#/filieres' }, '← Toutes les filières'))]
      : h('div', { class: 'grille' }, d.filieres.map((f) => h('div', { class: 's6' }, blocFiliere(f)))));
}
