// caps: engine
// The Note Taker engine's three small dialogs, which My Therapist and ZK Pipeline each had a copy of:
// "Add a quick note", "Would these become one note?" (compare) and "Record a call". Needs Obsidian (Modal, Notice,
// Setting).
// createEngineDialogs({ cls, stopFrom, recordTitle, afterRecord })
//   cls: the plugin's class names { text, foot, hint, compare, verdict, facts, error } (each plugin keeps its own
//   look);
//   stopFrom: where the person stops a recording ("Behind the scenes", "the dashboard"); recordTitle: default call
//   name;
//   afterRecord(plugin): what opens once recording has started (the panel / the dashboard).
// The plugin passed to each dialog needs plugin.engine (kit engine.js) and plugin.withVault(body).
// Returns { AddNoteModal, CompareModal, RecordModal } (new X(app, plugin).open()).
// kit requires (dev/tools/to-modules.js)
const { optional, getKtPlural, getKitChanged } = require('../../../shuttle/src/view-models/text-format.ts');
const { drawRecordSection } = require('./engine-record-section.ts');
const { getEngineConfigTarget, getEngineConfigWords } = require('../../../shuttle/src/view-models/engine-config.ts');

// the config this plugin's engine reads, and the words about it (an engine with its own config says where that file is)
function getEngineConfigOf(plugin) {
  const nodePath = optional('path');
  const engine = plugin.engine || {};
  const base =
    plugin.app &&
    plugin.app.vault &&
    plugin.app.vault.adapter &&
    typeof plugin.app.vault.adapter.getBasePath === 'function'
      ? plugin.app.vault.adapter.getBasePath()
      : '';
  const target = getEngineConfigTarget({
    configPath: typeof engine.configPath === 'function' ? engine.configPath() : '',
    folder: typeof engine.folder === 'function' ? engine.folder() : '',
    basePath: base,
    pathApi: nodePath
  });
  return {
    target,
    words: getEngineConfigWords({ isOwn: target.isOwn, file: target.file, basePath: base, pathApi: nodePath })
  };
}
function makeAddNoteModal(Modal, Notice, c) {
  return class AddNoteModal extends Modal {
    constructor(app, plugin) {
      super(app);
      this.plugin = plugin;
    }
    onOpen() {
      const { contentEl } = this;
      this.titleEl.setText('Add a quick note');
      this.input = contentEl.createEl('textarea', {
        cls: c.text,
        attr: { rows: '6', placeholder: 'A thought, a to-do, something to remember' }
      });
      const foot = contentEl.createDiv({ cls: c.foot });
      foot.createSpan({ cls: c.hint, text: 'Ctrl+Enter saves. It is filed into this vault in your own words.' });
      this.button = foot.createEl('button', { cls: 'mod-cta', text: 'Save note' });
      this.button.addEventListener('click', () => this.save());
      this.input.addEventListener('keydown', (evt) => {
        if (evt.key === 'Enter' && (evt.ctrlKey || evt.metaKey)) {
          evt.preventDefault();
          this.save();
        }
      });
      window.setTimeout(() => this.input.focus(), 0);
    }
    async save() {
      const text = String(this.input.value || '').trim();
      if (!text) {
        new Notice('There is nothing to save yet.');
        return;
      }
      this.button.disabled = true;
      try {
        const r = await this.plugin.engine.call('/api/add', this.plugin.withVault({ text }));
        new Notice(
          r.filing ? 'Note saved. It is being filed now.' : 'Note saved. It will be filed when the watcher runs.'
        );
        this.close();
      } catch (error) {
        this.button.disabled = false;
        new Notice(error.message, 8000);
      }
    }
    onClose() {
      this.contentEl.empty();
    }
  };
}

