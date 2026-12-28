'use strict';
// Currency in won internally. Monetary form fields use 만원.
const positive = x => Math.max(0,x);
const won = n => Math.round(n).toLocaleString('ko-KR')+'원';
const cash = n => Math.round(n*10000);
const range = (a,b) => won(a)===won(b) ? won(a) : won(a)+' ~ '+won(b);

function basic(x) {
  const base=349700, pair=x.family===2, married=x.family!==0;
  const limit=married?3952000:2470000;
  const wage=v=>Math.floor(positive(cash(v)-1160000)*7/10);
  const income=wage(x.pay)+cash(x.nps)+cash(x.extra)+(married?wage(x.pay2)+cash(x.nps2):0);
  const assets=positive(positive(cash(x.house)-cash(x.area))+positive(cash(x.bank)-20000000)-cash(x.debt));
  const converted=Math.floor(assets/300)+cash(x.special);
  const total=income+converted, gap=limit-total;
  function pension(value,a) {
    const n=cash(value);
    if(n<=1.5*base) return [base,base];
    const floor=Math.max(base/2,2.5*base-n);
    if(a===null) return [floor,base];
    const amount=Math.min(base,Math.max(floor,1.5*base-cash(a)*2/3));
    return [amount,amount];
  }
  const self=pension(x.nps,x.a), spouse=pair?pension(x.nps2,x.a2):[0,0];
  const cut10=n=>Math.floor(n/10)*10, low=base*.1, coupleMin=base*.2;
  // 부부2인 수급: 부부감액(20%) 후 금액에 비례 배분(시행령 제11조제5항), 1명 몫이 기준연금액 10% 미만이면 10% 지급
  function couple(a,b,c,d) {
    if(gap<0) return [0,0];
    const M=Math.max(gap,coupleMin), G=cut10(M), lo10=cut10(a)+cut10(c);
    if(b+d<=M) return [lo10,cut10(b)+cut10(d)];
    const f=q=>Math.max(G,low+cut10(G*q));
    const xlo=a/(a+d), xhi=b/(b+c);
    const lo=a+c<=M?lo10:f(xlo>0.5?xlo:xhi<0.5?1-xhi:0.5);
    const hi=f(Math.max(b+c>M?xhi:b/M,1-(a+d>M?xlo:(M-d)/M)));
    return [Math.min(lo,hi),Math.max(lo,hi)];
  }
  const amount=i=>gap<0?0:Math.min(self[i],Math.max(gap,low));
  const house=pair?couple(self[0]*.8,self[1]*.8,spouse[0]*.8,spouse[1]*.8):[amount(0),amount(1)];
  return [['소득인정액 기준',gap<0?'기준 초과':'기준 이내'],['가구 월 기초연금 추정',range(house[0],house[1])],
    ['월 소득인정액',won(total)],['선정기준액',won(limit)],[gap<0?'초과액':'기준까지 여유',won(Math.abs(gap))],
    ['월 소득평가액',won(income)],['재산 월 환산액',won(converted)]];
}

function compare(x) {
  const start=cash(x.capital), ratio=x.reinvest/100;
  const interest=x.rate/100*(1-x.depositTax/100);
  const scenarios=[[x.growth,x.yieldRate],[x.shock,x.yieldRate*(1-x.cut/100)]];
  const rows=[['예금 첫해 세후 월평균 이자',won(start*interest/12)],['예금 월평균 인출액',won(start*interest*(1-ratio)/12)]];
  scenarios.forEach(([growth,y],i)=>{
    const tag=i?'하락 가정':'기본 가정';
    let nav=start, bank=start, paid=0, saved=0;
    const monthly=(1+growth/100)**(1/12);
    const div=y/1200*(1-x.etfTax/100);
    rows.push([tag+' · 첫 달 세후 분배금',won(start*div)],[tag+' · 첫 달 인출액',won(start*div*(1-ratio))]);
    for(let year=1;year<=10;year++){
      saved+=bank*interest*(1-ratio);
      bank+=bank*interest*ratio;
      for(let m=0;m<12;m++){
        const payout=nav*div;
        paid+=payout*(1-ratio);
        nav=nav*monthly+payout*ratio;
      }
      if([1,5,10].includes(year)){
        const t=year+'년 ';
        if(!i) rows.push([t+'예금 합계',won(bank+saved)],[t+'예금 누적 인출',won(saved)]);
        rows.push([t+tag+' ETF 합계',won(nav+paid)],[t+tag+' ETF 잔액 / 누적 인출',won(nav)+' / '+won(paid)]);
      }
    }
  });
  return rows;
}

