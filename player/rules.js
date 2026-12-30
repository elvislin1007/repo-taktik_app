// 玩家端：陣營／子陣營規則與戰術技能（armyrules.json，編輯器「陣營／戰術」維護）。只能看。
// #/rules?q=搜尋   #/rule/<id>
(function () {
  'use strict';
  const api = window.__playerAPI;
  const { el, store } = api;
  const $ = (id) => document.getElementById(id);
  const text = (s) => String(s == null ? '' : s).trim();
  const AR_KEY = 'taktik-armyrules-v1';
  let ardb = store.get(AR_KEY, null);
  const items = () => ((ardb && ardb.items) || []);
  async function load() {
    try {
      const r = await fetch('../armyrules.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      ardb = await r.json();
      store.set(AR_KEY, ardb);
    } catch (e) { /* 沒網路就用上次的 */ }
  }

  // 說明：一行一段；「・」條列；「#」粗體小標；「｜」分欄＝表格；「名稱English：」開頭的粗體；[ ] 查得到的變成關鍵字連結
  function rich(s) {
    const frag = document.createDocumentFragment();
    let ul = null, tbl = null;
    const inline = (host, str) => {
      const m = str.match(/^([^：\[]{1,45}?[A-Za-z][^：\[]{0,40})：/); // 「帝國之劍(指揮)The Imperium’s Sword(Cmd.)：」
      if (m) { host.append(el('b', null, m[1] + '：')); str = str.slice(m[0].length); }
      host.append(api.kwInline(str));
      return host;
    };
    String(s || '').split('\n').forEach((line) => {
      if (!line.trim()) { ul = null; tbl = null; return; }
      if (/[｜]/.test(line)) {
        ul = null;
        if (!tbl) { tbl = el('table', { class: 'ar-tbl' }); frag.append(tbl); }
        tbl.append(el('tr', null, line.split('｜').map((c) => inline(el('td'), c.trim()))));
        return;
      }
      tbl = null;
      if (/^\s*#/.test(line)) { ul = null; frag.append(inline(el('p', { class: 'ar-sub' }), line.replace(/^\s*#\s*/, ''))); return; }
      if (/^\s*[・•]/.test(line)) {
        if (!ul) { ul = el('ul'); frag.append(ul); }
        ul.append(inline(el('li'), line.replace(/^\s*[・•]\s*/, '')));
        return;
      }
      ul = null;
      frag.append(inline(el('p'), line));
    });
    return frag;
  }
  // 戰術技能卡：黑底名稱列＋TP、時機／效果、附帶武器
  function tacticCard(t) {
    const box = el('div', { class: 'ar-tac' },
      el('div', { class: 'ar-tac-head' }, el('span', null, t.name), el('span', { class: 'ar-tac-tp' }, t.tp ? `${t.tp}TP` : '')),
      el('div', { class: 'ar-tac-body' },
        t.timing ? el('p', null, el('b', null, '時機：'), api.kwInline(t.timing)) : null,
        el('p', null, el('b', null, '效果：'), api.kwInline(String(t.effect || '').split('\n')[0])),
        rich(String(t.effect || '').split('\n').slice(1).join('\n'))));
    if ((t.weapons || []).length) {
      box.append(el('table', { class: 'ar-wg' },
        el('tr', { class: 'h' }, el('td', null, 'WARGEARS'), ['RNG(”)', 'STR', 'D', 'AS', 'RL'].map((h) => el('td', null, h))),
        t.weapons.map((w) => el('tr', null,
          el('td', null, el('b', null, w.name), w.rules ? el('span', { class: 'ar-wr' }, ' ', api.kwInline(w.rules)) : null),
          ['RNG', 'STR', 'D', 'AS', 'RL'].map((k) => el('td', null, text(w[k])))))));
    }
    return box;
  }

  // 系列 › 陣營 分組。系列空白（所有系列共用）的放進每個有這個陣營的系列
  function groups() {
    const unitSeries = (f) => [...new Set(api.units.filter((u) => u.segs[1] === f).map((u) => u.segs[0]))];
    const g = new Map();
    const add = (s, it) => { const k = `${s}\u0000${it.faction}`; if (!g.has(k)) g.set(k, { series: s, faction: it.faction, list: [] }); g.get(k).list.push(it); };
    items().forEach((it) => {
      if (!it.faction) return it.series ? add(it.series, Object.assign({}, it, { faction: '通用規則' })) : add('通用', Object.assign({}, it, { faction: '所有陣營' }));
      if (it.series) return add(it.series, it);
      const ss = [...new Set([...unitSeries(it.faction), ...items().filter((x) => x.series && x.faction === it.faction).map((x) => x.series)])];
      (ss.length ? ss : ['所有系列']).forEach((s) => add(s, it));
    });
    const out = [...g.values()].sort((a, b) => (a.series === '通用' ? 0 : 1) - (b.series === '通用' ? 0 : 1) || `${a.series}/${a.faction}`.localeCompare(`${b.series}/${b.faction}`, 'zh-Hant'));
    out.forEach((x) => x.list.sort((a, b) => (a.subfaction ? 1 : 0) - (b.subfaction ? 1 : 0) || (a.series ? 1 : 0) - (b.series ? 1 : 0) || a.subfaction.localeCompare(b.subfaction, 'zh-Hant')));
    return out;
  }
  const label = (it) => it.subfaction || (it.faction === '通用規則' ? `${it.series}通用規則` : it.faction && it.faction !== '所有陣營' ? `${it.faction}（陣營共用）` : '通用戰術');
  const hay = (it) => [it.series, it.faction, it.subfaction, it.name, it.intro, ...(it.abilities || []).flatMap((a) => [a.name, a.text]),
    ...(it.tactics || []).flatMap((t) => [t.name, t.timing, t.effect])].join('\n').toLowerCase();

  function renderList(q) {
    $('ar-q').value = q || '';
    const words = text(q).toLowerCase().split(/\s+/).filter(Boolean);
    const box = $('ar-list');
    if (!items().length) { box.replaceChildren(el('div', { class: 'empty' }, el('p', null, '讀取中…'))); $('ar-count').textContent = ''; return; }
    const ul = el('ul', { class: 'units' });
    let n = 0;
    groups().forEach((g) => {
      const hits = g.list.filter((it) => { const h = hay(it); return words.every((w) => h.includes(w)); });
      if (!hits.length) return;
      ul.append(el('li', { class: 'cat-head' }, `${g.series} › ${g.faction}`));
      hits.forEach((it) => {
        n++;
        ul.append(el('li', null, el('a', { class: 'unit-row ar-row', href: '#/rule/' + encodeURIComponent(it.id) },
          el('div', { class: 'row-main' },
            el('div', { class: 'row-name' }, label(it)),
            el('div', { class: 'row-kw ar-snip' }, [it.name, ...(it.abilities || []).map((a) => a.name.replace(/[A-Za-z].*$/, '').trim())].filter(Boolean).join('・')),
            el('div', { class: 'ar-meta' }, `能力 ${(it.abilities || []).length}・戰術 ${(it.tactics || []).length}`)))));
      });
    });
    $('ar-count').textContent = `共 ${n} 筆`;
    box.replaceChildren(n ? ul : el('div', { class: 'empty' }, el('p', null, '找不到符合的陣營規則或戰術。')));
  }
  function renderRule(id) {
    const it = items().find((x) => x.id === id);
    $('rule-title').textContent = it ? (it.subfaction || it.faction || (it.series ? `${it.series}通用規則` : '通用戰術')) : (items().length ? '找不到' : '讀取中…');
    const body = $('rule-body');
    if (!it) { body.replaceChildren(el('p', { class: 'empty' }, items().length ? '這筆規則不在資料庫裡（可能被改名或刪除）。' : '讀取中…')); $('rule-path').textContent = ''; return; }
    $('rule-path').textContent = it.faction ? [it.series || '所有系列', it.faction, it.subfaction || '陣營共用'].join(' › ') : it.series ? `${it.series} › 所有陣營共用` : '所有系列、所有陣營共用';
    const kids = [el('h3', { class: 'ar-name' }, it.name)];
    if (introOf(it)) kids.push(el('div', { class: 'ar-intro kws-body' }, rich(introOf(it))));
    kids.push(...keywordsOf(it));
    if ((it.abilities || []).length) {
      kids.push(el('h4', { class: 'ar-sec' }, '能力 Abilities'));
      it.abilities.forEach((a) => kids.push(el('section', { class: 'ar-abil kws-body' }, el('h5', null, a.name), rich(a.text))));
    }
    if ((it.tactics || []).length) {
      kids.push(el('h4', { class: 'ar-sec' }, '戰術技能 Taktiks'));
      kids.push(el('div', { class: 'ar-tacs' }, it.tactics.map(tacticCard)));
    }
    const sp = window.TaktikSpells ? window.TaktikSpells.forRule(it) : [];
    if (sp.length) kids.push(el('h4', { class: 'ar-sec' }, '法術 Spells'), window.TaktikSpells.view(sp));
    // 同陣營的其他筆
    const rel = !it.faction ? [] : items().filter((x) => x.id !== it.id && x.faction === it.faction && (!x.series || !it.series || x.series === it.series));
    if (rel.length) kids.push(el('p', { class: 'ar-rel' }, '同陣營：', ...rel.flatMap((x, i) => [i ? '、' : '', el('a', { href: '#/rule/' + encodeURIComponent(x.id) }, x.subfaction || `${x.faction}（陣營共用）`)])));
    body.replaceChildren(...kids);
  }
  // 單位頁用：這個單位適用的陣營規則（陣營共用＋自己的子陣營）
  function forUnit(segs) {
    const [s, f, sf] = segs;
    return items().filter((x) => (!x.faction && (!x.series || x.series === s)) || x.faction === f && (!x.series || x.series === s) && (!x.subfaction || x.subfaction === sf))
      .sort((a, b) => (a.faction ? 1 : 0) - (b.faction ? 1 : 0) || (a.subfaction ? 1 : 0) - (b.subfaction ? 1 : 0));
  }
  // 陣營關鍵字：陣營自己的在前、整個系列共用的在後；子陣營代號（戰團、政權…）說明裡寫過了，不列
  function keywordsOf(r) {
    const L = window.TaktikBrowse && window.TaktikBrowse.lists;
    if (!r.faction || r.subfaction || !api.kwOf) return [];
    const list = api.kwOf(r.series, r.faction).filter((it) => !(L && L.GENERIC.includes(it.name)));
    if (!list.length) return [];
    return [el('h4', { class: 'ar-sec' }, '關鍵字 Keywords'), el('div', { class: 'ar-kws' }, list.map((it) => el('section', { class: 'ar-abil kws-body' },
      el('h5', null, it.name, it.en === it.name ? '' : it.en), text(it.text) ? rich(it.text) : el('p', null, '包含：', api.kwInline((it.includes || []).map((x) => `[${x}]`).join('、'))))))];
  }
  // 陣營說明：通用子陣營（戰團、政權…）那段自動補上還沒寫到的子陣營；整段都沒寫就自動產生
  function introOf(r) {
    const s = text(r.intro), L = window.TaktikBrowse && window.TaktikBrowse.lists;
    if (!L || !r.faction || r.subfaction) return s;
    const all = L.subs(r.series, r.faction);
    const ruleOf = (x) => items().find((i) => i.series === r.series && i.faction === r.faction && i.subfaction === x);
    const g = all.find((x) => L.GENERIC.includes(x) && !ruleOf(x));
    if (!g) return s;
    const lines = s ? s.split('\n') : [];
    let i = lines.findIndex((x) => x.replace(/[\[\]]/g, '').startsWith(`${g}：`));
    if (i < 0) { lines.unshift(`#${g}`, `[${g}]：此關鍵字可以替換成任何玩家所選擇的${g}，選擇後可以使用該${g}的獨特能力、單位、升級和戰術。`); i = 1; }
    let end = lines.findIndex((x, k) => k > i && x.startsWith('#'));
    if (end < 0) end = lines.length;
    const listed = lines.slice(i + 1, end).join('\n');
    const add = all.filter((x) => !L.GENERIC.includes(x) && !listed.includes(x)).map((x) => '・' + text((ruleOf(x) || {}).name || x));
    lines.splice(end, 0, ...add);
    return lines.join('\n');
  }
  // 資料卡能力欄的名稱 → 能力（id：ab:規則:第幾個），同名時先用自己子陣營的
  const abilityItem = (r, i) => { const a = r.abilities[i], m = text(a.name).match(/^([^A-Za-z]*[^A-Za-z\s])\s*([A-Za-z].*)$/); return { id: `ab:${r.id}:${i}`, name: m ? m[1] : text(a.name), en: m ? m[2] : '', text: a.text, rich }; };
  function ability(name, segs) {
    const t = text(name);
    const hits = items().filter((r) => (!r.series || r.series === segs[0]) && (!r.faction || r.faction === segs[1]))
      .sort((a, b) => (b.subfaction === segs[2]) - (a.subfaction === segs[2]) || (a.subfaction ? 1 : 0) - (b.subfaction ? 1 : 0))
      .flatMap((r) => (r.abilities || []).map((a, i) => abilityItem(r, i)));
    return hits.find((x) => x.name === t) || null;
  }
  function abilityById(id) {
    const m = String(id).match(/^ab:(.*):(\d+)$/), r = m && items().find((x) => x.id === m[1]);
    return r && (r.abilities || [])[+m[2]] ? abilityItem(r, +m[2]) : null;
  }
  $('ar-search').addEventListener('submit', (e) => { e.preventDefault(); $('ar-q').blur(); });
  $('ar-q').addEventListener('input', () => {
    const q = $('ar-q').value;
    history.replaceState(null, '', '#/rules' + (q.trim() ? '?q=' + encodeURIComponent(q.trim()) : ''));
    renderList(q);
  });
  window.TaktikRules = { rich, introOf, keywordsOf, tacticCard, items, label, load, renderList, renderRule, forUnit, ability, abilityById, count: () => items().length, tacticCount: () => items().reduce((n, x) => n + (x.tactics || []).length, 0), factions: () => groups() };
})();
