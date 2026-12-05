// caps: notes-read, notes-write, hub-read
// Loom Personal's two Home card actions that change something: ticking an open loop in its note, and Dealer's cards.
// getLoopAndDealerMethods() returns methods that the plugin class takes on (Object.assign onto its prototype), so
// `this` is the plugin.
'use strict';
const { createHub } = require('../../../bolts/src/hub/hub.ts');
const { getHubDirOf } = require('./hub-setting.js');
const { useDeck, createCardDeck } = require('../../../bolts/src/task-cards/task-cards.ts');
const { optional } = require('../../../bolts/src/text/text.ts');
const { Platform } = require('obsidian');
const { getWhNotify, getWhTickedNotice } = require('../../../tapestry/src/settings/notices.ts');
const { getWhTickLoopText, getWhUntickLoopText } = require('../../../bolts/src/work-plugin-rules/work-plugin-rules.ts');
const { getDealerDeckOf } = require('./phone.js');

/** @returns {object} the loop and Dealer methods, for Object.assign onto the plugin class */
function getLoopAndDealerMethods() {
  return {
    // "It's done" on an open loop ticks the line in its note ("- [ ]" to "- [x]"). The notice has an Undo that puts it
    // back.
    /** @this {any} the plugin */
    tickLoop: async function (loop) {
      const vault = this.app.vault,
        file = vault.getAbstractFileByPath(loop.path);
      if (!file || !vault.process) {
        getWhNotify('That note could not be opened to tick the line.');
        return false;
      }
      let isChanged = false;
      await vault.process(file, (text) => {
        const next = getWhTickLoopText(text, loop);
        if (next === null) return text;
        isChanged = true;
        return next;
      });
      if (!isChanged) {
        getWhNotify('That line has changed in its note, so nothing was ticked.');
        return false;
      }
      getWhTickedNotice(async () => {
        await vault.process(file, (text) => getWhUntickLoopText(text, loop));
        this.refreshHomes();
      });
      return true;
    },

    // Dealer's cards for this vault (hub cards with to: personal), one at a time. Nothing when the hub folder or the
    // cards are not there.

    /** @this {any} the plugin */
    dealerDeck() {
      const isMobile = !!Platform.isMobile;
      return getDealerDeckOf(this.app, {
        isMobile,
        optional,
        hubFolder: () => getHubDirOf(this),
        useDeck,
        createCardDeck,
        createHub
      });
    },

    /** @this {any} the plugin */
    async dealerAct(dealt, actionId) {
      const deck = this.dealerDeck(),
        card = deck && deck.all().find((entry) => entry.id === dealt.id);
      if (!card) return true;
      const outcome = actionId === 'done' ? deck.done(card) : deck.notNow(card);
      if (!outcome.ok) getWhNotify('This card changed in another window.');
      if (this.home) await this.home.touch();
      return true;
    }
  };
}

module.exports = { getLoopAndDealerMethods };
