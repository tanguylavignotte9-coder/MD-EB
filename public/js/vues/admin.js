// Écran d'administration (réservé aux administrateurs ; le SERVEUR vérifie le droit à chaque requête).
// Pensé pour un téléphone : une colonne, des sections repliables, de gros boutons.
import { api } from '../api.js';
import { h, vider, formater, notifier, euros } from '../dom.js';
import { tableau, td, boutonAction, nombreInput, select, replie } from './commun.js';

const formatT = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const quand = (t) => (t ? formatT.format(new Date(t)) : '—');
const octets = (n) => (n >= 1048576 ? `${formater(n / 1048576)} Mo` : `${formater(n / 1024)} Ko`);

async function poster(chemin, corps, messageOk) {
  try {
    const r = await api.post(chemin, corps);
    if (messageOk) notifier(typeof messageOk === 'function' ? messageOk(r) : messageOk);
    return r;
  } catch (e) {
    notifier(e.message, true);
    return null;
  }
}

export async function vueAdmin(conteneur, morceaux, { contexte }) {
  if (!contexte.etat.compte.admin) {
    vider(conteneur, h('div', { class: 'bloc' }, h('h2', {}, 'Réservé à l\'administrateur'), h('p', {}, 'Cette page est réservée aux administrateurs du monde.')));
    return null;
  }
  const sections = {
    sante: h('div'), reglages: h('div'), evenements: h('div'), comptes: h('div'), sauvegardes: h('div'), annonce: h('div'), reset: h('div'),
  };

  // ------------------------------------------------------------ Santé du monde
  const sante = async () => {
    const s = await api.get('/api/admin/sante');
    vider(sections.sante,
      h('div', { class: 'chiffres' },
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Masse monétaire'), h('span', { class: 'grand' }, euros(s.masse))),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Écart comptable'), h('span', { class: `grand ${s.ecart === 0 ? 'hausse' : 'baisse'}` }, s.ecart === 0 ? '0 € ✔' : euros(s.ecart))),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Temps d\'un pas'), h('span', { class: 'grand' }, `${formater(s.pas.moyenMs)} ms`), h('span', { class: 'petit doux' }, ` max ${formater(s.pas.maxMs)} ms`)),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'État en mémoire'), h('span', { class: 'grand' }, octets(s.etatOctets))),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Base de données'), h('span', { class: 'grand' }, octets(s.baseOctets))),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Connectés'), h('span', { class: 'grand' }, String(s.connectes.length)), h('span', { class: 'petit doux' }, ` ${s.connectes.join(', ')}`)),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Joueurs · entreprises · concurrents'), h('span', { class: 'grand' }, `${s.compte.joueurs} · ${s.compte.entreprises} · ${s.compte.concurrents}`)),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Événements en cours'), h('span', { class: 'grand' }, String(s.evenementsEnCours))),
        h('div', { class: 'chiffre' }, h('span', { class: 'libelle' }, 'Partie'), h('span', { class: 'grand' }, `n°${s.partie}`))),
      h('p', { class: 'petit doux' }, `${s.pas.explication} Dernier pas : ${quand(s.dernierPas)}. Serveur démarré le ${quand(s.demarreLe)}.`,
        s.tempsSaute ? ` Temps sauté (serveur arrêté trop longtemps) : ${formater(s.tempsSaute / 3600000)} h.` : ''),
      replie('Sources et puits d\'argent (hier / aujourd\'hui)',
        tableau(['Catégorie', 'Type', { texte: 'Hier', classe: 'n' }, { texte: "Aujourd'hui", classe: 'n' }],
          s.hier.map((c, i) => h('tr', {}, td(c.nom), td(c.type), td(euros(c.montant), 'n'), td(euros(s.aujourdhui[i].montant), 'n'))))),
      s.physique ? replie('Monde physique : réseau électrique, convois des transporteurs, migration', h('div', {},
        s.physique.reseau ? h('p', {}, `Électricité : prix de gros ${euros(s.physique.reseau.prixGros)} / MWh, prix rendu ${euros(s.physique.reseau.prixDetail)} / MWh.`,
          s.physique.reseau.hier ? ` Hier : ${formater(Math.round(s.physique.reseau.hier.produit))} MWh produits, ${formater(Math.round(s.physique.reseau.hier.livre))} MWh livrés, ${formater(Math.round(s.physique.reseau.hier.pertes))} MWh de pertes, ${formater(Math.round(s.physique.reseau.hier.delestage))} MWh délestés.` : '') : null,
        h('p', {}, `Convois des transporteurs en route : ${s.physique.convoisEnRoute}. Lots des comptoirs de négoce ouverts sur la bourse de fret : ${s.physique.lotsOuverts}.`,
          s.physique.convoisHier ? ` Hier : ${s.physique.convoisHier.convois} convois, ${s.physique.convoisHier.vehicules} véhicules, ${s.physique.convoisHier.lots} lots.` : ''),
        s.physique.migrationP4 ? h('p', { class: 'petit' }, `Migration vers la v0.4 : ${s.physique.migrationP4.gardes} établissements gardés, ${s.physique.migrationP4.dissous} dissoutes, ${s.physique.migrationP4.crees} établissements créés `
          + `(trésorerie financée à ${Math.round(s.physique.migrationP4.facteurTresorerie * 100)} %), ${s.physique.migrationP4.stocksConfies} stocks confiés aux comptoirs de négoce, nouvelles villes : ${s.physique.migrationP4.nouvellesVilles.length}.`) : null)) : null,
      replie('Lignes en base', tableau(['Table', { texte: 'Lignes', classe: 'n' }], Object.entries(s.tables).map(([k, v]) => h('tr', {}, td(k), td(formater(v), 'n'))))),
      boutonAction('Actualiser', sante));
  };

  // ------------------------------------------------------------ Réglages en direct
  const reglages = async () => {
    const r = await api.get('/api/admin/reglages');
    vider(sections.reglages,
      h('p', { class: 'petit doux' }, 'Chaque changement est vérifié (bornes), noté dans l\'historique et réversible (bouton « Défaut »). Il s\'applique au prochain pas, sans redémarrer.'),
      h('div', { class: 'cartes' }, r.reglages.map((g) => {
        const champ = nombreInput(String(g.valeur), { min: String(g.min), max: String(g.max), step: String(g.pas), class: 'court', 'aria-label': g.nom });
        const motif = h('input', { placeholder: 'motif (facultatif)', maxlength: '200', class: 'motif' });
        return h('div', { class: `carte-site ${g.modifie ? 'en-valeur' : ''}` },
          h('strong', {}, g.nom), h('div', { class: 'petit doux' }, g.explication),
          h('div', { class: 'petit' }, `Défaut : ${formater(g.defaut)} ${g.unite} · bornes ${formater(g.min)} à ${formater(g.max)}`),
          h('div', { class: 'actions' }, champ, h('span', {}, g.unite), motif,
            boutonAction('Appliquer', async () => { if (await poster('/api/admin/reglages', { chemin: g.chemin, valeur: Number(champ.value), motif: motif.value }, 'Réglage appliqué.')) await reglages(); }, 'bouton mini'),
            g.modifie ? boutonAction('Défaut', async () => { if (await poster('/api/admin/reglages', { chemin: g.chemin, valeur: null, motif: motif.value || 'retour au défaut' }, 'Valeur par défaut rétablie.')) await reglages(); }) : null));
      })),
      replie('Historique des réglages',
        tableau(['Quand', 'Par', 'Réglage', { texte: 'Avant', classe: 'n' }, { texte: 'Après', classe: 'n' }, 'Motif'],
          r.historique.map((x) => h('tr', {}, td(quand(x.t), 'doux petit'), td(x.par || '—'), td(x.nom), td(`${formater(x.avant)} ${x.unite}`, 'n'), td(`${formater(x.apres)} ${x.unite}`, 'n'), td(x.motif || '', 'petit'))),
          'Aucun changement pour le moment.')));
  };

  // ------------------------------------------------------------ Événements
  const evenementsAdmin = async () => {
    const e = await api.get('/api/admin/evenements');
    const type = select(e.catalogue.map((c) => ({ id: c.id, nom: c.nom })));
    const ville = h('select', { 'aria-label': 'Ville' });
    const effets = h('p', { class: 'petit doux' });
    const majType = () => {
      const c = e.catalogue.find((x) => x.id === type.value);
      vider(ville, c.portee === 'monde' ? h('option', { value: '' }, 'Toute la France') : [h('option', { value: '' }, 'Au hasard'), c.villes.map((v) => h('option', { value: v.id }, v.nom))]);
      effets.textContent = `${c.effets} Durée habituelle : ${c.dureeH[0]} à ${c.dureeH[1]} h.`;
    };
    type.addEventListener('change', majType);
    majType();
    const duree = nombreInput('', { min: '1', max: '720', step: '1', class: 'court', placeholder: 'au hasard', 'aria-label': 'Durée (h)' });
    const dans = nombreInput('0', { min: '0', max: '720', step: '1', class: 'court', 'aria-label': 'Dans (h)' });
    const rumeur = h('input', { type: 'checkbox' });
    vider(sections.evenements,
      e.calme ? h('p', { class: 'alerte' }, 'Le monde est encore dans sa période calme : aucun événement aléatoire, mais vous pouvez en déclencher.') : null,
      h('div', { class: 'formulaire' },
        h('label', {}, 'Événement', type), effets, h('label', {}, 'Où', ville),
        h('label', {}, 'Durée (heures, vide = au hasard)', duree), h('label', {}, 'Commence dans (heures, 0 = tout de suite)', dans),
        h('label', { class: 'en-ligne' }, rumeur, ' Annoncer par une rumeur (si programmé plus tard)'),
        boutonAction('Déclencher / programmer', async () => {
          const corps = { type: type.value, ville: ville.value || null, dureeH: duree.value === '' ? null : Number(duree.value), dansH: Number(dans.value || 0), rumeur: rumeur.checked };
          if (await poster('/api/admin/evenements', corps, 'Événement créé.')) await evenementsAdmin();
        }, 'bouton')),
      h('h3', {}, 'Événements du monde'),
      tableau(['Événement', 'Où', 'Statut', 'Début', 'Fin', 'Origine', ''],
        e.liste.slice(0, 40).map((x) => h('tr', {},
          td(h('span', { title: `${x.cause}\n${x.effets}` }, x.nom)), td(x.villes.join(', ') || 'France'),
          td(`${x.statut}${x.vrai === false ? ' (rumeur fausse)' : ''}`), td(quand(x.debutT), 'petit'), td(quand(x.finT), 'petit'), td(x.origine, 'doux petit'),
          td(['rumeur', 'programme', 'actif'].includes(x.statut) ? boutonAction('Annuler', async () => {
            if (!confirm(`Annuler « ${x.nom} » ? Ses effets s'arrêtent tout de suite.`)) return;
            if (await poster('/api/admin/evenements/annuler', { id: x.id }, 'Événement annulé.')) await evenementsAdmin();
          }) : null))),
        'Aucun événement pour le moment.'));
  };

  // ------------------------------------------------------------ Comptes
  const comptes = async () => {
    const liste = await api.get('/api/admin/comptes');
    vider(sections.comptes, tableau(['Joueur', 'Inscrit', 'Dernière connexion', { texte: 'Patrimoine', classe: 'n' }, 'Rôle', ''],
      liste.map((c) => h('tr', {},
        td(h('span', {}, c.enLigne ? '🟢 ' : '', c.pseudo, c.suspendu ? h('span', { class: 'pastille ko' }, 'suspendu') : null)),
        td(quand(c.creeLe), 'petit doux'), td(quand(c.derniereConnexion), 'petit doux'), td(euros(c.patrimoine), 'n'),
        td(c.admin ? 'Admin' : 'Joueur'),
        td(h('span', { class: 'actions' },
          boutonAction('Nouveau mot de passe', async () => {
            if (!confirm(`Générer un nouveau mot de passe pour ${c.pseudo} ? Ses sessions seront fermées.`)) return;
            const r = await poster(`/api/admin/comptes/${c.id}/mot-de-passe`, {}, null);
            if (r) prompt(`Nouveau mot de passe de ${c.pseudo} (à lui transmettre en privé) :`, r.motDePasse);
          }),
          boutonAction(c.suspendu ? 'Réactiver' : 'Suspendre', async () => {
            if (!c.suspendu && !confirm(`Suspendre ${c.pseudo} ? Il ne pourra plus se connecter (ses entreprises continuent de tourner).`)) return;
            if (await poster(`/api/admin/comptes/${c.id}`, { suspendu: !c.suspendu }, 'Compte mis à jour.')) await comptes();
          }),
          boutonAction(c.admin ? 'Retirer admin' : 'Nommer admin', async () => {
            if (!confirm(c.admin ? `Retirer les droits d'administration à ${c.pseudo} ?` : `Nommer ${c.pseudo} administrateur ? Il aura les mêmes droits que vous.`)) return;
            if (await poster(`/api/admin/comptes/${c.id}`, { admin: !c.admin }, 'Compte mis à jour.')) await comptes();
          })))))));
  };

  // ------------------------------------------------------------ Sauvegardes
  const sauvegardes = async () => {
    const s = await api.get('/api/admin/sauvegardes');
    vider(sections.sauvegardes,
      h('div', { class: 'actions' },
        boutonAction('Sauvegarder maintenant', async () => { if (await poster('/api/admin/sauvegarde', {}, (r) => `Sauvegarde créée : ${r.fichier || 'ok'}`)) await sauvegardes(); }, 'bouton')),
      tableau(['Fichier', { texte: 'Taille', classe: 'n' }, ''],
        s.fichiers.map((f) => h('tr', {},
          td(f.nom, 'petit'), td(octets(f.octets), 'n'),
          td(h('span', { class: 'actions' },
            h('a', { class: 'bouton secondaire mini', href: `/api/admin/sauvegardes/fichier?nom=${encodeURIComponent(f.nom)}`, download: f.nom }, 'Télécharger'),
            boutonAction('Restaurer', async () => {
              if (!confirm(`Restaurer « ${f.nom} » ? Le monde actuel sera remplacé (une sauvegarde de l'état actuel est faite avant).`)) return;
              if (!confirm('Vraiment ? Tous les joueurs reviennent à cette date.')) return;
              await poster('/api/admin/sauvegardes/restaurer', { nom: f.nom }, 'Sauvegarde restaurée.');
            }))))),
        'Aucune sauvegarde.'),
      h('p', { class: 'petit doux' }, `Dossier : ${s.dossier}. Une sauvegarde automatique est faite chaque jour ; les plus anciennes sont effacées.`));
  };

  // ------------------------------------------------------------ Annonce
  const titre = h('input', { maxlength: '80', placeholder: 'Titre' });
  const texte = h('textarea', { rows: '3', maxlength: '1000', placeholder: 'Texte de l\'annonce' });
  vider(sections.annonce, h('div', { class: 'formulaire' }, h('label', {}, 'Titre', titre), h('label', {}, 'Texte', texte),
    boutonAction('Publier dans le journal', async () => {
      if (await poster('/api/admin/annonce', { titre: titre.value, texte: texte.value }, 'Annonce publiée.')) { titre.value = ''; texte.value = ''; }
    }, 'bouton')));

  // ------------------------------------------------------------ Remise à zéro
  const phrase = 'REMETTRE LE MONDE A ZERO';
  const conf = h('input', { placeholder: phrase, 'aria-label': 'Phrase de confirmation' });
  vider(sections.reset,
    h('p', {}, 'Repart d\'un monde neuf, avec les mêmes conditions de départ pour tous. Avant : sauvegarde automatique et palmarès archivé. Les comptes, les messages, le palmarès et vos réglages sont gardés.'),
    h('div', { class: 'formulaire' }, h('label', {}, `Recopiez « ${phrase} »`, conf),
      boutonAction('Remettre le monde à zéro', async () => {
        if (conf.value !== phrase) { notifier('La phrase ne correspond pas.', true); return; }
        if (!confirm('Dernière confirmation : toutes les entreprises, tous les stocks et tout l\'argent des joueurs disparaissent. Continuer ?')) return;
        await poster('/api/admin/reinitialiser', { confirmation: conf.value }, (r) => `Nouvelle partie n°${r.partie}.`);
      }, 'bouton vente')));

  vider(conteneur,
    h('div', { class: 'titre-page' }, h('h1', {}, 'Administration'), h('a', { href: '#/wiki/administrer-le-monde' }, 'Aide')),
    h('div', { class: 'admin' },
      h('section', { class: 'bloc' }, h('h2', {}, 'Santé du monde'), sections.sante),
      h('details', { class: 'bloc replie', open: true }, h('summary', {}, h('strong', {}, 'Événements')), sections.evenements),
      h('details', { class: 'bloc replie' }, h('summary', {}, h('strong', {}, 'Réglages en direct')), sections.reglages),
      h('details', { class: 'bloc replie' }, h('summary', {}, h('strong', {}, 'Comptes')), sections.comptes),
      h('details', { class: 'bloc replie' }, h('summary', {}, h('strong', {}, 'Sauvegardes')), sections.sauvegardes),
      h('details', { class: 'bloc replie' }, h('summary', {}, h('strong', {}, 'Annonce à tous les joueurs')), sections.annonce),
      h('details', { class: 'bloc replie danger' }, h('summary', {}, h('strong', {}, '⚠ Remise à zéro du monde')), sections.reset)));
  await Promise.all([sante(), reglages(), evenementsAdmin(), comptes(), sauvegardes()]);
  return null;
}
