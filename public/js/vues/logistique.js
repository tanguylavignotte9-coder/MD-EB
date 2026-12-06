// Écran « Logistique » : véhicules (achat, location, trajets, chargement, navettes) et bourse de fret.
//
// Adresses :
//   #/logistique          → mes véhicules
//   #/logistique/v3       → idem, véhicule v3 mis en évidence
//   #/logistique/fret     → la bourse de fret
import { api, surMessage } from '../api.js';
import { h, vider, formater, notifier } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, limiter, agir, boutonAction, champ, select, nombreInput, replie } from './commun.js';
import { maintenant } from '../app.js';

const fmtHeure = (t) => new Date(t).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const duree = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
};

export async function vueLogistique(conteneur, params, { contexte }) {
  if (!contexte.monde) contexte.monde = await api.get('/api/monde');
  const onglets = (actif) => h('div', { class: 'onglets-page' },
    h('a', { href: '#/logistique', class: actif === 'vehicules' ? 'actif' : null }, '🚚 Mes véhicules'),
    h('a', { href: '#/logistique/fret', class: actif === 'fret' ? 'actif' : null }, '📦 Bourse de fret'));
  if (params[0] === 'fret') return vueFret(conteneur, contexte, onglets('fret'));
  return vueVehicules(conteneur, params[0], contexte, onglets('vehicules'));
}

// ---------------------------------------------------------------- Véhicules

async function vueVehicules(conteneur, enValeur, contexte, onglets) {
  const villes = contexte.etat.villes;
  const produits = contexte.monde.ressources;
  let d;
  const zone = h('div');
  // Formulaire d'acquisition (conservé entre deux rafraîchissements).
  const fEnt = h('select', { 'aria-label': 'Entreprise' });
  const fType = h('select', { 'aria-label': 'Type de véhicule' });
  const fMode = select([{ id: 'location', nom: 'Location' }, { id: 'achat', nom: 'Achat' }]);
  const fVille = select(villes, contexte.monde.moi && contexte.monde.moi.villeDepart);
  const formAcquerir = h('div', { class: 'formulaire' }, champ('Entreprise', fEnt), champ('Véhicule', fType), champ('Mode', fMode), champ('Mis à disposition à', fVille),
    boutonAction('Acquérir', async () => {
      const r = await agir('acquerirVehicule', { entreprise: fEnt.value, type: fType.value, mode: fMode.value, ville: fVille.value }, 'Véhicule disponible.');
      if (r) await rafraichir();
    }, 'bouton'), h('p', { class: 'petit doux' }, 'Fiches et comparaison : ', h('a', { href: '#/wiki/vehicules' }, 'les véhicules')));

  const dessiner = () => {
    const remplir = (el, liste) => { const avant = el.value; vider(el, liste.map((o) => h('option', { value: o.id, selected: o.id === avant }, o.nom))); };
    remplir(fEnt, d.entreprises);
    remplir(fType, d.types.map((t) => ({ id: t.id, nom: `${t.nom} — ${formater(t.chargeT)} t / ${t.volumeM3} m³ — achat ${formater(t.prixAchat, '€')} ou ${formater(t.locationJour, '€')}/jour` })));
    vider(zone,
      h('div', { class: 'titre-page' }, h('h1', {}, 'Logistique'), onglets),
      h('div', { class: 'grille' },
        h('section', { class: 'bloc' },
          h('h2', {}, 'Mes véhicules', h('small', {}, h('a', { href: '#/carte' }, 'voir sur la carte'), ' · ', h('a', { href: '#/wiki/le-transport' }, 'comprendre le transport'))),
          d.vehicules.length ? h('div', { class: 'cartes' }, d.vehicules.map((v) => carteVehicule(v, d, villes, produits, rafraichir, v.id === enValeur)))
            : h('p', { class: 'vide-texte' }, "Aucun véhicule. Une marchandise ne change de ville qu'à bord d'un véhicule.")),
        h('section', { class: 'bloc s6' }, h('h2', {}, 'Nouveau véhicule'),
          d.entreprises.length ? formAcquerir : h('p', { class: 'vide-texte' }, "Fondez d'abord une entreprise. ", h('a', { href: '#/entreprises' }, 'Entreprises →'))),
        h('section', { class: 'bloc s6' }, h('h2', {}, 'Stocks de mes sites'),
          tableau(['Site', 'Ville', 'Stock'], d.sites.map((s) => h('tr', {}, td(h('a', { href: `#/entreprises/${s.entreprise}/site/${s.id}` }, s.nom)), td(s.nomVille),
            td(s.stocks.length ? s.stocks.map((x) => `${formater(x.disponible)} ${x.symbole} ${x.nom.toLowerCase()}`).join(', ') : '—', 'petit'))), 'Aucun site.'))));
    if (enValeur) {
      const el = document.getElementById(`veh-${enValeur}`);
      if (el) el.scrollIntoView({ block: 'center' });
      enValeur = null;
    }
  };
  async function rafraichir() {
    d = await api.get('/api/logistique');
    dessiner();
  }
  await rafraichir();
  vider(conteneur, zone);
  const recharger = limiter(() => rafraichir().catch(() => {}), 2000);
  return surMessage((m) => { if (m.type === 'pas' || m.type === 'notification') recharger(); });
}

