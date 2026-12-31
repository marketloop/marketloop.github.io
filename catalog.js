// Filter the pre-rendered directory locally. Never put search terms in the URL.
(() => {
  const root = document.querySelector('.finder');
  if (!root || document.documentElement.classList.contains('tool-view')) return;
  const search = root.querySelector('input');
  const status = root.querySelector('[role=status]');
  const cards = root.querySelector('.topics');
  const groups = [...root.querySelectorAll('.choices')];
  const clean = s => s.toLowerCase().replace(/[\s·-]/g, '');
  function refresh() {
    const terms = search.value.trim().split(/\s+/).map(clean).filter(Boolean);
    const selected = cards && !terms.length && groups.find(g => '#'+g.id === location.hash);
    if (cards) cards.hidden = !!selected || !!terms.length;
    let count = 0;
    for (const group of groups) {
      let matches = 0;
      for (const link of group.querySelectorAll('a')) {
        const haystack = clean(link.textContent+' '+link.dataset.words+' '+group.querySelector('h2').textContent);
        link.hidden = !terms.every(term => haystack.includes(term));
        if (!link.hidden) matches++;
      }
      group.hidden = !matches || (cards && !terms.length && selected !== group);
      if (!group.hidden) count += matches;
    }
    root.querySelector('.reset').hidden = !terms.length && !selected;
    status.textContent = !terms.length ? '' : count ? '검색 결과 '+count+'개' : '일치하는 계산기가 없습니다. 건보료, 연금, 배당 등으로 검색해 보세요.';
  }
  root.querySelector('.reset').onclick = () => {
    search.value = '';
    if (cards) history.replaceState(null, '', location.pathname + location.search);
    refresh();
    search.focus();
  };
  search.addEventListener('input', refresh);
  window.addEventListener('pageshow', refresh);
  window.addEventListener('hashchange', () => {
    search.value = '';
    refresh();
    const target = document.getElementById(location.hash.slice(1));
    (target?.matches('.directory h2') ? target : root.querySelector('.choices:not([hidden]) h2'))?.focus();
  });
  refresh();
})();
