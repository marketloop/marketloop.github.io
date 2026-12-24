'use strict';

const horizon = 1200;
const monthly = annual => Math.expm1(Math.log1p(annual / 100) / 12);
const reached = (x, goal) => x >= goal * (1 - 1e-12);

const models = {
  crossover({capital, income, salary, saving, reinvest, raise, growth}, history) {
    // Constant net yield. Contributions and reinvestment earn income next month.
    const rate = income / capital;
    const priceRate = monthly(growth);
    const wageRate = monthly(raise);
    let first;
    for (let month = 0; month <= horizon; month++) {
      const payout = capital * rate;
      if (history) history.push([payout,salary]);
      if (!first && reached(payout, salary)) first = {month, payout, salary, capital};
      if (first && (!history || month >= Math.max(12,Math.ceil(first.month*1.2/12)*12))) break;
      capital = capital * (1 + priceRate) + saving + payout * reinvest / 100;
      salary *= 1 + wageRate;
    }
    return first || {month:null};
  },

  forex({principal, buy, now, change}) {
    const local = principal * (1 + change / 100);
    const value = local * now / buy;
    return {gain:value-principal, percent:(value/principal-1)*100,
      value, currency:value-local, even:local === 0 ? null : buy/(1+change/100)};
  },

  average({cost, shares, price, extra}) {
    const count = shares + extra;
    const total = cost * shares + extra * price;
    const average = total / count;
    return {average, count, funds:price*extra, profit:(price-cost)*shares,
      before:Math.max(0,(cost-price)/price*100),
      recovery:Math.max(0,(average-price)/price*100)};
  },

  bridge({age, start, assets, cost, income, inflation, growth}) {
    if (start < age) throw Error('연금 개시 나이는 퇴직 나이 이상으로 입력해 주세요.');
    const months = (start-age)*12;
    const r = monthly(growth);
    const i = monthly(inflation);
    let need = 0, total = 0, first = null, balance = assets;
    // Beginning-of-month expenses. Discount each shortfall to retirement.
    for (let m=0; m<months; m++) {
      const draw = Math.max(0, cost * (1+i)**m - income);
      need += draw / (1+r)**m;
      total += draw;
      if (balance + 1e-8 < draw && first === null) first = m+1;
      balance = Math.max(0, balance-draw)*(1+r);
    }
    return {months, need, total, missing:Math.max(0,need-assets), first, balance};
  },

  target({assets, goal, saving, growth, years}) {
    const r = monthly(growth);
    const n = years*12;
    const factor = Math.expm1(n*Math.log1p(r));
    const annuity = r === 0 ? n : factor/r;
    const future = assets*(1+factor);
    const required = Math.max(0,(goal-future)/annuity);
    let value = assets, month = 0;
    while (!reached(value,goal) && month<horizon) {
      value = value*(1+r)+saving;
      month++;
    }
    return {month:reached(value,goal)?month:null, required,
      projected:future+saving*annuity, additional:Math.max(0,required-saving)};
  }
};

if (typeof module !== 'undefined') module.exports = models;

