// Tries to break TipSplit on a chain on this PC: random splits, tips and passes held against a simple model, and dollars that lie, fail or call back.
// node contract/tips/attack.mjs [steps] [seed]    700 steps take about a minute or two. Nothing leaves this computer.
import assert from 'node:assert/strict';
import { VM } from '@ethereumjs/vm';
import { Address, bytesToHex, hexToBytes } from '@ethereumjs/util';
import solc from 'solc';
import * as V from 'viem';
import { compile } from './build.mjs';
const T = compile('TipSplit'), D = compile('TestDollar');
const EVIL=`pragma solidity ^0.8.24; interface S{struct Part{address to;uint16 share;} function tip(address,uint256,uint256,uint256) external; function setSplit(Part[] calldata) external;}
contract Evil{ uint public mode; S public s; address public victim; uint public calls; uint public reentered; uint public seen;
 function set(uint m,S a,address v) external{mode=m;s=a;victim=v;calls=0;reentered=0;}
 function bal() external pure returns(uint){return 1;}
 function split() external { S.Part[] memory p=new S.Part[](1); p[0]=S.Part(address(this),10000); s.setSplit(p);}
 function transferFrom(address f,address t,uint256 a) external returns(bool){ calls++; f;t;a;
  if(mode==1) return false; if(mode==2) revert(); if(mode==3){ assembly{ return(0,0) } }
  if(mode==4 && calls==1){ try s.tip(victim,1,5,1){reentered=1;}catch{reentered=2;} }
  return true; } }`;
