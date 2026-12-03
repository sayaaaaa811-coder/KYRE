"use client";

import { useMemo, useState } from "react";
import { useGuestbook } from "./GuestbookProvider";
import { SelectablePersonRow } from "./PersonRow";
import { GenderTabs, SearchControls } from "./SearchControls";
import { Btn, Sheet, StatusBadge } from "./ui";
import { weekdayOf } from "@/lib/guestbook/datetime";
import { WEEKDAY_LABEL } from "@/lib/guestbook/labels";
import { emptyFilters, eventCandidateFilters, searchPeople } from "@/lib/guestbook/people";
import type { EventItem, Gender, SearchFilters, Weekday } from "@/lib/guestbook/types";

/** 予定の「候補を追加」: ゲスト検索と同じ条件で絞り込み、チェックした人をまとめて追加する */
export function CandidatePicker({ open, event, onClose }: { open: boolean; event: EventItem; onClose: () => void }) {
  if (!open) return null;
  return <PickerInner event={event} onClose={onClose} />;
}

function PickerInner({ event, onClose }: { event: EventItem; onClose: () => void }) {
  const { data, addInvitations, toast } = useGuestbook();
  const [filters, setFilters] = useState<SearchFilters>(eventCandidateFilters);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const invited = useMemo(() => {
    const m = new Map<string, (typeof data.invitations)[number]>();
    for (const i of data.invitations) if (i.eventId === event.id) m.set(i.personId, i);
    return m;
  }, [data, event.id]);
  const results = useMemo(() => searchPeople(data.people, filters), [data.people, filters]);
  const selectable = results.filter((p) => !invited.has(p.id));
  const allSelected = selectable.length > 0 && selectable.every((p) => selected.has(p.id));
  const gender: Gender | "all" = filters.genders.length === 1 ? filters.genders[0] : "all";
  const wd = weekdayOf(event.date) as Weekday | null;
  const hiddenByRoster =
    filters.rosterStatuses.length > 0
      ? searchPeople(data.people, { ...filters, rosterStatuses: [] }).length - results.length
      : 0;

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Sheet
      open
      onClose={onClose}
      title="候補を追加"
      tall
      footer={
        <Btn
          variant="gold"
          className="min-h-13 w-full text-base"
          disabled={selected.size === 0 || busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await addInvitations(event.id, [...selected]);
              toast(`${r.added}人を候補に追加しました${r.skipped ? `（${r.skipped}人は追加済み）` : ""}`);
              onClose();
            } finally {
              setBusy(false);
            }
          }}
        >
          {selected.size > 0 ? `${selected.size}人を候補に追加` : "追加する人を選んでください"}
        </Btn>
      }
    >
      <div className="space-y-3">
        <GenderTabs
          includeAll
          value={gender}
          onChange={(g) =>
            setFilters((f) => ({
              ...f,
              genders: g === "all" ? [] : [g],
              ...(g === "male" ? { placePrefs: [], partnerPrefs: [] } : g === "female" ? { minWealth: null } : {}),
            }))
          }
        />
        <SearchControls
          filters={filters}
          onChange={setFilters}
          resultCount={results.length}
          showGender
          onClear={() => setFilters(emptyFilters())}
          extra={
            wd != null && !filters.weekdays.includes(wd) ? (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, weekdays: [...f.weekdays, wd] }))}
                className="min-h-8 rounded-full border border-dashed border-gold/60 px-2.5 text-xs text-gold-light"
              >
                ＋ {WEEKDAY_LABEL[wd]}曜に来やすい人
              </button>
            ) : null
          }
        />
        {hiddenByRoster > 0 && (
          <p className="text-xs text-dim">
            「しばらく誘わない」「連絡を控える」の {hiddenByRoster}
            人は非表示中です（名簿ステータスの条件を外すと表示）。
          </p>
        )}
        {selectable.length > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-sm text-dim">{selected.size}人を選択中</span>
            <button
              type="button"
              className="min-h-9 px-2 text-sm font-bold text-gold-light underline"
              onClick={() =>
                setSelected((s) => {
                  const n = new Set(s);
                  for (const p of selectable) {
                    if (allSelected) n.delete(p.id);
                    else n.add(p.id);
                  }
                  return n;
                })
              }
            >
              {allSelected ? "表示中の選択を解除" : `表示中の${selectable.length}人をすべて選択`}
            </button>
          </div>
        )}
        <ul className="space-y-2">
          {results.map((p) => {
            const inv = invited.get(p.id);
            return (
              <li key={p.id}>
                <SelectablePersonRow
                  person={p}
                  checked={selected.has(p.id) || !!inv}
                  disabled={!!inv}
                  onToggle={() => toggle(p.id)}
                  note={inv ? <StatusBadge status={inv.status} /> : undefined}
                />
              </li>
            );
          })}
          {results.length === 0 && (
            <li className="rounded-2xl border border-dashed border-edge p-6 text-center text-dim">
              {data.people.length === 0
                ? "まだゲストが登録されていません。「ゲスト」から登録してください。"
                : "条件に合う人がいません。"}
            </li>
          )}
        </ul>
      </div>
    </Sheet>
  );
}
