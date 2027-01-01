// 受け口（gas/Code.gs）: 合言葉、版1と版2の値の検証、id の重複除外、版1のシートの引き継ぎ
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('./helpers/gas.js');
const { openGame, KEYS } = require('./helpers/game.js');

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const run = (n, over = {}) => ({
  v: 1, t: '2027-01-02 10:20:30', k: 'run', q: 4, n: 4, try: 2, p: '[4 F100 R90 ]', r: 'clear', id: uuid(n), device: uuid(999), ...over
});
const hint = (n, over = {}) => ({ v: 1, t: '2027-01-02 10:21:00', k: 'hint', q: 4, try: 0, id: uuid(n), device: uuid(999), ...over });
const run2 = (n, over = {}) => run(n, { v: 2, m: '[4 F80 L90 ]', ...over });
const hint2 = (n, over = {}) => hint(n, { v: 2, m: '[4 F80 L90 ]', ...over });
const V1_HEADER = ['t', 'k', 'q', 'r', 'n', 'try', 'p', 'id', 'device', 'v', 'received'];
const blocks = (p, over = {}) => run(1, { p, n: p.split(' ').length, ...over });

test('正しい記録を、決まった列の順で書く', () => {
  const g = loadGas();
  assert.deepEqual(g.send([run(1), hint(2), hint(3, { k: 'ans', try: 5 })]), { ok: true, saved: [uuid(1), uuid(2), uuid(3)], rejected: [] });
  assert.deepEqual(g.sheets.log.rows[0], [...V1_HEADER, 'm']);
  const [a, b, c] = g.rows();
  assert.deepEqual(a.slice(0, 10), ['2027-01-02 10:20:30', 'run', 4, 'clear', 4, 2, '[4 F100 R90 ]', uuid(1), uuid(999), 1]);
  assert.ok(!Number.isNaN(a[10].getTime()), '受け取った日時が入る');
  assert.deepEqual(b.slice(0, 10), ['2027-01-02 10:21:00', 'hint', 4, '', '', 0, '', uuid(2), uuid(999), 1]);
  assert.deepEqual([c[1], c[5]], ['ans', 5]);
  assert.deepEqual([a[11], b[11], c[11]], ['', '', ''], '版1に m は無い');
  assert.equal(g.state.writes, 1, 'まとめて1回で書く');
  assert.equal(g.state.locked, false);
});

test('すでにある id は書かずに saved で返す', () => {
  const g = loadGas();
  g.send([run(1)]);
  assert.deepEqual(g.send([run(1), run(2), run(2)]), { ok: true, saved: [uuid(1), uuid(2), uuid(2)], rejected: [] });
  assert.deepEqual(g.rows().map(r => r[7]), [uuid(1), uuid(2)]);
});

test('シートの行を使い切っても、行を足して書き続ける', () => {
  const g = loadGas();
  for (let i = 0; i < 1050; i += 50) assert.equal(g.send(Array.from({ length: 50 }, (_, j) => run(i + j))).saved.length, 50);
  assert.equal(g.rows().length, 1050);
});

test('合わない値は rejected にして、書かない', () => {
  const bad = {
    '数式の日時': { t: '=NOW()' }, '無い月': { t: '2027-13-01 00:00:00' }, '種類': { k: 'x' }, '種類なし': { k: undefined },
    'お題の番号': { q: 14 }, '文字の数字': { q: '3' }, '小数': { q: 1.5 }, '負の数': { try: -1 }, '結果': { r: '=1+1' }, '結果なし': { r: undefined },
    'ブロック0個': { n: 0, p: '' }, '個数ちがい': { n: 3 }, '数式のブロック': { n: 1, p: '=F50' }, '配列': { n: 1, p: ['F50'] },
    '端末': { device: '+1' }, '版': { v: 3 }, '版が0': { v: 0 }, '版1に無い種類': { k: 'new', r: undefined, n: undefined, p: undefined }, '版が文字': { v: '1' }, 'hint なのに結果つき': { k: 'hint' }
  };
  for (const [name, over] of Object.entries(bad)) {
    const g = loadGas();
    assert.deepEqual(g.send([run(1, over), run(2)]), { ok: true, saved: [uuid(2)], rejected: [uuid(1)] }, name);
    assert.equal(g.rows().length, 1, name);
  }
  const g = loadGas();
  assert.deepEqual(g.send([hint(1, { p: 'F50' }), run(3, { id: '=A1' }), null, 5]), { ok: true, saved: [], rejected: [uuid(1), '=A1', null, null] });
  assert.equal(g.rows().length, 0);
});

