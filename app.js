(function () {
  'use strict';
  const C = window.TaktikCalc;
  const R = window.TaktikRepo;
  const TC = window.TaktikCard;
  // 發布時 GitHub Actions 會把下面換成這次發布的版本號，並產生 version.json。
  // 保存前比對：這個頁面如果是舊版（開著沒重新整理），就不讓它保存，免得用舊程式存錯地方。
  const BUILD = '__BUILD__';
  async function pageIsCurrent() {
    if (BUILD === '__' + 'BUILD__') return true; // 自己電腦上測試時沒有版本號
    try {
      const r = await fetch('version.json', { cache: 'no-store' });
      if (!r.ok) return true;
      return (await r.json()).build === BUILD;
    } catch (e) { return true; } // 沒網路時交給後面的保存去報錯
  }
  const STALE_MSG = '網頁程式已經更新，這個頁面是舊版，先不要保存。請按上方「刷新」：正在編輯的資料卡會留著，刷新後直接繼續。';
  const STAT_KEYS = ['M', 'STR', 'FS', 'BS', 'CON', 'AGI', 'PER', 'INT', 'WP', 'DEF', 'HP', 'OC'];
  const WTYPES = {
    ranged: { label: '射擊', icon: 'icons/ranged.png' },
    melee: { label: '近戰', icon: 'icons/melee.png' },
    shield: { label: '盾牌', icon: 'icons/shield.png' },
    grenade: { label: '手榴彈', icon: 'icons/grenade.png' },
    multi: { label: '近戰＋射擊', icon: 'icons/multi.png' },
    equipment: { label: '特殊裝備', icon: 'icons/equipment.png' },
  };
  const isShootType = (t) => !t || t === 'ranged' || t === 'grenade';
  // 武器自動排序：射擊 > 近戰＋射擊 > 近戰 > 盾牌 > 手榴彈 > 特殊裝備（同類保持原本順序）
  const WORDER = { ranged: 0, multi: 1, melee: 2, shield: 3, grenade: 4, equipment: 5 };
  const sortByType = (list) => {
    const rank = (w) => (w.type in WORDER ? WORDER[w.type] : 0);
    const sorted = list.map((w, i) => [w, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
    list.splice(0, list.length, ...sorted);
  };
  // 上移／下移一列的按鈕
  const moveBtns = (list, i, rerender) => [
    el('button', { type: 'button', title: '往上移一列', 'aria-label': '往上移一列', disabled: i === 0 ? '' : null,
      onclick: () => { if (i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; rerender(); } } }, '↑'),
    el('button', { type: 'button', title: '往下移一列', 'aria-label': '往下移一列', disabled: i === list.length - 1 ? '' : null,
      onclick: () => { if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; rerender(); } } }, '↓'),
  ];
  // 複合武器＝有「功能列」的武器（圖示照樣自己選）；名稱一列＋每個功能一列
  const isComposite = (w) => Array.isArray(w.modes) && w.modes.length > 0;
  const DRAFT_KEY = 'taktik-draft-v1';

  const blankWeapon = (type) => (isShootType(type)
    ? { type: type || 'ranged', name: '', rules: '', RNG: '', STR: '', D: '', AS: '', RL: '-' }
    : { type, name: '', rules: '', RNG: 'CC1', STR: '', D: '', AS: '+0', RL: '-' });
  try { localStorage.removeItem('taktik-last-series'); } catch (e) { /* 略過 */ } // 以前記的「上次的系列」，已不用
  const blankStats = () => Object.fromEntries(STAT_KEYS.map((k) => [k, '']));
  const blankProfile = () => ({ name: '', keywords: '', stats: blankStats() });
  const blankCard = () => ({
    series: '', faction: '', subfaction: '', category: '', name: '',
    profiles: [blankProfile()],
    composition: [''], abilities: [{ text: '' }],
    weapons: [blankWeapon('ranged')], options: [],
    savedPath: null,
  });

  // 舊格式（單一 keywords／stats）轉成 profiles
  function normalize(c) {
    const card = Object.assign(blankCard(), c);
    if (!Array.isArray(c.profiles) || !c.profiles.length) {
      card.profiles = [{ name: '', keywords: c.keywords || '', stats: TC.fillStats(c.stats) }];
    } else card.profiles = c.profiles.map((p) => ({ name: p.name || '', keywords: p.keywords || '', stats: TC.fillStats(p.stats) }));
    delete card.keywords; delete card.stats;
    // 載具：只有一個本體（裝甲 Turret／Hull／Shield）＋組員
    if (c.kind === 'vehicle') {
      card.profiles = card.profiles.slice(0, 1);
      card.profiles[0].armor = TC.normArmor(c.profiles && c.profiles[0] && c.profiles[0].armor);
      card.crew = TC.normCrew(c.crew);
    } else { delete card.kind; delete card.crew; }
    // 舊存檔的能力分數放在另一欄 → 改成寫在能力文字最後面
    card.abilities = (card.abilities || []).map((a) => {
      const t = String(a.text || '');
      const sc = String(a.score == null ? '' : a.score).trim();
      const hasNum = !isNaN(C.parseAbility({ text: t }).score);
      return { text: sc && !hasNum ? `${t} ${sc}` : t };
    });
    if (!card.abilities.length) card.abilities = [{ text: '' }];
    const sp = TC.normSpells(c.spells);
    if (sp) card.spells = sp; else delete card.spells;
    return card;
  }

  let state = blankCard();
  let lastResult = null;
  let booted = false; // 開啟時的空白卡不要蓋掉上次的草稿

  // ---------- 小工具 ----------
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => { if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c)); });
    return n;
  }
  // 可編輯欄位：plaintext，內容超出欄寬自動換行往下長
  function editable(value, onChange, opts = {}) {
    const n = el(opts.tag || 'span', { class: opts.class, 'data-ph': opts.ph || '', spellcheck: 'false' });
    n.contentEditable = 'plaintext-only';
    if (n.contentEditable !== 'plaintext-only') n.contentEditable = 'true';
    n.textContent = value || '';
    n.addEventListener('input', () => { onChange(n.textContent.replace(/ /g, ' ')); saveDraft(); });
    // 特規數字統一用括號：離開欄位就改（龐大3 → 龐大(3)）；list＝整格是特規、br＝只改 [ ] 裡面
    if (opts.paren) n.addEventListener('blur', () => {
      const v = n.textContent.replace(/\u00a0/g, ' ');
      const f = opts.paren === 'list' ? C.parenList(v) : C.parenBr(v);
      if (f !== v) { n.textContent = f; onChange(f); saveDraft(); }
    });
    n.addEventListener('paste', (e) => {
      e.preventDefault();
      const t = (e.clipboardData || window.clipboardData).getData('text').replace(/\r?\n/g, opts.multiline ? '\n' : ' ');
      document.execCommand('insertText', false, t);
    });
    if (!opts.multiline) n.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); if (opts.onEnter) opts.onEnter(); }
      if (e.key === 'Backspace' && opts.onEmptyBackspace && n.textContent === '') { e.preventDefault(); opts.onEmptyBackspace(); }
    });
    return n;
  }
  const text = (s) => (s || '').trim();
  const stripBrackets = (s) => C.clean(s);
  function focusLast(sel) { requestAnimationFrame(() => { const all = document.querySelectorAll(sel); const n = all[all.length - 1]; if (n) n.focus(); }); }
  function focusAt(sel, i) { requestAnimationFrame(() => { const n = document.querySelectorAll(sel)[i]; if (n) { n.focus(); placeCaretEnd(n); } }); }
  function placeCaretEnd(n) { const r = document.createRange(); r.selectNodeContents(n); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

  // ---------- 卡片 ----------
  function renderCard(card, mode, result) {
    const edit = mode === 'edit';
    const root = el('div', { class: 'card' });

    // 名稱列（黑底白字）
    const pts = result ? `${result.total}pts` : '—pts';
    root.append(el('table', { class: 'bar-name' }, el('tr', null,
      el('td', null, edit ? editable(card.name, (v) => { card.name = v; }, { tag: 'div', ph: '單位名稱 English Name' }) : card.name),
      el('td', { class: 'pts' }, pts))));

    // 模型：只有一種時 = 關鍵字列＋能力值；能力值不同的模型分開列（範本：歐克老大／歐克小子）
    const multi = card.profiles.length > 1;
    const vehicle = card.kind === 'vehicle';
    if (vehicle) renderVehicleTop(card, edit, root);
    if (!vehicle) card.profiles.forEach((p, i) => {
      if (!multi) {
        root.append(edit
          ? editable(p.keywords, (v) => { p.keywords = v; }, { paren: 'list', tag: 'div', class: 'kw', ph: '關鍵字：陣營、子陣營、類型、特規，用「、」分隔' })
          : el('div', { class: 'kw' }, stripBrackets(p.keywords)));
      } else {
        const row = el('div', { class: 'prof-name row-ctrl-anchor' });
        if (edit) {
          row.append(editable(p.name, (v) => { p.name = v; }, { class: 'pname', ph: '模型名稱 English' }), ' ',
            editable(p.keywords, (v) => { p.keywords = v; }, { paren: 'list', class: 'kwtag', ph: '這種模型的關鍵字，用「、」分隔' }),
            el('span', { class: 'ctrl' }, el('button', { type: 'button', title: '刪除這種模型', 'aria-label': '刪除這種模型', onclick: () => { card.profiles.splice(i, 1); rerender(); } }, '×')));
        } else row.append(el('span', { class: 'pname' }, text(p.name)), ' ', el('span', { class: 'kwtag' }, stripBrackets(p.keywords)));
        root.append(row);
      }
      const shieldOn = window.TaktikCalc.hasShield(p.keywords || '');
      root.append(el('table', { class: 'stats' },
        el('tr', { class: 'h' }, STAT_KEYS.map((k) => el('td', null, k))),
        el('tr', { class: 'v' }, STAT_KEYS.map((k) => el('td', null,
          k === 'OC' ? TC.ocCell(p.stats, edit) : edit ? editable(p.stats[k], (v) => { p.stats[k] = v; }, { tag: 'div', ph: '–' }) : statView(p.stats[k], k, shieldOn))))));
    });
    if (edit && !vehicle) root.append(el('div', { class: 'add-row add-in' }, el('button', { type: 'button', title: '同一個單位裡能力值不同的模型分開列', onclick: () => {
      const last = card.profiles[card.profiles.length - 1];
      card.profiles.push({ name: '', keywords: last.keywords, stats: Object.assign({}, last.stats) });
      rerender(); focusLast('.pname');
    } }, '＋ 新增模型（能力值不同）')));

    // 單位構成
    root.append(el('div', { class: 'gray' }, 'UNIT COMPOSITION'));
    const zh = (s) => text(s).replace(/\s+/g, '').replace(/[A-Za-z].*$/, '');
    root.append(bulletList(card.composition, edit, 'comp',
      vehicle ? '1台載具名配備：武器[掛載位置]*數量、…（下一行：N個組員名：車長[領導(Lv2)]*1、…）' : multi ? '單位構成：每種模型一行' : '單位構成',
      vehicle ? [zh(card.name), ...card.crew.map((c) => zh(c.name))].filter(Boolean) : multi ? card.profiles.map((p) => text(p.name).split(' ')[0]).filter(Boolean) : []));

    // 能力
    root.append(el('div', { class: 'gray' }, 'ABILITIES'));
    root.append(abilityList(card, edit));

    // 武器
    root.append(weaponTable(card, edit, result));
    // 法術（和武器分開，不算分）
    if (edit) root.append(spellEditor(card));

    // 選項
    if (card.options.length || edit) {
      if (card.options.length) {
        root.append(el('div', { class: 'gray' }, 'OPTIONS'));
        root.append(optionList(card, edit));
      }
    }
    return root;
  }

  // 載具：關鍵字列＋裝甲能力值表＋組員（名稱、關鍵字、12 欄能力值）
  function renderVehicleTop(card, edit, root) {
    const p = card.profiles[0];
    const cell = edit
      ? (get, set, cls) => editable(get(), set, { tag: 'div', ph: '–', class: cls || undefined })
      : (get, set, cls, k) => { const s = text(get()); return k === 'DEF' || k === 'HP' ? statView(s, k, false) : (cls ? el('span', { class: cls }, s) : s); };
    root.append(edit
      ? editable(p.keywords, (v) => { p.keywords = v; }, { paren: 'list', tag: 'div', class: 'kw', ph: '關鍵字：陣營、子陣營、載具(履帶)、特規，用「、」分隔' })
      : el('div', { class: 'kw' }, stripBrackets(p.keywords)));
    root.append(TC.vehicleStats(p, cell, edit));
    if (edit) root.append(el('div', { class: 'hint v-hint' }, '沒有砲塔的載具 Turret 那行留白；同一面兩個值寫 21/19（傾斜裝甲）；AGI 寫 4(+0)；沒有護盾 Shield 那行留白，有的話最後一格是護盾 HP。'));
    card.crew.forEach((c, i) => {
      const row = el('div', { class: 'prof-name row-ctrl-anchor' });
      if (edit) {
        row.append(editable(c.name, (v) => { c.name = v; }, { class: 'pname', ph: '組員名稱 Crew' }), ' ',
          editable(c.keywords, (v) => { c.keywords = v; }, { paren: 'list', class: 'kwtag', ph: '組員的關鍵字（陣營、組員、生物…）' }),
          el('span', { class: 'ctrl' }, el('button', { type: 'button', title: '刪除這種組員', 'aria-label': '刪除這種組員', onclick: () => { card.crew.splice(i, 1); rerender(); } }, '×')));
      } else row.append(el('span', { class: 'pname' }, text(c.name)), ' ', el('span', { class: 'kwtag' }, '[', stripBrackets(c.keywords), ']'));
      root.append(row);
      root.append(TC.crewStats(c, cell));
    });
    if (edit) root.append(el('div', { class: 'add-row add-in' }, el('button', { type: 'button', title: '能力值不同的組員分開列；人數寫在單位構成', onclick: () => {
      card.crew.push(TC.blankCrew()); rerender(); focusLast('.pname');
    } }, '＋ 新增組員')));
  }
  // 卡片類型：步兵／載具（算分分開）
  function setKind(kind) {
    if ((state.kind || '') === kind) return;
    if (kind === 'vehicle') {
      if (state.profiles.length > 1 && !confirm('載具只有一個本體，第 2 種以後的模型會刪掉，確定嗎？')) { rerender(); return; }
      state.kind = 'vehicle';
      state.profiles = state.profiles.slice(0, 1);
      const st = state.profiles[0].stats;
      state.profiles[0].stats = { M: st.M || '', STR: st.STR || '', CON: st.CON || '', AGI: st.AGI || '', HP: st.HP || '', OC: '' };
      state.profiles[0].armor = TC.blankArmor();
      if (text(st.DEF)) state.profiles[0].armor.hull.F = st.DEF;
      state.crew = [TC.blankCrew()];
    } else {
      if ((state.crew || []).some((c) => text(c.name) || Object.values(c.stats).some(text)) && !confirm('改回步兵會刪掉組員和裝甲資料，確定嗎？')) { rerender(); return; }
      delete state.kind; delete state.crew;
      const p = state.profiles[0];
      p.stats = Object.assign(blankStats(), p.stats, { DEF: (p.armor && p.armor.hull && p.armor.hull.F) || '' });
      delete p.armor;
    }
    rerender();
  }

  function statView(v, k, shieldOn) {
    const s = text(v);
    if ((k === 'DEF' || k === 'HP') && s.includes('/')) {
      const [a, b] = s.split('/');
      return el('span', null, a + '/', el('span', { class: shieldOn ? 'blue' : null }, b));
    }
    return s;
  }

  function bulletList(arr, edit, key, ph, boldNames) {
    const ul = el('ul', { class: 'bul' });
    if (!edit) { arr.filter((x) => text(x)).forEach((x) => ul.append(el('li', null, blueTags(x, boldNames)))); return ul; }
    arr.forEach((v, i) => {
      const li = el('li', { class: 'row-ctrl-anchor' });
      const ed = editable(v, (nv) => { arr[i] = nv; }, {
        paren: 'br', tag: 'div', class: `ed-${key}`, ph: i === 0 ? ph : '',
        onEnter: () => { arr.splice(i + 1, 0, ''); rerender(); focusAt(`.ed-${key}`, i + 1); },
        onEmptyBackspace: () => { if (arr.length > 1) { arr.splice(i, 1); rerender(); focusAt(`.ed-${key}`, Math.max(0, i - 1)); } },
      });
      li.append(ed, el('span', { class: 'ctrl' },
        el('button', { type: 'button', title: '刪除這一行', 'aria-label': '刪除這一行', onclick: () => { arr.splice(i, 1); if (!arr.length) arr.push(''); rerender(); } }, '×')));
      ul.append(li);
    });
    ul.append(el('li', { style: 'list-style:none' }, el('div', { class: 'add-row' },
      el('button', { type: 'button', onclick: () => { arr.push(''); rerender(); focusLast(`.ed-${key}`); } }, '＋ 新增一行'))));
    return ul;
  }

  function abilityList(card, edit) {
    const ul = el('ul', { class: 'bul' });
    const arr = card.abilities;
    if (!edit) {
      // 輸出時隱藏能力後面寫的分數
      arr.filter((a) => text(C.parseAbility(a).text)).forEach((a) => ul.append(el('li', null, abilityView(C.parseAbility(a).text))));
      return ul;
    }
    arr.forEach((a, i) => {
      const li = el('li', { class: 'row-ctrl-anchor' });
      li.append(editable(a.text, (v) => { a.text = v; }, {
        paren: 'br', tag: 'div', class: 'ed-abil', ph: i === 0 ? '能力（陣營共用能力不寫分數；個別能力最後寫分數，輸出時隱藏）' : '',
        onEnter: () => { arr.splice(i + 1, 0, { text: '' }); rerender(); focusAt('.ed-abil', i + 1); },
        onEmptyBackspace: () => { if (arr.length > 1) { arr.splice(i, 1); rerender(); focusAt('.ed-abil', Math.max(0, i - 1)); } },
      }));
      li.append(el('span', { class: 'ctrl' },
        el('button', { type: 'button', title: '刪除這一行', 'aria-label': '刪除這一行', onclick: () => { arr.splice(i, 1); if (!arr.length) arr.push({ text: '' }); rerender(); } }, '×')));
      ul.append(li);
    });
    ul.append(el('li', { style: 'list-style:none' }, el('div', { class: 'add-row' },
      el('button', { type: 'button', onclick: () => { arr.push({ text: '' }); rerender(); focusLast('.ed-abil'); } }, '＋ 新增能力'))));
    return ul;
  }
  // 單位構成：[ ] 裡的特規（如 領導(Lv1)、砲塔）照範本用 7.5pt 藍字，括號拿掉
  function blueTags(s, boldNames) {
    const span = el('span');
    const names = (boldNames || []).filter(Boolean).sort((a, b) => b.length - a.length);
    const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameRe = names.length ? new RegExp('(' + names.map(esc).join('|') + ')') : null;
    String(s).split(/(\[[^\]]*\])/).forEach((part) => {
      if (/^\[.*\]$/.test(part)) span.append(el('span', { class: 'kwtag' }, part.slice(1, -1)));
      else if (part && nameRe) part.split(nameRe).forEach((q) => { if (q) span.append(names.includes(q) ? el('b', null, q) : q); });
      else if (part) span.append(part);
    });
    return span;
  }
  // 「名稱 English：說明」→ 名稱到冒號粗體
  function abilityView(s) {
    s = stripBrackets(s);
    const i = s.indexOf('：');
    if (i < 0) return s;
    return el('span', null, el('b', null, s.slice(0, i + 1)), s.slice(i + 1));
  }

  function optionList(card, edit) {
    const ul = el('ul', { class: 'bul opts' });
    card.options.forEach((o, i) => {
      const li = el('li', { class: (o.sub ? 'sub' : 'main') + ' row-ctrl-anchor' });
      if (edit) {
        li.append(editable(o.text, (v) => { o.text = v; }, { paren: 'br', class: 'otext ed-opt', ph: '選項說明' }),
          el('span', { class: 'leader' }),
          editable(o.pts, (v) => { o.pts = v; }, { class: 'opts-pts', ph: '自動算' }),
          el('span', { class: 'ctrl' },
            el('button', { type: 'button', title: o.sub ? '改成主選項' : '改成子選項', onclick: () => { o.sub = !o.sub; rerender(); } }, o.sub ? '主' : '子'),
            el('button', { type: 'button', title: '刪除', 'aria-label': '刪除這個選項', onclick: () => { card.options.splice(i, 1); rerender(); } }, '×')));
      } else {
        li.append(el('span', { class: 'otext' }, stripBrackets(o.text)));
        if (text(o.pts)) li.append(el('span', { class: 'leader' }), el('span', { class: 'opts-pts' }, o.pts));
      }
      ul.append(li);
    });
    return ul;
  }

  function weaponTable(card, edit, result) {
    const wrap = el('div');
    const tbl = el('table', { class: 'wg' },
      el('colgroup', null, ['name', 'rng', 'str', 'd', 'as', 'rl'].map((c) => el('col', { class: 'c-' + c }))),
      el('tr', { class: 'h' }, el('td', null, 'WARGEARS'), ['RNG(”)', 'STR', 'D', 'AS', 'RL'].map((h) => el('td', { class: 'n' }, h))));
    card.weapons.forEach((w, i) => {
      if (!edit && !text(w.name) && !text(w.STR) && !text(w.RNG)) return;
      tbl.append(...weaponRows(w, {
        rerender,
        onSaveLib: () => saveWeaponToLib(w),
        onDelete: () => { card.weapons.splice(i, 1); rerender(); },
        extra: edit ? [...moveBtns(card.weapons, i, rerender), el('button', { type: 'button', title: '從卡上拿下來，放到「選項武器」（不算分）', onclick: () => {
          card.optionWeapons = card.optionWeapons || []; card.optionWeapons.push(card.weapons.splice(i, 1)[0]); rerender(); } }, '移到選項')] : null,
      }));
    });
    wrap.append(tbl);
    // 選項武器：替換用，不在卡上、不算分；按「換上卡片」就移到上面的武器表
    const optW = card.optionWeapons || [];
    if (edit && optW.length) {
      const ot = el('table', { class: 'wg opt-wg' },
        el('colgroup', null, ['name', 'rng', 'str', 'd', 'as', 'rl'].map((c) => el('col', { class: 'c-' + c }))),
        el('tr', { class: 'h' }, el('td', null, '選項武器（替換用，不在卡上、不算分）'), ['RNG(”)', 'STR', 'D', 'AS', 'RL'].map((h) => el('td', { class: 'n' }, h))));
      optW.forEach((w, i) => ot.append(...weaponRows(w, {
        rerender,
        onDelete: () => { optW.splice(i, 1); rerender(); },
        extra: [...moveBtns(optW, i, rerender), el('button', { type: 'button', title: '放到卡上（會算分）', onclick: () => { card.weapons.push(optW.splice(i, 1)[0]); rerender(); } }, '換上卡片')],
      })));
      wrap.append(ot);
    }
    if (edit) {
      wrap.append(el('div', { class: 'add-row' },
        el('button', { type: 'button', onclick: () => { card.weapons.push(blankWeapon('ranged')); rerender(); focusLast('.ed-wname'); } }, '＋ 新增武器'),
        el('button', { type: 'button', onclick: openWeaponLib }, '＋ 從武器庫加入'),
        card.weapons.length + optW.length > 1 ? el('button', { type: 'button', title: '由上到下：射擊 > 近戰＋射擊 > 近戰 > 盾牌 > 手榴彈 > 特殊裝備（選項武器也一起排）', onclick: () => { sortByType(card.weapons); sortByType(optW); rerender(); } }, '⇅ 自動排序') : null,
        el('span', { id: 'wlib-msg', class: 'wlib-msg', role: 'status' }),
        card.options.length ? null : el('button', { type: 'button', onclick: () => { card.options.push({ text: '', pts: '', sub: false }); rerender(); focusLast('.ed-opt'); } }, '＋ 新增選項（升級／替換）'),
        card.options.length ? el('button', { type: 'button', onclick: () => { card.options.push({ text: '', pts: '', sub: false }); rerender(); focusLast('.ed-opt'); } }, '＋ 新增選項') : null));
    }
    return wrap;
  }

  // ---------- 資料卡的法術區（SPELLS） ----------
  // 可挑選：可掌握數量＝法術等級，下面列的是固定會的（占額度），其餘玩家在組軍表從法術系挑
  // 固定：只會下面這些（數量可以少於法術等級）
  const SP_MODES = [['', '沒有法術'], ['pick', '可挑選（總數＝法術等級，固定的也占額度）'], ['fixed', '固定（只會下面這些，不能挑）']];
  const SP_NUMS = ['RNG', 'STR', 'D', 'AS', 'SC'];
  function spellEditor(card) {
    const wrap = el('div', { class: 'sp-ed' });
    const sp = card.spells;
    const sel = el('select', { 'aria-label': '法術種類' }, SP_MODES.map(([v, t]) => el('option', { value: v }, t)));
    sel.value = sp ? sp.mode : '';
    sel.addEventListener('change', () => {
      if (!sel.value) {
        if (sp && sp.list.length && !confirm(`刪掉這張卡上的 ${sp.list.length} 個法術？`)) { sel.value = sp.mode; return; }
        delete card.spells;
      } else card.spells = Object.assign(card.spells || { schools: [], list: [] }, { mode: sel.value });
      rerender();
    });
    const head = el('div', { class: 'sp-head' }, el('b', null, '法術'), sel);
    if (sp && sp.mode === 'pick') head.append('可挑選的法術系：',
      editable(sp.schools.join('、'), (v) => { sp.schools = v.split(/[、，,]/).map(text).filter(Boolean); }, { class: 'sp-schools', ph: '例：邪害系、焚焰系（法術庫的法術系名稱）' }));
    wrap.append(head);
    if (!sp) return wrap;
    const q = TC.spellQuota(card);
    let qmsg = '', bad = false;
    if (!q.level) { qmsg = '關鍵字裡找不到法術等級（法術(X)／靈能者(LvX)／原力(LvX)／幽能(LvX)）'; bad = true; }
    else if (sp.mode === 'pick') {
      const left = q.level - sp.list.length;
      qmsg = `法術等級 ${q.level} → 可掌握 ${q.level} 個：固定 ${sp.list.length} 個，玩家再挑 ${Math.max(0, left)} 個`;
      if (left < 0) { qmsg += `（固定的比法術等級多 ${-left} 個）`; bad = true; }
      if (left > 0 && !sp.schools.length) { qmsg += '（還沒寫可挑選的法術系）'; bad = true; }
    } else {
      qmsg = `法術等級 ${q.level}，只會下面 ${sp.list.length} 個`;
      if (sp.list.length > q.level) { qmsg += `（比法術等級多 ${sp.list.length - q.level} 個）`; bad = true; }
    }
    wrap.append(el('div', { class: 'sp-quota' + (bad ? ' err' : '') }, qmsg));
    const tbl = el('table', { class: 'wg sp-wg' },
      el('colgroup', null, ['name', 'rng', 'str', 'd', 'as', 'rl'].map((c) => el('col', { class: 'c-' + c }))),
      el('tr', { class: 'h' }, el('td', null, sp.mode === 'pick' ? 'SPELLS（固定會的）' : 'SPELLS'), ['RNG(”)', 'STR', 'D', 'AS', 'SC'].map((h) => el('td', { class: 'n' }, h))));
    sp.list.forEach((s, i) => {
      tbl.append(el('tr', null,
        el('td', { class: 'row-ctrl-anchor' }, el('img', { class: 'icon', src: 'icons/spell.png', alt: '法術' }), ' ',
          editable(s.name, (v) => { s.name = v; }, { class: 'wname ed-spname', ph: '法術名稱 English' }), ' ',
          editable(s.rules, (v) => { s.rules = v; }, { paren: 'list', class: 'wrules', ph: '特性（精神、維持）' })),
        ...SP_NUMS.map((k) => el('td', { class: 'n' }, editable(s[k], (v) => { s[k] = v; }, { tag: 'div', ph: k === 'SC' ? '1' : '-' }),
          k === 'SC' ? el('span', { class: 'ctrl' }, ...moveBtns(sp.list, i, rerender),
            el('button', { type: 'button', title: '存進法術庫（系列照這張卡，法術系另外問）', onclick: () => saveSpellToLib(s) }, '存入法術庫'),
            el('button', { type: 'button', title: '刪除這個法術', 'aria-label': '刪除這個法術', onclick: () => { sp.list.splice(i, 1); rerender(); } }, '×')) : null))));
      tbl.append(el('tr', { class: 'eq-desc' }, el('td', { colspan: '6' },
        editable(s.text, (v) => { s.text = v; }, { paren: 'br', tag: 'div', ph: '效果說明（✶每次增強施法…）', multiline: true }))));
    });
    wrap.append(tbl, el('div', { class: 'add-row' },
      el('button', { type: 'button', onclick: () => { sp.list.push(TC.blankSpell()); rerender(); focusLast('.ed-spname'); } }, '＋ 新增法術'),
      el('button', { type: 'button', onclick: openSpellLib }, '＋ 從法術庫加入'),
      el('span', { id: 'splib-msg', class: 'wlib-msg', role: 'status' })));
    return wrap;
  }

  // 一把武器的編輯列：一般武器 1 列；複合武器＝名稱 1 列＋每個模式 1 列（▶）
  // opts：{ rerender, onSaveLib, onDelete }（武器庫頁不需要後兩個）
  const blankMode = () => ({ icon: 'mode', name: '', rules: '', RNG: '', STR: '', D: '', AS: '', RL: '-' });
  // 功能列的圖示：▶（看 RNG 判斷射擊／近戰）或直接選射擊、近戰、手榴彈（計分照圖示）
  const MODE_ICONS = { mode: { label: '▶ 箭頭（看 RNG）', icon: 'icons/mode.png' }, ranged: WTYPES.ranged, melee: WTYPES.melee, grenade: WTYPES.grenade };
  // 圖示選單浮在整個畫面上（手機上卡片區是可以左右捲的框，放在框裡會被切掉）
  function floatMenu(menu, btn, close) {
    const r = btn.getBoundingClientRect();
    Object.assign(menu.style, { position: 'fixed', top: '0px', left: '0px', zIndex: 1000, maxHeight: '70vh', overflowY: 'auto' });
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    let left = Math.min(Math.max(8, r.left), vw - mw - 8);
    let top = r.bottom + 2;
    if (top + mh > vh - 8 && r.top - mh - 2 > 8) top = r.top - mh - 2;
    menu.style.left = Math.max(8, left) + 'px';
    menu.style.top = Math.max(8, top) + 'px';
    const onMove = (e) => { if (!menu.contains(e.target)) close(); };
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', close);
    menu._unfloat = () => { window.removeEventListener('scroll', onMove, true); window.removeEventListener('resize', close); };
  }
  function modeIconPicker(m, onPick) {
    const box = el('span', { class: 'icon-pick' });
    const key = MODE_ICONS[m.icon] ? m.icon : 'mode';
    const cur = MODE_ICONS[key];
    const btn = el('button', { type: 'button', title: '選擇這個功能的圖示', 'aria-haspopup': 'listbox', 'aria-label': `功能圖示：${cur.label}` },
      el('img', { class: 'icon' + (key === 'mode' ? ' mode-icon' : ''), src: cur.icon, alt: cur.label }));
    let menu = null;
    const close = () => { if (menu) { if (menu._unfloat) menu._unfloat(); menu.remove(); menu = null; document.removeEventListener('pointerdown', outside); } };
    const outside = (e) => { if (!box.contains(e.target)) close(); };
    btn.addEventListener('click', () => {
      if (menu) return close();
      menu = el('div', { class: 'icon-menu', role: 'listbox' }, Object.entries(MODE_ICONS).map(([k, t]) =>
        el('button', { type: 'button', role: 'option', 'aria-selected': String(k === key), onclick: () => { close(); if (k !== key) { m.icon = k; saveDraft(); onPick(); } } },
          el('img', { class: 'icon', src: t.icon, alt: '' }), t.label)));
      box.append(menu);
      floatMenu(menu, btn, close);
      document.addEventListener('pointerdown', outside);
    });
    box.append(btn);
    return box;
  }
  function weaponRows(w, opts) {
    const type = WTYPES[w.type] ? w.type : 'ranged';
    const ctrl = (extra) => {
      const btns = [...(extra || []), ...(opts.extra || [])];
      if (opts.onSaveLib) btns.push(el('button', { type: 'button', title: '把這把武器存進共用武器庫（依卡片的系列、陣營、子陣營分類）', onclick: opts.onSaveLib }, '存入武器庫'));
      if (opts.onDelete) btns.push(el('button', { type: 'button', title: '刪除這把武器', 'aria-label': '刪除這把武器', onclick: opts.onDelete }, '×'));
      return btns.length ? el('span', { class: 'ctrl' }, btns) : null;
    };
    const numCell = (obj, k, ph, after) => {
      const td = el('td', { class: 'n' }, editable(obj[k], (v) => { obj[k] = v; }, { tag: 'div', ph }));
      if (after) td.append(after);
      return td;
    };
    if (isComposite(w)) {
      const nameRow = el('tr', { class: 'multi-head' },
        el('td', { class: 'row-ctrl-anchor' }, iconPicker(w, opts.rerender), ' ',
          editable(w.name, (v) => { w.name = v; }, { class: 'wname ed-wname', ph: '複合武器名稱 English' }), ' ',
          editable(w.rules, (v) => { w.rules = v; }, { paren: 'list', class: 'wrules', ph: '共用特規（每個模式都算）' })),
        el('td', { class: 'n' }), el('td', { class: 'n' }), el('td', { class: 'n' }), el('td', { class: 'n' }),
        el('td', { class: 'n' }, ctrl([el('button', { type: 'button', title: '多加一種模式（多一列）', onclick: () => { w.modes.push(blankMode()); opts.rerender(); } }, '＋模式')])));
      const rows = w.modes.map((m, mi) => {
        const melee = C.modeType(m) === 'melee';
        const del = w.modes.length > 1
          ? el('span', { class: 'ctrl' }, el('button', { type: 'button', title: '刪除這個模式', 'aria-label': '刪除這個模式', onclick: () => { w.modes.splice(mi, 1); opts.rerender(); } }, '×'))
          : null;
        return el('tr', { class: 'mode' },
          el('td', null, modeIconPicker(m, opts.rerender), ' ',
            editable(m.name, (v) => { m.name = v; }, { class: 'wname', ph: '模式名稱' }), ' ',
            editable(m.rules, (v) => { m.rules = v; }, { paren: 'list', class: 'wrules', ph: '特規' })),
          numCell(m, 'RNG', '24／CC1'), numCell(m, 'STR', melee ? '+6' : '6'), numCell(m, 'D', '1'),
          numCell(m, 'AS', melee ? '+0' : '2'), numCell(m, 'RL', '-', del));
      });
      return [nameRow, ...rows];
    }
    if (type === 'equipment') {
      const nameRow = el('tr', null,
        el('td', { class: 'row-ctrl-anchor' }, iconPicker(w, opts.rerender), ' ',
          editable(w.name, (v) => { w.name = v; }, { class: 'wname ed-wname', ph: '裝備名稱 English' }), ' ',
          editable(w.rules, (v) => { w.rules = v; }, { paren: 'list', class: 'wrules', ph: '特規' })),
        ...['RNG', 'STR', 'D', 'AS'].map(() => el('td', { class: 'n' }, '-')),
        el('td', { class: 'n' }, '-', ctrl()));
      const descRow = el('tr', { class: 'eq-desc' }, el('td', { colspan: '6' },
        editable(w.text, (v) => { w.text = v; }, { paren: 'br', tag: 'div', class: 'eq-text', ph: '裝備說明；分數寫在最後的「」裡（輸出時隱藏）' })));
      return [nameRow, descRow];
    }
    const melee = type === 'multi' ? C.modeType(w) === 'melee' : !isShootType(type);
    const nameCell = el('td', { class: 'row-ctrl-anchor' }, iconPicker(w, opts.rerender), ' ',
      editable(w.name, (v) => { w.name = v; }, { class: 'wname ed-wname', ph: '武器名稱 English' }), ' ',
      editable(w.rules, (v) => { w.rules = v; }, { paren: 'list', class: 'wrules', ph: '武器特規' }));
    const row = el('tr', null, nameCell,
      numCell(w, 'RNG', melee ? 'CC1' : '24'), numCell(w, 'STR', melee ? '+6' : '6'), numCell(w, 'D', '1'),
      numCell(w, 'AS', melee ? '+0' : '2'), numCell(w, 'RL', '-', ctrl()));
    // 有說明的武器（例：西瑟隆聖盾）下面多一列說明
    if (text(w.text)) return [row, el('tr', { class: 'eq-desc' }, el('td', { colspan: '6' },
      editable(w.text, (v) => { w.text = v; }, { paren: 'br', tag: 'div', class: 'eq-text', ph: '武器說明' })))];
    return [row];
  }
  // 近戰 STR 顯示成 合計(+X)
  function meleeStr(s, result) {
    const x = C.num(s);
    const body = result && !isNaN(result.strValue) ? result.strValue : NaN;
    if (isNaN(x) || isNaN(body)) return text(s);
    return `${body + x}(+${x})`;
  }

  // 武器符號下拉清單
  function iconPicker(w, onPick) {
    const box = el('span', { class: 'icon-pick' });
    const cur = WTYPES[w.type] || WTYPES.ranged;
    const btn = el('button', { type: 'button', title: '選擇武器類型', 'aria-haspopup': 'listbox', 'aria-label': `武器類型：${cur.label}` },
      el('img', { class: 'icon', src: cur.icon, alt: cur.label }));
    let menu = null;
    const close = () => { if (menu) { if (menu._unfloat) menu._unfloat(); menu.remove(); menu = null; document.removeEventListener('pointerdown', outside); } };
    const outside = (e) => { if (!box.contains(e.target)) close(); };
    btn.addEventListener('click', () => {
      if (menu) return close();
      menu = el('div', { class: 'icon-menu', role: 'listbox' }, Object.entries(WTYPES).filter(([k]) => !(k === 'equipment' && isComposite(w))).map(([k, t]) =>
        el('button', { type: 'button', role: 'option', 'aria-selected': String(k === w.type), onclick: () => { close(); if (switchType(w, k)) onPick(); } },
          el('img', { class: 'icon', src: t.icon, alt: '' }), t.label)),
        el('div', { class: 'icon-menu-sep', role: 'separator' }),
        el('button', { type: 'button', class: 'icon-menu-extra', onclick: () => { close(); if (setModeCount(w)) onPick(); } },
          isComposite(w) ? `複合武器：改功能數（目前 ${w.modes.length}）…` : '複合武器：設定幾種功能…'),
        isComposite(w) ? el('button', { type: 'button', class: 'icon-menu-extra', onclick: () => { close(); if (makeSingle(w)) onPick(); } }, '改回單一武器') : null);
      box.append(menu);
      floatMenu(menu, btn, close);
      document.addEventListener('pointerdown', outside);
    });
    box.append(btn);
    return box;
  }
  // 複合武器：問有幾種功能，照數字生成（名稱一列＋每個功能一列；2 種功能＝共 3 列）。已經是複合武器就是改列數
  function setModeCount(w) {
    if (w.type === 'equipment') { alert('特殊裝備不能設成複合武器，先把圖示換成射擊或近戰。'); return false; }
    const cur = isComposite(w) ? w.modes.length : 2;
    const ans = prompt('這把武器有幾種功能（攻擊模式）？', String(cur));
    if (ans == null) return false;
    const n = parseInt(String(ans).trim(), 10);
    if (!(n >= 1 && n <= 8)) { alert('請填 1 到 8 的數字'); return false; }
    if (!isComposite(w)) {
      w.modes = Array.from({ length: n }, blankMode);
      ['rules', 'RNG', 'STR', 'D', 'AS'].forEach((k) => { w[k] = ''; });
      w.RL = '-';
    } else if (n > w.modes.length) {
      while (w.modes.length < n) w.modes.push(blankMode());
    } else if (n < w.modes.length) {
      const drop = w.modes.slice(n);
      const filled = drop.some((m) => text(m.name) || text(m.STR) || text(m.RNG));
      if (filled && !confirm(`會刪掉最後 ${drop.length} 列已經填過的功能，確定嗎？`)) return false;
      w.modes = w.modes.slice(0, n);
    } else return false;
    saveDraft();
    return true;
  }
  function makeSingle(w) {
    const filled = (w.modes || []).some((m) => text(m.name) || text(m.STR) || text(m.RNG));
    if (filled && !confirm('改回單一武器會刪掉所有功能列，確定嗎？')) return false;
    delete w.modes;
    Object.assign(w, blankWeapon(w.type === 'multi' ? 'ranged' : w.type), { name: w.name });
    saveDraft();
    return true;
  }
  function switchType(w, type) {
    if (w.type === type) return false;
    // 複合武器：圖示自己選，只換圖示，功能列不動
    if (isComposite(w)) { w.type = type; saveDraft(); return true; }
    // 特殊裝備：數值都是 -，下面一列寫說明（分數寫在說明最後的「」裡）
    if (type === 'equipment') {
      ['RNG', 'STR', 'D', 'AS', 'RL'].forEach((k) => { w[k] = '-'; });
      if (w.text == null) w.text = '';
      w.type = type; saveDraft(); return true;
    }
    if (w.type === 'equipment') {
      const keep = { name: w.name, rules: w.rules };
      delete w.text;
      Object.assign(w, blankWeapon(type), keep);
      saveDraft(); return true;
    }
    const wasRanged = isShootType(w.type);
    w.type = type;
    if (isShootType(type)) {
      if (/^CC/i.test(w.RNG)) w.RNG = '';
      if (/^\+/.test(w.STR)) w.STR = '';
      if (/^[+\-×x*]/.test(w.AS)) w.AS = '';
    } else if (wasRanged) {
      w.RNG = 'CC1';
      if (w.STR && !/^\+/.test(w.STR)) w.STR = '';
      w.AS = '+0';
      w.RL = '-';
    }
    saveDraft();
    return true;
  }

  // ---------- 結果 ----------
  function renderBreakdown(res) {
    const box = document.getElementById('breakdown');
    box.replaceChildren();
    box.append(el('h3', null, `算分過程 — 總分 ${res.total}pts`));
    if (res.warnings.length) box.append(el('div', { class: 'warn' }, el('b', null, `要確認的地方（${res.warnings.length}）`), el('ul', null, res.warnings.map((w) => el('li', null, w)))));
    const t = el('table');
    res.steps.forEach((s) => t.append(el('tr', { class: s.label === '總分' ? 'total' : null },
      el('td', null, s.label), el('td', { class: 'c' }, s.calc), el('td', { class: 'v' }, String(s.value)))));
    box.append(t);
    if (res.notes.length) box.append(el('div', { class: 'notes' }, el('ul', null, res.notes.map((n) => el('li', null, n)))));
  }


  // ---------- 第 4 層分類 ----------
  // 單位：類別（HQ、戰線、菁英…）所有系列共用一份；武器：武器種類（爆彈、電漿…）每個子陣營各自一份。
  // 清單存在 repo 根目錄的 categories.json，順序就是玩家端排列的順序；可新增、改名、刪除、調順序。
  const CAT_PATH = 'categories.json';
  const CAT_DEFAULT = { units: ['HQ', '戰線', '菁英', '快攻', '重火力', '專用運輸', '飛行器', '領主級', '工事'], weapons: {} };
  let cats = null;
  async function loadCats() {
    let c = null;
    try { c = await R.loadUnit(CAT_PATH); } catch (e) { // 讀 repo 不行（例如次數用完）就讀網站上發布的
      try { const r = await fetch(CAT_PATH, { cache: 'no-cache' }); if (r.ok) c = await r.json(); } catch (e2) { /* 用預設 */ }
    }
    c = c || JSON.parse(JSON.stringify(CAT_DEFAULT));
    cats = { units: Array.isArray(c.units) ? c.units : [], weapons: c.weapons && typeof c.weapons === 'object' ? c.weapons : {} };
    return cats;
  }
  const subKey = (s, f, sf) => [s, f, sf].map(text).join('/');
  const unitCats = () => (cats ? cats.units : CAT_DEFAULT.units);
  // 武器種類清單＝categories.json 裡的＋已存武器實際用到的（下面清單有的，上面一定有）
  const weaponCats = (s, f, sf) => {
    const key = subKey(s, f, sf);
    const base = (cats && cats.weapons[key]) || [];
    const used = (libItems || []).filter((x) => x.category && subKey(x.series, x.faction, x.subfaction) === key).map((x) => x.category);
    return [...base, ...[...new Set(used)].filter((c) => !base.includes(c)).sort((a, b) => a.localeCompare(b, 'zh-Hant'))];
  };
  // 依清單順序排（不在清單的排後面，照筆畫）
  const catOrder = (list) => (a, b) => {
    const i = list.indexOf(a), j = list.indexOf(b);
    if (i >= 0 && j >= 0) return i - j;
    if (i >= 0) return -1;
    if (j >= 0) return 1;
    return a.localeCompare(b, 'zh-Hant');
  };
  async function saveCats(message) {
    if (!(await pageIsCurrent())) throw new Error(STALE_MSG);
    await R.saveFile(CAT_PATH, cats, message);
  }
  // 類別下拉：清單＋「新增…」「管理清單…」
  // getList()：目前的清單；setList(list)：寫回 cats；cur：目前選的；onSet(v)：選了之後
  function fillCatSelect(sel, opt) {
    const list = opt.getList();
    const cur = text(opt.cur);
    const items = [el('option', { value: '' }, opt.disabledMsg || '（請選）'), ...list.map((c) => el('option', { value: c }, c))];
    if (cur && !list.includes(cur)) items.push(el('option', { value: cur }, `${cur}（不在清單）`));
    if (!opt.disabledMsg) items.push(el('option', { value: '__add' }, '＋ 新增…'), el('option', { value: '__manage' }, '管理清單（改名、刪除、排序）…'));
    sel.replaceChildren(...items);
    sel.disabled = !!opt.disabledMsg;
    sel.value = cur;
    sel.onchange = async () => {
      const v = sel.value;
      if (v === '__add') {
        sel.value = cur;
        const name = await addCat(opt);
        if (name) { opt.onSet(name); fillCatSelect(sel, Object.assign({}, opt, { cur: name })); }
      } else if (v === '__manage') {
        sel.value = cur;
        openCatDialog(opt, () => fillCatSelect(sel, Object.assign({}, opt, { cur: opt.getCur ? opt.getCur() : cur })));
      } else opt.onSet(v);
    };
  }
  async function addCat(opt, preset) {
    const name = text(preset != null ? preset : prompt(`新增${opt.what}名稱：`, ''));
    if (!name) return null;
    const list = opt.getList().slice();
    if (!list.includes(name)) {
      list.push(name);
      opt.setList(list);
      try { await saveCats(`${opt.what}清單：新增「${name}」（${opt.scope}）`); }
      catch (e) { alert(`清單沒存進 repo：${e.message}\n（這次還是可以先選它）`); }
    }
    return name;
  }
  const cdlg = document.getElementById('dlg-cats');
  function openCatDialog(opt, after) {
    let work = opt.getList().slice();
    const st = document.getElementById('cats-status');
    const draw = () => {
      document.getElementById('cats-title').textContent = `管理${opt.what}清單`;
      document.getElementById('cats-scope').textContent = opt.scope;
      const ul = document.getElementById('cats-list');
      ul.replaceChildren(...work.map((c, i) => el('li', null,
        (() => { const inp = el('input', { value: c, 'aria-label': `${opt.what} ${i + 1}` }); inp.addEventListener('input', () => { work[i] = inp.value; }); return inp; })(),
        el('button', { type: 'button', title: '往上', 'aria-label': '往上', disabled: i === 0, onclick: () => { [work[i - 1], work[i]] = [work[i], work[i - 1]]; draw(); } }, '↑'),
        el('button', { type: 'button', title: '往下', 'aria-label': '往下', disabled: i === work.length - 1, onclick: () => { [work[i + 1], work[i]] = [work[i], work[i + 1]]; draw(); } }, '↓'),
        el('button', { type: 'button', title: '刪除', 'aria-label': `刪除 ${c}`, onclick: () => { work.splice(i, 1); draw(); } }, '×'))));
    };
    document.getElementById('cats-add').onclick = () => { work.push(''); draw(); const ins = document.querySelectorAll('#cats-list input'); ins[ins.length - 1].focus(); };
    document.getElementById('cats-save').onclick = async () => {
      const clean = [...new Set(work.map(text).filter(Boolean))];
      st.textContent = '保存中…'; st.className = 'dlg-status';
      const before = opt.getList().slice();
      opt.setList(clean);
      try {
        await saveCats(`${opt.what}清單更新（${opt.scope}）`);
        work = clean.slice(); draw();
        st.textContent = '已保存。'; st.className = 'dlg-status ok';
        after && after();
      } catch (e) {
        opt.setList(before);
        st.textContent = `保存失敗：${e.message}`; st.className = 'dlg-status err';
        if (e.status === 0 || e.status === 401 || e.status === 403) openSettings();
      }
    };
    st.textContent = ''; st.className = 'dlg-status';
    draw();
    if (!cdlg.open) cdlg.showModal();
  }
  document.getElementById('cats-close').addEventListener('click', () => cdlg.close());
  // 單位卡片上方的「類別」
  const unitCatOpt = () => ({
    what: '類別', scope: '所有系列共用', cur: state.category,
    getCur: () => state.category,
    getList: unitCats, setList: (l) => { cats.units = l; },
    onSet: (v) => { state.category = v; saveDraft(); },
  });
  // 武器的「武器種類」：跟著系列／陣營／子陣營
  function weaponCatOpt(s, f, sf, cur, onSet, getCur) {
    const ok = text(s) && text(f) && text(sf);
    return {
      what: '武器種類', scope: `只用在 ${[s, f, sf].map(text).join(' › ')}`, cur,
      getCur, onSet,
      disabledMsg: ok ? '' : '（先填系列、陣營、子陣營）',
      getList: () => weaponCats(s, f, sf),
      setList: (l) => { cats.weapons[subKey(s, f, sf)] = l; },
    };
  }

  // ---------- 畫面切換 ----------
  const views = ['edit', 'result', 'list', 'weapons', 'keywords', 'rules', 'quickref', 'spells'];
  function show(v) { views.forEach((x) => { document.getElementById('view-' + x).hidden = x !== v; }); window.scrollTo(0, 0); }

  // OC 邊填邊算（只更新 OC 那格，不重畫整張卡）
  function refreshOC() {
    try { C.applyOC(state); } catch (e) { return; }
    document.querySelectorAll('#card-edit .oc-auto').forEach((n) => { n.textContent = text(state.profiles[0].stats.OC) || '–'; });
  }
  function rerender() {
    const host = document.getElementById('card-edit');
    host.replaceChildren(renderCard(state, 'edit'));
    document.getElementById('in-kind').value = state.kind || '';
    document.getElementById('in-series').value = state.series || '';
    document.getElementById('in-faction').value = state.faction || '';
    document.getElementById('in-subfaction').value = state.subfaction || '';
    fillCatSelect(document.getElementById('in-category'), unitCatOpt());
    renderEditMode();
    saveDraft();
  }
  // 現在是在改舊單位、還是新單位（複製來的）
  function renderEditMode() {
    const box = document.getElementById('edit-mode');
    const old = state.savedPath, from = state.copiedFrom;
    box.hidden = !old && !from;
    box.classList.toggle('is-copy', !old && !!from);
    box.replaceChildren(...(old ? [el('span', null, `正在修改已存單位：${old}`), el('button', { type: 'button', class: 'mini', onclick: copyAsNew }, '複製成新單位')]
      : from ? [el('span', null, `新單位（複製自 ${from}）：保存會另存一個，原本的單位不會動`)] : []));
  }
  const COPY_TAG = '（複製）';
  // 把目前的資料卡變成新單位：不再連到舊檔，保存時另存
  function copyAsNew() {
    const from = state.savedPath;
    if (!from) return;
    state = normalize(JSON.parse(JSON.stringify(state)));
    state.savedPath = null;
    state.copiedFrom = from;
    if (!text(state.name).endsWith(COPY_TAG)) state.name = text(state.name) + COPY_TAG;
    rerender(); show('edit');
  }

  // 選項加價用的武器庫（單位卡上沒有的武器到這裡查）；讀不到就只用卡上的
  let optLibItems = null;
  async function optLib() {
    if (!optLibItems) {
      try { optLibItems = (await R.loadBundle('weapons', 'weapons.json', false)).filter((x) => x && x.path && x.data).map(libItem); } catch (e) { return []; }
    }
    return optLibItems;
  }
  function noteOptions(ch) {
    if (ch.length) lastResult.notes.push(`選項加價自動改成算出來的分數：${ch.map((x) => `${text(x.text).split(/[：:]/)[0]} ${text(x.from) || '（空白）'} → ${x.to}`).join('；')}`);
    if (ch.kept.length) lastResult.notes.push(`這些選項算不出來，保留你填的分數：${ch.kept.map((o) => `${text(o.text).split(/[：:]/)[0]} ${text(o.pts) || '（空白）'}`).join('；')}`);
  }

  async function confirmScore() {
    await ensureKwdb();
    const kw = C.splitList(state.profiles[0] && state.profiles[0].keywords);
    if (!text(state.faction) && kw[0]) state.faction = kw[0];
    C.parenCard(state); // 特規數字統一用括號：龐大3 → 龐大(3)
    lastResult = C.scoreUnit(state);
    C.applyOC(state, lastResult);
    noteOptions(C.syncOptionPts(state, lastResult, await optLib()));
    document.getElementById('card-result').replaceChildren(window.TaktikCard.render(state, lastResult));
    renderBreakdown(lastResult);
    const msg = document.getElementById('save-msg'); msg.textContent = ''; msg.className = 'save-msg';
    show('result');
  }

  async function save() {
    const msg = document.getElementById('save-msg');
    if (!text(state.name)) { msg.textContent = '單位名稱是空的，回上頁填好再保存。'; msg.className = 'save-msg err'; return; }
    if (text(state.name).endsWith(COPY_TAG)) { msg.textContent = `單位名稱還有「${COPY_TAG}」，回上頁改成新單位的名稱再保存。`; msg.className = 'save-msg err'; return; }
    // 一定要照分類存：units/<系列>/<陣營>/<子陣營>/<類別>/
    if (!text(state.series) || !text(state.faction) || !text(state.category)) {
      msg.textContent = '系列、陣營、類別都要填，才能照分類保存（子陣營沒有的話可以空白）。請回上頁填卡片上方的欄位。'; msg.className = 'save-msg err'; return;
    }
    if (!(await pageIsCurrent())) { saveDraft(); msg.textContent = STALE_MSG; msg.className = 'save-msg err'; return; }
    C.syncOptionPts(state, lastResult, await optLib()); // 選項加價一律用算出來的，不管欄位填什麼
    const payload = { ...state, result: { total: lastResult.total, steps: lastResult.steps, warnings: lastResult.warnings }, savedAt: new Date().toISOString() };
    delete payload.savedPath; delete payload.copiedFrom;
    const path = R.unitPath(state);
    const btn = document.getElementById('btn-save');
    btn.disabled = true;
    msg.textContent = '保存中…'; msg.className = 'save-msg';
    try {
      // 新單位（或改了分類／名稱）要存的位置已經有別的單位 → 先問，免得蓋掉
      if (path !== state.savedPath) {
        let taken = true;
        try { await R.loadUnit(path); } catch (e) { if (e.status !== 404) throw e; taken = false; }
        if (taken && !confirm(`${path} 已經有單位了，保存會蓋掉它。確定要蓋掉？`)) { msg.textContent = '沒有保存：同一個分類已經有同名單位，回上頁改名稱或分類。'; msg.className = 'save-msg err'; return; }
      }
      const res = await R.saveUnit(path, payload, `${res0(state)}：${text(state.name)} ${lastResult.total}pts`);
      // 改了分類或名稱 → 新路徑存好後把舊檔刪掉（等於搬家；舊檔還留在 git 歷史）
      const oldPath = state.savedPath;
      let moved = '';
      if (oldPath && oldPath !== path) {
        try { if (await R.deleteFile(oldPath, `搬移單位：${oldPath} → ${path}`)) moved = `（舊位置 ${oldPath} 已移除）`; }
        catch (e) { moved = `（舊位置 ${oldPath} 沒刪掉：${e.message}，請手動處理）`; }
      }
      state.savedPath = path; delete state.copiedFrom;
      knownKeys = null;
      saveDraft();
      msg.replaceChildren(`已${res.created ? '新增' : '更新'}到 repo：${path}${moved} `,
        res.commitUrl ? el('a', { href: res.commitUrl, target: '_blank', rel: 'noopener' }, '看這次 commit') : '');
      msg.className = 'save-msg ok';
    } catch (e) {
      msg.textContent = `保存失敗：${e.message}`; msg.className = 'save-msg err';
      if (e.status === 0 || e.status === 401 || e.status === 403) openSettings();
    } finally { btn.disabled = false; }
  }
  const res0 = (s) => (s.savedPath ? '更新單位' : '新增單位');

  // 已存單位：可搜尋（名稱、系列、陣營、子陣營），點名稱就打開重新編輯
  let unitFilesCache = [];
  let unitTreeRoot = null;
  function renderUnitTree() {
    const host = document.getElementById('unit-tree-inner');
    if (!host) return;
    const q = document.getElementById('unit-q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const root = { dirs: {}, units: [] };
    unitFilesCache.forEach((f) => {
      const segs = f.path.replace(/^units\//, '').replace(/\.json$/, '').split('/');
      const hay = segs.join(' ').toLowerCase();
      if (!q.every((t) => hay.includes(t))) return;
      const name = segs.pop();
      let node = root;
      segs.forEach((g) => { node = node.dirs[g] = node.dirs[g] || { dirs: {}, units: [] }; });
      node.units.push({ name, path: f.path });
    });
    const build = (node) => {
      const out = [];
      Object.keys(node.dirs).sort(catOrder(unitCats())).forEach((g) => {
        out.push(el('details', { open: true }, el('summary', null, g), build(node.dirs[g])));
      });
      node.units.sort((x, y) => x.name.localeCompare(y.name, 'zh-Hant')).forEach((u) =>
        out.push(el('div', { class: 'unit-line' },
          el('button', { type: 'button', class: 'unit', onclick: () => loadUnit(u.path) }, u.name),
          el('button', { type: 'button', class: 'mini', onclick: () => loadUnit(u.path) }, '編輯'),
          el('button', { type: 'button', class: 'mini', title: '用這個單位的內容開一張新的，原本的不會動', onclick: () => loadUnit(u.path, true) }, '複製成新單位'))));
      return out;
    };
    const kids = build(root);
    host.replaceChildren(...(kids.length ? kids : [el('p', { class: 'empty' }, '找不到符合的單位。')]));
  }
  document.getElementById('unit-q').addEventListener('input', renderUnitTree);

  async function showList() {
    show('list');
    const box = document.getElementById('unit-tree');
    box.replaceChildren(el('p', { class: 'empty' }, '讀取中…'));
    try {
      const files = unitFilesCache = await R.listUnitFiles();
      unitTreeRoot = null;
      box.replaceChildren();
      const { owner, repo, branch } = R.getConfig();
      box.append(el('p', { class: 'empty' }, `來源：github.com/${owner}/${repo}（${branch}）的 units/`));
      if (!files.length) { box.append(el('p', { class: 'empty' }, '還沒有保存的單位。')); return; }
      box.append(el('div', { class: 'tree', id: 'unit-tree-inner' }));
      renderUnitTree();
    } catch (e) {
      box.replaceChildren(el('p', { class: 'empty' }, `讀不到 repo 的單位：${e.message}`));
    }
  }
  async function loadUnit(path, asCopy) {
    let data;
    try { data = await R.loadUnit(path); } catch (e) { alert(`讀取失敗：${e.message}`); return; }
    delete data.result; delete data.savedAt;
    state = normalize(Object.assign(data, { savedPath: path }));
    if (asCopy) return copyAsNew();
    rerender(); show('edit');
  }

  // ---------- 草稿（只是本機方便，正式資料以保存為準） ----------
  function saveDraft() { refreshOC(); if (!booted) return; try { localStorage.setItem(DRAFT_KEY, JSON.stringify(state)); } catch (e) { /* 無痕或封鎖時略過 */ } }
  function loadDraft() { try { const s = localStorage.getItem(DRAFT_KEY); return s ? normalize(JSON.parse(s.replace(/"faction":"星際戰士"/g, '"faction":"阿斯塔特"'))) : null; } catch (e) { return null; } }

  // ---------- 共用武器庫 ----------
  // weapons/<系列>/<陣營>/<武器名稱>.json；近戰 STR 一律存成 +X，放到單位上會自動顯示成 合計(+X)
  const WEAPON_FIELDS = ['type', 'name', 'rules', 'RNG', 'STR', 'D', 'AS', 'RL'];
  // 複製武器資料（含複合武器的各模式）；forSave=true 時近戰 STR 統一存成 +X
  function copyWeapon(src, forSave) {
    const w = {};
    WEAPON_FIELDS.forEach((k) => { w[k] = src[k] == null ? '' : String(src[k]); });
    if (!WTYPES[w.type]) w.type = 'ranged';
    if (w.type === 'equipment') { w.text = String(src.text || ''); return w; }
    const plusX = (o, melee) => { if (forSave && melee) { const x = C.meleeX(o.STR); if (!isNaN(x)) o.STR = `+${x}`; } };
    if (isComposite(src)) {
      w.modes = (src.modes || []).map((m) => {
        const o = {};
        ['icon', 'name', 'rules', 'RNG', 'STR', 'D', 'AS', 'RL'].forEach((k) => { o[k] = m[k] == null ? '' : String(m[k]); });
        if (!o.icon) o.icon = 'mode';
        plusX(o, C.modeType(o) === 'melee');
        return o;
      });
    } else plusX(w, !isShootType(w.type));
    return w;
  }
  // 武器庫清單上的數值摘要
  // 武器庫清單上顯示這把武器（裝備）的分數
  function weaponPts(w) {
    let r;
    try { r = C.weaponScore(w); } catch (e) { r = { score: NaN, warnings: [String(e.message)] }; }
    const ok = r && !isNaN(r.score);
    return el('span', { class: 'wl-pts' + (r.warnings.length ? ' warn' : ''), title: r.warnings.join('\n') || '' },
      ok ? `${r.score}pts` : '—pts', r.warnings.length ? ' ⚠' : '');
  }
  function weaponSummary(w) {
    if (w.type === 'equipment') return `特殊裝備：${C.parseAbility({ text: w.text }).text || '（沒有說明）'}`;
    if (isComposite(w)) return `複合武器・${w.modes.length} 種功能：${(w.modes || []).map((m) => text(m.name) || '（未命名）').join('、')}`;
    return `RNG ${text(w.RNG) || '-'}　STR ${text(w.STR) || '-'}　D ${text(w.D) || '-'}　AS ${text(w.AS) || '-'}　RL ${text(w.RL) || '-'}`;
  }
  const libMsg = (t, cls) => { const m = document.getElementById('wlib-msg'); if (m) { m.textContent = t; m.className = 'wlib-msg ' + (cls || ''); } };
  async function saveWeaponToLib(w) {
    if (!text(w.name)) { libMsg('武器名稱是空的，不能存入武器庫', 'err'); return; }
    C.parenWeapon(w);
    if (!text(state.series) || !text(state.faction)) { libMsg('要先填卡片上方的「系列」「陣營」（子陣營沒有可以空白），武器才知道存在哪個分類', 'err'); return; }
    if (!(await pageIsCurrent())) { saveDraft(); libMsg(STALE_MSG, 'err'); return; }
    if (!cats) await loadCats();
    const category = await pickWeaponCat(state.series, state.faction, state.subfaction);
    if (!category) return;
    const path = R.weaponPath(state.series, state.faction, state.subfaction, category, w.name);
    if (!confirm(`存入共用武器庫：\n${path}\n\n同名的武器會被覆蓋。`)) return;
    const item = copyWeapon(w, true);
    Object.assign(item, { series: text(state.series), faction: text(state.faction), subfaction: text(state.subfaction), category, savedAt: new Date().toISOString() });
    libMsg('存入中…');
    try {
      const res = await R.saveFile(path, item, `武器庫：${text(w.name)}（${item.series}／${item.faction}／${item.subfaction}）`);
      libItems = null; // 下次開啟重新讀
      knownKeys = null;
      libMsg(`已${res.created ? '存入' : '更新'}武器庫：${item.series} › ${item.faction} › ${item.subfaction} › ${category} › ${text(w.name)}`, 'ok');
    } catch (e) {
      libMsg(`存入失敗：${e.message}`, 'err');
      if (e.status === 0 || e.status === 401 || e.status === 403) openSettings();
    }
  }

  // 存入武器庫時選武器種類（這個子陣營自己的清單）；直接打新名稱會加進清單
  async function pickWeaponCat(s, f, sf) {
    const list = weaponCats(s, f, sf);
    const ans = prompt(`這把武器放在哪個武器種類？（${[s, f, sf].map(text).join(' › ')}）\n`
      + (list.length ? list.map((c, i) => `${i + 1}. ${c}`).join('\n') : '（這個子陣營還沒有武器種類）')
      + '\n\n填編號；或直接打新的種類名稱（會加進這個子陣營的清單）', '');
    const t = text(ans);
    if (!t) return null;
    if (/^\d+$/.test(t)) { const c = list[parseInt(t, 10) - 1]; if (!c) alert('沒有這個編號'); return c || null; }
    return addCat(weaponCatOpt(s, f, sf), t);
  }

  const wdlg = document.getElementById('dlg-weapons');
  let libItems = null; // [{ path, series, faction, subfaction, w }]
  function libItem(x) {
    const segs = x.path.replace(/^weapons\//, '').replace(/\.json$/, '').split('/');
    segs.pop(); // 檔名
    return { path: x.path, series: x.data.series || segs[0] || '', faction: x.data.faction || segs[1] || '', subfaction: x.data.subfaction != null ? x.data.subfaction : (segs[2] || ''), category: x.data.category || (segs.length > 3 ? segs[3] : ''), w: x.data };
  }
  async function loadLib(includeRepo, statusId) {
    const st = document.getElementById(statusId || 'wlib-status');
    st.textContent = '讀取武器庫…'; st.className = 'dlg-status';
    try {
      const raw = await R.loadBundle('weapons', 'weapons.json', includeRepo);
      libItems = raw.filter((x) => x && x.path && x.data).map(libItem);
      st.textContent = libItems.length ? '' : '武器庫是空的。在武器那一列按「存入武器庫」就會加進來。';
    } catch (e) {
      libItems = [];
      st.textContent = `讀不到武器庫：${e.message}`; st.className = 'dlg-status err';
    }
  }
  // 篩選條件：開啟時預設是卡片的系列、陣營，之後由使用者自己選
  let libSeries = '', libFaction = '', libSub = '', libCat = '';
  // 武器排序：同一個子陣營照武器種類清單順序，再照名稱
  const sortWeapons = (a, b) => [a.series, a.faction, a.subfaction].join('/').localeCompare([b.series, b.faction, b.subfaction].join('/'), 'zh-Hant')
    || catOrder(weaponCats(a.series, a.faction, a.subfaction))(a.category, b.category)
    || text(a.w.name).localeCompare(text(b.w.name), 'zh-Hant');
  const catsIn = (xs) => { const l = [...new Set(xs.map((x) => x.category).filter(Boolean))]; const k = xs[0]; return k ? l.sort(catOrder(weaponCats(k.series, k.faction, k.subfaction))) : l; };
  function fillSelect(sel, values, cur) {
    sel.replaceChildren(el('option', { value: '' }, '全部'), ...values.map((v) => el('option', { value: v }, v)));
    sel.value = values.includes(cur) ? cur : '';
    return sel.value;
  }
  function renderLib() {
    const sSel = document.getElementById('wlib-series');
    const fSel = document.getElementById('wlib-faction');
    const q = document.getElementById('wlib-q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const items = libItems || [];
    const uniq = (a) => [...new Set(a)].sort((x, y) => x.localeCompare(y, 'zh-Hant'));
    libSeries = fillSelect(sSel, uniq(items.map((x) => x.series).filter(Boolean)), libSeries);
    const inSeries = items.filter((x) => !libSeries || x.series === libSeries);
    libFaction = fillSelect(fSel, uniq(inSeries.map((x) => x.faction).filter(Boolean)), libFaction);
    const inFaction = inSeries.filter((x) => !libFaction || x.faction === libFaction);
    libSub = fillSelect(document.getElementById('wlib-sub'), uniq(inFaction.map((x) => x.subfaction).filter(Boolean)), libSub);
    const inSub = inFaction.filter((x) => !libSub || x.subfaction === libSub);
    libCat = fillSelect(document.getElementById('wlib-cat'), libSub ? catsIn(inSub) : [], libCat);
    const hits = inSub.filter((x) => !libCat || x.category === libCat)
      .filter((x) => q.every((t) => `${x.w.name} ${x.w.rules}`.toLowerCase().includes(t)))
      .sort(sortWeapons);
    const list = document.getElementById('wlib-list');
    list.replaceChildren();
    if (items.length && !hits.length) list.append(el('li', { class: 'empty' }, '沒有符合的武器'));
    hits.forEach((x) => {
      const t = WTYPES[x.w.type] ? x.w.type : 'ranged';
      list.append(el('li', null,
        el('img', { class: 'icon', src: WTYPES[t].icon, alt: WTYPES[t].label }),
        el('div', { class: 'wl-main' },
          el('div', { class: 'wl-name' }, text(x.w.name), ' ', el('span', { class: 'wl-rules' }, C.clean(x.w.rules))),
          el('div', { class: 'wl-stats' }, weaponSummary(x.w), ' ', weaponPts(x.w)),
          el('div', { class: 'wl-where' }, [x.series, x.faction, x.subfaction, x.category].filter(Boolean).join(' › '))),
        el('div', { class: 'wl-btns' },
          el('button', { type: 'button', onclick: () => { wdlg.close(); openWeaponEditor(x); } }, '編輯'),
          el('button', { type: 'button', class: 'primary', onclick: () => addFromLib(x) }, '加入'))));
    });
  }
  function addFromLib(x) {
    const w = copyWeapon(x.w, false);
    // 空白的那一列（剛開的新卡片）直接換掉
    const blank = state.weapons.findIndex((v) => !text(v.name) && !text(v.STR) && !text(v.RNG));
    if (blank >= 0) state.weapons.splice(blank, 1, w); else state.weapons.push(w);
    rerender();
    const st = document.getElementById('wlib-status');
    st.textContent = `已加入「${text(w.name)}」，可以繼續選，或按關閉。`; st.className = 'dlg-status ok';
  }
  async function openWeaponLib() {
    if (!wdlg.open) wdlg.showModal();
    libSeries = text(state.series); libFaction = text(state.faction); libSub = ''; libCat = '';
    if (!cats) await loadCats();
    if (!libItems) await loadLib(false);
    renderLib();
  }
  document.getElementById('wlib-series').addEventListener('change', (e) => { libSeries = e.target.value; libFaction = ''; libSub = ''; libCat = ''; renderLib(); });
  document.getElementById('wlib-faction').addEventListener('change', (e) => { libFaction = e.target.value; libSub = ''; libCat = ''; renderLib(); });
  document.getElementById('wlib-sub').addEventListener('change', (e) => { libSub = e.target.value; libCat = ''; renderLib(); });
  document.getElementById('wlib-cat').addEventListener('change', (e) => { libCat = e.target.value; renderLib(); });
  document.getElementById('wlib-q').addEventListener('input', renderLib);
  document.getElementById('wlib-close').addEventListener('click', () => wdlg.close());
  document.getElementById('wlib-reload').addEventListener('click', async () => { await loadLib(true); renderLib(); });

  // ---------- 共用武器庫：編輯頁 ----------
  // 格式和資料卡的武器列一樣；保存到 weapons/<系列>/<陣營>/<武器名稱>.json
  let wstate = null; // { series, faction, subfaction, category, w, editingPath }
  const blankWState = () => ({ series: '', faction: '', subfaction: '', category: '', w: blankWeapon('ranged'), editingPath: null });
  // 系列／陣營／子陣營輸入框的候選名稱（已存武器＋清單裡有的），避免打錯字（例：錘／鎚）就對不上
  function fillWDatalists() {
    const keys = [...(libItems || []).map((x) => [x.series, x.faction, x.subfaction]),
      ...Object.keys((cats && cats.weapons) || {}).map((k) => k.split('/'))].map((a) => a.map(text));
    const put = (id, vals) => { const dl = document.getElementById(id); if (dl) dl.replaceChildren(...[...new Set(vals.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hant')).map((v) => el('option', { value: v }))); };
    put('dl-w-series', keys.map((k) => k[0]));
    put('dl-w-faction', keys.filter((k) => !text(wstate.series) || k[0] === text(wstate.series)).map((k) => k[1]));
    put('dl-w-sub', keys.filter((k) => (!text(wstate.series) || k[0] === text(wstate.series)) && (!text(wstate.faction) || k[1] === text(wstate.faction))).map((k) => k[2]));
  }
  function renderWCat() {
    if (!wstate) return;
    fillWDatalists();
    fillCatSelect(document.getElementById('w-cat'), weaponCatOpt(wstate.series, wstate.faction, wstate.subfaction, wstate.category,
      (v) => { wstate.category = v; }, () => wstate.category));
  }
  function renderWeaponEditor() {
    const w = wstate.w;
    document.getElementById('w-series').value = wstate.series || '';
    document.getElementById('w-faction').value = wstate.faction || '';
    document.getElementById('w-sub').value = wstate.subfaction || '';
    renderWCat();
    document.getElementById('w-title').textContent = wstate.editingPath ? `共用武器庫：編輯 ${wstate.editingPath}` : '共用武器庫：新增武器';
    const card = el('div', { class: 'card' }, el('table', { class: 'wg' },
      el('colgroup', null, ['name', 'rng', 'str', 'd', 'as', 'rl'].map((c) => el('col', { class: 'c-' + c }))),
      el('tr', { class: 'h' }, el('td', null, 'WARGEARS'), ['RNG(”)', 'STR', 'D', 'AS', 'RL'].map((h) => el('td', { class: 'n' }, h))),
      ...weaponRows(w, { rerender: renderWeaponEditor })));
    document.getElementById('w-edit').replaceChildren(card);
  }
  function openWeaponEditor(item) {
    if (item) {
      wstate = { series: item.series, faction: item.faction, subfaction: item.subfaction, category: item.category || '', w: copyWeapon(item.w, false), editingPath: item.path };
    } else if (!wstate) wstate = blankWState();
    const msg = document.getElementById('w-msg'); msg.textContent = ''; msg.className = 'save-msg';
    renderWeaponEditor();
    show('weapons');
    if (!cats) loadCats().then(renderWCat);
    if (!libItems) loadLib(false, 'wl-status').then(renderWList); else renderWList();
  }
  async function saveWeaponEditor() {
    const msg = document.getElementById('w-msg');
    const w = wstate.w;
    const fail = (t) => { msg.textContent = t; msg.className = 'save-msg err'; };
    if (!text(w.name)) return fail('武器名稱是空的。');
    if (!text(wstate.series) || !text(wstate.faction) || !text(wstate.category)) return fail('系列、陣營、武器種類都要填（子陣營沒有可以空白）。');
    if (!(await pageIsCurrent())) return fail(STALE_MSG.replace('；你填的內容已存成草稿，重新整理後按上方「繼續上次草稿」就會回來', '（武器欄位要重新填）'));
    C.parenWeapon(w);
    const path = R.weaponPath(wstate.series, wstate.faction, wstate.subfaction, wstate.category, w.name);
    const item = copyWeapon(w, true);
    Object.assign(item, { series: text(wstate.series), faction: text(wstate.faction), subfaction: text(wstate.subfaction), category: text(wstate.category), savedAt: new Date().toISOString() });
    C.syncOptionPts({ weapons: [item] }); // 屏障裝備：說明最後的分數改成算出來的
    const btn = document.getElementById('w-save');
    btn.disabled = true; msg.textContent = '保存中…'; msg.className = 'save-msg';
    try {
      const res = await R.saveFile(path, item, `武器庫${wstate.editingPath ? '更新' : '新增'}：${text(w.name)}（${item.series}／${item.faction}／${item.subfaction}）`);
      let moved = '';
      if (wstate.editingPath && wstate.editingPath !== path) {
        try { if (await R.deleteFile(wstate.editingPath, `搬移武器：${wstate.editingPath} → ${path}`)) moved = '（舊位置已移除）'; }
        catch (e) { moved = `（舊位置 ${wstate.editingPath} 沒刪掉：${e.message}）`; }
      }
      wstate.editingPath = path;
      wstate.w = copyWeapon(item, false);
      knownKeys = null;
      msg.replaceChildren(`已${res.created ? '新增' : '更新'}：${path}${moved} `,
        res.commitUrl ? el('a', { href: res.commitUrl, target: '_blank', rel: 'noopener' }, '看這次 commit') : '');
      msg.className = 'save-msg ok';
      renderWeaponEditor();
      await loadLib(true, 'wl-status'); // 直接讀 repo，剛存的馬上看得到
      renderWList();
    } catch (e) {
      fail(`保存失敗：${e.message}`);
      if (e.status === 0 || e.status === 401 || e.status === 403) openSettings();
    } finally { btn.disabled = false; }
  }
  // 已存的武器：系列／陣營篩選＋搜尋，每把都能「編輯」
  let wlSeries = '', wlFaction = '', wlSub = '', wlCat = '';
  function renderWList() {
    renderWCat(); // 武器庫讀進來後，上面的武器種類也要更新
    const items = libItems || [];
    const uniq = (a) => [...new Set(a)].sort((x, y) => x.localeCompare(y, 'zh-Hant'));
    wlSeries = fillSelect(document.getElementById('wl-series'), uniq(items.map((x) => x.series).filter(Boolean)), wlSeries);
    const inSeries = items.filter((x) => !wlSeries || x.series === wlSeries);
    wlFaction = fillSelect(document.getElementById('wl-faction'), uniq(inSeries.map((x) => x.faction).filter(Boolean)), wlFaction);
    const inFaction = inSeries.filter((x) => !wlFaction || x.faction === wlFaction);
    wlSub = fillSelect(document.getElementById('wl-sub'), uniq(inFaction.map((x) => x.subfaction).filter(Boolean)), wlSub);
    const q = document.getElementById('wl-q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const inSub = inFaction.filter((x) => !wlSub || x.subfaction === wlSub);
    wlCat = fillSelect(document.getElementById('wl-cat'), wlSub ? catsIn(inSub) : [], wlCat);
    const hits = inSub.filter((x) => !wlCat || x.category === wlCat)
      .filter((x) => q.every((t) => `${x.w.name} ${x.w.rules}`.toLowerCase().includes(t)))
      .sort(sortWeapons);
    const list = document.getElementById('wl-list');
    list.replaceChildren();
    if (items.length && !hits.length) list.append(el('li', { class: 'empty' }, '沒有符合的武器'));
    hits.forEach((x) => {
      const t = WTYPES[x.w.type] ? x.w.type : 'ranged';
      list.append(el('li', { class: wstate && wstate.editingPath === x.path ? 'current' : null },
        el('img', { class: 'icon', src: WTYPES[t].icon, alt: WTYPES[t].label }),
        el('div', { class: 'wl-main' },
          el('div', { class: 'wl-name' }, text(x.w.name), ' ', el('span', { class: 'wl-rules' }, C.clean(x.w.rules))),
          el('div', { class: 'wl-stats' }, weaponSummary(x.w), ' ', weaponPts(x.w)),
          el('div', { class: 'wl-where' }, [x.series, x.faction, x.subfaction, x.category].filter(Boolean).join(' › '))),
        el('button', { type: 'button', onclick: () => { openWeaponEditor(x); window.scrollTo(0, 0); } }, '編輯')));
    });
  }
  document.getElementById('btn-weapons').addEventListener('click', () => openWeaponEditor(null));
  document.getElementById('w-new').addEventListener('click', () => {
    wstate = blankWState();
    wstate.faction = document.getElementById('w-faction').value;
    wstate.subfaction = document.getElementById('w-sub').value;
    openWeaponEditor(null);
  });
  document.getElementById('w-sub').addEventListener('input', (e) => { wstate.subfaction = e.target.value; renderWCat(); });
  document.getElementById('w-save').addEventListener('click', saveWeaponEditor);
  document.getElementById('w-series').addEventListener('input', (e) => { wstate.series = e.target.value; renderWCat(); });
  document.getElementById('w-faction').addEventListener('input', (e) => { wstate.faction = e.target.value; renderWCat(); });
  document.getElementById('wl-series').addEventListener('change', (e) => { wlSeries = e.target.value; wlFaction = ''; wlSub = ''; wlCat = ''; renderWList(); });
  document.getElementById('wl-faction').addEventListener('change', (e) => { wlFaction = e.target.value; wlSub = ''; wlCat = ''; renderWList(); });
  document.getElementById('wl-sub').addEventListener('change', (e) => { wlSub = e.target.value; wlCat = ''; renderWList(); });
  document.getElementById('wl-cat').addEventListener('change', (e) => { wlCat = e.target.value; renderWList(); });
  document.getElementById('wl-q').addEventListener('input', renderWList);
  document.getElementById('wl-reload').addEventListener('click', async () => { await loadLib(true, 'wl-status'); renderWList(); });


  // ---------- 系列／陣營／子陣營：可以打字，也可以按 ▾ 從已有的選（避免錯字）----------
  let knownKeys = null; // [[系列, 陣營, 子陣營]]：已存單位＋已存武器＋武器種類清單＋陣營規則
  async function loadKnownKeys() {
    if (!cats) await loadCats();
    if (!libItems) await loadLib(false);
    let us = [];
    try { us = await R.loadBundle('units', 'units.json', false); } catch (e) { /* 讀不到就只用武器的 */ }
    const fromUnits = (us || []).filter((u) => u && u.path).map((u) => {
      const segs = u.path.replace(/^units\//, '').split('/'); const d = u.data || {};
      return [d.series || segs[0], d.faction || segs[1], d.subfaction != null ? d.subfaction : segs[2]];
    });
    let ar = ardb;
    if (!ar) { try { ar = await fetchAr(); } catch (e) { /* 讀不到就不加 */ } }
    knownKeys = [...fromUnits, ...(libItems || []).map((x) => [x.series, x.faction, x.subfaction]),
      ...((ar && ar.items) || []).filter((x) => x.faction).map((x) => [x.series, x.faction, x.subfaction]),
      ...Object.keys((cats && cats.weapons) || {}).map((k) => k.split('/'))].map((a) => a.map(text));
  }
  function comboValues(level, parents) {
    const vals = (knownKeys || []).filter((k) => parents.every((p, i) => !text(p) || k[i] === text(p))).map((k) => k[level]).filter(Boolean);
    return [...new Set(vals)].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  }
  function attachCombo(id, level, getParents) {
    const input = document.getElementById(id);
    const box = el('span', { class: 'combo' });
    input.replaceWith(box);
    const btn = el('button', { type: 'button', class: 'combo-btn', title: '從已有的選', 'aria-label': '從已有的選', 'aria-haspopup': 'listbox' }, '▾');
    box.append(input, btn);
    let menu = null;
    const close = () => { if (menu) { if (menu._unfloat) menu._unfloat(); menu.remove(); menu = null; document.removeEventListener('pointerdown', outside); } };
    const outside = (e) => { if (!box.contains(e.target)) close(); };
    btn.addEventListener('click', async () => {
      if (menu) return close();
      if (!knownKeys) { btn.disabled = true; try { await loadKnownKeys(); } finally { btn.disabled = false; } }
      const vals = comboValues(level, getParents());
      const cur = text(input.value);
      menu = el('div', { class: 'icon-menu combo-menu', role: 'listbox' },
        vals.length ? vals.map((v) => el('button', { type: 'button', role: 'option', 'aria-selected': String(v === cur),
          onclick: () => { input.value = v; input.dispatchEvent(new Event('input')); close(); input.focus(); } }, v))
          : el('div', { class: 'combo-empty' }, '還沒有已存的，直接輸入'));
      box.append(menu);
      document.addEventListener('pointerdown', outside);
    });
  }
  attachCombo('in-series', 0, () => []);
  attachCombo('in-faction', 1, () => [state.series]);
  attachCombo('in-subfaction', 2, () => [state.series, state.faction]);
  attachCombo('w-series', 0, () => []);
  attachCombo('w-faction', 1, () => [wstate && wstate.series]);
  attachCombo('w-sub', 2, () => [wstate && wstate.series, wstate && wstate.faction]);


  // ---------- 關鍵字資料庫（keywords.json）：搜尋、編輯、新增、刪除 ----------
  // 保存時先讀 repo 上最新的檔案，只改這一筆再存回去（別人同時改別的關鍵字不會被蓋掉）
  const KW_PATH = 'keywords.json';
  const KWX = window.TaktikKW;
  let kwdb = null;
  let kwSel = null; // 目前編輯的 id；'new' = 新增中
  async function fetchKwdb() {
    let d = null;
    try { d = await R.loadUnit(KW_PATH); } catch (e) {
      if (e.status !== 404) { try { const r = await fetch(KW_PATH, { cache: 'no-cache' }); if (r.ok) d = await r.json(); } catch (e2) { /* 用空的 */ } }
    }
    d = d || {};
    return { version: d.version || 1, groups: Array.isArray(d.groups) ? d.groups : [], items: Array.isArray(d.items) ? d.items : [] };
  }
  async function loadKwdb() {
    document.getElementById('kw-count').textContent = '讀取中…';
    kwdb = await fetchKwdb();
    applyCompound();
    renderKwList();
  }
  // ---------- 關鍵字的分數（scores）：本體加乘、武器加乘、武器基數加、武器倍率、額外加成係數 ----------
  // 階層式特規：分數 × X。X＝資料卡上寫的數字；「7−X」類（免傷5+）X＝7−5＝2
  const X_BODY = [['', '固定'], ['n', '×X（先攻2）'], ['7-', '×(7−X)（免傷5+）'], ['n+1', '×(X+1)（不可阻擋＝第1階、不可阻擋(1)＝第2階）']];
  const X_WEAPON = [['', '固定'], ['n', '×X（穿甲2）'], ['7-', '×(7−X)（腐蝕5+）'], ['2-', '×(2−X)（曲射-1）']];
  const X_BASE = [['n', '×X'], ['7-', '×(7−X)'], ['1', '×1（固定，不看 X）']];
  const X_BONUS = [['n', '×X（法術2、戰術家2）'], ['n-1', '×(X−1)（Lv1 不算）'], ['', '固定']];
  const X_MOD = [['', '固定'], ['n', '×(值×X)（角度9 → ×0.9）'], ['1+n', '×(1＋值×X)'], ['7-', '×(值×(7−X))']];
  // 每一列下方的例子：「免傷6+ → +0.2、5+ → +0.4、4+ → +0.6」
  function tierExample(key, v, x) {
    const n = Number(v);
    if (v === '' || v == null || isNaN(n) || !x) return '';
    const r = (q) => Math.round(q * 1000) / 1000;
    const f = (q) => (q >= 0 ? '+' : '') + r(q);
    if (x === 'n') return `${key}1 → ${f(n)}、${key}2 → ${f(2 * n)}、${key}3 → ${f(3 * n)}`;
    if (x === '7-') return `${key}6+ → ${f(n)}、5+ → ${f(2 * n)}、4+ → ${f(3 * n)}、3+ → ${f(4 * n)}`;
    if (x === '1') return `${key} → ${f(n)}（固定，寫幾都一樣）`;
    if (x === '2-') return `${key}1 → ${f(n)}、${key}0 → ${f(2 * n)}、${key}-1 → ${f(3 * n)}`;
    if (x === 'n+1') return `${key} → ${f(n)}、${key}(1) → ${f(2 * n)}、${key}(2) → ${f(3 * n)}`;
    return '';
  }
  function modExample(key, v, x) {
    const n = Number(v);
    if (v === '' || v == null || isNaN(n) || !x) return '';
    const r = (q) => Math.round(q * 1000) / 1000;
    if (x === 'n') return [9, 8, 7, 6].map((q, i) => `${i ? '' : key}${q} → ×${r(n * q)}`).join('、');
    if (x === '1+n') return [1, 2, 3].map((q, i) => `${i ? '' : key}${q} → ×${r(1 + n * q)}`).join('、');
    if (x === '7-') return ['6+', '5+', '4+'].map((q, i) => `${i ? '' : key}${q} → ×${r(n * (i + 1))}`).join('、');
    return '';
  }
  const EXTRA_INFO = {
    '熱視線': ['額外加成 ＝ 係數 × (距離 − 6)', { k: '係數' }], '夜視': ['額外加成 ＝ 係數 × (距離 − 6)（有寫距離時）', { k: '係數' }],
    '先進視覺': ['額外加成 ＝ 係數 × (距離 − 6)', { k: '係數' }],
    '法術視線': ['額外加成 ＝ 係數 × (距離 − 6)', { k: '係數' }], '盲視': ['額外加成 ＝ 固定', { v: '固定加' }],
    '領導': ['額外加成 ＝ 每級 × (Lv − 1)', { ind: '獨立每級', troop: '部隊每級' }],
    '戰術家': ['額外加成 ＝ 每級 × X', { ind: '獨立每級', troop: '部隊每級' }],
    '維修': ['額外加成 ＝ 每級 × X', { ind: '獨立每級', troop: '部隊每級' }], '醫療': ['額外加成 ＝ 每級 × X', { ind: '獨立每級', troop: '部隊每級' }],
    '法術': ['額外加成 ＝ 每級 × 法術等級（資料卡寫 法術(X) 或 靈能者(LvX) 都算）；會的法術另外寫在能力最後，每個 15', { ind: '獨立每級', troop: '部隊每級' }],
    '抗性': ['本體加乘 ＝ 每級 × X（小抗性：火、電、冰、精神、毒；大抗性：法術、能量）', { small: '小抗性每級', big: '大抗性每級' }],
    '剋星': ['武器基數 ＋ 係數 × (7 − X)', { k: '係數' }],
    'HE': ['HE 武器分數 ＝ 直擊 ＋ 爆炸 × 權重；爆炸 ＝ 爆炸STR基數 × 爆炸D加乘 × 射程 × (1＋規則) × HE半徑 × 攻速 × 裝填 × 修正（STR、D 要寫成 直擊/爆炸，例 8/7、2/1）', { k: '爆炸權重' }],
    'HEAT': ['HEAT 武器分數 ＝ 直擊 ＋ 爆炸 × 權重（算法同 HE；STR、D 要寫成 直擊/爆炸）', { k: '爆炸權重' }],
  };
  // 算法按鍵：規則不同、算法相同的特規各自選一種算法（不用當別名）
  const ALGO_INFO = {
    shield: ['護盾算法', '額外加成 ＝ A × B；A ＝ 護盾DEF（DEF 斜線後的值）的基數，B ＝ 護盾HP（HP 斜線後的值）。資料卡 DEF、HP 要寫成 14/14、7/4；載具照能力值表的 Shield 列算', {}],
    barrier: ['屏障算法', '能量護盾公式 × (1 + X/10)，X＝屏障吋數。屏障的 DEF、HP、吋數從裝備說明讀（例：「裝備者6”內視為一個DEF15/HP6的[能量屏障]」），讀到就不用說明最後寫的分數', {}],
    spell: ['法術算法', '額外加成 ＝ 每級 × 等級（資料卡寫 名稱(X) 或 名稱(LvX)）；會的法術另外寫在能力最後。沒填照「法術」的每級', { ind: '獨立每級', troop: '部隊每級' }],
  };
  const fmtX = (x) => ({ '': '', n: '×X', '7-': '×(7−X)', '2-': '×(2−X)', 'n+1': '×(X+1)' }[x || ''] || '');
  const sgn = (v) => (Number(v) >= 0 ? '+' : '') + v;
  function scoreSummary(it) {
    const parts = [];
    (it.scores || []).forEach((s) => {
      const p = [];
      if (s.body) p.push(`本體${sgn(s.body.v)}${fmtX(s.body.x)}`);
      if (s.bodyNoun != null) p.push(`本體(名詞)${sgn(s.bodyNoun)}`);
      if (s.weapon) p.push(`武器${sgn(s.weapon.v)}${fmtX(s.weapon.x)}`);
      if (s.wbase) p.push(`基數+${s.wbase.v}${s.wbase.x === '1' ? '' : fmtX(s.wbase.x)}`);
      if (s.wmod != null) p.push(typeof s.wmod === 'object' ? `倍率 ${s.wmod.v}${s.wmod.x === '1+n' ? '：1＋值×X' : fmtX(s.wmod.x)}` : `×${s.wmod}`);
      if (s.extra) p.push('公式 ' + Object.values(s.extra).join('／'));
      if (s.algo && ALGO_INFO[s.algo.type]) p.push(ALGO_INFO[s.algo.type][0] + (s.algo.ind != null ? ` 獨立${s.algo.ind}／部隊${s.algo.troop != null ? s.algo.troop : s.algo.ind / 5}` : ''));
      if (s.bonus) p.push(`額外 獨立${s.bonus.ind}／部隊${s.bonus.troop != null ? s.bonus.troop : s.bonus.ind / 5}${{ n: '×X', 'n-1': '×(X−1)' }[s.bonus.x] || ''}`);
      if (p.length) parts.push(((it.scores.length > 1 || s.key !== it.name) ? s.key + ' ' : '') + p.join(' '));
    });
    return parts.join('；');
  }
  const numIn = (v, label) => el('input', { type: 'number', step: 'any', class: 'sc-num', value: v == null ? '' : String(v), 'aria-label': label });
  const xSel = (opts, v, label) => { const s = el('select', { class: 'sc-x', 'aria-label': label }, opts.map(([k, t]) => el('option', { value: k }, t))); s.value = v != null && opts.some((o) => o[0] === v) ? v : opts[0][0]; return s; };
  function scRow(sc) {
    sc = sc || {};
    const row = el('div', { class: 'sc-row' });
    const key = el('input', { class: 'sc-key', value: sc.key || '', 'aria-label': '寫法', placeholder: '寫法' });
    row.append(el('div', { class: 'sc-top' }, el('span', { class: 'sc-lbl' }, '寫法'), key,
      el('button', { type: 'button', class: 'sc-del', title: '刪掉這種寫法的分數', onclick: () => row.remove() }, '×')));
    const ai = sc.algo && ALGO_INFO[sc.algo.type];
    if (ai) {
      row.dataset.algo = sc.algo.type;
      row.classList.add('sc-algo');
      const grid = el('div', { class: 'sc-grid' }, el('span', { class: 'sc-formula' }, el('b', null, ai[0] + '：'), ai[1]));
      Object.entries(ai[2]).forEach(([f, lbl]) => {
        const inp = numIn(sc.algo[f], lbl); inp.dataset.f = f;
        if (f === 'troop') inp.placeholder = '÷5';
        grid.append(el('label', { class: 'sc-cell' }, lbl, inp));
      });
      row.append(grid);
      return row;
    }
    const info = EXTRA_INFO[sc.key];
    if (sc.extra && info) {
      row.dataset.extra = '1';
      key.readOnly = true;
      const grid = el('div', { class: 'sc-grid' }, el('span', { class: 'sc-formula' }, info[0]));
      Object.entries(info[1]).forEach(([f, lbl]) => {
        const inp = numIn(sc.extra[f], lbl); inp.dataset.f = f;
        grid.append(el('label', { class: 'sc-cell' }, lbl, inp));
      });
      row.append(grid);
      return row;
    }
    const ex = el('div', { class: 'sc-example' });
    const showEx = () => {
      const k = C.normKey(key.value) || '…';
      const lines = [['body', '本體'], ['weapon', '武器'], ['wbase', '武器基數']].map(([f, lbl]) => {
        const i = row.querySelector(`input[data-f="${f}"]`); const s = row.querySelector(`select[data-f="${f}X"]`);
        const t = i && s ? tierExample(k, i.value, s.value) : '';
        return t ? `${lbl}：${t}` : '';
      }).filter(Boolean);
      const mi = row.querySelector('input[data-f="wmod"]'); const ms = row.querySelector('select[data-f="wmodX"]');
      const mt = mi && ms ? modExample(k, mi.value, ms.value) : '';
      if (mt) lines.push(`武器倍率：${mt}`);
      const bi = row.querySelector('input[data-f="bonus"]'); const bt = row.querySelector('input[data-f="bonusTroop"]'); const bs = row.querySelector('select[data-f="bonusX"]');
      if (bi && bi.value !== '' && !isNaN(Number(bi.value))) {
        const ind = Number(bi.value); const tr = bt.value !== '' && !isNaN(Number(bt.value)) ? Number(bt.value) : ind / 5;
        const f = (q) => Math.round(q * 100) / 100;
        lines.push('額外加分：' + (bs.value === '' ? `獨立 +${f(ind)}、部隊 +${f(tr)}`
          : bs.value === 'n-1' ? `${k}(1) → +0、${k}(2) → 獨立 +${f(ind)}／部隊 +${f(tr)}、${k}(3) → 獨立 +${f(2 * ind)}／部隊 +${f(2 * tr)}`
          : `${k}(1) → 獨立 +${f(ind)}／部隊 +${f(tr)}、${k}(2) → 獨立 +${f(2 * ind)}／部隊 +${f(2 * tr)}`));
      }
      ex.textContent = lines.length ? '例：' + lines.join('；') : '';
    };
    const cell = (lbl, field, opts, v) => {
      const n = numIn(v && v.v, lbl); n.dataset.f = field;
      n.addEventListener('input', showEx);
      const c = el('label', { class: 'sc-cell' }, lbl, n);
      if (opts) { const s = xSel(opts, v && v.x, lbl + ' X'); s.dataset.f = field + 'X'; s.addEventListener('change', showEx); c.append(s); }
      return c;
    };
    key.addEventListener('input', showEx);
    const grid = el('div', { class: 'sc-grid' },
      cell('本體加乘', 'body', X_BODY, sc.body), cell('武器加乘', 'weapon', X_WEAPON, sc.weapon),
      cell('武器基數加', 'wbase', X_BASE, sc.wbase), cell('武器倍率 ×', 'wmod', X_MOD, sc.wmod != null ? (typeof sc.wmod === 'object' ? sc.wmod : { v: sc.wmod, x: '' }) : null));
    if (sc.bodyNoun != null) grid.append(cell('本體（寫名詞時）', 'bodyNoun', null, { v: sc.bodyNoun }));
    // 額外加分（跟 戰術家、法術 一樣）：獨立每級、部隊每級（沒填＝獨立 ÷ 5）
    const bo = sc.bonus || {};
    const bc = cell('額外加分：獨立', 'bonus', X_BONUS, { v: bo.ind, x: bo.x == null ? 'n' : bo.x });
    const bt = numIn(bo.troop, '額外加分：部隊'); bt.dataset.f = 'bonusTroop'; bt.placeholder = '÷5'; bt.addEventListener('input', showEx);
    bc.insertBefore(el('span', { class: 'sc-sub' }, '部隊'), bc.querySelector('select')); bc.insertBefore(bt, bc.querySelector('select'));
    bc.classList.add('sc-bonus');
    grid.append(bc);
    row.append(grid, ex);
    showEx();
    return row;
  }
  function readScores() {
    const out = [];
    kwIn('sc-list').querySelectorAll('.sc-row').forEach((row) => {
      const key = row.dataset.extra ? text(row.querySelector('.sc-key').value) : C.normKey(row.querySelector('.sc-key').value);
      if (!key) return;
      const val = (f) => { const i = row.querySelector(`input[data-f="${f}"]`); return i && i.value !== '' && !isNaN(Number(i.value)) ? Number(i.value) : null; };
      const xv = (f) => { const s = row.querySelector(`select[data-f="${f}X"]`); return s ? s.value : ''; };
      if (row.dataset.algo) {
        const algo = { type: row.dataset.algo };
        row.querySelectorAll('input[data-f]').forEach((i) => { if (i.value !== '' && !isNaN(Number(i.value))) algo[i.dataset.f] = Number(i.value); });
        out.push({ key, algo }); return;
      }
      if (row.dataset.extra) {
        const extra = {};
        row.querySelectorAll('input[data-f]').forEach((i) => { if (i.value !== '' && !isNaN(Number(i.value))) extra[i.dataset.f] = Number(i.value); });
        out.push({ key, extra }); return;
      }
      const sc = { key };
      if (val('body') != null) sc.body = { v: val('body'), x: xv('body') };
      if (val('bodyNoun') != null) sc.bodyNoun = val('bodyNoun');
      if (val('weapon') != null) sc.weapon = { v: val('weapon'), x: xv('weapon') };
      if (val('wbase') != null) sc.wbase = { v: val('wbase'), x: xv('wbase') || 'n' };
      if (val('wmod') != null) sc.wmod = xv('wmod') ? { v: val('wmod'), x: xv('wmod') } : val('wmod');
      if (val('bonus') != null) { sc.bonus = { ind: val('bonus'), x: xv('bonus') }; if (val('bonusTroop') != null) sc.bonus.troop = val('bonusTroop'); }
      out.push(sc);
    });
    return out;
  }
  function renderKwList() {
    const q = document.getElementById('kw-q').value;
    const shared = kwdb.items.filter((it) => !(it.scope || []).length); // 陣營／系列的列在陣營頁；搜尋時還是找得到
    const hits = (q.trim() ? kwdb.items : shared).filter((it) => KWX.matches(it, q)).sort(KWX.byAlpha)
      .map((it, i) => [KWX.rank(it, q), i, it]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
    document.getElementById('kw-count').textContent = q.trim() ? `找到 ${hits.length} 個關鍵字` : `${hits.length} 個關鍵字`;
    const ul = document.getElementById('kw-list');
    ul.replaceChildren(...hits.map((it) => el('li', null, el('button', { type: 'button', class: 'kw-item' + (it.id === kwSel ? ' current' : ''), onclick: () => editKw(it.id) },
      el('span', { class: 'kw-item-name' }, it.name || '（未命名）'), ' ', el('span', { class: 'kw-item-en' }, it.en || ''),
      it.scope ? el('span', { class: 'kw-item-group' }, it.scope.join('、')) : null,
      scoreSummary(it) ? el('span', { class: 'kw-item-score' }, scoreSummary(it)) : null))));
    document.getElementById('dl-kw-group').replaceChildren(...kwdb.groups.map((g) => el('option', { value: g })));
  }
  const kwIn = (k) => document.getElementById('kw-' + k);
  // 一般關鍵字：分組、別名、說明；複合關鍵字：一列一個「包含的特規」（不寫說明）
  let kwKind = 'rule';
  const isCompItem = (it) => !!((it.includes && it.includes.length) || it.group === '複合關鍵字');
  function incRow(v) {
    const inp = el('input', { list: 'dl-kw-names', value: v || '', 'aria-label': '包含的特規' });
    const st = el('span', { class: 'kw-inc-st' });
    const check = () => {
      const t = text(inp.value);
      const hit = t && kwdb && KWX.lookup(KWX.buildIndex({ items: kwdb.items.filter((x) => !isCompItem(x)) }), t);
      st.textContent = !t ? '' : hit ? `✓ ${hit.name}` : '⚠ 關鍵字資料庫裡沒有';
      st.className = 'kw-inc-st ' + (!t ? '' : hit ? 'ok' : 'warn');
    };
    inp.addEventListener('input', check);
    check();
    const li = el('li', null, inp, el('button', { type: 'button', class: 'kw-inc-del', title: '刪掉這列', onclick: () => li.remove() }, '×'), st);
    return li;
  }
  function setKwKind(kind) {
    kwKind = kind;
    const comp = kind === 'compound';
    kwIn('rule-fields').hidden = comp;
    kwIn('comp-fields').hidden = !comp;
    kwIn('form').classList.toggle('is-compound', comp);
    kwIn('badge').hidden = false;
    kwIn('badge').textContent = comp ? '複合關鍵字' : '一般關鍵字';
    kwIn('switch').textContent = comp ? '改成一般關鍵字' : '改成複合關鍵字';
    if (comp && !kwIn('inc-list').children.length) kwIn('inc-list').append(incRow(''));
  }
  function fillKwForm(it) {
    kwIn('fields').hidden = false;
    kwIn('group').value = it.group && it.group !== '複合關鍵字' ? it.group : ((kwdb && kwdb.groups[0]) || '通用關鍵字');
    kwIn('name').value = it.name || '';
    kwIn('en').value = it.en || '';
    kwIn('scope').value = (it.scope || []).join('、');
    document.getElementById('dl-kw-scope').replaceChildren(...[...new Set((kwdb ? kwdb.items : []).flatMap((x) => x.scope || []))].sort().map((v) => el('option', { value: v })));
    kwIn('aliases').value = (it.aliases || []).filter((a) => a !== it.name && a !== it.en && a !== String(it.en || '').replace(/\s*\(X\)\s*$/i, '')).join('、');
    kwIn('text').value = it.text || '';
    kwIn('sc-list').replaceChildren(...(it.scores || []).map(scRow));
    document.getElementById('dl-kw-names').replaceChildren(...(kwdb ? kwdb.items : []).filter((x) => !isCompItem(x)).map((x) => el('option', { value: x.name })));
    kwIn('inc-list').replaceChildren(...(it.includes || []).map(incRow));
    setKwKind(isCompItem(it) ? 'compound' : 'rule');
    kwIn('form-title').textContent = kwSel === 'new' ? '新增' : KWX.title(it);
    kwIn('delete').disabled = kwSel === 'new';
    kwIn('back').hidden = true;
    kwIn('msg').textContent = ''; kwIn('msg').className = 'save-msg';
  }
  // 算分用的複合關鍵字跟著資料庫走
  function applyCompound() { if (kwdb) { C.setCompound(kwdb.items); C.setScores(kwdb.items); } }
  let kwReady = null;
  function ensureKwdb() {
    if (kwdb) return Promise.resolve();
    if (!kwReady) kwReady = fetchKwdb().then((d) => { if (!kwdb) kwdb = d; applyCompound(); }).catch(() => {});
    return kwReady;
  }
  function editKw(id) {
    const it = kwdb.items.find((x) => x.id === id);
    if (!it) return;
    kwSel = id;
    fillKwForm(it);
    renderKwList();
  }
  function readKwForm() {
    const name = text(kwIn('name').value), en = text(kwIn('en').value);
    const enBase = en.replace(/\s*\(X\)\s*$/i, '');
    const sc = String(kwIn('scope').value).split(/[、，,;；\n]/).map((v) => text(v).replace(/\s*[/／›]\s*/g, '/')).filter(Boolean);
    const scope = sc.length ? { scope: [...new Set(sc)] } : {};
    if (kwKind === 'compound') {
      const includes = [...kwIn('inc-list').querySelectorAll('input')].map((i) => text(i.value)).filter(Boolean);
      return { group: '複合關鍵字', name, en, includes, aliases: [...new Set([name, enBase].filter(Boolean))], text: '', ...scope };
    }
    const extra = String(kwIn('aliases').value).split(/[、，,;；\n]/).map(text).filter(Boolean);
    return {
      group: text(kwIn('group').value) || '通用關鍵字', name, en,
      aliases: [...new Set([name, ...extra, enBase].filter(Boolean))],
      text: String(kwIn('text').value).replace(/\r/g, '').trim(),
      scores: readScores(), ...scope,
    };
  }
  async function saveKw(remove) {
    const msg = kwIn('msg');
    const fail = (t) => { msg.textContent = t; msg.className = 'save-msg err'; };
    if (!kwSel) return fail('先從左邊選一個關鍵字，或按「＋ 新增關鍵字」。');
    const form = readKwForm();
    if (!remove && !form.name) return fail('名稱是空的。');
    if (!remove && kwKind === 'compound' && !(form.includes || []).length) return fail('複合關鍵字至少要有一個包含的特規。');
    if (remove && !confirm(`刪除關鍵字「${form.name}」？\n（檔案歷史裡還找得到）`)) return;
    if (!(await pageIsCurrent())) return fail(STALE_MSG.replace('；你填的內容已存成草稿，重新整理後按上方「繼續上次草稿」就會回來', ''));
    msg.textContent = '保存中…'; msg.className = 'save-msg';
    try {
      const latest = await fetchKwdb();
      const id = kwSel === 'new' ? 'kw' + Date.now().toString(36) : kwSel;
      const i = latest.items.findIndex((x) => x.id === id);
      if (!remove) {
        const dup = latest.items.find((x) => x.id !== id && x.name === form.name && x.group === form.group);
        if (dup && !confirm(`「${form.group}」裡已經有一個「${form.name}」（${dup.en || '無英文'}），還是要保存？`)) { msg.textContent = ''; return; }
      }
      if (remove) { if (i >= 0) latest.items.splice(i, 1); }
      else if (i >= 0) latest.items[i] = Object.assign({ id }, form);
      else latest.items.push(Object.assign({ id }, form));
      if (!remove && !latest.groups.includes(form.group)) latest.groups.push(form.group);
      const label = remove ? '刪除' : (kwSel === 'new' ? '新增' : '更新');
      const res = await R.saveFile(KW_PATH, latest, `關鍵字${label}：${form.name}`);
      kwdb = latest;
      applyCompound();
      kwSel = remove ? null : id;
      renderKwList();
      if (remove) { kwIn('form-title').textContent = '已刪除，從左邊再選一個'; kwIn('fields').hidden = true; kwIn('badge').hidden = true; }
      else kwIn('form-title').textContent = KWX.title(form);
      kwIn('delete').disabled = !kwSel || kwSel === 'new';
      msg.replaceChildren(`已${label}${remove ? '' : '：' + form.name}（玩家端約 1 分鐘後更新） `,
        res.commitUrl ? el('a', { href: res.commitUrl, target: '_blank', rel: 'noopener' }, '看這次 commit') : '');
      msg.className = 'save-msg ok';
    } catch (e) {
      fail(`保存失敗：${e.message}`);
      if (e.status === 0 || e.status === 401 || e.status === 403) openSettings();
    }
  }
  // ---------- 法術庫（spells.json）：{ version, items:[{ id, series, faction, school, name, rules, RNG, STR, D, AS, SC, text }] } ----------
  // 保存時先讀 repo 上最新的，只改這一筆
  const SP_PATH = 'spells.json';
  const SP_FIELDS = ['series', 'faction', 'subfaction', 'school', 'name', 'rules', 'RNG', 'STR', 'D', 'AS', 'SC', 'text'];
  let spdb = null, spSel = null;
  async function fetchSpdb() {
    let d = null;
    try { d = await R.loadUnit(SP_PATH); } catch (e) {
      if (e.status !== 404) { try { const r = await fetch(SP_PATH, { cache: 'no-cache' }); if (r.ok) d = await r.json(); } catch (e2) { /* 用空的 */ } }
    }
    d = d || {};
    return { version: d.version || 1, items: Array.isArray(d.items) ? d.items : [] };
  }
  const spKey = (x) => [x.series || '', x.faction || '', x.subfaction || '', x.school || '', x.name || ''].join('\u0001');
  // 系列、陣營照名稱排；法術系照檔案裡第一次出現的順序；同一系照檔案順序（新的加在後面）
  function spSort(a, b) {
    const all = (spdb && spdb.items) || [];
    const c = (a.series || '').localeCompare(b.series || '', 'zh-Hant') || (a.faction || '').localeCompare(b.faction || '', 'zh-Hant') || (a.subfaction || '').localeCompare(b.subfaction || '', 'zh-Hant');
    if (c) return c;
    const first = (x) => all.findIndex((y) => y.series === x.series && y.faction === x.faction && (y.subfaction || '') === (x.subfaction || '') && y.school === x.school);
    return first(a) - first(b) || all.indexOf(a) - all.indexOf(b);
  }
  const spGroup = (x) => [x.series || '（未分類）', x.faction || '共用', ...(x.subfaction ? [x.subfaction] : []), x.school || '（未分系）'].join(' › ');
  const spIn = (k) => document.getElementById('sp-' + k);
  async function loadSpdb() { spIn('count').textContent = '讀取中…'; spdb = await fetchSpdb(); renderSpList(); }
  function renderSpList() {
    const q = text(spIn('q').value).toLowerCase();
    const items = spdb.items.filter((x) => !q || SP_FIELDS.some((k) => String(x[k] || '').toLowerCase().includes(q))).sort(spSort);
    spIn('count').textContent = `${items.length} / ${spdb.items.length} 個法術`;
    const ul = spIn('list'); ul.replaceChildren();
    let g = null;
    items.forEach((x) => {
      if (spGroup(x) !== g) { g = spGroup(x); ul.append(el('li', { class: 'ar-group' }, g)); }
      ul.append(el('li', null, el('button', { type: 'button', class: 'kw-item' + (x.id === spSel ? ' current' : ''), onclick: () => editSp(x.id) },
        el('span', { class: 'kw-item-name' }, x.name), el('span', { class: 'kw-item-group' }, `SC${x.SC || '?'}`))));
    });
    const dl = (id, vals) => document.getElementById(id).replaceChildren(...[...new Set(vals.filter(Boolean))].sort().map((v) => el('option', { value: v })));
    dl('dl-sp-series', spdb.items.map((x) => x.series)); dl('dl-sp-faction', spdb.items.map((x) => x.faction)); dl('dl-sp-subfaction', spdb.items.map((x) => x.subfaction)); dl('dl-sp-school', spdb.items.map((x) => x.school));
  }
  function fillSpForm(x) {
    SP_FIELDS.forEach((k) => { spIn(k).value = x[k] || ''; });
    spIn('fields').hidden = false;
    spIn('delete').disabled = !spSel || spSel === 'new';
    spIn('msg').textContent = ''; spIn('msg').className = 'save-msg';
  }
  function editSp(id) {
    spSel = id;
    const x = spdb.items.find((y) => y.id === id);
    spIn('form-title').textContent = x ? `編輯：${x.name}` : '新增法術';
    fillSpForm(x || {});
    renderSpList();
  }
  function newSp(preset) {
    const last = spdb.items.find((y) => y.id === spSel) || {};
    spSel = 'new';
    spIn('form-title').textContent = '新增法術';
    fillSpForm(Object.assign({ series: last.series || '', STR: '-', D: '-', AS: '-' }, preset || {}));
    renderSpList();
  }
  const readSpForm = () => { const f = Object.fromEntries(SP_FIELDS.map((k) => [k, k === 'text' ? spIn(k).value.trim() : text(spIn(k).value)])); f.rules = C.parenList(f.rules); f.text = C.parenBr(f.text); return f; };
  async function saveSpItem(form, id, remove) {
    if (!(await pageIsCurrent())) throw new Error(STALE_MSG);
    const latest = await fetchSpdb();
    const i = latest.items.findIndex((x) => x.id === id);
    if (remove) { if (i >= 0) latest.items.splice(i, 1); }
    else if (i >= 0) latest.items[i] = Object.assign({ id }, form);
    else latest.items.push(Object.assign({ id }, form));
    const res = await R.saveFile(SP_PATH, latest, `法術庫${remove ? '刪除' : i >= 0 ? '更新' : '新增'}：${form.name}`);
    spdb = latest;
    return res;
  }
  async function saveSp(remove) {
    const msg = spIn('msg');
    const fail = (t) => { msg.textContent = t; msg.className = 'save-msg err'; };
    if (!spSel) return fail('先從左邊選一個法術，或按「＋ 新增法術」。');
    const form = readSpForm();
    if (!remove && form.subfaction && !form.faction) return fail('填了子陣營，陣營也要填。');
    if (!remove && (!form.name || !form.series || !form.school)) return fail('系列、法術系、法術名稱都要填。');
    if (remove && !confirm(`刪除法術「${form.name}」？\n（檔案歷史裡還找得到）`)) return;
    const id = spSel === 'new' ? 'sp' + Date.now().toString(36) : spSel;
    if (!remove) {
      const dup = spdb.items.find((x) => x.id !== id && spKey(x) === spKey(form));
      if (dup && !confirm(`「${spGroup(form)}」裡已經有「${form.name}」，還是要保存？`)) return;
    }
    msg.textContent = '保存中…'; msg.className = 'save-msg';
    try {
      const res = await saveSpItem(form, id, remove);
      spSel = remove ? null : id;
      renderSpList();
      if (remove) { spIn('form-title').textContent = '已刪除，從左邊再選一個'; spIn('fields').hidden = true; }
      else spIn('form-title').textContent = `編輯：${form.name}`;
      spIn('delete').disabled = !spSel;
      msg.replaceChildren(`已${remove ? '刪除' : '保存'}（玩家端約 1 分鐘後更新） `, res.commitUrl ? el('a', { href: res.commitUrl, target: '_blank', rel: 'noopener' }, '看這次 commit') : '');
      msg.className = 'save-msg ok';
    } catch (e) {
      fail(`保存失敗：${e.message}`);
      if (e.status === 0 || e.status === 401 || e.status === 403) openSettings();
    }
  }
  // 資料卡上的法術 → 法術庫（系列＝卡片的系列；法術系用問的）
  async function saveSpellToLib(s) {
    const msgEl = () => document.getElementById('splib-msg');
    const say = (t, err) => { const m = msgEl(); if (m) { m.textContent = t; m.className = 'wlib-msg' + (err ? ' err' : ''); } };
    if (!text(s.name)) return say('法術名稱是空的', true);
    if (!text(state.series)) return say('卡片上方的系列要先填', true);
    const sch = text(prompt(`「${text(s.name)}」要放在哪個法術系？`, (state.spells && state.spells.schools[0]) || ''));
    if (!sch) return;
    try {
      if (!spdb) spdb = await fetchSpdb();
      const form = Object.assign({ series: text(state.series), faction: '', subfaction: '', school: sch }, Object.fromEntries(['name', 'rules', 'RNG', 'STR', 'D', 'AS', 'SC', 'text'].map((k) => [k, k === 'text' ? String(s[k] || '').trim() : text(s[k])])));
      const dup = spdb.items.find((x) => spKey(x) === spKey(form));
      if (dup && !confirm(`法術庫的「${spGroup(form)}」已經有「${form.name}」，要用這張卡上的蓋掉嗎？`)) return;
      say('保存中…');
      await saveSpItem(form, dup ? dup.id : 'sp' + Date.now().toString(36), false);
      say(`已存入法術庫：${spGroup(form)}`);
    } catch (e) { say(`保存失敗：${e.message}`, true); }
  }
  // 從法術庫加入：放進卡上的法術（可挑選的卡＝固定會的）
  const spdlg = document.getElementById('dlg-spells');
  let splibSeries = '', splibSchool = '';
  async function openSpellLib() {
    if (!spdlg.open) spdlg.showModal();
    if (!spdb) { document.getElementById('splib-list').replaceChildren(el('li', null, '讀取中…')); spdb = await fetchSpdb(); }
    splibSeries = spdb.items.some((x) => x.series === text(state.series)) ? text(state.series) : '';
    splibSchool = '';
    renderSpellLib();
  }
  function renderSpellLib() {
    const opts = (sel, vals, cur, all) => { sel.replaceChildren(el('option', { value: '' }, all), ...[...new Set(vals.filter(Boolean))].sort().map((v) => el('option', { value: v }, v))); sel.value = cur; };
    opts(document.getElementById('splib-series'), spdb.items.map((x) => x.series), splibSeries, '全部系列');
    opts(document.getElementById('splib-school'), spdb.items.filter((x) => !splibSeries || x.series === splibSeries).map((x) => x.school), splibSchool, '全部法術系');
    const q = text(document.getElementById('splib-q').value).toLowerCase();
    const items = spdb.items.filter((x) => (!splibSeries || x.series === splibSeries) && (!splibSchool || x.school === splibSchool)
      && (!q || SP_FIELDS.some((k) => String(x[k] || '').toLowerCase().includes(q)))).sort(spSort);
    const ul = document.getElementById('splib-list');
    const add = (x) => {
      if (!state.spells) state.spells = { mode: 'fixed', schools: [], list: [] };
      state.spells.list.push(Object.assign(TC.blankSpell(), Object.fromEntries(['name', 'rules', 'RNG', 'STR', 'D', 'AS', 'SC', 'text'].map((k) => [k, x[k] || '']))));
      spdlg.close(); rerender();
    };
    ul.replaceChildren(...(items.length ? items.map((x) => el('li', null,
      el('img', { class: 'icon', src: 'icons/spell.png', alt: '法術' }),
      el('div', { class: 'wl-main' },
        el('div', { class: 'wl-name' }, x.name, ' ', el('span', { class: 'wl-rules' }, x.rules || '')),
        el('div', { class: 'wl-stats' }, `RNG ${x.RNG || '-'}　STR ${x.STR || '-'}　D ${x.D || '-'}　AS ${x.AS || '-'}　SC ${x.SC || '-'}`),
        el('div', { class: 'wl-where' }, spGroup(x))),
      el('div', { class: 'wl-btns' }, el('button', { type: 'button', class: 'primary', onclick: () => add(x) }, '加入'))))
      : [el('li', { class: 'empty' }, spdb.items.length ? '沒有符合的法術' : '法術庫是空的')]));
  }
  document.getElementById('splib-series').addEventListener('change', (e) => { splibSeries = e.target.value; splibSchool = ''; renderSpellLib(); });
  document.getElementById('splib-school').addEventListener('change', (e) => { splibSchool = e.target.value; renderSpellLib(); });
  document.getElementById('splib-q').addEventListener('input', renderSpellLib);
  document.getElementById('splib-close').addEventListener('click', () => spdlg.close());
  document.getElementById('btn-spells').addEventListener('click', async () => { show('spells'); if (!spdb) await loadSpdb(); else renderSpList(); });
  spIn('q').addEventListener('input', () => spdb && renderSpList());
  spIn('new').addEventListener('click', () => spdb && newSp());
  spIn('reload').addEventListener('click', loadSpdb);
  spIn('save').addEventListener('click', () => saveSp(false));
  spIn('delete').addEventListener('click', () => saveSp(true));
  spIn('form').addEventListener('submit', (e) => e.preventDefault());

  // ---------- 規則快查（quickref.json 內容只能看）：左邊分類 › 主題、右邊展開段；搜尋；[關鍵字] 點了跳到關鍵字頁 ----------
  let qrdb = null, qrIdx = null, qrIdxOf = null, qrSel = null;
  function qrKwInline(str) {
    const frag = document.createDocumentFragment();
    if (kwdb && qrIdxOf !== kwdb) { qrIdx = KWX.buildIndex(kwdb); qrIdxOf = kwdb; }
    String(str || '').split(/(\[[^\]]+\])/).forEach((part) => {
      const m = part.match(/^\[([^\]]+)\]$/);
      if (!m) { if (part) frag.append(part); return; }
      const it = qrIdx ? KWX.lookup(qrIdx, m[1]) : null;
      frag.append(it ? el('button', { type: 'button', class: 'kwlink', title: `看「${it.name}」`, onclick: async () => {
        show('keywords'); if (!kwdb) await loadKwdb();
        document.getElementById('kw-q').value = ''; editKw(it.id);
      } }, m[1]) : el('span', { class: 'kwref' }, m[1]));
    });
    return frag;
  }
  function renderQr() {
    const q = document.getElementById('qr-q').value;
    const cnt = document.getElementById('qr-count');
    if (!qrdb) { cnt.textContent = '讀取中…'; return; }
    if (kwdb) window.TaktikQR.fillKeywords(qrdb, kwdb.items);
    renderQrTree();
    if (qrEditing) return;
    const main = document.getElementById('qr-list');
    const head = document.getElementById('qr-main-title');
    const opts = { kwInline: qrKwInline, iconBase: 'icons/qr/' };
    if (q.trim()) {
      const r = window.TaktikQR.render(main, qrdb, Object.assign({ q }, opts));
      head.textContent = '搜尋結果';
      cnt.textContent = `找到 ${r.sections} 個主題、${r.rows} 列`;
      return;
    }
    cnt.textContent = `${qrdb.title || '規則快查表'}・版本 ${qrdb.version || '—'}・${qrdb.sections.length} 個主題`;
    const cats = window.TaktikQR.categories(qrdb);
    const sec = qrdb.sections.find((s) => s.id === qrSel);
    if (!sec) {
      head.textContent = '從左邊選一個主題';
      main.replaceChildren(el('p', { class: 'hint' }, '左邊依分類列出所有主題；上方搜尋會直接列出符合的表格列。按「編輯分類」可以新增、改名、排序分類，或把主題移到別的分類（圖鑑也會跟著變）。'));
      return;
    }
    const cat = cats.find((c) => c.list.includes(sec));
    head.textContent = `${cat ? `${cat.no}.${cat.list.indexOf(sec) + 1} ` : ''}${sec.title}`;
    window.TaktikQR.renderTopic(main, sec, opts);
  }
  // 左邊：分類 › 主題
  function renderQrTree() {
    const ul = document.getElementById('qr-tree');
    const q = document.getElementById('qr-q').value.trim();
    ul.replaceChildren();
    window.TaktikQR.categories(qrdb).forEach((c) => {
      ul.append(el('li', { class: 'qr-tcat' }, `${c.no}. ${c.title}`));
      c.list.forEach((s, i) => ul.append(el('li', null, el('button', { type: 'button', class: 'kw-item' + (s.id === qrSel && !q && !qrEditing ? ' current' : ''), onclick: () => {
        qrSel = s.id; qrEditing = false; document.getElementById('qr-q').value = ''; renderQr();
      } }, `${c.no}.${i + 1} ${s.title}`))));
    });
  }

  // ---------- 編輯分類（存在 quickrefcats.json；主題用標題對應） ----------
  const QRC_PATH = 'quickrefcats.json';
  let qrEditing = false, qrCatsDraft = null;
  async function fetchQrCats() {
    let d = null;
    try { d = await R.loadUnit(QRC_PATH); } catch (e) {
      try { const r = await fetch(QRC_PATH, { cache: 'no-cache' }); if (r.ok) d = await r.json(); } catch (e2) { /* 用預設 */ }
    }
    return d && Array.isArray(d.cats) ? d : null;
  }
  function openQrCats() {
    qrEditing = true;
    qrCatsDraft = window.TaktikQR.getCats();
    document.getElementById('qr-q').value = '';
    renderQrTree();
    renderQrCats();
  }
  function renderQrCats() {
    const main = document.getElementById('qr-list');
    document.getElementById('qr-main-title').textContent = '編輯分類';
    const titles = qrdb.sections.map((s) => s.title);
    const used = new Set(qrCatsDraft.flatMap((c) => c.secs));
    const unassigned = titles.filter((t) => !used.has(t));
    const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; renderQrCats(); };
    // 主題的「移到」選單：其他分類，或「不分類」
    const moveSel = (fromCat, t) => {
      const sel = el('select', { 'aria-label': `把「${t}」移到`, onchange: () => {
        const to = sel.value;
        if (fromCat) fromCat.secs = fromCat.secs.filter((x) => x !== t);
        if (to !== '') qrCatsDraft[Number(to)].secs.push(t);
        renderQrCats();
      } }, el('option', { value: '__' }, '移到…'), qrCatsDraft.map((c, i) => (c === fromCat ? null : el('option', { value: String(i) }, `${i + 1}. ${c.title || '（未命名）'}`))), fromCat ? el('option', { value: '' }, '不分類（放「其他」）') : null);
      return sel;
    };
    const box = el('div', { class: 'qrc' });
    qrCatsDraft.forEach((c, ci) => {
      const card = el('div', { class: 'qrc-cat' },
        el('div', { class: 'qrc-head' },
          el('span', { class: 'qrc-no' }, `${ci + 1}.`),
          el('input', { value: c.title, placeholder: '分類名稱', 'aria-label': '分類名稱', oninput: (e) => { c.title = e.target.value; } }),
          el('input', { value: c.en || '', placeholder: 'English（可空白）', 'aria-label': '英文名稱', class: 'qrc-en', oninput: (e) => { c.en = e.target.value; } }),
          el('button', { type: 'button', title: '往上', onclick: () => move(qrCatsDraft, ci, -1) }, '↑'),
          el('button', { type: 'button', title: '往下', onclick: () => move(qrCatsDraft, ci, 1) }, '↓'),
          el('button', { type: 'button', title: '刪除這個分類（裡面的主題變成不分類）', onclick: () => { if (!c.secs.length || confirm(`刪除「${c.title}」？裡面的主題會變成不分類（放在「其他」）。`)) { qrCatsDraft.splice(ci, 1); renderQrCats(); } } }, '刪除')),
        el('ul', { class: 'qrc-secs' }, c.secs.map((t, si) => el('li', null,
          el('span', { class: 'qrc-t' + (titles.includes(t) ? '' : ' missing') }, `${ci + 1}.${si + 1} ${t}`, titles.includes(t) ? null : '（快查表裡已經沒有這個主題）'),
          el('button', { type: 'button', title: '往上', onclick: () => move(c.secs, si, -1) }, '↑'),
          el('button', { type: 'button', title: '往下', onclick: () => move(c.secs, si, 1) }, '↓'),
          moveSel(c, t)))),
        c.secs.length ? null : el('p', { class: 'hint' }, '這個分類還沒有主題：用其他分類主題旁的「移到…」放進來。'));
      box.append(card);
    });
    box.append(el('button', { type: 'button', class: 'qrc-add', onclick: () => {
      qrCatsDraft.push({ id: 'c-' + Date.now().toString(36), title: '新分類', en: '', secs: [] });
      renderQrCats();
      const ins = main.querySelectorAll('.qrc-head input:not(.qrc-en)'); const last = ins[ins.length - 1]; if (last) { last.focus(); last.select(); }
    } }, '＋ 新增分類'));
    if (unassigned.length) box.append(el('div', { class: 'qrc-cat qrc-un' }, el('div', { class: 'qrc-head' }, el('b', null, '不分類（圖鑑裡放在最後的「其他」）')),
      el('ul', { class: 'qrc-secs' }, unassigned.map((t) => el('li', null, el('span', { class: 'qrc-t' }, t), moveSel(null, t))))));
    const msg = el('span', { class: 'save-msg', role: 'status' });
    box.append(el('div', { class: 'qrc-actions' },
      el('button', { type: 'button', class: 'primary', onclick: () => saveQrCats(msg) }, '保存分類'),
      el('button', { type: 'button', onclick: () => { qrEditing = false; renderQr(); } }, '取消'), ' ', msg));
    main.replaceChildren(box);
  }
  async function saveQrCats(msg) {
    const fail = (t) => { msg.textContent = t; msg.className = 'save-msg err'; };
    const cats = qrCatsDraft.map((c) => ({ id: c.id || 'c-' + Math.random().toString(36).slice(2, 8), title: text(c.title), en: text(c.en), secs: c.secs.slice() }));
    if (cats.some((c) => !c.title)) return fail('每個分類都要有名稱。');
    if (!(await pageIsCurrent())) return fail(STALE_MSG.replace('；你填的內容已存成草稿，重新整理後按上方「繼續上次草稿」就會回來', ''));
    msg.textContent = '保存中…'; msg.className = 'save-msg';
    try {
      const res = await R.saveFile(QRC_PATH, { version: 1, cats }, `規則快查分類：${cats.map((c) => c.title).join('、')}`);
      window.TaktikQR.setCats(cats);
      qrEditing = false;
      renderQr();
      const m2 = document.getElementById('qr-count');
      m2.replaceChildren('分類已保存（圖鑑約 1 分鐘後更新） ', res.commitUrl ? el('a', { href: res.commitUrl, target: '_blank', rel: 'noopener' }, '看這次 commit') : '');
    } catch (e) {
      fail(`保存失敗：${e.message}`);
      if (e.status === 0 || e.status === 401 || e.status === 403) openSettings();
    }
  }
  document.getElementById('qr-edit-cats').addEventListener('click', () => { if (qrdb) openQrCats(); });
  document.getElementById('btn-quickref').addEventListener('click', async () => {
    show('quickref');
    renderQr();
    ensureKwdb().then(() => { qrIdxOf = null; if (!qrEditing) renderQr(); });
    if (!qrdb) {
      const [d, c] = await Promise.all([
        fetch('quickref.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetchQrCats()]);
      if (c) window.TaktikQR.setCats(c.cats);
      qrdb = d;
      renderQr();
    }
  });
  document.getElementById('qr-q').addEventListener('input', () => { qrEditing = false; renderQr(); });
  document.getElementById('btn-keywords').addEventListener('click', async () => { show('keywords'); if (!kwdb) await loadKwdb(); else renderKwList(); });
  // ---------- 陣營／子陣營規則與戰術技能（armyrules.json）：玩家端可查 ----------
  // 一筆＝一個陣營（子陣營空白）或一個子陣營：前言、能力（含指揮官能力）、戰術技能；系列空白＝所有系列共用
  const AR_PATH = 'armyrules.json';
  let ardb = null;
  let arNeedSub = false; // 按「＋ 新增子陣營規則」開的：子陣營一定要填
  let arSel = null; // 目前編輯的 id；'new' = 新增中
  const arIn = (k) => document.getElementById('ar-' + k);
  async function fetchAr() {
    let d = null;
    try { d = await R.loadUnit(AR_PATH); } catch (e) {
      if (e.status !== 404) { try { const r = await fetch(AR_PATH, { cache: 'no-cache' }); if (r.ok) d = await r.json(); } catch (e2) { /* 用空的 */ } }
    }
    d = d || {};
    return { version: d.version || 1, items: Array.isArray(d.items) ? d.items : [] };
  }
  async function loadAr() { arIn('count').textContent = '讀取中…'; ardb = await fetchAr(); renderArList(); }
  const arWhere = (it) => (!it.faction && !it.subfaction ? (it.series ? `${it.series} › 通用規則（這個系列所有陣營共用）` : '通用（所有系列、所有陣營共用）') : [it.series || '所有系列', it.faction || '（未填陣營）', it.subfaction || '陣營共用'].join(' › '));
  const arHay = (it) => [it.series, it.faction, it.subfaction, it.name, it.intro,
    ...(it.abilities || []).flatMap((a) => [a.name, a.text]), ...(it.tactics || []).flatMap((t) => [t.name, t.timing, t.effect])].join('\n').toLowerCase();
  const arSort = (a, b) => [a.series || '', a.faction, a.subfaction ? 1 : 0, a.subfaction].join('/').localeCompare([b.series || '', b.faction, b.subfaction ? 1 : 0, b.subfaction].join('/'), 'zh-Hant');
  function renderArList() {
    const q = arIn('q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = ardb.items.slice().sort(arSort);
    const hits = all.filter((it) => { const h = arHay(it); return q.every((w) => h.includes(w)); });
    arIn('count').textContent = `${hits.length} / ${all.length} 筆（${all.reduce((n, it) => n + (it.tactics || []).length, 0)} 個戰術）`;
    let last = null;
    const rows = [];
    hits.forEach((it) => {
      const g = it.faction ? `${it.series || '所有系列'} › ${it.faction}` : it.series ? `${it.series} › 通用規則` : '通用（所有陣營共用）';
      if (g !== last) { last = g; rows.push(el('li', { class: 'ar-group' }, g)); }
      rows.push(el('li', null, el('button', { type: 'button', class: 'kw-item' + (it.id === arSel ? ' current' : ''), onclick: () => editAr(it.id) },
        el('span', { class: 'kw-item-name' }, it.subfaction ? it.subfaction : it.faction ? '陣營共用' : '通用'), ' ', el('span', { class: 'kw-item-en' }, it.name || ''),
        el('span', { class: 'kw-item-group' }, `能力 ${(it.abilities || []).length}・戰術 ${(it.tactics || []).length}`))));
    });
    arIn('list').replaceChildren(...rows);
    fillArDatalists();
  }
  // 系列／陣營／子陣營的建議清單（武器分類、這個檔案裡已有的）：陣營只列這個系列的、子陣營只列這個系列＋陣營的
  function fillArDatalists() {
    if (!ardb) return;
    // 和單位編輯的 ▾ 同一份來源：已存單位、武器庫、武器種類清單，再加上陣營規則
    const keys = (knownKeys || []).slice().concat(Object.keys((cats && cats.weapons) || {}).map((k) => k.split('/')));
    ardb.items.forEach((it) => keys.push([it.series, it.faction, it.subfaction]));
    if (!knownKeys) loadKnownKeys().then(fillArDatalists).catch(() => {});
    const ser = text(arIn('series').value), fac = text(arIn('faction').value);
    const pick = (i, f) => [...new Set(keys.filter(f).map((k) => k[i]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
    arIn('series').list.replaceChildren(...pick(0, () => true).map((v) => el('option', { value: v })));
    arIn('faction').list.replaceChildren(...pick(1, (k) => !ser || k[0] === ser).map((v) => el('option', { value: v })));
    arIn('subfaction').list.replaceChildren(...pick(2, (k) => (!ser || k[0] === ser) && (!fac || k[1] === fac)).map((v) => el('option', { value: v })));
  }
  const taRows = (v) => Math.min(14, Math.max(2, String(v || '').split('\n').length + 1));
  function arMoveBtns(row) {
    const mv = (d) => { const sib = d < 0 ? row.previousElementSibling : row.nextElementSibling; if (sib) row.parentNode.insertBefore(row, d < 0 ? sib : sib.nextElementSibling); };
    return el('span', { class: 'ar-btns' },
      el('button', { type: 'button', title: '往上移', 'aria-label': '往上移', onclick: () => mv(-1) }, '↑'),
      el('button', { type: 'button', title: '往下移', 'aria-label': '往下移', onclick: () => mv(1) }, '↓'),
      el('button', { type: 'button', title: '刪除', 'aria-label': '刪除', onclick: () => row.remove() }, '×'));
  }
  function arAbilRow(a) {
    a = a || {};
    const row = el('div', { class: 'ar-item ar-abil' });
    row.append(el('div', { class: 'ar-item-head' }, el('input', { class: 'ar-a-name', value: a.name || '', placeholder: '能力名稱 English（例：指揮官能力Commander Abilities）', 'aria-label': '能力名稱' }), arMoveBtns(row)),
      el('textarea', { class: 'ar-a-text', rows: String(taRows(a.text)), 'aria-label': '能力說明' }, a.text || ''));
    return row;
  }
  const wToLine = (w) => [`${w.name || ''}${w.rules ? ' [' + w.rules + ']' : ''}`, w.RNG, w.STR, w.D, w.AS, w.RL].map((x) => text(x == null ? '' : String(x))).join('｜');
  function lineToW(l) {
    const c = l.split(/[｜|]/).map((x) => x.trim());
    const m = c[0].match(/^(.*?)\s*[\[［]([^\]］]*)[\]］]\s*$/);
    return { name: (m ? m[1] : c[0]).trim(), rules: m ? m[2].trim() : '', RNG: c[1] || '', STR: c[2] || '', D: c[3] || '', AS: c[4] || '', RL: c[5] || '-' };
  }
  function arTacRow(t) {
    t = t || {};
    const row = el('div', { class: 'ar-item ar-tac' });
    const ws = (t.weapons || []).map(wToLine).join('\n');
    row.append(el('div', { class: 'ar-item-head' },
      el('input', { class: 'ar-t-name', value: t.name || '', placeholder: '戰術名稱 English', 'aria-label': '戰術名稱' }),
      el('label', { class: 'ar-tp' }, el('input', { class: 'ar-t-tp', value: t.tp || '', placeholder: '1、1/2', 'aria-label': 'TP（可寫 1/2 這種兩段）' }), 'TP'),
      arMoveBtns(row)),
      el('label', null, '時機', el('textarea', { class: 'ar-t-timing', rows: String(taRows(t.timing)) }, t.timing || '')),
      el('label', null, '效果', el('textarea', { class: 'ar-t-effect', rows: String(taRows(t.effect)) }, t.effect || '')),
      el('label', null, '附帶武器（選填；一行一把：名稱 [特規]｜RNG｜STR｜D｜AS｜RL）', el('textarea', { class: 'ar-t-weapons', rows: String(ws ? taRows(ws) : 1) }, ws)));
    return row;
  }
  function fillArForm(it, isSub) {
    arIn('fields').hidden = false;
    arIn('series').value = it.series || '';
    arIn('faction').value = it.faction || '';
    arIn('subfaction').value = it.subfaction || '';
    arIn('name').value = it.name || '';
    arIn('intro').value = it.intro || '';
    arIn('abil-list').replaceChildren(...(it.abilities || []).map(arAbilRow));
    arIn('tac-list').replaceChildren(...(it.tactics || []).map(arTacRow));
    fillArDatalists();
    renderArKws();
    arIn('badge').hidden = false;
    arIn('badge').textContent = isSub ? '子陣營' : '陣營';
    arIn('delete').disabled = !arSel || arSel === 'new';
    arIn('msg').textContent = '';
  }
  // 這個陣營的關鍵字：陣營自己的在前、整個系列的在後；點了到關鍵字表單編輯
  const GENERIC_SUB = ['戰團', '軍團', '盾衛團', '萬夫團', '陰謀團', '王朝', '勢力', '蟲群', '政權'];
  async function renderArKws() {
    const s = text(arIn('series').value), f = text(arIn('faction').value);
    arIn('kw-sec').hidden = !s || !f || !!text(arIn('subfaction').value);
    if (arIn('kw-sec').hidden) return;
    await ensureKwdb();
    if (s !== text(arIn('series').value) || f !== text(arIn('faction').value)) return;
    const own = (it) => (it.scope || []).includes(`${s}/${f}`);
    const list = (kwdb ? kwdb.items : []).filter((it) => (own(it) || (it.scope || []).includes(s)) && !GENERIC_SUB.includes(it.name))
      .sort((a, b) => (own(b) ? 1 : 0) - (own(a) ? 1 : 0) || KWX.byAlpha(a, b));
    arIn('kw-list').replaceChildren(...list.map((it) => el('li', null, el('button', { type: 'button', class: 'kw-item', onclick: () => openArKw(it.id) },
      el('span', { class: 'kw-item-name' }, it.name), ' ', el('span', { class: 'kw-item-en' }, it.en || ''),
      el('span', { class: 'kw-item-group' }, own(it) ? '陣營' : '系列'),
      scoreSummary(it) ? el('span', { class: 'kw-item-score' }, scoreSummary(it)) : null))));
  }
  async function openArKw(id, scope) {
    await ensureKwdb();
    show('keywords');
    document.getElementById('kw-q').value = '';
    if (id) editKw(id);
    else { newKw(false); kwIn('scope').value = scope; }
    kwIn('back').hidden = false;
  }
  arIn('kw-fac').addEventListener('click', () => openArKw(null, `${text(arIn('series').value)}/${text(arIn('faction').value)}`));
  arIn('kw-ser').addEventListener('click', () => openArKw(null, text(arIn('series').value)));
  kwIn('back').addEventListener('click', () => { show('rules'); renderArKws(); });
  ['series', 'faction', 'subfaction'].forEach((k) => arIn(k).addEventListener('change', renderArKws));
  function editAr(id) {
    const it = ardb.items.find((x) => x.id === id);
    if (!it) return;
    arSel = id;
    arIn('form-title').textContent = arWhere(it);
    arNeedSub = false;
    fillArForm(it, !!it.subfaction);
    renderArList();
  }
  function newAr(isSub) {
    arSel = 'new';
    arNeedSub = isSub;
    const cur = ardb.items.find((x) => x.id === arSel);
    arIn('form-title').textContent = isSub ? '新增子陣營規則' : '新增陣營規則（子陣營空白＝整個陣營共用）';
    fillArForm(cur || { series: arIn('series').value, faction: arIn('faction').value }, isSub);
    arIn(isSub ? 'subfaction' : 'name').focus();
    renderArList();
  }
  function readArForm() {
    const abilities = [...arIn('abil-list').querySelectorAll('.ar-abil')].map((r) => ({ name: text(r.querySelector('.ar-a-name').value), text: r.querySelector('.ar-a-text').value.replace(/\s+$/, '') }))
      .filter((a) => a.name || text(a.text));
    const tactics = [...arIn('tac-list').querySelectorAll('.ar-tac')].map((r) => ({
      name: text(r.querySelector('.ar-t-name').value), tp: text(r.querySelector('.ar-t-tp').value),
      timing: text(r.querySelector('.ar-t-timing').value), effect: r.querySelector('.ar-t-effect').value.trim(),
      weapons: r.querySelector('.ar-t-weapons').value.split('\n').map((l) => l.trim()).filter(Boolean).map(lineToW),
    })).filter((t) => t.name || t.effect);
    return { series: text(arIn('series').value), faction: text(arIn('faction').value), subfaction: text(arIn('subfaction').value),
      name: text(arIn('name').value), intro: arIn('intro').value.trim(), abilities, tactics };
  }
  async function saveAr(remove) {
    const msg = arIn('msg');
    const fail = (t) => { msg.textContent = t; msg.className = 'save-msg err'; };
    if (!arSel) return fail('先從左邊選一筆，或按「＋ 新增」。');
    const form = readArForm();
    if (!remove && !form.faction && !form.subfaction && !confirm(form.series ? `陣營空白＝${form.series}所有陣營共用，確定這樣保存？` : '系列和陣營都空白＝通用（所有系列、所有陣營都能用），確定這樣保存？')) return;
    if (!remove && !form.faction && form.subfaction) return fail('子陣營規則要填陣營。');
    if (!remove && arNeedSub && !form.subfaction) return fail('子陣營規則要填子陣營。');
    if (!remove && !form.name) form.name = form.subfaction || form.faction || '通用戰術';
    if (remove && !confirm(`刪除「${arWhere(form)}」的規則和戰術？\n（檔案歷史裡還找得到）`)) return;
    if (!(await pageIsCurrent())) return fail(STALE_MSG.replace('；你填的內容已存成草稿，重新整理後按上方「繼續上次草稿」就會回來', ''));
    msg.textContent = '保存中…'; msg.className = 'save-msg';
    try {
      const latest = await fetchAr();
      const id = arSel === 'new' ? 'ar-' + Date.now().toString(36) : arSel;
      const i = latest.items.findIndex((x) => x.id === id);
      if (!remove) {
        const dup = latest.items.find((x) => x.id !== id && (x.series || '') === form.series && x.faction === form.faction && (x.subfaction || '') === form.subfaction);
        if (dup && !confirm(`「${arWhere(form)}」已經有一筆了，還是要另外保存？（建議回到那一筆修改）`)) { msg.textContent = ''; return; }
      }
      if (remove) { if (i >= 0) latest.items.splice(i, 1); }
      else if (i >= 0) latest.items[i] = Object.assign({ id }, form);
      else latest.items.push(Object.assign({ id }, form));
      const label = remove ? '刪除' : (arSel === 'new' ? '新增' : '更新');
      const res = await R.saveFile(AR_PATH, latest, `陣營規則${label}：${arWhere(form)}`);
      ardb = latest;
      arSel = remove ? null : id;
      arNeedSub = false;
      renderArList();
      if (remove) { arIn('form-title').textContent = '已刪除，從左邊再選一筆'; arIn('fields').hidden = true; arIn('badge').hidden = true; }
      else { arIn('form-title').textContent = arWhere(form); arIn('badge').textContent = form.subfaction ? '子陣營' : '陣營'; }
      arIn('delete').disabled = !arSel || arSel === 'new';
      msg.replaceChildren(`已${label}（玩家端約 1 分鐘後更新） `, res.commitUrl ? el('a', { href: res.commitUrl, target: '_blank', rel: 'noopener' }, '看這次 commit') : '');
      msg.className = 'save-msg ok';
    } catch (e) {
      fail(`保存失敗：${e.message}`);
      if (e.status === 0 || e.status === 401 || e.status === 403) openSettings();
    }
  }
  document.getElementById('btn-rules').addEventListener('click', async () => { show('rules'); if (!ardb) await loadAr(); else renderArKws(); });
  arIn('q').addEventListener('input', () => { if (ardb) renderArList(); });
  arIn('series').addEventListener('input', fillArDatalists);
  arIn('faction').addEventListener('input', fillArDatalists);
  arIn('reload').addEventListener('click', loadAr);
  arIn('new-fac').addEventListener('click', () => { if (ardb) newAr(false); });
  arIn('new-sub').addEventListener('click', () => { if (ardb) newAr(true); });
  arIn('abil-add').addEventListener('click', () => { const r = arAbilRow(); arIn('abil-list').append(r); r.querySelector('input').focus(); });
  arIn('tac-add').addEventListener('click', () => { const r = arTacRow(); arIn('tac-list').append(r); r.querySelector('input').focus(); });
  arIn('form').addEventListener('submit', (e) => { e.preventDefault(); saveAr(false); });
  arIn('delete').addEventListener('click', () => saveAr(true));

  document.getElementById('kw-q').addEventListener('input', () => kwdb && renderKwList());
  document.getElementById('kw-reload').addEventListener('click', loadKwdb);
  [['sc-add-shield', 'shield'], ['sc-add-spell', 'spell']].forEach(([id, type]) => kwIn(id).addEventListener('click', () => {
    const used = new Set([...kwIn('sc-list').querySelectorAll('.sc-key')].map((i) => i.value));
    const r = scRow({ key: used.has(text(kwIn('name').value)) ? '' : text(kwIn('name').value), algo: { type } });
    kwIn('sc-list').append(r); r.querySelector('.sc-key').focus();
  }));
  kwIn('sc-add').addEventListener('click', () => {
    const used = new Set([...kwIn('sc-list').querySelectorAll('.sc-key')].map((i) => i.value));
    const r = scRow({ key: used.has(text(kwIn('name').value)) ? '' : text(kwIn('name').value) });
    kwIn('sc-list').append(r); r.querySelector('.sc-key').focus();
  });
  // 重算全部單位：用目前的關鍵字分數重算，列出會變的，確認後一個一個存回 GitHub
  kwIn('recalc').addEventListener('click', async () => {
    const msg = kwIn('msg');
    const btn = kwIn('recalc');
    if (!(await pageIsCurrent())) { msg.textContent = STALE_MSG.replace('；你填的內容已存成草稿，重新整理後按上方「繼續上次草稿」就會回來', ''); msg.className = 'save-msg err'; return; }
    btn.disabled = true; msg.className = 'save-msg'; msg.textContent = '讀取所有單位…';
    try {
      await ensureKwdb(); applyCompound();
      let list;
      try { list = await R.loadBundle('units', 'units.json', true); } catch (e) { list = await R.loadBundle('units', 'units.json', false); }
      const lib = await optLib();
      const changes = [];
      list.filter((x) => x && x.path && x.data).forEach((x) => {
        const r = C.scoreUnit(JSON.parse(JSON.stringify(x.data)));
        const old = x.data.result ? x.data.result.total : null;
        const syn = JSON.parse(JSON.stringify({ ...x.data, options: x.data.options || [], weapons: x.data.weapons || [], optionWeapons: x.data.optionWeapons || [] }));
        const oc = C.syncOptionPts(syn, r, lib);
        const ocFrom = text(((syn.profiles || [])[0] || {}).stats && syn.profiles[0].stats.OC);
        const ocNew = C.applyOC(syn, r) ? `（OC ${ocFrom || '—'} → ${r.oc}）` : '';
        if (old !== r.total || oc.length || ocNew) changes.push({ x, r, old, opt: syn.options, syn, oc, ocNew });
      });
      if (!changes.length) { msg.textContent = `全部 ${list.length} 個單位的分數、OC 和選項加價都沒有變。`; msg.className = 'save-msg ok'; return; }
      const lines = changes.map((c) => `${c.x.data.name}：${c.old === c.r.total ? c.r.total : `${c.old == null ? '—' : c.old} → ${c.r.total}`}${c.ocNew}${c.oc.length ? `（選項 ${c.oc.map((o) => `${o.from}→${o.to}`).join('、')}）` : ''}`);
      if (!confirm(`${changes.length} 個單位的分數、OC 或選項加價會變：\n\n${lines.slice(0, 40).join('\n')}${lines.length > 40 ? `\n…還有 ${lines.length - 40} 個` : ''}\n\n確定要存回 GitHub？`)) { msg.textContent = '沒有存。'; return; }
      let done = 0;
      for (const c of changes) {
        msg.textContent = `存回中… ${done}/${changes.length}`;
        const data = Object.assign({}, c.x.data, { options: c.opt, ...(c.syn.profiles ? { profiles: c.syn.profiles } : {}), ...(c.syn.crew ? { crew: c.syn.crew } : {}), ...(c.x.data.weapons ? { weapons: c.syn.weapons } : {}), ...(c.x.data.optionWeapons ? { optionWeapons: c.syn.optionWeapons } : {}), result: { total: c.r.total, steps: c.r.steps, warnings: c.r.warnings } });
        await R.saveFile(c.x.path, data, `重算分數：${c.x.data.name}（${c.old == null ? '—' : c.old} → ${c.r.total}）`);
        done++;
      }
      msg.textContent = `已重算並存回 ${done} 個單位（玩家端約 1 分鐘後更新）。`; msg.className = 'save-msg ok';
    } catch (e) {
      msg.textContent = `重算失敗：${e.message}`; msg.className = 'save-msg err';
      if (e.status === 0 || e.status === 401 || e.status === 403) openSettings();
    } finally { btn.disabled = false; }
  });
  ensureKwdb();
  function newKw(comp) {
    kwSel = 'new';
    fillKwForm(comp ? { group: '複合關鍵字', includes: [] } : { group: (kwdb && kwdb.groups[0]) || '通用關鍵字' });
    if (kwdb) renderKwList();
    kwIn('name').focus();
  }
  document.getElementById('kw-new').addEventListener('click', () => newKw(false));
  document.getElementById('kw-new-comp').addEventListener('click', () => newKw(true));
  kwIn('inc-add').addEventListener('click', () => { const li = incRow(''); kwIn('inc-list').append(li); li.querySelector('input').focus(); });
  kwIn('switch').addEventListener('click', () => setKwKind(kwKind === 'compound' ? 'rule' : 'compound'));
  document.getElementById('kw-form').addEventListener('submit', (e) => { e.preventDefault(); saveKw(false); });
  document.getElementById('kw-delete').addEventListener('click', () => saveKw(true));

  // ---------- GitHub 設定 ----------
  const dlg = document.getElementById('dlg-settings');
  const cfgIn = (k) => document.getElementById('cfg-' + k);
  const cfgStatus = (t, cls) => { const s = document.getElementById('cfg-status'); s.textContent = t; s.className = 'dlg-status ' + (cls || ''); };
  function openSettings() {
    const c = R.getConfig();
    cfgIn('token').value = c.token || '';
    cfgStatus(c.token ? '已有權杖（可保存）' : '尚未填權杖：可以讀取、不能保存');
    if (!dlg.open) dlg.showModal();
  }
  const readCfgForm = () => ({ token: cfgIn('token').value.trim() });
  document.getElementById('btn-settings').addEventListener('click', openSettings);
  document.getElementById('cfg-test').addEventListener('click', async () => {
    const prev = R.getConfig();
    R.setConfig(readCfgForm());
    cfgStatus('測試中…');
    try {
      const t = await R.test();
      if (t.hasToken && t.canPush) cfgStatus(`連線成功：${t.fullName}，這個權杖可以保存。`, 'ok');
      else if (t.hasToken) cfgStatus(`讀得到 ${t.fullName}，但不能保存：${t.pushError}`, 'err');
      else cfgStatus(`讀得到 ${t.fullName}（沒填權杖，不能保存）。`, 'ok');
    } catch (e) { cfgStatus(`失敗：${e.message}`, 'err'); }
    R.setConfig(prev);
  });
  document.getElementById('cfg-clear').addEventListener('click', () => { cfgIn('token').value = ''; R.setConfig(Object.assign(R.getConfig(), { token: '' })); cfgStatus('已清除這台電腦上的權杖。'); });
  document.getElementById('form-settings').addEventListener('submit', (e) => {
    if (e.submitter && e.submitter.value === 'save') {
      if (!R.setConfig(readCfgForm())) { e.preventDefault(); cfgStatus('這個瀏覽器不允許儲存設定（可能是無痕模式）。', 'err'); }
    }
  });

  // ---------- 綁定 ----------
  document.getElementById('in-series').addEventListener('input', (e) => { state.series = e.target.value; saveDraft(); });
  document.getElementById('in-faction').addEventListener('input', (e) => { state.faction = e.target.value; saveDraft(); });
  document.getElementById('in-subfaction').addEventListener('input', (e) => { state.subfaction = e.target.value; saveDraft(); });
  document.getElementById('in-kind').addEventListener('change', (e) => setKind(e.target.value));
  document.getElementById('btn-confirm').addEventListener('click', confirmScore);
  document.getElementById('btn-back').addEventListener('click', () => { rerender(); show('edit'); });
  document.getElementById('btn-save').addEventListener('click', save);
  document.getElementById('btn-list').addEventListener('click', showList);
  document.getElementById('btn-new').addEventListener('click', () => {
    if (!confirm('清空目前的資料卡，開一張新的？（沒保存的內容會不見）')) return;
    state = blankCard(); rerender(); show('edit');
  });

  // 刷新：先把正在編輯的資料卡存成草稿、記住在哪個畫面，再用新網址重新載入（不會拿到瀏覽器快取的舊網頁）
  const RESUME_KEY = 'taktik-resume-v1';
  document.getElementById('btn-refresh').addEventListener('click', () => {
    const view = views.find((x) => !document.getElementById('view-' + x).hidden) || 'edit';
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(state)); sessionStorage.setItem(RESUME_KEY, JSON.stringify({ view, at: Date.now() })); } catch (e) { /* 存不了就照常刷新 */ }
    const u = new URL(location.href);
    u.searchParams.delete('load'); u.searchParams.delete('view');
    u.searchParams.set('r', Date.now().toString(36));
    location.replace(u.toString());
  });
  let resume = null;
  try { resume = JSON.parse(sessionStorage.getItem(RESUME_KEY) || 'null'); sessionStorage.removeItem(RESUME_KEY); } catch (e) { resume = null; }
  if (resume && Date.now() - (resume.at || 0) > 10 * 60 * 1000) resume = null;
  if (resume) { const u = new URL(location.href); if (u.searchParams.has('r')) { u.searchParams.delete('r'); history.replaceState(null, '', u.toString()); } }

  // 開啟時：一律從空白卡開始（使用者要求）；有上次的草稿就多一個按鈕可以載回來（按「刷新」進來的直接接著編輯）
  const draft = loadDraft();
  state = blankCard();
  if (resume && draft) state = draft;
  else if (draft && (text(draft.name) || draft.profiles.some((p) => text(p.keywords)))) {
    const b = el('button', { type: 'button', onclick: () => { state = draft; b.remove(); rerender(); show('edit'); } }, `繼續上次草稿：${text(draft.name) || '未命名'}`);
    document.querySelector('.topbar nav').prepend(b);
  }
  rerender();
  show('edit');
  booted = true;
  loadCats().then(() => fillCatSelect(document.getElementById('in-category'), unitCatOpt()));
  // 刷新前在哪個畫面就回哪個
  if (resume && resume.view && resume.view !== 'edit') {
    const btn = { list: 'btn-list', weapons: 'btn-weapons', keywords: 'btn-keywords', rules: 'btn-rules', quickref: 'btn-quickref', spells: 'btn-spells' }[resume.view];
    if (resume.view === 'result') confirmScore();
    else if (btn) document.getElementById(btn).click();
  }

  // 網址 ?load=units/…json 直接打開已存單位；加 &view=result 直接顯示計分結果
  const qs = new URLSearchParams(location.search);
  if (qs.get('load')) {
    loadUnit(qs.get('load')).then(() => { if (qs.get('view') === 'result') confirmScore(); });
  }

  window.__taktik = { get state() { return state; }, set state(v) { state = normalize(v); rerender(); }, confirmScore, get cats() { return cats; }, loadCats, openWeaponEditor, save, get kwdb() { return kwdb; } };
})();
