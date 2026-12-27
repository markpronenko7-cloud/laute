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
  const provider = apiKey && from ? 'resend' : 'formsubmit';
  const configured = provider === 'formsubmit' || Boolean(apiKey && from);
  if (req.method === 'GET') return Response.json({ configured, provider });
  const proof = req.headers.get('x-laute-order-worker');
  if (req.method !== 'POST' || !proof || !/^[a-f0-9]{64}$/.test(proof)) return new Response(null, {status:403});
  for (let i = 0; i < (provider === 'formsubmit' ? 2 : 8); i++) {
    const job = await rpc({proof, configured});
    if (!job) break;
    let state = 'retry', receipt = null;
    try {
      const title = job.number.startsWith('QA-') ? 'Проверка почты' :
        job.number.startsWith('LB-') ? 'Где купить' :
        job.number.startsWith('L-') ? 'Обращение' :
        job.message.startsWith('Сервисное') ? 'Сервис' : 'Заказ';
      const subject = 'LAUTE · ' + title + ' ' + job.number;
      if (provider === 'formsubmit') {
        // FormSubmit can deliver even after an HTTP 500 or timeout. It has no
        // idempotency key, so ambiguous results must not trigger a duplicate.
        state = 'unconfirmed';
        // Only send a notification. Customer data stays in the private CMS.
        const url = 'https://markpronenko7-cloud.github.io/laute/catalog';
        const result = await fetch('https://formsubmit.co/ajax/' + encodeURIComponent(job.recipient), {
          method:'POST', signal: AbortSignal.timeout(45000),
          headers: { 'Content-Type':'application/json', Accept:'application/json', Referer:url },
          body: JSON.stringify({ _url:url, _subject:subject, name:'LAUTE', message:job.message })
        });
        const response = await result.json().catch(() => null);
        if (!result.ok || !response?.success) console.warn('FormSubmit HTTP', result.status, 'response', typeof response?.success);
        if (/activat/i.test(response?.message || '')) state = 'activation_required';
        else if (result.ok && [true,'true'].includes(response?.success)) {
          state = 'accepted';
          receipt = 'formsubmit';
        } else if (result.status === 429) {
          state = 'retry';
        } else if (result.status >= 400 && result.status < 500) {
          state = 'rejected_' + result.status;
        }
      } else {
        const result = await fetch('https://api.resend.com/emails', {
          method:'POST', signal: AbortSignal.timeout(9000),
          headers:{ Authorization:'Bearer ' + apiKey, 'Content-Type':'application/json', 'Idempotency-Key':'laute-order-' + job.id },
          body: JSON.stringify({from, to:[job.recipient], subject, text:job.message})
        });
        if (result.ok) {
          receipt = (await result.json()).id;
          if (receipt) state = 'accepted';
        } else if ([400,401,403,422].includes(result.status)) state = 'rejected_' + result.status;
      }
    } catch (error) { console.warn('Mail network failure', error instanceof Error ? error.name : 'unknown'); }
    await rpc({proof, configured, job_id:job.id, outcome:state, receipt});
    await new Promise(resolve => setTimeout(resolve, 650));
  }
  return Response.json({configured, provider});
});
