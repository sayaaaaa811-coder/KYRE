/**
 * IndexedDB への保存（ブラウザ専用）。
 * ストア: people / events / invitations / savedSearches
 * 招待は (eventId, personId) の一意インデックスで同じ人の重複追加を防ぐ。
 */
import type { EventItem, GuestbookData, Invitation, Person, SavedSearch } from "./types";

const DB_NAME = "kyre-guest";
const DB_VERSION = 1;

export type StoreName = "people" | "events" | "invitations" | "savedSearches";
const STORES: StoreName[] = ["people", "events", "invitations", "savedSearches"];

let dbPromise: Promise<IDBDatabase> | null = null;

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("このブラウザでは IndexedDB を利用できません"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("people")) db.createObjectStore("people", { keyPath: "id" });
      if (!db.objectStoreNames.contains("events")) db.createObjectStore("events", { keyPath: "id" });
      if (!db.objectStoreNames.contains("invitations")) {
        const s = db.createObjectStore("invitations", { keyPath: "id" });
        s.createIndex("eventId", "eventId");
        s.createIndex("personId", "personId");
        s.createIndex("eventPerson", ["eventId", "personId"], { unique: true });
      }
      if (!db.objectStoreNames.contains("savedSearches")) db.createObjectStore("savedSearches", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export async function loadAll(): Promise<GuestbookData> {
  const db = await openDb();
  const tx = db.transaction(STORES, "readonly");
  const [people, events, invitations, savedSearches] = await Promise.all([
    promisify(tx.objectStore("people").getAll() as IDBRequest<Person[]>),
    promisify(tx.objectStore("events").getAll() as IDBRequest<EventItem[]>),
    promisify(tx.objectStore("invitations").getAll() as IDBRequest<Invitation[]>),
    promisify(tx.objectStore("savedSearches").getAll() as IDBRequest<SavedSearch[]>),
  ]);
  return { people, events, invitations, savedSearches };
}

export interface WriteOps {
  put?: Partial<Record<StoreName, unknown[]>>;
  delete?: Partial<Record<StoreName, string[]>>;
  /** 指定ストアを空にしてから put する（復元用） */
  clear?: StoreName[];
}

/** 複数ストアへの書き込みを 1 トランザクションで行う。途中で失敗したらすべて取り消される */
export async function write(ops: WriteOps): Promise<void> {
  const db = await openDb();
  const names = new Set<StoreName>([
    ...(ops.clear ?? []),
    ...(Object.keys(ops.put ?? {}) as StoreName[]),
    ...(Object.keys(ops.delete ?? {}) as StoreName[]),
  ]);
  if (names.size === 0) return;
  const tx = db.transaction([...names], "readwrite");
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("保存を中止しました"));
    tx.onerror = () => reject(tx.error);
  });
  try {
    for (const name of ops.clear ?? []) tx.objectStore(name).clear();
    for (const [name, ids] of Object.entries(ops.delete ?? {}) as [StoreName, string[]][]) {
      for (const id of ids) tx.objectStore(name).delete(id);
    }
    for (const [name, items] of Object.entries(ops.put ?? {}) as [StoreName, unknown[]][]) {
      for (const item of items) tx.objectStore(name).put(item);
    }
  } catch (e) {
    tx.abort();
    throw e;
  }
  await done;
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
