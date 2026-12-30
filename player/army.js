// 組軍表（玩家端）：軍表存在這台裝置（localStorage），可以有很多份。
// 單位不限系列／陣營；每個單位可以調人數（OPTIONS 的「最多增加N個…每個Xpts」）和勾選選項（分數自動加總）。
// 規則檢查：分數上限、類別數量上下限（預設不限）、分隊編制、同一個「人物(獨特)」只能一個。
// 匯出：在「我的軍表」（mine.js），開啟列印畫面用瀏覽器的「儲存為 PDF」。
(function () {
  'use strict';
  const P = window.__playerAPI;
  const { el, store, CARD } = P;
  const C = window.TaktikCalc;
  const $ = (id) => document.getElementById(id);
  const text = (s) => String(s == null ? '' : s).trim();
  const KEY = 'taktik-armies-v2'; // v2：一定有分數上限、主力分隊、陣營（使用者 2026-12-30 要求舊軍表全部作廢）

  // ---------- 資料 ----------
  let armies = store.get(KEY, []);
  if (!Array.isArray(armies)) armies = [];
  const save = () => store.set(KEY, armies);
  try { localStorage.removeItem('taktik-armies-v1'); } catch (e) { /* 使用者 2026-12-30：舊軍表全部刪除 */ }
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
    if (ar && (detOf(e, ar) || {}).role === 'ally') return false;
    const r = freeRule(ar, unitOf(e.path));
    return !!r && ar.entries.find((x) => (detOf(x, ar) || {}).role !== 'ally' && freeRule(ar, unitOf(x.path)) === r) === e;
  };
  const GENERICS = () => (window.TaktikBrowse ? window.TaktikBrowse.lists.GENERIC : []);
  // 通用子陣營（政權、戰團、蟲群…）是代號：軍表選了實際子陣營，單位就算那個子陣營
  function subOf(u, a) {
    const s = (u && u.segs[2]) || '';
    const G = GENERICS();
    return a && a.subfaction && a.faction === u.segs[1] && a.series === u.segs[0] && G.includes(s) && !G.includes(a.subfaction) ? a.subfaction : s;
  }
  // 子陣營專屬單位：資料夾是實際子陣營（不是通用代號、不是陣營共用）；只有選同一個子陣營的軍表能用
  const ownSub = (u) => { const s = (u && u.segs[2]) || ''; return s && !GENERICS().includes(s) ? s : ''; };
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

  // ---------- 分隊（9 版的五種＋旅級；HH2.0 的主力／聯軍架構，使用者 2026-12-30） ----------
  // a.dets = [{ id, role: main|extra|ally, type, faction, subfaction }]；單位的 e.det＝分隊 id（沒寫就算主力）；沒有 dets＝不使用分隊
  const DET_TYPES = {
    patrol: { name: '巡邏分隊', tac: 1, slots: { HQ: [1, 2], 戰線: [1, 3], 菁英: [0, 2], 快攻: [0, 2], 重型: [0, 2], 飛行器: [0, 2] } },
    battalion: { name: '營級分隊', tac: 2, slots: { HQ: [2, 3], 戰線: [3, 6], 菁英: [0, 6], 快攻: [0, 3], 重型: [0, 3], 飛行器: [0, 2] } },
    brigade: { name: '旅級分隊', tac: 3, slots: { HQ: [3, 5], 戰線: [6, 12], 菁英: [3, 8], 快攻: [3, 5], 重型: [3, 5], 飛行器: [0, 2] } },
    vanguard: { name: '先鋒分隊', slots: { HQ: [1, 2], 戰線: [0, 3], 菁英: [3, 6], 快攻: [0, 2], 重型: [0, 2], 飛行器: [0, 2] } },
    spearhead: { name: '矛頭分隊', slots: { HQ: [1, 2], 戰線: [0, 3], 菁英: [0, 2], 快攻: [0, 2], 重型: [3, 6], 飛行器: [0, 2] } },
    outrider: { name: '先驅分隊', slots: { HQ: [1, 2], 戰線: [0, 3], 菁英: [0, 2], 快攻: [3, 6], 重型: [0, 2], 飛行器: [0, 2] } },
  };
  const ALLY_SLOTS = { HQ: [1, 1], 戰線: [1, 4], 菁英: [0, 2], 快攻: [0, 1], 重型: [0, 1] };
  const DET_ROLE = { main: '主力', extra: '附加', ally: '聯軍' };
  const detsOf = (a) => (a && Array.isArray(a.dets) ? a.dets : []);
  const mainDet = (a) => detsOf(a).find((d) => d.role === 'main') || detsOf(a)[0] || null;
  const detOf = (e, a) => detsOf(a).find((d) => d.id === e.det) || mainDet(a);
  const detName = (d) => (d.role === 'ally' ? '聯軍分隊' : `${DET_ROLE[d.role]}・${(DET_TYPES[d.type] || DET_TYPES.patrol).name}`);
  const detSlots = (d) => (d.role === 'ally' ? ALLY_SLOTS : { ...(DET_TYPES[d.type] || DET_TYPES.patrol).slots, ...(d.role === 'main' ? { 領主級: [0, 1], 工事: [0, 2] } : {}) });
  const detEntries = (d, a) => a.entries.filter((e) => detOf(e, a) === d);
  const isInfantry = (u) => !!u && CARD.normalize(u.data).profiles.some((p) => String(p.keywords || '').split('、').map(text).includes('步兵'));
  // 分隊上限：分數上限（沒填就用目前總分）每 2500 分 1 個，10000 以上 5 個
  const detMax = (a) => { const p = a.cap || armyPts(a); return p > 10000 ? 5 : Math.max(1, Math.ceil(p / 2500)); };
  // 這個分隊用的陣營：聯軍用自己的，其他跟軍表一樣
  const detCtx = (d, a) => (d && d.role === 'ally' ? { series: a.series, faction: a.faction, subfaction: d.subfaction || '', ally: true } : a);
  const ctxOf = (e, a) => (a ? detCtx(detOf(e, a), a) : a);
  const slotLimit = (d, c, list, a) => (c === '召喚' ? [0, null] : c === '專用運輸' ? [0, detEntries(d, a).filter((e) => isInfantry(unitOf(e.path))).length] : detSlots(d)[c] || [0, 0]);
  function detCats(d, a) {
    const groups = {};
    detEntries(d, a).forEach((e) => { const u = unitOf(e.path); const c = (u && u.category) || '未分類'; (groups[c] = groups[c] || []).push(e); });
    const cats = [...new Set([...Object.keys(detSlots(d)), '專用運輸', '召喚', ...Object.keys(groups)])].sort((x, y) => P.catIndex(x) - P.catIndex(y));
    return cats.map((c) => { const list = groups[c] || []; const [min, max] = slotLimit(d, c, list, a); return { c, list, min, max }; });
  }
  function detChecks(a) {
    const ds = detsOf(a);
    if (!ds.length) return [];
    const out = [];
    const max = detMax(a);
    if (ds.length > max) out.push(`分隊最多 ${max} 個（${a.cap ? `分數上限 ${a.cap}` : `目前 ${fmt(armyPts(a))} 分`}，目前 ${ds.length} 個）`);
    ds.forEach((d) => {
      detCats(d, a).forEach(({ c, list, min, max: mx }) => {
        const n = list.length;
        if (n < min) out.push(`${detName(d)}：${c} 至少 ${min} 個（目前 ${n}）`);
        if (mx != null && n > mx) out.push(`${detName(d)}：${mx ? `${c} 最多 ${mx} 個（目前 ${n}）` : c === '專用運輸' ? `每個步兵單位才能帶 1 個專用運輸（目前 ${n}）` : `不能放${c}`}`);
      });
      const k = detCtx(d, a);
      if (!k.faction) { if (d.role === 'ally') out.push('聯軍分隊還沒選子陣營'); } else {
        const wrong = [...new Set(detEntries(d, a).map((e) => unitOf(e.path)).filter((u) => u && !(u.segs[0] === k.series && u.segs[1] === k.faction)).map((u) => u.name))];
        wrong.forEach((n) => out.push(`${detName(d)}：「${n}」不是${k.faction}的單位`));
      }
      if (d.role === 'ally') {
        if (!d.subfaction || d.subfaction === a.subfaction) out.push('聯軍分隊要選和主力不同的子陣營');
        const pts = detEntries(d, a).reduce((s, e) => s + (entryPts(e) || 0), 0), lim = (a.cap || armyPts(a)) / 2;
        if (pts > lim) out.push(`聯軍分隊最多 ${fmt(lim)} 分（總分的 50%，目前 ${fmt(pts)}）`);
      }
    });
    return out;
  }
  function removeDet(d) {
    const m = mainDet(cur);
    cur.entries.forEach((e) => { if (e.det === d.id) e.det = m.id; });
    cur.dets = cur.dets.filter((x) => x !== d);
    touch(cur); drawArmy();
  }
  function addDet(role, more) {
    cur.dets = [...detsOf(cur), { id: newId(), role, type: 'patrol', ...more }];
    allyPick = false;
    touch(cur); drawArmy();
  }
  // 子陣營清單：通用代號（政權、勢力…）只代表任何子陣營，不能選；自己有子陣營規則的（30K 禁軍的萬夫團）照列
  function subOptions(s, f) {
    const L = LISTS();
    if (!L || !s || !f) return [];
    const ruled = (x) => (window.TaktikRules ? window.TaktikRules.items() : []).some((r) => r.series === s && r.faction === f && r.subfaction === x);
    return L.subs(s, f).filter((x) => !L.GENERIC.includes(x) || ruled(x)).map((x) => [x, x]);
  }
  // 聯軍：目前只開放同陣營、不同子陣營（通用代號不算子陣營）
  const allySubs = (a) => { const L = LISTS(); return L && a.faction ? L.subs(a.series, a.faction).filter((x) => !L.GENERIC.includes(x) && x !== a.subfaction) : []; };
  let allyPick = false; // 正在選聯軍子陣營
  function detBar(a) {
    const ds = detsOf(a);
    const max = detMax(a), full = ds.length >= max;
    const subs = allySubs(a), hasAlly = ds.some((d) => d.role === 'ally');
    const box = el('div', { class: 'det-bar' }, el('div', { class: 'det-count' + (ds.length > max ? ' over' : '') }, `分隊 ${ds.length} / ${max}`),
      el('button', { type: 'button', disabled: full ? true : null, onclick: () => addDet('extra') }, '＋ 附加分隊'),
      el('button', { type: 'button', disabled: full || hasAlly || !subs.length ? true : null, 'aria-expanded': String(allyPick), onclick: () => { allyPick = !allyPick; drawArmy(); } }, '＋ 聯軍分隊'));
    if (allyPick && !full && !hasAlly) {
      box.append(el('label', { class: 'det-ally' }, el('span', null, '先選聯軍的子陣營'),
        el('select', { onchange: (ev) => { if (ev.target.value) addDet('ally', { subfaction: ev.target.value }); } }, el('option', { value: '' }, '請選擇'), ...subs.map((x) => el('option', { value: x }, x)))));
    }
    return box;
  }
  function detHead(d, a) {
    const pick = (label, val, list, none, set) => el('select', { 'aria-label': label, onchange: (ev) => { set(ev.target.value); touch(a); drawArmy(); } },
      none ? el('option', { value: '' }, none) : null, ...list.map(([v, t]) => el('option', { value: v, selected: v === val ? true : null }, t)));
    const pts = detEntries(d, a).reduce((s, e) => s + (entryPts(e) || 0), 0);
    const row = el('div', { class: 'det-sel' });
    if (d.role !== 'ally') row.append(pick('分隊種類', d.type, Object.entries(DET_TYPES).map(([k, t]) => [k, t.name]), null, (v) => { d.type = v; }));
    else row.append(pick('聯軍子陣營', d.subfaction || '', allySubs(a).map((x) => [x, x]), allySubs(a).includes(d.subfaction) ? null : '選擇子陣營', (v) => { d.subfaction = v; }));
    if (d.role !== 'main') row.append(el('button', { type: 'button', class: 'danger', onclick: () => removeDet(d) }, '移除'));
    return el('div', { class: 'det-head' }, el('div', { class: 'det-title' }, el('h3', null, `${DET_ROLE[d.role]}分隊`), el('span', null, fmt(pts), el('small', null, ' pts'))), row);
  }

  // 指揮官：軍表裡選一個 HQ（或有領導的領主級）當指揮官（只有 1 個就是它）；只有指揮官的 (Cmd.) 能力有效；使用分隊時要在主力分隊
  const isHQ = (u) => !!u && (u.category === 'HQ' || (u.category === '領主級' && CARD.normalize(u.data).profiles.some((p) => /領導\s*[(（]/.test(p.keywords || ''))));
  const canCmd = (e, a) => isHQ(unitOf(e.path)) && (!detsOf(a).length || detOf(e, a) === mainDet(a));
  function commanderOf(a) {
    const hqs = a.entries.filter((e) => canCmd(e, a));
    const c = hqs.find((e) => e.uid === a.commander);
    return c || (hqs.length === 1 ? hqs[0] : null);
  }
  function checks(a) {
    const out = [];
    const hqN = a.entries.filter((e) => canCmd(e, a)).length;
    if (hqN > 1 && !commanderOf(a)) out.push(`有 ${hqN} 個單位可以當指揮官，要選一個`);
    const total = armyPts(a);
    if (a.cap > 0 && total > a.cap) out.push(`總分 ${fmt(total)} 超過上限 ${a.cap}（多 ${fmt(total - a.cap)}）`);
    const cnt = {};
    a.entries.forEach((e) => { const u = unitOf(e.path); const c = (u && u.category) || '未分類'; cnt[c] = (cnt[c] || 0) + 1; });
    Object.entries(a.limits || {}).forEach(([c, l]) => {
      const n = cnt[c] || 0;
      if (l.min != null && n < l.min) out.push(`${c} 至少 ${l.min} 個（目前 ${n}）`);
      if (l.max != null && n > l.max) out.push(`${c} 最多 ${l.max} 個（目前 ${n}）`);
    });
    const subs = subOptions(a.series, a.faction);
    if (subs.length && !subs.some(([v]) => v === a.subfaction)) out.push('還沒選子陣營');
    out.push(...detChecks(a));
    const seen = {};
    a.entries.forEach((e) => { const u = unitOf(e.path); if (isUnique(u)) seen[u.name] = (seen[u.name] || 0) + 1; });
    Object.entries(seen).forEach(([n, k]) => { if (k > 1) out.push(`「${n}」是人物(獨特)，只能放 1 個（目前 ${k}）`); });
    a.entries.forEach((e) => { if (!unitOf(e.path)) out.push(`找不到「${e.name}」（資料庫裡可能改名或刪除了）`); });
    // 子陣營專屬單位混進別的子陣營（先加單位再換子陣營、舊軍表）
    const wrong = {};
    a.entries.forEach((e) => { const u = unitOf(e.path), k = ctxOf(e, a); if (sameFaction(u, k) && ownSub(u) && ownSub(u) !== k.subfaction) wrong[u.name] = [ownSub(u), k.subfaction]; });
    Object.entries(wrong).forEach(([n, [s, own]]) => out.push(`「${n}」是${s}專屬單位，${own ? `${own}不能使用` : `子陣營要選${s}`}`));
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
    out.push(...tacChecks(a));
    return out;
  }
  const touch = (a) => { a.updatedAt = Date.now(); save(); };

  // ---------- 軍表清單的搜尋與篩選（組軍表、我的軍表共用） ----------
  const filters = {};
  function filteredList(key, all, row) {
    const f = filters[key] = filters[key] || { q: '', fac: '', sub: '', cap: '', type: '', sort: 'new' };
    const facOf = (a) => `${a.series} › ${a.faction}`;
    const typeOf = (a) => (DET_TYPES[(mainDet(a) || {}).type] || { name: '' }).name;
    const uniq = (xs) => [...new Set(xs.filter(Boolean))];
    const zh = (x, y) => String(x).localeCompare(String(y), 'zh-Hant', { numeric: true });
    const box = el('div', { class: 'al' });
    const out = el('div');
    const draw = () => {
      const ws = f.q.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = all.filter((a) => (!f.fac || facOf(a) === f.fac) && (!f.sub || a.subfaction === f.sub) && (!f.cap || String(a.cap) === f.cap) && (!f.type || typeOf(a) === f.type)
        && ws.every((w) => [a.name, a.series, a.faction, a.subfaction, typeOf(a), ...a.entries.map((e) => e.name)].join(' ').toLowerCase().includes(w)));
      hits.sort((x, y) => (f.sort === 'name' ? zh(x.name, y.name) : f.sort === 'pts' ? armyPts(y) - armyPts(x) : (y.updatedAt || 0) - (x.updatedAt || 0)));
      const groups = uniq(hits.map(facOf)).sort(zh);
      out.replaceChildren(...(hits.length ? groups.flatMap((g) => { const xs = hits.filter((a) => facOf(a) === g); return [el('h3', { class: 'al-group' }, g, el('span', null, `（${xs.length}）`)), el('ul', { class: 'units' }, xs.map(row))]; })
        : [el('p', { class: 'empty' }, '沒有符合的軍表')]));
    };
    const bar = () => {
      const sel = (label, k, list, none) => {
        const opts = uniq([...list, f[k]]).sort(zh);
        return el('select', { 'aria-label': label, onchange: (ev) => { f[k] = ev.target.value; if (k === 'fac') f.sub = ''; fill(); draw(); } }, el('option', { value: '' }, none), ...opts.map((x) => el('option', { value: x, selected: f[k] === x ? true : null }, x)));
      };
      const inFac = all.filter((a) => !f.fac || facOf(a) === f.fac);
      const sort = el('select', { 'aria-label': '排序', onchange: (ev) => { f.sort = ev.target.value; draw(); } }, [['new', '最近修改'], ['name', '名稱'], ['pts', '分數高→低']].map(([v, t]) => el('option', { value: v, selected: f.sort === v ? true : null }, t)));
      return [sel('篩選陣營', 'fac', all.map(facOf), '全部陣營'), sel('篩選子陣營', 'sub', inFac.map((a) => a.subfaction), '全部子陣營'), sel('篩選分數', 'cap', all.map((a) => String(a.cap || '')), '全部分數'), sel('篩選分隊', 'type', all.map(typeOf), '全部分隊'), sort,
        el('button', { type: 'button', onclick: () => { Object.assign(f, { q: '', fac: '', sub: '', cap: '', type: '' }); qIn.value = ''; fill(); draw(); } }, '清除篩選')];
    };
    const sels = el('div', { class: 'al-sels' });
    const fill = () => sels.replaceChildren(...bar());
    const qIn = el('input', { type: 'search', class: 'al-q', 'aria-label': '搜尋軍表', placeholder: '搜尋軍表名稱、陣營、單位…', autocomplete: 'off', value: f.q || null, oninput: (ev) => { f.q = ev.target.value; draw(); } });
    fill(); draw();
    if (all.length > 1) box.append(qIn, sels);
    box.append(out);
    return box;
  }

  // ---------- 軍表清單 #/armies ----------
  function renderList() {
    drawWizard();
    const box = $('armies-list');
    box.replaceChildren();
    if (!armies.length) {
      box.append(el('div', { class: 'empty' }, el('h2', null, '還沒有軍表')));
      return;
    }
    box.append(filteredList('armies', armies, (a) => {
      const total = armyPts(a);
      const bad = checks(a).length;
      return el('li', { class: 'army-li' },
        el('a', { class: 'unit-row', href: '#/army/' + a.id, 'data-army': '1' },
          el('div', { class: 'row-main' },
            el('div', { class: 'row-name' }, a.name || '未命名軍表'),
            el('div', { class: 'row-path' }, `${a.faction ? `${a.faction}${a.subfaction ? '・' + a.subfaction : ''}・` : ''}${a.entries.length} 個單位${a.cap ? `・上限 ${a.cap}` : ''}${bad ? `・⚠ ${bad} 個問題` : ''}`)),
          el('div', { class: 'row-pts' + (a.cap && total > a.cap ? ' over' : '') }, el('span', null, fmt(total), el('small', null, 'pts')))),
        el('div', { class: 'army-li-actions' },
          el('button', { type: 'button', onclick: () => { const c = JSON.parse(JSON.stringify(a)); c.id = newId(); c.name = (a.name || '軍表') + '（複製）'; c.mine = false; c.updatedAt = Date.now(); armies.push(c); save(); renderList(); } }, '複製'),
          a.mine ? el('button', { type: 'button', onclick: () => { a.mine = false; touch(a); renderList(); } }, '移出我的軍表') : null,
          el('button', { type: 'button', class: 'danger', onclick: () => { if (delArmy(a)) renderList(); } }, '刪除')));
    }));
  }
  function delArmy(a) {
    if (!confirm(`刪除軍表「${a.name || '未命名軍表'}」？刪除後不能復原。`)) return false;
    armies = armies.filter((x) => x !== a); save();
    return true;
  }
  // ---------- 新增軍表：分數 → 主力分隊 → 系列／陣營／子陣營 → 其他分隊 → 名稱，前一步沒完成不能填下一步 ----------
  let wiz = null;
  const range = ([a, b]) => (a === b ? `${a}` : `${a}–${b}`);
  // 附加／聯軍分隊：超過分隊上限的拿掉，聯軍子陣營不合用就清空
  function wizMore() {
    const subs = allySubs(wiz);
    wiz.more = (wiz.more || []).filter((d) => d.role !== 'ally' || subs.length).slice(0, wiz.cap > 0 ? detMax({ cap: wiz.cap }) - 1 : 0);
    wiz.more.forEach((d) => { if (d.role === 'ally' && !subs.includes(d.subfaction)) d.subfaction = ''; });
    return wiz.more;
  }
  function wizStep() {
    if (!(wiz.cap > 0)) return 1;
    if (!wiz.type) return 2;
    if (!wiz.series || !wiz.faction || (subOptions(wiz.series, wiz.faction).length && !wiz.subfaction)) return 3;
    if (wizMore().some((d) => d.role === 'ally' && !d.subfaction)) return 4;
    if (!text(wiz.name)) return 5;
    return 6;
  }
  function drawWizard() {
    const box = $('army-wizard'), L = LISTS();
    box.hidden = !wiz;
    $('army-new').hidden = !!wiz;
    if (!wiz || !L) { box.replaceChildren(); return; }
    const sets = [];
    const step = (n, title, ...kids) => { const f = el('fieldset', { class: 'wz-step' }, el('legend', null, `${n}. ${title}`), ...kids); sets.push(f); return f; };
    const make = el('button', { type: 'button', class: 'primary', onclick: () => {
      if (wizStep() < 6) return;
      const a = { id: newId(), name: text(wiz.name), cap: wiz.cap, limits: {}, series: wiz.series, faction: wiz.faction, subfaction: wiz.subfaction || '', dets: [{ id: newId(), role: 'main', type: wiz.type }, ...wizMore().map((d) => ({ id: newId(), ...d }))], entries: [], createdAt: Date.now(), updatedAt: Date.now() };
      wiz = null; armies.push(a); save();
      P.go('#/army/' + a.id);
    } }, '建立軍表');
    const lock = () => { const s = wizStep(); sets.forEach((f, i) => { f.disabled = i + 1 > s; }); make.disabled = s < 6; };
    const select = (label, val, list, none, set) => el('label', { class: 'wz-sel' }, el('span', null, label), el('select', { 'aria-label': label, onchange: (ev) => { set(ev.target.value); drawWizard(); } }, el('option', { value: '' }, none), ...list.map(([v, t]) => el('option', { value: v, selected: v === val ? true : null }, t))));
    const same = (x) => [x, x];
    const cnt = el('p', { class: 'af-hint' });
    const showMax = () => { cnt.textContent = wiz.cap > 0 ? `最多 ${detMax({ cap: wiz.cap })} 個分隊` : ''; };
    const capIn = el('input', { type: 'number', inputmode: 'numeric', min: '1', step: '50', 'aria-label': '分數上限', placeholder: '輸入分數', value: wiz.cap || null, oninput: (ev) => { const n = parseInt(ev.target.value, 10); wiz.cap = n > 0 ? n : null; box.querySelectorAll('.wz-caps button').forEach((b) => b.classList.toggle('on', b.textContent === String(wiz.cap))); showMax(); drawMore(); lock(); } });
    const slotHint = (slots, tac) => el('p', { class: 'af-hint' }, Object.entries(slots).map(([c, r]) => `${c} ${range(r)}`).join('、') + (tac ? `。戰術技能 +${tac}` : ''));
    const more = el('div', { class: 'wz-more' });
    function drawMore() {
      const list = wizMore(), max = wiz.cap > 0 ? detMax({ cap: wiz.cap }) : 1, full = list.length + 1 >= max, allies = allySubs(wiz), hasAlly = list.some((d) => d.role === 'ally');
      const redo = () => { drawMore(); lock(); };
      const pick = (label, val, opts, none, set) => el('select', { 'aria-label': label, onchange: (ev) => { set(ev.target.value); redo(); } }, none ? el('option', { value: '' }, none) : null, ...opts.map(([v, n]) => el('option', { value: v, selected: v === val ? true : null }, n)));
      more.replaceChildren(
        el('p', { class: 'af-hint' }, max === 1 ? '這個分數只能有主力分隊' : `分隊 ${list.length + 1} / ${max}`),
        ...list.map((d, i) => el('div', { class: 'wz-det' }, el('div', { class: 'wz-det-row' }, el('b', null, `${DET_ROLE[d.role]}分隊`),
          d.role === 'ally' ? pick('聯軍子陣營', d.subfaction, allies.map((x) => [x, x]), '選擇子陣營', (v) => { d.subfaction = v; }) : pick('附加分隊種類', d.type, Object.entries(DET_TYPES).map(([k, x]) => [k, x.name]), null, (v) => { d.type = v; }),
          el('button', { type: 'button', class: 'danger', onclick: () => { wiz.more.splice(i, 1); redo(); } }, '移除')),
          slotHint(d.role === 'ally' ? ALLY_SLOTS : DET_TYPES[d.type].slots))),
        max === 1 ? '' : el('div', { class: 'wz-det-add' },
          el('button', { type: 'button', disabled: full ? true : null, onclick: () => { wiz.more.push({ role: 'extra', type: 'patrol' }); redo(); } }, '＋ 附加分隊'),
          el('button', { type: 'button', disabled: full || hasAlly || !allies.length ? true : null, onclick: () => { wiz.more.push({ role: 'ally', type: 'patrol', subfaction: '' }); redo(); } }, '＋ 聯軍分隊')),
        max > 1 && wiz.faction && !allies.length ? el('p', { class: 'af-hint' }, `${wiz.faction}沒有其他子陣營，不能使用聯軍分隊`) : '');
    }
    showMax();
    const t = DET_TYPES[wiz.type];
    const subs = subOptions(wiz.series, wiz.faction);
    box.replaceChildren(el('div', { class: 'wz-head' }, el('h3', null, '新增軍表'), el('button', { type: 'button', onclick: () => { wiz = null; drawWizard(); } }, '取消')),
      step(1, '分數上限', el('div', { class: 'wz-caps' }, [2500, 5000, 7500, 10000].map((n) => el('button', { type: 'button', class: wiz.cap === n ? 'on' : null, onclick: () => { wiz.cap = n; drawWizard(); } }, String(n))), capIn), cnt),
      step(2, '主力分隊', select('分隊', wiz.type, Object.entries(DET_TYPES).map(([k, x]) => [k, x.name]), '選擇分隊', (v) => { wiz.type = v; }),
        t ? slotHint(t.slots, t.tac) : null),
      step(3, '陣營', select('系列', wiz.series, L.seriesList().map(same), '選擇系列', (v) => { wiz.series = v; wiz.faction = ''; wiz.subfaction = ''; }),
        wiz.series ? select('陣營', wiz.faction, L.factionList(wiz.series).map(same), '選擇陣營', (v) => { wiz.faction = v; wiz.subfaction = ''; }) : null,
        subs.length ? select('子陣營', wiz.subfaction, subs, '選擇子陣營', (v) => { wiz.subfaction = v; }) : null),
      step(4, '其他分隊', more),
      step(5, '軍表名稱', el('input', { type: 'text', 'aria-label': '軍表名稱', placeholder: '輸入名稱', autocomplete: 'off', value: wiz.name || null, oninput: (ev) => { wiz.name = ev.target.value; lock(); } })),
      make);
    drawMore();
    lock();
  }
  $('army-new').addEventListener('click', () => { wiz = {}; drawWizard(); });

  // ---------- 單一軍表 #/army/<id> ----------
  let cur = null;
  const open = new Set(); // 展開設定的單位
  function renderArmy(id) {
    cur = findArmy(id); allyPick = false;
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
  const armyRules = (a) => {
    if (!a.faction || !window.TaktikRules) return [];
    const base = window.TaktikRules.forUnit([a.series, a.faction, a.subfaction || '']);
    const al = detsOf(a).find((d) => d.role === 'ally' && d.subfaction); // 聯軍只用自己的能力，不能用戰術
    const more = al ? window.TaktikRules.forUnit([a.series, a.faction, al.subfaction]).filter((r) => r.faction && !base.some((x) => x.id === r.id)).map((r) => ({ ...r, tactics: [] })) : [];
    return [...base, ...more];
  };
  function renderFaction() {
    const box = $('army-faction');
    const a = cur, L = LISTS();
    if (!L) { box.replaceChildren(); return; }
    const subs = subOptions(a.series, a.faction);
    const row = el('div', { class: 'af-row' }, el('span', { class: 'af-fixed' }, `${a.series} › ${a.faction}`));
    if (subs.length) row.append(el('label', { class: 'af-sel' }, el('span', null, '子陣營'),
      el('select', { 'aria-label': '子陣營', onchange: (ev) => { a.subfaction = ev.target.value; touch(a); renderFaction(); drawArmy(); } }, subs.some(([v]) => v === a.subfaction) ? null : el('option', { value: '' }, '選擇子陣營'), ...subs.map(([v, t]) => el('option', { value: v, selected: a.subfaction === v ? true : null }, t)))));
    const kids = [row];
    const secs = a.faction && window.TaktikMine ? window.TaktikMine.ruleSections(a, 'h5').filter((x) => x.key !== 'tactics') : [];
    if (secs.length) {
      secs.forEach((x) => kids.push(el('details', { class: 'af-rules' }, el('summary', null, x.title), el('div', { class: 'af-rule' }, ...x.nodes))));
    }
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
    body.append(detBar(a));
    detsOf(a).forEach((d) => {
      body.append(detHead(d, a));
      detCats(d, a).forEach(({ c, list, min, max }) => {
        const bad = list.length < min || (max != null && list.length > max);
        body.append(el('div', { class: 'army-cat' + (list.length ? '' : ' empty-cat') },
          el('h3', null, c, el('span', { class: 'cat-n' + (bad ? ' over' : '') }, max == null ? `（${list.length}）` : `（${list.length}）　${min === max ? min : `${min}–${max}`} 個`)),
          max === 0 && !list.length ? null : el('button', { type: 'button', class: 'cat-add', 'aria-label': `${detName(d)}加入${c}單位`, onclick: () => openPicker(c, d) }, '＋')));
        list.forEach((e) => body.append(entryView(e)));
      });
    });
    body.append(...tacticSection(a));
  }
  function entryView(e) {
    const u = unitOf(e.path);
    const pts = entryPts(e);
    const isOpen = open.has(e.uid);
    const head = el('div', { class: 'ae-head' },
      el('button', { type: 'button', class: 'ae-toggle', 'aria-expanded': String(isOpen), onclick: () => { if (open.has(e.uid)) open.delete(e.uid); else open.add(e.uid); drawArmy(); } },
        el('span', { class: 'ae-name' }, u ? u.name : e.name, u ? subTag(u, ctxOf(e, cur)) : null), el('span', { class: 'ae-sum' }, summary(e, u))),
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
    if (a && detsOf(ar).length > 1) bits.push(detName(detOf(e, ar)));
    optsOf(u).forEach((o) => {
      const v = (e.sel || {})[o.i];
      if (!v) return;
      if (o.kind === 'models') bits.push(`+${v} 個`);
      else if (o.kind === 'qty') bits.push(`${o.perModel ? optName(o.text) : o.text}×${v}`);
      else if (o.kind === 'check') bits.push(/[：:]/.test(o.text) ? optName(o.text) : o.text);
    });
    const info = spellInfo(u);
    if (info && info.q.pick) bits.push(`法術 ${chosenSpells(e, info).length}/${info.q.pick}`);
    return bits.length ? bits.join('、') : whereOf(u, ctxOf(e, ar));
  }
  function entryEditor(e, u) {
    e.sel = e.sel || {};
    const opts = optsOf(u);
    const box = el('div', { class: 'ae-edit' });
    const setv = (i, v) => { if (v) e.sel[i] = v; else delete e.sel[i]; touch(cur); drawArmy(); };
    const info = spellInfo(u);
    const hq = canCmd(e, cur);
    const ds = detsOf(cur);
    if (ds.length > 1) box.append(el('label', { class: 'ae-opt ae-det' }, el('span', { class: 'ae-label' }, '所屬分隊'),
      el('select', { onchange: (ev) => { e.det = ev.target.value; touch(cur); drawArmy(); } }, ds.map((d) => el('option', { value: d.id, selected: detOf(e, cur) === d ? true : null }, detName(d))))));
    if (hq) {
      const id = `cmd-${e.uid}`;
      const on = commanderOf(cur) === e;
      box.append(el('div', { class: 'ae-opt ae-cmd' },
        el('input', { type: 'checkbox', id, checked: on ? true : null, onchange: (ev) => { if (ev.target.checked) cur.commander = e.uid; else if (cur.commander === e.uid) cur.commander = null; touch(cur); drawArmy(); } }),
        el('label', { for: id }, '擔任指揮官（解鎖 (Cmd.) 能力）'),
        el('span', { class: 'ae-val' }, on && cur.commander !== e.uid ? '唯一的人選' : '')));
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
  $('army-cap').addEventListener('input', (ev) => { if (!cur) return; const n = parseInt(ev.target.value, 10); if (!(n > 0)) return; cur.cap = n; touch(cur); drawArmy(); });
  $('army-cap').addEventListener('change', () => { if (cur) $('army-cap').value = cur.cap; });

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

  // ---------- 戰術技能：可放「指揮官領導等級」個；指揮官所在的主力分隊是巡邏／營級／旅級再多 1／2／3 個 ----------
  // a.tactics = [{ rule: 規則 id, name: 戰術名稱, borrow: { rule, name } }]
  const tacBonus = (a) => { const m = mainDet(a); return (m && (DET_TYPES[m.type] || {}).tac) || 0; };
  const tacWhy = (a) => { const b = tacBonus(a); return `指揮官領導等級 ${leaderLevel(a)}${b ? `＋${DET_TYPES[mainDet(a).type].name} ${b}` : ''}`; };
  // 借用別的子陣營戰術的戰術（達拉姆「盟約之力」）：挑一個其他子陣營的戰術，子陣營關鍵字換成自己的
  const BORROW = [{ series: '星海爭霸', faction: '神族', subfaction: '達拉姆', name: '盟約之力' }];
  // 通用戰術寫在主規則（quickref.json 的「通用戰術」），一樣要選、要佔數量
  function coreRule() {
    const sec = ((P.quickref && P.quickref.sections) || []).find((s) => s.title === '通用戰術');
    const tb = sec && (sec.blocks.find((b) => b.table) || {}).table;
    if (!tb) return null;
    const tactics = tb.rows.filter((r) => !r.k).map((r) => { const [name, tp, timing, effect] = r.c.map((c) => c.t.join('\n')); return { name, tp, timing, effect, weapons: [] }; });
    return { id: 'ar-universal', series: '', faction: '', subfaction: '', name: '通用戰術', intro: '', abilities: [], tactics };
  }
  const ruleItems = () => { const c = coreRule(); return [...(window.TaktikRules ? window.TaktikRules.items() : []), ...(c ? [c] : [])]; };
  const isBorrow = (r, t) => BORROW.some((b) => r.series === b.series && r.faction === b.faction && r.subfaction === b.subfaction && t.name.startsWith(b.name));
  const tacOf = (ref) => {
    const rule = ref && ruleItems().find((r) => r.id === ref.rule);
    const tactic = rule && (rule.tactics || []).find((t) => t.name === ref.name);
    return tactic ? { rule, tactic } : null;
  };
  function leaderLevel(a) {
    const c = commanderOf(a);
    const u = c && unitOf(c.path);
    if (!u) return null;
    const lv = CARD.normalize(u.data).profiles.flatMap((p) => [...String(p.keywords || '').matchAll(/領導\s*[(（]\s*(?:Lv\s*)?(\d+)/gi)].map((m) => parseInt(m[1], 10)));
    return Math.max(0, ...lv);
  }
  const tacLimit = (a) => { const lv = leaderLevel(a); return lv == null ? null : lv + tacBonus(a); };
  // 跟加入單位同一套篩選：通用＋這個系列／陣營；選了子陣營就不列其他子陣營的，沒選就全列
  const tacAllowed = (r, a) => (!r.series || r.series === a.series) && (!r.faction || r.faction === a.faction) && (!r.subfaction || !a.subfaction || r.subfaction === a.subfaction);
  const tacRank = (r) => (r.subfaction ? 0 : r.faction ? 1 : 2);
  const tacRules = (a) => (a.faction ? ruleItems().filter((r) => (r.tactics || []).length && tacAllowed(r, a)).sort((x, y) => tacRank(x) - tacRank(y) || x.subfaction.localeCompare(y.subfaction, 'zh-Hant')) : []);
  const borrowRules = (r) => ruleItems().filter((x) => x.series === r.series && x.faction === r.faction && x.subfaction && x.subfaction !== r.subfaction && (x.tactics || []).length);
  // 軍表裡的一個戰術 → 實際內容（借用的換好關鍵字）
  function tacView(ref) {
    const hit = tacOf(ref);
    if (!hit) return null;
    const borrow = isBorrow(hit.rule, hit.tactic);
    const src = borrow ? tacOf(ref.borrow) : null;
    if (!src) return { ...hit, borrow, src: null, shown: hit.tactic };
    const swap = (s) => String(s || '').split(`[${src.rule.subfaction}]`).join(`[${hit.rule.subfaction}]`);
    return { ...hit, borrow, src, shown: { ...src.tactic, timing: swap(src.tactic.timing), effect: swap(src.tactic.effect) } };
  }
  const tacFrom = (r) => r.subfaction || r.faction || '通用';
  function tacChecks(a) {
    const list = a.tactics || [];
    if (!list.length) return [];
    const out = [];
    const max = tacLimit(a);
    if (max == null) out.push('放了戰術技能，要先有指揮官');
    else if (list.length > max) out.push(`戰術技能最多 ${max} 個（${tacWhy(a)}，目前 ${list.length}）`);
    if (!ruleItems().length) return out;
    list.forEach((ref) => {
      const v = tacView(ref);
      if (!v) out.push(`找不到戰術「${ref.name}」（可能改名或刪除了）`);
      else if (!tacAllowed(v.rule, a) || (v.rule.subfaction && !a.subfaction)) out.push(`戰術「${optNameTac(ref.name)}」是${tacFrom(v.rule)}專用，${v.rule.subfaction && !a.subfaction ? `子陣營要選${v.rule.subfaction}` : '這份軍表不能使用'}`);
      else if (v.borrow && !v.src) out.push(`「${optNameTac(ref.name)}」要選一個其他子陣營的戰術`);
    });
    return out;
  }
  const optNameTac = (s) => text(s).replace(/[A-Za-z].*$/, '').trim() || text(s);
  function borrowSelect(a, ref, rule, redraw) {
    const val = (r, n) => `${r}\u0001${n}`;
    const curV = ref.borrow ? val(ref.borrow.rule, ref.borrow.name) : '';
    return el('label', { class: 'tac-borrow' }, el('span', null, '選擇戰術'),
      el('select', { 'aria-label': '選擇其他子陣營的戰術', onchange: (ev) => {
        const [r, n] = ev.target.value.split('\u0001');
        if (n) ref.borrow = { rule: r, name: n }; else delete ref.borrow;
        touch(a); redraw();
      } }, el('option', { value: '' }, '請選擇'),
      ...borrowRules(rule).map((r) => el('optgroup', { label: r.subfaction }, r.tactics.map((t) => el('option', { value: val(r.id, t.name), selected: curV === val(r.id, t.name) ? true : null }, `${t.name}${t.tp ? `（${t.tp}TP）` : ''}`))))));
  }
  function tacticSection(a) {
    const list = a.tactics || [];
    const max = tacLimit(a);
    const AR = window.TaktikRules;
    const nodes = [el('div', { class: 'army-cat army-tac-cat' + (list.length ? '' : ' empty-cat') },
      el('h3', null, '戰術技能', el('span', { class: 'cat-n' + (max != null && list.length > max ? ' over' : '') }, `（${list.length}${max != null ? `/${max}` : ''}）`)),
      el('button', { type: 'button', class: 'cat-add', 'aria-label': '加入戰術技能', onclick: openTactics }, '＋'))];
    if (max == null) nodes.push(el('p', { class: 'af-hint' }, `先加入指揮官，可放的數量＝指揮官領導等級${tacBonus(a) ? `＋${tacBonus(a)}（${DET_TYPES[mainDet(a).type].name}）` : ''}。`));
    list.forEach((ref) => {
      const v = tacView(ref);
      const key = 'tac:' + ref.rule + ref.name;
      const isOpen = open.has(key) || !!(v && v.borrow && !v.src);
      const drop = el('button', { type: 'button', class: 'danger', onclick: () => { a.tactics = a.tactics.filter((x) => x !== ref); open.delete(key); touch(a); drawArmy(); } }, '移除');
      const box = el('div', { class: 'army-entry' + (v ? '' : ' missing') }, el('div', { class: 'ae-head' },
        el('button', { type: 'button', class: 'ae-toggle', 'aria-expanded': String(isOpen), onclick: () => { if (open.has(key)) open.delete(key); else open.add(key); drawArmy(); } },
          el('span', { class: 'ae-name' }, v ? v.shown.name : ref.name),
          el('span', { class: 'ae-sum' }, !v ? (ruleItems().length ? '找不到這個戰術' : '讀取中…') : v.borrow ? `${optNameTac(v.tactic.name)}${v.src ? `：${v.src.rule.subfaction}` : '：還沒選戰術'}` : tacFrom(v.rule))),
        el('span', { class: 'ae-pts' }, v && v.shown.tp ? v.shown.tp : '—', el('small', null, 'TP'))));
      if (isOpen || !v) box.append(el('div', { class: 'ae-edit' }, v && v.borrow ? borrowSelect(a, ref, v.rule, drawArmy) : null, v ? AR.tacticCard(v.shown) : null, el('div', { class: 'ae-actions' }, drop)));
      nodes.push(box);
    });
    return nodes;
  }
  function openTactics() {
    $('tac-wrap').hidden = false;
    document.body.classList.add('kw-open');
    $('tac-msg').textContent = '';
    drawTactics();
  }
  function closeTactics() { $('tac-wrap').hidden = true; document.body.classList.remove('kw-open'); drawArmy(); }
  function drawTactics() {
    const a = cur;
    const list = a.tactics || [];
    const max = tacLimit(a);
    const full = max != null && list.length >= max;
    $('tac-crumbs').textContent = a.faction ? `${a.series} › ${a.faction}${a.subfaction ? `（${a.subfaction}）` : ''}` : '';
    $('tac-total').textContent = max == null ? `已選 ${list.length} 個（還沒有指揮官）` : `已選 ${list.length} / ${max}（${tacWhy(a)}）`;
    $('tac-total').classList.toggle('over', max != null && list.length > max);
    const body = $('tac-body');
    if (!a.faction) { body.replaceChildren(el('p', { class: 'empty' }, '先選系列和陣營，才會列出可以用的戰術技能。')); return; }
    const q = $('tac-q').value.toLowerCase().split(/\s+/).filter(Boolean);
    const kids = [];
    tacRules(a).forEach((r) => {
      const hits = r.tactics.filter((t) => { const h = [t.name, t.timing, t.effect].join('\n').toLowerCase(); return q.every((w) => h.includes(w)); });
      if (!hits.length) return;
      kids.push(el('h4', { class: 'tac-group' }, window.TaktikRules.label(r)));
      hits.forEach((t) => {
        const ref = list.find((x) => x.rule === r.id && x.name === t.name);
        kids.push(el('div', { class: 'tac-pick' + (ref ? ' on' : '') }, window.TaktikRules.tacticCard(t),
          ref && isBorrow(r, t) ? borrowSelect(a, ref, r, drawTactics) : null,
          el('button', { type: 'button', class: ref ? 'on' : 'primary', disabled: !ref && full ? true : null, 'aria-pressed': String(!!ref), onclick: () => {
            if (ref) a.tactics = a.tactics.filter((x) => x !== ref); else a.tactics = [...list, { rule: r.id, name: t.name }];
            touch(a);
            $('tac-msg').textContent = `${ref ? '已移除' : '已加入'}：${optNameTac(t.name)}`;
            drawTactics();
          } }, ref ? '✓ 已加入（點一下移除）' : full ? '已達上限' : '＋ 加入')));
      });
    });
    body.replaceChildren(...(kids.length ? kids : [el('p', { class: 'empty' }, ruleItems().length ? '找不到符合的戰術技能' : '讀取中…')]));
  }
  $('tac-done').addEventListener('click', closeTactics);
  $('tac-scrim').addEventListener('click', closeTactics);
  $('tac-q').addEventListener('input', drawTactics);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('tac-wrap').hidden && $('kw-sheet-wrap').hidden) closeTactics(); });

  // ---------- 加入單位（從資料庫挑） ----------
  // 一層層點：系列 › 陣營 › 子陣營（跟單位圖鑑的選單一樣），到子陣營才列出單位；有輸入搜尋時直接列出目前範圍內符合的單位
  let pickPath = [];
  let pickCat = null; // 從類別旁的「＋」打開時只看那個類別
  let pickDet = null; // 加到哪個分隊
  const pickCtx = () => detCtx(pickDet, cur);
  function openPicker(cat, det) {
    pickDet = det || mainDet(cur);
    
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
      cur.entries.push({ uid: newId(), path: u.path, name: u.name, sel: {}, ...(pickDet ? { det: pickDet.id } : {}) }); touch(cur); drawPicker();
      $('pick-msg').textContent = `已加入：${u.name}`;
    } },
    el('span', { class: 'pick-name' }, u.name, n ? el('span', { class: 'pick-n' }, ` ×${n}`) : null, subOf(u, pickCtx()) ? el('span', { class: 'pick-sub' + (pickCtx().subfaction && subOf(u, pickCtx()) !== pickCtx().subfaction ? ' other' : '') }, subOf(u, pickCtx())) : null),
    el('span', { class: 'pick-pts' }, !pickCtx().ally && freeRule(cur, u) && !cur.entries.some((e) => freeRule(cur, unitOf(e.path)) === freeRule(cur, u)) ? '免費' : u.total != null ? `${u.total}pts` : '—'),
    el('span', { class: 'pick-add', 'aria-hidden': 'true' }, '＋')));
  }
  function drawPicker() {
    // 軍表選了陣營 → 直接列這個陣營的單位（選了子陣營就不列其他子陣營的專屬單位）；沒選 → 一層層點到陣營
    const K = pickCtx();
    if (K.faction) pickPath = [K.series, K.faction];
    else pickPath = pickPath.slice(0, 2);
    // 範圍若已經沒有單位（例如資料變了）就退回上一層
    while (pickPath.length && !P.units.some((u) => inPath(u, pickPath))) pickPath = pickPath.slice(0, -1);
    const q = $('pick-q').value.toLowerCase().split(/\s+/).filter(Boolean);
    // 麵包屑：全部 › 系列 › 陣營 › 子陣營（點哪一層就回到哪一層）
    const crumbs = $('pick-crumbs');
    if (K.faction) crumbs.replaceChildren(el('span', { class: 'crumb on' }, `${pickDet ? detName(pickDet) + '：' : ''}${K.series} › ${K.faction}${K.subfaction ? `（${K.subfaction}）` : ''}`));
    else crumbs.replaceChildren(el('button', { type: 'button', class: 'crumb' + (pickPath.length ? '' : ' on'), onclick: () => { pickPath = []; drawPicker(); } }, '全部'),
      ...pickPath.flatMap((g, i) => [el('span', { class: 'crumb-sep', 'aria-hidden': 'true' }, '›'),
        el('button', { type: 'button', class: 'crumb' + (i === pickPath.length - 1 ? ' on' : ''), onclick: () => { pickPath = pickPath.slice(0, i + 1); drawPicker(); } }, g)]));
    const body = $('pick-body');
    const inScope = P.units.filter((u) => inPath(u, pickPath) && subAllowed(u, K) && (!pickCat || (u.category || '未分類') === pickCat));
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
      const subRank = (u) => (!u.segs[2] ? 1 : u.segs[2] === K.subfaction ? 0 : 2);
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
    renderList, renderArmy, delArmy,
    get armies() { return armies; },
    count: () => armies.length,
    _spellInfo: spellInfo, _chosenSpells: chosenSpells, _pts: armyPts, _checks: checks, _opts: optsOf, _entryPts: entryPts, _unitOf: unitOf, _summary: summary, _commander: commanderOf, _subOf: subOf, _whereOf: whereOf, _subTag: subTag, _rules: armyRules, _ctx: ctxOf, _list: filteredList, _dets: detsOf, _detMax: detMax,
    _tactics: (a) => (a.tactics || []).map(tacView).filter(Boolean),
  };
})();
