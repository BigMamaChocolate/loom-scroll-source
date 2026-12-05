// caps: engine
// no-test: forwards the bolt's own functions and data with no logic; the bolt's own test covers them
// Shuttle view model (engine-config): what the cards need from the engine-config-target bolt, defined here so Tapestry
// never requires a bolt.
const bolt = require('../../../bolts/src/engine-config-target/engine-config-target.ts');

// The cards get the bolt's own functions, not copies that forward to them.
module.exports = {
  getEngineConfigTarget: bolt.getEngineConfigTarget,
  getEngineConfigWords: bolt.getEngineConfigWords
};
