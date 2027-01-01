// index.html のスクリプトを、画面のまねの中で動かし、ボタンから操作するための道具
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
const SPEED = 20; // setTimeout の待ち時間を 1/20 にする
const sleep = ms => new Promise(r => setTimeout(r, ms));

const KEYS = { outbox: 'inkun-outbox-v1', sync: 'inkun-sync-v1', device: 'inkun-device-v1' };

function makeElement(id) {
  const handlers = {};
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  return {
    id, handlers, dataset: {}, style: {}, hidden: false, disabled: false, innerHTML: '', textContent: '', value: '',
    clientHeight: 0, scrollTop: 0, lastElementChild: null, classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, fn) { handlers[type] = fn; },
    querySelectorAll: () => [], querySelector: () => null, getContext: () => ctx,
    toDataURL: () => 'data:x'
  };
}

/**
 * storage: はじめの localStorage（文字列はそのまま、ほかは JSON にする）。'broken' なら、読み書きが必ず失敗する
 * fetch: 渡さなければ、呼ばれた送り先を unexpected に残して失敗する
 */
function openGame({ sync, fetch, storage = {} } = {}) {
  const els = {}, store = new Map(), touched = new Set(), listeners = {}, unexpected = [];
  const broken = storage === 'broken';
  if (!broken) for (const [k, v] of Object.entries(storage)) store.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  if (sync !== undefined) store.set(KEYS.sync, sync);
  const use = k => { touched.add(k); if (broken) throw new Error('localStorage は使えない'); };
  const $ = s => els[s] || (els[s] = makeElement(s.slice(1)));
  const context = vm.createContext({
    console, crypto, performance, AbortController, clearTimeout,
    setTimeout: (fn, ms = 0) => setTimeout(fn, ms / SPEED),
    document: { querySelector: $, querySelectorAll: () => [], createElement: () => makeElement('') },
    localStorage: {
      getItem(k) { use(k); return store.get(k) ?? null; },
      setItem(k, v) { use(k); store.set(k, String(v)); }
    },
    requestAnimationFrame: fn => setImmediate(() => fn(performance.now())),
    addEventListener(type, fn) { listeners[type] = fn; },
    fetch: fetch || (async url => { unexpected.push(url); throw new TypeError('Failed to fetch'); })
  });
  context.window = context;
  vm.runInContext(script, context);
  const I = context.__ink;
  I.st.speed = 2;

  const game = {
    I, $, store, touched, unexpected, sleep,
    json: k => JSON.parse(store.get(k) ?? 'null'),
    outbox: () => JSON.parse(store.get(KEYS.outbox) ?? '[]'),
    online: () => listeners.online(),
    html: () => Object.values(els).map(e => e.innerHTML + e.textContent).join('\n'),
    /** 親の中の、data-名前="値" のボタンを押す。画面に無いボタンは押せない */
    click(parent, name, value, rest = {}) {
      const el = $(parent);
      assert.ok(el.innerHTML.includes(`data-${name}="${value}"`), `${parent} に data-${name}="${value}" がある`);
      const button = { dataset: { [name]: value, ...rest } };
      return el.handlers.click({ target: { id: '', closest: s => (s === `[data-${name}]` ? button : null) } });
    },
    press: id => $(id).handlers.click({}),
    /** お題を開き、問題を元の固定のものにして、ブロックを並べる */
    put(task, prog) { game.fix(task); I.st.progs[task || 'free'] = prog; },
    fix(task) {
      I.setTask(task);
      const t = I.TASKS.find(x => x.id === task);
      if (t && t.base) I.st.probs[task] = { ...t.base };
    },
    async run(task, prog) { game.put(task, prog); await I.go(); },
    enterCode(code) {
      game.press('#bWorks');
      game.click('#modal .box', 'a', 'rec');
      $('#recCode').value = code;
      game.click('#modal .box', 'a', 'save');
    },
    async until(cond, what) {
      for (let i = 0; i < 400; i++) { if (cond()) return; await sleep(5); }
      assert.fail(`待っても成り立たない: ${what}`);
    }
  };
  // モーダルの中身は #box にあり、押した知らせは #modal が受ける
  els['#modal .box'] = { get innerHTML() { return $('#box').innerHTML; }, textContent: '', get handlers() { return $('#modal').handlers; } };
  return game;
}

module.exports = { openGame, sleep, KEYS };
