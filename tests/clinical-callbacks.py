"""Extract the QA candidate's handlers and exercise them with isolated dependencies.
Run from the repository root using Python 3 and Node 24. No database or live network.
The transaction adapter models commit on success. It cannot prove PostgreSQL rollback.
"""
import tempfile
import subprocess
from pathlib import Path
def execute(source):
 with tempfile.TemporaryDirectory(dir='tests') as directory:
  script=Path(directory)/'trial.mts'
  script.write_text(source.replace("from './src/","from '../../src/"),encoding='utf-8')
  subprocess.run(['node',str(script)],check=True)

def part(path,start,end):
 s=Path('src/'+path).read_text()
 i=s.index(start)
 return s[i:s.index(end,i)]
s="""import assert from 'node:assert/strict'
import {hasRestoreCollections,snapshotCollections} from './src/domain/restoreShape.ts'
import {resolveImplant,ImplantAllocationError} from './src/domain/clinicalIdentity.ts'
const useCallback=x=>x, getTodayJalaliKey=()=>'1405-10-07',getCurrentIranTehranTimeHHMM=()=>'09:00'
const today=getTodayJalaliKey(), genId=String, activeStaff={name:'QA'},patients=[],treatments=[],financials=[],backups=[],totalCloudPatients=0,firebaseUser={emailVerified:true},HAS_FIRESTORE_DB=false,getStaffEmails=()=>[]
const full={clinicName:'qa',reminderPrefs:{},...Object.fromEntries(snapshotCollections.map(k=>[k,[]]))}
let outcome=false, local=true, source='server_full', stored=[], cloudCalls=0
const fetchFullExportJsonWithFallback=async()=>({source,payloadJson:JSON.stringify(full)})
const _actorUidProp='qa-owner'
const setBackups=()=>{},trimBackupsPreservingManual=x=>x,idbWriteBackups=async(arr,uid)=>{if(uid!==_actorUidProp)throw Error('owner missing');stored=arr;return local},idbReadBackups=async uid=>{if(uid!==_actorUidProp)throw Error('owner missing');return stored}
const saveSqlBackup=async()=>{cloudCalls++;if(!outcome) throw Error('test');return {ok:true,revision:'1'}}
"""
s+=part('context/ClinicContext.tsx','const createBackup = useCallback','createBackupRef.current = createBackup').rsplit('useEffect(',1)[0]
s+="""
assert.equal((await createBackup()).serverConfirmed,false)
outcome=true;local=false
assert.equal((await createBackup()).localVerified,false)
local=true
assert.equal((await createBackup()).serverConfirmed,true)
source='local_state';assert.equal((await createBackup()).serverConfirmed,false)
assert.equal(cloudCalls,3)
console.log('backup: offline, local failure, full, fallback passed')
let calls=0,logged=[],channel='failed'
const syncOsAppBadge=()=>{},isGlobalRemindersEnabled=()=>true,getNotificationPermissionState=()=>'granted',isWithinQuietHours=()=>false,getSentTodaySet=()=>new Set(),saveSentTodaySet=(day,set)=>logged.push(...set),registerBackgroundReminderSync=()=>{},getBaseUrl=()=>'',toPersianDigits=String,showSystemNotification=async(title,body)=>{calls++;assert.ok(!title.includes('PRIVATE')&&!body.includes('PRIVATE'));return channel}
"""
s+=part('utils/globalReminders.ts','export function isNotificationDueForGlobalDispatch','/**\n * Attempts to register')
s+=part('utils/globalReminders.ts','export async function dispatchGlobalReminders','export async function sendTestGlobalNotification')
s+="""
for(channel of ['failed','window']) for (const n of [1,4]){
 calls=0;logged=[]
 await dispatchGlobalReminders(Array.from({length:n},(_,id)=>({id,daysLeft:0,title:'PRIVATE',subtitle:'PRIVATE'})),'happy')
 assert.equal(calls,1);assert.equal(logged.length,channel==='failed'?0:n)
}
console.log('reminder: failed/success, individual/digest passed')
const implants=[{patientId:'p1',toothPalmer:'UL 1'},{patientId:'p2',toothPalmer:'UL 1'}],securePrefixedId=String
let saved,upsertImplant=async x=>{saved=x}
"""
s+=part('modules/FinanceAndRemindersModule.tsx','const syncClearedFinancialToImplant','const handlePayOneInstallment')
s+="""
const pay={kind:'installment',title:'ایمپلنت',patientId:'p2',paymentMethod:'cash',id:'qa'}
await assert.rejects(()=>syncClearedFinancialToImplant(pay,200),ImplantAllocationError)
assert.equal(saved,undefined)
pay.toothPalmer='UL 1'
await syncClearedFinancialToImplant(pay,200)
assert.equal(saved.patientId,'p2')
assert.equal(saved.sessionPayments[0].paymentMethod,'cash')
upsertImplant=async()=>{throw Error('test')}
await assert.rejects(()=>syncClearedFinancialToImplant(pay,200),ImplantAllocationError)
console.log('implant: ambiguous, correct, failed passed')
"""
execute(s)
s="""import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {applyCollection} from './src/domain/collection.ts'
import {validateFinancialDomainRules} from './src/domain/clinicRules.ts'
import {packFinancialNotesForSql,unpackFinancialItem} from './src/utils/financialMeta.ts'
const ctx={},actorEmail='qa',actorUid='qa',adminActor=true,existingMeta=undefined,receipt=undefined,expectedUpdatedAt=undefined,parseLockedFinanceMonths=()=>[],secCfg={},sql=()=>'',hasStaffPermission=()=>true,financialItems='financial',ledgerEntries='ledger',auditLogs='audit',clinics='clinic',CLINIC_ID='qa',eq=()=>true,and=()=>true,validateStateTransition=()=>({ok:true}),appendAuditHashChainTx=async()=>{}
const due={id:'i1',kind:'installment',patientId:'p1',toothPalmer:'UR 6',title:'قسط',status:'pending',amount:8000000,dueDateKey:'1405-10-07',notes:packFinancialNotesForSql({installmentPlanId:'plan'})}
const record={...due,kind:'payment',id:'r1',status:'paid',notes:'',collectionRequest:{id:due.id,paidCount:0,amount:due.amount,dueDateKey:due.dueDateKey}}
const id=record.id, state={row:due,ledger:[],receipts:[]}
async function attempt(failure){
 const copy=structuredClone(state)
 const tx={
 execute:async()=>{},
 select:()=>({from:table=>({where:()=>({for:async()=>[copy.row],limit:()=>Object.assign(Promise.resolve(table==='clinic'?[{prefs:'{}'}]:[]),{for:async()=>table==='clinic'?[{prefs:'{}'}]:[]})})})}),
 update:()=>({set:patch=>({where:async()=>Object.assign(copy.row,patch)})}),
 insert:table=>({values:data=>{
   if(table===failure)throw Error('reject '+failure)
   if(table==='ledger')copy.ledger.push(...data)
   if(table==='financial')return {onConflictDoUpdate:async()=>copy.receipts.push(data),onConflictDoNothing:()=>({returning:async()=>{copy.receipts.push(data);return [{id:data.id}]}})}
 }})
 }
"""
s+=part('db/clinicRepo.ts',"if (!hasStaffPermission(ctx, 'finance_manage')) {\n          throw new Error('FORBIDDEN_PERMISSION');\n        }\n        const f = record","} else if (entityType === 'inventory')")
s+="""
 Object.assign(state,copy)
}
state.row.archivedAt=new Date()
await assert.rejects(()=>attempt(),/قسط فعال/)
assert.equal(state.receipts.length,0)
delete state.row.archivedAt
for(const f of ['financial','ledger']){
 await assert.rejects(()=>attempt(f),new RegExp('reject '+f))
 assert.equal(state.row.status,'pending')
 assert.equal(state.receipts.length,0)
}
await attempt()
assert.equal(state.row.status,'paid')
assert.equal(state.receipts.length,1)
assert.equal(state.ledger.length,2)
assert.equal(state.ledger[0].debitRial,state.ledger[1].creditRial)
await assert.rejects(()=>attempt())
console.log('adapter: failed receipt, failed ledger, commit, replay passed')
"""
execute(s)

repo=Path('src/db/clinicRepo.ts').read_text().split('export async function restoreSnapshotSql',1)[1]
block=repo.split('for (const f of payload.financials || []) {',1)[1].split('await tx',1)[0]
execute("""import assert from 'node:assert/strict'
const CLINIC_ID='qa',packFinancialNotesForSql=()=>''
function restore(f:any){
"""+block+"""
return finPayload
}
const stamp='2026-12-28T06:00:00.000Z'
const row=restore({id:'qa',archivedAt:stamp,deletedByUid:'qa',deleteReason:'duplicate'})
assert.equal(row.archivedAt.toISOString(),stamp)
assert.equal(row.deletedByUid,'qa')
assert.equal(row.deleteReason,'duplicate')
assert.throws(()=>restore({archivedAt:'invalid'}),/INVALID_FINANCIAL_ARCHIVE_DATE/)
assert.equal('archivedAt' in restore({id:'legacy'}),false)
console.log('archive restore mapping passed')
""")
