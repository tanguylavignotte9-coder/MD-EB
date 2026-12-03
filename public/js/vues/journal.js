// Le journal économique : événements en cours ou annoncés, et fil des nouvelles (diégétique).
import { api, surMessage } from '../api.js';
import { h, vider } from '../dom.js';
import { limiter } from './commun.js';

const ICONES = { evenement: '⚡', rumeur: '🗣', fin: '✔', concurrent: '🏭', faillite: '⚠', annonce: '📣', prix: '📈', chronique: '📰', patrimoine: '🏆', fait: '🗞', saison: '🍂' };
const STATUTS = { rumeur: 'Rumeur', programme: 'Annoncé', actif: 'En cours', termine: 'Terminé', dementi: 'Démenti', annule: 'Annulé' };

const formatJour = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export async function vueJournal(conteneur) {
  let actus = [];
  let evenements = [];
  let fin = false;
  const liste = h('div');
  const encours = h('div');

  const dessinerEvenements = () => {
    const vivants = evenements.filter((e) => ['rumeur', 'programme', 'actif'].includes(e.statut));
    vider(encours, vivants.length ? h('div', { class: 'cartes' }, vivants.map((e) => h('div', { class: `carte-site ${e.statut === 'actif' ? 'en-valeur' : ''}` },
      h('div', { class: 'ligne-titre' }, h('strong', {}, e.nom), h('span', { class: `pastille ${e.statut === 'actif' ? 'ko' : 'moyen'}` }, STATUTS[e.statut] || e.statut)),
      h('div', { class: 'petit doux' }, e.villes.length ? e.villes.join(', ') : 'Toute la France', ' · ', e.statut === 'actif' ? `jusqu'au ${e.fin}` : `prévu le ${e.debut}`),
      h('p', {}, e.statut === 'rumeur' ? `${e.rumeur} (une rumeur n'est pas toujours fondée)` : e.cause),
      e.statut !== 'rumeur' ? h('p', { class: 'petit' }, e.effets) : null,
      h('a', { class: 'petit', href: `#/wiki/${e.wiki}` }, 'Fiche de l\'événement →'))))
      : h('p', { class: 'vide-texte' }, 'Rien de particulier en ce moment : le monde suit son cours (et les saisons).'));
  };

  const dessinerActus = () => {
    vider(liste,
      actus.length ? h('ul', { class: 'notifs journal' }, actus.map((a) => h('li', {},
        h('div', { class: 'petit doux' }, `${ICONES[a.type] || '•'} ${formatJour.format(new Date(a.t))}`),
        h('div', {}, h('strong', {}, a.titre)),
        a.texte ? h('div', {}, a.texte) : null,
        a.lien ? h('a', { class: 'petit', href: a.lien }, 'En savoir plus →') : null)))
        : h('p', { class: 'vide-texte' }, 'Pas encore de nouvelles.'),
      !fin && actus.length ? h('button', { class: 'bouton secondaire mini', onclick: async () => {
        const plus = await api.get(`/api/actus?avant=${actus[actus.length - 1].id}`);
        if (!plus.actus.length) fin = true;
        actus = actus.concat(plus.actus);
        dessinerActus();
      } }, 'Plus anciennes…') : null);
  };

  const charger = async () => {
    const d = await api.get('/api/actus');
    actus = d.actus;
    evenements = d.evenements;
    fin = false;
    dessinerEvenements();
    dessinerActus();
  };
  await charger();
  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, 'Le journal'), h('a', { href: '#/wiki/les-evenements' }, 'Les événements (wiki)'), h('a', { href: '#/wiki/les-saisons' }, 'Les saisons')),
    h('div', { class: 'grille' },
      h('section', { class: 'bloc s5' }, h('h2', {}, 'En ce moment'), encours),
      h('section', { class: 'bloc s7' }, h('h2', {}, 'Dernières nouvelles'), liste)));
  const recharger = limiter(() => charger().catch(() => {}), 2000);
  return surMessage((m) => { if (m.type === 'actu') recharger(); });
}
