// Messagerie : canal général (tous les joueurs) et conversations privées.
// Les messages arrivent en temps réel ; les limites (par minute, par jour, longueur) sont affichées.
import { api, surMessage } from '../api.js';
import { h, vider, notifier } from '../dom.js';
import { majBadgeMessages } from './commun.js';

const formatHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export async function vueMessages(conteneur, morceaux) {
  const avec = morceaux[0] || null; // pseudo de la conversation ouverte, sinon le canal général
  let d = await api.get('/api/messages');
  let conv = avec ? await api.get(`/api/messages/${encodeURIComponent(avec)}`) : null;
  const fil = h('div', { class: 'fil-messages' });
  const listeConv = h('div');

  const bulle = (m, pseudo) => h('div', { class: `message ${m.moi ? 'moi' : ''}` },
    h('div', { class: 'petit doux' }, m.moi ? 'Vous' : (pseudo || m.de), ' · ', formatHeure.format(new Date(m.t))),
    h('div', { class: 'message-texte' }, m.texte));

  const dessinerFil = () => {
    const messages = conv ? conv.messages : d.general;
    vider(fil, messages.length ? messages.map((m) => bulle(m, conv ? conv.pseudo : null)) : h('p', { class: 'vide-texte' }, conv ? 'Pas encore de message avec ce joueur.' : 'Le canal général est vide. Dites bonjour !'));
    fil.scrollTop = fil.scrollHeight;
  };

  const dessinerConv = () => {
    vider(listeConv,
      h('ul', { class: 'liste-conv' },
        h('li', { class: !conv ? 'actif' : null }, h('a', { href: '#/messages' }, '💬 Canal général')),
        d.conversations.map((c) => h('li', { class: conv && conv.pseudo === c.pseudo ? 'actif' : null },
          h('a', { href: `#/messages/${encodeURIComponent(c.pseudo)}` }, c.pseudo, c.nonLus ? h('span', { class: 'badge' }, String(c.nonLus)) : null)))),
      h('form', { class: 'formulaire en-ligne', onsubmit: (e) => {
        e.preventDefault();
        const p = e.target.elements.pseudo.value.trim();
        if (p) location.hash = `#/messages/${encodeURIComponent(p)}`;
      } }, h('input', { name: 'pseudo', placeholder: 'Pseudo d\'un joueur', maxlength: '40', 'aria-label': 'Écrire à un joueur' }), h('button', { class: 'bouton secondaire mini' }, 'Écrire')));
  };

  const L = d.limites;
  const zoneTexte = h('textarea', { rows: '2', maxlength: String(L.longueurMax), placeholder: conv ? `Message privé à ${conv.pseudo}` : 'Message à tous les joueurs', 'aria-label': 'Votre message' });
  const compteur = h('span', { class: 'petit doux' }, `0 / ${L.longueurMax}`);
  zoneTexte.addEventListener('input', () => { compteur.textContent = `${zoneTexte.value.length} / ${L.longueurMax}`; });
  const envoyer = async (e) => {
    e.preventDefault();
    const texte = zoneTexte.value.trim();
    if (!texte) return;
    try {
      await api.post('/api/messages', { vers: conv ? conv.pseudo : null, texte });
      zoneTexte.value = '';
      compteur.textContent = `0 / ${L.longueurMax}`;
    } catch (err) {
      notifier(err.message, true);
    }
  };
  zoneTexte.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) envoyer(e); });

  dessinerFil();
  dessinerConv();
  majBadgeMessages(d.nonLus - (conv ? (d.conversations.find((c) => c.pseudo === conv.pseudo) || {}).nonLus || 0 : 0));
  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, conv ? `Messages avec ${conv.pseudo}` : 'Messages')),
    h('div', { class: 'grille' },
      h('section', { class: 'bloc s4' }, h('h2', {}, 'Conversations'), listeConv),
      h('section', { class: 'bloc s8' },
        fil,
        h('form', { class: 'composer', onsubmit: envoyer }, zoneTexte, h('div', { class: 'ligne-titre' }, compteur, h('button', { class: 'bouton' }, 'Envoyer'))),
        h('p', { class: 'petit doux' }, `Limites : ${L.parMinute} messages par minute, ${L.parJour} par jour, ${L.longueurMax} caractères. Soyez courtois : l'administrateur peut suspendre un compte.`))));
  fil.scrollTop = fil.scrollHeight;

  return surMessage(async (m) => {
    if (m.type !== 'message') return;
    const moi = d.moi;
    if (!conv && m.vers === null) {
      d.general.push({ id: m.id, t: m.t, de: m.de, moi: m.de === moi, texte: m.texte });
      dessinerFil();
    } else if (conv && m.vers !== null && (m.de === conv.pseudo || m.vers === conv.pseudo)) {
      conv = await api.get(`/api/messages/${encodeURIComponent(conv.pseudo)}`);
      dessinerFil();
    } else if (m.vers !== null) {
      d = await api.get('/api/messages');
      dessinerConv();
    }
  });
}
