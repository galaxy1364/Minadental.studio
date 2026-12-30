// Only structural checks. Never query patient data or return internal errors.
import postgres from 'npm:postgres@3.4.7';
const origins = new Set(['https://summer-berm-f01dl.web.app','https://summer-berm-f01dl.firebaseapp.com']);
let db: ReturnType<typeof postgres> | undefined;
let validUntil=0;
Deno.serve(async req=>{
 const origin=req.headers.get('Origin');
 const headers=new Headers({'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'GET, OPTIONS'});
 const respond=(status:number,ok=false)=>Response.json({app:'MinaDental',ok},{status,headers});
 if(origin&&!origins.has(origin))return respond(403);
 if(origin)headers.set('Access-Control-Allow-Origin',origin);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='GET')return respond(405);
 const path=new URL(req.url).pathname;
 if(path==='/md-status/health')return respond(200,true);
 if(path!=='/md-status/ready')return respond(404);
 if(Date.now()<validUntil)return respond(200,true);
 try {
  db??=postgres(Deno.env.get('SUPABASE_DB_URL')!,{max:1,idle_timeout:5,connect_timeout:6,prepare:false,ssl:'verify-full'});
  const [result]=await db`select count(*)::int as n from pg_catalog.pg_tables
      where schemaname='public' and rowsecurity and tablename in
      ('staff_members','patients','appointments','treatments','financial_items','lab_orders','reminders')`;
  if(result.n!==7)return respond(503);
  validUntil=Date.now()+30000;
  return respond(200,true);
 }catch(e){console.error('readiness failed',e instanceof Error?e.name:'unavailable');return respond(503)}
});