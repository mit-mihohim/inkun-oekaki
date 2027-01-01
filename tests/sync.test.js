// 記録の送信: 未設定では送らない、受け取られた分だけ消える、失敗では消えず次の機会に届く
const test = require('node:test');
const assert = require('node:assert/strict');
const { openGame, sleep, KEYS } = require('./helpers/game.js');
const { loadGas } = require('./helpers/gas.js');

// テスト用の作りもの。本物の送り先と合言葉は、repo のどこにも書かない
const URL = 'https://script.google.com/macros/s/TEST_ONLY/exec', TOKEN = '00000000-0000-4000-8000-000000000000';
const CODE = `${URL}#${TOKEN}`;
const queue = n => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, k: 'run' }));
const ids = g => g.outbox().map(r => r.id);
const answer = body => ({ ok: true, json: async () => body });
const saveAll = records => answer({ ok: true, saved: records.map(r => r.id), rejected: [] });
const play = g => g.run('t1', g.I.P([['fwd', 50]]));

// 呼ばれた内容を残し、handler の返す応答を返す fetch
function mockFetch(handler) {
  const calls = [];
  return {
    calls,
    fetch: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, init, body });
      return handler(body.records, calls.length);
    }
  };
}

test('設定が無ければ1回も送らず、ためるだけ', async () => {
  const g = openGame({ storage: { [KEYS.outbox]: queue(2) } });
  await play(g);
  g.click('#task', 't', 'hint');
  g.online();
  await sleep(30);
  assert.deepEqual(g.unexpected, []);
  assert.equal(ids(g).length, 4);
});

test('記録を足すと送り、受け取られたら消える', async () => {
  const { calls, fetch } = mockFetch(saveAll);
  const g = openGame({ sync: CODE, fetch });
  await sleep(10);
  assert.equal(calls.length, 0, '送るものが無ければ送らない');
  await play(g);
  await g.until(() => ids(g).length === 0, '空になる');
  assert.equal(calls.length, 1);
  const { url, init, body } = calls[0];
  assert.equal(url, URL);
  assert.equal(init.method, 'POST');
  assert.match(init.headers['Content-Type'], /^text\/plain/);
  assert.equal(init.mode, undefined, 'no-cors を使わない');
  assert.equal(init.credentials, 'omit');
  assert.deepEqual(Object.keys(body), ['token', 'records']);
  assert.equal(body.token, TOKEN);
  assert.equal(body.records[0].p, 'F50');
});

test('起動時に、120件を50件ずつ古い順に、空になるまで送る', async () => {
  const { calls, fetch } = mockFetch(saveAll);
  const g = openGame({ sync: CODE, fetch, storage: { [KEYS.outbox]: queue(120) } });
  await g.until(() => ids(g).length === 0, '空になる');
  assert.deepEqual(calls.map(c => c.body.records.length), [50, 50, 20]);
  assert.deepEqual(calls.flatMap(c => c.body.records.map(r => r.id)), queue(120).map(r => r.id));
});

test('saved と rejected の id だけを消す。減らなければ止まり、online でまた送る', async () => {
  const { calls, fetch } = mockFetch((_, n) => answer(n === 1 ? { ok: true, saved: ['q0', 'q55'], rejected: ['q2', null] } : { ok: true, saved: [], rejected: [] }));
  const g = openGame({ sync: CODE, fetch, storage: { [KEYS.outbox]: queue(60) } });
  await sleep(50);
  assert.equal(calls.length, 2, '減らなければ、送り続けない');
  assert.equal(ids(g).length, 58);
  assert.deepEqual(ids(g).slice(0, 3), ['q1', 'q3', 'q4']);
  assert.ok(ids(g).includes('q55'), '送っていない id は消さない');
  g.online();
  await sleep(30);
  assert.equal(calls.length, 3);
});

const failures = {
  '圏外': () => { throw new TypeError('Failed to fetch'); },
  'HTTP エラー': records => ({ ...saveAll(records), ok: false, status: 500 }),
  'エラー応答': records => answer({ ok: false, saved: records.map(r => r.id), rejected: [], error: 'busy' }),
  '読めない応答': () => ({ ok: true, json: async () => JSON.parse('<html>') }),
  '形の違う応答': () => answer({ ok: true, saved: 'q0' }),
  '空の応答': () => answer(null)
};
for (const [name, fail] of Object.entries(failures)) test(`${name}では消えず、画面も変わらず、次の機会に届く`, async () => {
  let broken = true;
  const { calls, fetch } = mockFetch(records => (broken ? fail(records) : saveAll(records)));
  const g = openGame({ sync: CODE, fetch, storage: { [KEYS.outbox]: queue(3) } });
  await sleep(20);
  assert.equal(calls.length, 1, '失敗したら止まる');
  assert.deepEqual(ids(g), ['q0', 'q1', 'q2']);
  await play(g);
  await sleep(20);
  assert.match(g.$('#say').innerHTML, /まだ かけて いない/);
  assert.equal(ids(g).length, 4);
  broken = false;
  g.online();
  await g.until(() => ids(g).length === 0, '全部届く');
});

