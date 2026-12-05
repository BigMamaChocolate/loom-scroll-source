// caps: none
'use strict';
// Existing vaults carry over from the old Python engine. Once, desktop only, on the first load of the version that
// files notes inside the plugin: if the old engine answers, its tuning (/api/status `settings`) and this vault's
// in-vault inbox (`vaults[].inbox`) are copied into the plugin's settings. Nothing else is read (not config.toml, not
// state\, not the token: the injected engine client reads its own token as today). Saved `engine` settings stay.
// While the old engine still watches an in-vault folder, the filer leaves that folder alone and What is happening
// says so. Half-done files need nothing here: the filer files them again and an identical title merges.
// runCarryOver({ isMobile, atomic, save, engine, vaultPath }) -> { status: 'skipped' | 'no-engine' | 'copied' }
//   atomic: the plugin's filer settings object (this writes its .tuning, .inboxFolder and the once-flag .carriedOver);
//   the plugin owns the key it lives under. save(): persists it; engine: the old engine client ({ call(route) }).
// getPythonEngineHolding({ engine, vaultPath, folders }) -> { folder } | null: the in-vault folder (one of `folders`)
//   the old engine still watches, null when it is closed or watches nothing of this vault's.
// dropHeldFolders(folders, holding) -> the folders the filer may use; getPythonEngineWords(holding) -> the page line.
// Tested in Node: test/carry-over-engine.test.js.
const { cleanTuning } = require('../../../bolts/src/atomic-maintenance/tuning-settings.ts');

const STATUS_ROUTE = '/api/status?since=999999999';
const ENGINE_KEYS = {
  merge_style: 'mergeStyle',
  merge_floor: 'mergeFloor',
  candidate_floor: 'candidateFloor',
  link_floor: 'linkFloor',
  ask_floor: 'askFloor',
  top_k: 'topK'
};

/** @param {unknown} path @returns {string} slashes forward, none at the end */
const toSlashes = (path) =>
  String(path || '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '');

/** @returns {string|null} the path inside the vault ("Inbox/Raw"), or null when it is outside it */
function getPathInVault(vaultPath, absolutePath) {
  const root = toSlashes(vaultPath);
  const full = toSlashes(absolutePath);
  if (!root || full.length <= root.length + 1) return null;
  if (full.slice(0, root.length).toLowerCase() !== root.toLowerCase() || full[root.length] !== '/') return null;
  return full.slice(root.length + 1);
}

/** @returns {Promise<any|null>} the old engine's status, or null when it does not answer */
async function readStatus(engine, vaultPath) {
  try {
    return await engine.call(`${STATUS_ROUTE}&vault_path=${encodeURIComponent(vaultPath)}`);
  } catch (error) {
    return null;
  }
}

/** @returns {any|null} this vault's entry in the engine's list, found by its path */
function findThisVault(status, vaultPath) {
  const wanted = toSlashes(vaultPath).toLowerCase();
  const vaults = (status && Array.isArray(status.vaults) && status.vaults) || [];
  return vaults.find((vault) => toSlashes(vault && vault.path).toLowerCase() === wanted) || null;
}

/** @returns {Record<string, string|number>} the engine's tuning under the plugin's names; bad values are dropped */
function getTuningOf(status) {
  const engineSettings = (status && status.settings) || {};
  const renamed = {};
  for (const [engineKey, key] of Object.entries(ENGINE_KEYS)) {
    if (engineKey in engineSettings) renamed[key] = engineSettings[engineKey];
  }
  return cleanTuning(renamed).clean;
}

async function runCarryOver(options) {
  const { isMobile, atomic, save, engine, vaultPath } = options;
  if (isMobile || atomic.carriedOver) return { status: 'skipped' };
  const status = await readStatus(engine, vaultPath);
  atomic.carriedOver = true; // once, whether or not the old engine was there
  if (!status) {
    await save();
    return { status: 'no-engine' };
  }
  atomic.tuning = { ...(atomic.tuning || {}), ...getTuningOf(status) };
  const vault = findThisVault(status, vaultPath);
  const inbox = vault ? getPathInVault(vaultPath, vault.inbox) : null;
  if (inbox) atomic.inboxFolder = inbox; // Loom's filer watches one inbox folder
  await save();
  return { status: 'copied' };
}

async function getPythonEngineHolding(options) {
  const { engine, vaultPath, folders } = options;
  const status = await readStatus(engine, vaultPath);
  const vault = findThisVault(status, vaultPath);
  const inbox = vault ? getPathInVault(vaultPath, vault.inbox) : null;
  const held = inbox && (folders || []).find((folder) => toSlashes(folder).toLowerCase() === inbox.toLowerCase());
  return held ? { folder: held } : null;
}

const dropHeldFolders = (folders, holding) =>
  holding ? folders.filter((folder) => folder !== holding.folder) : folders;

const getPythonEngineWords = (holding) =>
  holding ? `The old engine is still filing ${holding.folder}. Close it to let Loom file here.` : '';

module.exports = { runCarryOver, getPythonEngineHolding, dropHeldFolders, getPythonEngineWords };