// the verdict and its facts, drawn under the two phrases
function drawCompareResult(result, c, r) {
  result.empty();
  result.createDiv({ cls: c.verdict, text: r.one_note ? 'One note' : 'Two notes' });
  result.createDiv({ text: r.explanation });
  const facts = result.createEl('dl', { cls: c.facts });
  const getFact = (name, value) => {
    facts.createEl('dt', { text: name });
    facts.createEl('dd', { text: value });
  };
  getFact(
    'Similarity',
    `${r.similarity.toFixed(2)} (candidates from ${r.candidate_floor.toFixed(2)}, merging ` +
      `from ${r.merge_floor.toFixed(2)})`
  );
  getFact('The model says', r.says + (r.reason ? `: ${r.reason}` : ''));
  if (r.adds) getFact('It would add', r.adds);
  getFact('Merge style', r.merge_style);
}

function makeCompareModal(Modal, Notice, c) {
  return class CompareModal extends Modal {
    constructor(app, plugin) {
      super(app);
      this.plugin = plugin;
    }
    onOpen() {
      const { contentEl } = this;
      this.titleEl.setText('Would these become one note?');
      this.a = contentEl.createEl('textarea', {
        cls: c.text,
        attr: { rows: '2', placeholder: 'First phrase, for example: I love walking my dog' }
      });
      this.b = contentEl.createEl('textarea', {
        cls: c.text,
        attr: { rows: '2', placeholder: 'Second phrase, for example: I like spending time with my dog' }
      });
      const foot = contentEl.createDiv({ cls: c.foot });
      foot.createSpan({ cls: c.hint, text: 'Uses your real models and your current settings.' });
      this.button = foot.createEl('button', { cls: 'mod-cta', text: 'Compare' });
      this.button.addEventListener('click', () => this.run());
      this.result = contentEl.createDiv({ cls: c.compare });
    }
    async run() {
      const a = String(this.a.value || '').trim(),
        b = String(this.b.value || '').trim();
      if (!a || !b) {
        new Notice('Type both phrases first.');
        return;
      }
      this.button.disabled = true;
      this.result.empty();
      this.result.createDiv({ cls: c.hint, text: 'Asking the model. This takes a few seconds.' });
      try {
        drawCompareResult(this.result, c, await this.plugin.engine.call('/api/compare', { a, b }));
      } catch (error) {
        this.result.empty();
        this.result.createDiv({ cls: c.error, text: error.message });
      }
      this.button.disabled = false;
    }
    onClose() {
      this.contentEl.empty();
    }
  };
}

function makeRecordModal(Modal, Notice, Setting, o) {
  const c = o.cls;
  return class RecordModal extends Modal {
    constructor(app, plugin) {
      super(app);
      this.plugin = plugin;
      this.title = o.recordTitle || 'Call';
      this.them = 'Them';
    }
    onOpen() {
      const { contentEl } = this;
      this.titleEl.setText('Record a call');
      contentEl.createEl('p', {
        cls: c.hint,
        text: 'Your microphone is recorded as Me. Whatever the PC plays is the other side.'
      });
      new Setting(contentEl)
        .setName('What to call it')
        .addText((t) => t.setValue(this.title).onChange((value) => (this.title = value)));
      new Setting(contentEl)
        .setName('Name for the other side')
        .addText((t) => t.setValue(this.them).onChange((value) => (this.them = value)));
      new Setting(contentEl).addButton((b) =>
        b
          .setButtonText('Start recording')
          .setCta()
          .onClick(() => this.start())
      );
    }
    async start() {
      try {
        await this.plugin.engine.call(
          '/api/record/start',
          this.plugin.withVault({ title: this.title, them: this.them })
        );
        new Notice(`Recording. Stop it from ${o.stopFrom || 'the status bar'} or the status bar when the call ends.`);
        this.close();
        if (o.afterRecord) await o.afterRecord(this.plugin);
        this.plugin.refresh();
      } catch (error) {
        new Notice(error.message, 10000);
      }
    }
    onClose() {
      this.contentEl.empty();
    }
  };
}

