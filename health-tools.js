'use strict';
const fmt=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:2});
const won=n=>(Math.round(n*10000)/10000).toLocaleString('ko-KR',{maximumFractionDigits:4})+'만 원';
const balance=n=>Math.abs(n)<0.00005?'수지 균형':won(Math.abs(n))+(n>0?' 흑자':' 부족');
const ratio=(a,b)=>b?fmt(100*a/b)+'%':'비교 기준 없음';
const months=(a,b)=>b<1e-8?'인출 불필요':Math.floor(a/b+1e-9)+'개월';
const positive=x=>Math.max(0,x);
const tests={
reserve:{
 title:'비상자금 적정성', question:'소득이 끊기면 몇 개월을 버틸 수 있을까요?',
 fields:[['바로 쓸 수 있는 현금·예금',2800],['월 필수생활비 (대출 제외)',200],['월 원리금 상환액',50],['중단 후에도 남는 월 소득',50],['목표 기간',12,'개월',120,1]],
 note:'현금을 매월 부족한 금액으로 나눠 온전히 버틸 수 있는 개월만 표시합니다. 이자와 물가 변동은 제외합니다.',
 run([a,b,c,d,e]){
 const gap=positive(Math.round((b+c-d)*100)/100);
 return [['버틸 수 있는 기간',months(a,gap)],['월 부족액',won(gap)],['목표 준비금',won(gap*e)],['더 모을 금액',won(positive(gap*e-a))]];
 }},
flow:{
 title:'은퇴 후 현금흐름',question:'연금과 다른 소득으로 한 달 생활비를 낼 수 있을까요?',
 fields:[['월 연금 합계',180],['월 배당·분배금',60],['월 순임대료·기타소득',40],['월 생활비와 대출 상환액',290],['월 보험료·별도 세금',30]],
 note:'매월 받는 세후 소득에서 지출을 뺍니다. 이미 원천징수된 세금은 다시 넣지 마세요. 연간 수입이나 비용은 12로 나눠 입력하세요.',
 run([a,b,c,d,e]){
 const net=a+b+c-d-e;
 return [['매월 남는 돈',balance(net)],['월 소득',won(a+b+c)],['월 지출',won(d+e)],['같은 조건으로 1년',balance(12*net)]];
 }},
assets:{
 title:'자산 포트폴리오 건강도',question:'어떤 자산에 돈이 몰려 있을까요?',
 fields:[['현금·예금',2000],['일반 주식·주식형 ETF',5000],['부동산 시가',30000],['부채 잔액',9000],['월 필수지출',250],['채권·채권형 ETF',1000],['외화 현금·금',500],['레버리지 상품',0]],
 note:'자체 참고 점수입니다. 현금 6개월분, 최대 자산군 비중 50% 이하, 부채 비율 20% 이하, 레버리지 비중 0%에 각 25점을 줍니다. 현금은 비례 배점하고 나머지는 각각 100%, 100%, 25%에 이르면 0점까지 선형 차감합니다. 국내외 자산을 원화로 한 번씩만 넣으세요. 종목별 위험과 실거주 여부는 반영하지 않습니다.',
 run([a,b,c,d,e,f,g,h]){
 const list=[a,b,c,f,g,h], total=list.reduce((x,y)=>x+y,0);
 if(!total||!e) throw Error('총자산과 월 필수지출을 각각 0보다 크게 입력하세요.');
 const top=Math.max(...list), name=['현금·예금','주식','부동산','채권','외화·금','레버리지'][list.indexOf(top)];
 const points=[Math.min(1,a/(6*e)),Math.min(1,2*(1-top/total)),Math.min(1,positive(1-d/total)/.8),positive(1-4*h/total)];
 return [['자체 점수',Math.round(25*points.reduce((x,y)=>x+y,0))+' / 100점'],['순자산',won(total-d)],['현금으로 버티는 기간',months(a,e)],['최대 비중 · '+name,ratio(top,total)],['부채 / 총자산',ratio(d,total)],['레버리지 / 총자산',ratio(h,total)]];
 }},
debt:{
 title:'부채 위험도',question:'금리가 오르고 소득도 줄면 얼마나 남을까요?',
 fields:[['월 소득',500],['현재 월 원리금 합계',120],['변동금리 대출 잔액',30000],['월 생활비 (대출 제외)',250],['소득 감소율',20,'%',100]],
 note:'현재 상환액에 변동금리 잔액 × 금리 상승 폭 ÷ 12를 더합니다. 원금 상환액은 고정한 근사치입니다. 각 행은 월 상환액과 생활비를 뺀 뒤의 수지를 함께 표시합니다. 대출 심사용 DSR과 다릅니다.',
 run([a,b,c,d,e]){
 const reduced=a*(1-e/100);
 return [['현재 월 수지',balance(a-b-d)],['감소 후 월 소득',won(reduced)],...[0,1,2,3].map(i=>{
 const pay=b+c*i/1200;
 return ['소득 감소 · 금리 +'+i+'%p',won(pay)+' 상환 / '+balance(reduced-pay-d)];
 })];
 }},
care:{
 title:'노후 의료비·간병비',question:'간병이 길어지면 얼마를 더 준비해야 할까요?',
 fields:[['월 간병비',300],['간병 기간',60,'개월',600,1],['기간 전체 의료비',0],['전체 예상 보험 보전액',0],['별도 준비금',3000]],
 note:'월 간병비에 개월 수를 곱한 뒤 전체 의료비를 더합니다. 보험 보전액은 총비용 한도에서 차감합니다. 물가와 보험금 지급 시점은 제외합니다.',
 run([a,b,c,d,e]){
 const gross=a*b+c,net=positive(gross-d);
 return [['추가 필요액',won(positive(net-e))],['총비용',won(gross)],['보험 보전 후 본인 부담',won(net)],['남는 준비금',won(positive(e-net))]];
 }},
solo:{
 title:'배우자 사망 후 생활비',question:'혼자 생활할 때 매월 얼마가 남을까요?',
 fields:[['현재 부부 월 소득 합계',350],['부부 월 지출',300],['이후 본인 월 연금·기타소득',130],['실제 함께 받을 월 유족연금',30],['1인 월 지출 (주거비 포함)',220],['일시금·사망보험금',3000]],
 note:'연금 중복 조정 후 받을 금액을 직접 입력하세요. 유족연금은 본인 소득에서 제외한 뒤 별도 입력합니다. 일시금은 매월 부족한 돈에만 쓰며 이자와 물가 변동은 제외합니다.',
 run([a,b,c,d,e,f]){
 return [['혼자 살 때 월 수지',balance(c+d-e)],['현재 부부 월 수지',balance(a-b)],['이후 월 소득',won(c+d)],['일시금으로 충당할 기간',months(f,e-c-d)]];
 }},
freedom:{
 title:'경제적 자유 달성도',question:'급여 없이 어느 정도의 생활이 가능할까요?',
 fields:[['월 연금·기타 비근로 순소득',160],['월 배당·분배금',80],['월 필수생활비',200],['현재 월 생활비',300],['여유로운 월 생활비',400],['비교할 월 실수령 급여',500],['분배금 감소율',30,'%',100]],
 note:'근로소득을 제외한 월 소득을 각 목표로 나눕니다. 두 번째 수치는 분배금만 감소한 경우입니다. 100%는 해당 월 충당을 의미하며 평생 지속을 보장하지 않습니다.',
 run([a,b,c,d,e,f,g]){
 if(!c||c>d||d>e)throw Error('필수생활비를 0보다 크게 넣고 필수 ≤ 현재 ≤ 여유 순으로 확인하세요.');
 const base=a+b,low=a+b*(1-g/100);
 return [['현재 생활비 충당률',ratio(base,d)],['월 소득 (현재 → 감소 후)',won(base)+' → '+won(low)],...[c,d,e,f].map((x,i)=>[['필수생활비','현재 생활비','여유 생활비','급여 대체율'][i],ratio(base,x)+' → '+ratio(low,x)])];
 }},
crash:{
 title:'주식시장 폭락 대응력',question:'은퇴 직후와 10년 뒤에 급락하면 결과가 어떻게 달라질까요?',
 fields:[['주식·ETF 평가액',20000],['사용 가능한 현금',3000],['월 생활비',300],['월 연금 등 고정소득',180],['현재 월 분배금',80],['급락 폭',50,'%',99,1],['회복 기간',5,'년',30,1],['회복 전 주당 분배금 감소율',30,'%',100]],
 note:'두 경우 모두 은퇴일부터 10년과 회복 기간을 더한 시점에 잔액을 비교합니다. 현금이 모자라면 월초 주가로 주식을 팔고, 회복 기간에는 월말에 주가가 오릅니다. 마지막 달 말에는 급락 전 주가로 남은 주식을 평가해 현금과 합산합니다. 이미 판 주식은 돌아오지 않습니다. 금액은 원 단위로 반올림해 표시합니다. 시작 시점 또는 10년 후에 한 번 급락하고 매월 같은 비율로 직전 가격까지 회복한다고 가정합니다. 그 외 가격은 고정합니다. 주당 분배금은 회복 기간에만 줄고 보유 수량에 비례합니다. 매월 소득을 먼저 쓰고 남으면 현금으로 보관합니다. 부족하면 현금, 주식 순으로 사용합니다. 물가·거래비용·현금 이자는 제외합니다.',
 run([a,b,c,d,e,f,g,h]){
 if(!a&&e)throw Error('평가액이 0이면 분배금도 0으로 입력하세요.');
 const money=value=>{
 const krw=Math.round(value*10000);
 const large=Math.floor(krw/10000),rest=krw%10000;
 return rest?(large?fmt(large)+'만 ':'')+fmt(rest)+'원':fmt(large)+'만 원';
 };
 function simulate(start){
 let units=a,cash=b,first=0,sold=0,missing=0;
 for(let m=0;m<120+12*g;m++){
 const t=m-start, recovering=t>=0&&t<12*g;
 const price=recovering?(1-f/100)**(1-t/(12*g)):1;
 const income=d+(a?e*units/a:0)*(recovering?1-h/100:1);
 cash+=income-c;
 if(cash<0){
 const sale=Math.min(units,-cash/price);
 units-=sale;
 sold+=sale*price;
 cash+=sale*price;
 if(cash < -1e-7 && !first)first=m+1;
 missing-=cash;
 cash=0;
 }
 }
 // At the end of the final month both paths have returned to a unit price of 1.
 return [money(cash+units),money(sold),first?first+'개월째 / '+money(missing):'부족 없음'];
 }
 const early=simulate(0),late=simulate(120);
 return [['지금 급락 직후 주식 평가액',money(a*(1-f/100))],...[early,late].flatMap((r,i)=>{
 const label=i?'10년 뒤 급락':'즉시 급락';
 return [[label+' · '+(10+g)+'년 뒤 잔액',r[0]],[label+' · 누적 매도',r[1]],[label+' · 첫 부족 / 누적 부족',r[2]]];}),
 ...[20,30,50].map(x=>[x+'% 하락 직후 주식',money(a*(1-x/100))])];
 }}
};
if(typeof module!=='undefined')module.exports=tests;
if(typeof document!=='undefined'){
 const el=id=>document.getElementById(id);
 const form=el('inputs'),result=el('result'),draft={};
 function render(){
 const key=Object.hasOwn(tests,location.hash.slice(1))?location.hash.slice(1):'reserve';
 const test=tests[key];
 document.title=test.title+' 계산기 · 상한가와 무한루프';
 el('choose').value=key;
 el('title').textContent=test.title;
 el('question').textContent=test.question;
 el('note').textContent=test.note;
 const field=([label,value,unit='만 원',max=1e8,min=0],i)=>
 '<label>'+label+' ('+unit+')<input required type="number" inputmode="decimal" min="'+min+'" max="'+max+'" step="'+(unit==='개월'||unit==='년'?1:.01)+'" value="'+value+'"></label>';
 const rows=test.fields.map(field);
 form.innerHTML='<div class="grid">'+rows.slice(0,5).join('')+'</div>'+
 (rows.length>5?'<details><summary>상세 조건 · 예시값 확인</summary><div class="grid">'+rows.slice(5).join('')+'</div></details>':'')+
 '<button>계산하기</button> <button type="reset">예시 복원</button>';
 const inputs=[...form.querySelectorAll('input')];
 if(draft[key])inputs.forEach((n,i)=>n.value=draft[key][i]);
 function show(focus){
 const invalid=inputs.find(n=>!n.validity.valid);
 if(invalid){
 const parent=invalid.closest('details');
 if(parent)parent.open=true;
 result.textContent='빈칸과 입력 범위를 확인하세요. 해당 없으면 0을 넣으세요.';
 if(focus)invalid.reportValidity();
 return;
 }
 try{
 const values=inputs.map(n=>n.valueAsNumber);
 const output=test.run(values);
 result.innerHTML=output.map(([label,value])=>'<div><span>'+label+'</span><strong>'+value+'</strong></div>').join('');
 }catch(error){result.textContent=error.message;}
 if(focus)result.focus();
 }
 form.oninput=()=>{draft[key]=inputs.map(n=>n.value);result.textContent='금액이나 조건을 바꿨습니다. 계산하기를 눌러 주세요.'};
 form.onsubmit=e=>{e.preventDefault();show(true)};
 form.onreset=e=>{e.preventDefault();delete draft[key];render()};
 show(false);
 }
 for(const [key,test] of Object.entries(tests))el('choose').add(new Option(test.title,key));
 el('choose').onchange=e=>location.hash=e.target.value;
 window.addEventListener('hashchange',render);
 render();
}