function tax(principal,y) {
  const service=(y<=5?y:y<=10?5+(y-5)*2:y<=20?15+(y-10)*2.5:40+(y-20)*3);
  const gross=positive(principal/1e6-service)*12/y;
  const discount=gross<=8?gross:gross<=70?8+(gross-8)*.6:gross<=100?45.2+(gross-70)*.55:
    gross<=300?61.7+(gross-100)*.45:151.7+(gross-300)*.35;
  const taxable=gross-discount;
  const [,rate,deduction]=[[14,.06,0],[50,.15,1.26],[88,.24,5.76],[150,.35,15.44],
    [300,.38,19.94],[500,.40,25.94],[1000,.42,35.94],[Infinity,.45,65.94]].find(([max])=>taxable<=max);
  return Math.round((taxable*rate-deduction)*1e6*y/12);
}
function severance(x) {
  const p=cash(x.capital), national=tax(p,x.service), full=national*1.1;
  const rows=[['일시금 세후 수령액',won(p-full)],['일시금 세금 · 지방세 포함',won(full)],['퇴직소득세 · 국세',won(national)]];
  for(const y of [...new Set([x.term,10,20,30])]){
    const reduced=full*(7+.6*Math.min(10,y-10)+.5*positive(y-20))/y;
    const net=p-reduced;
    const r=(1+x.returnRate/100)**(1/12)-1;
    const months=12*y;
    const gain=r===0 ? 0 : p*((1+r)**months-Math.expm1(months*Math.log1p(r))/(months*r));
    const label=y+'년 ';
    rows.push([label+'월평균 세후 원금',won(net/y/12)],[label+'연금 세금',won(reduced)],
      [label+'원금 절세액',won(full-reduced)],[label+'세후 원금 합계',won(net)],
      [label+'별도 운용수익 추정',won(gain)]);
  }
  return rows;
}

function inflation(x) {
  const rows=[];
  for(const y of [...new Set([x.term,5,10,20,30])]){
    const f=(1+x.rate/100)**y;
    rows.push([y+'년 뒤 월 생활비',won(cash(x.cost)*f)],[y+'년 뒤 자산의 현재 구매력',won(cash(x.capital)/f)]);
  }
  return rows;
}

