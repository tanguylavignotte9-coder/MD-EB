// Écran « Entreprises » : fonder, voir ses entreprises, l'immobilier, les sites, les employés, les règles.
//
// Adresses :
//   #/entreprises                  → mes entreprises + fonder
//   #/entreprises/e:1              → une entreprise (sites, emplacements, règles, ordres, journal)
//   #/entreprises/e:1/site/s3      → idem, en mettant le site s3 en évidence
//   #/entreprises/e:1/immobilier/lyon → l'immobilier de Lyon pour cette entreprise
import { api, surMessage } from '../api.js';
import { h, vider, formater, notifier } from '../dom.js';
import { val } from '../infobulle.js';
import { tableau, td, tableauOrdres, limiter, agir, boutonAction, champ, select, nombreInput, replie, ETATS_SITE } from './commun.js';

export async function vueEntreprises(conteneur, params, { contexte }) {
  if (!contexte.monde) contexte.monde = await api.get('/api/monde');
  const id = params[0];
  if (!id) return vueListe(conteneur, contexte);
  if (params[1] === 'immobilier') return vueImmobilier(conteneur, id, params[2], contexte);
  return vueDetail(conteneur, id, params[1] === 'site' ? params[2] : null, contexte);
}

// ---------------------------------------------------------------- Liste + fonder

async function vueListe(conteneur, contexte) {
  const villes = contexte.etat.villes;
  const nom = h('input', { type: 'text', maxlength: '40', placeholder: 'ex. Boulangeries Dupont', 'aria-label': "Nom de l'entreprise" });
  const siege = select(villes, contexte.monde.moi && contexte.monde.moi.villeDepart);
  const capital = nombreInput('', { min: '1000', step: '1000', 'aria-label': 'Capital en euros' });
  const erreur = h('p', { class: 'erreur', role: 'alert' });

  const dessiner = async () => {
    const d = await api.get('/api/entreprises');
    if (!capital.value) capital.value = String(Math.floor(d.fortune.v * 0.8 / 1000) * 1000);
    const peutFonder = d.entreprises.length < d.parametres.nombreMax;
    vider(conteneur,
      h('div', { class: 'titre-page' }, h('h1', {}, 'Mes entreprises'),
        h('span', {}, 'Fortune personnelle : ', val(d.fortune)), h('span', {}, 'Patrimoine : ', val(d.patrimoine))),
      h('div', { class: 'grille' },
        h('section', { class: 'bloc s8' },
          d.entreprises.length ? d.entreprises.map((e) => carteEntreprise(e))
            : h('div', {}, h('p', {}, "Vous n'avez pas encore d'entreprise. Toute activité (acheter, produire, transporter, vendre) passe par une entreprise."),
              h('p', {}, h('a', { href: '#/wiki/ma-premiere-semaine' }, '📖 Guide : ma première semaine'), ' · ', h('a', { href: '#/wiki/fonder-une-entreprise' }, 'Fonder une entreprise')))),
        h('section', { class: 'bloc s4' },
          h('h2', {}, 'Fonder une entreprise'),
          peutFonder ? h('form', { class: 'formulaire', onsubmit: async (e) => {
            e.preventDefault();
            erreur.textContent = '';
            try {
              const r = await api.post('/api/action', { action: 'fonderEntreprise', nom: nom.value, ville: siege.value, capital: Number(capital.value) });
              notifier('Entreprise fondée. Trouvez-lui maintenant un emplacement.');
              location.hash = `#/entreprises/${r.entreprise}/immobilier/${siege.value}`;
            } catch (err) { erreur.textContent = err.message; }
          } },
          champ('Nom', nom), champ('Siège', siege), champ('Capital apporté (€), pris sur votre fortune', capital),
          h('p', { class: 'petit doux' }, `Minimum ${formater(d.parametres.capitalMinimum, '€')}. La banque accorde un découvert de la moitié du capital (50 000 € au plus).`),
          erreur, h('button', { class: 'bouton', type: 'submit' }, 'Fonder'))
            : h('p', { class: 'vide-texte' }, `Vous avez atteint le maximum de ${d.parametres.nombreMax} entreprises.`))));
  };
  await dessiner();
  const recharger = limiter(() => dessiner().catch(() => {}), 2000);
  return surMessage((m) => { if (m.type === 'pas' || m.type === 'notification') recharger(); });
}

