import { expect, test, type Page } from "@playwright/test";

/**
 * KYRE Guest（/dj）の主要フロー。登場人物はすべて架空。
 * 各テストは新しいブラウザコンテキスト（= 空の IndexedDB）で始まる。
 */

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

async function addGuest(
  page: Page,
  g: {
    name: string;
    gender?: "女性" | "男性";
    ig?: string;
    rating?: string;
    wealth?: string;
    place?: string;
    purposes?: string[];
  },
) {
  await page.goto("/dj/guests");
  if (g.gender === "男性") await page.getByRole("tab", { name: /^男性/ }).click();
  await page.getByRole("button", { name: /を登録$/ }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("名前・呼び名").fill(g.name);
  if (g.ig) await dlg.getByLabel("Instagram ID").fill(g.ig);
  if (g.rating)
    await dlg
      .getByRole("radiogroup", { name: g.gender === "男性" ? "イケメンレベル" : "可愛さレベル" })
      .getByRole("radio", { name: g.rating, exact: true })
      .click();
  if (g.wealth)
    await dlg
      .getByRole("radiogroup", { name: "お金持ち度" })
      .getByRole("radio", { name: g.wealth, exact: true })
      .click();
  if (g.place) await dlg.getByRole("radio", { name: g.place, exact: true }).first().click();
  for (const p of g.purposes ?? []) await dlg.getByRole("button", { name: p, exact: true }).click();
  await dlg.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function createEvent(
  page: Page,
  e: {
    title: string;
    date: string;
    target?: string;
    start?: string;
    end?: string;
    setStart?: string;
    setEnd?: string;
    venue?: string;
    fee?: string;
  },
) {
  await page.goto("/dj");
  await page.getByRole("button", { name: "＋ 予定を作成" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("イベント名").fill(e.title);
  await dlg.getByRole("button", { name: "自分のDJ出演" }).click();
  await dlg.getByRole("button", { name: "クラブ集客" }).click();
  await dlg.getByLabel("開催日").fill(e.date);
  if (e.start) await dlg.getByLabel("開始", { exact: true }).fill(e.start);
  if (e.end) await dlg.getByLabel("終了", { exact: true }).fill(e.end);
  if (e.setStart) await dlg.getByLabel("自分の出演 開始").fill(e.setStart);
  if (e.setEnd) await dlg.getByLabel("出演 終了").fill(e.setEnd);
  if (e.venue) await dlg.getByLabel("会場名").fill(e.venue);
  if (e.fee) await dlg.getByLabel("ゲスト料金").fill(e.fee);
  if (e.target) await dlg.getByLabel("目標人数").fill(e.target);
  await dlg.getByRole("button", { name: "作成する" }).click();
  await expect(page).toHaveURL(/\/dj\/events\//);
  await expect(page.getByRole("heading", { level: 1, name: e.title })).toBeVisible();
}

async function addCandidates(page: Page, names: string[]) {
  await page.getByRole("button", { name: "＋ 候補を追加" }).click();
  const dlg = page.getByRole("dialog");
  for (const n of names) await dlg.getByRole("checkbox", { name: `${n}を選択` }).check();
  await dlg.getByRole("button", { name: /人を候補に追加$/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, name: string) => page.locator(`[data-testid="invitation-row"][data-person="${name}"]`);

test("ゲスト登録・複数条件の絞り込み・検索条件の保存と呼び出し", async ({ page }) => {
  await addGuest(page, {
    name: "架空ミサキ",
    ig: "@Fake_Misaki",
    rating: "5",
    place: "クラブ",
    purposes: ["DJ・クラブ"],
  });
  await addGuest(page, { name: "架空リコ", rating: "3", place: "両方", purposes: ["バー"] });
  await addGuest(page, { name: "架空サラ", place: "バー", purposes: ["DJ・クラブ"] }); // 可愛さ未評価
  await addGuest(page, { name: "架空ダイチ", gender: "男性", rating: "4", wealth: "5", purposes: ["合コン"] });
  await addGuest(page, { name: "架空ショウ", gender: "男性", purposes: ["合コン"] }); // 未評価

  // 同じ Instagram ID（@・大文字小文字違い）は既存の人を案内
  await page.getByRole("tab", { name: /^女性/ }).click();
  await page.getByRole("button", { name: /女性を登録/ }).click();
  await page.getByRole("dialog").getByLabel("名前・呼び名").fill("架空ミサキ");
  await page.getByRole("dialog").getByLabel("Instagram ID").fill("fake_misaki");
  await expect(page.locator('main [role="alert"], [role="dialog"] [role="alert"]')).toContainText("「架空ミサキ」さん");
  await page.getByRole("dialog").getByLabel("Instagram ID").fill("");
  await page.getByRole("button", { name: "登録する" }).click(); // 同名の別人は登録できる
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /^女性/ })).toContainText("4");

  // 好きな場所: クラブ → クラブ＋両方
  await page.getByRole("button", { name: /^絞り込み/ }).click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "クラブ", exact: true }).click();
  await expect(panel.getByRole("button", { name: /件を表示/ })).toHaveText("2件を表示");
  // 可愛さ3以上 AND 用途 DJ・クラブ
  await panel.getByRole("radio", { name: "3以上" }).first().click();
  await panel.getByRole("button", { name: "DJ・クラブ", exact: true }).click();
  await expect(panel.getByRole("button", { name: /件を表示/ })).toHaveText("1件を表示");
  await panel.getByRole("button", { name: /件を表示/ }).click();
  await expect(page.getByRole("button", { name: /架空ミサキ/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /架空リコ/ })).toHaveCount(0);

  // 条件を保存
  await page.getByRole("button", { name: "＋ この条件を保存" }).click();
  await page.getByLabel("検索条件の名前").fill("平日DJ用");
  await page.getByRole("dialog").getByRole("button", { name: "保存" }).click();

  // 条件を個別に外す → 両方のみ
  await page.getByRole("button", { name: "すべてクリア" }).click();
  await page.getByRole("button", { name: /^絞り込み/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "両方", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /件を表示/ })
    .click();
  await expect(page.locator("main li")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /架空リコ/ })).toBeVisible();

  // 保存した条件の呼び出し
  await page.getByRole("button", { name: "☆ 平日DJ用" }).click();
  await expect(page.locator("main li")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /架空ミサキ/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "条件「可愛さ3以上」を外す" })).toBeVisible();

  // 男性: 未評価は最低評価の指定で除外
  await page.getByRole("tab", { name: /^男性/ }).click();
  await page.getByRole("button", { name: "すべてクリア" }).click();
  await expect(page.locator("main li")).toHaveCount(2);
  await page.getByRole("button", { name: /^絞り込み/ }).click();
  await page.getByRole("dialog").getByRole("radio", { name: "1以上" }).first().click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /件を表示/ })
    .click();
  await expect(page.locator("main li")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /架空ダイチ/ })).toBeVisible();

  // 再読み込みしても残る
  await page.reload();
  await page.getByRole("tab", { name: /^男性/ }).click();
  await expect(page.locator("main li")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "☆ 平日DJ用" })).toBeVisible();
});

