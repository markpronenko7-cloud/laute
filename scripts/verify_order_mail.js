import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({entryPoints:['supabase/functions/laute-order-mail/index.ts'],
  write:false, platform:'node', format:'cjs', logLevel:'silent'});
const loadWorker = new Function('Deno','fetch','setTimeout',compiled.outputFiles[0].text);

for (const [mode,expected] of [
  ['success','accepted'], ['timeout','unconfirmed'], ['error','unconfirmed'],
  ['activate','activation_required'], ['limit','retry'], ['resend','accepted']
]) {
  test('Order notification — '+mode, async () => {
    let handler, final, attempts=0, claimed=false;
    const secrets = mode==='resend' ? {RESEND_API_KEY:'test', LAUTE_NOTIFICATION_FROM:'shop@example.org'} : {};
    const mock = async (url,options) => {
      const body=JSON.parse(options.body);
      if (url.endsWith('/rpc/laute_order_worker')) {
        if (body.job_id) final=body;
        if (claimed) return Response.json(null);
        claimed=true;
        return Response.json({id:'job',number:'2',recipient:'manager@example.org',message:'Order ready'});
      }
      attempts++;
      if(mode==='resend') {
        assert.equal(options.headers['Idempotency-Key'],'laute-order-job');
        return Response.json({id:'receipt'});
      }
      assert.equal(url,'https://formsubmit.co/ajax/manager%40example.org');
      assert.equal(body.message,'Order ready');
      if(mode==='timeout') throw new Error('timeout');
      if(mode==='activate') return Response.json({success:false,message:'Activate form'});
      if(mode==='error'||mode==='limit') return Response.json({success:false},{status:mode==='limit'?429:500});
      return Response.json({success:'true'});
    };
    loadWorker({env:{get:k=>secrets[k]},serve:fn=>{handler=fn;}},mock,fn=>fn());
    const request = headers => new Request('https://example.org',{method:'POST',headers});
    assert.equal((await handler(request({}))).status,403);
    assert.equal(attempts,0);
    await handler(request({'x-laute-order-worker':'a'.repeat(64)}));
    assert.equal(attempts,1);
    assert.equal(final.outcome,expected);
  });
}
