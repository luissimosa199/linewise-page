"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { messages, useI18n, type MessageKey } from "@/lib/i18n";

export type Command = { key: MessageKey; href: string; icon: LucideIcon };

export function CommandPalette({ commands, close }: { commands: Command[]; close: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [term, setTerm] = useState("");
  const [index, setIndex] = useState(0);
  const options = commands.filter(({ key, href }) =>
    [messages.en[key], messages.es[key], href].some(label => label.toLowerCase().includes(term.trim().toLowerCase())));
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function select(command?: Command) {
    if (!command) return;
    close();
    router.push(command.href);
  }

  return <dialog ref={ref} aria-label={t("search")} onCancel={close}
    className="m-auto max-h-[75dvh] w-[min(92vw,30rem)] overflow-auto rounded-xl border shadow-xl"
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="sticky top-0 flex items-center gap-3 border-b bg-card px-4 py-3">
      <Search size={18}/>
      <input autoFocus className="min-w-0 flex-1 py-1 focus-visible:outline-none"
        aria-label={t("search")} placeholder={t("search")} value={term}
        onChange={event => { setTerm(event.target.value); setIndex(0); }}
        onKeyDown={event => {
          if (event.key === "Enter") select(options[index]);
          if (options.length && ["ArrowUp", "ArrowDown"].includes(event.key)) {
            event.preventDefault();
            const next = (index + (event.key === "ArrowUp" ? -1 : 1) + options.length) % options.length;
            setIndex(next);
            ref.current?.querySelectorAll("li")[next]?.scrollIntoView({ block: "nearest" });
          }
        }}/>
      <button aria-label={t("close")} onClick={close}><X size={18}/></button>
    </div>
    <ul className="p-2">
      {!options.length && <li className="lw-muted p-3">{t("none")}</li>}
      {options.map(({ icon: Icon, key }, i) =>
        <li key={key}><button onClick={() => select(options[i])}
          className={"lw-nav w-full " + (i === index ? "bg-muted text-link" : "")}>
          <Icon size={16}/>{t(key)}</button></li>)}
    </ul>
  </dialog>;
}
