// Écrans prévus pour les prochaines étapes du jeu.
import { h, vider } from '../dom.js';

const TEXTES = {
  entreprises: ['Entreprises', 'Créer et gérer vos propres entreprises : fermes, moulins, scieries, ateliers…'],
  logistique: ['Logistique', 'Transporter vos marchandises d\'une ville à l\'autre, louer des camions et des entrepôts.'],
  finances: ['Finances', 'Comptes de résultat, emprunts, trésorerie et historique détaillé de vos opérations.'],
  messages: ['Messages', 'Discuter avec les autres joueurs et négocier des contrats.'],
};

export async function vueBientot(conteneur, _params, { ecran }) {
  const [titre, texte] = TEXTES[ecran] || ['Bientôt', ''];
  vider(conteneur, h('div', { class: 'bloc bientot-page' },
    h('div', { class: 'badge' }, 'Bientôt'),
    h('h1', {}, titre),
    h('p', { class: 'doux' }, texte),
    h('p', {}, 'Cet écran arrivera dans une prochaine version de MD$EB.'),
    h('p', {}, h('a', { href: '#/marches' }, 'En attendant, allez faire un tour sur les marchés →'))));
}
