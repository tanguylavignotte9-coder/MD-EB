'use strict';
/*
 * Le wiki du jeu.
 *
 * Deux sortes de pages :
 *   - les pages rédigées à la main : fichiers Markdown de docs/wiki/ (le nom du fichier
 *     donne l'identifiant de la page, le premier titre « # » donne son titre) ;
 *   - les pages générées automatiquement depuis les fichiers de règles : une fiche par ville,
 *     par produit, par recette, par type de site, par véhicule et par type d'événement, les
 *     saisons, plus la liste des paramètres. Elles sont donc toujours à jour.
 *
 * Toutes les pages sont chargées une fois au démarrage, en mémoire. Aucune requête ne peut
 * lire un fichier du disque : on ne sert que ce qui est dans cette liste.
 *
 * Liens entre pages : [texte](wiki:identifiant), par exemple [Paris](wiki:villes/paris).
 */
const fs = require('node:fs');
const path = require('node:path');
const { versHtml } = require('./markdown');
const { decrireEffets, villesPossibles } = require('./moteur/evenements');

const DOSSIER_WIKI = path.join(__dirname, '..', 'docs', 'wiki');

const sansAccents = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const eur = (c) => `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const nb = (x, d = 0) => x.toLocaleString('fr-FR', { maximumFractionDigits: d });

const NOMS_TAGS = { cereales: 'terres à blé', bois: 'massif forestier', port: 'port pétrolier', raffinerie: 'raffinerie' };

function pagesVilles(r) {
  const pages = [];
  const index = ['# Les villes', '', 'Le monde de MD$EB compte les villes suivantes. Cliquez sur une ville pour sa fiche complète.', '',
    '| Ville | Habitants | Atouts |', '|---|---|---|'];
  for (const v of r.villes) {
    index.push(`| [${v.nom}](wiki:villes/${v.id}) | ${nb(v.population)} | ${v.tags.map((t) => NOMS_TAGS[t] || t).join(', ') || '—'} |`);
    const md = [`# ${v.nom}`, '', v.description || '', '',
      `- **Habitants** : ${nb(v.population)} (population municipale arrondie)`,
      `- **Niveau de revenu** : ${v.revenuRelatif} × la moyenne`,
      `- **Atouts géographiques** : ${v.tags.map((t) => NOMS_TAGS[t] || t).join(', ') || 'aucun'}`,
      `- **Coordonnées** : ${v.lat.toFixed(2)}° N, ${v.lon.toFixed(2)}° ${v.lon >= 0 ? 'E' : 'O'}`,
      '', `[Voir la ville sur la carte](#/carte/${v.id})`, '',
      '## Ce que consomment les habitants (par jour)', '', '| Produit | Besoin par habitant | Besoin de la ville |', '|---|---|---|'];
    for (const id of r.produitsConsommes) {
      const p = r.ressourceParId[id];
      md.push(`| [${p.nom}](wiki:ressources/${id}) | ${p.consommation.besoinParHabitantJour} ${p.symbole} | ${nb(v.population * p.consommation.besoinParHabitantJour)} ${p.symbole} |`);
    }
    md.push('', '## Producteurs présents', '', 'Un producteur PNJ par produit. Sa capacité est dimensionnée sur la demande de la ville.', '',
      '| Producteur | Recette | Demande moyenne / jour | Prix de départ |', '|---|---|---|---|');
    for (const def of r.producteursParVille[v.id]) {
      const p = r.ressourceParId[def.produit];
      md.push(`| ${def.nom} | [${r.recetteParId[def.recette].nom}](wiki:recettes/${def.recette}) | ${nb(def.demandeJour)} ${p.symbole} | ${eur(r.prixDepart[v.id][def.produit])} / ${p.symbole} |`);
    }
    md.push('', 'Le « prix de départ » ne sert qu\'à amorcer les marchés à la création du monde : ensuite, les prix naissent des ordres.');
    const transports = r.producteursParVille[v.id].filter((d) => d.transport && d.transport.km > 0);
    if (transports.length) {
      md.push('', '## Approvisionnements extérieurs', '');
      for (const d of transports) {
        md.push(`- ${r.ressourceParId[d.produit].nom} : depuis ${r.villeParId[d.transport.ville].nom} (${d.transport.km} km, ${d.transport.mode}) — transport ${eur(d.transport.coutUnitaire)} par ${r.ressourceParId[d.produit].symbole}`);
      }
    }
    md.push('', '## Distances routières', '', '| Vers | Distance |', '|---|---|');
    for (const autre of [...r.villes].filter((x) => x.id !== v.id).sort((a, b) => r.distances[v.id][a.id] - r.distances[v.id][b.id])) {
      md.push(`| [${autre.nom}](wiki:villes/${autre.id}) | ${r.distances[v.id][autre.id]} km |`);
    }
    md.push('', '## Marchés', '', r.ressources.map((p) => `[${p.nom}](#/marches/${v.id}/${p.id})`).join(' · '));
    pages.push({ id: `villes/${v.id}`, titre: v.nom, categorie: 'Villes', md: md.join('\n') });
  }
  pages.push({ id: 'villes', titre: 'Les villes', categorie: 'Index', md: index.join('\n') });
  return pages;
}

