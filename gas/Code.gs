/**
 * インくん あそびの きろくの受け口（Google Apps Script）
 * スプレッドシートの「拡張機能 → Apps Script」に貼り付けて使う。
 *
 * 要求: {token, records: [...]}　応答: {ok, saved: [id], rejected: [id]}
 *
 * @OnlyCurrentDoc
 */

var SHEET_NAME = 'log';
var MAX_RECORDS = 50;
var MAX_BODY = 100000;
var LOCK_WAIT_MS = 10000;
var COLUMNS = ['t', 'k', 'q', 'r', 'n', 'try', 'p', 'id', 'device', 'v']; // 版1と版2の両方にある項目
var HEADER_V1 = COLUMNS.concat(['received']);
var HEADER = HEADER_V1.concat(['m']); // m（出ていた問題）は版2だけにある
// 「じっこう」（run）にだけある項目。ほかの種類では空でなければならない
var RUN_ONLY = ['r', 'n', 'p'];
var KINDS = { 1: ['run', 'hint', 'ans'], 2: ['run', 'hint', 'ans', 'new'] };
var LAST_VARIED = 10; // 問題が毎回変わるのは、お題1〜10
var RESULTS = ['clear', 'noline', 'short', 'extra', 'norep', 'noanim', 'stop', 'done'];
var MAX_BLOCKS = 81; // 79個のときに「くりかえす」を足すと、「ここまで」も入って81個になる
// 並べたブロック1つの書き方。数が続くものは [最小, 最大]、続かないものは null
var BLOCKS = {
  F: [1, 300], R: [1, 360], L: [1, 360], H: null, C: [0, 11], W: [1, 40], U: null, D: null,
  '[': [2, 100], '{': null, ']': null, T: [0.05, 3], X: null
};
var STAMP = /^S(star|heart|dot|flower|kira|crown):(12|22|36)$/;
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** 手で実行する。シートと合言葉を用意し、合言葉をログに出す。版1のシートには m の列を足す */
function setup() {
  var sheet = getSheet_(true);
  addProblemColumn_(sheet);
  if (!hasHeader_(sheet)) throw new Error('シート「' + SHEET_NAME + '」の1行目が想定と違います。シートの名前を変えてから、もう一度実行してください');
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN')) props.setProperty('TOKEN', Utilities.getUuid());
  console.log('準備できました。合言葉（TOKEN）: ' + props.getProperty('TOKEN'));
}

/** ブラウザで URL を開いたときの確認用。記録の中身は出さない */
function doGet() {
  var ready = false;
  try {
    ready = Boolean(PropertiesService.getScriptProperties().getProperty('TOKEN')) && hasHeader_(getSheet_(false));
  } catch (err) {
    console.error(err);
  }
  return ContentService.createTextOutput(ready ? '準備OK' : '準備がまだです（setup を実行してください）');
}

function doPost(e) {
  try {
    return reply_(receive_(e && e.postData ? e.postData.contents : ''));
  } catch (err) {
    console.error(err);
    return reply_(failure_('internal'));
  }
}

function receive_(body) {
  if (typeof body !== 'string' || !body || body.length > MAX_BODY) return failure_('body');
  var req;
  try { req = JSON.parse(body); } catch (err) { return failure_('json'); }
  var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!req || !token || req.token !== token) return failure_('token');
  if (!Array.isArray(req.records) || req.records.length > MAX_RECORDS) return failure_('records');

  var valid = [], rejected = [];
  req.records.forEach(function (rec) {
    if (isValid_(rec)) valid.push(rec);
    else rejected.push(rec && typeof rec.id === 'string' ? rec.id : null);
  });
  if (!valid.length) return { ok: true, saved: [], rejected: rejected };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) return failure_('busy');
  try {
    var sheet = getSheet_(false);
    if (!hasHeader_(sheet)) return failure_('sheet');
    append_(sheet, valid);
  } finally {
    lock.releaseLock();
  }
  return { ok: true, saved: valid.map(function (rec) { return rec.id; }), rejected: rejected };
}

