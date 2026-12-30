import assert from 'node:assert/strict';
import { projectIdentity, project, issuer } from '../supabase/functions/md-identity/claims.ts';
const now=1800000000;
const user={sub:'fixture',aud:project,iss:issuer,iat:now-1,exp:now+3599,auth_time:now-9,
  role:'authenticated',firebase:{sign_in_provider:'google.com'},email:'qa@example.invalid',email_verified:true};
assert.equal(projectIdentity(user,now),true);
const negatives=[{iss:'other'},{aud:'other'},{aud:[project]},{role:'anon'},{role:'service_role'},
  {email_verified:false},{email:''},{sub:''},{sub:'a'.repeat(129)},{exp:now},{exp:now+3600},
  {iat:now+1},{auth_time:now+1},{auth_time:0},{firebase:null},{firebase:{sign_in_provider:'anonymous'}},
  {firebase:{...user.firebase,tenant:'external'}}];
for (const bad of negatives) assert.equal(projectIdentity({...user,...bad},now),false);
for (const field of Object.keys(user)) {
  const copy={...user};
  delete copy[field];
  assert.equal(projectIdentity(copy,now),false);
}
console.log('Identity claim checks passed:',1+negatives.length+Object.keys(user).length);
