"""웹 계산기(JS) ↔ 파이썬 계산기 산식 일치·렌더 검증 테스트.

Node.js가 없는 환경에서도 QuickJS(pip install quickjs)로 웹 계산기 모듈을 실행해
파이썬 계산기와 같은 입력에 대해 같은 결과가 나오는지 비교합니다.
quickjs 모듈이 없으면 자동으로 건너뜁니다(skip).

실행:
  python3 -m unittest discover -s tests -v
"""
import json
import math
import os
import re
import sys
import unittest
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import covered_call_calc as cc          # noqa: E402
import pension_health_calc as ph        # noqa: E402
import realestate_calc as re_calc       # noqa: E402
import stock_val_calc as sv             # noqa: E402

try:
    import quickjs  # type: ignore
except Exception:  # pragma: no cover
    quickjs = None


class _DefaultsParser(HTMLParser):
    """index.html 의 input/select 기본값 추출 (DOM 스텁용)."""
    def __init__(self):
        super().__init__()
        self.values = {}
        self.checked = {}
        self._sel = None
        self._opts = {}

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "input" and "id" in a:
            self.values[a["id"]] = a.get("value", "") if a.get("type") != "checkbox" else ""
            self.checked[a["id"]] = "checked" in a
        if tag == "select" and "id" in a:
            self._sel = a["id"]
            self._opts[self._sel] = []
        if tag == "option" and self._sel:
            self._opts[self._sel].append((a.get("value", ""), "selected" in a))

    def handle_endtag(self, tag):
        if tag == "select":
            self._sel = None

    def finish(self):
        for sid, opts in self._opts.items():
            self.values[sid] = next((v for v, s in opts if s), opts[0][0] if opts else "")
        return self


STUB_JS = r"""
var __values = __VALUES__; var __checked = __CHECKED__; var __errors = [];
var window = {}; window.BlogCalc = {};
var console = { log: function(){}, error: function(){ __errors.push(Array.prototype.slice.call(arguments).join(' ')); } };
function El(id){
  this.id = id;
  this.value = (__values[id] !== undefined ? __values[id] : '');
  this.checked = !!__checked[id];
  this.hidden = false; this.textContent = ''; this.innerHTML = '';
  this.options = []; this.tabIndex = 0;
  this.classList = { add: function(){}, remove: function(){}, toggle: function(){} };
  this._attrs = {};
}
El.prototype.addEventListener = function(){};
El.prototype.setAttribute = function(k, v){ this._attrs[k] = v; };
El.prototype.getAttribute = function(k){ return this._attrs[k] || null; };
El.prototype.querySelectorAll = function(){ return []; };
El.prototype.querySelector = function(){ return null; };
El.prototype.dispatchEvent = function(){};
var __els = {};
var document = {
  readyState: 'loading',
  addEventListener: function(){},
  getElementById: function(id){ if (!__els[id]) __els[id] = new El(id); return __els[id]; },
  querySelectorAll: function(){ return []; },
  querySelector: function(){ return null; }
};
var history = { replaceState: function(){} };
var URLSearchParams = function(){ this.get = function(){ return null; }; this.has = function(){ return false; }; };
"""


