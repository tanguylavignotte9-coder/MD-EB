// Communication avec le serveur : requêtes JSON + notifications temps réel (WebSocket).

export class ErreurApi extends Error {
  constructor(message, statut) {
    super(message);
    this.statut = statut;
  }
}

async function appel(methode, chemin, corps) {
  const options = { method: methode, headers: { 'X-MDEB': '1' }, credentials: 'same-origin' };
  if (corps !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(corps);
  }
  let reponse;
  try {
    reponse = await fetch(chemin, options);
  } catch {
    throw new ErreurApi('Serveur injoignable. Vérifiez votre connexion.', 0);
  }
  let donnees = null;
  try { donnees = await reponse.json(); } catch { /* réponse vide */ }
  if (!reponse.ok) {
    if (reponse.status === 401 && chemin !== '/api/connexion') window.dispatchEvent(new CustomEvent('mdeb:deconnecte'));
    throw new ErreurApi((donnees && donnees.erreur) || `Erreur ${reponse.status}`, reponse.status);
  }
  return donnees;
}

export const api = {
  get: (chemin) => appel('GET', chemin),
  post: (chemin, corps = {}) => appel('POST', chemin, corps),
};

// ---------------------------------------------------------------- Temps réel
const abonnes = new Set();
let ws = null;
let delai = 1000;
let actif = false;

export function surMessage(fn) {
  abonnes.add(fn);
  return () => abonnes.delete(fn);
}

function etatLien(ok) {
  const el = document.getElementById('etat-lien');
  el.className = `etat-lien ${ok ? 'ok' : 'ko'}`;
  el.title = ok ? 'Connecté en temps réel' : 'Temps réel interrompu (reconnexion automatique)';
}

export function connecterTempsReel() {
  actif = true;
  if (ws) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.onopen = () => { delai = 1000; etatLien(true); };
  ws.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    for (const fn of abonnes) fn(m);
  };
  ws.onclose = () => {
    ws = null;
    etatLien(false);
    if (actif) setTimeout(connecterTempsReel, delai);
    delai = Math.min(delai * 2, 30000);
  };
}

export function deconnecterTempsReel() {
  actif = false;
  if (ws) ws.close();
}
