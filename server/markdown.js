'use strict';
/*
 * Mini-convertisseur Markdown → HTML, pour le wiki (pas de dépendance externe).
 *
 * Gère : titres (#, ##, ###), paragraphes, listes à puces et numérotées, citations (>),
 * tableaux simples (| a | b |), ligne horizontale (---), **gras**, *italique*, `code`,
 * liens [texte](adresse).
 *
 * Sécurité : TOUT le texte est échappé avant d'être mis en forme ; seuls les liens
 * « wiki:page », les ancres internes et les adresses http(s) sont acceptés.
 */

const echapper = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function lien(texte, cible) {
  let href;
  let attributs = '';
  if (cible.startsWith('wiki:')) {
    const page = cible.slice(5);
    if (!/^[a-z0-9/-]+$/.test(page)) return texte;
    href = `#/wiki/${page}`;
  } else if (cible.startsWith('#/')) {
    if (!/^#\/[a-z0-9/-]*$/.test(cible)) return texte;
    href = cible;
  } else if (/^https?:\/\/[^\s"<>]+$/.test(cible)) {
    href = cible;
    attributs = ' target="_blank" rel="noopener noreferrer"';
  } else {
    return texte;
  }
  return `<a href="${echapper(href)}"${attributs}>${texte}</a>`;
}

// Mise en forme à l'intérieur d'une ligne (le texte est déjà échappé).
function enLigne(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(c);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, c) => lien(t, c.replace(/&amp;/g, '&')));
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
  return s;
}

function versHtml(md) {
  const lignes = md.replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let i = 0;
  while (i < lignes.length) {
    const brute = lignes[i];
    const l = echapper(brute);
    if (/^\s*$/.test(brute)) { i += 1; continue; }
    let m;
    if ((m = /^(#{1,3})\s+(.*)$/.exec(brute))) {
      const n = m[1].length;
      html.push(`<h${n}>${enLigne(echapper(m[2]))}</h${n}>`);
      i += 1;
    } else if (/^---+\s*$/.test(brute)) {
      html.push('<hr>');
      i += 1;
    } else if (/^\s*[-*]\s+/.test(brute)) {
      const items = [];
      while (i < lignes.length && /^\s*[-*]\s+/.test(lignes[i])) {
        items.push(`<li>${enLigne(echapper(lignes[i].replace(/^\s*[-*]\s+/, '')))}</li>`);
        i += 1;
      }
      html.push(`<ul>${items.join('')}</ul>`);
    } else if (/^\s*\d+\.\s+/.test(brute)) {
      const items = [];
      while (i < lignes.length && /^\s*\d+\.\s+/.test(lignes[i])) {
        items.push(`<li>${enLigne(echapper(lignes[i].replace(/^\s*\d+\.\s+/, '')))}</li>`);
        i += 1;
      }
      html.push(`<ol>${items.join('')}</ol>`);
    } else if (/^>\s?/.test(brute)) {
      const bloc = [];
      while (i < lignes.length && /^>\s?/.test(lignes[i])) {
        bloc.push(enLigne(echapper(lignes[i].replace(/^>\s?/, ''))));
        i += 1;
      }
      html.push(`<blockquote>${bloc.join('<br>')}</blockquote>`);
    } else if (/^\|.*\|\s*$/.test(brute)) {
      const rangees = [];
      while (i < lignes.length && /^\|.*\|\s*$/.test(lignes[i])) {
        rangees.push(lignes[i].trim().slice(1, -1).split('|').map((c) => c.trim()));
        i += 1;
      }
      const sep = rangees.length > 1 && rangees[1].every((c) => /^:?-+:?$/.test(c));
      const entete = sep ? rangees.shift() : null;
      if (sep) rangees.shift();
      const cellule = (c, tag) => `<${tag}>${enLigne(echapper(c))}</${tag}>`;
      html.push('<div class="table-defile"><table>' +
        (entete ? `<thead><tr>${entete.map((c) => cellule(c, 'th')).join('')}</tr></thead>` : '') +
        `<tbody>${rangees.map((r) => `<tr>${r.map((c) => cellule(c, 'td')).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else {
      const para = [l];
      i += 1;
      while (i < lignes.length && !/^\s*$/.test(lignes[i]) && !/^(#{1,3}\s|[-*]\s|\d+\.\s|>|\||---)/.test(lignes[i].trim())) {
        para.push(echapper(lignes[i]));
        i += 1;
      }
      html.push(`<p>${enLigne(para.join(' '))}</p>`);
    }
  }
  return html.join('\n');
}

module.exports = { versHtml, echapper };