test('ブロックは、種類ごとの値の範囲まで見る', () => {
  const ok = ['F1', 'F300', 'R1', 'R360', 'L360', 'H', 'C0', 'C11', 'W1', 'W40', 'U', 'D', 'Scrown:12', 'Skira:36', '[2', '[100', '{', ']', 'T0.05', 'T3', 'X'];
  const ng = ['F0', 'F301', 'F', 'F1.5', 'F-1', 'R361', 'H1', 'C12', 'W41', 'Sstar', 'Sstar:20', 'Sx:22', '[1', '[101', '{2', 'T0', 'T3.01', 'T0.055', 'X\n', 'F50\n', 'Q', '@A1', '-1', '', 'constructor'];
  for (const p of ok) assert.equal(loadGas().send([blocks(p)]).saved.length, 1, p);
  for (const p of [...ng, 'F50  R90', ' F50']) assert.equal(loadGas().send([blocks(p)]).rejected.length, 1, JSON.stringify(p));
});

test('81個のいちばん長い並びは50件まとめても通り、82個は通らない', () => {
  const g = loadGas(), longest = n => Array(n).fill('Sflower:36').join(' ');
  const full = Array.from({ length: 50 }, (_, i) => run(i, { n: 81, p: longest(81), r: 'noline', try: 100000, v: 2, m: '[12 [4 F100 R90 ] R30 ]' }));
  assert.equal(g.send(full).saved.length, 50);
  assert.deepEqual(g.send([run(99, { n: 82, p: longest(82) })]).rejected, [uuid(99)]);
});

test('決まった項目のほかは、送られてきても書かない', () => {
  const g = loadGas();
  g.send([run(1, { name: 'だれか', received: '=1', m: '=1' })]);
  assert.equal(g.rows()[0].length, 12);
  assert.ok(!g.rows()[0].includes('だれか') && !g.rows()[0].includes('=1'));
});

test('版2の記録を、出ていた問題（m）と一緒に書く。版1と混ざっていてもよい', () => {
  const g = loadGas();
  const records = [run2(1), hint2(2), hint2(3, { k: 'ans' }), hint2(4, { k: 'new', try: 7 }), run(5), run2(6, { q: 0, m: undefined }), hint2(7, { q: 13, m: undefined })];
  assert.deepEqual(g.send(records), { ok: true, saved: [1, 2, 3, 4, 5, 6, 7].map(uuid), rejected: [] });
  assert.deepEqual(g.rows().map(r => [r[1], r[9], r[11]]), [
    ['run', 2, '[4 F80 L90 ]'], ['hint', 2, '[4 F80 L90 ]'], ['ans', 2, '[4 F80 L90 ]'], ['new', 2, '[4 F80 L90 ]'],
    ['run', 1, ''], ['run', 2, ''], ['hint', 2, '']
  ]);
  assert.deepEqual(g.rows()[3].slice(1, 10), ['new', 4, '', '', 7, '', uuid(4), uuid(999), 2]);
});

test('版2の合わない値は rejected にして、書かない', () => {
  const bad = {
    'm なし': run2(1, { m: undefined }), 'm が空': run2(1, { m: '' }), 'm が数式': run2(1, { m: '=F80' }), 'm が範囲の外': run2(1, { m: 'F301' }),
    'm が配列': run2(1, { m: ['F80'] }), 'm が長すぎる': run2(1, { m: Array(82).fill('F1').join(' ') }),
    'じゆうに つくる なのに m': run2(1, { q: 0 }), 'お題11 なのに m': hint2(1, { q: 11 }), 'ヒントに m なし': hint2(1, { m: undefined }),
    'new に m なし': hint2(1, { k: 'new', m: undefined }), 'new に p': hint2(1, { k: 'new', p: 'F50' }), 'new に r': hint2(1, { k: 'new', r: 'clear' }),
    'お題11 の new': hint2(1, { k: 'new', q: 11, m: undefined }), 'じゆうに つくる の new': hint2(1, { k: 'new', q: 0, m: undefined }), '無い種類': hint2(1, { k: 'x' })
  };
  for (const [name, rec] of Object.entries(bad)) {
    const g = loadGas();
    assert.deepEqual(g.send([rec]), { ok: true, saved: [], rejected: [uuid(1)] }, name);
    assert.equal(g.rows().length, 0, name);
  }
});

