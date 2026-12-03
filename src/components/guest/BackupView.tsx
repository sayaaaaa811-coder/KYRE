"use client";

import { useRef, useState } from "react";
import { useGuestbook } from "./GuestbookProvider";
import { Btn, ConfirmSheet } from "./ui";
import { buildBackup, parseBackup } from "@/lib/guestbook/backup";
import { formatDateTimeJa, isoInTokyo } from "@/lib/guestbook/datetime";
import type { GuestbookData } from "@/lib/guestbook/types";

const MAX_FILE = 20 * 1024 * 1024;

export function BackupView() {
  const { data, replaceAll, toast } = useGuestbook();
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    data: GuestbookData;
    exportedAt: string;
    warnings: string[];
    fileName: string;
  } | null>(null);

  const exportJson = () => {
    const backup = buildBackup(data, new Date().toISOString());
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kyre-guest-backup-${isoInTokyo(Date.now()).replace(/[-:]/g, "").replace("T", "-")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("バックアップを書き出しました");
  };

  const onFile = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    if (file.size > MAX_FILE) {
      setError("ファイルが大きすぎます（20MBまで）。");
      return;
    }
    const text = await file.text();
    const result = parseBackup(text);
    if (!result.ok) {
      setError(`${result.error} 現在のデータは変更していません。`);
      return;
    }
    setPending({ data: result.data, exportedAt: result.exportedAt, warnings: result.warnings, fileName: file.name });
  };

  const count = (d: GuestbookData) =>
    `人物 ${d.people.length}人・予定 ${d.events.length}件・招待 ${d.invitations.length}件・保存した検索条件 ${d.savedSearches.length}件`;

  return (
    <div className="space-y-5 pt-3 pb-8">
      <h1 className="text-2xl font-bold text-cream">バックアップ</h1>

      <section className="space-y-2 rounded-2xl border border-gold/40 bg-gold/5 p-4 text-sm leading-relaxed text-cream">
        <h2 className="font-bold text-gold-light">データの保存場所について</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>データはこのブラウザ（IndexedDB）の中だけに保存されます。外部のサーバーには送信しません。</li>
          <li>別の端末・別のブラウザとは自動で同期されません。</li>
          <li>
            機種変更やブラウザのデータ削除に備えて、定期的にJSONで書き出してください。書き出したファイルを別の端末で「復元」すると移行できます。
          </li>
          <li>プライベートブラウズ（シークレットモード）では、閉じるとデータが消えることがあります。</li>
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border border-edge bg-surface p-4">
        <h2 className="font-bold text-cream">書き出し（エクスポート）</h2>
        <p className="text-sm text-dim">現在のデータ: {count(data)}</p>
        <Btn variant="gold" onClick={exportJson}>
          JSONを書き出す
        </Btn>
      </section>

      <section className="space-y-3 rounded-2xl border border-edge bg-surface p-4">
        <h2 className="font-bold text-cream">復元（インポート）</h2>
        <p className="text-sm text-dim">
          書き出したJSONファイルを選ぶと、内容を確認してから現在のデータと置き換えます。壊れたファイルや形式の違うファイルは取り込まず、現在のデータはそのまま残ります。
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
          data-testid="restore-input"
        />
        <Btn variant="outline" onClick={() => fileRef.current?.click()}>
          ファイルを選んで復元
        </Btn>
        {error && (
          <p className="rounded-xl border border-rose-500/60 bg-rose-500/10 p-3 text-sm text-rose-200" role="alert">
            {error}
          </p>
        )}
      </section>

      <ConfirmSheet
        open={pending != null}
        title="データを置き換えますか？"
        danger
        confirmLabel="置き換える"
        body={
          pending && (
            <>
              <p>
                「{pending.fileName}」（{formatDateTimeJa(pending.exportedAt)}{" "}
                書き出し）の内容で、このブラウザのデータをすべて置き換えます。
              </p>
              <p className="text-sm text-dim">復元する内容: {count(pending.data)}</p>
              <p className="text-sm text-amber-200">
                現在のデータ（{count(data)}）は消えます。必要なら先に書き出してください。
              </p>
              {pending.warnings.map((w) => (
                <p key={w} className="text-sm text-dim">
                  ※ {w}
                </p>
              ))}
            </>
          )
        }
        onCancel={() => setPending(null)}
        onConfirm={async () => {
          if (!pending) return;
          try {
            await replaceAll(pending.data);
            toast("復元しました");
          } catch {
            setError("復元に失敗しました。現在のデータは変更されていません。");
          }
          setPending(null);
        }}
      />
    </div>
  );
}
