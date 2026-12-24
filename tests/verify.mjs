// Copyright (c) 2026 PazNip
// SPDX-License-Identifier: GPL-3.0-only
// Offline interoperability checks. Uses Node's standard crypto provider and synthetic values only.
import {readFileSync} from 'node:fs';
import {createCipheriv,createDecipheriv,hkdfSync,createHmac} from 'node:crypto';
import assert from 'node:assert/strict';
import * as w from '../src/wire.mjs';
const load=s=>JSON.parse(readFileSync(new URL(s,import.meta.url),'utf8'));
const {samples,login:l,setup:u}=load('./vectors.json');
let checks=0;
function eq(a,b){assert.deepStrictEqual(a,b);checks++}
function reject(fn){assert.throws(fn);checks++}
const {hex,parseHex:h}=w;
const cat=(...args)=>Buffer.concat(args);
const buf=x=>Buffer.from(x,'hex');
const le=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b};
for(const {test,model,hex:raw,expected:e} of samples){
  const b=h(raw);
  if(test==='clock'||test==='limitsWrite')eq(hex(w[test](model,...e)),raw);
  else if(test==='cursor')eq(hex(w.cursor(e)),raw);
  else if(test==='stream')eq(w.stream(model,b),[e]);
  else eq(w[test](model,b),e);
}
console.log('Measurement and setting fixtures',samples.length);
const history=w.collect('o2',h('2a00000003000000'));
const sample=n=>cat(le(n),h('00f15365eb0041ccff1c'));
eq(history.accept(cat(sample(39),sample(42))),0);
eq(history.state().missing,[40,41]);
eq(history.accept(cat(sample(40),sample(40))),1);
eq(history.accept(sample(41)),3);
eq(history.state().complete,true);
const changed=sample(41);changed[7]^=1;
reject(()=>history.accept(changed));eq(history.state().complete,false);
const wrap=w.collect('t8',h('0100000003000000'));
eq(wrap.state().missing,[4294967295,0,1]);
eq(wrap.accept(cat(sample(0),sample(1),sample(4294967295))),3);
eq(w.collect('t1',h('0000000000000000')).state().complete,true);
eq(w.snapshot('t1',cat(sample(10),h('1234')))[5],null);
eq(w.live('t1',new DataView(h('ff008032ff').buffer,1,3)),[-327.68,50,null]);
eq(w.readClock('t8',h('00f15365fdfeaa')),[1700000000,-210,170]);
for(const test of [
  ()=>w.live('t8',h('000000')),()=>w.live('other',h('000000')),()=>w.bounds('o2',h('01000000010f0000')),
  ()=>w.stream('t1',new Uint8Array(0)),()=>w.stream('o2',new Uint8Array(15)),()=>w.clock('t1',1700000000,345),
  ()=>w.clock('o2',1700000000,-40),()=>w.clock('t1',0x5a490980,0),()=>w.clock('t8',2**32,0),
  ()=>w.limitsWrite('t1',27,19,30),()=>w.limitsWrite('t8',10,20,50),()=>w.limitsWrite('o2',20,10,100),
  ()=>w.limitsWrite('o2',20.18,10,50),()=>w.cursor(-1),()=>h('0xx0')
])reject(test);
for(const n of [1,16,18,19,24,32,36,64,514,2050]){
  const data=Buffer.alloc(n,0xa5), t=n===64?3:0;
  const {start,frames}=w.segmented(t,data);
  eq(frames.length,Math.ceil(n/18));
  const receiver=w.assemble(start,t,n);
  reject(()=>receiver.finish());
  if(n===64)eq(hex(start),'000000030400');
  for(const f of frames.slice(1).reverse())receiver.accept(f);
  eq(hex(receiver.ack()),'000001050100');
  receiver.accept(frames[0]);receiver.accept(frames[0]);
  eq(hex(receiver.ack()),'00000100');eq(hex(receiver.finish()),hex(data));
  const bad=frames[0].slice();bad[2]^=1;reject(()=>receiver.accept(bad));reject(()=>receiver.finish());
}
reject(()=>w.assemble(h('000000030400'),3,32));
reject(()=>w.assemble(h('000000030400'),3,64).accept(h('0100ff')));
eq(w.updateEvent(h('01050100000400')),{kind:1,op:1,status:0,value:4});
eq(w.updateEvent(h('01050200000002')),{kind:1,op:2,status:0,value:512});
eq(w.updateEvent(h('0203000100')),{kind:2,status:0,index:1});
eq(w.updateEvent(h('01090300000400eecf9c91')),{kind:1,op:3,status:0,index:4,crc:0x919ccfee});
reject(()=>w.updateEvent(h('0202000100')));
const derive=(k,s,i)=>Buffer.from(hkdfSync('sha256',k,s,i,64));
const A=buf(l.appRandom),D=buf(l.deviceRandom),K=derive(buf(l.token),cat(A,D),'mible-login-info');
eq(hex(K),l.okm);
const proof=(key,b)=>createHmac('sha256',key).update(b).digest('hex');
eq(proof(K.subarray(0,16),cat(D,A)),l.deviceProof);
eq(proof(K.subarray(16,32),cat(A,D)),l.appProof);
function ccm(k,nonce,plain,aad,expected){
  const opt={authTagLength:4},ctx=createCipheriv('aes-128-ccm',k,nonce,opt);
  ctx.setAAD(aad,{plaintextLength:plain.length});
  const c=cat(ctx.update(plain),ctx.final()),tag=ctx.getAuthTag();
  eq(hex(cat(c,tag)),expected);
  const open=t=>{
    const dec=createDecipheriv('aes-128-ccm',k,nonce,opt);
    dec.setAuthTag(t);dec.setAAD(aad,{plaintextLength:plain.length});
    return cat(dec.update(c),dec.final());
  };
  eq(open(tag),plain);tag[0]^=1;reject(()=>open(tag));
}
for(const [app,n,target] of [[true,1,l.appCounter1],[false,1,l.deviceCounter1],[false,65536,l.deviceCounter65536]]){
  const key=app?K.subarray(16,32):K.subarray(0,16);
  const iv=app?K.subarray(36,40):K.subarray(32,36);
  eq(target.slice(0,4),hex(le(n).subarray(0,2)));
  ccm(key,cat(iv,le(0),le(n)),buf(l.plain),Buffer.alloc(0),target.slice(4));
}
const setup=derive(buf(u.secret),buf(u.oob),'mible-setup-info');
eq(hex(setup),u.okm);
ccm(setup.subarray(28,44),buf(u.nonce),buf(u.did),buf(u.aad),u.protectedDid);
const {attributes:r}=load('./gatt.json'),v=r.filter(x=>x.role==='value');
eq(r.length,358);eq(v.length,125);eq(new Set(v.map(x=>x.identity)).size,125);
for(const [model,n] of [['t1',49],['o2',125],['t8',128]]){
  const f=r.filter(x=>x.model===model&&x.kind==='fixed');
  eq(f.length,n);eq(f.map(x=>x.position),Array.from({length:n},(_,i)=>model==='t1'?i:i+1));
}
for(const [k,n] of [['M',17],['U',20],['DIS',19]])eq(r.filter(x=>x.kind!=='fixed'&&x.serviceAlias===k).length,n);
eq(v.filter(a=>a.ref==='S.CCA5').map(a=>a.model),['t8']);
eq(w.battery(h('00')),0);eq(w.battery(h('64')),100);
reject(()=>w.battery(h('65')));reject(()=>w.battery(h('0064')));
for(const model of ['t1','o2','t8']){
  eq(w.unit(model,h('01')),'F');
  eq(w.unit(model,h(model==='t1'?'ff':'00')),'C');
  eq(w.unit(model,h('02')),null);
}
for(const model of ['o2','t8']){
  eq(w.counters(model,h('010000000001000000000080')),{initializations:1,temperatureCallbacks:256,humidityCallbacks:2147483648});
  eq(w.systemReply(model,0,h('000102')),2);
  reject(()=>w.systemReply(model,2,h('ff00')));
}
eq(w.calibration('t8',h('00f15365fdfe002f0d000a0000000100000005aabbcc')),
   {utc:1700000000,h:-3,q:-2,interval:864000,magnitude:10,direction:1,slotLowRaw:5,opaqueTail:'aabbcc'});
