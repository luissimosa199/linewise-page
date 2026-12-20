"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, Braces, ReceiptText } from "lucide-react";
import { LineWiseLogo } from "@/components/LineWiseLogo";
import { VerifiedBadge } from "@/components/ui/status-badges";
import { LanguageThemeControls, useI18n } from "@/lib/i18n";
import { formatDate, formatMoney } from "@/lib/format";
import { login } from "@/utils/login";
import { handleUserSubmit } from "@/utils/handleUserSubmit";
import {
  confirmPasswordReset,
  requestPasswordReset,
} from "@/utils/passwordReset";
import { CopyButton, useLabels } from "../(workspace)/settings/shared";

function Header() {
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 p-4 sm:px-8">
        <Link href="/">
          <LineWiseLogo className="h-7 w-auto sm:h-8" />
        </Link>
        <LanguageThemeControls />
      </div>
    </header>
  );
}

export function AuthForm({
  register = false,
  registered = false,
  reset = false,
}) {
  const l = useLabels();
  const [state, action, pending] = useActionState(
    register ? handleUserSubmit : login,
    { error: "" },
  );
  const error = state.error.includes("servidor")
    ? l.offline
    : state.error.includes("Ya existe")
    ? l.duplicateEmail
    : register
    ? l.failed
    : l.wrong;
  return (
    <>
      <Header />
      <main className="mx-auto max-w-md p-4 pt-12 sm:pt-24">
        <form action={action} className="lw-card space-y-5 p-6 sm:p-8">
          <h1 className="lw-title">{register ? l.new : l.welcome}</h1>
          {registered && (
            <p role="status" className="lw-muted">
              {l.registered}
            </p>
          )}
          {reset && (
            <p role="status" className="text-[var(--status-verified-fg)]">
              {l.passwordResetDone}
            </p>
          )}
          {register && (
            <label className="block">
              {l.name}
              <input
                className="lw-input mt-1 block w-full"
                name="name"
                required
                autoComplete="name"
              />
            </label>
          )}
          <label className="block">
            {l.email}
            <input
              className="lw-input mt-1 block w-full"
              name="email"
              type="email"
              required
              autoComplete="email"
            />
          </label>
          <div className="block">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="auth-password">{l.password}</label>
              {!register && (
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium text-link hover:underline"
                >
                  {l.forgotLink}
                </Link>
              )}
            </div>
            <input
              id="auth-password"
              className="lw-input mt-1 block w-full"
              name="password"
              type="password"
              minLength={register ? 6 : undefined}
              required
              autoComplete={register ? "new-password" : "current-password"}
            />
          </div>
          {state.error && (
            <p role="alert" className="text-[var(--status-error-fg)]">
              {error}
            </p>
          )}
          <button disabled={pending} className="lw-primary w-full">
            {pending ? l.working : register ? l.signUp : l.signIn}
            <ArrowRight size={16} />
          </button>
          <p className="lw-muted text-center">
            {register ? l.already : l.need}{" "}
            <Link
              className="font-semibold text-link"
              href={register ? "/login" : "/register"}
            >
              {register ? l.signIn : l.signUp}
            </Link>
          </p>
        </form>
      </main>
    </>
  );
}

