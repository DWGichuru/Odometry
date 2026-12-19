import { cookies } from "next/headers";
import AdminFrame from "@/components/admin/AdminFrame";
import { ADMIN_THEME_COOKIE, parseAdminTheme } from "@/lib/admin-theme";
import { requireAdmin } from "@/lib/services/admin-access";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const theme = parseAdminTheme((await cookies()).get(ADMIN_THEME_COOKIE)?.value);

  return <AdminFrame initialTheme={theme}>{children}</AdminFrame>;
}
