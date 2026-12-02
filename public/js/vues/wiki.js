// Wiki : index des pages, recherche, lecture d'une page.
// Le HTML des pages est produit par le serveur à partir du Markdown, avec tout le texte échappé :
// c'est le seul endroit où l'on insère du HTML tel quel.
import { api } from '../api.js';
import { h, vider } from '../dom.js';

let indexCache = null;

export async function vueWiki(conteneur, params) {
  const idPage = params.join('/') || 'bienvenue';
  if (!indexCache) indexCache = await api.get('/api/wiki');

  const recherche = h('input', { type: 'search', placeholder: 'Rechercher dans le wiki…', 'aria-label': 'Rechercher dans le wiki' });
  const resultats = h('div', { class: 'resultats' });
  const zonePage = h('article', { class: 'bloc wiki-page' });
  const liste = h('nav', { class: 'wiki-index', 'aria-label': 'Pages du wiki' });

  let categorie = null;
  for (const p of indexCache) {
    if (p.categorie !== categorie) {
      categorie = p.categorie;
      liste.append(h('h3', {}, categorie));
    }
    liste.append(h('a', { href: `#/wiki/${p.id}`, class: p.id === idPage ? 'actif' : null }, p.titre));
  }

  let minuterie = null;
  recherche.addEventListener('input', () => {
    clearTimeout(minuterie);
    minuterie = setTimeout(async () => {
      const q = recherche.value.trim();
      if (q.length < 2) { vider(resultats); return; }
      const res = await api.get(`/api/wiki/recherche?q=${encodeURIComponent(q)}`);
      vider(resultats, res.length ? res.map((r) => h('a', { href: `#/wiki/${r.id}` }, r.titre, h('small', {}, `${r.categorie} — ${r.extrait}`)))
        : h('p', { class: 'vide-texte' }, 'Aucune page ne contient tous ces mots.'));
    }, 250);
  });

  vider(conteneur, h('div', { class: 'wiki' },
    h('aside', { class: 'bloc' }, recherche, resultats, liste),
    zonePage));

  try {
    const page = await api.get(`/api/wiki/page?id=${encodeURIComponent(idPage)}`);
    zonePage.innerHTML = page.html; // HTML sûr, généré et échappé par le serveur
    document.title = `${page.titre} — Wiki MD$EB`;
  } catch (e) {
    vider(zonePage, h('h1', {}, 'Page introuvable'), h('p', {}, e.message), h('p', {}, h('a', { href: '#/wiki/bienvenue' }, 'Retour à l\'accueil du wiki')));
  }
  window.scrollTo(0, 0);
  return () => { document.title = 'MD$EB'; };
}
