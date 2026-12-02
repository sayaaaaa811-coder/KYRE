/**
 * @OnlyCurrentDoc
 * ひなちゃん美容SNS 投稿・制作管理テンプレート（Google Apps Script）
 *
 * 使い方（詳細は README.md）
 *   1. 空の Google スプレッドシートを開く
 *   2. 拡張機能 → Apps Script を開き、このファイルの中身を Code.gs に貼り付けて保存
 *   3. 関数「setupTemplate」を選んで実行（初回のみ権限の承認が必要）
 *   4. スプレッドシートを再読み込みすると、上部に「SNS管理」メニューが出ます
 *
 * 方針
 *   - 投稿の正本は「投稿管理」シート。カレンダー・ダッシュボードはそこから数式で表示するだけ（二重入力なし）
 *   - 投稿枠は「日付｜ルールID｜枠番号」の内部キーで管理し、再生成しても重複しない
 *   - 初期化（setupTemplate）は何度実行しても、投稿管理・コンテンツ制作・設定の入力データを消さない
 *   - 外部SNSへの投稿・予約投稿は行わない
 */

// ============================================================
// 定数
// ============================================================

const APP_NAME = 'ひなちゃん美容SNS 投稿・制作管理';
const TEMPLATE_VERSION = '1.0.0';
const TZ = 'Asia/Tokyo';

const SHEET = {
  DASH: 'ダッシュボード',
  CAL: '投稿カレンダー',
  POSTS: '投稿管理',
  CONTENT: 'コンテンツ制作',
  SETTINGS: '設定',
};
const SHEET_ORDER = [SHEET.DASH, SHEET.CAL, SHEET.POSTS, SHEET.CONTENT, SHEET.SETTINGS];

const COLOR = {
  ink: '#2E2729', // チャコール（見出し）
  inkSoft: '#5A5053',
  pink: '#C8939C', // くすみピンク（アクセント）
  pinkDeep: '#A86F7A',
  pinkLight: '#F5E6E9',
  pinkPale: '#FBF4F5',
  autoHead: '#8A7377', // 自動計算列の見出し
  autoBg: '#F2EFEF', // 自動計算列の背景
  autoText: '#6E6466',
  line: '#E4D6D9',
  white: '#FFFFFF',
  orig: '#FBE3E8', // オリジナル縦動画
  clip: '#ECE6F5', // 長尺切り抜き
  long: '#F6EEDD', // YouTube長尺
  text: '#E6EEF3', // テキスト
  danger: '#F8D7D7',
  dangerText: '#A23B3B',
  warn: '#FCEBCB',
  warnText: '#8A5A00',
  ok: '#E3F1E6',
  okText: '#2F6B3A',
  info: '#E3ECF7',
  infoText: '#2F4F7A',
  muted: '#9A9093',
};

const FONT = 'Noto Sans JP';
const DATE_FMT = 'yyyy/mm/dd(ddd)';
const SHORT_DATE_FMT = 'm/d(ddd)';
const TIME_FMT = 'HH:mm';
const DATETIME_FMT = 'yyyy/mm/dd HH:mm';

const POST_STATUS = { PLANNED: '予定', BOOKED: '予約済み', POSTED: '投稿済み', POSTPONED: '延期', CANCELLED: '中止' };
const POST_STATUSES = ['予定', '予約済み', '投稿済み', '延期', '中止'];
const PROD_STATUSES = ['アイデア', '企画確定', '撮影待ち', '編集待ち', '確認待ち', '修正中', '完成'];
const SLOT_TYPES = ['オリジナル縦動画', 'YouTube長尺', '長尺切り抜き', 'テキスト'];
const SLOT_COLORS = { オリジナル縦動画: COLOR.orig, YouTube長尺: COLOR.long, 長尺切り抜き: COLOR.clip, テキスト: COLOR.text };
const DAY_CHARS = ['月', '火', '水', '木', '金', '土', '日']; // 0 = 月曜（週の始まり）

const MIN_DATA_ROWS = 1000; // 投稿管理・コンテンツ制作の初期行数
const ROW_GROWTH = 300; // 行が足りないときに追加する行数
const CAL_ROWS_PER_DAY = 16; // カレンダー1日あたりの最大表示件数
const DASH_TODAY_ROWS = 15;
const DASH_DEADLINE_ROWS = 15;
const DASH_NEXT7_ROWS = 80;
const PROTECT_DESC = 'SNS管理テンプレート（自動）';

const PROP = {
  POST_SEQ: 'POST_SEQ',
  CONTENT_SEQ: 'CONTENT_SEQ',
  SAMPLE_DONE: 'SAMPLE_CREATED_AT',
  VERSION: 'TEMPLATE_VERSION',
};

// 設定シートの見出し（スクリプトはこの文字列で表の位置を探すので、変更しないでください）
const SETTINGS_LABEL = { START: '開始日', SOON: '公開間近とみなす日数' };
const RULE_HEADERS = ['ルールID', '有効', 'ルール名', '媒体', 'フォーマット', '枠の種類', '曜日', '時刻', '動画添付', '週あたり件数', 'メモ'];
const RULE_KEYS = ['id', 'enabled', 'name', 'media', 'format', 'slot', 'days', 'times', 'video', 'weekly', 'memo'];
const RULE_CAPACITY = 30;
const MEDIA_HEADER = 'フォーマット候補（カンマ区切り）';
const PEOPLE_HEADER = '担当者';
const GENRE_HEADER = '企画ジャンル';
const LIST_CAPACITY = 30;

const DEFAULT_RULES = [
  // [ID, 有効, ルール名, 媒体, フォーマット, 枠の種類, 曜日, 時刻, 動画添付, メモ]
  ['R01', true, 'オリジナル縦動画｜Instagram', 'Instagram', 'リール', 'オリジナル縦動画', '毎日', '19:00', true, '縦動画は1本の素材を3媒体に展開'],
  ['R02', true, 'オリジナル縦動画｜TikTok', 'TikTok', 'TikTok動画', 'オリジナル縦動画', '毎日', '19:30', true, ''],
  ['R03', true, 'オリジナル縦動画｜Shorts', 'YouTube', 'YouTube Shorts', 'オリジナル縦動画', '毎日', '18:00', true, ''],
  ['R04', true, '長尺切り抜き｜Instagram', 'Instagram', 'リール', '長尺切り抜き', '毎日', '12:00', true, '切り抜きはオリジナル縦動画とは別枠'],
  ['R05', true, '長尺切り抜き｜TikTok', 'TikTok', 'TikTok動画', '長尺切り抜き', '毎日', '12:30', true, ''],
  ['R06', true, '長尺切り抜き｜Shorts', 'YouTube', 'YouTube Shorts', '長尺切り抜き', '毎日', '12:15', true, ''],
  ['R07', true, 'YouTube長尺', 'YouTube', 'YouTube長尺', 'YouTube長尺', '水,日', '20:00', true, '長尺公開曜日はこの行の「曜日」で変更'],
  ['R08', true, 'X｜動画連動テキスト', 'X', 'テキスト', 'テキスト', '毎日', '21:00', false, 'Threadsとテーマ（コンテンツID）を共有できます'],
  ['R09', true, 'Threads｜動画連動テキスト', 'Threads', 'テキスト', 'テキスト', '毎日', '21:30', false, 'Xとテーマ（コンテンツID）を共有できます'],
];

const DEFAULT_MEDIA_FORMATS = [
  ['Instagram', 'リール,フィード,ストーリーズ'],
  ['TikTok', 'TikTok動画,TikTokフォト'],
  ['YouTube', 'YouTube Shorts,YouTube長尺'],
  ['X', 'テキスト'],
  ['Threads', 'テキスト'],
];
const DEFAULT_PEOPLE = [
  ['さや', '企画・撮影・運用'],
  ['ひなちゃん', '出演・内容確認'],
];
const DEFAULT_GENRES = ['美容レビュー', 'ネイル', '夜のお出かけメイク', 'サロン開業までの記録'];

// ------------------------------------------------------------
// 列定義（type: input=手入力 / formula=見出しセルの数式で自動表示 / script=スクリプトが記入）
// 列の並び順はこの配列で決まり、数式の列記号も自動で計算されます
// ------------------------------------------------------------

const POST_COLS = [
  { key: 'date', h: '予定日', w: 118, fmt: DATE_FMT, valid: 'date' },
  { key: 'time', h: '予定時刻', w: 70, fmt: TIME_FMT, align: 'center', note: '例 19:00' },
  { key: 'media', h: '媒体', w: 92, valid: 'media' },
  { key: 'format', h: 'フォーマット', w: 122, valid: 'format', note: '媒体を選ぶと、その媒体のフォーマットだけ選べるようになります' },
  { key: 'slot', h: '枠の種類', w: 122, valid: 'slot', note: 'オリジナル縦動画 / 長尺切り抜き / YouTube長尺 / テキスト。同じ日の縦動画と切り抜きを区別します' },
  { key: 'title', h: 'タイトル', w: 260, type: 'formula', wrap: true, note: 'コンテンツIDから自動表示' },
  { key: 'status', h: '投稿ステータス', w: 104, valid: 'postStatus', align: 'center' },
  { key: 'prod', h: '制作ステータス', w: 100, type: 'formula', align: 'center', note: 'コンテンツIDから自動表示' },
  { key: 'content', h: 'コンテンツID', w: 96, valid: 'contentId', align: 'center', note: 'コンテンツ制作シートの素材IDを選択。同じ素材を複数媒体の行で選べます' },
  { key: 'check', h: '要確認', w: 150, type: 'formula', wrap: true, note: '素材未割当・制作未完・期限超過・URL未入力・長尺未公開・形式不一致などを自動表示' },
  { key: 'owner', h: '投稿担当', w: 88, valid: 'person' },
  { key: 'parent', h: '親の長尺', w: 104, type: 'formula', align: 'center', note: '切り抜きの場合、元の長尺が投稿済みかを表示（未公開 / 公開済み / 先行ティーザー）' },
  { key: 'teaser', h: '先行ティーザー', w: 76, checkbox: true, valid: 'checkbox', note: '長尺の公開前に出す切り抜きはチェック' },
  { key: 'body', h: '本文・キャプション', w: 280, wrap: true },
  { key: 'cta', h: 'CTA', w: 160, wrap: true },
  { key: 'link', h: 'リンク', w: 150 },
  { key: 'video', h: '動画添付', w: 68, checkbox: true, valid: 'checkbox' },
  { key: 'postedAt', h: '実際の投稿日時', w: 132, fmt: DATETIME_FMT, valid: 'date', note: '投稿ステータスを「投稿済み」にすると、空欄なら現在日時が入ります' },
  { key: 'url', h: '公開URL', w: 180 },
  { key: 'views', h: '再生数・表示回数', w: 92, fmt: '#,##0', valid: 'number', note: '取得できない値は空欄のままでOK' },
  { key: 'saves', h: '保存数', w: 70, fmt: '#,##0', valid: 'number' },
  { key: 'comments', h: 'コメント数', w: 74, fmt: '#,##0', valid: 'number' },
  { key: 'follows', h: 'フォロー増', w: 74, fmt: '#,##0' },
  { key: 'measuredAt', h: '計測日', w: 108, fmt: DATE_FMT, valid: 'date' },
  { key: 'memo', h: 'メモ', w: 200, wrap: true },
  { key: 'sample', h: 'サンプル', w: 66, checkbox: true, valid: 'checkbox', note: 'チェックした行はダッシュボードの集計から除外されます' },
  { key: 'id', h: '投稿ID', w: 82, type: 'script', align: 'center', note: '自動採番（例: P-00001）。変更しないでください' },
  { key: 'key', h: '内部キー', w: 180, type: 'script', note: '投稿枠の重複防止用（日付｜ルールID｜枠番号）。日付や時刻を変えても、この値は変えないでください' },
  { key: 'rule', h: '生成元ルール', w: 170, type: 'script' },
];

const CONTENT_COLS = [
  { key: 'id', h: 'コンテンツID', w: 88, type: 'script', align: 'center', note: '自動採番（例: C-0001）。タイトルか形式を入力すると付きます。変更しないでください' },
  { key: 'title', h: 'タイトル', w: 260, wrap: true },
  { key: 'type', h: '形式', w: 122, valid: 'contentType' },
  { key: 'prod', h: '制作ステータス', w: 104, valid: 'prodStatus', align: 'center' },
  { key: 'genre', h: '企画ジャンル', w: 150, valid: 'genre' },
  { key: 'nextDue', h: '次の締切', w: 108, type: 'formula', fmt: DATE_FMT, note: '確認待ち・修正中は確認締切、それ以外は編集締切（なければ確認締切）。完成なら空欄' },
  { key: 'check', h: '要確認', w: 150, type: 'formula', wrap: true },
  { key: 'shootDate', h: '撮影日', w: 108, fmt: DATE_FMT, valid: 'date' },
  { key: 'editDue', h: '編集締切', w: 108, fmt: DATE_FMT, valid: 'date' },
  { key: 'reviewDue', h: '確認締切', w: 108, fmt: DATE_FMT, valid: 'date' },
  { key: 'planner', h: '企画担当', w: 88, valid: 'person' },
  { key: 'performer', h: '出演者', w: 88, valid: 'person' },
  { key: 'editor', h: '編集担当', w: 88, valid: 'person' },
  { key: 'hook', h: '冒頭のフック', w: 220, wrap: true },
  { key: 'script', h: '構成・台本', w: 280, wrap: true },
  { key: 'cta', h: 'CTA', w: 180, wrap: true },
  { key: 'parentId', h: '元の長尺コンテンツID', w: 108, valid: 'contentId', align: 'center', note: '切り抜きの場合、元のYouTube長尺のコンテンツIDを選択。1本の長尺に複数の切り抜きを登録できます' },
  { key: 'parentTitle', h: '元の長尺タイトル', w: 200, type: 'formula', wrap: true },
  { key: 'clipStart', h: '切り抜き開始', w: 84, fmt: '@', align: 'center', note: '例 00:02:10' },
  { key: 'clipEnd', h: '切り抜き終了', w: 84, fmt: '@', align: 'center', note: '例 00:03:05' },
  { key: 'longStatus', h: '長尺の公開状況', w: 108, type: 'formula', align: 'center', note: '投稿管理で「投稿済み」の行があれば公開済み' },
  { key: 'clipCount', h: '切り抜き登録数', w: 82, type: 'formula', align: 'center' },
  { key: 'slotCount', h: '投稿枠数', w: 70, type: 'formula', align: 'center', note: 'この素材を使う投稿行の数（中止を除く）。3媒体に出せば3' },
  { key: 'postedCount', h: '投稿済み数', w: 74, type: 'formula', align: 'center' },
  { key: 'scriptUrl', h: '台本URL', w: 150 },
  { key: 'folderUrl', h: '素材フォルダURL', w: 150 },
  { key: 'finalUrl', h: '完成ファイルURL', w: 150 },
  { key: 'sample', h: 'サンプル', w: 66, checkbox: true, valid: 'checkbox', note: 'チェックした行はダッシュボードの集計から除外されます' },
  { key: 'memo', h: 'メモ', w: 220, wrap: true },
];

const POST = defineColumns_(POST_COLS);
const CONTENT = defineColumns_(CONTENT_COLS);

// 行が「使われている」と判定する列
const POST_PRESENCE_KEYS = ['date', 'media', 'content', 'id', 'key', 'body'];
const CONTENT_PRESENCE_KEYS = ['id', 'title', 'type'];

