import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getStripe } from '@/lib/stripe';
import { sendVerificationEmail } from '@/actions/verify-email';
import { ApiError, badRequest, handleApiRequest, readJsonObject } from '@/lib/api-auth';
import { getCountryPreset } from '@/lib/countries';
import { alertOnFailure } from '@/lib/alert';
import { createAccount } from '@/lib/services/account';
import type { SignUpOutcome } from '@/lib/events/catalogue';
import { track } from '@/lib/events/track';

/** iOS sign-up sends no bearer token, so the client is named here. */
function submitted(outcome: SignUpOutcome, userId?: string): void {
  track('sign_up_submitted', { userId, client: 'IOS', props: { outcome } });
}

function rejected(outcome: SignUpOutcome, message: string): ApiError {
  submitted(outcome);
  return badRequest(message);
}

interface SignUpRequest {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  country: string;
}

interface SignUpResponse {
  emailVerificationRequired: true;
  user: {
    id: string;
    name: string | null;
    email: string;
    currency: string;
    distanceUnit: string;
  };
}

async function handleSignUp(req: NextRequest): Promise<SignUpResponse> {
  const body = await readJsonObject(req);
  const { name, email, password, confirmPassword, country } = body as Partial<
    Record<keyof SignUpRequest, unknown>
  >;

  if (typeof name !== 'string' || !name.trim()) {
    throw rejected('missing_field', 'Name is required');
  }
  if (typeof email !== 'string' || !email.trim()) {
    throw rejected('missing_field', 'Email is required');
  }
  if (typeof password !== 'string' || !password) {
    throw rejected('missing_field', 'Password is required');
  }
  if (password.length < 8) {
    throw rejected('weak_password', 'Password must be at least 8 characters');
  }
  if (password !== confirmPassword) {
    throw rejected('password_mismatch', 'Passwords do not match');
  }

  const preset = getCountryPreset(typeof country === 'string' ? country : '');
  if (!preset) {
    throw rejected('invalid_country', 'Please select a valid country');
  }

  const normalizedEmail = email.trim().toLowerCase();

  // Check if email already exists
  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (existing) {
    submitted('email_exists');
    throw new ApiError('An account with this email already exists', 409, 'EMAIL_ALREADY_EXISTS');
  }

  let user;
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    user = await createAccount({
      name: name.trim(),
      email: normalizedEmail,
      hashedPassword,
      currency: preset.currency,
      distanceUnit: preset.distanceUnit,
    });
  } catch (err) {
    submitted('error');
    throw err;
  }
  submitted('created', user.id);

  // Create Stripe customer (non-blocking)
  try {
    const customer = await getStripe().customers.create({
      email: normalizedEmail,
      name: name.trim(),
    });
    await prisma.subscription.update({
      where: { userId: user.id },
      data: { stripeCustomerId: customer.id },
    });
  } catch (err) {
    await alertOnFailure('User registration on Stripe failed', err);
  }

  // Send verification email (non-blocking)
  try {
    await sendVerificationEmail(normalizedEmail);
  } catch (err) {
    await alertOnFailure('Failed to send verification email', err);
  }

  // No tokens here: like the web flow, the driver must verify their email and then sign in.
  return {
    emailVerificationRequired: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      currency: user.currency,
      distanceUnit: user.distanceUnit,
    },
  };
}

export async function POST(req: NextRequest) {
  return handleApiRequest(() => handleSignUp(req), 201);
}
