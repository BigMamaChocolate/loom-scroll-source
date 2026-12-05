// caps: none
/* eslint-disable local/function-verb-name, no-param-reassign --
   every method of this mixin starts with `phoneMenu` (or is an `act`), so no name collides with another slice. */
// Tapestry (view): Home, the phone's "..." list: one list for every phone card (the screenshot card's, generalised). A
// list inside the card: 210 px wide at the card's right (32 px in), 48 px rows. It opens below the button row when the
// card is not cut to a shape and the list fits on screen, else above the row inside the card; when it opens below it
// may run past the card's foot (the part lets it out, over the next card). A tap anywhere else closes it. An entry is
// { label, act }: the act of the button it stands for, run as that button's click ran (Later and Never keep their
// behaviour). The methods are mixed into the Home view with the other home-* classes.
// Tested in Node: tapestry/test/home/home-phone-menu.test.js.
const { setAct } = require('./home-acts.ts');
const { MENU_GAP, getMenuSide, getMenuOrigin } = require('./home-phone-card-rules.ts');
const { MENU_OUT_MS } = require('./home-close-kind.ts');

const MENU_CLASS = 'wh-ph-menu';
const OPEN_CLASS = 'is-menu';
const NO_COVER = 0;
const HALF = 0.5;

type Entry = { label: string; act: { do: string; args?: unknown }; isArtOnly?: boolean; isOn?: boolean };

/** A part with a mask (a bite) cuts a list that runs past its edge, as a clip path does. */
function isMasked(part: any): boolean {
  const mask = String(part.style?.maskImage || part.style?.webkitMaskImage || '');
  return mask !== '' && mask !== 'none';
}

class HomePhoneMenu {
  [member: string]: any;

  // The "..." button's act: its list opens in `host` (the card), or closes when it is open.
  actPhoneMenuToggle(args: { host: any; entries: Entry[]; button?: any }, _event?: unknown, button?: any) {
    this.phoneMenuToggle(args.host, args.button || button, args.entries);
  }

  // A tap on an entry: the list closes, then the entry's own act runs.
  actPhoneMenuItem(args: { act: Entry['act'] }, event: unknown, element: any) {
    this.phoneMenuClose();
    const method = this[args.act.do];
    return typeof method === 'function' ? method.call(this, args.act.args, event, element) : undefined;
  }

  // Opens the list under `anchor` (the "..." button) inside `host`, or closes it when this card's list is open.
  phoneMenuToggle(host: any, anchor: any, entries: Entry[]) {
    if (this.phoneMenuClose(host)) return;
    this.phoneMenuListen();
    const menu = host.createDiv({ cls: MENU_CLASS, attr: { role: 'menu' } });
    const isArtable = !!host.closest?.('.wh-l2-artable');
    for (const entry of entries.filter((each) => isArtable || !each.isArtOnly)) {
      const item = menu.createEl('button', {
        cls: MENU_CLASS + '-item' + (entry.isOn ? ' is-on' : ''),
        text: entry.label,
        attr: { type: 'button', role: 'menuitem' }
      });
      setAct(item, 'click', { do: 'actPhoneMenuItem', args: { act: entry.act } });
    }
    this.phoneMenuPlace(host, anchor, menu);
    this.phoneMenuGrow(host, anchor, menu);
  }

  // The list grows out of its button (the css scales it): its transform origin is the button's corner.
  phoneMenuGrow(host: any, anchor: any, menu: any) {
    const hostBox = host.getBoundingClientRect(),
      row = anchor.getBoundingClientRect(),
      isBelow = menu.style.top !== '';
    menu.style.transformOrigin = getMenuOrigin({
      anchorX: row.left + row.width * HALF - hostBox.left,
      anchorY: (isBelow ? row.bottom : row.top) - hostBox.top,
      menuLeft: menu.offsetLeft,
      menuTop: menu.offsetTop
    });
  }

