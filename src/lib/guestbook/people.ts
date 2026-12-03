import {
  GENDER_LABEL,
  PARTNER_PREF_LABEL,
  PLACE_PREF_LABEL,
  PURPOSE_LABEL,
  ROSTER_STATUS_LABEL,
  TIME_CONDITION_LABEL,
  TIME_SLOT_LABEL,
  WEEKDAY_LABEL,
} from "./labels";
import type { Gender, Invitation, Person, SearchFilters } from "./types";

/** Instagram ID の比較用キー。前後の空白・先頭の @・URL を取り除き、小文字にする */
export function instagramKey(raw: string): string {
  let s = raw.trim();
  const url = /instagram\.com\/([^/?#\s]+)/i.exec(s);
  if (url) s = url[1];
  return s.replace(/^@+/, "").trim().toLowerCase();
}

/** 保存用の表記（@ と URL を除き、大文字小文字は保持） */
export function cleanInstagram(raw: string): string {
  let s = raw.trim();
  const url = /instagram\.com\/([^/?#\s]+)/i.exec(s);
  if (url) s = url[1];
  return s.replace(/^@+/, "").trim();
}

export function instagramUrl(id: string): string | null {
  const key = cleanInstagram(id);
  if (!key || !/^[A-Za-z0-9._]+$/.test(key)) return null;
  return `https://www.instagram.com/${encodeURIComponent(key)}/`;
}

/** 同じ Instagram ID を持つ別の人物を探す */
export function findInstagramDuplicate(people: Person[], instagram: string, exceptId?: string): Person | null {
  const key = instagramKey(instagram);
  if (!key) return null;
  return people.find((p) => p.id !== exceptId && instagramKey(p.instagram) === key) ?? null;
}

export function newPerson(gender: Gender, now: string, id: string): Person {
  return {
    id,
    gender,
    name: "",
    instagram: "",
    otherContact: "",
    referrer: "",
    pairWith: "",
    memo: "",
    weekdays: [],
    timeSlots: [],
    areas: [],
    timeCondition: "unknown",
    purposes: [],
    usualCompanions: null,
    rosterStatus: "unknown",
    lastContactManual: null,
    cuteness: null,
    placePref: "unknown",
    partnerPref: "unknown",
    looks: null,
    wealth: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** 見た目評価（女性=可愛さ、男性=イケメン） */
export function looksOf(p: Person): number | null {
  return p.gender === "female" ? p.cuteness : p.looks;
}

export function emptyFilters(): SearchFilters {
  return {
    keyword: "",
    genders: [],
    minLooks: null,
    minWealth: null,
    placePrefs: [],
    partnerPrefs: [],
    purposes: [],
    weekdays: [],
    timeSlots: [],
    timeConditions: [],
    areas: [],
    rosterStatuses: [],
  };
}

/** 予定の候補検索の初期条件:「しばらく誘わない」「連絡を控える」を除外 */
export function eventCandidateFilters(): SearchFilters {
  return { ...emptyFilters(), rosterStatuses: ["ok", "unknown"] };
}

function normalizeText(s: string): string {
  return s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

function anyOf<T>(selected: T[], values: T[]): boolean {
  return selected.length === 0 || selected.some((v) => values.includes(v));
}

/**
 * 条件に合うか。別項目の条件は AND、同じ項目内の複数の値は OR。
 * 女性専用・男性専用の条件を指定した場合、もう一方の性別は該当しない。
 */
export function matchesFilters(p: Person, f: SearchFilters): boolean {
  if (f.keyword.trim()) {
    const words = f.keyword
      .split(/[\s　]+/)
      .map(normalizeText)
      .filter(Boolean);
    const hay = [p.name, p.instagram, p.referrer].map(normalizeText).join("\n");
    const hayIg = instagramKey(p.instagram);
    for (const w of words) {
      const wIg = w.replace(/^@+/, "");
      if (!hay.includes(w) && !(wIg && hayIg.includes(wIg))) return false;
    }
  }
  if (f.genders.length > 0 && !f.genders.includes(p.gender)) return false;
  if (f.minLooks != null) {
    const v = looksOf(p);
    if (v == null || v < f.minLooks) return false;
  }
  if (f.minWealth != null) {
    if (p.gender !== "male" || p.wealth == null || p.wealth < f.minWealth) return false;
  }
  if (f.placePrefs.length > 0) {
    if (p.gender !== "female") return false;
    const ok = f.placePrefs.some((sel) => {
      if (sel === "club") return p.placePref === "club" || p.placePref === "both";
      if (sel === "bar") return p.placePref === "bar" || p.placePref === "both";
      return p.placePref === sel;
    });
    if (!ok) return false;
  }
  if (f.partnerPrefs.length > 0) {
    if (p.gender !== "female" || !f.partnerPrefs.includes(p.partnerPref)) return false;
  }
  if (!anyOf(f.purposes, p.purposes)) return false;
  if (!anyOf(f.weekdays, p.weekdays)) return false;
  if (!anyOf(f.timeSlots, p.timeSlots)) return false;
  if (f.timeConditions.length > 0 && !f.timeConditions.includes(p.timeCondition)) return false;
  if (f.areas.length > 0) {
    const mine = p.areas.map(normalizeText);
    if (!f.areas.some((a) => mine.includes(normalizeText(a)))) return false;
  }
  if (f.rosterStatuses.length > 0 && !f.rosterStatuses.includes(p.rosterStatus)) return false;
  return true;
}

export function searchPeople(people: Person[], f: SearchFilters): Person[] {
  return people.filter((p) => matchesFilters(p, f)).sort(comparePeople);
}

export function comparePeople(a: Person, b: Person): number {
  return a.name.localeCompare(b.name, "ja") || a.createdAt.localeCompare(b.createdAt);
}

/** 適用中の条件の数（キーワードを除く） */
export function countActiveFilters(f: SearchFilters): number {
  return (
    (f.minLooks != null ? 1 : 0) +
    (f.minWealth != null ? 1 : 0) +
    f.genders.length +
    f.placePrefs.length +
    f.partnerPrefs.length +
    f.purposes.length +
    f.weekdays.length +
    f.timeSlots.length +
    f.timeConditions.length +
    f.areas.length +
    f.rosterStatuses.length
  );
}

/** 最終連絡日: 手入力の日付と、各予定で記録した連絡日時のうち最も新しいもの（ISO） */
export function lastContactOf(person: Person, invitations: Invitation[]): string | null {
  let best: string | null = null;
  let bestMs = -Infinity;
  for (const inv of invitations) {
    if (inv.personId !== person.id || !inv.contactedAt) continue;
    const ms = Date.parse(inv.contactedAt);
    if (ms > bestMs) {
      bestMs = ms;
      best = inv.contactedAt;
    }
  }
  if (person.lastContactManual) {
    // 手入力は日付のみ。日本時間のその日 0:00 として比較する
    const ms = Date.parse(`${person.lastContactManual}T00:00:00+09:00`);
    if (!Number.isNaN(ms) && ms > bestMs) {
      best = new Date(ms).toISOString();
    }
  }
  return best;
}

/** エリア入力（読点・カンマ・スペース区切り）を配列にする */
export function parseAreas(input: string): string[] {
  const out: string[] = [];
  for (const raw of input.split(/[、,，\s　/／]+/)) {
    const a = raw.trim();
    if (a && !out.includes(a)) out.push(a);
  }
  return out;
}

export interface FilterChip {
  key: string;
  label: string;
  remove: (f: SearchFilters) => SearchFilters;
}

const without = <T>(arr: T[], v: T) => arr.filter((x) => x !== v);

/** 適用中の条件を、個別に外せるチップとして列挙する */
export function describeFilters(f: SearchFilters, opts: { includeGender: boolean }): FilterChip[] {
  const chips: FilterChip[] = [];
  if (f.keyword.trim())
    chips.push({ key: "kw", label: `「${f.keyword.trim()}」`, remove: (x) => ({ ...x, keyword: "" }) });
  if (opts.includeGender)
    for (const g of f.genders)
      chips.push({ key: `g-${g}`, label: GENDER_LABEL[g], remove: (x) => ({ ...x, genders: without(x.genders, g) }) });
  if (f.minLooks != null)
    chips.push({
      key: "looks",
      label: `${f.genders.length === 1 ? (f.genders[0] === "female" ? "可愛さ" : "イケメン") : "見た目評価"}${f.minLooks}以上`,
      remove: (x) => ({ ...x, minLooks: null }),
    });
  if (f.minWealth != null)
    chips.push({ key: "wealth", label: `お金持ち度${f.minWealth}以上`, remove: (x) => ({ ...x, minWealth: null }) });
  for (const v of f.placePrefs)
    chips.push({
      key: `pl-${v}`,
      label: `好きな場所:${PLACE_PREF_LABEL[v]}`,
      remove: (x) => ({ ...x, placePrefs: without(x.placePrefs, v) }),
    });
  for (const v of f.partnerPrefs)
    chips.push({
      key: `pp-${v}`,
      label: `優先:${PARTNER_PREF_LABEL[v]}`,
      remove: (x) => ({ ...x, partnerPrefs: without(x.partnerPrefs, v) }),
    });
  for (const v of f.purposes)
    chips.push({
      key: `pu-${v}`,
      label: `用途:${PURPOSE_LABEL[v]}`,
      remove: (x) => ({ ...x, purposes: without(x.purposes, v) }),
    });
  for (const v of f.weekdays)
    chips.push({
      key: `wd-${v}`,
      label: `${WEEKDAY_LABEL[v]}曜`,
      remove: (x) => ({ ...x, weekdays: without(x.weekdays, v) }),
    });
  for (const v of f.timeSlots)
    chips.push({
      key: `ts-${v}`,
      label: `時間帯:${TIME_SLOT_LABEL[v]}`,
      remove: (x) => ({ ...x, timeSlots: without(x.timeSlots, v) }),
    });
  for (const v of f.timeConditions)
    chips.push({
      key: `tc-${v}`,
      label: `時間:${TIME_CONDITION_LABEL[v]}`,
      remove: (x) => ({ ...x, timeConditions: without(x.timeConditions, v) }),
    });
  for (const v of f.areas)
    chips.push({ key: `ar-${v}`, label: `エリア:${v}`, remove: (x) => ({ ...x, areas: without(x.areas, v) }) });
  for (const v of f.rosterStatuses)
    chips.push({
      key: `rs-${v}`,
      label: `名簿:${ROSTER_STATUS_LABEL[v]}`,
      remove: (x) => ({ ...x, rosterStatuses: without(x.rosterStatuses, v) }),
    });
  return chips;
}