const o=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{'E.sol':{content:EVIL}},settings:{evmVersion:'paris',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})));
if((o.errors||[]).some(e=>e.severity==='error'))throw Error(o.errors.map(e=>e.formattedMessage).join());
const Ev=o.contracts['E.sol'].Evil;
const vm=await VM.create(),at=h=>new Address(hexToBytes(h));
let now=1_800_000_000n;const block=()=>({header:{number:1n,cliqueSigner:()=>Address.zero(),coinbase:Address.zero(),timestamp:now,difficulty:0n,prevRandao:new Uint8Array(32),gasLimit:60_000_000n,baseFeePerGas:0n,getBlobGasPrice:()=>1n}});
const run=(f,to,d)=>vm.evm.runCall({caller:at(f),to:to&&at(to),data:hexToBytes(d),gasLimit:30_000_000n,block:block()});
const dep=async d=>{const r=await run('0x'+'99'.repeat(20),undefined,d);assert.ok(!r.execResult.exceptionError);return r.createdAddress.toString()};
const C=(a,abi)=>async(f,fn,args=[])=>{const r=(await run(f,a,V.encodeFunctionData({abi,functionName:fn,args}))).execResult;if(r.exceptionError){let n='reverted';try{n=V.decodeErrorResult({abi,data:bytesToHex(r.returnValue)}).errorName}catch{}throw Error(n)}return V.decodeFunctionResult({abi,functionName:fn,data:bytesToHex(r.returnValue)})};
const fails=async(p,n)=>{try{await p}catch(e){if(n)assert.equal(e.message,n);return}assert.fail('should have failed '+n)};
let seed=Number(process.argv[3]|| 20261228);const rnd=n=>{seed=(Math.imul(seed^(seed>>>15),2246822519)+0x9e3779b9)>>>0;return seed%n};
const usdA=await dep(D.bytecode),tA=await dep(V.encodeDeployData({abi:T.abi,bytecode:T.bytecode,args:[usdA]})),usd=C(usdA,D.abi),tip=C(tA,T.abi);
const V20=[];for(let i=0;i<22;i++)V20.push(await dep(D.bytecode));
const P=['a1','a2','a3','a4'].map(x=>'0x'+x.repeat(20)),low=a=>a.toLowerCase();
const bal=new Map(),al=new Map(),sp=new Map(P.map(p=>[p,[]])),ver=new Map(P.map(p=>[p,0n])),post=new Map();const g=a=>bal.get(low(a))??0n;
for(const p of P){await usd(p,'mint',[p,10n**13n]);bal.set(p,10n**13n);const a=BigInt(rnd(2)?10**9:10**12);await usd(p,'approve',[tA,a]);al.set(p,a)}
const total=4n*10n**13n;// Passes in the model: tipper and device give { left, most, until }. Every device is tried against every tipper.
const DEV=['d1','d2','d3'].map(x=>'0x'+x.repeat(20)),pass=new Map(),pk=(a,d)=>a+d;
let st={open:0,openNo:0,close:0,closeAll:0,pay:0,payNo:0,set:0,setNo:0,tip:0,tipNo:0,stale:0};const N=Number(process.argv[2] || 700);
for(let k=0;k<N;k++){let who=P[rnd(4)];if(rnd(12)===0)now+=BigInt(rnd(5*86400));if(rnd(8)===0){const a=BigInt(rnd(4)?1e10:rnd(1e7));await usd(who,'approve',[tA,a]);al.set(who,a)}
 if(rnd(2)===0){let dev=DEV[rnd(3)];const all=[...pass],live=rnd(5)?all.filter(([,x])=>x.until>=now&&x.left):all.filter(([,x])=>x.until<now);if(live.length&&rnd(5)){const c=live[rnd(live.length)][0];who=c.slice(0,42);dev=c.slice(42)}
  const key=pk(who,dev),h=pass.get(key),what=rnd(16);
  if(what<3){const limit=BigInt(rnd(5)?1+rnd(1e8):1e8+rnd(3)),most=BigInt(1+rnd(Number(limit)+(rnd(6)?0:5))),until=now+BigInt(rnd(12)?1+rnd(20*86400):90*86400+rnd(2));
   const ok=limit<=100_000_000n&&most<=limit&&until<=now+7_776_000n&&!(h&&h.until>=now);
   if(ok){await tip(who,'openPass',[dev,limit,most,until]);pass.set(key,{left:limit,most,until});st.open++}else{await assert.rejects(tip(who,'openPass',[dev,limit,most,until]));st.openNo++}
  }else if(what===3){if(h){await tip(who,'closePass',[dev]);pass.delete(key);st.close++}else await fails(tip(who,'closePass',[dev]),'NoPass');
  }else if(what===4&&rnd(2)===0){await tip(who,'closeAllPasses');for(const d of DEV)pass.delete(pk(who,d));st.closeAll++;
  }else{const to=P[rnd(4)],amt=h&&rnd(3)?[h.most,h.left,h.most+1n,h.left+1n,1n+h.most/3n,1n+h.most/7n,1n+BigInt(rnd(50)),h.left<h.most?h.left:h.most][rnd(8)]:BigInt(rnd(1e8)),pid=BigInt(rnd(5));
   const parts=sp.get(to).length?sp.get(to):[{to,share:10000}];const am=parts.map(p=>amt*BigInt(p.share)/10000n);am[0]+=amt-am.reduce((a,b)=>a+b,0n);
   const ok=h&&now<=h.until&&amt>0n&&amt<=h.most&&amt<=h.left&&al.get(who)>=amt&&g(who)>=amt;
   if(!ok){await assert.rejects(tip(dev,'tipWithPass',[who,to,pid,amt,ver.get(to)]));st.payNo++}else{await tip(dev,'tipWithPass',[who,to,pid,amt,ver.get(to)]);st.pay++;h.left-=amt;al.set(who,al.get(who)-amt);bal.set(low(who),g(who)-amt);parts.forEach((p,i)=>bal.set(low(p.to),g(p.to)+am[i]));if(pid){const q=pid+low(to);post.set(q,(post.get(q)??0n)+amt)}}}
  const s=await tip(who,'passOf',[who,dev]),m=pass.get(key)??{left:0n,most:0n,until:0n};assert.deepEqual([s.left,s.mostPerTip,s.until],[m.left,m.most,m.until],'pass '+k);continue}
 if(rnd(4)===0){const n=rnd(21),pool=[...V20,who].sort(()=>rnd(2)-.5).slice(0,n);let left=10000;const parts=pool.map((to,i)=>{const s=i===n-1?left:1+rnd(Math.max(1,left-(n-i-1)));left-=s;return{to,share:s}});
  const bad=n&&rnd(5)===0;if(bad)parts[0].share=parts[0].share===1?2:parts[0].share-1;
  if(bad){await assert.rejects(tip(who,'setSplit',[parts]));st.setNo++}else{await tip(who,'setSplit',[parts]);sp.set(who,parts);ver.set(who,ver.get(who)+1n);st.set++}
 }else{const to=P[rnd(4)],amt=[1n,BigInt(rnd(40)+1),BigInt(rnd(1e9)),500_000000n][rnd(4)],stale=rnd(10)===0,pid=BigInt(rnd(5));
  const v=ver.get(to)+(stale?1n:0n);const parts=sp.get(to).length?sp.get(to):[{to,share:10000}];const am=parts.map(p=>amt*BigInt(p.share)/10000n);am[0]+=amt-am.reduce((a,b)=>a+b,0n);
  const ok=!stale&&amt>0n&&al.get(who)>=amt&&g(who)>=amt;
  if(!ok){await assert.rejects(tip(who,'tip',[to,pid,amt,v]));st.tipNo++;if(stale)st.stale++}else{const[a,b]=await tip(who,'preview',[to,amt]);assert.deepEqual(a.map(low),parts.map(p=>low(p.to)));assert.deepEqual([...b],am);
   await tip(who,'tip',[to,pid,amt,v]);st.tip++;al.set(who,al.get(who)-amt);bal.set(low(who),g(who)-amt);parts.forEach((p,i)=>bal.set(low(p.to),g(p.to)+am[i]));if(pid){const q=pid+low(to);post.set(q,(post.get(q)??0n)+amt)}}}
 if(k%25===0||k===N-1){let sum=0n;for(const a of[...P,...V20]){const h=await usd(P[0],'balanceOf',[a]);assert.equal(h,g(a),'balance '+k);sum+=h}assert.equal(sum,total);assert.equal(await usd(P[0],'balanceOf',[tA]),0n);
  for(const p of P){assert.equal(await tip(p,'version',[p]),ver.get(p));assert.deepEqual((await tip(p,'splitOf',[p])).map(x=>[low(x.to),x.share]),sp.get(p).map(x=>[low(x.to),x.share]))}}}
