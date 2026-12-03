import type { Metadata } from "next";
import { EventDetail } from "@/components/guest/EventDetail";

export const metadata: Metadata = { title: "予定 | KYRE Guest" };

export default async function EventPage({ params }: PageProps<"/dj/events/[id]">) {
  const { id } = await params;
  return <EventDetail id={id} />;
}
