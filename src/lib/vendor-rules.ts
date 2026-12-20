export interface VendorMemoryRule {
  id: string;
  match_tax_id: string | null;
  match_vendor_normalized: string | null;
  canonical_vendor_name: string | null;
  default_category: string | null;
  default_gl_account: string | null;
  default_tax_code: string | null;
  field_overrides: Record<string, unknown>;
  auto_approve: boolean;
  retroactive: boolean;
  hit_count: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  updated_tickets?: number;
}

export interface VendorRulePayload {
  vendor?: string | null;
  canonical_vendor_name?: string | null;
  tax_id?: string | null;
  match_tax_id?: string | null;
  category?: string | null;
  default_category?: string | null;
  default_gl_account?: string | null;
  default_tax_code?: string | null;
  auto_approve?: boolean;
  retroactive?: boolean;
  is_active?: boolean;
}

export function vendorRulesQueryKey(account: string) {
  return ["vendor-rules", account] as const;
}

export function normalizeTaxId(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9A-Za-z]/g, "").toUpperCase().slice(0, 64);
  return cleaned || null;
}

export function normalizeVendorName(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.'’`"]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

export function matchVendorRule(
  rules: readonly VendorMemoryRule[] | undefined,
  candidate: { taxId?: string | null; vendor?: string | null },
): VendorMemoryRule | null {
  if (!rules?.length) return null;
  const active = rules.filter((rule) => rule.is_active !== false);
  const normTax = normalizeTaxId(candidate.taxId);
  if (normTax) {
    const byTax = active.find((rule) => rule.match_tax_id === normTax);
    if (byTax) return byTax;
  }
  const normVendor = normalizeVendorName(candidate.vendor);
  if (normVendor) {
    const byVendor = active.find((rule) => rule.match_vendor_normalized === normVendor);
    if (byVendor) return byVendor;
  }
  return null;
}
