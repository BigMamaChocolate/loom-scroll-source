// caps: none
// Tapestry (view): the Folder names page: one group (a heading, then one text row per vault folder Loom writes into),
// each row showing today's name until the user types another. A row saves the cleaned name; an empty row, or today's
// name, takes it back to the default. Notes already in an old folder stay where they are. The Inbox folder row is the
// filing setting (saved through saveFiling, as the Folders page of Behind the scenes does); the Scratch page row is
// the page's note path. Two rows name a folder on this computer, outside the vault (desktop only, so a phone does
// not show them): the Hub folder (empty = off) and the Phone screenshots folder (empty = the iCloud Shortcuts folder
// named after this vault). Loom Personal shows every row; Loom-Pages the ones its page uses (the Inbox folder
// too: a sent thought lands there). `tab` is the settings tab.
// Tested in Node: tapestry/test/settings/folders-page.test.js.
const { Setting, Notice, normalizePath } = require('obsidian');
const { drawHint, drawBox, drawFieldRow } = require('./page-controls.ts');
const { FOLDER_DEFAULTS, getFoldersOf, getFolderPatch } = require('../../../shuttle/src/look/folders-settings.ts');
const { getWhCleanScratchPagePath } = require('../../../shuttle/src/look/look-settings.ts');
const { getCleanPark } = require('../../../shuttle/src/home/park-note.ts');
const { getCheckedFolder, getCheckedPage, getClashingKey } = require('../../../shuttle/src/look/folder-entry.ts');
const { getWhCleanHubFolder, getWhCleanShotsFolder } = require('../../../shuttle/src/look/folders-settings.ts');

const HINT =
  'Loom saves to and looks in these folders. If you change a name, Loom uses the new folder from then on. ' +
  'Notes already in the old folder stay there, and Loom stops seeing them until you move them yourself.';
const HEADING = 'Where Loom saves things';
const PAGE_KEY = 'scratchPagePath';
const HUB_KEY = 'hubFolder';
const SHOTS_KEY = 'shotsFolder';
const OUTSIDE_KEYS: string[] = [HUB_KEY, SHOTS_KEY];
const HUB_PLACEHOLDER = 'Off';
const SHOTS_PLACEHOLDER = 'The iCloud Shortcuts folder of this vault';
const RAW_BOX_KEY = 'inboxRaw';
const DEFAULT_PAGE = 'Scratch.md';

// every label is a draft the user approves
const LABELS: Record<string, string> = {
  scratchPagePath: 'Scratch page',
  hubFolder: 'Hub folder (this computer)',
  shotsFolder: 'Phone screenshots folder (desktop)',
  scratch: 'Scratch notes',
  scratchLetGo: 'Scratch, let go',
  inboxRaw: 'Inbox folder',
  parkInbox: 'Park folder',
  sources: 'Sources folder',
  zettels: 'Notes folder (Zettels)',
  attachments: 'Attachments folder',
  startHere: 'Start here folder',
  screenshots: 'Screenshot notes',
  screenshotPictures: 'Screenshot pictures',
  screenshotsLetGo: 'Screenshots, let go',
  voice: 'Voice notes',
  photos: 'Photo notes',
  photoPictures: 'Photo pictures',
  clips: 'Clip notes',
  clipPictures: 'Clip pictures',
  links: 'Link notes',
  linkPictures: 'Link pictures',
  youtubeNotes: 'YouTube notes',
  youtubePictures: 'YouTube pictures',
  events: 'Events',
  people: 'People',
  projects: 'Projects',
  tasks: 'Tasks',
  daily: 'Daily notes',
  quotes: 'Quote pictures',
  tucker: 'Task inbox',
  tuckerDone: 'Task inbox, done'
};

const PERSONAL_FOLDER_KEYS: string[] = [PAGE_KEY, ...Object.keys(FOLDER_DEFAULTS), ...OUTSIDE_KEYS];
const PAGES_FOLDER_KEYS: string[] = ['scratch', 'scratchLetGo', RAW_BOX_KEY, PAGE_KEY];

