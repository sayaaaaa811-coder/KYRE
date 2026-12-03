import type { Metadata } from "next";
import { GuestsView } from "@/components/guest/GuestsView";

export const metadata: Metadata = { title: "ゲスト | KYRE Guest" };

export default function GuestsPage() {
  return <GuestsView />;
}
