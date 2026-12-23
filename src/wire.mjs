// Copyright (c) 2026 PazNip
// SPDX-License-Identifier: GPL-3.0-only
// Reference codecs for the three builds in the ICD. No Bluetooth or credential access.
const U32=2**32;
function check(v,reason='BAD_FRAME'){ if(!v) throw new RangeError(reason); }
function integer(n,lo,hi){ check(Number.isInteger(n)&&n>=lo&&n<=hi,'OUT_OF_RANGE'); return n; }
function legacy(model){ check(['t1','o2','t8'].includes(model),'UNKNOWN_MODEL'); return model==='t1'; }
function view(data,n){
  check(ArrayBuffer.isView(data)||data instanceof ArrayBuffer,'BYTES_REQUIRED');
  const d=data instanceof ArrayBuffer ? new DataView(data) : new DataView(data.buffer,data.byteOffset,data.byteLength);
  if(n!==undefined)check(d.byteLength===n);
  return d;
}
function bytes(d){ return new Uint8Array(d.buffer,d.byteOffset,d.byteLength); }
export function hex(data){return Array.from(bytes(view(data)),v=>v.toString(16).padStart(2,'0')).join('');}
export function parseHex(s){
  check(typeof s==='string'&&/^(?:[a-fA-F0-9]{2})+$/.test(s),'INVALID_HEX');
  return Uint8Array.from(s.match(/../g),p=>Number.parseInt(p,16));
}
export function live(model,data){
  const t=legacy(model),d=view(data,t?3:5);
  return [d.getInt16(0,true)/100,d.getUint8(2),t?null:d.getUint16(3,true)];
}
export function bounds(model,data){
  const d=view(data,8),last=d.getUint32(0,true),count=d.getUint32(4,true);
  check(count<=(legacy(model)?4864:3840),'IMPOSSIBLE_COUNT');
  return [last,count,count?(last+1-count+U32)%U32:null];
}
export function cursor(index){
  const d=new DataView(new ArrayBuffer(4));d.setUint32(0,integer(index,0,U32-1),true);
  return bytes(d);
}
function unpackRecord(d,i,scale){
  return [d.getUint32(i,true),d.getUint32(i+4,true),d.getInt16(i+8,true)/scale,d.getUint8(i+10),d.getInt16(i+11,true)/scale,d.getUint8(i+13)];
}
export function stream(model,data){
  const d=view(data),scale=legacy(model)?100:10;
  check(d.byteLength>0&&d.byteLength%14===0);
  return Array.from({length:d.byteLength/14},(_,i)=>unpackRecord(d,14*i,scale));
}
export function snapshot(model,data){
  const t=legacy(model),r=unpackRecord(view(data,t?16:14),0,t?100:10);
  if(t)r[5]=null;
  return r;
}
export function clock(model,utc,minutes){
  const t=legacy(model),h=Math.trunc(minutes/60),q=(minutes-60*h)/15;
  integer(utc,0,U32-1);integer(minutes,-720,t?720:840);integer(q,-3,3);
  if(t)check(q===0&&utc>0x5a490980,'T1_TIME_UNREPRESENTABLE');
  const d=new DataView(new ArrayBuffer(t?5:6));
  d.setUint32(0,utc,true);d.setInt8(4,h);if(!t)d.setInt8(5,q);
  return bytes(d);
}
export function readClock(model,data){
  const t=legacy(model),d=view(data,t?5:7),h=d.getInt8(4),q=t?0:d.getInt8(5);
  integer(h,t?-12:-24,t?12:24);integer(q,-4,4);
  return [d.getUint32(0,true),h*60+q*15,t?null:d.getUint8(6)];
}
export function limits(model,data){
  check(!legacy(model),'UNSUPPORTED');
  const d=view(data,6);
  return [d.getInt16(0,true)/100,d.getInt16(2,true)/100,d.getUint8(4),d.getUint8(5)];
}
export function limitsWrite(model,high,low,rh){
  check(!legacy(model),'UNSUPPORTED');
  check(high>=low,'INVERTED');integer(rh,0,99);
  const d=new DataView(new ArrayBuffer(6));
  d.setInt16(0,integer(high*10,-100,1000),true);
  d.setInt16(2,integer(low*10,-100,1000),true);
  d.setUint8(4,rh);d.setUint8(5,rh);return bytes(d);
}
// One frozen target. Dispose the object on cancellation or a conflicting duplicate.
export function collect(model,window,limit=4864){
  const [last,count]=bounds(model,window);
  const n=Math.min(count,integer(limit,0,4864)),start=(last+1-n+U32)%U32;
  const records=new Map();let prefix=0,conflict=false;
  function state(){
    const missing=[];
    for(let j=prefix;j<n;j++)if(!records.has(j))missing.push((start+j)%U32);
    return {start:n?start:null,last:n?last:null,missing,contiguous:prefix,complete:!conflict&&prefix===n,
      rows:[...records.entries()].sort((a,b)=>a[0]-b[0]).map(([,r])=>r.slice())};
  }
  return {state, accept(data){
    check(!conflict,'CONFLICT');
    for(const r of stream(model,data)){
      const j=(r[0]-start+U32)%U32;
      if(j>=n)continue;
      if(records.has(j)&&records.get(j).some((a,k)=>a!==r[k])){
        conflict=true;throw new Error('CONFLICT');
      }
      records.set(j,r);
    }
    while(prefix<n&&records.has(prefix))prefix++;
    return prefix;
  }};
}
export function segmented(type,data,D=18){
  integer(type,0,15);integer(D,4,127);check([0,3,10,11,12,13].includes(type));
  const src=bytes(view(data)),n=integer(Math.ceil(src.length/D),1,65535);
  const start=Uint8Array.of(0,0,0,type,n&255,n>>8);
  const frames=Array.from({length:n},(_,i)=>Uint8Array.of((i+1)&255,(i+1)>>8,...src.subarray(i*D,(i+1)*D)));
  return {start,frames};
}
export function assemble(header,expectedType,expectedBytes,D=18){
  const d=view(header,6);integer(D,4,127);integer(expectedBytes,1,65535*D);
  integer(expectedType,0,15);check([0,3,10,11,12,13].includes(expectedType));
  check(d.getUint16(0,true)===0&&d.getUint8(2)===0&&d.getUint8(3)===expectedType);
  const n=d.getUint16(4,true);check(n===Math.ceil(expectedBytes/D));
  const parts=new Map();let conflict=false;
  return {accept(frame){
    check(!conflict,'CONFLICT');
    const f=view(frame);check(f.byteLength>2);
    const sn=integer(f.getUint16(0,true),1,n);
    check(f.byteLength===2+(sn<n?D:expectedBytes-D*(n-1)));
    const body=bytes(f).slice(2);
    if(parts.has(sn)&&hex(parts.get(sn))!==hex(body)){conflict=true;throw new Error('CONFLICT');}
    parts.set(sn,body);
  },ack(slots=1){
    check(!conflict,'CONFLICT');integer(slots,1,Math.min(6,Math.floor((D-2)/2)));
    if(parts.size===n)return Uint8Array.of(0,0,1,0);
    const r=[0,0,1,5];
    for(let sn=1;sn<=n&&r.length<4+2*slots;sn++)if(!parts.has(sn))r.push(sn&255,sn>>8);
    return Uint8Array.from(r);
  },finish(){
    check(!conflict&&parts.size===n,'INCOMPLETE');
    const result=new Uint8Array(expectedBytes);
    for(const [sn,b] of parts)result.set(b,(sn-1)*D);
    return result;
  }};
}
export function updateEvent(data){
  const d=view(data);check(d.byteLength>=5&&d.getUint8(1)===d.byteLength-2&&d.byteLength<=12);
  if(d.getUint8(0)===2){
    check(d.byteLength===5);return {kind:2,status:d.getUint8(2),index:d.getUint16(3,true)};
  }
  check(d.getUint8(0)===1);
  const op=d.getUint16(2,true),status=d.getUint8(4);
  if(status)return {kind:1,op,status,raw:hex(data)};
  check([1,2,3,4,7].includes(op),'UNSUPPORTED');
  check(d.byteLength===({1:7,2:7,3:11,4:5,7:5})[op]);
  const result={kind:1,op,status};
  if(op===1||op===2)result.value=d.getUint16(5,true);
  if(op===3){result.index=d.getUint16(5,true);result.crc=d.getUint32(7,true);}
  return result;
}
// Read-only helpers. The caller determines freshness, permission and physical quality.
export function unit(model,data){
  const t=legacy(model),b=view(data,1).getUint8(0);
  return b===1?'F':b===(t?255:0)?'C':null;
}
export function battery(data){return integer(view(data,1).getUint8(0),0,100);}
export function counters(model,data){
  check(!legacy(model),'UNSUPPORTED');const d=view(data,12);
  return {initializations:d.getUint32(0,true),temperatureCallbacks:d.getUint32(4,true),humidityCallbacks:d.getUint32(8,true)};
}
export function calibration(model,data){
  check(model==='t8','UNSUPPORTED');const d=view(data,22);
  return {utc:d.getUint32(0,true),h:d.getInt8(4),q:d.getInt8(5),
    interval:d.getUint32(6,true),magnitude:d.getUint32(10,true),direction:d.getUint32(14,true),
    slotLowRaw:d.getUint8(18),opaqueTail:hex(bytes(d).subarray(19))};
}
export function systemReply(model,request,data){
  check(!legacy(model),'UNSUPPORTED');const d=view(data);
  check([0,2].includes(request),'UNSUPPORTED');
  check(d.byteLength>=2&&d.getUint8(0)===request&&d.getUint8(1)===d.byteLength-2);
  if(request===0){check(d.byteLength===3&&d.getUint8(2)===2);return 2;}
  check(d.byteLength===12);
  const text=String.fromCharCode(...bytes(d).subarray(2));
  check(text===(model==='o2'?'2.0.1_0060':'2.0.1_0021'),'PROFILE_MISMATCH');
  return text;
}

