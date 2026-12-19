import type { AlertContext } from "@/lib/errors";
import { recordError } from "@/lib/services/errors";

function describeError(err: unknown): string {
    if (!(err instanceof Error)) return String(err);
    // Prisma quotes the rejected input in these messages, which can be driver data.
    if (err.name === "PrismaClientValidationError") return `${err.name}: see the server log`;
    return err.message;
}

/** Logs the error, counts it, and posts it to Slack. Never throws. */
export async function alertOnFailure(context: AlertContext, err: unknown) {
    console.error(context, err)
    await Promise.all([recordError(context, err), postToSlack(context, err)]);
}

async function postToSlack(context: AlertContext, err: unknown) {
    const webhookURL = process.env.SLACK_ALERT_WEBHOOK_URL
    if (!webhookURL) return;

    try {
        await fetch(webhookURL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                text: `:rotating_light: ${context}\n${describeError(err)}`,
            })
        })
    } catch {
        // best effort -- alerting itself must never throw or block the caller
    }
}