function pagesRessources(r) {
  const pages = [];
  const index = ['# Les produits', '', 'Trois filières qui se croisent : céréales → farine → pain ; bois → planches → meubles ; pétrole → carburant. Le carburant fait tourner les fermes et les exploitations forestières.', '',
    '| Produit | Unité | Catégorie |', '|---|---|---|'];
  const cat = { brute: 'matière première', intermediaire: 'produit intermédiaire', finale: 'produit de consommation' };
  for (const p of r.ressources) {
    index.push(`| [${p.nom}](wiki:ressources/${p.id}) | ${p.unite} (${p.symbole}) | ${cat[p.categorie] || p.categorie} |`);
    const md = [`# ${p.nom}`, '', p.description || '', '', `- **Unité** : ${p.unite} (symbole « ${p.symbole} »)`, `- **Catégorie** : ${cat[p.categorie] || p.categorie}`];
    const producteurs = r.recettes.filter((x) => x.sortie === p.id);
    md.push('', '## Comment on l\'obtient', '');
    for (const rec of producteurs) {
      const villes = r.villes.filter((v) => r.producteursParVille[v.id].some((d) => d.recette === rec.id)).map((v) => v.nom);
      md.push(`- [${rec.nom}](wiki:recettes/${rec.id}) — ${villes.join(', ') || 'nulle part'}`);
    }
    const usages = r.recettes.filter((x) => x.entrees[p.id]);
    if (usages.length) {
      md.push('', '## À quoi ça sert', '');
      for (const rec of usages) md.push(`- Intrant de la recette [${rec.nom}](wiki:recettes/${rec.id}) : ${rec.entrees[p.id]} ${p.symbole} par ${r.ressourceParId[rec.sortie].symbole} de ${r.ressourceParId[rec.sortie].nom.toLowerCase()}`);
    }
    const c = p.consommation;
    if (c) {
      md.push('', '## Consommation des habitants', '',
        `- Besoin : **${c.besoinParHabitantJour} ${p.symbole} par habitant et par jour**`,
        `- Valeur perçue (prix jugé « normal » par un habitant au pouvoir d'achat moyen) : **${eur(c.valeurPercue)}** / ${p.symbole}`, '',
        'Le besoin de chaque pas est réparti en tranches :', '', '| Part du besoin | Prix maximum |', '|---|---|');
      for (const tr of c.tranches) md.push(`| ${nb(tr.part * 100)} % | ${tr.prix} × valeur perçue × pouvoir d'achat = ${eur(c.valeurPercue * tr.prix)} au pouvoir d'achat 1 |`);
      md.push('', `Profil horaire : « ${c.profilHoraire} », profil de la semaine : « ${c.profilHebdo} » (voir [La population](wiki:la-population)).`);
    }
    md.push('', '## Prix de départ par ville', '', '| Ville | Prix de départ |', '|---|---|');
    for (const v of r.villes) if (r.prixDepart[v.id][p.id]) md.push(`| [${v.nom}](wiki:villes/${v.id}) | ${eur(r.prixDepart[v.id][p.id])} / ${p.symbole} |`);
    md.push('', 'Ces prix servent seulement à amorcer les marchés. Les prix réels sont sur les [marchés](#/marches).');
    pages.push({ id: `ressources/${p.id}`, titre: p.nom, categorie: 'Produits', md: md.join('\n') });
  }
  pages.push({ id: 'ressources', titre: 'Les produits', categorie: 'Index', md: index.join('\n') });
  return pages;
}