function createEngineDialogs(o) {
  const { Modal, Notice, Setting } = require('obsidian');
  const AddNoteModal = makeAddNoteModal(Modal, Notice, o.cls);
  const CompareModal = makeCompareModal(Modal, Notice, o.cls);
  const RecordModal = makeRecordModal(Modal, Notice, Setting, o);
  return { AddNoteModal, CompareModal, RecordModal };
}
// The engine board: the head line (engine state, Start), Inbox, Call recording, Filed recently, Activity, Maintenance.
// My Therapist shows it under "Behind the scenes", ZK Pipeline as its dashboard (it was the same code twice).
// new KitEngineBoard(plugin, el, { prefix, cls: { head, headText, section, more }, top(row, board), tuningLabel,
// recentShown, dialogs })
//   dialogs = what createEngineDialogs returned; top = extra buttons above the inbox (ZK: Ask, Add a quick note).
// The plugin needs: status, starting, feed, describe(), job(kind), startEngine(loud), stopEngine(), stopRecording(),
// openNote(name), openSettings(). render() redraws only the sections whose data changed.
class KitEngineBoard {
  declare el: any;
  declare feedEl: any;
  declare feedMsg: any;
  declare headEl: any;
  declare inboxEl: any;
  declare lastLine: number;
  declare o: any;
  declare openSources: Set<any>;
  declare plugin: any;
  declare recentEl: any;
  declare recordEl: any;
  declare seen: any;
  declare showAllRecent: boolean;
  constructor(plugin, element, o) {
    this.plugin = plugin;
    this.el = element;
    this.o = o;
    this.seen = {};
    this.lastLine = 0;
    this.openSources = new Set();
    this.showAllRecent = false;
    this.build();
  }

  build() {
    const element = this.el;
    const plugin = this.plugin;
    element.empty();
    this.seen = {};
    this.lastLine = 0;
    const o = this.o,
      P = o.prefix,
      sec = o.cls.section;
    this.headEl = element.createDiv({ cls: o.cls.head });
    if (o.top) o.top(element.createDiv({ cls: `${P}-row` }), this);
    this.inboxEl = element.createDiv({ cls: sec });
    // o.noRecording: a build with no call recording draws no Call recording section
    this.recordEl = o.noRecording ? null : element.createDiv({ cls: sec });
    this.recentEl = element.createDiv({ cls: sec });
    const activity = element.createDiv({ cls: sec });
    activity.createEl('h4', { text: 'Activity' });
    this.feedEl = activity.createDiv({ cls: `${P}-feed` });
    const tools = element.createEl('details', { cls: `${sec} ${o.cls.more}` });
    tools.createEl('summary', { text: 'Maintenance' });
    const row = tools.createDiv({ cls: `${P}-row` });
    this.button(row, 'Check the setup', () => plugin.job('doctor'));
    this.button(row, 'Check links', () => plugin.job('lint'));
    this.button(row, 'Link notes that have no link', () => plugin.job('lint_fix'));
    this.button(row, 'Rebuild the index', () => plugin.job('reindex'));
    this.button(row, 'Compare two phrases', () => new o.dialogs.CompareModal(plugin.app, plugin).open());
    this.button(row, o.tuningLabel, () => plugin.openSettings());
    this.button(row, 'Stop the engine', () => plugin.stopEngine());
    this.render();
  }

  button(parent, text, onClick, cls?) {
    const b = parent.createEl('button', { text, cls: cls || '' });
    b.addEventListener('click', onClick);
    return b;
  }

  changed(key, payload) {
    return getKitChanged(this.seen, key, payload);
  } // kit text.js

  render() {
    if (!this.headEl || !this.headEl.isConnected) return;
    const s = this.plugin.status;
    this.renderHead(s);
    this.renderInbox(s);
    if (this.recordEl) this.renderRecord(s);
    this.renderRecent(s);
    this.renderFeed(s);
  }

  renderHead(s) {
    const plugin = this.plugin,
      P = this.o.prefix;
    const d = plugin.describe();
    if (!this.changed('head', [d, !!s])) return;
    this.headEl.empty();
    this.headEl.createSpan({ cls: `${P}-dot ${P}-dot-${d.tone}` });
    this.headEl.createSpan({ cls: this.o.cls.headText, text: d.long });
    if (!s && !plugin.starting) this.button(this.headEl, 'Start the engine', () => plugin.startEngine(true), 'mod-cta');
  }

