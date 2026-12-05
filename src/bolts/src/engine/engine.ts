// caps: engine
// Note Taker engine client (dev\engine, `python zk.py serve`): routes, start, and a Retriever over a vault's own notes.
// ONE engine serves every vault at once: each request names its vault, each open window checks in under its own
// client id, and the engine stops only when the last window is gone. So Tucker (Personal) and My Therapist
// (Therapy) can use it at the same time. Taken from My Therapist's EngineClient
// (dev/loom/plugins/loom-therapy/src/plugin.js).
//
// PRIVACY: the engine searches ALL vaults when a request names none. This client therefore always sends its own
// vault, never "everywhere", and throws away any hit from another vault. A plugin cannot see another vault through it.
//
// createEngine({ fs, path, request, folder, vaultPath, clientId,
//                childProcess, pythonCommand, stopWithObsidian, platform, settingsName })
//   request(url, { method, body, headers }) -> { status, json }; folder: where zk.py lives; vaultPath: THIS vault.
//   folder / pythonCommand / stopWithObsidian may be getters, so a settings change is used at once.
//   configPath / env (both may be getters): an engine with its OWN config.toml. start()
//   then runs
//   `zk.py serve ... --config <configPath>` with env added to process.env, and engine-output.log and zk-api.json live
//   next to the config.
//   childProcess is only needed for start(); settingsName goes into messages ("Set the engine folder in
//   <settingsName>.").
// Every error has e.down (true = could not reach it at all) and e.who === 'engine'. Check those, not instanceof.

/** How long (ms) a request to each route may take before the engine counts as frozen. */
// compare asks the chat model
const ENGINE_PATIENCE: Record<string, number> = { '/api/compare': 180000, '/api/status': 10000, other: 30000 };

/** An error from the engine client: `down` is true when the engine could not be reached at all. */
interface EngineError extends Error {
  down: boolean;
  who: 'engine';
}

interface EngineResponse {
  status: number;
  json?: any; // the engine's JSON answer; its shape depends on the route
}

interface EngineOptions {
  fs?: any; // Node's fs (desktop only)
  path?: any; // Node's path
  childProcess?: any; // Node's child_process; only start() needs it
  request: (
    url: string,
    init: { method: string; body?: string; headers: Record<string, string> }
  ) => Promise<EngineResponse>;
  folder?: string; // where zk.py lives (may be a getter)
  vaultPath: string; // THIS vault
  clientId?: string;
  pythonCommand?: string; // may be a getter
  stopWithObsidian?: boolean; // may be a getter
  platform?: string;
  settingsName?: string; // goes into messages: "Set the engine folder in <settingsName>."
  configPath?: string; // the engine's own config.toml (may be a getter)
  env?: Record<string, string>; // added to process.env when configPath is set (may be a getter)
}

/** What a running engine writes to zk-api.json each time it starts. */
interface EngineInfo {
  port: number;
  token: string;
}

/** Python programs to try, best first. */
function getEnginePythonCandidates(python: string, platform: string, exists: (file: string) => boolean): string[] {
  // On Windows pythonw.exe has no console window, so there is no empty black window to close by accident
  // (closing it would stop the engine).
  if (platform !== 'win32') return [python];
  const match = /^(.*?)python(\.exe)?$/i.exec(python);
  if (!match) return [python];
  const quiet = `${match[1]}pythonw${match[2] || ''}`;
  const hasPath = /[\\/]/.test(python);
  return !hasPath || exists(quiet) ? [quiet, python] : [python];
}

/** The pieces of one engine client that the module-level helpers below share. */
interface EngineCtx {
  [name: string]: any;
}

// a request to an engine that has frozen must not hang the plugin forever
function getPatience(route: string): number {
  for (const prefix of Object.keys(ENGINE_PATIENCE)) if (route.startsWith(prefix)) return ENGINE_PATIENCE[prefix];
  return ENGINE_PATIENCE.other;
}

interface EngineSpawn {
  command: string;
  args: string[];
  cwd: string;
  env: unknown;
  logHandle: number;
}

