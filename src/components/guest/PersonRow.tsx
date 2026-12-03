"use client";

import type { ReactNode } from "react";
import { RosterBadge, Stars } from "./ui";
import { formatDateTimeJa } from "@/lib/guestbook/datetime";
import { PLACE_PREF_LABEL, PURPOSE_LABEL } from "@/lib/guestbook/labels";
import type { Person } from "@/lib/guestbook/types";

export function PersonSummary({ person, lastContact }: { person: Person; lastContact?: string | null }) {
  return (
    <span className="block min-w-0">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span
          className={`text-xs ${person.gender === "female" ? "text-pink-300" : "text-sky-300"}`}
          aria-label={person.gender === "female" ? "女性" : "男性"}
        >
          {person.gender === "female" ? "♀" : "♂"}
        </span>
        <span className="text-base font-bold text-cream">{person.name}</span>
        {person.instagram && <span className="truncate text-xs text-dim">@{person.instagram}</span>}
        {person.rosterStatus !== "ok" && <RosterBadge status={person.rosterStatus} />}
      </span>
      <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
        {person.gender === "female" ? (
          <>
            <Stars value={person.cuteness} label="可愛さ" />
            {person.placePref !== "unknown" && (
              <span className="text-xs text-dim">{PLACE_PREF_LABEL[person.placePref]}派</span>
            )}
          </>
        ) : (
          <>
            <Stars value={person.looks} label="イケメン" />
            <Stars value={person.wealth} label="お金" />
          </>
        )}
        {person.purposes.length > 0 && (
          <span className="text-xs text-dim">{person.purposes.map((p) => PURPOSE_LABEL[p]).join("・")}</span>
        )}
        {person.areas.length > 0 && <span className="text-xs text-dim">{person.areas.join("・")}</span>}
        {lastContact !== undefined && (
          <span className="text-xs text-dim">
            最終連絡 {lastContact ? formatDateTimeJa(lastContact).split(" ")[0] : "なし"}
          </span>
        )}
      </span>
    </span>
  );
}

export function SelectablePersonRow({
  person,
  checked,
  disabled,
  onToggle,
  note,
}: {
  person: Person;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  note?: ReactNode;
}) {
  return (
    <label
      className={`flex items-center gap-3 rounded-2xl border px-3 py-3 ${
        disabled ? "border-edge/60 opacity-60" : checked ? "border-gold-light bg-gold/10" : "border-edge bg-surface"
      }`}
    >
      <input
        type="checkbox"
        className="h-6 w-6 shrink-0 accent-[#e2c992]"
        checked={checked}
        disabled={disabled}
        onChange={onToggle}
        aria-label={`${person.name}を選択`}
      />
      <span className="min-w-0 flex-1">
        <PersonSummary person={person} />
      </span>
      {note}
    </label>
  );
}