// ============================================================
// メニュー・トリガー
// ============================================================

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📅 SNS管理')
    .addItem('指定した週の投稿枠を生成', 'menuGenerateWeek')
    .addItem('初回4週間の投稿枠を生成', 'menuGenerateFirstFourWeeks')
    .addSeparator()
    .addItem('通常週の投稿枠数を確認（設定チェック）', 'menuPreviewWeeklyPlan')
    .addItem('投稿管理を日付・時刻順に並べ替え', 'menuSortPosts')
    .addItem('未採番の行にIDを付ける', 'menuAssignIds')
    .addItem('ダッシュボードとカレンダーを作り直す', 'menuRebuildViews')
    .addSeparator()
    .addItem('初期化・書式の再適用（入力データは消えません）', 'setupTemplate')
    .addItem('サンプルデータを削除', 'menuDeleteSamples')
    .addItem('動作チェック（一時シートで検証）', 'runSelfTest')
    .addToUi();
}

/**
 * 編集時の自動処理（シンプルトリガー）
 *  - コンテンツ制作：タイトル/形式が入った行にコンテンツIDを採番
 *  - 投稿管理：予定日/媒体などが入った行に投稿IDを採番、媒体に合わせてフォーマットの選択肢を切り替え、
 *              「投稿済み」にした行の実際の投稿日時が空なら現在日時を記入
 */
function onEdit(e) {
  if (!e || !e.range) return;
  try {
    const sh = e.range.getSheet();
    const name = sh.getName();
    if (name !== SHEET.POSTS && name !== SHEET.CONTENT) return;
    const r1 = Math.max(e.range.getRow(), 2);
    const r2 = e.range.getLastRow();
    if (r2 < r1) return;
    const c1 = e.range.getColumn();
    const c2 = e.range.getLastColumn();
    const touches = function (cols, key) {
      return cols.idx[key] >= c1 && cols.idx[key] <= c2;
    };
    if (name === SHEET.CONTENT) {
      if (['title', 'type', 'prod', 'genre'].some(function (k) { return touches(CONTENT, k); })) {
        assignIdsInRows_(sh, CONTENT, r1, r2);
      }
      return;
    }
    if (['date', 'media', 'format', 'slot', 'content', 'status'].some(function (k) { return touches(POST, k); })) {
      assignIdsInRows_(sh, POST, r1, r2);
    }
    if (touches(POST, 'media')) {
      const settings = readSettings_(e.source || SpreadsheetApp.getActiveSpreadsheet(), {});
      applyFormatValidationsByMedia_(sh, settings, r1, r2 - r1 + 1);
    }
    if (touches(POST, 'status')) fillPostedAt_(sh, r1, r2);
  } catch (err) {
    console.error('onEdit: ' + (err && err.stack ? err.stack : err));
  }
}

function menuGenerateWeek() {
  runMenu_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const ui = SpreadsheetApp.getUi();
    const baseKey = calendarBaseKey_(ss);
    const res = ui.prompt(
      '指定した週の投稿枠を生成',
      '生成したい週に含まれる日付を入力してください（例: 2026/12/14 または 12/14）。\n' +
        '空欄のままOKを押すと、投稿カレンダーの起点日（' + formatKey_(baseKey) + '）を含む週を生成します。\n\n' +
        '※ すでにある枠・手入力した内容・延期した枠は変更しません。',
      ui.ButtonSet.OK_CANCEL
    );
    if (res.getSelectedButton() !== ui.Button.OK) return;
    const text = String(res.getResponseText() || '').trim();
    const key = text ? toDateKey_(text) : baseKey;
    if (!key) throw new Error('日付を読み取れませんでした：「' + text + '」\n例: 2026/12/14');
    const monday = mondayOf_(key);
    const result = generateForWeeks_(ss, [monday], {});
    afterGenerate_(ss);
    notify_('投稿枠を生成しました', generateSummary_(result, formatKey_(monday) + ' 〜 ' + formatKey_(addDaysKey_(monday, 6))));
  });
}

function menuGenerateFirstFourWeeks() {
  runMenu_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const settings = readSettings_(ss, { assignIds: true });
    if (!settings.startKey) throw new Error('設定シートの「開始日」を入力してください。');
    const first = mondayOf_(settings.startKey);
    const mondays = [0, 1, 2, 3].map(function (w) { return addDaysKey_(first, w * 7); });
    const range = formatKey_(first) + ' 〜 ' + formatKey_(addDaysKey_(first, 27));
    const ok = confirm_(
      '初回4週間の投稿枠を生成',
      '開始日 ' + formatKey_(settings.startKey) + ' を含む週から4週間（' + range + '）の投稿枠を作ります。\n' +
        '開始日より前の枠は作りません。すでにある枠は作り直しません。\n\nよろしいですか？'
    );
    if (!ok) return;
    const result = generateForWeeks_(ss, mondays, { settings: settings });
    afterGenerate_(ss);
    notify_('初回4週間の投稿枠を生成しました', generateSummary_(result, range));
  });
}

function menuPreviewWeeklyPlan() {
  runMenu_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const settings = readSettings_(ss, { assignIds: true });
    const lines = [];
    let total = 0;
    settings.rules.forEach(function (r) {
      const n = r.enabled && r.valid ? r.days.length * r.times.length : 0;
      total += n;
      lines.push(
        (r.enabled ? (r.valid ? '✅ ' : '⚠️ ') : '⏸ ') + r.id + ' ' + r.name + '：' + n + '件/週' +
          (r.enabled ? '' : '（無効）') + (r.valid ? '' : '（' + r.errors.join('、') + '）')
      );
    });
    lines.unshift('通常週（月〜日がすべて開始日以降の週）の投稿枠：合計 ' + total + '件', '');
    if (settings.warnings.length) lines.push('', '注意：', settings.warnings.join('\n'));
    notify_('通常週の投稿枠数', lines.join('\n'));
  });
}

function menuSortPosts() {
  runMenu_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const n = sortPostsByDate_(ss, readSettings_(ss, {}));
    notify_('並べ替えました', n + '行を予定日・予定時刻順に並べ替えました。');
  });
}

function menuAssignIds() {
  runMenu_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const a = assignMissingIds_(ss.getSheetByName(SHEET.CONTENT), CONTENT);
    const b = assignMissingIds_(ss.getSheetByName(SHEET.POSTS), POST);
    notify_('IDを付けました', 'コンテンツID：' + a + '件\n投稿ID：' + b + '件');
  });
}

function menuRebuildViews() {
  runMenu_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const settings = readSettings_(ss, { assignIds: true });
    buildCalendar_(ss, settings);
    buildDashboard_(ss, settings);
    notify_('作り直しました', 'ダッシュボードと投稿カレンダーを作り直しました（投稿データはそのままです）。');
  });
}

function menuDeleteSamples() {
  runMenu_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!confirm_('サンプルデータを削除', '「サンプル」にチェックが入っている行を、投稿管理とコンテンツ制作から削除します。よろしいですか？')) return;
    const r = deleteSamples_(ss);
    notify_('サンプルを削除しました', '投稿管理：' + r.posts + '行\nコンテンツ制作：' + r.content + '行');
  });
}

// ============================================================
// 初期化
// ============================================================

/**
 * テンプレートを作成・更新します。何度実行しても入力データは消えません。
 * （ダッシュボードと投稿カレンダーは自動表示専用なので作り直します。カレンダーの起点日・媒体の選択は引き継ぎます）
 */
function setupTemplate() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  let sampleCreated = false;
  try {
    ss.setSpreadsheetTimeZone(TZ);
    try { ss.setSpreadsheetLocale('ja_JP'); } catch (e) { /* 権限やエディションにより不可の場合は無視 */ }
    try { ss.setRecalculationInterval(SpreadsheetApp.RecalculationInterval.HOUR); } catch (e) { /* 同上 */ }

    // 数式が相互参照するので、先に全シートを用意してから中身を作る
    SHEET_ORDER.forEach(function (name) { ensureSheet_(ss, name); });

    setupSettingsSheet_(ss);
    const settings = readSettings_(ss, { assignIds: true });
    setupContentSheet_(ss, settings);
    setupPostsSheet_(ss, settings);

    const props = PropertiesService.getDocumentProperties();
    if (!props.getProperty(PROP.SAMPLE_DONE)) {
      const content = ss.getSheetByName(SHEET.CONTENT);
      if (lastDataRow_(content, CONTENT) < 2) {
        createSamples_(ss, settings);
        sampleCreated = true;
      }
      props.setProperty(PROP.SAMPLE_DONE, new Date().toISOString());
    }
    assignMissingIds_(ss.getSheetByName(SHEET.CONTENT), CONTENT);
    assignMissingIds_(ss.getSheetByName(SHEET.POSTS), POST);

    buildCalendar_(ss, settings);
    buildDashboard_(ss, settings);
    arrangeSheets_(ss);
    removeBlankDefaultSheets_(ss);
    props.setProperty(PROP.VERSION, TEMPLATE_VERSION);
  } finally {
    lock.releaseLock();
  }
  try { onOpen(); } catch (e) { /* エディタから実行した場合など、メニューを作れない状況では無視 */ }
  ss.getSheetByName(SHEET.DASH).activate();
  notify_(
    '準備ができました',
    APP_NAME + '（v' + TEMPLATE_VERSION + '）を用意しました。\n\n' +
      (sampleCreated ? '・サンプル企画（公開済み扱いの長尺1本と切り抜き例など）を入れました。\n' : '') +
      '・次は「設定」シートで開始日・時刻・担当者を確認し、\n  メニュー「📅 SNS管理 → 初回4週間の投稿枠を生成」を実行してください。\n' +
      '・メニューが見えない場合は、スプレッドシートを再読み込みしてください。'
  );
}

function ensureSheet_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (sh) return { sheet: sh, created: false };
  sh = ss.insertSheet(name);
  return { sheet: sh, created: true };
}

function arrangeSheets_(ss) {
  SHEET_ORDER.forEach(function (name, i) {
    const sh = ss.getSheetByName(name);
    if (!sh) return;
    ss.setActiveSheet(sh);
    ss.moveActiveSheet(i + 1);
  });
  const tabColors = {};
  tabColors[SHEET.DASH] = COLOR.pinkDeep;
  tabColors[SHEET.CAL] = COLOR.pink;
  tabColors[SHEET.POSTS] = COLOR.ink;
  tabColors[SHEET.CONTENT] = COLOR.inkSoft;
  tabColors[SHEET.SETTINGS] = COLOR.muted;
  Object.keys(tabColors).forEach(function (name) {
    const sh = ss.getSheetByName(name);
    if (sh) sh.setTabColor(tabColors[name]);
  });
}

