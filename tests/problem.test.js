// お題1〜10 の問題: 範囲、答えと説明の一致、新しくなるとき・残るとき
const test = require('node:test');
const assert = require('node:assert/strict');
const { openGame } = require('./helpers/game.js');

const STATE = 'inkun-state-v1';
const plain = v => JSON.parse(JSON.stringify(v));
const range = (lo, hi) => Array.from({ length: (hi - lo) / 10 + 1 }, (_, k) => lo + k * 10);
const cross = (...lists) => lists.reduce((rows, l) => rows.flatMap(r => l.map(v => [...r, v])), [[]]);
const both = ['rt', 'lt'];

// 決めた範囲を、ゲームのコードとは別に書いたもの。p の項目の順は keys のとおり
const SPEC = {
  t1: { keys: 'a', rows: cross(range(50, 150)) },
  t2: { keys: 'abd', rows: cross(range(50, 150), range(50, 150), both) },
  t3: { keys: 'ad', rows: cross(range(50, 150), both) },
  t4: { keys: 'ad', rows: cross(range(50, 150), both) },
  t5: { keys: 'ad', rows: cross(range(80, 180), both) },
  t6: { keys: 'ad', rows: cross(range(100, 200), both) },
  t7: { keys: 'nad', rows: [[5, 60, 150], [6, 50, 150], [8, 50, 110], [12, 30, 80]].flatMap(([n, lo, hi]) => cross([n], range(lo, hi), both)) },
  t8: { keys: 'nad', rows: cross([3, 4, 5, 6], range(20, 60), both).filter(([n, a]) => n * a <= 300) },
  t9: { keys: 'na', rows: cross([2, 3, 4], range(30, 70)).filter(([n, a]) => n * a <= 210) },
  t10: { keys: 'sand', rows: cross([3, 4], range(50, 100), [6, 8, 12], both) }
};
const IDS = Object.keys(SPEC);

test('問題の組み合わせは、決めた範囲と過不足なく同じ', () => {
  const { I } = openGame();
  for (const [id, { keys, rows }] of Object.entries(SPEC)) {
    const got = I.variants(I.TASKS.find(t => t.id === id)).map(p => [...keys].map(k => p[k]).join());
    assert.deepEqual([...got].sort(), rows.map(r => r.join()).sort(), id);
  }
});

test('全部の問題で、線が端から20以上内側に収まり、答えで合格し、長さが10違うと合格しない', () => {
  const { I } = openGame();
  let n = 0;
  for (const id of IDS) for (const p of I.variants(I.TASKS.find(t => t.id === id))) {
    const t = I.fill(I.TASKS.find(t => t.id === id), p), name = `${id} ${JSON.stringify(p)}`;
    n++;
    for (const o of I.trace(t.ans, t.pose).filter(o => o.k === 'line'))
      for (const v of [o.x1, o.y1, o.x2, o.y2]) assert.ok(v >= 20 && v <= 380, `${name} が収まる: ${v}`);
    assert.equal(I.checkShape(t, t.ans).ok, true, `${name} の答え`);
    // 問題の長さ（a と b）を、1つずつ変えて描く
    for (const k of ['a', 'b']) for (const d of [-10, 10]) {
      if (p[k]) assert.equal(I.checkShape(t, I.fill(I.TASKS.find(t => t.id === id), { ...p, [k]: p[k] + d }).ans).ok, false, `${name} の ${k} を ${d}`);
    }
  }
  assert.equal(n, Object.values(SPEC).reduce((s, x) => s + x.rows.length, 0));
});

