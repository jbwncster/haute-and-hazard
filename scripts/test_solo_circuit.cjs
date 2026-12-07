const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const web = path.join(root, 'digital-playtest');
const android = path.join(root, 'android-app/app/src/main/assets/www');
for (const asset of ['app.js', 'data.js', 'styles.css']) {
  assert.deepEqual(fs.readFileSync(path.join(web, asset)), fs.readFileSync(path.join(android, asset)), asset + ' drifted');
}
const elements = new Map(), storage = new Map();
function node(selector) {
  if (!elements.has(selector)) elements.set(selector, {
    addEventListener() {}, innerHTML: '', textContent: '', style: {}, classList: {add() {}, remove() {}},
  });
  return elements.get(selector);
}
const sandbox = vm.createContext({
  window: {}, document: {querySelector: node, querySelectorAll: () => []},
  localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
});
vm.runInContext(fs.readFileSync(path.join(web, 'data.js'), 'utf8'), sandbox);
const data = sandbox.window.HH_DATA;
assert.equal(data.cards.length, 240);
const source = fs.readFileSync(path.join(web, 'app.js'), 'utf8');
const boot = source.lastIndexOf('\n  $("#soundBtn").addEventListener');
assert(boot > 0);
vm.runInContext(source.slice(0, boot) + `
  function showGame() { render(); }
  window.api = {startRun, dragdagulan, resolveBattleChoice, loadState, finalScore, get state() { return state; }};
})();`, sandbox);
const game = sandbox.window.api;
game.startRun(data.queens[0].id, 'working', 3);
const state = game.state;
const enterBattle = (player, house, round, name = 'Ordinary House Round', appeal = 0) => {
  Object.assign(state, {
    phase: 'stage', stageRound: round, currentAutoma: {name, appeal},
    revealedAppeal: 999, deck: [{ls: player}, {ls: 0}, {ls: 0}],
    automaDeck: [{ls: house}, {ls: 0}, {ls: 0}],
  });
};

enterBattle(1, 1, 1, 'House Always Wins');
game.dragdagulan();
assert.equal(state.stageIndex, 0);
assert.equal(state.stageRound, 2);
assert.equal(state.houseSP, 1);
assert.equal(state.penaltySupply.chop, 8);
assert.equal(state.playerPenalties.length, 1);
assert.equal(state.housePenalties.length, 1);

enterBattle(3, 1, 2, 'Ordinary House Round', 999);
game.dragdagulan();
assert.equal(state.phase, 'battleChoice');
game.resolveBattleChoice('malfunction');
assert.equal(state.stageIndex, 1, 'House can claim before round 4 after battle');
assert.equal(state.stageRound, 1);
assert.equal(state.penaltySupply.malfunction, 4);

enterBattle(1, 3, 4);
game.dragdagulan();
assert.equal(state.stageIndex, 2, 'Battle cannot stall the round-4 timeout');
assert.equal(state.grossSP, 0, 'Battle never counts as a player Slay');

enterBattle(1, 1, 4);
game.dragdagulan();
assert.equal(state.phase, 'finished');
assert.equal(state.stageIndex, state.stages.length);
assert.equal(game.finalScore(state.grossSP, state.playerPenalties), -3);
assert(game.loadState());
assert.equal(game.state.phase, 'finished');
console.log('Solo Circuit: battle rewards, House checks, Stage timeout, and finished save passed.');

// Native uses a separate store. Preserve old browser-format saves on upgrade.
let nativeSave = null;
sandbox.window.HHNativeSave = {
  read: () => nativeSave,
  write: value => { nativeSave = value; return true; },
  clear: () => { nativeSave = null; return true; },
};
assert(game.loadState());
assert.equal(JSON.parse(nativeSave).phase, 'finished');
storage.delete('hhDigitalSave');
assert(game.loadState());
assert.equal(game.state.phase, 'finished');
console.log('Solo Circuit: native save migration and reload passed.');
