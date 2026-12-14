import { useMessages } from "@/lib/i18n";

export type InboxMessages = ReturnType<typeof useInboxMessages>;

export function useInboxMessages() {
  return useMessages("inbox");
}
