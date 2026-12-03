"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useGuestbook } from "./GuestbookProvider";
import { Btn, MultiChips, Section, Sheet, SingleChips, inputClass } from "./ui";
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
import { describeFilters } from "@/lib/guestbook/people";
import type { Gender, SearchFilters } from "@/lib/guestbook/types";

const MIN_OPTIONS = [null, 1, 2, 3, 4, 5] as const;

/** 絞り込み条件の入力パネル */
export function FilterPanel({
  filters,
  onChange,
  showGender,
}: {
  filters: SearchFilters;
  onChange: (f: SearchFilters) => void;
  showGender: boolean;
}) {
  const { data } = useGuestbook();
  const areaOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of data.people) for (const a of p.areas) set.add(a);
    for (const a of filters.areas) set.add(a);
    return [...set].sort((a, b) => a.localeCompare(b, "ja"));
  }, [data.people, filters.areas]);
  const [areaInput, setAreaInput] = useState("");

  const g = filters.genders;
  const female = g.length === 0 || g.includes("female");
  const male = g.length === 0 || g.includes("male");
  const set = (patch: Partial<SearchFilters>) => onChange({ ...filters, ...patch });
  const looksLabel =
    g.length === 1
      ? g[0] === "female"
        ? "可愛さレベル"
        : "イケメンレベル"
      : "見た目評価（女性=可愛さ／男性=イケメン）";

  return (
    <div className="space-y-4">
      {showGender && (
        <Section title="リスト">
          <MultiChips<Gender>
            options={["female", "male"]}
            value={filters.genders}
            onChange={(genders) =>
              set({
                genders,
                // 片方の性別だけを選んだら、もう一方専用の条件は外す
                ...(genders.length === 1 && genders[0] === "male" ? { placePrefs: [], partnerPrefs: [] } : {}),
                ...(genders.length === 1 && genders[0] === "female" ? { minWealth: null } : {}),
              })
            }
            label={(v) => (v === "female" ? "女性" : "男性")}
          />
        </Section>
      )}
      <Section title="評価（最低値）">
        <p className="text-sm text-dim">{looksLabel}</p>
        <SingleChips
          options={[...MIN_OPTIONS]}
          value={filters.minLooks}
          onChange={(v) => set({ minLooks: v })}
          label={(v) => (v == null ? "指定なし" : `${v}以上`)}
        />
        {male && (
          <>
            <p className="pt-1 text-sm text-dim">お金持ち度{g.length !== 1 && "（男性のみ）"}</p>
            <SingleChips
              options={[...MIN_OPTIONS]}
              value={filters.minWealth}
              onChange={(v) => set({ minWealth: v })}
              label={(v) => (v == null ? "指定なし" : `${v}以上`)}
            />
          </>
        )}
        <p className="text-xs text-dim">最低値を指定すると未評価の人は表示されません。</p>
      </Section>
      {female && (
        <Section title={`女性の条件${g.length !== 1 ? "（指定すると女性のみ）" : ""}`}>
          <p className="text-sm text-dim">好きな場所</p>
          <MultiChips
            options={PLACE_PREFS}
            value={filters.placePrefs}
            onChange={(placePrefs) => set({ placePrefs })}
            label={(v) => PLACE_PREF_LABEL[v]}
          />
          <p className="text-xs text-dim">
            「クラブ」「バー」には「両方」の人も含まれます。「両方」のみなら両方の人だけ。
          </p>
          <p className="pt-1 text-sm text-dim">相手に対する優先条件</p>
          <MultiChips
            options={PARTNER_PREFS}
            value={filters.partnerPrefs}
            onChange={(partnerPrefs) => set({ partnerPrefs })}
            label={(v) => PARTNER_PREF_LABEL[v]}
          />
        </Section>
      )}
      <Section title="誘える用途">
        <MultiChips
          options={PURPOSES}
          value={filters.purposes}
          onChange={(purposes) => set({ purposes })}
          label={(v) => PURPOSE_LABEL[v]}
        />
      </Section>
      <Section title="来やすい曜日・時間">
        <MultiChips
          options={WEEKDAYS}
          value={filters.weekdays}
          onChange={(weekdays) => set({ weekdays })}
          label={(v) => WEEKDAY_LABEL[v]}
        />
        <MultiChips
          options={TIME_SLOTS}
          value={filters.timeSlots}
          onChange={(timeSlots) => set({ timeSlots })}
          label={(v) => TIME_SLOT_LABEL[v]}
        />
        <p className="pt-1 text-sm text-dim">時間の条件</p>
        <MultiChips
          options={TIME_CONDITIONS}
          value={filters.timeConditions}
          onChange={(timeConditions) => set({ timeConditions })}
          label={(v) => TIME_CONDITION_LABEL[v]}
        />
      </Section>
      <Section title="エリア">
        {areaOptions.length > 0 ? (
          <MultiChips
            options={areaOptions}
            value={filters.areas}
            onChange={(areas) => set({ areas })}
            label={(v) => v}
          />
        ) : (
          <p className="text-sm text-dim">ゲストにエリアを登録すると、ここから選べます。</p>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const a = areaInput.trim();
            if (a && !filters.areas.includes(a)) set({ areas: [...filters.areas, a] });
            setAreaInput("");
          }}
        >
          <input
            className={inputClass}
            value={areaInput}
            onChange={(e) => setAreaInput(e.target.value)}
            placeholder="エリア名を入力して追加"
            aria-label="エリア名"
          />
          <Btn type="submit">追加</Btn>
        </form>
      </Section>
      <Section title="名簿ステータス">
        <MultiChips
          options={ROSTER_STATUSES}
          value={filters.rosterStatuses}
          onChange={(rosterStatuses) => set({ rosterStatuses })}
          label={(v) => ROSTER_STATUS_LABEL[v]}
        />
        <p className="text-xs text-dim">何も選ばなければすべてのステータスを表示します。</p>
      </Section>
    </div>
  );
}

