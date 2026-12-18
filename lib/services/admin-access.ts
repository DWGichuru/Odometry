import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminAccount, parseAdminEmails } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

/** Call first in every admin page and action. Non-admins get a 404, so the page stays unadvertised. */
export async function requireAdmin(): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in?callbackUrl=/admin");

  // Session tokens outlive account deletion, so check the account itself.
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, emailVerified: true },
  });
  if (!isAdminAccount(user, parseAdminEmails(process.env.ADMIN_EMAILS))) notFound();
}
