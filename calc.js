// Taktik 步兵算分引擎 — 依照資料庫 01–06、12。改規則時同步改這裡。
(function (global) {
  'use strict';

  // ---------- 02 本體基數 ----------
  const STR_BASE = {
    '-1': 0.1, 0: 0.2, 1: 0.4, 2: 0.8, 3: 1.6, 4: 2.8, 5: 4.4, 6: 6.4, 7: 8.8, 8: 11.6, 9: 14.8,
    10: 18.4, 11: 22.4, 12: 26.8, 13: 31.6, 14: 36.8, 15: 42.4, 16: 48.4, 17: 54.8, 18: 61.6,
    19: 68.8, 20: 76.4, 21: 84.4, 22: 92.8, 23: 101.6, 24: 110.8, 25: 120.4, 26: 130.4,
    27: 140.8, 28: 151.6, 29: 162.8, 30: 174.4, 31: 186.4, 32: 198.8, 33: 211.6, 34: 224.8, 35: 238.4,
  };
  const ATTR_BASE = { 1: 0, 2: 0.1, 3: 0.8, 4: 1.6, 5: 3.2, 6: 6.4, 7: 12.8, 8: 25.6, 9: 51.2 };
  const ATTRS = ['FS', 'BS', 'CON', 'AGI', 'PER', 'INT', 'WP'];

  // ---------- 03 本體特規（乘） ----------
  const BODY_FIXED = {
    '容易起火': -0.2, '開頂': -0.2, '無法移動': -0.2,
    '愚笨': -0.1, '好戰': -0.1, '緩慢砲塔': -0.1,
    '載具': 0, '無人機': 0, '重甲': 0, '重裝': 0,
    '先攻衝鋒': 0.1, '迅捷': 0.1, '撤退射擊': 0.1, '決鬥士': 0.1, '反制衝鋒': 0.1, '不可阻擋': 0.1,
    '煙霧發射器': 0.1, 'ESS': 0.1, '懸浮': 0.1, '自動滅火': 0.1, '觀測': 0.1,
    '快速砲塔': 0.1, '哨兵': 0.1, '穩定作戰': 0.1, '✶精準(近戰OR射擊)': 0.1,
    '英勇': 0.2, '堅韌': 0.2, '飛行': 0.2, '懸停': 0.2, '跳躍': 0.2, '傳送': 0.2, '巡路者': 0.2,
    '滲透': 0.2, '突擊載具': 0.2, '自動操作': 0.2, '奇襲': 0.2, '護衛': 0.2, '✶精準': 0.2,
    '精準(近戰OR射擊)': 0.2, '仇恨': 0.2,
    '飛行/懸停': 0.3, '夜視': 0.3, '躲藏': 0.3, '無懼': 0.3, '閃避專精': 0.3, '精準': 0.3,
    '永恆戰士': 0.5, '小目標': 0.5, '超重型': 0.5,
  };
  // 帶名詞 X、固定分數
  const BODY_NOUN = { '仇恨': 0.1, '護衛': 0.1 };
  // 階層：X 參與計算。kind 'n' = 直接是 X；'7-' = 填 5+ → X = 7-5
  const BODY_TIER = {
    '後攻': [-0.1, 'n'], '遲緩': [-0.1, 'n'],
    '恐懼': [0.1, 'n'], '先攻': [0.1, 'n'], '速攻': [0.1, 'n'], '偽裝': [0.1, 'n'], '反擊': [0.1, 'n'],
    '毒': [0.2, 'n'], '減傷': [0.2, 'n'],
    '法術保護': [0.2, '7-'], '免傷': [0.2, '7-'], '再生': [0.2, '7-'],
  };
  const SMALL_RES = ['火', '電', '冰', '精神', '毒', '水', '風', '土', '雷', '光', '暗'];  // 屬性（水火風土冰雷光暗）都算小抗性
  const BIG_RES = ['法術', '能量'];

  // ---------- 04 額外加成（加） ----------
  const INDEPENDENT_KEYS = ['人物', '載具', '機甲', '巨獸'];
  // 12 單位類型：不計分
  const TYPE_KEYS = ['生物', '步兵', '戰線', '組員', '人物', '載具', '機甲', '巨獸', '火砲'];
  // 12 複合關鍵字：預設值；編輯器讀到關鍵字資料庫後用 setCompound() 換成資料庫裡的（includes 有填的那些）
  let COMPOUND = {
    '阿斯塔特': ['英勇', '先進視覺(24”)'],
    '風暴兵': ['先進視覺(24”)'],
    '機魂': ['自動操作', '自動滅火'],
  };

  // ---------- 05／06 武器 ----------
  const W_RULE = {
    '重型': -0.2, '不精準': -0.2,
    'APCR': -0.1, '速射': -0.1, '緩慢砲塔': -0.1, '雙手': -0.1,
    'AP': 0, 'HEAT': 0, 'APHE': 0, '發射物/飛彈': 0, '投擲': 0, '傾斜裝甲': 0,
    '突擊': 0.1, '✶精準近戰/射擊': 0.1, '爆彈': 0.1,
    '能量力場': 0.2, '能量劍刃': 0.2, '能量': 0.2, '能量彈': 0.2, '智能': 0.2, '盾牆': 0.2,
    '半自動': 0.2, '✶精準': 0.2, '✶沾黏': 0.2, '長槍': 0.2, '精準近戰/射擊': 0.2,
    '雙持': 0.3, '穿透': 0.3, '無視掩體': 0.3, '精準': 0.3, '撕碎': 0.3, '光學': 0.3, '爆燃': 0.3, '✶即死': 0.3,
    '破甲': 0.5, '束縛': 0.5, '熱熔': 0.5, '手槍': 0.3, '重力': 0.5, '即死': 0.5,
    '狙擊': 1.5, '噴射': 1.5, '重力偏轉': 1.5,
  };
  // 名稱同義（01 填法）
  const W_ALIAS = {
    '✶精準(近戰)': '✶精準近戰/射擊', '✶精準(射擊)': '✶精準近戰/射擊', '✶精準(近戰OR射擊)': '✶精準近戰/射擊',
    '精準(近戰)': '精準近戰/射擊', '精準(射擊)': '精準近戰/射擊', '精準(近戰OR射擊)': '精準近戰/射擊',
  };
  const BODY_ALIAS = {
    '✶精準(近戰)': '✶精準(近戰OR射擊)', '✶精準(射擊)': '✶精準(近戰OR射擊)',
    '精準(近戰)': '精準(近戰OR射擊)', '精準(射擊)': '精準(近戰OR射擊)',
  };
  const W_TIER = {
    '過熱': [-0.1, 'n'], '後攻': [-0.1, 'n'],
    '✶穿甲': [0.1, 'n'], '✶重擊': [0.1, 'n'], '先攻': [0.1, 'n'], '反擊': [0.1, 'n'],
    '鎖鏈': [0.2, 'n'], '毒': [0.2, 'n'], '燃燒': [0.2, 'n'], '擊暈': [0.2, 'n'], '制導': [0.2, 'n'],
    '曲射-': [0.2, '2-'],
  };
  const W_BASEADD = {
    '法術武器': [3, 'n'], '輔助動作': [5, 'n'], '腐蝕': [10, '7-'], 'EMP': [10, '7-'],
    '✶冰凍': [10, 'n'], '冰凍': [20, 'n'],
  };
  const W_MOD = {
    '一次性': 0.2, '手榴彈': 0.2, '複選': 0.5, '同軸': 0.5, '完全固定': 0.6,
    '角度(180°)': 0.9, '角度(90°)': 0.8, '角度(30°)': 0.7, '固定': 0.6,
    '垂直穩定器': 1.1, '雙向穩定器': 1.2, '防空': 1.2, '額外': 1.2,
  };
  // 武器倍率依 X：'n' ＝ 值×X（角度9 → ×0.9）、'1+n' ＝ 1＋值×X、'7-' ＝ 值×(7−X)
  const W_MOD_TIER = { '角度': [0.1, 'n'] };
  // 武器基數加 ×1：不看 X，寫了就固定加
  const W_BASEFIX = {};
  // 額外加分（跟 戰術家、法術 一樣）：{ ind 獨立, troop 部隊, x: 'n' ×X、'' 固定、'n-1' ×(X−1) }；部隊沒填＝獨立 ÷ 5
  const BONUS = {};
  const DIRECT_ONLY = ['能量', 'HEAT', 'APHE'];

  // 04 額外加成的係數（公式形狀寫在程式裡，係數可以從關鍵字資料庫改）
  const EXTRA_DEF = {
    '熱視線': { k: 0.3 }, '夜視': { k: 0.3 }, '先進視覺': { k: 0.6 }, '法術視線': { k: 0.3 }, // k × (距離 − 6)
    '盲視': { v: 10 },                                                      // 固定
    '領導': { ind: 30, troop: 6 },                                         // 每級（Lv1 不算）：獨立／部隊
    '戰術家': { ind: 30, troop: 6 },                                       // × X
    '維修': { ind: 15, troop: 3 }, '醫療': { ind: 15, troop: 3 },
    '法術': { ind: 15, troop: 3 },                                         // 法術等級：每級；法術(X)、靈能者(LvX) 都算（會的法術每個也是這個數，照資料卡的法術表自動數）
    '抗性': { small: 0.1, big: 0.2 },                                      // 小抗性／大抗性 每級（本體加乘）
    '剋星': { k: 5 },                                                       // 武器基數 + k × (7 − X)
    'HE': { k: 0.5 }, 'HEAT': { k: 0.5 }, 'APHE': { k: 0.5 },                                  // 爆炸分數的權重：直擊 ＋ 爆炸 × k
  };
  let EXTRA = JSON.parse(JSON.stringify(EXTRA_DEF));
  // 算法：關鍵字可以選一種現成的算法（規則不同但算法相同的特規共用，不用當別名）
  //   shield 護盾算法：A ＝ 護盾DEF（DEF 斜線後）的基數，B ＝ 護盾HP（HP 斜線後）；A × B。載具照 Shield 列算
  //   spell  法術算法：每級 × X（獨立／部隊分開；沒填照「法術」的每級）
  //   barrier 屏障算法（使用者 2026-12-24）：能量護盾公式 × (1 + X/10)，X＝屏障吋數；DEF、HP、吋數從裝備說明讀
  const ALGO_DEF = { '能量護盾': { type: 'shield' }, '法術': { type: 'spell' }, '靈能者': { type: 'spell' },
    '能量屏障': { type: 'barrier' }, '粒子屏障': { type: 'barrier' }, '射線屏障': { type: 'barrier' }, '法術屏障': { type: 'barrier' } };
  let ALGO = JSON.parse(JSON.stringify(ALGO_DEF));
  const algoOf = (name) => ALGO[name] || null;
  let EXTRA_ALIAS = {}; // 關鍵字資料庫的別名 → 額外加成的名稱（例：原力、幽能 → 法術）
  const ex = (name, f) => (EXTRA[name] && EXTRA[name][f] != null ? EXTRA[name][f] : EXTRA_DEF[name][f]);

  // 預設表（程式內建）；編輯器讀到關鍵字資料庫後用 setScores() 換成資料庫的分數
  const TABLES = { BODY_FIXED, BODY_NOUN, BODY_TIER, W_RULE, W_TIER, W_BASEADD, W_MOD, W_MOD_TIER, W_BASEFIX, BONUS };
  const TABLE_DEF = JSON.parse(JSON.stringify(TABLES));
  // items[].scores = [{ key, body:{v,x}, bodyNoun, weapon:{v,x}, wbase:{v,x}, wmod, extra:{...} }]
  //   x：'' 固定、'n' ×X、'7-' ×(7−X)、'2-' ×(2−X)、'n+1' ×(X+1)（只寫名稱＝X 0）；資料庫有寫到的 key 以資料庫為準（沒填的部分＝不算分）
  // 寫法：「免傷6+」「先攻(X)」「免傷(5+)」→「免傷」「先攻」（數字是資料卡上的值，不是寫法的一部分）
  function normKey(s) {
    return String(s || '').trim().replace(/\s*[（(]\s*X\s*[)）]\s*$/i, '').replace(/\s*[（(]?\s*\d+(?:\.\d+)?\s*\+?\s*[)）]?\s*$/, '').trim();
  }
  function setScores(items) {
    Object.entries(TABLES).forEach(([n, t]) => { Object.keys(t).forEach((k) => delete t[k]); Object.assign(t, JSON.parse(JSON.stringify(TABLE_DEF[n]))); });
    EXTRA = JSON.parse(JSON.stringify(EXTRA_DEF));
    ALGO = JSON.parse(JSON.stringify(ALGO_DEF));
    const num0 = (v) => (v === '' || v == null ? NaN : Number(v));
    (items || []).forEach((it) => (it.scores || []).forEach((sc) => {
      const k = normKey(sc.key);
      if (!k) return;
      if (sc.algo && sc.algo.type) {
        const a = { type: sc.algo.type };
        if (!isNaN(num0(sc.algo.ind))) a.ind = num0(sc.algo.ind);
        if (!isNaN(num0(sc.algo.troop))) a.troop = num0(sc.algo.troop);
        ALGO[k] = a;
        if (k === '法術' && a.type === 'spell') { if (a.ind != null) EXTRA['法術'].ind = a.ind; if (a.troop != null) EXTRA['法術'].troop = a.troop; }
        return;
      }
      if (sc.extra && EXTRA_DEF[k]) {
        Object.entries(sc.extra).forEach(([f, v]) => { if (!isNaN(num0(v))) EXTRA[k][f] = num0(v); });
        return;
      }
      Object.values(TABLES).forEach((t) => { delete t[k]; });
      if (sc.body && !isNaN(num0(sc.body.v))) { if (sc.body.x) BODY_TIER[k] = [num0(sc.body.v), sc.body.x]; else BODY_FIXED[k] = num0(sc.body.v); }
      if (!isNaN(num0(sc.bodyNoun))) BODY_NOUN[k] = num0(sc.bodyNoun);
      if (sc.weapon && !isNaN(num0(sc.weapon.v))) { if (sc.weapon.x) W_TIER[k] = [num0(sc.weapon.v), sc.weapon.x]; else W_RULE[k] = num0(sc.weapon.v); }
      if (sc.wbase && !isNaN(num0(sc.wbase.v))) { if (sc.wbase.x === '1') W_BASEFIX[k] = num0(sc.wbase.v); else W_BASEADD[k] = [num0(sc.wbase.v), sc.wbase.x || 'n']; }
      if (sc.wmod != null && typeof sc.wmod === 'object') {
        if (!isNaN(num0(sc.wmod.v))) { if (sc.wmod.x) W_MOD_TIER[k] = [num0(sc.wmod.v), sc.wmod.x]; else W_MOD[k] = num0(sc.wmod.v); }
      } else if (!isNaN(num0(sc.wmod))) W_MOD[k] = num0(sc.wmod);
      if (sc.bonus && !isNaN(num0(sc.bonus.ind))) BONUS[k] = { ind: num0(sc.bonus.ind), troop: isNaN(num0(sc.bonus.troop)) ? num0(sc.bonus.ind) / 5 : num0(sc.bonus.troop), x: sc.bonus.x || '' };
    }));
    // 別名：資料卡上寫成關鍵字的別名，照那個關鍵字的分數算（例：法術 的別名 原力、幽能 → 原力(Lv7) 算法術等級）
    // 別名本身已經有自己的分數就不蓋掉
    EXTRA_ALIAS = {};
    (items || []).forEach((it) => {
      const keys = (it.scores || []).map((sc) => normKey(sc.key)).filter(Boolean);
      if (!keys.length) return;
      const main = normKey(it.name);
      const own = keys.includes(main) ? main : keys[0];
      (it.aliases || []).map(normKey).filter((a) => a && !keys.includes(a)).forEach((a) => {
        if (EXTRA_DEF[own]) { if (!EXTRA_DEF[a]) EXTRA_ALIAS[a] = own; return; }
        if (Object.values(TABLES).some((t) => a in t)) return;
        Object.values(TABLES).forEach((t) => { if (own in t) t[a] = JSON.parse(JSON.stringify(t[own])); });
      });
    });
  }
  const getScoreTables = () => JSON.parse(JSON.stringify({ ...TABLE_DEF, EXTRA: EXTRA_DEF }));

  // ---------- 工具 ----------
  // 取整：10 分以上四捨五入到 5；未滿 10 分取到個位（二戰、中古戰鎚等低分武器才看得出差異）
  const round5 = (x) => (Math.abs(x) < 10 ? Math.floor(x + 0.5) : Math.floor(x / 5 + 0.5) * 5);
  const r2 = (x) => Math.round(x * 100) / 100;
  const clean = (s) => (s || '').replace(/[\[\]［］]/g, '').replace(/\s+/g, ' ').trim();
  const splitList = (s) => clean(s).split(/[、,，;；]/).map((t) => t.trim()).filter(Boolean);
  const num = (s) => {
    const m = String(s == null ? '' : s).match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : NaN;
  };
  const firstNum = (s) => num(String(s || '').split(/[\/(（]/)[0]);
  const secondNum = (s) => {
    const p = String(s || '').split('/');
    return p.length > 1 ? num(p[1]) : NaN;
  };
  // 解析 名稱(值) 或 名稱值（例：免傷(5+)、遲緩1、先進視覺(24”)）
  const hasKey = (k) => Object.values(TABLES).some((t) => k in t) || k in EXTRA || k in ALGO;
  function parseRule(tok) {
    tok = tok.replace(/（/g, '(').replace(/）/g, ')').trim();
    let m = tok.match(/^(.+?)\((.*)\)$/);
    if (m) {
      const name = m[1].trim(), arg = m[2].trim();
      // 括號寫法對到帶尾巴的 key：法術武器(Lv2) → 「法術武器Lv」X＝2；曲射(-1) → 「曲射-」X＝1
      const lv = arg.match(/^Lv\s*(\d+(?:\.\d+)?)$/i);
      if (lv && hasKey(name + 'Lv')) return { name: name + 'Lv', arg: lv[1], raw: tok, bare: true };
      const neg = arg.match(/^[-−]\s*(\d+(?:\.\d+)?)$/);
      if (neg && hasKey(name + '-')) return { name: name + '-', arg: neg[1], raw: tok, bare: true };
      return { name, arg, raw: tok };
    }
    // 「曲射-1」→ 名稱「曲射-」、X＝1（關鍵字表的 key 帶「-」）
    m = tok.match(/^(.*[^\d\s+\-]-)\s*(\d+)$/);
    if (m) return { name: m[1].trim(), arg: m[2], raw: tok, bare: true };
    m = tok.match(/^(.*?[^\d\s+\-])\s*(\d+\+?)[”"]?$/);
    if (m && m[1]) return { name: m[1].trim(), arg: m[2].trim(), raw: tok, bare: true };
    return { name: tok, arg: null, raw: tok };
  }
  function solveX(arg, kind) {
    const v = num(arg);
    if (isNaN(v)) return NaN;
    if (kind === '7-') return 7 - v;
    if (kind === '2-') return 2 - v;
    if (kind === 'n+1') return v + 1;
    return v;
  }
  const dist = (arg) => num(String(arg).replace(/[”"″]/g, ''));
  // 同名特規不疊加、取最高（使用者 2026-12-25：速攻1＋速攻2＝速攻2，不是 3）
  //   tables：照順序查 [係數, kind] 的階級表；只寫名稱的 ×(X+1) 特規算 X＝0；同名完全相同的只留一個
  function bestOf(list, tables, out, get) {
    get = get || ((x) => x);
    const keep = []; const best = new Map();
    list.forEach((it) => {
      const tok = get(it); const r = parseRule(tok);
      const tier = tables.map((t) => t[r.name]).find(Boolean);
      let v = NaN;
      if (tier) v = r.arg == null ? (tier[1] === 'n+1' ? 1 : NaN) : solveX(r.arg, tier[1]);
      if (isNaN(v)) { if (!keep.some((k) => get(k) === tok)) keep.push(it); return; }
      const b = best.get(r.name);
      if (!b) { best.set(r.name, { it, v, idx: keep.length }); keep.push(it); return; }
      const lose = v > b.v ? get(b.it) : tok;
      if (v > b.v) { keep[b.idx] = it; b.it = it; b.v = v; }
      if (out) out.notes.push(`同名特規取最高：「${lose}」不算`);
    });
    return keep;
  }

  // ---------- 本體 ----------
  // opt.vehicle：載具的裝甲 { turret, hull, shield }（本體基數改用載具算式）。能力值寫「-」＝那格基數 0（HP「-」＝1、M「-」＝0），不警告
  function scoreBody(card, out, opt) {
    opt = opt || {};
    let spellCounted = false;
    const st = card.stats || {};
    const steps = out.steps;
    const warn = out.warnings;
    const get = (k) => (isDash(st[k]) ? NaN : firstNum(st[k]));

    // 基數
    const parts = [];
    let sum = 0;
    const strV = get('STR');
    if (opt.vehicle) sum = vehicleBase(st, opt.vehicle, parts, warn, out);
    else {
    if (isDash(st.STR)) parts.push('STR - = 0');
    else
    if (!(strV in STR_BASE)) warn.push(`STR「${st.STR || ''}」查不到基數`);
    else { sum += STR_BASE[strV]; parts.push(`STR${strV}=${STR_BASE[strV]}`); }
    ATTRS.forEach((k) => {
      const v = get(k);
      if (isDash(st[k])) { parts.push(`${k} - = 0`); return; }
      if (!(v in ATTR_BASE)) { warn.push(`${k}「${st[k] || ''}」查不到基數（屬性 1–9）`); return; }
      sum += ATTR_BASE[v]; parts.push(`${k}${v}=${ATTR_BASE[v]}`);
    });
    const defV = get('DEF');
    if (isDash(st.DEF)) parts.push('DEF - = 0');
    else if (!((defV - 3) in STR_BASE)) warn.push(`DEF「${st.DEF || ''}」查不到基數`);
    else { sum += STR_BASE[defV - 3]; parts.push(`DEF${defV}=${STR_BASE[defV - 3]}`); }
    }
    steps.push({ label: '本體基數總和', calc: parts.join(' + '), value: r2(sum) });

    let hpV = get('HP');
    let mV = get('M');
    if (isDash(st.HP)) hpV = 1;
    if (isDash(st.M)) mV = 0;
    const hpM = 1 + (hpV - 1) * 0.3;
    const mM = 1 + mV * 0.05;
    if (isNaN(hpV)) warn.push('HP 沒有數字');
    if (isNaN(mV)) warn.push('M 沒有數字');
    steps.push({ label: '血量加乘', calc: `1 + (${hpV} − 1) × 0.3`, value: r2(hpM) });
    steps.push({ label: '速度加乘', calc: `1 + ${mV} × 0.05`, value: r2(mM) });

    // 關鍵字展開
    const tokens = splitList(card.keywords);
    const expanded = [];
    const seen = new Set();
    const independent = tokens.some((t) => INDEPENDENT_KEYS.some((k) => t === k || t.startsWith(k + '(')));
    tokens.forEach((t) => {
      const base = t.replace(/\(.*\)$/, '');
      if (COMPOUND[t] || COMPOUND[base]) {
        const inner = COMPOUND[t] || COMPOUND[base];
        out.notes.push(`複合關鍵字「${t}」→ ${inner.join('、')}`);
        inner.forEach((x) => { if (!seen.has(x)) { seen.add(x); expanded.push({ tok: x, from: t }); } });
        return;
      }
      if (!seen.has(t)) { seen.add(t); expanded.push({ tok: t }); }
    });

    const best = bestOf(expanded, [BODY_TIER], out, (x) => x.tok);
    expanded.length = 0; expanded.push(...best);
    let mult = 0;
    const multParts = [];
    const extras = [];
    const ignored = [];
    // 同一種視覺寫了好幾次（例：阿斯塔特帶的 先進視覺(24”) ＋ 卡上的 先進視覺72”）→ 只算最遠的
    const VISION = ['熱視線', '夜視', '先進視覺', '法術視線', '法術視覺'];
    const bestVision = {};
    // 屏障(X)：本體的護盾變成 X 吋屏障 → 護盾分數 × (1 + X/10)
    let barrier = null;
    expanded.forEach(({ tok }) => { const r = parseRule(tok); const a = algoOf(r.name); if (a && a.type === 'barrier' && r.arg != null && !barrier) { const x = dist(r.arg); if (!isNaN(x)) barrier = { tok, x, m: 1 + x / 10 }; } });
    expanded.forEach(({ tok }) => { const r = parseRule(tok); if (VISION.includes(r.name) && r.arg != null) { const d = dist(r.arg); if (!(bestVision[r.name] >= d)) bestVision[r.name] = d; } });
    const usedVision = new Set();
    const flyHover = ['飛行', '懸停'].every((k) => expanded.some(({ tok }) => parseRule(tok).name === k)) && !!BODY_FIXED['飛行/懸停'];
    expanded.forEach(({ tok, from }) => {
      let r = parseRule(tok);
      if (EXTRA_ALIAS[r.name]) r = Object.assign({}, r, { name: EXTRA_ALIAS[r.name] });
      const alias = BODY_ALIAS[tok];
      if (alias) r = { name: alias, arg: null, raw: tok };
      const tag = from ? `（${from}）` : '';
      if (VISION.includes(r.name) && r.arg != null) {
        if (usedVision.has(r.name) || dist(r.arg) < bestVision[r.name]) { out.notes.push(`「${tok}${tag}」：同一種視覺只算最遠的 ${bestVision[r.name]}”`); return; }
        usedVision.add(r.name);
      }
      // 飛行、懸停兩個都有：合起來用「飛行/懸停」的分數，不是兩個相加
      if (flyHover && (r.name === '飛行' || r.name === '懸停') && r.arg == null) {
        if (r.name === '懸停') return;
        mult += BODY_FIXED['飛行/懸停']; multParts.push(`飛行＋懸停 ${fmtSigned(BODY_FIXED['飛行/懸停'])}`);
        return;
      }
      // 載具(履帶)、機甲(懸浮)：括號裡的移動方式有分數就算
      if (['載具', '機甲', '巨獸', '摩托'].includes(r.name) && r.arg != null) {
        const key = clean(r.arg);
        if (key in BODY_FIXED && BODY_FIXED[key]) { mult += BODY_FIXED[key]; multParts.push(`${tok} ${fmtSigned(BODY_FIXED[key])}`); }
        else ignored.push(tok + '（類型）');
        return;
      }
      const algo = algoOf(r.name);
      if (algo && algo.type === 'barrier') {
        if (r.arg == null || isNaN(dist(r.arg))) warn.push(`「${tok}」是屏障算法，要寫吋數（例：${r.name}(6)），這次沒算`);
        else out.notes.push(`「${tok}」：護盾分數 × ${r2(1 + dist(r.arg) / 10)}（屏障算法）`);
        return;
      }
      if (opt.vehicle && ((algo && algo.type === 'shield') || r.name === '射線護盾') && r.arg == null) { out.notes.push(`「${tok}」：載具的護盾照能力值表的 Shield 列算`); return; }
      // 類型
      if (TYPE_KEYS.includes(r.name) && (r.arg == null || r.name === '人物')) { ignored.push(tok + '（類型）'); return; }
      // 額外加成（04）
      if (['熱視線', '夜視', '先進視覺', '法術視線', '法術視覺'].includes(r.name) && r.arg != null) {
        const n = dist(r.arg); const x = n - 6; const k = ex(r.name === '法術視覺' ? '法術視線' : r.name, 'k');
        extras.push({ name: tok + tag, calc: `X = ${n} − 6 = ${x}；${k} × ${x}`, value: k * x });
        return;
      }
      if (r.name === '盲視' && r.arg == null) { extras.push({ name: tok + tag, calc: '固定', value: ex(r.name, 'v') }); return; }
      if (r.name === '領導') {
        const lv = num(r.arg);
        const per = independent ? ex('領導', 'ind') : ex('領導', 'troop');
        extras.push({ name: tok, calc: `Lv1 不算，${per} × (${lv} − 1)`, value: Math.max(0, per * (lv - 1)) });
        return;
      }
      if (r.name === '戰術家') {
        const x = num(r.arg); const per = independent ? ex('戰術家', 'ind') : ex('戰術家', 'troop');
        extras.push({ name: tok, calc: `${per} × ${x}`, value: per * x });
        return;
      }
      if (['維修', '醫療'].includes(r.name) && r.arg != null) {
        const x = num(String(r.arg).replace(/^\s*Lv\s*/i, '')); const per = independent ? ex(r.name, 'ind') : ex(r.name, 'troop');
        extras.push({ name: tok, calc: `${per} × ${x}`, value: per * x });
        return;
      }
      if (algo && algo.type === 'spell' && r.arg != null) {
        const x = num(String(r.arg).replace(/^\s*Lv\s*/i, ''));
        const per = independent ? (algo.ind != null ? algo.ind : ex('法術', 'ind')) : (algo.troop != null ? algo.troop : algo.ind != null ? algo.ind / 5 : ex('法術', 'troop'));
        if (isNaN(x)) { warn.push(`「${tok}」是法術算法，要寫等級數字（例：${r.name}(3)），這次沒算`); return; }
        extras.push({ name: tok + tag, calc: `法術算法：${per} × ${x}`, value: per * x });
        // 會的法術每個 15（部隊 3）（2026-11-30 規則；2026-12-25 起照法術表自動數）：可挑選＝法術等級個、固定＝表上幾個
        const sp = opt.spells;
        if (sp && !spellCounted) {
          spellCounted = true;
          const known = (sp.list || []).filter((q) => clean(q.name));
          const n0 = sp.mode === 'pick' ? x : known.length;
          const atk = known.filter((q) => splitList(q.rules || '').some((t) => clean(t) === '攻擊')).length; // [攻擊] 法術 1 個算 2 個（2026-12-26）
          const n = n0 + atk;
          if (n > 0) extras.push({ name: `會的法術 ${n0} 個`, calc: `${sp.mode === 'pick' ? `可挑選＝法術等級 ${x} 個` : `法術表 ${n0} 個`}${atk ? `，攻擊 ${atk} 個算兩倍` : ''}，${per} × ${n}`, value: per * n });
        }
        return;
      }
      if (algo && algo.type === 'shield' && r.arg == null) {
        const sDef = secondNum(st.DEF); const sHp = secondNum(st.HP);
        if (isNaN(sDef) || isNaN(sHp)) { warn.push(`有「${tok}」（護盾算法），但 DEF、HP 沒有寫斜線後的護盾值（例：14/14、7/4）`); return; }
        const a = STR_BASE[sDef - 3];
        if (barrier) extras.push({ name: `${tok}＋${barrier.tok}${tag}`, calc: `屏障算法：A = 護盾DEF${sDef} 基數 ${a}，B = 護盾HP ${sHp}；A × B × (1 + ${barrier.x}/10)`, value: a * sHp * barrier.m });
        else extras.push({ name: tok + tag, calc: `護盾算法：A = 護盾DEF${sDef} 基數 ${a}，B = 護盾HP ${sHp}；A × B`, value: a * sHp });
        return;
      }
      // 關鍵字資料庫填的「額外加分」（跟 戰術家、法術 一樣：每級 × X，獨立／部隊分開）
      let bonusHit = false;
      if (r.name in BONUS) {
        const bo = BONUS[r.name]; const per = independent ? bo.ind : bo.troop;
        if (bo.x === '') { extras.push({ name: tok + tag, calc: `固定 ${per}`, value: per }); bonusHit = true; }
        else {
          const x = num(String(r.arg == null ? '' : r.arg).replace(/^\s*Lv\s*/i, ''));
          if (isNaN(x)) warn.push(`「${tok}」的額外加分要 × X，但沒寫數字，這次沒算`);
          else if (bo.x === 'n-1') extras.push({ name: tok + tag, calc: `Lv1 不算，${per} × (${x} − 1)`, value: Math.max(0, per * (x - 1)) });
          else extras.push({ name: tok + tag, calc: `${per} × ${x}`, value: per * x });
          bonusHit = true;
        }
      }
      // 本體特規（03）
      // ×(X+1) 的階級特規（不可阻擋）：只寫名稱＝(0)，算第 1 階
      if (r.arg == null && r.name in BODY_TIER && BODY_TIER[r.name][1] === 'n+1') { const [k] = BODY_TIER[r.name]; mult += k; multParts.push(`${tok}${tag} ${fmtSigned(k)}×1`); return; }
      if (r.arg == null && r.name in BODY_FIXED) { mult += BODY_FIXED[r.name]; multParts.push(`${tok}${tag} ${fmtSigned(BODY_FIXED[r.name])}`); return; }
      if (r.arg != null && !r.bare && r.name in BODY_NOUN && isNaN(num(r.arg))) { mult += BODY_NOUN[r.name]; multParts.push(`${tok}${tag} ${fmtSigned(BODY_NOUN[r.name])}`); return; }
      if (r.arg != null && r.name in BODY_TIER) {
        const [k, kind] = BODY_TIER[r.name]; const x = solveX(r.arg, kind);
        if (isNaN(x)) { warn.push(`「${tok}」的數值看不懂`); return; }
        mult += k * x; multParts.push(`${tok}${tag} ${fmtSigned(k)}×${x}`); return;
      }
      // 屬性-弱點X（例：火弱點(2)、火-弱點2）：照關鍵字「類型-弱點」的本體加乘（每級，通常是負的）
      const weak = r.name.match(/^(.+?)-?弱點$/);
      if (weak && r.arg != null && !(r.name in BODY_TIER)) {
        const x = num(r.arg); const wt = BODY_TIER['類型-弱點'] || BODY_TIER['弱點'];
        if (isNaN(x)) { warn.push(`「${tok}」的數值看不懂`); return; }
        if (!wt) { warn.push(`「${tok}」：關鍵字「類型-弱點」沒有本體分數，這次沒算`); return; }
        mult += wt[0] * x; multParts.push(`${tok} 弱點 ${fmtSigned(wt[0])}×${x}`); return;
      }
      const res = r.name.match(/^(.+?)-?抗性$/);
      if (res && r.arg != null) {
        const x = num(r.arg);
        const ks = ex('抗性', 'small'), kb = ex('抗性', 'big');
        if (SMALL_RES.includes(res[1])) { mult += ks * x; multParts.push(`${tok} 小抗性 +${ks}×${x}`); return; }
        if (BIG_RES.includes(res[1])) { mult += kb * x; multParts.push(`${tok} 大抗性 +${kb}×${x}`); return; }
        warn.push(`「${tok}」：${res[1]} 不在小抗性／大抗性清單，要歸哪一類？這次沒算`); return;
      }
      if (!bonusHit) ignored.push(tok);
    });

    if (ignored.length) out.notes.push(`不計分：${ignored.join('、')}（陣營／子陣營／類型。若其中有特規，表示資料庫查不到，請確認）`);

    const body = sum * hpM * mM * (1 + mult);
    steps.push({ label: '本體特規加成', calc: multParts.length ? `1 + (${multParts.join('、')})` : '無', value: r2(1 + mult) });
    steps.push({ label: '本體分數', calc: `${r2(sum)} × ${r2(hpM)} × ${r2(mM)} × ${r2(1 + mult)}`, value: r2(body) });

    let extraSum = 0;
    extras.forEach((e) => { extraSum += e.value; steps.push({ label: `額外加成：${e.name}`, calc: e.calc + (independent ? '（獨立）' : '（部隊）'), value: r2(e.value) }); });
    if (barrier && !opt.vehicle && !extras.some((e) => e.name.includes(barrier.tok))) warn.push(`有「${barrier.tok}」，但沒有護盾（DEF、HP 斜線後的值）可以乘，屏障沒算`);
    return { body, extra: extraSum, independent, strV, barrier };
  }

  // 近戰 STR 填 +X；也接受資料卡上的寫法「13(+6)」→ 取括號裡的 +6
  function meleeX(s) {
    const t = String(s == null ? '' : s);
    const m = t.match(/\(\s*\+?\s*(-?\d+)\s*\)/);
    return m ? parseInt(m[1], 10) : num(t);
  }
  const fmtSigned = (v) => (v >= 0 ? '+' : '−') + Math.abs(v);

  // ---------- 武器 ----------
  // RNG、STR、D、AS、RL 填「-」＝ ×1（不加、不扣；特殊道具四個值都可以是 -）
  const isDash = (v) => /^\s*[-－—]\s*$/.test(String(v == null ? '' : v));
  function asMult(asText, rules, type, warn, name) {
    const s = String(asText || '').trim();
    if (isDash(s)) return [1, '- ×1'];
    if (type === 'melee' || type === 'shield') {
      // 05 近戰 AS：-1 ×0.7、+0 ×1、+1 ×1.3、+2 ×1.6、*N（N 次）／N（額外近戰 N 次）：N ×1、2 ×2、3 以上 ×N×0.8、/2 ×0.5
      const t = s.replace(/[−–]/g, '-').replace(/[×xX]/g, '*').replace(/\s+/g, '');
      if (t === '' || /^\+?0$/.test(t)) return [1, '中 ×1'];
      if (t === '-1') return [0.7, '稍慢 ×0.7'];
      if (t === '+1') return [1.3, '稍快 ×1.3'];
      if (t === '+2') return [1.6, '+2 ×1.6'];
      if (t === '/2') return [0.5, '慢 ÷2'];
      const m = t.match(/^\*?(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        const tag = t.startsWith('*') ? `×${n}` : `額外近戰 ${n} 次`;
        return n >= 3 ? [n * 0.8, `${tag}：${n} × 0.8`] : [n, `${tag}：×${n}`];
      }
      warn.push(`${name}：近戰 AS「${s}」看不懂（-1、+0、+1、+2、*2～*4、/2、額外近戰 1～4）`); return [1, '?'];
    }
    let v;
    if (s.includes('/')) {
      const [a, b] = s.split('/').map(num);
      v = (a + b) / 2;
      if (!rules.includes('速射')) warn.push(`${name}：AS 有兩個值但沒有「速射」`);
    } else v = num(s);
    if (isNaN(v)) { warn.push(`${name}：AS 沒有數字`); return [1, '?']; }
    if (v >= 3) return [v * 0.8, `${v} × 0.8`];
    return [v, `×${v}`];
  }
  function rlMult(rl) {
    const s = String(rl || '').trim();
    if (s === '' || s === '-' || s === '－' || s === '—') return [1, '無須裝填 ×1'];
    if (s === '1') return [0.8, '正常裝填 ×0.8'];
    if (s === '2') return [0.6, '緩慢 ×0.6'];
    return [1, `RL「${s}」看不懂`];
  }

  function scoreWeapon(w, ctx, out) {
    const warn = out.warnings;
    const name = clean(w.name) || '（未命名武器）';
    const type = w.type || 'ranged';
    const rules = bestOf(splitList(w.rules), [W_TIER, W_BASEADD, W_MOD_TIER], out);
    // 規則分類
    let add = 0, baseAdd = 0, mod = 1;
    const addP = [], baseP = [], modP = [];
    let heRadius = null, heKind = 'HE';
    const directAdd = { v: 0 };
    rules.forEach((tok) => {
      const t = W_ALIAS[tok] || tok;
      if (type === 'grenade' && (t === '手榴彈' || t === '一次性')) { modP.push(`${tok}（手榴彈類型已乘 ×0.2，不重複）`); return; }
      const he = t.match(/^HE\s*(\d+(?:\.\d+)?)\s*[”"]?$/i) || t.match(/^HE\s*[(（]\s*(\d+(?:\.\d+)?)/i);
      if (he) { heRadius = parseFloat(he[1]); heKind = 'HE'; return; }
      const heat = t.match(/^HEAT\s*[(（]?\s*(\d+)/i);
      if (heat) { heRadius = parseFloat(heat[1]); heKind = 'HEAT'; return; }
      const aphe = t.match(/^APHE\s*[(（]?\s*(\d+)/i);   // APHE 帶半徑：照 HE 一樣算爆炸部分（使用者 2026-12-17）
      if (aphe) { heRadius = parseFloat(aphe[1]); heKind = 'APHE'; return; }
      if (t in W_RULE) {
        add += W_RULE[t]; addP.push(`${tok} ${fmtSigned(W_RULE[t])}`);
        if (DIRECT_ONLY.includes(t)) directAdd.v += W_RULE[t];
        return;
      }
      if (t in W_MOD) { mod *= W_MOD[t]; modP.push(`${tok} ×${W_MOD[t]}`); return; }
      if (t in W_BASEFIX) { baseAdd += W_BASEFIX[t]; baseP.push(`${tok} +${W_BASEFIX[t]}`); return; }
      const r = parseRule(t);
      if (r.arg != null && r.name in W_TIER) {
        const [k, kind] = W_TIER[r.name]; const x = solveX(r.arg, kind);
        add += k * x; addP.push(`${tok} ${fmtSigned(k)}×${x}`); return;
      }
      if (r.arg != null && r.name in W_BASEADD) {
        const [k, kind] = W_BASEADD[r.name]; const x = solveX(r.arg, kind);
        baseAdd += k * x; baseP.push(`${tok} +${k}×${x}`); return;
      }
      if (r.arg != null && r.name in W_BASEFIX) { baseAdd += W_BASEFIX[r.name]; baseP.push(`${tok} +${W_BASEFIX[r.name]}`); return; }
      if (r.arg != null && r.name in W_MOD_TIER) {
        const [k, kind] = W_MOD_TIER[r.name];
        const x = solveX(r.arg, kind === '1+n' ? 'n' : kind);
        if (isNaN(x)) { warn.push(`${name}：「${tok}」的數值看不懂`); return; }
        const m = kind === '1+n' ? 1 + k * x : k * x;
        mod *= m; modP.push(`${tok} ×${r2(m)}`); return;
      }
      const anti = r.name.match(/剋星$/);
      if (anti && r.arg != null) { const x = solveX(r.arg, '7-'); const ka = ex('剋星', 'k'); baseAdd += ka * x; baseP.push(`${tok} +${ka}×${x}`); return; }
      warn.push(`${name}：武器特規「${tok}」資料庫查不到，這次沒算`);
    });
    if (type === 'shield') addP.push('盾牌（類型） +0');
    if (type === 'grenade') { mod *= 0.2; modP.unshift('手榴彈（類型） ×0.2'); }
    const isShooting = type === 'ranged' || type === 'grenade';

    const [asM, asTxt] = asMult(w.AS, rules, type, warn, name);
    const dPair = isDash(w.D) ? [1] : String(w.D || '').split('/').map(num);
    const dmg = (d) => 1 + (d - 1) * 0.3;
    let lines = [];
    let total = 0;

    if (isShooting) {
      const strDash = isDash(w.STR), rngDash = isDash(w.RNG);
      const strPair = strDash ? [] : String(w.STR || '').split('/').map(num);
      const rngV = rngDash ? '-' : num(w.RNG);
      const rngM = rngDash ? 1 : rngV * 0.05;
      const [rlM, rlTxt] = rlMult(w.RL);
      const base = strDash ? 0 : STR_BASE[strPair[0]];
      if (base == null) warn.push(`${name}：STR「${w.STR || ''}」查不到基數`);
      if (!rngDash && isNaN(rngV)) warn.push(`${name}：RNG 沒有數字`);
      const direct = ((base || 0) + baseAdd) * dmg(dPair[0]) * rngM * (1 + add) * asM * rlM * mod;
      lines.push(`(${base} + ${baseAdd}) × ${r2(dmg(dPair[0]))} × ${r2(rngM)} × ${r2(1 + add)} × ${r2(asM)} × ${rlM} × ${r2(mod)}`);
      total = direct;
      // 只寫一個 STR／D 值：直擊和近炸都用該數值（使用者 2026-12-27）
      if (strPair.length && heRadius) {
        const bStr = strPair.length > 1 ? strPair[1] : strPair[0];
        const bD = dPair.length > 1 ? dPair[1] : dPair[0];
        const bBase = STR_BASE[bStr];
        const bAdd = add - directAdd.v;
        const blast = ((bBase || 0) + baseAdd) * dmg(bD) * rngM * (1 + bAdd) * heRadius * asM * rlM * mod;
        const kb = ex(heKind, 'k');
        lines.push(`爆炸 (${bBase} + ${baseAdd}) × ${r2(dmg(bD))} × ${r2(rngM)} × ${r2(1 + bAdd)} × ${heRadius}" × ${r2(asM)} × ${rlM} × ${r2(mod)} = ${r2(blast)}，×${kb}`);
        total = direct + blast * kb;
      } else if (strPair.length > 1) warn.push(`${name}：STR 有兩個值但沒有 HE／HEAT／APHE 半徑`);
      out.steps.push({ label: `武器：${name}${type === 'grenade' ? '（手榴彈）' : ''}`, calc: `RNG ${rngV}、STR ${w.STR}、D ${w.D}、AS ${asTxt}、${rlTxt}；規則 ${addP.join('、') || '無'}${baseP.length ? '；基數加值 ' + baseP.join('、') : ''}${modP.length ? '；修正 ' + modP.join('、') : ''}`, value: '' });
    } else {
      const strDash = isDash(w.STR);
      const x = strDash ? '-' : meleeX(w.STR);
      const strIdx = strDash ? '-' : 2 * x - 1;
      const base = strDash ? 0 : STR_BASE[strIdx];
      if (base == null) warn.push(`${name}：近戰 STR 要填 +X（例 +6），「${w.STR || ''}」查不到`);
      const rngTxt = String(w.RNG || '').trim().toUpperCase();
      // 05 近戰射程：CC1 ×1、CC2 ×1.1（長柄、超重單位近戰）、CC3 ×1.2（超重單位長柄）
      let rngM = 1;
      if (rngTxt === 'CC2') rngM = 1.1;
      else if (rngTxt === 'CC3') rngM = 1.2;
      else if (rngTxt !== 'CC1' && rngTxt !== '' && !isDash(rngTxt)) warn.push(`${name}：近戰 RNG 要填 CC1、CC2 或 CC3`);
      total = ((base || 0) + baseAdd) * 2 * dmg(dPair[0]) * rngM * (1 + add) * asM * mod;
      lines.push(`(${base} + ${baseAdd}) × 2 × ${r2(dmg(dPair[0]))} × ${rngM} × ${r2(1 + add)} × ${r2(asM)} × ${r2(mod)}`);
      out.steps.push({ label: `武器：${name}（${type === 'shield' ? '盾牌' : '近戰'}）`, calc: `${rngTxt || 'CC1'}、STR +${x}（查 STR ${strIdx}）、D ${w.D}、AS ${asTxt}；規則 ${addP.join('、') || '無'}${baseP.length ? '；基數加值 ' + baseP.join('、') : ''}${modP.length ? '；修正 ' + modP.join('、') : ''}`, value: '' });
    }
    let rounded = round5(total);
    out.steps.push({ label: '　算式', calc: lines.join('；') + ` = ${r2(total)} → 取整`, value: rounded });
    // 武器說明最後寫「分數」→ 直接加（特殊道具：數值都填 -，能力寫在說明、分數寫在最後）
    const ts = parseAbility({ text: w.text }).score;
    if (!isNaN(ts)) { rounded += ts; out.steps.push({ label: `　${name} 說明的分數`, calc: '說明最後寫的「分數」', value: ts }); }
    return rounded;
  }

  // 複合武器（例：極限雙拳）：名稱一列＋每個功能一列。功能列圖示選了射擊／近戰／手榴彈就照圖示；
  // 圖示是 ▶ 時看 RNG：CC 開頭算近戰，其他算射擊。
  // 每個功能各自算、各自取整；射擊功能只取最高分，近戰功能也只取最高分（使用者沒規定，比照射擊），
  // 有射擊也有近戰時兩邊都算（使用者確認）
  function modeType(m) {
    if (m.icon === 'melee') return 'melee';
    if (m.icon === 'ranged' || m.icon === 'grenade') return 'ranged';
    return /^\s*CC/i.test(String(m.RNG || '')) ? 'melee' : 'ranged';
  }
  function scoreMulti(w, out) {
    const modes = (w.modes || []).filter((m) => clean(m.name) || m.STR || m.RNG);
    if (!modes.length) { out.warnings.push(`${clean(w.name) || '複合武器'}：還沒有填任何模式`); return 0; }
    const best = { ranged: null, melee: null };
    // 名稱列的特規（例：88mm 坦克砲[重型]）套到每個模式；同名的只算一次
    const head = splitList(w.rules);
    const merge = (r) => { const l = splitList(r); head.forEach((h) => { if (!l.some((x) => parseRule(x).name === parseRule(h).name)) l.push(h); }); return l.join('、'); };
    modes.forEach((m) => {
      const t = modeType(m);
      const v = scoreWeapon({ type: m.icon === 'grenade' ? 'grenade' : t, name: `${clean(w.name)} ▶${clean(m.name)}`, rules: merge(m.rules), RNG: m.RNG, STR: m.STR, D: m.D, AS: m.AS, RL: m.RL }, null, out);
      if (best[t] == null || v > best[t]) best[t] = v;
    });
    const parts = [];
    if (best.ranged != null) parts.push(`射擊取最高 ${best.ranged}`);
    if (best.melee != null) parts.push(`近戰取最高 ${best.melee}`);
    const sum = (best.ranged || 0) + (best.melee || 0);
    out.steps.push({ label: `　${clean(w.name) || '複合武器'} 合計`, calc: parts.join(' ＋ '), value: sum });
    return sum;
  }

  // ---------- 單位 ----------
  function modelCount(lines) {
    let n = 0;
    (lines || []).forEach((l) => { const m = clean(l).match(/^(\d+)\s*[個名台隻位]/); if (m) n += parseInt(m[1], 10); });
    return n || 1;
  }

  // 能力的分數：寫在能力文字最後面，例「虎威：說明… 20」「虎威：說明…「20」」「…[20分]」。
  // 數字前面要有空格，或用「」／[ ] 包起來（不用小括號，因為「戰術家(2)」這種是特規寫法），
  // 避免把「WP+1」這種內文當成分數。輸出資料卡時隱藏。
  // 負數要用「」／[ ] 包起來（「-50」），只用空格隔開的只讀正數，免得把句尾的「BS -1」當成分數。
  const ABIL_SCORE = /(?:[\s　]*[「\[［]\s*([-−－]?\s*\d+(?:\.\d+)?)\s*(?:分|pts?)?\s*[」\]］]?|[\s　]+(\d+(?:\.\d+)?)\s*(?:分|pts?)?)\s*$/i;
  const abilNum = (m) => parseFloat(String(m[1] != null ? m[1] : m[2]).replace(/[−－]/, '-').replace(/\s+/g, ''));
  // 特殊裝備：沒有數值，分數像能力一樣寫在說明最後（「50」），使用者自訂
  // 屏障：說明或特規裡有屏障關鍵字＋「DEF15/HP6」＋「6”內」（或特規「能量屏障 6”」）
  function barrierOf(w, out, name) {
    const names = Object.keys(ALGO).filter((k) => ALGO[k].type === 'barrier');
    const txt = String(w.text || '') + '、' + String(w.rules || '');
    const kw = names.find((k) => txt.includes(k));
    if (!kw) return null;
    const dh = txt.match(/DEF\s*(\d+)\s*[\/／，,、]?\s*HP\s*(\d+)\s*([×*]?\s*X)?/i);
    let inch = NaN;
    splitList(w.rules).forEach((t) => { const r = parseRule(t); if (r.name === kw && r.arg != null && isNaN(inch)) inch = dist(r.arg); });
    if (isNaN(inch)) { const m = txt.match(/(\d+(?:\.\d+)?)\s*[”"″]\s*內\s*(?:視為|適用|獲得)/); if (m) inch = parseFloat(m[1]); }
    if (!dh || dh[3] || isNaN(inch) || !((+dh[1] - 3) in STR_BASE)) {
      out.warnings.push(`「${name}」有[${kw}]，但說明裡讀不到 ${!dh ? 'DEF、HP' : dh[3] ? '固定的 HP（寫成 HP3×X 這種要照人數算，還沒支援）' : '吋數'}，屏障先照說明最後寫的分數`);
      return null;
    }
    return { kw, def: +dh[1], hp: +dh[2], inch };
  }
  function scoreEquipment(w, out) {
    const name = clean(w.name) || '（未命名裝備）';
    const bar = barrierOf(w, out, name);
    if (bar) {
      const a = STR_BASE[bar.def - 3]; const m = 1 + bar.inch / 10; const v = r2(a * bar.hp * m);
      out.steps.push({ label: `特殊裝備：${name}（${bar.kw}）`, calc: `屏障算法：護盾 DEF${bar.def} 基數 ${a} × HP ${bar.hp} × (1 + ${bar.inch}/10)`, value: v });
      return v;
    }
    const pa = parseAbility({ text: w.text });
    if (isNaN(pa.score)) { out.warnings.push(`特殊裝備「${name}」說明最後沒有寫分數（例如「50」），這次算 0`); return 0; }
    out.steps.push({ label: `特殊裝備：${name}`, calc: '自訂分數', value: pa.score });
    return pa.score;
  }
  // 武器庫清單用：單獨一把武器的分數
  function weaponScore(w) {
    const out = { steps: [], warnings: [], notes: [] };
    let v;
    if (w.type === 'equipment') v = scoreEquipment(w, out);
    else if (Array.isArray(w.modes) && w.modes.length) v = scoreMulti(w, out);
    else v = scoreWeapon(w.type === 'multi' ? Object.assign({}, w, { type: modeType(w) }) : w, null, out);
    return { score: v, warnings: out.warnings };
  }
  // 能力分數：整個單位只加一次
  function unitAbilities(card, out) {
    let sum = 0;
    (card.abilities || []).forEach((a) => {
      const pa = parseAbility(a);
      if (isNaN(pa.score) || !pa.score) return;
      sum += pa.score;
      out.steps.push({ label: `能力：${pa.text.split('：')[0].slice(0, 24)}`, calc: `能力後面寫的 ${pa.score}（整個單位一次）`, value: pa.score });
    });
    return sum;
  }
  function parseAbility(a) {
    const raw = String((a && a.text) || '');
    const m = raw.match(ABIL_SCORE);
    if (m) return { text: clean(raw.slice(0, m.index)), score: abilNum(m) };
    // 舊存檔：分數放在另一欄
    const old = parseFloat(a && a.score);
    return { text: clean(raw), score: isNaN(old) ? NaN : old };
  }

  // 模型種類（能力值不同的模型分開列，例：歐克老大／歐克小子）
  function profilesOf(card) {
    if (Array.isArray(card.profiles) && card.profiles.length) return card.profiles;
    return [{ name: '', keywords: card.keywords, stats: card.stats }];
  }
  const profileKey = (p) => clean(p.name).split(' ')[0];
  // 某種模型的數量：單位構成裡提到它名稱的那幾行的數字
  function profileCount(p, lines, warn) {
    const key = profileKey(p);
    let n = 0;
    (lines || []).forEach((l) => {
      const c = clean(l);
      const m = c.match(/^(\d+)\s*[個名台隻位]/);
      if (m && key && c.includes(key)) n += parseInt(m[1], 10);
    });
    if (!n) warn.push(`單位構成裡找不到「${key || '（未命名模型）'}」的數量（要寫成「N個${key || '模型名'}…」），先當 1 個算`);
    return n || 1;
  }

  // ---------- 載具（設計系統(3)「載具/火炮算式」，跟步兵分開） ----------
  // (STR基數 + CON屬性基數 + AGI加成 + DEF平均) × 血量 × 速度 × (1 + 關鍵字) + 額外加成 + 護盾 + 能力 + 組員 × 0.5 + 武器（× 掛載位置）
  const FACES = ['F', 'S', 'R', 'T'];
  const FACE_NAME = { F: 'Front', S: 'Side', R: 'Rear', T: 'Top' };
  const AGI_K = 0.3; // AGI 括號裡的加成：-1 → −0.3、+0 → 0、+1 → +0.3
  const faceNum = (v) => (isDash(v) || !String(v == null ? '' : v).trim() ? NaN : firstNum(v));
  const hasRow = (r) => !!r && FACES.some((f) => !isNaN(faceNum(r[f])));
  function vehicleBase(st, armor, parts, warn, out) {
    let sum = 0;
    const strV = firstNum(st.STR);
    if (isDash(st.STR)) parts.push('STR - = 0');
    else if (!(strV in STR_BASE)) warn.push(`STR「${st.STR || ''}」查不到基數`); else { sum += STR_BASE[strV]; parts.push(`STR${strV}=${STR_BASE[strV]}`); }
    const conV = firstNum(st.CON);
    if (isDash(st.CON)) parts.push('CON - = 0');
    else if (!(conV in ATTR_BASE)) warn.push(`CON「${st.CON || ''}」查不到基數（屬性 1–9）`); else { sum += ATTR_BASE[conV]; parts.push(`CON${conV}=${ATTR_BASE[conV]}`); }
    const agiS = String(st.AGI || '').replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[−–]/g, '-');
    const am = agiS.match(/\(\s*([+-]?\d+)\s*\)/) || agiS.match(/^\s*([+-]\d+)\s*$/); // 4(+0)，或只寫 +0
    if (!am) warn.push(`AGI「${st.AGI || ''}」沒有寫括號裡的加成（例：4(+0)），這次當 +0`);
    const agi = am ? parseInt(am[1], 10) * AGI_K : 0;
    sum += agi; parts.push(`AGI加成${am ? am[1] : '+0'}=${r2(agi)}`);
    // DEF 平均：有砲塔取 8 面（砲塔 4 面＋車體 4 面），沒砲塔取車體 4 面；同一面寫兩個值（傾斜裝甲）取第一個
    // 砲塔＋車體 8 面；只有砲塔（例：伺服砲塔）就砲塔 4 面；沒有砲塔就車體 4 面
    const rows = hasRow(armor.turret) ? (hasRow(armor.hull) ? [['砲塔', armor.turret], ['車體', armor.hull]] : [['砲塔', armor.turret]]) : [['車體', armor.hull || {}]];
    const vals = [];
    let sloped = false;
    rows.forEach(([lbl, r]) => FACES.forEach((f) => {
      const raw = String(r[f] == null ? '' : r[f]);
      const v = faceNum(raw);
      if (raw.includes('/')) sloped = true;
      if (isNaN(v) || !((v - 3) in STR_BASE)) { warn.push(`DEF ${lbl} ${FACE_NAME[f]}「${raw}」查不到基數，這面算 0`); vals.push(0); return; }
      vals.push(STR_BASE[v - 3]);
    }));
    const avg = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
    if (sloped) out.notes.push('同一面寫了兩個 DEF 值（傾斜裝甲），DEF 平均取第一個值');
    sum += avg; parts.push(`DEF平均(${rows.length * 4}面)=(${vals.map(r2).join('+')})/${vals.length}=${r2(avg)}`);
    return sum;
  }
  // ---------- 單位構成裡的 [特規] ----------
  // 「1個士官[領導(Lv1)]配備：…」「1台X配備：重型爆彈槍[車體前方90°]*2、…」「5個組員：車長[領導 Lv2]*1、…」
  // 模型旁的 [ ] → 那幾個模型多了這些特規；武器旁的 [ ] → 那幾把武器多了這些特規；全部照關鍵字資料庫算分
  const normTag = (t) => { t = clean(t); const m = t.match(/^(.+?)\s*Lv\s*(\d+)$/i); return m && !/[()（）]/.test(t) ? `${m[1].trim()}(Lv${m[2]})` : t; };
  function splitItem(it) {
    const tags = [];
    const re = /[\[［]([^\]］]*)[\]］]/g;
    let m;
    while ((m = re.exec(it))) splitList(m[1]).forEach((t) => tags.push(normTag(t)));
    const nm = it.replace(re, '').trim().match(/^(.*?)\s*(?:[*×xX]\s*(\d+))?\s*$/);
    return { name: nm[1].trim(), tags, n: nm[2] ? parseInt(nm[2], 10) : 1 };
  }
  function parseComp(lines) {
    return (lines || []).map((l) => {
      const raw = String(l || '').replace(/^[\s⚫•●・]+/, '');
      const ci = raw.search(/[：:]/);
      const head = ci < 0 ? raw : raw.slice(0, ci);
      const body = ci < 0 ? '' : raw.slice(ci + 1);
      const equip = /配備\s*$/.test(head);
      const hm = head.replace(/配備\s*$/, '').match(/^\s*(\d+)\s*[個名位隻台輛架門]\s*(.*)$/);
      const model = splitItem(hm ? hm[2] : head.replace(/配備\s*$/, ''));
      const items = body ? body.split(/[、，,]/).map((x) => x.trim()).filter(Boolean).map(splitItem) : [];
      return { count: hm ? parseInt(hm[1], 10) : 0, name: model.name, tags: model.tags, weapons: equip ? items : [], roles: equip ? [] : items, raw };
    });
  }
  // 掛載位置的寫法 → 武器特規（同軸、固定、角度(N°) 的倍率在關鍵字資料庫）；砲塔、樞軸不算分
  function tagRule(t) {
    if (/同軸|備用/.test(t)) return '同軸';
    if (/固定/.test(t) && !/^完全固定$/.test(t)) return '固定'; // 「砲塔前方固定」也算固定
    const a = t.match(/(\d+)\s*[°度]/);
    if (a) return parseInt(a[1], 10) >= 360 ? null : `角度(${parseInt(a[1], 10)}°)`;
    if (/砲塔|樞軸/.test(t)) return null;
    return t;
  }
  // 武器多了 [特規] 之後的分數（steps 寫進 out；silent 時不寫）
  function weaponWith(w, tags, out) {
    const rules = tags.map(tagRule).filter(Boolean);
    const w2 = Object.assign({}, w, { rules: [clean(w.rules), ...rules].filter(Boolean).join('、') });
    if (w.type === 'equipment') return scoreEquipment(w2, out);
    if (Array.isArray(w.modes) && w.modes.length) return scoreMulti(w2, out);
    return scoreWeapon(w.type === 'multi' ? Object.assign(w2, { type: modeType(w) }) : w2, null, out);
  }
  const silent = () => ({ steps: [], warnings: [], notes: [] });
  // 模型多了 [特規] 之後，每個模型多幾分（本體＋額外加成的差）
  function bodyDelta(stats, keywords, tags, out, opt) {
    const o0 = silent(), o1 = silent();
    const b0 = scoreBody({ stats, keywords }, o0, opt);
    const b1 = scoreBody({ stats, keywords: [clean(keywords), ...tags].filter(Boolean).join('、') }, o1, opt);
    o1.warnings.filter((x) => !o0.warnings.includes(x)).forEach((x) => out.warnings.push(x));
    return (b1.body + b1.extra) - (b0.body + b0.extra);
  }
  function findWeapon(ws, nm) {
    const k = nm.replace(/\s+/g, '');
    const list = (ws || []).filter((w) => clean(w.name));
    return list.find((w) => zhKey(w.name) === k) || list.find((w) => clean(w.name).replace(/\s+/g, '').startsWith(k));
  }
  const zhKey = (s) => clean(s).replace(/\s+/g, '').replace(/[A-Za-z].*$/, '') || clean(s).replace(/\s+/g, '');
  function lineCount(lines, key, re) {
    let n = 0;
    (lines || []).forEach((l) => {
      const c = clean(l).replace(/^[⚫•●・]\s*/, '');
      const m = c.match(re);
      if (m && key && c.replace(/\s+/g, '').includes(key)) n += parseInt(m[1], 10);
    });
    return n;
  }
  function scoreVehicle(card) {
    const out = { steps: [], warnings: [], notes: [] };
    const p = profilesOf(card)[0] || { stats: {} };
    const armor = p.armor || {};
    const b = scoreBody({ stats: p.stats || {}, keywords: p.keywords }, out, { vehicle: armor, spells: card.spells });
    const st = p.stats || {};
    let model = b.body + b.extra;
    // 護盾：A ＝ 護盾 4 面 DEF 基數的平均（「-」那面＝0），B ＝ 護盾 HP；加 A × B
    if (b.barrier && !hasRow(armor.shield)) out.warnings.push(`有「${b.barrier.tok}」，但能力值表沒有 Shield 列，屏障沒算`);
    if (hasRow(armor.shield)) {
      const vs = FACES.map((f) => { const v = faceNum(armor.shield[f]); return isNaN(v) || !((v - 3) in STR_BASE) ? 0 : STR_BASE[v - 3]; });
      const a = vs.reduce((x, y) => x + y, 0) / 4;
      const hp = firstNum(armor.shield.HP);
      if (isNaN(hp)) out.warnings.push('Shield 列沒有寫護盾 HP，護盾沒算');
      else if (b.barrier) { const v = a * hp * b.barrier.m; model += v; out.steps.push({ label: `額外加成：護盾＋${b.barrier.tok}`, calc: `屏障算法：A = 護盾 4 面基數平均 (${vs.map(r2).join('+')})/4 = ${r2(a)}，B = 護盾HP ${hp}；A × B × (1 + ${b.barrier.x}/10)`, value: r2(v) }); }
      else { model += a * hp; out.steps.push({ label: '額外加成：護盾', calc: `A = 護盾 4 面基數平均 (${vs.map(r2).join('+')})/4 = ${r2(a)}，B = 護盾HP ${hp}；A × B`, value: r2(a * hp) }); }
    }
    out.bares = [model]; // OC 用：本體＋額外＋護盾
    // 能力：整個單位算一次（使用者 2026-12-25），不乘台數
    const vAbil = unitAbilities(card, out);
    // 組員：每名照步兵算式、先取整，× 人數；領導(LvX) 照部隊 6 × (X − 1)；全部 × 0.5
    let crewSum = 0;
    const crewDesc = [];
    (card.crew || []).forEach((c, i) => {
      const cs = Object.assign({}, c.stats || {});
      if (cs.CON == null || cs.CON === '') if (cs.PH != null) cs.CON = cs.PH;
      out.steps.push({ label: `〔組員：${clean(c.name) || '組員 ' + (i + 1)}〕`, calc: '', value: '' });
      const cb = scoreBody({ stats: cs, keywords: c.keywords }, out, { crew: true });
      const per = round5(cb.body + cb.extra);
      const key = zhKey(c.name) || '組員';
      let n = lineCount(card.composition, key, /^(\d+)\s*[個名位]/);
      if (!n) { out.warnings.push(`單位構成裡找不到「${key}」的人數（要寫成「N個${key}：…」），先當 1 個算`); n = 1; }
      crewSum += per * n;
      crewDesc.push(`${per}×${n}`);
      out.steps.push({ label: '組員每名', calc: `${r2(cb.body + cb.extra)} → ${per}；${n} 個`, value: per * n });
    });
    // 組員那幾行的 [特規]：「5個組員[…]」→ 5 個都加；「車長[領導 Lv2]*1」→ 那 1 個加
    const comp = parseComp(card.composition);
    comp.forEach((c) => {
      if (c.weapons.length) return;
      const crew = (card.crew || []).find((x) => { const k = zhKey(x.name); return k && c.name.replace(/\s+/g, '').includes(k); });
      if (!crew) return;
      const cs = Object.assign({}, crew.stats || {});
      if ((cs.CON == null || cs.CON === '') && cs.PH != null) cs.CON = cs.PH;
      const add = (tags, n, who) => {
        if (!tags.length) return;
        const d = bodyDelta(cs, crew.keywords, tags, out, { crew: true });
        const v = round5(d * n);
        crewSum += v; crewDesc.push(`[${tags.join('、')}]${v}`);
        out.steps.push({ label: `組員 ${who}［${tags.join('、')}］`, calc: `每個 +${r2(d)}${n > 1 ? ' × ' + n : ''}`, value: v });
      };
      add(c.tags, c.count || 1, c.name);
      c.roles.forEach((r) => add(r.tags, r.n, r.name));
    });
    if (crewSum) {
      const cr = round5(crewSum * 0.5);
      model += cr;
      out.steps.push({ label: '組員合計', calc: `(${crewDesc.join(' + ')}) × 0.5`, value: `${r2(crewSum * 0.5)} → ${cr}` });
    }
    // 武器：單位構成「配備：」那一行的每一項＝武器[特規／掛載位置]*數量；每一項先取整
    const usedW = new Set();
    let wSum = 0;
    comp.forEach((c) => {
      if (!c.weapons.length) return;
      const vtags = c.tags; // 「1台X[…]配備」：載具本身多的特規
      if (vtags.length) {
        const d = bodyDelta(st, p.keywords, vtags, out, { vehicle: armor });
        model += d; out.steps.push({ label: `單位構成［${vtags.join('、')}］`, calc: '載具多的特規', value: r2(d) });
      }
      c.weapons.forEach((it) => {
        const w = findWeapon(card.weapons, it.name);
        if (!w) { out.warnings.push(`單位構成的「${it.name}」在武器表找不到，沒算`); return; }
        usedW.add(w);
        const v = weaponWith(w, it.tags, out);
        const x = round5(v * it.n);
        wSum += x;
        if (it.tags.some((t) => /樞軸/.test(t))) out.notes.push(`「${it.name}[樞軸]」：樞軸暫定 ×1`);
        out.steps.push({ label: `　${it.name}${it.tags.length ? '［' + it.tags.join('、') + '］' : ''}`, calc: `${v}${it.n > 1 ? ' × ' + it.n + ' 把' : ''}`, value: x });
      });
    });
    (card.weapons || []).forEach((w) => {
      if (usedW.has(w) || (!clean(w.name) && !w.STR && !w.RNG)) return;
      const v = weaponWith(w, [], out);
      if (w.type !== 'equipment') out.warnings.push(`「${clean(w.name)}」在單位構成的「配備：」裡找不到，先算 1 把`);
      wSum += v;
    });
    model += wSum;
    const vkey = zhKey(card.name);
    const cnt = lineCount(card.composition, vkey, /^(\d+)\s*[台輛架門]/) || 1;
    out.steps.push({ label: '每台', calc: `本體 ${r2(b.body)} + 額外 ${r2(b.extra)} + 其他（護盾、組員）+ 武器 ${wSum}`, value: r2(model) });
    const total = round5(model * cnt + vAbil);
    out.steps.push({ label: '總分', calc: `${cnt > 1 ? `${r2(model)} × ${cnt} 台` : `${r2(model)}`}${vAbil ? ` + 能力 ${r2(vAbil)}` : ''}`, value: total });
    out.total = total;
    out.profiles = [{ name: clean(p.name), strValue: b.strV, count: cnt, model: round5(model) }];
    out.modelCount = cnt;
    out.strValue = b.strV;
    out.vehicle = true;
    return out;
  }

  // ---------- OC 佔點值（使用者 2026-12-29：取代 WT，自動計算、不能手填） ----------
  // 裸裝分＝每個模型的本體＋額外加成（含護盾），不含武器、能力、組員；四捨五入後查級距。
  // 級距起點 50、150、400、800，之後每級寬度比前一級多 200（1400、2200、3200…），不封頂。
  // 同一單位以隊員（人數最多的模型）為準；[戰線]、[超重型] 的 ×2 是佔點時才乘，不寫進卡上的 OC。
  function ocOf(bare) {
    const v = Math.round(bare);
    const first = [50, 150, 400, 800];
    let oc = 1;
    for (const x of first) { if (v < x) return oc; oc++; }
    for (let at = 1400, w = 800; v >= at; at += w, w += 200) oc++;
    return oc;
  }
  function noHold(card) {
    if (clean(card.category) === '飛行器') return '飛行器';
    const toks = profilesOf(card).flatMap((p) => splitList(p.keywords));
    for (const t of toks) if (t === '建築' || t === '無人駕駛') return t;
    if (toks.some((t) => /^(載具|機甲)/.test(t)) && toks.some((t) => /^(飛行|懸停)/.test(t))) return '飛行器';
    return null;
  }
  function unitOC(card, res) {
    const no = noHold(card);
    if (no) return { value: '-', calc: `${no}不能佔領目標點` };
    const bares = res.bares || [];
    if (!bares.length || bares.some((x) => isNaN(x))) return { value: '', calc: '能力值還沒填完' };
    const votes = new Map();
    bares.forEach((b, i) => {
      const oc = ocOf(b); const n = ((res.profiles || [])[i] || {}).count || 1;
      const v = votes.get(oc) || { oc, n: 0, i, bare: b };
      v.n += n; v.i = i; v.bare = b; votes.set(oc, v);
    });
    const top = [...votes.values()].sort((a, b) => b.n - a.n || b.i - a.i)[0];
    return { value: String(top.oc), calc: `裸裝分（本體＋額外加成，不含武器、能力）${Math.round(top.bare)}${bares.length > 1 ? '，以隊員為準' : ''}` };
  }
  // 把算出來的 OC 寫進卡片（組員不佔點，寫 -）；舊存檔的 WT 拿掉。回傳有沒有改到
  function applyOC(card, res) {
    const v = (res || scoreUnit(card)).oc;
    let changed = false;
    const put = (st, x) => { if (!st) return; if (st.OC !== x || 'WT' in st) changed = true; delete st.WT; st.OC = x; };
    (card.profiles || []).forEach((p) => put(p.stats, v));
    (card.crew || []).forEach((c) => put(c.stats, '-'));
    return changed;
  }
  function scoreUnit(card) {
    const out = scoreCard(card || {});
    const oc = unitOC(card || {}, out);
    out.oc = oc.value;
    out.steps.push({ label: 'OC（佔點值）', calc: oc.calc, value: oc.value });
    return out;
  }
  function scoreCard(card) {
    if (card && card.kind === 'vehicle') return scoreVehicle(card);
    const out = { steps: [], warnings: [], notes: [] };
    const profiles = profilesOf(card);
    const multi = profiles.length > 1;

    // 武器分數：照武器欄，每把算一次
    const wScore = new Map();
    (card.weapons || []).forEach((w0) => {
      let w = w0, v;
      if (w.type === 'equipment') v = scoreEquipment(w, out);
      else if (Array.isArray(w.modes) && w.modes.length) v = scoreMulti(w, out);
      else {
        if (w.type === 'multi') w = Object.assign({}, w, { type: modeType(w) }); // 只是用了「近戰＋射擊」圖示的單一武器：看 RNG
        if (!clean(w.name) && !w.STR && !w.RNG) return;
        v = scoreWeapon(w, null, out);
      }
      wScore.set(w0, v);
    });
    const allW = [...wScore.values()].reduce((x, y) => x + y, 0);

    // 武器加到哪些模型：照單位構成「N個X配備：武器、武器*2」（2026-12-10 使用者規則）
    // 單位構成都沒寫配備的單位 → 照舊，每個模型帶全部武器
    const compLines = parseComp(card.composition).filter((c) => c.count > 0)
      .map((c) => Object.assign(c, { items: c.weapons.length ? c.weapons : c.roles }));
    const perLine = compLines.some((c) => c.items.length);
    const used = new Set();
    const lineWeapons = (c) => {
      let sum = 0; const parts = [];
      c.items.forEach((it) => {
        const w = findWeapon(card.weapons, it.name);
        if (!w) { out.warnings.push(`單位構成「${c.name}」配備的「${it.name}」在武器欄找不到，沒算`); return; }
        used.add(w);
        const v = (wScore.get(w) || 0) * it.n;
        sum += v; parts.push(`${it.name}${it.n > 1 ? '×' + it.n : ''} ${r2(v)}`);
      });
      return { sum, parts };
    };

    let unit = 0;
    let anyIndependent = false;
    const perProfile = [];
    const lineModels = []; // 每種模型（單位構成每一行）一個模型的分數：給「增加 N 個 X，每個 ?pts」選項同步用
    const lineOf = (p) => compLines.filter((c) => (multi ? profileKey(p) && c.raw.includes(profileKey(p)) : true));
    // 先算每種模型的本體和能力
    const prof = profiles.map((p, idx) => {
      if (multi) out.steps.push({ label: `〔${clean(p.name) || '模型 ' + (idx + 1)}〕`, calc: '', value: '' });
      const b = scoreBody({ stats: p.stats || {}, keywords: p.keywords }, out, { spells: card.spells });
      anyIndependent = anyIndependent || b.independent;
      // 能力不算進每個模型：整個單位加一次（見下方 unitAbilities）
      const abil = 0;
      return { p, b, abil };
    });
    out.bares = prof.map(({ b }) => b.body + b.extra);
    if (perLine) {
      // 卡上有、但單位構成沒有人配備的武器：照舊算在每個模型上
      const lines = prof.map((x) => ({ x, ls: lineOf(x.p) }));
      lines.forEach(({ ls }) => ls.forEach((c) => { c._w = lineWeapons(c); }));
      const extra = [...wScore.entries()].filter(([w]) => !used.has(w));
      const extraSum = extra.reduce((t, [, v]) => t + v, 0);
      if (extra.length) out.warnings.push(`武器欄的「${extra.map(([w]) => clean(w.name)).join('、')}」單位構成裡沒有人配備，先算在每個模型上`);
      lines.forEach(({ x, ls }) => {
        const { p, b, abil } = x;
        let count = 0, first = null;
        if (!ls.length) {
          out.warnings.push(`單位構成裡找不到「${profileKey(p) || '（未命名模型）'}」的數量和配備（要寫成「N個${profileKey(p) || '模型名'}配備：…」），先當 1 個、帶全部武器算`);
          ls = [{ count: 1, name: profileKey(p), _w: { sum: allW, parts: ['全部武器'] } }];
        }
        ls.forEach((c) => {
          const model = b.body + b.extra + abil + c._w.sum + extraSum;
          const modelR = round5(model);
          const sub = round5(modelR * c.count);
          out.steps.push({ label: `${c.count}個${c.name}`, calc: `本體 ${r2(b.body)} + 額外 ${r2(b.extra)}${abil ? ' + 能力 ' + r2(abil) : ''} + 武器（${c._w.parts.join('、') || '無'}${extraSum ? '、其他 ' + r2(extraSum) : ''}）= ${r2(model)} → ${modelR}；× ${c.count}`, value: sub });
          unit += sub; count += c.count; if (first == null) first = modelR;
          lineModels.push({ name: clean(c.name), model: modelR, count: c.count });
        });
        perProfile.push({ name: clean(p.name), strValue: b.strV, count, model: first });
      });
      out.notes.push('武器分數照武器欄算，加到哪些模型照單位構成的「配備：」');
    } else {
      prof.forEach(({ p, b, abil }) => {
        const model = b.body + b.extra + abil + allW;
        const modelR = round5(model);
        out.steps.push({ label: '每個模型', calc: `本體 ${r2(b.body)} + 額外 ${r2(b.extra)}${abil ? ' + 能力 ' + r2(abil) : ''} + 武器 ${allW}`, value: `${r2(model)} → ${modelR}` });
        const count = multi ? profileCount(p, card.composition, out.warnings) : modelCount(card.composition);
        const sub = round5(modelR * count);
        out.steps.push({ label: '模型數', calc: `依單位構成：${count} 個；${modelR} × ${count}`, value: sub });
        unit += sub;
        perProfile.push({ name: clean(p.name), strValue: b.strV, count, model: modelR });
        [profileKey(p), ...(multi ? compLines.filter((c) => profileKey(p) && c.raw.includes(profileKey(p))) : compLines).map((c) => c.name)]
          .filter(Boolean).forEach((n) => lineModels.push({ name: clean(n), model: modelR }));
      });
      if (allW) out.notes.push('單位構成沒有寫「配備：」，武器分數算在每一個模型上');
    }

    // 單位構成裡的 [特規]：模型旁的（例：士官[領導(Lv1)]）加在那幾個模型上；武器旁的加在那幾把武器上
    parseComp(card.composition).forEach((c) => {
      const cnt = c.count || 1;
      const prof = multi ? profiles.find((p) => profileKey(p) && c.raw.includes(profileKey(p))) || profiles[0] : profiles[0];
      if (c.tags.length) {
        const d = bodyDelta(prof.stats || {}, prof.keywords, c.tags, out);
        const v = round5(d * cnt);
        if (v) { unit += v; out.steps.push({ label: `單位構成 ${c.name}［${c.tags.join('、')}］`, calc: `每個 +${r2(d)}${cnt > 1 ? ' × ' + cnt : ''}`, value: v }); }
        else out.notes.push(`單位構成「${c.name}[${c.tags.join('、')}]」不加分`);
      }
      c.weapons.forEach((it) => {
        if (!it.tags.length) return;
        const w = findWeapon(card.weapons, it.name);
        if (!w) { out.warnings.push(`單位構成的「${it.name}[${it.tags.join('、')}]」在武器表找不到，沒算`); return; }
        const d = weaponWith(w, it.tags, silent()) - weaponWith(w, [], silent());
        const v = round5(d * it.n * cnt);
        unit += v;
        out.steps.push({ label: `單位構成 ${it.name}［${it.tags.join('、')}］`, calc: `每把 ${d >= 0 ? '+' : ''}${r2(d)} × ${it.n * cnt}`, value: v });
      });
    });

    // 能力：整個單位算一次（使用者 2026-12-25：5 人單位有 100 分能力＝加 100，不是 500；不分獨立／部隊）
    const uAbil = unitAbilities(card, out);
    unit += uAbil;
    const total = round5(unit);
    out.steps.push({ label: '總分', calc: (multi ? perProfile.map((x) => `${x.name} ${x.model}×${x.count}`).join(' + ') : `${unit - uAbil}`) + (uAbil ? ` + 能力 ${r2(uAbil)}` : ''), value: total });
    out.total = total;
    out.profiles = perProfile;
    out.lineModels = lineModels;
    out.modelCount = perProfile.reduce((s, x) => s + x.count, 0);
    out.strValue = perProfile.length === 1 ? perProfile[0].strValue : NaN;
    return out;
  }

  function setCompound(items) {
    const map = {};
    (items || []).forEach((it) => {
      const inc = (it.includes || []).map(clean).filter(Boolean);
      if (!inc.length) return;
      [it.name, ...(it.aliases || [])].forEach((n) => { n = clean(n); if (n && !map[n]) map[n] = inc; });
    });
    COMPOUND = map;
  }
  const getCompound = () => COMPOUND;
  // ---------- 選項加價（使用者 2026-12-27）：一律照神族升級的算法自己算，不管欄位裡填什麼 ----------
  // 替換＝新武器分數 − 被換掉的武器分數；加裝＝那把武器的分數；能力值、特規升級＝一個模型的分數差。
  // 算不出來的（效果有條件、武器沒數值）回傳 null，保留原本寫的
  // 統稱以劍為基準（使用者 2026-12-27）
  const OPT_GENERIC = { '動力武器': '動力劍', '精工動力武器': '精工動力劍', '查納巴爾武器': '查納巴爾軍刀', '一雙閃電爪': '閃電爪×2' };
  const to5 = (x) => { const v = Math.sign(x) * Math.floor(Math.abs(x) / 5 + 0.5) * 5; return v || (Math.abs(x) >= 0.5 ? Math.sign(x) * 5 : 0); };
  function autoOptions(card, lib) {
    const opts = card.options || [];
    const T = (o) => mulSign(String(o.text || '')).replace(/（/g, '(').replace(/）/g, ')').trim();
    const comp = parseComp(card.composition).filter((c) => c.count > 0 && (c.weapons.length || !(card.kind === 'vehicle')));
    const many = comp.reduce((t, c) => t + c.count, 0) > 1 || opts.some((o) => /增加\s*\d+\s*[個名隻台輛]/.test(T(o)));
    const near = (lib || []).filter((x) => x.series === text0(card.series) && x.faction === text0(card.faction));
    const same = (lib || []).filter((x) => x.series === text0(card.series) && x.faction !== text0(card.faction));
    near.sort((a, b) => (b.subfaction === text0(card.subfaction)) - (a.subfaction === text0(card.subfaction)));
    const pools = [card.weapons || [], card.optionWeapons || [], near.map((x) => x.w), same.map((x) => x.w)];
    const look = (nm) => { if (nm) for (const p of pools) { const w = findWeapon(p, nm); if (w) return w; } return null; };
    const usable = (w, v, out) => {
      if (w.type === 'equipment') return barrierPts(w) != null || !isNaN(parseAbility({ text: w.text }).score);
      return !out.warnings.some((x) => /查不到基數|，「[^」]*」查不到$|沒有數字|還沒有填/.test(x)) && !isNaN(v);
    };
    // 一項武器：「重型爆彈槍(車體前方90°)×2」→ 分數；找不到或沒數值 → null
    const itemScore = (raw) => {
      const nm0 = clean(raw).replace(/\s+/g, '');
      if (!nm0) return null;
      if (OPT_GENERIC[nm0]) return itemScore(OPT_GENERIC[nm0]);
      let w = look(nm0), n = 1, tags = [];
      if (!w) {
        const m = nm0.match(/^(.*?)(?:\(([^()]*)\))?(?:×(\d+))?$/);
        n = m[3] ? +m[3] : 1;
        if (m[2]) tags = [m[2]].filter((t) => /[°度]|固定|同軸|備用|樞軸|砲塔/.test(t));
        w = look(m[1]);
      }
      if (!w) return null;
      const out = silent(); const v = weaponWith(w, tags, out);
      return usable(w, v, out) ? round5(v) * n : null;
    };
    // 「[支援武器]列表中的任何裝備」→ 武器庫那一類的平均
    const listScore = (cat) => {
      const v = near.filter((x) => x.category === cat).map((x) => { const out = silent(); const n = weaponWith(x.w, [], out); return usable(x.w, n, out) ? n : null; }).filter((x) => x != null);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    };
    const names = (t) => { const b = [...t.matchAll(/\[([^\[\]]+)\]/g)].map((m) => m[1]); return b.length ? b : [t.replace(/^任意/, '')]; };
    const fromScore = (t) => {
      const v = names(t).map(itemScore);
      if (v.some((x) => x == null)) return null;
      return /\]\s*或\s*\[/.test(t) ? Math.min(...v) : v.reduce((a, b) => a + b, 0);
    };
    const profs = profilesOf(card);
    const profFor = (t) => profs.find((p) => profileKey(p) && t.includes('[' + profileKey(p) + ']')) || profs[0] || { stats: {} };
    const bodyOf = (p, stats, kw, out) => { const b = scoreBody({ stats, keywords: kw }, out, card.kind === 'vehicle' ? { vehicle: p.armor || {} } : {}); return b.body + b.extra; };
    // 能力值／特規升級 → 一個模型差幾分
    const effect = (t0) => {
      const t = t0.replace(/^[^：:]*[：:]\s*/, '').replace(/[。\s]+$/, '');
      const p = profFor(t0); const st = p.stats || {};
      const model = (r) => (r.vehicle ? r.profiles[0] : r.lineModels.find((x) => x.name.includes(profileKey(p))) || r.lineModels[0] || {}).model;
      const diff = (stats, kw) => {
        const c2 = Object.assign({}, card, profs.length && (card.profiles || []).length ? { profiles: card.profiles.map((x) => (x === p ? Object.assign({}, x, { stats, keywords: kw }) : x)) } : { stats, keywords: kw });
        const a = scoreUnit(card), b = scoreUnit(c2);
        if (b.warnings.some((x) => !a.warnings.includes(x))) return null;
        const raw = bodyOf(p, stats, kw, silent()) - bodyOf(p, st, p.keywords, silent());
        return model(b) - model(a) || raw;
      };
      let m = t.match(/^(?:.*關鍵字[，,]\s*)?(?:此單位|此模型|整個單位|此載具|任意模型|每個[^，。]{0,8}模型)?都?(?:可以|可)?獲得\[([^\[\]]+)\]$/);
      if (m) return diff(st, [clean(p.keywords), m[1]].filter(Boolean).join('、'));
      m = t.match(/^(?:此單位|此模型|每個模型)的?([A-Z]{1,3})\s*([+-]\d+)$/) || t.match(/升級[^，。]*\(([A-Z]{1,3})\s*([+-]\d+)\)$/);
      if (m && st[m[1]] != null && /\d/.test(String(st[m[1]]))) return diff(Object.assign({}, st, { [m[1]]: String(st[m[1]]).replace(/\d+/, (x) => +x + +m[2]) }), p.keywords);
      // 武器升級：[X]獲得[Y]、[X](射擊|近戰)模式AS+1、X可以升級[Y]能力
      m = t.match(/^(?:此單位|此模型)?的?\[([^\[\]]+)\](射擊模式|近戰模式)?\s*(?:獲得\[([^\[\]]+)\]|([A-Z]{1,3})\s*([+-]\d+))$/);
      const u = m ? null : t.match(/^(?:每個模型|此模型|此單位)的\[?([^\[\]]+?)\]?可以升級\[([^\[\]]+)\](?:能力)?$/);
      const w = (m || u) && findWeapon(card.weapons, (m || u)[1]);
      if (!w) return null;
      const w2 = JSON.parse(JSON.stringify(w)); const rule = m ? m[3] : u[2];
      let parts = (w2.modes || []).length ? w2.modes.filter((x) => !(m && m[2]) || modeType(x) === (m[2] === '射擊模式' ? 'ranged' : 'melee')) : [w2];
      if (rule) { const had = parts.filter((x) => splitList(x.rules).some((y) => parseRule(y).name === parseRule(rule).name)); if (had.length) parts = had; } // 本來就有這個特規的模式才升級
      parts.forEach((x) => { if (rule) x.rules = [clean(x.rules), rule].filter(Boolean).join('、'); else x[m[4]] = String(x[m[4]] == null || isDash(x[m[4]]) ? '0' : x[m[4]]).replace(/[+-]?\d+/, (v) => { const r = +v + +m[5]; return /^[+-]/.test(v) && r >= 0 ? '+' + r : String(r); }); });
      const a = silent(), b = silent();
      const d = weaponWith(w2, [], b) - weaponWith(w, [], a);
      return b.warnings.some((x) => !a.warnings.includes(x)) ? null : d;
    };
    const HEADISH = /以下|替換[成為]\s*[：:]?\s*$/;
    let head = null;
    return opts.map((o) => {
      const t = T(o);
      if (/(?:增加|加入)\s*\d+\s*[個名隻台輛]/.test(t)) { head = null; return null; }
      if (HEADISH.test(t) && !(o.sub && head)) {
        const r = t.match(/[將把]\s*(.+?)\s*替換/);
        head = { t, from: r ? r[1] : '', side: /兩側/.test(t) ? 2 : 1 };
        return null;
      }
      const lead = /^(此|任意|每|最多|整個|\d|\[[^\[\]]+\](?!列表))/.test(t);
      if (!o.sub && lead) head = null; // 自己一行講完的選項
      let v = effect(t), whole = v != null && /整個單位|(?:^|[：:]\s*)此單位(?!內)/.test(t);
      let ctx = (head ? head.t : '') + t, each = '';
      if (v == null) {
        const r = t.match(/[將把]\s*(.+?)\s*替換[成為]\s*(.+)$/);
        const base = r ? r[1] : head ? head.from : '';
        if (/^任意[^\[模]/.test(base)) each = '每把';
        let to = r ? r[2] : t;
        if (!r && lead && !/\]列表/.test(t)) { const e = t.match(/.*(?:配備|裝備|選擇)\s*(\[[^\[\]]+\]|[^，。：:]+)$/); if (!e) return { bad: true }; to = e[1]; }
        const list = t.match(/\[([^\[\]]+)\]列表/);
        const add = list ? listScore(list[1]) : itemScore(names(to)[0]);
        const sub = base ? fromScore(base) : 0;
        if (add == null || sub == null) return { bad: true };
        v = (add - sub) * (head ? head.side : 1);
      }
      v = to5(v);
      const per = many && (/每個|任意|都可以|每有/.test(ctx) || /最多\s*(?:[2-9]|\d\d)/.test(ctx));
      return { v, pts: !v ? (per && !whole && !each ? '每個免費' : '免費') : whole && many ? `${v}pts/模型` : each ? `${each}${v}pts` : per ? `每個${v}pts` : `${v}pts` };
    });
  }
  const text0 = (s) => String(s == null ? '' : s).trim();
  // 「此單位可以最多增加 N 個[X]」＋「每個 ?pts」的選項：加價自動等於 X 一個模型的分數（使用者 2026-12-21）
  // X 要對得到單位構成裡的模型名稱才改（例：幼體蟑螂的「增加屍體蟑螂」對不到，不動）。回傳改了哪些
  function syncOptionPts(card, res, lib) {
    const changed = [], kept = [];
    const lm = (res && res.lineModels) || [];
    (card.options || []).forEach((o) => {
      const m = String(o.text || '').match(/(?:增加|加入)\s*\d+\s*(?:個|名|隻|台|輛)\s*[\[［]?([^\]］，,。、；;\s]+)/);
      if (!m) return;
      const t = clean(m[1]);
      const hit = lm.find((x) => x.name === t) || lm.find((x) => x.name && (x.name.startsWith(t) || t.startsWith(x.name))) || lm.find((x) => x.name && x.name.endsWith(t))
        || lm.slice().sort((a, b) => (b.count || 0) - (a.count || 0)).find((x) => lm.length === 1 || x.count > 1); // 名稱對不到：用人數最多的那種模型
      const to = hit && hit.model > 0 ? `每個${hit.model}pts` : null;
      if (!to) kept.push(o);
      if (!to || text0(o.pts) === to) return;
      changed.push({ text: o.text, from: o.pts, to });
      o.pts = to;
    });
    // 屏障裝備（使用者 2026-12-24：算出來的分數不一樣就直接改）：說明最後的「N」和同名選項的 pts 改成算出來的分數
    [...(card.weapons || []), ...(card.optionWeapons || [])].forEach((w) => {
      const v = barrierPts(w);
      if (v == null) return;
      const t = String(w.text || ''); const m = t.match(ABIL_SCORE);
      if (!m || abilNum(m) !== v) { const nt = (m ? t.slice(0, m.index) : t).replace(/\s+$/, '') + ` 「${v}」`; changed.push({ text: clean(w.name), from: m ? String(abilNum(m)) : '（沒寫）', to: String(v) }); w.text = nt; }
    });
    changed.kept = kept;
    autoOptions(card, lib).forEach((a, i) => {
      if (!a) return;
      const o = card.options[i];
      if (a.bad) { changed.kept.push(o); return; }
      if (text0(o.pts) === a.pts) return;
      changed.push({ text: o.text, from: o.pts, to: a.pts });
      o.pts = a.pts;
    });
    return changed;
  }
  // 特規後面的數字統一用括號（使用者 2026-12-25）：HE3” → HE(3”)、免傷5+ → 免傷(5+)、幽能Lv5 → 幽能(Lv5)、曲射-1 → 曲射(-1)
  // 關鍵字列、武器／法術特規整格處理；能力、單位構成、選項、說明只改 [ ] 裡面的
  const PAREN_TOK = /^([✶*]?)([^\d()（）\s\[\]][^()（）\[\]]*?)\s*(Lv\s*\d+|[-−]?\d+(?:\.\d+)?\s*\+?\s*[”"]?|X\+?)$/i;
  const PAREN_EN = ['HE', 'HEAT', 'AOE', 'EMP', 'APHE'];
  function parenTok(t) {
    const s = t.trim();
    const bm = s.match(/^\[([^\[\]]+)\]$/); // 特規欄裡寫成 [HE3”] 的
    if (bm) return t.replace(s, '[' + parenTok(bm[1]).trim() + ']');
    const m = s.match(PAREN_TOK);
    if (!m) return t;
    const name = m[2].trim();
    if (!/[A-Za-z\u4e00-\u9fff]/.test(name)) return t;
    if (!/[\u4e00-\u9fff]/.test(name) && /[A-Za-z]$/.test(name) && /^[-−]?\d/.test(m[3]) && !PAREN_EN.includes(name.toUpperCase())) return t; // 英文型號（B1、T-800）不動
    let arg = m[3].replace(/\s+/g, '').replace(/−/g, '-');
    if (/^lv/i.test(arg)) arg = 'Lv' + arg.slice(2);
    return t.slice(0, t.length - t.trimStart().length) + `${m[1]}${name}(${arg})` + t.slice(t.trimEnd().length);
  }
  const parenList = (s) => (typeof s === 'string' ? s.replace(/[^、，,]+/g, parenTok) : s);
  // 乘法、數量統一用 ×：自動砲*2 → 自動砲×2（使用者 2026-12-26）
  const mulSign = (s) => (typeof s === 'string' ? s.replace(/([^\s*]) ?\*(\d)/g, '$1×$2') : s);
  const parenBr = (s) => (typeof s === 'string' ? mulSign(s).replace(/\[([^\[\]]+)\]/g, (m, x) => '[' + parenList(x) + ']') : s);
  function parenWeapon(w) {
    if (!w) return w;
    if ('name' in w) w.name = mulSign(w.name);
    if ('rules' in w) w.rules = parenList(w.rules);
    if ('text' in w) w.text = parenBr(w.text);
    (w.modes || []).forEach((m) => { if ('rules' in m) m.rules = parenList(m.rules); });
    return w;
  }
  function parenCard(card) {
    (card.profiles || []).forEach((p) => { p.keywords = parenList(p.keywords); });
    (card.crew || []).forEach((c) => { c.keywords = parenList(c.keywords); });
    [...(card.weapons || []), ...(card.optionWeapons || [])].forEach(parenWeapon);
    ((card.spells && card.spells.list) || []).forEach((s) => { s.rules = parenList(s.rules); s.text = parenBr(s.text); });
    if (Array.isArray(card.composition)) card.composition = card.composition.map(parenBr);
    (card.abilities || []).forEach((a) => { a.text = parenBr(a.text); });
    (card.options || []).forEach((o) => { o.text = parenBr(o.text); });
    return card;
  }
  // 屏障裝備的分數（取到 5 的倍數）；不是屏障或讀不到數值 → null
  function barrierPts(w) {
    if (!w || w.type !== 'equipment') return null;
    const o = { steps: [], warnings: [] };
    if (!barrierOf(w, o, clean(w.name))) return null;
    return round5(scoreEquipment(w, o));
  }
  // 資料卡顯示：關鍵字裡有護盾算法的特規 → DEF、HP 斜線後是護盾值
  const hasShield = (kw) => /能量護盾/.test(kw || '') || splitList(kw).some((t) => { const a = algoOf(parseRule(t).name); return a && a.type === 'shield'; });
  global.TaktikCalc = { parenCard, parenWeapon, parenList, parenBr, normKey, setScores, getScoreTables, weaponScore, scoreEquipment, setCompound, getCompound, syncOptionPts, autoOptions, barrierPts, algoOf, hasShield, scoreUnit, applyOC, ocOf, parseAbility, meleeX, modeType, round5, STR_BASE, ATTR_BASE, clean, splitList, parseRule, num, firstNum };
})(typeof window !== 'undefined' ? window : globalThis);
