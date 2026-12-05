// caps: none
// Loom Personal on a phone. Obsidian mobile has no Node (fs, path, os, child_process give null through optional(...)),
// and Ollama lives on 127.0.0.1 of a PC, so on a phone Local says one calm line and nothing throws. Filing itself
// runs on the phone (atomic-wiring.js).
// Pure: the plugin passes in what it needs (the shared kit's names), so this file is tested in Node on its own.
// Run: node dev/loom/plugins/loom-personal/test/phone.test.js
// Names start with "get" (functions that give something back) and the constant is spelled PHONE_LINE.
const PHONE_LINE = "Ollama can't run on this phone, so this isn't available here.";

function getPhoneRefusal() {
  const error = /** @type {any} */ (new Error(PHONE_LINE));
  error.down = true;
  error.who = 'ollama';
  error.onPhone = true; // its own mark: the filer says the inbox line, not "Ollama is down"
  return error;
}

// On a phone: an Ollama client that never sends a request. Only Local and embeddings land here: the model switch sends
// a cloud choice's chat to the cloud client. Questions refuse with the calm line (callers already show an error's
// message); releasing and listing loaded models answer "nothing". On a PC the real client comes back as it is.
function getPhoneOllama(real, isPhone) {
  if (!isPhone) return real;
  const getRefusal = async () => {
    throw getPhoneRefusal();
  };
  const getNothing = async () => [];
  return {
    chat: getRefusal,
    chatJson: getRefusal,
    embed: getRefusal,
    version: getRefusal,
    models: getRefusal,
    release: async () => undefined,
    releaseHeld: async () => undefined,
    releaseAndLook: async () => [],
    loaded: getNothing,
    ours: getNothing,
    missing: real.missing,
    config: real.config
  };
}

// Tucker's hub door: needs Node fs and path and the saved hub folder; null otherwise (the vault Inbox takes
// it).
function getHubDoorOf(app, deps) {
  const nodeFs = deps.optional('fs'),
    path = deps.optional('path');
  if (!nodeFs || !path) return null;
  const dir = deps.hubFolder(app);
  let hub = null;
  try {
    if (dir && nodeFs.existsSync(dir)) hub = deps.createSendingHub(dir, { fs: nodeFs, path, who: 'obsidian' });
  } catch (error) {
    hub = null;
  }
  if (!hub) return null;
  return {
    add: (text) => hub.addCapture(text, 'obsidian'),
    remove: (name) => {
      const file = path.join(dir, 'inbox', path.basename(name));
      if (!nodeFs.existsSync(file)) return false;
      nodeFs.unlinkSync(file);
      return true;
    }
  };
}

// Dealer's deck over the hub folder; null when Node or the folder is not there. On a phone (deps.isMobile, also an
// emulated one, where the desktop app is still underneath) Node is not asked for at all: Obsidian logs every NodeJS
// package a plugin asks for as an error, even inside try / catch.
function getDealerDeckOf(app, deps) {
  if (deps.isMobile) return null;
  const nodeFs = deps.optional('fs'),
    path = deps.optional('path');
  if (!nodeFs || !path) return null;
  const dir = deps.hubFolder(app);
  if (!dir || !nodeFs.existsSync(dir)) return null;
  deps.useDeck({ DL_MOODS: [{ id: 'any' }] });
  return deps.createCardDeck({ hub: deps.createHub(dir, { fs: nodeFs, path, who: 'personal' }), to: 'personal' });
}

if (typeof module !== 'undefined')
  module.exports = {
    PHONE_LINE,
    getPhoneOllama,
    getHubDoorOf,
    getDealerDeckOf
  };
