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
// 부부2인 수급: 부부감액(20%) 후 비례배분·1명 몫이 기준연금액 10%(34,970원) 미만이면 10% 지급(시행령 제11조제5항), 10원 미만 절사(법 제24조)
check(basic({family:2,nps:100,a:60,extra:287.2})[1],'88,300원'); // 여유 80,000: 26,670/53,330 → 34,970+53,330
check(basic({family:2,nps:0,a:null,nps2:100,a2:60,extra:287.2})[1],'88,300원');
check(basic({family:2,nps:100,a:60,nps2:100,a2:60,extra:187.2})[1],'80,000원');
check(basic({family:2,nps:100,a:60,extra:288.206})[1],'81,590원');
check(basic({family:2,nps:100,a:60,extra:288.2})[1],'81,630원');
check(basic({family:2,nps:100,a:60,extra:285.2})[1],'101,630원');
check(basic({family:2,nps:100,a:60,extra:284.2})[1],'110,000원');
check(basic({family:2,nps:100,a:60,extra:295.2})[1],'81,590원');
check(basic({family:2,nps:100,a:60,extra:295.2001})[1],'0원');
check(basic({family:2,nps:80,a:54,nps2:30,a2:null,extra:253.6})[1],'316,000원'); // 2026 사업안내 예시(105,340+210,660)
check(basic({family:2,nps:100,a:null,nps2:80,a2:null,extra:207.2})[1],'80,000원 ~ 88,300원');
check(basic({family:2,nps:100,a:null,nps2:80,a2:null,extra:0})[1],'279,760원 ~ 559,520원');
check(basic({family:2,nps:100,a:0,extra:287.2})[1],'80,000원'); // A급여 0 입력 ≠ 공란
check(basic({family:2,nps:100,a:60,extra:287.2})[0],'기준 이내');
check(basic({family:1,nps:100,a:60,extra:287.2})[1],'80,000원'); // 부부1인 수급: 부부감액 없음
check(basic({family:1,nps:100,a:60,extra:293.2})[1],'34,970원');
check(basic({family:1,nps:100,a:60,extra:200})[1],'174,850원');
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

// 주택연금 연령 경계(2026-12-28): 가입 연령은 연장자(단독이면 본인) 55세 이상, 월 지급액은 연소자 기준, 표 범위는 55~85세
const H=(age,extra={})=>m.housing({mode:0,age,spouse:null,price:3,term:20,nps:100,...extra});
check(H(50),[
  ['55세 개시 · 월 지급액 (HF 예시)','468,000원'],
  ['국민연금 합산 월액','1,468,000원'],
  ['70세 도달 전 누적 주택연금','84,240,000원'],
  ['60세 개시 · 월 지급액 (HF 예시)','632,000원'],
  ['국민연금 합산 월액','1,632,000원'],
  ['70세 도달 전 누적 주택연금','75,840,000원'],
  ['현재(50세) 개시 제외','만 55세 이상 가입 연령 요건 미충족 · 요건 충족 후 HF 예상연금 조회 월액 직접 입력 가능']
]);
check(H(45),[
  ['55세 개시 · 월 지급액 (HF 예시)','468,000원'],
  ['국민연금 합산 월액','1,468,000원'],
  ['65세 도달 전 누적 주택연금','56,160,000원'],
  ['현재(45세) 개시 제외','만 55세 이상 가입 연령 요건 미충족 · 요건 충족 후 HF 예상연금 조회 월액 직접 입력 가능'],
  ['5년 후(50세) 개시 제외','만 55세 이상 가입 연령 요건 미충족 · 요건 충족 후 HF 예상연금 조회 월액 직접 입력 가능']
]);
const h54=H(54);
check([h54.length,h54[0][0],h54[0][1],h54[2][1],h54[3][0],h54[3][1],h54[5][0],h54[5][1],h54[6][0]],
  [7,'59세 개시 · 월 지급액 (보간 추정)','599,000원','107,820,000원','64세 개시 · 월 지급액 (보간 추정)','733,000원','74세 도달 전 누적 주택연금','87,960,000원','현재(54세) 개시 제외']);
const h55=H(55);
check([h55.length,h55[0][1],h55[3][0],h55[6][0],h55[6][1],h55[8][1]],
  [9,'468,000원','60세 개시 · 월 지급액 (HF 예시)','65세 개시 · 월 지급액 (HF 예시)','758,000원','90,960,000원']);