// Revision 1.1, passive observations and offline arithmetic only.
export function t1Percent(mean){
  integer(mean,0,2047);
  if(mean<=1136)return 0;
  if(mean>1705)return 100;
  const [base,width,min,span]=mean<=1360?[1136,224,0,4]:mean<=1584?[1360,224,4,24]:[1584,121,28,72];
  return min+Math.floor(span*Math.floor((mean-base)*65536/width)/65536);
}
export function t8Estimate(N,D,B,I){
  for(const n of [N,D,B,I])integer(n,0,U32-1);
  if(I===U32-1)I=864000;
  check(I>0&&N>B,'INVALID_WINDOW');
  if(N-B<I)return {code:255};
  if(D<=N&&D<=1640966399)return {code:252};
  const direction=D>N?1:0;
  const magnitude=Math.floor((Math.imul(Math.abs(D-N),I)>>>0)/(N-B));
  return magnitude<10||magnitude>300?{code:direction?254:253}:{code:0,direction,magnitude};
}
export function rawCrc(data){
  let reg=0;
  for(const b of bytes(view(data))){
    reg^=b;
    for(let j=0;j<8;j++)reg=(reg>>>1)^((reg&1)?0xedb88320:0);
  }
  return reg>>>0;
}
// Input starts at frame control, after the FE95 AD UUID. Do not return any radio identifier.
export function beacon(data){
  const d=view(data),n=d.byteLength;
  check(n>=5);
  const fc=d.getUint16(0,true),pid=d.getUint16(2,true),count=d.getUint8(4);
  if(pid===0x045b){
    check(fc===0x2070&&n>=16&&d.getUint8(11)===9);
    const type=d.getUint16(12,true),size=d.getUint8(14);
    check(size===({4100:2,4102:2,4106:1})[type]&&n===15+size);
    const measurement=type===4100?d.getInt16(15,true)/10:type===4102?d.getUint16(15,true)/10:d.getUint8(15);
    return {model:'t1',count,type,measurement};
  }
  const model=pid===0x16e4?'o2':pid===0x2542?'t8':null;
  check(model,'UNKNOWN_MODEL');
  if(fc===0x5a30){
    check(n===12&&d.getUint8(11)===8);
    return {model,count,kind:'discovery'};
  }
  check(fc===0x5848||fc===0x5858,'UNSUPPORTED_FRAME');
  const pos=fc===0x5848?5:11;
  check(n<=24&&n>=pos+10);
  const counter=count+256*d.getUint8(n-7)+65536*d.getUint8(n-6)+16777216*d.getUint8(n-5);
  return {model,counter,kind:'protected-unverified',ciphertextLength:n-pos-7};
}
