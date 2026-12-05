'use strict';
/*
 * Régénère server/schema-parametres.json à partir de regles/parametres.json :
 * la liste de TOUS les paramètres que le code attend, avec leur type.
 *
 * Au démarrage (et à chaque chargement des règles), server/regles.js refuse des règles où l'un de ces
 * paramètres manque ou n'a pas le bon type, avec un message clair. À lancer seulement quand on AJOUTE
 * (ou retire) un paramètre dans regles/parametres.json, puis committer les deux fichiers ensemble :
 *
 *   npm run schema
 *
 * Le test test/regles.test.js vérifie que le schéma et regles/parametres.json correspondent.
 */
const fs = require('node:fs');
const path = require('node:path');
const { schemaDe } = require('../server/regles');

const RACINE = path.join(__dirname, '..');
const parametres = JSON.parse(fs.readFileSync(path.join(RACINE, 'regles', 'parametres.json'), 'utf8'));
const schema = schemaDe(parametres);
fs.writeFileSync(path.join(RACINE, 'server', 'schema-parametres.json'), `${JSON.stringify(schema, null, 1)}\n`);
console.log(`server/schema-parametres.json : ${Object.keys(schema).length} paramètres.`);
