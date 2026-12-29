/* 2-4. 연금계좌(연금저축·IRP·ISA 전환) 세액공제 계산기 */
(function(){
'use strict';
var App = window.App;
var $ = App.$, esc = App.esc;
var fmtNum = App.fmt.num, fmtWon = App.fmt.won, fmtEok = App.fmt.eok, fmtWonBoth = App.fmt.wonBoth, fmtKorWon = App.fmt.korWon;
var readMoney = App.parse.readMoney, parseMoney = App.parse.money;
var table = App.ui.table, kpis = App.ui.kpis, sec = App.ui.sec, sumList = App.ui.sumList;
var showError = App.ui.showError, clearError = App.ui.clearError, sourcesList = App.ui.sourcesList;
var heroResult = App.heroResult, badge = App.badge, detailsK = App.detailsK, captureOpen = App.captureOpen;

/* 직전 2개 과세기간 ISA 추가공제 적용액(2027년 귀속부터): 만 원 단위 숫자(100 → 100만 원) 또는 단위 표기(100만원·1,000,000원) 허용 */
function readPriorUsed(id, dflt){
  var el = $(id); if (!el) return dflt;
  var raw = String(el.value).trim();
  if (raw === '') return dflt;
  if (/[만억원]/.test(raw)) { var v = parseMoney(raw); return isFinite(v) ? v : NaN; }
  var s = raw.replace(/[,_\s]/g, '');
  if (!s) return dflt;
  var n = Number(s);
  return isFinite(n) ? n * 10000 : NaN;
}

function calcPension(o, ratesInput){
  var year = o.year || App.getYear();
  var R = ratesInput || App.yearRates(year);
  var P = R.pension;
  var isSalary = o.basis === 'salary';
  var threshold = isSalary ? P.salary_threshold_low : P.total_income_threshold_low;
  var basisLabel = isSalary ? '총급여' : '종합소득금액';
  var low = o.income <= threshold;
  var rate = (low ? P.rate_low_pct : P.rate_high_pct) / 100;
  var rateIncome = (low ? P.income_tax_low_pct : P.income_tax_high_pct) / 100;
  var rateLocal = (low ? P.local_tax_low_pct : P.local_tax_high_pct) / 100;

  var pensionEligible = Math.min(o.pension, P.sub_limit);
  var baseEligible = Math.min(pensionEligible + o.irp, P.total_limit);
  var totalPaid = o.pension + o.irp;
  var baseExcluded = Math.max(0, totalPaid - baseEligible);
  if (o.pension > P.sub_limit && o.irp === 0) baseExcluded = Math.max(0, o.pension - P.sub_limit);
  // ISA 만기 전환 추가공제 한도
  //  2026년 이하: min(전환금액×10%, 300만원)
  //  2027년 이후: min(전환금액×10%, max(0, 300만원 − 직전 2개 과세기간에 이 추가공제가 적용된 금액 합계))
  //  (소득세법 제59조의3 제4항 제2호, 법률 제22151호 부칙 제10조 제2항: 2027-01-01 이후 연금계좌 납입분부터)
  var isaRule2027 = year >= 2027;
  var isaPriorUsed = (isaRule2027 && o.isaPriorUsed > 0) ? o.isaPriorUsed : 0;
  var isaCapEffective = isaRule2027 ? Math.max(0, P.isa_transfer_cap - isaPriorUsed) : P.isa_transfer_cap;
  var isaRateAmount = o.isa > 0 ? o.isa * P.isa_transfer_rate : 0;
  var isaExtra = (o.isa > 0 && isaCapEffective > 0) ? Math.min(isaRateAmount, isaCapEffective) : 0;
  var eligibleTotal = baseEligible + isaExtra;
  return {
    year: year,
    basisLabel: basisLabel, threshold: threshold, low: low,
    ratePct: rate * 100, rateIncomePct: rateIncome * 100, rateLocalPct: rateLocal * 100,
    income: o.income,
    pension: o.pension, irp: o.irp, isa: o.isa,
    pensionEligible: pensionEligible,
    irpEligible: Math.max(0, baseEligible - pensionEligible),
    baseEligible: baseEligible, baseExcluded: baseExcluded, isaExtra: isaExtra,
    isaRule2027: isaRule2027, isaPriorUsed: isaPriorUsed, isaCapBase: P.isa_transfer_cap,
    isaCapEffective: isaCapEffective, isaRateAmount: isaRateAmount,
    eligibleTotal: eligibleTotal,
    creditTotal: eligibleTotal * rate,
    creditIncome: eligibleTotal * rateIncome,
    creditLocal: eligibleTotal * rateLocal,
    maxBaseCredit: P.total_limit * rate,
    maxTotalCredit: (P.total_limit + isaCapEffective) * rate,
    monthlyToFillBase: P.total_limit / 12,
    paidLimit: P.paid_limit,
    paidRemaining: Math.max(0, P.paid_limit - totalPaid),
    rates: P
  };
}

function renderPension(){
  var errId = 'p-error', outId = 'p-result';
  var out = $(outId);
  var prevOpen = captureOpen(out);
  var year = App.getYear();
  var priorWrap = $('p-isa-prev-wrap');
  if (priorWrap) priorWrap.hidden = year < 2027;
  var income = readMoney('p-income', NaN);
  var pension = readMoney('p-pension', 0);
  var irp = readMoney('p-irp', 0);
  var isa = readMoney('p-isa', 0);
  if (!isFinite(income)) return showError(errId, outId, '소득금액을 숫자로 입력하세요. (예: 5000만원)');
  if (!isFinite(pension) || !isFinite(irp) || !isFinite(isa)) return showError(errId, outId, '납입액을 숫자로 입력하세요. (예: 600만원, 0)');
  if (income < 0 || pension < 0 || irp < 0 || isa < 0) return showError(errId, outId, '금액은 0 이상이어야 합니다.');
  var isaPriorUsed = year >= 2027 ? readPriorUsed('p-isa-prev', 0) : 0;
  if (year >= 2027){
    if (!isFinite(isaPriorUsed)) return showError(errId, outId, '직전 2개 과세기간 ISA 추가공제 대상액은 숫자로 입력하세요. (만 원 단위, 예: 100 → 100만 원 · 없으면 0)');
    if (isaPriorUsed < 0) return showError(errId, outId, '직전 2개 과세기간 ISA 추가공제 대상액은 0 이상이어야 합니다.');
  }
  clearError(errId);

  var R = App.yearRates(year);
  var res = calcPension({ basis: $('p-basis').value, income: income, pension: pension, irp: irp, isa: isa, year: year, isaPriorUsed: isaPriorUsed }, R);

  var html = '';
  html += heroResult('ok', '연금계좌 세액공제 (' + year + '년 귀속) · ' + res.basisLabel + ' ' + fmtWonBoth(res.income),
    fmtWon(res.creditTotal),
    fmtKorWon(res.creditTotal) + ' · 공제율 <b>' + fmtNum(res.ratePct, 1) + '%</b> (지방소득세 포함) · 공제 대상 ' + fmtWonBoth(res.eligibleTotal)
    + ' · ' + fmtKorWon(res.threshold) + ' 이하 ' + (res.low ? '적용' : '초과'));

  var maxSub = 'ISA 전환 300만원 포함 시 ' + fmtWon(res.maxTotalCredit);
  if (res.isaRule2027 && res.isaPriorUsed > 0){
    maxSub = res.isaCapEffective > 0
      ? 'ISA 전환 잔여 한도 ' + fmtKorWon(res.isaCapEffective) + ' 포함 시 ' + fmtWon(res.maxTotalCredit)
      : 'ISA 전환 추가 한도 소진(직전 사용 ' + fmtKorWon(res.isaPriorUsed) + ') · 기본 한도 기준';
  }
  html += sec('핵심 요약', kpis([
    { label: '공제율', value: fmtNum(res.ratePct, 1) + '%', sub: '소득세 ' + fmtNum(res.rateIncomePct, 0) + '% + 지방소득세 ' + fmtNum(res.rateLocalPct, 1) + '%', tone: 'ok' },
    { label: '합계 세액공제', value: fmtWon(res.creditTotal), sub: '공제 대상 ' + fmtWonBoth(res.eligibleTotal) + ' × ' + fmtNum(res.ratePct, 1) + '%', tone: 'ok' },
    { label: '한도 적용 후 제외 납입액', value: fmtWon(res.baseExcluded), sub: '과세이연 혜택은 유지' },
    { label: '최대 세액공제', value: fmtWon(res.maxBaseCredit), sub: maxSub }
  ]));

  var isaNote = '전환금액의 10%, 최대 300만원';
  if (res.isaRule2027){
    if (res.isa <= 0){
      isaNote = 'ISA 전환금액 0원' + (res.isaPriorUsed > 0 ? ' · 잔여 한도 ' + fmtKorWon(res.isaCapEffective) : '') + ' · 직전 2개 과세기간 적용액 입력은 결과에 영향 없음';
    } else if (res.isaPriorUsed > 0){
      isaNote = '전환금액의 10%와 잔여 한도 ' + fmtKorWon(res.isaCapEffective) + ' 중 적은 금액(300만원 − 직전 2개 과세기간 ' + fmtKorWon(res.isaPriorUsed) + ', 최소 0원)';
    } else {
      isaNote = '전환금액의 10%, 최대 300만원(직전 2개 과세기간 적용액 0원 가정)';
    }
  }
  var detailHtml = table(['구분', '납입액(원)', '공제 대상 인정액(원)', '비고'], [
      ['연금저축', fmtNum(res.pension), fmtNum(res.pensionEligible), '단독 한도 600만원'],
      ['IRP·DC(퇴직연금)', fmtNum(res.irp), fmtNum(res.irpEligible), '연금저축과 합산 900만원 한도'],
      ['ISA 만기 전환 추가', fmtNum(res.isa), fmtNum(res.isaExtra), isaNote]
    ]);
  if (res.isaRule2027){
    detailHtml += '<h4>ISA 전환 추가 공제 한도 (' + res.year + '년 귀속)</h4>'
      + table(['구분', '금액(원)', '비고'], [
        ['직전 2개 과세기간 ISA 추가공제 적용액 합계(입력)', fmtNum(res.isaPriorUsed), '환급액이 아닌 세액공제가 적용된(공제 대상이 된) 금액 합계 · 입력값 가정'],
        ['300만원 − 위 합계 (잔여 한도)', fmtNum(res.isaCapEffective), '최소 0원 · 3,000,000 − ' + fmtNum(res.isaPriorUsed)],
        ['전환금액의 10%', fmtNum(res.isaRateAmount), res.isa > 0 ? '전환금액 ' + fmtNum(res.isa) + ' × 10%' : 'ISA 전환금액 0원'],
        ['적용 추가 공제 대상액', fmtNum(res.isaExtra), '전환금액의 10%와 잔여 한도 중 적은 금액(전환금액이 0원이면 0원)']
      ]);
  }
  detailHtml += '<h4>세액공제 효과</h4>'
    + table(['구분', '금액', '산식'], [
      ['공제 대상 합계', fmtWon(res.eligibleTotal), '기본 ' + fmtWon(res.baseEligible) + ' + ISA 전환 ' + fmtWon(res.isaExtra)],
      ['소득세 공제 (' + fmtNum(res.rateIncomePct, 0) + '%)', fmtWon(res.creditIncome), ''],
      ['지방소득세 공제 (' + fmtNum(res.rateLocalPct, 1) + '%)', fmtWon(res.creditLocal), ''],
      ['합계 세액공제', fmtWon(res.creditTotal), '= 공제 대상 × ' + fmtNum(res.ratePct, 1) + '%']
    ]);

  var maxTotalText = '기본 900만원 기준 ' + fmtWonBoth(res.maxBaseCredit);
  if (res.isaRule2027 && res.isaPriorUsed > 0){
    maxTotalText += res.isaCapEffective > 0
      ? ' / ISA 전환 잔여 한도 ' + fmtKorWon(res.isaCapEffective) + ' 포함 시 ' + fmtWonBoth(res.maxTotalCredit)
      : ' / ISA 전환 추가 한도 소진(0원)';
  } else {
    maxTotalText += ' / ISA 전환 300만원 포함 시 ' + fmtWonBoth(res.maxTotalCredit);
  }
  var refs = [
    '기본 한도(900만원)를 채우려면 월 ' + fmtWon(res.monthlyToFillBase) + '씩 납입',
    '최대 세액공제: ' + maxTotalText,
    '연금계좌 연간 납입 한도 ' + fmtWon(res.paidLimit) + '(ISA 전환금 별도)까지 남은 여력: ' + fmtWonBoth(res.paidRemaining)
  ];
  if (res.isaRule2027){
    refs.push('2027년 귀속부터 ISA 전환 추가 공제 한도는 300만원에서 직전 2개 과세기간에 이 추가공제가 적용된 금액 합계를 뺀 금액(최소 0원)과 전환금액의 10% 중 적은 금액입니다(소득세법 제59조의3 제4항 제2호 · 법률 제22151호 부칙 제10조 제2항, 2027년 1월 1일 이후 연금계좌 납입분부터).');
    if (res.isa > 0){
      refs.push('직전 2개 과세기간 적용액은 ' + (res.isaPriorUsed > 0 ? fmtKorWon(res.isaPriorUsed) + '으로 입력한 가정값' : '0원(이력 없음)으로 가정') + '이며, 실제 과세 이력을 모르면 이 결과는 가정값입니다. 이 금액은 환급액이 아니라 세액공제가 적용된(공제 대상이 된) 납입액 합계입니다.');
    } else {
      refs.push('ISA 전환금액이 0원이면 직전 2개 과세기간 적용액(입력 ' + fmtKorWon(res.isaPriorUsed) + ')은 결과에 영향을 주지 않습니다.');
    }
    refs.push('시행 직전 연도(2026년)의 ISA 전환 이력 처리와 같은 만기잔액을 해를 나눠 납입한 경우의 경과 적용은 공식 해석·국세청 확인이 필요합니다.');
  }
  detailHtml += '<h4>참고</h4>' + sumList(refs);

  html += sec('납입액과 세액공제 대상 금액',
    detailsK('p-detail', '납입액·세액공제 산출 내역 보기', detailHtml, prevOpen['p-detail']));

  html += sec('기준·출처', detailsK('p-src', '기준 상태와 공식 출처 보기',
    '<p class="lead">' + esc((R.pension && R.pension.source_note) || '소득세법 제59조의3(2026-07-01 시행).') + '</p>'
    + (year === 2027 ? App.statusPills(R, 'pension') + '<p class="lead">2027년 1월 1일 이후 연금계좌에 납입하는 전환금액부터 ISA 전환 추가 공제 한도에 직전 2개 과세기간 적용액을 반영했습니다. 청년 요건 등 대통령령이 공포되면 청년 퇴직연금 15% 특례를 반영할 예정입니다.</p>' : '')
    + '<h4>공식 출처</h4>' + sourcesList(R.sources), prevOpen['p-src']));

  out.innerHTML = html;
}

function resetPension(){
  $('p-basis').value = 'salary'; $('p-income').value = '5,000만원';
  $('p-pension').value = '600만원'; $('p-irp').value = '300만원'; $('p-isa').value = '0';
  var prior = $('p-isa-prev'); if (prior) prior.value = '0';
}

function init(){
  var pChips = document.querySelectorAll('[data-p-preset]');
  for (var c = 0; c < pChips.length; c++){
    pChips[c].addEventListener('click', function(){ resetPension(); App.runRender('pension'); });
  }
}

App.register('pension', { render: renderPension, init: init });
window.BlogCalc.calcPension = calcPension;

})();