/** @returns what the row for `key` shows now */
function getRowValue(settings: any, key: string): string {
  if (key === PAGE_KEY) return getWhCleanScratchPagePath(settings[PAGE_KEY]);
  if (key === HUB_KEY) return getWhCleanHubFolder(settings[HUB_KEY]) || '';
  if (key === SHOTS_KEY) return getWhCleanShotsFolder(settings[SHOTS_KEY]);
  return getFoldersOf(settings)[key];
}

// the rows that are another setting's folder: the filing folders (saved through saveFiling) and the Park folder
const FILING_FIELDS: Record<string, string> = {
  [RAW_BOX_KEY]: 'inboxFolder',
  sources: 'sourcesFolder',
  zettels: 'notesFolder'
};
const PARK_KEY = 'parkInbox';

/** Says why a typed entry was refused and draws the page again with the old value. */
function getRefusal(tab: any, error: string): Promise<unknown> {
  new Notice(error);
  return Promise.resolve(tab.render());
}

/** Saves a page path: .md is added when it is missing; a path that cannot be a page keeps the old value. */
function savePage(tab: any, text: string): Promise<unknown> {
  const checked = getCheckedPage(text, normalizePath);
  if ('error' in checked) return getRefusal(tab, checked.error);
  return tab.save({ [PAGE_KEY]: getWhCleanScratchPagePath(checked.path) });
}

/** Saves a vault folder row: refused when it is not a plain path inside the vault or another row already has it. */
function saveFolder(tab: any, key: string, text: string): Promise<unknown> {
  const checked = getCheckedFolder(text, normalizePath);
  if ('error' in checked) return getRefusal(tab, checked.error);
  const clash = getClashingKey(getFoldersOf(tab.plugin.settings), key, checked.name);
  if (clash)
    return getRefusal(
      tab,
      '"' +
        (checked.name || FOLDER_DEFAULTS[key as keyof typeof FOLDER_DEFAULTS]) +
        '" is already the ' +
        LABELS[clash].toLowerCase() +
        '.'
    );
  if (FILING_FIELDS[key]) return tab.plugin.saveFiling({ [FILING_FIELDS[key]]: checked.name }).then(() => tab.render());
  if (key === PARK_KEY)
    return tab.save({ park: getCleanPark({ ...getCleanPark(tab.plugin.settings.park), folder: checked.name }) });
  return tab.save(getFolderPatch(tab.plugin.settings, key, checked.name));
}

/** Saves what was typed in the row for `key` (the cleaner of its own setting decides what is kept). */
function saveRow(tab: any, key: string, text: string): Promise<unknown> {
  if (key === PAGE_KEY) return savePage(tab, text);
  if (key === HUB_KEY) return tab.save({ [HUB_KEY]: getWhCleanHubFolder(text) });
  if (key === SHOTS_KEY) return tab.save({ [SHOTS_KEY]: getWhCleanShotsFolder(text) });
  return saveFolder(tab, key, text);
}

/** @returns what the empty row for `key` shows */
function getPlaceholder(key: string): string {
  if (key === PAGE_KEY) return DEFAULT_PAGE;
  if (key === HUB_KEY) return HUB_PLACEHOLDER;
  if (key === SHOTS_KEY) return SHOTS_PLACEHOLDER;
  return (FOLDER_DEFAULTS as Record<string, string>)[key];
}

/**
 * @param keys the rows to draw, in order (the two outside folders are left out on a phone)
 * @returns the Folder names page
 */
function getFoldersPage(tab: any, keys: string[]) {
  return {
    id: 'folders',
    title: 'Folder names',
    draw: (body: any) => {
      drawHint(body, HINT);
      new Setting(body).setName(HEADING).setHeading();
      const box = drawBox(body);
      const shown = keys.filter((key) => !(tab.plugin.isPhone && OUTSIDE_KEYS.includes(key)));
      for (const key of shown)
        drawFieldRow(box, {
          label: LABELS[key],
          value: getRowValue(tab.plugin.settings, key),
          key: 'fn-' + key,
          placeholder: getPlaceholder(key),
          onChange: (text: string) => saveRow(tab, key, text)
        });
    }
  };
}

if (typeof module !== 'undefined') module.exports = { getFoldersPage, PERSONAL_FOLDER_KEYS, PAGES_FOLDER_KEYS };
