import { formatDateJa, formatRange, resolveEventRange } from "./datetime";
import type { EventItem, Invitation, InvitationStatus } from "./types";

export function newEvent(now: string, id: string, date: string): EventItem {
  return {
    id,
    title: "",
    kinds: [],
    date,
    startTime: "",
    endTime: "",
    meetTime: "",
    setStart: "",
    setEnd: "",
    venue: "",
    address: "",
    guestFee: "",
    entryInfo: "",
    inviteDeadline: "",
    targetCount: null,
    memo: "",
    inviteText: null,
    createdAt: now,
    updatedAt: now,
  };
}

export interface Tally {
  /** 「確定」「来場」の本人と同伴（来場で実数を記録していればそちらを採用） */
  confirmed: number;
  /** 「来場」の本人と実際の同伴来場人数 */
  attended: number;
  /** 目標までの残り。目標未設定なら null */
  remaining: number | null;
  /** 返事待ちの人数（本人のみ） */
  awaiting: number;
  byStatus: Record<InvitationStatus, number>;
}

const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function tally(invitations: Invitation[], targetCount: number | null): Tally {
  const byStatus: Record<InvitationStatus, number> = {
    candidate: 0,
    not_contacted: 0,
    contacted: 0,
    awaiting: 0,
    confirmed: 0,
    declined: 0,
    attended: 0,
    absent: 0,
  };
  let confirmed = 0;
  let attended = 0;
  for (const inv of invitations) {
    byStatus[inv.status] += 1;
    if (inv.status === "confirmed") {
      confirmed += 1 + n(inv.plannedCompanions);
    } else if (inv.status === "attended") {
      const companions = inv.actualCompanions != null ? n(inv.actualCompanions) : n(inv.plannedCompanions);
      confirmed += 1 + companions;
      attended += 1 + n(inv.actualCompanions);
    }
  }
  const remaining = targetCount != null && targetCount > 0 ? Math.max(targetCount - confirmed, 0) : null;
  return { confirmed, attended, remaining, awaiting: byStatus.awaiting, byStatus };
}

/**
 * ステータス変更を反映した招待を返す。
 * 連絡日時は「連絡済み」に明示的に変更したときだけ記録する（未記録の場合）。
 */
export function applyStatus(inv: Invitation, status: InvitationStatus, nowIso: string): Invitation {
  const next: Invitation = { ...inv, status, updatedAt: nowIso };
  if (status === "contacted" && !inv.contactedAt) next.contactedAt = nowIso;
  return next;
}

/** 0以上の整数のみ受け付ける。空欄は null（集計では0人） */
export function parseCount(input: string): { ok: true; value: number | null } | { ok: false } {
  const s = input.normalize("NFKC").trim();
  if (s === "") return { ok: true, value: null };
  if (!/^\d+$/.test(s)) return { ok: false };
  const v = Number(s);
  if (!Number.isSafeInteger(v) || v > 9999) return { ok: false };
  return { ok: true, value: v };
}

/** 招待文の自動生成。空欄の項目は省く。評価や個人メモは含めない */
export function buildInviteText(event: EventItem): string {
  const lines: string[] = [];
  if (event.title.trim()) lines.push(`【${event.title.trim()}】`);
  const { start, end } = resolveEventRange(event);
  const range = formatRange(start, end);
  const when = [formatDateJa(event.date), range].filter(Boolean).join(" ");
  if (when) lines.push(`日時：${when}`);
  if (event.venue.trim()) lines.push(`会場：${event.venue.trim()}`);
  if (event.address.trim()) lines.push(`場所：${event.address.trim()}`);
  if (event.guestFee.trim()) lines.push(`ゲスト料金：${event.guestFee.trim()}`);
  if (event.entryInfo.trim()) lines.push(`入場方法：${event.entryInfo.trim()}`);
  lines.push("", "よかったら遊びに来てね！");
  return lines.join("\n");
}

export function inviteTextOf(event: EventItem): string {
  return event.inviteText ?? buildInviteText(event);
}

/** 予定内の絞り込み用グループ */
export const INVITATION_FILTERS: { key: string; label: string; statuses: InvitationStatus[] }[] = [
  { key: "all", label: "すべて", statuses: [] },
  { key: "todo", label: "要連絡", statuses: ["candidate", "not_contacted"] },
  { key: "not_contacted", label: "未連絡", statuses: ["not_contacted"] },
  { key: "candidate", label: "候補", statuses: ["candidate"] },
  { key: "contacted", label: "連絡済み", statuses: ["contacted"] },
  { key: "awaiting", label: "返事待ち", statuses: ["awaiting"] },
  { key: "confirmed", label: "確定", statuses: ["confirmed", "attended"] },
  { key: "declined", label: "辞退・欠席", statuses: ["declined", "absent"] },
];
