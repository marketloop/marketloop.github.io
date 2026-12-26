
'use strict';
function money(n){
  const won=Math.round(n*10000);
  if(!won)return '0원';
  const sign=won<0?'-':'', w=Math.abs(won);
  const eok=Math.floor(w/100000000), rest=w-eok*100000000;
  const manText=(rest/10000).toLocaleString('ko-KR',{maximumFractionDigits:4})+'만원';
  return sign+(eok?eok.toLocaleString('ko-KR')+'억'+(rest?' '+manText:'원'):manText);
}
function inspect({start,begin,end,cost,fund,pay,other}) {
  const before=Math.max(0,Math.min(begin,end)-start)*12;
  const months=(end-start)*12;
  const early=Math.max(0,cost-other);
  const late=Math.max(0,cost-other-pay);
  const bridge=early*before;
  const need=bridge+late*(months-before);
  const short=Math.max(0,need-fund);
  const first=short===0?null:fund<bridge?Math.floor(fund/early):before+Math.floor((fund-bridge)/late);
  const total=months*cost;
  const ratio=Math.floor((total-short)*1000/total)/10;
  return {before,months,early,late,bridge,need,short,first,ratio};
}
if(typeof module!=='undefined'){ module.exports=inspect; inspect.money=money; }
if(typeof document!=='undefined'){
  const form=document.querySelector('#check'), out=document.querySelector('#report');
  const el=id=>document.getElementById(id);
  function clear(){out.hidden=true;out.replaceChildren();el('end').setCustomValidity('')}
  function options(){
    el('optlabel').textContent=(el('end').value||'미입력')+'세 생일 전까지 · 기타 소득 '+(el('other').value||'미입력')+'만원 (변경)';
  }
  form.oninput=()=>{clear();options()};
  for(const k of ['end','other'])el(k).oninvalid=()=>el('options').open=true;
  form.onreset=()=>{clear();el('options').open=false;setTimeout(options,0)};
  el('example').onclick=()=>{
    clear();
    const sample={start:60,begin:65,end:95,fund:40000,cost:250,pay:160,other:0};
    for(const [k,v] of Object.entries(sample))el(k).value=v;
    options();
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const v=Object.fromEntries([...form.querySelectorAll('input')].map(i=>[i.id,i.valueAsNumber]));
    if(v.end<=v.start){
      el('options').open=true;el('end').setCustomValidity('종료 나이는 시작 나이보다 커야 합니다.');
      el('end').reportValidity();return;
    }
    const r=inspect(v);
    const age=n=>v.start+Math.floor(n/12)+'세'+(n%12?' '+n%12+'개월':'');
    const stress=inspect({...v,cost:v.cost*11,fund:v.fund*10,pay:v.pay*10,other:v.other*10});
    out.innerHTML='<h2>은퇴준비 검진 결과</h2><strong>생활비 충당률 '+r.ratio+'%</strong>'+
      '<p>'+(r.short?'생활비가 처음 부족한 시점은 '+age(r.first)+'입니다. 계획 기간 전체 부족액은 '+money(r.short)+'입니다.':v.end+'세 생일 직전까지 생활비를 충당합니다. 남는 돈은 '+money(v.fund-r.need)+'입니다.')+'</p>'+
      '<details><summary>기간별 금액과 생활비 10% 증가 시 보기</summary>'+
      (r.before?'<p>연금 전 '+r.before/12+'년 · 월 부족액 '+money(r.early)+'<br>이 기간에 필요한 자금 '+money(r.bridge)+'</p>':'')+
      (r.before<r.months?'<p>연금 수령 기간 '+(r.months-r.before)/12+'년 · 월 부족액 '+money(r.late)+'<br>이 기간에 필요한 자금 '+money(r.need-r.bridge)+'</p>':'')+
      '<p>필요한 금융자산 합계 '+money(r.need)+'<br>시작 금융자산 '+money(v.fund)+'</p>'+
      '<p>생활비가 처음부터 10% 더 든다면 전체 부족액은 '+money(stress.short/10)+'입니다.</p></details>'+
      '<b>'+(v.fund<r.bridge?'먼저 연금 전 생활비를 점검해 보세요.':r.short?'생활비나 월소득을 바꿔 부족액을 비교해 보세요.':'물가가 오를 때의 생활비도 확인해 보세요.')+'</b>'+
      '<div class="mlmore"><a href="bridge.html">소득 공백기 계산기</a><a href="retirement.html">자산 고갈 계산기</a><a href="inflation.html">물가 계산기</a><button type="button" id="change">다시 입력</button></div>';
    el('change').onclick=()=>el('start').focus();
    out.hidden=false;out.focus();out.scrollIntoView({block:'start'});
  };
}
