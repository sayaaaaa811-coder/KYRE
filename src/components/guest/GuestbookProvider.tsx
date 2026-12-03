"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { todayInTokyo } from "@/lib/guestbook/datetime";
import { loadAll, newId, write } from "@/lib/guestbook/db";
import type { EventItem, GuestbookData, Invitation, Person, SavedSearch } from "@/lib/guestbook/types";

interface ToastState {
  id: number;
  text: string;
  tone: "info" | "alert";
}

interface GuestbookApi {
  ready: boolean;
  loadError: string | null;
  data: GuestbookData;
  savePerson: (p: Person) => Promise<void>;
  deletePerson: (id: string) => Promise<void>;
  saveEvent: (e: EventItem) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;
  addInvitations: (eventId: string, personIds: string[]) => Promise<{ added: number; skipped: number }>;
  saveInvitation: (inv: Invitation) => Promise<void>;
  removeInvitation: (id: string) => Promise<void>;
  saveSearch: (s: SavedSearch) => Promise<void>;
  deleteSearch: (id: string) => Promise<void>;
  replaceAll: (data: GuestbookData) => Promise<void>;
  toast: (text: string, tone?: "info" | "alert") => void;
}

const EMPTY: GuestbookData = { people: [], events: [], invitations: [], savedSearches: [] };
const Ctx = createContext<GuestbookApi | null>(null);

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [...list, item];
  const next = list.slice();
  next[i] = item;
  return next;
}

export function GuestbookProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<GuestbookData>(EMPTY);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toastState, setToastState] = useState<ToastState | null>(null);
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    let alive = true;
    loadAll()
      .then((d) => {
        if (!alive) return;
        setData(d);
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : "データを読み込めませんでした");
        setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!toastState) return;
    const t = setTimeout(() => setToastState(null), toastState.tone === "alert" ? 5000 : 2200);
    return () => clearTimeout(t);
  }, [toastState]);

  const toast = useCallback((text: string, tone: "info" | "alert" = "info") => {
    setToastState({ id: Date.now(), text, tone });
  }, []);

  const guard = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (e) {
        toast(`保存に失敗しました: ${e instanceof Error ? e.message : "不明なエラー"}`, "alert");
        // 画面を先に更新している操作があるため、保存済みの内容に戻す
        loadAll()
          .then(setData)
          .catch(() => {});
        throw e;
      }
    },
    [toast],
  );

  const api = useMemo<GuestbookApi>(
    () => ({
      ready,
      loadError,
      data,
      toast,
      savePerson: (p) =>
        guard(async () => {
          setData((d) => ({ ...d, people: upsert(d.people, p) }));
          await write({ put: { people: [p] } });
        }),
      deletePerson: (id) =>
        guard(async () => {
          const invIds = dataRef.current.invitations.filter((i) => i.personId === id).map((i) => i.id);
          await write({ delete: { people: [id], invitations: invIds } });
          setData((d) => ({
            ...d,
            people: d.people.filter((p) => p.id !== id),
            invitations: d.invitations.filter((i) => i.personId !== id),
          }));
        }),
      saveEvent: (e) =>
        guard(async () => {
          setData((d) => ({ ...d, events: upsert(d.events, e) }));
          await write({ put: { events: [e] } });
        }),
      deleteEvent: (id) =>
        guard(async () => {
          const invs = dataRef.current.invitations.filter((i) => i.eventId === id);
          // 予定を消しても最終連絡日は失わないよう、名簿の手入力欄へ引き継ぐ
          const now = new Date().toISOString();
          const bumped: Person[] = [];
          for (const inv of invs) {
            if (!inv.contactedAt) continue;
            const day = todayInTokyo(Date.parse(inv.contactedAt));
            const p =
              bumped.find((x) => x.id === inv.personId) ?? dataRef.current.people.find((x) => x.id === inv.personId);
            if (!p || (p.lastContactManual && p.lastContactManual >= day)) continue;
            const next = { ...p, lastContactManual: day, updatedAt: now };
            const idx = bumped.findIndex((x) => x.id === p.id);
            if (idx >= 0) bumped[idx] = next;
            else bumped.push(next);
          }
          await write({ delete: { events: [id], invitations: invs.map((i) => i.id) }, put: { people: bumped } });
          setData((d) => ({
            ...d,
            people: bumped.reduce((list, p) => upsert(list, p), d.people),
            events: d.events.filter((e) => e.id !== id),
            invitations: d.invitations.filter((i) => i.eventId !== id),
          }));
        }),
      addInvitations: (eventId, personIds) =>
        guard(async () => {
          const existing = new Set(
            dataRef.current.invitations.filter((i) => i.eventId === eventId).map((i) => i.personId),
          );
          const now = new Date().toISOString();
          const unique = [...new Set(personIds)];
          const fresh: Invitation[] = unique
            .filter((pid) => !existing.has(pid))
            .map((personId) => ({
              id: newId(),
              eventId,
              personId,
              status: "candidate",
              contactedAt: null,
              plannedCompanions: null,
              actualCompanions: null,
              memo: "",
              createdAt: now,
              updatedAt: now,
            }));
          if (fresh.length > 0) {
            await write({ put: { invitations: fresh } });
            setData((d) => ({ ...d, invitations: [...d.invitations, ...fresh] }));
          }
          return { added: fresh.length, skipped: unique.length - fresh.length };
        }),
      saveInvitation: (inv) =>
        guard(async () => {
          // 画面を先に更新する（連打しても最新の値に積み上がるように）
          setData((d) => ({ ...d, invitations: upsert(d.invitations, inv) }));
          await write({ put: { invitations: [inv] } });
        }),
      removeInvitation: (id) =>
        guard(async () => {
          setData((d) => ({ ...d, invitations: d.invitations.filter((i) => i.id !== id) }));
          await write({ delete: { invitations: [id] } });
        }),
      saveSearch: (s) =>
        guard(async () => {
          await write({ put: { savedSearches: [s] } });
          setData((d) => ({ ...d, savedSearches: upsert(d.savedSearches, s) }));
        }),
      deleteSearch: (id) =>
        guard(async () => {
          await write({ delete: { savedSearches: [id] } });
          setData((d) => ({ ...d, savedSearches: d.savedSearches.filter((s) => s.id !== id) }));
        }),
      replaceAll: (next) =>
        guard(async () => {
          // 1 トランザクションで全消去と書き込みを行うため、失敗時は既存データがそのまま残る
          await write({
            clear: ["people", "events", "invitations", "savedSearches"],
            put: {
              people: next.people,
              events: next.events,
              invitations: next.invitations,
              savedSearches: next.savedSearches,
            },
          });
          setData(next);
        }),
    }),
    [ready, loadError, data, toast, guard],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-36 z-[70] flex justify-center px-4" aria-live="polite">
        {toastState && (
          <p
            key={toastState.id}
            role="status"
            className={`animate-fade-in max-w-sm rounded-full px-5 py-3 text-center text-sm font-medium shadow-xl ${
              toastState.tone === "alert" ? "bg-rose-700 text-white" : "bg-gold-light text-night"
            }`}
          >
            {toastState.text}
          </p>
        )}
      </div>
    </Ctx.Provider>
  );
}

export function useGuestbook(): GuestbookApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("GuestbookProvider がありません");
  return v;
}