if (typeof document !== 'undefined') {
  const form = document.querySelector('#scenario');
  const result = document.querySelector('#result');
  const key = form.dataset.model;
  const fmt = (n, digits=2) => {
    if (!Number.isFinite(n) || Math.abs(n)>Number.MAX_SAFE_INTEGER)
      throw Error('계산 범위를 초과했습니다. 금액이나 수익률을 낮춰 주세요.');
    return Number(n.toFixed(digits)).toLocaleString('ko-KR',{maximumFractionDigits:digits});
  };
  const money = n => fmt(n)+'만 원';
  const won = n => fmt(n)+'원';
  const pct = n => fmt(n)+'%';
  const time = m => m === null ? '100년 이내 미달' : m === 0 ? '현재 달성' :
    [m>=12 ? Math.floor(m/12)+'년':'', m%12 ? m%12+'개월':''].filter(Boolean).join(' ')+' 후';
  const rows = {
    crossover:x => [['첫 월급 도달 시점',time(x.month)], ...(x.month===null ? [] : [
      ['월 분배금',money(x.payout)],['해당 월급',money(x.salary)],['투자자산',money(x.capital)]])],
    forex:x => [['원화 수익률',pct(x.percent)],['평가손익',money(x.gain)],['평가액',money(x.value)],
      ['환율 변동 효과',money(x.currency)],['손익분기 환율',x.even===null?'산출 불가':won(x.even)]],
    average:x => [['새 평균단가',won(x.average)],['총 수량',fmt(x.count)+'주'],['추가 매수금',won(x.funds)],
      ['평가손익',won(x.profit)],['매수 전 본전까지',pct(x.before)],['매수 후 본전까지',pct(x.recovery)]],
    bridge:x => [['퇴직 시 필요자금',money(x.need)],['소득 공백',x.months+'개월'],['총 인출액',money(x.total)],
      ['퇴직 시 부족액',money(x.missing)],['첫 자금 부족',x.first===null?'없음':x.first+'개월째'],
      ['연금 개시 잔액',money(x.balance)]],
    target:x => [['목표 최초 달성',time(x.month)],['희망 기간 말 예상액',money(x.projected)],
      ['필요 월 납입액',money(x.required)],['매월 추가 필요액',money(x.additional)]]
  };
  // Use the same projection as the result, extending the curve past the intersection.
  const visual = document.querySelector('#visual');
  const conditions = document.querySelector('#conditions');
  function plot(data, answer, history) {
    const end = answer.month === null ? 240 :
      Math.min(horizon,Math.max(12,Math.ceil(answer.month*1.2/12)*12));
    const series = history.slice(0,end+1);
    const top = Math.max(...series.flat());
    const x = i => 6 + 328*i/end;
    const y = value => 135 - 125*value/top;
    const line = j => series.map((pair,i)=>
      (i?'L':'M')+x(i).toFixed(2)+' '+y(pair[j]).toFixed(2)).join(' ');
    const el = id => document.getElementById(id);
    const ratio = 100*data.income/data.salary;
    el('fraction').textContent = pct(ratio);
    visual.querySelector('progress').value = Math.min(100,ratio);
    el('income-now').textContent = '분배금 '+money(data.income);
    el('pay-now').textContent = '월급 '+money(data.salary);
    el('range').textContent = time(end);
    el('income-line').setAttribute('d',line(0));
    el('salary-line').setAttribute('d',line(1));
    el('area').setAttribute('d',line(0)+' L334 135 H6 Z');
    const dot = el('cross-point');
    dot.style.display = answer.month === null ? 'none' : '';
    if (answer.month !== null) {
      dot.setAttribute('cx',x(answer.month));
      dot.setAttribute('cy',y(answer.payout));
    }
    const caption = answer.month === null ? '100년 이내에 도달하지 않아 처음 20년만 표시합니다.' :
      '도달 시 월 분배금 '+money(answer.payout)+' · 월급 '+money(answer.salary)+' · 투자자산 '+money(answer.capital);
    el('at-cross').textContent = caption;
    visual.querySelector('svg').setAttribute('aria-label',time(answer.month)+' · '+caption);
    visual.hidden = false;
  }
  if (conditions) {
    document.getElementById('edit').addEventListener('click',()=>{
      conditions.open = true;
      form.querySelector('input').focus({preventScroll:true});
      conditions.scrollIntoView({block:'start'});
    });
  }
  function render() {
    if (visual) visual.hidden = true;
    try {
      const data = Object.fromEntries([...form.querySelectorAll('input')].map(i=>[i.id,i.valueAsNumber]));
      const history = visual ? [] : undefined;
      const answer = models[key](data,history);
      const lines = rows[key](answer);
      if (visual) plot(data,answer,history);
      result.replaceChildren(...lines.map(([label,value])=>{
        const row = document.createElement('div');
        const term = document.createElement('dt');
        const amount = document.createElement('dd');
        term.textContent = label;
        amount.textContent = value;
        row.append(term,amount);
        return row;
      }));
    } catch (error) { result.textContent = error.message; }
  }
  form.addEventListener('input',()=>{if (visual) visual.hidden=true; result.textContent='값을 변경했습니다. 계산하기를 눌러 주세요.';});
  form.addEventListener('submit',event=>{
    event.preventDefault();
    render();
    if (conditions && !visual.hidden) conditions.open=false;
    result.focus();
    if (conditions) result.scrollIntoView({block:'start'});
  });
  form.addEventListener('reset',()=>setTimeout(render,0));
  render();
  if (conditions && !visual.hidden) conditions.open=false;
}
