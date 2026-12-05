// caps: none
// Tapestry (view): Home: a picture that is still loading (from the internet, or its small copy still being made) is
// marked data-pic-loading from its first draw, so css holds a still block in its place (home-look.css); the feed's
// load listener takes the mark off (releasePicture). If the picture has not arrived after PICTURE_WAIT_MS, it gets the
// same error event a failed load gets, so the acts that exist today run (a stand-in takes the next picture of its
// pool, a card's own picture falls back: home-art-retry.ts, home-look-acts.ts). The wait counts from the moment the
// picture is on screen (a lazy picture far down the page has not started loading, so it is not slow), and starts again
// after an error (a fallback that is itself slow is judged the same way), at most MAX_ROUNDS times.
// holdPicture(img, { waitMs, owner }) and releasePicture(img); markPictureLoaded / hasPictureLoaded remember which urls
// have loaded (a redraw paints those from memory, so they are not held). The mark only gives a flat fill; the fade
// is css.
// Tested in Node: tapestry/test/home/home-picture-wait.test.js, home-picture-wait-fallback.test.js.

const { startTimeout, stopTimeout } = require('../pieces/owned-timers.ts');

/** The view the wait stops with (its close ends the wait; none: a plain timer). */
type Owner = { register: (clear: () => void) => unknown };

/** The attribute css reads to show the block. */
const LOADING_ATTR = 'data-pic-loading';
/** The attribute a just-arrived picture carries while it fades in (phone css). */
const FADE_ATTR = 'data-pic-fade';
/** How long a picture may load before it is treated as failed. */
const PICTURE_WAIT_MS = 8000;
const MAX_ROUNDS = 4;

type WaitImg = {
  isConnected?: boolean;
  setAttribute: (name: string, value: string) => void;
  removeAttribute?: (name: string) => void;
  hasAttribute?: (name: string) => boolean;
  addEventListener?: (name: string, run: () => void, options?: AddEventListenerOptions) => void;
  dispatchEvent?: (event: Event) => boolean;
};

/** Whether the picture is still on the page (a test image has no such flag). */
const isOnPage = (img: WaitImg): boolean => img.isConnected !== false;

/** Whether the browser can tell when this picture is on screen (a real element; not a Node test's stand-in). */
const canWatchView = (img: WaitImg): boolean =>
  typeof IntersectionObserver === 'function' && typeof Element !== 'undefined' && img instanceof Element;

const timers = new WeakMap<object, ReturnType<typeof setTimeout>>();
const owners = new WeakMap<object, Owner | undefined>(); // (whose timer each wait is, so stopping it tells that owner)
const watchers = new WeakMap<object, IntersectionObserver>();

/** Stop the wait and the watch for the picture's turn on screen. */
function stopWaiting(img: WaitImg) {
  stopTimeout(owners.get(img), timers.get(img));
  timers.delete(img);
  owners.delete(img);
  watchers.get(img)?.disconnect();
  watchers.delete(img);
}

/** The wait itself: after waitMs the picture gets the error a failed load gets, and the wait goes on. */
function startWait(img: WaitImg, { waitMs, round, owner }: { waitMs: number; round: number; owner?: Owner }) {
  const timer = startTimeout(
    owner,
    () => {
      timers.delete(img);
      if (!isOnPage(img)) return;
      img.dispatchEvent?.(new Event('error'));
      if (round < MAX_ROUNDS && isOnPage(img)) startWait(img, { waitMs, round: round + 1, owner });
    },
    waitMs
  );
  (timer as { unref?: () => void }).unref?.(); // (a Node test must not wait for it)
  timers.set(img, timer);
  owners.set(img, owner);
}

/** Mark `img` as loading and start the wait (see the file note). */
function holdPicture(img: WaitImg, { waitMs = PICTURE_WAIT_MS, owner }: { waitMs?: number; owner?: Owner } = {}) {
  img.setAttribute(LOADING_ATTR, 'true');
  stopWaiting(img);
  if (typeof img.dispatchEvent !== 'function') return;
  if (!canWatchView(img)) return startWait(img, { waitMs, round: 1, owner });
  const watcher = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    watcher.disconnect();
    watchers.delete(img);
    startWait(img, { waitMs, round: 1, owner });
  });
  watcher.observe(img as unknown as Element);
  watchers.set(img, watcher);
}

/** The urls that have loaded in this session (any picture, held or not): a picture drawn again with one of them is
 * painted from memory at once, so it is not held again (the feed is redrawn often; it must not flash). Capped. */
const LOADED_CAP = 2000;
const loadedUrls = new Set<string>();

/** Remember that this url has loaded. */
function markPictureLoaded(url: string | null | undefined) {
  if (!url) return;
  loadedUrls.delete(url);
  loadedUrls.add(url);
  if (loadedUrls.size > LOADED_CAP) loadedUrls.delete(loadedUrls.values().next().value as string);
}

/** Whether this url has loaded before. */
const hasPictureLoaded = (url: string | null | undefined): boolean => !!url && loadedUrls.has(url);

type LoadedImg = WaitImg & { currentSrc?: string; getAttribute?: (name: string) => string | null };

/** The fade starts (the mark goes when it ends). */
function startFade(img: WaitImg) {
  img.setAttribute(FADE_ATTR, 'true');
  img.addEventListener?.('animationend', () => img.removeAttribute?.(FADE_ATTR), { once: true });
}

/** The picture arrived (or left the page): no block, no wait. A picture that was held (it came from the internet or
 * its small copy was made just now) fades in (the phone's css reads FADE_ATTR: opacity only; the mark goes when the
 * fade ends). A lazy picture often arrives well before it is scrolled to, so one that is off screen waits invisible
 * (FADE_ATTR 'pending', its frame still wearing the block) and fades when it comes on screen: the fade is seen. A
 * picture that was never held (already painted) is not marked, so it does not flash. */
function releasePicture(img: WaitImg) {
  stopWaiting(img);
  const shown = img as LoadedImg;
  markPictureLoaded(shown.currentSrc || shown.getAttribute?.('src'));
  const isHeld = !!img.hasAttribute?.(LOADING_ATTR);
  img.removeAttribute?.(LOADING_ATTR);
  if (!isHeld || !img.setAttribute) return;
  if (!canWatchView(img)) return startFade(img);
  img.setAttribute(FADE_ATTR, 'pending');
  const watcher = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    watcher.disconnect();
    watchers.delete(img);
    if (isOnPage(img)) startFade(img);
  });
  watcher.observe(img as unknown as Element);
  watchers.set(img, watcher);
}

if (typeof module !== 'undefined')
  module.exports = {
    holdPicture,
    releasePicture,
    markPictureLoaded,
    hasPictureLoaded,
    PICTURE_WAIT_MS,
    LOADING_ATTR,
    FADE_ATTR
  };
