// caps: engine, network
'use strict';
// Loom Personal: the old Python engine's carry-over, wired. Desktop only. On the first load of this version the old
// engine's tuning and in-vault inbox are copied into the saved `filing` setting (once per vault on this device, the
// flag is in local storage); on every run the plugin asks whether the old engine still watches the inbox folder, and
// if so the filer leaves it alone and What is happening says so. Nothing is read but the old client's status answer.
// Tested in Node: test/carry-over-wiring.test.js (and the logic in test/carry-over-engine.test.js).
const { optional } = require('../../../bolts/src/text/text.ts');
const { createEngine } = require('../../../bolts/src/engine/engine.ts');
const { getWhCleanFiling } = require('../../../shuttle/src/look/look.ts');
const { runCarryOver, getPythonEngineHolding, getPythonEngineWords } = require('./carry-over-engine.js');

const DONE_KEY = 'loom-carried-over-from-old-engine';

/** @returns {object|null} the old engine's client (it reads its own token as before); null where it cannot run */
function makePythonEngine(plugin) {
  if (plugin.isPhone) return null; // before any Node module is asked for (Obsidian logs that as an error)
  const fileSystem = optional('fs');
  const path = optional('path');
  const vaultPath = plugin.vaultPath();
  if (!fileSystem || !path || !vaultPath) return null;
  const { requestUrl } = require('obsidian');
  const request = async (url, init) => {
    const reply = await requestUrl({ url, ...init, throw: false });
    let json;
    try {
      json = reply.json;
    } catch (error) {
      json = undefined; // not JSON: the client reports the status
    }
    return { status: reply.status, json };
  };
  const folder = ((plugin.settings || {}).engine || {}).engineFolder;
  return createEngine({ fs: fileSystem, path, request, folder, vaultPath });
}

function getCarryOverMethods() {
  return {
    /** @this {any} the old engine client, or null on a phone or without a vault path (tests replace this) */
    getPythonEngine() {
      return makePythonEngine(this);
    },
    /** @this {any} once: copies the old engine's tuning and in-vault inbox into the saved filing setting */
    async carryOverOnce() {
      const engine = this.getPythonEngine();
      const { app } = this;
      if (!engine || !app.loadLocalStorage || app.loadLocalStorage(DONE_KEY)) return null;
      const filing = getWhCleanFiling(this.settings.filing);
      const atomic = { tuning: filing.tuning, inboxFolder: filing.inboxFolder };
      const result = await runCarryOver({
        isMobile: false,
        atomic,
        save: async () => {},
        engine,
        vaultPath: this.vaultPath()
      });
      app.saveLocalStorage(DONE_KEY, '1');
      if (result.status === 'copied') await this.saveFiling({ tuning: atomic.tuning, inboxFolder: atomic.inboxFolder });
      return result;
    },
    /** @this {any} asks whether the old engine still watches the inbox folder; the answer is kept for the filer */
    async lookForPythonEngine() {
      const engine = this.getPythonEngine();
      const folders = [this.getFilingFolders().inboxFolder];
      this.atomic.holding = engine
        ? await getPythonEngineHolding({ engine, vaultPath: this.vaultPath(), folders })
        : null;
    },
    /** @this {any} the What is happening line while the old engine still files the inbox ('' otherwise) */
    getPythonEngineLine() {
      return getPythonEngineWords(this.atomic.holding);
    }
  };
}

if (typeof module !== 'undefined') module.exports = { getCarryOverMethods, makePythonEngine };
