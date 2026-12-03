'use strict';
/*
 * Notifications en temps réel vers les navigateurs (WebSocket, bibliothèque « ws »).
 *
 * Le serveur pousse de petits messages ; le navigateur recharge ce qu'il affiche :
 *   { type: 'pas', ... }       un pas de simulation vient d'être calculé (nouveaux prix)
 *   { type: 'marche', ... }    un joueur vient d'échanger sur un marché
 *   { type: 'connectes', ... } quelqu'un s'est connecté ou déconnecté
 *   { type: 'notification', ... } (à un seul joueur) camion arrivé, site à l'arrêt, ordre exécuté...
 * Le navigateur n'envoie rien d'utile : tout ce qu'il reçoit de lui est ignoré.
 */
const { WebSocketServer } = require('ws');

class TempsReel {
  constructor({ authentifier, limiteur, horloge, journal }) {
    this.authentifier = authentifier; // (req) => compte | null
    this.limiteur = limiteur; // Limiteur : connexions par IP
    this.horloge = horloge;
    this.journal = journal;
    this.clients = new Map(); // ws → { compte, ip }
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
    this.surChangement = null;
    // Battement de cœur : coupe les connexions mortes (toutes les 30 s, très peu coûteux).
    this.minuterie = setInterval(() => {
      for (const ws of this.clients.keys()) {
        if (ws.vivant === false) { ws.terminate(); continue; }
        ws.vivant = false;
        ws.ping();
      }
    }, 30000);
    this.minuterie.unref();
  }

  /** À brancher sur l'évènement 'upgrade' du serveur HTTP. */
  gererUpgrade(req, socket, tete, ip, origineOk) {
    const refuser = (code, texte) => {
      socket.write(`HTTP/1.1 ${code} ${texte}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    const url = new URL(req.url, 'http://local');
    if (url.pathname !== '/ws') return refuser(404, 'Not Found');
    if (!origineOk) return refuser(403, 'Forbidden');
    const compte = this.authentifier(req);
    if (!compte) return refuser(401, 'Unauthorized');
    const ouvertes = [...this.clients.values()].filter((c) => c.ip === ip).length;
    if (ouvertes >= this.limiteur) return refuser(429, 'Too Many Requests');
    this.wss.handleUpgrade(req, socket, tete, (ws) => {
      ws.vivant = true;
      ws.on('pong', () => { ws.vivant = true; });
      ws.on('message', () => {}); // ignoré
      ws.on('error', () => {});
      ws.on('close', () => {
        this.clients.delete(ws);
        if (this.surChangement) this.surChangement();
      });
      this.clients.set(ws, { compte, ip });
      if (this.surChangement) this.surChangement();
    });
  }

  diffuser(message) {
    const texte = JSON.stringify(message);
    for (const ws of this.clients.keys()) {
      if (ws.readyState === 1) ws.send(texte);
    }
  }

  // Message à un seul joueur (sur tous ses appareils connectés).
  envoyerA(compteId, message) {
    const texte = JSON.stringify(message);
    for (const [ws, c] of this.clients) {
      if (c.compte.id === compteId && ws.readyState === 1) ws.send(texte);
    }
  }

  // Ferme les connexions d'un joueur (compte suspendu par l'administrateur).
  deconnecter(compteId) {
    for (const [ws, c] of this.clients) if (c.compte.id === compteId) ws.terminate();
  }

  // Pseudos des joueurs connectés (sans doublon).
  connectes() {
    return [...new Set([...this.clients.values()].map((c) => c.compte.pseudo))].sort((a, b) => a.localeCompare(b, 'fr'));
  }

  fermer() {
    clearInterval(this.minuterie);
    for (const ws of this.clients.keys()) ws.terminate();
    this.clients.clear();
    this.wss.close();
  }
}

module.exports = { TempsReel };