  renderInbox(s) {
    const plugin = this.plugin,
      P = this.o.prefix;
    const mine = s ? s.vaults.find((vault) => vault.mine) : null;
    if (!this.changed('inbox', [mine, !!s])) return;
    const element = this.inboxEl;
    element.empty();
    element.createEl('h4', { text: 'Inbox' });
    if (!s) {
      element.createDiv({ cls: `${P}-hint`, text: 'Start the engine to see what is waiting.' });
    } else if (!mine) {
      element.createDiv({ cls: `${P}-error`, text: getEngineConfigOf(plugin).words.notInConfig });
    } else {
      this.drawWaiting(element, mine);
    }
  }

  // this vault's line in the inbox: the count, the waiting files and the files that could not be filed
  drawWaiting(element, mine) {
    const plugin = this.plugin,
      P = this.o.prefix;
    element.createDiv({
      cls: `${P}-hint`,
      text: `${mine.notes === null ? 'No' : mine.notes} notes indexed in this vault.`
    });
    if (mine.waiting_count === 0) {
      element.createDiv({ text: 'Nothing is waiting. Recordings and notes dropped in the inbox show up here.' });
    } else {
      const list = element.createEl('ul', { cls: `${P}-list` });
      mine.waiting.forEach((name) => list.createEl('li', { text: name }));
      if (mine.waiting_count > mine.waiting.length)
        list.createEl('li', { cls: `${P}-hint`, text: `and ${mine.waiting_count - mine.waiting.length} more` });
      const row = element.createDiv({ cls: `${P}-row` });
      this.button(row, 'File these now', () => plugin.job('process'));
      this.button(row, 'Preview without saving', () => plugin.job('preview'));
    }
    if (mine.failed) {
      element.createDiv({
        cls: `${P}-error`,
        text:
          `${getKtPlural(mine.failed, 'file')} could not be filed. Look in the inbox's _failed ` +
          `folder: each one has a text file beside it that says why. Move a file back into the inbox to try again.`
      });
    }
  }

  renderRecord(s) {
    const plugin = this.plugin,
      o = this.o;
    const rec = s ? s.recording : null;
    if (!this.changed('record', [rec, s ? s.can_record : null])) return;
    drawRecordSection({
      el: this.recordEl,
      prefix: o.prefix,
      status: s,
      button: this.button.bind(this),
      onStop: () => plugin.stopRecording(),
      onRecord: () => new o.dialogs.RecordModal(plugin.app, plugin).open()
    });
  }

  renderRecent(s) {
    const o = this.o,
      P = o.prefix;
    const recent = s ? s.recent : null;
    if (!this.changed('recent', [recent, this.showAllRecent])) return;
    const element = this.recentEl;
    element.empty();
    element.createEl('h4', { text: 'Filed recently' });
    if (!recent || recent.length === 0) {
      element.createDiv({ cls: `${P}-hint`, text: 'Nothing has been filed in this vault yet.' });
      return;
    }
    const shown = this.showAllRecent ? recent : recent.slice(0, o.recentShown || 5);
    shown.forEach((item) => this.drawRecentItem(element, item));
    if (recent.length > (o.recentShown || 5)) {
      const more = this.showAllRecent ? 'Show fewer' : `Show ${recent.length - (o.recentShown || 5)} more`;
      this.button(element.createDiv({ cls: `${P}-row` }), more, () => {
        this.showAllRecent = !this.showAllRecent;
        this.render();
      });
    }
  }

