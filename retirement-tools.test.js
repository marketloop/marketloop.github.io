'use strict';
const assert=require('node:assert/strict');
const {models:m,hf,tax}=require('./retirement-tools');
let checks=0;
function check(a,b){assert.deepEqual(a,b); checks++;}
check(tax(1e8,20),1120000);
check(tax(40000000,20),0);
for(const [term,due] of [[10,862400],[20,800800],[30,739200]]){
  const rows=m.severance({capital:10000,service:20,term,returnRate:0});
  check(rows[4][1],due.toLocaleString('ko-KR')+'원');
  check(rows[7][1],'0원');
}
const sample={family:0,area:13500,pay:0,nps:0,a:null,extra:0,house:0,bank:0,debt:0,special:0,pay2:0,nps2:0,a2:null};
const basic=x=>m.basic({...sample,...x}).map(r=>r[1]);
check(basic({house:22000})[6],'283,333원');
check(basic({extra:247})[1],'34,970원');
check(basic({extra:247.0001})[1],'0원');
check(basic({family:2,extra:395.2})[1],'69,940원');
check(basic({family:2,pay:116,pay2:116})[1],'559,520원');
check(basic({nps:80})[1],'174,850원 ~ 349,700원');
check(basic({nps:80,a:45})[1],'224,550원');
check(basic({bank:5000})[6],'100,000원');
const columns=[[156,210,252,307,381,483,635],[468,632,758,923,1143,1449,1905],
 [780,1053,1264,1539,1906,2416,3176],[1092,1475,1770,2155,2669,3382,4446],
 [1404,1896,2276,2770,3431,4060,4734],[1872,2528,3035,3414,3666,4060,4734]];
columns.forEach((col,i)=>col.forEach((v,j)=>check(hf(55+5*j,[1,3,5,7,9,12][i]),[v*1000,true])));
check(hf(70,4),[1231000,false]);
assert.throws(()=>hf(86,5));
check(m.housing({mode:0,age:75,spouse:70,price:3,term:20,nps:100})[2][1],'221,520,000원');
check(m.housing({mode:0,age:70,price:3,term:20,nps:100})[0][1],'923,000원');
check(m.housing({mode:0,age:70,price:3,term:20,nps:100,manual:null})[0][1],'923,000원');
check(m.housing({mode:'table',age:70,price:3,term:20,nps:100})[0][1],'923,000원');
const manual=extra=>m.housing({mode:1,age:70,term:20,nps:100,...extra});
check(manual({manual:120}),[
  ['70세 개시 · 월 지급액 (직접 입력)','1,200,000원'],
  ['국민연금 합산 월액','2,200,000원'],
  ['90세 도달 전 누적 주택연금','288,000,000원']
]);
check(manual({manual:0}),[
  ['70세 개시 · 월 지급액 (직접 입력)','0원'],
  ['국민연금 합산 월액','1,000,000원'],
  ['90세 도달 전 누적 주택연금','0원']
]);
check(manual({manual:100000})[0][1],'1,000,000,000원');
check(m.housing({mode:'manual',age:70,term:20,nps:100,manual:120})[0][1],'1,200,000원');
for(const bad of [null,undefined,'','   ',NaN,Infinity,-Infinity,'abc',-1,-0.0001,100000.0001,100001,true,{}])
  assert.throws(()=>manual({manual:bad}),/HF에서 조회한 월 지급액/);
const etf=Object.fromEntries(m.compare({capital:10000,rate:3,depositTax:15.4,yieldRate:12,etfTax:0,reinvest:0,growth:0,shock:0,cut:50}));
check(etf['1년 예금 합계'],'102,538,000원');
check(etf['10년 기본 가정 ETF 합계'],'220,000,000원');
check(etf['5년 하락 가정 ETF 합계'],'130,000,000원');
check(m.inflation({term:20,cost:300,capital:10000,rate:3})[0][1],'5,418,334원');
check(m.inflation({term:1,cost:100,capital:110,rate:10})[1][1],'1,000,000원');
check(m.severance({capital:50000,service:5,term:25,returnRate:3})[7][1],"307,730,890원");
console.log(checks+' verified + out-of-range rejection');