// Barre de progression (largeur fixée par le DOM : la politique de sécurité interdit les styles « en ligne »).
function barre(fraction) {
  const interieur = h('div');
  interieur.style.width = `${Math.round(fraction * 100)}%`;
  return h('div', { class: 'progression' }, interieur);
}

function carteVehicule(v, d, villes, produits, apres, enValeur) {
  const sitesIci = d.sites.filter((s) => s.ville === v.ville && s.entreprise === v.entreprise && s.statut === 'actif');
  const blocs = [];
  if (v.statut === 'parque' && !v.navette) {
    // Départ : ville, site de destination (facultatif), estimation.
    const vers = select(villes.filter((x) => x.id !== v.ville));
    const dest = h('select', { 'aria-label': 'Décharger dans' });
    const estimation = h('div', { class: 'petit' });
    const majDest = () => vider(dest, h('option', { value: '' }, '— ne pas décharger —'),
      d.sites.filter((s) => s.ville === vers.value && s.entreprise === v.entreprise).map((s) => h('option', { value: s.id }, s.nom)));
    vers.addEventListener('change', () => { majDest(); vider(estimation); });
    majDest();
    blocs.push(h('div', { class: 'formulaire en-ligne' }, h('span', {}, 'Partir vers'), vers, dest,
      boutonAction('Estimer', async () => {
        try {
          const e = await api.get(`/api/estimation/${v.id}/${vers.value}`);
          vider(estimation, `${formater(e.km)} km · durée `, val(e.duree), ' · coût ', val(e.cout));
        } catch (err) { notifier(err.message, true); }
      }),
      boutonAction('Partir', async () => {
        const r = await agir('partir', { vehicule: v.id, vers: vers.value, destination: dest.value || undefined }, (x) => `En route : arrivée prévue ${fmtHeure(x.arriveeT)}.`);
        if (r) await apres();
      }, 'bouton mini')), estimation);
    // Charger / décharger depuis un site de la ville.
    if (sitesIci.length) {
      const site = select(sitesIci.map((s) => ({ id: s.id, nom: s.nom })));
      const sens = select([{ id: 'charger', nom: 'Charger depuis' }, { id: 'decharger', nom: 'Décharger dans' }]);
      const produit = select(produits.map((p) => ({ id: p.id, nom: p.nom })));
      const q = nombreInput('10', { min: '1', step: '1', class: 'court' });
      blocs.push(replie('Charger / décharger', h('div', { class: 'formulaire en-ligne' }, sens, site, produit, q,
        boutonAction('OK', async () => {
          const [depuis, versL] = sens.value === 'charger' ? [site.value, v.id] : [v.id, site.value];
          if (await agir('transferer', { depuis, vers: versL, produit: produit.value, quantite: Number(q.value) }, (r) => `${formater(r.quantite)} transféré(s).`)) await apres();
        }, 'bouton mini')), h('p', { class: 'petit doux' }, 'Manutention : 3 € la tonne. On peut aussi acheter ou vendre directement depuis le véhicule, sur le marché de la ville.')));
    }
    blocs.push(formulaireNavette(v, d, produits, apres));
  }
  if (v.navette) {
    const n = v.navette;
    blocs.push(h('div', { class: 'navette' },
      h('strong', {}, `Navette ${n.nomDe} ⇄ ${n.nomVers}`), ` · ${n.tours} aller-retour(s) · départ dès ${formater(n.remplissageMin, '%')} de remplissage`,
      h('div', { class: 'petit' }, 'Aller : ', n.aller.map((c) => `${formater(c.qte)} ${c.produit}`).join(', ') || 'à vide', ' · Retour : ', n.retour.map((c) => `${formater(c.qte)} ${c.produit}`).join(', ') || 'à vide'),
      n.blocage ? h('p', { class: 'erreur' }, `⚠ ${n.blocage}`) : n.attente && v.statut === 'parque' ? h('p', { class: 'doux petit' }, n.attente) : null,
      boutonAction('Arrêter la navette', async () => { if (await agir('arreterNavette', { vehicule: v.id }, 'Navette arrêtée (le véhicule finit son trajet en cours).')) await apres(); })));
  }
  const actions = [];
  if (v.statut === 'parque') {
    actions.push(boutonAction('Révision', async () => { if (await agir('revision', { vehicule: v.id }, 'Révision lancée.')) await apres(); }));
    if (v.mode === 'location') actions.push(boutonAction('Rendre', async () => { if (confirm('Rendre ce véhicule loué ? (il doit être vide)') && await agir('rendreVehicule', { vehicule: v.id }, 'Véhicule rendu.')) await apres(); }));
  }

  let position;
  if (v.trajet) {
    const t = maintenant();
    const reste = v.trajet.arriveeT - t;
    position = h('div', {},
      h('div', {}, `🛣 ${v.trajet.nomDe} → ${v.trajet.nomVers}${v.trajet.destination ? ` (${v.trajet.destination})` : ''} · arrivée `, val(v.trajet.arrivee), ` · encore ${duree(reste)}`),
      barre(Math.min(1, Math.max(0, (t - v.trajet.departT) / (v.trajet.arriveeT - v.trajet.departT)))));
  } else if (v.statut === 'revision') position = h('div', {}, `🔧 En révision à ${v.nomVille} jusqu'à ${fmtHeure(v.finRevision)}`);
  else position = h('div', {}, `🅿 Garé à ${v.nomVille}`);

  return h('article', { class: `carte-site${enValeur ? ' en-valeur' : ''}`, id: `veh-${v.id}` },
    h('div', { class: 'ligne-titre' }, h('strong', {}, v.nom), h('span', { class: 'doux petit' }, `${v.nomType} · ${v.mode === 'achat' ? 'acheté' : 'loué'} · ${v.nomEntreprise}`)),
    position,
    h('div', { class: 'chiffres' },
      h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Chargement'), val(v.occupation)),
      h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Usure'), val(v.usure)),
      h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Réservoir'), val(v.reservoir)),
      h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Coût fixe'), val(v.coutJour))),
    v.stocks.length ? h('p', { class: 'petit' }, 'À bord : ', v.stocks.map((x) => h('span', {}, val(x.quantite), ` ${x.nom.toLowerCase()} `))) : null,
    v.fret.length ? h('p', { class: 'petit' }, '📦 Fret : ', v.fret.map((f) => `${f.nature} → ${f.nomDestination} (avant ${fmtHeure(f.echeanceT)}, ${formater(f.remuneration, '€')})`).join(' ; ')) : null,
    blocs, actions.length ? h('div', { class: 'actions' }, actions) : null);
}

function formulaireNavette(v, d, produits, apres) {
  const sitesEnt = d.sites.filter((s) => s.entreprise === v.entreprise);
  if (sitesEnt.length < 2) return null;
  const opts = sitesEnt.map((s) => ({ id: s.id, nom: `${s.nom} (${s.nomVille})` }));
  const de = select(opts);
  const vers = select(opts, opts[1].id);
  const ligne = () => ({ produit: select([{ id: '', nom: '—' }, ...produits.map((p) => ({ id: p.id, nom: p.nom }))]), qte: nombreInput('0', { min: '0', step: '1', class: 'court' }) });
  const aller = [ligne(), ligne()];
  const retour = [ligne(), ligne()];
  const remplissage = nombreInput('80', { min: '0', max: '100', step: '5', class: 'court' });
  const lire = (lignes) => lignes.filter((l) => l.produit.value && Number(l.qte.value) > 0).map((l) => ({ produit: l.produit.value, qte: Number(l.qte.value) }));
  return replie('Créer une navette (allers-retours automatiques)',
    h('div', { class: 'formulaire' },
      champ('Site A', de), champ('Site B (autre ville)', vers),
      h('div', {}, h('strong', {}, 'À charger en A : '), aller.map((l) => h('span', { class: 'en-ligne' }, l.produit, l.qte))),
      h('div', {}, h('strong', {}, 'À charger en B : '), retour.map((l) => h('span', { class: 'en-ligne' }, l.produit, l.qte))),
      champ('Partir dès que le véhicule est rempli à (%)', remplissage),
      boutonAction('Lancer la navette', async () => {
        if (await agir('navette', { vehicule: v.id, de: de.value, vers: vers.value, aller: lire(aller), retour: lire(retour), remplissageMin: Number(remplissage.value) }, 'Navette lancée.')) await apres();
      }, 'bouton'),
      h('p', { class: 'petit doux' }, "À chaque arrivée, tout est déchargé, puis le chargement prévu est pris (dans la limite du stock disponible). Voir ", h('a', { href: '#/wiki/le-transport' }, 'les navettes'), '.')));
}

// ---------------------------------------------------------------- Bourse de fret

// Véhicule qu'il faut pour chaque conditionnement (P4).
const NOMS_COND = { general: '', liquide: ' · citerne', alimentaire: ' · citerne alimentaire', vrac: ' · benne' };

async function vueFret(conteneur, contexte, onglets) {
  const produits = contexte.monde.ressources;
  let d;
  let log;
  const zone = h('div');
  // Formulaire de publication (expéditeur).
  const pEnt = h('select');
  const pDepuis = h('select');
  const pVers = h('select');
  const pProduit = select(produits.map((p) => ({ id: p.id, nom: p.nom })));
  const pQ = nombreInput('10', { min: '1', step: '1', class: 'court' });
  const pRemu = nombreInput('300', { min: '1', step: '10', class: 'court' });
  const pDelai = nombreInput('24', { min: '1', max: '336', step: '1', class: 'court' });
  const formPublier = h('div', { class: 'formulaire' }, champ('Entreprise', pEnt), champ('Depuis le site', pDepuis), champ('Vers le site', pVers),
    champ('Produit', pProduit), champ('Quantité', pQ), champ('Rémunération proposée (€)', pRemu), champ('Délai de livraison (heures)', pDelai),
    boutonAction('Publier l\'offre', async () => {
      if (await agir('publierFret', { entreprise: pEnt.value, depuis: pDepuis.value, vers: pVers.value, produit: pProduit.value, quantite: Number(pQ.value), remuneration: Number(pRemu.value), delaiH: Number(pDelai.value) }, 'Offre publiée : la rémunération est bloquée sur votre trésorerie.')) await rafraichir();
    }, 'bouton'));

  // Filtre par ville de départ (P4 : 20 villes, beaucoup de lots de négociants).
  let villeDepart = '';
  const selVilleDepart = h('select', { 'aria-label': 'Ville de départ', onchange: (e) => { villeDepart = e.target.value; dessiner(); } });
  const dessiner = () => {
    const villesOffres = [...new Map(d.ouvertes.map((o) => [o.origine, o.nomOrigine])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
    vider(selVilleDepart, h('option', { value: '' }, 'Toutes les villes de départ'), villesOffres.map(([id, nom]) => h('option', { value: id, selected: id === villeDepart }, nom)));
    const offres = d.ouvertes.filter((o) => !villeDepart || o.origine === villeDepart);
    const remplir = (el, liste) => { const avant = el.value; vider(el, liste.map((o) => h('option', { value: o.id, selected: o.id === avant }, o.nom))); };
    remplir(pEnt, log.entreprises);
    const sitesEnt = log.sites.filter((s) => s.entreprise === pEnt.value).map((s) => ({ id: s.id, nom: `${s.nom} (${s.nomVille})` }));
    remplir(pDepuis, sitesEnt);
    remplir(pVers, sitesEnt);
    const t = maintenant();
    vider(zone,
      h('div', { class: 'titre-page' }, h('h1', {}, 'Bourse de fret'), onglets),
      h('div', { class: 'grille' },
        h('section', { class: 'bloc' },
          h('h2', {}, 'Offres ouvertes', h('small', {}, h('a', { href: '#/wiki/la-bourse-de-fret' }, 'comment ça marche ?'), ' · ', h('a', { href: '#/wiki/les-transporteurs' }, 'lots des comptoirs de négoce'))),
          h('p', {}, selVilleDepart, ' ', h('span', { class: 'petit doux' }, `${offres.length} offre${offres.length > 1 ? 's' : ''}`)),
          tableau(['Trajet', 'Chargement', { texte: 'Rémunération', classe: 'n' }, 'Livrer avant', 'Expéditeur', 'Prendre avec'],
            offres.map((o) => {
              // Un véhicule garé dans la ville de départ, qui convient à la marchandise (citerne, benne...).
              // Un lot de négociant trop gros est coupé : il suffit qu'une partie tienne.
              const vehs = d.vehiculesGares.filter((v) => v.ville === o.origine && v.conditionnements.includes(o.conditionnement)
                && (o.pnj ? v.libre.t > 0 && v.libre.m3 > 0 : v.libre.t >= o.t - 1e-9 && v.libre.m3 >= o.m3 - 1e-9));
              const choix = vehs.length ? select(vehs.map((v) => ({ id: v.id, nom: v.nom }))) : null;
              return h('tr', { class: o.mien ? 'mien' : null },
                td(h('span', {}, h('strong', {}, `${o.nomOrigine} → ${o.nomDestination}`), h('br'), h('span', { class: 'doux petit' }, `${formater(o.km)} km`))),
                td(h('span', {}, o.nature, h('br'), h('span', { class: 'doux petit' }, `${formater(o.t)} t · ${formater(o.m3)} m³${NOMS_COND[o.conditionnement] || ''}`),
                  o.pnj && o.limitePnjT > t ? [h('br'), h('span', { class: 'doux petit' }, `part en convoi d'un transporteur dans ${duree(o.limitePnjT - t)} s'il n'est pas pris`)] : null)),
                td(val(o.remuneration), 'n'),
                td(h('span', {}, val(o.echeance), h('br'), h('span', { class: 'doux petit' }, `à prendre d'ici ${duree(o.limitePriseT - t)}`))),
                td(o.expediteur, 'petit'),
                td(o.mien ? boutonAction('Annuler', async () => { if (await agir('annulerFret', { offre: o.id }, 'Offre annulée.')) await rafraichir(); })
                  : choix ? h('span', { class: 'actions' }, choix, boutonAction('Prendre et partir', async () => {
                    if (await agir('accepterFret', { offre: o.id, vehicule: choix.value, partir: true }, (r) => (r.arriveeT ? `Chargé et parti : arrivée ${fmtHeure(r.arriveeT)}.` : 'Mission acceptée.'))) await rafraichir();
                  }, 'bouton mini')) : h('span', { class: 'doux petit' }, `aucun véhicule adapté garé à ${o.nomOrigine}`)));
            }), "Aucune offre ouverte pour l'instant : elles apparaissent au fil des heures, surtout dans les grandes villes.")),
        h('section', { class: 'bloc s6' }, h('h2', {}, 'Mes missions et mes offres'),
          tableau(['Trajet', 'Nature', 'État', { texte: 'Rémunération', classe: 'n' }, 'Transporteur'],
            d.miennes.map((o) => h('tr', {}, td(`${o.nomOrigine} → ${o.nomDestination}`), td(o.nature, 'petit'),
              td({ ouverte: 'Ouverte', en_route: 'En route', livree: 'Livrée', expiree: 'Expirée', annulee: 'Annulée' }[o.statut] || o.statut),
              td(val(o.remuneration), 'n'), td(o.transporteur || '—', 'petit'))), 'Rien pour le moment.')),
        h('section', { class: 'bloc s6' }, h('h2', {}, 'Faire transporter ma marchandise'),
          log.sites.length >= 2 ? formPublier : h('p', { class: 'vide-texte' }, 'Il faut au moins deux sites (dans deux villes) pour publier une offre.'))));
  };
  async function rafraichir() {
    [d, log] = await Promise.all([api.get('/api/fret'), api.get('/api/logistique')]);
    dessiner();
  }
  pEnt.addEventListener('change', dessiner);
  await rafraichir();
  vider(conteneur, zone);
  const recharger = limiter(() => rafraichir().catch(() => {}), 2000);
  return surMessage((m) => { if (m.type === 'pas' || m.type === 'notification') recharger(); });
}
