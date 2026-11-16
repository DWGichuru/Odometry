// Rebuilds the App Store review / demo account with ~2 months of shift history.
// Dry run unless --apply. The password comes from DEMO_USER_PASSWORD, never argv,
// so it stays out of shell history.
//   DEMO_USER_PASSWORD=... npx tsx prisma/demo-user.ts [--apply]
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { buildDemoShifts, DEMO_INSIGHT, type DemoShift } from "../lib/demo-data";

const DEMO_EMAIL = "demo@odometry.app";
const MIN_PASSWORD_LENGTH = 8;
const LIFETIME_FREE_CAP = 5;
const DAY_MS = 86_400_000;

const { values } = parseArgs({
  options: {
    apply: { type: "boolean", default: false },
  },
});

function readPassword(): string {
  const password = process.env.DEMO_USER_PASSWORD ?? "";
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`DEMO_USER_PASSWORD must be set and at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  return password;
}

function databaseHost(): string {
  try {
    return new URL(process.env.DIRECT_URL ?? "").host;
  } catch {
    throw new Error("DIRECT_URL is missing or not a valid connection string.");
  }
}

/** The machine's local calendar day, as the UTC midnight the generator expects. */
function localToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

function summarize(shifts: DemoShift[]): void {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  console.log(`Generated: ${shifts.length} shifts, ${day(shifts[0].date)} to ${day(shifts.at(-1)!.date)}`);

  const byPlatform = new Map<string, { shifts: number; hours: number; earned: number; km: number }>();
  for (const s of shifts) {
    for (const line of s.earnings) {
      const row = byPlatform.get(line.platform) ?? { shifts: 0, hours: 0, earned: 0, km: 0 };
      row.shifts++;
      row.hours += (s.endTime.getTime() - s.startTime.getTime()) / 3_600_000;
      row.earned += line.amountEarned;
      row.km += s.distanceKm;
      byPlatform.set(line.platform, row);
    }
  }
  for (const [platform, r] of byPlatform) {
    console.log(
      `  ${platform.padEnd(9)} ${String(r.shifts).padStart(3)} shifts  ${r.hours.toFixed(1).padStart(6)} h  ` +
        `$${r.earned.toFixed(2).padStart(9)}  ${String(r.km).padStart(5)} km`,
    );
  }
  const sources = new Map<string, number>();
  for (const s of shifts) sources.set(s.entrySource, (sources.get(s.entrySource) ?? 0) + 1);
  console.log(`  Sources: ${[...sources].map(([k, v]) => `${k} ${v}`).join(", ")}`);
}

async function rebuildDemoUser(password: string, shifts: DemoShift[]): Promise<void> {
  const now = new Date();
  const createdAt = new Date(now.getTime() - 65 * DAY_MS);
  const freeTrialEndsAt = new Date(createdAt);
  freeTrialEndsAt.setUTCMonth(freeTrialEndsAt.getUTCMonth() + 1);
  const hashedPassword = await bcrypt.hash(password, 10);

  // Neon round trips add up across ~55 statements; the 5s default is too tight.
  const counts = await prisma.$transaction(
    async (tx) => {
      await tx.verificationToken.deleteMany({ where: { identifier: DEMO_EMAIL } });
      await tx.user.deleteMany({ where: { email: DEMO_EMAIL } });

      const user = await tx.user.create({
        data: {
          email: DEMO_EMAIL,
          name: "Alex Demo",
          currency: "USD",
          distanceUnit: "MI",
          emailVerified: now,
          createdAt,
          credential: { create: { hashedPassword } },
          subscription: {
            create: { isLifetimeFree: true, status: "active", freeTrialEndsAt },
          },
        },
      });
      // Bulk inserts instead of writeShiftEarnings per shift keep this to a few round
      // trips; buildDemoShifts already sets the totals with totalsFromLines.
      const rows = shifts.map(({ earnings, ...s }) => ({
        shift: { ...s, id: randomUUID(), userId: user.id },
        earnings,
      }));
      const created = await tx.shift.createMany({ data: rows.map((r) => r.shift) });
      await tx.shiftEarning.createMany({
        data: rows.flatMap((r) => r.earnings.map((line) => ({ ...line, shiftId: r.shift.id }))),
      });
      await tx.insight.create({
        data: { ...DEMO_INSIGHT, userId: user.id, createdAt: new Date(now.getTime() - 3 * DAY_MS) },
      });
      return { userId: user.id, shifts: created.count };
    },
    { maxWait: 10_000, timeout: 30_000 },
  );

  console.log(`Rebuilt ${DEMO_EMAIL}: id ${counts.userId}, ${counts.shifts} shifts, 1 insight.`);
}

async function run() {
  const password = readPassword();
  console.log(`Database host: ${databaseHost()}`);

  const existing = await prisma.user.findUnique({
    where: { email: DEMO_EMAIL },
    select: {
      id: true,
      createdAt: true,
      subscription: { select: { isLifetimeFree: true, stripeCustomerId: true } },
      _count: { select: { shifts: true, insights: true, shiftSessions: true } },
    },
  });
  if (existing) {
    const { shifts, insights, shiftSessions } = existing._count;
    console.log(
      `Existing ${DEMO_EMAIL}: id ${existing.id}, created ${existing.createdAt.toISOString()}, ` +
        `${shifts} shifts, ${insights} insights, ${shiftSessions} sessions, ` +
        `lifetime free ${existing.subscription?.isLifetimeFree ?? false}, ` +
        `Stripe customer ${existing.subscription?.stripeCustomerId ? "YES" : "none"}`,
    );
  } else {
    console.log(`Existing ${DEMO_EMAIL}: none`);
  }

  const lifetimeFree = await prisma.subscription.count({ where: { isLifetimeFree: true } });
  console.log(`Lifetime-free users: ${lifetimeFree}`);

  const shifts = buildDemoShifts(localToday());
  summarize(shifts);

  if (!values.apply) {
    console.log("Dry run: nothing written. Re-run with --apply to rebuild the demo user.");
    return;
  }
  if (existing?.subscription?.stripeCustomerId) {
    throw new Error(`${DEMO_EMAIL} has a Stripe customer, so it may be a real paying account. Aborting.`);
  }
  if (!existing?.subscription?.isLifetimeFree && lifetimeFree >= LIFETIME_FREE_CAP) {
    throw new Error(`The ${LIFETIME_FREE_CAP}-user lifetime-free cap is already reached. Aborting.`);
  }
  await rebuildDemoUser(password, shifts);
}

run()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
