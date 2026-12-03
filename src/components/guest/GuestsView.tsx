"use client";

import { useMemo, useState } from "react";
import { useGuestbook } from "./GuestbookProvider";
import { PersonSheet } from "./PersonSheet";
import { PersonSummary, SelectablePersonRow } from "./PersonRow";
import { GenderTabs, SearchControls } from "./SearchControls";
import { Btn, Sheet } from "./ui";
import { useNow } from "./useNow";
import { eventEndsAt, eventSortKey, formatDateJa } from "@/lib/guestbook/datetime";
import { emptyFilters, lastContactOf, searchPeople } from "@/lib/guestbook/people";
import type { Gender, SearchFilters } from "@/lib/guestbook/types";

export function GuestsView() {
  const { data, ready, addInvitations, toast } = useGuestbook();
  const [tab, setTab] = useState<Gender>("female");
  const [filters, setFilters] = useState<SearchFilters>(() => ({ ...emptyFilters(), genders: ["female"] }));
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pickEvent, setPickEvent] = useState(false);

  const effective = useMemo(() => ({ ...filters, genders: [tab] }), [filters, tab]);
  const results = useMemo(() => searchPeople(data.people, effective), [data.people, effective]);
  const counts = useMemo(
    () => ({
      female: data.people.filter((p) => p.gender === "female").length,
      male: data.people.filter((p) => p.gender === "male").length,
    }),
    [data.people],
  );

  const changeTab = (g: Gender) => {
    setTab(g);
    setSelected(new Set());
    // 性別専用の条件は切り替え時に外す
    setFilters((f) => ({
      ...f,
      genders: [g],
      ...(g === "male" ? { placePrefs: [], partnerPrefs: [] } : { minWealth: null }),
    }));
  };

  const now = useNow();
  const upcoming = useMemo(() => {
    return data.events.filter((e) => eventEndsAt(e) >= now).sort((a, b) => eventSortKey(a) - eventSortKey(b));
  }, [data.events, now]);

  const editingPerson = editing?.id ? (data.people.find((p) => p.id === editing.id) ?? null) : null;

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-20 -mx-4 space-y-3 border-b border-edge bg-night/95 px-4 pt-3 pb-3 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-cream">ゲスト</h1>
          <button
            type="button"
            onClick={() => {
              setSelectMode((v) => !v);
              setSelected(new Set());
            }}
            className="min-h-10 rounded-full border border-edge px-3 text-sm text-cream"
            aria-pressed={selectMode}
          >
            {selectMode ? "選択をやめる" : "選んで予定に追加"}
          </button>
        </div>
        <GenderTabs value={tab} onChange={(v) => v !== "all" && changeTab(v)} counts={counts} />
        <SearchControls
          filters={effective}
          onChange={(f) => setFilters(f)}
          resultCount={results.length}
          showGender={false}
          onApplySaved={(f) => {
            const g = f.genders.length === 1 ? f.genders[0] : tab;
            setTab(g);
            setFilters({ ...f, genders: [g] });
          }}
          onClear={() => setFilters({ ...emptyFilters(), genders: [tab] })}
        />
      </div>

      {!ready ? (
        <p className="py-10 text-center text-dim">読み込み中…</p>
      ) : results.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-edge p-8 text-center text-dim">
          {counts[tab] === 0 ? (
            <>
              <p className="text-cream">{tab === "female" ? "女性" : "男性"}のゲストはまだいません。</p>
              <p className="mt-1 text-sm">名前だけで登録できます。ほかの項目は後から埋められます。</p>
            </>
          ) : (
            <p>条件に合う人がいません。条件を外してみてください。</p>
          )}
        </div>
      ) : (
        <ul className="space-y-2 pb-4">
          {results.map((p) =>
            selectMode ? (
              <li key={p.id}>
                <SelectablePersonRow
                  person={p}
                  checked={selected.has(p.id)}
                  onToggle={() =>
                    setSelected((s) => {
                      const n = new Set(s);
                      if (n.has(p.id)) n.delete(p.id);
                      else n.add(p.id);
                      return n;
                    })
                  }
                />
              </li>
            ) : (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setEditing({ id: p.id })}
                  className="w-full rounded-2xl border border-edge bg-surface px-4 py-3 text-left hover:border-gold/50"
                >
                  <PersonSummary person={p} lastContact={lastContactOf(p, data.invitations)} />
                </button>
              </li>
            ),
          )}
        </ul>
      )}

      {/* スクロール中でも押しやすい位置に主要ボタンを固定 */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex justify-end px-4">
        <div className="pointer-events-auto mx-auto flex w-full max-w-3xl justify-end gap-2">
          {selectMode ? (
            <Btn
              variant="gold"
              className="min-h-13 rounded-2xl px-6 text-base shadow-xl shadow-black/60"
              disabled={selected.size === 0}
              onClick={() => setPickEvent(true)}
            >
              {selected.size}人を予定に追加
            </Btn>
          ) : (
            <Btn
              variant="gold"
              className="min-h-13 rounded-2xl px-6 text-base shadow-xl shadow-black/60"
              onClick={() => setEditing({ id: null })}
            >
              ＋ {tab === "female" ? "女性" : "男性"}を登録
            </Btn>
          )}
        </div>
      </div>

      <PersonSheet
        open={editing != null}
        person={editingPerson}
        defaultGender={tab}
        onClose={() => setEditing(null)}
        onOpenPerson={(id) => {
          const p = data.people.find((x) => x.id === id);
          if (p && p.gender !== tab) changeTab(p.gender);
          setEditing({ id });
        }}
      />

      <Sheet open={pickEvent} onClose={() => setPickEvent(false)} title={`${selected.size}人を追加する予定`}>
        {upcoming.length === 0 ? (
          <p className="text-dim">これからの予定がありません。先に「予定」から作成してください。</p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="w-full rounded-2xl border border-edge bg-surface-2 px-4 py-3 text-left hover:border-gold/50"
                  onClick={async () => {
                    const r = await addInvitations(e.id, [...selected]);
                    toast(`${r.added}人を「${e.title}」の候補に追加${r.skipped ? `（${r.skipped}人は追加済み）` : ""}`);
                    setPickEvent(false);
                    setSelected(new Set());
                    setSelectMode(false);
                  }}
                >
                  <span className="text-sm text-gold-light">{formatDateJa(e.date)}</span>
                  <span className="ml-2 font-bold text-cream">{e.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </div>
  );
}
