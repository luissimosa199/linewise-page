import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

// Share one validation within the current server render, never across users.
export const getSessionToken = cache(async () => {
  const token = (await cookies()).get("token")?.value;
  if (!token) return null;

  const profile = await fetch(`${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/profile`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  }).catch(() => null);

  return profile?.ok ? token : null;
});

export async function requireToken() {
  const token = await getSessionToken();
  if (!token) redirect("/login");
  return token;
}