test("予定への一括追加・重複なし・予定ごとのステータス・集計・コピーで状態が変わらない・日付またぎ", async ({
  page,
}) => {
  await addGuest(page, { name: "架空アヤ", ig: "fake_aya" });
  await addGuest(page, { name: "架空メイ" });
  await addGuest(page, { name: "架空レン", gender: "男性" });

  await createEvent(page, {
    title: "架空ナイト",
    date: "2027-01-15",
    target: "20",
    start: "22:00",
    end: "05:00",
    setStart: "01:00",
    setEnd: "02:30",
    venue: "CLUB FAKE",
    fee: "女性無料",
  });
  await expect(page.getByTestId("set-time")).toHaveText("翌1:00〜翌2:30");
  await expect(page.getByText("2027/1/15(金) 22:00〜翌5:00")).toBeVisible();
  const eventUrl = page.url();

  await addCandidates(page, ["架空アヤ", "架空メイ", "架空レン"]);
  await expect(page.getByTestId("invitation-row")).toHaveCount(3);
  await expect(row(page, "架空アヤ")).toContainText("候補");

  // 再追加: 追加済みは選べず、重複しない
  await page.getByRole("button", { name: "＋ 候補を追加" }).click();
  await expect(page.getByRole("dialog").getByRole("checkbox", { name: "架空アヤを選択" })).toBeDisabled();
  await page.getByRole("dialog").getByRole("button", { name: "閉じる" }).click();
  await expect(page.getByTestId("invitation-row")).toHaveCount(3);

  // 招待文コピーではステータスも最終連絡日も変わらない
  await row(page, "架空アヤ").getByRole("button", { name: "文面コピー" }).click();
  await expect(page.getByRole("status")).toContainText("コピーしました");
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain("【架空ナイト】");
  expect(clip).toContain("会場：CLUB FAKE");
  await expect(row(page, "架空アヤ")).toContainText("候補");
  await expect(row(page, "架空アヤ").getByTestId("contacted-at")).toHaveCount(0);
  await expect(row(page, "架空アヤ").getByRole("link", { name: "Instagram" })).toHaveAttribute(
    "href",
    "https://www.instagram.com/fake_aya/",
  );

  // 本人1人＋同伴2人を確定 → 確定3人・残り17人
  await row(page, "架空アヤ").getByLabel("架空アヤのステータス").selectOption("confirmed");
  await row(page, "架空アヤ").getByRole("button", { name: "架空アヤの同伴予定人数を増やす" }).click();
  await row(page, "架空アヤ").getByRole("button", { name: "架空アヤの同伴予定人数を増やす" }).click();
  await expect(page.getByTestId("tally-confirmed")).toHaveText("3人");
  await expect(page.getByTestId("tally-remaining")).toHaveText("17人");

  // 連絡済みにすると連絡日時が記録される
  await row(page, "架空メイ").getByRole("button", { name: "→ 連絡済みに" }).click();
  await expect(row(page, "架空メイ").getByTestId("contacted-at")).toBeVisible();
  await row(page, "架空レン").getByLabel("架空レンのステータス").selectOption("awaiting");
  await expect(page.getByTestId("tally-awaiting")).toHaveText("1");

  // 同じ人を別の予定に追加して別のステータスを保存
  await createEvent(page, { title: "架空合コン", date: "2027-01-20" });
  await addCandidates(page, ["架空アヤ"]);
  await row(page, "架空アヤ").getByLabel("架空アヤのステータス").selectOption("declined");
  await expect(row(page, "架空アヤ")).toContainText("辞退");

  // 再読み込み後も予定ごとのステータスが保持される
  await page.goto(eventUrl);
  await page.reload();
  await expect(row(page, "架空アヤ")).toContainText("確定");
  await expect(page.getByTestId("tally-confirmed")).toHaveText("3人");

  // 一覧カードに出演時間・確定人数
  await page.goto("/dj");
  const card = page.getByRole("link", { name: /架空ナイト/ });
  await expect(card).toContainText("翌1:00〜翌2:30");
  await expect(card).toContainText("3/20");
  await expect(card).toContainText("あと17人");

  // 名簿: アヤの最終連絡はまだなし（コピーだけでは変わらない）、メイは記録あり
  await page.goto("/dj/guests");
  await expect(page.getByRole("button", { name: /架空アヤ/ })).toContainText("最終連絡 なし");
  await expect(page.getByRole("button", { name: /架空メイ/ })).not.toContainText("最終連絡 なし");
});

