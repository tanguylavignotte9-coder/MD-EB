// Point d'entrée de l'application web : session, navigation, horloge.
import { api, connecterTempsReel, deconnecterTempsReel, surMessage } from './api.js';
import { h, vider } from './dom.js';
import { installer as installerInfobulles, fermer as fermerInfobulle } from './infobulle.js';
import { vueConnexion } from './vues/connexion.js';
import { vueTableau } from './vues/tableau.js';
import { vueCarte } from './vues/carte.js';
import { vueMarches } from './vues/marches.js';
import { vueFilieres } from './vues/filieres.js';
import { vueWiki } from './vues/wiki.js';
import { vueClassement } from './vues/classement.js';
import { vueJournal } from './vues/journal.js';
import { vueMessages } from './vues/messages.js';
import { vueOccasion } from './vues/occasion.js';
import { vuePnj } from './vues/pnj.js';
import { vueReseau } from './vues/reseau.js';
import { vueAdmin } from './vues/admin.js';
import { vueEntreprises } from './vues/entreprises.js';
import { vueLogistique } from './vues/logistique.js';
import { vueFinances } from './vues/finances.js';
import { majCloche, majBadgeMessages } from './vues/commun.js';
import { notifier } from './dom.js';

const contenu = document.getElementById('contenu');
const nav = document.getElementById('nav');
const boutonDeconnexion = document.getElementById('deconnexion');
const horlogeEl = document.getElementById('horloge');

// État partagé entre les écrans.
export const contexte = {
  etat: null, // réponse de /api/etat
  decalage: 0, // heure du serveur − heure de cet appareil (ms)
  monde: null, // cache de /api/monde
};

let nettoyer = null; // fonction de nettoyage de l'écran courant

// ---------------------------------------------------------------- Horloge
// Le serveur donne l'heure une fois ; ensuite on la fait avancer localement chaque seconde.
const formatHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const maintenant = () => Date.now() + contexte.decalage;

function majHorloge() {
  horlogeEl.firstChild ? (horlogeEl.firstChild.nodeValue = formatHeure.format(new Date(maintenant()))) : horlogeEl.append(formatHeure.format(new Date(maintenant())));
}

async function chargerEtat() {
  const avant = Date.now();
  contexte.etat = await api.get('/api/etat');
  const latence = (Date.now() - avant) / 2;
  contexte.decalage = contexte.etat.horloge.t + latence - Date.now();
  horlogeEl.classList.add('val');
  horlogeEl.tabIndex = 0;
  horlogeEl.expl = contexte.etat.horloge.texte;
  majHorloge();
  return contexte.etat;
}

// ---------------------------------------------------------------- Navigation
const ECRANS = {
  tableau: vueTableau,
  carte: vueCarte,
  marches: vueMarches,
  filieres: vueFilieres,
  wiki: vueWiki,
  entreprises: vueEntreprises,
  logistique: vueLogistique,
  finances: vueFinances,
  occasion: vueOccasion,
  journal: vueJournal,
  classement: vueClassement,
  annuaire: vuePnj,
  pnj: vuePnj, // ancienne adresse de l'annuaire (liens gardés)
  reseau: vueReseau,
  messages: vueMessages,
  admin: vueAdmin,
};

async function router() {
  fermerInfobulle();
  if (nettoyer) { try { nettoyer(); } catch { /* rien */ } nettoyer = null; }
  const morceaux = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  let ecran = morceaux[0] || 'tableau';
  const connecte = Boolean(contexte.etat && contexte.etat.compte);
  if (!connecte && ecran !== 'wiki') ecran = 'connexion';
  if (connecte && !ECRANS[ecran]) ecran = 'tableau';
  for (const a of nav.querySelectorAll('a')) a.classList.toggle('actif', a.dataset.route === ecran);
  nav.hidden = !connecte;
  document.getElementById('nav-admin').hidden = !(connecte && contexte.etat.compte.admin);
  boutonDeconnexion.hidden = !connecte;
  const vue = ecran === 'connexion' ? vueConnexion : ECRANS[ecran];
  vider(contenu, h('p', { class: 'chargement' }, 'Chargement…'));
  try {
    nettoyer = (await vue(contenu, morceaux.slice(1), { ecran, contexte, recharger: demarrerSession })) || null;
  } catch (e) {
    vider(contenu, h('div', { class: 'bloc' }, h('h2', {}, 'Oups'), h('p', { class: 'erreur' }, e.message)));
  }
}

async function demarrerSession() {
  await chargerEtat();
  if (contexte.etat.compte) {
    connecterTempsReel();
    api.get('/api/notifications').then((n) => majCloche(n.nonLues)).catch(() => {});
    api.get('/api/messages').then((m) => majBadgeMessages(m.nonLus)).catch(() => {});
  } else {
    deconnecterTempsReel();
    document.getElementById('cloche').hidden = true;
  }
  contexte.monde = null;
  await router();
}

boutonDeconnexion.addEventListener('click', async () => {
  try { await api.post('/api/deconnexion'); } catch { /* rien */ }
  location.hash = '#/';
  await demarrerSession();
});

window.addEventListener('mdeb:deconnecte', () => {
  if (contexte.etat && contexte.etat.compte) demarrerSession();
});

// À chaque pas de simulation, on remet l'horloge à l'heure (et son infobulle à jour).
surMessage((m) => {
  if (m.type === 'pas') chargerEtat().catch(() => {});
  // Notification personnelle (camion arrivé, site arrêté, ordre exécuté...) : bandeau + cloche.
  if (m.type === 'notification') {
    notifier(m.texte);
    const el = document.getElementById('cloche');
    majCloche((Number(el.dataset.n) || 0) + 1);
  }
  // Message privé reçu ailleurs que dans sa conversation : pastille sur « Messages ».
  if (m.type === 'message' && m.vers !== null && contexte.etat && contexte.etat.compte && m.de !== contexte.etat.compte.pseudo && !location.hash.startsWith(`#/messages/${encodeURIComponent(m.de)}`)) {
    majBadgeMessages(null, 1);
    notifier(`Message de ${m.de} : ${m.texte.slice(0, 80)}`);
  }
  // Annonce de l'administrateur : bandeau pour tout le monde.
  if (m.type === 'actu' && m.actu && m.actu.type === 'annonce') notifier(`📣 ${m.actu.titre}`);
  // Monde restauré ou remis à zéro : on recharge tout.
  if (m.type === 'recharger') { notifier('Le monde a été rechargé par l\'administrateur.'); demarrerSession().catch(() => {}); }
});

window.addEventListener('hashchange', router);
installerInfobulles();
setInterval(majHorloge, 1000);
demarrerSession().catch((e) => vider(contenu, h('div', { class: 'bloc' }, h('h2', {}, 'Serveur injoignable'), h('p', {}, e.message))));
