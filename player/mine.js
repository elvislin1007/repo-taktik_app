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
  // 中文名（去掉後面的英文）；英文開頭的型號留著：BR55戰鬥步槍BR55 Battle Rifle → BR55戰鬥步槍、M41 SPNKr → M41SPNKr
  const zhName = (s) => { const t = text(s).replace(/\s+/g, ''); if (!/^[A-Za-z]/.test(t)) return t.replace(/[A-Za-z].*$/, ''); return /[\u4e00-\u9fff]/.test(t) ? t.match(/^[A-Za-z0-9\-./]+[^A-Za-z]*/)[0] : t; };
  const base = (tok) => text(tok).replace(/[(（].*$/, '').replace(/[-+]?\d+$/, '').trim(); // 同名特規比對用（速攻1、速攻(2) → 速攻）
  const brackets = (s) => [...String(s || '').matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].replace(/\]+$/, ''));
  const STAT = 'M|STR|FS|BS|CON|AGI|PER|INT|WP|DEF|HP|OC';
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

  // ---------- 配備：選項改進單位構成 ----------
  const itemBase = (s) => zhName(s).replace(/[(（*×].*$/, '');
  const sameItem = (a, b) => { const x = itemBase(a), y = itemBase(b); return !!x && !!y && (x === y || (x.length >= 2 && y.length >= 2 && (x.startsWith(y) || y.startsWith(x)) && Math.abs(x.length - y.length) <= 2)); };
  const lineCount = (l) => { const m = String(l).match(/^\s*(\d+)/); return m ? parseInt(m[1], 10) : 1; };
  const equipOf = (l) => { const i = String(l).search(/配備\s*[：:]/); return i < 0 ? [] : String(l).slice(i).replace(/^配備\s*[：:]\s*/, '').split('、').map(text).filter(Boolean); };
  const withEquip = (l, list) => { const i = String(l).search(/配備\s*[：:]/); return i < 0 ? `${l}配備：${list.join('、')}` : String(l).slice(0, i) + '配備：' + list.join('、'); };
  // 選項標題 →（誰、換掉什麼、最多幾個）
  function parseHead(h) {
    h = text(h);
    const rm = h.match(/(?:將|把)\s*(.+?)\s*替換/);
    let olds = [], all = false;
    if (rm) { olds = brackets(rm[1]); if (!olds.length) olds = [rm[1]]; all = /和/.test(rm[1]); }
    const into = (h.match(/替換成\s*\[([^\]]+)\]\s*$/) || [])[1] || '';
    const add = !rm ? ((h.match(/(?:配備|裝備)\s*\[([^\]]+)\]\s*(?:每個|$)/) || [])[1] || '') : '';
    let pre = h.split(/可以|可將|可選|可配|都可/)[0];
    pre = pre.replace(/此單位每有\s*\d+\s*個模型\s*[，,]?/, '');
    const carrying = (pre.match(/配備\s*\[([^\]]+)\]\s*的模型/) || [])[1] || '';
    pre = pre.replace(/(未|沒有)?(裝備|配備)\s*\[[^\]]+\]([和或]\[[^\]]+\])*(武器)?的?/g, '');
    const who = brackets(pre)[0] || '';
    const lim = (pre.match(/(?:最多)?\s*(\d+)\s*個/) || [])[1];
    const every = /每個|任意|任何|每個模型都|此單位內每個|此模型/.test(pre) && !/每有/.test(pre);
    return { olds, all, into, add, who, carrying, lim: lim ? parseInt(lim, 10) : null, every, isGear: !!rm || /配備|裝備|選擇/.test(h) };
  }
  // 把 k 個模型的配備換掉（一行人數比 k 多就拆成兩行）
  function editGear(card, hd, item, k) {
    const comp = card.composition;
    let idx = -1;
    const cand = comp.map((l, i) => i).filter((i) => {
      const l = comp[i];
      if (hd.who) return l.includes(itemBase(hd.who)) || l.includes(zhName(hd.who));
      if (hd.carrying) return equipOf(l).some((x) => sameItem(x, hd.carrying));
      if (hd.olds.length) return equipOf(l).some((x) => hd.olds.some((o) => sameItem(x, o)));
      return /配備/.test(l);
    });
    if (!cand.length) return false;
    idx = cand.reduce((b, i) => (lineCount(comp[i]) > lineCount(comp[b]) ? i : b), cand[0]);
    const line = comp[idx];
    let list = equipOf(line);
    const olds = hd.all ? hd.olds : hd.olds.filter((o) => list.some((x) => sameItem(x, o))).slice(0, 1);
    if (olds.length) {
      let put = false;
      list = list.flatMap((x) => { if (!olds.some((o) => sameItem(x, o))) return [x]; if (put) return []; put = true; return [item]; });
      if (!put) list.push(item);
    } else list.push(item);
    const n = lineCount(line);
    const nk = Math.min(k == null ? n : k, n);
    const changed = withEquip(line, list);
    if (nk >= n || !/^\s*\d+/.test(line)) comp[idx] = changed;
    else { comp[idx] = line.replace(/^\s*\d+/, String(n - nk)); comp.splice(idx + 1, 0, changed.replace(/^\s*\d+/, String(nk))); }
    return olds;
  }

  // 擔任指揮官時才加進武器表的選項武器（不算分）；目前只有亞坦尼斯的亞頓之矛
  const CMD_WEAPONS = { 亞坦尼斯: ['淨化光束', '日炎射線'] };
  const CMD_RE = /[(（]\s*Cmd\.?\s*[)）]/i;
  // 子陣營能力的名稱（指揮官能力、腐化者(X)、祭司 不是全單位都有，不列）
  const subAbilities = (u, sub) => (window.TaktikRules ? window.TaktikRules.items() : [])
    .filter((r) => r.series === u.segs[0] && r.faction === u.segs[1] && r.subfaction === sub)
    .flatMap((r) => (r.abilities || []).map((x) => text(x.name)))
    .filter((n) => n && !CMD_RE.test(n) && !/^(指揮官能力|祭司)|[(（](指揮|X)[)）]/.test(n)).map(zhName);
  // 通用子陣營的單位：把軍表選的子陣營能力名稱接在陣營能力那行後面（行尾的分數留在最後）
  function addSubAbilities(card, u, sub) {
    const add = subAbilities(u, sub);
    if (!add.length) return;
    const line = card.abilities.find((ab) => text(ab.text) && !/[：:]/.test(ab.text));
    if (!line) { card.abilities.unshift({ text: add.join('、') }); return; }
    const [, names, score] = text(line.text).match(/^(.*?)((?:「[^」]*」|\[-?\d+\])?)$/);
    const have = names.split('、').map(zhName);
    line.text = [names, ...add.filter((n) => !have.includes(n))].filter(Boolean).join('、') + score;
  }
  // 一個軍表單位 → 定案的資料卡（人數、配備、升級都改進卡裡，不留 OPTIONS）
  function appliedCard(e, u) {
    const card = JSON.parse(JSON.stringify(CARD.normalize(u.data)));
    const opts = A()._opts(u);
    const sel = e.sel || {};
    const raw = card.options;
    const notes = []; // 改不進數值／配備的（寫進能力）
    const gone = []; // 被換掉的武器
    opts.forEach((o) => {
      const v = sel[o.i];
      if (!v || o.kind === 'head') return;
      const src = raw[o.i] || {};
      const t = text(src.text);
      // 人數：單位構成那行的數字加上去
      if (o.kind === 'models') {
        const who = brackets(o.text)[0] || (o.text.match(/增加\s*\d+\s*個\s*([^\s，。]+)/) || [])[1] || '';
        const same = card.composition.findIndex((c) => who && zhName(c.replace(/^\s*\d+\s*[個名隻台輛位]\s*/, '').split(/配備|[\[：:]/)[0]) === zhName(who)); // 先找名字完全一樣的那行
        const k = same >= 0 ? same : Math.max(0, card.composition.findIndex((c) => who && c.includes(zhName(who))));
        if (card.composition.length && /^\s*\d+/.test(card.composition[k])) card.composition[k] = card.composition[k].replace(/^\s*(\d+)/, (m, n) => String(parseInt(n, 10) + v));
        else card.composition.push(`${v}個${who}`);
        return;
      }
      // 武器：選項名稱對到選項武器 → 加進武器表
      const name = t.split(/[：:]/)[0];
      const hd = parseHead(o.sub ? (raw[o.group] || {}).text : t);
      const item = o.sub ? name.replace(/[。，]$/, '') : (hd.into || hd.add || brackets(name).slice(-1)[0] || '');
      const cands = [name, item, ...brackets(name)].map(zhName).filter(Boolean);
      const ws = card.optionWeapons.filter((w) => { const z = zhName(w.name); return z && cands.some((c) => c === z || c.endsWith(z) || z === c.replace(/[(（].*$/, '')); });
      ws.forEach((w) => { if (!card.weapons.some((x) => zhName(x.name) === zhName(w.name))) card.weapons.push(JSON.parse(JSON.stringify(w))); });
      // 升級：「名稱：效果」→ 能套的改數值／特規
      const eff = t.includes('：') ? t.slice(t.indexOf('：') + 1) : t;
      if (t.includes('：') && applyEffect(card, eff)) return;
      // 配備：改單位構成
      if (hd.isGear && item && !t.includes('：')) {
        const k = o.kind === 'qty' ? v : hd.lim != null ? hd.lim : hd.every ? null : 1;
        const olds = editGear(card, hd, item, k);
        if (olds) { gone.push(...olds); return; }
      }
      if (ws.length) return;
      notes.push(t.includes('：') ? `【升級】${t}` : `【選項】${o.sub ? `${text((raw[o.group] || {}).text)}${t}` : t}`);
    });
    // 換掉的武器：單位裡已經沒人拿 → 從武器表拿掉
    gone.forEach((old) => {
      if (card.composition.some((l) => equipOf(l).some((x) => sameItem(x, old)))) return;
      card.weapons = card.weapons.filter((w) => !sameItem(w.name, old));
    });
    // 配備一樣的行合併（1個＋1個 → 2個）
    const merged = [];
    card.composition.forEach((l) => {
      const rest = String(l).replace(/^\s*\d+/, '');
      const j = /^\s*\d+/.test(l) ? merged.findIndex((x) => /^\s*\d+/.test(x) && x.replace(/^\s*\d+/, '') === rest) : -1;
      if (j >= 0) merged[j] = String(lineCount(merged[j]) + lineCount(l)) + rest; else merged.push(l);
    });
    card.composition = merged;
    card.abilities = [...card.abilities, ...notes.map((x) => ({ text: x }))];
    // 法術：固定會的＋組軍表挑的，全部放進 SPELLS 表（定案，不再顯示額度）
    if (card.spells) {
      const info = A()._spellInfo(u);
      const picked = info ? A()._chosenSpells(e, info).map((n) => window.TaktikSpells.spellOf(info.lib.find((x) => x.name === n))) : [];
      card.spells = { mode: 'final', schools: [], list: [...card.spells.list, ...picked] };
    }
    // 指揮官：不是指揮官就拿掉 (Cmd.) 能力；是指揮官就加上專屬武器
    const army = A().armies.find((x) => x.entries.includes(e));
    const isCmd = !!army && A()._commander(army) === e;
    if (!isCmd) card.abilities = card.abilities.filter((ab) => !CMD_RE.test(text(ab.text).split(/[：:]/)[0]));
    else {
      const key = Object.keys(CMD_WEAPONS).find((k) => zhName(u.name).startsWith(k) || zhName(card.name).startsWith(k));
      (key ? CMD_WEAPONS[key] : []).forEach((n) => {
        const w = card.optionWeapons.find((x) => zhName(x.name).startsWith(n));
        if (w && !card.weapons.some((x) => zhName(x.name) === zhName(w.name))) card.weapons.push(JSON.parse(JSON.stringify(w)));
      });
    }
    card.options = [];
    card.optionWeapons = [];
    // 通用子陣營換成軍表選的：關鍵字「政權」→「卡萊」、文字裡的 [政權] → [卡萊]
    const from = u.segs[2], to = army ? A()._subOf(u, A()._ctx(e, army)) : from;
    if (from && to !== from) {
      const swap = (v) => (typeof v === 'string' ? v.split(`[${from}]`).join(`[${to}]`) : Array.isArray(v) ? v.map(swap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'keywords' && typeof x === 'string' ? x.split('、').map((t) => (t.trim() === from ? to : t)).join('、') : swap(x)])) : v);
      addSubAbilities(card, u, to);
      return swap(card);
    }
    return card;
  }

  // 資料卡縮放（同單位頁）
  function fit(frame) {
    const w = Math.min(540, Math.floor(frame.clientWidth || 540));
    frame.style.setProperty('--card-w', w + 'px');
    frame.style.setProperty('--s', (1.556 * w / 540).toFixed(4));
  }
  const ro = 'ResizeObserver' in window ? new ResizeObserver((xs) => xs.forEach((x) => fit(x.target))) : null;
  const cardKw = (e, u) => { const a = A().armies.find((x) => x.entries.includes(e)); return P.cardKeywords([u.segs[0], u.segs[1], a ? A()._subOf(u, A()._ctx(e, a)) : u.segs[2]]); };
  function cardFrame(e, u, forPrint) {
    const node = CARD.render(appliedCard(e, u), null, { iconBase: '../icons/', total: A()._entryPts(e), keywords: cardKw(e, u) });
    if (forPrint) return el('div', { class: 'pr-card' }, node);
    const f = el('div', { class: 'card-frame' }, el('div', { class: 'card-scale' }, node));
    if (ro) ro.observe(f);
    requestAnimationFrame(() => fit(f));
    return f;
  }
  const sorted = (a) => a.entries.slice().sort((x, y) => P.catIndex((A()._unitOf(x.path) || {}).category) - P.catIndex((A()._unitOf(y.path) || {}).category));
  // 規則分開放：通用規則、陣營規則、子陣營規則、戰術（通用／陣營／子陣營的戰術都放戰術）
  function ruleSections(a, Tag) {
    const AR = window.TaktikRules;
    const rs = A()._rules(a);
    const abil = (r) => !(r.abilities || []).length ? [] : [AR.introOf(r) ? el('div', { class: 'ar-intro kws-body' }, AR.rich(AR.introOf(r))) : null,
      ...(r.abilities || []).map((x) => el('section', { class: 'ar-abil kws-body' }, el('h5', null, x.name), AR.rich(x.text)))].filter(Boolean);
    const out = [];
    const block = (key, title, list) => {
      const nodes = list.flatMap((r) => { const b = abil(r); return b.length ? [...(list.length > 1 ? [el(Tag, { class: 'af-src' }, AR.label(r))] : []), ...b] : []; });
      if (nodes.length) out.push({ key, title, nodes });
    };
    block('series', '通用規則', rs.filter((r) => !r.faction));
    block('faction', `陣營規則：${a.faction}`, rs.filter((r) => r.faction && !r.subfaction));
    block('sub', `子陣營規則：${a.subfaction}`, rs.filter((r) => r.subfaction));
    const picked = A()._tactics(a);
    if (picked.length) {
      out.push({ key: 'tactics', title: '戰術', nodes: [el('div', { class: 'ar-tacs' }, picked.map((v) => AR.tacticCard(v.shown)))] });
      return out;
    }
    const tacs = rs.filter((r) => (r.tactics || []).length).flatMap((r) => [el(Tag, { class: 'af-src' }, AR.label(r)), el('div', { class: 'ar-tacs' }, r.tactics.map(AR.tacticCard))]);
    if (tacs.length) out.push({ key: 'tactics', title: '戰術', nodes: tacs });
    return out;
  }
  // 用到的關鍵字（從畫好的資料卡、陣營規則裡的連結收集，連「包含」的也收）
  function glossary(nodes) {
    const ids = [];
    const add = (id) => { if (id && !/^ab:/.test(id) && !ids.includes(id)) ids.push(id); }; // 陣營能力在規則區，不列進關鍵字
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

  // ---------- 匯出（列印）：簡易版＝總表＋定案的單位卡；詳細版＝再加上規則、戰術、關鍵字說明 ----------
  function buildPrint(a, detailed) {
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
      tb.append(el('tr', null, el('td', null, (u && u.category) || ''), el('td', null, u ? u.name : e.name), el('td', null, u ? Ar._summary(e, u, a).replace(Ar._whereOf(u, Ar._ctx(e, a)), '') : ''), el('td', { class: 'n' }, fmt(Ar._entryPts(e) || 0))));
    });
    tb.append(el('tr', { class: 'pr-sum' }, el('td', { colspan: '3' }, '合計'), el('td', { class: 'n' }, fmt(total))));
    root.append(el('table', { class: 'pr-table' }, el('thead', null, el('tr', null, el('th', null, '類別'), el('th', null, '單位'), el('th', null, '選擇'), el('th', { class: 'n' }, 'pts'))), tb));
    const cards = el('div', { class: 'pr-cards' }, el('h2', null, '單位'));
    sorted(a).forEach((e) => { const u = Ar._unitOf(e.path); if (u) cards.append(cardFrame(e, u, true)); });
    root.append(cards);
    const picked = A()._tactics(a);
    if (!detailed && picked.length) root.append(el('div', { class: 'pr-rules pr-sec-tactics' }, el('h2', null, '戰術'), el('div', { class: 'ar-tacs' }, picked.map((v) => window.TaktikRules.tacticCard(v.shown)))));
    if (!detailed) return;
    const secs = ruleSections(a, 'h3').map((x) => el('div', { class: 'pr-rules pr-sec-' + x.key }, el('h2', null, x.title), ...x.nodes));
    root.append(...secs);
    const kws = glossary([cards, ...secs]);
    if (kws.length) root.append(el('div', { class: 'pr-rules pr-kws' }, el('h2', null, '關鍵字說明'), ...kws.map(kwEntry)));
  }
  function printArmy(a, detailed) {
    buildPrint(a, detailed);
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
    const list = mine();
    if (!list.length) { box.replaceChildren(el('div', { class: 'empty' }, el('h2', null, '還沒有存好的軍表'), el('p', null, '在組軍表裡按「存到我的軍表」，就會出現在這裡。'))); return; }
    box.replaceChildren(A()._list('mine', list, (a) => {
      const total = A()._pts(a), bad = A()._checks(a).length;
      return el('li', { class: 'army-li' }, el('a', { class: 'unit-row', href: '#/mine/' + a.id },
        el('div', { class: 'row-main' },
          el('div', { class: 'row-name' }, a.name || '未命名軍表'),
          el('div', { class: 'row-path' }, `${a.faction ? `${a.faction}${a.subfaction ? '・' + a.subfaction : ''}・` : ''}${a.entries.length} 個單位${a.cap ? `・上限 ${a.cap}` : ''}${bad ? `・⚠ ${bad} 個問題` : ''}`)),
        el('div', { class: 'row-pts' }, el('span', null, fmt(total), el('small', null, 'pts')))),
        el('div', { class: 'army-li-actions' }, el('button', { type: 'button', class: 'danger', onclick: () => { if (A().delArmy(a)) renderList(); } }, '刪除')));
    }));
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
    // 匯出 PDF：按了再選簡易或詳細
    const pick = (detailed) => { exportBox.hidden = true; exportBtn.setAttribute('aria-expanded', 'false'); printArmy(a, detailed); };
    const exportBox = el('div', { class: 'mine-export', hidden: '' },
      el('p', null, '選擇匯出內容'),
      el('button', { type: 'button', onclick: () => pick(false) }, '簡易', el('small', null, '總表、資料卡、選擇的戰術')),
      el('button', { type: 'button', onclick: () => pick(true) }, '詳細', el('small', null, '再加上陣營規則和關鍵字說明')));
    const exportBtn = el('button', { type: 'button', 'aria-expanded': 'false', onclick: () => { exportBox.hidden = !exportBox.hidden; exportBtn.setAttribute('aria-expanded', String(!exportBox.hidden)); } }, '匯出PDF');
    const head = el('div', { class: 'mine-head' },
      el('div', { class: 'mine-meta' },
        el('div', { class: 'mine-fac' }, a.faction ? `${a.series} › ${a.faction}${a.subfaction ? ' › ' + a.subfaction : ''}` : '沒有選陣營'),
        el('div', { class: 'mine-total' }, el('b', null, fmt(total)), a.cap ? ` / ${a.cap}` : '', el('small', null, ' pts'), `・${a.entries.length} 個單位`)),
      el('div', { class: 'army-btns' },
        el('a', { class: 'btn', href: '#/army/' + a.id }, '到組軍表修改'),
        exportBtn,
        el('button', { type: 'button', class: 'danger', onclick: () => { if (Ar.delArmy(a)) location.replace('#/mine'); } }, '刪除')),
      exportBox);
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
      const sum = Ar._summary(e, u, a).replace(Ar._whereOf(u, Ar._ctx(e, a)), '');
      d.append(el('summary', null,
        el('span', { class: 'mu-name' }, u.name, Ar._subTag(u, Ar._ctx(e, a))),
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
    // 規則：通用、陣營、子陣營、戰術 各自一區（可收合）
    const secs = ruleSections(a, 'h4');
    if (secs.length) kids.push(el('h2', { class: 'mine-sec' }, '規則'));
    secs.forEach((x) => kids.push(el('details', { class: 'af-rules' }, el('summary', null, x.key === 'tactics' ? `戰術（${x.nodes.filter((n) => n.classList.contains('ar-tacs')).reduce((s, n) => s + n.children.length, 0)}）` : x.title), el('div', { class: 'af-rule' }, ...x.nodes))));
    // 用到的關鍵字（點了看說明）
    const tmp = el('div');
    sorted(a).forEach((e) => { const u = Ar._unitOf(e.path); if (u) tmp.append(CARD.render(appliedCard(e, u), null, { iconBase: '../icons/', keywords: cardKw(e, u) })); });
    ruleSections(a, 'h4').forEach((x) => tmp.append(...x.nodes));
    const kws = glossary([tmp]);
    if (kws.length) kids.push(el('h2', { class: 'mine-sec' }, `關鍵字（${kws.length}）`),
      el('div', { class: 'mine-kwlist' }, kws.map((it) => el('button', { type: 'button', class: 'kwlink chip', 'data-kw': it.id }, it.name))));
    body.replaceChildren(...kids);
  }

  window.TaktikMine = { renderList, renderView, appliedCard, printArmy, ruleSections, _build: buildPrint, count: () => mine().length };
})();
