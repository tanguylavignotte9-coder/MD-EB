'use strict';
/*
 * Banc d'équilibrage — COMPARAISON de deux passages (le nouveau et un précédent).
 *
 * Dit, à partir des deux donnees.json :
 *   - si les configurations sont comparables (même durée, mêmes graines, mêmes robots, même mode
 *     d'événements...) ; sinon le dit clairement et ne compare que ce qui a un sens ;
 *   - quels fichiers de regles/ ont changé, si le code a changé (commit, empreinte de server/) ;
 *   - quels réglages d'essai et quelles options de configuration diffèrent ;
 *   - pour chaque objectif : amélioré, dégradé ou inchangé (statut, puis écart à la cible) ;
 *   - quels problèmes ont disparu et lesquels sont apparus.
 */
const { pc0 } = require('./analyse');

// Une configuration « à plat » : { 'evenements.mode': 'hasard', ... } (sans ce qui ne change pas le résultat).
function aplatir(o, prefixe = '', res = {}) {
  for (const [k, v] of Object.entries(o || {})) {
    if (['nom', 'note', 'coeurs', 'coeursEffectifs', 'prereglage', 'graines', 'nombreEstime'].includes(k) && !prefixe) continue;
    const c = prefixe ? `${prefixe}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) aplatir(v, c, res);
    else res[c] = Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return res;
}

// Clé d'identité d'un problème, pour le retrouver d'un passage à l'autre.
function cleProbleme(p) {
  return `${p.objectif}|${p.scenario}|${p.type}|${(p.lieux.villes || []).join(',')}|${(p.lieux.produits || []).join(',')}|${p.robot ? p.robot.nom : ''}`;
}

function comparer(nouveau, ancien) {
  const N = nouveau.passage; const A = ancien.passage;
  const res = { avec: { id: A.id, nom: A.nom, date: A.dateLisible }, comparable: true, raisons: [], regles: [], code: null, config: [], essais: [], objectifs: [], problemes: { resolus: [], nouveaux: [] } };
  // Comparabilité.
  const cN = N.config; const cA = A.config;
  if (cN.jours !== cA.jours) res.raisons.push(`durées différentes (${cA.jours} → ${cN.jours} jours)`);
  if (JSON.stringify(cN.graines) !== JSON.stringify(cA.graines)) res.raisons.push(`graines différentes (${cA.graines.join(',')} → ${cN.graines.join(',')})`);
  if (cN.robots.mode !== cA.robots.mode) res.raisons.push(`robots différents (${cA.robots.mode} → ${cN.robots.mode})`);
  if (cN.evenements.mode !== cA.evenements.mode) res.raisons.push(`événements différents (${cA.evenements.mode} → ${cN.evenements.mode})`);
  if (cN.dateDepart !== cA.dateDepart) res.raisons.push(`date de départ différente (${cA.dateDepart} → ${cN.dateDepart})`);
  const tropDifferent = Math.max(cN.jours, cA.jours) / Math.min(cN.jours, cA.jours) > 1.5 || cN.robots.mode !== cA.robots.mode || cN.evenements.mode !== cA.evenements.mode;
  res.comparable = !tropDifferent;
  // Règles et code.
  const fN = N.empreinte.regles.fichiers; const fA = A.empreinte.regles.fichiers;
  for (const f of new Set([...Object.keys(fN), ...Object.keys(fA)])) if (fN[f] !== fA[f]) res.regles.push(!fA[f] ? `${f} (nouveau)` : !fN[f] ? `${f} (supprimé)` : f);
  if (N.empreinte.commit !== A.empreinte.commit || N.empreinte.code !== A.empreinte.code) res.code = `commit ${A.empreinte.commit ? A.empreinte.commit.slice(0, 8) : '?'} → ${N.empreinte.commit ? N.empreinte.commit.slice(0, 8) : '?'}${N.empreinte.code !== A.empreinte.code ? ' (code de server/ modifié)' : ' (code de server/ identique)'}`;
  // Configuration et réglages d'essai.
  const pN = aplatir(cN); const pA = aplatir(cA);
  for (const k of new Set([...Object.keys(pN), ...Object.keys(pA)])) {
    if (pN[k] === pA[k]) continue;
    (k.startsWith('reglagesEssai.') ? res.essais : res.config).push({ cle: k, avant: pA[k] ?? '(absent)', apres: pN[k] ?? '(absent)' });
  }
  // Objectifs.
  for (const o of nouveau.objectifs) {
    const a = ancien.objectifs.find((x) => x.id === o.id && x.scenario === o.scenario);
    if (!a) continue;
    let sens = 'inchangé';
    const rang = { atteint: 2, 'non atteint': 0, 'non évalué': 1 };
    if (o.statut !== a.statut && o.statut !== 'non évalué' && a.statut !== 'non évalué') sens = rang[o.statut] > rang[a.statut] ? 'amélioré' : 'dégradé';
    else if (o.statut === 'non atteint' && a.statut === 'non atteint' && Math.abs((o.ecart || 0) - (a.ecart || 0)) > 0.05 * Math.max(0.1, a.ecart || 0)) sens = o.ecart < a.ecart ? 'amélioré' : 'dégradé';
    res.objectifs.push({ id: o.id, nom: o.nom, scenario: o.scenario, sens, avant: { statut: a.statut, valeur: a.valeur }, apres: { statut: o.statut, valeur: o.valeur } });
  }
  // Objectifs présents d'un seul côté (objectif ajouté, scindé ou retiré entre les deux passages).
  const ids = (l) => new Set(l.map((x) => x.id));
  const iN = ids(nouveau.objectifs); const iA = ids(ancien.objectifs);
  res.objectifsNouveaux = [...iN].filter((x) => !iA.has(x));
  res.objectifsRetires = [...iA].filter((x) => !iN.has(x));
  // Problèmes.
  const kN = new Map(nouveau.problemes.map((p) => [cleProbleme(p), p]));
  const kA = new Map(ancien.problemes.map((p) => [cleProbleme(p), p]));
  for (const [k, p] of kA) if (!kN.has(k)) res.problemes.resolus.push(p.titre);
  for (const [k, p] of kN) if (!kA.has(k)) res.problemes.nouveaux.push(p.titre);
  return res;
}

function comparaisonMarkdown(c) {
  if (!c) return null;
  const md = [];
  md.push(`Comparé à **${c.avec.nom}** (\`${c.avec.id}\`, ${c.avec.date}).`, '');
  if (!c.comparable) md.push(`> ⚠️ **Configurations trop différentes pour comparer les chiffres** (${c.raisons.join(' ; ')}). Seules les différences de règles, de code et de configuration sont fiables ci-dessous.`, '');
  else if (c.raisons.length) md.push(`> Attention : ${c.raisons.join(' ; ')}. La comparaison reste indicative.`, '');
  md.push(`- **Fichiers de regles/ modifiés** : ${c.regles.length ? c.regles.map((f) => `\`${f}\``).join(', ') : 'aucun'}.`);
  md.push(`- **Code** : ${c.code || 'identique'}.`);
  md.push(`- **Réglages d'essai** : ${c.essais.length ? c.essais.map((x) => `\`${x.cle.replace('reglagesEssai.', '')}\` ${x.avant} → ${x.apres}`).join(' ; ') : 'identiques'}.`);
  md.push(`- **Configuration** : ${c.config.length ? c.config.slice(0, 12).map((x) => `\`${x.cle}\` ${x.avant} → ${x.apres}`).join(' ; ') : 'identique'}.`, '');
  if (c.comparable) {
    const ch = c.objectifs.filter((x) => x.sens !== 'inchangé');
    md.push(`**Objectifs** : ${c.objectifs.filter((x) => x.sens === 'amélioré').length} amélioré(s), ${c.objectifs.filter((x) => x.sens === 'dégradé').length} dégradé(s), ${c.objectifs.filter((x) => x.sens === 'inchangé').length} inchangé(s).`, '');
    if (ch.length) {
      md.push('| Objectif | Scénario | Sens | Avant | Après |', '|---|---|---|---|---|');
      for (const x of ch) md.push(`| ${x.nom} | ${x.scenario} | ${x.sens === 'amélioré' ? '🟢 amélioré' : '🔴 dégradé'} | ${x.avant.statut} : ${String(x.avant.valeur ?? '').replace(/\|/g, '/')} | ${x.apres.statut} : ${String(x.apres.valeur ?? '').replace(/\|/g, '/')} |`);
      md.push('');
    }
    if (c.objectifsNouveaux && (c.objectifsNouveaux.length || c.objectifsRetires.length)) md.push(`**Objectifs sans équivalent** (définition changée entre les deux passages) : nouveaux ${c.objectifsNouveaux.join(', ') || 'aucun'} ; retirés ${c.objectifsRetires.join(', ') || 'aucun'}.`, '');
    md.push(`**Problèmes disparus** (${c.problemes.resolus.length}) : ${c.problemes.resolus.slice(0, 8).map((t) => `\n- ${t}`).join('') || 'aucun'}`, '');
    md.push(`**Problèmes apparus** (${c.problemes.nouveaux.length}) : ${c.problemes.nouveaux.slice(0, 8).map((t) => `\n- ${t}`).join('') || 'aucun'}`, '');
  }
  void pc0;
  return md.join('\n');
}

module.exports = { comparer, comparaisonMarkdown };
