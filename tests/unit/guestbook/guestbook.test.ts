import { describe, expect, it } from "vitest";
import { buildBackup, parseBackup } from "@/lib/guestbook/backup";
import {
  deadlineState,
  eventEndsAt,
  formatRange,
  isoInTokyo,
  resolveEventRange,
  resolveSet,
  todayInTokyo,
  tokyoLocalToIso,
} from "@/lib/guestbook/datetime";
import { applyStatus, buildInviteText, newEvent, parseCount, tally } from "@/lib/guestbook/events";
import {
  describeFilters,
  emptyFilters,
  eventCandidateFilters,
  findInstagramDuplicate,
  instagramKey,
  instagramUrl,
  lastContactOf,
  newPerson,
  parseAreas,
  searchPeople,
} from "@/lib/guestbook/people";
import type { EventItem, Invitation, Person, SearchFilters } from "@/lib/guestbook/types";

const NOW = "2026-12-01T00:00:00.000Z";
let seq = 0;
function person(patch: Partial<Person>): Person {
  return { ...newPerson(patch.gender ?? "female", NOW, `p${++seq}`), ...patch };
}
function event(patch: Partial<EventItem> = {}): EventItem {
  return { ...newEvent(NOW, `e${++seq}`, "2026-12-05"), title: "テストナイト", kinds: ["dj"], ...patch };
}
function inv(patch: Partial<Invitation>): Invitation {
  return {
    id: `i${++seq}`,
    eventId: "e",
    personId: "p",
    status: "candidate",
    contactedAt: null,
    plannedCompanions: null,
    actualCompanions: null,
    memo: "",
    createdAt: NOW,
    updatedAt: NOW,
    ...patch,
  };
}
const f = (patch: Partial<SearchFilters>): SearchFilters => ({ ...emptyFilters(), ...patch });
const names = (list: Person[]) => list.map((p) => p.name).sort();

describe("検索", () => {
  const people = [
    person({
      name: "架空アオイ",
      gender: "female",
      cuteness: 5,
      placePref: "club",
      partnerPref: "money",
      purposes: ["dj"],
      weekdays: [5, 6],
      areas: ["渋谷"],
      rosterStatus: "ok",
      instagram: "aoi_fake",
      referrer: "ミナト",
    }),
    person({
      name: "架空ハル",
      gender: "female",
      cuteness: 3,
      placePref: "both",
      partnerPref: "either",
      purposes: ["bar", "gokon"],
      weekdays: [3],
      areas: ["恵比寿"],
      rosterStatus: "ok",
    }),
    person({
      name: "架空ユイ",
      gender: "female",
      cuteness: null,
      placePref: "bar",
      partnerPref: "unknown",
      purposes: ["gokon"],
      rosterStatus: "pause",
    }),
    person({
      name: "架空ナナ",
      gender: "female",
      cuteness: 4,
      placePref: "unknown",
      partnerPref: "youth",
      rosterStatus: "avoid",
    }),
    person({
      name: "架空タクミ",
      gender: "male",
      looks: 4,
      wealth: 5,
      purposes: ["gokon"],
      weekdays: [5],
      rosterStatus: "unknown",
    }),
    person({ name: "架空ケン", gender: "male", looks: null, wealth: 2, purposes: ["dj"], rosterStatus: "ok" }),
  ];

  it("好きな場所: クラブは両方も含み、両方のみは両方だけ", () => {
    expect(names(searchPeople(people, f({ placePrefs: ["club"] })))).toEqual(["架空アオイ", "架空ハル"]);
    expect(names(searchPeople(people, f({ placePrefs: ["bar"] })))).toEqual(["架空ハル", "架空ユイ"]);
    expect(names(searchPeople(people, f({ placePrefs: ["both"] })))).toEqual(["架空ハル"]);
    expect(names(searchPeople(people, f({ placePrefs: ["unknown"] })))).toEqual(["架空ナナ"]);
  });

  it("未確認とどちらでもは別の値", () => {
    expect(names(searchPeople(people, f({ partnerPrefs: ["either"] })))).toEqual(["架空ハル"]);
    expect(names(searchPeople(people, f({ partnerPrefs: ["unknown"] })))).toEqual(["架空ユイ"]);
  });

  it("評価の最低値を指定すると未評価は除外", () => {
    expect(names(searchPeople(people, f({ genders: ["female"], minLooks: 3 })))).toEqual([
      "架空アオイ",
      "架空ナナ",
      "架空ハル",
    ]);
    expect(names(searchPeople(people, f({ genders: ["male"], minLooks: 1 })))).toEqual(["架空タクミ"]);
    expect(names(searchPeople(people, f({ minWealth: 3 })))).toEqual(["架空タクミ"]);
  });

  it("別項目はAND・同じ項目内はOR", () => {
    expect(names(searchPeople(people, f({ purposes: ["dj", "bar"] })))).toEqual(["架空アオイ", "架空ケン", "架空ハル"]);
    expect(names(searchPeople(people, f({ purposes: ["gokon"], weekdays: [5, 3] })))).toEqual([
      "架空タクミ",
      "架空ハル",
    ]);
    expect(names(searchPeople(people, f({ genders: ["female"], purposes: ["gokon"], weekdays: [5, 3] })))).toEqual([
      "架空ハル",
    ]);
  });

  it("キーワードは名前・Instagram（@と大小文字無視）・紹介者", () => {
    expect(names(searchPeople(people, f({ keyword: "@AOI" })))).toEqual(["架空アオイ"]);
    expect(names(searchPeople(people, f({ keyword: "ミナト" })))).toEqual(["架空アオイ"]);
    expect(names(searchPeople(people, f({ keyword: "ケン" })))).toEqual(["架空ケン"]);
  });

  it("予定の候補検索は初期状態で「しばらく誘わない」「連絡を控える」を除外", () => {
    const r = names(searchPeople(people, eventCandidateFilters()));
    expect(r).not.toContain("架空ユイ");
    expect(r).not.toContain("架空ナナ");
    expect(r).toHaveLength(4);
  });

  it("エリアと名簿ステータス", () => {
    expect(names(searchPeople(people, f({ areas: ["渋谷", "恵比寿"] })))).toEqual(["架空アオイ", "架空ハル"]);
    expect(names(searchPeople(people, f({ rosterStatuses: ["pause", "avoid"] })))).toEqual(["架空ナナ", "架空ユイ"]);
  });

  it("条件チップを個別に外せる", () => {
    const filters = f({ purposes: ["dj", "bar"], minLooks: 3 });
    const chips = describeFilters(filters, { includeGender: true });
    expect(chips.map((c) => c.label)).toEqual(["見た目評価3以上", "用途:DJ・クラブ", "用途:バー"]);
    expect(chips[1].remove(filters).purposes).toEqual(["bar"]);
  });
});

