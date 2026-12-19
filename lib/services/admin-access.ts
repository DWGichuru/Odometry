import type { Metadata } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminAccount, parseAdminEmails } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

/**
 * Call first in every admin page and action, not only in the layout, which doesn't run again
 * when changing tabs. Non-admins get a 404, so the page stays unadvertised.
 */
export const requireAdmin = cache(async (): Promise<void> => {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in?callbackUrl=/admin");

  // Session tokens outlive account deletion, so check the account itself.
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, emailVerified: true },
  });
  if (!isAdminAccount(user, parseAdminEmails(process.env.ADMIN_EMAILS))) notFound();
});

/** Checks access first, because Next.js sends a page's metadata even when the page is a 404. */
export async function adminMetadata(title: string): Promise<Metadata> {
  await requireAdmin();
  return { title: `${title} | Admin | Odometry`, robots: { index: false, follow: false } };
}
