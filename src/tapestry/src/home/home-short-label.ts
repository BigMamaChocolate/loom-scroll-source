// caps: none
/* eslint-disable no-param-reassign --
   this sets the buttons and the row it is given, in place (the view's DOM). */
// Tapestry (view): Home, rule 13 (by FIT): in a desktop card an "Open ..." button label that cannot keep its side
// padding in the one button row reads as its verb ("Open note" reads "Open"); the full words stay as the button's title
// and aria-label. A row where the full label fits keeps it. The person circle must also keep 20 px clear of its curve.
// The row is measured in the live page with the full labels in and the buttons at their natural size. Not for the phone
// or the settings sample cards.
//   getShortLabel(label, isFit) -> the label to show
//   isRowFit({ contentWidth, room }) -> true / false, or null when the row is not laid out
//   getCircleRoom({ diameter, top, bottom }) -> the width a row has inside a circle, 20 px clear of the curve
//   setShortLabels(article) -> sets (or restores) the labels of the card's buttons
// Tested in Node: tapestry/test/home/home-short-label.test.js.

const PILL_SIDE_PADDING = 16; // (px: the standard pill's side padding; the css gives the pill this, never less)
const CIRCLE_CLEAR = 20; // (px: a circle's row stays this far from the curve)

const BOTH_SIDES = 2; // (a diameter is two radii; a chord has two ends)
const OPEN_LABEL = /^Open\s+\S/;

/** @returns {string} the verb alone for an "Open ..." label when the row does not fit, else the label itself */
function getShortLabel(label: string, isFit: boolean): string {
  return !isFit && OPEN_LABEL.test(label) ? label.split(/\s+/)[0] : label;
}

/** @returns {boolean | null} whether the row's buttons fit its room; null when nothing is laid out (no width) */
function isRowFit({ contentWidth, room }: { contentWidth: number; room: number }): boolean | null {
  if (contentWidth <= 0) return null;
  return contentWidth <= room;
}

/** @returns {number} the width of a row inside a circle: its chord at the row's farthest edge, less the clear */
function getCircleRoom({ diameter, top, bottom }: { diameter: number; top: number; bottom: number }): number {
  const radius = diameter / BOTH_SIDES,
    offset = Math.max(Math.abs(top - radius), Math.abs(bottom - radius));
  if (offset >= radius) return 0;
  const chord = Math.floor(BOTH_SIDES * Math.sqrt(radius * radius - offset * offset));
  return Math.max(0, chord - BOTH_SIDES * CIRCLE_CLEAR);
}

/** The width the row's buttons take side by side at their natural size (flex none, no wrap), measured now. */
function getRowContentWidth(row: any, buttons: any[]): number {
  const saved = { wrap: row.style.flexWrap, justify: row.style.justifyContent };
  row.style.flexWrap = 'nowrap';
  row.style.justifyContent = 'flex-start';
  const flexes = buttons.map((button) => button.style.flex);
  for (const button of buttons) button.style.flex = 'none';
  const first = buttons[0].getBoundingClientRect(),
    last = buttons[buttons.length - 1].getBoundingClientRect(),
    width = last.right - first.left;
  buttons.forEach((button, index) => (button.style.flex = flexes[index] ?? ''));
  row.style.flexWrap = saved.wrap ?? '';
  row.style.justifyContent = saved.justify ?? '';
  return width;
}

/** The width inside the row's own padding (the leaf card's row keeps 36 px clear on its right). */
function getInnerWidth(row: any): number {
  const style = typeof getComputedStyle === 'function' ? getComputedStyle(row) : null;
  return row.clientWidth - (style ? (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0) : 0);
}

/** The room a row has: its inner width, or in the person circle the chord of the circle at the row, 20 px clear. */
function getRoom(article: any, row: any): number {
  if (article.dataset?.l2 !== 'person') return getInnerWidth(row);
  const card = article.getBoundingClientRect(),
    box = row.getBoundingClientRect();
  return getCircleRoom({
    diameter: Math.min(card.width, card.height),
    top: box.top - card.top,
    bottom: box.bottom - card.top
  });
}

function setButtonWords(button: any, isFit: boolean) {
  const full = button.dataset.fullLabel || button.textContent || '',
    shown = getShortLabel(full, isFit);
  if (shown === full && !button.dataset.fullLabel) return; // (never shortened: nothing to restore)
  button.dataset.fullLabel = full;
  button.textContent = shown;
  if (shown === full) {
    button.removeAttribute('title');
    button.removeAttribute('aria-label');
  } else {
    button.setAttribute('title', full);
    button.setAttribute('aria-label', full);
  }
}

/** Each button row of the card reads short or full for the room it has now; the full words are kept on the button. */
function setShortLabels(article: any) {
  for (const row of Array.from<any>(article.querySelectorAll('.wh-actions'))) {
    const buttons = Array.from<any>(row.querySelectorAll('button.wh-btn')).filter(
      (button) => !button.classList.contains('wh-row-more')
    );
    if (!buttons.length) continue;
    for (const button of buttons) setButtonWords(button, true); // (full labels in, to measure the full row)
    const all = Array.from<any>(row.querySelectorAll('button.wh-btn')),
      isFit = isRowFit({ contentWidth: getRowContentWidth(row, all), room: getRoom(article, row) });
    if (isFit === false) for (const button of buttons) setButtonWords(button, false);
  }
}

if (typeof module !== 'undefined')
  module.exports = { getShortLabel, setShortLabels, isRowFit, getCircleRoom, PILL_SIDE_PADDING, CIRCLE_CLEAR };
