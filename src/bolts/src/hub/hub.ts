// caps: hub-read
// Hub reader/writer: the ONLY coupling between plugins is small files in <Documents>\Obsidian\_hub.
// createHub(dir, { fs, path, readOnly, who }): fs/path are Node's (Obsidian desktop: require them); readOnly = a
// sink such as My Therapist (Therapy never writes to the hub); who = this plugin's name, stamped into what it writes.
//
// Reading and marking only: the creators (new captures, new records, edits, archive) live in hub-send.ts, which a
// a build that never sends need not bundle.
//
// Captures  inbox\YYYYMMDD-HHMMSS-<source>[-n].md   body = raw words; optional first line "feeling: <word>".
// Records   <kind>\<id>.md  (kind: cards | slips)   flat frontmatter + body:
//             v: 1            format version; a reader never rewrites a record whose v is newer than it knows
//             id: ...         stable; the file name is only a copy of it
//             to: personal    which vault may show it (need-to-know)
//             rev: 3          bumped on every save; a save with a stale rev is refused (two windows, one card)
//             by / updated    last writer and time
//           Unknown keys are kept as they are, so a newer plugin can add fields without breaking an older one.
// kit requires (dev/tools/to-modules.js)
const { optional, ktVaultBase } = require('../text/text.ts');
const HUB_FORMAT = 1;
const HUB_KINDS = ['cards', 'slips', 'sends'];

interface HubDeps {
  fs: any; // Node's fs
  path: any; // Node's path
  readOnly?: boolean; // a sink that never writes to the hub
  who?: string; // this plugin's name, stamped into what it writes
}

/** A record as read from the hub: the frontmatter keys, plus the body. Unknown keys are kept as they are. */
interface HubRecord {
  id?: string;
  v: number;
  rev: number;
  to?: string;
  by?: string;
  updated?: string;
  body: string;
  tooNew?: boolean; // the file's format version is newer than this reader knows
  [key: string]: any;
}

interface HubCapture {
  name: string;
  at: string; // YYYYMMDD-HHMMSS
  source: string;
  feeling?: string | null;
  text?: string;
}

type UpdateResult =
  { ok: true; record: HubRecord } | { ok: false; reason: 'changed' | 'too-new' | 'missing'; current: HubRecord | null };

const getSafeId = (recordId: unknown) => {
  if (!/^[A-Za-z0-9-]{1,80}$/.test(String(recordId))) throw new Error('bad hub id: ' + recordId);
  return String(recordId);
};

function parseCaptureName(name: string): HubCapture {
  const match = /^(\d{8}-\d{6})-([a-z]+)(?:-\d+)?\.md$/.exec(name);
  return match ? { name, at: match[1], source: match[2] } : { name, at: '', source: 'unknown' };
}

function parseRecord(raw: string): HubRecord {
  const text = String(raw).replace(/\r\n/g, '\n');
  const frontmatter = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  const record: HubRecord = { body: frontmatter ? text.slice(frontmatter[0].length) : text, v: 0, rev: 0 };
  if (frontmatter) {
    for (const line of frontmatter[1].split('\n')) {
      const field = /^([A-Za-z_][\w-]*):\s?(.*)$/.exec(line);
      if (field) record[field[1]] = field[2];
    }
  }
  record.v = Number(record.v) || 0;
  record.rev = Number(record.rev) || 0;
  record.tooNew = record.v > HUB_FORMAT;
  return record;
}
function formatRecord(record: HubRecord): string {
  const firstKeys = ['v', 'id', 'to', 'rev', 'by', 'updated'];
  const notWritten = new Set(['body', 'tooNew']);
  const keys = firstKeys
    .filter((key) => record[key] !== undefined)
    .concat(Object.keys(record).filter((key) => !firstKeys.includes(key) && !notWritten.has(key)));
  const getFieldLine = (key: string) => {
    const value = String(record[key]);
    if (/\n/.test(value)) throw new Error('hub field "' + key + '" must be one line');
    return key + ': ' + value;
  };
  return '---\n' + keys.map(getFieldLine).join('\n') + '\n---\n' + (record.body || '');
}

// p = the hub's parts: { p (join under the hub), kindDir, safeId, mustWrite, who, fs, path }
const getHubMarkdownNames = (p: any, folder: string): string[] => {
  try {
    return p.fs
      .readdirSync(folder)
      .filter((name: string) => name.endsWith('.md'))
      .sort();
  } catch (error) {
    return [];
  }
};

// rewrite a record that already exists: .tmp then rename, so a reader never sees half a file
function getHubRewrite(p: any, file: string, text: string) {
  p.mustWrite();
  if (!p.fs.existsSync(file)) throw new Error('hub-read may only rewrite a record that exists');
  p.fs.writeFileSync(file + '.tmp', text, 'utf8');
  p.fs.renameSync(file + '.tmp', file);
}

function readHubCapture(p: any, name: string): HubCapture {
  const raw = p.fs.readFileSync(p.p('inbox', p.path.basename(name)), 'utf8').replace(/\r\n/g, '\n');
  const feelingLine = /^feeling: ([a-z]+)\n/.exec(raw);
  return {
    ...parseCaptureName(p.path.basename(name)),
    feeling: feelingLine ? feelingLine[1] : null,
    text: (feelingLine ? raw.slice(feelingLine[0].length) : raw).trim()
  };
}

