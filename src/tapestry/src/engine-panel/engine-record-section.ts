// caps: engine
// Kit: the "Call recording" part of the engine panel (used by engine-ui.js).
// While a call is being saved the Stop button is hidden, except when the recorder reports a problem (for example
// a full disk it is retrying): then Stop stays visible, because pressing it again is how the save is tried again.
'use strict';
const { getKtMmss } = require('../../../shuttle/src/view-models/text-format.ts');

// The two plain lines the panel gives when recording cannot start; Work's ribbon icon says the same ones.
const RECORD_NEEDS_ENGINE_HINT = 'Start the engine to record calls.';
const RECORD_NEEDS_FILES_HINT =
  'To record calls from here, copy audio_engine.py and shared_state.py into the engine folder.';

/** @param {{running?: boolean, stopping?: boolean, problem?: string}} rec @returns {boolean} should the Stop button
 * show */
function stopShowsButton(rec) {
  return !rec.stopping || !!rec.problem;
}

/**
 * @param {{ el: any, prefix: string, status: any, button: (parent: any, text: string, onClick: () => void, cls?:
 * string) => void,
 *   onStop: () => void, onRecord: () => void }} view
 */
function drawRecordSection({ el, prefix, status, button, onStop, onRecord }) {
  const rec = status ? status.recording : null;
  el.empty();
  el.createEl('h4', { text: 'Call recording' });
  if (!status) el.createDiv({ cls: `${prefix}-hint`, text: RECORD_NEEDS_ENGINE_HINT });
  else if (rec && rec.running) drawRunning({ el, prefix, rec, button, onStop });
  else drawIdle({ el, prefix, status, button, onRecord });
}

/** @param {any} view */
function drawRunning({ el, prefix, rec, button, onStop }) {
  const line = el.createDiv({ cls: `${prefix}-recording` });
  line.createSpan({ cls: `${prefix}-dot ${prefix}-dot-rec` });
  line.createSpan({
    text: rec.stopping ? `Saving "${rec.title}"` : `Recording "${rec.title}", ${getKtMmss(rec.seconds)}`
  });
  if (rec.problem) el.createDiv({ cls: `${prefix}-error`, text: rec.problem });
  if (stopShowsButton(rec)) button(el.createDiv({ cls: `${prefix}-row` }), 'Stop recording', onStop, 'mod-warning');
}

/** @param {any} view */
function drawIdle({ el, prefix, status, button, onRecord }) {
  const rec = status.recording;
  if (rec && rec.message) {
    const good = rec.ok && !rec.nothing;
    el.createDiv({
      cls: good ? `${prefix}-hint` : `${prefix}-error`,
      text: `Last recording, "${rec.title}": ${rec.message}`
    });
  }
  if (status.can_record) button(el.createDiv({ cls: `${prefix}-row` }), 'Record a call', onRecord);
  else el.createDiv({ cls: `${prefix}-hint`, text: RECORD_NEEDS_FILES_HINT });
}

if (typeof module !== 'undefined') {
  module.exports = { drawRecordSection, stopShowsButton, RECORD_NEEDS_ENGINE_HINT, RECORD_NEEDS_FILES_HINT };
}
