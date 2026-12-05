// caps: hub-send
// The hub's creators: new captures, new records, edits to waiting captures, archive and restore. A vault that must
// never send
// does not need to bundle this file; it reads and marks records through hub.ts only.
// createSendingHub(dir, deps) = createHub(dir, deps) plus addCapture, editCapture, archiveCapture, restoreCapture,
// putRecord, writeAtomic.
// kit requires (dev/tools/to-modules.js)
const { createHub } = require('../hub/hub.ts');

/** A date as YYYYMMDD-HHMMSS in local time, the stamp in capture file names. */
function stampOf(date: Date): string {
  const getTwoDigits = (count: number) => String(count).padStart(2, '0');
  const day = `${date.getFullYear()}${getTwoDigits(date.getMonth() + 1)}${getTwoDigits(date.getDate())}`;
  const time = `${getTwoDigits(date.getHours())}${getTwoDigits(date.getMinutes())}${getTwoDigits(date.getSeconds())}`;
  return `${day}-${time}`;
}

/** createHub's answer plus the creators. `deps` are the same as createHub's: fs and path (Node's), readOnly, who. */
function createSendingHub(dir: string, deps: { fs: any; path: any; readOnly?: boolean; who?: string }) {
  const hub = createHub(dir, deps);
  const { p: inHub, kindDir, safeId, mustWrite, who, fs, path } = hub.parts;

  // write under .tmp then rename, so a reader never sees half a file
  function writeAtomic(file: string, text: string) {
    mustWrite();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', text, 'utf8');
    fs.renameSync(file + '.tmp', file);
  }

  // a new capture in the inbox: <stamp>-<source>[-n].md, written whole (from Tucker's "drop it in the pouch"); returns
  // the file name
  function addCapture(text: string, source?: string): string {
    mustWrite();
    const stamp = stampOf(new Date());
    const cleanSource = String(source || who).replace(/[^A-Za-z0-9-]/g, '') || 'note';
    let name = `${stamp}-${cleanSource}.md`;
    let attempt = 2;
    while (fs.existsSync(inHub('inbox', name))) name = `${stamp}-${cleanSource}-${attempt++}.md`;
    writeAtomic(inHub('inbox', name), String(text).trim() + '\n');
    return name;
  }

  // Fix the words of a waiting capture (dictation slips); the feeling line stays.
  function editCapture(name: string, text: string): boolean {
    mustWrite();
    const capture = hub.readCapture(name);
    const body = String(text || '').trim();
    if (!body) return false;
    writeAtomic(
      inHub('inbox', path.basename(name)),
      (capture.feeling ? 'feeling: ' + capture.feeling + '\n' : '') + body + '\n'
    );
    return true;
  }

  // acted on: moved to archive\YYYYMM\, never deleted (a month per folder keeps listings short for years)
  function getArchiveCapture(name: string): string {
    mustWrite();
    const baseName = path.basename(name);
    const month = (/^(\d{6})/.exec(baseName) || [])[1] || 'undated';
    fs.mkdirSync(inHub('archive', month), { recursive: true });
    fs.renameSync(inHub('inbox', baseName), inHub('archive', month, baseName));
    return inHub('archive', month, baseName);
  }
  function restoreCapture(archivedFile: string) {
    mustWrite();
    fs.renameSync(archivedFile, inHub('inbox', path.basename(archivedFile)));
  } // for "undo last run"

  // Save a record. New: no id needed. Existing: pass the record as it was read (its rev); that part is hub.ts
  // updateRecord.
  // Returns { ok: true, record } or { ok: false, reason: 'changed' | 'too-new', current }.
  function putRecord(kind: string, record: { id?: string; [key: string]: any }) {
    mustWrite();
    const recordId = safeId(record.id || stampOf(new Date()) + '-' + Math.random().toString(36).slice(2, 6));
    const current = hub.getRecord(kind, recordId);
    if (current) return hub.updateRecord(kind, Object.assign({}, record, { id: recordId }));
    const next = { ...record, v: hub.format, id: recordId, rev: 1, by: who, updated: new Date().toISOString() };
    writeAtomic(path.join(kindDir(kind), recordId + '.md'), hub.formatRecord(next));
    return { ok: true, record: hub.parseRecord(hub.formatRecord(next)) };
  }

  return Object.assign({}, hub, { addCapture, editCapture, archiveCapture: getArchiveCapture, restoreCapture, putRecord, writeAtomic });
}

if (typeof module !== 'undefined') module.exports = { createSendingHub };
