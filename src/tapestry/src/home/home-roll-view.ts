// caps: none
// Tapestry (view): the phone hero's slot rolls. A changed clock digit, the date line and the greeting's second word
// roll: the old text leaves upward and the new arrives from below, clipped to its own line. The text in the page is
// always the NEW text (so a reader, a test and the layout see the final state); while a roll plays, `is-rolling` hides
// that text and the css (home-micro-phone.css) draws the old and the new from data attributes with pseudo-elements,
// each clipped to the line. The clock is cells, one per character, each a fixed place (tabular figures), so nothing
// shifts sideways. What rolls is decided by home-roll-plan.ts.
// Tested in Node: tapestry/test/home/home-roll-view.test.js.
const { getClockRolls, getLineRoll } = require('./home-roll-plan.ts');

/** How long `is-rolling` stays on: the longest roll (the greeting's 450 ms) plus a margin. */
const ROLL_CLEAR_MS = 600;

/** Marks `piece` as rolling from `from` to `next`; the mark comes off when the roll is over. */
function startRoll(piece: any, from: string, next: string): void {
  piece.setAttr('data-from', from);
  piece.setAttr('data-to', next);
  piece.addClass('is-rolling');
  setTimeout(() => piece.removeClass('is-rolling'), ROLL_CLEAR_MS);
}

/** Draws the clock as one cell per character in `holder`. `before` is the text drawn last (null: the first draw, or
 * motion is still), and only the cells that changed roll. */
function drawClockCells(holder: any, text: string, before: string | null): void {
  const rolls = new Map<number, string>(getClockRolls(before, text).map((roll: any) => [roll.index, roll.from]));
  holder.empty();
  Array.from(text).forEach((char, index) => {
    const cell = holder.createSpan({ cls: char === ':' ? 'wh-ck-cell wh-ck-colon' : 'wh-ck-cell', text: char });
    if (rolls.has(index)) startRoll(cell, rolls.get(index), char);
  });
}

/** Sets the line's text and, when it was something else before (`before` is null on the first draw), rolls it. */
function rollLine(line: any, text: string, before: string | null): void {
  line.setText(text);
  if (getLineRoll(before, text)) startRoll(line, before, text);
}

if (typeof module !== 'undefined') module.exports = { drawClockCells, rollLine, ROLL_CLEAR_MS };
