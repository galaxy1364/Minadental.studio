// Candidate validation only. Never execute against a production database.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
if(process.cwd()!==root)throw Error('Run from repository root');
if(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim())throw Error('Dirty checkout');
const m=JSON.parse(fs.readFileSync(new URL('./manifest.json',import.meta.url),'utf8'));
execFileSync('git',['merge-base','--is-ancestor',m.baseline,'HEAD']);
const hash=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const planned=[];
for(const e of m.edits){let s=fs.readFileSync(e.path,'utf8');if(hash(s)!==e.blob)throw Error('Input blob mismatch '+e.path);for(const {old,next} of e.changes){if(s.split(old).length!==2)throw Error('Anchor mismatch '+e.path);s=s.replace(old,next);}planned.push({path:e.path,content:s});}
for(const n of m.newfiles){if(fs.existsSync(n.path))throw Error('New path exists '+n.path);planned.push(n);}
for(const f of planned){fs.mkdirSync(path.dirname(f.path),{recursive:true});fs.writeFileSync(f.path,f.content);console.log('CANDIDATE_BLOB',hash(f.content),f.path);}
execFileSync('git',['add','--',...planned.map(x=>x.path)]);
execFileSync('git',['diff','--cached','--check']);
console.log('CANDIDATE_TREE',execFileSync('git',['write-tree'],{encoding:'utf8'}).trim());
