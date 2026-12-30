import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const dir='docs/engineering/';
const read=f=>readFileSync(dir+f+'.md','utf8');
const req=read('REQUIREMENTS_REGISTRY');
const bugs=read('BUG_REGISTRY');
const modules=[...read('V4_PLATFORM_AND_MODULE_MATRIX').matchAll(/^\| `(M\d+)` \| ([^|]+)/gm)];
assert.equal(new Set(modules.map(m=>m[1])).size,18);
assert.match(req,/REQ-V3-013/);
const cases=[
 ['پذیرش، قواعد و یکپارچگی',['--test','tests/clinical-integrity.mjs','tests/patient-document-v5.mjs']],
 ['روندها، سطح اعتماد و جهش',['--import','tsx','--test','scripts/v4-m05-m08-m13-m15.test.ts','scripts/v4-timelines-and-secondary.test.ts','scripts/v4-trust-and-mutation.test.ts']]
];
const report=['# مینادنتال | داشبورد مهندسی V5','',
'**انتشار عملیاتی متوقف است.** نتیجه‌های زیر فقط اجرای آزمون‌های مشخص‌شده را نشان می‌دهند. برای ارزیابی مرورگر، پایگاه داده و دستگاه به [شواهد](QA-2627885.md) مراجعه کنید.','',
'| گروه | اجرا | موفق | ناموفق | ردشده یا لغوشده | نتیجه |','|---|---:|---:|---:|---:|---|'];
for(const [title,args] of cases){
 const r=spawnSync(process.execPath,[...args.slice(0,args.indexOf('--test')+1),'--test-reporter=tap',...args.slice(args.indexOf('--test')+1)],{encoding:'utf8',env:{...process.env,TZ:'Asia/Tehran',TEST_SEED:'2627885'}});
 const count=k=>Number(r.stdout?.match(new RegExp('^# '+k+' (\\d+)','m'))?.[1]);
 const total=count('tests'),pass=count('pass'),fail=count('fail'),skip=count('skipped')+count('cancelled')+count('todo');
 const ok=r.status===0&&total>0&&pass===total&&!fail&&skip===0;
 if(!ok){console.error(r.stdout,r.stderr);process.exitCode=1}
 report.push('| '+[title,...[total,pass,fail,skip].map(n=>Number.isFinite(n)?n:'نامعلوم'),ok?'PASS':'FAIL'].join(' | ')+' |');
}
report.push('','## پیگیری ۱۸ بخش','','وضعیت هر ردیف در [ماتریس](V4_PLATFORM_AND_MODULE_MATRIX.md) ثبت می‌شود. تعداد ارجاع‌ها معیار قبولی نیست.','',
'| شناسه | بخش | ارجاع مستقیم در [الزامات](REQUIREMENTS_REGISTRY.md) | ارجاع مستقیم در [باگ‌ها](BUG_REGISTRY.md) |','|---|---|---:|---:|');
for(const [,id,label] of modules){
 const refs=(s,prefix)=>s.split('\n').filter(l=>l.startsWith('|')&&l.includes(prefix)&&l.includes(id)).length;
 report.push('| '+[id,label.trim(),refs(req,'REQ-'),refs(bugs,'BUG-')].join(' | ')+' |');
}
report.push('','[تقسیم کار و معیارهای تحویل](../../MASTER_ENGINEERING_DIRECTIVE_V5.md)','');
writeFileSync(dir+'V5_QUALITY.md',report.join('\n'));
console.log(report.slice(6,8).join('\n'));