/** 新規スプレッドシートの空の「シート1」だけを削除（データがあれば残す） */
function removeBlankDefaultSheets_(ss) {
  ss.getSheets().forEach(function (sh) {
    const name = sh.getName();
    if (SHEET_ORDER.indexOf(name) >= 0) return;
    if (!/^(シート|Sheet)\d+$/.test(name)) return;
    if (sh.getLastRow() === 0 && sh.getLastColumn() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}

// ------------------------------------------------------------
// 設定シート
// ------------------------------------------------------------

function setupSettingsSheet_(ss) {
  const sh = ss.getSheetByName(SHEET.SETTINGS);
  const hasRules = findInSheet_(sh, RULE_HEADERS[0]) !== null;
  if (!hasRules) {
    if (sh.getLastRow() > 0) {
      throw new Error('「設定」シートに既存の内容がありますが、「ルールID」の表が見つかりません。シート名を変えるか中身を確認してから、もう一度実行してください。');
    }
    writeDefaultSettings_(sh);
  }
  styleSettings_(sh);
}

function writeDefaultSettings_(sh) {
  ensureColumns_(sh, 20);
  const today = todayKey_();

  sh.getRange('A1').setValue('設定').setFontSize(18).setFontWeight('bold').setFontColor(COLOR.ink);
  sh.getRange('A2').setValue('曜日・時刻・投稿ペースはここで変更します。変更後は「未作成の枠」にだけ反映され、作成済みの予定や投稿済みの履歴は変わりません。');

  // 基本設定
  sh.getRange('A4:C4').setValues([['項目', '値', '説明']]);
  sh.getRange('A5:C8').setValues([
    [SETTINGS_LABEL.START, keyToSerial_(today), '初回4週間はこの日を含む週から生成。開始日より前の枠は作りません'],
    ['タイムゾーン', TZ, '固定（スプレッドシートのタイムゾーンもAsia/Tokyoにします）'],
    ['週の始まり', '月曜日', '固定（カレンダー・週次集計は月曜〜日曜）'],
    [SETTINGS_LABEL.SOON, 3, '予定日までこの日数以内なのに制作が「完成」でない投稿を「制作未完」と表示'],
  ]);
  for (let r = 4; r <= 8; r++) sh.getRange(r, 3, 1, 9).merge();

  // 投稿ルール
  sh.getRange('A11').setValue('週次の投稿ルール（1行＝1つの投稿枠ルール）');
  sh.getRange(12, 1, 1, RULE_HEADERS.length).setValues([RULE_HEADERS]);
  const timeCol = RULE_KEYS.indexOf('times') + 1;
  sh.getRange(13, timeCol, RULE_CAPACITY, 1).setNumberFormat('@');
  const ruleRows = DEFAULT_RULES.map(function (r) {
    return [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], '', r[9]];
  });
  sh.getRange(13, 1, ruleRows.length, RULE_HEADERS.length).setValues(ruleRows);
  sh.getRange(13 + RULE_CAPACITY + 1, 1).setValue(
    '曜日：「毎日」または「月,水,金」のように指定。時刻：「19:00」、1日に複数回なら「12:00,18:00」。ルールIDは変更しないでください（重複防止キーに使います）。'
  );

  // 媒体とフォーマット
  sh.getRange('M11').setValue('媒体とフォーマット');
  sh.getRange('M12:N12').setValues([['媒体', MEDIA_HEADER]]);
  sh.getRange(13, 13, DEFAULT_MEDIA_FORMATS.length, 2).setValues(DEFAULT_MEDIA_FORMATS);

  // 担当者
  sh.getRange('P11').setValue('担当者リスト');
  sh.getRange('P12:Q12').setValues([[PEOPLE_HEADER, '役割・メモ']]);
  sh.getRange(13, 16, DEFAULT_PEOPLE.length, 2).setValues(DEFAULT_PEOPLE);

  // 企画ジャンル
  sh.getRange('S11').setValue('企画ジャンル一覧');
  sh.getRange('S12').setValue(GENRE_HEADER);
  sh.getRange(13, 19, DEFAULT_GENRES.length, 1).setValues(DEFAULT_GENRES.map(function (g) { return [g]; }));

  // 参考（固定の選択肢）
  const refRow = 13 + RULE_CAPACITY + 3;
  sh.getRange(refRow, 1).setValue('参考：固定の選択肢（スクリプトが判定に使うため変更不可）');
  sh.getRange(refRow + 1, 1, 3, 2).setValues([
    ['投稿ステータス', POST_STATUSES.join(' / ')],
    ['制作ステータス', PROD_STATUSES.join(' / ')],
    ['素材の形式', SLOT_TYPES.join(' / ')],
  ]);
  for (let r = refRow + 1; r <= refRow + 3; r++) sh.getRange(r, 2, 1, 10).merge();
}

function styleSettings_(sh) {
  const loc = locateSettings_(sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), Math.max(sh.getLastColumn(), 1)).getValues());
  ensureColumns_(sh, 20);
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setFontFamily(FONT).setVerticalAlignment('middle');
  sh.getRange('A1').setFontSize(18).setFontWeight('bold').setFontColor(COLOR.ink);
  sh.getRange('A2').setFontColor(COLOR.inkSoft);
  const widths = { 1: 92, 2: 118, 3: 190, 4: 96, 5: 120, 6: 122, 7: 86, 8: 110, 9: 70, 10: 86, 11: 220, 12: 24, 13: 96, 14: 250, 15: 24, 16: 110, 17: 150, 18: 24, 19: 190 };
  Object.keys(widths).forEach(function (c) { sh.setColumnWidth(Number(c), widths[c]); });

  // 基本設定
  if (loc.start) {
    const hr = loc.start.row - 1;
    headerStyle_(sh.getRange(hr, loc.start.col, 1, 3), false);
    sh.getRange(loc.start.row, loc.start.col + 1).setNumberFormat(DATE_FMT).setDataValidation(dateRule_());
    const startRow = loc.start.row;
    const lastBasic = loc.soon ? loc.soon.row : startRow;
    sh.getRange(startRow, loc.start.col, lastBasic - startRow + 1, 1).setFontWeight('bold').setFontColor(COLOR.ink);
    sh.getRange(startRow, loc.start.col + 1, lastBasic - startRow + 1, 1).setBackground(COLOR.pinkPale).setHorizontalAlignment('center');
    sh.getRange(startRow, loc.start.col + 2, lastBasic - startRow + 1, 1).setFontColor(COLOR.inkSoft).setWrap(true);
  }
  if (loc.soon) {
    sh.getRange(loc.soon.row, loc.soon.col + 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireNumberBetween(0, 60).setAllowInvalid(false).setHelpText('0〜60の日数').build()
    );
  }

  // 投稿ルール
  if (loc.rules) {
    const hr = loc.rules.headerRow;
    const rc = loc.rules.cols;
    sectionTitle_(sh.getRange(hr - 1, 1));
    const firstCol = Math.min.apply(null, Object.keys(rc).map(function (k) { return rc[k]; }));
    const lastCol = Math.max.apply(null, Object.keys(rc).map(function (k) { return rc[k]; }));
    headerStyle_(sh.getRange(hr, firstCol, 1, lastCol - firstCol + 1), false);
    if (rc.weekly) headerStyle_(sh.getRange(hr, rc.weekly), true);
    if (rc.id) headerStyle_(sh.getRange(hr, rc.id), true);
    const body = function (key) { return sh.getRange(hr + 1, rc[key], RULE_CAPACITY, 1); };
    sh.getRange(hr + 1, firstCol, RULE_CAPACITY, lastCol - firstCol + 1).setBorder(true, true, true, true, true, true, COLOR.line, SpreadsheetApp.BorderStyle.SOLID);
    if (rc.enabled) body('enabled').setDataValidation(checkboxRule_()).setHorizontalAlignment('center');
    if (rc.video) body('video').setDataValidation(checkboxRule_()).setHorizontalAlignment('center');
    if (rc.slot) body('slot').setDataValidation(listRule_(SLOT_TYPES, true));
    if (rc.times) body('times').setNumberFormat('@').setHorizontalAlignment('center');
    if (rc.days) body('days').setHorizontalAlignment('center').setDataValidation(
      SpreadsheetApp.newDataValidation().requireFormulaSatisfied(
        '=OR(' + colLetter_(rc.days) + (hr + 1) + '="",REGEXMATCH(' + colLetter_(rc.days) + (hr + 1) + '&"","^(毎日|[月火水木金土日、,・ ]+)$"))'
      ).setAllowInvalid(true).setHelpText('「毎日」または「月,水,金」のように入力').build()
    );
    if (rc.id) body('id').setBackground(COLOR.autoBg).setFontColor(COLOR.autoText).setHorizontalAlignment('center');
    if (rc.memo) body('memo').setWrap(true).setFontColor(COLOR.inkSoft);
    if (rc.weekly && rc.enabled && rc.media && rc.days && rc.times) {
      const formulas = [];
      for (let i = 0; i < RULE_CAPACITY; i++) {
        const r = hr + 1 + i;
        const B = '$' + colLetter_(rc.enabled) + r;
        const D = '$' + colLetter_(rc.media) + r;
        const G = '$' + colLetter_(rc.days) + r;
        const H = '$' + colLetter_(rc.times) + r;
        formulas.push([
          '=IF(OR(' + D + '="",' + B + '<>TRUE),0,IFERROR(IF(REGEXMATCH(' + G + '&"","毎日"),7,LEN(REGEXREPLACE(' + G +
            '&"","[^月火水木金土日]","")))*LEN(REGEXREPLACE(REGEXREPLACE(' + H + '&"","[0-9]{1,2}[:：][0-9]{2}","#"),"[^#]","")),0))',
        ]);
      }
      body('weekly').setFormulas(formulas).setBackground(COLOR.autoBg).setFontColor(COLOR.autoText).setHorizontalAlignment('center');
      // 合計
      const sumRow = hr + 1 + RULE_CAPACITY;
      sh.getRange(sumRow, rc.weekly - 1).setValue('合計/週').setFontWeight('bold').setHorizontalAlignment('right');
      sh.getRange(sumRow, rc.weekly)
        .setFormula('=SUM(' + colLetter_(rc.weekly) + (hr + 1) + ':' + colLetter_(rc.weekly) + (hr + RULE_CAPACITY) + ')')
        .setFontWeight('bold').setHorizontalAlignment('center').setBackground(COLOR.pinkLight);
    }
  }

  // 媒体・担当者・ジャンル
  [loc.media ? { r: loc.media.row, c: loc.media.col - 1, n: 2 } : null,
    loc.people ? { r: loc.people.row, c: loc.people.col, n: 2 } : null,
    loc.genre ? { r: loc.genre.row, c: loc.genre.col, n: 1 } : null].forEach(function (t) {
    if (!t) return;
    sectionTitle_(sh.getRange(t.r - 1, t.c));
    headerStyle_(sh.getRange(t.r, t.c, 1, t.n), false);
    sh.getRange(t.r + 1, t.c, LIST_CAPACITY, t.n).setBorder(true, true, true, true, true, true, COLOR.line, SpreadsheetApp.BorderStyle.SOLID);
  });

  // ルール表の媒体・フォーマットの選択肢（媒体表を読んでから設定）
  const settings = readSettings_(sh.getParent(), {});
  if (loc.rules) {
    const rc = loc.rules.cols;
    if (rc.media && settings.mediaRange) sh.getRange(loc.rules.headerRow + 1, rc.media, RULE_CAPACITY, 1).setDataValidation(rangeRule_(settings.mediaRange, false));
    if (rc.format) sh.getRange(loc.rules.headerRow + 1, rc.format, RULE_CAPACITY, 1).setDataValidation(listRule_(settings.allFormats, false));
  }
  sh.setFrozenRows(0);
  sh.setHiddenGridlines(true);
}

function sectionTitle_(range) {
  range.setFontSize(12).setFontWeight('bold').setFontColor(COLOR.pinkDeep);
}

// ------------------------------------------------------------
// コンテンツ制作・投稿管理シート
// ------------------------------------------------------------

function setupContentSheet_(ss, settings) {
  const sh = ss.getSheetByName(SHEET.CONTENT);
  setupTableSheet_(sh, CONTENT, contentFormulas_(), settings);
  applyValidations_(sh, CONTENT, settings, 2, sh.getMaxRows() - 1);
  setContentConditionalFormats_(sh);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(2);
}

function setupPostsSheet_(ss, settings) {
  const sh = ss.getSheetByName(SHEET.POSTS);
  setupTableSheet_(sh, POST, postFormulas_(settings), settings);
  applyValidations_(sh, POST, settings, 2, sh.getMaxRows() - 1);
  const last = lastDataRow_(sh, POST);
  if (last >= 2) applyFormatValidationsByMedia_(sh, settings, 2, last - 1);
  setPostConditionalFormats_(sh);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(1);
}

/** 見出し・書式・保護・フィルタ（データ行の値には触れない） */
function setupTableSheet_(sh, cols, formulas, settings) {
  ensureColumns_(sh, cols.count);
  if (sh.getMaxRows() < MIN_DATA_ROWS) sh.insertRowsAfter(sh.getMaxRows(), MIN_DATA_ROWS - sh.getMaxRows());
  // 自動列の下に値が残っていると数式が展開できないため、既存データ行は触らず見出しだけ書く
  const header = sh.getRange(1, 1, 1, cols.count);
  header.setValues([cols.defs.map(function (d) { return d.h; })]);
  cols.defs.forEach(function (d, i) {
    if (d.type === 'formula') sh.getRange(1, i + 1).setFormula('={"' + d.h + '";' + formulas[d.key] + '}');
  });
  header.setNotes([cols.defs.map(function (d) {
    const kind = d.type === 'formula' ? '【自動表示】入力しないでください。' : d.type === 'script' ? '【自動記入】スクリプトが記入します。' : '【入力欄】';
    return kind + (d.note ? '\n' + d.note : '');
  })]);
  header
    .setFontFamily(FONT).setFontWeight('bold').setFontColor(COLOR.white).setBackground(COLOR.ink)
    .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
  cols.defs.forEach(function (d, i) {
    if (d.type) sh.getRange(1, i + 1).setBackground(COLOR.autoHead);
    sh.setColumnWidth(i + 1, d.w);
  });
  sh.setRowHeight(1, 40);
  styleDataRows_(sh, cols, 2, sh.getMaxRows() - 1);
  ensureFilter_(sh, cols.count);
  protectAutoColumns_(sh, cols);
}

function styleDataRows_(sh, cols, startRow, numRows) {
  if (numRows <= 0) return;
  sh.getRange(startRow, 1, numRows, cols.count).setFontFamily(FONT).setFontSize(10).setVerticalAlignment('middle');
  cols.defs.forEach(function (d, i) {
    const r = sh.getRange(startRow, i + 1, numRows, 1);
    r.setBackground(d.type ? COLOR.autoBg : COLOR.white).setFontColor(d.type ? COLOR.autoText : COLOR.ink);
    r.setWrapStrategy(d.wrap ? SpreadsheetApp.WrapStrategy.WRAP : SpreadsheetApp.WrapStrategy.CLIP);
    if (d.fmt) r.setNumberFormat(d.fmt);
    if (d.align) r.setHorizontalAlignment(d.align);
    if (d.checkbox) r.setHorizontalAlignment('center');
  });
}

function ensureColumns_(sh, n) {
  const max = sh.getMaxColumns();
  if (max < n) sh.insertColumnsAfter(max, n - max);
}

function ensureFilter_(sh, ncol) {
  if (sh.getFilter()) return;
  sh.getRange(1, 1, sh.getMaxRows(), ncol).createFilter();
}

function protectAutoColumns_(sh, cols) {
  removeOwnProtections_(sh);
  cols.defs.forEach(function (d, i) {
    if (!d.type) return;
    sh.getRange(1, i + 1, sh.getMaxRows(), 1).protect().setDescription(PROTECT_DESC + '：' + d.h).setWarningOnly(true);
  });
  sh.getRange(1, 1, 1, cols.count).protect().setDescription(PROTECT_DESC + '：見出し').setWarningOnly(true);
}

function removeOwnProtections_(sh) {
  [SpreadsheetApp.ProtectionType.RANGE, SpreadsheetApp.ProtectionType.SHEET].forEach(function (type) {
    sh.getProtections(type).forEach(function (p) {
      if (String(p.getDescription() || '').indexOf(PROTECT_DESC) === 0) p.remove();
    });
  });
}

/** 行が足りなければ、最終行の手前に行を足す（フィルタ・書式・保護の範囲が自動で広がるように） */
function ensureCapacity_(sh, cols, settings, neededLastRow) {
  const max = sh.getMaxRows();
  if (neededLastRow <= max - 1) return;
  const add = neededLastRow - (max - 1) + ROW_GROWTH;
  const lastUsed = lastDataRow_(sh, cols);
  const after = lastUsed >= max ? max : max - 1;
  sh.insertRowsAfter(after, add);
  styleDataRows_(sh, cols, after + 1, add);
  applyValidations_(sh, cols, settings, after + 1, add);
}

// ------------------------------------------------------------
// 数式（見出しセルに置く ARRAYFORMULA。行を追加・並べ替えても壊れない）
// ------------------------------------------------------------

function localCol_(cols, key) {
  const L = cols.letter[key];
  return L + '2:' + L;
}
function sheetCol_(sheetName, cols, key) {
  const L = cols.letter[key];
  return "'" + sheetName + "'!$" + L + '$2:$' + L;
}
/** コンテンツIDから key 列を引く VLOOKUP の表範囲と列番号 */
function contentLookup_(key) {
  return {
    table: "'" + SHEET.CONTENT + "'!$A$2:$" + CONTENT.letter[key],
    index: CONTENT.idx[key] - CONTENT.idx.id + 1,
  };
}

function postFormulas_(settings) {
  const L = function (k) { return localCol_(POST, k); };
  const t = contentLookup_('title');
  const p = contentLookup_('prod');
  const ty = contentLookup_('type');
  const pa = contentLookup_('parentId');
  const soon = settings.soonRef || '3';
  const f = {};
  f.title =
    'ARRAYFORMULA(IF(' + L('content') + '="","",IFERROR(VLOOKUP(' + L('content') + ',' + t.table + ',' + t.index + ',FALSE),"（ID不明）")))';
  f.prod =
    'ARRAYFORMULA(IF(' + L('content') + '="","",IFERROR(VLOOKUP(' + L('content') + ',' + p.table + ',' + p.index + ',FALSE)&"","")))';
  f.parent =
    'ARRAYFORMULA(LET(contentId,' + L('content') +
    ',contentType,IFERROR(VLOOKUP(contentId,' + ty.table + ',' + ty.index + ',FALSE)&"","")' +
    ',parentId,IFERROR(VLOOKUP(contentId,' + pa.table + ',' + pa.index + ',FALSE)&"","")' +
    ',IF(contentId="","",IF(contentType<>"長尺切り抜き","",IF(parentId="","親ID未設定",' +
    'IF(COUNTIFS(' + L('content') + ',parentId,' + L('status') + ',"投稿済み")>0,"公開済み",' +
    'IF(' + L('teaser') + '=TRUE,"先行ティーザー","未公開")))))))';
  f.check =
    'ARRAYFORMULA(LET(postDate,' + L('date') + ',postTime,' + L('time') + ',postStatus,' + L('status') +
    ',contentId,' + L('content') + ',titleText,' + L('title') + ',prodStatus,' + L('prod') +
    ',parentState,' + L('parent') + ',slotType,' + L('slot') +
    ',contentType,IFERROR(VLOOKUP(contentId,' + ty.table + ',' + ty.index + ',FALSE)&"","")' +
    ',soonDays,IF(' + soon + '="",3,' + soon + ')' +
    ',isActive,(postStatus="予定")+(postStatus="予約済み")' +
    ',dueAt,IF(postTime="",postDate+1,postDate+postTime)' +
    ',IF((postDate="")*(' + L('media') + '="")*(contentId="")*(' + L('id') + '=""),"",TRIM(' +
    'IF(isActive*(contentId=""),"素材未割当 ","")&' +
    'IF((contentId<>"")*(titleText="（ID不明）"),"ID不明 ","")&' +
    'IF(isActive*(prodStatus<>"")*(prodStatus<>"完成")*(postDate<>"")*(postDate-TODAY()<=soonDays),"制作未完 ","")&' +
    'IF(isActive*(postDate<>"")*(dueAt<NOW()),"期限超過 ","")&' +
    'IF((postStatus="投稿済み")*(' + L('url') + '=""),"URL未入力 ","")&' +
    'IF(isActive*(parentState="未公開"),"長尺未公開 ","")&' +
    'IF((contentType<>"")*(slotType<>"")*(slotType<>"テキスト")*(contentType<>slotType),"形式不一致 ","")&' +
    'IF(postStatus="","ステータス未入力 ","")))))';
  return f;
}

