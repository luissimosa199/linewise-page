"use server";

import { redirect } from "next/navigation";

export type ForgotPasswordState = {
  sent: boolean;
  error: "" | "invalid" | "offline";
};

export type ResetPasswordState = {
  error: "" | "mismatch" | "short" | "invalid_token" | "offline";
};

export async function requestPasswordReset(
  _state: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const email = String(formData.get("email") || "").trim();
  const locale = formData.get("locale") === "es" ? "es" : "en";
  if (!email || !email.includes("@")) {
    return { sent: false, error: "invalid" };
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/auth/forgot-password`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, locale }),
        cache: "no-store",
      },
    );
    if (!response.ok) {
      return { sent: false, error: "offline" };
    }
    return { sent: true, error: "" };
  } catch {
    return { sent: false, error: "offline" };
  }
}

export async function confirmPasswordReset(
  _state: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const token = String(formData.get("token") || "").trim();
  const password = String(formData.get("password") || "");
  const confirm = String(formData.get("confirmPassword") || "");

  if (!token) return { error: "invalid_token" };
  if (password.length < 6) return { error: "short" };
  if (password !== confirm) return { error: "mismatch" };

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/auth/reset-password`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
        cache: "no-store",
      },
    );
    if (response.status === 400) {
      return { error: "invalid_token" };
    }
    if (!response.ok) {
      return { error: "offline" };
    }
  } catch {
    return { error: "offline" };
  }

  redirect("/login?reset=1");
}