function carteEntreprise(e) {
  return h('a', { class: 'carte-entreprise', href: `#/entreprises/${e.id}` },
    h('div', { class: 'ligne-titre' }, h('strong', {}, e.nom), h('span', { class: 'doux petit' }, `siège : ${e.nomSiege}`),
      e.statut !== 'active' ? h('span', { class: 'pastille ko' }, 'Cessation') : null),
    h('div', { class: 'chiffres' },
      h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Trésorerie'), val(e.tresorerie)),
      h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, "Résultat aujourd'hui"), val(e.resultatJour, { signe: true })),
      h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Sites · véhicules · règles'), `${e.nbSites} · ${e.nbVehicules} · ${e.nbRegles}`)),
    e.sites.length ? h('div', {}, e.sites.map((x) => h('span', { class: `pastille ${ETATS_SITE(x.etatProd)}`, title: x.texte }, `${x.nom} — ${x.texte}`))) : null);
}

// ---------------------------------------------------------------- Une entreprise

async function vueDetail(conteneur, id, siteEnValeur, contexte) {
  const produits = contexte.monde.ressources;
  let d;
  const zone = h('div');
  // Formulaires conservés entre deux rafraîchissements (on ne perd pas la saisie).
  const formRegle = formulaireRegle(() => d, produits, () => rafraichir());

  const dessiner = () => {
    const tousLieux = [...d.sites.filter((s) => s.statut === 'actif'), ...d.vehicules.filter((v) => v.statut === 'parque')];
    vider(zone,
      h('div', { class: 'titre-page' },
        h('h1', {}, d.nom),
        d.statut !== 'active' ? h('span', { class: 'pastille ko' }, "Cessation d'activité") : h('span', { class: 'pastille ok' }, 'Active'),
        h('span', {}, 'Trésorerie : ', val(d.tresorerie)),
        h('span', {}, "Aujourd'hui : ", val(d.resultatJour, { signe: true })),
        h('span', { class: 'doux petit' }, `siège : ${d.nomSiege} · fondée le ${d.creeLe}`)),
      h('div', { class: 'actions barre' },
        h('a', { class: 'bouton mini', href: `#/entreprises/${d.id}/immobilier/${d.siege}` }, '🏗 Immobilier'),
        h('a', { class: 'bouton secondaire mini', href: '#/logistique' }, '🚚 Logistique'),
        h('a', { class: 'bouton secondaire mini', href: `#/finances/${d.id}` }, '📊 Finances'),
        h('a', { class: 'bouton secondaire mini', href: '#/occasion' }, '♻ Revendre / fermer'),
        formulaireArgent(d, rafraichir)),
      d.statut !== 'active' ? h('p', { class: 'alerte' }, "⚠ L'entreprise est en cessation d'activité : sites arrêtés, règles suspendues, achats impossibles. Remettez la trésorerie au-dessus de zéro (apport ou ventes) pour repartir. ", h('a', { href: '#/wiki/fonder-une-entreprise' }, 'Comprendre')) : null,
      h('div', { class: 'grille' },
        h('section', { class: 'bloc' },
          h('h2', {}, 'Sites', h('small', {}, h('a', { href: '#/wiki/sites' }, 'types de sites'))),
          d.sites.length ? h('div', { class: 'cartes' }, d.sites.map((s) => carteSite(d, s, tousLieux, rafraichir, s.id === siteEnValeur)))
            : h('p', { class: 'vide-texte' }, 'Aucun site. ', h('a', { href: `#/entreprises/${d.id}/immobilier/${d.siege}` }, 'Louer ou acheter un emplacement →'))),
        h('section', { class: 'bloc s6' },
          h('h2', {}, 'Règles automatiques', h('small', {}, h('a', { href: '#/wiki/automatiser' }, 'comment ça marche ?'))),
          d.regles.length ? h('ul', { class: 'regles' }, d.regles.map((r) => h('li', { class: r.actif ? null : 'inactive' },
            h('div', {}, h('strong', {}, { achat: 'Achat', vente: 'Vente', transfert: 'Transfert' }[r.type]), ' — ', r.texte),
            h('div', { class: 'petit doux' }, r.etat, ` · aujourd'hui : ${formater(r.faitJour)} ${r.symbole} · hier : ${formater(r.faitHier)} ${r.symbole}`),
            h('div', { class: 'actions' },
              boutonAction(r.actif ? 'Pause' : 'Activer', async () => { await agir('basculerRegle', { entreprise: d.id, regle: r.id, actif: !r.actif }); await rafraichir(); }),
              boutonAction('Supprimer', async () => { if (confirm('Supprimer cette règle ?')) { await agir('supprimerRegle', { entreprise: d.id, regle: r.id }, 'Règle supprimée.'); await rafraichir(); } })))))
            : h('p', { class: 'vide-texte' }, 'Aucune règle : vos sites ne se réapprovisionnent pas tout seuls.'),
          replie('＋ Nouvelle règle', formRegle.element)),
        h('section', { class: 'bloc s6' },
          h('h2', {}, 'Emplacements'),
          tableau(['Ville', 'Type', 'Mode', { texte: 'Loyer', classe: 'n' }, 'Site', ''],
            d.emplacements.map((e) => h('tr', {}, td(e.nomVille), td(`${e.nomTaille} n°${e.numero}`), td(e.mode === 'achat' ? 'Acheté' : 'Loué'),
              td(e.mode === 'location' ? val(e.loyerJour) : '—', 'n'),
              td(e.site ? (d.sites.find((s) => s.id === e.site) || {}).nom : h('a', { href: `#/entreprises/${d.id}/immobilier/${e.ville}` }, 'aménager →')),
              td(e.mode === 'location' ? boutonAction('Libérer', async () => {
                if (!confirm("Rendre cet emplacement ? Le site doit être vide ; les travaux non amortis sont perdus.")) return;
                await agir('libererEmplacement', { entreprise: d.id, emplacement: e.id }, 'Emplacement libéré.');
                await rafraichir();
              }) : null))),
            'Aucun emplacement.')),
        h('section', { class: 'bloc s6' },
          h('h2', {}, 'Ordres ouverts', h('small', {}, '⚙ = passé par une règle')),
          tableauOrdres(d.ordres.map((o) => ({ ...o, entreprise: (tousLieux.find((l) => l.id === o.lieu) || {}).nom || '' })), rafraichir, true, true)),
        h('section', { class: 'bloc s6' },
          h('h2', {}, 'Derniers mouvements', h('small', {}, h('a', { href: `#/finances/${d.id}` }, 'toute la comptabilité →'))),
          tableau(['Quand', 'Opération', { texte: 'Montant', classe: 'n' }],
            d.journal.slice(0, 12).map((j) => h('tr', {}, td(j.heure, 'doux petit'), td(j.libelle), td(formater(j.montant, '€'), j.montant >= 0 ? 'n achat' : 'n vente'))),
            'Aucun mouvement.'))));
    formRegle.maj();
    if (siteEnValeur) {
      const el = document.getElementById(`site-${siteEnValeur}`);
      if (el) el.scrollIntoView({ block: 'center' });
      siteEnValeur = null;
    }
  };

  async function rafraichir() {
    d = await api.get(`/api/entreprise/${id}`);
    dessiner();
  }
  await rafraichir();
  vider(conteneur, zone);
  const recharger = limiter(() => rafraichir().catch(() => {}), 2000);
  return surMessage((m) => { if (m.type === 'pas' || m.type === 'notification') recharger(); });
}

