"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useGuestbook } from "./GuestbookProvider";
import { GenderTabs } from "./SearchControls";
import {
  Btn,
  ConfirmSheet,
  CountStepper,
  Field,
  MultiChips,
  RatingPicker,
  Section,
  Sheet,
  SingleChips,
  StatusBadge,
  inputClass,
} from "./ui";
import { formatDateJa, formatDateTimeJa } from "@/lib/guestbook/datetime";
import { newId } from "@/lib/guestbook/db";
import {
  PARTNER_PREFS,
  PARTNER_PREF_LABEL,
  PLACE_PREFS,
  PLACE_PREF_LABEL,
  PURPOSES,
  PURPOSE_LABEL,
  ROSTER_STATUSES,
  ROSTER_STATUS_LABEL,
  TIME_CONDITIONS,
  TIME_CONDITION_LABEL,
  TIME_SLOTS,
  TIME_SLOT_LABEL,
  WEEKDAYS,
  WEEKDAY_LABEL,
} from "@/lib/guestbook/labels";
import {
  cleanInstagram,
  findInstagramDuplicate,
  instagramUrl,
  lastContactOf,
  newPerson,
  parseAreas,
} from "@/lib/guestbook/people";
import type { Gender, Person } from "@/lib/guestbook/types";

/** 人物の登録・編集シート。person が null なら新規登録 */
export function PersonSheet({
  open,
  person,
  defaultGender,
  onClose,
  onOpenPerson,
  onSaved,
}: {
  open: boolean;
  person: Person | null;
  defaultGender: Gender;
  onClose: () => void;
  onOpenPerson: (id: string) => void;
  onSaved?: (p: Person) => void;
}) {
  if (!open) return null;
  return (
    <PersonSheetInner
      key={person?.id ?? `new-${defaultGender}`}
      person={person}
      defaultGender={defaultGender}
      onClose={onClose}
      onOpenPerson={onOpenPerson}
      onSaved={onSaved}
    />
  );
}