/** まだ無い id の行だけを、まとめて書き足す */
function append_(sheet, records) {
  var last = sheet.getLastRow();
  var seen = {};
  if (last > 1) {
    sheet.getRange(2, COLUMNS.indexOf('id') + 1, last - 1, 1).getValues().forEach(function (row) { seen[row[0]] = true; });
  }
  var now = new Date();
  var rows = [];
  records.forEach(function (rec) {
    if (seen[rec.id]) return;
    seen[rec.id] = true;
    rows.push(HEADER.map(function (key) {
      if (key === 'received') return now;
      if (isEmpty_(rec[key]) || (key === 'm' && rec.v === 1)) return '';
      return rec[key];
    }));
  });
  if (!rows.length) return;
  var lack = last + rows.length - sheet.getMaxRows();
  if (lack > 0) sheet.insertRowsAfter(sheet.getMaxRows(), lack); // 行を使い切ると範囲外で書けない
  sheet.getRange(last + 1, 1, rows.length, HEADER.length).setValues(rows);
  SpreadsheetApp.flush(); // ロックを放す前に書き終える
}

function isValid_(rec) {
  if (!rec || typeof rec !== 'object') return false;
  var run = rec.k === 'run';
  return COLUMNS.every(function (key) {
    if (!run && RUN_ONLY.indexOf(key) >= 0) return isEmpty_(rec[key]);
    return isValidValue_(key, rec[key]);
  }) && KINDS[rec.v].indexOf(rec.k) >= 0 && (!run || rec.p.split(' ').length === rec.n) && (rec.v === 1 || isValidProblem_(rec));
}
/** 版2の m。お題1〜10 では必ずあり、それ以外では空。「べつの もんだい」（new）はお題1〜10 にだけある */
function isValidProblem_(rec) {
  if (rec.q < 1 || rec.q > LAST_VARIED) return rec.k !== 'new' && isEmpty_(rec.m);
  return isValidValue_('p', rec.m) && rec.m.split(' ').length <= MAX_BLOCKS;
}

// 文字の項目は決まった形だけを通すので、数式（= + - @ で始まる値）は入らない
function isValidValue_(key, v) {
  switch (key) {
    case 't': return matches_(v, /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]) ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/);
    case 'k': return typeof v === 'string'; // 版ごとの種類は KINDS で見る
    case 'q': return isInt_(v, 0, 13);
    case 'r': return RESULTS.indexOf(v) >= 0;
    case 'n': return isInt_(v, 1, MAX_BLOCKS);
    case 'try': return isInt_(v, 0, 100000);
    case 'p': return typeof v === 'string' && v.split(' ').every(isBlock_);
    case 'id': case 'device': return matches_(v, UUID);
    case 'v': return v === 1 || v === 2;
  }
  return false;
}
function isBlock_(text) {
  if (STAMP.test(text)) return true;
  var sign = text.charAt(0), num = text.slice(1);
  if (!Object.prototype.hasOwnProperty.call(BLOCKS, sign)) return false;
  var range = BLOCKS[sign];
  if (!range) return num === '';
  if (!(sign === 'T' ? /^\d(\.\d{1,2})?$/ : /^\d{1,3}$/).test(num)) return false;
  return Number(num) >= range[0] && Number(num) <= range[1];
}
function matches_(v, re) { return typeof v === 'string' && re.test(v); }
function isInt_(v, min, max) { return typeof v === 'number' && Math.floor(v) === v && v >= min && v <= max; }
function isEmpty_(v) { return v === undefined || v === null; }

function getSheet_(create) {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(SHEET_NAME);
  if (!sheet && create) {
    sheet = book.insertSheet(SHEET_NAME);
    sheet.getRange(1, 1, 1, HEADER.length).setValues([HEADER]);
    sheet.setFrozenRows(1);
    sheet.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm:ss');
    sheet.getRange('G:I').setNumberFormat('@');
    sheet.getRange('K:K').setNumberFormat('yyyy-mm-dd hh:mm:ss');
    sheet.getRange('L:L').setNumberFormat('@');
  }
  return sheet;
}
/** 版1の11列のシートなら、右はしに m の見出しと書式だけを足す。ほかの列と記録には触らない */
function addProblemColumn_(sheet) {
  var at = HEADER.length;
  if (readHeader_(sheet, HEADER_V1.length) !== HEADER_V1.join()) return;
  if (sheet.getMaxColumns() < at) sheet.insertColumnsAfter(sheet.getMaxColumns(), at - sheet.getMaxColumns());
  var cell = sheet.getRange(1, at, 1, 1);
  if (cell.getValues()[0][0] !== '') return;
  sheet.getRange('L:L').setNumberFormat('@');
  cell.setValues([['m']]);
}
function hasHeader_(sheet) {
  return Boolean(sheet) && sheet.getMaxColumns() >= HEADER.length && readHeader_(sheet, HEADER.length) === HEADER.join();
}
function readHeader_(sheet, length) { return sheet.getRange(1, 1, 1, length).getValues()[0].join(); }
function failure_(error) { return { ok: false, saved: [], rejected: [], error: error }; }
function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
