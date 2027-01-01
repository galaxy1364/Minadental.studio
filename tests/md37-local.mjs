import {sampleIdentity as p,sampleState} from './md37-record.mjs';
import {headerOK,widths} from './md37-guard.mjs';
import assert from 'node:assert/strict';
for(const [rows,result] of [[undefined,'unavailable'],[[],'empty'],[[p],'found'],[[p,p],'conflict'],[[{fullName:p.fullName}],'conflict'],[[{...p,phone:'0'}],'conflict'],[[{...p,fileNumber:'X'}],'conflict'],[[p,{phone:p.phone}],'conflict'],[[{fullName:'X'},p],'found']])assert.equal(sampleState(rows),result);
const h={route:'implant',count:1,logo:100,src:'/md37/implant.png',overflow:0,w:44,h:44,x:60,y:15,right:104,bottom:59,vh:820,hit:true};
for(const vw of widths){
 assert.ok(headerOK('implant',{...h,vw}));
 for(const change of [{count:0},{count:2},{logo:0},{src:'/md37/lab.png'},{overflow:null},{overflow:3},{w:43},{h:43},{x:-2},{x:112},{hit:false},{route:'lab'},{right:vw+2},{bottom:900}]){
 assert.equal(headerOK('implant',{...h,vw,...change}),false);
 }
}
console.log('9 synthetic identity checks and 75 synthetic header cases passed. No UI rendered.');
