"use client";

import { useEffect, useRef, useState } from "react";
import { Mail, MessageCircle, Plus, QrCode, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useLocal } from "@/lib/adapters/workspace";
import { CopyButton, useLabels } from "../settings/shared";

type Sender = { name: string; phone: string; language: "Auto" | "EN" | "ES" };
const team: Sender[] = [{ name: "Ana Silva", phone: "+12025550123", language: "Auto" }];

function Invite({ token, replace }: { token: string; replace: () => void }) {
  const qr = useRef<HTMLCanvasElement>(null);
  const l = useLabels();
  useEffect(() => {
    let active = true;
    void import("qrcode").then(({ default: QR }) => {
      if (active && qr.current) return QR.toCanvas(qr.current, token, { width: 152, margin: 2 });
    });
    return () => {
      active = false;
    };
  }, [token]);
  return (
    <div className="flex flex-wrap items-center gap-4 border-t bg-muted p-4">
      <canvas ref={qr} aria-label={l.qr} />
      <div className="min-w-0 flex-1 space-y-2 basis-48">
        <p>{l.qr}</p>
        <code className="block break-all text-xs">{token}</code>
        <div className="flex flex-wrap gap-2">
          <CopyButton value={token} />
          <button className="lw-btn" onClick={replace}>
            {l.newCode}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Channels() {
  const { t, account } = useI18n();
  const l = useLabels();
  const [senders, save] = useLocal("senders", team);
  const [allowed, saveAllowed] = useLocal<string[]>("allowlist", []);
  const [token, setToken] = useLocal("invite", "");
  const [open, toggle] = useState(false);
  const [duplicate, setDuplicate] = useState("");
  const address = account.slice(0, 12) + "@in.linewise.app";
  const renew = () => setToken("lw_demo_" + crypto.randomUUID());
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="lw-title">{t("channels")}</h1>
        <span className="lw-muted text-xs">{l.demo}</span>
      </div>
      <section className="lw-card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <MessageCircle size={20} />
          <h2 className="font-semibold">{l.whats}</h2>
          <span className="lw-badge">{l.unlimited}</span>
          <button
            className="lw-primary sm:ml-auto"
            aria-expanded={open}
            onClick={() => {
              if (!token) renew();
              toggle(!open);
            }}
          >
            <QrCode size={16} />
            {l.invite}
          </button>
        </div>
        {open && <Invite token={token} replace={renew} />}
        <div className="overflow-x-auto">
          <table className="lw-table">
            <thead>
              <tr>
                <th>{l.name}</th>
                <th>{l.phone}</th>
                <th>{l.language}</th>
                <th>
                  <span className="sr-only">{l.remove}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {senders.map((row) => (
                <tr key={row.phone}>
                  <td>{row.name}</td>
                  <td className="tabular-nums">{row.phone}</td>
                  <td>
                    <select
                      aria-label={l.language + " · " + row.name}
                      className="lw-input"
                      value={row.language}
                      onChange={(e) =>
                        save(
                          senders.map((s) =>
                            s.phone === row.phone
                              ? { ...s, language: e.target.value as Sender["language"] }
                              : s,
                          ),
                        )
                      }
                    >
                      <option>Auto</option>
                      <option>EN</option>
                      <option>ES</option>
                    </select>
                  </td>
                  <td className="text-right">
                    <button
                      className="lw-btn"
                      aria-label={l.remove + " " + row.name}
                      onClick={() => save(senders.filter((s) => s.phone !== row.phone))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form
          className="flex flex-wrap items-end gap-3 border-t p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const phone = String(data.get("phone")).trim();
            if (senders.some((s) => s.phone === phone)) return setDuplicate("phone");
            save([...senders, { name: String(data.get("name")).trim(), phone, language: "Auto" }]);
            setDuplicate("");
            e.currentTarget.reset();
          }}
        >
          <label className="grid min-w-0 flex-1 basis-40 gap-1 text-xs">
            {l.name}
            <input className="lw-input" required pattern=".*\S.*" name="name" />
          </label>
          <label className="grid min-w-0 flex-1 basis-48 gap-1 text-xs">
            {l.phone}
            <input
              className="lw-input"
              required
              pattern="[+][0-9]{7,15}"
              placeholder="+12025550123"
              name="phone"
              type="tel"
            />
          </label>
          <button className="lw-btn">
            <Plus size={15} />
            {l.add}
          </button>
          {duplicate === "phone" && <p role="alert">{l.exists}</p>}
        </form>
      </section>
      <section className="lw-card space-y-4 p-4">
        <h2 className="flex items-center gap-3 font-semibold">
          <Mail size={20} />
          {l.inbound}
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3">
          <code className="break-all">{address}</code>
          <CopyButton value={address} />
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const email = String(new FormData(e.currentTarget).get("email")).toLowerCase().trim();
            if (allowed.includes(email)) return setDuplicate("email");
            saveAllowed([...allowed, email]);
            setDuplicate("");
            e.currentTarget.reset();
          }}
        >
          <label className="grid min-w-0 flex-1 basis-56 gap-1 text-xs">
            {l.allowlist}
            <input
              type="email"
              name="email"
              required
              className="lw-input"
              placeholder="team@example.com"
            />
          </label>
          <button className="lw-btn">
            <Plus size={15} />
            {l.add}
          </button>
        </form>
        {duplicate === "email" && <p role="alert">{l.exists}</p>}
        {!allowed.length && <p className="lw-muted text-xs">{l.allowHint}</p>}
        {allowed.map((email) => (
          <div className="flex items-center justify-between gap-2" key={email}>
            <span className="break-all">{email}</span>
            <button className="lw-btn" onClick={() => saveAllowed(allowed.filter((a) => a !== email))}>
              {l.remove}
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
