"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Inbox, Cable, Waypoints, Workflow, ChartNoAxesCombined, Webhook, Braces, KeyRound,
  Settings, Plus, Search, PanelLeft, ChevronRight, LogOut, Menu } from "lucide-react";
import { LineWiseLogo } from "@/components/LineWiseLogo";
import { LanguageThemeControls, useI18n } from "@/lib/i18n";
import { useInboxSummary } from "@/lib/api-adapter";
import { useLocal } from "@/lib/adapters/workspace";
import { logout } from "@/utils/login";
import { DESTINATIONS_ENABLED } from "@/lib/feature-flags";
import { CommandPalette, type Command } from "./CommandPalette";

const workspace: Command[] = [
  { key: "inbox", href: "/inbox", icon: Inbox },
  { key: "channels", href: "/channels", icon: Cable },
  ...(DESTINATIONS_ENABLED
    ? [{ key: "destinations", href: "/destinations", icon: Waypoints } as Command]
    : []),
  { key: "rules", href: "/rules", icon: Workflow },
  { key: "analytics", href: "/analytics", icon: ChartNoAxesCombined },
];
const developer: Command[] = [
  { key: "webhooks", href: "/developers/webhooks", icon: Webhook },
  { key: "schemas", href: "/developers/schemas", icon: Braces },
  { key: "keys", href: "/developers/api-keys", icon: KeyRound },
];
const upload: Command = { key: "upload", href: "/inbox?upload=true", icon: Plus };
const settings: Command = { key: "account", href: "/settings/account", icon: Settings };
const commands = [upload, ...workspace, ...developer, settings];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const path = usePathname();
  const router = useRouter();
  const [collapsed, collapse] = useLocal("collapsed", false);
  const [dev, expand] = useLocal("developers", false);
  const [palette, open] = useState(false);
  const { summary } = useInboxSummary();
  const count = summary.needsReviewCount;
  const label = commands.find(item => item.href === path)?.key ?? "document";

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.repeat || document.querySelector("dialog[open], [aria-modal=true]")) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open(true);
      }
      if (event.metaKey || event.ctrlKey || (event.target as Element)?.closest?.("input, textarea, select, [contenteditable=true]")) return;
      if (event.key.toLowerCase() === "u") {
        event.preventDefault();
        router.push(upload.href);
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [router]);

  function nav({ key, icon: Icon, href }: Command, mobile = false) {
    const selected = path === href || (key === "inbox" && label === "document");
    return <Link key={key} href={href} aria-current={selected ? "page" : undefined} title={t(key)}
      className={"lw-nav " + (mobile ? "flex-col gap-1 px-1 py-2 text-[11px]" : "")}>
      <Icon size={mobile ? 18 : 16} className="shrink-0"/>
      <span className={!mobile && collapsed ? "sr-only" : ""}>{t(key)}</span>
      {!mobile && !collapsed && key === "inbox" && !!count &&
        <span title={t("review")} className="ml-auto rounded-full bg-[var(--status-error-bg)] px-2 py-0.5 text-xs tabular-nums text-[var(--status-error-fg)]">{count}</span>}
    </Link>;
  }

  return <div className="flex min-h-[100dvh]">
    <aside className={"sticky top-0 hidden h-[100dvh] shrink-0 flex-col border-r bg-card md:flex " + (collapsed ? "w-16" : "w-[248px]")}>
      <div className="flex h-14 shrink-0 items-center justify-between border-b px-4">
        {!collapsed && <Link href="/inbox"><LineWiseLogo className="h-7 w-auto"/></Link>}
        <button aria-label={t(collapsed ? "expand" : "collapse")} onClick={() => collapse(!collapsed)} className="rounded-md p-1.5 hover:bg-muted">
          <PanelLeft size={17}/>
        </button>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label={t("workspace")}>
        {!collapsed && <p className="lw-muted px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider">{t("workspace")}</p>}
        {workspace.map(item => nav(item))}
        <div className="!mt-5 space-y-1 border-t pt-3">
          <button title={t("developers")} onClick={() => expand(!dev)} aria-expanded={dev}
            className="lw-nav w-full justify-between text-[11px] font-semibold uppercase tracking-wider">
            <span className={collapsed ? "sr-only" : ""}>{t("developers")}</span>
            <ChevronRight size={16} className={dev ? "rotate-90" : ""}/>
          </button>
          {dev && developer.map(item => nav(item))}
        </div>
      </nav>
      <div className="border-t p-3">
        {nav(settings)}
        <form action={logout}><button title={t("logout")} className="lw-nav w-full">
          <LogOut size={16}/><span className={collapsed ? "sr-only" : ""}>{t("logout")}</span>
        </button></form>
      </div>
    </aside>
    <div className="min-w-0 flex-1">
      <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center gap-1 border-b bg-card px-2 py-2 md:gap-3 md:px-6">
        <Link href="/inbox" className="md:hidden"><LineWiseLogo variant="icon" className="h-8 w-8"/></Link>
        <span className="hidden font-semibold md:block">{t(label)}</span>
        <button aria-label={t("search")} onClick={() => open(true)}
          className="lw-muted ml-auto flex items-center gap-3 rounded-lg p-2 hover:bg-muted md:border md:px-3">
          <Search size={16}/><span className="hidden text-xs lg:inline">{t("search")}</span>
          <kbd className="hidden text-xs md:inline">⌘ K</kbd>
        </button>
        <LanguageThemeControls/>
        <Link href={upload.href} className="lw-primary"><Plus size={16}/>{t("upload")}<kbd className="hidden text-xs lg:inline">U</kbd></Link>
      </header>
      <main className="mx-auto max-w-[1600px] p-4 pb-24 md:p-6 lg:p-8">{children}</main>
    </div>
    <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t bg-card p-1 pb-[max(4px,env(safe-area-inset-bottom))] md:hidden">
      {nav(workspace[0], true)}
      {nav(upload, true)}
      {nav(settings, true)}
      <button className="lw-nav flex-col gap-1 px-1 py-2 text-[11px]" onClick={() => open(true)}><Menu size={18}/>{t("menu")}</button>
    </nav>
    {palette && <CommandPalette commands={commands} close={() => open(false)}/>}
  </div>;
}
