// 單位資料卡（唯讀顯示）— 編輯器的結果頁和玩家端圖鑑共用，格式照 taktik_rules/11_資料卡格式.md。
// 需要先載入 calc.js（TaktikCalc）。
(function (global) {
  'use strict';
  const C = global.TaktikCalc;
  const STAT_KEYS = ['M', 'STR', 'FS', 'BS', 'CON', 'AGI', 'PER', 'INT', 'WP', 'DEF', 'HP', 'OC'];
  const WTYPES = {
    ranged: { label: '射擊', icon: 'ranged.png' },
    melee: { label: '近戰', icon: 'melee.png' },
    shield: { label: '盾牌', icon: 'shield.png' },
    grenade: { label: '手榴彈', icon: 'grenade.png' },
    multi: { label: '近戰＋射擊', icon: 'multi.png' },
    equipment: { label: '特殊裝備', icon: 'equipment.png' },
  };
  const isShootType = (t) => !t || t === 'ranged' || t === 'grenade';
  const text = (s) => String(s == null ? '' : s).trim();
  const strip = (s) => C.clean(s);

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => { if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c)); });
    return n;
  }

  const blankStats = () => Object.fromEntries(STAT_KEYS.map((k) => [k, '']));
  const fillStats = (s) => { const r = Object.assign(blankStats(), s || {}); delete r.WT; return r; }; // 舊存檔的 WT 已經由 OC 取代
  // OC：自動計算，編輯時也只顯示
  const ocCell = (st, edit) => (edit ? el('span', { class: 'oc-auto', title: 'OC 依裸裝分自動計算，不用填' }, text(st.OC) || '–') : text(st.OC));
  // ---------- 法術（SPELLS 表） ----------
  // card.spells = { mode, schools, list }
  //   mode 'pick'：可掌握的數量＝法術等級；list 是固定會的（占額度），其餘從 schools（法術庫的法術系）挑
  //   mode 'fixed'：只會 list 裡的法術，不能挑（數量可以少於法術等級）
  //   mode 'final'：組軍表定案後（挑好的已經放進 list）
  const blankSpell = () => ({ name: '', rules: '', RNG: '', STR: '-', D: '-', AS: '-', SC: '', text: '' });
  function normSpells(s) {
    if (!s || typeof s !== 'object') return null;
    const mode = ['pick', 'fixed', 'final'].includes(s.mode) ? s.mode : 'fixed';
    const schools = (Array.isArray(s.schools) ? s.schools : String(s.schools || '').split(/[、，,]/)).map((x) => text(x)).filter(Boolean);
    const list = (Array.isArray(s.list) ? s.list : []).map((x) => Object.assign(blankSpell(), x));
    return { mode, schools, list };
  }
  // 法術等級：關鍵字裡的 法術(X)、靈能者(LvX)、原力(LvX)、幽能(LvX)、靈能(X)、星神之力(X)（取最高）
  const SPELL_KW = /(法術|靈能者|靈能|原力|幽能|星神之力)\s*[(（]?\s*(?:Lv)?\s*(\d+)/g;
  function spellLevel(card) {
    const kws = [...(card.profiles || []).map((p) => p.keywords || ''), ...(card.crew || []).map((c) => c.keywords || ''), ...(card.composition || [])].join('、');
    let lv = 0;
    for (const m of kws.matchAll(SPELL_KW)) lv = Math.max(lv, parseInt(m[2], 10));
    return lv;
  }
  // 能掌握幾個：total 總數、fixed 固定的、pick 要挑的
  function spellQuota(card) {
    const s = normSpells(card.spells);
    if (!s) return null;
    const lv = spellLevel(card);
    if (s.mode === 'pick') return { level: lv, total: lv, fixed: s.list.length, pick: Math.max(0, lv - s.list.length), schools: s.schools };
    return { level: lv, total: s.list.length, fixed: s.list.length, pick: 0, schools: [] };
  }
  // ---------- 載具卡（11_資料卡格式「單位卡（載具）」） ----------
  const V_STAT_KEYS = ['M', 'STR', 'CON', 'AGI', 'HP', 'OC'];
  const ARMOR_ROWS = [['turret', 'Turret'], ['hull', 'Hull'], ['shield', 'Shield']];
  const FACES = [['F', 'Front'], ['S', 'Side'], ['R', 'Rear'], ['T', 'Top']];
  const blankArmor = () => ({ turret: { F: '', S: '', R: '', T: '' }, hull: { F: '', S: '', R: '', T: '' }, shield: { F: '', S: '', R: '', T: '', HP: '' } });
  function normArmor(a) {
    const b = blankArmor();
    a = a || {};
    ARMOR_ROWS.forEach(([k]) => Object.assign(b[k], a[k] || {}));
    return b;
  }
  const rowUsed = (r, hp) => FACES.some(([f]) => text(r[f])) || (hp && text(r.HP));
  /**
   * 載具能力值表：M STR CON AGI ｜ DEF: Front Side Rear Top ｜ HP OC
   * 每一列裝甲（Turret／Hull／Shield）一行；M～AGI、HP、OC 寫在第一行（OC 自動計算，不能填）；Shield 行的 HP＝護盾 HP（藍字）
   * cell(get, set, cls) → 節點（編輯器傳可編輯欄位；唯讀時傳文字）
   */
  function vehicleStats(p, cell, edit) {
    p.armor = normArmor(p.armor);
    const a = p.armor;
    const st = p.stats;
    // 唯讀：沒填的行不顯示；Hull 在沒有 Turret 時一定顯示（只有砲塔的，例：伺服砲塔，就不顯示空的 Hull）
    const rows = edit ? ARMOR_ROWS : ARMOR_ROWS.filter(([k]) => rowUsed(a[k], k === 'shield') || (k === 'hull' && !rowUsed(a.turret)));
    const t = el('table', { class: 'stats vstats' },
      el('colgroup', null, ['m', 'str', 'con', 'agi', 'lbl', 'f', 's', 'r', 't', 'hp', 'oc'].map((c) => el('col', { class: 'v-' + c }))),
      el('tr', { class: 'h' }, ['M', 'STR', 'CON', 'AGI'].map((k) => el('td', null, k)), el('td', { class: 'vsep' }, 'DEF:'),
        FACES.map(([, n]) => el('td', null, n)), el('td', { class: 'vsep' }, 'HP'), el('td', null, 'OC')));
    rows.forEach(([k, lbl], i) => {
      const r = a[k];
      const first = i === 0;
      const sc = (key) => (first ? cell(() => st[key], (v) => { st[key] = v; }) : '');
      const sh = k === 'shield';
      t.append(el('tr', { class: 'v' + (sh ? ' vshield' : '') },
        ['M', 'STR', 'CON', 'AGI'].map((key) => el('td', null, sc(key))),
        el('td', { class: 'vlbl vsep' }, lbl),
        FACES.map(([f]) => el('td', null, cell(() => r[f], (v) => { r[f] = v; }, sh ? 'blue' : null))),
        el('td', { class: 'vsep' }, sh ? cell(() => r.HP, (v) => { r.HP = v; }, 'blue') : sc('HP')),
        el('td', null, first ? ocCell(st, edit) : '')));
    });
    return t;
  }
  // 組員的 12 欄能力值（同步兵）
  function crewStats(c, cell) {
    return el('table', { class: 'stats' },
      el('tr', { class: 'h' }, STAT_KEYS.map((k) => el('td', null, k))),
      el('tr', { class: 'v' }, STAT_KEYS.map((k) => el('td', null, k === 'OC' ? '-' : cell(() => c.stats[k], (v) => { c.stats[k] = v; }, null, k)))));
  }
  const blankCrew = () => ({ name: '', keywords: '', stats: Object.fromEntries(STAT_KEYS.map((k) => [k, ''])) });
  function normCrew(list) {
    return (Array.isArray(list) ? list : []).map((c) => {
      const s = Object.assign(Object.fromEntries(STAT_KEYS.map((k) => [k, ''])), c.stats || {});
      if (!text(s.CON) && c.stats && c.stats.PH != null) s.CON = c.stats.PH; // 組員欄寫 PH 的當成 CON
      delete s.PH; delete s.WT;
      return { name: c.name || '', keywords: c.keywords || '', stats: s };
    });
  }
  // 存檔格式整理（舊格式：單一 keywords／stats；能力分數在另一欄）
  function normalize(c) {
    c = c || {};
    const card = {
      series: c.series || '', faction: c.faction || '', subfaction: c.subfaction || '', name: c.name || '',
      composition: Array.isArray(c.composition) ? c.composition : [],
      weapons: Array.isArray(c.weapons) ? c.weapons : [],
      optionWeapons: Array.isArray(c.optionWeapons) ? c.optionWeapons : [],
      options: Array.isArray(c.options) ? c.options : [],
      spells: normSpells(c.spells),
    };
    card.profiles = Array.isArray(c.profiles) && c.profiles.length
      ? c.profiles.map((p) => ({ name: p.name || '', keywords: p.keywords || '', stats: fillStats(p.stats) }))
      : [{ name: '', keywords: c.keywords || '', stats: fillStats(c.stats) }];
    if (c.kind === 'vehicle') {
      card.kind = 'vehicle';
      card.profiles = card.profiles.slice(0, 1);
      card.profiles[0].armor = normArmor((c.profiles && c.profiles[0] && c.profiles[0].armor) || {});
      card.crew = normCrew(c.crew);
    }
    card.abilities = (c.abilities || []).map((a) => {
      const t = String((a && a.text) || '');
      const sc = String(a && a.score != null ? a.score : '').trim();
      return { text: sc && isNaN(C.parseAbility({ text: t }).score) ? `${t} ${sc}` : t };
    });
    return card;
  }

  function statView(v, k, shieldOn) {
    const s = text(v);
    if ((k === 'DEF' || k === 'HP') && s.includes('/')) {
      const [a, b] = s.split('/');
      return el('span', null, a + '/', el('span', { class: shieldOn ? 'blue' : null }, b));
    }
    return s;
  }
  // 特規文字（「手槍、速射、爆彈」）：有傳關鍵字查詢（玩家端）時，查得到的變成可點的連結（藍字虛線）
  let KW = null; // render() 時設定：{ lookup(term) → 關鍵字 }
  function kwText(s) {
    s = strip(s);
    if (!KW || !global.TaktikKW) return s;
    const span = el('span');
    const link = (part) => {
      const it = KW.lookup(part);
      return it ? el('button', { type: 'button', class: 'kwlink', 'data-kw': it.id, title: `看「${it.name}」的說明` }, part) : part;
    };
    global.TaktikKW.split(s).forEach((part) => {
      const mv = part.match(/^(載具|機甲|巨獸|摩托)([(（])([^)）]+)([)）])$/); // 機甲(懸浮)：類型和移動方式各自連到說明
      if (mv) span.append(link(mv[1]), mv[2], link(mv[3]), mv[4]);
      else span.append(global.TaktikKW.isSep(part) ? part : link(part));
    });
    return span;
  }
  // 單位構成：[ ] 裡的特規用 7.5pt 藍字、括號拿掉；多種模型時模型名稱粗體
  function blueTags(s, boldNames) {
    const span = el('span');
    const names = (boldNames || []).filter(Boolean).sort((a, b) => b.length - a.length);
    const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameRe = names.length ? new RegExp('(' + names.map(esc).join('|') + ')') : null;
    String(s).split(/(\[[^\]]*\])/).forEach((part) => {
      if (/^\[.*\]$/.test(part)) span.append(el('span', { class: 'kwtag' }, kwText(part.slice(1, -1))));
      else if (part && nameRe) part.split(nameRe).forEach((q) => { if (q) span.append(names.includes(q) ? el('b', null, q) : q); });
      else if (part) span.append(part);
    });
    return span;
  }
  // 只列名稱的那行（陣營、子陣營能力）：查得到的跟關鍵字一樣可以點
  function abilityNames(s) {
    if (!KW || !KW.ability) return s;
    const span = el('span');
    s.split('、').forEach((part, i) => {
      const it = KW.ability(part) || KW.lookup(part);
      if (i) span.append('、');
      span.append(it ? el('button', { type: 'button', class: 'kwlink', 'data-kw': it.id, title: `看「${it.name}」的說明` }, part) : part);
    });
    return span;
  }
  // 「名稱 English：說明」→ 名稱到冒號粗體
  function abilityView(s) {
    s = strip(s);
    const i = s.indexOf('：');
    if (i < 0) return abilityNames(s);
    return el('span', null, el('b', null, s.slice(0, i + 1)), s.slice(i + 1));
  }
  // SPELLS 表：每個法術一列（圖示｜名稱 [特性]｜RNG STR D AS SC）＋效果一列
  function spellRows(list, iconBase) {
    const st = el('table', { class: 'wg sp-wg' },
      el('colgroup', null, ['name', 'rng', 'str', 'd', 'as', 'rl'].map((c) => el('col', { class: 'c-' + c }))),
      el('tr', { class: 'h' }, el('td', null, 'SPELLS'), ['RNG(”)', 'STR', 'D', 'AS', 'SC'].map((h) => el('td', { class: 'n' }, h))));
    (list || []).forEach((s) => {
      if (!text(s.name)) return;
      st.append(el('tr', null,
        el('td', null, el('img', { class: 'icon', src: (iconBase || 'icons/') + 'spell.png', alt: '法術' }), el('span', { class: 'wname' }, text(s.name)), ' ', el('span', { class: 'wrules' }, kwText(s.rules))),
        ...['RNG', 'STR', 'D', 'AS', 'SC'].map((k) => el('td', { class: 'n' }, el('span', null, text(s[k]) || '-')))));
      if (text(s.text)) st.append(el('tr', { class: 'eq-desc' }, el('td', { colspan: '6' }, spellText(s.text))));
    });
    return st;
  }
  // 法術庫頁用：一張只有 SPELLS 表的卡
  function spellTable(list, opts = {}) {
    KW = opts.keywords || null;
    const root = el('div', { class: 'card sp-card' }, spellRows(list, opts.iconBase));
    KW = null;
    return root;
  }
  // 法術效果：[ ] 裡查得到的變成關鍵字連結，其他拿掉括號
  function spellText(s) {
    const span = el('span');
    String(s || '').split(/(\[[^\]]+\])/).forEach((part) => {
      const m = part.match(/^\[([^\]]+)\]$/);
      if (!m) { if (part) span.append(part); return; }
      const it = KW ? KW.lookup(m[1]) : null;
      span.append(it ? el('button', { type: 'button', class: 'kwlink', 'data-kw': it.id, title: `看「${it.name}」的說明` }, m[1]) : m[1]);
    });
    return span;
  }
  // 近戰 STR 顯示成 合計(+X)；多種模型時只寫 +X
  function meleeStr(s, strValue) {
    const x = C.meleeX(s); // 「+6」或「13(+6)」都取 6，再用持有者的 STR 算合計
    if (isNaN(x) || isNaN(strValue)) return isNaN(x) ? text(s) : `+${x}`;
    return `${strValue + x}(+${x})`;
  }

  /**
   * @param card   存檔內容（會先 normalize）
   * @param result TaktikCalc.scoreUnit 的結果（可省略，省略時用存檔裡的 result.total）
   * @param opts   { iconBase: 'icons/' }
   */
  function render(card, result, opts = {}) {
    card = normalize(card);
    KW = opts.keywords || null;
    const iconBase = opts.iconBase || 'icons/';
    const total = result ? result.total : (opts.total != null ? opts.total : null);
    const strValue = result && !isNaN(result.strValue) ? result.strValue
      : (card.profiles.length === 1 ? C.firstNum(card.profiles[0].stats.STR) : NaN);
    const root = el('div', { class: 'card' });

    root.append(el('table', { class: 'bar-name' }, el('tr', null,
      el('td', null, card.name), el('td', { class: 'pts' }, total != null ? `${total}pts` : '—pts'))));

    const multi = card.profiles.length > 1;
    const vehicle = card.kind === 'vehicle';
    const roCell = (get, set, cls, k) => { const s = text(get()); return k === 'DEF' || k === 'HP' ? statView(s, k, false) : (cls ? el('span', { class: cls }, s) : s); };
    if (vehicle) {
      const p = card.profiles[0];
      root.append(el('div', { class: 'kw' }, kwText(p.keywords)));
      root.append(vehicleStats(p, roCell, false));
      card.crew.forEach((c) => {
        root.append(el('div', { class: 'prof-name' }, el('span', { class: 'pname' }, text(c.name)), ' ', el('span', { class: 'kwtag' }, '[', kwText(c.keywords), ']')));
        root.append(crewStats(c, roCell));
      });
    }
    if (!vehicle) card.profiles.forEach((p) => {
      if (!multi) root.append(el('div', { class: 'kw' }, kwText(p.keywords)));
      else root.append(el('div', { class: 'prof-name' }, el('span', { class: 'pname' }, text(p.name)), ' ', el('span', { class: 'kwtag' }, kwText(p.keywords))));
      const shieldOn = window.TaktikCalc.hasShield(p.keywords || '');
      root.append(el('table', { class: 'stats' },
        el('tr', { class: 'h' }, STAT_KEYS.map((k) => el('td', null, k))),
        el('tr', { class: 'v' }, STAT_KEYS.map((k) => el('td', null, statView(p.stats[k], k, shieldOn))))));
    });

    root.append(el('div', { class: 'gray' }, 'UNIT COMPOSITION'));
    const zh = (s) => text(s).replace(/\s+/g, '').replace(/[A-Za-z].*$/, '');
    const names = vehicle ? [zh(card.name), ...card.crew.map((c) => zh(c.name))].filter(Boolean)
      : multi ? card.profiles.map((p) => text(p.name).split(' ')[0]).filter(Boolean) : [];
    const comp = card.composition.filter((x) => text(x));
    if (comp.length) root.append(el('ul', { class: 'bul' }, comp.map((x) => el('li', null, blueTags(x, names)))));
    else root.lastChild.remove(); // 沒有內容就連標題也不顯示

    const abil = card.abilities.map((a) => C.parseAbility(a).text).filter((t) => text(t)); // 能力後面寫的分數輸出時隱藏
    if (abil.length) root.append(el('div', { class: 'gray' }, 'ABILITIES'), el('ul', { class: 'bul' }, abil.map((t) => el('li', null, abilityView(t)))));

    const tbl = el('table', { class: 'wg' },
      el('colgroup', null, ['name', 'rng', 'str', 'd', 'as', 'rl'].map((c) => el('col', { class: 'c-' + c }))),
      el('tr', { class: 'h' }, el('td', null, 'WARGEARS'), ['RNG(”)', 'STR', 'D', 'AS', 'RL'].map((h) => el('td', { class: 'n' }, h))));
    const addW = (tbl, w) => {
      // 複合武器：名稱一列（數值空白）＋每個模式一列（▶ 開頭）
      if (Array.isArray(w.modes) && w.modes.length) {
        const ht = WTYPES[w.type] ? w.type : 'ranged';
        tbl.append(el('tr', null,
          el('td', null, el('img', { class: 'icon', src: iconBase + WTYPES[ht].icon, alt: WTYPES[ht].label }), el('span', { class: 'wname' }, text(w.name)), ' ', el('span', { class: 'wrules' }, kwText(w.rules))),
          ...['RNG', 'STR', 'D', 'AS', 'RL'].map(() => el('td', { class: 'n' }))));
        (w.modes || []).forEach((m) => {
          const melee = C.modeType(m) === 'melee';
          const n = (k) => el('td', { class: 'n' }, el('span', null, k === 'STR' && melee ? meleeStr(m.STR, multi ? NaN : strValue) : text(m[k])));
          tbl.append(el('tr', { class: 'mode' },
            el('td', null, WTYPES[m.icon] ? el('img', { class: 'icon', src: iconBase + WTYPES[m.icon].icon, alt: WTYPES[m.icon].label })
                : el('img', { class: 'icon mode-icon', src: iconBase + 'mode.png', alt: '▶' }),
              el('span', { class: 'wname' }, text(m.name)), ' ', el('span', { class: 'wrules' }, kwText(m.rules))),
            n('RNG'), n('STR'), n('D'), n('AS'), n('RL')));
        });
        return;
      }
      // 特殊裝備：名稱列（數值都是 -）＋一整列說明（最後的分數不顯示）
      if (w.type === 'equipment') {
        if (!text(w.name)) return;
        tbl.append(el('tr', null,
          el('td', null, el('img', { class: 'icon', src: iconBase + WTYPES.equipment.icon, alt: WTYPES.equipment.label }),
            el('span', { class: 'wname' }, text(w.name)), ' ', el('span', { class: 'wrules' }, kwText(w.rules))),
          ...['RNG', 'STR', 'D', 'AS', 'RL'].map(() => el('td', { class: 'n' }, el('span', null, '-')))));
        const desc = C.parseAbility({ text: w.text }).text;
        if (text(desc)) tbl.append(el('tr', { class: 'eq-desc' }, el('td', { colspan: '6' }, abilityView(desc))));
        return;
      }
      if (!text(w.name) && !text(w.STR) && !text(w.RNG)) return;
      const type = WTYPES[w.type] ? w.type : 'ranged';
      const melee = type === 'multi' ? C.modeType(w) === 'melee' : !isShootType(type); // 近戰＋射擊圖示的單一武器看 RNG
      const n = (k) => el('td', { class: 'n' }, el('span', null, k === 'STR' && melee ? meleeStr(w.STR, multi ? NaN : strValue) : text(w[k])));
      tbl.append(el('tr', null,
        el('td', null, el('img', { class: 'icon', src: iconBase + WTYPES[type].icon, alt: WTYPES[type].label }),
          el('span', { class: 'wname' }, text(w.name)), ' ', el('span', { class: 'wrules' }, kwText(w.rules))),
        n('RNG'), n('STR'), n('D'), n('AS'), n('RL')));
      if (text(w.text)) tbl.append(el('tr', { class: 'eq-desc' }, el('td', { colspan: '6' }, abilityView(C.parseAbility({ text: w.text }).text))));
    };
    card.weapons.forEach((w) => addW(tbl, w));
    if (tbl.querySelectorAll('tr').length > 1) root.append(tbl); // 沒有武器就不顯示 WARGEARS
    // 法術：SPELLS 表（SC 放在 RL 那格）＋效果一列；可以挑的寫額度和法術系
    const sp = card.spells;
    if (sp && (sp.list.length || sp.schools.length)) {
      const st = spellRows(sp.list, iconBase);
      const q = spellQuota(card);
      if (sp.mode === 'pick' && q) {
        const sch = sp.schools.flatMap((x, i) => [i ? '、' : '', KW ? el('a', { class: 'splink', href: '#/spells?s=' + encodeURIComponent(x), title: `看「${x}」的法術` }, x) : el('b', null, x)]);
        st.append(el('tr', { class: 'eq-desc sp-quota' }, el('td', { colspan: '6' },
          `可掌握 ${q.total} 個法術（法術等級 ${q.level}）`, q.fixed ? `：上面 ${q.fixed} 個固定，` : '：',
          q.pick ? ['其餘 ', String(q.pick), ' 個從 ', ...sch, ' 挑選'] : '已經沒有可以挑的額度')));
      }
      root.append(st);
    }
    // 選項武器（替換用，玩家端顯示）
    if (opts.showOptionWeapons && card.optionWeapons.length) {
      const ot = el('table', { class: 'wg opt-wg' },
        el('colgroup', null, ['name', 'rng', 'str', 'd', 'as', 'rl'].map((c) => el('col', { class: 'c-' + c }))),
        el('tr', { class: 'h' }, el('td', null, 'WARGEAR OPTIONS 選項武器'), ['RNG(”)', 'STR', 'D', 'AS', 'RL'].map((h) => el('td', { class: 'n' }, h))));
      card.optionWeapons.forEach((w) => addW(ot, w));
      root.append(ot);
    }

    const optList = card.options.filter((o) => text(o.text));
    if (optList.length) {
      root.append(el('div', { class: 'gray' }, 'OPTIONS'));
      root.append(el('ul', { class: 'bul opts' }, optList.map((o) => {
        const li = el('li', { class: o.sub ? 'sub' : 'main' }, el('span', { class: 'otext' }, strip(o.text)));
        if (text(o.pts)) li.append(el('span', { class: 'leader' }), el('span', { class: 'opts-pts' }, o.pts));
        return li;
      })));
    }
    KW = null;
    return root;
  }

  global.TaktikCard = { render, normalize, normSpells, spellTable, blankSpell, spellLevel, spellQuota, STAT_KEYS, WTYPES, fillStats, ocCell, vehicleStats, crewStats, blankArmor, normArmor, blankCrew, normCrew };
})(window);