export function ForgotPasswordForm() {
  const l = useLabels();
  const { lang } = useI18n();
  const [state, action, pending] = useActionState(requestPasswordReset, {
    sent: false,
    error: "" as const,
  });

  return (
    <>
      <Header />
      <main className="mx-auto max-w-md p-4 pt-12 sm:pt-24">
        <div className="lw-card space-y-5 p-6 sm:p-8">
          <h1 className="lw-title">{l.forgotTitle}</h1>
          {state.sent ? (
            <div className="space-y-4">
              <p role="status" className="lw-muted">
                {l.forgotSent}
              </p>
              <Link href="/login" className="lw-primary w-full">
                {l.backToSignIn}
                <ArrowRight size={16} />
              </Link>
            </div>
          ) : (
            <form action={action} className="space-y-5">
              <p className="lw-muted text-sm">{l.forgotIntro}</p>
              <input type="hidden" name="locale" value={lang} />
              <label className="block">
                {l.email}
                <input
                  className="lw-input mt-1 block w-full"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                />
              </label>
              {state.error && (
                <p role="alert" className="text-[var(--status-error-fg)]">
                  {state.error === "invalid" ? l.wrong : l.offline}
                </p>
              )}
              <button disabled={pending} className="lw-primary w-full">
                {pending ? l.working : l.forgotSubmit}
                <ArrowRight size={16} />
              </button>
              <p className="lw-muted text-center">
                <Link className="font-semibold text-link" href="/login">
                  {l.backToSignIn}
                </Link>
              </p>
            </form>
          )}
        </div>
      </main>
    </>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const l = useLabels();
  const [state, action, pending] = useActionState(confirmPasswordReset, {
    error: "" as const,
  });

  const errorText =
    state.error === "mismatch"
      ? l.passwordMismatch
      : state.error === "short"
      ? l.passwordTooShort
      : state.error === "invalid_token"
      ? l.resetInvalidToken
      : state.error === "offline"
      ? l.offline
      : "";

  return (
    <>
      <Header />
      <main className="mx-auto max-w-md p-4 pt-12 sm:pt-24">
        <div className="lw-card space-y-5 p-6 sm:p-8">
          <h1 className="lw-title">{l.resetTitle}</h1>
          {!token ? (
            <div className="space-y-4">
              <p role="alert" className="text-[var(--status-error-fg)]">
                {l.resetInvalidToken}
              </p>
              <Link href="/forgot-password" className="lw-primary w-full">
                {l.forgotSubmit}
                <ArrowRight size={16} />
              </Link>
            </div>
          ) : (
            <form action={action} className="space-y-5">
              <input type="hidden" name="token" value={token} />
              <label className="block">
                {l.newPassword}
                <input
                  className="lw-input mt-1 block w-full"
                  name="password"
                  type="password"
                  minLength={6}
                  required
                  autoComplete="new-password"
                />
              </label>
              <label className="block">
                {l.confirmPassword}
                <input
                  className="lw-input mt-1 block w-full"
                  name="confirmPassword"
                  type="password"
                  minLength={6}
                  required
                  autoComplete="new-password"
                />
              </label>
              {errorText && (
                <p role="alert" className="text-[var(--status-error-fg)]">
                  {errorText}
                </p>
              )}
              <button disabled={pending} className="lw-primary w-full">
                {pending ? l.working : l.resetSubmit}
                <ArrowRight size={16} />
              </button>
              <p className="lw-muted text-center">
                <Link className="font-semibold text-link" href="/login">
                  {l.backToSignIn}
                </Link>
              </p>
            </form>
          )}
        </div>
      </main>
    </>
  );
}

const samples = [
  {
    vendor: "Café Central",
    date: "2026-05-04",
    currency: "MXN",
    items: [
      { name: "Latte", total: 55 },
      { name: "Croissant", total: 45 },
    ],
    tax: 16,
    total: 116,
  },
  {
    vendor: "Paper & Ink",
    date: "2026-05-12",
    currency: "USD",
    items: [
      { name: "A5", total: 8 },
      { name: "A4", total: 12 },
    ],
    tax: 1.6,
    total: 21.6,
  },
];

export function Welcome({ signedIn }: { signedIn: boolean }) {
  const l = useLabels();
  const { locale } = useI18n();
  const [index, setIndex] = useState(0);
  const [json, showJSON] = useState(false);
  const doc = samples[index];
  const amount = (n: number) => formatMoney(n, doc.currency, locale);
  const code = JSON.stringify(doc, null, 2);
  return (
    <>
      <Header />
      <main className="mx-auto grid min-h-[80vh] max-w-6xl items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-2 lg:gap-20">
        <section className="space-y-6">
          <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
            {l.headline}
          </h1>
          <p className="lw-muted max-w-md text-base leading-relaxed sm:text-lg">
            {l.intro}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href={signedIn ? "/inbox" : "/register"}
              className="lw-primary"
            >
              {signedIn ? l.open : l.signUp}
              <ArrowRight size={16} />
            </Link>
            {!signedIn && (
              <Link href="/login" className="lw-btn">
                {l.signIn}
              </Link>
            )}
          </div>
        </section>
        <section className="lw-card min-w-0 p-5 sm:p-6">
          <h2 className="text-lg font-semibold">{l.play}</h2>
          <p className="lw-muted mb-4 mt-1">{l.trial}</p>
          <select
            className="lw-input w-full"
            aria-label={l.sample}
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
          >
            <option value="0">{l.sample1} · MXN</option>
            <option value="1">{l.sample2} · USD</option>
          </select>
          {json ? (
            <pre className="my-4 max-h-80 overflow-auto rounded-lg bg-muted p-4 text-xs">
              {code}
            </pre>
          ) : (
            <div className="my-5 space-y-3 border-y border-dashed py-5">
              <div className="flex flex-wrap justify-between gap-2">
                <strong>{doc.vendor}</strong>
                <time className="tabular-money">
                  {formatDate(doc.date, locale)}
                </time>
              </div>
              {doc.items.map((item) => (
                <div key={item.name} className="flex justify-between gap-2">
                  {item.name}
                  <span className="tabular-money">{amount(item.total)}</span>
                </div>
              ))}
              <div className="lw-muted flex justify-between">
                {l.tax}
                <span className="tabular-money">{amount(doc.tax)}</span>
              </div>
              <div className="flex flex-wrap justify-between gap-2 border-t pt-3 font-bold">
                {l.total}
                <span className="tabular-money">{amount(doc.total)}</span>
              </div>
              <VerifiedBadge />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="lw-primary" onClick={() => showJSON(!json)}>
              {json ? <ReceiptText size={16} /> : <Braces size={16} />}
              {json ? l.receipt : l.show}
            </button>
            {json && <CopyButton value={code} />}
          </div>
        </section>
      </main>
    </>
  );
}
