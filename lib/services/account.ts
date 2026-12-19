import bcrypt from "bcryptjs";
import type { DistanceUnit, Prisma, User } from "@/generated/prisma/client";
import { isInternalEmail, parseAdminEmails } from "@/lib/admin";
import { SUBSCRIPTION_ROW_SELECT } from "@/lib/admin-subscriptions";
import { deletionCounts, utcDay, type CounterPoint } from "@/lib/metrics";
import { prisma } from "@/lib/prisma";
import { deleteCustomer } from "@/lib/stripe";
import { alertOnFailure } from "@/lib/alert";
import { addToCounter, saveWithCounts } from "@/lib/services/metrics";
import { fail, type ServiceFailure } from "@/lib/services/result";
import { lockAndCountDeletion } from "@/lib/services/subscription-history";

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

interface DeletedUser {
  id: string;
  email: string;
  subscriptionId: string | undefined;
}

/** A lost count must not stop a driver from leaving, so a failure deletes without counting. */
async function deleteUser({ id, email, subscriptionId }: DeletedUser, counts: CounterPoint[]) {
  // VerificationToken keys on email, not a relation, so it doesn't cascade.
  const deletions = (db: Prisma.TransactionClient) => [
    db.verificationToken.deleteMany({ where: { identifier: email } }),
    db.user.delete({ where: { id } }),
  ];
  const deleteOnly = () => prisma.$transaction(deletions(prisma));
  // Only internal accounts have nothing to count.
  if (counts.length === 0) return deleteOnly();

  try {
    await prisma.$transaction(async (tx) => {
      const ended = subscriptionId ? await lockAndCountDeletion(tx, subscriptionId) : [];
      for (const point of [...counts, ...ended]) await addToCounter(point, tx);
      for (const deletion of deletions(tx)) await deletion;
    });
  } catch (err) {
    await deleteOnly();
    await alertOnFailure("Deletion count failed and was skipped", err);
  }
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
        select: { id: true, stripeCustomerId: true, ...SUBSCRIPTION_ROW_SELECT },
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

  await deleteUser({ id: userId, email: user.email, subscriptionId: user.subscription?.id }, counts);

  return { success: true };
}
