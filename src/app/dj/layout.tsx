import type { Metadata, Viewport } from "next";
import { GuestShell } from "@/components/guest/GuestShell";

export const metadata: Metadata = {
  title: "KYRE Guest",
  description: "DJ出演・イベント集客・ゲスト管理（自分専用・データはこのブラウザに保存）",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0b0b0d",
  colorScheme: "dark",
};

export default function DjLayout({ children }: LayoutProps<"/dj">) {
  return <GuestShell>{children}</GuestShell>;
}
