const env = (key: string) => Deno.env.get(key);
const key = env('SUPABASE_SERVICE_ROLE_KEY')!;
async function rpc(data: Record<string, unknown>) {
  const res = await fetch(env('SUPABASE_URL') + '/rest/v1/rpc/laute_order_worker', {
    method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  if (!res.ok) throw new Error('worker');
  return res.json();
}

Deno.serve(async req => {
  const apiKey = env('RESEND_API_KEY'), from = env('LAUTE_NOTIFICATION_FROM');
  const configured = Boolean(apiKey && from);
  if (req.method === 'GET') return Response.json({ configured });
  const proof = req.headers.get('x-laute-order-worker');
  if (req.method !== 'POST' || !proof || !/^[a-f0-9]{64}$/.test(proof)) return new Response(null, {status:403});
  for (let i = 0; i < 8; i++) {
    const job = await rpc({proof, configured});
    if (!job) break;
    let state = 'retry', receipt = null;
    try {
      const result = await fetch('https://api.resend.com/emails', {
        method:'POST', signal: AbortSignal.timeout(9000),
        headers:{ Authorization:'Bearer ' + apiKey, 'Content-Type':'application/json', 'Idempotency-Key':'laute-order-' + job.id },
        body: JSON.stringify({from, to:[job.recipient], subject:'LAUTE · Заказ ' + job.number, text:job.message})
      });
      if (result.ok) {
        receipt = (await result.json()).id;
        if (receipt) state = 'accepted';
      } else if ([400,401,403,422].includes(result.status)) state = 'rejected_' + result.status;
    } catch { /* Retry with the same idempotency key. */ }
    await rpc({proof, configured, job_id:job.id, outcome:state, receipt});
    await new Promise(resolve => setTimeout(resolve, 650));
  }
  return Response.json({configured});
});
