// 組軍表（玩家端）：軍表存在這台裝置（localStorage），可以有很多份。
// 單位不限系列／陣營；每個單位可以調人數（OPTIONS 的「最多增加N個…每個Xpts」）和勾選選項（分數自動加總）。
// 規則檢查：分數上限、類別數量上下限（預設不限）、同一個「人物(獨特)」只能一個。
// 匯出：簡易版／詳細版（mine.js），開啟列印畫面用瀏覽器的「儲存為 PDF」。
(function () {
  'use strict';
  const P = window.__playerAPI;
  const { el, store, CARD } = P;
  const C = window.TaktikCalc;
  const $ = (id) => document.getElementById(id);
  const text = (s) => String(s == null ? '' : s).trim();
  const KEY = 'taktik-armies-v1';

  // ---------- 資料 ----------
  let armies = store.get(KEY, []);
  if (!Array.isArray(armies)) armies = [];
  const save = () => store.set(KEY, armies);
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const findArmy = (id) => armies.find((a) => a.id === id);
  // 單位搬過資料夾（例如補上子陣營）時，舊軍表用「同系列、同陣營、同檔名」找回來
  const unitOf = (path) => P.units.find((u) => u.path === path) || (() => {
    const a = String(path || '').split('/'); const file = a[a.length - 1];
    return P.units.find((u) => { const b = u.path.split('/'); return b[b.length - 1] === file && b[1] === a[1] && b[2] === a[2]; });
  })();

  // 選項 → 可以選的項目
  //   models：「此單位可以最多增加5個[X]」＋「每個150pts」→ 加人數（0～5）
  //   qty：「每個50pts」→ 填數量；perModel：「5pts/模型」→ 選幾個模型用（要等於單位人數）；check：「50pts」「免費」→ 勾選；head：沒有分數的標題列（只顯示）
  function parseOptions(card) {
    let group = -1, single = false; // 「…替換成一個以下選項：」底下的勾選項只能選一個
    return (card.options || []).map((o, i) => {
      if (!o.sub) { group = i; single = /一個以下|一個選項/.test(text(o.text)); }
      const g = { group, single: !!o.sub && single };
      const t = text(o.text), pts = text(o.pts);
      const n = (pts.match(/-?\s*\d+(?:\.\d+)?/) || [])[0];
      const val = /^(每[個把])?免費$/.test(pts) ? 0 : n != null ? parseFloat(n.replace(/\s/g, '')) : null;
      const perModel = /[\/／]\s*模型|每個模型/.test(pts);
      const per = perModel || /每[個把]/.test(pts);
      const mm = t.match(/增加\s*(\d+)\s*個/);
      if (mm && val != null) return { i, kind: 'models', text: t, max: parseInt(mm[1], 10), val, sub: !!o.sub, ...g };
      if (val == null) return { i, kind: 'head', text: t, sub: !!o.sub, ...g };
      return { i, kind: per ? 'qty' : 'check', perModel, text: t, val, pts, sub: !!o.sub, ...g };
    });
  }
  const optsOf = (u) => parseOptions(CARD.normalize(u.data));
  // 單位人數：單位構成每行開頭的數字加起來（載具算台數），再加上選的「增加 N 個」
  function modelCount(e, u) {
    const d = CARD.normalize(u.data);
    let n = 0;
    (d.composition || []).forEach((c) => {
      const m = String(c).match(/^\s*(\d+)\s*[個名隻台輛架位]/);
      if (!m) return;
      if (d.kind === 'vehicle' && !/配備/.test(c)) return; // 載具：組員那行不算
      n += parseInt(m[1], 10);
    });
    optsOf(u).forEach((o) => { if (o.kind === 'models') n += (e.sel || {})[o.i] || 0; });
    return n || 1;
  }
  const optName = (t) => String(t).split(/[：:]/)[0];
  // 可挑選法術的單位：{ sp, q, lib }；q.pick＝要挑幾個；lib＝法術庫裡可以挑的（已經固定會的不列）
  function spellInfo(u) {
    const d = CARD.normalize(u.data);
    if (!d.spells || d.spells.mode !== 'pick') return null;
    const q = CARD.spellQuota(d);
    const fixed = new Set(d.spells.list.map((s) => text(s.name)));
    const lib = window.TaktikSpells ? window.TaktikSpells.forUnit(u, d.spells.schools).filter((x) => !fixed.has(text(x.name))) : [];
    return { sp: d.spells, q, lib };
  }
  const chosenSpells = (e, info) => (e.spells || []).filter((n) => info.lib.some((x) => x.name === n));
  // 挑到 [攻擊] 法術：1 個算 2 個，所以再加一份法術分（獨立整個單位一次；部隊每個模型）
  const isAtkSpell = (x) => text(x.rules).split('、').some((t) => text(t) === '攻擊');
  function atkSpellPts(e, u) {
    const step = (((u.data || {}).result || {}).steps || []).find((s) => /會的法術/.test(s.label || ''));
    const m = step && String(step.calc).match(/，(\d+(?:\.\d+)?) × \d+/);
    return m ? parseFloat(m[1]) * (/部隊/.test(step.calc) ? modelCount(e, u) : 1) : 0;
  }
  const fmt = (n) => (Math.round(n * 100) / 100).toString();

  // 子陣營規則送的單位：軍表選這個子陣營時，第一個加入的本體 0 分（選項照算）。卡萊、塔達力姆「瞬間躍傳」：免費獲得 1 個水晶塔
  const FREE_UNITS = ['卡萊', '塔達力姆'].map((subfaction) => ({ series: '星海爭霸', faction: '神族', subfaction, unit: '水晶塔' }));
  const freeRule = (a, u) => (a && u ? FREE_UNITS.find((r) => r.series === a.series && r.faction === a.faction && r.subfaction === a.subfaction && u.segs[0] === r.series && u.segs[1] === r.faction && u.name.startsWith(r.unit)) : null);
  const isFree = (e, a) => {
    const ar = a || armies.find((x) => x.entries.includes(e));
    const r = freeRule(ar, unitOf(e.path));
    return !!r && ar.entries.find((x) => freeRule(ar, unitOf(x.path)) === r) === e;
  };
  // 通用子陣營（政權、戰團、蟲群…）是代號：軍表選了實際子陣營，單位就算那個子陣營
  function subOf(u, a) {
    const s = (u && u.segs[2]) || '';
    const G = window.TaktikBrowse.lists.GENERIC;
    return a && a.subfaction && a.faction === u.segs[1] && a.series === u.segs[0] && G.includes(s) && !G.includes(a.subfaction) ? a.subfaction : s;
  }
  // 子陣營專屬單位：資料夾是實際子陣營（不是通用代號、不是陣營共用）；只有選同一個子陣營的軍表能用
  const ownSub = (u) => { const s = (u && u.segs[2]) || ''; return s && !window.TaktikBrowse.lists.GENERIC.includes(s) ? s : ''; };
  const sameFaction = (u, a) => !!u && !!a.faction && u.segs[0] === a.series && u.segs[1] === a.faction;
  const subAllowed = (u, a) => !sameFaction(u, a) || !a.subfaction || !ownSub(u) || ownSub(u) === a.subfaction;
  const whereOf = (u, a) => [u.segs[0], u.segs[1], subOf(u, a)].filter(Boolean).join(' › ');
  const subTag = (u, a) => { const s = subOf(u, a); return s ? el('span', { class: 'pick-sub' + (s !== a.subfaction ? ' other' : '') }, s) : null; };
  function entryPts(e) {
    const u = unitOf(e.path);
    if (!u || u.total == null) return null;
    let t = isFree(e) ? 0 : u.total;
    optsOf(u).forEach((o) => {
      const v = (e.sel || {})[o.i];
      if (!v) return;
      if (o.kind === 'models' || o.kind === 'qty') t += o.val * v;
      else if (o.kind === 'check') t += o.val;
    });
    const info = spellInfo(u);
    if (info) { const k = info.lib.filter((x) => isAtkSpell(x) && (e.spells || []).includes(x.name)).length; if (k) t += k * atkSpellPts(e, u); }
    return t;
  }
  const armyPts = (a) => a.entries.reduce((s, e) => s + (entryPts(e) || 0), 0);
  const isUnique = (u) => u && CARD.normalize(u.data).profiles.some((p) => /人物\s*[(（]\s*獨特/.test(p.keywords || ''));

  // 指揮官：軍表裡選一個 HQ 當指揮官（只有 1 個 HQ 就是它）；只有指揮官的 (Cmd.) 能力有效
  const isHQ = (u) => !!u && u.category === 'HQ';
  function commanderOf(a) {
    const hqs = a.entries.filter((e) => isHQ(unitOf(e.path)));
    const c = hqs.find((e) => e.uid === a.commander);
    return c || (hqs.length === 1 ? hqs[0] : null);
  }
  function checks(a) {
    const out = [];
    const hqN = a.entries.filter((e) => isHQ(unitOf(e.path))).length;
    if (hqN > 1 && !commanderOf(a)) out.push(`有 ${hqN} 個 HQ，要選一個當指揮官`);
    const total = armyPts(a);
    if (a.cap > 0 && total > a.cap) out.push(`總分 ${fmt(total)} 超過上限 ${a.cap}（多 ${fmt(total - a.cap)}）`);
    const cnt = {};
    a.entries.forEach((e) => { const u = unitOf(e.path); const c = (u && u.category) || '未分類'; cnt[c] = (cnt[c] || 0) + 1; });
    Object.entries(a.limits || {}).forEach(([c, l]) => {
      const n = cnt[c] || 0;
      if (l.min != null && n < l.min) out.push(`${c} 至少 ${l.min} 個（目前 ${n}）`);
      if (l.max != null && n > l.max) out.push(`${c} 最多 ${l.max} 個（目前 ${n}）`);
    });
    const seen = {};
    a.entries.forEach((e) => { const u = unitOf(e.path); if (isUnique(u)) seen[u.name] = (seen[u.name] || 0) + 1; });
    Object.entries(seen).forEach(([n, k]) => { if (k > 1) out.push(`「${n}」是人物(獨特)，只能放 1 個（目前 ${k}）`); });
    a.entries.forEach((e) => { if (!unitOf(e.path)) out.push(`找不到「${e.name}」（資料庫裡可能改名或刪除了）`); });
    // 子陣營專屬單位混進別的子陣營（先加單位再換子陣營、舊軍表）
    const wrong = {};
    a.entries.forEach((e) => { const u = unitOf(e.path); if (sameFaction(u, a) && ownSub(u) && ownSub(u) !== a.subfaction) wrong[u.name] = ownSub(u); });
    Object.entries(wrong).forEach(([n, s]) => out.push(`「${n}」是${s}專屬單位，${a.subfaction ? `${a.subfaction}不能使用` : `子陣營要選${s}`}`));
    // 每個模型的升級：選了就要整個單位都升級（數量＝單位人數）
    a.entries.forEach((e) => {
      const u = unitOf(e.path); if (!u) return;
      const info = spellInfo(u);
      if (info && info.q.pick) {
        const k = chosenSpells(e, info).length;
        if (!info.lib.length) out.push(`「${u.name}」可以挑 ${info.q.pick} 個法術，但法術庫還沒有「${info.sp.schools.join('、')}」的法術`);
        else if (k !== info.q.pick) out.push(`「${u.name}」要挑 ${info.q.pick} 個法術（目前 ${k} 個）`);
      }
      const n = modelCount(e, u);
      optsOf(u).forEach((o) => { const v = (e.sel || {})[o.i] || 0; if (o.perModel && v && v !== n) out.push(`「${u.name}」的「${optName(o.text)}」選了 ${v} 個模型，單位有 ${n} 個模型，數量要一樣`); });
    });
    return out;
  }
  const touch = (a) => { a.updatedAt = Date.now(); save(); };

  // ---------- 軍表清單 #/armies ----------
  function renderList() {
    const box = $('armies-list');
    box.replaceChildren();
    if (!armies.length) {
      box.append(el('div', { class: 'empty' }, el('h2', null, '還沒有軍表')));
      return;
    }
    const ul = el('ul', { class: 'units' });
    armies.slice().sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0)).forEach((a) => {
      const total = armyPts(a);
      const bad = checks(a).length;
      ul.append(el('li', { class: 'army-li' },
        el('a', { class: 'unit-row', href: '#/army/' + a.id, 'data-army': '1' },
          el('div', { class: 'row-main' },
            el('div', { class: 'row-name' }, a.name || '未命名軍表'),
            el('div', { class: 'row-path' }, `${a.faction ? `${a.faction}${a.subfaction ? '・' + a.subfaction : ''}・` : ''}${a.entries.length} 個單位${a.cap ? `・上限 ${a.cap}` : ''}${bad ? `・⚠ ${bad} 個問題` : ''}`)),
          el('div', { class: 'row-pts' + (a.cap && total > a.cap ? ' over' : '') }, el('span', null, fmt(total), el('small', null, 'pts')))),
        el('div', { class: 'army-li-actions' },
          el('button', { type: 'button', onclick: () => { const c = JSON.parse(JSON.stringify(a)); c.id = newId(); c.name = (a.name || '軍表') + '（複製）'; c.mine = false; c.updatedAt = Date.now(); armies.push(c); save(); renderList(); } }, '複製'),
          a.mine ? el('button', { type: 'button', onclick: () => { a.mine = false; touch(a); renderList(); } }, '移出我的軍表') : null,
          el('button', { type: 'button', class: 'danger', onclick: () => { if (confirm(`刪除軍表「${a.name || '未命名軍表'}」？刪除後不能復原。`)) { armies = armies.filter((x) => x !== a); save(); renderList(); } } }, '刪除'))));
    });
    box.append(ul);
  }
  $('army-new').addEventListener('click', () => {
    const a = { id: newId(), name: `我的軍表 ${armies.length + 1}`, cap: null, limits: {}, entries: [], createdAt: Date.now(), updatedAt: Date.now() };
    armies.push(a); save();
    P.go('#/army/' + a.id);
  });

  // ---------- 單一軍表 #/army/<id> ----------
  let cur = null;
  const open = new Set(); // 展開設定的單位
  function renderArmy(id) {
    cur = findArmy(id);
    const body = $('army-body');
    body.replaceChildren();
    if (!cur) { $('army-name').value = ''; body.append(el('div', { class: 'empty' }, el('p', null, '找不到這份軍表（可能已刪除）。'))); return; }
    $('army-name').value = cur.name || '';
    $('army-cap').value = cur.cap || '';
    renderLimits();
    renderFaction();
    drawMineBtn();
    drawArmy();
  }
  // ---------- 陣營：系列 › 陣營 › 子陣營（軍表用的陣營規則；加單位時只列這個陣營） ----------
  const LISTS = () => (window.TaktikBrowse && window.TaktikBrowse.lists) || null;
  const armyRules = (a) => (a.faction && window.TaktikRules ? window.TaktikRules.forUnit([a.series, a.faction, a.subfaction || '']) : []);
  function renderFaction() {
    const box = $('army-faction');
    const a = cur, L = LISTS();
    if (!L) { box.replaceChildren(); return; }
    const sel = (label, key, list, none) => {
      const s = el('select', { 'aria-label': label, onchange: (ev) => {
        a[key] = ev.target.value || '';
        if (key === 'series') { a.faction = ''; a.subfaction = ''; }
        if (key === 'faction') a.subfaction = '';
        touch(a); renderFaction(); drawArmy();
      } }, el('option', { value: '' }, none), ...list.map((x) => el('option', { value: x, selected: a[key] === x ? true : null }, x + (key === 'subfaction' && L.GENERIC.includes(x) ? '（通用）' : ''))));
      return el('label', { class: 'af-sel' }, el('span', null, label), s);
    };
    const row = el('div', { class: 'af-row' }, sel('系列', 'series', L.seriesList(), '選擇系列'));
    if (a.series) row.append(sel('陣營', 'faction', L.factionList(a.series), '選擇陣營'));
    if (a.faction) { const subs = L.subs(a.series, a.faction); if (subs.length) row.append(sel('子陣營', 'subfaction', subs, '不選')); }
    const kids = [row];
    const secs = a.faction && window.TaktikMine ? window.TaktikMine.ruleSections(a, 'h5') : [];
    if (secs.length) {
      secs.forEach((x) => kids.push(el('details', { class: 'af-rules' }, el('summary', null, x.title), el('div', { class: 'af-rule' }, ...x.nodes))));
    } else if (!a.faction) kids.push(el('p', { class: 'af-hint' }, '先選系列和陣營，加入單位時就只列這個陣營的單位。'));
    box.replaceChildren(...kids);
  }
  function drawArmy() {
    const a = cur;
    const total = armyPts(a);
    $('army-total').replaceChildren(el('b', { class: a.cap && total > a.cap ? 'over' : '' }, fmt(total)), a.cap ? ` / ${a.cap}` : '', el('small', null, ' pts'));
    const probs = checks(a);
    const warn = $('army-warn');
    warn.replaceChildren(...(probs.length ? [el('ul', null, probs.map((p) => el('li', null, p)))] : []));
    warn.hidden = !probs.length;
    const body = $('army-body');
    body.replaceChildren();
    // 所有類別都列出來（照類別清單順序，同 New Recruit）；每個類別旁邊「＋」只挑那個類別的單位
    const groups = {};
    a.entries.forEach((e) => { const u = unitOf(e.path); const c = (u && u.category) || '未分類'; (groups[c] = groups[c] || []).push(e); });
    const cats = [...new Set([...P.catList, ...Object.keys(groups)])].sort((x, y) => P.catIndex(x) - P.catIndex(y));
    cats.forEach((c) => {
      const list = groups[c] || [];
      const lim = (a.limits || {})[c];
      const limTxt = lim ? `　${lim.min != null ? '至少 ' + lim.min : ''}${lim.min != null && lim.max != null ? '、' : ''}${lim.max != null ? '最多 ' + lim.max : ''}` : '';
      body.append(el('div', { class: 'army-cat' + (list.length ? '' : ' empty-cat') },
        el('h3', null, c, el('span', { class: 'cat-n' }, `（${list.length}）${limTxt}`)),
        el('button', { type: 'button', class: 'cat-add', 'aria-label': `加入${c}單位`, onclick: () => openPicker(c) }, '＋')));
      list.forEach((e) => body.append(entryView(e)));
    });
  }
  function entryView(e) {
    const u = unitOf(e.path);
    const pts = entryPts(e);
    const isOpen = open.has(e.uid);
    const head = el('div', { class: 'ae-head' },
      el('button', { type: 'button', class: 'ae-toggle', 'aria-expanded': String(isOpen), onclick: () => { if (open.has(e.uid)) open.delete(e.uid); else open.add(e.uid); drawArmy(); } },
        el('span', { class: 'ae-name' }, u ? u.name : e.name, u ? subTag(u, cur) : null), el('span', { class: 'ae-sum' }, summary(e, u))),
      el('span', { class: 'ae-pts' }, pts == null ? '—' : fmt(pts), el('small', null, 'pts')));
    const box = el('div', { class: 'army-entry' + (u ? '' : ' missing') }, head);
    if (isOpen && u) box.append(entryEditor(e, u));
    return box;
  }
  function summary(e, u, a) {
    if (!u) return '找不到這個單位';
    const bits = [];
    const ar = a || cur;
    if (ar && commanderOf(ar) === e) bits.push('指揮官');
    if (ar && isFree(e, ar)) bits.push(`免費（${ar.subfaction}）`);
    optsOf(u).forEach((o) => {
      const v = (e.sel || {})[o.i];
      if (!v) return;
      if (o.kind === 'models') bits.push(`+${v} 個`);
      else if (o.kind === 'qty') bits.push(`${o.perModel ? optName(o.text) : o.text}×${v}`);
      else if (o.kind === 'check') bits.push(/[：:]/.test(o.text) ? optName(o.text) : o.text);
    });
    const info = spellInfo(u);
    if (info && info.q.pick) bits.push(`法術 ${chosenSpells(e, info).length}/${info.q.pick}`);
    return bits.length ? bits.join('、') : whereOf(u, ar);
  }
  function entryEditor(e, u) {
    e.sel = e.sel || {};
    const opts = optsOf(u);
    const box = el('div', { class: 'ae-edit' });
    const setv = (i, v) => { if (v) e.sel[i] = v; else delete e.sel[i]; touch(cur); drawArmy(); };
    const info = spellInfo(u);
    const hq = isHQ(u);
    if (hq) {
      const id = `cmd-${e.uid}`;
      const on = commanderOf(cur) === e;
      box.append(el('div', { class: 'ae-opt ae-cmd' },
        el('input', { type: 'checkbox', id, checked: on ? true : null, onchange: (ev) => { if (ev.target.checked) cur.commander = e.uid; else if (cur.commander === e.uid) cur.commander = null; touch(cur); drawArmy(); } }),
        el('label', { for: id }, '擔任指揮官（解鎖 (Cmd.) 能力）'),
        el('span', { class: 'ae-val' }, on && cur.commander !== e.uid ? '唯一的 HQ' : '')));
    }
    if (!opts.length && !(info && info.q.pick) && !hq) box.append(el('p', { class: 'ae-none' }, '這個單位沒有可選的選項。'));
    opts.forEach((o) => {
      const v = e.sel[o.i] || 0;
      const row = el('div', { class: 'ae-opt' + (o.sub ? ' sub' : '') + (o.kind === 'head' ? ' head' : '') });
      if (o.kind === 'head') { row.append(el('span', null, o.text)); box.append(row); return; }
      if (o.kind === 'check') {
        const id = `o-${e.uid}-${o.i}`;
        const pick = (on) => {
          if (on && o.single) opts.forEach((x) => { if (x !== o && x.single && x.group === o.group && x.kind === 'check') delete e.sel[x.i]; });
          setv(o.i, on ? 1 : 0);
        };
        row.append(el('input', { type: 'checkbox', id, class: o.single ? 'one' : null, checked: v ? true : null, onchange: (ev) => pick(ev.target.checked) }),
          el('label', { for: id }, o.text), el('span', { class: 'ae-val' }, o.val ? `${o.val > 0 ? '+' : ''}${fmt(o.val)}` : '免費'));
      } else {
        const max = o.kind === 'models' ? o.max : 99;
        const bad = o.perModel && v && v !== modelCount(e, u);
        row.append(el('span', { class: 'ae-label' + (bad ? ' over' : '') }, o.perModel ? `${o.text}（${fmt(o.val)} pts/模型${bad ? `，要選 ${modelCount(e, u)} 個` : ''}）` : `${o.text}（${o.val ? `每個 ${fmt(o.val)}` : '免費'}）`),
          el('span', { class: 'stepper' },
            el('button', { type: 'button', 'aria-label': '減少', disabled: v <= 0 ? true : null, onclick: () => setv(o.i, Math.max(0, v - 1)) }, '−'),
            el('span', { class: 'stepper-n', 'aria-live': 'polite' }, String(v)),
            el('button', { type: 'button', 'aria-label': '增加', disabled: v >= max ? true : null, onclick: () => setv(o.i, Math.min(max, v + 1)) }, '＋')));
      }
      box.append(row);
    });
    if (info && info.q.pick) box.append(spellPicker(e, info));
    box.append(el('div', { class: 'ae-actions' },
      el('a', { href: '#/unit/' + encodeURIComponent(e.path), class: 'unit-link' }, '看資料卡'),
      el('button', { type: 'button', onclick: () => { const c = JSON.parse(JSON.stringify(e)); c.uid = newId(); cur.entries.splice(cur.entries.indexOf(e) + 1, 0, c); touch(cur); drawArmy(); } }, '再加一個'),
      el('button', { type: 'button', class: 'danger', onclick: () => { cur.entries = cur.entries.filter((x) => x !== e); open.delete(e.uid); touch(cur); drawArmy(); } }, '移除')));
    return box;
  }
  // 挑法術：資料卡寫的法術系裡挑，數量＝法術等級−固定會的
  function spellPicker(e, info) {
    const chosen = chosenSpells(e, info);
    const box = el('div', { class: 'ae-spells' },
      el('div', { class: 'ae-sp-head' + (chosen.length > info.q.pick ? ' over' : '') }, `法術：挑 ${chosen.length}/${info.q.pick} 個（法術等級 ${info.q.level}）`));
    if (info.sp.list.length) box.append(el('div', { class: 'ae-sp-fixed' }, '固定會：' + info.sp.list.map((s) => text(s.name).replace(/[A-Za-z].*$/, '')).join('、')));
    if (!info.lib.length) { box.append(el('p', { class: 'ae-none' }, `法術庫還沒有「${info.sp.schools.join('、')}」的法術。`)); return box; }
    let school = null;
    info.lib.forEach((x) => {
      if (x.school !== school) { school = x.school; box.append(el('div', { class: 'ae-sp-school' }, school)); }
      const id = `sp-${e.uid}-${x.school}-${x.name}`;
      const on = chosen.includes(x.name);
      box.append(el('div', { class: 'ae-opt' },
        el('input', { type: 'checkbox', id, checked: on ? true : null, onchange: (ev) => {
          const set = new Set(chosenSpells(e, info));
          if (ev.target.checked) set.add(x.name); else set.delete(x.name);
          e.spells = [...set]; if (!e.spells.length) delete e.spells;
          touch(cur); drawArmy();
        } }),
        el('label', { for: id }, text(x.name).replace(/[A-Za-z].*$/, ''), x.rules ? ` [${x.rules}]` : ''),
        el('span', { class: 'ae-val' }, `SC${x.SC || '-'}${isAtkSpell(x) ? `・+${fmt(atkSpellPts(e, unitOf(e.path)))}` : ''}`)));
    });
    return box;
  }
  $('army-name').addEventListener('input', (ev) => { if (cur) { cur.name = ev.target.value; touch(cur); } });
  $('army-cap').addEventListener('input', (ev) => { if (!cur) return; const n = parseInt(ev.target.value, 10); cur.cap = n > 0 ? n : null; touch(cur); drawArmy(); });

  // 類別數量限制：每個類別 至少／最多，預設「不限」
  function renderLimits() {
    const box = $('army-limits');
    box.replaceChildren();
    const cats = [...new Set([...P.catList, ...P.units.map((u) => u.category).filter(Boolean)])];
    const sel = (c, k) => {
      const v = cur.limits[c] && cur.limits[c][k] != null ? String(cur.limits[c][k]) : '';
      const s = el('select', { 'aria-label': `${c} ${k === 'min' ? '至少' : '最多'}` },
        el('option', { value: '' }, '不限'), ...Array.from({ length: 13 }, (_, n) => el('option', { value: String(n) }, String(n))));
      s.value = v;
      s.addEventListener('change', () => {
        cur.limits[c] = cur.limits[c] || {};
        if (s.value === '') delete cur.limits[c][k]; else cur.limits[c][k] = parseInt(s.value, 10);
        if (!Object.keys(cur.limits[c]).length) delete cur.limits[c];
        touch(cur); drawArmy();
      });
      return s;
    };
    box.append(el('div', { class: 'lim-row lim-head' }, el('span', null, '類別'), el('span', null, '至少'), el('span', null, '最多')),
      ...cats.map((c) => el('div', { class: 'lim-row' }, el('span', null, c), sel(c, 'min'), sel(c, 'max'))));
  }
  $('army-limits-reset').addEventListener('click', () => { if (!cur) return; cur.limits = {}; touch(cur); renderLimits(); drawArmy(); });

  // ---------- 加入單位（從資料庫挑） ----------
  // 一層層點：系列 › 陣營 › 子陣營（跟單位圖鑑的選單一樣），到子陣營才列出單位；有輸入搜尋時直接列出目前範圍內符合的單位
  let pickPath = [];
  let pickCat = null; // 從類別旁的「＋」打開時只看那個類別
  function openPicker(cat) {
    pickCat = typeof cat === 'string' ? cat : null;
    $('pick-wrap').hidden = false;
    document.body.classList.add('kw-open');
    $('pick-msg').textContent = '';
    drawPicker();
  }
  function closePicker() { $('pick-wrap').hidden = true; document.body.classList.remove('kw-open'); drawArmy(); }
  const inPath = (u, path) => path.every((g, i) => u.segs[i] === g);
  function unitRow(u) {
    const n = cur.entries.filter((e) => e.path === u.path).length;
    return el('li', null, el('button', { type: 'button', class: 'pick-row', onclick: () => {
      cur.entries.push({ uid: newId(), path: u.path, name: u.name, sel: {} }); touch(cur); drawPicker();
      $('pick-msg').textContent = `已加入：${u.name}`;
    } },
    el('span', { class: 'pick-name' }, u.name, n ? el('span', { class: 'pick-n' }, ` ×${n}`) : null, subOf(u, cur) ? el('span', { class: 'pick-sub' + (cur.subfaction && subOf(u, cur) !== cur.subfaction ? ' other' : '') }, subOf(u, cur)) : null),
    el('span', { class: 'pick-pts' }, freeRule(cur, u) && !cur.entries.some((e) => freeRule(cur, unitOf(e.path)) === freeRule(cur, u)) ? '免費' : u.total != null ? `${u.total}pts` : '—'),
    el('span', { class: 'pick-add', 'aria-hidden': 'true' }, '＋')));
  }
  function drawPicker() {
    // 軍表選了陣營 → 直接列這個陣營的單位（選了子陣營就不列其他子陣營的專屬單位）；沒選 → 一層層點到陣營
    if (cur.faction) pickPath = [cur.series, cur.faction];
    else pickPath = pickPath.slice(0, 2);
    // 範圍若已經沒有單位（例如資料變了）就退回上一層
    while (pickPath.length && !P.units.some((u) => inPath(u, pickPath))) pickPath = pickPath.slice(0, -1);
    const q = $('pick-q').value.toLowerCase().split(/\s+/).filter(Boolean);
    // 麵包屑：全部 › 系列 › 陣營 › 子陣營（點哪一層就回到哪一層）
    const crumbs = $('pick-crumbs');
    if (cur.faction) crumbs.replaceChildren(el('span', { class: 'crumb on' }, `${cur.series} › ${cur.faction}${cur.subfaction ? `（${cur.subfaction}）` : ''}`));
    else crumbs.replaceChildren(el('button', { type: 'button', class: 'crumb' + (pickPath.length ? '' : ' on'), onclick: () => { pickPath = []; drawPicker(); } }, '全部'),
      ...pickPath.flatMap((g, i) => [el('span', { class: 'crumb-sep', 'aria-hidden': 'true' }, '›'),
        el('button', { type: 'button', class: 'crumb' + (i === pickPath.length - 1 ? ' on' : ''), onclick: () => { pickPath = pickPath.slice(0, i + 1); drawPicker(); } }, g)]));
    const body = $('pick-body');
    const inScope = P.units.filter((u) => inPath(u, pickPath) && subAllowed(u, cur) && (!pickCat || (u.category || '未分類') === pickCat));
    $('pick-title').textContent = pickCat ? `加入單位：${pickCat}` : '加入單位';
    $('pick-catbar').replaceChildren(...(pickCat ? [el('span', null, `只顯示「${pickCat}」`), el('button', { type: 'button', onclick: () => { pickCat = null; drawPicker(); } }, '顯示全部類別')] : []));
    $('pick-catbar').hidden = !pickCat;
    const LEVEL = ['系列', '陣營', '子陣營'];
    const next = [...new Set(inScope.map((u) => u.segs[pickPath.length]).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'zh-Hant'));
    if (!q.length && pickPath.length < 2 && next.length) {
      // 還沒到子陣營：列出下一層的資料夾；沒有子陣營的單位（只有系列 › 陣營）直接列在下面
      const direct = inScope.filter((u) => u.segs.length === pickPath.length)
        .sort((x, y) => P.catIndex(x.category) - P.catIndex(y.category) || x.name.localeCompare(y.name, 'zh-Hant'));
      body.replaceChildren(el('p', { class: 'pick-level' }, `選擇${LEVEL[pickPath.length]}`),
        el('ul', { class: 'pick-list' }, next.map((g) => {
          const cnt = inScope.filter((u) => u.segs[pickPath.length] === g).length;
          return el('li', null, el('button', { type: 'button', class: 'pick-row pick-folder', onclick: () => { pickPath = [...pickPath, g]; drawPicker(); } },
            el('span', { class: 'pick-name' }, g), el('span', { class: 'pick-pts' }, `${cnt} 個單位`), el('span', { class: 'pick-go', 'aria-hidden': 'true' }, '›')));
        })), ...(direct.length ? [el('p', { class: 'pick-level' }, '沒有子陣營的單位'), el('ul', { class: 'pick-list' }, direct.map(unitRow))] : []));
    } else {
      // 子陣營（或有搜尋）：列出單位，照類別分組
      // 照類別分組；陣營內的子陣營寫在單位旁邊（軍表選的子陣營排前面）
      const subRank = (u) => (!u.segs[2] ? 1 : u.segs[2] === cur.subfaction ? 0 : 2);
      const hits = inScope.filter((u) => q.every((w) => u.hay.includes(w)))
        .sort((x, y) => x.segs.slice(0, 2).join('/').localeCompare(y.segs.slice(0, 2).join('/'), 'zh-Hant') || P.catIndex(x.category) - P.catIndex(y.category) || subRank(x) - subRank(y) || (x.segs[2] || '').localeCompare(y.segs[2] || '', 'zh-Hant') || x.name.localeCompare(y.name, 'zh-Hant'));
      const ul = el('ul', { class: 'pick-list' });
      let lastHead = null;
      hits.forEach((u) => {
        const where = pickPath.length >= 2 ? '' : u.segs.slice(pickPath.length, 2).join(' › ') + '　';
        const head = `${where}${u.category || '未分類'}`;
        if (head !== lastHead) { lastHead = head; ul.append(el('li', { class: 'cat-head' }, head)); }
        ul.append(unitRow(u));
      });
      body.replaceChildren(hits.length ? ul : el('p', { class: 'empty' }, '找不到符合的單位'));
    }
    $('pick-total').textContent = `目前 ${fmt(armyPts(cur))}${cur.cap ? ` / ${cur.cap}` : ''} pts`;
  }
  $('army-add').addEventListener('click', () => openPicker());
  $('pick-done').addEventListener('click', closePicker);
  $('pick-scrim').addEventListener('click', closePicker);
  $('pick-q').addEventListener('input', drawPicker);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('pick-wrap').hidden) closePicker(); });

  // ---------- 匯出（列印）：簡易版／詳細版都在 mine.js ----------
  $('army-pdf').addEventListener('click', () => { if (cur && window.TaktikMine) window.TaktikMine.printArmy(cur, false); });
  $('army-pdf-full').addEventListener('click', () => { if (cur && window.TaktikMine) window.TaktikMine.printArmy(cur, true); });
  // 我的軍表：存進去（之後在「我的軍表」用電子版查閱）
  function drawMineBtn() {
    const b = $('army-mine');
    if (!cur) return;
    b.textContent = cur.mine ? '已存到我的軍表 ›' : '存到我的軍表';
    b.classList.toggle('on', !!cur.mine);
  }
  $('army-mine').addEventListener('click', () => {
    if (!cur) return;
    if (cur.mine) { P.go('#/mine/' + cur.id); return; }
    cur.mine = true; touch(cur); drawMineBtn();
  });

  window.TaktikArmy = {
    renderList, renderArmy,
    get armies() { return armies; },
    count: () => armies.length,
    _spellInfo: spellInfo, _chosenSpells: chosenSpells, _pts: armyPts, _checks: checks, _opts: optsOf, _entryPts: entryPts, _unitOf: unitOf, _summary: summary, _commander: commanderOf, _subOf: subOf, _whereOf: whereOf, _subTag: subTag, _rules: armyRules,
  };
})();