function contentFormulas_() {
  const L = function (k) { return localCol_(CONTENT, k); };
  const P = function (k) { return sheetCol_(SHEET.POSTS, POST, k); };
  const idTitle = 'A2:' + CONTENT.letter.title;
  const idType = 'A2:' + CONTENT.letter.type;
  const f = {};
  f.nextDue =
    'ARRAYFORMULA(IF((' + L('id') + '="")+(' + L('prod') + '="完成"),"",IF((' + L('prod') + '="確認待ち")+(' + L('prod') + '="修正中"),' +
    'IF(' + L('reviewDue') + '<>"",' + L('reviewDue') + ',""),IF(' + L('editDue') + '<>"",' + L('editDue') + ',IF(' + L('reviewDue') + '<>"",' + L('reviewDue') + ',"")))))';
  f.check =
    'ARRAYFORMULA(IF(' + L('id') + '="","",TRIM(' +
    'IF((' + L('nextDue') + '<>"")*(' + L('nextDue') + '<TODAY()),"締切超過 ","")&' +
    'IF(' + L('title') + '="","タイトル未入力 ","")&' +
    'IF((' + L('type') + '="長尺切り抜き")*(' + L('parentId') + '=""),"親ID未入力 ","")&' +
    'IF((' + L('parentId') + '<>"")*(COUNTIF(' + L('id') + ',' + L('parentId') + ')=0),"親ID不明 ","")&' +
    'IF((' + L('parentId') + '<>"")*(COUNTIF(' + L('id') + ',' + L('parentId') + ')>0)*(IFERROR(VLOOKUP(' + L('parentId') + ',' + idType + ',' + CONTENT.idx.type + ',FALSE)&"","")<>"YouTube長尺"),"親が長尺ではない ","")&' +
    'IF((' + L('type') + '="長尺切り抜き")*(' + L('clipStart') + '=""),"開始TC未入力 ","")' +
    ')))';
  f.parentTitle =
    'ARRAYFORMULA(IF(' + L('parentId') + '="","",IFERROR(VLOOKUP(' + L('parentId') + ',' + idTitle + ',' + CONTENT.idx.title + ',FALSE),"（ID不明）")))';
  f.longStatus =
    'ARRAYFORMULA(IF(' + L('id') + '="","",IF(' + L('type') + '="YouTube長尺",' +
    'IF(COUNTIFS(' + P('content') + ',' + L('id') + ',' + P('status') + ',"投稿済み")>0,"公開済み","未公開"),' +
    'IF((' + L('type') + '="長尺切り抜き")*(' + L('parentId') + '<>""),' +
    'IF(COUNTIFS(' + P('content') + ',' + L('parentId') + ',' + P('status') + ',"投稿済み")>0,"親が公開済み","親が未公開"),""))))';
  f.clipCount =
    'ARRAYFORMULA(IF(' + L('id') + '="","",IF(' + L('type') + '="YouTube長尺",COUNTIFS(' + L('parentId') + ',' + L('id') + ',' + L('type') + ',"長尺切り抜き"),"")))';
  f.slotCount =
    'ARRAYFORMULA(IF(' + L('id') + '="","",COUNTIFS(' + P('content') + ',' + L('id') + ',' + P('status') + ',"<>中止")))';
  f.postedCount =
    'ARRAYFORMULA(IF(' + L('id') + '="","",COUNTIFS(' + P('content') + ',' + L('id') + ',' + P('status') + ',"投稿済み")))';
  return f;
}

// ------------------------------------------------------------
// 入力規則（ドロップダウンなど）
// ------------------------------------------------------------

function listRule_(list, strict) {
  return SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(!strict).build();
}
function rangeRule_(range, strict) {
  return SpreadsheetApp.newDataValidation().requireValueInRange(range, true).setAllowInvalid(!strict).build();
}
function checkboxRule_() {
  return SpreadsheetApp.newDataValidation().requireCheckbox().build();
}
function dateRule_() {
  return SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).setHelpText('日付を入力してください（セルをダブルクリックするとカレンダーが出ます）').build();
}
function numberRule_() {
  return SpreadsheetApp.newDataValidation().requireNumberGreaterThanOrEqualTo(0).setAllowInvalid(false).setHelpText('0以上の数値。取得できない場合は空欄のままにしてください').build();
}

function validationFor_(kind, sh, settings) {
  switch (kind) {
    case 'date': return dateRule_();
    case 'checkbox': return checkboxRule_();
    case 'number': return numberRule_();
    case 'postStatus': return listRule_(POST_STATUSES, true);
    case 'prodStatus': return listRule_(PROD_STATUSES, true);
    case 'slot': return listRule_(SLOT_TYPES, true);
    case 'contentType': return listRule_(SLOT_TYPES, true);
    case 'format': return listRule_(settings.allFormats, false);
    case 'media': return settings.mediaRange ? rangeRule_(settings.mediaRange, false) : listRule_(settings.mediaList, false);
    case 'person': return settings.peopleRange ? rangeRule_(settings.peopleRange, false) : null;
    case 'genre': return settings.genreRange ? rangeRule_(settings.genreRange, false) : null;
    case 'contentId': {
      const content = sh.getParent().getSheetByName(SHEET.CONTENT);
      return rangeRule_(content.getRange(2, CONTENT.idx.id, content.getMaxRows() - 1, 1), true);
    }
    default: return null;
  }
}

function applyValidations_(sh, cols, settings, startRow, numRows) {
  if (numRows <= 0) return;
  cols.defs.forEach(function (d, i) {
    if (!d.valid) return;
    const rule = validationFor_(d.valid, sh, settings);
    const range = sh.getRange(startRow, i + 1, numRows, 1);
    if (rule) range.setDataValidation(rule);
  });
}

/** 投稿管理：媒体に応じてフォーマットの選択肢を行ごとに切り替える */
function applyFormatValidationsByMedia_(sh, settings, startRow, numRows) {
  if (numRows <= 0) return;
  const media = sh.getRange(startRow, POST.idx.media, numRows, 1).getValues();
  const cache = {};
  const any = listRule_(settings.allFormats, false);
  const rules = media.map(function (r) {
    const m = String(r[0] || '').trim();
    const list = settings.mediaFormats[m];
    if (!m || !list || !list.length) return [any];
    if (!cache[m]) cache[m] = listRule_(list, false);
    return [cache[m]];
  });
  sh.getRange(startRow, POST.idx.format, numRows, 1).setDataValidations(rules);
}

// ------------------------------------------------------------
// 条件付き書式
// ------------------------------------------------------------

function cfRule_(ranges, formula, style) {
  let b = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula).setRanges(ranges);
  if (style.bg) b = b.setBackground(style.bg);
  if (style.color) b = b.setFontColor(style.color);
  if (style.bold) b = b.setBold(true);
  if (style.italic) b = b.setItalic(true);
  if (style.strike) b = b.setStrikethrough(true);
  return b.build();
}

function setPostConditionalFormats_(sh) {
  const n = sh.getMaxRows() - 1;
  const col = function (k) { return sh.getRange(2, POST.idx[k], n, 1); };
  const all = sh.getRange(2, 1, n, POST.count);
  const $ = function (k) { return '$' + POST.letter[k] + '2'; };
  const has = function (word) { return '=ISNUMBER(SEARCH("' + word + '",' + $('check') + '))'; };
  const rules = [
    // セル単位の注意（先に書いたルールが優先）
    cfRule_([col('content'), col('title')], has('素材未割当'), { bg: COLOR.warn, color: COLOR.warnText, bold: true }),
    cfRule_([col('prod')], has('制作未完'), { bg: COLOR.danger, color: COLOR.dangerText, bold: true }),
    cfRule_([col('url')], has('URL未入力'), { bg: COLOR.warn, color: COLOR.warnText }),
    cfRule_([col('parent')], '=' + $('parent') + '="未公開"', { bg: COLOR.warn, color: COLOR.warnText, bold: true }),
    cfRule_([col('parent')], '=' + $('parent') + '="先行ティーザー"', { bg: COLOR.info, color: COLOR.infoText, bold: true }),
    cfRule_([col('parent')], '=' + $('parent') + '="公開済み"', { color: COLOR.okText }),
    cfRule_([col('check')], '=' + $('check') + '<>""', { color: COLOR.dangerText, bold: true }),
    cfRule_([col('status')], '=' + $('status') + '="投稿済み"', { bg: COLOR.ok, color: COLOR.okText, bold: true }),
    cfRule_([col('status')], '=' + $('status') + '="予約済み"', { bg: COLOR.info, color: COLOR.infoText, bold: true }),
    cfRule_([col('status')], '=' + $('status') + '="延期"', { bg: COLOR.warn, color: COLOR.warnText, bold: true }),
  ];
  SLOT_TYPES.forEach(function (s) {
    rules.push(cfRule_([col('slot')], '=' + $('slot') + '="' + s + '"', { bg: SLOT_COLORS[s], bold: true }));
  });
  // 行単位
  rules.push(cfRule_([all], '=' + $('status') + '="中止"', { color: COLOR.muted, strike: true }));
  rules.push(cfRule_([all], has('期限超過'), { bg: COLOR.danger }));
  rules.push(cfRule_([all], '=' + $('sample') + '=TRUE', { bg: COLOR.pinkPale, color: COLOR.muted, italic: true }));
  sh.setConditionalFormatRules(rules);
}

function setContentConditionalFormats_(sh) {
  const n = sh.getMaxRows() - 1;
  const col = function (k) { return sh.getRange(2, CONTENT.idx[k], n, 1); };
  const all = sh.getRange(2, 1, n, CONTENT.count);
  const $ = function (k) { return '$' + CONTENT.letter[k] + '2'; };
  const rules = [
    cfRule_([col('nextDue')], '=AND(' + $('nextDue') + '<>"",' + $('nextDue') + '<TODAY())', { bg: COLOR.danger, color: COLOR.dangerText, bold: true }),
    cfRule_([col('nextDue')], '=AND(' + $('nextDue') + '<>"",' + $('nextDue') + '<=TODAY()+2)', { bg: COLOR.warn, color: COLOR.warnText, bold: true }),
    cfRule_([col('check')], '=' + $('check') + '<>""', { color: COLOR.dangerText, bold: true }),
    cfRule_([col('prod')], '=' + $('prod') + '="完成"', { bg: COLOR.ok, color: COLOR.okText, bold: true }),
    cfRule_([col('prod')], '=OR(' + $('prod') + '="確認待ち",' + $('prod') + '="修正中")', { bg: COLOR.info, color: COLOR.infoText, bold: true }),
    cfRule_([col('longStatus')], '=OR(' + $('longStatus') + '="公開済み",' + $('longStatus') + '="親が公開済み")', { color: COLOR.okText, bold: true }),
    cfRule_([col('longStatus')], '=OR(' + $('longStatus') + '="未公開",' + $('longStatus') + '="親が未公開")', { color: COLOR.warnText, bold: true }),
  ];
  SLOT_TYPES.forEach(function (s) {
    rules.push(cfRule_([col('type')], '=' + $('type') + '="' + s + '"', { bg: SLOT_COLORS[s], bold: true }));
  });
  rules.push(cfRule_([all], '=' + $('sample') + '=TRUE', { bg: COLOR.pinkPale, color: COLOR.muted, italic: true }));
  sh.setConditionalFormatRules(rules);
}

// ============================================================
// 設定の読み込み
// ============================================================

function findInSheet_(sh, text) {
  const lr = sh.getLastRow();
  const lc = sh.getLastColumn();
  if (lr === 0 || lc === 0) return null;
  return findInValues_(sh.getRange(1, 1, lr, lc).getValues(), text);
}

function findInValues_(values, text) {
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < values[r].length; c++) {
      if (String(values[r][c]).trim() === text) return { row: r + 1, col: c + 1 };
    }
  }
  return null;
}

function locateSettings_(values) {
  const loc = {
    start: findInValues_(values, SETTINGS_LABEL.START),
    soon: findInValues_(values, SETTINGS_LABEL.SOON),
    media: findInValues_(values, MEDIA_HEADER),
    people: findInValues_(values, PEOPLE_HEADER),
    genre: findInValues_(values, GENRE_HEADER),
    rules: null,
  };
  const rh = findInValues_(values, RULE_HEADERS[0]);
  if (rh) {
    const cols = {};
    const row = values[rh.row - 1];
    for (let c = rh.col - 1; c < row.length; c++) {
      const i = RULE_HEADERS.indexOf(String(row[c]).trim());
      if (i >= 0 && !cols[RULE_KEYS[i]]) cols[RULE_KEYS[i]] = c + 1;
    }
    loc.rules = { headerRow: rh.row, cols: cols };
  }
  return loc;
}

/**
 * 設定シートを読み込む
 * @param {boolean} opts.assignIds ルールIDが空の行に R10 などを採番して書き戻す
 */
