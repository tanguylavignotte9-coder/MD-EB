// L'annuaire des entreprises : toutes les entreprises, du monde et des joueurs, filtrables (métier, réputation,
// statut), et le profil public d'une entreprise du monde (histoire, réputation, sites ou comptoirs avec usure,
// flotte, décisions marquantes). Chaque prix s'explique au survol.
// (Le fichier garde son nom de code « pnj » ; à l'écran, ce sont simplement des entreprises.)
import { api } from '../api.js';
import { h, vider, formater } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td } from './commun.js';

export async function vuePnj(conteneur, morceaux) {
  if (morceaux[0]) return vueProfilEntreprise(conteneur, morceaux[0]);
  const liste = await api.get('/api/pnj');
  const reputations = [...new Map(liste.filter((s) => s.reputation).map((s) => [s.reputation, s.nomReputation])).entries()];
  let qui = '';
  let filtreMetier = '';
  let filtreRep = '';
  let filtreStatut = 'active';
  let texte = '';
  const zone = h('div');
  const dessiner = () => {
    const vus = liste.filter((s) => (!qui || (qui === 'joueurs') === s.joueur) && (!filtreMetier || s.metier === filtreMetier)
      && (!filtreRep || s.reputation === filtreRep) && (!filtreStatut || s.statut === filtreStatut)
      && (!texte || `${s.nom} ${s.nomVille} ${s.dirigeant}`.toLowerCase().includes(texte.toLowerCase())));
    vider(zone,
      tableau(['Entreprise', 'Siège', 'Métier', 'Réputation', { texte: 'Sites', classe: 'n' }, { texte: 'CA 30 j', classe: 'n' }, { texte: 'Âge (jours)', classe: 'n' }, 'Statut'],
        vus.map((s) => h('tr', {},
          td([h('a', { href: s.lien }, s.nom), h('div', { class: 'petit doux' }, s.joueur ? `dirigée par ${s.dirigeant}` : s.dirigeant)]),
          td(s.nomVille), td(s.nomMetier), td(s.nomReputation),
          td(String(s.sites), 'n'), td(formater(Math.round(s.ca30), '€'), 'n'), td(formater(s.anciennete), 'n'),
          td(h('span', { class: `pastille ${s.statut === 'active' ? 'ok' : 'ko'}` }, s.statut === 'active' ? 'en activité' : 'en faillite')))),
        'Aucune entreprise ne correspond.'),
      h('p', { class: 'petit doux' }, `${vus.length} entreprise(s) sur ${liste.length}.`));
  };
  const select = (etiquette, options, surChoix) => h('select', { 'aria-label': etiquette, onchange: (e) => { surChoix(e.target.value); dessiner(); } },
    options.map(([v, nom, choisi]) => h('option', { value: v, selected: Boolean(choisi) }, nom)));
  const selQui = select('Entreprises affichées', [['', 'Toutes les entreprises'], ['joueurs', 'Entreprises de joueurs'], ['monde', 'Autres entreprises']], (v) => { qui = v; });
  const selMetier = select('Métier', [['', 'Tous les métiers'], ['production', 'Production'], ['transport', 'Transport'], ['negoce', 'Négoce']], (v) => { filtreMetier = v; });
  const selRep = select('Réputation', [['', 'Toutes les réputations'], ...reputations], (v) => { filtreRep = v; });
  const selStatut = select('Statut', [['active', 'En activité', true], ['faillite', 'En faillite'], ['', 'Toutes']], (v) => { filtreStatut = v; });
  const champ = h('input', { type: 'search', placeholder: 'Rechercher', 'aria-label': 'Rechercher une entreprise', oninput: (e) => { texte = e.target.value; dessiner(); } });
  dessiner();
  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, 'Annuaire des entreprises'), h('a', { href: '#/wiki/les-entreprises-et-leur-reputation' }, 'Comment elles décident ?')),
    h('section', { class: 'bloc' },
      h('p', { class: 'doux' }, "Toutes les entreprises du pays : usines, transporteurs, maisons de négoce et vos concurrents. Elles s'usent, s'entretiennent, investissent, ferment, se font racheter ; chacune a sa réputation."),
      h('div', { class: 'selecteurs' }, selQui, selMetier, selRep, selStatut, champ), zone));
}

