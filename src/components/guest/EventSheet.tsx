"use client";

import { useState } from "react";
import { useGuestbook } from "./GuestbookProvider";
import { Btn, ConfirmSheet, Field, MultiChips, Section, Sheet, inputClass } from "./ui";
import {
  formatDateJa,
  formatRange,
  formatResolved,
  resolveEventRange,
  resolveEventTime,
  resolveSet,
  todayInTokyo,
} from "@/lib/guestbook/datetime";
import { newId } from "@/lib/guestbook/db";
import { newEvent, parseCount } from "@/lib/guestbook/events";
import { EVENT_KINDS, EVENT_KIND_LABEL } from "@/lib/guestbook/labels";
import type { EventItem } from "@/lib/guestbook/types";

export function EventSheet({
  open,
  event,
  onClose,
  onSaved,
  onDeleted,
}: {
  open: boolean;
  event: EventItem | null;
  onClose: () => void;
  onSaved?: (e: EventItem) => void;
  onDeleted?: () => void;
}) {
  if (!open) return null;
  return (
    <EventSheetInner key={event?.id ?? "new"} event={event} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />
  );
}

function TimeInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-1">
      <input id={id} type="time" className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button
          type="button"
          className="shrink-0 px-2 text-sm text-dim"
          onClick={() => onChange("")}
          aria-label="時刻を消す"
        >
          ×
        </button>
      )}
    </div>
  );
}