test('説明とヒントの数・向き・形が、答えと合う', () => {
  const { I } = openGame();
  const nums = s => (s.match(/\d+/g) || []).map(Number);
  const word = { rt: 'みぎ', lt: 'ひだり' }, other = { rt: 'ひだり', lt: 'みぎ' };
  const names = { 5: 'ごかっけい', 6: 'ろっかくけい', 8: 'はっかくけい', 12: 'じゅうにかくけい' };
  // [説明に出る数, ヒントに出る数]
  const want = {
    t1: p => [[p.a], [p.a]],
    t2: p => [[p.a, p.b], [90]],
    t3: p => [[p.a], [p.a, 90, 4]],
    t4: p => [[p.a], [4]],
    t5: p => [[p.a], [120, 3]],
    t6: p => [[5, p.a], [144, 5]],
    t7: p => [[p.n, p.a], [1, 360, p.n]],
    t8: p => [[1, p.a, p.n], [90, 90]],
    t9: p => [[p.n, p.a], [45, p.a, 90, p.a, 45, p.n]],
    t10: p => [[p.n, p.a], [p.a, 360 / p.s, p.s, 360 / p.n, p.n]]
  };
  for (const id of IDS) for (const p of I.variants(I.TASKS.find(t => t.id === id))) {
    const t = I.fill(I.TASKS.find(t => t.id === id), p), name = `${id} ${JSON.stringify(p)}`;
    const [tx, hint] = want[id](p);
    assert.deepEqual(nums(t.tx), tx, `${name} の説明`);
    assert.deepEqual(nums(t.hint), hint, `${name} のヒント`);
    // 答えのブロックの数も、問題と合う
    const lens = t.ans.filter(b => b.t === 'fwd').map(b => b.v), reps = t.ans.filter(b => b.t === 'rep').map(b => b.v);
    assert.deepEqual([...new Set(lens)], id === 't2' && p.a !== p.b ? [p.a, p.b] : [p.a], name);
    if (p.n) assert.equal(reps[0], p.n, name);
    if (p.s) assert.equal(reps[1], p.s, name);
    if (p.d) {
      assert.ok(t.tx.includes(word[p.d]) && !t.tx.includes(other[p.d]), `${name} の向き`);
      assert.equal(t.ans.find(b => b.t === 'rt' || b.t === 'lt').t, p.d, name);
      const turn = t.hint.match(/(みぎ|ひだり)へ/);
      if (turn) assert.equal(turn[1], word[p.d], `${name} のヒントの向き`);
      if (id !== 't8') assert.ok(!t.hint.includes(other[p.d]), name);
    }
    if (id === 't7') assert.equal(t.n, names[p.n]);
    if (id === 't10') for (const s of [t.tx, t.hint]) assert.ok(s.startsWith(p.s === 3 ? 'さんかく' : 'しかく'), name);
  }
});

test('乱数で選び、直前と同じ問題は出さない', () => {
  const { I } = openGame();
  for (const id of IDS) {
    const t = I.TASKS.find(t => t.id === id), all = I.variants(t).map(p => JSON.stringify(p));
    const pick = (prev, r) => JSON.stringify(I.generate(t, prev, () => r));
    assert.equal(pick(null, 0), all[0]);
    assert.equal(pick(null, 0.999999), all.at(-1));
    for (const prev of I.variants(t)) {
      const seen = new Set(Array.from({ length: all.length - 1 }, (_, k) => pick({ ...prev, ok: true }, (k + 0.5) / (all.length - 1))));
      assert.equal(seen.size, all.length - 1, `${id} は、ほかの全部が出る`);
      assert.ok(!seen.has(JSON.stringify(prev)), id);
    }
  }
});

// --- 進み方 ---
const probOf = g => plain(g.I.curTask().prob);
const look = (g, id) => plain({ prob: g.I.st.probs[id], prog: g.I.st.progs[id] });
const reload = g => openGame({ storage: Object.fromEntries(g.store) });
const solve = async g => { g.I.st.progs[g.I.st.tid] = g.I.curTask().ans.map(b => ({ ...b })); await g.I.go(); };
const card = (g, name) => g.click('#task', 't', name);

test('初めて開いたお題は新しい問題で、読み込み直しと、途中で離れて戻るのでは残る', async () => {
  const g = openGame();
  assert.ok(g.I.variants(g.I.TASKS[0]).some(p => p.a === probOf(g).a), '起動したときの、お題1');
  for (const id of IDS) {
    g.I.setTask(id);
    g.I.addBlock('fwd');
    const before = look(g, id);
    card(g, 'next');
    card(g, 'prev');
    g.I.setTask(null);
    g.click('#task', 't', 'tasks');
    g.click('#modal .box', 'a', 'task', { id });
    assert.equal(g.I.st.tid, id);
    assert.deepEqual(look(g, id), before, `${id} に戻る`);
    assert.deepEqual(look(reload(g), id), before, `${id} を読み込み直す`);
  }
});