function readSettings_(ss, opts) {
  opts = opts || {};
  const sh = ss.getSheetByName(SHEET.SETTINGS);
  if (!sh) throw new Error('「設定」シートが見つかりません。メニュー「初期化・書式の再適用」を実行してください。');
  const nr = Math.max(sh.getLastRow(), 1);
  const nc = Math.max(sh.getLastColumn(), 1);
  const rng = sh.getRange(1, 1, nr, nc);
  const values = rng.getValues();
  const disp = rng.getDisplayValues();
  const loc = locateSettings_(values);
  const at = function (grid, row, col) {
    return row >= 1 && row <= grid.length && col >= 1 && col <= grid[0].length ? grid[row - 1][col - 1] : '';
  };
  const warnings = [];
  const S = SHEET.SETTINGS;

  const startKey = loc.start ? toDateKey_(at(values, loc.start.row, loc.start.col + 1)) : '';
  if (!loc.start) warnings.push('設定シートに「開始日」が見つかりません');
  let soonDays = loc.soon ? Number(at(values, loc.soon.row, loc.soon.col + 1)) : 3;
  if (!isFinite(soonDays) || at(values, loc.soon ? loc.soon.row : 0, loc.soon ? loc.soon.col + 1 : 0) === '') soonDays = 3;

  // 媒体とフォーマット
  const mediaFormats = {};
  const mediaList = [];
  let mediaRange = null;
  if (loc.media) {
    const mc = loc.media.col - 1;
    for (let r = loc.media.row + 1; r <= loc.media.row + LIST_CAPACITY; r++) {
      const m = String(at(values, r, mc)).trim();
      if (!m) continue;
      mediaList.push(m);
      mediaFormats[m] = splitList_(at(values, r, mc + 1));
    }
    mediaRange = sh.getRange(loc.media.row + 1, mc, LIST_CAPACITY, 1);
  } else {
    warnings.push('設定シートに「媒体とフォーマット」の表が見つからないため、初期値を使います');
    DEFAULT_MEDIA_FORMATS.forEach(function (m) { mediaList.push(m[0]); mediaFormats[m[0]] = splitList_(m[1]); });
  }
  const allFormats = [];
  mediaList.forEach(function (m) {
    mediaFormats[m].forEach(function (f) { if (allFormats.indexOf(f) < 0) allFormats.push(f); });
  });
  if (!allFormats.length) allFormats.push('テキスト');

  // 投稿ルール
  const rules = [];
  const ruleRefs = {};
  if (!loc.rules) throw new Error('設定シートに「ルールID」の表が見つかりません。');
  const rc = loc.rules.cols;
  ['id', 'enabled', 'media', 'format', 'slot', 'days', 'times'].forEach(function (k) {
    if (!rc[k]) throw new Error('設定シートの投稿ルール表に「' + RULE_HEADERS[RULE_KEYS.indexOf(k)] + '」列が見つかりません。');
  });
  const firstRuleRow = loc.rules.headerRow + 1;
  const lastRuleRow = loc.rules.headerRow + RULE_CAPACITY;
  Object.keys(rc).forEach(function (k) {
    ruleRefs[k] = "'" + S + "'!$" + colLetter_(rc[k]) + '$' + firstRuleRow + ':$' + colLetter_(rc[k]) + '$' + lastRuleRow;
  });
  const usedIds = {};
  for (let r = firstRuleRow; r <= lastRuleRow; r++) {
    const id = String(at(values, r, rc.id)).trim();
    if (id) usedIds[id] = (usedIds[id] || 0) + 1;
  }
  let maxRuleNo = 0;
  Object.keys(usedIds).forEach(function (id) {
    const m = /^R(\d+)$/.exec(id);
    if (m) maxRuleNo = Math.max(maxRuleNo, Number(m[1]));
  });
  const seen = {};
  for (let r = firstRuleRow; r <= lastRuleRow; r++) {
    const media = String(at(values, r, rc.media)).trim();
    const name = rc.name ? String(at(values, r, rc.name)).trim() : '';
    let id = String(at(values, r, rc.id)).trim();
    if (!media && !name && !id) continue;
    if (!id && media && opts.assignIds) {
      maxRuleNo++;
      id = 'R' + String(maxRuleNo).padStart(2, '0');
      sh.getRange(r, rc.id).setValue(id);
    }
    const rule = {
      row: r,
      id: id,
      enabled: isTruthy_(at(values, r, rc.enabled)),
      name: name || id,
      media: media,
      format: String(at(values, r, rc.format)).trim(),
      slot: String(at(values, r, rc.slot)).trim(),
      daysText: String(at(disp, r, rc.days)),
      days: parseDays_(at(disp, r, rc.days)),
      timesText: String(at(disp, r, rc.times)),
      times: parseTimes_(at(disp, r, rc.times)),
      video: rc.video ? isTruthy_(at(values, r, rc.video)) : true,
      errors: [],
    };
    if (!rule.id) rule.errors.push('ルールIDが空');
    if (rule.id.indexOf('|') >= 0) rule.errors.push('ルールIDに「|」は使えません');
    if (rule.id && seen[rule.id]) rule.errors.push('ルールIDが重複');
    if (!rule.media) rule.errors.push('媒体が空');
    if (!rule.format) rule.errors.push('フォーマットが空');
    if (SLOT_TYPES.indexOf(rule.slot) < 0) rule.errors.push('枠の種類が不正');
    if (!rule.days.length) rule.errors.push('曜日が読めない');
    if (!rule.times.length) rule.errors.push('時刻が読めない');
    if (rule.media && mediaFormats[rule.media] && rule.format && mediaFormats[rule.media].indexOf(rule.format) < 0) {
      warnings.push(rule.id + '：フォーマット「' + rule.format + '」は媒体「' + rule.media + '」の候補にありません（生成はします）');
    }
    seen[rule.id] = true;
    rule.valid = rule.errors.length === 0;
    if (rule.enabled && !rule.valid) warnings.push((rule.id || ('設定' + r + '行目')) + '：' + rule.errors.join('、') + '（このルールは生成しません）');
    rules.push(rule);
  }

  return {
    sheet: sh,
    loc: loc,
    startKey: startKey,
    soonDays: soonDays,
    soonRef: loc.soon ? "'" + S + "'!$" + colLetter_(loc.soon.col + 1) + '$' + loc.soon.row : '',
    rules: rules,
    ruleRefs: ruleRefs,
    mediaFormats: mediaFormats,
    mediaList: mediaList,
    allFormats: allFormats,
    mediaRange: mediaRange,
    peopleRange: loc.people ? sh.getRange(loc.people.row + 1, loc.people.col, LIST_CAPACITY, 1) : null,
    genreRange: loc.genre ? sh.getRange(loc.genre.row + 1, loc.genre.col, LIST_CAPACITY, 1) : null,
    warnings: warnings,
  };
}

function splitList_(v) {
  return String(v || '').split(/[,、，\n]/).map(function (s) { return s.trim(); }).filter(function (s) { return s; });
}

function isTruthy_(v) {
  if (v === true) return true;
  const s = String(v).trim().toUpperCase();
  return s === 'TRUE' || s === '有効' || s === '○' || s === 'ON';
}

/** 「毎日」「水,日」「月・水・金」→ [0..6]（0 = 月曜） */
function parseDays_(text) {
  const s = String(text || '').trim();
  if (!s) return [];
  if (s.indexOf('毎日') >= 0) return [0, 1, 2, 3, 4, 5, 6];
  const out = [];
  DAY_CHARS.forEach(function (ch, i) { if (s.indexOf(ch) >= 0) out.push(i); });
  return out;
}

/** 「19:00」「12:00,18:00」→ ['12:00','18:00']（重複は1つに） */
function parseTimes_(text) {
  const out = [];
  const re = /(\d{1,2})\s*[:：]\s*(\d{2})/g;
  let m;
  const s = String(text == null ? '' : text);
  while ((m = re.exec(s)) !== null) {
    const h = Number(m[1]);
    const mi = Number(m[2]);
    if (h < 24 && mi < 60) {
      const t = pad2_(h) + ':' + pad2_(mi);
      if (out.indexOf(t) < 0) out.push(t);
    }
  }
  return out;
}

// ============================================================
// 投稿枠の生成
// ============================================================

/**
 * 投稿枠の計画（純粋関数：シートを触らない）
 * @param {Array} rules 有効なルール
 * @param {string[]} mondayKeys 各週の月曜日 'yyyy-MM-dd'
 * @param {string} startKey この日より前の枠は作らない（空なら制限なし）
 * @param {Set<string>} existingKeys 作成済みの内部キー
 */
function planSlots_(rules, mondayKeys, startKey, existingKeys) {
  const keys = new Set(existingKeys || []);
  const slots = [];
  let skippedExisting = 0;
  let skippedBeforeStart = 0;
  const weeks = [];
  mondayKeys.forEach(function (m) { if (weeks.indexOf(m) < 0) weeks.push(m); });
  weeks.forEach(function (monday) {
    for (let d = 0; d < 7; d++) {
      const dateKey = addDaysKey_(monday, d);
      const dow = weekdayIndex_(dateKey);
      rules.forEach(function (rule, order) {
        if (rule.days.indexOf(dow) < 0) return;
        rule.times.forEach(function (time, i) {
          const key = slotKey_(dateKey, rule.id, i + 1);
          if (startKey && dateKey < startKey) { skippedBeforeStart++; return; }
          if (keys.has(key)) { skippedExisting++; return; }
          keys.add(key);
          slots.push({ dateKey: dateKey, time: time, rule: rule, slotNo: i + 1, key: key, order: order });
        });
      });
    }
  });
  slots.sort(function (a, b) {
    if (a.dateKey !== b.dateKey) return a.dateKey < b.dateKey ? -1 : 1;
    if (a.time !== b.time) return a.time < b.time ? -1 : 1;
    return a.order - b.order;
  });
  return { slots: slots, skippedExisting: skippedExisting, skippedBeforeStart: skippedBeforeStart };
}

function slotKey_(dateKey, ruleId, slotNo) {
  return dateKey + '|' + ruleId + '|' + slotNo;
}

/**
 * 指定週の投稿枠を投稿管理シートの末尾に追加する
 * 既存の行（手入力・予約済み・投稿済み・延期・時刻変更済み）は一切書き換えない
 * @param {Object} opts { sheet: 書き込み先（省略時は投稿管理）, settings, ignoreStartDate, idPrefix }
 */
function generateForWeeks_(ss, mondayKeys, opts) {
  opts = opts || {};
  const settings = opts.settings || readSettings_(ss, { assignIds: true });
  const sh = opts.sheet || ss.getSheetByName(SHEET.POSTS);
  if (!sh) throw new Error('「投稿管理」シートが見つかりません。');
  const rules = settings.rules.filter(function (r) { return r.enabled && r.valid; });
  if (!rules.length) throw new Error('有効な投稿ルールがありません。設定シートの「有効」にチェックを入れてください。');

  const last = lastDataRow_(sh, POST);
  const existing = new Set();
  if (last >= 2) {
    sh.getRange(2, POST.idx.key, last - 1, 1).getValues().forEach(function (r) {
      if (r[0] !== '' && r[0] !== null) existing.add(String(r[0]).trim());
    });
  }
  const plan = planSlots_(rules, mondayKeys, opts.ignoreStartDate ? '' : settings.startKey, existing);
  const result = {
    created: plan.slots.length,
    skippedExisting: plan.skippedExisting,
    skippedBeforeStart: plan.skippedBeforeStart,
    warnings: settings.warnings,
    firstRow: last + 1,
  };
  if (!plan.slots.length) return result;

  const idGen = opts.idPrefix ? simpleIdGenerator_(opts.idPrefix) : createIdGenerator_(sh, POST);
  const rows = plan.slots.map(function (s) {
    return {
      date: keyToSerial_(s.dateKey),
      time: timeToFraction_(s.time),
      media: s.rule.media,
      format: s.rule.format,
      slot: s.rule.slot,
      status: POST_STATUS.PLANNED,
      teaser: false,
      video: s.rule.video,
      sample: false,
      id: idGen.next(),
      key: s.key,
      rule: s.rule.id + '｜' + s.rule.name,
    };
  });
  const startRow = last + 1;
  ensureCapacity_(sh, POST, settings, startRow + rows.length - 1);
  writeRowObjects_(sh, POST, startRow, rows);
  applyFormatValidationsByMedia_(sh, settings, startRow, rows.length);
  idGen.commit();
  return result;
}

function afterGenerate_(ss) {
  const settings = readSettings_(ss, {});
  assignMissingIds_(ss.getSheetByName(SHEET.CONTENT), CONTENT);
  buildDashboard_(ss, settings);
}

function generateSummary_(r, rangeLabel) {
  const lines = [
    '対象：' + rangeLabel,
    '新しく作成：' + r.created + '件',
    'すでにあるため作成しなかった枠：' + r.skippedExisting + '件',
  ];
  if (r.skippedBeforeStart) lines.push('開始日より前のため作成しなかった枠：' + r.skippedBeforeStart + '件');
  lines.push('', '企画・本文は空欄です。投稿管理の「コンテンツID」で素材を割り当ててください。');
  if (r.warnings && r.warnings.length) lines.push('', '注意：', r.warnings.join('\n'));
  return lines.join('\n');
}

/** 書き込み可能な列（数式列以外）だけを、連続した列ごとにまとめて書き込む */
function writeRowObjects_(sh, cols, startRow, objs) {
  if (!objs.length) return;
  const blocks = [];
  let cur = null;
  cols.defs.forEach(function (d, i) {
    if (d.type === 'formula') { cur = null; return; }
    if (!cur) { cur = { start: i + 1, keys: [] }; blocks.push(cur); }
    cur.keys.push(d);
  });
  blocks.forEach(function (b) {
    const data = objs.map(function (o) {
      return b.keys.map(function (d) {
        const v = o[d.key];
        if (v === undefined || v === null) return d.checkbox ? false : '';
        return v;
      });
    });
    sh.getRange(startRow, b.start, objs.length, b.keys.length).setValues(data);
  });
}

/** 指定列のいずれかに値がある最後の行（見出しのみなら 1） */
function lastDataRow_(sh, cols) {
  const max = sh.getMaxRows();
  if (max < 2) return 1;
  const keys = cols === POST ? POST_PRESENCE_KEYS : CONTENT_PRESENCE_KEYS;
  const idxs = keys.map(function (k) { return cols.idx[k]; });
  const minC = Math.min.apply(null, idxs);
  const maxC = Math.max.apply(null, idxs);
  const vals = sh.getRange(2, minC, max - 1, maxC - minC + 1).getValues();
  for (let r = vals.length - 1; r >= 0; r--) {
    for (let j = 0; j < idxs.length; j++) {
      const v = vals[r][idxs[j] - minC];
      if (v !== '' && v !== null && v !== false) return r + 2;
    }
  }
  return 1;
}

// ------------------------------------------------------------
// ID 採番
// ------------------------------------------------------------

function idSpec_(cols) {
  return cols === POST
    ? { prefix: 'P-', digits: 5, prop: PROP.POST_SEQ, triggers: ['date', 'media', 'format', 'slot', 'content', 'status', 'key'] }
    : { prefix: 'C-', digits: 4, prop: PROP.CONTENT_SEQ, triggers: ['title', 'type', 'prod', 'genre'] };
}

/** 既存IDの最大値と保存済みの連番の大きい方から採番（削除したIDは再利用しない） */
function createIdGenerator_(sh, cols) {
  const spec = idSpec_(cols);
  const last = lastDataRow_(sh, cols);
  let max = 0;
  if (last >= 2) {
    const re = new RegExp('^' + spec.prefix + '(\\d+)$');
    sh.getRange(2, cols.idx.id, last - 1, 1).getValues().forEach(function (r) {
      const m = re.exec(String(r[0]).trim());
      if (m) max = Math.max(max, Number(m[1]));
    });
  }
  const props = PropertiesService.getDocumentProperties();
  let seq = Math.max(max, Number(props.getProperty(spec.prop) || 0));
  return {
    next: function () { seq++; return spec.prefix + String(seq).padStart(spec.digits, '0'); },
    commit: function () { props.setProperty(spec.prop, String(seq)); },
  };
}

function simpleIdGenerator_(prefix) {
  let n = 0;
  return { next: function () { n++; return prefix + String(n).padStart(5, '0'); }, commit: function () {} };
}

function assignIdsInRows_(sh, cols, r1, r2) {
  const spec = idSpec_(cols);
  const n = r2 - r1 + 1;
  const vals = sh.getRange(r1, 1, n, cols.count).getValues();
  const need = [];
  vals.forEach(function (row, i) {
    if (String(row[cols.idx.id - 1]).trim()) return;
    const filled = spec.triggers.some(function (k) {
      const v = row[cols.idx[k] - 1];
      return v !== '' && v !== null && v !== false;
    });
    if (filled) need.push(i);
  });
  if (!need.length) return 0;
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(10000)) return 0;
  try {
    const gen = createIdGenerator_(sh, cols);
    const idRange = sh.getRange(r1, cols.idx.id, n, 1);
    const ids = idRange.getValues();
    need.forEach(function (i) { if (!String(ids[i][0]).trim()) ids[i][0] = gen.next(); });
    idRange.setValues(ids);
    gen.commit();
  } finally {
    lock.releaseLock();
  }
  return need.length;
}

