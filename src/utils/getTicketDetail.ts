import { requireToken } from "@/utils/auth";
import { redirect } from "next/navigation";
import { Ticket } from "@/types";

const LINEWISE_APP_URL = process.env.NEXT_PUBLIC_LINEWISE_APP_URL as string;

export const getTicketDetails = async (
  _id: string
): Promise<Ticket | Error> => {
  const token = await requireToken();
  const response = await fetch(`${LINEWISE_APP_URL}/tickets/${encodeURIComponent(_id)}`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
  });

  if (response.status === 401) redirect("/login");
  if (!response.ok) {
    console.log("error", response.statusText);
    return new Error(response.statusText);
  }

  // Nest returns an empty body when the ticket is missing or belongs to someone else.
  const body = await response.text();
  const ticket: Ticket | null = body ? JSON.parse(body) : null;
  return ticket ?? new Error("No se encontró el ticket.");
};
