"use server";
import { redirect } from "next/navigation";
export async function handleUserSubmit(_state: { error: string }, data: FormData) {
  const name = String(data.get("name") || "").trim();
  const email = String(data.get("email") || "").trim();
  const password = String(data.get("password") || "");
  if (!name || !email || !password) return { error: "Completá todos los campos." };
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/auth/register`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, email, password }), cache: "no-store",
    });
    if (response.status === 409) return { error: "Ya existe una cuenta con ese email." };
    if (!response.ok) return { error: "No pudimos registrar la cuenta. Revisá tus datos." };
  } catch { return { error: "No pudimos conectar con el servidor." }; }
  redirect("/login?registered=1");
}