function pagesRecettes(r) {
  const pages = [];
  const index = ['# Les recettes', '', 'Chaque recette est exploitée par un producteur PNJ dans les villes où elle est implantée.', '', '| Recette | Produit | Exploitant |', '|---|---|---|'];
  for (const rec of r.recettes) {
    const sortie = r.ressourceParId[rec.sortie];
    index.push(`| [${rec.nom}](wiki:recettes/${rec.id}) | ${sortie.nom} | ${rec.agent} |`);
    const md = [`# ${rec.nom}`, '', rec.description || '', '', `- **Exploitant** : ${rec.agent}`, `- **Produit** : 1 ${sortie.symbole} de [${sortie.nom}](wiki:ressources/${sortie.id})`];
    const entrees = Object.entries(rec.entrees);
    if (entrees.length) md.push(`- **Intrants par unité produite** : ${entrees.map(([e, q]) => `${q} ${r.ressourceParId[e].symbole} de [${r.ressourceParId[e].nom}](wiki:ressources/${e})`).join(', ')}`);
    if (rec.salaireParUnite) md.push(`- **Salaires** : ${eur(rec.salaireParUnite)} par ${sortie.symbole} (versés aux habitants de la ville)`);
    if (rec.coutExterne) md.push(`- **Achat hors simulation** : ${eur(rec.coutExterne)} par ${sortie.symbole}${rec.indiceCours ? ` × cours mondial « ${rec.indiceCours} »` : ''} (argent qui sort de l'économie)`);
    if (rec.transport) md.push(`- **Transport** : ${rec.transport.coutParKm} centime(s) par ${sortie.symbole} et par km (${rec.transport.mode}), depuis la ville la plus proche ayant l'atout « ${NOMS_TAGS[rec.transport.depuis] || rec.transport.depuis} »`);
    if (rec.taxeParUnite) md.push(`- **${rec.nomTaxe || 'Taxe'}** : ${eur(rec.taxeParUnite)} par ${sortie.symbole} (argent détruit)`);
    const imp = rec.implantation;
    md.push(`- **Implantation** : ${imp.si ? `villes ayant l'atout « ${NOMS_TAGS[imp.si] || imp.si} »` : imp.sauf ? `villes SANS l'atout « ${NOMS_TAGS[imp.sauf] || imp.sauf} »` : 'toutes les villes'}`);
    md.push('', '## Coût de revient de départ par ville', '', '| Ville | Coût + marge au départ |', '|---|---|');
    for (const v of r.villes) {
      if (r.producteursParVille[v.id].some((d) => d.recette === rec.id)) md.push(`| [${v.nom}](wiki:villes/${v.id}) | ${eur(r.prixDepart[v.id][rec.sortie])} / ${sortie.symbole} |`);
    }
    const sitesJoueurs = r.sites.filter((x) => x.recette === rec.id);
    if (sitesJoueurs.length) md.push('', `**Pour les joueurs** : cette recette s'exploite dans un site de type ${sitesJoueurs.map((x) => `[${x.nom}](wiki:sites/${x.id})`).join(', ')} (main-d'œuvre et énergie propres au site).`);
    md.push('', 'Le coût de revient réel évolue avec le prix payé pour les intrants : survolez le coût d\'un producteur sur un marché pour le détail.');
    pages.push({ id: `recettes/${rec.id}`, titre: rec.nom, categorie: 'Recettes', md: md.join('\n') });
  }
  pages.push({ id: 'recettes', titre: 'Les recettes', categorie: 'Index', md: index.join('\n') });
  return pages;
}

const NOMS_CATEGORIES_SITES = { production: 'Production', stockage: 'Stockage', depot: 'Dépôt de véhicules' };