function PersonSheetInner({
  person,
  defaultGender,
  onClose,
  onOpenPerson,
  onSaved,
}: {
  person: Person | null;
  defaultGender: Gender;
  onClose: () => void;
  onOpenPerson: (id: string) => void;
  onSaved?: (p: Person) => void;
}) {
  const { data, savePerson, deletePerson, toast } = useGuestbook();
  const isNew = person == null;
  const [draft, setDraft] = useState<Person>(
    () => person ?? newPerson(defaultGender, new Date().toISOString(), newId()),
  );
  const [areaText, setAreaText] = useState(() => (person?.areas ?? []).join("、"));
  const [showErrors, setShowErrors] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<Person>) => setDraft((d) => ({ ...d, ...patch }));

  const duplicate = findInstagramDuplicate(data.people, draft.instagram, draft.id);
  const nameMissing = !draft.name.trim();
  const sameName = useMemo(
    () => data.people.filter((p) => p.id !== draft.id && p.name.trim() && p.name.trim() === draft.name.trim()),
    [data.people, draft.id, draft.name],
  );

  const history = useMemo(() => {
    const evById = new Map(data.events.map((e) => [e.id, e]));
    return data.invitations
      .filter((i) => i.personId === draft.id)
      .map((i) => ({ inv: i, ev: evById.get(i.eventId) }))
      .filter((x) => x.ev)
      .sort((a, b) => (b.ev!.date || "").localeCompare(a.ev!.date || ""));
  }, [data.events, data.invitations, draft.id]);
  const visits = history.filter((h) => h.inv.status === "attended").length;
  const lastContact = person ? lastContactOf(draft, data.invitations) : null;

  const save = async () => {
    if (nameMissing || duplicate) {
      setShowErrors(true);
      return;
    }
    const now = new Date().toISOString();
    const saved: Person = {
      ...draft,
      name: draft.name.trim(),
      instagram: cleanInstagram(draft.instagram),
      areas: parseAreas(areaText),
      updatedAt: now,
    };
    await savePerson(saved);
    toast(isNew ? `${saved.name}さんを登録しました` : "保存しました");
    onSaved?.(saved);
    onClose();
  };

  const igUrl = instagramUrl(draft.instagram);
  const areaSuggestions = useMemo(() => {
    const mine = parseAreas(areaText);
    const set = new Set<string>();
    for (const p of data.people) for (const a of p.areas) if (!mine.includes(a)) set.add(a);
    return [...set].slice(0, 12);
  }, [data.people, areaText]);

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={isNew ? "ゲストを登録" : `${person.name}`}
        tall
        footer={
          <div className="flex gap-3">
            {!isNew && (
              <Btn variant="danger" className="shrink-0" onClick={() => setConfirmDelete(true)}>
                削除
              </Btn>
            )}
            <Btn variant="gold" className="flex-1" onClick={save}>
              {isNew ? "登録する" : "保存する"}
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
          <GenderTabs value={draft.gender} onChange={(g) => g !== "all" && set({ gender: g })} />
          <Field label="名前・呼び名" required htmlFor="p-name">
            <input
              id="p-name"
              className={inputClass}
              value={draft.name}
              onChange={(e) => set({ name: e.target.value })}
              autoFocus={isNew}
              autoComplete="off"
              maxLength={200}
            />
            {showErrors && nameMissing && <p className="text-sm text-rose-300">名前を入力してください。</p>}
            {sameName.length > 0 && (
              <p className="text-xs text-dim">同じ名前の人が{sameName.length}人います（別人として登録できます）。</p>
            )}
          </Field>
          <Field label="Instagram ID" htmlFor="p-ig">
            <div className="flex gap-2">
              <input
                id="p-ig"
                className={inputClass}
                value={draft.instagram}
                onChange={(e) => set({ instagram: e.target.value })}
                placeholder="@なしでもOK"
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                maxLength={200}
              />
              {igUrl && (
                <a
                  href={igUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-edge px-3 text-sm text-cream"
                >
                  開く
                </a>
              )}
            </div>
            {duplicate && (
              <div
                className="mt-2 rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-sm text-amber-100"
                role="alert"
              >
                このInstagram IDは「{duplicate.name}」さん（{duplicate.gender === "female" ? "女性" : "男性"}
                ）で登録済みです。
                <button
                  type="button"
                  className="ml-1 font-bold text-gold-light underline"
                  onClick={() => onOpenPerson(duplicate.id)}
                >
                  既存の人を開く
                </button>
              </div>
            )}
          </Field>

          {draft.gender === "female" ? (
            <Section title="女性の項目">
              <Field label="可愛さレベル">
                <RatingPicker label="可愛さレベル" value={draft.cuteness} onChange={(cuteness) => set({ cuteness })} />
              </Field>
              <Field label="好きな場所">
                <SingleChips
                  options={PLACE_PREFS}
                  value={draft.placePref}
                  onChange={(placePref) => set({ placePref })}
                  label={(v) => PLACE_PREF_LABEL[v]}
                />
              </Field>
              <Field label="相手に対する優先条件">
                <SingleChips
                  options={PARTNER_PREFS}
                  value={draft.partnerPref}
                  onChange={(partnerPref) => set({ partnerPref })}
                  label={(v) => PARTNER_PREF_LABEL[v]}
                />
              </Field>
            </Section>
          ) : (
            <Section title="男性の項目">
              <Field label="イケメンレベル">
                <RatingPicker label="イケメンレベル" value={draft.looks} onChange={(looks) => set({ looks })} />
              </Field>
              <Field label="お金持ち度">
                <RatingPicker label="お金持ち度" value={draft.wealth} onChange={(wealth) => set({ wealth })} />
              </Field>
            </Section>
          )}

          <Section title="誘い方">
            <Field label="名簿ステータス">
              <SingleChips
                options={ROSTER_STATUSES}
                value={draft.rosterStatus}
                onChange={(rosterStatus) => set({ rosterStatus })}
                label={(v) => ROSTER_STATUS_LABEL[v]}
              />
            </Field>
            <Field label="誘える用途">
              <MultiChips
                options={PURPOSES}
                value={draft.purposes}
                onChange={(purposes) => set({ purposes })}
                label={(v) => PURPOSE_LABEL[v]}
              />
            </Field>
            <Field label="来やすい曜日">
              <MultiChips
                options={WEEKDAYS}
                value={draft.weekdays}
                onChange={(weekdays) => set({ weekdays })}
                label={(v) => WEEKDAY_LABEL[v]}
              />
            </Field>
            <Field label="時間帯">
              <MultiChips
                options={TIME_SLOTS}
                value={draft.timeSlots}
                onChange={(timeSlots) => set({ timeSlots })}
                label={(v) => TIME_SLOT_LABEL[v]}
              />
            </Field>
            <Field label="時間の条件">
              <SingleChips
                options={TIME_CONDITIONS}
                value={draft.timeCondition}
                onChange={(timeCondition) => set({ timeCondition })}
                label={(v) => TIME_CONDITION_LABEL[v]}
              />
            </Field>
            <Field label="エリア" hint="「、」やスペースで区切って複数入力できます" htmlFor="p-area">
              <input
                id="p-area"
                className={inputClass}
                value={areaText}
                onChange={(e) => setAreaText(e.target.value)}
                placeholder="例: 渋谷、六本木"
              />
              {areaSuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {areaSuggestions.map((a) => (
                    <button
                      key={a}
                      type="button"
                      className="min-h-8 rounded-full border border-edge px-2.5 text-xs text-dim hover:text-cream"
                      onClick={() => setAreaText((t) => [...parseAreas(t), a].join("、"))}
                    >
                      ＋{a}
                    </button>
                  ))}
                </div>
              )}
            </Field>
            <Field label="同伴の目安人数">
              <CountStepper
                label="同伴の目安人数"
                value={draft.usualCompanions}
                onChange={(usualCompanions) => set({ usualCompanions })}
              />
            </Field>
          </Section>

          <Section title="つながり・メモ">
            <Field label="その他の連絡先" htmlFor="p-contact">
              <input
                id="p-contact"
                className={inputClass}
                value={draft.otherContact}
                onChange={(e) => set({ otherContact: e.target.value })}
                placeholder="LINE名、電話など"
              />
            </Field>
            <Field label="紹介者" htmlFor="p-ref">
              <input
                id="p-ref"
                className={inputClass}
                value={draft.referrer}
                onChange={(e) => set({ referrer: e.target.value })}
              />
            </Field>
            <Field label="誰と一緒に誘いやすいか" htmlFor="p-pair">
              <input
                id="p-pair"
                className={inputClass}
                value={draft.pairWith}
                onChange={(e) => set({ pairWith: e.target.value })}
              />
            </Field>
            <Field label="メモ（自分だけに表示）" htmlFor="p-memo">
              <textarea
                id="p-memo"
                className={`${inputClass} min-h-24 py-2`}
                value={draft.memo}
                onChange={(e) => set({ memo: e.target.value })}
              />
            </Field>
          </Section>

          <Section title="連絡・来場の履歴">
            <Field
              label="最終連絡日"
              htmlFor="p-last"
              hint={
                lastContact
                  ? `表示中の最終連絡: ${formatDateTimeJa(lastContact)}（各予定で記録した連絡日時と、この欄の新しい方）`
                  : "予定で「連絡済み」にすると自動で反映されます。手入力も可能です。"
              }
            >
              <input
                id="p-last"
                type="date"
                className={inputClass}
                value={draft.lastContactManual ?? ""}
                onChange={(e) => set({ lastContactManual: e.target.value || null })}
              />
            </Field>
            {history.length > 0 ? (
              <>
                <p className="text-sm text-dim">
                  招待 {history.length}件 ／ 来場 {visits}回
                </p>
                <ul className="divide-y divide-edge rounded-xl border border-edge">
                  {history.map(({ inv, ev }) => (
                    <li key={inv.id}>
                      <Link
                        href={`/dj/events/${ev!.id}`}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-surface-2"
                      >
                        <span className="min-w-0">
                          <span className="mr-2 text-sm text-dim">{formatDateJa(ev!.date)}</span>
                          <span className="text-cream">{ev!.title}</span>
                        </span>
                        <StatusBadge status={inv.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-dim">まだ予定に招待していません。</p>
            )}
          </Section>
          <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
        </form>
      </Sheet>
      <ConfirmSheet
        open={confirmDelete}
        title="ゲストを削除"
        danger
        confirmLabel="削除する"
        body={
          <>
            <p>「{person?.name}」さんを名簿から削除します。元に戻せません。</p>
            {history.length > 0 && (
              <p className="text-amber-200">
                この人が入っている {history.length}
                件の予定の招待データ（ステータス・同伴人数・メモ）も削除され、各予定の人数集計から外れます。
              </p>
            )}
          </>
        }
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (!person) return;
          await deletePerson(person.id);
          setConfirmDelete(false);
          toast("削除しました");
          onClose();
        }}
      />
    </>
  );
}