const h85=H(85);
check(h85,[['85세 개시 · 월 지급액 (HF 예시)','1,905,000원'],['국민연금 합산 월액','2,905,000원'],['105세 도달 전 누적 주택연금','457,200,000원']]);
for(const a of [86,88]) assert.throws(()=>H(a),/HF 예시표 범위\(55~85세\) 밖입니다.*직접 입력/);
assert.throws(()=>H(40,{term:50}),/비교 대상에 없습니다/);
// 표 모드 비교 기간 경계: delay>=term 제외, 1·5·10년 경계
check(H(70,{term:1}).length,3);
check(H(70,{term:5}).length,3);
check(H(70,{term:10}).length,6);
check(H(70,{term:11}).length,9);
check(H(70,{term:10}).map(r=>r[0]),['70세 개시 · 월 지급액 (HF 예시)','국민연금 합산 월액','80세 도달 전 누적 주택연금','75세 개시 · 월 지급액 (HF 예시)','국민연금 합산 월액','80세 도달 전 누적 주택연금']);
assert.throws(()=>H(50,{term:5}),/비교 기간\(5년\)이 짧아.*5년 초과/);
const h50t6=H(50,{term:6});
check([h50t6.length,h50t6[0][0],h50t6[0][1],h50t6[2][1],h50t6[3][0]],[4,'55세 개시 · 월 지급액 (HF 예시)','468,000원','5,616,000원','현재(50세) 개시 제외']);
assert.throws(()=>H(45,{term:10}),/비교 기간\(10년\)이 짧아.*10년 초과/);
const h45t11=H(45,{term:11});
check([h45t11.length,h45t11[0][0],h45t11[2][1]],[5,'55세 개시 · 월 지급액 (HF 예시)','5,616,000원']);
// 부부 표 모드: 연소자<55, 연장자>=55 → 나이 요건 충족 가능 안내 + 직접입력 경로 + 미래 표
const c6050=H(60,{spouse:50});
check([c6050.length,c6050[0][0],c6050[0][1],c6050[2][1],c6050[3][0],c6050[3][1],c6050[5][1],c6050[6][0]],
  [7,'55세 개시 · 월 지급액 (HF 예시)','468,000원','84,240,000원','60세 개시 · 월 지급액 (HF 예시)','632,000원','75,840,000원','현재(연소자 50세) 개시 제외']);
check(c6050[6][1].includes('연장자 60세로 나이 요건은 충족'),true);
check(c6050[6][1].includes('직접 입력'),true);
const c5554=H(55,{spouse:54});
check([c5554.length,c5554[0][0],c5554[6][0]],[7,'59세 개시 · 월 지급액 (보간 추정)','현재(연소자 54세) 개시 제외']);
check([c5554[2][0],c5554[6][0],c5554[6][1].includes('연장자 55세로 나이 요건은 충족'),c5554[6][1].includes('직접 입력')],
  ['74세 도달 전 누적 주택연금','현재(연소자 54세) 개시 제외',true,true]);
const c5045=H(50,{spouse:45});
check([c5045.length,c5045[0][0],c5045[0][1],c5045[2][1],c5045[3][0],c5045[4][0]],
  [5,'55세 개시 · 월 지급액 (HF 예시)','468,000원','56,160,000원','현재(연장자 50세) 개시 제외','5년 후(연소자 50세) 개시 제외']);
