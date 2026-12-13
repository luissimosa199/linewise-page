import { requireToken } from "@/utils/auth";
import { redirect } from "next/navigation";
import { TicketsRequest } from "@/types";

const LINEWISE_APP_URL = process.env.NEXT_PUBLIC_LINEWISE_APP_URL as string;

export const getTickets = async (page = 1, limit = 10) => {
  const token = await requireToken();
  const response = await fetch(
    `${LINEWISE_APP_URL}/tickets?page=${page}&limit=${limit}`,
    {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (response.status === 401) redirect("/login");
  if (!response.ok) {
    console.log("error", response.statusText);
    return {
      error: response.statusText,
    };
  }

  if (response.status === 204) {
    console.log("error", response.statusText);
    return {
      error: response.statusText,
    };
  }

  const data = (await response.json().catch((error) => {
    throw new Error(error);
  })) as TicketsRequest;

  if (!data.tickets) return { tickets: [], error: "This user has no tickets yet." };
  return data;
};