for(const[q,v]of post)assert.equal(await tip(P[0],'tipped',[BigInt(q[0]),'0x'+q.slice(3)]),v);
console.log('random run OK',N,st);
await fails(tip(P[0],'tip',[P[1],1n,2n**256n-1n,ver.get(P[1])]));console.log('largest number refused');
for(const[m,name]of[[1,'NotPaid'],[2,null],[3,null]]){const e=await dep('0x'+Ev.evm.bytecode.object),x=C(e,Ev.abi),t2=await dep(V.encodeDeployData({abi:T.abi,bytecode:T.bytecode,args:[e]})),y=C(t2,T.abi);await x(P[0],'set',[BigInt(m),t2,P[1]]);await fails(y(P[0],'tip',[P[1],1n,100n,0n]),name??undefined);assert.equal(await y(P[0],'tipped',[1n,P[1]]),0n)}
console.log('token that answers false, reverts or says nothing: tip refused, total untouched');
{const e=await dep('0x'+Ev.evm.bytecode.object),x=C(e,Ev.abi),t2=await dep(V.encodeDeployData({abi:T.abi,bytecode:T.bytecode,args:[e]})),y=C(t2,T.abi);await y(P[1],'setSplit',[[{to:V20[0],share:5000},{to:V20[1],share:5000}]]);await x(P[0],'set',[4n,t2,P[1]]);await y(P[0],'tip',[P[1],1n,100n,1n]);console.log('re-entry with a hostile token: inner tip',await x(P[0],'reentered')===1n?'ran as its own tip':'refused','| total on post',await y(P[0],'tipped',[1n,P[1]]),'| payments',await x(P[0],'calls'))}