check(c5045[3][1].includes('만 55세 이상 가입 연령 요건 미충족'),true);
check(c5045[4][1].includes('연장자 55세로 나이 요건은 충족')&&c5045[4][1].includes('직접 입력'),true);
const c5454=H(54,{spouse:54});
check([c5454.length,c5454[0][0],c5454[6][0]],[7,'59세 개시 · 월 지급액 (보간 추정)','현재(연장자 54세) 개시 제외']);
const c5450=H(54,{spouse:50});
check([c5450.length,c5450[0][0],c5450[3][0],c5450[6][0]],[7,'55세 개시 · 월 지급액 (HF 예시)','60세 개시 · 월 지급액 (HF 예시)','현재(연장자 54세) 개시 제외']);
assert.throws(()=>H(55,{spouse:50,term:5}),/비교 기간\(5년\)이 짧아.*직접 입력/);
// 직접입력: 현재 개시만, 85세 상한 제거, 85세는 가입 상한 아님
const M=(age,extra={})=>m.housing({mode:1,age,spouse:null,term:10,nps:100,manual:120,...extra});
check(M(88),[
  ['88세 개시 · 월 지급액 (직접 입력)','1,200,000원'],
  ['국민연금 합산 월액','2,200,000원'],
  ['98세 도달 전 누적 주택연금','144,000,000원'],
  ['적용 기준','현재(88세) 개시 · HF 예상연금 조회 월액 직접입력 기준(공식 견적 아님)'],
  ['표 범위 안내','HF 예시표는 연소자 55~85세까지이며 85세는 가입 상한이 아닙니다. 입력한 금액이 현재 개시 기준이라고 가정합니다.']
]);
check([M(86).length,M(86)[0][1],M(86)[2][1],M(86)[3][1]],[5,'1,200,000원','144,000,000원','현재(86세) 개시 · HF 예상연금 조회 월액 직접입력 기준(공식 견적 아님)']);
check([M(85).length,M(85)[0][1],M(85)[2][1]],[3,'1,200,000원','144,000,000원']);
check([M(85,{term:1})[2][1],M(88,{term:1})[2][1]],[ '14,400,000원','14,400,000원']);
check([M(88,{manual:0})[0][1],M(88,{manual:0})[1][1],M(88,{manual:0})[2][1]],['0원','1,000,000원','0원']);
for(const a of [50,54]) assert.throws(()=>M(a),/현재 개시는 만 55세 이상 가입 연령 요건을 충족하지 못합니다/);
for(const [a,b] of [[54,54],[54,50],[50,45]])
  assert.throws(()=>M(a,{spouse:b}),/현재 개시는 만 55세 이상 가입 연령 요건을 충족하지 못합니다.*모두 55세 미만/);
const mc6050=M(60,{spouse:50});
check([mc6050.length,mc6050[0][0],mc6050[0][1],mc6050[1][1],mc6050[2][1]],
  [5,'50세 개시 · 월 지급액 (직접 입력)','1,200,000원','2,200,000원','144,000,000원']);
check([mc6050[3][0],mc6050[3][1],mc6050[4][0]],
  ['적용 기준','부부 중 연소자 50세 기준 · 현재 개시(월 지급액은 부부 중 연소자 나이로 결정)','나이 요건']);
check(mc6050[4][1].includes('연장자 60세가 만 55세 이상이라 충족')&&mc6050[4][1].includes('두 사람 모두 55세 이상일 필요는 없음'),true);
check(mc6050[4][1].includes('국적·주택 보유·실거주 등 나이 외 자격은 HF에서 별도 확인'),true);
const mc5554=M(55,{spouse:54});
check([mc5554.length,mc5554[0][0],mc5554[0][1],mc5554[3][1].includes('연소자 54세 기준'),mc5554[4][1].includes('연장자 55세')],
  [5,'54세 개시 · 월 지급액 (직접 입력)','1,200,000원',true,true]);
const mc6055=M(60,{spouse:55});
check([mc6055.length,mc6055[0][0],mc6055[3][1].includes('연소자 55세 기준'),mc6055[4][1].includes('연장자 60세')],
  [5,'55세 개시 · 월 지급액 (직접 입력)',true,true]);
for(const bad of [null,'',-1,100001])
  assert.throws(()=>M(60,{spouse:50,manual:bad}),/HF에서 조회한 월 지급액/);
const etf=Object.fromEntries(m.compare({capital:10000,rate:3,depositTax:15.4,yieldRate:12,etfTax:0,reinvest:0,growth:0,shock:0,cut:50}));
check(etf['1년 예금 합계'],'102,538,000원');
check(etf['10년 기본 가정 ETF 합계'],'220,000,000원');
check(etf['5년 하락 가정 ETF 합계'],'130,000,000원');
check(m.inflation({term:20,cost:300,capital:10000,rate:3})[0][1],'5,418,334원');
check(m.inflation({term:1,cost:100,capital:110,rate:10})[1][1],'1,000,000원');
check(m.severance({capital:50000,service:5,term:25,returnRate:3})[7][1],"307,730,890원");
console.log(checks+' verified + out-of-range rejection');
