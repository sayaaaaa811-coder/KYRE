/**
 * 予定の日時を日本時間で扱うユーティリティ。
 * 予定は「開催日 + 時刻(HH:mm)」で保存し、深夜帯（日付またぎ）は次の規則で翌日扱いにする。
 * - 開始時刻がある場合: 開始時刻より前の時刻は翌日
 * - 開始時刻がない場合: 06:00 より前の時刻は翌日（深夜の出演を想定）
 * - 出演終了が出演開始より前なら、出演開始の翌日
 */
import { addDays, isValidIsoDate, isValidTimeOfDay, zonedToEpoch } from "@/lib/time";
import type { EventItem } from "./types";

export const TOKYO = "Asia/Tokyo";
const WEEKDAY_JA = ["日", "月", "火", "水", "木", "金", "土"];
const DAY_BOUNDARY = "06:00";

export interface ResolvedTime {
  /** 実際の暦日（日本時間） */
  date: string;
  time: string;
  /** 開催日の翌日か */
  nextDay: boolean;
  epoch: number;
}

function cmp(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 開催日を基準に、時刻を実際の日時へ解決する */
export function resolveEventTime(event: Pick<EventItem, "date" | "startTime">, time: string): ResolvedTime | null {
  if (!time || !isValidTimeOfDay(time) || !isValidIsoDate(event.date)) return null;
  const anchor = event.startTime && isValidTimeOfDay(event.startTime) ? event.startTime : DAY_BOUNDARY;
  const nextDay = cmp(time, anchor) < 0;
  const date = nextDay ? addDays(event.date, 1) : event.date;
  return { date, time, nextDay, epoch: zonedToEpoch(date, time, TOKYO) };
}

/** 出演時間（終了が開始より前なら開始の翌日） */
export function resolveSet(event: Pick<EventItem, "date" | "startTime" | "setStart" | "setEnd">) {
  const start = resolveEventTime(event, event.setStart);
  let end = resolveEventTime(event, event.setEnd);
  if (start && end && end.epoch <= start.epoch) {
    const date = addDays(end.date, 1);
    end = { date, time: end.time, nextDay: date !== event.date, epoch: zonedToEpoch(date, end.time, TOKYO) };
  }
  return { start, end };
}

/** 予定の開始・終了（終了が開始以前なら翌日） */
export function resolveEventRange(event: Pick<EventItem, "date" | "startTime" | "endTime">) {
  const start = resolveEventTime(event, event.startTime);
  let end = resolveEventTime(event, event.endTime);
  if (start && end && end.epoch <= start.epoch) {
    const date = addDays(end.date, 1);
    end = { date, time: end.time, nextDay: true, epoch: zonedToEpoch(date, end.time, TOKYO) };
  }
  return { start, end };
}

/** 予定が終わったとみなす時刻。終了時刻がなければ（出演終了、それもなければ）翌日 06:00 */
export function eventEndsAt(event: EventItem): number {
  const { end } = resolveEventRange(event);
  const set = resolveSet(event);
  const candidates = [end?.epoch, set.end?.epoch].filter((v): v is number => typeof v === "number");
  if (candidates.length > 0) return Math.max(...candidates);
  if (!isValidIsoDate(event.date)) return 0;
  return zonedToEpoch(addDays(event.date, 1), DAY_BOUNDARY, TOKYO);
}

export function eventSortKey(event: EventItem): number {
  if (!isValidIsoDate(event.date)) return 0;
  return resolveEventRange(event).start?.epoch ?? zonedToEpoch(event.date, "00:00", TOKYO);
}

/** "12/5(土)" 形式 */
export function formatDateJa(date: string, withYear = false): string {
  if (!isValidIsoDate(date)) return date;
  const [y, m, d] = date.split("-").map(Number);
  const wd = WEEKDAY_JA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${withYear ? `${y}/` : ""}${m}/${d}(${wd})`;
}

export function weekdayOf(date: string): number | null {
  if (!isValidIsoDate(date)) return null;
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "1:30" のように先頭ゼロを外した時刻 */
export function formatTime(time: string): string {
  const [h, m] = time.split(":");
  return `${Number(h)}:${m}`;
}

/** 解決済みの時刻を表示。翌日なら「翌」を付ける（例: 翌1:00） */
export function formatResolved(t: ResolvedTime | null): string {
  if (!t) return "";
  return `${t.nextDay ? "翌" : ""}${formatTime(t.time)}`;
}

/** "22:00〜翌5:00" のような範囲表記。両方空なら空文字 */
export function formatRange(start: ResolvedTime | null, end: ResolvedTime | null): string {
  if (!start && !end) return "";
  return `${formatResolved(start)}〜${formatResolved(end)}`;
}

/** 日本時間の今日 YYYY-MM-DD */
export function todayInTokyo(now: number = Date.now()): string {
  return isoInTokyo(now).slice(0, 10);
}

/** 絶対時刻を日本時間の "YYYY-MM-DDTHH:mm"（datetime-local 用）にする */
export function isoInTokyo(ms: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TOKYO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** datetime-local の値（日本時間）を ISO 文字列にする */
export function tokyoLocalToIso(local: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(local);
  if (!m || !isValidIsoDate(m[1]) || !isValidTimeOfDay(m[2])) return null;
  return new Date(zonedToEpoch(m[1], m[2], TOKYO)).toISOString();
}

/** ISO の日時を "12/5(土) 21:04" で表示 */
export function formatDateTimeJa(iso: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const local = isoInTokyo(ms);
  return `${formatDateJa(local.slice(0, 10))} ${formatTime(local.slice(11, 16))}`;
}

/** 2つの日付の日数差（b - a） */
export function daysBetween(a: string, b: string): number {
  const toUtc = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

export type DeadlineState = { level: "over" | "soon" | "normal"; days: number } | null;

/** 声かけ期限の状態。3日以内なら soon */
export function deadlineState(deadline: string, today: string): DeadlineState {
  if (!deadline || !isValidIsoDate(deadline)) return null;
  const days = daysBetween(today, deadline);
  return { level: days < 0 ? "over" : days <= 3 ? "soon" : "normal", days };
}

export function deadlineLabel(state: DeadlineState): string {
  if (!state) return "";
  if (state.level === "over") return `声かけ期限 ${-state.days}日超過`;
  if (state.days === 0) return "声かけ期限 今日";
  return `声かけ期限 あと${state.days}日`;
}
