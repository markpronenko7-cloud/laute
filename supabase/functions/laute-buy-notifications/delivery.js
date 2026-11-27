export async function deliverNotification(job, env, fetcher = fetch) {
  const text = `LAUTE ${job.number}\n${job.country} · ${job.city}\n${job.type} · ${job.sku || "—"}\n${job.url}`;
  if (job.channel === "email") {
    const key = env("RESEND_API_KEY"),
      from = env("LAUTE_NOTIFICATION_FROM");
    if (!key || !from)
      throw new Error(
        "Email provider is not configured: RESEND_API_KEY / LAUTE_NOTIFICATION_FROM",
      );
    const response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": job.id,
      },
      body: JSON.stringify({
        from,
        to: [job.address],
        subject: `LAUTE ${job.number}`,
        text,
      }),
    });
    if (!response.ok) throw new Error(`Email provider HTTP ${response.status}`);
    const receipt = await response.json();
    if (!receipt.id) throw new Error("Email provider returned no receipt");
    return;
  }
  if (job.channel === "webhook") {
    const url = new URL(job.address);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      (url.port && url.port !== "443")
    )
      throw new Error("Invalid webhook URL");
    // HTTPS destination validation is also performed against DNS in the Edge entrypoint.
    const response = await fetcher(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": job.id,
      },
      body: JSON.stringify({
        event: "laute.enquiry",
        id: job.id,
        number: job.number,
        country: job.country,
        city: job.city,
        type: job.type,
        sku: job.sku,
        url: job.url,
      }),
    });
    if (!response.ok) throw new Error(`Webhook HTTP ${response.status}`);
    return;
  }
  throw new Error("Unknown notification channel");
}
