// caps: hub-read
'use strict';
// The "Hub folder" setting of Loom Personal: where the hub folder is (an absolute folder on this PC; empty = off, the
// phone never has one). Every place that reaches the hub reads it here, so the setting is the one answer.
// getHubDirOf(plugin) -> the folder to use, or '' (off)
// storeSiblingHub(plugin, deps?) -> true when it stored a folder: a one-time step on a desktop that never had the
//   setting: a _hub folder beside this vault is stored, so an existing set-up keeps working with no visit to settings.
//   Never when the setting was saved (even as '' = off). deps: { isThere(dir) } for tests (default: Node existsSync).
// Run: node dev/loom/plugins/loom-personal/test/hub-setting.test.js
const {
  getConfiguredHubFolder,
  getAdoptedHubFolder
} = require('../../../bolts/src/hub-folder-setting/hub-folder-setting.ts');
const { optional } = require('../../../bolts/src/text/text.ts');

const getHubDirOf = (plugin) => getConfiguredHubFolder(plugin.settings.hubFolder);

function getIsThere(dir) {
  const nodeFs = optional('fs');
  return !!nodeFs && nodeFs.existsSync(dir);
}

/** @param {any} plugin @param {{ isThere?: (dir: string) => boolean }} [deps] */
async function storeSiblingHub(plugin, deps = {}) {
  const adopted = getAdoptedHubFolder(plugin.app, plugin.settings.hubFolder, deps.isThere || getIsThere);
  if (adopted === null) return false;
  Object.assign(plugin.settings, { hubFolder: adopted });
  try {
    await plugin.saveSettings();
  } catch (error) {
    console.warn('Loom Personal: could not save the Hub folder', error);
  }
  return true;
}

module.exports = { getHubDirOf, storeSiblingHub };
