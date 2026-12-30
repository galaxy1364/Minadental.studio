import {createDriveEncryptor, decryptBackupPayloadFromCloud, uploadBackupToGoogleDrive,encryptBackupPayloadForCloud} from '../src/utils/googleDriveBackup.ts';
import assert from 'node:assert/strict';
import {test} from 'node:test';
test('Drive backup encrypts each edit independently and rejects bad credentials or changed data',async()=>{
 const value=JSON.stringify({name:"آزمایش مینادنتال", amount:30001});
 const pass="fixture-only-123456";
 const encrypt=await createDriveEncryptor(pass);
 const a=await encrypt(value), b=await encrypt(value);
 assert.notEqual(JSON.parse(a).iv,JSON.parse(b).iv);
 assert.ok(!a.includes('مینادنتال'));
 assert.equal(await decryptBackupPayloadFromCloud(a,pass),value);
 assert.equal(await decryptBackupPayloadFromCloud(await encryptBackupPayloadForCloud(value,pass),pass),value);
 await assert.rejects(decryptBackupPayloadFromCloud(a,'wrong-password'));
 const bad=JSON.parse(b);
 bad.ct=(bad.ct[0]==='A'?'B':'A')+bad.ct.slice(1);
 await assert.rejects(decryptBackupPayloadFromCloud(JSON.stringify(bad),pass));
 await assert.rejects(createDriveEncryptor(''));
});
test('Drive refuses plain JSON before network access',async()=>{
 const old=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async()=>{calls++; throw Error('unexpected request')};
 try {
  await assert.rejects(uploadBackupToGoogleDrive('fixture','test.json','{"patients":[]}'),/DRIVE_ENCRYPTION_REQUIRED/);
  assert.equal(calls,0);
 } finally {globalThis.fetch=old}
});