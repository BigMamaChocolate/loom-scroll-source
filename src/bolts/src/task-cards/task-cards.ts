// caps: hub-read
// Card decks (from Dealer): cards are hub records (kit hub.js, <hub>\cards\<id>.md) with title, energy, estimate,
// state, a first step and a smaller one. createCardDeck({ hub, to, now }) -> { all, eligible(mood), next(mood), done,
// notNow }:
// which card is next for a mood, Done / Not this (snoozed for a while). Making a card is task-cards-send.js.
// deckNext(list, skipped, key):
// the first item not put back this session (Tucker's 'Hand me one'). The plugin passes its moods once: deckUse({
// DL_MOODS }).

// kit text.js (joined in a built main.js; required when this file runs alone in Node)
// kit requires (dev/tools/to-modules.js)
const { ktSquash } = require('../text/text.ts');
const textTools = typeof ktSquash === 'function' ? { ktSquash } : require('../text/text.ts');

// TODO(contract: hub card record): the record keys are the card file's front matter, so the shape stays open
type HubCardRecord = any;
// TODO(contract: Dealer card): the card shape is read by the Dealer cards in shuttle
type DeckCard = any;

interface DeckDependencies {
  hub: any; // TODO(contract: hub.js): listRecords / updateRecord
  to: string;
  now?: () => number;
}

interface EligibleOptions {
  includeNotNow?: boolean;
  skip?: Set<string>;
}

// what this module reads from the plugin that uses it (each plugin carries its own copy of the kit)
const deckSettings: Record<string, any> = {}; // holds DL_MOODS once the plugin has called deckUse
function useDeck(settings) {
  Object.defineProperties(deckSettings, Object.getOwnPropertyDescriptors(settings));
}

const DL_ENERGY = ['low', 'medium', 'hard'];

const DL_STATES = ['open', 'done', 'not-now', 'dropped'];

// a "Not this" card comes back on its own after this long, or at once on "Deal again"
const DL_SNOOZE_MS = 20 * 3600 * 1000;

function getCardOfRecord(record: HubCardRecord): DeckCard | null {
  if (!record || record.tooNew) return null; // a newer format than this plugin knows: never touched
  const title = textTools.ktSquash(record.title);
  if (!title) return null;
  const estimateMinutes = Number(record.estimate);
  return {
    id: record.id,
    title,
    energy: DL_ENERGY.includes(record.energy) ? record.energy : 'medium',
    estimate: estimateMinutes > 0 ? Math.round(estimateMinutes) : 0,
    state:
      record.state === undefined || record.state === ''
        ? 'open'
        : DL_STATES.includes(record.state)
          ? record.state
          : 'other',
    step: textTools.ktSquash(record.step),
    small: textTools.ktSquash(record.small),
    snoozed: Date.parse(record.snoozed) || 0,
    updated: record.updated || '',
    rec: record
  };
}

function createCardDeck(dependencies: DeckDependencies) {
  const hub = dependencies.hub;
  const to = dependencies.to;
  const currentTimeMs = dependencies.now || (() => Date.now());
  const getNowAsIsoText = () => new Date(currentTimeMs()).toISOString();

  function getAll() {
    return hub.listRecords('cards', { to }).map(getCardOfRecord).filter(Boolean);
  }

  const updateByOldest = (earlier, later) =>
    earlier.updated < later.updated ? -1 : earlier.updated > later.updated ? 1 : 0;

  // The pile for one mood: open cards, plus "Not this" cards once they have rested (or at once with includeNotNow).
  function getEligible(moodId: string, options: EligibleOptions = {}) {
    const mood = deckSettings.DL_MOODS.find((candidate) => candidate.id === moodId) || deckSettings.DL_MOODS[0];
    const skip = options.skip || new Set();
    const currentTime = currentTimeMs();
    return getAll()
      .filter((card) => {
        const isLive =
          card.state === 'open' ||
          (card.state === 'not-now' && (options.includeNotNow || currentTime - card.snoozed >= DL_SNOOZE_MS));
        if (!isLive || skip.has(card.id)) return false;
        if (mood.energies && !mood.energies.includes(card.energy)) return false;
        if (mood.maxMin && card.estimate > mood.maxMin) return false;
        return true;
      })
      .sort(updateByOldest);
  }
  function getNext(moodId: string, options?: EligibleOptions) {
    return getEligible(moodId, options)[0] || null;
  }

  function changeCard(card, fields: object) {
    const result = hub.updateRecord('cards', Object.assign({}, card.rec, fields));
    if (result.ok) return { ok: true, card: getCardOfRecord(result.record) };
    // the card moved on in another window: the caller deals again
    return { ok: false, reason: result.reason, current: result.current ? getCardOfRecord(result.current) : null };
  }
  const getDone = (card) => changeCard(card, { state: 'done', done: getNowAsIsoText() });
  const getNotNow = (card) => changeCard(card, { state: 'not-now', snoozed: getNowAsIsoText() });

  return { all: getAll, eligible: getEligible, next: getNext, done: getDone, notNow: getNotNow };
}

// the first item not put back this session; key(item) names it (Tucker: the capture's file name)
function getDeckNext(list, skipped?: Set<string>, key?: (item: any) => string) {
  return (list || []).find((item) => !(skipped && skipped.has(key ? key(item) : item))) || null;
}

if (typeof module !== 'undefined')
  module.exports = { getCardOfRecord, getDeckNext, useDeck, DL_ENERGY, DL_STATES, DL_SNOOZE_MS, createCardDeck };
