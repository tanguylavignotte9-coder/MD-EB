'use strict';
// Vues publiques des entreprises (patch « immersion et négoce ») : annuaire unifié (entreprises du monde
// et des joueurs), profil d'une entreprise de négoce (comptoirs, dépôt, prix expliqué), classement.
const test = require('node:test');
const assert = require('node:assert/strict');
const { demarrerApp, JOUR } = require('./aide');

test('annuaire, profil de négoce et classement : toutes les entreprises, même présentation, prix expliqué', async () => {
  const { app, horloge } = await demarrerApp({ http: false });
  try {
    horloge.avancer(JOUR + 3600000);
    app.simulation.avancerJusqua(horloge.maintenant());
    const t = horloge.maintenant();
    const liste = app.vuesPnj.liste(t);
    const metiers = new Set(liste.map((x) => x.metier));
    for (const m of ['production', 'transport', 'negoce']) assert.ok(metiers.has(m), `métier ${m} dans l'annuaire`);
    assert.ok(liste.every((x) => x.nomReputation && x.lien), 'chaque entreprise a une réputation (ou « — ») et un lien');

    const neg = liste.find((x) => x.metier === 'negoce' && x.sites > 0);
    const p = app.vuesPnj.profil(neg.id, t);
    assert.equal(p.nomMetier, 'Négoce');
    assert.ok(p.reputation && p.reputation.explication, 'réputation expliquée');
    const c = p.sites.find((s) => s.comptoir && s.prix);
    assert.ok(c, 'un comptoir avec un prix');
    assert.ok(c.depot && c.depot.volumeM3 > 0, 'un vrai dépôt');
    const texte = JSON.stringify(c.prix);
    assert.match(texte, /Coût complet/);
    assert.match(texte, /Charges du dépôt/);
    assert.ok(!/PNJ|tempérament/i.test(JSON.stringify(p)), 'aucun mot de jeu vidéo dans le profil');

    // Le classement des entreprises montre les entreprises du monde, avec leur lien d'annuaire.
    const cl = app.social.classement(null);
    assert.ok(cl.entreprises.some((e) => !e.joueur && e.lien.startsWith('#/annuaire/')));
  } finally {
    await app.arreter();
  }
});
