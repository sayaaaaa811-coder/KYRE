/**
 * DJ出演・イベント集客・ゲスト管理（KYRE Guest）のデータ型。
 * 人物・予定・招待・保存した検索条件は別々のストアに保存し、招待は personId と eventId で紐づける。
 */

export type Gender = "female" | "male";
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type TimeSlot = "day" | "evening" | "night" | "late";
export type TimeCondition = "unknown" | "last_train" | "late_ok";
export type Purpose = "dj" | "bar" | "gokon" | "other";
export type RosterStatus = "ok" | "pause" | "avoid" | "unknown";
export type PlacePref = "club" | "bar" | "both" | "unknown";
export type PartnerPref = "money" | "youth" | "either" | "unknown";
/** 1〜5。null は未評価 */
export type Rating = 1 | 2 | 3 | 4 | 5 | null;

export interface Person {
  id: string;
  gender: Gender;
  name: string;
  /** 先頭の @ を除いた入力値（表示用に大文字小文字は保持） */
  instagram: string;
  otherContact: string;
  referrer: string;
  /** 誰と一緒に誘いやすいか */
  pairWith: string;
  memo: string;
  weekdays: Weekday[];
  timeSlots: TimeSlot[];
  areas: string[];
  timeCondition: TimeCondition;
  purposes: Purpose[];
  /** 同伴の目安人数 */
  usualCompanions: number | null;
  rosterStatus: RosterStatus;
  /** 手入力の最終連絡日（YYYY-MM-DD）。招待で記録した連絡日時と比べて新しい方を表示する */
  lastContactManual: string | null;
  // 女性のみ
  cuteness: Rating;
  placePref: PlacePref;
  partnerPref: PartnerPref;
  // 男性のみ
  looks: Rating;
  wealth: Rating;
  createdAt: string;
  updatedAt: string;
}

export type EventKind = "dj" | "club" | "bar" | "gokon" | "other";

export interface EventItem {
  id: string;
  title: string;
  /** 1つ以上。自分の出演と集客を兼ねる日は ["dj", "club"] のように複数持てる */
  kinds: EventKind[];
  /** 開催日 YYYY-MM-DD（日本時間） */
  date: string;
  /** 以下の時刻は HH:mm。開始より前の時刻は翌日扱い（深夜帯） */
  startTime: string;
  endTime: string;
  meetTime: string;
  setStart: string;
  setEnd: string;
  venue: string;
  /** 住所または地図リンク */
  address: string;
  guestFee: string;
  entryInfo: string;
  /** 声かけ期限 YYYY-MM-DD */
  inviteDeadline: string;
  targetCount: number | null;
  memo: string;
  /** 編集済みの招待文。null なら自動生成 */
  inviteText: string | null;
  createdAt: string;
  updatedAt: string;
}

export type InvitationStatus =
  "candidate" | "not_contacted" | "contacted" | "awaiting" | "confirmed" | "declined" | "attended" | "absent";

export interface Invitation {
  id: string;
  eventId: string;
  personId: string;
  status: InvitationStatus;
  /** 実際に連絡した日時（ISO 8601） */
  contactedAt: string | null;
  /** 今回の同伴予定人数 */
  plannedCompanions: number | null;
  /** 実際の同伴来場人数 */
  actualCompanions: number | null;
  memo: string;
  createdAt: string;
  updatedAt: string;
}

export interface SearchFilters {
  keyword: string;
  genders: Gender[];
  /** 見た目評価の最低値（女性=可愛さ、男性=イケメン）。指定時は未評価を除外 */
  minLooks: number | null;
  /** お金持ち度の最低値（男性のみ）。指定時は未評価と女性を除外 */
  minWealth: number | null;
  placePrefs: PlacePref[];
  partnerPrefs: PartnerPref[];
  purposes: Purpose[];
  weekdays: Weekday[];
  timeSlots: TimeSlot[];
  timeConditions: TimeCondition[];
  areas: string[];
  rosterStatuses: RosterStatus[];
}

export interface SavedSearch {
  id: string;
  name: string;
  filters: SearchFilters;
  createdAt: string;
}

export interface GuestbookData {
  people: Person[];
  events: EventItem[];
  invitations: Invitation[];
  savedSearches: SavedSearch[];
}
