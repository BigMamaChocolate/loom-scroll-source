// caps: none
// Bolts (onboarding): whether the start card shows, and what it saves after the person leaves it. Pure. One card:
// 'home' = shown, 'done' = gone for good, '' = never started (a vault that had Loom before). Older saves of the
// two retired later steps ('ai', 'sources') read as done: the card never comes back.

type FirstRunSaved = 'home' | 'done' | '';
type FirstRunShown = 'home' | 'none';

const FIRST_RUN_START: FirstRunSaved = 'home';
const RETIRED_STEPS: string[] = ['ai', 'sources'];

/** @returns {string} 'home' or 'done' as saved (a retired step reads as done), '' for anything else (never started) */
function getCleanFirstRun(value: unknown): FirstRunSaved {
  if (value === 'home' || value === 'done') return value;
  return typeof value === 'string' && RETIRED_STEPS.includes(value) ? 'done' : '';
}

/** @returns {string} 'home' while the card is open; finished or never started: 'none' */
function getStepToShow(saved: unknown): FirstRunShown {
  return getCleanFirstRun(saved) === 'home' ? 'home' : 'none';
}

/** @returns {string} what to save after an action: 'leave' ends the card for good, 'again' brings it back */
function getStepAfter(saved: unknown, action: string): FirstRunSaved {
  const step = getCleanFirstRun(saved);
  if (action === 'again') return FIRST_RUN_START;
  if (action === 'leave') return step === 'home' ? 'done' : step;
  return step;
}

/** @returns {boolean} true only for the first load of a vault that never had Loom: nothing saved yet */
function getIsFreshVault(parts: { hasLoomBefore: boolean; saved: unknown }): boolean {
  return !parts.hasLoomBefore && getCleanFirstRun(parts.saved) === '';
}

if (typeof module !== 'undefined')
  module.exports = { FIRST_RUN_START, getCleanFirstRun, getStepToShow, getStepAfter, getIsFreshVault };
