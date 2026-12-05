// caps: notes-read, notes-write, outside-vault
// The screenshots folder OUTSIDE the vault (iPhone Shortcuts save into iCloud, not into the vault), desktop only.
// Looks like the vault adapter (exists, read, write, mkdir, rename, list, readBinary, writeBinary) but takes full
// paths, so file-screenshot-notes can read intakes there and move them to the done folder beside it. Never deletes.
// getShotsFolder(env, vaultName, saved) -> the folder (forward slashes), or null when there is none to use
//   LOOM_SHOTS_FOLDER in env wins (tests and the test vault use it; nobody else needs to), then the saved "Phone
//   screenshots folder" setting, then the iCloud Shortcuts folder named after THIS vault (needs USERPROFILE and a name)
// makeOutsideInbox(fs, shotsDir) -> { adapter, shotsDir, doneDir }; doneDir is ..\done\shots beside shotsDir
const SHORTCUTS_PARTS = 'iCloudDrive/iCloud~is~workflow~my~workflows/Obsidian';
const INBOX_PARTS = '_phone-inbox/shots';
const TRAILING_SLASH = new RegExp('/$');
const DONE_SIBLING = '/done/shots';

const toForwardSlashes = (path: string): string => path.replace(/\\/g, '/');

function getShotsFolder(env: Record<string, string | undefined>, vaultName?: string, saved?: unknown): string | null {
  if (env.LOOM_SHOTS_FOLDER) return toForwardSlashes(env.LOOM_SHOTS_FOLDER);
  if (typeof saved === 'string' && saved.trim()) return toForwardSlashes(saved.trim()).replace(TRAILING_SLASH, '');
  if (!env.USERPROFILE || !vaultName) return null;
  const home = toForwardSlashes(env.USERPROFILE).replace(TRAILING_SLASH, '');
  return `${home}/${SHORTCUTS_PARTS}/${vaultName}/${INBOX_PARTS}`;
}

function makeOutsideAdapter(nodeFs: any) {
  const files = nodeFs.promises;
  const isPresent = (path: string): Promise<boolean> =>
    files.access(path).then(
      () => true,
      () => false
    );
  const getNames = (folder: string, entries: any[], isFolder: boolean): string[] =>
    entries.filter((entry) => entry.isDirectory() === isFolder).map((entry) => `${folder}/${entry.name}`);
  return {
    exists: isPresent,
    read: (path: string): Promise<string> => files.readFile(path, 'utf8'),
    write: (path: string, text: string) => files.writeFile(path, text, 'utf8'),
    readBinary: (path: string) => files.readFile(path),
    writeBinary: (path: string, bytes: any) => files.writeFile(path, Buffer.from(bytes)),
    mkdir: (path: string) => files.mkdir(path, { recursive: true }),
    rename: async (source: string, target: string) => {
      if (await isPresent(target)) throw new Error(`Will not overwrite ${target}`);
      await files.rename(source, target);
    },
    list: async (folder: string) => {
      const entries = await files.readdir(folder, { withFileTypes: true });
      return { files: getNames(folder, entries, false), folders: getNames(folder, entries, true) };
    }
  };
}

function makeOutsideInbox(nodeFs: any, shotsDir: string) {
  const folder = toForwardSlashes(shotsDir).replace(/\/$/, '');
  const parent = folder.slice(0, folder.lastIndexOf('/'));
  return {
    adapter: makeOutsideAdapter(nodeFs),
    shotsDir: folder,
    doneDir: `${parent}${DONE_SIBLING}`,
    isOutside: true
  };
}

if (typeof module !== 'undefined') module.exports = { getShotsFolder, makeOutsideInbox };
