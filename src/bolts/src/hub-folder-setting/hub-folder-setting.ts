// caps: hub-read
// Bolts (pure): the "Hub folder" setting. The hub is a folder outside the vault, so it is only used when the user (or
// the one-time adoption below) named it; nothing points outside the vault by default.
// getConfiguredHubFolder(saved) -> the typed path, trimmed, or '' (off) when none was chosen
// getAdoptedHubFolder(app, saved, isThere) -> the path to store ONCE for a desktop that never had the setting (saved is
//   undefined, not ''): the _hub folder beside this vault when isThere says it exists, so an existing set-up keeps
//   working with no visit to settings. null = store nothing (already set or turned off, no such folder, a phone).
// Tested in Node: test/hub-folder-setting/hub-folder-setting.test.js.
// kit requires (dev/tools/to-modules.js)
const { hubFolder: getSiblingHubFolder } = require('../hub/hub.ts');

function getConfiguredHubFolder(saved: unknown): string {
  return typeof saved === 'string' ? saved.trim() : '';
}

function getAdoptedHubFolder(app: any, saved: unknown, isThere: (dir: string) => boolean): string | null {
  if (saved !== undefined) return null;
  const beside = getSiblingHubFolder(app, '');
  return beside && isThere(beside) ? beside : null;
}

if (typeof module !== 'undefined') module.exports = { getConfiguredHubFolder, getAdoptedHubFolder };
