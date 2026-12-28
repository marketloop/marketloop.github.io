/* 주식 적정주가 간편 계산기 — valuation.html 전용 독립 모듈 (2026-12-28)
   - 특정 기업 예시·기본값·연도별 자동 채움 없음. 5칸(현재 주가, EPS, 목표 PER, BPS, 목표 PBR)으로 시작.
   - 현재 PER(현재가 ÷ EPS)·현재 PBR(현재가 ÷ BPS), EPS × 목표 PER, BPS × 목표 PBR 평가액과 현재가 대비 차이를 각각 표시.
   - 평균 목표가·매수/매도 판정 없음. 안전마진 표(details#discount)는 초기 접힘.
   - 기존 stock.js(배당 재투자 복리 simulateDividends 포함)는 건드리지 않는다. */
(function(){
'use strict';

var NUM_RE = /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;

function fmt(n){
  return n.toLocaleString('ko-KR', {maximumFractionDigits: 4});
}
function won(n){
  return fmt(Math.round(n)) + '원';
}
function parseNum(value){
  var t = (value === null || value === undefined) ? '' : String(value).trim();
  if (!t) return null;
  if (!NUM_RE.test(t)) return NaN;
  return Number(t.replace(/,/g, ''));
}
function esc(s){
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* 결과 해설(평균 목표가·매수/매도 판정 없이 현재가와 기준가의 위치만 설명) */
function explain(cards, price){
  if (!price) return '현재 주가를 입력하면 평가 금액과 얼마나 차이 나는지 볼 수 있습니다.';
  var compare = function(a){
    return Math.abs(price - a.v) < 1e-8 ? '같습니다' : (price < a.v ? '낮습니다' : '높습니다');
  };
  var lines = cards.map(function(a){
    return '현재가는 ' + a.name + ' 기준가' + (compare(a) === '같습니다' ? '와 ' : '보다 ') + compare(a) + '.';
  });
  if (cards.length === 2){
    var a = cards[0], b = cards[1];
    if (compare(a) === compare(b)) lines.splice(0, 2, '현재가는 두 기준가' + (compare(a) === '같습니다' ? '와 ' : '보다 ') + compare(a) + '.');
    lines.push('두 기준가의 차이는 ' + won(Math.abs(a.v - b.v)) + '입니다.');
    if ((price - a.v) * (price - b.v) < 0) lines.push('두 방식의 결과가 엇갈립니다. 최근 이익에 일회성 수익이 포함됐는지, 순자산에 큰 변화가 있었는지 확인하세요.');
    else lines.push('목표 배수를 바꿔도 비교 결과가 유지되는지 확인해 보세요.');
  } else {
    lines.push(cards[0].c ? '순자산이 실제로 얼마의 이익을 내는지도 살펴보세요.' : '최근 이익이 일시적으로 늘거나 줄었는지 확인해 보세요.');
  }
  return lines.join(' ');
}

/* 입력값 → 계산 모델. DOM과 분리되어 있어 그대로 검산에 쓸 수 있다. */
function compute(input){
  input = input || {};
  var price = parseNum(input.price);
  var eps = parseNum(input.eps), per = parseNum(input.per);
  var bps = parseNum(input.bps), pbr = parseNum(input.pbr);
  var cards = [], warnings = [], ratios = [];

  if (price !== null && (!(price > 0) || price > 1e12)){
    warnings.push('현재 주가는 0원 초과 1조 원 이하로 입력하세요.');
    price = null;
  }

  var defs = [
    ['수익가치', eps, per, 'PER', ''],
    ['자산가치', bps, pbr, 'PBR', 'b']
  ];
  for (var i = 0; i < defs.length; i++){
    var name = defs[i][0], x = defs[i][1], y = defs[i][2], unit = defs[i][3], c = defs[i][4];
    if (x === null && y === null) continue;
    var key = c ? 'BPS' : 'EPS';
    if (x === null){
      warnings.push(unit + ' 계산에 필요한 ' + key + '를 입력하세요.');
      continue;
    }
    if (!Number.isFinite(x) || x <= 0){
      warnings.push(key + '가 0 이하이거나 숫자가 아니어서 ' + unit + ' 평가는 제외했습니다.');
      continue;
    }
    if (price){
      var ratio = price / x;
      var label = ratio < 0.005 ? '0.01배 미만' : (Math.round(ratio * 100) / 100).toLocaleString('ko-KR') + '배';
      ratios.push({ unit: unit, label: label, basis: '현재가 ÷ ' + key, value: ratio });
    }
    if (y === null){
      warnings.push('평가 금액을 보려면 목표 ' + unit + ' 배수를 입력하세요.');
      continue;
    }
    if (!(y > 0 && x * y <= Number.MAX_SAFE_INTEGER)){
      warnings.push('목표 ' + unit + ' 배수와 입력 금액을 확인하세요. 양수만 계산합니다.');
      continue;
    }
    cards.push({ name: name, x: x, y: y, unit: unit, c: c, v: x * y });
  }

  var max = Math.max(price || 0);
  for (var k = 0; k < cards.length; k++) if (cards[k].v > max) max = cards[k].v;
  for (var j = 0; j < cards.length; j++){
    var a = cards[j];
    a.diffPct = price ? Number(((a.v / price - 1) * 100).toFixed(1)) : null;
    a.barPct = a.v / max * 100;
    a.basisText = (a.c ? '주당순자산 ' : '주당순이익 ') + fmt(a.x) + '원 × ' + fmt(a.y) + '배';
  }

  if (!cards.length && !warnings.length) warnings.push('EPS와 목표 PER 또는 BPS와 목표 PBR을 입력하세요.');

  var discount = null;
  if (cards.length){
    discount = [0, 10, 20, 30].map(function(rate){
      return {
        rate: rate,
        prices: cards.map(function(a){ return Math.round(a.v * (100 - rate) / 100); })
      };
    });
  }

  return {
    price: price,
    ratios: ratios,
    cards: cards,
    warnings: warnings,
    explanation: cards.length ? explain(cards, price) : '',
    discount: discount
  };
}

/* 계산 모델 → 결과 HTML */
function resultsHtml(state){
  var html = '<p class="vs-current">현재 주가 <b>' + (state.price ? won(state.price) : '미입력') + '</b></p>';
  if (state.ratios.length){
    html += '<div class="vs-ratios">' + state.ratios.map(function(r){
      return '<span>현재 ' + r.unit + '<b>' + r.label + '</b>' + r.basis + '</span>';
    }).join('') + '</div>';
  }
  for (var i = 0; i < state.cards.length; i++){
    var a = state.cards[i];
    html += '<div class="vs-result' + (a.c ? ' vs-b' : '') + '"><b>' + a.name + ' 기준 · ' + a.unit + '</b>'
      + '<div class="vs-row"><span class="vs-price">' + won(a.v) + '</span>'
      + (state.price ? '<strong>현재가 대비 ' + (a.diffPct > 0 ? '+' : '') + a.diffPct.toFixed(1) + '%</strong>' : '')
      + '</div><div class="vs-track"><div class="vs-bar" style="width:' + a.barPct + '%"></div></div>'
      + '<p>' + a.basisText + '</p></div>';
  }
  if (state.cards.length){
    html += '<p class="vs-explain"><b>결과 해설</b><br>' + esc(state.explanation) + '</p>';
  }
  for (var w = 0; w < state.warnings.length; w++){
    html += '<p class="vs-warn">' + esc(state.warnings[w]) + '</p>';
  }
  return html;
}

function pricesHtml(state){
  if (!state.discount) return '';
  var head = '<tr><th scope="col">할인율</th>' + state.cards.map(function(a){
    return '<th scope="col">' + a.unit + ' 기준</th>';
  }).join('') + '</tr>';
  var body = state.discount.map(function(row){
    return '<tr><th scope="row">' + row.rate + '%</th>' + row.prices.map(function(p){
      return '<td>' + won(p) + '</td>';
    }).join('') + '</tr>';
  }).join('');
  return '<table aria-label="할인율별 참고 가격"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
}

var IDS = ['price', 'eps', 'per', 'bps', 'pbr'];

function readInputs(){
  var v = {};
  for (var i = 0; i < IDS.length; i++){
    var el = document.getElementById(IDS[i]);
    v[IDS[i]] = el ? el.value : '';
  }
  return v;
}

function render(){
  var resultsEl = document.getElementById('results');
  if (!resultsEl) return null;
  var state = compute(readInputs());
  resultsEl.innerHTML = resultsHtml(state);
  var discountEl = document.getElementById('discount');
  var pricesEl = document.getElementById('prices');
  if (discountEl){
    discountEl.hidden = !state.cards.length;
    if (!state.cards.length){
      discountEl.open = false;
      if (pricesEl) pricesEl.innerHTML = '';
    } else if (pricesEl){
      pricesEl.innerHTML = pricesHtml(state);
    }
  }
  return state;
}

function init(){
  if (!document.getElementById('vs-calc')) return;
  for (var i = 0; i < IDS.length; i++){
    (function(id){
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function(){ render(); });
      el.addEventListener('blur', function(){
        var v = parseNum(el.value);
        if (Number.isFinite(v) && Math.abs(v) < 1e12 && Math.round(v * 10000) / 10000 === v) el.value = fmt(v);
        render();
      });
    })(IDS[i]);
  }
  var clearBtn = document.getElementById('clear');
  if (clearBtn){
    clearBtn.addEventListener('click', function(){
      for (var j = 0; j < IDS.length; j++){
        var el = document.getElementById(IDS[j]);
        if (el) el.value = '';
      }
      render();
      var priceEl = document.getElementById('price');
      if (priceEl) priceEl.focus();
    });
  }
  var goBtn = document.getElementById('go');
  if (goBtn){
    goBtn.addEventListener('click', function(){
      render();
      var outEl = document.getElementById('out');
      if (outEl){
        outEl.focus({preventScroll: true});
        outEl.scrollIntoView({block: 'nearest'});
      }
    });
  }
  render();
}

window.ValuationSimple = {
  parseNum: parseNum,
  fmt: fmt,
  won: won,
  explain: explain,
  compute: compute,
  resultsHtml: resultsHtml,
  pricesHtml: pricesHtml,
  render: render
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

})();
