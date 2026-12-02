// Écran de connexion / création de compte.
import { api } from '../api.js';
import { h, vider } from '../dom.js';

export async function vueConnexion(conteneur, _params, { contexte, recharger }) {
  const etat = contexte.etat;
  let mode = etat.premierCompte ? 'inscription' : 'connexion';

  const dessiner = () => {
    const erreur = h('p', { class: 'erreur', role: 'alert' });
    const pseudo = h('input', { name: 'pseudo', autocomplete: 'username', required: true, maxlength: '20', autocapitalize: 'off', spellcheck: 'false' });
    const mdp = h('input', { name: 'mdp', type: 'password', autocomplete: mode === 'inscription' ? 'new-password' : 'current-password', required: true, minlength: mode === 'inscription' ? '8' : null, maxlength: '200' });
    const ville = h('select', { name: 'ville' }, etat.villes.map((v) => h('option', { value: v.id, selected: v.id === etat.villeDepartDefaut }, v.nom)));
    const bouton = h('button', { class: 'bouton', type: 'submit' }, mode === 'inscription' ? 'Créer mon compte' : 'Se connecter');

    const formulaire = h('form', { class: 'formulaire', onsubmit: async (e) => {
      e.preventDefault();
      bouton.disabled = true;
      erreur.textContent = '';
      try {
        if (mode === 'inscription') await api.post('/api/inscription', { pseudo: pseudo.value.trim(), motDePasse: mdp.value, ville: ville.value });
        else await api.post('/api/connexion', { pseudo: pseudo.value.trim(), motDePasse: mdp.value });
        if (!location.hash || location.hash === '#/') location.hash = '#/tableau';
        await recharger();
      } catch (err) {
        erreur.textContent = err.message;
        bouton.disabled = false;
      }
    } },
    h('label', {}, 'Pseudo', pseudo),
    h('label', {}, 'Mot de passe', mdp),
    mode === 'inscription' ? h('label', {}, 'Ville où ouvrir votre compte-stock', ville) : null,
    erreur,
    bouton);

    vider(conteneur, h('div', { class: 'connexion' },
      h('div', { class: 'marque-grande' }, 'MD', h('span', {}, '$'), 'EB'),
      h('p', { class: 'doux centre' }, "L'app de l'entrepreneur — l'économie de la France, en temps réel."),
      h('div', { class: 'bloc' },
        h('h2', {}, mode === 'inscription' ? 'Créer un compte' : 'Connexion'),
        etat.premierCompte ? h('p', { class: 'apercu' }, 'Premier compte du serveur : il sera administrateur.') : null,
        formulaire,
        h('p', { class: 'petit' },
          mode === 'inscription' ? 'Déjà un compte ? ' : 'Pas encore de compte ? ',
          h('a', { href: '#', onclick: (e) => { e.preventDefault(); mode = mode === 'inscription' ? 'connexion' : 'inscription'; dessiner(); } },
            mode === 'inscription' ? 'Se connecter' : 'Créer un compte'))),
      h('p', { class: 'petit doux centre' }, 'Curieux ? ', h('a', { href: '#/wiki/bienvenue' }, 'Lire le wiki sans compte'))));
    pseudo.focus();
  };
  dessiner();
}
