import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalPatientKey,belongsToPatient,countUnlinkedPatientRecords} from '../src/lib/patientIdentityPolicy.mjs';
test('exact canonical ID remains valid despite changed name or phone',()=>{assert.equal(belongsToPatient('p-a',{patientId:'p-a',patientName:'changed',patientPhone:'different'}),true);});
test('same name and shared phone never override conflicting ID',()=>{assert.equal(belongsToPatient('p-a',{patientId:'p-b',patientName:'same',patientPhone:'same'}),false);});
test('missing identity never resolves by name or contact',()=>{for(const r of [{patientName:'same'}, {patientId:null},{patientId:''},null])assert.equal(belongsToPatient('p-a',r),false);});
test('opaque identifiers are case-sensitive and malformed whitespace is rejected',()=>{assert.equal(belongsToPatient('P-A',{patientId:'p-a'}),false);for(const id of ['',' ',' p-a','p-a ',42,null])assert.equal(canonicalPatientKey(id),'');});
test('unlinked rows counted without modifying any data',()=>{const rows=[{patientId:'p-a'},{patientName:'same'},{patientId:' '},{patientId:'missing-from-loaded-page'}];const before=JSON.stringify(rows);assert.equal(countUnlinkedPatientRecords(rows,[{patientId:null}]),3);assert.equal(JSON.stringify(rows),before);});
test('unloaded but valid ID stays in its own bucket, never reassigned by name',()=>{assert.equal(canonicalPatientKey('unloaded-id'),'unloaded-id');assert.equal(belongsToPatient('p-a',{patientId:'unloaded-id',patientName:'same'}),false);});
