// 玩家端法術庫（spells.json，編輯器「陣營／戰術 › 管理法術」維護）：顯示在各陣營的頁面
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
    const c = (a.series || '').localeCompare(b.series || '', 'zh-Hant') || (a.faction || '').localeCompare(b.faction || '', 'zh-Hant') || (a.subfaction || '').localeCompare(b.subfaction || '', 'zh-Hant');
    if (c) return c;
    const first = (x) => all.findIndex((y) => y.series === x.series && y.faction === x.faction && (y.subfaction || '') === (x.subfaction || '') && y.school === x.school);
    return first(a) - first(b) || all.indexOf(a) - all.indexOf(b);
  }
  const group = (x) => [x.series || '', x.faction || '', x.subfaction || '', x.school || ''].filter(Boolean).join(' › ');
  // 某個單位可以挑的法術：同系列、法術系在資料卡上（陣營有寫的要同陣營）
  function forUnit(u, schools) {
    const seg = (u && u.segs) || [];
    return items().filter((x) => (schools || []).includes(x.school) && (!x.series || x.series === seg[0]) && (!x.faction || x.faction === seg[1]) && (!x.subfaction || x.subfaction === seg[2] || window.TaktikBrowse.lists.GENERIC.includes(seg[2]))).sort(sortFn);
  }
  const spellOf = (x) => Object.assign(CARD.blankSpell(), Object.fromEntries(['name', 'rules', 'RNG', 'STR', 'D', 'AS', 'SC', 'text'].map((k) => [k, x[k] || ''])));

  // 陣營頁（browse.js、rules.js）：這個陣營／子陣營能用的法術。空白＝上一層共用
  // 沒寫陣營的原力：陣營裡有對應關鍵字的單位才列
  const NEEDS = { 通用原力: '原力', 光明原力: '光明面', 黑暗原力: '黑暗面' };
  const hasKw = (s, f, kw) => P.units.some((u) => u.segs[0] === s && u.segs[1] === f
    && (u.data.profiles || []).some((p) => text(p.keywords).split(/[、，,]/).some((k) => k.trim().replace(/[(（].*$/, '') === kw)));
  const forFaction = (s, f, sf) => items().filter((x) => x.series === s && (x.faction ? x.faction === f : !NEEDS[x.school] || hasKw(s, f, NEEDS[x.school])) && (!x.subfaction || x.subfaction === sf)).sort(sortFn);
  // 陣營規則頁：陣營共用那筆列整個陣營能用的，子陣營那筆只列自己的
  const forRule = (it) => (!it.faction ? [] : forFaction(it.series, it.faction, it.subfaction).filter((x) => !it.subfaction || x.subfaction));
  function view(list) {
    const box = el('div', { class: 'sp-page' });
    const groups = new Map();
    list.forEach((x) => { const g = group(x); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); });
    groups.forEach((l, g) => box.append(el('h3', { class: 'sp-group' }, g),
      el('div', { class: 'card-frame' }, el('div', { class: 'card-scale' }, CARD.spellTable(l.map(spellOf), { iconBase: '../icons/', keywords: P.cardKeywords() })))));
    requestAnimationFrame(fitAll);
    return box;
  }
  // 跟資料卡一樣：卡片原本 540px 寬，手機上把寬度和字級一起縮小
  function fitAll() {
    document.querySelectorAll('.sp-page .card-frame').forEach((f) => {
      const avail = f.clientWidth;
      if (!(avail > 0)) return;
      const w = Math.min(540, Math.floor(avail));
      f.style.setProperty('--card-w', w + 'px');
      f.style.setProperty('--s', (1.556 * w / 540).toFixed(4));
    });
  }
  window.addEventListener('resize', fitAll);
  // 讀完之後重畫用得到法術的頁面
  load().then(() => {
    const h = location.hash;
    if (/^#\/mine\//.test(h)) $('screen-mineview').dataset.id = '';
    if (/^#\/(browse|rule|army\/|mine\/)/.test(h) && window.__player) window.__player.route();
  });
  window.TaktikSpells = { load, items, forUnit, spellOf, forFaction, forRule, view, get loaded() { return !!db; } };
})();