function assignMissingIds_(sh, cols) {
  if (!sh) return 0;
  const last = lastDataRow_(sh, cols);
  if (last < 2) return 0;
  return assignIdsInRows_(sh, cols, 2, last);
}

function fillPostedAt_(sh, r1, r2) {
  const n = r2 - r1 + 1;
  const status = sh.getRange(r1, POST.idx.status, n, 1).getValues();
  const postedRange = sh.getRange(r1, POST.idx.postedAt, n, 1);
  const posted = postedRange.getValues();
  let changed = false;
  const now = new Date();
  status.forEach(function (r, i) {
    if (r[0] === POST_STATUS.POSTED && (posted[i][0] === '' || posted[i][0] === null)) {
      posted[i][0] = now;
      changed = true;
    }
  });
  if (changed) postedRange.setValues(posted);
}

// ------------------------------------------------------------
// 並べ替え・サンプル削除
// ------------------------------------------------------------

/** 入力列だけを読み書きして並べ替える（自動表示列の数式には触れない） */
function sortPostsByDate_(ss, settings) {
  const sh = ss.getSheetByName(SHEET.POSTS);
  const last = lastDataRow_(sh, POST);
  if (last < 3) return Math.max(0, last - 1);
  const n = last - 1;
  const rng = sh.getRange(2, 1, n, POST.count);
  const values = rng.getValues();
  const formulas = rng.getFormulas();
  const disp = rng.getDisplayValues();
  const ti = POST.idx.time - 1;
  const di = POST.idx.date - 1;
  const mediaOrder = settings.mediaList;
  const rows = values.map(function (row, i) {
    const obj = {};
    POST.defs.forEach(function (d, c) {
      if (d.type === 'formula') return;
      let v = formulas[i][c] ? formulas[i][c] : row[c];
      if (c === ti && !formulas[i][c] && row[c] !== '') {
        // 時刻セルは表示値から読み直す（日付なし時刻を Date で往復させると秒ずれすることがあるため）
        const hhmm = parseTimes_(disp[i][c])[0];
        if (hhmm) v = timeToFraction_(hhmm);
      }
      obj[d.key] = v;
    });
    return {
      obj: obj,
      date: toDateKey_(row[di]) || '9999-12-31',
      time: parseTimes_(disp[i][ti])[0] || '99:99',
      media: mediaOrder.indexOf(String(row[POST.idx.media - 1])),
      i: i,
    };
  });
  rows.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.time !== b.time) return a.time < b.time ? -1 : 1;
    if (a.media !== b.media) return a.media - b.media;
    return a.i - b.i;
  });
  writeRowObjects_(sh, POST, 2, rows.map(function (r) { return r.obj; }));
  applyFormatValidationsByMedia_(sh, settings, 2, n);
  return n;
}

function deleteSamples_(ss) {
  const out = { posts: 0, content: 0 };
  [[SHEET.POSTS, POST, 'posts'], [SHEET.CONTENT, CONTENT, 'content']].forEach(function (t) {
    const sh = ss.getSheetByName(t[0]);
    if (!sh) return;
    const last = lastDataRow_(sh, t[1]);
    if (last < 2) return;
    const vals = sh.getRange(2, t[1].idx.sample, last - 1, 1).getValues();
    // 下から連続ブロックごとに削除
    let r = vals.length - 1;
    while (r >= 0) {
      if (vals[r][0] !== true) { r--; continue; }
      let start = r;
      while (start - 1 >= 0 && vals[start - 1][0] === true) start--;
      sh.deleteRows(start + 2, r - start + 1);
      out[t[2]] += r - start + 1;
      r = start - 1;
    }
  });
  return out;
}

// ------------------------------------------------------------
// サンプルデータ
// ------------------------------------------------------------

function createSamples_(ss, settings) {
  const content = ss.getSheetByName(SHEET.CONTENT);
  const posts = ss.getSheetByName(SHEET.POSTS);
  const today = todayKey_();
  const d = function (n) { return keyToSerial_(addDaysKey_(today, n)); };
  const cGen = createIdGenerator_(content, CONTENT);
  const longId = cGen.next();
  const people = ['さや', 'ひなちゃん'];
  const rows = [
    {
      id: longId, title: '【サンプル】夜のお出かけメイク完全版｜くすみピンクで大人っぽく', type: 'YouTube長尺', prod: '完成', genre: '夜のお出かけメイク',
      shootDate: d(-12), editDue: d(-7), reviewDue: d(-5), planner: people[0], performer: people[1], editor: people[0],
      hook: '「夜だけ盛れる」じゃなくて「夜まで崩れない」メイクにします',
      script: '1. 仕事終わりの崩れた肌をリセット\n2. くすみピンクの目元\n3. 崩れないリップの重ね方\n4. 夜のツヤ肌ハイライト\n5. 完成＆お出かけ',
      cta: 'チャンネル登録して、次の「サロン開業までの記録」も見てね',
      sample: true, memo: 'サンプル：公開済み扱いの長尺（投稿管理にサンプルの投稿済み行があります）。切り抜きの親の例。不要になったらメニュー「サンプルデータを削除」で消せます。',
    },
    {
      id: cGen.next(), title: '【サンプル】切り抜き①：くすみピンクの目元を3分で', type: '長尺切り抜き', prod: '完成', genre: '夜のお出かけメイク',
      editDue: d(1), reviewDue: d(2), planner: people[0], performer: people[1], editor: people[0],
      hook: '一重でも腫れぼったく見えないピンクの入れ方', cta: 'フル動画はYouTubeで', parentId: longId, clipStart: '00:02:10', clipEnd: '00:03:05',
      sample: true, memo: 'サンプル：1本の長尺から複数の切り抜きを作る例',
    },
    {
      id: cGen.next(), title: '【サンプル】切り抜き②：崩れないリップの重ね方', type: '長尺切り抜き', prod: '編集待ち', genre: '夜のお出かけメイク',
      editDue: d(2), reviewDue: d(3), planner: people[0], performer: people[1], editor: people[0],
      hook: '乾杯してもマスクしても落ちないリップ', cta: 'フル動画はYouTubeで', parentId: longId, clipStart: '00:05:40', clipEnd: '00:06:30',
      sample: true, memo: 'サンプル',
    },
    {
      id: cGen.next(), title: '【サンプル】切り抜き③：夜のツヤ肌ハイライト', type: '長尺切り抜き', prod: '企画確定', genre: '夜のお出かけメイク',
      editDue: d(4), reviewDue: d(5), planner: people[0], performer: people[1], editor: people[0],
      hook: '照明の下で一番きれいに見える位置', cta: 'フル動画はYouTubeで', parentId: longId, clipStart: '00:08:15', clipEnd: '00:09:00',
      sample: true, memo: 'サンプル',
    },
    {
      id: cGen.next(), title: '【サンプル】ネイル｜秋冬くすみピンクのワンカラー', type: 'オリジナル縦動画', prod: '撮影待ち', genre: 'ネイル',
      shootDate: d(1), editDue: d(3), reviewDue: d(4), planner: people[0], performer: people[1], editor: people[0],
      hook: 'セルフでもサロンっぽく見える塗り方3つ', script: '1. 下準備\n2. 2度塗りのコツ\n3. 仕上げのトップコート', cta: '保存して塗るときに見返してね',
      sample: true, memo: 'サンプル：オリジナル縦動画（Instagram・TikTok・Shortsの3枠で同じIDを選ぶ）',
    },
    {
      id: cGen.next(), title: '【サンプル】サロン開業までの記録 #1 なぜサロンを開きたいか', type: 'テキスト', prod: '企画確定', genre: 'サロン開業までの記録',
      editDue: d(2), planner: people[0], performer: people[1], editor: people[0],
      hook: 'ネイルと美容が好きな気持ちを、いつか来てくれる人に届ける場所にしたい', cta: 'フォローして開業までを見守ってね',
      sample: true, memo: 'サンプル：XとThreadsで同じテーマ（このID）を共有し、本文とURLは各行で管理する例',
    },
  ];
  const cStart = lastDataRow_(content, CONTENT) + 1;
  ensureCapacity_(content, CONTENT, settings, cStart + rows.length - 1);
  writeRowObjects_(content, CONTENT, cStart, rows);
  cGen.commit();

  // 公開済み扱いの長尺（投稿済み）
  const base = settings.startKey && settings.startKey < today ? settings.startKey : today;
  const pubKey = addDaysKey_(base, -2);
  const pGen = createIdGenerator_(posts, POST);
  const post = {
    date: keyToSerial_(pubKey), time: timeToFraction_('20:00'), media: 'YouTube', format: 'YouTube長尺', slot: 'YouTube長尺',
    status: POST_STATUS.POSTED, content: longId, owner: people[0], teaser: false, video: true,
    body: '【サンプル】夜のお出かけメイク完全版の概要欄', postedAt: keyToSerial_(pubKey) + timeToFraction_('20:00'),
    url: 'https://example.com/sample-youtube-long', memo: 'サンプル：公開済み扱いの長尺。ダッシュボードの集計から除外されます。',
    sample: true, id: pGen.next(), key: 'SAMPLE|' + longId, rule: 'サンプル',
  };
  const pStart = lastDataRow_(posts, POST) + 1;
  ensureCapacity_(posts, POST, settings, pStart);
  writeRowObjects_(posts, POST, pStart, [post]);
  applyFormatValidationsByMedia_(posts, settings, pStart, 1);
  pGen.commit();
}

// ============================================================
// 投稿カレンダー
// ============================================================

