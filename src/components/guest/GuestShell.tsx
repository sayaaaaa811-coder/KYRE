"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { GuestbookProvider } from "./GuestbookProvider";

const NAV = [
  { href: "/dj", label: "予定", icon: "◷", match: (p: string) => p === "/dj" || p.startsWith("/dj/events") },
  { href: "/dj/guests", label: "ゲスト", icon: "☺", match: (p: string) => p.startsWith("/dj/guests") },
];

export function GuestShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/dj";
  return (
    <GuestbookProvider>
      <div className="theme-night min-h-dvh bg-night text-cream">
        <header className="mx-auto flex max-w-3xl items-center justify-between px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <Link href="/dj" className="text-xs font-bold tracking-[0.3em] text-gold">
            KYRE GUEST
          </Link>
          <Link
            href="/dj/backup"
            className={`inline-flex min-h-10 items-center text-xs ${pathname.startsWith("/dj/backup") ? "text-gold-light" : "text-dim hover:text-cream"}`}
          >
            バックアップ
          </Link>
        </header>
        <main className="mx-auto max-w-3xl px-4 pb-[calc(10rem+env(safe-area-inset-bottom))]">{children}</main>
        <nav
          className="fixed inset-x-0 bottom-0 z-40 border-t border-edge bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
          aria-label="メインナビゲーション"
        >
          <ul className="mx-auto grid max-w-3xl grid-cols-2">
            {NAV.map((n) => {
              const active = n.match(pathname);
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-16 flex-col items-center justify-center gap-0.5 text-sm font-bold ${active ? "text-gold-light" : "text-dim"}`}
                  >
                    <span aria-hidden="true" className="text-lg leading-none">
                      {n.icon}
                    </span>
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </GuestbookProvider>
  );
}
