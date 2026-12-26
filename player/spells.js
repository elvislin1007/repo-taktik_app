// 玩家端法術庫（spells.json，編輯器「法術庫」維護）：#/spells?q=搜尋&s=法術系
// 也給組軍表用：可挑選法術的單位從這裡挑（同系列、資料卡寫的法術系）
(function () {
  'use strict';
  const P = window.__playerAPI;
  const { el, store, CARD } = P;
  const $ = (id) => document.getElementById(id);
  const text = (s) => String(s == null ? '' : s).trim();
  const KEY = 'taktik-spells-v1';
  let db = store.get(KEY, null);
  const items = () => ((db && db.items) || []);
  async function load() {
    try {
      const r = await fetch('../spells.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      db = await r.json();
      store.set(KEY, db);
    } catch (e) { /* 沒網路就用上次的 */ }
    return db;
  }
  // 系列、陣營照名稱排；法術系照檔案裡第一次出現的順序（通用→光明→黑暗）；同一系照檔案順序
  function sortFn(a, b) {
    const all = items();
    const c = (a.series || '').localeCompare(b.series || '', 'zh-Hant') || (a.faction || '').localeCompare(b.faction || '', 'zh-Hant');
    if (c) return c;
    const first = (x) => all.findIndex((y) => y.series === x.series && y.faction === x.faction && y.school === x.school);
    return first(a) - first(b) || all.indexOf(a) - all.indexOf(b);
  }
  const group = (x) => [x.series || '', x.faction || '', x.school || ''].filter(Boolean).join(' › ');
  // 某個單位可以挑的法術：同系列、法術系在資料卡上（陣營有寫的要同陣營）
  function forUnit(u, schools) {
    const seg = (u && u.segs) || [];
    return items().filter((x) => (schools || []).includes(x.school) && (!x.series || x.series === seg[0]) && (!x.faction || x.faction === seg[1])).sort(sortFn);
  }
  const spellOf = (x) => Object.assign(CARD.blankSpell(), Object.fromEntries(['name', 'rules', 'RNG', 'STR', 'D', 'AS', 'SC', 'text'].map((k) => [k, x[k] || ''])));

  const match = (x, lq) => !lq || ['name', 'rules', 'school', 'text', 'series', 'faction'].some((k) => String(x[k] || '').toLowerCase().includes(lq));
  const count = (q) => { const lq = text(q).toLowerCase(); return lq ? items().filter((x) => match(x, lq)).length : 0; };
  function renderPage(q, school) {
    $('sp-q').value = q || '';
    const box = $('sp-list');
    box.replaceChildren();
    const lq = text(q).toLowerCase();
    const all = items().slice().sort(sortFn);
    const hits = all.filter((x) => (!school || x.school === school) && match(x, lq));
    $('sp-count').textContent = db ? `共 ${hits.length} 個法術` : '讀取中…';
    $('sp-school').hidden = !school;
    if (school) $('sp-school').replaceChildren(`只看「${school}」 `, el('a', { href: '#/spells' }, '看全部'));
    if (db && !hits.length) { box.append(el('div', { class: 'empty' }, el('p', null, all.length ? '找不到符合的法術。' : '法術庫還是空的。'))); return; }
    const groups = new Map();
    hits.forEach((x) => { const g = group(x); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); });
    groups.forEach((list, g) => {
      const f = el('div', { class: 'card-frame' }, el('div', { class: 'card-scale' }, CARD.spellTable(list.map(spellOf), { iconBase: '../icons/', keywords: P.cardKeywords() })));
      box.append(el('h3', { class: 'sp-group' }, g), f);
    });
    requestAnimationFrame(fitAll);
  }
  // 跟資料卡一樣：卡片原本 540px 寬，手機上把寬度和字級一起縮小
  function fitAll() {
    $('sp-list').querySelectorAll('.card-frame').forEach((f) => {
      const avail = f.clientWidth;
      if (!(avail > 0)) return;
      const w = Math.min(540, Math.floor(avail));
      f.style.setProperty('--card-w', w + 'px');
      f.style.setProperty('--s', (1.556 * w / 540).toFixed(4));
    });
  }
  window.addEventListener('resize', () => { if (!$('screen-spells').hidden) fitAll(); });
  $('sp-search').addEventListener('submit', (e) => { e.preventDefault(); $('sp-q').blur(); });
  $('sp-q').addEventListener('input', () => {
    const q = text($('sp-q').value);
    const s = new URLSearchParams((location.hash.split('?')[1]) || '').get('s') || '';
    const qs = new URLSearchParams(); if (q) qs.set('q', q); if (s) qs.set('s', s);
    history.replaceState(null, '', '#/spells' + (qs.toString() ? '?' + qs : ''));
    renderPage(q, s);
  });
  // 讀完之後重畫用得到法術的頁面
  load().then(() => {
    const h = location.hash;
    if (/^#\/mine\//.test(h)) $('screen-mineview').dataset.id = '';
    if (/^#\/(spells|army\/|mine\/)/.test(h) && window.__player) window.__player.route();
  });
  window.TaktikSpells = { load, items, forUnit, spellOf, renderPage, count, get loaded() { return !!db; } };
})();