// Une fiche par type de site qu'un joueur peut aménager.
function pagesSites(r) {
  const P = r.parametres.entreprises;
  const pages = [];
  const index = ['# Les sites', '', "Ce qu'une entreprise peut aménager sur un emplacement acheté ou loué (voir [L'immobilier](wiki:l-immobilier)).", '',
    '| Site | Catégorie | Emplacement | Travaux |', '|---|---|---|---|'];
  for (const s of r.sites) {
    index.push(`| [${s.nom}](wiki:sites/${s.id}) | ${NOMS_CATEGORIES_SITES[s.categorie]} | ${r.immobilier.emplacements[s.emplacement].nom} | ${eur(s.construction.cout)}, ${s.construction.heures} h |`);
    const md = [`# ${s.nom}`, '', s.description || '', '',
      `- **Catégorie** : ${NOMS_CATEGORIES_SITES[s.categorie]}`,
      `- **Emplacement nécessaire** : ${r.immobilier.emplacements[s.emplacement].nom.toLowerCase()} (${r.immobilier.emplacements[s.emplacement].description.toLowerCase()})`,
      `- **Implantation** : ${s.implantation && s.implantation.si ? `seulement dans les villes ayant l'atout « ${NOMS_TAGS[s.implantation.si] || s.implantation.si} » (${r.villes.filter((v) => v.tags.includes(s.implantation.si)).map((v) => `[${v.nom}](wiki:villes/${v.id})`).join(', ')})` : 'toutes les villes'}`,
      `- **Travaux** : ${eur(s.construction.cout)}, durée ${s.construction.heures} h (temps réel), amortis sur ${s.amortissementAns} ans (${eur(s.construction.cout / (s.amortissementAns * 365))} par jour)`,
      `- **Volume de stockage** : ${nb(s.stockageM3)} m³`,
      `- **Effectif maximum** : ${s.employesMax} employé(s) à ${eur(P.salaireJourEmploye)} par jour, soit ${eur(s.employesMax * P.salaireJourEmploye)} par jour à plein effectif`];
    if (s.coutStockageM3Jour) md.push(`- **Énergie du stockage** : ${eur(s.coutStockageM3Jour)} par m³ occupé et par jour`);
    if (s.reductionEntretien) md.push(`- **Atelier** : entretien des véhicules −${nb(s.reductionEntretien * 100)} % pour les départs de cette ville ; les véhicules y font le plein en priorité`);
    if (s.recette) {
      const rec = r.recetteParId[s.recette];
      const out = r.ressourceParId[rec.sortie];
      md.push('', '## Production', '',
        `- **Recette** : [${rec.nom}](wiki:recettes/${rec.id})`,
        `- **Capacité à plein effectif** : ${nb(s.capaciteJour)} ${out.symbole} de [${out.nom.toLowerCase()}](wiki:ressources/${out.id}) par jour (proportionnelle au nombre d'employés)`,
        `- **Énergie** : ${eur(s.energieParUnite)} par ${out.symbole}`,
        `- **Salaires à plein effectif** : ${eur((s.employesMax * P.salaireJourEmploye) / s.capaciteJour)} par ${out.symbole}`);
      for (const [e, q] of Object.entries(rec.entrees)) md.push(`- **Intrant** : ${q} ${r.ressourceParId[e].symbole} de [${r.ressourceParId[e].nom.toLowerCase()}](wiki:ressources/${e}) par ${out.symbole}, soit ${nb(q * s.capaciteJour, 1)} ${r.ressourceParId[e].symbole} par jour à pleine capacité`);
      if (rec.coutExterne) md.push(`- **Achat hors simulation** : ${eur(rec.coutExterne)} par ${out.symbole}${rec.indiceCours ? ` × cours mondial` : ''}`);
      if (rec.taxeParUnite) md.push(`- **${rec.nomTaxe || 'Taxe'}** : ${eur(rec.taxeParUnite)} par ${out.symbole}`);
      md.push('', 'Les intrants doivent se trouver physiquement dans le site : achetez-les sur le marché de la ville en choisissant ce site comme lieu de livraison, ou faites-les venir par camion. Voir [Produire](wiki:produire).');
    }
    pages.push({ id: `sites/${s.id}`, titre: s.nom, categorie: 'Sites', md: md.join('\n') });
  }
  pages.push({ id: 'sites', titre: 'Les sites', categorie: 'Index', md: index.join('\n') });
  return pages;
}

function pagesVehicules(r) {
  const T = r.parametres.transport;
  const pages = [];
  const index = ['# Les véhicules', '', 'Achetés ou loués, ils transportent la marchandise de ville en ville (voir [Le transport](wiki:le-transport)).', '',
    '| Véhicule | Charge | Volume | Vitesse | Achat | Location |', '|---|---|---|---|---|---|'];
  for (const v of r.vehicules) {
    index.push(`| [${v.nom}](wiki:vehicules/${v.id}) | ${nb(v.chargeT, 1)} t | ${v.volumeM3} m³ | ${v.vitesseKmH} km/h | ${eur(v.prixAchat)} | ${eur(v.locationJour)} / jour |`);
    const km = 465; // Paris – Lyon, pour un exemple concret
    const c = km / v.vitesseKmH;
    const repos = Math.floor(c / T.conduiteMaxJourH);
    const pauses = Math.max(0, Math.floor(c / T.conduiteAvantPauseH) - repos);
    const md = [`# ${v.nom}`, '', v.description || '', '',
      `- **Charge utile** : ${nb(v.chargeT, 1)} t — **volume utile** : ${v.volumeM3} m³`,
      `- **Marchandises** : ${v.citerne ? 'liquides uniquement (pétrole, carburant)' : 'tout sauf les liquides'}`,
      `- **Vitesse moyenne** : ${v.vitesseKmH} km/h`,
      `- **Consommation** : ${v.consoHL100} hL de carburant aux 100 km (jusqu'à +${nb(T.penaliteUsureConso * 100)} % s'il est usé)`,
      `- **Achat** : ${eur(v.prixAchat)}, amorti sur ${v.amortissementAns} ans (${eur(v.prixAchat / (v.amortissementAns * 365))} par jour) — **location** : ${eur(v.locationJour)} par jour`,
      `- **Chauffeur** : ${eur(v.chauffeurJour)} par jour, versés aux habitants de la ville de rattachement`,
      `- **Entretien** : ${eur(v.entretienKm)} par km ; révision tous les ${nb(v.kmRevision)} km (${eur(v.coutRevision)}, ${v.heuresRevision} h d'immobilisation)`,
      '', '## Exemple : Paris → Lyon (465 km)', '',
      `- Conduite : ${nb(c, 2)} h${pauses ? `, ${pauses} pause(s) de ${nb(T.pauseH * 60)} min` : ''}${repos ? `, ${repos} repos de ${T.reposH} h` : ''}`,
      `- Carburant : ${nb((km * v.consoHL100) / 100, 2)} hL ; entretien : ${eur(km * v.entretienKm)}`,
      '', 'Durée et coût exacts de chaque trajet : touchez « Estimer » dans l\'écran Logistique.'];
    pages.push({ id: `vehicules/${v.id}`, titre: v.nom, categorie: 'Véhicules', md: md.join('\n') });
  }
  pages.push({ id: 'vehicules', titre: 'Les véhicules', categorie: 'Index', md: index.join('\n') });
  return pages;
}

