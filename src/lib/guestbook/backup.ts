import { z } from "zod";
import type { GuestbookData } from "./types";

export const BACKUP_APP = "kyre-guest";
export const BACKUP_VERSION = 1;

const str = z.string().max(20_000);
const shortStr = z.string().max(2_000);
const rating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.null()]);
const count = z.number().int().min(0).max(9999).nullable();
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeStr = z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]);
const iso = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "日時の形式が不正です");

const personSchema = z.object({
  id: z.string().min(1).max(100),
  gender: z.enum(["female", "male"]),
  name: z.string().min(1).max(200),
  instagram: shortStr,
  otherContact: shortStr,
  referrer: shortStr,
  pairWith: shortStr,
  memo: str,
  weekdays: z.array(z.number().int().min(0).max(6)),
  timeSlots: z.array(z.enum(["day", "evening", "night", "late"])),
  areas: z.array(shortStr),
  timeCondition: z.enum(["unknown", "last_train", "late_ok"]),
  purposes: z.array(z.enum(["dj", "bar", "gokon", "other"])),
  usualCompanions: count,
  rosterStatus: z.enum(["ok", "pause", "avoid", "unknown"]),
  lastContactManual: dateStr.nullable(),
  cuteness: rating,
  placePref: z.enum(["club", "bar", "both", "unknown"]),
  partnerPref: z.enum(["money", "youth", "either", "unknown"]),
  looks: rating,
  wealth: rating,
  createdAt: iso,
  updatedAt: iso,
});

const eventSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().min(1).max(500),
  kinds: z.array(z.enum(["dj", "club", "bar", "gokon", "other"])).min(1),
  date: dateStr,
  startTime: timeStr,
  endTime: timeStr,
  meetTime: timeStr,
  setStart: timeStr,
  setEnd: timeStr,
  venue: shortStr,
  address: shortStr,
  guestFee: shortStr,
  entryInfo: str,
  inviteDeadline: z.union([z.literal(""), dateStr]),
  targetCount: count,
  memo: str,
  inviteText: str.nullable(),
  createdAt: iso,
  updatedAt: iso,
});

const invitationSchema = z.object({
  id: z.string().min(1).max(100),
  eventId: z.string().min(1),
  personId: z.string().min(1),
  status: z.enum([
    "candidate",
    "not_contacted",
    "contacted",
    "awaiting",
    "confirmed",
    "declined",
    "attended",
    "absent",
  ]),
  contactedAt: iso.nullable(),
  plannedCompanions: count,
  actualCompanions: count,
  memo: str,
  createdAt: iso,
  updatedAt: iso,
});

const filtersSchema = z.object({
  keyword: shortStr,
  genders: z.array(z.enum(["female", "male"])),
  minLooks: z.number().int().min(1).max(5).nullable(),
  minWealth: z.number().int().min(1).max(5).nullable(),
  placePrefs: z.array(z.enum(["club", "bar", "both", "unknown"])),
  partnerPrefs: z.array(z.enum(["money", "youth", "either", "unknown"])),
  purposes: z.array(z.enum(["dj", "bar", "gokon", "other"])),
  weekdays: z.array(z.number().int().min(0).max(6)),
  timeSlots: z.array(z.enum(["day", "evening", "night", "late"])),
  timeConditions: z.array(z.enum(["unknown", "last_train", "late_ok"])),
  areas: z.array(shortStr),
  rosterStatuses: z.array(z.enum(["ok", "pause", "avoid", "unknown"])),
});

const savedSearchSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(100),
  filters: filtersSchema,
  createdAt: iso,
});

const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.literal(BACKUP_VERSION),
  exportedAt: iso,
  people: z.array(personSchema),
  events: z.array(eventSchema),
  invitations: z.array(invitationSchema),
  savedSearches: z.array(savedSearchSchema),
});

export interface BackupFile extends GuestbookData {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
}

export function buildBackup(data: GuestbookData, nowIso: string): BackupFile {
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: nowIso, ...data };
}

export type ParseResult =
  { ok: true; data: GuestbookData; exportedAt: string; warnings: string[] } | { ok: false; error: string };

/** 復元ファイルを検証する。形式が不正なら何も変更せずエラーを返す */
export function parseBackup(text: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "JSONとして読み込めませんでした。ファイルが壊れている可能性があります。" };
  }
  if (!json || typeof json !== "object" || (json as { app?: unknown }).app !== BACKUP_APP) {
    return { ok: false, error: "このアプリのバックアップファイルではありません。" };
  }
  if ((json as { version?: unknown }).version !== BACKUP_VERSION) {
    return { ok: false, error: "対応していないバージョンのバックアップです。" };
  }
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: `データの形式が正しくありません（${issue.path.join(".") || "全体"}: ${issue.message}）。`,
    };
  }
  const b = parsed.data;
  const warnings: string[] = [];
  const unique = <T extends { id: string }>(items: T[], label: string): T[] => {
    const seen = new Set<string>();
    const out = items.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
    if (out.length !== items.length) warnings.push(`${label}の重複ID ${items.length - out.length}件を除外しました。`);
    return out;
  };
  const people = unique(b.people, "人物") as GuestbookData["people"];
  const events = unique(b.events, "予定");
  const personIds = new Set(people.map((p) => p.id));
  const eventIds = new Set(events.map((e) => e.id));
  const pairs = new Set<string>();
  let orphan = 0;
  let dup = 0;
  const invitations = unique(b.invitations, "招待").filter((inv) => {
    if (!personIds.has(inv.personId) || !eventIds.has(inv.eventId)) {
      orphan++;
      return false;
    }
    const key = `${inv.eventId}\u0000${inv.personId}`;
    if (pairs.has(key)) {
      dup++;
      return false;
    }
    pairs.add(key);
    return true;
  });
  if (orphan) warnings.push(`存在しない人物・予定を参照する招待 ${orphan}件を除外しました。`);
  if (dup) warnings.push(`同じ予定・同じ人物の重複した招待 ${dup}件を除外しました。`);
  return {
    ok: true,
    exportedAt: b.exportedAt,
    warnings,
    data: {
      people,
      events,
      invitations,
      savedSearches: unique(b.savedSearches, "保存した検索条件") as GuestbookData["savedSearches"],
    },
  };
}