async function vueProfilEntreprise(conteneur, id) {
  const p = await api.get(`/api/pnj/${id}`);
  const negoce = p.metier === 'negoce';
  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, p.nom), h('span', { class: `pastille ${p.statut === 'active' ? 'ok' : 'ko'}` }, p.statut === 'active' ? 'en activité' : 'en faillite'), h('a', { href: '#/annuaire' }, '← annuaire')),
    h('div', { class: 'grille' },
      h('section', { class: 'bloc s5' },
        h('h2', {}, 'Identité'),
        h('div', { class: 'chiffres' },
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Dirigée par'), h('span', {}, p.dirigeant)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Siège'), h('span', {}, p.nomVille)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Métier'), h('span', {}, p.nomMetier)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Créée en'), h('span', {}, String(p.annee))),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Réputation'), h('span', {}, p.reputation ? val(p.reputation.explication, { texte: p.reputation.nom }) : '—')),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'CA 30 j'), h('span', {}, formater(p.ca30, '€'))),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Trésorerie'), h('span', {}, val(p.tresorerie)))),
        h('p', {}, p.histoire),
        p.reputation ? h('p', { class: 'doux' }, `${p.reputation.nom} : ${p.reputation.description.charAt(0).toLowerCase()}${p.reputation.description.slice(1)}`) : null,
        h('p', { class: 'petit' }, `${negoce ? 'Comptoirs' : 'Sites'} ouverts : ${p.stats.sitesOuverts} · agrandissements : ${p.stats.extensions} · fermetures : ${p.stats.fermetures} · reprises : ${p.stats.reprises}`),
        p.allies.length ? h('p', { class: 'petit' }, 'Partenaires d\'achats : ', p.allies.map((a, i) => [i ? ', ' : '', h('a', { href: `#/annuaire/${a.id}` }, a.nom)])) : null),
      h('section', { class: 'bloc s7' },
        h('h2', {}, p.transport ? 'Flotte' : negoce ? 'Comptoirs' : 'Sites'),
        p.transport ? [
          h('p', {}, `${p.transport.vehicules} véhicules · ${p.transport.achetes} achetés · ${p.transport.renouveles} renouvelés · ${p.transport.revisions} révisions.`),
          tableau(['Type', { texte: 'Nombre', classe: 'n' }, { texte: 'Usure moyenne', classe: 'n' }, { texte: 'Km moyens', classe: 'n' }],
            p.transport.groupes.map((g) => h('tr', {}, td(g.nom), td(String(g.n), 'n'), td(formater(g.usure, '%'), 'n'), td(formater(g.age), 'n'))), 'Aucun véhicule.'),
        ] : negoce ? tableau(['Comptoir', 'Produit', 'Dépôt', 'Fait venir de', 'État', { texte: 'Usure', classe: 'n' }, { texte: 'Prix', classe: 'n' }],
          p.sites.map((s) => h('tr', {},
            td(s.nom), td(s.nomProduit || '—'),
            td(s.depot ? `${s.depot.type}, ${formater(s.depot.volumeM3)} m³ (rempli à ${formater(s.depot.remplissage, '%')})` : '—'),
            td(s.sources && s.sources.length ? s.sources.join(', ') : '—'),
            td(s.motif ? `${s.nomStatut} (${s.motif})` : s.nomStatut),
            td(s.usure ? val(s.usure.explication, { texte: `${formater(s.usure.pct, '%')}${s.usure.attente ? ' ⚠' : ''}` }) : '—', 'n'),
            td(s.prix ? val(s.prix) : '—', 'n'))), 'Aucun comptoir.')
          : tableau(['Site', 'Ville', 'Produit', 'État', { texte: 'Usure', classe: 'n' }, { texte: 'Prix', classe: 'n' }],
            p.sites.map((s) => h('tr', {},
              td(s.nom), td(s.nomVille), td(s.nomProduit || '—'), td(s.nomStatut),
              td(s.usure ? val(s.usure.explication, { texte: `${formater(s.usure.pct, '%')}${s.usure.attente ? ' ⚠' : ''}` }) : '—', 'n'),
              td(s.prix ? val(s.prix) : '—', 'n'))), 'Aucun site.'))),
    h('section', { class: 'bloc' },
      h('h2', {}, 'Décisions marquantes'),
      p.journal.length ? h('ul', { class: 'liste-simple' }, p.journal.map((e) => h('li', {}, h('span', { class: 'doux petit' }, `${e.jour} — `), e.texte))) : h('p', { class: 'vide-texte' }, 'Rien à signaler pour le moment.')));
}
