// caps: engine
// Kit: which config.toml the engine panel's "Open config.toml" button opens, and its two config texts. Pure;
// engine-ui.js does the opening.
// An engine with its OWN config opens that file, never the config in the engine's code folder.
// Obsidian's app.openWithDefaultApp(path) joins the path onto the vault folder, so it must get a path relative to the
// vault:
// an absolute one ends up as "<vault>\C:\..." and cannot be found.

const NOT_IN_CONFIG = 'This vault is not in config.toml yet. Add a [[vault]] block for it, then restart the engine.';
const NOT_IN_OWN_CONFIG =
  "This vault's own engine config does not match this folder. Open config.toml (button below) or reload the plugin.";

/** The part of Node's `path` module used here. */
interface PathApi {
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
  isAbsolute(path: string): boolean;
}

interface ConfigTargetInput {
  configPath?: string; // the engine's own config file
  folder?: string; // the engine's code folder, which holds the default config.toml
  basePath?: string; // the vault's folder on disk
  pathApi?: PathApi;
}

interface ConfigTarget {
  file: string;
  isOwn: boolean;
  openPath: string; // relative to the vault base, or '' when Obsidian cannot open the file
}

function getEngineConfigTarget({ configPath, folder, basePath, pathApi }: ConfigTargetInput): ConfigTarget {
  const ownConfig = String(configPath || '').trim();
  const codeFolder = String(folder || '').trim();
  const file = ownConfig || (codeFolder && pathApi ? pathApi.join(codeFolder, 'config.toml') : '');
  if (!file || !basePath || !pathApi) return { file, isOwn: !!ownConfig, openPath: '' };
  const relative = pathApi.relative(basePath, file);
  const openPath = !relative || pathApi.isAbsolute(relative) ? '' : relative; // an absolute result means another drive
  return { file, isOwn: !!ownConfig, openPath };
}

interface ConfigWordsInput {
  isOwn: boolean;
  file: string;
  basePath?: string;
  pathApi?: PathApi;
}

function getEngineConfigWords({ isOwn, file, basePath, pathApi }: ConfigWordsInput): {
  where: string;
  notInConfig: string;
} {
  if (!isOwn)
    return {
      where: 'Vault folders, inboxes, models and the rest are in config.toml in the engine folder.',
      notInConfig: NOT_IN_CONFIG
    };
  const relative = basePath && pathApi ? pathApi.relative(basePath, file) : file;
  return {
    where: `Vault folders, inboxes, models and the rest are in ${relative} (inside this vault's folder).`,
    notInConfig: NOT_IN_OWN_CONFIG
  };
}

if (typeof module !== 'undefined') module.exports = { getEngineConfigTarget, getEngineConfigWords };