  // one filed source: a fold with the notes it became (or a plain line when nothing was worth keeping)
  drawRecentItem(element, item) {
    const plugin = this.plugin,
      P = this.o.prefix;
    const key = item.source || item.file;
    const notes = item.notes;
    if (notes.length === 0) {
      const block = element.createDiv({ cls: `${P}-source ${P}-source-empty` }); // (ZK's class; no style uses it yet)
      block
        .createEl('a', { cls: `${P}-source-title`, text: key })
        .addEventListener('click', () => plugin.openNote(item.source));
      block.createDiv({ cls: `${P}-hint`, text: `from ${item.file}. Nothing worth keeping was found in it.` });
      return;
    }
    const block = element.createEl('details', {
      cls: `${P}-source`,
      attr: this.openSources.has(key) ? { open: '' } : {}
    });
    block.addEventListener('toggle', () => {
      if (block.open) this.openSources.add(key);
      else this.openSources.delete(key);
    });
    const head = block.createEl('summary', { cls: `${P}-source-head` });
    head.createEl('a', { cls: `${P}-source-title`, text: key }).addEventListener('click', (evt) => {
      evt.preventDefault(); // opening the source note must not also fold or unfold the entry
      evt.stopPropagation();
      plugin.openNote(item.source);
    });
    const added = notes.filter((note) => note.action === 'new').length;
    const parts = [`${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`];
    if (added && added < notes.length) parts.push(`${added} new`);
    head.createSpan({ cls: `${P}-source-count`, text: parts.join(', ') });
    block.createDiv({ cls: `${P}-hint`, text: `from ${item.file}` });
    const slips = block.createDiv({ cls: `${P}-slips` });
    notes.forEach((note) => {
      const slip = slips.createEl('a', {
        cls: `${P}-slip ${P}-slip-${note.action === 'new' ? 'new' : 'updated'}`,
        text: note.name
      });
      slip.setAttr('aria-label', note.action === 'new' ? 'New note' : 'Added to an existing note');
      slip.addEventListener('click', () => plugin.openNote(note.name));
    });
  }

  renderFeed(s) {
    const plugin = this.plugin,
      P = this.o.prefix;
    const feed = this.feedEl;
    const fresh = plugin.feed.filter((line) => line.id > this.lastLine);
    const feedMsg = s ? 'Nothing has happened yet.' : 'The engine is not running.';
    if (plugin.feed.length === 0) {
      if (this.feedMsg !== feedMsg) {
        // also refresh the message when the engine comes up or goes down
        this.feedMsg = feedMsg;
        feed.empty();
        feed.createDiv({ cls: `${P}-hint`, text: feedMsg });
      }
      this.lastLine = 0;
    } else if (fresh.length) {
      if (this.feedMsg) {
        this.feedMsg = null;
        feed.empty();
      }
      if (this.lastLine === 0) feed.empty();
      const isAtBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40;
      fresh.forEach((line) => {
        const row = feed.createDiv({ cls: `${P}-line ${P}-line-${line.level}` });
        row.createSpan({ cls: `${P}-time`, text: line.time });
        row.createSpan({ text: line.text });
      });
      while (feed.children.length > 250) feed.children[0].remove();
      this.lastLine = fresh[fresh.length - 1].id;
      if (isAtBottom || !(feed.scrollTop > 0)) feed.scrollTop = feed.scrollHeight;
    }
  }
}

// saves one knob into config.toml a moment after the last change
function saveTuning(plugin, waiting, key, value) {
  const { Notice } = require('obsidian');
  window.clearTimeout(waiting[key]);
  waiting[key] = window.setTimeout(async () => {
    try {
      await plugin.engine.call('/api/settings', { [key]: value });
      new Notice('Saved.');
    } catch (error) {
      new Notice(error.message, 8000);
    }
  }, 400);
}

// one slider row: tuning.slider(key, name, desc, min, max, step)
function addTuningSlider(tuning, key, name, desc, min, max, step) {
  const { Setting } = require('obsidian');
  const { el, values, prefix, save } = tuning;
  const setting = new Setting(el).setName(name).setDesc(desc);
  const shown = setting.controlEl.createSpan({
    cls: `${prefix}-value`,
    text: Number(values[key]).toFixed(step < 1 ? 2 : 0)
  });
  setting.addSlider((sl) =>
    sl
      .setLimits(min, max, step)
      .setValue(Number(values[key]))
      .setDynamicTooltip()
      .onChange((value) => {
        shown.setText(Number(value).toFixed(step < 1 ? 2 : 0));
        save(key, value);
      })
  );
}

