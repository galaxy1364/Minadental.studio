import assert from 'node:assert/strict';
import {checkIdentity} from './check.mjs';
const claims={email_verified:true,role:'authenticated',aud:'summer-berm-f01dl',iss:'https://securetoken.google.com/summer-berm-f01dl'};
const fixture={signInProvider:'google.com',token:'fixture',claims};
const user=(changes={})=>({getIdTokenResult:async force=>{assert.equal(force,true);return {...fixture,...changes}}});
const forbidden=()=>assert.fail('unexpected network call');
for(const [key,bad,expected] of [['email_verified',false,'ACCOUNT'],['role',undefined,'ROLE'],['role','service_role','ROLE'],['aud','other','PROJECT'],['iss','other','PROJECT']]){
  assert.equal(await checkIdentity(user({claims:{...claims,[key]:bad}}),forbidden),expected);
}
assert.equal(await checkIdentity(user({signInProvider:'anonymous'}),forbidden),'ACCOUNT');
assert.equal(await checkIdentity(user({token:''}),forbidden),'ACCOUNT');
const ok={firebaseIdentityVerified:true,clinicAccessGranted:false};
for(const [status,body,expected] of [[401,{},'GATEWAY'],[403,{},'DENIED'],[500,{},'FAILED'],[200,{},'FAILED'],[200,{...ok,clinicAccessGranted:true},'FAILED'],[200,ok,'OK']]){
  assert.equal(await checkIdentity(user(),async(url,options)=>{
    assert.equal(url,'https://kpyvkewtbevtxxhbjofz.supabase.co/functions/v1/md-identity/check');
    assert.equal(options.headers.Authorization,'Bearer fixture');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');
    return Response.json(body,{status});
  }),expected);
}
console.log('13 identity client checks passed');
