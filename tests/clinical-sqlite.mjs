// Isolated storage contract, not a replacement for the Postgres repository suite.
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import assert from 'node:assert/strict';
import { applyCollection } from '../src/domain/collection.ts';
import { packFinancialNotesForSql, unpackFinancialItem } from '../src/utils/financialMeta.ts';

const amount=8000000;
const due={id:'qa-i',patientId:'qa-p',kind:'installment',title:'قسط',status:'pending',
  installmentPlanId:'qa-plan',toothPalmer:'UR 6',dueDateKey:'1405-10-07',amount};
const request={id:due.id,paidCount:0,dueDateKey:due.dueDateKey,amount};
function open(file){
  const db=new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
  return db;
}
function collect(db,id){
  db.exec('BEGIN IMMEDIATE');
  try {
    const {status,notes}=db.prepare('SELECT status,notes FROM due WHERE id=?').get(due.id);
    const current=unpackFinancialItem({...due,status,notes});
    const payment={id,patientId:due.patientId,toothPalmer:due.toothPalmer,amount,kind:'payment',status:'paid'};
    const updated=applyCollection(current,payment,request);
    db.prepare('UPDATE due SET status=?,notes=? WHERE id=?').run(updated.status,packFinancialNotesForSql(updated),due.id);
    db.prepare('INSERT INTO receipt VALUES(?,?,?)').run(id,due.id,payment.amount);
    db.prepare('INSERT INTO ledger VALUES(?,?), (?,?)').run(id,amount,id,-amount);
    db.exec('COMMIT');
  } catch(err){db.exec('ROLLBACK');throw err}
}
function read(db){
  return ['due','receipt','ledger'].map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all());
}
if(!isMainThread){
  const {file,id,barrier}=workerData;
  const db=open(file);
  Atomics.add(barrier,0,1);
  Atomics.notify(barrier,0);
  assert.notEqual(Atomics.wait(barrier,1,0,5000),'timed-out');
  try { collect(db,id); }
  catch(e) { assert.match(e.message,/INVALID_FINANCIAL_DATA/); }
  finally {db.close()}
} else {
  const dir=mkdtempSync(join(tmpdir(),'md-qa-'));
  const file=join(dir,'source.sqlite'),copy=join(dir,'recovered.sqlite');
  let db=open(file);
  try{
    db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE due(id TEXT PRIMARY KEY,status TEXT,notes TEXT);
    CREATE TABLE receipt(id TEXT PRIMARY KEY,dueId TEXT REFERENCES due(id),amount INTEGER);
    CREATE TABLE ledger(receiptId TEXT REFERENCES receipt(id),delta INTEGER);`);
    db.prepare('INSERT INTO due VALUES(?,?,?)').run(due.id,due.status,packFinancialNotesForSql(due));
    const original=read(db);
    for(const table of ['receipt','ledger']){
      db.exec("CREATE TRIGGER fail_write BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'test failure'); END");
      assert.throws(()=>collect(db,'fault'),/test failure/);
      db.exec('DROP TRIGGER fail_write');
      assert.deepEqual(read(db),original);
      console.log('rollback verified',table);
    }
    const barrier=new Int32Array(new SharedArrayBuffer(8));
    const results=['device-a','device-b'].map(id=>new Promise((resolve,reject)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:{id,file,barrier}});
      w.once('error',reject);
      w.once('exit',code=>code?reject(Error('worker '+code)):resolve());
    }));
    while(Atomics.load(barrier,0)<2){
      const n=Atomics.load(barrier,0);
      if(n<2) assert.notEqual(Atomics.wait(barrier,0,n,5000),'timed-out');
    }
    Atomics.store(barrier,1,1);Atomics.notify(barrier,1);
    await Promise.all(results);
    db.close();db=open(file);
    const committed=read(db),[[row],payments,ledger]=committed;
    assert.equal(row.status,'paid');assert.equal(payments.length,1);
    assert.equal(unpackFinancialItem(row).lastInstallmentReceiptId,payments[0].id);
    assert.equal(payments[0].amount,amount);
    assert.deepEqual(ledger.map(x=>x.delta),[amount,-amount]);
    assert.ok(ledger.every(x=>x.receiptId===payments[0].id));
    assert.throws(()=>collect(db,'retry'),/INVALID_FINANCIAL_DATA/);
    assert.deepEqual(read(db),committed);
    console.log('two connections, one receipt, two balanced entries, retry rejected');
    await backup(db,copy);db.close();db=open(copy);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.deepEqual(read(db),committed);
    console.log('reopened backup matches all rows and foreign keys');
  } finally {db.close();rmSync(dir,{recursive:true,force:true})}
}
