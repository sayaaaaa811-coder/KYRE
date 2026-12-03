# KYRE Schedule

LINE などで届いた日程候補を貼り付けると、Google カレンダーの空き状況と照合して、参加できる日時・代替案・返信文を提示する無料 Web アプリ（開発中）。

- 設計書: [docs/README.md](docs/README.md)
- 進捗報告: [Phase 1](docs/progress/phase-1.md) / [Phase 2](docs/progress/phase-2.md) / [Phase 3](docs/progress/phase-3.md) / [Phase 4](docs/progress/phase-4.md) / [Phase 5](docs/progress/phase-5.md)
- セキュリティレビュー: [docs/security-review.md](docs/security-review.md)
- 一般公開ガイド（PR マージ → Vercel → Google 連携）: [docs/setup/public-launch.md](docs/setup/public-launch.md)
- Google カレンダー連携の設定: [docs/setup/google-cloud.md](docs/setup/google-cloud.md)

## 自分のパソコンで動かす手順（初心者向け）

### 1. 準備（最初の 1 回だけ）

1. **Node.js 22 以上**をインストールします。<https://nodejs.org/ja> から「LTS」版をダウンロードしてインストールしてください。
2. ターミナル（Mac は「ターミナル」アプリ、Windows は「PowerShell」）を開き、次を入力して数字が表示されれば OK です。
   ```bash
   node -v
   ```
3. このリポジトリをダウンロードします（Git を使う場合）。
   ```bash
   git clone https://github.com/sayaaaaa811-coder/KYRE.git
   cd KYRE
   git checkout claude/kyre-schedule-dev-nfmsj6
   ```
4. 必要な部品をインストールします（数分かかります）。
   ```bash
   npm install
   ```

### 2. アプリを起動する

```bash
npm run dev
```

ブラウザで <http://localhost:3000> を開きます。終了するときはターミナルで `Ctrl + C` を押します。

- Google カレンダーと連携するには、[設定手順](docs/setup/google-cloud.md) に沿って `.env.local` を作成してください。設定がなくても、デモ用のカレンダーで試せます。

- ダミーカレンダーの状態を変えて試せます（URL の末尾に付けます）
  - `?mock=mixed`（初期値）: 毎日 12:00–13:00、偶数日は 18:30–20:00 が予定あり。7 の倍数の日は終日予定
  - `?mock=all_free`: 予定なし / `?mock=all_busy`: 毎日 9–23 時が予定あり（代替案は時間帯の設定次第で早朝・深夜に出ます）
  - `?mock=all_day`: 全日が終日予定 / `?mock=error`: 予定の取得に失敗

### 3. テストを実行する

```bash
npm run check   # 文法チェック・型チェック・単体テストをまとめて実行
npm run e2e     # 画面操作の自動テスト（初回のみ npx playwright install chromium が必要）
```

---

## KYRE Guest（DJ出演・イベント集客・ゲスト管理）— `/dj`

自分専用の「誰に声をかけるか・誰が来るか・あと何人必要か」を管理するアプリです。同じリポジトリの `/dj` 配下にあります（既存の KYRE Schedule はそのまま `/` で動きます）。

### 起動手順

```bash
npm install
npm run dev
```

ブラウザで <http://localhost:3000/dj> を開きます（スマホで使う場合は同じ Wi-Fi から `http://<パソコンのIPアドレス>:3000/dj`）。本番ビルドで動かす場合は `npm run build && npm start` のあと同じ URL を開きます。

### できること

- **予定**: 作成・編集・削除。種別は複数選択（「自分のDJ出演」＋「クラブ集客」を1つの予定で管理）。開始より前の時刻は翌日扱い（例: 22:00〜5:00 → 「22:00〜翌5:00」、出演 1:00 → 「翌1:00」）。日本時間で表示。一覧は近日順／過去タブ、出演時間・目標・確定人数・未連絡数・声かけ期限（3日以内は強調）を表示
- **予定詳細**: 人数集計（確定／目標まで／返事待ち／実来場）を上部に固定表示、招待文の自動生成・編集・コピー、招待ステータス別の絞り込み、Instagram を開く、ステータス・同伴予定・同伴来場・連絡日時・メモの更新、「＋ 候補を追加」から検索して複数人を一括追加（重複しない）
- **ゲスト**: 女性／男性タブ。名前とリスト区分だけで登録でき、ほかの項目は後から入力。同じ Instagram ID（先頭の @・大文字小文字の違いは無視）は既存の人を案内。同名の別人は登録可
- **検索**: キーワード（名前・Instagram・紹介者）と各条件で絞り込み。別項目は AND、同じ項目内は OR。好きな場所「クラブ」「バー」は「両方」も含む。最低評価を指定すると未評価は除外。条件は名前を付けて保存・呼び出し・削除。予定の候補検索は「しばらく誘わない」「連絡を控える」を初期状態で除外
- **集計ルール**: 確定人数＝「確定」「来場」の本人＋同伴予定（来場で実人数を記録したらそちら）。実来場＝「来場」の本人＋実同伴。残り＝max(目標−確定, 0)。同伴の未入力は0人
- **連絡日時**: 候補追加・Instagram を開く・招待文のコピーではステータスも最終連絡日も変わりません。「連絡済み」に変更したときだけ記録し、詳細から修正できます。名簿の最終連絡日には各予定の直近の連絡日が反映されます

### データの保存について（重要）

- データは**使っているブラウザの中（IndexedDB）だけ**に保存されます。サーバーや外部サービスには送信しません。アカウント登録も不要です
- **別の端末・別のブラウザとは自動で同期されません**
- 画面右上の「バックアップ」から**JSONで書き出し／復元**できます。機種変更・ブラウザ変更の際は、書き出したファイルを新しい環境で復元してください。定期的な書き出しをおすすめします
- 復元時はファイルの形式を検証し、置き換え前に確認を出します。壊れたファイルを選んでも既存データは変更されません
- ブラウザのサイトデータ削除やシークレットモードの終了で、データが消えることがあります
- 初回は空の状態で始まります

### テスト

```bash
npx vitest run tests/unit/guestbook                     # 検索・集計・日付またぎ・バックアップの単体テスト
npx playwright test tests/e2e/dj.spec.ts --project=android  # 画面操作の自動テスト（架空の人物で実行）
```

## よく使うコマンド

| コマンド                | 内容                     |
| ----------------------- | ------------------------ |
| `npm run dev`           | 開発用サーバーを起動     |
| `npm run build`         | 本番用にビルド           |
| `npm test`              | 単体テスト（Vitest）     |
| `npm run test:coverage` | テストの網羅率を表示     |
| `npm run e2e`           | E2E テスト（Playwright） |
| `npm run lint`          | コードの文法チェック     |
| `npm run typecheck`     | 型チェック               |
