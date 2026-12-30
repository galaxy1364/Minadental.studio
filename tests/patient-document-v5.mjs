import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {validatePatientDocument as check, validatePatientDomainRules as validate} from '../src/domain/clinicRules.ts';
import {isValidIranianNationalId, isValidForeignId} from '../src/utils/iranValidation.ts';

const patient={fullName:'بیمار آزمایشی',phone:'09000000000'};
test('Iranian ID preserves leading zeros and both digit scripts; no letter stripping',()=>{
  for (const raw of ['0012345679',' ۰۰۱-۲۳۴۵۶۷-۹ ','٠٠١ ٢٣٤٥٦٧ ٩']){
    assert.deepEqual(check('iranian',raw,true),{ok:true,value:'0012345679'});
    assert.ok(isValidIranianNationalId(raw));
  }
  for (const raw of ['0012A345679','0012345679!','---','۰۰۱۲۳۴۵۶۷۸','1111111111','00123456790']){
    assert.equal(check('iranian',raw,true).ok,false);
    assert.equal(validate({...patient,idType:'iranian',nationalId:raw}).ok,false);
  }
});
test('Optional child ID is checked if supplied; quick/full requirements stay distinct',()=>{
  assert.equal(check('iranian','',true).ok,false);
  assert.equal(validate({...patient,idType:'iranian',nationalId:''}).ok,true);
  assert.deepEqual(check('infant','',true),{ok:true,value:''});
  assert.equal(check('infant','۱۲۳۴',true).ok,false);
  assert.equal(check('infant','۰۰۱۲۳۴۵۶۷۹',true).ok,true);
});
test('foreign ID validates original text before uppercase conversion and rejects truncation',()=>{
  assert.deepEqual(check('foreign',' ab۱۲٣۴۵ ',true),{ok:true,value:'AB12345'});
  for (const raw of ['','A1234','AB!12345','ß1234','AB 12345','A'.repeat(17),'AB۱۲۳۴۵🙂']){
    assert.equal(check('foreign',raw,true).ok,false);
    assert.equal(isValidForeignId(raw),false);
    assert.equal(validate({...patient,idType:'foreign',nationalId:raw}).ok,false);
  }
  for(const raw of ['A12345','A'.repeat(16),'۱۲۳۴۵۶۷۸۹۰۱۲']){
    assert.ok(check('foreign',raw,true).ok);
    assert.ok(isValidForeignId(raw));
  }
});
test('reception uses the checked ID for duplicate search and persistence; pasted IDs are not truncated',()=>{
  const src=readFileSync(new URL('../src/modules/PatientsAndTreatmentsModule.tsx',import.meta.url),'utf8');
  const field=src.split('name="national-id"')[1].split('/>')[0];
  assert.doesNotMatch(field,/maxLength/);
  assert.match(field,/aria-invalid=.*patientDocument\.ok/);
  assert.match(src,/const patientDocument = validatePatientDocument\(idType, nationalId, true\)/);
  const handler=src.split('const handleSavePatient =')[1].split('// Cascade updated name')[0];
  assert.match(handler,/if \(!patientDocument\.ok\)[\s\S]*?return;\s*\}\s*const cleanNat = patientDocument\.value;/);
  assert.equal(handler.match(/nationalId: cleanNat/g)?.length,2);
});
