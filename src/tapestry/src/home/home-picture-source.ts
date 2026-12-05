// caps: none
// Tapestry (view): Home: a card picture shows a small copy of the vault file (art/picture-thumbs.ts) instead of the
// full-resolution one. applyPictureSource gives an <img> its source: the cached thumb at once; else the thumb when it
// is ready (if the image is still on the page); the original url where the thumb cannot be made (gif, svg, a failure)
// and where there is no thumbs object (the harness, tests). Every such image is lazy and decodes off the main thread.
// The mixin's setPictureSource(img, path, url) is the view's way in.
// Tested in Node: test/home/home-picture-source.test.js.

import type { HomeTidePartState } from './home-view-state';
const { holdPicture, hasPictureLoaded } = require('./home-picture-wait.ts');
const { startTimeout, stopTimeout } = require('../pieces/owned-timers.ts');

type Thumbs = { urlOf: (path: string) => string | undefined; load: (path: string) => Promise<string | null> };
type Owner = { register: (clear: () => void) => unknown };
type SourceImg = { isConnected: boolean; setAttribute: (name: string, value: string) => void };

/** True for a picture that is a web link (a Pinterest board's picture), not a vault path. */
const isRemotePicture = (path: string): boolean => /^(?:https:\/\/|data:image\/)/.test(String(path || ''));

/** How long a card waits for its small copy before it shows the original (a hung decode must not leave a blank). */
const THUMB_WAIT_MS = 3000;

/** Every picture that is not painted yet holds the placeholder block and fades in on arrival (phone and desktop:
 * user, 2026-11-11), also one whose small copy is cached (it is lazy and decodes off the main thread, so it still
 * arrives later). One already complete when drawn, or whose url has loaded before (the feed was redrawn and it is in
 * memory), is left alone. */
function holdUnlessPainted(img: SourceImg, url: string, wait: { waitMs?: number; owner?: Owner }) {
  const shown = img as unknown as Record<string, unknown>;
  if (hasPictureLoaded(url) || (shown.complete === true && Number(shown.naturalWidth) > 0)) return;
  holdPicture(img, wait);
}

/** Set the source of `img` (see the file note). The original url is kept on the img (data-pic-url) for a fallback. */
function applyPictureSource(
  img: SourceImg,
  {
    path,
    url,
    thumbs,
    waitMs = THUMB_WAIT_MS,
    loadMs,
    owner
  }: { path: string; url: string; thumbs?: Thumbs | null; waitMs?: number; loadMs?: number; owner?: Owner }
) {
  img.setAttribute('loading', 'lazy');
  img.setAttribute('decoding', 'async');
  img.setAttribute('data-pic-url', url);
  if (!thumbs) {
    // (a picture from the internet holds a still block until it arrives: home-picture-wait.ts)
    if (isRemotePicture(path)) holdPicture(img, { waitMs: loadMs, owner });
    img.setAttribute('src', url);
    if (!isRemotePicture(path)) holdUnlessPainted(img, url, { waitMs: loadMs, owner });
    return;
  }
  const cached = thumbs.urlOf(path);
  if (cached) {
    img.setAttribute('src', cached);
    holdUnlessPainted(img, cached, { waitMs: loadMs, owner });
    return;
  }
  holdPicture(img, { waitMs: loadMs, owner });
  // (once the wait runs out the original is on the card; a copy made after that is left for the next open, because
  // swapping it in would blank the frame while the copy loads: the picture, an empty block, the picture again)
  let isOriginalShown = false;
  const waiting = startTimeout(
    owner,
    () => {
      isOriginalShown = true;
      if (img.isConnected) img.setAttribute('src', url);
    },
    waitMs
  );
  thumbs
    .load(path)
    .then((made) => {
      stopTimeout(owner, waiting);
      if (img.isConnected && !isOriginalShown) img.setAttribute('src', made || url);
    })
    .catch(() => {
      stopTimeout(owner, waiting);
      if (img.isConnected) img.setAttribute('src', url);
    });
}

interface HomePictureSource extends HomeTidePartState {}
class HomePictureSource {
  // The image of a card picture gets its source: a small copy where the plugin makes them (image-methods.js).
  setPictureSource(img, path: string, url: string) {
    // (which file this img shows: a failed Art folder picture is swapped for the next one, home-art-retry.ts)
    img.setAttribute('data-pic-path', path);
    // (a board picture is a link, not a vault file: it loads straight from its address, no small copy is made)
    const thumbs =
      !isRemotePicture(path) && typeof this.plugin.pictureThumbs === 'function' ? this.plugin.pictureThumbs() : null;
    applyPictureSource(img, { path, url, thumbs, owner: this as unknown as Owner });
  }
}

if (typeof module !== 'undefined') module.exports = { applyPictureSource, HomePictureSource, isRemotePicture };
