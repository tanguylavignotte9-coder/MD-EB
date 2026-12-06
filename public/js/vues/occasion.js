// Marché de l'occasion : revendre un bien acheté (à un acheteur PNJ, avec une décote expliquée,
// ou à un autre joueur au prix que l'on fixe), racheter le bien d'un autre joueur, et fermer
// proprement une entreprise.
import { api, surMessage } from '../api.js';
import { h, vider, formater, notifier } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, agir, boutonAction, nombreInput, select, replie, limiter } from './commun.js';

export async function vueOccasion(conteneur) {
  const dessiner = async () => {
    const d = await api.get('/api/occasion');
    const ents = d.entreprises.filter((e) => e.statut === 'active');
    const choixEnt = select(ents.map((e) => ({ id: e.id, nom: e.nom })));

    const ligneBien = (b) => {
      const prix = nombreInput(String(Math.round(b.prixPnj.v)), { min: '1', step: '100', class: 'court', 'aria-label': 'Prix demandé (€)' });
      const cle = b.genre === 'vehicule' ? 'vehicule' : 'emplacement';
      return h('tr', {},
        td(b.nomEntreprise), td(`${b.genre === 'vehicule' ? '🚚' : '🏗'} ${b.nom}`), td(b.ville),
        td(val(b.prixPnj), 'n'),
        td(h('span', { class: 'actions' },
          boutonAction('Vendre à un repreneur', async () => {
            if (!confirm(`Vendre « ${b.nom} » à un repreneur professionnel pour ${formater(b.prixPnj.v, '€')} ? C'est immédiat et définitif.`)) return;
            if (await agir('vendreBienPnj', { entreprise: b.entreprise, [cle]: b.id }, 'Bien vendu.')) await dessiner();
          }),
          prix,
          boutonAction('Proposer aux joueurs', async () => {
            if (await agir('proposerCession', { entreprise: b.entreprise, [cle]: b.id, prix: Number(prix.value) }, `Offre publiée pour ${d.regles.dureeOffreJours} jours.`)) await dessiner();
          }))));
    };

    vider(conteneur,
      h('div', { class: 'titre-page' }, h('h1', {}, "Marché de l'occasion"), h('a', { href: '#/wiki/revendre-ses-biens' }, 'Comment ça marche ?')),
      h('div', { class: 'grille' },
        h('section', { class: 'bloc' },
          h('h2', {}, 'Mes biens revendables', h('small', {}, 'terrains, locaux et véhicules ACHETÉS (une location se rend, elle ne se vend pas)')),
          tableau(['Entreprise', 'Bien', 'Ville', { texte: 'Prix de reprise', classe: 'n' }, ''], d.mesBiens.map(ligneBien), 'Aucun bien acheté.'),
          h('p', { class: 'petit doux' }, `Un repreneur professionnel (garage, agence immobilière) paie tout de suite, avec une décote (survolez le prix pour le détail). Une offre aux joueurs reste ouverte ${d.regles.dureeOffreJours} jours ; au plus ${d.regles.offresMax} offres par entreprise.`)),
        h('section', { class: 'bloc' },
          h('h2', {}, 'Offres en cours', h('small', {}, "des joueurs et des entreprises : véhicules usagés des transporteurs, sites et dépôts fermés")),
          ents.length ? h('p', { class: 'petit' }, 'Acheter avec : ', choixEnt) : h('p', { class: 'petit doux' }, 'Il faut une entreprise active pour acheter.'),
          tableau(['Bien', 'Ville', 'Vendeur', { texte: 'Prix', classe: 'n' }, 'Expire', ''],
            d.offres.map((o) => h('tr', { class: o.mienne ? 'mien' : null },
              td(`${o.genre === 'vehicule' ? '🚚' : '🏗'} ${o.nom}`), td(o.ville), td(o.vendeur), td(formater(o.prix, '€'), 'n'), td(o.expire, 'doux petit'),
              td(o.mienne
                ? boutonAction('Retirer', async () => { if (await agir('annulerCession', { entreprise: o.entrepriseVendeur, offre: o.id }, 'Offre retirée.')) await dessiner(); })
                : ents.length ? boutonAction('Acheter', async () => {
                  if (!confirm(`Acheter « ${o.nom} » pour ${formater(o.prix, '€')} ?`)) return;
                  if (await agir('accepterCession', { entreprise: choixEnt.value, offre: o.id }, 'Achat effectué.')) await dessiner();
                }) : null))),
            'Aucune offre en ce moment.')),
        h('section', { class: 'bloc' },
          h('h2', {}, 'Fermer une entreprise'),
          h('p', {}, "Fermer, c'est tout liquider : ordres et règles annulés, stocks vendus au mieux, véhicules et terrains achetés revendus à un repreneur professionnel, locations rendues, découvert remboursé. Ce qui reste vous revient. ", h('a', { href: '#/wiki/la-faillite' }, 'Liquidation et faillite (wiki)')),
          d.entreprises.length ? d.entreprises.map((e) => replie(`Fermer ${e.nom}`,
            h('p', {}, 'Trésorerie actuelle : ', val(e.tresorerie)),
            (() => {
              const conf = h('input', { placeholder: e.nom, 'aria-label': "Recopiez le nom de l'entreprise" });
              return h('div', { class: 'formulaire en-ligne' }, h('label', {}, "Pour confirmer, recopiez exactement le nom de l'entreprise :", conf),
                boutonAction('Fermer définitivement', async () => {
                  if (conf.value !== e.nom) { notifier("Le nom recopié ne correspond pas.", true); return; }
                  if (await agir('fermerEntreprise', { entreprise: e.id, confirmation: conf.value }, 'Fermeture lancée : la liquidation a lieu au prochain pas.')) await dessiner();
                }, 'bouton vente mini'));
            })()))
            : h('p', { class: 'vide-texte' }, 'Aucune entreprise.'))));
  };
  await dessiner();
  const recharger = limiter(() => dessiner().catch(() => {}), 3000);
  return surMessage((m) => { if (m.type === 'notification') recharger(); });
}
