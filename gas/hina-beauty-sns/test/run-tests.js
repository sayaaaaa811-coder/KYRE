/* eslint-disable */
// 使い方: node gas/hina-beauty-sns/test/run-tests.js
// Code.gs をモックの SpreadsheetApp 上で実際に実行し、投稿枠生成・重複防止・保持・採番などを検証する。
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createGas } = require('./mock-gas');

const CODE = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');

let failures = 0;
let passes = 0;
function ok(cond, label, extra) {
  if (cond) { passes++; console.log('  ✅ ' + label); }
  else { failures++; console.log('  ❌ ' + label + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function section(t) { console.log('\n■ ' + t); }

function load(options) {
  const gas = createGas(options);
  const ctx = vm.createContext(Object.assign({ console }, gas.globals));
  vm.runInContext(CODE, ctx, { filename: 'Code.gs' });
  const g = (expr) => vm.runInContext(expr, ctx);
  return { gas, ctx, g };
}

function rowsOf(sheet, POST, last) {
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, POST.count).getValues();
}

// テスト側で独立に期待件数を計算（Code.gs の関数を使わない）
const DAY = ['月', '火', '水', '木', '金', '土', '日'];
function expectedCount(rules, fromKey, toKey, startKey) {
  let n = 0;
  for (let t = Date.parse(fromKey + 'T00:00:00Z'); t <= Date.parse(toKey + 'T00:00:00Z'); t += 86400000) {
    const key = new Date(t).toISOString().slice(0, 10);
    if (startKey && key < startKey) continue;
    const dow = (new Date(t).getUTCDay() + 6) % 7;
    rules.forEach((r) => {
      const days = r.days === '毎日' ? [0, 1, 2, 3, 4, 5, 6] : DAY.map((d, i) => (r.days.includes(d) ? i : -1)).filter((i) => i >= 0);
      if (days.includes(dow)) n += r.times.split(',').length;
    });
  }
  return n;
}
const DEFAULT_RULES_FOR_TEST = [
  { days: '毎日', times: '19:00' }, { days: '毎日', times: '19:30' }, { days: '毎日', times: '18:00' },
  { days: '毎日', times: '12:00' }, { days: '毎日', times: '12:30' }, { days: '毎日', times: '12:15' },
  { days: '水,日', times: '20:00' }, { days: '毎日', times: '21:00' }, { days: '毎日', times: '21:30' },
];

function snapshotInputs(sheet, cols, last) {
  // 数式列以外の値をスナップショット（比較用）
  const vals = sheet.getRange(2, 1, last - 1, cols.count).getValues();
  return vals.map((row) => cols.defs.map((d, i) => (d.type === 'formula' ? null : row[i] instanceof Date ? row[i].toISOString() : row[i])));
}

// ------------------------------------------------------------
const { gas, g } = load({ promptAnswers: ['2027/01/13'] });
const ss = gas.ss.proxy;
const POST = g('POST');
const CONTENT = g('CONTENT');
const SHEET = g('SHEET');
const today = g('todayKey_()');

section('初期化（setupTemplate）');
g('setupTemplate()');
const names = ss.getSheets().map((s) => s.getName());
ok(JSON.stringify(names) === JSON.stringify(['ダッシュボード', '投稿カレンダー', '投稿管理', 'コンテンツ制作', '設定']), 'シートが5枚・正しい順番で作成され、空の「シート1」は削除', names);
ok(gas.ss.tz === 'Asia/Tokyo', 'タイムゾーンが Asia/Tokyo');
const posts = ss.getSheetByName(SHEET.POSTS);
const content = ss.getSheetByName(SHEET.CONTENT);
const settingsSheet = ss.getSheetByName(SHEET.SETTINGS);
ok(posts.getRange(1, 1, 1, POST.count).getValues()[0].every((v, i) => POST.defs[i].type === 'formula' ? true : v === POST.defs[i].h), '投稿管理の見出し');
ok(POST.defs.filter((d) => d.type === 'formula').every((d) => posts.getRange(1, POST.idx[d.key]).getFormula().startsWith('={"' + d.h + '";ARRAYFORMULA(')), '投稿管理の自動列は見出しセルの ARRAYFORMULA');
ok(CONTENT.defs.filter((d) => d.type === 'formula').every((d) => content.getRange(1, CONTENT.idx[d.key]).getFormula().startsWith('={"' + d.h + '";ARRAYFORMULA(')), 'コンテンツ制作の自動列は見出しセルの ARRAYFORMULA');

const settings0 = g(`readSettings_(SpreadsheetApp.getActiveSpreadsheet(), {})`);
ok(settings0.rules.length === 9 && settings0.rules.every((r) => r.enabled && r.valid), '初期ルール9件がすべて有効・正常', settings0.warnings);
ok(settings0.startKey === today, '開始日の初期値は今日（' + today + '）');
ok(settings0.rules.reduce((s, r) => s + r.days.length * r.times.length, 0) === 58, '設定の通常週合計＝58件');
ok(JSON.stringify(settings0.mediaFormats.YouTube) === JSON.stringify(['YouTube Shorts', 'YouTube長尺']), '媒体別フォーマット（YouTube）');
ok(settings0.peopleRange && settings0.genreRange && settings0.mediaRange, '担当者・企画ジャンル・媒体の選択肢範囲を検出');

let cLast = g(`lastDataRow_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.CONTENT), CONTENT)`);
const cRows = content.getRange(2, 1, cLast - 1, CONTENT.count).getValues();
ok(cRows.length === 6 && cRows.every((r) => r[CONTENT.idx.sample - 1] === true && /^【サンプル】/.test(r[CONTENT.idx.title - 1])), 'サンプル企画6件（明示・サンプルフラグ付き）');
const longRow = cRows.find((r) => r[CONTENT.idx.type - 1] === 'YouTube長尺');
const clips = cRows.filter((r) => r[CONTENT.idx.type - 1] === '長尺切り抜き');
ok(clips.length === 3 && clips.every((r) => r[CONTENT.idx.parentId - 1] === longRow[0]), '1本の長尺に3本の切り抜きが紐づく');
ok(cRows.map((r) => r[0]).join() === 'C-0001,C-0002,C-0003,C-0004,C-0005,C-0006', 'コンテンツIDの採番');
let pLast = g(`lastDataRow_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.POSTS), POST)`);
const samplePost = rowsOf(posts, POST, pLast);
ok(samplePost.length === 1 && samplePost[0][POST.idx.status - 1] === '投稿済み' && samplePost[0][POST.idx.content - 1] === 'C-0001' && samplePost[0][POST.idx.sample - 1] === true, 'サンプル：公開済み扱いの長尺（投稿済み・サンプル）');
ok(samplePost[0][POST.idx.date - 1] < g(`keyToSerial_(todayKey_())`), 'サンプル長尺の公開日は開始日より前');

section('初回4週間の生成');
g('menuGenerateFirstFourWeeks()');
pLast = g(`lastDataRow_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.POSTS), POST)`);
let rows = rowsOf(posts, POST, pLast).filter((r) => r[POST.idx.sample - 1] !== true);
const firstMonday = g(`mondayOf_(todayKey_())`);
const exp4 = expectedCount(DEFAULT_RULES_FOR_TEST, firstMonday, g(`addDaysKey_(mondayOf_(todayKey_()), 27)`), today);
ok(rows.length === exp4, `4週間で ${rows.length} 件（期待値 ${exp4} 件：開始日 ${today} より前は作らない）`);
const dateKeys = rows.map((r) => g(`serialToKey_(${r[POST.idx.date - 1]})`));
ok(dateKeys.every((k) => k >= today), '開始日より前の枠はない');
ok(rows.every((r) => r[POST.idx.content - 1] === '' && r[POST.idx.body - 1] === '' && r[POST.idx.status - 1] === '予定'), '企画・本文は空欄、投稿ステータスは「予定」');
const ids = rows.map((r) => r[POST.idx.id - 1]);
ok(new Set(ids).size === ids.length && ids.every((x) => /^P-\d{5}$/.test(x)), '投稿IDが一意（P-00001形式）');
const keys = rows.map((r) => r[POST.idx.key - 1]);
ok(new Set(keys).size === keys.length, '内部キーが一意');
ok(rows.every((r) => r[POST.idx.time - 1] > 0 && r[POST.idx.time - 1] < 1), '予定時刻は時刻値（シリアルの小数）');
const firstAlert = gas.alerts[gas.alerts.length - 1];
ok(/新しく作成：\d+件/.test(firstAlert.msg), '完了メッセージ', firstAlert.msg);

section('通常週＝58件（2027/01/13 を含む週を「指定した週」で生成）');
g('menuGenerateWeek()'); // prompt に 2027/01/13 を返す
pLast = g(`lastDataRow_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.POSTS), POST)`);
rows = rowsOf(posts, POST, pLast);
const weekRows = rows.filter((r) => { const k = g(`serialToKey_(${r[POST.idx.date - 1]})`); return k >= '2027-01-11' && k <= '2027-01-17'; });
ok(weekRows.length === 58, `通常週の投稿枠 ${weekRows.length} 件 = 58 件`);
const by = {};
weekRows.forEach((r) => { const k = r[POST.idx.media - 1] + '/' + r[POST.idx.format - 1] + '/' + r[POST.idx.slot - 1]; by[k] = (by[k] || 0) + 1; });
const perMedia = (m, f) => Object.keys(by).filter((k) => k.startsWith(m + '/' + f + '/')).reduce((s, k) => s + by[k], 0);
ok(perMedia('Instagram', 'リール') === 14 && perMedia('TikTok', 'TikTok動画') === 14 && perMedia('YouTube', 'YouTube Shorts') === 14, '縦動画3媒体×各14件（オリジナル7＋切り抜き7）', by);
ok(by['Instagram/リール/オリジナル縦動画'] === 7 && by['Instagram/リール/長尺切り抜き'] === 7, 'オリジナル縦動画と切り抜きは別枠', by);
ok(perMedia('YouTube', 'YouTube長尺') === 2, 'YouTube長尺 週2件');
const longDays = weekRows.filter((r) => r[POST.idx.format - 1] === 'YouTube長尺').map((r) => g(`weekdayIndex_(serialToKey_(${r[POST.idx.date - 1]}))`));
ok(JSON.stringify(longDays.sort()) === JSON.stringify([2, 6]), '長尺は水曜・日曜', longDays);
ok(perMedia('X', 'テキスト') === 7 && perMedia('Threads', 'テキスト') === 7, 'X・Threads 各7件');
ok(weekRows.filter((r) => r[POST.idx.media - 1] === 'X').every((r) => r[POST.idx.video - 1] === false), 'X の動画添付は初期値オフ（各行で変更可）');

section('同じ週を再生成しても重複しない');
const before = pLast;
const r2 = g(`generateForWeeks_(SpreadsheetApp.getActiveSpreadsheet(), ['2027-01-11'], {})`);
pLast = g(`lastDataRow_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.POSTS), POST)`);
ok(r2.created === 0 && r2.skippedExisting === 58 && pLast === before, `再生成：新規 ${r2.created} 件、スキップ ${r2.skippedExisting} 件、行数 ${pLast - 1}`);
const r4w = g(`generateForWeeks_(SpreadsheetApp.getActiveSpreadsheet(), [0,1,2,3].map(function(w){return addDaysKey_(mondayOf_(todayKey_()), w*7);}), {})`);
ok(r4w.created === 0, '初回4週間を再生成しても新規0件');

section('延期・時刻変更・手入力・予約済み・投稿済みの行を保持');
// 2027-01-13 の行を探して編集
const target = (() => {
  const all = rowsOf(posts, POST, pLast);
  for (let i = 0; i < all.length; i++) {
    if (all[i][POST.idx.key - 1] === '2027-01-13|R01|1') return i + 2;
  }
  return -1;
})();
ok(target > 0, '内部キー 2027-01-13|R01|1 の行がある');
posts.getRange(target, POST.idx.date).setValue(g(`keyToSerial_('2027-01-20')`));
posts.getRange(target, POST.idx.time).setValue(22 / 24);
posts.getRange(target, POST.idx.status).setValue('延期');
posts.getRange(target, POST.idx.body).setValue('手入力の本文');
posts.getRange(target, POST.idx.content).setValue('C-0005');
posts.getRange(target + 1, POST.idx.status).setValue('予約済み');
posts.getRange(target + 2, POST.idx.status).setValue('投稿済み');
posts.getRange(target + 2, POST.idx.url).setValue('https://example.com/p');
// 行を1つ削除したら再作成されること（＝削除ではなく「中止」を使う理由）も確認
const snap = snapshotInputs(posts, POST, pLast);
const r3 = g(`generateForWeeks_(SpreadsheetApp.getActiveSpreadsheet(), ['2027-01-11','2027-01-18'], {})`);
const pLast3 = g(`lastDataRow_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.POSTS), POST)`);
const snapAfter = snapshotInputs(posts, POST, pLast);
ok(JSON.stringify(snap) === JSON.stringify(snapAfter), '既存行（延期・予約済み・投稿済み・手入力）は1セルも変わらない');
ok(r3.created === 58 && r3.skippedExisting === 58, `延期済みの枠は作り直さず、未作成の翌週だけ作成（新規 ${r3.created} 件）`);
const keysAfter = rowsOf(posts, POST, pLast3).map((r) => r[POST.idx.key - 1]);
ok(keysAfter.filter((k) => k === '2027-01-13|R01|1').length === 1, '延期した枠のキーは1件だけ（重複なし）');

section('設定変更は未作成の枠だけに反映');
const rc = settings0.loc.rules.cols;
const r07row = settings0.rules.find((r) => r.id === 'R07').row;
const r01row = settings0.rules.find((r) => r.id === 'R01').row;
settingsSheet.getRange(r07row, rc.enabled).setValue(false); // 長尺を無効
settingsSheet.getRange(r01row, rc.times).setValue('07:30,19:00'); // IGオリジナルを1日2回
const s1 = g(`readSettings_(SpreadsheetApp.getActiveSpreadsheet(), {})`);
ok(s1.rules.reduce((s, r) => s + (r.enabled && r.valid ? r.days.length * r.times.length : 0), 0) === 58 - 2 + 7, '変更後の通常週＝63件');
const r5 = g(`generateForWeeks_(SpreadsheetApp.getActiveSpreadsheet(), ['2027-01-11','2027-01-25'], {})`);
ok(r5.created === 63 + 7, `既存週(01/11)には R01 の2枠目(7件)だけ追加、新しい週(01/25)は63件（計 ${r5.created} 件）`);
const pLast5 = g(`lastDataRow_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.POSTS), POST)`);
const all5 = rowsOf(posts, POST, pLast5);
const longIn0111 = all5.filter((r) => /^2027-01-1[1-7]\|R07\|/.test(r[POST.idx.key - 1]));
ok(longIn0111.length === 2, '無効化前に作った長尺枠は残る（履歴保持）');
ok(all5.filter((r) => /^2027-01-(2[5-9]|3[01])\|R07\|/.test(r[POST.idx.key - 1])).length === 0, '無効化後の新しい週には長尺枠を作らない');
const r01first = all5.find((r) => r[POST.idx.key - 1] === '2027-01-25|R01|1');
ok(r01first && Math.round(r01first[POST.idx.time - 1] * 1440) === 7 * 60 + 30, '新しい時刻（07:30）は新規枠に適用');
const r01old = all5.find((r) => r[POST.idx.key - 1] === '2027-01-14|R01|1');
ok(r01old && Math.round(r01old[POST.idx.time - 1] * 1440) === 19 * 60, '作成済みの枠の時刻（19:00）は変わらない');
// 元に戻す
settingsSheet.getRange(r07row, rc.enabled).setValue(true);
settingsSheet.getRange(r01row, rc.times).setValue('19:00');

section('初期化を再実行しても手入力データを消さない');
const postSnap = snapshotInputs(posts, POST, pLast5);
const cLastBefore = g(`lastDataRow_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.CONTENT), CONTENT)`);
content.getRange(cLastBefore + 1, CONTENT.idx.title).setValue('手入力の企画');
const contentSnap = snapshotInputs(content, CONTENT, cLastBefore + 1);
settingsSheet.getRange(settings0.loc.start.row, settings0.loc.start.col + 1).setValue(g(`keyToSerial_('2026-12-10')`));
const calSheet = ss.getSheetByName(SHEET.CAL);
calSheet.getRange('B2').setValue(g(`keyToSerial_('2027-01-13')`));
calSheet.getRange('D2').setValue('TikTok');
g('setupTemplate()');
ok(JSON.stringify(postSnap) === JSON.stringify(snapshotInputs(posts, POST, pLast5)), '投稿管理の入力値がすべて保持');
const contentAfter = snapshotInputs(content, CONTENT, cLastBefore + 1);
const dropId = (rows) => rows.map((r) => r.filter((_, i) => i !== CONTENT.idx.id - 1));
ok(JSON.stringify(dropId(contentSnap)) === JSON.stringify(dropId(contentAfter)) &&
  JSON.stringify(contentSnap.slice(0, -1)) === JSON.stringify(contentAfter.slice(0, -1)), 'コンテンツ制作の入力値がすべて保持（未採番だった行にIDが付く以外は不変）');
const s2 = g(`readSettings_(SpreadsheetApp.getActiveSpreadsheet(), {})`);
ok(s2.startKey === '2026-12-10', '設定の開始日（変更後の値）が保持');
ok(content.getRange(2, CONTENT.idx.id, cLastBefore, 1).getValues().map((r) => r[0]).join() === 'C-0001,C-0002,C-0003,C-0004,C-0005,C-0006,C-0007', '未採番の行に C-0007 が付く（既存IDは不変）');
ok(g(`lastDataRow_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.CONTENT), CONTENT)`) === cLastBefore + 1, 'サンプルは再作成されない');
ok(calSheet.getRange('B2').getValue() === g(`keyToSerial_('2027-01-13')`) && calSheet.getRange('D2').getValue() === 'TikTok', 'カレンダーの起点日・媒体の選択を引き継ぐ');

section('onEdit（シンプルトリガー）');
const newRow = pLast5 + 1;
posts.getRange(newRow, POST.idx.media).setValue('Instagram');
g(`onEdit({ range: SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.POSTS).getRange(${newRow}, POST.idx.media), source: SpreadsheetApp.getActiveSpreadsheet() })`);
const newId = posts.getRange(newRow, POST.idx.id).getValue();
ok(/^P-\d{5}$/.test(newId) && !ids.includes(newId), '手入力の投稿行に新しい投稿IDを採番', newId);
const dv = posts.getRange(newRow, POST.idx.format).getDataValidation();
ok(dv && JSON.stringify(dv.requireValueInList[0]) === JSON.stringify(['リール', 'フィード', 'ストーリーズ']), '媒体に応じてフォーマットの選択肢が切り替わる', dv);
posts.getRange(newRow, POST.idx.status).setValue('投稿済み');
g(`onEdit({ range: SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.POSTS).getRange(${newRow}, POST.idx.status), source: SpreadsheetApp.getActiveSpreadsheet() })`);
ok(Object.prototype.toString.call(posts.getRange(newRow, POST.idx.postedAt).getValue()) === '[object Date]', '「投稿済み」にすると実際の投稿日時が入る');
const cNew = cLastBefore + 2;
content.getRange(cNew, CONTENT.idx.title).setValue('新企画');
g(`onEdit({ range: SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.CONTENT).getRange(${cNew}, CONTENT.idx.title), source: SpreadsheetApp.getActiveSpreadsheet() })`);
ok(content.getRange(cNew, CONTENT.idx.id).getValue() === 'C-0008', 'コンテンツ行に C-0008 を採番');

section('並べ替え（入力列のみ）');
const beforeSort = rowsOf(posts, POST, newRow).map((r) => r[POST.idx.key - 1] + '#' + r[POST.idx.id - 1]).sort();
g(`sortPostsByDate_(SpreadsheetApp.getActiveSpreadsheet(), readSettings_(SpreadsheetApp.getActiveSpreadsheet(), {}))`);
const sorted = rowsOf(posts, POST, newRow);
const afterSort = sorted.map((r) => r[POST.idx.key - 1] + '#' + r[POST.idx.id - 1]).sort();
ok(JSON.stringify(beforeSort) === JSON.stringify(afterSort), '並べ替えで行が失われない（キーとIDの組が一致）');
const seq = sorted.map((r) => (r[POST.idx.date - 1] === '' ? 1e9 : Number(r[POST.idx.date - 1])) + Number(r[POST.idx.time - 1] || 0));
ok(seq.every((v, i) => i === 0 || seq[i - 1] <= v), '予定日・時刻の昇順');
ok(sorted.every((r) => POST.defs.every((d, i) => d.type !== 'formula' || r[i] === '')), '自動列（数式の展開先）には値を書かない');
const postponed = sorted.find((r) => r[POST.idx.key - 1] === '2027-01-13|R01|1');
ok(postponed && postponed[POST.idx.status - 1] === '延期' && postponed[POST.idx.body - 1] === '手入力の本文', '延期行の内容は並べ替え後も保持');
const fmtDvOk = sorted.every((r, i) => {
  const m = r[POST.idx.media - 1];
  const dvr = posts.getRange(i + 2, POST.idx.format).getDataValidation();
  if (!m || !r[POST.idx.format - 1]) return true;
  return dvr && dvr.requireValueInList[0].includes(r[POST.idx.format - 1]);
});
ok(fmtDvOk, '並べ替え後もフォーマットの選択肢が各行の媒体に一致');

section('行の自動追加（1000行を超える）');
const r6 = g(`generateForWeeks_(SpreadsheetApp.getActiveSpreadsheet(), [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15].map(function(w){return addDaysKey_('2027-03-01', w*7);}), {})`);
ok(r6.created === 58 * 16 && posts.getMaxRows() > 1000, `16週分（${r6.created}件）を生成し、シートの行が ${posts.getMaxRows()} 行に拡張`);

section('動作チェック（メニューの runSelfTest と同じ処理）');
const st = g(`runSelfTestCore_(SpreadsheetApp.getActiveSpreadsheet())`);
st.lines.forEach((l) => console.log('     ' + l));
ok(st.ok, '動作チェックがすべてOK');
ok(!ss.getSheets().some((s) => /^_動作チェック_/.test(s.getName())), '一時シートは削除済み');

section('サンプル削除');
const del = g(`deleteSamples_(SpreadsheetApp.getActiveSpreadsheet())`);
ok(del.posts === 1 && del.content === 6, `サンプル削除：投稿 ${del.posts} 行、コンテンツ ${del.content} 行`);
const cAfter = content.getRange(2, CONTENT.idx.title, 2, 1).getValues().map((r) => r[0]);
ok(cAfter.join() === '手入力の企画,新企画', 'サンプル以外のコンテンツは残る', cAfter);

section('数式の構文チェック（括弧・引用符・参照シート名）');
const sheetNames = new Set(ss.getSheets().map((s) => s.getName()));
let formulaCount = 0;
const bad = [];
for (const sh of ss.getSheets()) {
  const name = sh.getName();
  for (const [k, cell] of sh.cells) {
    if (!cell.f) continue;
    formulaCount++;
    const f = cell.f;
    let depthP = 0, depthB = 0, inStr = false;
    for (const ch of f) {
      if (ch === '"') inStr = !inStr;
      if (inStr) continue;
      if (ch === '(') depthP++;
      if (ch === ')') depthP--;
      if (ch === '{') depthB++;
      if (ch === '}') depthB--;
      if (depthP < 0 || depthB < 0) break;
    }
    const refs = [...f.matchAll(/'([^']+)'!/g)].map((m) => m[1]);
    const unknown = refs.filter((r) => !sheetNames.has(r));
    if (depthP !== 0 || depthB !== 0 || inStr || unknown.length || !f.startsWith('=')) bad.push({ sheet: name, cell: k, f: f.slice(0, 120), unknown });
  }
}
ok(formulaCount > 100 && bad.length === 0, `数式 ${formulaCount} 個の括弧・引用符・シート参照が正しい`, bad.slice(0, 3));

console.log(`\n結果: ${passes} 件成功 / ${failures} 件失敗`);
process.exit(failures ? 1 : 0);
