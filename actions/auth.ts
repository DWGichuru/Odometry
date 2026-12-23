"use server";

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import { sendVerificationEmail } from "@/actions/verify-email";
import { alertOnFailure } from "@/lib/alert";
import { getCountryPreset } from "@/lib/countries";
import { createAccount } from "@/lib/services/account";
import type { SignUpOutcome } from "@/lib/events/catalogue";
import { track } from "@/lib/events/track";

/** Only `created` links the event to an account; a taken email never names its owner. */
function submitted(outcome: SignUpOutcome, userId?: string): void {
  track("sign_up_submitted", { userId, props: { outcome } });
}

export async function register(
  _prevState: { error?: string; success?: boolean },
  formData: FormData,
): Promise<{ error?: string; success?: boolean }> {
  const name = (formData.get("name") as string | null)?.trim();
  const email = (formData.get("email") as string | null)?.trim().toLowerCase();
  const password = formData.get("password") as string | null;
  const confirm = formData.get("confirm") as string | null;

  if (!name) {
    submitted("missing_field");
    return { error: "Name is required." };
  }
  if (!email) {
    submitted("missing_field");
    return { error: "Email is required." };
  }
  if (!password) {
    submitted("missing_field");
    return { error: "Password is required." };
  }
  if (password.length < 8) {
    submitted("weak_password");
    return { error: "Password must be at least 8 characters." };
  }
  if (password !== confirm) {
    submitted("password_mismatch");
    return { error: "Passwords do not match." };
  }

  const countryCode = (formData.get("country") as string | null) ?? ""
  const preset = getCountryPreset(countryCode)
  if (!preset) {
    submitted("invalid_country");
    return { error: "Please select a country" }
  }


  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    submitted("email_exists");
    return { error: "An account with this email already exists." };
  }

  let user;
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    user = await createAccount({
      name,
      email,
      hashedPassword,
      currency: preset.currency,
      distanceUnit: preset.distanceUnit,
    });
  } catch (err) {
    submitted("error");
    throw err;
  }
  submitted("created", user.id);

  try {
    const customer = await getStripe().customers.create({ email, name });
    await prisma.subscription.update({
      where: { userId: user.id },
      data: { stripeCustomerId: customer.id },
    });
  } catch (err) {
    // Stripe unavailable -- user can still use the trial
    await alertOnFailure("User registration on stripe failed", err)
  }

  try {
    await sendVerificationEmail(email);
  } catch (err) {
    // Resend unavailable -- user can still request a new link from the sign-in page
    await alertOnFailure("Failed to send verification email", err)
  }

  return { success: true };
}