// HF 2026-03-01, 일반주택 종신지급 정액형, 천 원
const table=[
  [156,468,780,1092,1404,1872],
  [210,632,1053,1475,1896,2528],
  [252,758,1264,1770,2276,3035],
  [307,923,1539,2155,2770,3414],
  [381,1143,1906,2669,3431,3666],
  [483,1449,2416,3382,4060,4060],
  [635,1905,3176,4446,4734,4734]
];
function hf(age,price) {
  const prices=[1,3,5,7,9,12];
  if(age<55||age>85||price<1||price>12) throw Error('공식 예시표 범위를 벗어납니다. HF에서 직접 조회하세요.');
  const j=Math.max(1,prices.findIndex(v=>price<=v));
  const i=Math.min(5,Math.floor((age-55)/5));
  const interpolate=row=>row[j-1]+(row[j]-row[j-1])*(price-prices[j-1])/(prices[j]-prices[j-1]);
  const a=interpolate(table[i]), b=interpolate(table[i+1]);
  return [Math.round(a+(b-a)*(age-55-i*5)/5)*1000,prices.includes(price)&&age%5===0];
}
function housingManual(v) {
  if(v===null||v===undefined||typeof v==='boolean'||typeof v==='object'||(typeof v==='string'&&v.trim()===''))
    throw Error('HF에서 조회한 월 지급액을 입력해 주세요.');
  const n=Number(v);
  if(!Number.isFinite(n)) throw Error('HF에서 조회한 월 지급액을 숫자로 입력해 주세요.');
  if(n<0||n>100000) throw Error('HF에서 조회한 월 지급액은 0 이상, 100,000만 원 이하로 입력해 주세요.');
  return n;
}
function housing(x) {
  const manual=!(x.mode===0||x.mode==='0'||x.mode===false||x.mode==='table');
  const direct=manual?cash(housingManual(x.manual)):0;
  const hasSpouse=x.spouse!==null&&x.spouse!==undefined;
  // 가입 연령 요건은 소유자·배우자 중 연장자(단독이면 본인) 기준, 월 지급액은 연소자 기준
  const age=Math.min(x.age,x.spouse??x.age);
  const older=Math.max(x.age,x.spouse??x.age);
  const rows=[];
  if(manual){
    if(older<55)
      throw Error('현재 개시는 만 55세 이상 가입 연령 요건을 충족하지 못합니다'
        +(hasSpouse?'(본인 '+x.age+'세·배우자 '+x.spouse+'세 모두 55세 미만). ':'(현재 '+x.age+'세). ')
        +'주택소유자 또는 배우자 중 한 명이 만 55세 이상이어야 합니다.');
    // 직접입력은 현재 개시만 계산하며 표의 85세 상한을 적용하지 않음
    rows.push([age+'세 개시 · 월 지급액 (직접 입력)',won(direct)],
      ['국민연금 합산 월액',won(direct+cash(x.nps))],
      [age+x.term+'세 도달 전 누적 주택연금',won(direct*12*x.term)]);
    if(hasSpouse){
      rows.push(['적용 기준','부부 중 연소자 '+age+'세 기준 · 현재 개시(월 지급액은 부부 중 연소자 나이로 결정)']);
      rows.push(['나이 요건',(age<55?'연장자 '+older+'세가 만 55세 이상이라 충족(두 사람 모두 55세 이상일 필요는 없음). ':'본인·배우자 중 연장자 '+older+'세가 만 55세 이상으로 충족. ')
        +'국적·주택 보유·실거주 등 나이 외 자격은 HF에서 별도 확인하세요.']);
    }
    if(age>85){
      rows.push([hasSpouse?'입력 기준':'적용 기준','현재('+age+'세) 개시 · HF 예상연금 조회 월액 직접입력 기준(공식 견적 아님)']);
      rows.push(['표 범위 안내','HF 예시표는 연소자 55~85세까지이며 85세는 가입 상한이 아닙니다. 입력한 금액이 현재 개시 기준이라고 가정합니다.']);
    }
    return rows;
  }
  const skipped=[];
  for(const delay of [0,5,10]){
    if(delay>=x.term) continue;
    const start=age+delay, olderStart=older+delay;
    if(olderStart<55){skipped.push([delay,'age',start,olderStart]);continue;}
    // 표의 55~85세는 연소자 기준 공개 예시표 범위(가입 상한 아님). 범위 밖은 외삽하지 않고 해당 시점만 제외
    if(start<55||start>85){skipped.push([delay,'range',start,olderStart]);continue;}
    const [amount,exact]=hf(start,x.price);
    const type=exact?'HF 예시':'보간 추정';
    rows.push([start+'세 개시 · 월 지급액 ('+type+')',won(amount)],
      ['국민연금 합산 월액',won(amount+cash(x.nps))],
      [age+x.term+'세 도달 전 누적 주택연금',won(amount*12*(x.term-delay))]);
  }
  if(!rows.length){
    if(age>85)
      throw Error('연소자 '+age+'세는 HF 예시표 범위(55~85세) 밖입니다. HF 예상연금 조회 월액을 직접 입력하세요(85세는 가입 상한이 아닙니다).');
    const need=55-age;
    if(need<=10&&[0,5,10].includes(need)&&older>=55)
      throw Error('비교 기간('+x.term+'년)이 짧아 연소자 55세('+need+'년 후) 개시 시점이 제외됩니다. 비교 기간을 '+need+'년 초과로 늘리거나, 지금 개시의 HF 예상연금 조회 월액을 직접 입력하세요.');
    if(need<=10&&[0,5,10].includes(need))
      throw Error('비교 기간('+x.term+'년)이 짧아 만 55세('+need+'년 후) 개시 시점이 제외됩니다. 비교 기간을 '+need+'년 초과로 늘려 주세요.');
    throw Error((older<55?'만 55세 이상 가입 연령 요건':'HF 예시표 범위(연소자 55~85세)')
      +'을 충족하는 개시 시점이 현재·5년 후·10년 후 비교 대상에 없습니다(연소자 '+age+'세, 55세까지 '+need+'년).'
      +(older>=55?' 지금 개시의 HF 예상연금 조회 월액을 직접 입력할 수 있습니다.':''));
  }
  for(const [delay,kind,start,olderStart] of skipped){
    if(kind==='age'){
      rows.push([(delay?delay+'년 후':'현재')+'('+(hasSpouse?'연장자 ':'')+olderStart+'세) 개시 제외',
        '만 55세 이상 가입 연령 요건 미충족'+(hasSpouse?'(본인·배우자 중 연장자 '+olderStart+'세)':'')+' · 요건 충족 후 HF 예상연금 조회 월액 직접 입력 가능']);
    } else if(start<55){
      rows.push([(delay?delay+'년 후':'현재')+'(연소자 '+start+'세) 개시 제외',
        'HF 예시표 범위(연소자 55~85세) 밖 · 연장자 '+olderStart+'세로 나이 요건은 충족 · HF 예상연금 조회 월액 직접 입력 필요 · 아래 미래 표 시나리오 참고']);
    }
  }
  return rows;
}
const models={basic,compare,severance,inflation,housing};
if(typeof module!=='undefined') module.exports={models,hf,tax};
if(typeof document!=='undefined'){
  const form=document.querySelector('#scenario'), result=document.querySelector('#result');
  function update(){
    result.replaceChildren();
    for(const field of form.querySelectorAll('[data-show]')){
      const [name,values]=field.dataset.show.split(':');
      field.hidden=!values.split(',').includes(form.elements[name].value);
      field.querySelector('input,select').disabled=field.hidden;
    }
    const manual=form.elements.manual;
    if(manual&&!manual.disabled&&!manual.checkValidity())
      result.textContent=manual.validity.valueMissing?'HF에서 조회한 월 지급액을 입력해 주세요.':'HF에서 조회한 월 지급액은 0 이상, 100,000만 원 이하로 입력해 주세요.';
  }
  function calculate(){
    update();
    if(!form.reportValidity()) return;
    const values=Object.fromEntries([...new FormData(form)].map(([name,v])=>[name,v===''?null:Number(v)]));
    try {
      for(const [label,value] of models[form.dataset.model](values)){
        const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
        if(/월평균 세후 원금|첫 달 세후 분배금|세 개시|뒤 월 생활비/.test(label)) row.className='section';
        dt.textContent=label; dd.textContent=value;
        row.append(dt,dd); result.append(row);
      }
    } catch(e){result.textContent=e.message;}
  }
  form.addEventListener('input',update);
  form.addEventListener('reset',()=>setTimeout(calculate,0));
  form.addEventListener('submit',e=>{e.preventDefault();calculate();result.focus();result.scrollIntoView({block:'start'});});
  form.querySelector('[type=submit]').disabled=false;
  calculate();
}
