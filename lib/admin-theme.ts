export const ADMIN_THEME_COOKIE = "admin-theme";

const ONE_YEAR_SECONDS = 31_536_000;

export type AdminTheme = "light" | "dark";

/** Null means follow the system setting. */
export function parseAdminTheme(value: string | undefined): AdminTheme | null {
  return value === "light" || value === "dark" ? value : null;
}

export function adminThemeCookie(theme: AdminTheme): string {
  return `${ADMIN_THEME_COOKIE}=${theme}; Path=/admin; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`;
}
