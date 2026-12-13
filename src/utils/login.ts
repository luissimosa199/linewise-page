"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

type State = { error: string };
export async function login(_state: State, formData: FormData): Promise<State> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  if (!email || !password) return { error: "Ingresá tu email y contraseña." };
  let token: string;
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/auth/login`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }), cache: "no-store",
    });
    if (!response.ok) return { error: "Email o contraseña incorrectos." };
    token = (await response.json()).access_token;
    if (!token) return { error: "No pudimos iniciar sesión." };
  } catch { return { error: "No pudimos conectar con el servidor." }; }
  (await cookies()).set("token", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
  redirect("/dashboard");
}
export async function logout() {
  (await cookies()).delete("token");
  redirect("/login");
}
