"use client";

import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  INVITATION_STATUS_CLASS,
  INVITATION_STATUS_ICON,
  INVITATION_STATUS_LABEL,
  ROSTER_STATUS_CLASS,
  ROSTER_STATUS_LABEL,
} from "@/lib/guestbook/labels";
import type { InvitationStatus, RosterStatus } from "@/lib/guestbook/types";

type Variant = "gold" | "outline" | "ghost" | "danger" | "plain";

const BTN: Record<Variant, string> = {
  gold: "bg-gold-light text-night font-bold hover:bg-[#ecd6a6] disabled:bg-edge disabled:text-dim",
  outline: "border border-gold/60 text-gold-light hover:bg-gold/10 disabled:border-edge disabled:text-dim",
  ghost: "text-dim hover:text-cream",
  danger: "border border-rose-500/60 text-rose-300 hover:bg-rose-500/10",
  plain: "bg-surface-2 text-cream border border-edge hover:border-gold/50",
};

export function Btn({
  variant = "plain",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-[15px] transition-colors disabled:cursor-not-allowed ${BTN[variant]} ${className}`}
      {...props}
    />
  );
}

/** 画面下からせり上がるシート（デスクトップでは中央のパネル） */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  tall = false,
  z = "z-50",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  tall?: boolean;
  z?: string;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    const body = document.body;
    const prevOverflow = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      body.style.overflow = prevOverflow;
      prev?.focus?.();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  // backdrop-filter などを持つ親の中でも画面全体に重なるよう、body 直下に描画する
  return createPortal(
    <div className={`theme-night fixed inset-0 ${z} flex items-end justify-center sm:items-center sm:p-6`}>
      <div className="absolute inset-0 bg-black/70" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`animate-fade-in relative flex w-full max-w-2xl flex-col rounded-t-3xl border border-edge bg-surface shadow-2xl outline-none sm:rounded-3xl ${
          tall ? "h-[94dvh] sm:h-[88dvh]" : "max-h-[92dvh]"
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-edge px-5 py-3">
          <h2 id={titleId} className="text-lg font-bold text-cream">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-2xl text-dim hover:text-cream"
            aria-label="閉じる"
          >
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && (
          <div className="border-t border-edge px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      z="z-[60]"
      footer={
        <div className="flex gap-3">
          <Btn className="flex-1" onClick={onCancel}>
            キャンセル
          </Btn>
          <Btn
            variant={danger ? "danger" : "gold"}
            className={`flex-1 ${danger ? "bg-rose-600/20 font-bold" : ""}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Btn>
        </div>
      }
    >
      <div className="space-y-2 text-[15px] leading-relaxed text-cream">{body}</div>
    </Sheet>
  );
}

export function Chip({
  selected,
  onClick,
  children,
  className = "",
  ...rest
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex min-h-10 items-center gap-1 rounded-full border px-3.5 text-sm transition-colors ${
        selected
          ? "border-gold-light bg-gold-light/15 font-bold text-gold-light"
          : "border-edge bg-surface-2 text-cream hover:border-gold/50"
      } ${className}`}
      {...rest}
    >
      {selected && <span aria-hidden="true">✓</span>}
      {children}
    </button>
  );
}

/** 複数選択のチップ群 */
export function MultiChips<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: T[];
  value: T[];
  onChange: (v: T[]) => void;
  label: (v: T) => string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <Chip
          key={String(o)}
          selected={value.includes(o)}
          onClick={() => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o])}
        >
          {label(o)}
        </Chip>
      ))}
    </div>
  );
}

/** 単一選択のチップ群 */
export function SingleChips<T extends string | number | null>({
  options,
  value,
  onChange,
  label,
}: {
  options: T[];
  value: T;
  onChange: (v: T) => void;
  label: (v: T) => string;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {options.map((o) => (
        <Chip
          key={String(o)}
          selected={value === o}
          onClick={() => onChange(o)}
          role="radio"
          aria-checked={value === o}
        >
          {label(o)}
        </Chip>
      ))}
    </div>
  );
}

export function Field({
  label,
  hint,
  required,
  children,
  htmlFor,
}: {
  label: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-bold text-dim">
        {label}
        {required && <span className="ml-1 text-gold-light">必須</span>}
      </label>
      {children}
      {hint && <div className="text-xs leading-relaxed text-dim">{hint}</div>}
    </div>
  );
}

export const inputClass =
  "w-full min-h-11 rounded-xl border border-edge bg-night px-3 text-base text-cream placeholder:text-zinc-600 focus:border-gold-light focus:outline-none";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-2xl border border-edge p-4">
      <legend className="px-1 text-xs font-bold tracking-widest text-gold">{title}</legend>
      {children}
    </fieldset>
  );
}

export function StatusBadge({ status, className = "" }: { status: InvitationStatus; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold ${INVITATION_STATUS_CLASS[status]} ${className}`}
    >
      <span aria-hidden="true">{INVITATION_STATUS_ICON[status]}</span>
      {INVITATION_STATUS_LABEL[status]}
    </span>
  );
}

export function RosterBadge({ status }: { status: RosterStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[11px] ${ROSTER_STATUS_CLASS[status]}`}
    >
      {ROSTER_STATUS_LABEL[status]}
    </span>
  );
}

/** 0以上の整数を −/＋ で入力（キーボード入力も可） */
export function CountStepper({
  value,
  onChange,
  label,
  min = 0,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  label: string;
  min?: number;
}) {
  const v = value ?? 0;
  return (
    <div className="inline-flex items-center rounded-xl border border-edge bg-night" role="group" aria-label={label}>
      <button
        type="button"
        className="h-10 w-10 text-xl text-cream disabled:text-zinc-700"
        onClick={() => onChange(Math.max(min, v - 1))}
        disabled={v <= min}
        aria-label={`${label}を減らす`}
      >
        −
      </button>
      <input
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        className="h-10 w-10 bg-transparent text-center text-base font-bold text-cream focus:outline-none"
        value={value == null ? "" : String(value)}
        placeholder="0"
        onChange={(e) => {
          const s = e.target.value.normalize("NFKC").replace(/[^0-9]/g, "");
          onChange(s === "" ? null : Math.min(99, Number(s)));
        }}
      />
      <button
        type="button"
        className="h-10 w-10 text-xl text-cream"
        onClick={() => onChange(Math.min(99, v + 1))}
        aria-label={`${label}を増やす`}
      >
        ＋
      </button>
    </div>
  );
}

export function RatingPicker({
  value,
  onChange,
  label,
}: {
  value: number | null;
  onChange: (v: 1 | 2 | 3 | 4 | 5 | null) => void;
  label: string;
}) {
  const opts = [null, 1, 2, 3, 4, 5] as const;
  return (
    <div className="grid grid-cols-[1.6fr_repeat(5,1fr)] gap-1.5" role="radiogroup" aria-label={label}>
      {opts.map((o) => (
        <Chip
          key={String(o)}
          selected={value === o}
          onClick={() => onChange(o)}
          role="radio"
          aria-checked={value === o}
          className="justify-center px-1"
        >
          {o == null ? "未評価" : o}
        </Chip>
      ))}
    </div>
  );
}

export function Stars({ value, label }: { value: number | null; label: string }) {
  if (value == null) return <span className="text-xs text-zinc-500">{label}未評価</span>;
  return (
    <span className="text-xs text-gold-light" aria-label={`${label}${value}`}>
      {label}
      <span aria-hidden="true">{"★".repeat(value)}</span>
      <span aria-hidden="true" className="text-zinc-700">
        {"★".repeat(5 - value)}
      </span>
    </span>
  );
}
