import type {
  EventKind,
  Gender,
  InvitationStatus,
  PartnerPref,
  PlacePref,
  Purpose,
  RosterStatus,
  TimeCondition,
  TimeSlot,
  Weekday,
} from "./types";

export const GENDER_LABEL: Record<Gender, string> = { female: "女性", male: "男性" };

export const EVENT_KINDS: EventKind[] = ["dj", "club", "bar", "gokon", "other"];
export const EVENT_KIND_LABEL: Record<EventKind, string> = {
  dj: "自分のDJ出演",
  club: "クラブ集客",
  bar: "バー",
  gokon: "合コン",
  other: "その他",
};
export const EVENT_KIND_SHORT: Record<EventKind, string> = {
  dj: "DJ出演",
  club: "集客",
  bar: "バー",
  gokon: "合コン",
  other: "その他",
};

export const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAY_LABEL: Record<Weekday, string> = { 0: "日", 1: "月", 2: "火", 3: "水", 4: "木", 5: "金", 6: "土" };

export const TIME_SLOTS: TimeSlot[] = ["day", "evening", "night", "late"];
export const TIME_SLOT_LABEL: Record<TimeSlot, string> = { day: "昼", evening: "夕方", night: "夜", late: "深夜" };

export const TIME_CONDITIONS: TimeCondition[] = ["last_train", "late_ok", "unknown"];
export const TIME_CONDITION_LABEL: Record<TimeCondition, string> = {
  last_train: "終電まで",
  late_ok: "深夜OK",
  unknown: "未確認",
};

export const PURPOSES: Purpose[] = ["dj", "bar", "gokon", "other"];
export const PURPOSE_LABEL: Record<Purpose, string> = {
  dj: "DJ・クラブ",
  bar: "バー",
  gokon: "合コン",
  other: "その他",
};

export const ROSTER_STATUSES: RosterStatus[] = ["ok", "unknown", "pause", "avoid"];
export const ROSTER_STATUS_LABEL: Record<RosterStatus, string> = {
  ok: "誘ってOK",
  pause: "しばらく誘わない",
  avoid: "連絡を控える",
  unknown: "未確認",
};
export const ROSTER_STATUS_CLASS: Record<RosterStatus, string> = {
  ok: "border-emerald-400/40 text-emerald-300",
  unknown: "border-zinc-500/50 text-zinc-300",
  pause: "border-amber-400/40 text-amber-300",
  avoid: "border-rose-400/40 text-rose-300",
};

export const PLACE_PREFS: PlacePref[] = ["club", "bar", "both", "unknown"];
export const PLACE_PREF_LABEL: Record<PlacePref, string> = {
  club: "クラブ",
  bar: "バー",
  both: "両方",
  unknown: "未確認",
};

export const PARTNER_PREFS: PartnerPref[] = ["money", "youth", "either", "unknown"];
export const PARTNER_PREF_LABEL: Record<PartnerPref, string> = {
  money: "お金重視",
  youth: "若さ重視",
  either: "どちらでも",
  unknown: "未確認",
};

export const INVITATION_STATUSES: InvitationStatus[] = [
  "candidate",
  "not_contacted",
  "contacted",
  "awaiting",
  "confirmed",
  "declined",
  "attended",
  "absent",
];

export const INVITATION_STATUS_LABEL: Record<InvitationStatus, string> = {
  candidate: "候補",
  not_contacted: "未連絡",
  contacted: "連絡済み",
  awaiting: "返事待ち",
  confirmed: "確定",
  declined: "辞退",
  attended: "来場",
  absent: "欠席",
};

/** ステータスは色と記号・文字の両方で区別する */
export const INVITATION_STATUS_ICON: Record<InvitationStatus, string> = {
  candidate: "○",
  not_contacted: "!",
  contacted: "→",
  awaiting: "…",
  confirmed: "✓",
  declined: "×",
  attended: "★",
  absent: "−",
};

export const INVITATION_STATUS_CLASS: Record<InvitationStatus, string> = {
  candidate: "bg-zinc-700/60 text-zinc-200 border-zinc-500/60",
  not_contacted: "bg-orange-500/20 text-orange-200 border-orange-400/70",
  contacted: "bg-sky-500/15 text-sky-200 border-sky-400/50",
  awaiting: "bg-violet-500/20 text-violet-200 border-violet-400/60",
  confirmed: "bg-emerald-500/20 text-emerald-200 border-emerald-400/70",
  declined: "bg-rose-950/60 text-rose-300/80 border-rose-800/70",
  attended: "bg-gold/25 text-gold-light border-gold/80",
  absent: "bg-zinc-900 text-zinc-500 border-zinc-700",
};
