import { mkdir, writeFile } from 'node:fs/promises';
import { SUPABASE_CONFIG as config } from '../src/data/platformConfig.js';
import { regionalProduct } from '../src/utils/regionalCatalog.js';

const dir = 'dist/catalog-media';
await mkdir(dir, {recursive:true});
const prefix = config.url + '/storage/v1/object/public/' + config.storageBucket + '/';
const paths = new Set();
for (let offset = 0; ; offset += 500) {
  const res = await fetch(config.url + '/rest/v1/laute_products?select=article,status,photo1,photo2,photo3,regional_catalog&order=article&limit=500&offset=' + offset, {
    headers:{apikey:config.anonKey}, signal:AbortSignal.timeout(30000)
  });
  if (!res.ok) throw Error('Catalog HTTP ' + res.status);
  const rows = await res.json();
  for (const row of rows) {
    const product = {...row, regionalCatalog:row.regional_catalog};
    for (const region of ['almaty','siberia','moscow','usa','uae','china']) {
      const item = regionalProduct(product,region);
      if (item.status !== 'АКТИВЕН') continue;
      for (const url of [item.photo1,item.photo2,item.photo3]) {
        if (url?.startsWith(prefix) && /^[a-z0-9_-]+\.(jpg|jpeg|webp|png|avif)$/i.test(url.slice(prefix.length))) paths.add(url.slice(prefix.length));
      }
    }
  }
  if (rows.length < 500) break;
}
const pending = [...paths], saved = [];
async function copy() {
  while (pending.length) {
    const name = pending.pop();
    for (let attempt=0; attempt<2; attempt++) {
      try {
        const res = await fetch(prefix+name,{signal:AbortSignal.timeout(15000),redirect:'error'});
        if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) throw Error('Image HTTP ' + res.status);
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (!bytes.length) throw Error('Empty image');
        await writeFile(dir+'/'+name, bytes);
        saved.push(name);
        break;
      } catch (error) {
        if (attempt) console.warn(name,error.message);
      }
    }
  }
}
await Promise.all(Array.from({length:8},copy));
await writeFile(dir+'/index.json',JSON.stringify(saved.sort()));
console.log('Catalog images mirrored:', saved.length,'/',paths.size);
