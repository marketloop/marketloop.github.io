"""Run python3 build_catalog.py after editing catalog.json. No dependencies."""
import json, re
from html import escape
from pathlib import Path

groups = json.loads(Path('catalog.json').read_text())
items = {i['id']: i for g in groups for i in g['items']}
assert len(items) == sum(len(g['items']) for g in groups)
for key, item in items.items():
    assert re.fullmatch('[a-z0-9-]+', key) and Path(key+'.html').is_file()
    assert len(set(item['related'])) == 2 and key not in item['related']
    assert set(item['related']) <= items.keys()

def link(key):
    item = items[key]
    return f'<a href="{key}.html" data-words="{escape(item["keywords"])}">{escape(item["title"])}</a>'

def related(key, mode=''):
    attr = f' data-plan="{mode}" hidden' if mode else ''
    return f'<aside class="next-tools"{attr}><strong>함께 계산해 보세요</strong><div>' + ''.join(map(link, items[key]['related'])) + '</div></aside>'

colors = ['#e2f5ef','#e6efff','#f1edff','#fff1dc','#ffebeb','#e1f4fb']
cards, sections = [], []
for n, g in enumerate(groups):
    title = escape(g['name'])
    anchor = 'topic-'+g['items'][0]['id']
    cards.append(f'<a href="#{anchor}" style="--tint:{colors[n%len(colors)]}"><img src="{escape(g["icon"])}.svg" alt=""><small>{len(g["items"])}개 ↗</small><b>{title}</b><span>{escape(g["question"])}</span></a>')
    rows = ''.join(link(i['id']) for i in g['items'])
    sections.append(f'<section class="choices" id="{anchor}"><h2 tabindex="-1">{title}</h2><div>{rows}</div></section>')

def finder(home):
    title = '무엇을 계산해 볼까요?' if home else f'전체 금융 계산기 {len(items)}종'
    topics = '<div class="topics">'+'\n'.join(cards)+'</div>' if home else ''
    more = f'<a href="calculators.html">전체 {len(items)}종 보기 →</a>' if home else ''
    return f"""<main class="finder">
<div class="topline"><a href="./">상한가와 무한루프</a>{more}</div>
<h1>{title}</h1>
<input type="search" aria-label="계산기 검색" placeholder="건보료, 월배당, 주담대 검색" autocomplete="off">
<p role="status"></p>
<button class="reset" type="button" hidden>← 처음으로</button>
{topics}
{chr(10).join(sections)}
</main>"""

def update(name, blocks):
    path = Path(name+'.html')
    s = path.read_text()
    for label, value in blocks.items():
        start, end = '<!-- catalog:'+label+' -->', '<!-- /catalog:'+label+' -->'
        before, body = s.split(start)
        _, after = body.split(end)
        s = before+start+'\n'+value+'\n'+end+after
    path.write_text(s)

tabs = 'covered-call health couple reverse pension-credit dsr acquisition valuation'.split()
update('index', dict(home=finder(True), **{k:related(k) for k in tabs}))
update('calculators', {'all':finder(False)})
plans = dict(retire='retirement',pension='national-pension',tax='income-tax',isa='isa',hug='hug',loan='repay')
update('plan', {'plan':'\n'.join(related(k,m) for m,k in plans.items())})
for key in items:
    path = Path(key+'.html')
    s = path.read_text()
    if '<!-- catalog:links -->' not in s:
        marker = '</iframe>' if '</iframe>' in s else '</dl>'
        assert marker in s
        s = s.replace('</head>', '<link rel="stylesheet" href="catalog.css"></head>')
        path.write_text(s.replace(marker, marker+'<!-- catalog:links --><!-- /catalog:links -->',1))
    update(key, {'links':related(key)})
