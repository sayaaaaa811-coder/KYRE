"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CandidatePicker } from "./CandidatePicker";
import { EventSheet } from "./EventSheet";
import { useGuestbook } from "./GuestbookProvider";
import { PersonSheet } from "./PersonSheet";
import { Btn, CountStepper, Sheet, StatusBadge, inputClass } from "./ui";
import { useNow } from "./useNow";
import { copyText } from "@/lib/clipboard";
import {
  deadlineLabel,
  deadlineState,
  formatDateJa,
  formatDateTimeJa,
  formatRange,
  formatResolved,
  isoInTokyo,
  resolveEventRange,
  resolveEventTime,
  resolveSet,
  todayInTokyo,
  tokyoLocalToIso,
} from "@/lib/guestbook/datetime";
import { INVITATION_FILTERS, applyStatus, buildInviteText, inviteTextOf, tally } from "@/lib/guestbook/events";
import {
  EVENT_KIND_LABEL,
  INVITATION_STATUSES,
  INVITATION_STATUS_CLASS,
  INVITATION_STATUS_LABEL,
} from "@/lib/guestbook/labels";
import { comparePeople, instagramUrl } from "@/lib/guestbook/people";
import type { EventItem, Invitation, InvitationStatus, Person } from "@/lib/guestbook/types";

const STATUS_ORDER: Record<InvitationStatus, number> = {
  not_contacted: 0,
  candidate: 1,
  contacted: 2,
  awaiting: 3,
  confirmed: 4,
  attended: 5,
  declined: 6,
  absent: 7,
};

