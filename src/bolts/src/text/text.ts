// caps: notes-read, notes-write, engine
// Small text, date and path helpers every plugin had its own copy of. Pure: no Obsidian, tested in Node.
// Names start with "kt" so they never clash with a plugin's own names inside one main.js (optional is the exception:
// plugins drop their own copy). All are function declarations, so code placed above the kit block can use them too.
// A part file tested on its own in Node (pouch.js) picks them up with
//   const KT = typeof ktDay === 'function' ? { ktDay, ... } : require('../../shared/text.js');
function optional(name: string): any {
  // fs, path, os or child_process (the caps header relies on this list), or null on mobile; any other name is refused
  try {
    if (name === 'fs') return require('fs');
    if (name === 'path') return require('path');
    if (name === 'os') return require('os');
    if (name === 'child_process') return require('child_process');
  } catch (error) {
    return null;
  }
  return null;
}
function getKtPad(count: number | string): string {
  return String(count).padStart(2, '0');
}
function ktDay(date: Date): string {
  return `${date.getFullYear()}-${getKtPad(date.getMonth() + 1)}-${getKtPad(date.getDate())}`;
} // 2026-10-18 (local)
function ktClock(date: Date): string {
  return `${getKtPad(date.getHours())}:${getKtPad(date.getMinutes())}`;
} // 09:05
function ktDaysBetween(fromDay: string, toDay: string): number {
  return Math.floor((Date.parse(toDay + 'T12:00:00') - Date.parse(fromDay + 'T12:00:00')) / 86400000);
} // two ktDay strings
function getKtMmss(seconds: number): string {
  return `${getKtPad(Math.floor(seconds / 60))}:${getKtPad(seconds % 60)}`;
} // recording timer
function ktSquash(text: any): string {
  return String(text == null ? '' : text)
    .replace(/\s+/g, ' ')
    .trim();
} // one line, single spaces
function ktBase(path: string): string {
  return String(path).split('/').pop()!.replace(/\.md$/i, '');
} // note name from a vault path
function getKtTidyPath(path: any): string {
  return String(path || '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '')
    .toLowerCase();
} // compare paths across \ and /
function getKtSamePath(a: any, b: any): boolean {
  return getKtTidyPath(a) === getKtTidyPath(b);
}
function ktVaultBase(app: any): string {
  const adapter = app && app.vault && app.vault.adapter;
  return adapter && typeof adapter.getBasePath === 'function' ? adapter.getBasePath() : '';
} // the vault's folder on disk ('' on mobile)
function getKtPlural(count: number, one: string, many?: string): string {
  return `${count} ${count === 1 ? one : many || one + 's'}`;
} // 1 file, 3 files
// a title that is safe as a file name: no \ / : * ? " < > | # ^ [ ], no trailing punctuation, at most `max` letters
function ktSafeName(title: any, maxLength?: number): string {
  const cleaned = String(title || '')
    .replace(/[\\/:*?"<>|#^\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;:!?…\s]+$/, '');
  return cleaned.slice(0, maxLength || 60).trim();
}

// a kit method set onto a plugin class, the way class methods are (not enumerable; getters kept)
function kitMix(pluginClass: { prototype: any }, methods: object) {
  const descriptors = Object.getOwnPropertyDescriptors(methods);
  for (const key of Object.keys(descriptors)) descriptors[key].enumerable = false;
  Object.defineProperties(pluginClass.prototype, descriptors);
  return pluginClass;
}
// --- from Worldkeeper (2026-10-18): names, lists and stamps every plugin can use ---
function getKtEscapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function trimKtSlashes(path: any): string {
  return String(path || '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .trim();
}
function getKtDir(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
} // folder of a vault path
function getKtInside(path: string, dir: string): boolean {
  return !!dir && path.toLowerCase().startsWith(dir.toLowerCase() + '/');
}
function getKtStamp(date: Date): string {
  return `${ktDay(date)} ${getKtPad(date.getHours())}${getKtPad(date.getMinutes())}`;
} // 2026-10-18 0905
function getKtSameText(a: any, b: any): boolean {
  return (
    ktSquash(a)
      .toLowerCase()
      .replace(/[.!?]+$/, '') ===
    ktSquash(b)
      .toLowerCase()
      .replace(/[.!?]+$/, '')
  );
}
function getKtList(value: any): string[] {
  if (value == null) return [];
  if (Array.isArray(value))
    return value
      .filter((item) => item != null)
      .map((item) => ktSquash(item))
      .filter(Boolean);
  return String(value).split(',').map(ktSquash).filter(Boolean);
}
function getKtText(value: any): string {
  if (value == null) return '';
  // some YAML readers turn 2026-10-06 into a date
  if (value instanceof Date) return isNaN(value as any) ? '' : value.toISOString().slice(0, 10);
  return ktSquash(value);
}
function getKtHash(text: string): string {
  let hashA = 0x811c9dc5;
  let hashB = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const charCode = text.charCodeAt(i);
    hashA = Math.imul(hashA ^ charCode, 0x01000193);
    hashB = (Math.imul(hashB ^ charCode, 0x85ebca6b) + hashA) | 0;
  }
  return (hashA >>> 0).toString(16).padStart(8, '0') + (hashB >>> 0).toString(16).padStart(8, '0');
}
const KT_ARTICLES = /^(the|a|an)\s+/i;
const KT_RESERVED = new Set([
  'con',
  'prn',
  'aux',
  'nul',
  'com1',
  'com2',
  'com3',
  'com4',
  'com5',
  'com6',
  'com7',
  'com8',
  'com9',
  'lpt1',
  'lpt2',
  'lpt3',
  'lpt4',
  'lpt5',
  'lpt6',
  'lpt7',
  'lpt8',
  'lpt9'
]);
const KT_FILLER = new Set([
  'of',
  'the',
  'and',
  'in',
  'on',
  'at',
  'to',
  'for',
  'from',
  'a',
  'an',
  'de',
  'la',
  'le',
  'von',
  'van',
  'der'
]);
function getKtStem(word: string): string {
  // just enough to make "Dog" and "Dogs" one page
  const lower = word.toLowerCase();
  if (lower.length <= 3) return lower;
  if (lower.endsWith('ies') && lower.length > 4) return lower.slice(0, -3) + 'y';
  if (lower.endsWith('ves') && lower.length > 4) return lower.slice(0, -3) + 'f';
  if (/(sses|xes|ches|shes|zes)$/.test(lower)) return lower.slice(0, -2);
  if (lower.endsWith('s') && !/(ss|us|is)$/.test(lower)) return lower.slice(0, -1);
  return lower;
}
function ktNameWords(name: any): string[] {
  const plain = ktSquash(name).toLowerCase().replace(/[‘’]/g, "'").replace(KT_ARTICLES, '').replace(/'s\b/g, '');
  return plain
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
    .map(getKtStem);
}
function getKtNameKey(name: any): string {
  return ktNameWords(name).join(' ');
}
function ktNameTokens(name: any): string[] {
  return ktNameWords(name).filter((word) => word.length >= 3 && !KT_FILLER.has(word));
}
function getKtSafeTitle(name: any, maxLength?: number, keepArticle?: boolean): string {
  // a note name that is legal on Windows and cannot break a [[link]]
  let title = ktSquash(name);
  // before the next step, or the "A" of "A/B" would be taken for an article
  if (!keepArticle) title = title.replace(KT_ARTICLES, '');
  title = ktSquash(title.replace(/[\\/:*?"<>|#^[\]\x00-\x1f]/g, ' '));
  title = title
    .replace(/^[.\s]+/, '')
    .slice(0, maxLength || 80)
    .replace(/[.\s]+$/, '');
  if (!title) title = 'Untitled';
  if (KT_RESERVED.has(title.toLowerCase())) title += ' page';
  return title[0].toUpperCase() + title.slice(1);
}
function getKtUniqueName(name: string, taken: Set<string>): string {
  let unique = name;
  for (let attempt = 2; taken.has(unique.toLowerCase()); attempt++) unique = `${name} (${attempt})`;
  return unique;
}
function getKtFirstWords(text: any, count: number): string {
  return ktSquash(text).split(' ').slice(0, count).join(' ');
}

// "2026-10-07 0514 The sky is blue" -> "The sky is blue": the date is shown beside it anyway
function getKtSourceLabel(source: any): string {
  return String(source).replace(/^\d{4}-\d{2}-\d{2} \d{4} /, '') || String(source);
}

function getKtWhen(iso: string | number | Date): string {
  const date = new Date(iso);
  if (isNaN(date as any)) return '';
  const isToday = ktDay(new Date()) === ktDay(date);
  const time = `${getKtPad(date.getHours())}:${getKtPad(date.getMinutes())}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return isToday ? time : `${date.getDate()} ${months[date.getMonth()]}, ${time}`;
}

function getKtEstimate(minutes: any): string {
  const rounded = Math.round(Number(minutes) || 0);
  if (rounded <= 0) return '';
  if (rounded < 60) return rounded + ' min';
  const hours = Math.round((rounded / 60) * 2) / 2;
  return hours + ' h';
}

// "EST 02:00" readout: minutes as mm:ss
function getKtEstClock(minutes: any): string {
  const rounded = Math.round(Number(minutes) || 0);
  return rounded > 0 ? String(rounded).padStart(2, '0') + ':00' : '';
}

// redraw only when the data changed: seen holds what each key last showed (from the engine board and Worldkeeper)
function getKitChanged(seen: Record<string, string>, key: string, payload: any): boolean {
  const signature = JSON.stringify(payload);
  if (seen[key] === signature) return false;
  seen[key] = signature;
  return true;
}

if (typeof module !== 'undefined')
  module.exports = {
    optional,
    kitMix,
    getKtPad,
    ktDay,
    ktClock,
    ktDaysBetween,
    getKtMmss,
    ktSquash,
    ktBase,
    getKtTidyPath,
    getKtSamePath,
    ktVaultBase,
    getKtPlural,
    ktSafeName,
    getKtEscapeRegExp,
    trimKtSlashes,
    getKtDir,
    getKtInside,
    getKtStamp,
    getKtSameText,
    getKtList,
    getKtText,
    getKtHash,
    KT_ARTICLES,
    KT_RESERVED,
    KT_FILLER,
    getKtStem,
    ktNameWords,
    getKtNameKey,
    ktNameTokens,
    getKtSafeTitle,
    getKtUniqueName,
    getKtFirstWords,
    getKtSourceLabel,
    getKtWhen,
    getKtEstimate,
    getKtEstClock,
    getKitChanged
  };
