// Synthetic, disposable fixture only. Never run migrations or resets on a clinic database.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { join } from 'node:path';
import { encryptBackupPayloadForCloud, decryptBackupPayloadFromCloud,
  isEncryptedCloudBackupEnvelope } from '../src/utils/googleDriveBackup.ts';

const env = process.env;
const phase = process.argv[2];
assert.ok(['seal','open','verify'].includes(phase));
assert.equal(env.MD_DISPOSABLE_QA,'yes');
assert.equal(env.SQL_HOST,'127.0.0.1');
assert.equal(env.SQL_DB_NAME,'md_qa_varpay');
assert.equal(env.SQL_PORT,'55448');
assert.equal(env.SQL_PASSWORD,'qa_only');
assert.equal(env.MINADENTAL_NO_AUTO_START,'1');
assert.ok(!env.DATABASE_URL && env.MD20_KEY?.length >= 32 && env.MD20_LOGIN?.length >= 24);
const file = name => join(env.RUNNER_TEMP,name);
const digest = data => createHash('sha256').update(data).digest('hex');
async function decode(raw, key) {
  if (!isEncryptedCloudBackupEnvelope(raw)) throw Error('Expected encrypted archive');
  const data = JSON.parse(await decryptBackupPayloadFromCloud(raw,key));
  assert.equal(data.format,'md20-pg17-fixture');
  const bytes = Buffer.from(data.backup,'base64');
  assert.equal(bytes.subarray(0,5).toString(),'PGDMP');
  assert.equal(digest(bytes),data.sha256);
  return bytes;
}
if (phase==='open') {
  const raw=readFileSync(file('backup.enc'),'utf8');
  const corrupt=JSON.parse(raw);
  corrupt.ct=(corrupt.ct[0]==='X'?'Y':'X')+corrupt.ct.slice(1);
  await assert.rejects(decode(raw,'incorrect-qa-key'));
  await assert.rejects(decode(JSON.stringify(corrupt),env.MD20_KEY));
  await assert.rejects(decode(raw.slice(0,-16),env.MD20_KEY));
  await assert.rejects(decode('{}',env.MD20_KEY));
  const dump=await decode(raw,env.MD20_KEY);
  console.error('MD20 wrong password, damage, truncation and plaintext rejected');
  process.stdout.write(dump);
} else {
  const {pool}=await import('../src/db/index.ts');
  const {CLINIC_ID,setStaffPasswordSql}=await import('../src/db/clinicRepo.ts');
  const rows=async sql=>(await pool.query(sql)).rows;
  async function fingerprint() {
    const result={};
    for (const {tablename:name} of await rows("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")) {
      assert.match(name,/^[a-z0-9_]+$/);
      const records=await rows('SELECT to_jsonb(t)::text AS row FROM "'+name+'" t ORDER BY to_jsonb(t)::text COLLATE "C"');
      result[name]=[records.length,digest(JSON.stringify(records))];
    }
    assert.equal(result.patients[0],2);
    assert.ok(result.financial_items[0]>0 && result.ledger_entries[0]>0);
    return result;
  }
  async function balances() {
    const [totals]=await rows(`SELECT sum(debit_rial) AS debit, sum(credit_rial) AS credit,
      count(*) AS entries, count(*) FILTER (WHERE f.id IS NULL OR p.id IS NULL) AS broken
      FROM ledger_entries l LEFT JOIN financial_items f ON l.financial_item_id=f.id
      LEFT JOIN patients p ON f.patient_id=p.id`);
    assert.equal(totals.broken,'0');
    assert.equal(totals.debit,totals.credit);
    assert.equal(BigInt(totals.debit),62000000n);
    const receipts=await rows("SELECT response_json::jsonb->'result'->>'receiptId' AS id FROM idempotency_keys WHERE entity_type='financial_plan' ORDER BY scope_key");
    assert.equal(receipts.length,8);
    assert.equal(new Set(receipts.map(r=>r.id)).size,8);
    return {totals,receipts};
  }
  try {
    if (phase==='seal') {
      await setStaffPasswordSql({staffId:'accountant',newPassword:env.MD20_LOGIN,
        actorUid:'qa-owner',actorEmail:'owner@example.invalid',ctx:{isOwner:true,staff:{role:'admin',permissions:[]}}});
      await balances();
      writeFileSync(file('tables.json'),JSON.stringify(await fingerprint()),{mode:0o600,flag:'wx'});
      const {execFileSync}=await import('node:child_process');
      const bytes=execFileSync('docker',['exec',env.MD20_SOURCE,'pg_dump','-U','postgres','-Fc','md_qa_varpay'],{maxBuffer:16*1024*1024});
      const payload=JSON.stringify({format:'md20-pg17-fixture',backup:bytes.toString('base64'),sha256:digest(bytes)});
      const archive=await encryptBackupPayloadForCloud(payload,env.MD20_KEY);
      assert.ok((await decode(archive,env.MD20_KEY)).equals(bytes));
      writeFileSync(file('backup.enc'),archive,{mode:0o600,flag:'wx'});
      console.log('MD20 encrypted dump round-trip passed before source removal');
    } else {
      const restored=await fingerprint();
      assert.deepEqual(restored,JSON.parse(readFileSync(file('tables.json'),'utf8')));
      console.log('MD20 identical table fingerprints:',Object.keys(restored).length);
      const before=await balances();
      const [saved]=(await pool.query("SELECT response_json::jsonb->'result'->>'receiptId' AS id FROM idempotency_keys WHERE scope_key=$1",['varplan:'+CLINIC_ID+':vp-seq-6'])).rows;
      assert.ok(saved.id);
      const {createClinicApiApp}=await import('../server.ts');
      const {chromium}=await import('playwright');
      const server=(await createClinicApiApp()).listen(0,'127.0.0.1');
      await once(server,'listening');
      const baseURL='http://127.0.0.1:'+server.address().port;
      let browser;
      try {
        browser=await chromium.launch();
        const context=await browser.newContext({baseURL});
        const api=context.request;
        assert.equal((await api.get('/api/sql/bootstrap')).status(),401);
        const login=await api.post('/api/auth/staff-login',{data:{identifier:'accountant@example.invalid',password:env.MD20_LOGIN}});
        assert.equal(login.status(),200);
        const boot=await api.get('/api/sql/bootstrap');
        assert.equal(boot.status(),200);
        assert.ok((await boot.json()).financials.some(x=>x.id===saved.id));
        const retry=await api.post('/api/sql/collect-installment-plan',{
          headers:{Origin:baseURL,'X-Idempotency-Key':'vp-seq-6'},
          data:{patientId:'vp-p1',planId:'plan-60m',amount:8000000,currencyUnit:'TOMAN',paymentMethod:'pos',paidDateKey:'1405-10-08'}
        });
        assert.equal(retry.status(),200);
        assert.equal(retry.headers()['x-idempotent-replayed'],'true');
        assert.equal((await retry.json()).receiptId,saved.id);
        assert.deepEqual(await balances(),before);
        const end=await fingerprint();
        for (const name of ['patients','financial_items','ledger_entries']) assert.deepEqual(end[name],restored[name]);
        console.log('MD20 fresh session, 8 receipts, 62000000 per side, no orphan links or duplicate payment');
      } finally {await browser?.close();server.closeAllConnections();server.close();}
    }
  } finally {await pool.end();}
}
