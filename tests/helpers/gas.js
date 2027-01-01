// gas/Code.gs を、Google のサービスのまねを入れて node で動かす
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/** header: 渡すと、その見出しの log シートがある状態から始める */
function loadGas({ token = 'test-token', setup = true, header } = {}) {
  const props = token ? { TOKEN: token } : {};
  const sheets = {};
  const state = { locked: false, busy: false, writes: 0, failWrite: false };

  function makeSheet() {
    const rows = [], formats = {};
    let maxRows = 1000, maxColumns = 26; // 新しいシートの大きさ
    return {
      rows, formats,
      getMaxColumns: () => maxColumns,
      insertColumnsAfter(after, n) { maxColumns += n; },
      deleteColumns(from, n) { maxColumns -= n; },
      getLastRow: () => rows.length,
      getMaxRows: () => maxRows,
      insertRowsAfter(after, n) { maxRows += n; },
      setFrozenRows() {},
      getRange(r, c, h, w) {
        if (typeof r === 'string') return { setNumberFormat(format) { formats[r] = format; } };
        if (r + h - 1 > maxRows || c + w - 1 > maxColumns) throw new Error('範囲がシートの外');
        return {
          getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => rows[r - 1 + i]?.[c - 1 + j] ?? '')),
          setValues(values) {
            if (state.failWrite) throw new Error('書けない');
            if (values.length !== h || values.some(v => v.length !== w)) throw new Error('範囲と値の大きさが違う');
            if (r > 1) { if (!state.locked) throw new Error('ロックなしで書いた'); state.writes++; }
            values.forEach((v, i) => {
              const row = rows[r - 1 + i] || (rows[r - 1 + i] = []);
              v.forEach((value, j) => { row[c - 1 + j] = value; });
            });
          }
        };
      }
    };
  }
  const book = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet()) };
  if (header) book.insertSheet('log').rows.push([...header]);
  const output = text => ({ text, setMimeType() { return this; } });
  const context = vm.createContext({
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({
      tryLock() { if (state.busy) return false; state.locked = true; return true; },
      releaseLock() { state.locked = false; }
    }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => book, flush() {} },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: output },
    Utilities: { getUuid: () => 'generated-token' }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../gas/Code.gs'), 'utf8'), context);
  if (setup) context.setup();

  const post = body => JSON.parse(context.doPost({ postData: { contents: body } }).text);
  return {
    context, props, sheets, state, post,
    send: (records, t = token) => post(JSON.stringify({ token: t, records })),
    rows: () => sheets.log.rows.slice(1)
  };
}

module.exports = { loadGas };