describe("Instagram", () => {
  it("先頭の@と大文字小文字を無視して重複を検出、同名の別人は許可", () => {
    const a = person({ name: "架空A", instagram: "Night_Owl" });
    const b = person({ name: "架空A", instagram: "" });
    expect(instagramKey("@@night_owl ")).toBe("night_owl");
    expect(findInstagramDuplicate([a, b], "@NIGHT_OWL")?.id).toBe(a.id);
    expect(findInstagramDuplicate([a, b], "night_owl", a.id)).toBeNull();
    expect(findInstagramDuplicate([a, b], "")).toBeNull();
    expect(instagramKey("https://www.instagram.com/Night_Owl/?hl=ja")).toBe("night_owl");
    expect(instagramUrl("@Night_Owl")).toBe("https://www.instagram.com/Night_Owl/");
    expect(instagramUrl("bad id!")).toBeNull();
  });
  it("エリア入力の分割", () => {
    expect(parseAreas("渋谷、六本木 渋谷,恵比寿")).toEqual(["渋谷", "六本木", "恵比寿"]);
  });
});

describe("人数集計", () => {
  it("目標20人に本人1人＋同伴2人を確定すると確定3人・残り17人", () => {
    const t = tally([inv({ status: "confirmed", plannedCompanions: 2 })], 20);
    expect(t.confirmed).toBe(3);
    expect(t.remaining).toBe(17);
  });
  it("来場で実同伴を記録したらそちらを採用、未入力は0人", () => {
    const list = [
      inv({ status: "attended", plannedCompanions: 3, actualCompanions: 1 }),
      inv({ status: "attended", plannedCompanions: 2, actualCompanions: null }),
      inv({ status: "confirmed", plannedCompanions: null }),
      inv({ status: "awaiting", plannedCompanions: 5 }),
      inv({ status: "awaiting" }),
      inv({ status: "declined", plannedCompanions: 4 }),
    ];
    const t = tally(list, 5);
    expect(t.confirmed).toBe(2 + 3 + 1);
    expect(t.attended).toBe(2 + 1);
    expect(t.awaiting).toBe(2);
    expect(t.remaining).toBe(0);
  });
  it("目標未設定なら残りは null", () => {
    expect(tally([], null).remaining).toBeNull();
  });
  it("同伴人数は0以上の整数のみ", () => {
    expect(parseCount("2")).toEqual({ ok: true, value: 2 });
    expect(parseCount("")).toEqual({ ok: true, value: null });
    expect(parseCount("２")).toEqual({ ok: true, value: 2 });
    expect(parseCount("-1").ok).toBe(false);
    expect(parseCount("1.5").ok).toBe(false);
  });
});