function EventSheetInner({
  event,
  onClose,
  onSaved,
  onDeleted,
}: {
  event: EventItem | null;
  onClose: () => void;
  onSaved?: (e: EventItem) => void;
  onDeleted?: () => void;
}) {
  const { data, saveEvent, deleteEvent, toast } = useGuestbook();
  const isNew = event == null;
  const [draft, setDraft] = useState<EventItem>(
    () => event ?? newEvent(new Date().toISOString(), newId(), todayInTokyo()),
  );
  const [targetText, setTargetText] = useState(() => (event?.targetCount != null ? String(event.targetCount) : ""));
  const [showErrors, setShowErrors] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<EventItem>) => setDraft((d) => ({ ...d, ...patch }));

  const target = parseCount(targetText);
  const errors = {
    title: !draft.title.trim(),
    kinds: draft.kinds.length === 0,
    date: !draft.date,
    target: !target.ok,
  };
  const hasError = Object.values(errors).some(Boolean);
  const showSet = draft.kinds.includes("dj") || !!draft.setStart || !!draft.setEnd;
  const range = resolveEventRange(draft);
  const set_ = resolveSet(draft);
  const meet = resolveEventTime(draft, draft.meetTime);
  const invCount = event ? data.invitations.filter((i) => i.eventId === event.id).length : 0;

  const save = async () => {
    if (hasError || !target.ok) {
      setShowErrors(true);
      return;
    }
    const saved: EventItem = {
      ...draft,
      title: draft.title.trim(),
      targetCount: target.value,
      updatedAt: new Date().toISOString(),
    };
    await saveEvent(saved);
    toast(isNew ? "予定を作成しました" : "予定を保存しました");
    onSaved?.(saved);
    onClose();
  };

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={isNew ? "予定を作成" : "予定を編集"}
        tall
        footer={
          <div className="flex gap-3">
            {!isNew && (
              <Btn variant="danger" className="shrink-0" onClick={() => setConfirmDelete(true)}>
                削除
              </Btn>
            )}
            <Btn variant="gold" className="flex-1" onClick={save}>
              {isNew ? "作成する" : "保存する"}
            </Btn>
          </div>
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label="イベント名" required htmlFor="e-title">
            <input
              id="e-title"
              className={inputClass}
              value={draft.title}
              onChange={(e) => set({ title: e.target.value })}
              autoFocus={isNew}
              maxLength={500}
            />
            {showErrors && errors.title && <p className="text-sm text-rose-300">イベント名を入力してください。</p>}
          </Field>
          <Field
            label="種別（複数選択可）"
            required
            hint="自分の出演と集客を兼ねる日は「自分のDJ出演」と「クラブ集客」の両方を選びます。"
          >
            <MultiChips
              options={EVENT_KINDS}
              value={draft.kinds}
              onChange={(kinds) => set({ kinds })}
              label={(v) => EVENT_KIND_LABEL[v]}
            />
            {showErrors && errors.kinds && <p className="text-sm text-rose-300">種別を1つ以上選んでください。</p>}
          </Field>
          <Field
            label="開催日"
            required
            htmlFor="e-date"
            hint={draft.date ? formatDateJa(draft.date, true) : undefined}
          >
            <input
              id="e-date"
              type="date"
              className={inputClass}
              value={draft.date}
              onChange={(e) => set({ date: e.target.value })}
            />
            {showErrors && errors.date && <p className="text-sm text-rose-300">開催日を入力してください。</p>}
          </Field>

          <Section title="時間（日本時間）">
            <p className="text-xs leading-relaxed text-dim">
              開始時刻より前の時刻は翌日として扱います（開始が空なら朝6時より前を翌日扱い）。例: 開始22:00・終了5:00 →
              翌5:00
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="開始" htmlFor="e-start">
                <TimeInput id="e-start" value={draft.startTime} onChange={(startTime) => set({ startTime })} />
              </Field>
              <Field label="終了" htmlFor="e-end">
                <TimeInput id="e-end" value={draft.endTime} onChange={(endTime) => set({ endTime })} />
              </Field>
            </div>
            {(range.start || range.end) && (
              <p className="text-sm text-gold-light" data-testid="event-range-preview">
                {formatDateJa(draft.date)} {formatRange(range.start, range.end)}
              </p>
            )}
            <Field label="集合時間" htmlFor="e-meet" hint={meet ? `→ ${formatResolved(meet)}` : undefined}>
              <TimeInput id="e-meet" value={draft.meetTime} onChange={(meetTime) => set({ meetTime })} />
            </Field>
            {showSet ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="自分の出演 開始" htmlFor="e-set-start">
                    <TimeInput id="e-set-start" value={draft.setStart} onChange={(setStart) => set({ setStart })} />
                  </Field>
                  <Field label="出演 終了" htmlFor="e-set-end">
                    <TimeInput id="e-set-end" value={draft.setEnd} onChange={(setEnd) => set({ setEnd })} />
                  </Field>
                </div>
                {(set_.start || set_.end) && (
                  <p className="text-sm font-bold text-gold-light" data-testid="set-preview">
                    出演 {formatRange(set_.start, set_.end)}
                    {set_.start?.nextDay && `（${formatDateJa(set_.start.date)}）`}
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-dim">種別で「自分のDJ出演」を選ぶと出演時間を入力できます。</p>
            )}
          </Section>

          <Section title="会場・案内">
            <Field label="会場名" htmlFor="e-venue">
              <input
                id="e-venue"
                className={inputClass}
                value={draft.venue}
                onChange={(e) => set({ venue: e.target.value })}
              />
            </Field>
            <Field label="住所または地図リンク" htmlFor="e-addr">
              <input
                id="e-addr"
                className={inputClass}
                value={draft.address}
                onChange={(e) => set({ address: e.target.value })}
              />
            </Field>
            <Field label="ゲスト料金" htmlFor="e-fee">
              <input
                id="e-fee"
                className={inputClass}
                value={draft.guestFee}
                onChange={(e) => set({ guestFee: e.target.value })}
                placeholder="例: 女性無料 / 男性2,000円 1D"
              />
            </Field>
            <Field label="入場方法などの案内" htmlFor="e-entry">
              <textarea
                id="e-entry"
                className={`${inputClass} min-h-20 py-2`}
                value={draft.entryInfo}
                onChange={(e) => set({ entryInfo: e.target.value })}
                placeholder="例: 受付で「KYREゲスト」と伝えてください"
              />
            </Field>
          </Section>

          <Section title="集客">
            <div className="grid grid-cols-2 gap-3">
              <Field label="目標人数" htmlFor="e-target">
                <input
                  id="e-target"
                  inputMode="numeric"
                  className={inputClass}
                  value={targetText}
                  onChange={(e) => setTargetText(e.target.value)}
                  placeholder="未設定"
                />
              </Field>
              <Field label="声かけ期限" htmlFor="e-deadline">
                <input
                  id="e-deadline"
                  type="date"
                  className={inputClass}
                  value={draft.inviteDeadline}
                  onChange={(e) => set({ inviteDeadline: e.target.value })}
                />
              </Field>
            </div>
            {errors.target && <p className="text-sm text-rose-300">目標人数は0以上の整数で入力してください。</p>}
            <Field label="メモ（自分用）" htmlFor="e-memo">
              <textarea
                id="e-memo"
                className={`${inputClass} min-h-20 py-2`}
                value={draft.memo}
                onChange={(e) => set({ memo: e.target.value })}
              />
            </Field>
          </Section>
          <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
        </form>
      </Sheet>
      <ConfirmSheet
        open={confirmDelete}
        title="予定を削除"
        danger
        confirmLabel="削除する"
        body={
          <>
            <p>「{event?.title}」を削除します。元に戻せません。</p>
            {invCount > 0 && (
              <p className="text-amber-200">
                この予定の招待データ {invCount}
                件（ステータス・同伴人数・メモ）も削除されます。ゲスト名簿の人物は残ります。
              </p>
            )}
          </>
        }
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (!event) return;
          await deleteEvent(event.id);
          setConfirmDelete(false);
          toast("予定を削除しました");
          onClose();
          onDeleted?.();
        }}
      />
    </>
  );
}