test('11列のシートは setup で m の列だけが増え、記録と合言葉が残る', () => {
  const old = () => {
    const g = loadGas({ setup: false, header: V1_HEADER });
    g.sheets.log.rows.push(['2027-01-02 10:20:30', 'run', 4, 'clear', 4, 2, '[4 F100 R90 ]', uuid(1), uuid(999), 1, 'received']);
    return g;
  };
  for (const narrow of [false, true]) {
    const g = old(), before = structuredClone(g.sheets.log.rows);
    if (narrow) g.sheets.log.deleteColumns(12, 15); // 使っていない列を消したシート
    assert.match(g.context.doGet().text, /準備がまだ/);
    for (const rec of [run(2), run2(3)]) {
      const ans = g.send([rec]);
      assert.deepEqual([ans.ok, ans.saved, ans.rejected], [false, [], []], '12列になる前は受け取らない');
    }
    assert.deepEqual(g.sheets.log.rows, before);
    g.context.setup();
    g.context.setup(); // 2回目は何も変えない
    assert.deepEqual(g.sheets.log.rows, [[...V1_HEADER, 'm'], before[1]]);
    assert.deepEqual(g.sheets.log.formats, { 'L:L': '@' }, 'ほかの列の書式は変えない');
    assert.equal(g.props.TOKEN, 'test-token');
    assert.equal(g.context.doGet().text, '準備OK');
    assert.deepEqual(g.send([run(1), run(2), run2(3)]).saved, [uuid(1), uuid(2), uuid(3)]);
    assert.deepEqual(g.rows().map(r => r[7]), [uuid(1), uuid(2), uuid(3)], '前からある id は二重に書かない');
  }
  const other = loadGas({ setup: false, header: [...V1_HEADER, 'メモ'] });
  assert.throws(() => other.context.setup(), /1行目/);
  assert.equal(other.sheets.log.rows[0][11], 'メモ', '別の見出しは上書きしない');
});

test('12列になる前に送っても端末から消えず、setup のあとに版1も版2も届く', async () => {
  const g = loadGas({ token: '00000000-0000-4000-8000-000000000000', setup: false, header: V1_HEADER });
  const game = openGame({
    sync: 'https://script.google.com/macros/s/TEST_ONLY/exec#00000000-0000-4000-8000-000000000000',
    storage: { [KEYS.outbox]: [run(1)] },
    fetch: async (url, init) => ({ ok: true, json: async () => g.post(init.body) })
  });
  await game.run('t4', game.I.P([['fwd', 50]]));
  await game.sleep(20);
  assert.deepEqual(game.outbox().map(r => r.v), [1, 2], '消えない');
  assert.equal(g.rows().length, 0);
  g.context.setup();
  game.online();
  await game.until(() => game.outbox().length === 0, '届く');
  assert.deepEqual(g.rows().map(r => [r[9], r[11]]), [[1, ''], [2, '[4 F100 R90 ]']]);
});

test('合言葉が違う・要求がおかしいときは、何も書かない', () => {
  const g = loadGas();
  const refused = error => ({ ok: false, saved: [], rejected: [], error });
  for (const t of ['wrong', '', null, undefined, ['test-token']]) assert.deepEqual(g.post(JSON.stringify({ token: t, records: [run(1)] })), refused('token'));
  assert.deepEqual(g.post('{'), refused('json'));
  assert.deepEqual(g.post(''), refused('body'));
  assert.deepEqual(g.post('x'.repeat(100001)), refused('body'));
  assert.deepEqual(g.send({ 0: run(1) }), refused('records'));
  assert.deepEqual(g.send(Array.from({ length: 51 }, (_, i) => run(i))), refused('records'));
  assert.equal(JSON.parse(g.context.doPost(undefined).text).ok, false);
  assert.equal(g.rows().length, 0);
  const unset = loadGas({ token: '', setup: false });
  assert.deepEqual(unset.post(JSON.stringify({ token: '', records: [run(1)] })), refused('token'), '合言葉が未設定なら誰も通さない');
});

test('混雑・シートの異常・書き込みの失敗では、saved を返さない', () => {
  const g = loadGas();
  g.state.busy = true;
  assert.equal(g.send([run(1)]).error, 'busy');
  g.state.busy = false; g.state.failWrite = true;
  assert.deepEqual(g.send([run(1)]), { ok: false, saved: [], rejected: [], error: 'internal' });
  assert.equal(g.state.locked, false, '失敗してもロックを放す');
  g.state.failWrite = false; g.sheets.log.rows[0][0] = '日時';
  assert.equal(g.send([run(1)]).error, 'sheet');
  assert.throws(() => g.context.setup(), /1行目/);
});

