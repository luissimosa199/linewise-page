import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

// Share one validation within the current server render, never across users.
export const getSession = cache(async () => {
  const token = (await cookies()).get("token")?.value;
  if (!token) return null;

  const profile = await fetch(`${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/profile`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  }).catch(() => null);

  if (!profile?.ok) return null;
  const user: { userId?: string; username?: string } | null = await profile.json().catch(() => null);
  return { token, identity: user?.userId ?? user?.username };
});

export async function getSessionToken() {
  return (await getSession())?.token ?? null;
}

export async function requireToken() {
  const token = await getSessionToken();
  if (!token) redirect("/login");
  return token;
}
