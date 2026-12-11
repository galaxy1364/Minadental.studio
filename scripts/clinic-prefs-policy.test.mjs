import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStoredClinicPrefs,restoreClinicPrefs} from '../src/lib/clinicPrefsPolicy.mjs';
const current={staffCredentials:{s1:{generation:'current'}},securityLock:{strictAdminOnlyEdit:true,deletePasswordHash:'current'},clinicUnits:['old']};
test('restore preserves current staff credential and delete lock',()=>{
 const result=restoreClinicPrefs(current,{staffCredentials:{s1:{generation:'old'}},securityLock:{strictAdminOnlyEdit:false},clinicUnits:['new']});
 assert.deepEqual(result,{staffCredentials:current.staffCredentials,securityLock:current.securityLock,clinicUnits:['new']});
});
test('backup cannot install credentials or security policy in an empty clinic',()=>{
 assert.deepEqual(restoreClinicPrefs({},current),{clinicUnits:['old']});
});
test('missing backup security fields do not erase current credentials',()=>{
 assert.deepEqual(restoreClinicPrefs(current,{}),{staffCredentials:current.staffCredentials,securityLock:current.securityLock});
});
test('derived and legacy reminder fields are not restored as settings',()=>{
 assert.deepEqual(restoreClinicPrefs({}, {staffPasswordConfiguredIds:['s1'],customReminders:[{id:'r'}],clinicUnits:[]}),{clinicUnits:[]});
});
test('stored JSON must be an object; corruption cannot reset security',()=>{
 for(const value of ['broken','null','[]','42','"string"','']) assert.throws(()=>parseStoredClinicPrefs(value));
 assert.deepEqual(parseStoredClinicPrefs(null),{});assert.deepEqual(parseStoredClinicPrefs('{"a":1}'),{a:1});
});
