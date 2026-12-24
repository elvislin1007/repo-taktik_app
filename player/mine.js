// 我的軍表（玩家端）：組完、按「存到我的軍表」的軍表，用電子版查閱（不能改；要改回組軍表）。
// 也負責「詳細版」：每個單位的資料卡換上選的選項（人數、武器、升級），加上陣營規則和用到的關鍵字說明。
// #/mine        清單
// #/mine/<id>   一份軍表的電子版
(function () {
  'use strict';
  const P = window.__playerAPI;
  const { el, CARD } = P;
  const C = window.TaktikCalc;
  const A = () => window.TaktikArmy;
  const $ = (id) => document.getElementById(id);
  const text = (s) => String(s == null ? '' : s).trim();
  const fmt = (n) => (Math.round(n * 100) / 100).toString();
  const zhName = (s) => text(s).replace(/\s+/g, '').replace(/[A-Za-z].*$/, '');
  const base = (tok) => text(tok).replace(/[(（].*$/, '').replace(/[-+]?\d+$/, '').trim(); // 同名特規比對用（速攻1、速攻(2) → 速攻）
  const brackets = (s) => [...String(s || '').matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].replace(/\]+$/, ''));
  const STAT = 'M|STR|FS|BS|CON|AGI|PER|INT|WP|DEF|HP|WT';
  const WSTAT = 'RNG|STR|D|AS|RL';

  // 數字加減：「11/11」兩個數字都加、「+6」保留正負號、「CC1」只改數字
  function bump(v, d) {
    const s = text(v);
    if (!/\d/.test(s)) return s;
    return s.replace(/([+-]?)(\d+)/g, (m, sg, n) => {
      const r = (sg === '-' ? -1 : 1) * parseInt(n, 10) + d;
      return sg ? (r < 0 ? String(r) : '+' + r) : String(r);
    });
  }
  // 特規清單加一個（同名的取代，例如 鎖定1 → 鎖定(2)、不可阻擋 → 不可阻擋(1)）
  function addRule(list, tok) {
    const parts = String(list || '').split(/[、，,]/).map(text).filter(Boolean);
    const b = base(tok);
    const i = parts.findIndex((x) => base(x) === b);
    if (i >= 0) parts[i] = tok; else parts.push(tok);
    return parts.join('、');
  }
  const findWeapon = (card, name) => card.weapons.find((w) => zhName(w.name) === zhName(name) || zhName(w.name).startsWith(zhName(name)));

  // 升級文字套到資料卡上；套得上（數值、特規）回傳 true
  function applyEffect(card, t) {
    let hit = false;
    // 武器數值：[戰刃砲]射擊模式AS+1
    for (const m of t.matchAll(new RegExp(`\\[([^\\]]+)\\]\\s*(射擊模式|近戰模式)?\\s*(${WSTAT})\\s*([+＋\\-−])\\s*(\\d+)`, 'g'))) {
      const w = findWeapon(card, m[1]); if (!w) continue;
      const d = (/[\-−]/.test(m[4]) ? -1 : 1) * parseInt(m[5], 10);
      const targets = Array.isArray(w.modes) && w.modes.length ? w.modes.filter((x) => !m[2] || (m[2] === '近戰模式') === (C.modeType(x) === 'melee')) : [w];
      targets.forEach((x) => { x[m[3]] = bump(x[m[3]], d); });
      hit = true;
    }
    // 武器特規：[戰刃砲]獲得[鎖定(2)]
    for (const m of t.matchAll(/\[([^\]]+)\]\s*(射擊模式|近戰模式)?\s*獲得\s*\[([^\]]+)\]/g)) {
      const w = findWeapon(card, m[1]); if (!w) continue;
      let targets = Array.isArray(w.modes) && w.modes.length ? w.modes.filter((x) => !m[2] || (m[2] === '近戰模式') === (C.modeType(x) === 'melee')) : [w];
      // 沒寫模式：有同名特規的模式才換（戰刃砲射擊模式的鎖定1 → 鎖定(2)）
      if (!m[2] && targets.length > 1) { const same = targets.filter((x) => String(x.rules || '').split(/[、，,]/).some((r) => base(r) === base(m[3]))); if (same.length) targets = same; }
      targets.forEach((x) => { x.rules = addRule(x.rules, m[3]); });
      hit = true;
    }
    // 單位數值：此單位M+2、[頭目]…DEF+1
    for (const m of t.matchAll(new RegExp(`(此單位|此模型|整個單位|\\[[^\\]]+\\])[^。；，,]*?(?<![A-Z])(${STAT})\\s*([+＋\\-−])\\s*(\\d+)`, 'g'))) {
      const subj = m[1].startsWith('[') ? m[1].slice(1, -1) : '';
      if (subj && findWeapon(card, subj)) continue;
      const d = (/[\-−]/.test(m[3]) ? -1 : 1) * parseInt(m[4], 10);
      const profs = subj ? card.profiles.filter((p) => zhName(p.name) && zhName(subj).includes(zhName(p.name).split(' ')[0])) : card.profiles;
      (profs.length ? profs : card.profiles).forEach((p) => { p.stats[m[2]] = bump(p.stats[m[2]], d); });
      hit = true;
    }
    // 單位特規：此單位獲得[不可阻擋(1)]、此模型獲得[隱身]
    for (const m of t.matchAll(/(此單位|此模型|整個單位)\s*獲得\s*((?:\[[^\]]+\][、和與及]?)+)/g)) {
      brackets(m[2]).forEach((k) => card.profiles.forEach((p) => { p.keywords = addRule(p.keywords, k); }));
      hit = true;
    }
    return hit;
  }

  // 一個軍表單位 → 換上選項後的資料卡
  function appliedCard(e, u) {
    const card = JSON.parse(JSON.stringify(CARD.normalize(u.data)));
    const opts = A()._opts(u);
    const sel = e.sel || {};
    const raw = card.options;
    const chosen = [];
    const notes = []; // 套不上去的升級（寫進能力）
    opts.forEach((o) => {
      const v = sel[o.i];
      if (!v || o.kind === 'head') return;
      const src = raw[o.i] || {};
      // 人數：單位構成那行的數字加上去
      if (o.kind === 'models') {
        const who = brackets(o.text)[0] || (o.text.match(/增加\s*\d+\s*個\s*([^\s，。]+)/) || [])[1] || '';
        const k = Math.max(0, card.composition.findIndex((c) => who && c.includes(zhName(who))));
        if (card.composition.length && /^\s*\d+/.test(card.composition[k])) card.composition[k] = card.composition[k].replace(/^\s*(\d+)/, (m, n) => String(parseInt(n, 10) + v));
        else card.composition.push(`＋${v}個${who}`);
        chosen.push({ text: `${text(o.text)}：＋${v}個`, pts: `${fmt(o.val * v)}pts`, sub: false });
        return;
      }
      // 選項標題（「士官可以將[爆彈手槍]替換成一個以下選項：」）跟著列出
      if (o.sub) {
        const head = raw[o.group];
        if (head && !chosen.some((x) => x._g === o.group)) chosen.push({ text: text(head.text), pts: '', sub: false, _g: o.group });
      }
      const ptsTxt = o.kind === 'qty' ? `×${v}　${fmt(o.val * v)}pts` : (o.val ? `${fmt(o.val)}pts` : '免費');
      chosen.push({ text: text(src.text), pts: ptsTxt, sub: !!o.sub });
      // 武器：選項名稱對到選項武器 → 加進武器表
      const t = text(src.text);
      const name = t.split(/[：:]/)[0];
      const cands = [name, ...brackets(name)].map(zhName).filter(Boolean);
      const ws = card.optionWeapons.filter((w) => { const z = zhName(w.name); return z && cands.some((c) => c === z || c.endsWith(z) || z === c.replace(/[(（].*$/, '')); });
      ws.forEach((w) => { if (!card.weapons.some((x) => zhName(x.name) === zhName(w.name))) card.weapons.push(JSON.parse(JSON.stringify(w))); });
      // 升級：「名稱：效果」→ 能套的改數值／特規，套不上的寫進能力
      const eff = t.includes('：') ? t.slice(t.indexOf('：') + 1) : t;
      const done = applyEffect(card, eff);
      if (!done && !ws.length && t.includes('：')) notes.push(`【升級】${t}`);
    });
    card.abilities = [...card.abilities, ...notes.map((x) => ({ text: x }))];
    card.options = chosen.map(({ _g, ...x }) => x);
    card.optionWeapons = [];
    return card;
  }

  // 資料卡縮放（同單位頁）
  function fit(frame) {
    const w = Math.min(540, Math.floor(frame.clientWidth || 540));
    frame.style.setProperty('--card-w', w + 'px');
    frame.style.setProperty('--s', (1.556 * w / 540).toFixed(4));
  }
  const ro = 'ResizeObserver' in window ? new ResizeObserver((xs) => xs.forEach((x) => fit(x.target))) : null;
  function cardFrame(e, u, forPrint) {
    const node = CARD.render(appliedCard(e, u), null, { iconBase: '../icons/', total: A()._entryPts(e), keywords: P.cardKeywords() });
    if (forPrint) return el('div', { class: 'pr-card' }, node);
    const f = el('div', { class: 'card-frame' }, el('div', { class: 'card-scale' }, node));
    if (ro) ro.observe(f);
    requestAnimationFrame(() => fit(f));
    return f;
  }
  const sorted = (a) => a.entries.slice().sort((x, y) => P.catIndex((A()._unitOf(x.path) || {}).category) - P.catIndex((A()._unitOf(y.path) || {}).category));
  // 陣營規則區塊
  function rulesBlock(a, Tag) {
    const AR = window.TaktikRules;
    return A()._rules(a).map((r) => el('div', { class: 'af-rule' },
      el(Tag, null, AR.label(r), r.name ? el('span', { class: 'af-rname' }, `　${r.name}`) : null),
      text(r.intro) ? el('div', { class: 'ar-intro kws-body' }, AR.rich(r.intro)) : null,
      ...(r.abilities || []).map((x) => el('section', { class: 'ar-abil kws-body' }, el('h5', null, x.name), AR.rich(x.text))),
      (r.tactics || []).length ? el('div', { class: 'ar-tacs' }, r.tactics.map(AR.tacticCard)) : null));
  }
  // 用到的關鍵字（從畫好的資料卡、陣營規則裡的連結收集，連「包含」的也收）
  function glossary(nodes) {
    const ids = [];
    const add = (id) => { if (id && !ids.includes(id)) ids.push(id); };
    nodes.forEach((n) => n.querySelectorAll('.kwlink[data-kw]').forEach((b) => add(b.dataset.kw)));
    for (let i = 0; i < ids.length; i++) {
      const it = P.kwById(ids[i]);
      (it && it.includes || []).forEach((x) => { const h = P.kwLookup(x); if (h) add(h.id); });
    }
    return ids.map(P.kwById).filter(Boolean).sort((x, y) => x.name.localeCompare(y.name, 'zh-Hant'));
  }
  const kwEntry = (it) => el('section', { class: 'mine-kw kws-body' },
    el('h5', null, it.name, it.en ? el('span', { class: 'af-rname' }, `　${it.en}`) : null),
    it.includes && it.includes.length ? el('p', { class: 'kws-inc' }, el('b', null, '包含：'), it.includes.join('、')) : null,
    P.kwRich(it.text));

  // ---------- 詳細版（列印） ----------
  function buildDetailed(a) {
    const root = $('print-root');
    root.replaceChildren();
    const Ar = A();
    const total = Ar._pts(a);
    root.append(el('h1', { class: 'pr-title' }, a.name || '軍表'),
      el('p', { class: 'pr-sub' }, `${a.faction ? `${a.series} › ${a.faction}${a.subfaction ? ' › ' + a.subfaction : ''}・` : ''}總分 ${fmt(total)} pts${a.cap ? ` ／ 上限 ${a.cap}` : ''}・${a.entries.length} 個單位・${new Date().toLocaleDateString('zh-TW')}`));
    const probs = Ar._checks(a);
    if (probs.length) root.append(el('ul', { class: 'pr-warn' }, probs.map((p) => el('li', null, '⚠ ' + p))));
    const tb = el('tbody');
    sorted(a).forEach((e) => {
      const u = Ar._unitOf(e.path);
      tb.append(el('tr', null, el('td', null, (u && u.category) || ''), el('td', null, u ? u.name : e.name), el('td', null, u ? Ar._summary(e, u).replace(u.segs.slice(0, 3).join(' › '), '') : ''), el('td', { class: 'n' }, fmt(Ar._entryPts(e) || 0))));
    });
    tb.append(el('tr', { class: 'pr-sum' }, el('td', { colspan: '3' }, '合計'), el('td', { class: 'n' }, fmt(total))));
    root.append(el('table', { class: 'pr-table' }, el('thead', null, el('tr', null, el('th', null, '類別'), el('th', null, '單位'), el('th', null, '選擇'), el('th', { class: 'n' }, 'pts'))), tb));
    const cards = el('div', { class: 'pr-cards' }, el('h2', null, '單位'));
    sorted(a).forEach((e) => { const u = Ar._unitOf(e.path); if (u) cards.append(cardFrame(e, u, true)); });
    root.append(cards);
    const rules = el('div', { class: 'pr-rules' }, el('h2', null, '陣營規則'), ...rulesBlock(a, 'h3'));
    if (A()._rules(a).length) root.append(rules);
    const kws = glossary([cards, rules]);
    if (kws.length) root.append(el('div', { class: 'pr-rules pr-kws' }, el('h2', null, '關鍵字'), ...kws.map(kwEntry)));
  }
  function printDetailed(a) {
    buildDetailed(a);
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    const go = () => { try { window.print(); } finally { setTimeout(() => { if (!matchMedia('print').matches) done(); }, 1000); } };
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(go, 300));
  }

  // ---------- 我的軍表：清單 ----------
  const mine = () => (A() ? A().armies.filter((a) => a.mine) : []);
  function renderList() {
    const box = $('mine-list');
    const list = mine().sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0));
    if (!list.length) { box.replaceChildren(el('div', { class: 'empty' }, el('h2', null, '還沒有存好的軍表'), el('p', null, '在組軍表裡按「存到我的軍表」，就會出現在這裡。'))); return; }
    box.replaceChildren(el('ul', { class: 'units' }, list.map((a) => {
      const total = A()._pts(a), bad = A()._checks(a).length;
      return el('li', null, el('a', { class: 'unit-row', href: '#/mine/' + a.id },
        el('div', { class: 'row-main' },
          el('div', { class: 'row-name' }, a.name || '未命名軍表'),
          el('div', { class: 'row-path' }, `${a.faction ? `${a.faction}${a.subfaction ? '・' + a.subfaction : ''}・` : ''}${a.entries.length} 個單位${bad ? `・⚠ ${bad} 個問題` : ''}`)),
        el('div', { class: 'row-pts' }, el('span', null, fmt(total), el('small', null, 'pts')))));
    })));
  }

  // ---------- 我的軍表：一份（電子版） ----------
  function renderView(id) {
    const a = A() && A().armies.find((x) => x.id === id);
    const body = $('mine-body');
    $('mine-title').textContent = a ? a.name || '未命名軍表' : '找不到';
    if (!a) { body.replaceChildren(el('div', { class: 'empty' }, el('p', null, '找不到這份軍表（可能已刪除）。'))); return; }
    const Ar = A();
    const total = Ar._pts(a);
    const probs = Ar._checks(a);
    const head = el('div', { class: 'mine-head' },
      el('div', { class: 'mine-meta' },
        el('div', { class: 'mine-fac' }, a.faction ? `${a.series} › ${a.faction}${a.subfaction ? ' › ' + a.subfaction : ''}` : '沒有選陣營'),
        el('div', { class: 'mine-total' }, el('b', null, fmt(total)), a.cap ? ` / ${a.cap}` : '', el('small', null, ' pts'), `・${a.entries.length} 個單位`)),
      el('div', { class: 'army-btns' },
        el('a', { class: 'btn', href: '#/army/' + a.id }, '到組軍表修改'),
        el('button', { type: 'button', onclick: () => printDetailed(a) }, '匯出 PDF')));
    const kids = [head];
    if (probs.length) kids.push(el('div', { class: 'notice army-warn' }, el('ul', null, probs.map((p) => el('li', null, p)))));
    // 單位：照類別，每個可以展開看套用選項後的資料卡
    const units = el('div', { class: 'mine-units' });
    let last = null;
    sorted(a).forEach((e) => {
      const u = Ar._unitOf(e.path);
      const cat = (u && u.category) || '未分類';
      if (cat !== last) { last = cat; units.append(el('h3', { class: 'mine-cat' }, cat)); }
      if (!u) { units.append(el('div', { class: 'mine-unit missing' }, `找不到「${e.name}」`)); return; }
      const d = el('details', { class: 'mine-unit' });
      const sum = Ar._summary(e, u).replace(u.segs.slice(0, 3).join(' › '), '');
      d.append(el('summary', null,
        el('span', { class: 'mu-name' }, u.name, u.segs[2] && u.segs[2] !== a.subfaction ? el('span', { class: 'pick-sub other' }, u.segs[2]) : null),
        sum ? el('span', { class: 'mu-sum' }, sum) : null,
        el('span', { class: 'mu-pts' }, fmt(Ar._entryPts(e) || 0), el('small', null, 'pts'))));
      d.addEventListener('toggle', () => { if (d.open && d.children.length === 1) d.append(cardFrame(e, u)); });
      units.append(d);
    });
    kids.push(el('h2', { class: 'mine-sec' }, '單位'),
      el('div', { class: 'mine-tools' },
        el('button', { type: 'button', onclick: () => units.querySelectorAll('details').forEach((x) => { x.open = true; }) }, '全部展開'),
        el('button', { type: 'button', onclick: () => units.querySelectorAll('details').forEach((x) => { x.open = false; }) }, '全部收合')),
      units);
    // 陣營規則
    const rs = Ar._rules(a);
    if (rs.length) kids.push(el('h2', { class: 'mine-sec' }, '陣營規則'), el('details', { class: 'af-rules' }, el('summary', null, rs.map(window.TaktikRules.label).join('、')), ...rulesBlock(a, 'h4')));
    // 用到的關鍵字（點了看說明）
    const tmp = el('div');
    sorted(a).forEach((e) => { const u = Ar._unitOf(e.path); if (u) tmp.append(CARD.render(appliedCard(e, u), null, { iconBase: '../icons/', keywords: P.cardKeywords() })); });
    tmp.append(...rulesBlock(a, 'h4'));
    const kws = glossary([tmp]);
    if (kws.length) kids.push(el('h2', { class: 'mine-sec' }, `關鍵字（${kws.length}）`),
      el('div', { class: 'mine-kwlist' }, kws.map((it) => el('button', { type: 'button', class: 'kwlink chip', 'data-kw': it.id }, it.name))));
    body.replaceChildren(...kids);
  }

  window.TaktikMine = { renderList, renderView, appliedCard, printDetailed, _build: buildDetailed, count: () => mine().length };
})();