/** Start one candidate program; resolves with it once it has stayed up for a moment. */
function spawnEngineProcess(childProcess, spawn: EngineSpawn, onLaterError: (error: Error) => void): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let isSettled = false;
    let child;
    try {
      child = childProcess.spawn(
        spawn.command,
        spawn.args,
        Object.assign(
          { cwd: spawn.cwd, detached: true, windowsHide: true, stdio: ['ignore', spawn.logHandle, spawn.logHandle] },
          spawn.env ? { env: spawn.env } : {}
        )
      );
    } catch (error) {
      reject(error);
      return;
    }
    child.on('error', (error) => {
      if (isSettled) onLaterError(error);
      else {
        isSettled = true;
        reject(error);
      }
    });
    setTimeout(() => {
      if (!isSettled) {
        isSettled = true;
        child.unref();
        resolve(spawn.command);
      }
    }, 400); // a program that cannot be started says so straight away
  });
}

async function startEngine(options: EngineOptions, engineCtx: EngineCtx) {
  const { fail, folder, configPath, homeDir, settingsName, alive, wait } = engineCtx;
  const { fs, path, childProcess } = options;
  if (!fs || !path || !childProcess) throw fail('Starting the engine needs the desktop app.', true);
  const dir = folder();
  if (!dir || !fs.existsSync(path.join(dir, 'zk.py')))
    throw fail(`zk.py was not found in "${dir}". Set the engine folder in ${settingsName}.`, true);
  const venvPythons = [path.join(dir, '.venv', 'Scripts', 'python.exe'), path.join(dir, '.venv', 'bin', 'python')];
  const python =
    String(options.pythonCommand || '').trim() || venvPythons.find((candidate) => fs.existsSync(candidate)) || 'python';
  const logFile = path.join(homeDir(), 'engine-output.log');
  const args = ['zk.py', 'serve', '--from-plugin']; // --from-plugin: this engine belongs to Obsidian
  if (options.stopWithObsidian) args.push('--stop-with-obsidian');
  if (configPath()) args.push('--config', configPath());
  // without a config of its own: exactly as before
  const env = configPath() ? Object.assign({}, process.env, options.env) : undefined;
  let laterError: Error | null = null;
  let usedCommand: string | null = null;
  let lastError: Error | null = null;
  const logHandle = fs.openSync(logFile, 'w');
  try {
    for (const command of getEnginePythonCandidates(python, options.platform || process.platform, (file) =>
      fs.existsSync(file)
    )) {
      try {
        usedCommand = await spawnEngineProcess(childProcess, { command, args, cwd: dir, env, logHandle }, (error) => {
          laterError = error;
        });
        break;
      } catch (error) {
        lastError = error;
      }
    }
  } finally {
    fs.closeSync(logHandle);
  }
  if (!usedCommand) throw fail(`Could not run "${python}": ${lastError ? lastError.message : 'unknown error'}`, true);
  for (let attempt = 0; attempt < 40; attempt++) {
    await wait(500);
    if (laterError) throw fail(`Could not run "${python}": ${laterError.message}`, true);
    if (await alive()) return;
  }
  throw fail(`The engine did not start. Its messages are in ${logFile}`, true);
}

async function getEngineCall(options: EngineOptions, engineCtx: EngineCtx, route: string, body?: unknown) {
  const { fail, folder, settingsName, info } = engineCtx;
  const engine = info();
  if (!engine) throw fail(folder() ? 'The engine is not running.' : `Set the engine folder in ${settingsName}.`, true);
  let response: EngineResponse;
  let timer: ReturnType<typeof setTimeout>;
  const tooLate = new Promise<never>((resolve, reject) => {
    timer = setTimeout(() => reject(fail('The engine is not answering.', true)), getPatience(route));
  });
  try {
    response = await Promise.race([
      options.request(`http://127.0.0.1:${engine.port}${route}`, {
        method: body === undefined ? 'GET' : 'POST',
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: { 'X-ZK-Token': engine.token }
      }),
      tooLate
    ]);
  } catch (error) {
    throw error && (error as EngineError).who === 'engine' ? error : fail('The engine is not running.', true);
  } finally {
    clearTimeout(timer);
  }
  if (response.status >= 400)
    throw fail((response.json && response.json.error) || `The engine answered with error ${response.status}.`, false);
  return response.json;
}