function pageParametres(r) {
  const P = r.parametres;
  const md = ['# Les paramètres de l\'économie', '', 'Ces valeurs viennent du fichier `regles/parametres.json`. L\'administrateur peut en modifier certaines en direct (écran Administration, voir [Administrer le monde](wiki:administrer-le-monde)) ; les autres se changent serveur arrêté.', '',
    '## Le temps', '', `- Fuseau : ${P.temps.fuseau}`, `- Pas de simulation : ${P.temps.pasMinutes} minutes`, `- Rattrapage maximal après une coupure : ${P.temps.rattrapageMaxJours} jours`, '',
    '## L\'argent', '',
    `- Capital de départ d'un joueur : ${eur(P.argent.capitalDepartJoueur)}`,
    `- Taxe sur les transactions : ${nb(P.argent.taxeTransaction * 100, 2)} % (payée par l'acheteur ET par le vendeur)`,
    `- Revenus extérieurs : ${eur(P.argent.revenuExterieurParHabitantJour)} par habitant et par jour (× niveau de revenu de la ville)`,
    `- Épargne de référence : ${eur(P.argent.epargneReferenceParHabitant)} par habitant (× niveau de revenu)`,
    `- Dépense de l'épargne excédentaire : ${nb(P.argent.tauxDepenseHorsFilieresParJour * 100)} % par jour (en continu)`,
    `- Pouvoir d'achat : entre ${P.argent.pouvoirAchatMin} et ${P.argent.pouvoirAchatMax}`, '',
    '## Les producteurs PNJ', '',
    `- Marge visée : ${nb(P.producteurs.margeCible * 100)} %`,
    `- Capacité : ${P.producteurs.facteurCapacite} × la demande moyenne de la ville`,
    `- Stock visé : ${P.producteurs.stockCibleHeures} h de demande moyenne ; intrants : ${P.producteurs.intrantsCibleHeures} h`,
    `- Sensibilité du prix au stock : ±${nb(P.producteurs.sensibilitePrixStock * 100)} %`,
    `- Prix toujours entre ${P.producteurs.plancherPrix} et ${P.producteurs.plafondPrix} fois le coût de revient`,
    `- Trésorerie visée : ${P.producteurs.tresorerieJours} jours de coûts à pleine capacité`, '',
    '## Les joueurs', '',
    `- Ville de départ par défaut : ${r.villeParId[P.joueurs.villeDepartDefaut].nom}`,
    '- Pas de stock de départ : toute marchandise doit être achetée, puis rangée dans un site ou un véhicule.',
    `- Capital de départ : ${eur(P.argent.capitalDepartJoueur)} (l'administrateur peut l'ajuster en cours de partie ; tous les joueurs reçoivent alors le même montant)`, '',
    '## Les entreprises', '',
    `- Au plus ${P.entreprises.nombreMaxParJoueur} entreprises par joueur, capital minimum ${eur(P.entreprises.capitalMinimum)}`,
    `- Découvert autorisé : ${nb(P.entreprises.decouvertPartCapital * 100)} % du capital apporté, au plus ${eur(P.entreprises.decouvertPlafond)}, intérêts ${nb(P.entreprises.tauxDecouvertAn * 100)} % par an`,
    `- Ventes forcées après ${P.entreprises.heuresAvantVentesForcees} h de cessation d'activité`,
    `- Salaire d'un employé ou d'un manutentionnaire : ${eur(P.entreprises.salaireJourEmploye)} par jour (charges comprises)`,
    `- Main-d'œuvre disponible : ${nb(P.entreprises.partPopulationEmployable * 100, 1)} % des habitants de chaque ville`,
    `- Manutention (charger, décharger, transférer) : ${eur(P.entreprises.manutentionParTonne)} par tonne`,
    `- Anti-accaparement : un joueur (toutes ses entreprises ensemble) achète au plus ${nb(P.entreprises.antiAccaparementPartDemande * 100)} % de la demande quotidienne d'un produit dans une ville (au moins ${P.entreprises.antiAccaparementPlancher} unités) par jour`, '',
    '## Le transport', '',
    `- Pause de ${nb(P.transport.pauseH * 60)} min toutes les ${nb(P.transport.conduiteAvantPauseH, 1)} h de conduite`,
    `- Au plus ${P.transport.conduiteMaxJourH} h de conduite par jour, puis ${P.transport.reposH} h de repos`,
    `- Surconsommation d'un véhicule usé : jusqu'à ${nb(P.transport.penaliteUsureConso * 100)} %`, '',
    'Voir aussi : [L\'argent : sources et puits](wiki:argent-sources-puits).', '',
    // Référence complète, générée : TOUTES les valeurs de regles/parametres.json, section par
    // section, avec leur commentaire. Aucune limite du jeu ne peut donc rester invisible.
    '## Toutes les valeurs (référence)', '',
    'Les montants sont en centimes, les parts en fraction (0,3 = 30 %), les durées dans l\'unité indiquée par le nom (H = heures, Jours = jours).'];
  for (const [section, valeurs] of Object.entries(P)) {
    if (!valeurs || typeof valeurs !== 'object') continue;
    md.push('', `### ${section}`, '');
    if (valeurs._commentaire) md.push(valeurs._commentaire, '');
    md.push('| Paramètre | Valeur |', '|---|---|');
    for (const [cle, v] of Object.entries(valeurs)) {
      if (cle.startsWith('_')) continue;
      const texte = Array.isArray(v) ? v.join(' ; ') : typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v);
      md.push(`| ${cle} | ${texte.replace(/\|/g, '/')} |`);
    }
  }
  return { id: 'parametres', titre: 'Les paramètres de l\'économie', categorie: 'Index', md: md.join('\n') };
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const pc = (f) => `${f >= 1 ? '+' : '−'}${nb(Math.abs(f - 1) * 100)} %`;

