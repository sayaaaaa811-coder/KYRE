"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { EventSheet } from "./EventSheet";
import { useGuestbook } from "./GuestbookProvider";
import { Btn } from "./ui";
import { useNow } from "./useNow";
import {
  deadlineLabel,
  deadlineState,
  eventEndsAt,
  eventSortKey,
  formatDateJa,
  formatRange,
  resolveEventRange,
  resolveSet,
  todayInTokyo,
} from "@/lib/guestbook/datetime";
import { tally } from "@/lib/guestbook/events";
import { EVENT_KIND_SHORT } from "@/lib/guestbook/labels";
import type { EventItem, Invitation } from "@/lib/guestbook/types";

export function EventsView() {
  const { data, ready, loadError } = useGuestbook();
  const router = useRouter();
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [creating, setCreating] = useState(false);

  const now = useNow();
  const { upcoming, past } = useMemo(() => {
    const up: EventItem[] = [];
    const pa: EventItem[] = [];
    for (const e of data.events) (eventEndsAt(e) >= now ? up : pa).push(e);
    up.sort((a, b) => eventSortKey(a) - eventSortKey(b));
    pa.sort((a, b) => eventSortKey(b) - eventSortKey(a));
    return { upcoming: up, past: pa };
  }, [data.events, now]);

  const invByEvent = useMemo(() => {
    const m = new Map<string, Invitation[]>();
    for (const i of data.invitations) {
      const list = m.get(i.eventId);
      if (list) list.push(i);
      else m.set(i.eventId, [i]);
    }
    return m;
  }, [data.invitations]);

  const list = tab === "upcoming" ? upcoming : past;
  const today = todayInTokyo(now);

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-20 -mx-4 space-y-3 border-b border-edge bg-night/95 px-4 pt-3 pb-3 backdrop-blur">
        <h1 className="text-2xl font-bold text-cream">予定</h1>
        <div className="grid grid-cols-2 rounded-xl border border-edge bg-night p-1" role="tablist">
          {(["upcoming", "past"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-10 rounded-lg text-[15px] font-bold ${tab === t ? "bg-gold-light text-night" : "text-dim"}`}
            >
              {t === "upcoming" ? `これから ${upcoming.length}` : `過去 ${past.length}`}
            </button>
          ))}
        </div>
      </div>

      {loadError && (
        <p className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-sm text-rose-200" role="alert">
          データを読み込めませんでした: {loadError}
        </p>
      )}

      {!ready ? (
        <p className="py-10 text-center text-dim">読み込み中…</p>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-edge p-8 text-center text-dim">
          {tab === "upcoming" ? (
            <>
              <p className="text-cream">これからの予定はありません。</p>
              <p className="mt-1 text-sm">「＋ 予定を作成」から、イベント名・種別・開催日だけで作れます。</p>
            </>
          ) : (
            <p>過去の予定はありません。</p>
          )}
        </div>
      ) : (
        <ul className="space-y-3 pb-4">
          {list.map((e) => (
            <li key={e.id}>
              <EventCard event={e} invitations={invByEvent.get(e.id) ?? []} today={today} past={tab === "past"} />
            </li>
          ))}
        </ul>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-4">
        <div className="pointer-events-auto mx-auto flex w-full max-w-3xl justify-end">
          <Btn
            variant="gold"
            className="min-h-13 rounded-2xl px-6 text-base shadow-xl shadow-black/60"
            onClick={() => setCreating(true)}
          >
            ＋ 予定を作成
          </Btn>
        </div>
      </div>

      <EventSheet
        open={creating}
        event={null}
        onClose={() => setCreating(false)}
        onSaved={(e) => router.push(`/dj/events/${e.id}`)}
      />
    </div>
  );
}

function EventCard({
  event,
  invitations,
  today,
  past,
}: {
  event: EventItem;
  invitations: Invitation[];
  today: string;
  past: boolean;
}) {
  const t = tally(invitations, event.targetCount);
  const range = resolveEventRange(event);
  const set = resolveSet(event);
  const dl = past ? null : deadlineState(event.inviteDeadline, today);
  const timeText = formatRange(range.start, range.end);
  const setText = formatRange(set.start, set.end);
  const daysTo = Math.round(
    (Date.parse(`${event.date}T00:00:00+09:00`) - Date.parse(`${today}T00:00:00+09:00`)) / 86_400_000,
  );
  const todo = t.byStatus.not_contacted;

  return (
    <Link
      href={`/dj/events/${event.id}`}
      className={`block rounded-2xl border bg-surface p-4 transition-colors hover:border-gold/60 ${
        daysTo === 0 && !past ? "border-gold-light" : "border-edge"
      } ${past ? "opacity-80" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-gold-light">
            {formatDateJa(event.date)}
            {timeText && <span className="ml-2 font-normal text-dim">{timeText}</span>}
            {!past && daysTo === 0 && (
              <span className="ml-2 rounded bg-gold-light px-1.5 text-xs text-night">今日</span>
            )}
            {!past && daysTo === 1 && <span className="ml-2 text-xs text-cream">明日</span>}
          </p>
          <h2 className="mt-0.5 text-xl leading-snug font-bold break-words text-cream">{event.title}</h2>
          <p className="mt-0.5 flex flex-wrap gap-x-2 text-sm text-dim">
            {event.kinds.map((k) => (
              <span key={k} className={k === "dj" ? "text-gold" : ""}>
                {EVENT_KIND_SHORT[k]}
              </span>
            ))}
            {event.venue && <span className="text-cream">＠{event.venue}</span>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs text-dim">確定</p>
          <p className="text-3xl leading-none font-bold text-cream">
            {t.confirmed}
            {event.targetCount != null && <span className="text-base text-dim">/{event.targetCount}</span>}
          </p>
          {t.remaining != null && (
            <p className={`mt-1 text-xs font-bold ${t.remaining === 0 ? "text-emerald-300" : "text-gold-light"}`}>
              {t.remaining === 0 ? "目標達成" : `あと${t.remaining}人`}
            </p>
          )}
        </div>
      </div>
      {setText && (
        <p className="mt-2 inline-flex items-center gap-2 rounded-lg border border-gold/50 bg-gold/10 px-2.5 py-1 text-base font-bold text-gold-light">
          <span className="text-xs font-normal">出演</span>
          {setText}
        </p>
      )}
      {(todo > 0 || t.awaiting > 0 || dl) && (
        <div className="mt-2 flex flex-wrap gap-2 text-xs font-bold">
          {todo > 0 && (
            <span className="rounded-md border border-orange-400/70 bg-orange-500/20 px-2 py-0.5 text-orange-200">
              ! 未連絡 {todo}
            </span>
          )}
          {t.awaiting > 0 && (
            <span className="rounded-md border border-violet-400/60 bg-violet-500/20 px-2 py-0.5 text-violet-200">
              … 返事待ち {t.awaiting}
            </span>
          )}
          {dl && (
            <span
              className={`rounded-md border px-2 py-0.5 ${
                dl.level === "over"
                  ? "border-rose-400/70 bg-rose-500/20 text-rose-200"
                  : dl.level === "soon"
                    ? "border-amber-300/70 bg-amber-400/20 text-amber-100"
                    : "border-edge text-dim"
              }`}
            >
              ⏰ {deadlineLabel(dl)}
            </span>
          )}
        </div>
      )}
    </Link>
  );
}
