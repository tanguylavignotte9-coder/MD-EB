'use strict';
/*
 * Banc d'équilibrage — un « cœur » : calcule UNE simulation dans un fil d'exécution à part
 * (worker_threads, intégré à Node : rien à installer). L'orchestrateur en lance autant que de
 * cœurs choisis ; chacun envoie sa progression chaque jour simulé, puis son résumé.
 */
const { parentPort, workerData } = require('node:worker_threads');
const { executerSimulation } = require('./execution');

try {
  const resultat = executerSimulation(workerData.job, {
    objectifs: workerData.objectifs,
    provoquerNonConservation: workerData.provoquerNonConservation,
    surProgres: (p) => parentPort.postMessage({ type: 'progres', ...p }),
  });
  parentPort.postMessage({ type: 'resultat', resultat });
} catch (e) {
  parentPort.postMessage({ type: 'erreur', message: e && e.stack ? e.stack : String(e) });
}
