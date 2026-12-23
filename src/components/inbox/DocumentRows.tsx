"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle } from "lucide-react";
import { MoneyCell } from "@/components/ui/MoneyCell";
import { StatusBadge } from "@/components/ui/status-badges";
import { evaluateDocumentMath } from "@/lib/math-reconciliation";
import { formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { LineWiseDocument } from "@/types/linewise";
import { useInboxMessages } from "./messages";

export function documentHref(doc: LineWiseDocument) {
  return "/documents/" + encodeURIComponent(doc.id) + (doc.duplicateOf ? "?view=diff" : "");
}

function State({ doc }: { doc: LineWiseDocument }) {
  const { t } = useI18n();
  const m = useInboxMessages();
  switch (doc.status) {
    case "DUPLICATE": return <StatusBadge status="warning"/>;
    case "VERIFIED": return <StatusBadge status="verified"/>;
    case "PROCESSING": return <span className="lw-badge"><LoaderCircle className="animate-spin" size={13}/>{m.processing}</span>;
    case "FAILED": return <StatusBadge status="error">{m.failed}</StatusBadge>;
    case "NEEDS_REVIEW": {
      if (doc.imputed.length) return <StatusBadge status="imputed"/>;
      const math = evaluateDocumentMath(doc);
      return <StatusBadge status="error">{math.status === "mismatch" ? t("error") : t("review")}</StatusBadge>;
    }
  }
}

type Props = {
  rows: LineWiseDocument[];
  cursor: string;
  selected: Set<string>;
  toggle: (id: string) => void;
  matches: Map<string, string>;
};

export function DocumentRows({ rows, cursor, selected, toggle, matches }: Props) {
  const m = useInboxMessages();
  const { locale } = useI18n();
  const router = useRouter();

  // One set of links and checkboxes serves both the table and mobile card view.
  return <table className="block w-full text-left text-[13px] lg:table">
    <thead className="hidden bg-muted text-xs font-semibold text-muted-foreground lg:table-header-group">
      <tr>
        <th className="py-3 pl-4 pr-2"><span className="sr-only">{m.toggle}</span></th>
        <th className="p-3">{m.vendor}</th>
        <th className="p-3 text-right">{m.date}</th>
        <th className="p-3 text-right">{m.total}</th>
        <th className="p-3">{m.status}</th>
        <th className="p-3">{m.destination}</th>
      </tr>
    </thead>
    <tbody className="block lg:table-row-group">
      {rows.map(doc => {
        const active = cursor === doc.id;
        const href = documentHref(doc);
        const name = doc.vendor || m.unknown;
        const match = matches.get(doc.id);
        return <tr key={doc.id} data-document={doc.id}
          onClick={event => {
            if (!(event.target as HTMLElement).closest("a, input, label")) router.push(href);
          }}
          className={"grid scroll-my-24 cursor-pointer grid-cols-[auto_minmax(0,1fr)_minmax(0,40%)] items-center gap-x-3 gap-y-2 border-t p-4 transition-colors first:border-t-0 hover:bg-muted lg:table-row lg:first:border-t " +
            (active ? "bg-muted shadow-[inset_3px_0_0_var(--primary)]" : selected.has(doc.id) ? "bg-muted" : "")}>
          <td className="self-start pt-1 lg:py-3 lg:pl-4 lg:pr-2">
            <input className="h-4 w-4 cursor-pointer accent-[var(--primary)]" type="checkbox"
              aria-label={m.toggle + " " + name} checked={selected.has(doc.id)} onChange={() => toggle(doc.id)}/>
          </td>
          <td className="col-span-2 min-w-0 [overflow-wrap:anywhere] lg:p-3">
            <Link href={href} prefetch={false} className="font-semibold hover:text-link hover:underline">{name}</Link>
            <p className="lw-muted mt-0.5 text-xs">{doc.uploadId ? m.photo : m.ticket}{match && <> · {match}</>}</p>
          </td>
          <td className="lw-muted col-start-3 row-start-2 text-right text-xs tabular-nums lg:p-3"><time>{formatDate(doc.date, locale)}</time></td>
          <td className="col-span-2 col-start-1 row-start-2 text-right text-base font-semibold lg:p-3 lg:text-[13px]">
            {doc.status === "PROCESSING" || doc.status === "FAILED" ? "—" :
              <MoneyCell currency={doc.currency} amount={doc.total} className="!whitespace-normal [overflow-wrap:anywhere] lg:!whitespace-nowrap"/>}
          </td>
          <td className="col-span-2 lg:p-3"><State doc={doc}/></td>
          <td className="lw-muted text-right text-xs lg:p-3 lg:text-left">
            {doc.duplicateOf ? <Link href={href} className="font-semibold text-link hover:underline">{m.compare}</Link>
              : doc.synced ? <span className="inline-flex items-center gap-1"><Check size={14}/>LineWise</span> : m.draft}
          </td>
        </tr>;
      })}
    </tbody>
  </table>;
}
