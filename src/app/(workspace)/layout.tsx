import { requireToken } from "@/utils/auth";
import { AppShell } from "@/components/layout/AppShell";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  await requireToken();
  return <AppShell>{children}</AppShell>;
}
