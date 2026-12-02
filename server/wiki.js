'use strict';
/*
 * Le wiki du jeu.
 *
 * Deux sortes de pages :
 *   - les pages rédigées à la main : fichiers Markdown de docs/wiki/ (le nom du fichier
 *     donne l'identifiant de la page, le premier titre « # » donne son titre) ;
 *   - les pages générées automatiquement depuis les fichiers de règles : une fiche par ville,
 *     par produit et par recette, plus la liste des paramètres. Elles sont donc toujours à jour.
 *
 * Toutes les pages sont chargées une fois au démarrage, en mémoire. Aucune requête ne peut
 * lire un fichier du disque : on ne sert que ce qui est dans cette liste.
 *
 * Liens entre pages : [texte](wiki:identifiant), par exemple [Paris](wiki:villes/paris).
 */
const fs = require('node:fs');
const path = require('node:path');
const { versHtml } = require('./markdown');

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
    md.push('', 'Le coût de revient réel évolue avec le prix payé pour les intrants : survolez le coût d\'un producteur sur un marché pour le détail.');
    pages.push({ id: `recettes/${rec.id}`, titre: rec.nom, categorie: 'Recettes', md: md.join('\n') });
  }
  pages.push({ id: 'recettes', titre: 'Les recettes', categorie: 'Index', md: index.join('\n') });
  return pages;
}

function pageParametres(r) {
  const P = r.parametres;
  const md = ['# Les paramètres de l\'économie', '', 'Ces valeurs viennent du fichier `regles/parametres.json`. L\'administrateur du serveur peut les modifier (serveur arrêté).', '',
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
    `- Stock de départ : ${Object.entries(P.joueurs.stockDepart).map(([p, q]) => `${q} ${r.ressourceParId[p].symbole} de ${r.ressourceParId[p].nom.toLowerCase()}`).join(', ') || 'aucun'}`,
    '', 'Voir aussi : [L\'argent : sources et puits](wiki:argent-sources-puits).'];
  return { id: 'parametres', titre: 'Les paramètres de l\'économie', categorie: 'Index', md: md.join('\n') };
}

class Wiki {
  constructor(regles, dossier = DOSSIER_WIKI) {
    this.pages = new Map();
    for (const nom of fs.readdirSync(dossier).filter((f) => f.endsWith('.md')).sort()) {
      const id = nom.slice(0, -3);
      if (!/^[a-z0-9-]+$/.test(id)) continue;
      const md = fs.readFileSync(path.join(dossier, nom), 'utf8');
      const titre = (/^#\s+(.+)$/m.exec(md) || [null, id])[1].trim();
      this.ajouter({ id, titre, categorie: 'Guide', md });
    }
    for (const p of [...pagesVilles(regles), ...pagesRessources(regles), ...pagesRecettes(regles), pageParametres(regles)]) this.ajouter(p);
  }

  ajouter(p) {
    p.html = versHtml(p.md);
    p.texte = sansAccents(`${p.titre}\n${p.md}`);
    this.pages.set(p.id, p);
  }

  index() {
    const ordreGuide = ['bienvenue', 'lire-une-infobulle', 'le-temps', 'marches-et-carnet', 'origine-des-prix', 'la-population', 'argent-sources-puits', 'patrimoine-et-compte'];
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