function mapUrl(address: string): string {
  const a = address.trim();
  if (/^https?:\/\//i.test(a)) return a;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;
}

export function EventDetail({ id }: { id: string }) {
  const { data, ready } = useGuestbook();
  const router = useRouter();
  const event = data.events.find((e) => e.id === id);
  if (!ready) return <p className="py-10 text-center text-dim">読み込み中…</p>;
  if (!event)
    return (
      <div className="space-y-4 py-10 text-center">
        <p className="text-cream">予定が見つかりません（削除された可能性があります）。</p>
        <Btn variant="outline" onClick={() => router.push("/dj")}>
          予定一覧へ
        </Btn>
      </div>
    );
  return <EventDetailInner event={event} />;
}

function EventDetailInner({ event }: { event: EventItem }) {
  const { data, saveInvitation } = useGuestbook();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [filterKey, setFilterKey] = useState("all");
  const [attendFor, setAttendFor] = useState<Invitation | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);

  const invitations = useMemo(
    () => data.invitations.filter((i) => i.eventId === event.id),
    [data.invitations, event.id],
  );
  const peopleById = useMemo(() => new Map(data.people.map((p) => [p.id, p])), [data.people]);
  const t = tally(invitations, event.targetCount);
  const range = resolveEventRange(event);
  const set = resolveSet(event);
  const meet = resolveEventTime(event, event.meetTime);
  const now = useNow();
  const dl = deadlineState(event.inviteDeadline, todayInTokyo(now));

  const filter = INVITATION_FILTERS.find((f) => f.key === filterKey) ?? INVITATION_FILTERS[0];
  const rows = invitations
    .filter((i) => filter.statuses.length === 0 || filter.statuses.includes(i.status))
    .map((inv) => ({ inv, person: peopleById.get(inv.personId) }))
    .filter((r): r is { inv: Invitation; person: Person } => !!r.person)
    .sort((a, b) => STATUS_ORDER[a.inv.status] - STATUS_ORDER[b.inv.status] || comparePeople(a.person, b.person));

  const countFor = (statuses: InvitationStatus[]) =>
    statuses.length === 0 ? invitations.length : statuses.reduce((s, st) => s + t.byStatus[st], 0);

  const changeStatus = async (inv: Invitation, status: InvitationStatus) => {
    if (status === inv.status) return;
    if (status === "attended") {
      setAttendFor(inv);
      return;
    }
    await saveInvitation(applyStatus(inv, status, new Date().toISOString()));
  };

  const inviteText = inviteTextOf(event);

  return (
    <div className="space-y-4 pb-6">
      <div className="pt-3">
        <Link href="/dj" className="inline-flex min-h-10 items-center text-sm text-dim hover:text-cream">
          ← 予定一覧
        </Link>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-gold-light">
              {formatDateJa(event.date, true)} {formatRange(range.start, range.end)}
            </p>
            <h1 className="text-2xl leading-snug font-bold break-words text-cream">{event.title}</h1>
            <p className="mt-1 flex flex-wrap gap-1.5">
              {event.kinds.map((k) => (
                <span
                  key={k}
                  className={`rounded-md border px-2 py-0.5 text-xs ${k === "dj" ? "border-gold/60 text-gold-light" : "border-edge text-dim"}`}
                >
                  {EVENT_KIND_LABEL[k]}
                </span>
              ))}
            </p>
          </div>
          <Btn variant="outline" className="shrink-0 px-3" onClick={() => setEditing(true)}>
            編集
          </Btn>
        </div>
      </div>

      {(set.start || set.end) && (
        <div className="rounded-2xl border border-gold/60 bg-gold/10 px-4 py-3">
          <p className="text-xs text-gold">自分の出演</p>
          <p className="text-3xl font-bold tracking-wide text-gold-light" data-testid="set-time">
            {formatRange(set.start, set.end)}
          </p>
          {set.start?.nextDay && <p className="text-xs text-dim">{formatDateJa(set.start.date)}の深夜</p>}
        </div>
      )}

      {/* 人数集計: スクロールしても上部に表示 */}
      <div
        className="sticky top-0 z-20 -mx-4 border-y border-edge bg-night/95 px-4 py-2 backdrop-blur"
        data-testid="tally"
      >
        <div className="grid grid-cols-4 gap-2 text-center">
          <div>
            <p className="text-[11px] text-dim">確定</p>
            <p className="text-2xl leading-tight font-bold text-cream" data-testid="tally-confirmed">
              {t.confirmed}
              <span className="text-sm font-normal text-dim">人</span>
            </p>
          </div>
          <div>
            <p className="text-[11px] text-dim">目標まで</p>
            <p
              className={`text-2xl leading-tight font-bold ${t.remaining === 0 ? "text-emerald-300" : "text-gold-light"}`}
              data-testid="tally-remaining"
            >
              {t.remaining == null ? "—" : t.remaining === 0 ? "達成" : `${t.remaining}`}
              {t.remaining != null && t.remaining > 0 && <span className="text-sm font-normal text-dim">人</span>}
            </p>
            <p className="text-[10px] text-dim">
              {event.targetCount != null ? `目標${event.targetCount}人` : "目標未設定"}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-dim">返事待ち</p>
            <p className="text-2xl leading-tight font-bold text-violet-200" data-testid="tally-awaiting">
              {t.awaiting}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-dim">実来場</p>
            <p className="text-2xl leading-tight font-bold text-cream" data-testid="tally-attended">
              {t.attended}
            </p>
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-2xl border border-edge bg-surface p-4 text-sm">
        {event.venue && (
          <>
            <dt className="text-dim">会場</dt>
            <dd className="text-cream">{event.venue}</dd>
          </>
        )}
        {event.address && (
          <>
            <dt className="text-dim">場所</dt>
            <dd>
              <a
                href={mapUrl(event.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-gold-light underline"
              >
                {event.address}
              </a>
            </dd>
          </>
        )}
        {meet && (
          <>
            <dt className="text-dim">集合</dt>
            <dd className="text-cream">{formatResolved(meet)}</dd>
          </>
        )}
        {event.guestFee && (
          <>
            <dt className="text-dim">ゲスト料金</dt>
            <dd className="text-cream">{event.guestFee}</dd>
          </>
        )}
        {event.entryInfo && (
          <>
            <dt className="text-dim">入場方法</dt>
            <dd className="whitespace-pre-wrap text-cream">{event.entryInfo}</dd>
          </>
        )}
        {dl && (
          <>
            <dt className="text-dim">声かけ期限</dt>
            <dd
              className={dl.level === "over" ? "text-rose-300" : dl.level === "soon" ? "text-amber-200" : "text-cream"}
            >
              {formatDateJa(event.inviteDeadline)}（{deadlineLabel(dl).replace("声かけ期限 ", "")}）
            </dd>
          </>
        )}
        {event.memo && (
          <>
            <dt className="text-dim">メモ</dt>
            <dd className="whitespace-pre-wrap text-cream">{event.memo}</dd>
          </>
        )}
        {!event.venue && !event.address && !meet && !event.guestFee && !event.entryInfo && !dl && !event.memo && (
          <dd className="col-span-2 text-dim">会場や料金などは「編集」から追加できます。</dd>
        )}
      </dl>

      <InviteTextPanel key={event.updatedAt} event={event} />

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-cream">
          招待 <span className="text-sm font-normal text-dim">{invitations.length}人</span>
        </h2>
        <div
          className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
          role="tablist"
          aria-label="招待ステータスで絞り込み"
        >
          {INVITATION_FILTERS.map((f) => {
            const c = countFor(f.statuses);
            const active = f.key === filterKey;
            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilterKey(f.key)}
                className={`min-h-9 shrink-0 rounded-full border px-3 text-sm whitespace-nowrap ${
                  active
                    ? "border-gold-light bg-gold-light font-bold text-night"
                    : f.key === "not_contacted" && c > 0
                      ? "border-orange-400/70 text-orange-200"
                      : "border-edge text-cream"
                }`}
              >
                {f.label} {c}
              </button>
            );
          })}
        </div>

        {rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-edge p-6 text-center text-dim">
            {invitations.length === 0
              ? "まだ誰も追加していません。下の「候補を追加」からまとめて追加できます。"
              : "この条件の人はいません。"}
          </div>
        ) : (
          <ul className="space-y-2">
            {rows.map(({ inv, person }) => (
              <li key={inv.id}>
                <InvitationRow
                  inv={inv}
                  person={person}
                  inviteText={inviteText}
                  onStatus={(s) => changeStatus(inv, s)}
                  onOpenPerson={() => setPersonId(person.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-4">
        <div className="pointer-events-auto mx-auto flex w-full max-w-3xl justify-end">
          <Btn
            variant="gold"
            className="min-h-13 rounded-2xl px-6 text-base shadow-xl shadow-black/60"
            onClick={() => setPicking(true)}
          >
            ＋ 候補を追加
          </Btn>
        </div>
      </div>

      <CandidatePicker open={picking} event={event} onClose={() => setPicking(false)} />
      <EventSheet open={editing} event={event} onClose={() => setEditing(false)} onDeleted={() => router.push("/dj")} />
      <AttendSheet
        inv={attendFor}
        onClose={() => setAttendFor(null)}
        onConfirm={async (actual) => {
          if (!attendFor) return;
          await saveInvitation({
            ...applyStatus(attendFor, "attended", new Date().toISOString()),
            actualCompanions: actual,
          });
          setAttendFor(null);
        }}
        personName={attendFor ? (peopleById.get(attendFor.personId)?.name ?? "") : ""}
      />
      <PersonSheet
        open={personId != null}
        person={personId ? (peopleById.get(personId) ?? null) : null}
        defaultGender="female"
        onClose={() => setPersonId(null)}
        onOpenPerson={(id) => setPersonId(id)}
      />
    </div>
  );
}

function InviteTextPanel({ event }: { event: EventItem }) {
  const { saveEvent, toast } = useGuestbook();
  const [text, setText] = useState(() => inviteTextOf(event));
  const [open, setOpen] = useState(false);
  const generated = buildInviteText(event);

  const persist = async (value: string) => {
    const next = value === generated ? null : value;
    if (next === event.inviteText) return;
    await saveEvent({ ...event, inviteText: next, updatedAt: event.updatedAt });
  };

  return (
    <section className="rounded-2xl border border-edge bg-surface">
      <button
        type="button"
        className="flex min-h-12 w-full items-center justify-between px-4 text-left"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="font-bold text-cream">招待文</span>
        <span className="text-sm text-dim">
          {open ? "閉じる" : event.inviteText != null ? "編集済み・開く" : "確認・編集"}
        </span>
      </button>
      {open && (
        <div className="space-y-2 px-4 pb-4">
          <textarea
            className={`${inputClass} min-h-44 py-2 text-[15px] leading-relaxed`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => void persist(text)}
            aria-label="招待文"
          />
          <p className="text-xs text-dim">評価や個人メモは含まれません。編集内容はこの予定に保存されます。</p>
          <div className="flex flex-wrap gap-2">
            <Btn
              variant="gold"
              onClick={async () => {
                await persist(text);
                const ok = await copyText(text);
                toast(ok ? "招待文をコピーしました" : "コピーできませんでした", ok ? "info" : "alert");
              }}
            >
              コピー
            </Btn>
            <Btn
              onClick={async () => {
                setText(generated);
                await saveEvent({ ...event, inviteText: null, updatedAt: event.updatedAt });
              }}
              disabled={text === generated}
            >
              自動生成に戻す
            </Btn>
          </div>
        </div>
      )}
    </section>
  );
}

function InvitationRow({
  inv,
  person,
  inviteText,
  onStatus,
  onOpenPerson,
}: {
  inv: Invitation;
  person: Person;
  inviteText: string;
  onStatus: (s: InvitationStatus) => void;
  onOpenPerson: () => void;
}) {
  const { saveInvitation, removeInvitation, toast } = useGuestbook();
  const [expanded, setExpanded] = useState(false);
  const [memo, setMemo] = useState(inv.memo);
  const ig = instagramUrl(person.instagram);
  const update = (patch: Partial<Invitation>) =>
    saveInvitation({ ...inv, ...patch, updatedAt: new Date().toISOString() });
  const needsContact = inv.status === "candidate" || inv.status === "not_contacted";

  return (
    <div
      className={`rounded-2xl border bg-surface p-3 ${inv.status === "not_contacted" ? "border-orange-400/60" : "border-edge"}`}
      data-testid="invitation-row"
      data-person={person.name}
    >
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={onOpenPerson} className="min-w-0 text-left">
          <span className="flex flex-wrap items-center gap-x-2">
            <StatusBadge status={inv.status} />
            <span className={`text-xs ${person.gender === "female" ? "text-pink-300" : "text-sky-300"}`}>
              {person.gender === "female" ? "♀" : "♂"}
            </span>
            <span className="text-base font-bold text-cream">{person.name}</span>
          </span>
          {person.instagram && <span className="block truncate text-xs text-dim">@{person.instagram}</span>}
        </button>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="min-h-10 shrink-0 rounded-lg px-2 text-sm text-dim hover:text-cream"
          aria-expanded={expanded}
        >
          {expanded ? "閉じる" : "詳細"}
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {ig ? (
          <a
            href={ig}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center rounded-xl border border-edge bg-surface-2 px-3 text-sm text-cream"
          >
            Instagram
          </a>
        ) : null}
        <button
          type="button"
          className="inline-flex min-h-10 items-center rounded-xl border border-edge bg-surface-2 px-3 text-sm text-cream"
          onClick={async () => {
            const ok = await copyText(inviteText);
            toast(
              ok ? "招待文をコピーしました（ステータスは変わりません）" : "コピーできませんでした",
              ok ? "info" : "alert",
            );
          }}
        >
          文面コピー
        </button>
        <select
          className={`min-h-10 rounded-xl border px-2 text-sm font-bold ${INVITATION_STATUS_CLASS[inv.status]}`}
          value={inv.status}
          onChange={(e) => onStatus(e.target.value as InvitationStatus)}
          aria-label={`${person.name}のステータス`}
        >
          {INVITATION_STATUSES.map((s) => (
            <option key={s} value={s} className="bg-surface text-cream">
              {INVITATION_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {needsContact && (
          <button
            type="button"
            className="inline-flex min-h-10 items-center rounded-xl border border-sky-400/50 px-3 text-sm text-sky-200"
            onClick={() => onStatus("contacted")}
          >
            → 連絡済みに
          </button>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-2 text-sm text-dim">
          同伴予定
          <CountStepper
            label={`${person.name}の同伴予定人数`}
            value={inv.plannedCompanions}
            onChange={(v) => void update({ plannedCompanions: v })}
          />
        </span>
        {inv.status === "attended" && (
          <span className="flex items-center gap-2 text-sm text-dim">
            同伴来場
            <CountStepper
              label={`${person.name}の同伴来場人数`}
              value={inv.actualCompanions}
              onChange={(v) => void update({ actualCompanions: v })}
            />
          </span>
        )}
        {inv.contactedAt && (
          <span className="text-xs text-dim" data-testid="contacted-at">
            連絡 {formatDateTimeJa(inv.contactedAt)}
          </span>
        )}
      </div>

      {expanded && (
        <div className="mt-3 space-y-3 border-t border-edge pt-3">
          <div className="space-y-1.5">
            <label className="block text-sm font-bold text-dim" htmlFor={`c-${inv.id}`}>
              連絡した日時
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id={`c-${inv.id}`}
                type="datetime-local"
                className={`${inputClass} w-auto flex-1`}
                value={inv.contactedAt ? isoInTokyo(Date.parse(inv.contactedAt)) : ""}
                onChange={(e) => {
                  if (!e.target.value) return void update({ contactedAt: null });
                  const iso = tokyoLocalToIso(e.target.value);
                  if (iso) void update({ contactedAt: iso });
                }}
              />
              <Btn onClick={() => void update({ contactedAt: new Date().toISOString() })}>今にする</Btn>
              {inv.contactedAt && (
                <Btn variant="ghost" onClick={() => void update({ contactedAt: null })}>
                  消す
                </Btn>
              )}
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-bold text-dim" htmlFor={`m-${inv.id}`}>
              この予定のメモ
            </label>
            <textarea
              id={`m-${inv.id}`}
              className={`${inputClass} min-h-16 py-2`}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              onBlur={() => memo !== inv.memo && void update({ memo })}
            />
          </div>
          <Btn
            variant="danger"
            className="min-h-10 text-sm"
            onClick={async () => {
              if (!window.confirm(`${person.name}さんをこの予定から外しますか？（名簿からは削除されません）`)) return;
              await removeInvitation(inv.id);
              toast("予定から外しました");
            }}
          >
            この予定から外す
          </Btn>
        </div>
      )}
    </div>
  );
}

function AttendSheet({
  inv,
  personName,
  onClose,
  onConfirm,
}: {
  inv: Invitation | null;
  personName: string;
  onClose: () => void;
  onConfirm: (actual: number | null) => void;
}) {
  if (!inv) return null;
  return <AttendInner key={inv.id} inv={inv} personName={personName} onClose={onClose} onConfirm={onConfirm} />;
}

function AttendInner({
  inv,
  personName,
  onClose,
  onConfirm,
}: {
  inv: Invitation;
  personName: string;
  onClose: () => void;
  onConfirm: (actual: number | null) => void;
}) {
  const [actual, setActual] = useState<number | null>(inv.actualCompanions ?? inv.plannedCompanions ?? 0);
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${personName}さんを来場に`}
      z="z-[60]"
      footer={
        <Btn variant="gold" className="w-full" onClick={() => onConfirm(actual ?? 0)}>
          来場にする
        </Btn>
      }
    >
      <div className="space-y-3">
        <p className="text-cream">実際に一緒に来た同伴人数を確認してください（本人を除く）。</p>
        <div className="flex items-center gap-3">
          <span className="text-sm text-dim">同伴来場</span>
          <CountStepper label="同伴来場人数" value={actual} onChange={setActual} />
          <span className="text-sm text-dim">人</span>
        </div>
        <p className="text-xs text-dim">同伴予定: {inv.plannedCompanions ?? 0}人</p>
      </div>
    </Sheet>
  );
}