describe("ステータスと連絡日時", () => {
  it("連絡済みに変更したときだけ連絡日時を記録し、既存の日時は上書きしない", () => {
    const base = inv({});
    expect(applyStatus(base, "not_contacted", NOW).contactedAt).toBeNull();
    expect(applyStatus(base, "awaiting", NOW).contactedAt).toBeNull();
    const c = applyStatus(base, "contacted", NOW);
    expect(c.contactedAt).toBe(NOW);
    expect(applyStatus({ ...c, status: "awaiting" }, "contacted", "2027-01-01T00:00:00Z").contactedAt).toBe(NOW);
  });
  it("最終連絡日は各予定の直近の連絡日と手入力の新しい方", () => {
    const p = person({ lastContactManual: "2026-11-01" });
    const invs = [
      inv({ personId: p.id, contactedAt: "2026-11-20T12:00:00.000Z" }),
      inv({ personId: p.id, contactedAt: "2026-11-10T12:00:00.000Z" }),
      inv({ personId: "other", contactedAt: "2026-11-30T12:00:00.000Z" }),
    ];
    expect(lastContactOf(p, invs)).toBe("2026-11-20T12:00:00.000Z");
    expect(lastContactOf({ ...p, lastContactManual: "2026-11-25" }, invs)).toBe("2026-11-24T15:00:00.000Z");
    expect(lastContactOf(person({}), [])).toBeNull();
  });
});

describe("日付またぎ（日本時間）", () => {
  it("開始22:00・終了5:00は翌5:00、出演1:00〜2:30は翌日", () => {
    const e = event({ date: "2026-12-05", startTime: "22:00", endTime: "05:00", setStart: "01:00", setEnd: "02:30" });
    const r = resolveEventRange(e);
    expect(formatRange(r.start, r.end)).toBe("22:00〜翌5:00");
    const s = resolveSet(e);
    expect(formatRange(s.start, s.end)).toBe("翌1:00〜翌2:30");
    expect(s.start?.date).toBe("2026-12-06");
    expect(new Date(s.start!.epoch).toISOString()).toBe("2026-12-05T16:00:00.000Z");
  });
  it("開始時刻なしでも出演23:30〜0:30を日付またぎとして扱う", () => {
    const s = resolveSet(event({ setStart: "23:30", setEnd: "00:30" }));
    expect(formatRange(s.start, s.end)).toBe("23:30〜翌0:30");
  });
  it("終了時刻がない予定は翌朝6時まで「これから」", () => {
    const e = event({ date: "2026-12-05" });
    expect(new Date(eventEndsAt(e)).toISOString()).toBe("2026-12-05T21:00:00.000Z");
  });
  it("日本時間の変換", () => {
    expect(todayInTokyo(Date.parse("2026-12-04T15:30:00Z"))).toBe("2026-12-05");
    expect(isoInTokyo(Date.parse("2026-12-04T15:30:00Z"))).toBe("2026-12-05T00:30");
    expect(tokyoLocalToIso("2026-12-05T00:30")).toBe("2026-12-04T15:30:00.000Z");
  });
  it("声かけ期限", () => {
    expect(deadlineState("2026-12-05", "2026-12-03")).toEqual({ level: "soon", days: 2 });
    expect(deadlineState("2026-12-01", "2026-12-03")?.level).toBe("over");
    expect(deadlineState("", "2026-12-03")).toBeNull();
  });
});

describe("招待文", () => {
  it("空欄は省き、評価やメモは含めない", () => {
    const e = event({
      title: "架空ナイト",
      startTime: "22:00",
      endTime: "05:00",
      venue: "CLUB FAKE",
      guestFee: "女性無料",
      memo: "秘密のメモ",
    });
    const text = buildInviteText(e);
    expect(text).toContain("【架空ナイト】");
    expect(text).toContain("日時：12/5(土) 22:00〜翌5:00");
    expect(text).toContain("会場：CLUB FAKE");
    expect(text).toContain("ゲスト料金：女性無料");
    expect(text).not.toContain("入場方法");
    expect(text).not.toContain("場所：");
    expect(text).not.toContain("秘密");
  });
});

describe("バックアップ", () => {
  const p = person({ name: "架空バック" });
  const e = event({});
  const data = {
    people: [p],
    events: [e],
    invitations: [inv({ personId: p.id, eventId: e.id }), inv({ personId: "missing", eventId: e.id })],
    savedSearches: [{ id: "s1", name: "平日DJ用", filters: f({ purposes: ["dj"] }), createdAt: NOW }],
  };
  it("往復できる（存在しない参照は除外して警告）", () => {
    const r = parseBackup(JSON.stringify(buildBackup(data, NOW)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.people).toHaveLength(1);
    expect(r.data.invitations).toHaveLength(1);
    expect(r.data.savedSearches[0].name).toBe("平日DJ用");
    expect(r.warnings.length).toBe(1);
  });
  it("壊れたファイル・別形式は拒否", () => {
    expect(parseBackup("{broken").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: "other" })).ok).toBe(false);
    const bad = buildBackup(data, NOW) as unknown as { people: { gender: string }[] };
    bad.people[0].gender = "x";
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
  });
});