function formulaireArgent(d, apres) {
  const montant = nombreInput('1000', { min: '1', step: '100', 'aria-label': 'Montant en euros', class: 'court' });
  return h('span', { class: 'actions' }, montant,
    boutonAction('Apport', async () => { await agir('apport', { entreprise: d.id, montant: Number(montant.value) }, 'Apport effectué.'); await apres(); }),
    boutonAction('Dividende', async () => { await agir('dividende', { entreprise: d.id, montant: Number(montant.value) }, 'Dividende versé sur votre fortune.'); await apres(); }));
}

function carteSite(d, s, tousLieux, apres, enValeur) {
  const employes = nombreInput(s.employes, { min: '0', max: String(s.employesMax), step: '1', class: 'court', 'aria-label': 'Nombre d\'employés' });
  // Transfert vers un autre lieu de la même entreprise dans la même ville.
  const autres = tousLieux.filter((l) => l.id !== s.id && l.ville === s.ville);
  const transfert = s.stocks.length && autres.length && s.statut === 'actif' ? (() => {
    const produit = select(s.stocks.map((x) => ({ id: x.produit, nom: `${x.nom} (${formater(x.disponible)} ${x.symbole})` })));
    const vers = select(autres.map((l) => ({ id: l.id, nom: l.nom })));
    const q = nombreInput('10', { min: '1', step: '1', class: 'court', 'aria-label': 'Quantité' });
    return replie('Transférer vers un autre lieu de la ville', h('div', { class: 'formulaire en-ligne' }, produit, '→', vers, q,
      boutonAction('Transférer', async () => {
        await agir('transferer', { depuis: s.id, vers: vers.value, produit: produit.value, quantite: Number(q.value) }, (r) => `Transféré : ${formater(r.quantite)}.`);
        await apres();
      }, 'bouton mini')), h('p', { class: 'petit doux' }, 'Manutention : 3 € par tonne.'));
  })() : null;

  return h('article', { class: `carte-site${enValeur ? ' en-valeur' : ''}`, id: `site-${s.id}` },
    h('div', { class: 'ligne-titre' },
      h('strong', {}, s.nom), h('span', { class: 'doux petit' }, `${s.nomType} · ${s.nomVille}`),
      h('span', { class: `pastille ${ETATS_SITE(s.etatProd)}` }, s.texteEtat)),
    // P4 : un chantier attend ses matériaux (achetés au marché de la ville, livrés sur le chantier, ou apportés par camion).
    s.statut === 'chantier' ? h('div', {},
      h('p', {}, '🏗 Chantier en attente des matériaux : ', val(s.chantier.etat), ' ', h('a', { href: '#/wiki/construire-un-site', class: 'petit' }, 'comment faire ?')),
      tableau(['Matériau manquant', { texte: 'Il manque', classe: 'n' }, ''], s.chantier.manque.map((m) => h('tr', {}, td(m.nom), td(`${formater(m.manque)} ${m.symbole} (sur ${formater(m.requis)})`, 'n'),
        td(h('a', { href: `#/marches/${s.ville}/${m.produit}` }, 'acheter, livré au chantier →')))), 'Tout est là : les travaux commencent.'))
    : s.statut === 'construction' ? h('p', {}, '🏗 Travaux en cours, fin prévue : ', h('strong', {}, new Date(s.finConstruction).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })))
      : h('div', { class: 'chiffres' },
        s.recette ? h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, `Capacité (${s.recette.nomSortie.toLowerCase()})`), val(s.capacite)) : null,
        s.recette ? h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Produit hier'), val(s.productionHier)) : null,
        s.recette ? h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Coût unitaire'), val(s.coutUnitaire)) : null,
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Remplissage'), val(s.occupation)),
        s.employesMax ? h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Salaires'), val(s.salaires)) : null,
        s.usure ? h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, `Usure (rendement ${formater(s.usure.rendement, '%')})`), h('span', { class: `pastille ${s.usure.niveau === 'alerte' ? 'ko' : s.usure.niveau === 'gene' ? 'moyen' : 'ok'}` }, val(s.usure.explication, { texte: `${formater(s.usure.pct, '%')} · ${s.usure.texte}` }))) : null),
    // P5 : entretien (matériaux achetés + main-d'œuvre) — automatique, ou à lancer à la main.
    s.usure && s.usure.pct > 0.5 ? h('div', { class: 'actions' },
      h('span', { class: 'petit' }, `Prochain entretien (−${formater(s.usure.prochainEntretien.part, '%')} d'usure) : ${s.usure.prochainEntretien.materiaux.map((m) => `${formater(m.quantite)} ${m.symbole} ${m.nom.toLowerCase()} (${formater(m.presents)} en stock)`).join(', ') || 'aucun matériau'} + ${formater(s.usure.prochainEntretien.coutMainOeuvre, '€')}. `),
      boutonAction('Entretenir', async () => { await agir('entretenirSite', { site: s.id }, 'Entretien effectué.'); await apres(); }),
      boutonAction('Prévoir les matériaux', async () => { await agir('programmerEntretien', { site: s.id }, "Règles d'achat des matériaux posées."); await apres(); }),
      boutonAction(s.usure.entretienAuto ? 'Entretien auto : oui' : 'Entretien auto : non', async () => { await agir('entretienAuto', { site: s.id, actif: !s.usure.entretienAuto }, 'Réglage enregistré.'); await apres(); })) : null,
    s.employesMax ? h('div', { class: 'actions' }, h('span', {}, 'Employés : '), employes, h('span', { class: 'doux' }, `/ ${s.employesMax}`),
      boutonAction('Enregistrer', async () => { await agir('employes', { site: s.id, nombre: Number(employes.value) }, 'Effectif mis à jour.'); await apres(); }),
      boutonAction('Plein effectif', async () => { await agir('employes', { site: s.id, nombre: s.employesMax }, 'Effectif mis à jour.'); await apres(); })) : null,
    s.stocks.length ? tableau(['Stock', { texte: 'Quantité', classe: 'n' }, ''], s.stocks.map((x) => h('tr', {}, td(x.nom), td(val(x.quantite), 'n'),
      td(h('a', { href: `#/marches/${s.ville}/${x.produit}` }, 'marché →'))))) : h('p', { class: 'vide-texte petit' }, 'Stock vide.'),
    s.recette ? h('p', { class: 'petit doux' }, 'Intrants : ', s.recette.entrees.map((e) => `${e.parUnite} ${e.symbole} de ${e.nom.toLowerCase()}`).join(', ') || 'aucun',
      ' par unité · ', h('a', { href: `#/marches/${s.ville}/${s.recette.entrees[0] ? s.recette.entrees[0].produit : s.recette.sortie}` }, 'acheter →')) : null,
    transfert);
}