test('setup は合言葉とシートを用意し、2回目は変えない', () => {
  const g = loadGas({ token: '', setup: false });
  assert.match(g.context.doGet().text, /準備がまだ/);
  g.context.setup();
  assert.equal(g.props.TOKEN, 'generated-token');
  assert.equal(g.context.doGet().text, '準備OK');
  g.props.TOKEN = 'changed';
  g.context.setup();
  assert.equal(g.props.TOKEN, 'changed');
});

test('ゲームが作る記録は、すべて受け口を通る', async () => {
  const game = openGame(), { I } = game;
  const play = async (task, prog) => {
    game.put(task, prog);
    const before = game.outbox().length, going = I.go();
    await game.until(() => game.outbox().length > before || !prog.some(b => b.t === 'ever'), '記録が増える');
    game.press('#bStop');
    await going;
  };
  // 全部のお題の、全部の問題の答え（お題11〜13 は1つずつ）
  for (const t of I.TASKS) {
    if (!t.base) { await play(t.id, t.ans.map(b => ({ ...b }))); continue; }
    for (const p of I.variants(t)) {
      I.setTask(t.id); I.st.probs[t.id] = p;
      I.st.progs[t.id] = I.curTask().ans.map(b => ({ ...b }));
      await I.go();
      assert.equal(game.outbox().at(-1).r, 'clear');
    }
  }
  // おてほん
  for (const s of I.SAMPLES.slice(0, 3)) await play(null, s.prog());
  // 全部のブロックを、編集の画面で選べる値と、両はしの値にする
  const edits = {
    fwd: ['10', '150'], rt: ['10', '144'], lt: ['10', '144'], wid: ['2', '20'], rep: ['2', '36'], wait: ['0.05', '1']
  };
  const add = (t, ...steps) => {
    I.setTask(null); I.st.progs.free = [];
    I.addBlock(t);
    for (const [ds, times = 1] of steps) for (let i = 0; i < times; i++) I.edit(ds);
    return I.go();
  };
  for (const t of ['home', 'col', 'pu', 'pd', 'stamp', 'clr']) await add(t);
  for (const [t, chips] of Object.entries(edits)) {
    for (const v of chips) await add(t, [{ v }]);
    if (t === 'wait') continue; // 長く待つので、下で別に確かめる
    await add(t, [{ pm: '-1' }, 110]);
    await add(t, [{ pm: '1' }, 110]);
  }
  for (let c = 0; c < 12; c++) await add('col', [{ c: String(c) }]);
  for (const k of ['star', 'heart', 'dot', 'flower', 'kira', 'crown']) for (const s of ['12', '22', '36']) await add('stamp', [{ k }], [{ s }]);
  // 「まつ」は 0.05 から 3 までを、始めてすぐ止めて確かめる
  for (let i = 0; i <= 60; i++) {
    I.setTask(null); I.st.progs.free = [{ t: 'wait', v: 0.05 }]; I.sel = 0;
    for (let j = 0; j < i; j++) I.edit({ pm: '1' });
    const going = I.go();
    game.press('#bStop');
    await going;
  }
  // いちばん多い81個（79個のときに「くりかえす」を足す）
  I.setTask(null); I.st.progs.free = [];
  for (let i = 0; i < 79; i++) I.addBlock('fwd');
  I.addBlock('rep');
  await I.go();
  assert.equal(game.outbox().at(-1).n, 81);
  I.setTask('t1');
  game.click('#task', 't', 'hint');
  game.click('#task', 't', 'ans');
  game.click('#modal .box', 'a', 'yes');
  await game.sleep(20);
  game.click('#task', 't', 'new');

  const records = game.outbox(), g = loadGas();
  assert.ok(records.length > 650);
  for (let i = 0; i < records.length; i += 50) {
    const part = records.slice(i, i + 50), ans = g.send(part);
    assert.deepEqual(ans.rejected.map(id => part.find(r => r.id === id)), []);
  }
  assert.deepEqual(g.rows().map(r => r[7]), records.map(r => r.id));
  assert.deepEqual([...new Set(g.rows().map(r => r[1]))].sort(), ['ans', 'hint', 'new', 'run']);
});