test('クリアした問題は、読み込み直しでは残り、いちらん・まえ・つぎで開き直すと新しくなる', async () => {
  const open = {
    いちらん: g => { g.press('#bTasks'); g.click('#modal .box', 'a', 'task', { id: 't5' }); },
    まえ: g => { g.I.setTask('t6'); card(g, 'prev'); },
    つぎ: g => { g.I.setTask('t4'); card(g, 'next'); }
  };
  for (const [how, go] of Object.entries(open)) {
    let g = openGame();
    g.I.setTask('t5');
    await solve(g);
    const solved = look(g, 't5');
    assert.equal(solved.prob.ok, true);
    g = reload(g);
    assert.deepEqual(look(g, 't5'), solved, '読み込み直しでは残る');
    go(g);
    const next = look(g, 't5');
    assert.notDeepEqual([next.prob.a, next.prob.d], [solved.prob.a, solved.prob.d], how);
    assert.equal(next.prob.ok, undefined);
    assert.deepEqual(next.prog, []);
    assert.deepEqual(g.json('inkun-done-v1'), ['t5'], '✓ は消えない');
    assert.match(g.$('#task').innerHTML, /さんかく ✓/);
  }
});

test('「べつの もんだい」は、ブロックがあるときだけ確かめ、ブロック・ヒント・回数を元に戻す', async () => {
  const g = openGame();
  for (const id of IDS) {
    g.I.setTask(id);
    const first = probOf(g);
    card(g, 'new');
    assert.equal(g.$('#box').innerHTML, '', 'ブロックが無ければ確かめない');
    const second = probOf(g);
    assert.notDeepEqual(second, first, id);
    await g.run(id, g.I.P([['rt', 90]]));
    card(g, 'hint');
    const before = look(g, id);
    card(g, 'new');
    assert.match(g.$('#box').innerHTML, /ならべた ブロックは きえるよ。/);
    g.click('#modal .box', 'a', 'close');
    assert.deepEqual(look(g, id), before, 'やめたら変わらない');
    assert.match(g.$('#task').innerHTML, /class="hint"/);
    card(g, 'new');
    g.click('#modal .box', 'a', 'yes');
    assert.notDeepEqual(look(g, id).prob, before.prob);
    assert.deepEqual(look(g, id).prog, []);
    assert.doesNotMatch(g.$('#task').innerHTML, /class="hint"/);
    await g.I.go();
    g.I.addBlock('rt');
    await g.I.go();
    assert.equal(g.outbox().at(-1).try, 1, '回数は 1 から');
  }
});

test('クリアの画面とクリアしたあとのカードからは、確かめずに替わる', async () => {
  const g = openGame();
  g.I.setTask('t4');
  await solve(g);
  await g.until(() => g.$('#box').innerHTML.includes('data-a="new"'), 'クリアの画面に ボタンが出る');
  const first = probOf(g);
  g.click('#modal .box', 'a', 'new');
  assert.equal(g.$('#box').innerHTML, '');
  assert.notDeepEqual([probOf(g).a, probOf(g).d], [first.a, first.d]);
  await solve(g);
  const second = probOf(g);
  card(g, 'new'); // クリアの画面が出る前に押す
  assert.notDeepEqual([probOf(g).a, probOf(g).d], [second.a, second.d]);
  await g.sleep(80);
  assert.equal(g.$('#box').innerHTML, '', '前の問題のクリアの画面は、あとから出ない');
  assert.deepEqual(g.json('inkun-done-v1'), ['t4']);
});

test('実行中は替わらない。お題11〜13 と じゆうに つくる には、ボタンが無い', async () => {
  const g = openGame();
  g.put('t4', g.I.P([['wait', 3]]));
  const before = look(g, 't4'), going = g.I.go();
  await g.sleep(20);
  card(g, 'new');
  assert.equal(g.$('#box').innerHTML, '');
  assert.deepEqual(look(g, 't4'), before);
  g.press('#bStop');
  await going;
  for (const id of ['t11', 't12', 't13', null]) {
    g.I.setTask(id);
    assert.doesNotMatch(g.$('#task').innerHTML, /data-t="new"/);
  }
  g.press('#bTasks');
  assert.match(g.$('#box').innerHTML, />7\. たかくけい</);
});