reject(()=>w.calibration('o2',new Uint8Array(22)));
reject(()=>w.calibration('t8',new Uint8Array(21)));
reject(()=>w.counters('t1',new Uint8Array(12)));
eq(w.systemReply('t8',2,h('020a322e302e315f30303231')),'2.0.1_0021');
eq(w.systemReply('o2',2,h('020a322e302e315f30303630')),'2.0.1_0060');
reject(()=>w.systemReply('o2',2,h('020a322e302e315f30303231')));
reject(()=>w.systemReply('t8',2,h('0209322e302e315f30303231')));
reject(()=>w.segmented(5,h('01')));
reject(()=>w.segmented(0,h('01'),3));
reject(()=>w.assemble(h('000000050100'),5,16));
eq(w.live('o2',h('c40932ec09')),[25,50,2540]);
eq(w.readClock('o2',h('00f15365fdfeaa')),[1700000000,-210,170]);
const archive=w.collect('o2',h('2a00000003000000'));
for(const [i,n] of [[40,1],[42,1],[40,1],[41,3]])eq(archive.accept(sample(i)),n);
eq(archive.state().missing,[]);eq(archive.state().complete,true);
// All records below are synthetic. Beacon tests exercise structure only.
for(const [a,p] of [[0,0],[1136,0],[1137,0],[1192,1],[1248,2],[1304,3],[1359,3],[1360,4],[1361,4],[1416,10],[1472,16],[1583,27],[1584,28],[1585,28],[1644,63],[1704,99],[1705,100],[1706,100],[2047,100]])eq(w.t1Percent(a),p);
reject(()=>w.t1Percent(-1));reject(()=>w.t1Percent(2048));
const B=1700000000,I=864000,N=B+I;
for(const [diff,expected] of [[9,{code:254}],[10,{code:0,direction:1,magnitude:10}],[300,{code:0,direction:1,magnitude:300}],[301,{code:254}],[-9,{code:253}],[-10,{code:0,direction:0,magnitude:10}],[-300,{code:0,direction:0,magnitude:300}],[-301,{code:253}],[0,{code:253}]]){
  eq(w.t8Estimate(N,N+diff,B,I),expected);
}
eq(w.t8Estimate(N-1,N+10,B,I),{code:255});
eq(w.t8Estimate(N,N-10,B,4294967295),{code:0,direction:0,magnitude:10});
eq(w.t8Estimate(N+I,N+I+20,B,I),{code:0,direction:1,magnitude:10});
eq(w.t8Estimate(1640966409,1640966399,1640966409-I,I),{code:252});
reject(()=>w.t8Estimate(N,N,B,0));
reject(()=>w.t8Estimate(B,N,B,I));
eq(w.rawCrc(Buffer.from('123456789')),0x2dfd2d88);
eq(w.rawCrc(cat(Buffer.from('123456789'),le(0x2dfd2d88))),0);
eq(w.beacon(h('70205b042a06050403020109041002ceff')),{model:'t1',count:42,type:4100,measurement:-5});
eq(w.beacon(h('70205b042b060504030201090a100146')).measurement,70);
eq(w.beacon(h('70205b042c06050403020109061002f501')).measurement,50.1);
reject(()=>w.beacon(h('70205b042a06050403020109041001ceff')));
for(const [model,pid] of [['o2','e416'],['t8','4225']]){
  eq(w.beacon(h('305a'+pid+'2a06050403020108')),{model,count:42,kind:'discovery'});
  for(const [fc,length] of [['4858',7],['5858',4],['5858',3]]){
    const b=h(fc+pid+'2a'+(fc==='5858'?'060504030201':'')+'ab'.repeat(length)+'010000feedbeef');
    eq(w.beacon(b),{model,counter:298,kind:'protected-unverified',ciphertextLength:length});
  }
  reject(()=>w.beacon(h('5858'+pid+'05010203040506')));
}
// Appendix E. The provider tests below are isolated from any device or account.
const g=load('./golden.json');
eq(g.ccm.length,14);
eq(new Set(g.ccm.map(x=>x.nonce)).size,14);
for(const [i,f] of g.ccm.entries()){
  const len=[0,1,15,16,17,40,256][i>>1];
  eq(f.length,len);eq(f.plaintext,hex(Uint8Array.from({length:len},(_,j)=>j)));
  eq(f.aad,i%2?'a0a1a2a3a4a5a6a7':'');
  const key=buf(f.key),nonce=buf(f.nonce),aad=buf(f.aad),pt=buf(f.plaintext),options={authTagLength:4};
  const seal=createCipheriv('aes-128-ccm',key,nonce,options);
  seal.setAAD(aad,{plaintextLength:len});
  eq(hex(cat(seal.update(pt),seal.final())),f.ciphertext);
  eq(hex(seal.getAuthTag()),f.tag);
  const open=tag=>{
    const d=createDecipheriv('aes-128-ccm',key,nonce,options);
    d.setAuthTag(buf(tag));d.setAAD(aad,{plaintextLength:len});
    return cat(d.update(buf(f.ciphertext)),d.final());
  };
  eq(open(f.tag),pt);
  let bad=buf(f.tag);bad[3]^=1;
  eq(hex(bad),f.tamperedTag);reject(()=>open(f.tamperedTag));
}
for(const r of g.battery){
  eq(buf(r.le).readUInt16LE(),r.mean);
  eq(w.t1Percent(r.mean),r.percent);
  eq(hex(Uint8Array.of(r.percent)),r.wire);
}
for(const t of g.system){
  const result=w.systemReply(t.model,buf(t.request)[0],buf(t.response));
  eq(result,t.request==='00'?2:t.model==='o2'?'2.0.1_0060':'2.0.1_0021');
}
const rxf=g.rxfer;
const tx=w.segmented(0,buf(rxf.payload));
eq(hex(tx.start),rxf.start);eq(tx.frames.map(hex),rxf.frames);
const receiver=()=>w.assemble(buf(rxf.start),0,40);
let rx=receiver();
rx.accept(buf(rxf.frames[0]));rx.accept(buf(rxf.frames[2]));
eq(hex(rx.ack()),rxf.missing);reject(()=>rx.finish());
rx.accept(buf(rxf.frames[1]));eq(hex(rx.ack()),rxf.success);eq(hex(rx.finish()),rxf.payload);
rx=receiver();
for(const j of [1,0,1,2])rx.accept(buf(rxf.frames[j]));
eq(hex(rx.ack()),rxf.success);eq(hex(rx.finish()),rxf.payload);
const gl=g.existingLogin,tk=buf(gl.token);
for(const [i,v] of buf(gl.random).entries())tk[i]^=v;
eq(hex(tk),gl.workingKey);
eq(gl.control,'00bc43cd');eq(gl.centralPlain,'09acbf93');eq(gl.devicePlain,'c9589a36');
console.log('PASS',checks,'offline checks. No connection attempted.');
