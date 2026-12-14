"use client";

import { useLocal } from "./workspace";

// TODO(linewise-api): replace sandbox events with the authenticated delivery feed.
export type Delivery = {
  id: string;
  documentId: string;
  endpoint: string;
  event: string;
  status: number;
  timestamp: string;
  attempt: number;
};
const deliveries: Delivery[] = [
  {
    id: "evt_demo_427",
    documentId: "doc_demo_01",
    endpoint: "https://example.com/receipts",
    event: "document.verified",
    status: 503,
    timestamp: "2026-05-14T15:32:10Z",
    attempt: 1,
  },
  {
    id: "evt_demo_426",
    documentId: "doc_demo_02",
    endpoint: "https://example.com/receipts",
    event: "document.created",
    status: 200,
    timestamp: "2026-05-14T15:30:00Z",
    attempt: 1,
  },
];
export function useDeliveries() {
  return useLocal("deliveries", deliveries);
}
