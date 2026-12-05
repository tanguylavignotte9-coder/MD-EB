'use strict';
/*
 * Banc d'équilibrage — l'interface (JavaScript simple, sans bibliothèque).
 * Trois écrans : CONFIGURER (préparer un passage), SUIVRE (progression, Arrêter), RÉSULTATS
 * (liste des passages, rapport affiché, comparaison, copie, dossier).
 * La configuration en cours d'édition est un seul objet, `config`, au même format que les
 * fichiers equilibrage/configs/*.json et que la ligne de commande (node scripts/banc.js --config).
 */
(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const echapper = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const copie = (x) => JSON.parse(JSON.stringify(x));

  let init = null;            // données de /api/init
  let config = null;          // configuration éditée
  let passages = [];          // liste des passages
  let passageChoisi = null;   // { id, rapport, config, ... }
  let minuteurSuivi = null;
  let minuteurValidation = null;

  // ------------------------------------------------------------------ échanges avec le serveur
  async function api(chemin, corps) {
    const opts = corps === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Banc': '1' }, body: JSON.stringify(corps) };
    const r = await fetch(chemin, opts);
    const x = await r.json().catch(() => ({}));
    if (!r.ok && !x.erreurs) throw new Error(x.erreur || `erreur ${r.status}`);
    return x;
  }

  // ------------------------------------------------------------------ navigation
  function montrer(ecran) {
    for (const s of $$('.ecran')) s.hidden = s.id !== `ecran-${ecran}`;
    for (const b of $$('.onglet')) b.classList.toggle('actif', b.dataset.ecran === ecran);
    clearInterval(minuteurSuivi);
    if (ecran === 'suivre') { rafraichirSuivi(); minuteurSuivi = setInterval(rafraichirSuivi, 1000); }
    if (ecran === 'resultats') chargerPassages();
  }

  // ------------------------------------------------------------------ chemins dans un objet
  const lire = (o, chemin) => chemin.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  function ecrire(o, chemin, v) {
    const ks = chemin.split('.'); let x = o;
    for (const k of ks.slice(0, -1)) { if (!x[k] || typeof x[k] !== 'object') x[k] = {}; x = x[k]; }
    x[ks[ks.length - 1]] = v;
  }

  // ------------------------------------------------------------------ écran CONFIGURER
  function casesListe(conteneur, chemin, items) {
    $(conteneur).innerHTML = items.map((it) => `<label class="case"><input type="checkbox" data-liste="${chemin}" value="${echapper(it.id)}"> ${echapper(it.nom)}</label>`).join('');
  }

  function construireFormulaire() {
    const dep = [
      ...init.prereglages.map((p) => `<option value="pre:${echapper(p.fichier)}">Préréglage : ${echapper(p.titre)}</option>`),
      ...init.configs.map((c) => `<option value="cfg:${echapper(c.fichier)}">Configuration enregistrée : ${echapper(c.titre || c.fichier)}</option>`),
    ];
    $('#depart').innerHTML = `${dep.join('')}<optgroup label="Passages précédents" id="depart-passages"></optgroup>`;
    $('#isoles-ville').innerHTML = `<option value="">(au hasard, selon l'événement)</option>${init.villes.map((v) => `<option value="${v.id}">${echapper(v.nom)}</option>`).join('')}`;
    $('#types-evenements').innerHTML = init.evenements.map((e) => `<label class="case"><input type="checkbox" data-liste="evenements.types" value="${e.id}"> ${echapper(e.nom)} <span class="doux">(${e.portee})</span></label>`).join('');
    casesListe('#rb-metiers', 'robots.metiers', init.metiers.map((m) => ({ id: m, nom: m })));
    casesListe('#rb-villes', 'robots.villes', init.villes);
    casesListe('#rb-filieres', 'robots.filieres', init.filieres);
    casesListe('#rb-vehicules', 'robots.vehicules', init.vehicules);
    $('#chemins-reglages').innerHTML = init.reglages.map((r) => `<option value="${r.chemin}">`).join('');
    $('#info-coeurs').textContent = `Ce PC a ${init.coeurs} cœurs. 0 = automatique (${Math.max(1, init.coeurs - 1)} : un cœur laissé libre). Vitesse ${init.vitesse.source ? 'estimée' : 'mesurée'} : ${String(init.vitesse.joursParSecondeParCoeur.toFixed(2)).replace('.', ',')} jour simulé par seconde et par cœur.`;
    $('#objectifs').innerHTML = init.objectifs.objectifs.map((o) => {
      const seuils = Object.entries(o).filter(([k]) => !['id', 'nom', 'explication', 'poids', 'exige', 'decision', '_commentaire'].includes(k)).map(([k, v]) => `${k} = ${echapper(JSON.stringify(v))}`).join(' ; ');
      return `<div class="objectif"><strong>${echapper(o.nom)}</strong> <code>${o.id}</code><br><span class="doux">${echapper(o.explication || '')}</span><br><small>${seuils}${o.decision ? ` ; jugé sur : ${o.decision}` : ''}${o.exige ? ` ; exige : ${o.exige.join(', ')}` : ''}</small></div>`;
    }).join('') + `<div class="objectif"><strong>Propagation des événements</strong><br><small>${echapper(JSON.stringify(init.objectifs.propagation))}</small></div>`;
  }

  // Remplit le formulaire à partir de `config`.
  function remplir() {
    for (const el of $$('[data-cle]')) {
      const v = lire(config, el.dataset.cle);
      if (el.type === 'radio') el.checked = el.value === v;
      else if (el.type === 'checkbox') el.checked = Boolean(v);
      else el.value = v ?? '';
    }
    for (const el of $$('[data-liste]')) el.checked = (lire(config, el.dataset.liste) || []).includes(el.value);
    $('#graines-liste').value = (config.grainesListe || []).join(', ');
    $('#balayage-chemin').value = config.balayage ? config.balayage.chemin : '';
    $('#balayage-valeurs').value = config.balayage ? config.balayage.valeurs.join(' ; ') : '';
    majVisibilite();
    afficherReglages();
  }

  function majVisibilite() {
    for (const el of $$('[data-si]')) {
      const [cle, val] = el.dataset.si.split('=');
      const v = lire(config, cle);
      el.hidden = val === undefined ? !v : v !== val;
    }
    $('#nb-types').textContent = (config.evenements.types || []).length;
  }

  function nombreDe(s) { const x = Number(String(s).replace(',', '.').trim()); return Number.isFinite(x) ? x : NaN; }

  function surChangement(e) {
    const el = e.target;
    if (el.dataset.cle) {
      let v = el.value;
      if (el.type === 'checkbox') v = el.checked;
      else if (el.dataset.type === 'nombre') v = el.value === '' ? null : nombreDe(el.value);
      else if (el.dataset.type === 'nul') v = el.value || null;
      ecrire(config, el.dataset.cle, v);
    } else if (el.dataset.liste) {
      const l = new Set(lire(config, el.dataset.liste) || []);
      if (el.checked) l.add(el.value); else l.delete(el.value);
      ecrire(config, el.dataset.liste, [...l]);
    } else if (el.id === 'graines-liste') {
      const l = el.value.split(/[,;\s]+/).filter(Boolean).map(Number);
      config.grainesListe = l.length ? l : null;
    } else if (el.id === 'balayage-chemin' || el.id === 'balayage-valeurs') {
      const ch = $('#balayage-chemin').value.trim();
      const vals = $('#balayage-valeurs').value.split(/[;,]\s*(?=[^\d]|$)|;\s*/).map((s) => s.trim()).filter(Boolean).map((s) => (s === 'vrai' || s === 'true' ? true : s === 'faux' || s === 'false' ? false : nombreDe(s)));
      config.balayage = ch ? { chemin: ch, valeurs: vals } : null;
    } else if (el.dataset.essai) {
      const r = init.reglages.find((x) => x.chemin === el.dataset.essai);
      const v = el.type === 'checkbox' ? el.checked : el.value === '' ? undefined : nombreDe(el.value);
      if (v === undefined || v === r.valeur) delete config.reglagesEssai[r.chemin]; else config.reglagesEssai[r.chemin] = v;
      afficherEssaisActifs();
    } else return;
    majVisibilite();
    validerBientot();
  }

  // Réglages d'essai : ceux qui sont actifs, puis la recherche.
  function ligneReglage(r) {
    const essai = config.reglagesEssai[r.chemin];
    const actif = essai !== undefined;
    const bornes = r.min != null ? ` (de ${r.min} à ${r.max})` : '';
    const champ = typeof r.valeur === 'boolean'
      ? `<label class="case"><input type="checkbox" data-essai="${r.chemin}" ${(actif ? essai : r.valeur) ? 'checked' : ''}> essai</label>`
      : `<input type="text" data-essai="${r.chemin}" placeholder="${r.valeur}" value="${actif ? essai : ''}">`;
    return `<div class="reglage${actif ? ' actif' : ''}"><div><code>${r.chemin}</code> = <strong>${r.valeur}</strong>${bornes}${r.nom ? ` — ${echapper(r.nom)}` : ''}</div><div>${champ}</div><div class="exp">${echapper(r.explication).slice(0, 400)}</div></div>`;
  }
  function afficherEssaisActifs() {
    const act = Object.entries(config.reglagesEssai || {});
    $('#essais-actifs').innerHTML = act.length ? `<p><strong>Actifs :</strong> ${act.map(([k, v]) => `<code>${k}</code> ${init.reglages.find((r) => r.chemin === k)?.valeur ?? '?'} → <strong>${v}</strong>`).join(' ; ')}</p>` : '<p class="doux">Aucun réglage d\'essai.</p>';
  }
  function afficherReglages() {
    afficherEssaisActifs();
    const q = $('#recherche-reglage').value.trim().toLowerCase();
    const actifs = init.reglages.filter((r) => config.reglagesEssai[r.chemin] !== undefined);
    const trouves = q ? init.reglages.filter((r) => config.reglagesEssai[r.chemin] === undefined && (`${r.chemin} ${r.nom || ''} ${r.explication}`).toLowerCase().includes(q)).slice(0, 40) : [];
    $('#liste-reglages').innerHTML = [...actifs, ...trouves].map(ligneReglage).join('') || `<p class="doux">${init.reglages.length} réglages disponibles : tapez un mot pour chercher.</p>`;
  }

  // Vérification (à chaque changement, un peu après la dernière frappe).
  function validerBientot() { clearTimeout(minuteurValidation); minuteurValidation = setTimeout(valider, 350); }
  async function valider() {
    const v = await api('/api/valider', { config }).catch((e) => ({ ok: false, erreurs: [e.message], avertissements: [] }));
    const h = [];
    if (v.erreurs.length) h.push(`<ul class="erreur">${v.erreurs.map((x) => `<li>${echapper(x)}</li>`).join('')}</ul>`);
    if (v.avertissements.length) h.push(`<ul>${v.avertissements.map((x) => `<li>${echapper(x)}</li>`).join('')}</ul>`);
    if (v.ok) {
      h.push(`<p class="ok"><strong>${v.simulations} simulation(s)</strong> : ${v.scenarios.map((s) => echapper(s.nom || s.id)).join(', ')} × ${v.config.graines.length} graine(s) (${v.config.graines.join(', ')}) ; ${v.config.jours} jours ; ${v.estimation.coeurs} cœur(s).</p>`);
      h.push(`<p><strong>Durée estimée : ${echapper(v.estimation.lisible)}</strong> <span class="doux">(${echapper(v.estimation.vitesse.source || `vitesse mesurée sur ce PC le ${new Date(v.estimation.vitesse.mesureLe).toLocaleDateString('fr-FR')}`)})</span></p>`);
      if (v.config.robots.mode === 'grille') $('#rb-nombre').textContent = v.config.robots.nombreEstime;
    }
    $('#validation-contenu').innerHTML = h.join('');
    $('#lancer').disabled = !v.ok;
  }

  async function choisirDepart() {
    const val = $('#depart').value;
    const [type, id] = [val.slice(0, 4), val.slice(4)];
    let c = null; let desc = '';
    if (type === 'pre:') { const p = init.prereglages.find((x) => x.fichier === id); c = p.config; desc = p.description || ''; }
    else if (type === 'cfg:') { const p = init.configs.find((x) => x.fichier === id); c = p.config; desc = `Enregistrée le ${new Date(p.enregistreLe).toLocaleString('fr-FR')}.`; }
    else if (type === 'pas:') { const p = await api(`/api/passage?id=${encodeURIComponent(id)}`); c = p.config; delete c._validation; desc = `Configuration exacte du passage ${id}.`; }
    chargerConfig(c);
    $('#depart-description').textContent = desc;
  }

  function chargerConfig(c) {
    config = Object.assign(copie(init.defaut), copie(c || {}));
    for (const k of ['evenements', 'robots', 'monde', 'scenarios', 'options']) config[k] = { ...copie(init.defaut[k]), ...copie((c || {})[k] || {}) };
    config.reglagesEssai = { ...(config.reglagesEssai || {}) };
    delete config.graines; delete config.coeursEffectifs;
    remplir();
    valider();
  }

  async function lancer() {
    $('#lancer').disabled = true;
    const sel = $('#comparer-avec').value;
    const r = await api('/api/lancer', { config, comparerAvec: sel === 'aucun' || sel === '' ? null : sel }).catch((e) => ({ erreur: e.message }));
    if (r.lance) { $('#message-lancer').textContent = ''; montrer('suivre'); }
    else { $('#message-lancer').innerHTML = `<span class="erreur">${echapper(r.erreur || (r.erreurs || []).join(' '))}</span>`; $('#lancer').disabled = false; }
  }

  async function enregistrer() {
    const titre = prompt('Nom de la configuration enregistrée :', config.nom);
    if (!titre) return;
    const r = await api('/api/enregistrer', { config, titre }).catch((e) => ({ erreur: e.message }));
    $('#message-lancer').textContent = r.fichier ? `Enregistrée dans ${r.fichier}.` : `Non enregistrée : ${r.erreur || (r.erreurs || []).join(' ')}`;
  }

  // ------------------------------------------------------------------ coller / copier un bloc de configuration
  // Format : voir server/banc/bloc.js ({ "mdeb-banc": 1, ... }). Coller remplit le formulaire, ne lance jamais rien.
  function choixComparaison() { const s = $('#comparer-avec').value; return s === 'aucun' ? null : s; }
  function choisirComparaison(valeur) {
    const sel = $('#comparer-avec');
    const v = valeur === null ? 'aucun' : valeur;
    if (![...sel.options].some((o) => o.value === v)) sel.insertAdjacentHTML('beforeend', v === '' ? '<option value="">(vide : aucune comparaison)</option>' : `<option value="${echapper(v)}">${echapper(v)}</option>`);
    sel.value = v;
  }
  function ouvrirZoneCollage(aide, texte) {
    $('#collage').hidden = false;
    $('#collage-aide').textContent = aide;
    $('#collage-texte').value = texte || '';
    $('#collage-appliquer').hidden = Boolean(texte);
    $('#collage-texte').focus();
    if (texte) $('#collage-texte').select();
  }
  async function appliquerCollage(texte) {
    const r = await api('/api/importer', { texte, actuelle: config, comparerActuel: choixComparaison() }).catch((e) => ({ ok: false, erreurs: [e.message] }));
    if (!r.ok) {
      $('#collage-message').innerHTML = `<p class="erreur"><strong>Configuration refusée</strong> (le formulaire n'a pas changé) :</p><ul class="erreur">${r.erreurs.map((x) => `<li>${echapper(x)}</li>`).join('')}</ul>`;
      return;
    }
    chargerConfig(r.config);
    choisirComparaison(r.comparerAvec);
    $('#depart-description').textContent = 'Configuration collée.';
    $('#collage').hidden = true;
    const ch = r.changements.length ? `<ul>${r.changements.map((x) => `<li><code>${echapper(x)}</code></li>`).join('')}</ul>` : '<p class="doux">Aucun changement par rapport au formulaire.</p>';
    const msg = [...r.messages].map((x) => `<p class="erreur">${echapper(x)}</p>`).join('');
    $('#collage-message').innerHTML = `<p class="ok"><strong>Configuration collée : ${r.changements.length} changement(s).</strong> Rien n'est lancé : vérifiez, puis cliquez sur Lancer.</p>${msg}${ch}`;
  }
  async function collerConfig() {
    let texte = null;
    try { texte = await navigator.clipboard.readText(); } catch { texte = null; }
    if (texte && texte.trim()) { $('#collage').hidden = true; await appliquerCollage(texte); return; }
    ouvrirZoneCollage('Le navigateur n\'a pas donné accès au presse-papiers : collez le bloc ici (Ctrl+V), puis cliquez sur Appliquer.');
  }
  async function copierConfig() {
    const r = await api('/api/exporter', { config, comparerAvec: choixComparaison() }).catch((e) => ({ erreur: e.message }));
    if (!r.texte) { $('#collage-message').innerHTML = `<p class="erreur">${echapper(r.erreur || 'copie impossible')}</p>`; return; }
    try { await navigator.clipboard.writeText(r.texte); $('#collage-message').innerHTML = '<p class="ok">Configuration copiée (bloc « mdeb-banc »).</p>'; $('#collage').hidden = true; }
    catch { ouvrirZoneCollage('Copie refusée par le navigateur : le bloc est sélectionné ci-dessous, copiez-le avec Ctrl+C.', r.texte); }
  }

  // ------------------------------------------------------------------ écran SUIVRE
  const duree = (s) => (s == null ? '—' : s < 90 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`);
  async function rafraichirSuivi() {
    const e = await api('/api/suivi').catch(() => null);
    if (!e || e.aucun) { $('#suivi-titre').textContent = 'Aucun passage lancé depuis l\'ouverture du banc'; $('#arreter').disabled = true; return; }
    const fini = e.fini;
    $('#suivi-titre').textContent = `${e.id} — ${fini ? ({ termine: 'terminé', arrete: 'arrêté', erreur: 'en erreur' }[e.resultat?.statut] || e.resultat?.statut) : 'en cours'}`;
    $('#suivi-barre').style.width = `${Math.round((100 * e.joursFaits) / Math.max(1, e.joursTotal))}%`;
    const actives = e.simulations.filter((s) => s.statut === 'en cours').length;
    $('#suivi-resume').textContent = `${e.joursFaits} / ${e.joursTotal} jours simulés · écoulé ${duree(e.ecouleS)} · ${fini ? '' : `reste ≈ ${duree(e.restantS)} · `}${e.vitesseTotale.toFixed(2).replace('.', ',')} jour/s au total${actives ? `, ${(e.vitesseTotale / actives).toFixed(2).replace('.', ',')} par cœur actif` : ''}${fini ? '' : ' · le rapport est écrit à la fin (quelques secondes)'}`;
    $('#arreter').disabled = fini;
    $('#voir-rapport').hidden = !(fini && e.resultat && e.resultat.statut !== 'erreur');
    $('#suivi-simulations').innerHTML = e.simulations.map((s) => `<tr><td><code>${s.id}</code></td><td>${echapper(s.scenario)}</td><td>${s.graine}</td><td><progress max="${s.jours}" value="${s.jour}"></progress></td><td>${s.jour} / ${s.jours}</td><td>${s.ms ? s.ms.toFixed(1).replace('.', ',') : '—'}</td><td>${s.statut}</td></tr>`).join('');
    $('#suivi-erreurs').hidden = !e.erreurs.length;
    $('#suivi-erreurs').textContent = e.erreurs.map((x) => `${x.simulation} : ${x.message}`).join('\n\n');
    if (fini) clearInterval(minuteurSuivi);
  }

  // ------------------------------------------------------------------ écran RÉSULTATS
  async function chargerPassages() {
    passages = await api('/api/passages');
    const statut = { termine: 'terminé', arrete: 'arrêté', erreur: 'erreur', 'en cours': 'en cours' };
    $('#liste-passages').innerHTML = passages.map((p) => `<tr class="cliquable${passageChoisi && passageChoisi.id === p.id ? ' choisi' : ''}" data-id="${echapper(p.id)}"><td><strong>${echapper(p.nom)}</strong>${p.note ? `<br><small class="doux">${echapper(p.note).slice(0, 120)}</small>` : ''}</td><td>${new Date(p.debut).toLocaleString('fr-FR')}</td><td>${echapper(p.prereglage || '—')}</td><td>${p.jours} j × ${p.graines}</td><td>${statut[p.statut] || p.statut}</td><td>${p.objectifsEvalues != null ? `${p.objectifsAtteints} / ${p.objectifsEvalues}` : '—'}</td><td>${p.conservationOk === false ? '<strong class="erreur">ÉCART</strong>' : p.conservationOk ? '<span class="ok">exacte</span>' : '—'}</td></tr>`).join('') || '<tr><td colspan="7" class="doux">Aucun passage pour l\'instant.</td></tr>';
    const opts = passages.filter((p) => p.statut === 'termine').map((p) => `<option value="${echapper(p.id)}">${echapper(p.nom)} — ${new Date(p.debut).toLocaleString('fr-FR')}</option>`).join('');
    $('#comparer-avec').innerHTML = `<option value="precedent">le passage précédent</option><option value="aucun">aucun</option>${opts}`;
    $('#depart-passages').innerHTML = passages.map((p) => `<option value="pas:${echapper(p.id)}">${echapper(p.nom)} (${new Date(p.debut).toLocaleString('fr-FR')})</option>`).join('');
  }

  async function ouvrirPassage(id) {
    passageChoisi = await api(`/api/passage?id=${encodeURIComponent(id)}`);
    $('#passage-detail').hidden = false;
    $('#rapport').innerHTML = markdown(passageChoisi.rapport || '*Pas de rapport.*');
    $('#comparaison').hidden = true;
    $('#message-resultats').textContent = '';
    $('#comparer-choix').innerHTML = `<option value="">(comparaison du rapport)</option>${passages.filter((p) => p.id !== id && p.statut === 'termine').map((p) => `<option value="${echapper(p.id)}">${echapper(p.nom)} — ${new Date(p.debut).toLocaleString('fr-FR')}</option>`).join('')}`;
    for (const tr of $$('#liste-passages tr')) tr.classList.toggle('choisi', tr.dataset.id === id);
  }

  async function comparerChoix() {
    const avec = $('#comparer-choix').value;
    if (!avec) { $('#comparaison').hidden = true; return; }
    const r = await api(`/api/comparer?id=${encodeURIComponent(passageChoisi.id)}&avec=${encodeURIComponent(avec)}`).catch((e) => ({ markdown: `*${e.message}*` }));
    $('#comparaison').innerHTML = `<h2>Comparaison choisie</h2>${markdown(r.markdown)}`;
    $('#comparaison').hidden = false;
  }

  async function copierRapport() {
    if (!passageChoisi) return;
    try { await navigator.clipboard.writeText(passageChoisi.rapport || ''); $('#message-resultats').textContent = 'Rapport copié.'; }
    catch {
      // Repli si le presse-papiers est refusé : on sélectionne le texte pour Ctrl+C.
      const t = document.createElement('textarea'); t.value = passageChoisi.rapport || ''; document.body.appendChild(t); t.select();
      const ok = document.execCommand && document.execCommand('copy'); t.remove();
      $('#message-resultats').textContent = ok ? 'Rapport copié.' : 'Copie refusée par le navigateur : ouvrez RAPPORT.md dans le dossier.';
    }
  }

  // ------------------------------------------------------------------ petit rendu Markdown (titres, tableaux, listes, citations, gras, code)
  function enLigne(s) {
    return echapper(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  }
  function markdown(md) {
    const lignes = String(md || '').split('\n'); const h = []; let i = 0;
    while (i < lignes.length) {
      const l = lignes[i];
      if (/^#{1,4} /.test(l)) { const n = l.match(/^#+/)[0].length; h.push(`<h${n}>${enLigne(l.slice(n + 1))}</h${n}>`); i++; continue; }
      if (l.startsWith('|')) {
        const t = []; while (i < lignes.length && lignes[i].startsWith('|')) t.push(lignes[i++]);
        const cellules = (x) => x.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const corps = t.filter((x, k) => !(k === 1 && /^\|[\s:|-]+\|$/.test(x)));
        h.push(`<table><thead><tr>${cellules(corps[0]).map((c) => `<th>${enLigne(c)}</th>`).join('')}</tr></thead><tbody>${corps.slice(1).map((r) => `<tr>${cellules(r).map((c) => `<td>${enLigne(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
        continue;
      }
      if (/^\s*[-*] /.test(l)) {
        const t = []; while (i < lignes.length && /^\s*([-*] |\s{2,}\S)/.test(lignes[i])) t.push(lignes[i++]);
        h.push(`<ul>${t.map((x) => (/^\s*[-*] /.test(x) ? `<li>${enLigne(x.replace(/^\s*[-*] /, ''))}` : ` ${enLigne(x.trim())}`)).join('')}</ul>`);
        continue;
      }
      if (l.startsWith('>')) { const t = []; while (i < lignes.length && lignes[i].startsWith('>')) t.push(lignes[i++].replace(/^>\s?/, '')); h.push(`<blockquote>${t.map(enLigne).join('<br>')}</blockquote>`); continue; }
      if (!l.trim()) { i++; continue; }
      const t = []; while (i < lignes.length && lignes[i].trim() && !/^(#|\||>|\s*[-*] )/.test(lignes[i])) t.push(lignes[i++]);
      h.push(`<p>${t.map(enLigne).join('<br>')}</p>`);
    }
    return h.join('\n');
  }

  // ------------------------------------------------------------------ démarrage
  async function demarrer() {
    init = await api('/api/init');
    if (init.jeu) {
      $('#alerte-jeu').hidden = false;
      $('#alerte-jeu').textContent = `Le serveur du jeu tourne sur ce PC (port ${init.portJeu}). Le banc peut tourner en même temps, sans rien toucher à la partie, mais il ralentira le jeu : laissez au moins 2 cœurs libres (réglez « Cœurs » à ${Math.max(1, init.coeurs - 2)} ou moins).`;
    }
    construireFormulaire();
    await chargerPassages();
    chargerConfig(init.prereglages[0] ? init.prereglages[0].config : init.defaut);
    $('#depart-description').textContent = init.prereglages[0] ? init.prereglages[0].description || '' : '';

    document.addEventListener('change', surChangement);
    document.addEventListener('input', (e) => { if (e.target.matches('input[type=text], input[type=number], textarea')) surChangement(e); });
    $('#recherche-reglage').addEventListener('input', afficherReglages);
    $('#depart').addEventListener('change', (e) => { e.stopPropagation(); choisirDepart(); });
    for (const b of $$('.onglet')) b.addEventListener('click', () => montrer(b.dataset.ecran));
    $('#lancer').addEventListener('click', lancer);
    $('#enregistrer').addEventListener('click', enregistrer);
    $('#coller-config').addEventListener('click', collerConfig);
    $('#copier-config').addEventListener('click', copierConfig);
    $('#collage-appliquer').addEventListener('click', () => appliquerCollage($('#collage-texte').value));
    $('#collage-fermer').addEventListener('click', () => { $('#collage').hidden = true; });
    $('#arreter').addEventListener('click', async () => { if (confirm('Arrêter tous les calculs de ce passage ? (le rapport ne sera pas écrit)')) await api('/api/arreter', {}); });
    $('#voir-rapport').addEventListener('click', async () => { const e = await api('/api/suivi'); montrer('resultats'); await chargerPassages(); if (e.id) ouvrirPassage(e.id); });
    $('#liste-passages').addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) ouvrirPassage(tr.dataset.id); });
    $('#comparer-choix').addEventListener('change', (e) => { e.stopPropagation(); comparerChoix(); });
    $('#copier').addEventListener('click', copierRapport);
    $('#ouvrir-dossier').addEventListener('click', () => passageChoisi && api('/api/ouvrir', { id: passageChoisi.id }));
    $('#ouvrir-racine').addEventListener('click', () => api('/api/ouvrir', {}));
    $('#relancer').addEventListener('click', () => { if (!passageChoisi) return; const c = copie(passageChoisi.config); delete c._validation; chargerConfig(c); $('#depart-description').textContent = `Configuration exacte du passage ${passageChoisi.id} : cliquez sur Lancer pour le refaire.`; montrer('configurer'); });
    $('#voir-diagnostics').addEventListener('click', () => { if (passageChoisi) $('#rapport').innerHTML = markdown(passageChoisi.diagnostics || '*Pas d\'annexe.*') + '<p><button type="button" id="retour-rapport">Revenir au rapport</button></p>'; });
    $('#rapport').addEventListener('click', (e) => { if (e.target.id === 'retour-rapport') $('#rapport').innerHTML = markdown(passageChoisi.rapport); });
    $('#quitter').addEventListener('click', async () => { if (!confirm('Quitter le banc ? Un passage en cours sera arrêté.')) return; await api('/api/quitter', {}).catch(() => {}); document.body.innerHTML = '<main><div class="carte"><h2>Banc d\'équilibrage arrêté.</h2><p>Vous pouvez fermer cet onglet. Pour le rouvrir : banc.bat.</p></div></main>'; });
    montrer(init.enCours ? 'suivre' : 'configurer');
  }

  demarrer().catch((e) => { document.body.insertAdjacentHTML('afterbegin', `<div class="alerte">Le banc ne répond pas : ${echapper(e.message)}</div>`); });
})();