test("来場時に実際の同伴人数を確認・入力できる", async ({ page }) => {
  await addGuest(page, { name: "架空ユナ" });
  await createEvent(page, { title: "架空バー会", date: "2027-02-01", target: "5" });
  await addCandidates(page, ["架空ユナ"]);
  await row(page, "架空ユナ").getByRole("button", { name: "架空ユナの同伴予定人数を増やす" }).click();
  await row(page, "架空ユナ").getByRole("button", { name: "架空ユナの同伴予定人数を増やす" }).click();
  await row(page, "架空ユナ").getByLabel("架空ユナのステータス").selectOption("attended");
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("textbox", { name: "同伴来場人数" })).toHaveValue("2");
  await dlg.getByRole("button", { name: "同伴来場人数を減らす" }).click();
  await dlg.getByRole("button", { name: "来場にする" }).click();
  await expect(page.getByTestId("tally-confirmed")).toHaveText("2人");
  await expect(page.getByTestId("tally-attended")).toHaveText("2");
  await expect(page.getByTestId("tally-remaining")).toHaveText("3人");
});

test("JSONのエクスポートと復元・壊れたファイルでは既存データを保持", async ({ page }) => {
  await addGuest(page, { name: "架空バックアップ" });
  await page.goto("/dj/backup");
  await expect(page.getByText("別の端末・別のブラウザとは自動で同期されません")).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "JSONを書き出す" }).click(),
  ]);
  const path = await download.path();
  const fs = await import("node:fs");
  const json = fs.readFileSync(path, "utf8");
  expect(JSON.parse(json).people[0].name).toBe("架空バックアップ");

  // 壊れたファイル
  await page
    .getByTestId("restore-input")
    .setInputFiles({ name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{oops") });
  await expect(page.locator('main [role="alert"], [role="dialog"] [role="alert"]')).toContainText(
    "現在のデータは変更していません",
  );

  // 別のデータで置き換え → 確認 → 置き換わる
  const other = JSON.parse(json);
  other.people[0].name = "架空フクゲン";
  await page
    .getByTestId("restore-input")
    .setInputFiles({ name: "other.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(other)) });
  await expect(page.getByRole("dialog")).toContainText("置き換えます");
  await page.getByRole("button", { name: "置き換える" }).click();
  await page.goto("/dj/guests");
  await expect(page.getByRole("button", { name: /架空フクゲン/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /架空バックアップ/ })).toHaveCount(0);
});

test.describe("デスクトップ幅", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  test("主要操作ができる", async ({ page }) => {
    await addGuest(page, { name: "架空デスク" });
    await createEvent(page, {
      title: "架空PCナイト",
      date: "2027-03-03",
      target: "10",
      setStart: "23:30",
      setEnd: "00:30",
    });
    await expect(page.getByTestId("set-time")).toHaveText("23:30〜翌0:30");
    await addCandidates(page, ["架空デスク"]);
    await row(page, "架空デスク").getByLabel("架空デスクのステータス").selectOption("confirmed");
    await expect(page.getByTestId("tally-remaining")).toHaveText("9人");
  });
});