test('同時に2つ送らず、送信中に増えた分は消さずに続けて送る', async () => {
  let release, active = 0, most = 0;
  const { calls, fetch } = mockFetch(async (records, n) => {
    most = Math.max(most, ++active);
    if (n === 1) await new Promise(r => { release = r; });
    active--;
    return saveAll(records);
  });
  const g = openGame({ sync: CODE, fetch, storage: { [KEYS.outbox]: queue(1) } });
  await play(g);
  assert.equal(calls.length, 1);
  assert.equal(ids(g).length, 2);
  release();
  await g.until(() => ids(g).length === 0, '残りも送られる');
  assert.equal(calls.length, 2);
  assert.equal(most, 1);
});

test('返事が来ない送信は打ち切り、次の機会にまた送る', async () => {
  const { fetch } = mockFetch(saveAll);
  let hung = false;
  const g = openGame({
    sync: CODE, storage: { [KEYS.outbox]: queue(1) },
    fetch: (url, init) => hung ? fetch(url, init) : new Promise((_, reject) => {
      hung = true;
      init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    })
  });
  await sleep(1700); // 30秒の 1/20 より長く待つ
  assert.deepEqual(ids(g), ['q0']);
  g.online();
  await g.until(() => ids(g).length === 0, '送り直せる');
});

test('送信待ちは3000件まで。古い順に捨てる', async () => {
  const g = openGame({ storage: { [KEYS.outbox]: queue(3000) } });
  await play(g);
  assert.equal(ids(g).length, 3000);
  assert.equal(ids(g)[0], 'q1');
});

test('設定コードを入れると、たまっていた分をすぐ送る。コードは画面に出ない', async () => {
  const { calls, fetch } = mockFetch(saveAll);
  const g = openGame({ fetch, storage: { [KEYS.outbox]: queue(60) } });
  g.press('#bWorks');
  g.click('#modal .box', 'a', 'rec');
  assert.match(g.$('#box').innerHTML, /<b id="recN">60<\/b>けん/);
  assert.match(g.$('#box').innerHTML, /せってい：<b>まだ/);
  assert.equal(calls.length, 0);
  g.enterCode(`  ${CODE}\n`);
  await g.until(() => ids(g).length === 0, '送られる');
  assert.deepEqual(calls.map(c => [c.url, c.body.token, c.body.records.length]), [[URL, TOKEN, 50], [URL, TOKEN, 10]]);
  assert.equal(g.store.get(KEYS.sync), CODE, '前後の空白は除く');
  assert.match(g.$('#box').innerHTML, /せってい：<b>せってい ずみ/);
  assert.equal(String(g.$('#recN').textContent), '0', '件数が減る');
  assert.ok(!g.html().includes(URL) && !g.html().includes(TOKEN));
});

test('形の違う設定コードは保存せず、前の設定を残す', async () => {
  const bad = {
    '空': '', 'URL だけ': URL, '合言葉だけ': TOKEN, '合言葉が UUID でない': `${URL}#secret`, 'ほかのサイト': `https://example.test/macros/s/TEST_ONLY/exec#${TOKEN}`,
    'http': CODE.replace('https', 'http'), '最後が exec でない': CODE.replace('/exec', '/dev'), '後ろに余分': `${CODE}x`, '2つつなげた': `${CODE} ${CODE}`
  };
  const g = openGame({ storage: { [KEYS.outbox]: queue(1) } });
  for (const [name, code] of Object.entries(bad)) {
    g.enterCode(code);
    assert.equal(g.store.has(KEYS.sync), false, name);
    assert.match(g.$('#box').innerHTML, /かたちが ちがうよ/, name);
  }
  await sleep(20);
  assert.deepEqual(g.unexpected, []);
  const kept = openGame({ sync: CODE });
  kept.enterCode('まちがい');
  assert.equal(kept.store.get(KEYS.sync), CODE);
});

test('圏外のあいだに51件以上遊んでも、つながると受け口まで全部届く', async () => {
  const gas = loadGas({ token: TOKEN });
  let online = false;
  const g = openGame({
    sync: CODE, storage: { 'judokun-sync-v1': 'x', 'judokun-outbox-v1': '[]' },
    fetch: async (url, init) => {
      if (!online) throw new TypeError('Failed to fetch');
      return { ok: true, json: async () => gas.post(init.body) };
    }
  });
  await play(g);
  for (let i = 0; i < 59; i++) await g.I.go();
  g.click('#task', 't', 'hint');
  const waiting = ids(g);
  assert.equal(waiting.length, 61);
  assert.equal(gas.rows().length, 0);
  online = true;
  g.online();
  await g.until(() => ids(g).length === 0, '全部届く');
  assert.deepEqual(gas.rows().map(r => r[7]), waiting);
  assert.deepEqual([...g.touched].filter(k => k.startsWith('judokun-')), []);
});
