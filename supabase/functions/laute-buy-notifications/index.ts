import { deliverNotification } from "./delivery.js";

const env = (name: string) => Deno.env.get(name);
const rpc = async (action: string, key: string, data = {}) => {
  const response = await fetch(
    `${env("SUPABASE_URL")}/rest/v1/rpc/laute_buy_notifications`,
    {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: {
        apikey: env("SUPABASE_SERVICE_ROLE_KEY")!,
        Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_action: action, p_key: key, p_data: data }),
    },
  );
  if (!response.ok) throw new Error(`Worker RPC HTTP ${response.status}`);
  return response.json();
};

const publicIp = (address: string) => {
  if (address.includes(":")) return /^(2|3)[0-9a-f]{3}:/i.test(address); // globally routed IPv6 only
  const [a, b] = address.split(".").map(Number);
  return (
    a > 0 &&
    a < 224 &&
    ![10, 127].includes(a) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && b === 168) &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 198 && [18, 19].includes(b))
  );
};
async function validateWebhook(address: string) {
  const host = new URL(address).hostname;
  if (
    !/^[a-z0-9.-]+$/i.test(host) ||
    !host.includes(".") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  )
    throw new Error("Invalid webhook host");
  const records = (
    await Promise.allSettled([
      Deno.resolveDns(host, "A"),
      Deno.resolveDns(host, "AAAA"),
    ])
  ).flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  if (!records.length || records.some((ip) => !publicIp(ip)))
    throw new Error("Webhook must resolve to public IP addresses");
}

Deno.serve(async (request) => {
  const key = request.headers.get("x-laute-buy-worker");
  if (request.method !== "POST" || !key || key.length !== 64)
    return new Response("Unauthorized", { status: 401 });
  try {
    let processed = 0;
    for (; processed < 20; processed++) {
      const { job } = await rpc("claim", key);
      if (!job) break;
      let delivered = false,
        error = "";
      try {
        if (job.channel === "webhook") await validateWebhook(job.address);
        await deliverNotification(job, env);
        delivered = true;
      } catch (e) {
        error = e instanceof Error ? e.message : "Delivery failed";
      }
      await rpc("complete", key, {
        id: job.id,
        lease: job.lease,
        delivered,
        error,
      });
    }
    return Response.json({ processed });
  } catch {
    return Response.json({ error: "Worker unavailable" }, { status: 503 });
  }
});
