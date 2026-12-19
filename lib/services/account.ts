import bcrypt from "bcryptjs";
import type { DistanceUnit, User } from "@/generated/prisma/client";
import { isInternalEmail, parseAdminEmails } from "@/lib/admin";
import { SUBSCRIPTION_ROW_SELECT } from "@/lib/admin-subscriptions";
import { deletionCounts, utcDay, type CounterPoint } from "@/lib/metrics";
import { prisma } from "@/lib/prisma";
import { deleteCustomer } from "@/lib/stripe";
import { alertOnFailure } from "@/lib/alert";
import { saveWithCounts } from "@/lib/services/metrics";
import { fail, type ServiceFailure } from "@/lib/services/result";

export interface NewAccount {
  name: string;
  email: string;
  hashedPassword: string;
  currency: string;
  distanceUnit: DistanceUnit;
}

export async function createAccount(account: NewAccount): Promise<User> {
  const { hashedPassword, ...profile } = account;
  const now = new Date();
  const freeTrialEndsAt = new Date(now);
  freeTrialEndsAt.setMonth(freeTrialEndsAt.getMonth() + 1);

  const isInternal = isInternalEmail(account.email, parseAdminEmails(process.env.ADMIN_EMAILS));
  const counts: CounterPoint[] = isInternal
    ? []
    : [{ day: utcDay(now), metric: "signups", dimension: "", value: 1 }];

  const [user] = await saveWithCounts(counts, () => [
    prisma.user.create({
      data: {
        ...profile,
        credential: { create: { hashedPassword } },
        subscription: { create: { freeTrialEndsAt, status: "trialing" } },
      },
    }),
  ]);
  return user;
}

export async function deleteAccount(
  userId: string,
  password?: string,
): Promise<{ success: true } | ServiceFailure> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      createdAt: true,
      credential: { select: { hashedPassword: true } },
      subscription: {
        select: { stripeCustomerId: true, ...SUBSCRIPTION_ROW_SELECT },
      },
    },
  });
  if (!user) {
    return fail("NOT_FOUND", "Account not found.");
  }

  // Google-only users have no password to confirm; their session is the proof.
  if (user.credential) {
    if (!password) {
      return fail("VALIDATION_ERROR", "Enter your password to delete your account.");
    }
    if (!(await bcrypt.compare(password, user.credential.hashedPassword))) {
      return fail("UNPROCESSABLE", "Incorrect password.");
    }
  }

  // Work this out before calling Stripe: deleting the customer sends a webhook that can
  // mark a paying subscription as canceled.
  const counts = isInternalEmail(user.email, parseAdminEmails(process.env.ADMIN_EMAILS))
    ? []
    : deletionCounts(user, new Date());

  // Stop billing before the user row is gone, so a Stripe failure never leaves a
  // deleted account that is still being charged.
  const customerId = user.subscription?.stripeCustomerId;
  if (customerId) {
    try {
      await deleteCustomer(customerId);
    } catch (err) {
      await alertOnFailure("Stripe customer deletion failed during account deletion", err);
      return fail("UPSTREAM_ERROR", "Could not cancel your subscription. Please try again.");
    }
  }

  // VerificationToken keys on email, not a relation, so it doesn't cascade.
  await saveWithCounts<unknown>(counts, () => [
    prisma.verificationToken.deleteMany({ where: { identifier: user.email } }),
    prisma.user.delete({ where: { id: userId } }),
  ]);

  return { success: true };
}