async function checkEngineIn(options: EngineOptions, clientId: string, call: (route: string) => Promise<any>) {
  const status = await call(
    `/api/status?since=999999999&client=${clientId}&vault_path=${encodeURIComponent(options.vaultPath)}`
  );
  return {
    ok: true,
    vaultKnown: !!(status && status.vault),
    clients: status && status.lifecycle ? status.lifecycle.clients : null
  };
}

async function getEngineSearch(
  options: EngineOptions,
  call: (route: string, body?: unknown) => Promise<any>,
  question: string
) {
  const payload = await call('/api/ask', { q: question, vault_path: options.vaultPath, everywhere: false });
  const ownHits = ((payload && payload.hits) || []).filter(
    (hit) => normalise(hit.vault_path) === normalise(options.vaultPath)
  );
  return { hits: ownHits.map((hit) => ({ rel: hit.rel, title: hit.title, similarity: hit.similarity })) };
}

const normalise = (path: unknown) =>
  String(path || '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '')
    .toLowerCase();

function createEngine(options: EngineOptions) {
  if (!normalise(options.vaultPath)) throw new Error("the engine client needs this vault's path");
  const clientId = options.clientId || Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const settingsName = options.settingsName || 'the plugin settings';
  const wait = (millis: number) => new Promise((resolve) => setTimeout(resolve, millis));
  const fail = (message: string, down: boolean): EngineError => {
    const error = new Error(message) as EngineError;
    error.down = !!down;
    error.who = 'engine';
    return error;
  };
  const getFolder = () => String(options.folder || '').trim();
  // an engine with its own config file (the Work vault's) keeps its token and output log next to that file
  const getConfigPath = () => String(options.configPath || '').trim();
  const getHomeDir = () => (getConfigPath() ? options.path.dirname(getConfigPath()) : getFolder());

  // the engine writes its port and token here each time it starts
  function getInfo(): EngineInfo | null {
    if (!getFolder() || !options.fs || !options.path) return null;
    try {
      const written = JSON.parse(options.fs.readFileSync(options.path.join(getHomeDir(), 'zk-api.json'), 'utf8'));
      return written && written.port && written.token ? written : null;
    } catch (error) {
      return null;
    }
  }
  async function call(route: string, body?: unknown) {
    return getEngineCall(options, { fail, folder: getFolder, settingsName, info: getInfo }, route, body);
  }

  // -> { hits: [{ rel, title, similarity }] }, only from this vault
  async function search(question: string) {
    return getEngineSearch(options, call, question);
  }
  // call every few seconds while the window is open: keeps the engine alive for this window, and says whether this
  // vault is known to it
  async function checkIn() {
    return checkEngineIn(options, clientId, call);
  }
  async function getGoodbye() {
    try {
      await call('/api/goodbye', { client: clientId });
    } catch (error) {
      /* closing anyway */
    }
  } // in onunload
  async function getAlive() {
    try {
      await call('/api/status?since=999999999');
      return true;
    } catch (error) {
      return !error.down;
    }
  } // it answered, even if with an error

  // Start "python zk.py serve" in the background. With stopWithObsidian it exits by itself after the last
  // Obsidian window closes, so nothing is left running. Resolves once the engine answers.
  async function start() {
    return startEngine(options, { fail, folder: getFolder, configPath: getConfigPath, homeDir: getHomeDir, settingsName, alive: getAlive, wait });
  }

  return { call, search, checkIn, goodbye: getGoodbye, alive: getAlive, start, info: getInfo, folder: getFolder, configPath: getConfigPath, clientId };
}
// A client for an engine that must stay off (the plugin says why in `message`): every call, start and check-in rejects
// with
// down = true, and nothing here touches fs, the network or child_process. Same shape as createEngine's.
function createClosedEngine(message: string, clientId?: string) {
  const fail = () => {
    const error = new Error(message) as EngineError;
    error.down = true;
    error.who = 'engine';
    return error;
  };
  const getRefuse = async () => {
    throw fail();
  };
  return {
    call: getRefuse,
    search: getRefuse,
    checkIn: getRefuse,
    start: getRefuse,
    goodbye: async () => {},
    alive: async () => false,
    info: () => null,
    folder: () => '',
    clientId: clientId || 'closed',
    closed: true
  };
}
if (typeof module !== 'undefined')
  module.exports = { createEngine, createClosedEngine, getEnginePythonCandidates, ENGINE_PATIENCE };