function getHubGetRecord(p: any, kind: string, recordId: string): HubRecord | null {
  try {
    return parseRecord(p.fs.readFileSync(p.path.join(p.kindDir(kind), getSafeId(recordId) + '.md'), 'utf8'));
  } catch (error) {
    return null;
  }
}

// filter.to: only records addressed to that vault (a vault shows only what is addressed to it)
function getHubListRecords(p: any, kind: string, filter?: { to?: string }): HubRecord[] {
  const found: HubRecord[] = [];
  for (const fileName of getHubMarkdownNames(p, p.kindDir(kind))) {
    const record = getHubGetRecord(p, kind, fileName.slice(0, -3));
    if (record && record.id && (!filter || !filter.to || record.to === filter.to)) found.push(record);
  }
  return found;
}

// Save a record that already exists (a mark such as status: filed). Pass the record as it was read (its rev). Returns
// { ok: true, record } or { ok: false, reason: 'changed' | 'too-new' | 'missing', current } so the caller re-reads
// and shows the fresh one.
function updateHubRecord(p: any, kind: string, record: HubRecord): UpdateResult {
  p.mustWrite();
  const recordId = getSafeId(record.id);
  const current = getHubGetRecord(p, kind, recordId);
  if (!current) return { ok: false, reason: 'missing', current };
  if (current.tooNew) return { ok: false, reason: 'too-new', current };
  if (current.rev !== (Number(record.rev) || 0)) return { ok: false, reason: 'changed', current };
  const next = { ...record, v: HUB_FORMAT, id: recordId, rev: current.rev + 1, by: p.who, updated: new Date().toISOString() };
  getHubRewrite(p, p.path.join(p.kindDir(kind), recordId + '.md'), formatRecord(next));
  return { ok: true, record: parseRecord(formatRecord(next)) };
}

function createHub(dir: string, deps: HubDeps) {
  const { fs, path } = deps;
  const who = deps.who || 'unknown';
  const getInHub = (...parts: string[]) => path.join(dir, ...parts);
  const writeMust = () => {
    if (deps.readOnly) throw new Error('this plugin may not write to the hub');
  };
  const getKindDir = (kind: string) => {
    if (!HUB_KINDS.includes(kind)) throw new Error('unknown hub kind: ' + kind);
    return getInHub(kind);
  };
  // parts: what hub-send.ts builds on (one set of folder rules and one record format for readers and senders)
  const parts = { p: getInHub, kindDir: getKindDir, safeId: getSafeId, mustWrite: writeMust, who, fs, path };
  return {
    dir,
    format: HUB_FORMAT,
    parts,
    listInbox: () => getHubMarkdownNames(parts, getInHub('inbox')).map(parseCaptureName),
    readCapture: (name: string) => readHubCapture(parts, name),
    getRecord: (kind: string, recordId: string) => getHubGetRecord(parts, kind, recordId),
    listRecords: (kind: string, filter?: { to?: string }) => getHubListRecords(parts, kind, filter),
    updateRecord: (kind: string, record: HubRecord) => updateHubRecord(parts, kind, record),
    parseRecord,
    formatRecord
  };
}
// Where the hub is: the plugin's "hub folder" setting, else _hub beside the vault (<Documents>Obsidian_hub).
function hubFolder(app: any, setting?: string): string {
  if (setting) return setting;
  const vaultBase = ktVaultBase(app);
  const path = optional('path');
  return vaultBase && path ? path.join(vaultBase, '..', '_hub') : '';
}

interface HubPlaceOptions {
  who: string; // this plugin's name
  onNew?: (plugin: any) => void; // runs each time the hub object is made again
  make?: (dir: string, deps: HubDeps) => any; // the hub maker; default createHub
}

// hubPlace(MyPlugin, { who, onNew, make }) gives the plugin vaultBase(), hubDir(), hubReady(), realHub(), a "hub"
// getter and
// hubProxy(). The hub object is made again when the folder setting changes; onNew(plugin) runs then (Dealer drops its
// dealer). hubProxy() always reaches the current hub, so a part file can keep it while the setting changes.
// make = the hub maker (default createHub; a plugin that sends passes createSendingHub from hub-send.ts).
// The plugin provides: app, settings.hubFolder.
function getHubPlace(PluginClass: any, options: HubPlaceOptions) {
  const fileSystem = optional('fs');
  const path = optional('path');
  const methods = {
    vaultBase() {
      return ktVaultBase(this.app);
    },
    hubDir() {
      return hubFolder(this.app, this.settings.hubFolder);
    },
    hubReady() {
      try {
        return !!(fileSystem && path && this.hubDir() && fileSystem.existsSync(this.hubDir()));
      } catch (error) {
        return false;
      }
    },
    realHub() {
      if (!this.hubMade || this.hubAt !== this.hubDir()) {
        this.hubAt = this.hubDir();
        this.hubMade = (options.make || createHub)(this.hubAt, { fs: fileSystem, path, who: options.who });
        if (options.onNew) options.onNew(this);
      }
      return this.hubMade;
    },
    hubProxy() {
      const plugin = this;
      return new Proxy(
        {},
        {
          get:
            (_target, method) =>
            (...args) =>
              plugin.realHub()[method](...args)
        }
      );
    }
  };
  Object.assign(PluginClass.prototype, methods);
  Object.defineProperty(PluginClass.prototype, 'hub', {
    get() {
      return this.realHub();
    },
    configurable: true
  });
  return PluginClass;
}
if (typeof module !== 'undefined') module.exports = { createHub, hubFolder, getHubPlace, HUB_FORMAT, HUB_KINDS };