function addMergeStyle(tuning) {
  const { Setting } = require('obsidian');
  new Setting(tuning.el)
    .setName('How readily ideas merge')
    .setDesc(
      'Broad: a more specific or more general way of saying the same point is added to the existing note. ' +
        ('Strict: only the same point at the same level of detail is added; the rest become their own ' +
          'notes, linked to each other.')
    )
    .addDropdown((d) =>
      d
        .addOption('broad', 'Broad')
        .addOption('strict', 'Strict')
        .setValue(tuning.values.merge_style)
        .onChange((value) => tuning.save('merge_style', value))
    );
}

function addTuningSliders(tuning, askFloorDesc) {
  const getSlider = (key, name, desc, min, max, step) => addTuningSlider(tuning, key, name, desc, min, max, step);
  getSlider(
    'merge_floor',
    'Merge threshold',
    'A new idea is only added to an existing note that is at least this similar. Raise it if notes ' +
      'swallow each other; lower it if true duplicates slip through.',
    0.3,
    0.9,
    0.05
  );
  getSlider(
    'candidate_floor',
    'Candidate threshold',
    'Notes less similar than this are never considered, either as the same idea or as a related link.',
    0.2,
    0.8,
    0.05
  );
  getSlider(
    'link_floor',
    'Fallback link threshold',
    'When nothing is judged related, a new note links to its nearest note only if that one is at least ' +
      'this similar. 0 always links, so no note stands alone.',
    0,
    0.8,
    0.05
  );
  getSlider('ask_floor', 'Ask threshold', askFloorDesc, 0.1, 0.8, 0.05);
  getSlider(
    'top_k',
    'Neighbours compared',
    'How many nearby notes each new idea is compared with. Fewer means fewer related links.',
    1,
    10,
    1
  );
}

// The engine's tuning knobs (saved into config.toml through the engine). kitEngineTuning(el, plugin, { prefix,
// askFloorDesc })
async function getKitEngineTuning(element, plugin, o) {
  const { Setting } = require('obsidian');
  let values;
  try {
    values = (await plugin.engine.call('/api/status?since=999999999')).settings;
  } catch (error) {
    element.empty();
    element.createDiv({
      cls: 'setting-item-description',
      text: `${error.message} These settings live in the engine's config.toml and can be changed here once it is running.`
    });
    return;
  }
  element.empty();
  element.createDiv({
    cls: 'setting-item-description',
    text:
      'These are saved into config.toml and apply to everything filed from now on. Notes that already ' +
      'exist are not changed.'
  });
  const waiting = {};
  const save = (key, value) => saveTuning(plugin, waiting, key, value);
  const tuning = { el: element, values, prefix: o.prefix, save };
  addMergeStyle(tuning);
  addTuningSliders(tuning, o.askFloorDesc);
  new Setting(element)
    .setName('Everything else')
    .setDesc(getEngineConfigOf(plugin).words.where)
    .addButton((b) => b.setButtonText('Open config.toml').onClick(() => plugin.openConfig()));
}

// config.toml in the engine folder, in the system's editor (or a notice saying where it is)
function openKitEngineConfig(plugin) {
  const { Notice } = require('obsidian');
  const { target } = getEngineConfigOf(plugin);
  const app = plugin.app;
  // Obsidian's own opener (no electron here) takes a path relative to the vault, so openPath is that, not the absolute
  // file
  if (target.openPath && app && typeof app.openWithDefaultApp === 'function') app.openWithDefaultApp(target.openPath);
  else
    new Notice(
      target.file ? `config.toml is at ${target.file}` : 'No engine folder is set, so there is no config.toml to open.'
    );
}

if (typeof module !== 'undefined')
  module.exports = { createEngineDialogs, KitEngineBoard, getKitEngineTuning, openKitEngineConfig };