// Une fiche par type d'événement (regles/evenements.json) + l'index.
function pagesEvenements(r) {
  const P = r.parametres.evenements;
  const pages = [];
  const index = ['# Le catalogue des événements', '', `Tous les événements qui peuvent survenir dans le monde (voir [Les événements](wiki:les-evenements)). Probabilités multipliées par la fréquence réglée par l'administrateur (actuellement × ${nb(P.frequence, 2)}).`, '',
    '| Événement | Où | Durée | Probabilité par jour | Effets |', '|---|---|---|---|---|'];
  for (const e of r.evenements) {
    const villes = villesPossibles(r, e);
    const ou = e.portee === 'monde' ? 'toute la France' : 'une ville';
    const effets = decrireEffets(r, e).replace(/^Effets : /, '').replace(/\.$/, '');
    index.push(`| [${e.nom}](wiki:evenements/${e.id}) | ${ou} | ${e.dureeH[0]} à ${e.dureeH[1]} h | ${nb(e.probaJour * P.frequence * 100, 1)} % | ${effets} |`);
    const md = [`# ${e.nom}`, '', '## Les causes possibles', '', ...e.causes.map((c) => `- ${c.replace(/\{ville\}/g, 'la ville')}`), '',
      '## Où et quand', '',
      `- **Portée** : ${e.portee === 'monde' ? 'toute la France' : `une seule ville, tirée au sort parmi : ${villes.map((v) => `[${v.nom}](wiki:villes/${v.id})`).join(', ')}`}`,
      `- **Durée** : de ${e.dureeH[0]} à ${e.dureeH[1]} heures`,
      `- **Saison** : ${e.mois ? e.mois.map((m) => MOIS[m - 1]).join(', ') : 'toute l\'année'}`,
      `- **Probabilité** : ${nb(e.probaJour * 100, 1)} % par jour (× ${nb(P.frequence, 2)}, la fréquence réglée par l'administrateur au démarrage du serveur), jamais pendant les ${P.joursCalmeDebut} premiers jours d'un monde neuf, au plus ${P.maxSimultanes} événements à la fois`,
      '', '## Les effets chiffrés', ''];
    for (const x of e.effets) {
      if (x.type === 'production') md.push(`- **Production** de [${r.ressourceParId[x.produit].nom.toLowerCase()}](wiki:ressources/${x.produit}) ${pc(x.facteur)} : les producteurs (PNJ et joueurs) de la zone produisent moins (ou plus) par heure.`);
      else if (x.type === 'cout') md.push(`- **Coût de revient** (recette [${r.recetteParId[x.recette].nom.toLowerCase()}](wiki:recettes/${x.recette})) ${pc(x.facteur)} pour les producteurs PNJ (salaires et achats hors simulation) : leurs prix suivent.`);
      else if (x.type === 'cours') md.push(`- **Cours mondial** « ${x.cours} » ${pc(x.facteur)} : tout ce qui en dépend (importations, raffinage) devient plus cher (ou moins cher).`);
      else if (x.type === 'demande') md.push(`- **Demande des habitants** en [${r.ressourceParId[x.produit].nom.toLowerCase()}](wiki:ressources/${x.produit}) ${pc(x.facteur)}.`);
      else if (x.type === 'transport') md.push(`- **Tarifs du transport** ${pc(x.facteur)} : offres de fret mieux payées, acheminements des PNJ plus chers.`);
      else if (x.type === 'concurrent') md.push('- **Un concurrent PNJ s\'installe** dans la ville, si un emplacement et un marché lui conviennent (voir [Les concurrents](wiki:les-concurrents)).');
    }
    md.push('', 'Les effets s\'appliquent dès le début de l\'événement et cessent à sa fin ; les prix, eux, réagissent avec un peu de retard (les stocks amortissent le choc). Toute infobulle de prix touchée par un événement le mentionne.');
    if (e.rumeur) {
      md.push('', '## La rumeur', '',
        `- **${nb(e.rumeur.probabilite * 100)} %** des fois, l'événement est précédé d'une rumeur dans le journal, **${e.rumeur.avanceH[0]} à ${e.rumeur.avanceH[1]} heures** à l'avance : « ${e.rumeur.texte.replace(/\{ville\}/g, 'la ville')} »`,
        e.rumeur.fiabilite >= 1 ? '- **Fiabilité : 100 %** : cette rumeur dit toujours vrai.'
          : `- **Fiabilité : ${nb(e.rumeur.fiabilite * 100)} %**. Une fois sur ${nb(1 / (1 - e.rumeur.fiabilite), 1)} environ, la rumeur est démentie et rien ne se passe.`,
        '', 'C\'est le terrain de jeu du spéculateur : acheter sur la rumeur, avant que les prix ne bougent, et revendre pendant la crise. Voir [La spéculation](wiki:la-speculation).');
    } else {
      md.push('', '## La rumeur', '', 'Aucune : cet événement arrive sans prévenir.');
    }
    pages.push({ id: `evenements/${e.id}`, titre: e.nom, categorie: 'Événements', md: md.join('\n') });
  }
  pages.push({ id: 'evenements', titre: 'Le catalogue des événements', categorie: 'Index', md: index.join('\n') });
  return pages;
}