test('前の版の保存データでは、ブロックのあるお題は元の固定の問題で始まり、何も消えない', () => {
  const fwd = [{ t: 'fwd', v: 50 }];
  const progs = { ...Object.fromEntries(IDS.map(id => [id, fwd])), t3: [], t11: fwd, free: fwd };
  const works = [{ prog: fwd, thumb: 'data:x', t: 1 }];
  const storage = {
    [STATE]: { progs, tid: 't7', speed: 2 }, 'inkun-works-v1': works, 'inkun-done-v1': ['t1', 't7'],
    'inkun-outbox-v1': [{ id: 'q0', k: 'hint', v: 1 }], 'inkun-snd': '0'
  };
  const g = openGame({ storage });
  const base = { t1: { a: 100 }, t2: { a: 100, b: 100, d: 'rt' }, t4: { a: 100, d: 'rt' }, t5: { a: 120, d: 'rt' }, t6: { a: 150, d: 'rt' },
    t7: { n: 6, a: 70, d: 'rt' }, t8: { n: 4, a: 40, d: 'rt' }, t9: { n: 3, a: 50 }, t10: { s: 4, a: 70, n: 12, d: 'rt' } };
  assert.equal(g.I.st.tid, 't7');
  assert.equal(g.json(STATE).speed, 2, '速さの設定は変わらない');
  assert.match(g.$('#task').innerHTML, /おだい 7：ろっかくけい ✓/);
  for (const id of ['t7', ...IDS.filter(id => id !== 't3' && id !== 't7')]) {
    g.I.setTask(id);
    assert.deepEqual(look(g, id), { prob: base[id], prog: fwd }, id);
  }
  g.I.setTask('t3');
  assert.ok(g.I.st.probs.t3, 'ブロックの無いお題は、新しい問題');
  const saved = g.json(STATE);
  for (const id of ['t11', 'free']) assert.deepEqual(saved.progs[id], fwd);
  assert.deepEqual(g.json('inkun-works-v1'), works);
  assert.deepEqual(g.json('inkun-done-v1'), ['t1', 't7']);
  assert.deepEqual(g.outbox(), [{ id: 'q0', k: 'hint', v: 1 }]);
  assert.equal(g.store.get('inkun-snd'), '0');
});

test('保存した問題が壊れていれば新しい問題にし、正しければ使う', () => {
  const fwd = [{ t: 'fwd', v: 50 }];
  const boot = probs => openGame({ storage: { [STATE]: { progs: { t7: fwd, t8: fwd }, tid: 't7', speed: 1, probs } } });
  const good = boot({ t7: { n: 8, a: 110, d: 'lt' } });
  assert.deepEqual(look(good, 't7'), { prob: { n: 8, a: 110, d: 'lt' }, prog: fwd });
  const bad = [null, 5, 'x', {}, [], { n: 8, a: 120, d: 'lt' }, { n: 7, a: 60, d: 'rt' }, { n: 6, a: 65, d: 'rt' }, { n: 6, a: '70', d: 'rt' }, { n: 6, a: 70, d: 'up' }, { n: 6, a: 70 }];
  for (const p of bad) {
    const g = boot({ t7: p });
    assert.ok(g.I.variants(g.I.TASKS[6]).some(q => JSON.stringify(q) === JSON.stringify(g.I.st.probs.t7)), JSON.stringify(p));
    assert.deepEqual(plain(g.I.st.progs.t7), []);
    assert.deepEqual(plain(g.I.st.progs.t8), fwd, 'ほかのお題のブロックは残る');
    assert.deepEqual(g.json(STATE).probs.t7, plain(g.I.st.probs.t7), '選んだ問題を保存する');
  }
  for (const probs of [null, 'x', [], 3]) {
    const g = boot(probs);
    assert.deepEqual(plain(g.I.st.progs.t7), [], JSON.stringify(probs));
    assert.ok(g.I.curTask().prob.a);
  }
});
