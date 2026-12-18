function describeError(err: unknown): string {
    if (!(err instanceof Error)) return String(err);
    // Prisma quotes the rejected input in these messages, which can be driver data.
    if (err.name === "PrismaClientValidationError") return `${err.name}: see the server log`;
    return err.message;
}

export async function alertOnFailure(context: string, err: unknown) {
    console.error(context, err)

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
