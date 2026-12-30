// 玩家端：單位與陣營（合併單位圖鑑＋陣營規則）。一層層點進去：
// #/browse                     系列
// #/browse/系列                 陣營
// #/browse/系列/陣營            子陣營（陣營沒有子陣營 → 直接到目錄）
// #/browse/系列/陣營/子陣營      目錄：單位、陣營規則、戰術技能（子陣營「_」＝陣營共用）
// #/browse/系列/陣營/子陣營/units｜abilities｜tactics｜spells
(function () {
  'use strict';
  const api = window.__playerAPI;
  const { el } = api;
  const $ = (id) => document.getElementById(id);
  const AR = () => window.TaktikRules;
  const SHARED = '_';
  const zh = (a, b) => a.localeCompare(b, 'zh-Hant');
  const uniq = (a) => [...new Set(a.filter(Boolean))].sort(zh);
  const enc = (parts) => '#/browse' + parts.map((x) => '/' + encodeURIComponent(x)).join('');
  const subLabel = (sf) => (sf === SHARED ? '陣營共用' : sf);
  const rules = () => (AR() ? AR().items() : []);
  const ruleLabel = (r) => (!r.faction ? (r.series ? `${r.series}通用規則` : '通用戰術') : r.subfaction || `${r.faction}（陣營共用）`);

  // ---------- 資料：從單位資料夾和陣營規則一起長出來 ----------
  const seriesList = () => uniq([...api.units.map((u) => u.segs[0]), ...rules().map((r) => r.series)]);
  const factionList = (s) => uniq([...api.units.filter((u) => u.segs[0] === s).map((u) => u.segs[1]),
    ...rules().filter((r) => r.series === s).map((r) => r.faction)]);
  const realSubs = (s, f) => uniq([...api.units.filter((u) => u.segs[0] === s && u.segs[1] === f).map((u) => u.segs[2]),
    ...rules().filter((r) => r.faction === f && (!r.series || r.series === s)).map((r) => r.subfaction)]);
  // 通用子陣營（使用者定義）：組軍時才選定的代號，放最前面並註明
  const GENERIC = ['戰團', '軍團', '盾衛團', '萬夫團', '陰謀團', '王朝', '勢力', '蟲群', '政權'];
  // 子陣營清單：通用子陣營排最前；有子陣營空白的單位（或陣營沒有任何子陣營）就多一項「陣營共用」
  function subList(s, f) {
    const subs = realSubs(s, f).sort((a, b) => (GENERIC.includes(a) ? 0 : 1) - (GENERIC.includes(b) ? 0 : 1) || zh(a, b));
    const shared = api.units.some((u) => u.segs[0] === s && u.segs[1] === f && !u.segs[2]);
    return shared || !subs.length ? [SHARED, ...subs] : subs;
  }
  // 每個子陣營只列自己資料夾的單位（通用子陣營的單位不混進實際子陣營）
  const unitsOf = (s, f, sf) => api.units.filter((u) => u.segs[0] === s && u.segs[1] === f && (sf === SHARED ? !u.segs[2] : u.segs[2] === sf));
  const unitsIn = (pre) => api.units.filter((u) => pre.every((g, i) => u.segs[i] === g));
  const spellsOf = (s, f, sf) => (window.TaktikSpells ? window.TaktikSpells.forFaction(s, f, sf === SHARED ? '' : sf) : []);
  const rulesOf = (s, f, sf) => (AR() ? AR().forUnit([s, f, sf === SHARED ? '' : sf]) : []);

  // 陣營沒有子陣營 → 子陣營這層跳過
  const skipSubs = (s, f) => { const l = subList(s, f); return l.length === 1 && l[0] === SHARED; };
  function parentHash(p) {
    if (p.length === 4 && skipSubs(p[0], p[1])) return enc(p.slice(0, 2));
    if (p.length === 3 && skipSubs(p[0], p[1])) return enc(p.slice(0, 1));
    return p.length ? enc(p.slice(0, -1)) : '#/';
  }

  // ---------- 畫面 ----------
  const chev = () => el('div', { class: 'hc-go', 'aria-hidden': 'true' }, '›');
  const navRow = (href, title, desc) => el('li', null, el('a', { class: 'bz-row', href }, el('div', { class: 'row-main' },
    el('div', { class: 'row-name' }, title), desc ? el('div', { class: 'row-path' }, desc) : null), chev()));
  const unitRow = (u, sf) => el('li', null, el('a', { class: 'unit-row', href: '#/unit/' + encodeURIComponent(u.path) },
    el('div', { class: 'row-main' },
      el('div', { class: 'row-name' }, u.name),
      u.keywords ? el('div', { class: 'row-kw' }, u.keywords) : null),
    el('div', { class: 'row-pts' }, u.total != null ? el('span', null, String(u.total), el('small', null, 'pts')) : '—')));

  function crumbs(p) {
    const out = [el('a', { href: '#/browse' }, '全部系列')];
    p.forEach((x, i) => {
      if (i === 2 && skipSubs(p[0], p[1])) return;
      if (i === 3) return;
      out.push(' › ', i === p.length - 1 ? el('span', null, subLabel(x)) : el('a', { href: enc(p.slice(0, i + 1)) }, subLabel(x)));
    });
    return out;
  }

  function render(p) {
    const list = $('bz-list');
    const back = $('bz-back');
    back.setAttribute('href', parentHash(p));
    back.hidden = !p.length;
    $('bz-path').replaceChildren(...(p.length ? crumbs(p) : []));
    $('bz-q').value = '';
    const loading = !api.units.length;
    const ul = el('ul', { class: 'units bz-list' });
    let title = '單位與陣營';

    if (p.length === 0) {
      seriesList().forEach((s) => { const n = unitsIn([s]).length; ul.append(navRow(enc([s]), s, `${factionList(s).length} 個陣營・${n} 個單位`)); });
    } else if (p.length === 1) {
      title = p[0];
      factionList(p[0]).forEach((f) => {
        const subs = realSubs(p[0], f);
        ul.append(navRow(enc([p[0], f]), f, `${subs.length ? subs.length + ' 個子陣營・' : ''}${unitsIn([p[0], f]).length} 個單位`));
      });
    } else if (p.length === 2) {
      if (skipSubs(p[0], p[1])) return render([p[0], p[1], SHARED]);
      title = p[1];
      subList(p[0], p[1]).forEach((sf) => {
        const n = sf === SHARED ? api.units.filter((u) => u.segs[0] === p[0] && u.segs[1] === p[1] && !u.segs[2]).length : api.units.filter((u) => u.segs[0] === p[0] && u.segs[1] === p[1] && u.segs[2] === sf).length;
        const own = rules().filter((r) => r.faction === p[1] && (!r.series || r.series === p[0]) && (sf === SHARED ? !r.subfaction : r.subfaction === sf));
        const bits = [`${n} 個單位`];
        if (own.length) bits.push('有陣營規則');
        ul.append(navRow(enc([p[0], p[1], sf]), subLabel(sf), GENERIC.includes(sf) ? `通用子陣營・${bits.join('・')}` : bits.join('・')));
      });
    } else if (p.length === 3) {
      const [s, f, sf] = p;
      title = sf === SHARED ? f : sf;
      const us = unitsOf(s, f, sf), rs = rulesOf(s, f, sf);
      const nA = rs.reduce((n, r) => n + (r.abilities || []).length, 0), nT = rs.reduce((n, r) => n + (r.tactics || []).length, 0);
      ul.append(navRow(enc([...p, 'units']), '單位', `${us.length} 個單位`));
      ul.append(navRow(enc([...p, 'abilities']), '陣營規則', `${nA} 個能力・${rs.filter((r) => (r.abilities || []).length).map(ruleLabel).join('、')}`));
      ul.append(navRow(enc([...p, 'tactics']), '戰術技能', `${nT} 個戰術`));
      const sp = spellsOf(s, f, sf);
      if (sp.length) ul.append(navRow(enc([...p, 'spells']), '法術', `${sp.length} 個法術・${[...new Set(sp.map((x) => x.school))].join('、')}`));
    } else {
      const [s, f, sf, part] = p;
      const name = sf === SHARED ? f : sf;
      if (part === 'units') {
        title = `${name}・單位`;
        const us = unitsOf(s, f, sf).slice().sort((a, b) => api.catIndex(a.category) - api.catIndex(b.category) || zh(a.category, b.category) || zh(a.name, b.name));
        const box = el('div', { class: 'bz-cats' });
        let cur = null, curUl = null;
        us.forEach((u) => {
          if (u.category !== cur) {
            cur = u.category;
            curUl = el('ul', { class: 'units' });
            box.append(el('details', { class: 'bz-cat', open: true }, el('summary', null, el('span', null, cur || '未分類'), el('span', { class: 'bz-n' }, String(us.filter((x) => x.category === cur).length))), curUl));
          }
          curUl.append(unitRow(u, sf));
        });
        $('bz-title').textContent = title;
        list.replaceChildren(us.length ? box : el('div', { class: 'empty' }, el('p', null, loading ? '讀取中…' : '這裡還沒有單位。')));
        return title;
      }
      if (part === 'spells') {
        title = `${name}・法術`;
        const sp = spellsOf(s, f, sf);
        $('bz-title').textContent = title;
        list.replaceChildren(sp.length ? window.TaktikSpells.view(sp) : el('div', { class: 'empty' }, el('p', null, '沒有資料。')));
        return title;
      }
      const rs = rulesOf(s, f, sf);
      const R = AR();
      const out = [];
      if (part === 'abilities') {
        title = `${name}・陣營規則`;
        rs.forEach((r) => {
          if (!(r.abilities || []).length) return;
          const sec = el('section', { class: 'bz-src' }, el('h3', { class: 'ar-name' }, el('a', { href: '#/rule/' + encodeURIComponent(r.id) }, r.name)), el('p', { class: 'bz-from' }, ruleLabel(r)));
          if (R.introOf(r)) sec.append(el('div', { class: 'ar-intro kws-body' }, R.rich(R.introOf(r))));
          sec.append(...R.keywordsOf(r));
          (r.abilities || []).forEach((a) => sec.append(el('section', { class: 'ar-abil kws-body' }, el('h5', null, a.name), R.rich(a.text))));
          out.push(sec);
        });
      } else {
        title = `${name}・戰術技能`;
        rs.forEach((r) => {
          if (!(r.tactics || []).length) return;
          out.push(el('section', { class: 'bz-src' }, el('h3', { class: 'ar-name' }, r.name), el('p', { class: 'bz-from' }, ruleLabel(r)),
            el('div', { class: 'ar-tacs' }, r.tactics.map(R.tacticCard))));
        });
      }
      $('bz-title').textContent = title;
      list.replaceChildren(out.length ? el('div', { class: 'bz-rules' }, out) : el('div', { class: 'empty' }, el('p', null, rules().length ? '沒有資料。' : '讀取中…')));
      return title;
    }
    $('bz-title').textContent = title;
    list.replaceChildren(ul.children.length ? ul : el('div', { class: 'empty' }, el('p', null, loading ? '讀取中…' : '沒有資料。')));
    return title;
  }

  // 側邊選單：系列 › 陣營 › 子陣營
  function menuTree(pre) {
    pre = pre || [];
    if (pre.length === 0) return seriesList().map((s) => ({ id: 'browse/' + s, label: s, href: enc([s]), children: () => menuTree([s]) }));
    if (pre.length === 1) return factionList(pre[0]).map((f) => ({ id: `browse/${pre[0]}/${f}`, label: f, href: enc([pre[0], f]),
      children: skipSubs(pre[0], f) ? null : () => menuTree([pre[0], f]) }));
    return subList(pre[0], pre[1]).map((sf) => ({ id: `browse/${pre.join('/')}/${sf}`, label: subLabel(sf), href: enc([...pre, sf]) }));
  }
  // 單位頁「返回」：回到這個單位所在的單位列表
  const unitsHash = (segs) => enc([segs[0], segs[1], segs[2] || SHARED, 'units']);

  // 搜尋：在目前這個系列／陣營／子陣營裡找單位
  $('bz-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('bz-q').value.trim();
    if (!q) return;
    const p = (location.hash.replace(/^#\/browse\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)).slice(0, 3).filter((x) => x !== SHARED);
    api.go(api.listHash({ p, q, s: 'cat' }));
  });

  window.TaktikBrowse = { render, menuTree, unitsHash, lists: { seriesList, factionList, subs: (s, f) => realSubs(s, f).sort((a, b) => (GENERIC.includes(a) ? 0 : 1) - (GENERIC.includes(b) ? 0 : 1) || zh(a, b)), GENERIC }, parse: (h) => h.replace(/^\/browse\/?/, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent) };
})();
