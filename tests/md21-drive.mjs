import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {listGoogleDriveBackups as list, uploadBackupToGoogleDrive as upload,
 downloadGoogleDriveBackup as download, encryptBackupPayloadForCloud as encrypt,
 decryptBackupPayloadFromCloud as decrypt} from '../src/utils/googleDriveBackup.ts';

const token='synthetic-only';
const json=data=>Response.json(data);
async function fixture(handler,run) {
  const original=globalThis.fetch;
  globalThis.fetch=(url,init)=>handler(new URL(url),init,original);
  try {await run()} finally {globalThis.fetch=original}
}
test('listing a missing folder never creates it',async()=>{
  let posts=0;
  await fixture((url,init)=>{
    if(init.method==='POST') { posts++;return json({id:'created'}) }
    return json({files:[]});
  },async()=>assert.deepEqual(await list(token),[]));
  assert.equal(posts,0);
});
test('read every page including empty pages and duplicate folders, sort and deduplicate',async()=>{
  await fixture(url=>{
    const q=url.searchParams.get('q'),p=url.searchParams.get('pageToken');
    if(q.includes('folder')) return json(p?{files:[{id:'B'}]}:{files:[{id:'A'}],nextPageToken:'second'});
    if(q.startsWith("'B'"))return json({files:[{id:'new',modifiedTime:'2026-03-01T00:00:00Z'}]});
    if(!p)return json({files:[],nextPageToken:'a+/='});
    assert.equal(p,'a+/=');
    return json({files:[{id:'old',modifiedTime:'2025-02-01T00:00:00Z'},{id:'old'}]});
  },async()=>assert.deepEqual((await list(token)).map(f=>f.id),['new','old']));
});
test('incomplete search and token cycle fail rather than displaying partial results',async()=>{
  for(const page of [{files:[],incompleteSearch:true},{files:[],nextPageToken:'repeat'}])
    await fixture(()=>json(page),async()=>assert.rejects(list(token),/DRIVE_LIST_INCOMPLETE/));
});
test('expired authorization does not expose the response body',async()=>{
  await fixture(()=>new Response('private-diagnostic',{status:401}),async()=>
    assert.rejects(list(token),e=>e.message.includes('401')&&!e.message.includes('private-diagnostic')));
});
test('cloud download refuses plaintext, malformed envelope and truncated data',async()=>{
  for(const raw of ['{"patients":[]}','{"__minadental_backup_enc":"bad"}','{"ct":'])
    await fixture(()=>new Response(raw),async()=>assert.rejects(download(token,'id'),/DRIVE_ENCRYPTION_REQUIRED/));
});
test('encrypted multipart upload, read back, wrong password, damaged ciphertext and verified restore over local HTTP',async()=>{
  const value=JSON.stringify({patients:[{id:'synthetic',name:'بیمار آزمایشی'}],financials:[{amount:5000000}]});
  const password='fixture-passphrase';
  const archive=await encrypt(value,password);
  let stored,uploads=0;
  const server=createServer(async(req,res)=>{
    const reply=obj=>res.end(JSON.stringify(obj));
    if(req.headers.authorization!=='Bearer '+token){res.writeHead(401);return res.end()}
    if(req.url.startsWith('/upload/')){
      const parts=[];for await(const c of req)parts.push(c);
      const boundary=req.headers['content-type'].split('"')[1];
      const data=Buffer.concat(parts).toString().split('--'+boundary);
      stored=data[2].split('\r\n\r\n')[1].trim();
      uploads++;
      return reply({id:'stored',name:'qa.json'});
    }
    if(req.url.includes('/stored?'))return res.end(stored);
    return reply({files:[{id:'qa'}]});
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try {
    await fixture((url,init,fetch)=>{
      assert.equal(url.origin,'https://www.googleapis.com');
      return fetch('http://127.0.0.1:'+server.address().port+url.pathname+url.search,init);
    },async()=>{
      const file=await upload(token,'qa.json',archive);
      const received=await download(token,file.id);
      assert.equal(received,archive);
      assert.equal(uploads,1);
      assert.ok(!stored.includes('بیمار'));
      await assert.rejects(decrypt(received,'wrong-passphrase'));
      assert.equal(await decrypt(received,password),value);
      const bad=JSON.parse(stored);
      bad.ct=(bad.ct[0]==='A'?'B':'A')+bad.ct.slice(1);
      stored=JSON.stringify(bad);
      await assert.rejects(decrypt(await download(token,file.id),password));
    });
  } finally {server.closeAllConnections();server.close()}
});

test('daily archives remain separate, including item 26 and upload read-back',async()=>{
  const archive=JSON.stringify({format:'md-pgp-v1',day:'2026-12-31',sha:'a'.repeat(64),body:'Zml4dHVyZQ=='});
  await fixture(url=>{
    if(url.searchParams.get('alt')==='media')return new Response(archive);
    const q=url.searchParams.get('q');
    if(q.includes('folder'))return json({files:[{id:'qa'}]});
    assert.match(q,/and name contains 'MinaDental-Archive-'/);
    return url.searchParams.has('pageToken')?json({files:[{id:'26'}]}):
      json({files:Array.from({length:25},(_,i)=>({id:String(i+1)})),nextPageToken:'more'});
  },async()=>{
    const files=await list(token,true);
    assert.equal(files.length,26);
    assert.equal(await download(token,files[25].id),archive);
  });
});
test('interrupted response is rejected, with no mutation or automatic retry',async()=>{
  let calls=0;
  await fixture((url,init)=>{
    assert.equal(init.method??'GET','GET');
    calls++;
    return new Response(new ReadableStream({
      start(controller){controller.enqueue(new TextEncoder().encode('{"ct":'));},
      pull(controller){controller.error(new Error('network interrupted'));}
    }));
  },async()=>assert.rejects(download(token,'broken'),/network interrupted/));
  assert.equal(calls,1);
});