// Les saisons (regles/saisons.json).
function pageSaisons(r) {
  const S = r.saisons;
  const ligneMois = (nom, f) => `| ${nom} | ${f.map((x) => (x === 1 ? '·' : pc(x))).join(' | ')} |`;
  const entete = `| | ${MOIS.map((m) => m.slice(0, 4)).join(' | ')} |`;
  const sep = `|---|${MOIS.map(() => '---').join('|')}|`;
  const md = ['# Les saisons', '',
    'Le monde suit le calendrier réel (heure de Paris). Certaines choses changent avec les mois, toujours de la même façon d\'une année à l\'autre : c\'est prévisible, donc exploitable. Les valeurs sont interpolées jour par jour (pas de saut brutal au 1er du mois). « · » = pas d\'effet.', '',
    '## Coût de production des producteurs PNJ', '',
    'Il multiplie le coût de revient des producteurs PNJ (salaires et achats hors simulation) ; leurs prix suivent. Les céréales coûtent moins cher juste après la moisson (juillet-août) et de plus en plus cher jusqu\'au printemps, quand les silos se vident ; le bois est plus difficile à exploiter l\'hiver.', '',
    entete, sep, ...Object.entries(S.cout).map(([rec, f]) => ligneMois(`[${r.recetteParId[rec].nom}](wiki:recettes/${rec})`, f)), '',
    '## Demande des habitants', '',
    'Elle multiplie la consommation : plus de carburant l\'hiver (chauffage au fioul) et pendant les vacances d\'été, soldes de meubles en janvier, un peu moins de pain en août.', '',
    entete, sep, ...Object.entries(S.demande).map(([p, f]) => ligneMois(`[${r.ressourceParId[p].nom}](wiki:ressources/${p})`, f)), '',
    '## Comment en profiter ?', '',
    '- Le **spéculateur** patient achète les céréales après la moisson et les revend au printemps (en payant le stockage entre les deux).',
    '- Le **producteur** ajuste ses effectifs et ses stocks à la saison qui vient.',
    '- Les infobulles de prix indiquent la part de la saison dans le prix du moment.', '',
    'Voir aussi : [Les événements](wiki:les-evenements), [La spéculation](wiki:la-speculation).'];
  return { id: 'les-saisons', titre: 'Les saisons', categorie: 'Le monde vivant', md: md.join('\n') };
}

// Pages rédigées rangées ailleurs que dans « Guide ».
const CATEGORIES_GUIDE = {
  'les-evenements': 'Le monde vivant', 'les-concurrents': 'Le monde vivant', 'la-speculation': 'Le monde vivant',
  'la-faillite': 'Le monde vivant', 'revendre-ses-biens': 'Le monde vivant', 'le-classement': 'Le monde vivant',
  'la-messagerie': 'Le monde vivant', nouveautes: 'Le monde vivant', 'administrer-le-monde': 'Administration',
};