  // Closes every open list; true when `host` (or any, with none given) had one. With motion a list goes back into its
  // button first (marked is-closing, gone after 120 ms; the part keeps its overflow until then).
  phoneMenuClose(host?: any): boolean {
    const root = this.feedEl || host;
    if (!root || !root.querySelectorAll) return false;
    let isOpen = false;
    for (const menu of Array.from<any>(root.querySelectorAll('.' + MENU_CLASS + ':not(.is-closing)'))) {
      isOpen = isOpen || !host || menu.parentElement === host;
      this.phoneMenuLeave(menu);
    }
    for (const part of Array.from<any>(root.querySelectorAll('.' + OPEN_CLASS)))
      if (!part.querySelector('.' + MENU_CLASS)) part.classList.remove(OPEN_CLASS);
    return isOpen;
  }

  // One list leaves: at once, or (motion) after it has shrunk back into its button.
  phoneMenuLeave(menu: any) {
    if (!(this.phoneMotion && this.phoneMotion())) return menu.remove();
    menu.classList.add('is-closing');
    const timers = this.phoneMenuTimers || (this.phoneMenuTimers = new Set<any>()),
      part = menu.closest?.('.wh-l2-part'),
      timer = setTimeout(() => {
        timers.delete(timer);
        menu.remove();
        if (part && !part.querySelector('.' + MENU_CLASS)) part.classList.remove(OPEN_CLASS);
      }, MENU_OUT_MS);
    timers.add(timer);
  }

  // The view closes: no list is left waiting on a timer.
  phoneMenuStop() {
    for (const timer of this.phoneMenuTimers || []) clearTimeout(timer);
    this.phoneMenuTimers?.clear();
  }

  // One listener for the whole view: a tap outside a list (and its button) closes it.
  phoneMenuListen() {
    if (this.phoneMenuHears || typeof document === 'undefined') return;
    this.phoneMenuHears = true;
    this.registerDomEvent(document, 'pointerdown', (event: any) => {
      const target = event.target;
      // (the "..." buttons are spared so their own click can close their list; else the tap closes it and the click
      // opens it again)
      const spared = '.' + MENU_CLASS + ', .wh-ph-more, .wh-ph-shot-more, .wh-person-more, .wh-row-more';
      if (!target?.closest || target.closest(spared)) return;
      this.phoneMenuClose();
    });
  }

  // The list's place: below the button row (the part lets it out), or above it inside the card.
  phoneMenuPlace(host: any, anchor: any, menu: any) {
    const part = host.closest('.wh-l2-part'),
      hostBox = host.getBoundingClientRect(),
      row = anchor.getBoundingClientRect(),
      belowTop = row.bottom - hostBox.top + MENU_GAP,
      cover = this.readBottomCover ? this.readBottomCover() : NO_COVER,
      limit = (this.contentEl ? this.contentEl.getBoundingClientRect().bottom : window.innerHeight) - cover,
      side = getMenuSide({
        isClipped: this.phoneMenuIsClipped(part),
        roomBelow: limit - (hostBox.top + belowTop),
        menuH: menu.offsetHeight,
        // (a desktop card's list opens up inside the card whenever it fits; the phone keeps below-first)
        isUpFirst: !!anchor.classList?.contains('wh-row-more'),
        roomAbove: row.top - hostBox.top - MENU_GAP
      });
    // (a desktop card's list ends at its "..." button's right edge: a card cut by a neighbour's circle stays whole)
    if (anchor.hasAttribute?.('data-wh-left')) {
      menu.style.right = 'auto';
      menu.style.left = Math.max(0, row.left - hostBox.left) + 'px';
    } else if (anchor.classList?.contains('wh-row-more'))
      menu.style.right = Math.max(0, hostBox.right - row.right) + 'px';
    if (side === 'below') {
      menu.style.top = belowTop + 'px';
      part?.classList.add(OPEN_CLASS);
      return;
    }
    menu.style.bottom = hostBox.bottom - row.top + MENU_GAP + 'px';
    menu.style.maxHeight = Math.max(0, row.top - hostBox.top - MENU_GAP) + 'px';
  }

  // A card cut to a shape (the horn, a Runner Motif) would cut a list that ran past it.
  phoneMenuIsClipped(part: any): boolean {
    return !part || !!part.style?.clipPath || !!part.parentElement?.classList?.contains('wh-ph-pair') || isMasked(part);
  }
}

if (typeof module !== 'undefined') module.exports = { HomePhoneMenu, MENU_CLASS, OPEN_CLASS };