// Formulaire « nouvelle règle » : les champs affichés dépendent du type de règle.
function formulaireRegle(donnees, produits, apres) {
  const type = select([{ id: 'achat', nom: 'Achat : maintenir un stock' }, { id: 'vente', nom: 'Vente : écouler au-delà d\'un stock' }, { id: 'transfert', nom: 'Transfert : réapprovisionner un site' }]);
  const produit = select(produits.map((p) => ({ id: p.id, nom: p.nom })));
  const lieu = h('select', { 'aria-label': 'Lieu' });
  const depuis = h('select', { 'aria-label': 'Depuis' });
  const vers = h('select', { 'aria-label': 'Vers' });
  const prix = nombreInput('', { min: '0.01', step: '0.01', class: 'court' });
  const stockCible = nombreInput('50', { min: '0', step: '1', class: 'court' });
  const stockMin = nombreInput('0', { min: '0', step: '1', class: 'court' });
  const seuil = nombreInput('10', { min: '0', step: '1', class: 'court' });
  const mode = select([{ id: 'aligne', nom: 'aligné (1 centime sous la concurrence)' }, { id: 'fixe', nom: 'prix fixe' }]);
  const erreur = h('p', { class: 'erreur', role: 'alert' });
  const champs = {
    lieu: champ('Lieu', lieu), prix: champ('Prix (€) : maximum pour un achat, minimum pour une vente', prix), stockCible: champ('Stock visé', stockCible),
    stockMin: champ('Stock à garder', stockMin), mode: champ('Prix de vente', mode), depuis: champ('Depuis', depuis), vers: champ('Vers', vers), seuil: champ('Seuil', seuil),
  };
  const visibles = { achat: ['lieu', 'prix', 'stockCible'], vente: ['lieu', 'prix', 'stockMin', 'mode'], transfert: ['depuis', 'vers', 'seuil', 'stockCible'] };
  const majChamps = () => { for (const [k, el] of Object.entries(champs)) el.hidden = !visibles[type.value].includes(k); };
  type.addEventListener('change', majChamps);
  const element = h('form', { class: 'formulaire', onsubmit: async (e) => {
    e.preventDefault();
    erreur.textContent = '';
    const d = donnees();
    const corps = { action: 'ajouterRegle', entreprise: d.id, type: type.value, produit: produit.value };
    for (const k of visibles[type.value]) {
      const v = { lieu, depuis, vers, mode }[k] ? { lieu, depuis, vers, mode }[k].value : Number({ prix, stockCible, stockMin, seuil }[k].value);
      corps[k] = v;
    }
    try {
      await api.post('/api/action', corps);
      notifier('Règle ajoutée : elle agit dès le prochain pas.');
      await apres();
    } catch (err) { erreur.textContent = err.message; }
  } }, champ('Type', type), champ('Produit', produit), Object.values(champs), erreur, h('button', { class: 'bouton', type: 'submit' }, 'Ajouter la règle'));
  return {
    element,
    maj() {
      const d = donnees();
      const lieux = [...d.sites.map((s) => ({ id: s.id, nom: `${s.nom} (${s.nomVille})` })), ...d.vehicules.map((v) => ({ id: v.id, nom: `🚚 ${v.nom}` }))];
      const sites = d.sites.map((s) => ({ id: s.id, nom: `${s.nom} (${s.nomVille})` }));
      for (const [el, liste] of [[lieu, lieux], [depuis, sites], [vers, sites]]) {
        const avant = el.value;
        vider(el, liste.map((o) => h('option', { value: o.id, selected: o.id === avant }, o.nom)));
      }
      majChamps();
    },
  };
}