/*
 * Dans les pages rédigées, {{chemin}} est remplacé par la valeur du paramètre (regles/parametres.json,
 * réglages de l'administrateur compris) : les chiffres du wiki ne peuvent pas être faux.
 *   {{faillite.heuresAvantLiquidation}} → 120   {{pct:revente.decoteVehiculePnj}} → 30 %
 *   {{eur:entreprises.capitalMinimum}} → 1 000,00 €
 * Un chemin inconnu arrête le démarrage (et fait échouer les tests) : pas de faute silencieuse.
 */
function remplacerParametres(md, parametres, fichier) {
  return md.replace(/\{\{(?:(pct|eur):)?([a-zA-Z0-9_.]+)\}\}/g, (tout, format, chemin) => {
    const v = chemin.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), parametres);
    if (typeof v !== 'number') throw new Error(`Wiki ${fichier} : paramètre inconnu {{${chemin}}}`);
    if (format === 'pct') return `${nb(v * 100, 1)} %`;
    if (format === 'eur') return eur(v);
    return nb(v, 2);
  });
}

class Wiki {
  constructor(regles, dossier = DOSSIER_WIKI) {
    this.pages = new Map();
    for (const nom of fs.readdirSync(dossier).filter((f) => f.endsWith('.md')).sort()) {
      const id = nom.slice(0, -3);
      if (!/^[a-z0-9-]+$/.test(id)) continue;
      const md = remplacerParametres(fs.readFileSync(path.join(dossier, nom), 'utf8'), regles.parametres, nom);
      const titre = (/^#\s+(.+)$/m.exec(md) || [null, id])[1].trim();
      this.ajouter({ id, titre, categorie: CATEGORIES_GUIDE[id] || 'Guide', md });
    }
    for (const p of [...pagesVilles(regles), ...pagesRessources(regles), ...pagesRecettes(regles), ...pagesSites(regles), ...pagesVehicules(regles),
      ...pagesEvenements(regles), pageSaisons(regles), pageParametres(regles)]) this.ajouter(p);
  }

  ajouter(p) {
    p.html = versHtml(p.md);
    p.texte = sansAccents(`${p.titre}\n${p.md}`);
    this.pages.set(p.id, p);
  }

  index() {
    const ordreGuide = ['nouveautes', 'bienvenue', 'ma-premiere-semaine', 'lire-une-infobulle', 'le-temps', 'marches-et-carnet', 'origine-des-prix', 'la-population', 'argent-sources-puits', 'patrimoine-et-compte',
      'les-evenements', 'les-saisons', 'les-concurrents', 'la-speculation', 'revendre-ses-biens', 'la-faillite', 'le-classement', 'la-messagerie',
      'fonder-une-entreprise', 'l-immobilier', 'produire', 'les-employes', 'le-transport', 'la-bourse-de-fret', 'la-comptabilite', 'automatiser'];
    const liste = [...this.pages.values()].map((p) => ({ id: p.id, titre: p.titre, categorie: p.categorie }));
    const rang = (p) => (ordreGuide.includes(p.id) ? ordreGuide.indexOf(p.id) : 100);
    return liste.sort((a, b) => a.categorie.localeCompare(b.categorie) || rang(a) - rang(b) || a.titre.localeCompare(b.titre, 'fr'));
  }

  page(id) {
    const p = this.pages.get(id);
    return p ? { id: p.id, titre: p.titre, categorie: p.categorie, html: p.html } : null;
  }

  // Recherche simple : tous les mots doivent apparaître ; le titre compte plus que le texte.
  rechercher(requete) {
    const mots = sansAccents(String(requete || '')).split(/[^a-z0-9$]+/).filter((m) => m.length >= 2).slice(0, 8);
    if (!mots.length) return [];
    const res = [];
    for (const p of this.pages.values()) {
      if (!mots.every((m) => p.texte.includes(m))) continue;
      const titre = sansAccents(p.titre);
      let score = 0;
      for (const m of mots) {
        if (titre.includes(m)) score += 10;
        score += Math.min(10, p.texte.split(m).length - 1);
      }
      const pos = p.texte.indexOf(mots[0], p.titre.length);
      const brut = p.md.replace(/[#*|`[\]]/g, ' ').replace(/\(wiki:[^)]*\)|\(#[^)]*\)/g, '').replace(/\s+/g, ' ');
      const debut = Math.max(0, pos - p.titre.length - 60);
      res.push({ id: p.id, titre: p.titre, categorie: p.categorie, score, extrait: (debut > 0 ? '…' : '') + brut.slice(debut, debut + 180).trim() + '…' });
    }
    return res.sort((a, b) => b.score - a.score).slice(0, 20);
  }
}

module.exports = { Wiki };