/**
 * キーワード・絞り込みボタン・保存した検索条件・適用中の条件チップ・件数表示をまとめたもの。
 * 「ゲスト」画面と予定の「候補を追加」の両方で使う。
 */
export function SearchControls({
  filters,
  onChange,
  resultCount,
  showGender,
  onApplySaved,
  onClear,
  extra,
}: {
  filters: SearchFilters;
  onChange: (f: SearchFilters) => void;
  resultCount: number;
  showGender: boolean;
  onApplySaved?: (f: SearchFilters) => void;
  onClear: () => void;
  extra?: ReactNode;
}) {
  const { data, saveSearch, deleteSearch, toast } = useGuestbook();
  const [panelOpen, setPanelOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const chips = describeFilters(filters, { includeGender: showGender });
  const conditionCount = chips.filter((c) => c.key !== "kw").length;

  const applySaved = (f: SearchFilters) => (onApplySaved ? onApplySaved(f) : onChange(f));

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            type="search"
            className={`${inputClass} pl-9`}
            value={filters.keyword}
            onChange={(e) => onChange({ ...filters, keyword: e.target.value })}
            placeholder="名前・Instagram・紹介者"
            aria-label="キーワード検索"
          />
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" aria-hidden="true">
            ⌕
          </span>
        </div>
        <Btn variant="outline" onClick={() => setPanelOpen(true)} className="shrink-0 font-bold">
          絞り込み
          {conditionCount > 0 && (
            <span className="rounded-full bg-gold-light px-1.5 text-xs text-night">{conditionCount}</span>
          )}
        </Btn>
      </div>

      {(data.savedSearches.length > 0 || chips.length > 0) && (
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {[...data.savedSearches]
            .sort((a, b) => a.name.localeCompare(b.name, "ja"))
            .map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  applySaved(s.filters);
                  toast(`「${s.name}」を呼び出しました`);
                }}
                className="min-h-9 shrink-0 rounded-full border border-gold/40 bg-gold/10 px-3 text-sm whitespace-nowrap text-gold-light"
              >
                ☆ {s.name}
              </button>
            ))}
          {chips.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSaveName("");
                setSaveOpen(true);
              }}
              className="min-h-9 shrink-0 rounded-full border border-dashed border-gold/60 px-3 text-sm whitespace-nowrap text-gold-light"
            >
              ＋ この条件を保存
            </button>
          )}
          {data.savedSearches.length > 0 && (
            <button
              type="button"
              onClick={() => setManageOpen(true)}
              className="min-h-9 shrink-0 rounded-full px-2 text-sm whitespace-nowrap text-dim underline"
            >
              保存条件の管理
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5" aria-live="polite">
        <span className="mr-1 text-sm text-cream">
          <b className="text-lg text-gold-light">{resultCount}</b>件
        </span>
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onChange(c.remove(filters))}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-edge bg-surface-2 px-2.5 text-xs text-cream"
            aria-label={`条件「${c.label}」を外す`}
          >
            {c.label}
            <span aria-hidden="true" className="text-dim">
              ×
            </span>
          </button>
        ))}
        {chips.length > 0 && (
          <button type="button" onClick={onClear} className="min-h-8 px-2 text-xs text-gold-light underline">
            すべてクリア
          </button>
        )}
        {extra}
      </div>

      <Sheet
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        title="絞り込み"
        tall
        z="z-[55]"
        footer={
          <div className="flex gap-3">
            <Btn className="shrink-0" onClick={onClear}>
              クリア
            </Btn>
            <Btn variant="gold" className="flex-1" onClick={() => setPanelOpen(false)}>
              {resultCount}件を表示
            </Btn>
          </div>
        }
      >
        <FilterPanel filters={filters} onChange={onChange} showGender={showGender} />
      </Sheet>

      <Sheet
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="検索条件を保存"
        z="z-[60]"
        footer={
          <Btn
            variant="gold"
            className="w-full"
            disabled={!saveName.trim()}
            onClick={async () => {
              const name = saveName.trim();
              const existing = data.savedSearches.find((s) => s.name === name);
              await saveSearch({
                id: existing?.id ?? newId(),
                name,
                filters,
                createdAt: existing?.createdAt ?? new Date().toISOString(),
              });
              setSaveOpen(false);
              toast(existing ? `「${name}」を上書き保存しました` : `「${name}」を保存しました`);
            }}
          >
            保存
          </Btn>
        }
      >
        <div className="space-y-3">
          <input
            className={inputClass}
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="例: 平日DJ用、合コン候補"
            aria-label="検索条件の名前"
            autoFocus
            maxLength={50}
          />
          <p className="text-sm text-dim">保存する条件: {chips.map((c) => c.label).join("、")}</p>
        </div>
      </Sheet>

      <Sheet open={manageOpen} onClose={() => setManageOpen(false)} title="保存した検索条件" z="z-[60]">
        <ul className="divide-y divide-edge">
          {data.savedSearches.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-bold text-cream">{s.name}</p>
                <p className="truncate text-xs text-dim">
                  {describeFilters(s.filters, { includeGender: true })
                    .map((c) => c.label)
                    .join("、") || "条件なし"}
                </p>
              </div>
              <Btn
                variant="danger"
                className="min-h-9 shrink-0 px-3 text-sm"
                onClick={async () => {
                  await deleteSearch(s.id);
                  toast(`「${s.name}」を削除しました`);
                }}
              >
                削除
              </Btn>
            </li>
          ))}
          {data.savedSearches.length === 0 && <li className="py-3 text-dim">保存した条件はありません。</li>}
        </ul>
      </Sheet>
    </div>
  );
}

export function GenderTabs({
  value,
  onChange,
  counts,
  includeAll = false,
}: {
  value: Gender | "all";
  onChange: (v: Gender | "all") => void;
  counts?: Partial<Record<Gender | "all", number>>;
  includeAll?: boolean;
}) {
  const opts: (Gender | "all")[] = includeAll ? ["all", "female", "male"] : ["female", "male"];
  return (
    <div className="grid auto-cols-fr grid-flow-col rounded-xl border border-edge bg-night p-1" role="tablist">
      {opts.map((o) => (
        <button
          key={o}
          type="button"
          role="tab"
          aria-selected={value === o}
          onClick={() => onChange(o)}
          className={`min-h-10 rounded-lg text-[15px] font-bold transition-colors ${
            value === o ? "bg-gold-light text-night" : "text-dim hover:text-cream"
          }`}
        >
          {o === "all" ? "すべて" : o === "female" ? "女性" : "男性"}
          {counts?.[o] != null && <span className="ml-1 text-xs font-normal">{counts[o]}</span>}
        </button>
      ))}
    </div>
  );
}
