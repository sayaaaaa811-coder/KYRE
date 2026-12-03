import type { Metadata } from "next";
import { BackupView } from "@/components/guest/BackupView";

export const metadata: Metadata = { title: "バックアップ | KYRE Guest" };

export default function BackupPage() {
  return <BackupView />;
}
