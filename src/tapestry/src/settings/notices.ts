// caps: none
// Tapestry (view): Work Assistant: what the plugin shows the user outside the Home page: the Notices and the "Ask your
// notes" hit rows.
const { Notice } = require('obsidian');

// A one-line notice. ms is optional (Obsidian's default when left out).
function getWhNotify(text: string, millis?: number) {
  return millis ? new Notice(text, millis) : new Notice(text);
}

// "Ticked off in the note." with an Undo button; onUndo runs on click, then the notice closes.
function getWhTickedNotice(onUndo: () => unknown) {
  const frag = document.createDocumentFragment();
  frag.append('Ticked off in the note. ');
  const element = document.createElement('button');
  element.textContent = 'Undo';
  frag.append(element);
  const notice = new Notice(frag, 10000);
  element.addEventListener('click', async () => {
    await onUndo();
    notice.hide();
  });
  return notice;
}

// One search hit in the "Ask your notes" suggester. en is the class prefix (WH_EN).
function renderWhHit(en: string, hit: any, element: any) {
  element.addClass(en + '-hit');
  element.createDiv({ cls: en + '-hit-title', text: hit.title });
  if (hit.snippet) element.createDiv({ cls: en + '-hit-snippet', text: hit.snippet });
  const meta = element.createDiv({ cls: en + '-hit-meta' });
  meta.createSpan({ text: `similarity ${hit.similarity.toFixed(2)}` });
  if (!hit.here) meta.createSpan({ cls: en + '-tag', text: `in ${hit.vault}` });
  if (hit.weak) meta.createSpan({ cls: en + '-tag ' + en + '-tag-weak', text: 'not a close match' });
}

if (typeof module !== 'undefined') module.exports = { getWhNotify, getWhTickedNotice, renderWhHit };