function buildCalendar_(ss, settings) {
  const sh = ss.getSheetByName(SHEET.CAL);
  // 利用者が選んだ起点日と媒体は引き継ぐ
  let baseFormula = '=TODAY()';
  let baseValue = null;
  let mediaValue = '全媒体';
  if (sh.getLastRow() >= 2 && String(sh.getRange('A2').getValue()) === '起点日') {
    const f = sh.getRange('B2').getFormula();
    const v = sh.getRange('B2').getValue();
    if (f) baseFormula = f;
    else if (v !== '') baseValue = v;
    const m = String(sh.getRange('D2').getValue() || '').trim();
    if (m) mediaValue = m;
  }
  resetSheet_(sh);
  const NCOL = 10;
  ensureColumns_(sh, NCOL);
  const needRows = 6 + 7 * (CAL_ROWS_PER_DAY + 1) + 2;
  if (sh.getMaxRows() < needRows) sh.insertRowsAfter(sh.getMaxRows(), needRows - sh.getMaxRows());
  trimColumns_(sh, NCOL + 1);

  sh.getRange(1, 1, sh.getMaxRows(), NCOL + 1).setFontFamily(FONT).setFontSize(10).setVerticalAlignment('middle');
  mergeSet_(sh.getRange('A1:J1'), '投稿カレンダー').setFontSize(18).setFontWeight('bold').setFontColor(COLOR.ink);
  sh.getRange('A1:J1').setBorder(null, null, true, null, null, null, COLOR.pink, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sh.setRowHeight(1, 38);

  sh.getRange('A2').setValue('起点日').setFontWeight('bold').setHorizontalAlignment('right');
  const b2 = sh.getRange('B2');
  if (baseValue !== null) b2.setValue(baseValue); else b2.setFormula(baseFormula);
  b2.setNumberFormat(DATE_FMT).setBackground(COLOR.pinkLight).setFontWeight('bold').setHorizontalAlignment('center')
    .setDataValidation(dateRule_());
  sh.getRange('C2').setValue('媒体').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange('D2').setValue(mediaValue).setBackground(COLOR.pinkLight).setFontWeight('bold').setHorizontalAlignment('center')
    .setDataValidation(listRule_(['全媒体'].concat(settings.mediaList), true));
  mergeSet_(sh.getRange('E2:J2'), '← 起点日と媒体を変えると表示が切り替わります。予定の入力・変更は「投稿管理」シートで行います。').setFontColor(COLOR.inkSoft);

  sh.getRange('A3').setValue('表示週').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange('B3').setFormula('=IF(B2="",TODAY(),B2)-WEEKDAY(IF(B2="",TODAY(),B2),3)').setNumberFormat(DATE_FMT).setHorizontalAlignment('center');
  sh.getRange('C3').setValue('〜').setHorizontalAlignment('center');
  sh.getRange('D3').setFormula('=B3+6').setNumberFormat(DATE_FMT).setHorizontalAlignment('center');
  sh.getRange('E3').setValue('凡例').setFontWeight('bold').setHorizontalAlignment('right');
  SLOT_TYPES.forEach(function (s, i) {
    sh.getRange(3, 6 + i).setValue(s).setBackground(SLOT_COLORS[s]).setHorizontalAlignment('center').setFontWeight('bold');
  });

  const headers = ['時刻', '媒体', 'フォーマット', '枠の種類', 'タイトル', '投稿担当', '投稿ステータス', '制作ステータス', '要確認', '投稿ID'];
  sh.getRange(5, 1, 1, NCOL).setValues([headers]);
  headerStyle_(sh.getRange(5, 1, 1, NCOL), false);
  [64, 90, 120, 120, 300, 84, 100, 100, 150, 84].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.setColumnWidth(NCOL + 1, 20);

  const P = function (k) { return sheetCol_(SHEET.POSTS, POST, k); };
  const mediaCond = '((($D$2="全媒体")+($D$2="")+(' + P('media') + '=$D$2))>0)';
  const titleExpr = 'IF(' + P('content') + '="","（素材未割当）",' + P('title') + ')';
  const cfRules = [];
  for (let i = 0; i < 7; i++) {
    const hr = 6 + i * (CAL_ROWS_PER_DAY + 1);
    const day = '($B$3+' + i + ')';
    mergeSet_(sh.getRange(hr, 1, 1, NCOL),
        '=LET(dayDate,' + day + ',dayCount,SUMPRODUCT((' + P('date') + '=dayDate)*' + mediaCond + '),' +
          'TEXT(dayDate,"m月d日（ddd）")&"　"&dayCount&"件"&IF(dayCount>' + CAL_ROWS_PER_DAY + ',"（先頭' + CAL_ROWS_PER_DAY + '件を表示）","")&IF(dayDate=TODAY(),"　← 今日",""))',
        true)
      .setBackground(COLOR.ink).setFontColor(COLOR.white).setFontWeight('bold').setFontSize(11);
    sh.setRowHeight(hr, 26);
    sh.getRange(hr + 1, 1).setFormula(
      '=ARRAYFORMULA(IFERROR(ARRAY_CONSTRAIN(SORT(FILTER({' +
        [P('time'), P('media'), P('format'), P('slot'), titleExpr, P('owner'), P('status'), P('prod'), P('check'), P('id')].join(',') +
        '},' + P('date') + '=' + day + ',' + mediaCond + '),1,TRUE,2,TRUE),' + CAL_ROWS_PER_DAY + ',' + NCOL + '),"予定なし"))'
    );
    const body = sh.getRange(hr + 1, 1, CAL_ROWS_PER_DAY, NCOL);
    body.setBorder(null, null, true, null, null, true, COLOR.line, SpreadsheetApp.BorderStyle.SOLID);
    sh.getRange(hr + 1, 1, CAL_ROWS_PER_DAY, 1).setNumberFormat(TIME_FMT).setHorizontalAlignment('center');
    sh.getRange(hr + 1, 5, CAL_ROWS_PER_DAY, 1).setWrap(true);
    sh.getRange(hr + 1, 9, CAL_ROWS_PER_DAY, 1).setWrap(true).setFontColor(COLOR.dangerText);
    cfRules.push(cfRule_([sh.getRange(hr, 1, 1, NCOL)], '=' + day + '=TODAY()', { bg: COLOR.pinkDeep, color: COLOR.white, bold: true }));
  }
  const first = 7;
  const lastRow = 6 + 7 * (CAL_ROWS_PER_DAY + 1) - 1;
  const area = sh.getRange(first, 1, lastRow - first + 1, NCOL);
  const st = sh.getRange(first, 7, lastRow - first + 1, 1);
  cfRules.push(cfRule_([st], '=$G' + first + '="投稿済み"', { bg: COLOR.ok, color: COLOR.okText, bold: true }));
  cfRules.push(cfRule_([st], '=$G' + first + '="予約済み"', { bg: COLOR.info, color: COLOR.infoText, bold: true }));
  cfRules.push(cfRule_([st], '=$G' + first + '="延期"', { bg: COLOR.warn, color: COLOR.warnText, bold: true }));
  cfRules.push(cfRule_([sh.getRange(first, 5, lastRow - first + 1, 1)], '=$E' + first + '="（素材未割当）"', { color: COLOR.warnText, italic: true }));
  cfRules.push(cfRule_([area], '=$G' + first + '="中止"', { color: COLOR.muted, strike: true }));
  SLOT_TYPES.forEach(function (s) {
    cfRules.push(cfRule_([area], '=$D' + first + '="' + s + '"', { bg: SLOT_COLORS[s] }));
  });
  sh.setConditionalFormatRules(cfRules);

  sh.setFrozenRows(5);
  sh.setHiddenGridlines(true);
  const prot = sh.protect().setDescription(PROTECT_DESC + '：カレンダー').setWarningOnly(true);
  prot.setUnprotectedRanges([sh.getRange('B2'), sh.getRange('D2')]);
}

// ============================================================
// ダッシュボード
// ============================================================

function buildDashboard_(ss, settings) {
  const sh = ss.getSheetByName(SHEET.DASH);
  resetSheet_(sh);
  const NCOL = 9;
  ensureColumns_(sh, NCOL);
  trimColumns_(sh, NCOL + 1);
  ensureRowsUpTo_(sh, 260 + settings.rules.length);
  const P = function (k) { return sheetCol_(SHEET.POSTS, POST, k); };
  const CC = function (k) { return sheetCol_(SHEET.CONTENT, CONTENT, k); };
  const notSample = '(' + P('sample') + '<>TRUE)';
  const week = '(' + P('date') + '<>"")*(' + P('date') + '>=$B$3)*(' + P('date') + '<=$D$3)*' + notSample;
  const live = '(' + P('status') + '<>"中止")';
  const hasCheck = function (w) { return 'ISNUMBER(SEARCH("' + w + '",' + P('check') + '))'; };
  const titleExpr = 'IF(' + P('content') + '="","（素材未割当）",' + P('title') + ')';
  const cf = [];

  sh.getRange(1, 1, sh.getMaxRows(), NCOL + 1).setFontFamily(FONT).setFontSize(10).setVerticalAlignment('middle');
  [118, 96, 104, 122, 280, 110, 104, 100, 150].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.setColumnWidth(NCOL + 1, 20);

  mergeSet_(sh.getRange(1, 1, 1, NCOL), 'ひなちゃん美容SNS　ダッシュボード').setFontSize(18).setFontWeight('bold').setFontColor(COLOR.ink);
  sh.getRange(1, 1, 1, NCOL).setBorder(null, null, true, null, null, null, COLOR.pink, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sh.setRowHeight(1, 38);
  mergeSet_(sh.getRange(2, 1, 1, NCOL),
    'はじめに：設定シートで開始日を確認 → メニュー「📅 SNS管理 → 初回4週間の投稿枠を生成」→ 投稿管理でコンテンツIDを割り当て。サンプル行は集計から除外しています。')
    .setFontColor(COLOR.inkSoft).setWrap(true);
  sh.setRowHeight(2, 34);
  sh.getRange('A3').setValue('今週').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange('B3').setFormula('=TODAY()-WEEKDAY(TODAY(),3)').setNumberFormat(DATE_FMT).setHorizontalAlignment('center').setFontWeight('bold');
  sh.getRange('C3').setValue('〜').setHorizontalAlignment('center');
  sh.getRange('D3').setFormula('=B3+6').setNumberFormat(DATE_FMT).setHorizontalAlignment('center').setFontWeight('bold');
  sh.getRange('E3').setFormula('="今日："&TEXT(TODAY(),"yyyy/mm/dd（ddd）")').setFontColor(COLOR.inkSoft);

  let row = 5;
  // ---- 今週の投稿状況
  dashSection_(sh, row, NCOL, '今週の投稿状況（月〜日・サンプル除く）');
  const kpis = [
    ['投稿枠（中止除く）', '=SUMPRODUCT(' + week + '*' + live + ')'],
    ['予定', '=SUMPRODUCT(' + week + '*(' + P('status') + '="予定"))'],
    ['予約済み', '=SUMPRODUCT(' + week + '*(' + P('status') + '="予約済み"))'],
    ['投稿済み', '=SUMPRODUCT(' + week + '*(' + P('status') + '="投稿済み"))'],
    ['延期', '=SUMPRODUCT(' + week + '*(' + P('status') + '="延期"))'],
    ['期限超過（今週）', '=SUMPRODUCT(' + week + '*' + hasCheck('期限超過') + ')'],
    ['期限超過（全期間）', '=SUMPRODUCT(' + notSample + '*' + hasCheck('期限超過') + ')'],
    ['素材未割当（今週）', '=SUMPRODUCT(' + week + '*' + live + '*(' + P('content') + '=""))'],
    ['素材未割当（今日以降）', '=SUMPRODUCT((' + P('date') + '<>"")*(' + P('date') + '>=TODAY())*' + notSample + '*((' + P('status') + '="予定")+(' + P('status') + '="予約済み"))*(' + P('content') + '=""))'],
  ];
  sh.getRange(row + 1, 1, 1, NCOL).setValues([kpis.map(function (k) { return k[0]; })])
    .setFontColor(COLOR.inkSoft).setHorizontalAlignment('center').setWrap(true).setBackground(COLOR.pinkPale);
  sh.getRange(row + 2, 1, 1, NCOL).setFormulas([kpis.map(function (k) { return k[1]; })])
    .setFontSize(18).setFontWeight('bold').setHorizontalAlignment('center').setFontColor(COLOR.ink).setBackground(COLOR.pinkPale);
  sh.getRange(row + 1, 1, 2, NCOL).setBorder(true, true, true, true, true, false, COLOR.line, SpreadsheetApp.BorderStyle.SOLID);
  sh.setRowHeight(row + 2, 40);
  cf.push(cfRule_([sh.getRange(row + 2, 6, 1, 2)], '=F' + (row + 2) + '>0', { bg: COLOR.danger, color: COLOR.dangerText }));
  cf.push(cfRule_([sh.getRange(row + 2, 8, 1, 2)], '=H' + (row + 2) + '>0', { bg: COLOR.warn, color: COLOR.warnText }));
  row += 4;

  // ---- 今日対応すべき投稿
  dashSection_(sh, row, NCOL, '今日対応すべき投稿（今日までの未予約・予約時刻を過ぎた未投稿）');
  dashHeader_(sh, row + 1, ['予定日', '時刻', '媒体', 'フォーマット', 'タイトル', '枠の種類', '投稿ステータス', '投稿担当', '要確認']);
  sh.getRange(row + 2, 1).setFormula(
    '=ARRAYFORMULA(IFERROR(ARRAY_CONSTRAIN(SORT(FILTER({' +
      [P('date'), P('time'), P('media'), P('format'), titleExpr, P('slot'), P('status'), P('owner'), P('check')].join(',') +
      '},' + P('date') + '<>"",' + P('date') + '<=TODAY(),' + notSample + ',((' + P('status') + '="予定")+((' + P('status') + '="予約済み")*((' + P('date') + '+' + P('time') + ')<NOW())))>0),1,TRUE,2,TRUE),' +
      DASH_TODAY_ROWS + ',9),"対応が必要な投稿はありません"))'
  );
  dashListFormat_(sh, row + 2, DASH_TODAY_ROWS, NCOL, true);
  cf.push(cfRule_([sh.getRange(row + 2, 1, DASH_TODAY_ROWS, NCOL)], '=ISNUMBER(SEARCH("期限超過",$I' + (row + 2) + '))', { bg: COLOR.danger }));
  row += 2 + DASH_TODAY_ROWS + 1;

  // ---- 媒体別・フォーマット別
  dashSection_(sh, row, NCOL, '媒体別・フォーマット別（今週の目標と実績）');
  dashHeader_(sh, row + 1, ['媒体', 'フォーマット', '枠の種類', '週次目標', '今週の枠数（中止除く）', '投稿済み', '達成率', '残り', '']);
  const combos = [];
  settings.rules.forEach(function (r) {
    if (!r.media || !r.format || !r.slot) return;
    const k = r.media + '\u0001' + r.format + '\u0001' + r.slot;
    if (combos.indexOf(k) < 0) combos.push(k);
  });
  const R = settings.ruleRefs;
  const comboStart = row + 2;
  combos.forEach(function (k, i) {
    const r = comboStart + i;
    const p = k.split('\u0001');
    const match = '(' + P('media') + '=$A' + r + ')*(' + P('format') + '=$B' + r + ')*(' + P('slot') + '=$C' + r + ')';
    sh.getRange(r, 1, 1, 3).setValues([p]);
    sh.getRange(r, 4, 1, 5).setFormulas([[
      '=SUMIFS(' + R.weekly + ',' + R.media + ',$A' + r + ',' + R.format + ',$B' + r + ',' + R.slot + ',$C' + r + ')',
      '=SUMPRODUCT(' + week + '*' + live + '*' + match + ')',
      '=SUMPRODUCT(' + week + '*(' + P('status') + '="投稿済み")*' + match + ')',
      '=IF(N(D' + r + ')=0,"—",F' + r + '/D' + r + ')',
      '=MAX(0,N(D' + r + ')-N(F' + r + '))',
    ]]);
  });
  const totalRow = comboStart + combos.length;
  sh.getRange(totalRow, 1, 1, 3).setValues([['合計', '（全投稿）', '']]);
  sh.getRange(totalRow, 4, 1, 5).setFormulas([[
    combos.length ? '=SUM(D' + comboStart + ':D' + (totalRow - 1) + ')' : '=0',
    '=SUMPRODUCT(' + week + '*' + live + ')',
    '=SUMPRODUCT(' + week + '*(' + P('status') + '="投稿済み"))',
    '=IF(N(D' + totalRow + ')=0,"—",F' + totalRow + '/D' + totalRow + ')',
    '=MAX(0,N(D' + totalRow + ')-N(F' + totalRow + '))',
  ]]);
  const comboRange = sh.getRange(comboStart, 1, combos.length + 1, 8);
  comboRange.setBorder(true, true, true, true, true, true, COLOR.line, SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(comboStart, 4, combos.length + 1, 5).setHorizontalAlignment('center');
  sh.getRange(comboStart, 7, combos.length + 1, 1).setNumberFormat('0%');
  sh.getRange(totalRow, 1, 1, 8).setFontWeight('bold').setBackground(COLOR.pinkLight);
  cf.push(cfRule_([sh.getRange(comboStart, 3, combos.length, 1)], '=$C' + comboStart + '="長尺切り抜き"', { bg: COLOR.clip }));
  cf.push(cfRule_([sh.getRange(comboStart, 3, combos.length, 1)], '=$C' + comboStart + '="オリジナル縦動画"', { bg: COLOR.orig }));
  row = totalRow + 2;

  // ---- 投稿枠と素材
  dashSection_(sh, row, NCOL, '投稿枠と素材の本数（今週）　※同じ素材を3媒体に出しても素材は1本');
  dashHeader_(sh, row + 1, ['項目', '件数', '説明', '', '', '', '', '', '']);
  const matRows = [
    ['投稿枠', '=SUMPRODUCT(' + week + '*' + live + ')', '今週の投稿行の数（中止を除く）'],
    ['素材の本数', '=IFERROR(ROWS(UNIQUE(FILTER(' + P('content') + ',' + week + '*' + live + '*(' + P('content') + '<>"")))),0)', '投稿枠に割り当て済みのコンテンツIDの種類数（重複なし）'],
    ['素材未割当の枠', '=SUMPRODUCT(' + week + '*' + live + '*(' + P('content') + '=""))', 'コンテンツIDが空の投稿枠'],
  ];
  matRows.forEach(function (m, i) {
    const r = row + 2 + i;
    sh.getRange(r, 1).setValue(m[0]).setFontWeight('bold');
    sh.getRange(r, 2).setFormula(m[1]).setHorizontalAlignment('center').setFontWeight('bold');
    mergeSet_(sh.getRange(r, 3, 1, 4), m[2]).setFontColor(COLOR.inkSoft);
  });
  sh.getRange(row + 2, 1, 3, 6).setBorder(true, true, true, true, true, true, COLOR.line, SpreadsheetApp.BorderStyle.SOLID);
  cf.push(cfRule_([sh.getRange(row + 4, 2)], '=B' + (row + 4) + '>0', { bg: COLOR.warn, color: COLOR.warnText }));
  const tRow = row + 6;
  dashHeader_(sh, tRow, ['枠の種類', '必要素材の目安/週', '割当済み素材', 'うち制作完成', '未割当の枠', '', '', '', '']);
  SLOT_TYPES.forEach(function (s, i) {
    const r = tRow + 1 + i;
    const slotMatch = '(' + P('slot') + '=$A' + r + ')';
    sh.getRange(r, 1).setValue(s).setBackground(SLOT_COLORS[s]).setFontWeight('bold');
    sh.getRange(r, 2, 1, 4).setFormulas([[
      '=IFERROR(MAXIFS(' + R.weekly + ',' + R.slot + ',$A' + r + '),0)',
      '=IFERROR(ROWS(UNIQUE(FILTER(' + P('content') + ',' + week + '*' + live + '*' + slotMatch + '*(' + P('content') + '<>"")))),0)',
      '=IFERROR(ROWS(UNIQUE(FILTER(' + P('content') + ',' + week + '*' + live + '*' + slotMatch + '*(' + P('content') + '<>"")*(' + P('prod') + '="完成")))),0)',
      '=SUMPRODUCT(' + week + '*' + live + '*' + slotMatch + '*(' + P('content') + '=""))',
    ]]).setHorizontalAlignment('center');
  });
  const tTotal = tRow + 1 + SLOT_TYPES.length;
  sh.getRange(tTotal, 1).setValue('合計').setFontWeight('bold');
  sh.getRange(tTotal, 2, 1, 4).setFormulas([[2, 3, 4, 5].map(function (c) {
    const L = colLetter_(c);
    return '=SUM(' + L + (tRow + 1) + ':' + L + (tTotal - 1) + ')';
  })]).setHorizontalAlignment('center').setFontWeight('bold');
  sh.getRange(tTotal, 1, 1, 5).setBackground(COLOR.pinkLight);
  sh.getRange(tRow + 1, 1, SLOT_TYPES.length + 1, 5).setBorder(true, true, true, true, true, true, COLOR.line, SpreadsheetApp.BorderStyle.SOLID);
  mergeSet_(sh.getRange(tTotal + 1, 1, 1, NCOL),
    '※ 必要素材の目安＝枠の種類ごとに、最も多い媒体の週間件数（例：縦動画3媒体×7件 → 素材7本、XとThreadsはテーマ共有で7本）')
    .setFontColor(COLOR.inkSoft).setWrap(true);
  row = tTotal + 3;

  // ---- 直近の制作締切
  dashSection_(sh, row, NCOL, '直近の制作締切（完成していない素材・締切の近い順）');
  dashHeader_(sh, row + 1, ['次の締切', 'コンテンツID', '形式', '制作ステータス', 'タイトル', '編集担当', '要確認', '', '']);
  sh.getRange(row + 2, 1).setFormula(
    '=ARRAYFORMULA(IFERROR(ARRAY_CONSTRAIN(SORT(FILTER({' +
      [CC('nextDue'), CC('id'), CC('type'), CC('prod'), CC('title'), CC('editor'), CC('check')].join(',') +
      '},' + CC('nextDue') + '<>"",' + CC('sample') + '<>TRUE),1,TRUE),' + DASH_DEADLINE_ROWS + ',7),"締切が設定された未完成の素材はありません"))'
  );
  dashListFormat_(sh, row + 2, DASH_DEADLINE_ROWS, 7, false);
  sh.getRange(row + 2, 1, DASH_DEADLINE_ROWS, 1).setNumberFormat(SHORT_DATE_FMT);
  cf.push(cfRule_([sh.getRange(row + 2, 1, DASH_DEADLINE_ROWS, 7)], '=AND(ISNUMBER($A' + (row + 2) + '),$A' + (row + 2) + '<TODAY())', { bg: COLOR.danger }));
  cf.push(cfRule_([sh.getRange(row + 2, 1, DASH_DEADLINE_ROWS, 7)], '=AND(ISNUMBER($A' + (row + 2) + '),$A' + (row + 2) + '<=TODAY()+2)', { bg: COLOR.warn }));
  row += 2 + DASH_DEADLINE_ROWS + 1;

  // ---- 今後7日間
  dashSection_(sh, row, NCOL, '今後7日間の投稿予定（今日から・中止除く）');
  dashHeader_(sh, row + 1, ['予定日', '時刻', '媒体', 'フォーマット', 'タイトル', '枠の種類', '投稿ステータス', '制作ステータス', '投稿担当']);
  sh.getRange(row + 2, 1).setFormula(
    '=ARRAYFORMULA(IFERROR(ARRAY_CONSTRAIN(SORT(FILTER({' +
      [P('date'), P('time'), P('media'), P('format'), titleExpr, P('slot'), P('status'), P('prod'), P('owner')].join(',') +
      '},' + P('date') + '<>"",' + P('date') + '>=TODAY(),' + P('date') + '<TODAY()+7,' + live + ',' + notSample + '),1,TRUE,2,TRUE),' +
      DASH_NEXT7_ROWS + ',9),"今後7日間の予定はありません"))'
  );
  dashListFormat_(sh, row + 2, DASH_NEXT7_ROWS, NCOL, true);
  const n7 = sh.getRange(row + 2, 1, DASH_NEXT7_ROWS, NCOL);
  SLOT_TYPES.forEach(function (s) {
    cf.push(cfRule_([n7], '=$F' + (row + 2) + '="' + s + '"', { bg: SLOT_COLORS[s] }));
  });
  row += 2 + DASH_NEXT7_ROWS;

  if (sh.getMaxRows() > row + 2) sh.deleteRows(row + 3, sh.getMaxRows() - row - 2);
  sh.setConditionalFormatRules(cf);
  sh.setFrozenRows(3);
  sh.setHiddenGridlines(true);
  sh.protect().setDescription(PROTECT_DESC + '：ダッシュボード').setWarningOnly(true);
}

function dashSection_(sh, row, ncol, title) {
  ensureRowsUpTo_(sh, row + 1);
  mergeSet_(sh.getRange(row, 1, 1, ncol), title)
    .setFontSize(12).setFontWeight('bold').setFontColor(COLOR.pinkDeep).setBackground(COLOR.white)
    .setBorder(null, null, true, null, null, null, COLOR.pink, SpreadsheetApp.BorderStyle.SOLID);
  sh.setRowHeight(row, 28);
}

function dashHeader_(sh, row, labels) {
  ensureRowsUpTo_(sh, row);
  const range = sh.getRange(row, 1, 1, labels.length);
  range.setValues([labels]);
  const n = labels.filter(function (l) { return l !== ''; }).length;
  headerStyle_(sh.getRange(row, 1, 1, n), false);
}

function dashListFormat_(sh, row, n, ncol, dateTime) {
  ensureRowsUpTo_(sh, row + n);
  const r = sh.getRange(row, 1, n, ncol);
  r.setBorder(null, null, true, null, null, true, COLOR.line, SpreadsheetApp.BorderStyle.SOLID);
  if (dateTime) {
    sh.getRange(row, 1, n, 1).setNumberFormat(SHORT_DATE_FMT);
    sh.getRange(row, 2, n, 1).setNumberFormat(TIME_FMT).setHorizontalAlignment('center');
  }
  sh.getRange(row, 5, n, 1).setWrap(true);
}

/** 結合してから左上のセルだけに値（または数式）を入れる */
function mergeSet_(range, value, isFormula) {
  range.merge();
  const cell = range.getCell(1, 1);
  if (isFormula) cell.setFormula(value);
  else cell.setValue(value);
  return range;
}

function ensureRowsUpTo_(sh, row) {
  const max = sh.getMaxRows();
  if (max < row + 1) sh.insertRowsAfter(max, row + 1 - max);
}

function headerStyle_(range, auto) {
  range.setBackground(auto ? COLOR.autoHead : COLOR.ink).setFontColor(COLOR.white).setFontWeight('bold')
    .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
}

/** 表示専用シートを空にする（数式・書式・入力規則・結合・条件付き書式・保護） */
function resetSheet_(sh) {
  const full = sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns());
  full.breakApart();
  sh.clear();
  full.clearDataValidations();
  full.clearNote();
  sh.setConditionalFormatRules([]);
  removeOwnProtections_(sh);
  sh.setFrozenRows(0);
  sh.setFrozenColumns(0);
}

function trimColumns_(sh, keep) {
  const max = sh.getMaxColumns();
  if (max > keep) sh.deleteColumns(keep + 1, max - keep);
}

function calendarBaseKey_(ss) {
  const cal = ss.getSheetByName(SHEET.CAL);
  if (cal) {
    const k = toDateKey_(cal.getRange('B2').getValue());
    if (k) return k;
  }
  return todayKey_();
}

// ============================================================
// 動作チェック（一時シートで生成ロジックを検証し、終わったら削除）
// ============================================================

function runSelfTest() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const r = runSelfTestCore_(ss);
  notify_(r.ok ? '動作チェック：すべてOK' : '動作チェック：失敗あり', r.lines.join('\n'));
  return r;
}

function runSelfTestCore_(ss) {
  const settings = readSettings_(ss, { assignIds: true });
  const lines = [];
  let ok = true;
  const check = function (cond, label) {
    lines.push((cond ? '✅ ' : '❌ ') + label);
    if (!cond) ok = false;
  };
  const rules = settings.rules.filter(function (r) { return r.enabled && r.valid; });
  const expected = rules.reduce(function (s, r) { return s + r.days.length * r.times.length; }, 0);
  const monday = addDaysKey_(mondayOf_(todayKey_()), 7);
  lines.push('検証週：' + formatKey_(monday) + ' 〜 ' + formatKey_(addDaysKey_(monday, 6)) + '（開始日の制限なしで計算）');
  lines.push('設定から計算した通常週の投稿枠：' + expected + '件', '');

  const tmp = ss.insertSheet('_動作チェック_' + Utilities.formatDate(new Date(), TZ, 'HHmmss'));
  try {
    ensureColumns_(tmp, POST.count);
    tmp.getRange(1, 1, 1, POST.count).setValues([POST.defs.map(function (d) { return d.h; })]);
    const opts = { sheet: tmp, settings: settings, ignoreStartDate: true, idPrefix: 'T-' };

    const r1 = generateForWeeks_(ss, [monday], opts);
    check(r1.created === expected, '1回目の生成：' + r1.created + '件（期待値 ' + expected + '件）');
    const data = r1.created ? tmp.getRange(2, 1, r1.created, POST.count).getValues() : [];
    const count = {};
    const order = [];
    data.forEach(function (row) {
      const k = row[POST.idx.media - 1] + '／' + row[POST.idx.format - 1] + '／' + row[POST.idx.slot - 1];
      if (!count[k]) order.push(k);
      count[k] = (count[k] || 0) + 1;
    });
    order.sort(function (x, y) {
      const rank = function (k) {
        return rules.findIndex(function (r) { return k === r.media + '／' + r.format + '／' + r.slot; });
      };
      return rank(x) - rank(y);
    });
    order.forEach(function (k) { lines.push('　・' + k + '：' + count[k] + '件'); });
    const isDefault = DEFAULT_RULES.length === rules.length && DEFAULT_RULES.every(function (d) {
      return rules.some(function (r) { return r.id === d[0] && r.days.join() === parseDays_(d[6]).join() && r.times.join() === parseTimes_(d[7]).join(); });
    });
    if (isDefault) check(r1.created === 58, '初期設定の通常週＝縦動画3媒体×各14件＋長尺2件＋X・Threads各7件＝58件');

    const r2 = generateForWeeks_(ss, [monday], opts);
    check(r2.created === 0, '同じ週を再生成：新規 ' + r2.created + '件（重複なし、既存 ' + r2.skippedExisting + '件をスキップ）');

    // 1行目を「延期」にして日付・時刻を変更 → 再生成しても作り直さず、変更も保持
    const movedKey = addDaysKey_(monday, 9);
    tmp.getRange(2, POST.idx.date).setValue(keyToSerial_(movedKey));
    tmp.getRange(2, POST.idx.time).setValue(timeToFraction_('23:45'));
    tmp.getRange(2, POST.idx.status).setValue(POST_STATUS.POSTPONED);
    tmp.getRange(2, POST.idx.body).setValue('手入力した本文');
    const r3 = generateForWeeks_(ss, [monday], opts);
    const after = tmp.getRange(2, 1, 1, POST.count).getValues()[0];
    check(r3.created === 0, '延期・時刻変更した後に再生成：新規 ' + r3.created + '件（作り直さない）');
    check(after[POST.idx.status - 1] === POST_STATUS.POSTPONED && toDateKey_(after[POST.idx.date - 1]) === movedKey &&
      after[POST.idx.body - 1] === '手入力した本文', '延期した行の日付・ステータス・本文が保持されている');
    check(lastDataRow_(tmp, POST) - 1 === expected, '行数が増えていない（' + (lastDataRow_(tmp, POST) - 1) + '行）');

    // 開始日の途中から始まる週
    const startMid = addDaysKey_(monday, 3);
    const plan = planSlots_(rules, [monday], startMid, new Set());
    const expMid = rules.reduce(function (s, r) {
      return s + r.days.filter(function (d) { return d >= 3; }).length * r.times.length;
    }, 0);
    check(plan.slots.length === expMid && plan.slots.every(function (s) { return s.dateKey >= startMid; }),
      '開始日が木曜の週：開始日より前の枠を作らない（' + plan.slots.length + '件）');

    // ルールの時刻変更は既存枠に反映されない（同じキーは作らない）
    const changed = rules.map(function (r) { return Object.assign({}, r, { times: r.times.map(function () { return '07:00'; }) }); });
    const existing = new Set(tmp.getRange(2, POST.idx.key, expected, 1).getValues().map(function (r) { return String(r[0]); }));
    const plan2 = planSlots_(changed, [monday], '', existing);
    check(plan2.slots.length === 0, '設定の時刻を変えても、作成済みの枠は作り直さない');
  } catch (err) {
    check(false, 'エラー：' + (err && err.message ? err.message : err));
  } finally {
    ss.deleteSheet(tmp);
  }
  return { ok: ok, lines: lines };
}

// ============================================================
// 日付・時刻ユーティリティ（'yyyy-MM-dd' 文字列で計算し、タイムゾーンの影響を受けない）
// ============================================================

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}
function todayKey_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
}
function keyToUtc_(key) {
  const p = key.split('-').map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2]);
}
function addDaysKey_(key, n) {
  return new Date(keyToUtc_(key) + n * 86400000).toISOString().slice(0, 10);
}
/** 月曜 = 0 … 日曜 = 6 */
function weekdayIndex_(key) {
  return (new Date(keyToUtc_(key)).getUTCDay() + 6) % 7;
}
function mondayOf_(key) {
  return addDaysKey_(key, -weekdayIndex_(key));
}
/** スプレッドシートの日付シリアル値（1899-12-30 起点） */
function keyToSerial_(key) {
  return Math.round((keyToUtc_(key) - Date.UTC(1899, 11, 30)) / 86400000);
}
function serialToKey_(n) {
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10);
}
function timeToFraction_(hhmm) {
  const p = hhmm.split(':').map(Number);
  return (p[0] * 60 + p[1]) / 1440;
}
function formatKey_(key) {
  if (!key) return '';
  const p = key.split('-');
  return p[0] + '/' + p[1] + '/' + p[2] + '(' + DAY_CHARS[weekdayIndex_(key)] + ')';
}
function isValidKey_(y, m, d) {
  if (!(y > 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
/** Date / シリアル値 / 「2026/12/14」「2026-12-14」「12/14」 → 'yyyy-MM-dd'（読めなければ ''） */
function toDateKey_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  }
  if (typeof v === 'number') return v > 0 ? serialToKey_(v) : '';
  const s = String(v).trim().replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); });
  let m = /^(\d{4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})/.exec(s);
  if (m && isValidKey_(+m[1], +m[2], +m[3])) return m[1] + '-' + pad2_(+m[2]) + '-' + pad2_(+m[3]);
  m = /^(\d{1,2})\s*[\/月]\s*(\d{1,2})/.exec(s);
  if (m) {
    const y = Number(todayKey_().slice(0, 4));
    if (isValidKey_(y, +m[1], +m[2])) return y + '-' + pad2_(+m[1]) + '-' + pad2_(+m[2]);
  }
  return '';
}

// ============================================================
// 共通
// ============================================================

function defineColumns_(defs) {
  const idx = {};
  const letter = {};
  defs.forEach(function (d, i) {
    idx[d.key] = i + 1;
    letter[d.key] = colLetter_(i + 1);
  });
  return { defs: defs, idx: idx, letter: letter, count: defs.length };
}

function colLetter_(n) {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function runMenu_(fn) {
  try {
    fn();
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    notify_('エラー', (err && err.message ? err.message : String(err)) + '\n\n解決しない場合は、メニュー「初期化・書式の再適用」を実行してから再度お試しください。');
  }
}

function notify_(title, message) {
  try {
    const ui = SpreadsheetApp.getUi();
    ui.alert(title, message, ui.ButtonSet.OK);
  } catch (e) {
    try { SpreadsheetApp.getActiveSpreadsheet().toast(message, title, 10); } catch (e2) { /* 表示できない環境 */ }
    console.log(title + '\n' + message);
  }
}

function confirm_(title, message) {
  try {
    const ui = SpreadsheetApp.getUi();
    return ui.alert(title, message, ui.ButtonSet.OK_CANCEL) === ui.Button.OK;
  } catch (e) {
    return true; // UI を出せない実行環境（エディタからの直接実行など）では続行
  }
}