@unittest.skipUnless(quickjs is not None, "quickjs 미설치 — 웹(JS) 일치 테스트 건너뜀")
class TestWebParity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        p = _DefaultsParser()
        with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
            p.feed(f.read())
        p.finish()
        cls.ctx = quickjs.Context()
        cls.ctx.eval(
            STUB_JS.replace("__VALUES__", json.dumps(p.values, ensure_ascii=False))
                   .replace("__CHECKED__", json.dumps(p.checked))
        )
        for name in ["common.js", "coveredcall.js", "health.js", "pension.js", "dsr.js", "acquisition.js", "stock.js"]:
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                cls.ctx.eval(f.read())
        for y in (2026, 2027):
            with open(os.path.join(ROOT, f"rates-{y}.json"), encoding="utf-8") as f:
                cls.ctx.eval(f"window.App.rates[{y}] = " + f.read() + ";")

    def js(self, expr):
        return json.loads(self.ctx.eval("JSON.stringify(" + expr + ")"))

    def setv(self, el_id, value):
        self.ctx.eval(f"document.getElementById({json.dumps(el_id)}).value = {json.dumps(value)};")

    def setc(self, el_id, value):
        self.ctx.eval(f"document.getElementById({json.dumps(el_id)}).checked = {'true' if value else 'false'};")

    def render(self, name, out_id):
        self.ctx.eval(f"window.App.modules['{name}'].render();")
        return self.ctx.eval(f"document.getElementById('{out_id}').innerHTML")

    def _py_health_args(self, c):
        return (
            c.get("financial", 0), c.get("publicPension", 0), c.get("earned", 0),
            c.get("business", 0), c.get("other", 0), c.get("property", 0),
            c.get("relation", "spouse"), c.get("registered", False), c.get("rental", False),
            c.get("includeUnder10m", False), c.get("disabled", False) or c.get("veteran", False),
            c.get("year", 2026),
        )

    def test_health_matches_python(self):
        cases = [
            dict(year=2026, relation="parent", financial=12_000_000, publicPension=6_000_000, property=400_000_000),
            dict(year=2026, relation="parent", financial=9_000_000, publicPension=18_000_000, property=400_000_000, includeUnder10m=True),
            dict(year=2026, relation="spouse", financial=6_000_000, business=3_000_000, registered=True, property=400_000_000),
            dict(year=2026, relation="spouse", business=3_000_000, registered=True, disabled=True, property=400_000_000),
            dict(year=2026, relation="spouse", financial=9_000_000, property=550_000_000),
            dict(year=2026, relation="spouse", financial=12_000_000, property=550_000_000),
            dict(year=2026, relation="spouse", property=950_000_000),
            dict(year=2026, relation="spouse", financial=10_000_000, publicPension=10_000_000, property=100_000_000),
            dict(year=2026, relation="spouse", financial=10_000_001, publicPension=10_000_000, property=100_000_000),
            dict(year=2026, relation="spouse", financial=12_000_000, property=200_000_000),
            dict(year=2026, relation="spouse", business=3_000_000, rental=True),
            dict(year=2026, relation="sibling", property=180_000_000),
            dict(year=2026, relation="sibling", property=180_000_001),
            dict(year=2026, relation="spouse", publicPension=12_000_000, business=20_000_000, property=300_000_000),
            dict(year=2026, relation="parent", financial=0, publicPension=21_000_000, property=400_000_000),
            dict(year=2026, relation="parent", financial=0, publicPension=12_000_000, property=550_000_000),
            dict(year=2026, relation="parent", financial=0, publicPension=20_000_000, property=400_000_000),
            dict(year=2026, relation="parent", financial=0, publicPension=20_000_001, property=400_000_000),
            dict(year=2026, relation="parent", financial=0, publicPension=10_000_000, property=540_000_001),
            dict(year=2026, relation="parent", financial=0, publicPension=10_000_001, property=900_000_000),
            dict(year=2026, relation="parent", financial=12_000_000, property=540_000_000),
            dict(year=2026, relation="parent", financial=12_000_000, property=540_000_001),
            dict(year=2026, relation="parent", financial=0, property=900_000_000),
            dict(year=2026, relation="parent", financial=0, property=900_000_001),
            dict(year=2026, relation="parent", financial=22_000_000, property=400_000_000),
            dict(year=2027, relation="spouse", property=200_000_000),
        ]
        for c in cases:
            with self.subTest(case=c):
                js = self.js(f"window.BlogCalc.calcHealth({json.dumps(c)}, window.App.rates[{c.get('year', 2026)}])")
                py = ph.calc_health(*self._py_health_args(c))
                self.assertEqual(js["eligible"], py["eligible"])
                self.assertEqual(js["status"], py["status"])
                self.assertEqual(js["recoveryStatus"], py["recovery_status"])
                self.assertEqual(js["recoveryLabel"], py["recovery_label"])
                self.assertEqual(js["incomeOk"], py["income_ok"])
                self.assertEqual(js["businessOk"], py["business_ok"])
                self.assertEqual(js["propertyOk"], py["property_ok"])
                self.assertAlmostEqual(js["incomeTotal"], py["income_total"], places=4)
                fl_js, fl_py = js["financialLimit"], py["financial_income_limit"]
                self.assertEqual(fl_js["available"], fl_py["available"])
                self.assertEqual(fl_js["unavailableCode"], fl_py["unavailable_code"])
                for k in ("totalLimit", "additional", "excess"):
                    pk = {"totalLimit": "total_limit", "additional": "additional", "excess": "excess"}[k]
                    if fl_py[pk] is None:
                        self.assertIsNone(fl_js[k])
                    else:
                        self.assertAlmostEqual(fl_js[k], fl_py[pk], places=4)
                p_js, p_py = js["premium"], py["regional_premium"]
                for k in ("income_premium", "property_premium", "health_premium", "ltc_premium", "total_month", "total_year", "total_year_actual", "ltc_annual_actual", "ltc_prior_months"):
                    self.assertAlmostEqual(p_js[self._camel(k)], p_py[k], places=4)
                if p_py["ltc_premium_prior"] is None:
                    self.assertIsNone(p_js["ltcPremiumPrior"])
                else:
                    self.assertEqual(p_js["ltcPremiumPrior"], p_py["ltc_premium_prior"])
                self.assertAlmostEqual(p_js["ltcEffectiveRatioPct"], p_py["ltc_effective_ratio_pct"], places=10)
                self.assertAlmostEqual(p_js["ltcRawRatioPct"], p_py["ltc_raw_ratio_pct"], places=10)

    @staticmethod
    def _camel(s):
        parts = s.split("_")
        return parts[0] + "".join(x.capitalize() for x in parts[1:])

    def test_couple_and_reverse_match_python(self):
        couple_cases = [
            dict(a=dict(public_pension=6_000_000, financial_income=9_000_000, property_tax_base=300_000_000),
                 b=dict(public_pension=21_000_000, property_tax_base=200_000_000)),
            dict(a=dict(financial_income=12_000_000, property_tax_base=600_000_000),
                 b=dict(financial_income=6_000_000, property_tax_base=200_000_000)),
            dict(a=dict(public_pension=6_000_000, financial_income=9_000_000, property_tax_base=400_000_000),
                 b=dict(public_pension=6_000_000, financial_income=9_000_000, property_tax_base=200_000_000)),
        ]
        for c in couple_cases:
            with self.subTest(couple=c):
                js_c = {"year": 2026, "a": {
                    "financial": c["a"].get("financial_income", 0),
                    "publicPension": c["a"].get("public_pension", 0),
                    "property": c["a"].get("property_tax_base", 0)},
                    "b": {
                    "financial": c["b"].get("financial_income", 0),
                    "publicPension": c["b"].get("public_pension", 0),
                    "property": c["b"].get("property_tax_base", 0)}}
                js = self.js(f"window.BlogCalc.calcHealthCouple({json.dumps(js_c)}, window.App.rates[2026])")
                py = ph.calc_health_couple(c["a"], c["b"])
                self.assertEqual(js["sharedIncomeOk"], py["shared_income_ok"])
                self.assertEqual(js["aEligible"], py["a_eligible"])
                self.assertEqual(js["bEligible"], py["b_eligible"])
                self.assertEqual(js["bothDrop"], py["both_drop"])
                self.assertEqual(js["status"], py["status"])
                self.assertEqual(js["householdPremium"]["totalMonth"], py["household_premium"]["total_month"])
                self.assertEqual(js["actualPremium"]["totalMonth"], py["actual_premium"]["total_month"])

        rev_cases = [
            dict(financial=12_000_000, public_pension=6_000_000, property_tax_base=400_000_000, etf_yield=12,
                 taxable_ratio=100, dividend_tax=15.4, additional_invest=None),
            dict(financial=12_000_000, public_pension=6_000_000, property_tax_base=400_000_000, etf_yield=12,
                 taxable_ratio=50, dividend_tax=15.4, additional_invest=20_000_000),
            dict(financial=12_000_000, public_pension=6_000_000, property_tax_base=400_000_000, etf_yield=12,
                 taxable_ratio=100, dividend_tax=15.4, additional_invest=20_000_000),
            # 검증 1: 투자금 1억, 분배율 12%, 과세비율 50%, 세율 15.4%
            dict(financial=0, public_pension=0, property_tax_base=400_000_000, etf_yield=12,
                 taxable_ratio=50, dividend_tax=15.4, additional_invest=100_000_000),
            # 검증 3: 기존 금융소득 연 600만(예금이자) + 과세비율 50%
            dict(financial=6_000_000, public_pension=0, property_tax_base=400_000_000, etf_yield=12,
                 taxable_ratio=50, dividend_tax=15.4, additional_invest=None),
            # 검증 3: 과세 대상 비율 0%
            dict(financial=0, public_pension=0, property_tax_base=400_000_000, etf_yield=12,
                 taxable_ratio=0, dividend_tax=15.4, additional_invest=100_000_000),
            # 검증 2: 국민연금 2,100만 → 자격 회복 불가
            dict(financial=0, public_pension=21_000_000, property_tax_base=400_000_000, etf_yield=12,
                 taxable_ratio=100, dividend_tax=15.4, additional_invest=None),
            # 검증 2: 고재산 구간 + 다른 소득 1,200만 → 자격 회복 불가
            dict(financial=0, public_pension=12_000_000, property_tax_base=550_000_000, etf_yield=12,
                 taxable_ratio=100, dividend_tax=15.4, additional_invest=None),
            # 검증 2: 재산 9억 초과 / 사업소득 탈락
            dict(financial=0, public_pension=0, property_tax_base=950_000_000, etf_yield=12,
                 taxable_ratio=100, dividend_tax=15.4, additional_invest=None),
            dict(financial=0, public_pension=0, property_tax_base=400_000_000, etf_yield=12,
                 taxable_ratio=100, dividend_tax=15.4, additional_invest=None, business=3_000_000, registered=True),
            # 검증 2: 금융소득 초과 → 회복 가능
            dict(financial=22_000_000, public_pension=0, property_tax_base=400_000_000, etf_yield=12,
                 taxable_ratio=100, dividend_tax=15.4, additional_invest=None),
        ]
        for c in rev_cases:
            with self.subTest(reverse=c):
                js_c = {"year": 2026, "financial": c["financial"], "publicPension": c["public_pension"],
                        "property": c["property_tax_base"], "etfYield": c["etf_yield"],
                        "taxableRatio": c["taxable_ratio"], "dividendTax": c["dividend_tax"],
                        "additionalInvest": c["additional_invest"],
                        "business": c.get("business", 0), "registered": c.get("registered", False)}
                js = self.js(f"window.BlogCalc.calcFinancialReverse({json.dumps(js_c)}, window.App.rates[2026])")
                py = ph.calc_financial_reverse(
                    c["financial"], c["public_pension"], 0, c.get("business", 0), 0, c["property_tax_base"],
                    "parent", c.get("registered", False), False,
                    etf_yield_pct=c["etf_yield"], taxable_ratio_pct=c["taxable_ratio"],
                    dividend_tax_pct=c["dividend_tax"], additional_invest=c["additional_invest"],
                )
                self.assertEqual(js["limitAvailable"], py["limit_available"])
                self.assertEqual(js["unavailableCode"], py["unavailable_code"])
                self.assertEqual(js["recoveryStatus"], py["recovery_status"])
                self.assertEqual(js["recoveryLabel"], py["recovery_label"])
                self.assertEqual(js["taxableZero"], py["taxable_zero"])
                self.assertEqual(js["unlimitedTaxFree"], py["unlimited_tax_free"])
                if not py["limit_available"]:
                    self.assertIsNone(js["scenarios"])
                    self.assertIsNone(js["totalLimit"])
                    continue
                self.assertAlmostEqual(js["totalLimit"], py["total_limit"], places=4)
                self.assertAlmostEqual(js["additional"], py["additional"], places=4)
                self.assertAlmostEqual(js["excess"], py["excess"], places=4)
                for jk, pk in (("additionalInvestmentCapacity", "additional_investment_capacity"),
                               ("totalInvestmentCapacity", "total_investment_capacity"),
                               ("maxMonthlyDistribution", "max_monthly_distribution")):
                    if py[pk] is None:
                        self.assertIsNone(js[jk])
                    else:
                        self.assertAlmostEqual(js[jk], py[pk], places=2)
                self.assertAlmostEqual(js["currentMonthlyDistribution"], py["current_monthly_distribution"], places=2)
                for sc in ("max", "current"):
                    if py["scenarios"][sc] is None:
                        self.assertIsNone(js["scenarios"][sc])
                        continue
                    for jk, pk in (("monthlyGross", "monthly_gross"), ("monthlyTax", "monthly_tax"),
                                   ("monthlyTaxable", "monthly_taxable"), ("monthlyNet", "monthly_net"),
                                   ("monthlyHealth", "monthly_health"), ("annualNet", "annual_net")):
                        self.assertAlmostEqual(js["scenarios"][sc][jk], py["scenarios"][sc][pk], places=2)
                    self.assertEqual(js["scenarios"][sc]["eligible"], py["scenarios"][sc]["eligible"])
                self.assertEqual(js["scenarios"]["current"]["eligible"], py["scenarios"]["current"]["eligible"])
                if py["scenarios"]["projected"]:
                    for jk, pk in (("financialIncome", "financial_income"), ("monthlyGross", "monthly_gross"),
                                   ("monthlyTax", "monthly_tax"), ("monthlyNet", "monthly_net"),
                                   ("annualNet", "annual_net")):
                        self.assertAlmostEqual(js["scenarios"]["projected"][jk], py["scenarios"]["projected"][pk], places=2)
                    self.assertEqual(js["scenarios"]["projected"]["eligible"], py["scenarios"]["projected"]["eligible"])
                    self.assertEqual(js["scenarios"]["projected"]["recoveryStatus"], py["scenarios"]["projected"]["recovery_status"])
                else:
                    self.assertIsNone(js["scenarios"]["projected"])

    def test_other_calculators_match_python(self):
        # 연금
        js = self.js("window.BlogCalc.calcPension({year:2026, basis:'salary', income:50000000, pension:6000000, irp:3000000, isa:0}, window.App.rates[2026])")
        py = ph.calc_pension(50_000_000, "salary", 6_000_000, 3_000_000, 0)
        self.assertAlmostEqual(js["creditTotal"], py["credit_total"], places=4)
        # 커버드콜
        js = self.js("window.BlogCalc.calcCoveredCall(100000000, 500000, 0.02, 0.08, 3, 0.154, false).final.totalAssets")
        py = cc.simulate(100_000_000, 500_000, 0.02, 0.08, 3, 0.154, False)["final"]["total_assets"]
        self.assertAlmostEqual(js, py, places=4)
        # DSR
        js = self.js("window.BlogCalc.dsrScenario(50000000, 0.045, 30, 0.40, 0, 0.03, 300000000)")
        py = re_calc.dsr_scenario(50_000_000, 0.045, 30, 0.40, 0, 0.03, loan_amount=300_000_000)
        self.assertAlmostEqual(js["maxLoan"], py["max_loan"], places=2)
        self.assertAlmostEqual(js["loanCheck"]["dsrStress"], py["loan_check"]["dsr_stress"], places=8)
        # 취득세
        for args in [(800_000_000, 1, False, False, False, True), (800_000_000, 2, True, False, False, True), (800_000_000, 1, False, True, False, False), (800_000_000, 2, True, False, True, False)]:
            js = self.js(f"window.BlogCalc.calcAcq({','.join(json.dumps(a) for a in args)})")
            py = re_calc.calc_acq(*args)
            self.assertAlmostEqual(js["total"], py["total"], places=2)
            self.assertAlmostEqual(js["ratePct"], py["rate_pct"], places=6)
        # 주식
        js_args = dict(price=50000, eps=4000, bps=30000, roe=None, netIncome=None, sharesOutstanding=None,
                       epsGrowth=None, targetPer=12, targetPbr=1.5, requiredReturn=0.08, margin=0.2,
                       dps=1200, payoutRatio=None)
        js = self.js(f"window.BlogCalc.calcStockValuation({json.dumps(js_args)})")
        py_args = dict(price=50000, eps=4000, bps=30000, roe=None, net_income=None, shares_outstanding=None,
                       eps_growth=None, target_per=12, target_pbr=1.5, required_return=0.08, margin=0.2,
                       dps=1200, payout_ratio=None, dividend_growth=0.0, price_growth=0.0, years=10,
                       shares_held=100.0, tax_rate=0.154, reinvest="off")
        py = sv.calc_valuation(type("Args", (), py_args)())
        self.assertAlmostEqual(js["composite"]["fairAvg"], py["composite"]["fair_avg"], places=4)
        self.assertAlmostEqual(js["composite"]["low"], py["composite"]["low"], places=4)
        self.assertAlmostEqual(js["composite"]["high"], py["composite"]["high"], places=4)
        js_sim = self.js("window.BlogCalc.simulateDividends(50000, 1200, 0.05, 0.03, 3, 0.154, 100, false).final.totalAssets")
        py_sim = sv.simulate_dividends(50_000, 1200, 0.05, 0.03, 3, 0.154, 100, False)["final"]["total_assets"]
        self.assertAlmostEqual(js_sim, py_sim, places=4)

    def test_pension_isa_prior_used_2027(self):
        # 2027년 귀속부터 ISA 전환 추가공제 한도 = min(전환금액×10%, max(0, 300만원 − 직전 2개 과세기간 적용액 합계))
        # 소득세법 제59조의3 제4항 제2호(법률 제22151호, 부칙 제10조 제2항: 2027-01-01 이후 연금계좌 납입분부터)
        cases = [("0", "1980000"), ("100", "1815000"), ("200", "1650000"), ("280", "1518000"),
                 ("300", "1485000"), ("350", "1485000"), ("", "1980000"), ("100만원", "1815000")]
        for prior_txt, credit in cases:
            with self.subTest(prior=prior_txt):
                self.setv("h-year", "2027")
                self.setv("p-income", "5,000만원"); self.setv("p-pension", "600만원")
                self.setv("p-irp", "300만원"); self.setv("p-isa", "3000만원"); self.setv("p-isa-prev", prior_txt)
                html = self.render("pension", "p-result")
                plain = html.replace(",", "")
                self.assertIn(credit, plain)
                self.assertIn("잔여 한도", html)
                self.assertNotIn("NaN", html)
                self.assertFalse(bool(self.ctx.eval("document.getElementById('p-isa-prev-wrap').hidden")))
                self.assertTrue(bool(self.ctx.eval("document.getElementById('p-error').hidden")))
        # 2026년은 기존 산식 유지(직전 사용액 무시)·입력 칸 숨김
        self.setv("h-year", "2026"); self.setv("p-isa-prev", "100")
        html = self.render("pension", "p-result")
        self.assertIn("1980000", html.replace(",", ""))
        self.assertTrue(bool(self.ctx.eval("document.getElementById('p-isa-prev-wrap').hidden")))
        # 음수·잘못된 입력은 차단
        self.setv("h-year", "2027"); self.setv("p-isa-prev", "-100")
        self.render("pension", "p-result")
        self.assertFalse(bool(self.ctx.eval("document.getElementById('p-error').hidden")))
        self.setv("p-isa-prev", "abc")
        self.render("pension", "p-result")
        self.assertFalse(bool(self.ctx.eval("document.getElementById('p-error').hidden")))
        # 원복
        self.setv("p-isa-prev", "0"); self.setv("p-isa", "0"); self.setv("h-year", "2026")
        self.render("pension", "p-result")
        self.assertEqual(self.js("__errors"), [])

    def test_renderers_default_outputs(self):
        checks = [
            ("coveredcall", "cc-result", ["hero-result", "<details"]),
            ("health", "h-result", ["피부양자 자격 판정", "금융소득 한도", "총 허용 한도", "현재 금융소득", "추가 가능 금액", "초과 금액", "지역가입자 전환 시 예상"]),
            ("couple", "c-result", ["부부 피부양자 판정", "부부 모두 유지", "동일 세대 지역가입자", "시행규칙 별표 1의2 제1호 라목"]),
            ("reverse", "rv-result", ["피부양자 유지 가능 금융소득", "추가 투자 가능 금액", "월 분배금 허용 범위", "실질 현금흐름", "계산식"]),
            ("pension", "p-result", ["연금계좌 세액공제", "합계 세액공제", "<details"]),
            ("dsr", "d-result", ["최대 대출 가능 금액", "<details"]),
            ("acquisition", "a-result", ["예상 취득세 합계", "<details"]),
            ("stock", "s-result", ["종합 적정주가 범위", "배당 성장·재투자 시뮬레이션", "<details"]),
        ]
        for name, out_id, needles in checks:
            with self.subTest(module=name):
                html = self.render(name, out_id)
                self.assertGreater(len(html), 1000)
                for needle in needles:
                    self.assertIn(needle, html)
                for bad in ("NaN", "undefined", "Infinity"):
                    self.assertNotIn(bad, html)
        self.assertEqual(self.js("__errors"), [])

    def test_renderers_required_examples(self):
        # 검증 예시 ①: 국민연금 600만 + 금융 1,200만 → 총 허용 1,400만, 추가 200만, 초과 0
        self.setv("h-fin", "1200만원"); self.setv("h-public", "600만원"); self.setv("h-property", "4억"); self.setv("h-relation", "parent")
        html = self.render("health", "h-result")
        for s in ("14,000,000", "12,000,000", "2,000,000", "233,900", "30,730", "264,630"):
            # QuickJS에는 Intl 로캘 포맷이 없어 콤마 없이 나올 수 있으므로 숫자만 제거해 확인
            self.assertIn(s.replace(",", ""), html.replace(",", ""))
        # 검증 예시 ②: 연금 1,800만 + 금융 900만 + 보수적 합산 → 총 허용 200만, 초과 700만
        self.setv("h-fin", "900만원"); self.setv("h-public", "1800만원"); self.setc("h-include-fun", True)
        html = self.render("health", "h-result")
        for s in ("2,000,000", "7,000,000", "284,970"):
            self.assertIn(s.replace(",", ""), html.replace(",", ""))
        self.assertIn("탈락", html)
        # 사업소득 요건 미충족 → 금융소득 허용 한도 미표시
        self.setc("h-include-fun", False); self.setv("h-fin", "600만원"); self.setv("h-public", "0")
        self.setv("h-business", "300만원"); self.setc("h-registered", True)
        html = self.render("health", "h-result")
        self.assertIn("사업소득 요건을 충족하지 못해 금융소득 허용 한도를 산정할 수 없습니다", html)
        self.assertIn("자격 회복 불가", html)
        self.assertNotIn("총 허용 한도", html)
        # 부부 동반 탈락
        self.setv("hc-public", "600만원"); self.setv("hc-property", "3억")
        self.setv("hs-public", "2100만원"); self.setv("hs-property", "2억")
        html = self.render("couple", "c-result")
        for s in ("272,650", "240,990", "31,660"):
            self.assertIn(s.replace(",", ""), html.replace(",", ""))
        self.assertIn("부부 동반 탈락", html)

    def test_renderers_second_review_cases(self):
        # ── 금융소득 역산: 검증 1 (투자금 1억·분배율 12%·과세 50%·세율 15.4%) ──
        self.setv("rv-fin", "0"); self.setv("rv-public", "0"); self.setv("rv-property", "4억")
        self.setv("rv-business", "0"); self.setv("rv-other", "0"); self.setv("rv-relation", "parent")
        self.setv("rv-yield", "12"); self.setv("rv-taxable", "50"); self.setv("rv-tax", "15.4")
        self.setv("rv-add", "1억")
        self.setc("rv-registered", False); self.setc("rv-rental", False); self.setc("rv-include-fun", False)
        html = self.render("reverse", "rv-result")
        plain = html.replace(",", "")
        for s in ("1,000,000", "77,000", "923,000", "11,076,000"):
            self.assertIn(s.replace(",", ""), plain)
        for bad in ("NaN", "undefined", "Infinity"):
            self.assertNotIn(bad, html)

        # ── 검증 3: 기존 금융소득 연 600만(예금이자) + 과세비율 50% → 현재 월 이자 500,000 유지 ──
        self.setv("rv-add", ""); self.setv("rv-fin", "600만원")
        html = self.render("reverse", "rv-result")
        plain = html.replace(",", "")
        self.assertIn("500000", plain)
        self.assertIn("77,000".replace(",", ""), plain)
        self.assertIn("423000", plain)  # 500,000 − 77,000: 기존 예금이자를 ETF로 환산해 부풀리지 않음

        # ── 검증 3: 과세 대상 비율 0% → 안전 표시(제한 없음) ──
        self.setv("rv-fin", "0"); self.setv("rv-taxable", "0"); self.setv("rv-add", "1억")
        html = self.render("reverse", "rv-result")
        self.assertIn("제한 없음", html)
        self.assertIn("과세 대상 분배금 비율 0%", html)
        plain = html.replace(",", "")
        self.assertIn("1000000", plain)
        for bad in ("NaN", "undefined", "Infinity"):
            self.assertNotIn(bad, html)

        # ── 검증 2: 국민연금 2,100만·금융소득 0 → 자격 회복 불가(잘못된 회복 문구 없음) ──
        self.setv("rv-fin", "0"); self.setv("rv-taxable", "100"); self.setv("rv-add", "")
        self.setv("rv-public", "2100만원")
        html = self.render("reverse", "rv-result")
        self.assertIn("자격 회복 불가", html)
        self.assertIn("산정 불가", html)
        self.assertIn("다른 소득", html)
        self.assertNotIn("줄이면 자격을 회복할 수 있습니다", html)
        self.assertNotIn("0원을 줄이면", html)
        self.assertNotIn("총 허용 한도", html)
        for bad in ("NaN", "undefined", "Infinity"):
            self.assertNotIn(bad, html)

        # ── 검증 2: 고재산 구간(5.5억) + 다른 소득 1,200만 → 자격 회복 불가 ──
        self.setv("rv-public", "1200만원"); self.setv("rv-property", "5.5억")
        html = self.render("reverse", "rv-result")
        self.assertIn("자격 회복 불가", html)
        self.assertIn("고재산 구간", html)
        self.assertNotIn("줄이면 자격을 회복할 수 있습니다", html)

        # ── 검증 2: 금융소득 초과(2,200만) → 탈락(금융소득 조정 회복 가능) ──
        self.setv("rv-public", "0"); self.setv("rv-property", "4억"); self.setv("rv-fin", "2200만원")
        html = self.render("reverse", "rv-result")
        self.assertIn("탈락(금융소득 조정 회복 가능)", html)
        self.assertIn("2000000", html.replace(",", ""))
        self.assertIn("회복할 수 있습니다", html)

        # ── 개인 건강보험: 국민연금 2,100만 → 금융소득 허용 한도 산정 불가 ──
        self.setv("h-fin", "0"); self.setv("h-public", "2100만원"); self.setv("h-property", "4억")
        self.setv("h-business", "0"); self.setv("h-relation", "parent")
        self.setc("h-registered", False); self.setc("h-rental", False); self.setc("h-include-fun", False)
        html = self.render("health", "h-result")
        self.assertIn("금융소득 허용 한도 산정 불가", html)
        self.assertIn("자격 회복 불가", html)
        self.assertNotIn("총 허용 한도", html)
        for bad in ("NaN", "undefined", "Infinity"):
            self.assertNotIn(bad, html)

        # ── 장기요양보험료: 법정 반올림 비율 13.14% (0.9448% ÷ 7.19%) → 94,470 (1~10월 종전 비율 94,480) ──
        self.setv("h-year", "2026")
        self.setv("h-fin", "12000만원"); self.setv("h-public", "0"); self.setv("h-property", "0")
        self.setv("h-business", "0"); self.setc("h-registered", False)
        html = self.render("health", "h-result")
        plain = html.replace(",", "")
        self.assertIn("719000", plain)
        self.assertIn("94470", plain)
        self.assertIn("94480", plain)  # 2026년 1~10월 종전 비율(실제 12개월 납부 예상 안내)
        self.assertIn("13.14%", html)
        self.assertIn("0.9448%", html)
        self.assertIn("7.19%", html)
        self.assertIn("2026년 11월분부터", html)
        self.assertIn("9761640", plain)  # 연간 합계 (월×12 단순 환산)
        self.assertIn("9761740", plain)  # 2026년 실제 12개월 납부 예상
        # 2027년: 13.90% (0.9994% ÷ 7.19%) → 719,000 × 0.1390 = 99,940
        self.setv("h-year", "2027")
        html27 = self.render("health", "h-result")
        plain27 = html27.replace(",", "")
        self.assertIn("99940", plain27)
        self.assertIn("13.90%", html27)
        self.assertNotIn("실제 12개월", html27)  # 2027년은 전 기간 반올림 비율
        self.setv("h-year", "2026")
        self.assertEqual(self.js("__errors"), [])

    def test_2027_health_cap_year_switch_render(self):
        # 2027년 확정 기준(보건복지부고시 제2026-280호·대통령령 제37003호)이 실제 렌더·연도 전환에 반영되는지 확인
        ids = ["h-year", "h-relation", "h-fin", "h-public", "h-earned", "h-business", "h-other", "h-property",
               "h-registered", "h-rental", "h-include-fun", "h-disabled", "h-veteran"]
        for pre in ("hc", "hs"):
            ids += [pre + s for s in ("-fin", "-public", "-earned", "-business", "-other", "-property",
                                      "-registered", "-rental", "-disabled", "-veteran")]
        ids += ["hc-conservative", "rv-fin", "rv-public", "rv-property", "rv-business", "rv-other",
                "rv-relation", "rv-yield", "rv-taxable", "rv-tax", "rv-add", "rv-registered", "rv-rental", "rv-include-fun"]
        saved = {i: (self.js("document.getElementById(" + json.dumps(i) + ").value"),
                     self.js("document.getElementById(" + json.dumps(i) + ").checked")) for i in ids}
        try:
            self.setv("h-relation", "parent")
            self.setv("h-fin", "8억"); self.setv("h-public", "0"); self.setv("h-earned", "0")
            self.setv("h-business", "0"); self.setv("h-other", "0"); self.setv("h-property", "0")
            self.setc("h-registered", False); self.setc("h-rental", False); self.setc("h-include-fun", False)
            self.setc("h-disabled", False); self.setc("h-veteran", False)
            self.setv("h-year", "2027")
            html27 = self.render("health", "h-result")
            plain27 = html27.replace(",", "")
            self.assertIn("4715790", plain27)
            self.assertIn("655490", plain27)
            self.assertIn("5371280", plain27)
            self.assertIn("보건복지부고시 제2026-280호", html27)
            self.assertIn("대통령령 제37003호", html27)
            self.assertIn("2026-12-31", html27)
            self.assertNotIn("4,591,740", html27)
            self.assertNotIn("공포 전", html27)
            self.assertNotIn("고시 미발표", html27)
            # 2026년으로 전환하면 기존 표시·계산 그대로(회귀 없음)
            self.setv("h-year", "2026")
            html26 = self.render("health", "h-result")
            plain26 = html26.replace(",", "")
            self.assertIn("4591740", plain26)
            self.assertIn("5195090", plain26)
            self.assertIn("4,591,740", html26)
            self.assertNotIn("4,715,790", html26)
            for bad in ("NaN", "undefined", "Infinity"):
                self.assertNotIn(bad, html27)
                self.assertNotIn(bad, html26)

            # 부부 합산 세대: 2027년 상한 4,715,790 적용
            self.setv("h-year", "2027")
            for pre in ("hc", "hs"):
                self.setv(pre + "-fin", "4억"); self.setv(pre + "-public", "0"); self.setv(pre + "-earned", "0")
                self.setv(pre + "-business", "0"); self.setv(pre + "-other", "0"); self.setv(pre + "-property", "0")
                self.setc(pre + "-registered", False); self.setc(pre + "-rental", False)
                self.setc(pre + "-disabled", False); self.setc(pre + "-veteran", False)
            self.setc("hc-conservative", False)
            html_c = self.render("couple", "c-result")
            plain_c = html_c.replace(",", "")
            self.assertIn("4715790", plain_c)
            self.assertIn("655490", plain_c)
            self.assertIn("5371280", plain_c)
            for bad in ("NaN", "undefined", "Infinity"):
                self.assertNotIn(bad, html_c)

            # 금융소득 역산: 2027년 상한이 건보료 차감 시나리오에 반영
            self.setv("rv-fin", "8억"); self.setv("rv-public", "0"); self.setv("rv-property", "0")
            self.setv("rv-business", "0"); self.setv("rv-other", "0"); self.setv("rv-relation", "parent")
            self.setv("rv-yield", "12"); self.setv("rv-taxable", "100"); self.setv("rv-tax", "15.4")
            self.setv("rv-add", "")
            self.setc("rv-registered", False); self.setc("rv-rental", False); self.setc("rv-include-fun", False)
            html_r = self.render("reverse", "rv-result")
            plain_r = html_r.replace(",", "")
            self.assertIn("4715790", plain_r)
            self.assertIn("5371280", plain_r)
            for bad in ("NaN", "undefined", "Infinity"):
                self.assertNotIn(bad, html_r)
            self.assertEqual(self.js("__errors"), [])
        finally:
            # 공유 컨텍스트 오염 방지: 이후 테스트를 위해 기본 입력값 복원
            for i, (v, c) in saved.items():
                self.setv(i, v); self.setc(i, c)

    # ── 스트레스 DSR: 5년 미만 혼합·주기형 + 음수 가산금리 (GPT-20261225-091355) ──
    def _dsr_set(self, region, rate_type, fixed, stress="", loan=""):
        self.setv("d-income", "6,000만원"); self.setv("d-rate", "4.5"); self.setv("d-years", "30")
        self.setv("d-limit", "40"); self.setv("d-existing", "0"); self.setv("d-loan", loan)
        self.setv("d-region", region); self.setv("d-type", rate_type)
        self.setv("d-fixed", str(fixed)); self.setv("d-stress", stress)
        return self.render("dsr", "d-result")

    def _dsr_reset(self):
        self.setv("d-income", "6,000만원"); self.setv("d-rate", "4.5"); self.setv("d-years", "30")
        self.setv("d-limit", "40"); self.setv("d-existing", "0"); self.setv("d-loan", "")
        self.setv("d-region", "none"); self.setv("d-type", "variable")
        self.setv("d-fixed", "5"); self.setv("d-stress", "")

    def test_dsr_under_five_years_ratio_parity(self):
        # 금융위원회 2026-12-10 표2: 혼합형·주기형 5년 미만은 변동형과 같은 기본 적용비율 100%
        cases = [
            ("metro", "periodic", 4, 0.03, 286_035_255),
            ("metro", "mixed", 4, 0.03, 286_035_255),
            ("metro", "periodic", 5, 0.012, 344_589_684),
            ("metro", "mixed", 5, 0.024, 303_674_400),
            ("local", "periodic", 4, 0.0075, 362_185_185),
            ("local", "mixed", 4, 0.0075, 362_185_185),
            ("local", "periodic", 5, 0.00225, 384_510_746),
            ("local", "mixed", 5, 0.0045, 374_693_222),
        ]
        for region, rtype, fixed, exp_addon, exp_loan in cases:
            with self.subTest(region=region, rtype=rtype, fixed=fixed):
                js_addon = self.js(
                    f"window.BlogCalc.stressAddon({json.dumps(region)}, {json.dumps(rtype)}, {fixed}, 30, null, null)")
                py_addon = re_calc.stress_addon(region, rtype, fixed, 30)
                self.assertAlmostEqual(js_addon, exp_addon, places=10)
                self.assertAlmostEqual(js_addon, py_addon, places=10)
                js_loan = self.js(
                    f"window.BlogCalc.dsrScenario(60000000, 0.045, 30, 0.40, 0, {js_addon}, null).maxLoan")
                py_loan = re_calc.dsr_scenario(60_000_000, 0.045, 30, 0.40, 0, py_addon)["max_loan"]
                self.assertAlmostEqual(js_loan, py_loan, places=2)
                self.assertAlmostEqual(js_loan, exp_loan, delta=1)
                html = self._dsr_set(region, rtype, fixed)
                self.assertTrue(bool(self.ctx.eval("document.getElementById('d-error').hidden")))
                plain = html.replace(",", "")
                # QuickJS에는 Intl 옵션이 없어 끝자리 0이 생략될 수 있음(예: 3.00 → 3)
                pct_s = f"{exp_addon * 100:.2f}".rstrip("0").rstrip(".")
                self.assertRegex(plain, r"\+" + re.escape(pct_s) + r"0*%p")
                self.assertIn(str(exp_loan), plain)
                for bad in ("NaN", "undefined", "Infinity"):
                    self.assertNotIn(bad, html)
        self._dsr_reset()

    def test_dsr_maturity_share_and_edge_parity(self):
        expected = {
            ("metro", "mixed"): {0: 0.03, 4: 0.03, 5: 0.024, 8: 0.024, 9: 0.018, 14: 0.018,
                                  15: 0.012, 20: 0.012, 21: 0.0, 29: 0.0, 30: 0.0, 35: 0.0},
            ("metro", "periodic"): {0: 0.03, 4: 0.03, 5: 0.012, 8: 0.012, 9: 0.009, 14: 0.009,
                                      15: 0.006, 20: 0.006, 21: 0.0, 30: 0.0, 35: 0.0},
            ("local", "mixed"): {0: 0.0075, 4: 0.0075, 5: 0.0045, 9: 0.003, 15: 0.0015, 21: 0.0, 30: 0.0},
            ("local", "periodic"): {0: 0.0075, 4: 0.0075, 5: 0.00225, 9: 0.0015, 15: 0.00075,
                                      21: 0.0, 30: 0.0},
            ("metro", "variable"): {0: 0.03, 5: 0.03, 30: 0.03},
            ("local", "variable"): {0: 0.0075, 5: 0.0075},
            ("metro", "fixed"): {0: 0.0, 4: 0.0, 30: 0.0},
            ("local", "fixed"): {0: 0.0, 30: 0.0},
        }
        for (region, rtype), row in expected.items():
            for fixed, exp in row.items():
                with self.subTest(region=region, rtype=rtype, fixed=fixed):
                    js_addon = self.js(
                        f"window.BlogCalc.stressAddon({json.dumps(region)}, {json.dumps(rtype)}, {fixed}, 30, null, null)")
                    py_addon = re_calc.stress_addon(region, rtype, fixed, 30)
                    self.assertAlmostEqual(js_addon, exp, places=10)
                    self.assertAlmostEqual(py_addon, exp, places=10)
        # 스트레스 미적용·만기 5년 미만 경계(고정주기 < 5년은 기본비율)
        self.assertEqual(self.js("window.BlogCalc.stressAddon('none', 'periodic', 4, 30, null, null)"), 0)
        self.assertAlmostEqual(self.js("window.BlogCalc.stressAddon('metro', 'mixed', 4, 4, null, null)"), 0.03)
        self.assertAlmostEqual(re_calc.stress_addon("metro", "mixed", 4, 4), 0.03)
        # 코어도 비정상 값 거부(JS NaN / Python ValueError)
        for expr in [
            "window.BlogCalc.stressAddon('metro', 'periodic', 4, 30, -0.01, null)",
            "window.BlogCalc.stressAddon('metro', 'periodic', 4, 30, -1, null)",
            "window.BlogCalc.stressAddon('metro', 'periodic', 4, 30, NaN, null)",
            "window.BlogCalc.stressAddon('seoul', 'periodic', 4, 30, null, null)",
            "window.BlogCalc.stressAddon('metro', 'balloon', 4, 30, null, null)",
            "window.BlogCalc.stressAddon('metro', 'mixed', -1, 30, null, null)",
            "window.BlogCalc.stressAddon('metro', 'mixed', 4.5, 30, null, null)",
            "window.BlogCalc.stressAddon('metro', 'mixed', 4, 0, null, null)",
        ]:
            with self.subTest(expr=expr):
                self.assertTrue(self.js(f"Number.isNaN({expr})"))
        self._dsr_reset()

    def test_dsr_manual_override_negative_and_zero(self):
        # 먼저 정상 결과를 만들어 둔 뒤 음수 입력 → 오류 + 이전 결과 숨김
        self._dsr_set("metro", "periodic", 5, loan="4.2억")
        self.assertGreater(len(self.ctx.eval("document.getElementById('d-result').innerHTML")), 1000)
        for bad in ("-1", "-0.5", "-0.01"):
            with self.subTest(stress=bad):
                html = self._dsr_set("metro", "periodic", 4, stress=bad, loan="4.2억")
                self.assertEqual(html, "")
                self.assertFalse(bool(self.ctx.eval("document.getElementById('d-error').hidden")))
                err = self.ctx.eval("document.getElementById('d-error').textContent")
                self.assertIn("0 이상", err)
                self.assertNotIn("직접 지정", html)
        # 명시적 0: 자동 계산이 아니라 수동 0%p(심사금리 = 약정 4.5%) + 가정 시뮬레이션 표시
        html0 = self._dsr_set("metro", "periodic", 4, stress="0")
        plain0 = html0.replace(",", "")
        self.assertRegex(plain0, r"스트레스 금리 직접 지정 \+00*%p")
        self.assertRegex(plain0, r"심사금리 4\.50*%")
        self.assertIn("가정 시뮬레이션", html0)
        self.assertNotIn("→ 스트레스 +3", plain0)  # 자동 계산(+3%p)이 아니라 수동 0%p
        # blank: 지역·유형 자동 계산(+3.00%p, 심사금리 7.50%)
        htmlb = self._dsr_set("metro", "periodic", 4, stress="")
        plainb = htmlb.replace(",", "")
        self.assertRegex(plainb, r"\+30*%p")
        self.assertRegex(plainb, r"심사금리 7\.50*%")
        self.assertNotIn("가정 시뮬레이션", htmlb)
        # 양수 직접 지정: 가정 시뮬레이션 문구 유지
        htmlp = self._dsr_set("metro", "periodic", 4, stress="1.8")
        self.assertRegex(htmlp.replace(",", ""), r"심사금리 6\.30*%")
        self.assertIn("가정 시뮬레이션", htmlp)
        # 숫자가 아닌 입력은 기존 메시지
        htmlx = self._dsr_set("metro", "periodic", 4, stress="abc")
        self.assertEqual(htmlx, "")
        self.assertIn("숫자로 입력", self.ctx.eval("document.getElementById('d-error').textContent"))
        self._dsr_reset()

    def test_dsr_verdict_wording_and_limits(self):
        # 4.2억 · 수동 0%p → 심사 DSR 42.56% > 40%: "초과" 표시, 대출 불가 단정 금지
        html_over = self._dsr_set("metro", "periodic", 4, stress="0", loan="4.2억")
        self.assertIn("입력한 DSR 기준 초과", html_over)
        self.assertIn("DSR 기준 초과", html_over)
        self.assertIn("LTV", html_over)
        self.assertIn("은행", html_over)
        self.assertNotIn("한도 초과(불가)", html_over)
        self.assertNotIn("한도 이내(가능)", html_over)
        self.assertNotIn("대출 불가", html_over)
        self.assertNotIn("한도 초과 — 대출 불가", html_over)
        # 3억 · 자동(주기형 4년 → +3.00%p): 심사 DSR 40% 이내 → "이내" 표시
        html_in = self._dsr_set("metro", "periodic", 4, loan="2.8억")
        self.assertIn("입력한 DSR 기준 이내", html_in)
        self.assertIn("DSR 기준 이내", html_in)
        self.assertNotIn("한도 이내(가능)", html_in)
        self.assertNotIn("한도 이내 — 대출 가능", html_in)
        self.assertNotIn("한도 이내(가능)", html_in)
        # 기준·출처에 5년 미만 규칙과 2027 고시 미확정 안내 유지
        self.assertIn("5년 미만", html_in)
        self.assertIn("2026년 12월 말 은행연합회 고시 예정", html_in)
        self._dsr_reset()

    def test_dsr_cache_version_bumped(self):
        with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
            idx = f.read()
        self.assertIn('<script src="dsr.js?v=20261225a"></script>', idx)
        self.assertIn('<input id="d-stress" type="number" inputmode="decimal" step="any" min="0"', idx)

    def _acq_set(self, price="8억", homes="1", adjust=True, corporate=False, temp2=False, over85=False):
        self.setv("a-price", price); self.setv("a-homes", homes)
        self.setc("a-adjust", adjust); self.setc("a-corporate", corporate)
        self.setc("a-temp2", temp2); self.setc("a-over85", over85)
        return self.render("acquisition", "a-result")

    def test_acquisition_temporary2_guidance_and_amounts(self):
        # 동일 가상 입력: 8억원·개인·취득 후 2주택·조정대상지역·전용 85㎡ 이하
        # 일시적 2주택 체크 전(요건 미충족 가정): 조정대상 2주택 중과 8% → 67,200,000원(가산세 제외)
        html_no = self._acq_set(temp2=False)
        plain_no = html_no.replace(",", "")
        self.assertIn('<div class="hr-value">6720만원</div>', html_no)
        self.assertIn("67200000", plain_no)
        self.assertNotIn("일시적 2주택 적용 안내", html_no)
        # 일시적 2주택 체크(요건 충족 가정): 표준세율 2.3333% → 20,533,040원
        html_ok = self._acq_set(temp2=True)
        plain_ok = html_ok.replace(",", "")
        self.assertIn('<div class="hr-value">2053.3만원</div>', html_ok)
        self.assertIn("20533040", plain_ok)
        self.assertIn("일시적 2주택 적용 안내", html_ok)
        for needle in ("요건 충족 가정", "추징", "가산세", "원칙 3년", "2026년 10월 1일",
                       "2026년 8월 26일 이전", "계약금을 지급", "증명서류", "경과규정",
                       "관할 지자체", "lsRvsDocInfoR.do?chrClsCd=010202&amp;lsiSeq=290815"):
            self.assertIn(needle, html_ok)
        for bad in ("NaN", "undefined", "Infinity"):
            self.assertNotIn(bad, html_ok)
        # 일시적 2주택은 취득 후 2주택(개인)에만 적용 — 3주택이면 세율 미반영 안내
        html_3 = self._acq_set(homes="2", temp2=True)
        self.assertIn("현재 조건(3주택)에는 세율에 반영되지 않았습니다", html_3)
        # 기본 상태 복원 (다른 테스트의 기본 렌더에 영향 없도록)
        self._acq_set(homes="0", adjust=False, temp2=False, over85=False)

    def test_acquisition_guidance_pages_and_cache_version(self):
        with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
            idx = f.read()
        with open(os.path.join(ROOT, "acquisition.html"), encoding="utf-8") as f:
            guide = f.read()
        self.assertIn('<script src="acquisition.js?v=20261226a"></script>', idx)
        self.assertIn("일시적 2주택 (요건 충족 가정)", idx)
        needles = ("요건 충족", "추징", "가산세", "원칙 3년", "2년", "2026년 10월 1일",
                   "2026년 8월 26일 이전", "계약금을 지급", "증명서류", "경과규정", "관할 지자체",
                   "lsRvsDocInfoR.do?chrClsCd=010202&amp;lsiSeq=290815")
        for needle in needles:
            with self.subTest(page="index.html", needle=needle):
                self.assertIn(needle, idx)
            with self.subTest(page="acquisition.html", needle=needle):
                self.assertIn(needle, guide)
        # 광고 스크립트·기존 화면 링크 유지
        self.assertEqual(idx.count("ca-pub-7283686732766955"), 1)
        self.assertEqual(guide.count("ca-pub-7283686732766955"), 1)
        self.assertIn("index.html?tab=dsr&amp;sub=acq", guide)


if __name__ == "__main__":
    unittest.main()
