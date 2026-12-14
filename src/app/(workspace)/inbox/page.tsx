import { Suspense } from "react";
import { DocumentInbox } from "@/components/inbox/DocumentInbox";

export default function InboxPage() {
  return <Suspense fallback={null}><DocumentInbox /></Suspense>;
}
