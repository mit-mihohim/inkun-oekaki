// 遊びの記録: 1回の「じっこう」・ヒント・こたえで、決まった形の1行だけが残る
const test = require('node:test');
const assert = require('node:assert/strict');
const { openGame, KEYS } = require('./helpers/game.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const square = [['rep', 4, [['fwd', 100], ['rt', 90]]]];
const sides = Array.from({ length: 4 }, () => [['fwd', 100], ['rt', 90]]).flat();

// 項目の過不足と、毎回変わる項目の形を確かめ、残りを返す
function body({ t, id, device, v, ...rest }) {
  assert.match(t, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.match(id, UUID); assert.match(device, UUID); assert.equal(v, 2);
  return rest;
}
const only = g => { assert.equal(g.outbox().length, 1, '1行だけ'); return body(g.outbox()[0]); };

// 元の固定の問題の、答えの書き方（記録の m）
const M = { t1: 'F100', t4: '[4 F100 R90 ]' };
const shown = task => (M[task] ? { m: M[task] } : {});

const shapes = {
  clear: ['t4', square, '[4 F100 R90 ]'],
  noline: ['t1', [['rt', 90]], 'R90'],
  short: ['t1', [['fwd', 50]], 'F50'],
  extra: ['t1', [['fwd', 100], ['fwd', 50]], 'F100 F50'],
  norep: ['t4', sides, 'F100 R90 F100 R90 F100 R90 F100 R90'],
  noanim: ['t11', [['fwd', 50]], 'F50'],
  done: [null, [['fwd', 50]], 'F50']
};
for (const [r, [task, src, p]] of Object.entries(shapes)) test(`結果 ${r} を1行で残す`, async () => {
  const g = openGame();
  await g.run(task, g.I.P(src));
  assert.deepEqual(only(g), { k: 'run', q: task ? +task.slice(1) : 0, ...shown(task), n: p.split(' ').length, try: 1, p, r });
});

for (const [task, q, r] of [['t4', 4, 'stop'], [null, 0, 'stop'], ['t13', 13, 'noanim']]) test(`途中で「とめる」と ${r}（お題 ${q}）`, async () => {
  const g = openGame();
  g.put(task, g.I.P([['wait', 3], ['fwd', 10]]));
  const going = g.I.go();
  await g.sleep(20);
  g.press('#bStop');
  await going;
  assert.deepEqual(only(g), { k: 'run', q, ...shown(task), n: 2, try: 1, p: 'T3 F10', r });
});

test('アニメはクリアした時に1行書き、「とめる」を押しても足さない', async () => {
  const g = openGame();
  g.put('t12', g.I.TASKS[11].ans.map(b => ({ ...b })));
  const going = g.I.go();
  await g.until(() => g.outbox().length, 'クリアで書く');
  await g.sleep(50);
  g.press('#bStop');
  await going;
  assert.deepEqual(only(g), { k: 'run', q: 12, n: 10, try: 1, p: 'C8 U { X F120 Sheart:36 H R10 T0.05 ]', r: 'clear' });
});

test('動いている途中で次のお題へ移っても、始めたお題の1行が残る', async () => {
  const g = openGame();
  await g.run('t4', g.I.P(square));
  g.I.st.progs.t4 = g.I.P([['wait', 3]]);
  const going = g.I.go();
  await g.until(() => g.$('#box').innerHTML.includes('data-a="next"'), 'クリアの画面が出る');
  g.click('#modal .box', 'a', 'next');
  await going;
  assert.equal(g.I.st.tid, 't5');
  assert.deepEqual(g.outbox().map(r => [r.q, r.try, r.r]), [[4, 1, 'clear'], [4, 2, 'stop']]);
});

test('ブロック14種の書き方', async () => {
  const g = openGame();
  await g.run('t11', g.I.P([
    ['fwd', 50], ['rt', 90], ['lt', 45], ['home'], ['col', 3], ['wid', 5], ['pu'], ['pd'], ['stamp', 'star', 22],
    ['rep', 4, [['wait', 0.05]]], ['clr']
  ]));
  assert.equal(only(g).p, 'F50 R90 L45 H C3 W5 U D Sstar:22 [4 T0.05 ] X');

  const h = openGame();
  h.put(null, h.I.P([['ever', [['wait', 0.15000000000000002]]]]));
  const going = h.I.go();
  await h.sleep(20);
  h.press('#bStop');
  await going;
  assert.equal(only(h).p, '{ T0.15 ]');
});

test('ヒントは開いたときだけ、こたえは「みる」を選んだときだけ', async () => {
  const g = openGame();
  g.fix('t1');
  g.click('#task', 't', 'hint');
  assert.deepEqual(only(g), { k: 'hint', q: 1, m: 'F100', try: 0 });
  g.click('#task', 't', 'hint');
  g.click('#task', 't', 'ans');
  g.click('#modal .box', 'a', 'close');
  assert.equal(g.outbox().length, 1, '閉じたとき・やめたときは書かない');

  await g.run('t1', g.I.P([['fwd', 50]]));
  g.click('#task', 't', 'ans');
  g.click('#modal .box', 'a', 'yes');
  await g.until(() => g.outbox().length === 4, 'こたえと、そのあとの じっこう');
  assert.deepEqual(g.outbox().slice(2).map(body), [{ k: 'ans', q: 1, m: 'F100', try: 1 }, { k: 'run', q: 1, m: 'F100', n: 1, try: 2, p: 'F100', r: 'clear' }]);
});

test('「べつの もんだい」は、替える前の問題と回数を1行で残す。やめたときと、自動で新しくなったときは書かない', async () => {
  const g = openGame();
  await g.run('t4', g.I.P([['fwd', 50]]));
  await g.I.go();
  g.click('#task', 't', 'new');
  g.click('#modal .box', 'a', 'close');
  assert.equal(g.outbox().length, 2, 'やめたときは書かない');
  g.click('#task', 't', 'new');
  g.click('#modal .box', 'a', 'yes');
  assert.deepEqual(body(g.outbox()[2]), { k: 'new', q: 4, m: M.t4, try: 2 });

  await g.run('t4', g.I.P(square));
  await g.until(() => g.$('#box').innerHTML.includes('data-a="new"'), 'クリアの画面が出る');
  g.click('#modal .box', 'a', 'new');
  assert.deepEqual(g.outbox().slice(3).map(r => [r.k, r.m, r.try]), [['run', M.t4, 1], ['new', M.t4, 1]]);

  await g.run('t4', g.I.P(square));
  g.I.setTask('t4');
  assert.deepEqual(g.outbox().slice(5).map(r => r.k), ['run'], '自動で新しくなったときは書かない');
});

test('出ていた問題は、答えのブロックの書き方で残る', () => {
  const g = openGame();
  g.I.setTask('t10');
  g.I.st.probs.t10 = { s: 3, a: 80, n: 8, d: 'lt' };
  g.click('#task', 't', 'hint');
  assert.equal(only(g).m, '[8 [3 F80 L120 ] L45 ]');
});

test('回数は、お題を選び直すか読み込み直すと 0 に戻る', async () => {
  const g = openGame(), bad = g.I.P([['fwd', 50]]);
  await g.run('t1', bad);
  await g.I.go();
  g.I.setTask('t1'); // クリアしていないので、問題とブロックは残る
  await g.I.go();
  assert.deepEqual(g.outbox().map(r => r.try), [1, 2, 1]);
  const again = openGame({ storage: Object.fromEntries(g.store) });
  await again.I.go();
  assert.deepEqual(again.outbox().map(r => r.try), [1, 2, 1, 1]);
  assert.equal(new Set(again.outbox().map(r => r.device)).size, 1, '端末の値は変わらない');
  assert.equal(new Set(again.outbox().map(r => r.id)).size, 4);
});

test('「さくひん」を開くと、じゆうに つくる の1回目になる', async () => {
  const g = openGame();
  await g.run(null, g.I.P([['fwd', 50]]));
  g.press('#bWorks');
  g.click('#modal .box', 'a', 'sample', { k: '1' });
  await g.until(() => g.outbox().length === 2, '動き終わる');
  assert.deepEqual(g.outbox().map(r => [r.q, r.try, r.r]), [[0, 1, 'done'], [0, 1, 'done']]);
});

test('動かなかった「じっこう」は書かず、回数にも入れない', async () => {
  const g = openGame();
  await g.run('t1', []);
  await g.run('t1', [{ t: 'end', p: 'x' }]);
  assert.equal(g.outbox().length, 0);
  g.I.st.progs.t1 = g.I.P([['fwd', 50]]);
  await g.I.go();
  assert.equal(only(g).try, 1);
});

test('localStorage が使えなくても遊べる', async () => {
  const g = openGame({ storage: 'broken' });
  await g.run('t4', g.I.P(square));
  assert.match(g.$('#say').innerHTML, /クリア！/);
  g.enterCode('https://script.google.com/macros/s/TEST_ONLY/exec#00000000-0000-4000-8000-000000000000');
  assert.match(g.$('#box').innerHTML, /ほぞん できなかったよ/);
});

test('前からある保存の形は変えず、ほかのゲームのキーに触らない', async () => {
  const others = { 'judokun-outbox-v1': '[{"id":"x"}]', 'judokun-sync-v1': 'x', 'judokun-device-v1': 'y', 'judokun-log-v1': '[]' };
  const g = openGame({ storage: others });
  await g.run('t4', g.I.P(square));
  assert.deepEqual(Object.keys(g.json('inkun-state-v1')), ['progs', 'tid', 'speed', 'probs']);
  assert.deepEqual(g.json('inkun-done-v1'), ['t4']);
  for (const [k, v] of Object.entries(others)) assert.equal(g.store.get(k), v);
  const known = ['inkun-state-v1', 'inkun-works-v1', 'inkun-done-v1', 'inkun-snd', ...Object.values(KEYS)];
  assert.deepEqual([...g.touched].filter(k => !known.includes(k)), []);
});
