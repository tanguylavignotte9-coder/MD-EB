// Marchés : cours, graphique, carnet d'ordres, derniers échanges, passer un ordre.
import { api, surMessage } from '../api.js';
import { h, vider, formater, notifier } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, tableauOrdres, limiter } from './commun.js';
import { graphique } from '../graphique.js';

export async function vueMarches(conteneur, params, { contexte }) {
  if (!contexte.monde) contexte.monde = await api.get('/api/monde');
  const monde = contexte.monde;
  const villeDefaut = (monde.moi && monde.moi.villeDepart) || monde.villes[0].id;
  const ville = monde.villes.some((v) => v.id === params[0]) ? params[0] : null;
  const produit = monde.ressources.some((p) => p.id === params[1]) ? params[1] : null;

  // Sans marché choisi : vue d'ensemble de tous les cours.
  if (!ville || !produit) return vueEnsemble(conteneur, monde, villeDefaut);

  let d = await api.get(`/api/marche/${ville}/${produit}`);

  // --- Sélecteurs ---------------------------------------------------------
  const selVille = h('select', { 'aria-label': 'Ville', onchange: (e) => { location.hash = `#/marches/${e.target.value}/${produit}`; } },
    monde.villes.map((v) => h('option', { value: v.id, selected: v.id === ville }, v.nom)));
  const selProduit = h('select', { 'aria-label': 'Produit', onchange: (e) => { location.hash = `#/marches/${ville}/${e.target.value}`; } },
    monde.ressources.map((p) => h('option', { value: p.id, selected: p.id === produit }, p.nom)));

  // --- Zones redessinées à chaque mise à jour ---------------------------------
  const zoneEntete = h('div', { class: 'titre-page' });
  const zoneGraphique = h('section', { class: 'bloc s8' });
  const zoneCarnet = h('section', { class: 'bloc s4' });
  const zonePosition = h('div');
  const zoneMesOrdres = h('section', { class: 'bloc s8' });
  const zoneEchanges = h('section', { class: 'bloc s6' });
  const zoneActeurs = h('section', { class: 'bloc s6' });

  // --- Formulaire d'ordre (jamais redessiné : on ne perd pas la saisie) ----------
  // Depuis P2 : on agit au nom d'une entreprise, depuis un de ses lieux (site ou véhicule garé) DANS cette ville.
  let sens = 'achat';
  const selLieu = h('select', { 'aria-label': 'Lieu de livraison ou de départ', onchange: () => majApercu() });
  const choixLieux = () => (d.moi ? d.moi.entreprises.flatMap((ent) => ent.lieux.map((l) => ({ ent, l }))) : []);
  function remplirLieux() {
    const avant = selLieu.value;
    const liste = choixLieux();
    vider(selLieu, liste.map(({ ent, l }) => h('option', { value: `${ent.id}|${l.id}`, selected: `${ent.id}|${l.id}` === avant },
      `${ent.nom} — ${l.vehicule ? '🚚 ' : ''}${l.nom} (dispo : ${formater(l.disponible)} ${d.symbole}, place : ${formater(l.placeLibre)})`)));
    selLieu.disabled = liste.length === 0;
  }
  const lieuChoisi = () => {
    const [ent, lieu] = String(selLieu.value || '').split('|');
    return lieu ? { entreprise: ent, lieu } : null;
  };
  const quantite = h('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', value: '10', 'aria-label': 'Quantité' });
  const prix = h('input', { type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal', 'aria-label': 'Prix unitaire en euros' });
  const apercu = h('div', { class: 'apercu' });
  const erreur = h('p', { class: 'erreur', role: 'alert' });
  const bouton = h('button', { class: 'bouton achat', type: 'submit' }, 'Acheter');
  const ongletAchat = h('button', { type: 'button', class: 'actif achat', onclick: () => choisirSens('achat') }, 'Acheter');
  const ongletVente = h('button', { type: 'button', class: 'vente', onclick: () => choisirSens('vente') }, 'Vendre');

  const meilleurPrix = () => {
    const niveau = sens === 'achat' ? d.carnet.ventes[0] : d.carnet.achats[0];
    return niveau ? niveau.prix.v : d.prix.v;
  };
  function choisirSens(nouveau) {
    sens = nouveau;
    ongletAchat.className = sens === 'achat' ? 'actif achat' : 'achat';
    ongletVente.className = sens === 'vente' ? 'actif vente' : 'vente';
    bouton.className = `bouton ${sens}`;
    bouton.textContent = sens === 'achat' ? 'Acheter' : 'Vendre';
    const p = meilleurPrix();
    if (p) prix.value = p.toFixed(2);
    majApercu();
  }
  function majApercu() {
    const q = Number(quantite.value);
    const p = Number(prix.value);
    if (!(q > 0) || !(p > 0)) {
      vider(apercu, 'Indiquez une quantité et un prix.');
      return;
    }
    const montant = Math.round(q * p * 100) / 100;
    const taxe = Math.round(montant * d.taxe * 100) / 100;
    const total = sens === 'achat' ? montant + taxe : montant - taxe;
    const expl = {
      v: total, u: '€', d: sens === 'achat' ? 'Coût maximum de cet ordre' : 'Recette minimum de cet ordre', w: 'marches-et-carnet',
      l: [
        { t: `${formater(q)} ${d.symbole} × ${formater(p, '€')}`, v: montant, u: '€' },
        { t: `Taxe sur les transactions (${formater(d.taxe * 100, '')} %)`, v: taxe, u: '€', o: sens === 'achat' ? '+' : '−' },
        { t: sens === 'achat' ? 'Vous paierez au plus' : 'Vous recevrez au moins', v: total, u: '€', o: '=' },
        { t: "Si quelqu'un propose mieux dans le carnet, l'échange se fait à son prix (meilleur pour vous)." },
      ],
    };
    vider(apercu, sens === 'achat' ? 'Coût maximum : ' : 'Recette minimum : ', val(expl));
  }
  quantite.addEventListener('input', majApercu);
  prix.addEventListener('input', majApercu);

  const formulaire = h('form', { class: 'formulaire', onsubmit: async (e) => {
    e.preventDefault();
    erreur.textContent = '';
    const choix = lieuChoisi();
    if (!choix) {
      erreur.textContent = `Il vous faut un site en service ou un véhicule garé à ${d.nomVille} pour acheter ou vendre ici.`;
      return;
    }
    bouton.disabled = true;
    try {
      const r = await api.post('/api/ordres', { ...choix, ville, produit, sens, quantite: Number(quantite.value), prix: Number(prix.value) });
      if (r.execute > 0 && r.reste === 0) notifier(`Ordre exécuté : ${formater(r.execute)} ${d.symbole}.`);
      else if (r.execute > 0) notifier(`Exécuté en partie (${formater(r.execute)} ${d.symbole}) ; le reste attend dans le carnet.`);
      else notifier("Ordre placé dans le carnet : il attend qu'une contrepartie l'accepte.");
      await rafraichir();
    } catch (err) {
      erreur.textContent = err.message;
    } finally {
      bouton.disabled = false;
    }
  } },
  h('div', { class: 'onglets' }, ongletAchat, ongletVente),
  h('label', {}, 'Pour (entreprise et lieu)', selLieu),
  h('label', {}, `Quantité (${d.unite})`, quantite),
  h('label', {}, `Prix limite (€ par ${d.symbole})`, prix),
  h('div', { class: 'actions' },
    h('button', { type: 'button', class: 'bouton secondaire mini', onclick: () => { const p = meilleurPrix(); if (p) { prix.value = p.toFixed(2); majApercu(); } } }, 'Meilleur prix du carnet')),
  apercu, erreur, bouton);

  const zoneOrdre = h('section', { class: 'bloc s4' }, h('h2', {}, 'Passer un ordre', h('small', {}, h('a', { href: '#/wiki/marches-et-carnet' }, 'comment ça marche ?'))), formulaire, zonePosition);

  // --- Dessin ------------------------------------------------------------------
  const dessiner = () => {
    vider(zoneEntete,
      h('h1', {}, `${d.nomProduit} · ${d.nomVille}`),
      h('span', { class: 'grand' }, val(d.prix)),
      val(d.variation, { signe: true }),
      h('span', { class: 'doux petit' }, 'Volume 24 h : ', val(d.volume24h)),
      h('div', { class: 'selecteurs' }, selVille, selProduit));

    vider(zoneGraphique, h('h2', {}, 'Historique', h('small', {}, `cours de clôture horaire · ${d.unite}`)));
    zoneGraphique.append(graphique(d.bougies, `€/${d.symbole}`, zoneGraphique.clientWidth - 28 || 800));
    zoneGraphique.append(h('p', { class: 'petit doux' }, d.description));

    const ligneNiveau = (n, cote) => h('tr', { class: n.moi ? 'mien' : null },
      td(val(n.prix), `n prix-${cote}`), td(val(n.qte), 'n'));
    const ventes = [...d.carnet.ventes].reverse();
    vider(zoneCarnet, h('h2', {}, "Carnet d'ordres", h('small', {}, 'en gras : vos ordres')),
      h('div', { class: 'table-defile' }, h('table', { class: 'carnet-table' },
        h('thead', {}, h('tr', {}, h('th', { class: 'n' }, `Prix (€/${d.symbole})`), h('th', { class: 'n' }, `Quantité (${d.symbole})`))),
        h('tbody', {},
          ventes.length ? ventes.map((n) => ligneNiveau(n, 'vente')) : h('tr', {}, h('td', { colspan: '2', class: 'vide-texte' }, 'Aucune offre de vente')),
          h('tr', { class: 'carnet-milieu' }, h('td', { colspan: '2' }, ventes.length && d.carnet.achats.length
            ? `Écart : ${formater(d.carnet.ventes[0].prix.v - d.carnet.achats[0].prix.v, '€')}` : '—')),
          d.carnet.achats.length ? d.carnet.achats.map((n) => ligneNiveau(n, 'achat')) : h('tr', {}, h('td', { colspan: '2', class: 'vide-texte' }, "Aucune demande d'achat"))))),
      h('p', { class: 'petit doux' }, 'En haut (rouge) : les vendeurs. En bas (vert) : les acheteurs. Touchez une quantité pour voir qui est derrière.'));

    const moi = d.moi;
    remplirLieux();
    vider(zonePosition, moi ? [
      !moi.entreprises.length ? h('p', { class: 'vide-texte' }, 'Fondez une entreprise pour acheter et vendre. ', h('a', { href: '#/entreprises' }, 'Entreprises →'))
        : !choixLieux().length ? h('p', { class: 'vide-texte' }, `Aucun de vos sites ou véhicules à ${d.nomVille} ne peut recevoir ce produit. `, h('a', { href: `#/entreprises` }, 'Immobilier →')) : null,
      moi.entreprises.map((ent) => h('div', { class: 'chiffres' },
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, `Trésorerie — ${ent.nom}`), val(ent.tresorerie)),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, "Encore achetable aujourd'hui"), val({ v: ent.quota.reste, u: d.symbole, d: 'Règle anti-accaparement', w: 'la-speculation', l: [{ t: `Vos entreprises achètent ensemble au plus ${formater(ent.quota.quota)} ${d.symbole} par jour sur ce marché (${ent.quota.part} % de la demande quotidienne des habitants, au moins ${ent.quota.plancher} ${d.symbole}).`, v: ent.quota.quota, u: d.symbole }, { t: "Reste pour aujourd'hui", v: ent.quota.reste, u: d.symbole, o: '=' }] })))),
    ] : null);

    vider(zoneMesOrdres, h('h2', {}, 'Mes ordres sur ce marché'), tableauOrdres(moi ? moi.ordres : [], rafraichir, false, true));

    vider(zoneEchanges, h('h2', {}, 'Derniers échanges'),
      tableau(['Heure', { texte: 'Quantité', classe: 'n' }, { texte: 'Prix', classe: 'n' }, 'Acheteur', 'Vendeur'],
        d.echanges.map((e) => h('tr', {}, td(e.heure, 'doux'), td(`${formater(e.q)} ${d.symbole}`, 'n'), td(formater(e.prix, '€'), 'n'), td(e.acheteur), td(e.vendeur))),
        'Aucun échange pour le moment.'));

    const p = d.producteur;
    vider(zoneActeurs, h('h2', {}, 'Qui fait ce marché ?'),
      p ? [h('h3', {}, `Vendeur PNJ : ${p.nom}`),
        h('div', { class: 'chiffres' },
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Coût de revient'), val(p.cout)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Prix demandé'), val(p.prixVente)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Stock'), val(p.stock)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Activité'), val(p.utilisation)))]
        : h('p', { class: 'vide-texte' }, "Aucun producteur PNJ ne vend ce produit dans cette ville : seuls des joueurs peuvent en proposer."),
      d.demande ? [h('h3', {}, `Acheteurs : les habitants de ${d.nomVille}`),
        h('div', { class: 'chiffres' },
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Besoin en ce moment'), val(d.demande.besoinMaintenant)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Prix max. accepté'), val(d.demande.prixMax)),
          h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Satisfaction'), val(d.demande.satisfaction)))] : null,
      d.acheteursPnj.length ? h('p', {}, h('strong', {}, 'Acheteurs PNJ : '), d.acheteursPnj.join(', ')) : null,
      h('p', { class: 'petit' }, h('a', { href: `#/wiki/ressources/${produit}` }, `Fiche wiki : ${d.nomProduit}`), ' · ', h('a', { href: `#/carte/${ville}` }, `${d.nomVille} sur la carte`)));
  };

  async function rafraichir() {
    d = await api.get(`/api/marche/${ville}/${produit}`);
    dessiner();
  }

  vider(conteneur, zoneEntete, h('div', { class: 'grille' }, zoneGraphique, zoneOrdre, zoneCarnet, zoneMesOrdres, zoneEchanges, zoneActeurs));
  dessiner();
  choisirSens('achat');

  const recharger = limiter(() => rafraichir().catch(() => {}), 1000);
  return surMessage((m) => {
    if (m.type === 'pas' || (m.type === 'marche' && m.ville === ville && m.produit === produit)) recharger();
  });
}

