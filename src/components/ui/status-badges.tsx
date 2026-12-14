"use client";

import { CircleCheck, TriangleAlert, Sparkles, Copy } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const icons = { verified: CircleCheck, error: TriangleAlert, imputed: Sparkles, warning: Copy };
export function StatusBadge({ status, children }: { status: keyof typeof icons; children?: React.ReactNode }) {
  const { t } = useI18n();
  const Icon = icons[status];
  return <span className="lw-badge" style={{
    color: `var(--status-${status}-fg)`,
    borderColor: `var(--status-${status}-border)`,
    background: `var(--status-${status}-bg)`,
  }}><Icon size={14} className="shrink-0"/>{children ?? t(status)}</span>;
}
export const VerifiedBadge = () => <StatusBadge status="verified"/>;
export const MismatchBadge = () => <StatusBadge status="error"/>;
export const ImputedBadge = () => <StatusBadge status="imputed"/>;
export const DuplicateBadge = () => <StatusBadge status="warning"/>