// ---------------------------------------------------------------- Immobilier d'une ville

async function vueImmobilier(conteneur, entId, villeParam, contexte) {
  const villes = contexte.etat.villes;
  const ville = villes.some((v) => v.id === villeParam) ? villeParam : villes[0].id;
  const [d, ent] = await Promise.all([api.get(`/api/immobilier/${ville}`), api.get(`/api/entreprise/${entId}`)]);
  const selVille = select(villes, ville, { 'aria-label': 'Ville', onchange: (e) => { location.hash = `#/entreprises/${entId}/immobilier/${e.target.value}`; } });
  const mesLibres = ent.emplacements.filter((e) => e.ville === ville && !e.site);
  const recharger = () => vueImmobilier(conteneur, entId, ville, contexte);

  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, `Immobilier · ${d.nomVille}`), selVille,
      h('span', {}, 'Trésorerie de ', h('a', { href: `#/entreprises/${entId}` }, ent.nom), ' : ', val(ent.tresorerie)),
      h('span', { class: 'doux petit' }, "Main-d'œuvre recrutable : ", val(d.mainOeuvre))),
    h('div', { class: 'grille' },
      mesLibres.length ? h('section', { class: 'bloc' },
        h('h2', {}, 'Aménager un site sur mes emplacements libres'),
        mesLibres.map((e) => {
          const types = d.typesSites.filter((t) => t.emplacement === e.taille);
          const choix = select(types.map((t) => ({ id: t.id, nom: `${t.nom}${t.possible ? '' : ' (impossible ici)'}` })));
          const nom = h('input', { type: 'text', maxlength: '40', placeholder: 'Nom (facultatif)' });
          return h('div', { class: 'formulaire en-ligne' }, h('strong', {}, `${e.nomTaille} n°${e.numero}`), choix, nom,
            boutonAction('Lancer les travaux', async () => {
              const r = await agir('construireSite', { entreprise: entId, emplacement: e.id, type: choix.value, nom: nom.value || undefined }, 'Travaux lancés.');
              if (r) location.hash = `#/entreprises/${entId}/site/${r.site}`;
            }, 'bouton mini'));
        }),
        tableau(['Site', 'Emplacement', { texte: 'Travaux', classe: 'n' }, 'Matériaux à livrer', 'Durée', 'Ici ?'],
          d.typesSites.map((t) => h('tr', {}, td(h('span', {}, h('a', { href: `#/wiki/sites/${t.id}` }, t.nom), t.debutant ? h('span', { class: 'badge' }, 'débutant') : null)), td(t.emplacement === 'local' ? 'Local' : 'Terrain'),
            td(val(t.cout), 'n'), td(t.materiaux.map((m) => `${formater(m.q)} ${m.symbole} ${m.nom.toLowerCase()}`).join(', ') || '—', 'petit'), td(`${t.heures} h`), td(t.possible ? '✓' : `✗ (${t.condition})`, t.possible ? null : 'doux'))))) : null,
      h('section', { class: 'bloc' },
        h('h2', {}, 'Emplacements', h('small', {}, h('a', { href: '#/wiki/l-immobilier' }, 'acheter ou louer ?'))),
        tableau(['N°', 'Type', { texte: 'Achat', classe: 'n' }, { texte: 'Loyer', classe: 'n' }, 'Occupant', ''],
          d.emplacements.map((e) => h('tr', { class: e.mien ? 'mien' : null },
            td(String(e.numero)), td(e.nomTaille), td(val(e.prixAchat), 'n'), td(val(e.loyerJour), 'n'),
            td(e.libre ? h('span', { class: 'achat' }, 'Libre') : `${e.occupant}${e.site ? ` — ${e.site}` : ''}`),
            td(e.libre ? h('span', { class: 'actions' },
              boutonAction('Louer', async () => { if (await agir('acquerirEmplacement', { entreprise: entId, emplacement: e.id, mode: 'location' }, 'Emplacement loué.')) recharger(); }, 'bouton mini'),
              boutonAction('Acheter', async () => {
                if (!confirm(`Acheter cet emplacement pour ${formater(e.prixAchat.v, '€')} ? (pas de revente possible pour l'instant)`)) return;
                if (await agir('acquerirEmplacement', { entreprise: entId, emplacement: e.id, mode: 'achat' }, 'Emplacement acheté.')) recharger();
              })) : null)))))));
}