// Tous les cours : une ligne par ville, une colonne par produit.
async function vueEnsemble(conteneur, monde, villeDefaut) {
  const dessiner = (m) => vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, 'Marchés'), h('span', { class: 'doux' }, 'Un marché par ville et par produit. Touchez un prix pour son détail, une ville pour ouvrir le marché.')),
    h('section', { class: 'bloc' }, tableau(['Ville', ...m.ressources.map((p) => ({ texte: `${p.nom} (€/${p.symbole})`, classe: 'n' }))],
      m.villes.map((v) => h('tr', {},
        td(h('strong', {}, v.nom)),
        m.ressources.map((p) => td(h('span', {}, val(v.prix[p.id], { texte: v.prix[p.id].v === null ? '—' : formater(v.prix[p.id].v, '') }), ' ',
          h('a', { href: `#/marches/${v.id}/${p.id}`, 'aria-label': `Ouvrir le marché ${p.nom} à ${v.nom}` }, '→')), 'n')))))),
    h('p', {}, h('a', { href: `#/marches/${villeDefaut}/pain` }, 'Ouvrir le marché du pain dans ma ville →')));
  dessiner(monde);
  const recharger = limiter(async () => {
    try { dessiner(await api.get('/api/monde')); } catch { /* rien */ }
  }, 2000);
  return surMessage((m) => { if (m.type === 'pas') recharger(); });
}
