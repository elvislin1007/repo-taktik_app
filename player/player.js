// Taktik 玩家端 App — 頂端列＋左側選單的外殼，裡面放各個功能（目前：單位圖鑑）。
// 單位圖鑑：搜尋 units/ 的單位，照資料夾一層層篩選。不需要權杖：
// 發布時 GitHub Actions 會把 units/ 打包成網站上的 units.json，這裡只讀那個檔案。
// 玩家端只能看，不放任何編輯入口。
(function () {
  'use strict';
  const R = window.TaktikRepo;
  const C = window.TaktikCalc;
  const CARD = window.TaktikCard;
  const BUNDLE_KEY = 'taktik-units-bundle-v1'; // 上次讀到的 units.json，沒網路時先顯示

  const $ = (id) => document.getElementById(id);
  const text = (s) => String(s == null ? '' : s).trim();
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => { if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c)); });
    return n;
  }
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 空間不足或封鎖時略過 */ } },
  };


  // ---------- 關鍵字 ----------
  // keywords.json（編輯器維護）。資料卡上查得到的特規變成藍字虛線，點了跳出說明；說明裡的 [ ] 也能再點，返回一層層回去
  const KW = window.TaktikKW;
  const KW_KEY = 'taktik-keywords-v1';
  let kwdb = store.get(KW_KEY, null);
  // 沒有說明的（例：只為了算分建的「算分特規」）不在玩家端顯示、不變成連結
  const kwVisible = (d) => ({ items: ((d && d.items) || []).filter((it) => String(it.text || '').trim() || (it.includes && it.includes.length)) });
  let kwIndex = KW.buildIndex(kwVisible(kwdb));
  if (kwdb && kwdb.items) C.setScores(kwdb.items); // 算法（護盾算法等）影響資料卡顯示
  async function loadKeywords() {
    try {
      const r = await fetch('../keywords.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      kwdb = await r.json();
      kwIndex = KW.buildIndex(kwVisible(kwdb));
      store.set(KW_KEY, kwdb);
      if (kwdb && kwdb.items) C.setScores(kwdb.items);
    } catch (e) { /* 沒網路就用上次的 */ }
  }
  const kwById = (id) => (kwIndex.items || []).find((x) => x.id === id);
  const cardKeywords = () => ({ lookup: (t) => KW.lookup(kwIndex, t) });

  // 一段文字裡的 [ ]：查得到的變成連結（陣營規則頁也用）
  function kwInline(str) {
    const frag = document.createDocumentFragment();
    String(str || '').split(/(\[[^\]]+\])/).forEach((part) => {
      const m = part.match(/^\[([^\]]+)\]$/);
      if (!m) { if (part) frag.append(part); return; }
      const it = KW.lookup(kwIndex, m[1]);
      frag.append(it ? el('button', { type: 'button', class: 'kwlink', 'data-kw': it.id }, m[1]) : el('span', { class: 'kwref' }, m[1]));
    });
    return frag;
  }
  // 說明文字：一行一段、「・」開頭是條列、[ ] 裡查得到的變成連結
  function kwRich(s) {
    const frag = document.createDocumentFragment();
    let ul = null;
    String(s || '').split('\n').forEach((line) => {
      const bullet = /^\s*[・•]/.test(line);
      const body = line.replace(/^\s*[・•]\s*/, '');
      const host = el(bullet ? 'li' : 'p');
      host.append(kwInline(body));
      if (bullet) { if (!ul) { ul = el('ul'); frag.append(ul); } ul.append(host); }
      else { ul = null; if (line.trim()) frag.append(host); }
    });
    return frag;
  }

  // 說明視窗：一個堆疊。打開一個就 push 一筆瀏覽紀錄，所以手機的返回鍵／返回按鈕都是回上一個
  const kwStack = [];
  function drawSheet() {
    const it = kwById(kwStack[kwStack.length - 1]);
    if (!it) return;
    $('kws-name').textContent = it.name;
    $('kws-en').textContent = it.en || '';
    $('kws-en').hidden = !it.en;
    const body = [];
    if (it.includes && it.includes.length) {
      body.push(el('p', { class: 'kws-inc' }, el('b', null, '包含：'),
        ...it.includes.flatMap((x, i) => {
          const hit = KW.lookup(kwIndex, x);
          const node = hit ? el('button', { type: 'button', class: 'kwlink', 'data-kw': hit.id }, x) : el('span', { class: 'kwref' }, x);
          return i ? ['、', node] : [node];
        })));
    }
    $('kws-body').replaceChildren(...body, kwRich(it.text));
    const prev = kwStack.length > 1 ? kwById(kwStack[kwStack.length - 2]) : null;
    $('kws-back-label').textContent = prev ? `返回「${prev.name}」` : '返回';
    $('kw-sheet').scrollTop = 0;
  }
  function openKeyword(id) {
    if (!kwById(id)) return;
    const wasOpen = kwStack.length > 0;
    kwStack.push(id);
    history.pushState({ kw: kwStack.slice() }, '', location.href);
    drawSheet();
    if (!wasOpen) {
      kwLastFocus = document.activeElement;
      $('kw-sheet-wrap').hidden = false;
      document.body.classList.add('kw-open');
    }
    $('kw-sheet').focus({ preventScroll: true });
  }
  let kwLastFocus = null;
  function closeSheetUI() {
    $('kw-sheet-wrap').hidden = true;
    document.body.classList.remove('kw-open');
    if (kwLastFocus) kwLastFocus.focus({ preventScroll: true });
  }
  // 瀏覽器返回：照紀錄裡的堆疊顯示；回到沒有堆疊的紀錄就關掉
  function kwOnPop(e) {
    const st = e.state && Array.isArray(e.state.kw) ? e.state.kw : null;
    if (st && st.length) {
      kwStack.splice(0, kwStack.length, ...st);
      if ($('kw-sheet-wrap').hidden) { $('kw-sheet-wrap').hidden = false; document.body.classList.add('kw-open'); }
      drawSheet();
      return true;
    }
    if (kwStack.length) { kwStack.length = 0; closeSheetUI(); return true; }
    return false;
  }
  $('kws-back').addEventListener('click', () => history.back());
  $('kw-scrim').addEventListener('click', () => history.go(-kwStack.length));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && kwStack.length) history.back(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.kwlink');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    openKeyword(b.dataset.kw);
  });

  // 關鍵字頁：搜尋＋列表（點了一樣跳出說明）
  function renderKeywords(q) {
    $('kw-q').value = q || '';
    const items = kwVisible(kwdb).items;
    const hits = items.filter((it) => KW.matches(it, q)).sort(KW.byAlpha).map((it, i) => [KW.rank(it, q), i, it])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
    $('kw-count').textContent = items.length ? `共 ${hits.length} 個關鍵字` : '讀取中…';
    const box = $('kw-list');
    box.replaceChildren();
    if (items.length && !hits.length) { box.append(el('div', { class: 'empty' }, el('p', null, '找不到符合的關鍵字。'))); return; }
    const ul = el('ul', { class: 'units kw-units' });
    let lastLetter = null;
    hits.forEach((it) => {
      if (!q && KW.letter(it) !== lastLetter) { lastLetter = KW.letter(it); ul.append(el('li', { class: 'cat-head' }, lastLetter)); }
      const first = String(it.text || '').split('\n')[0].replace(/[[\]]/g, '');
      ul.append(el('li', null, el('button', { type: 'button', class: 'unit-row kw-row', onclick: () => openKeyword(it.id) },
        el('div', { class: 'row-main' },
          el('div', { class: 'row-name' }, it.name, it.en ? el('span', { class: 'kw-en' }, ' ' + it.en) : null),
          el('div', { class: 'row-kw kw-snip' }, first)))));
    });
    box.append(ul);
  }
  $('kw-search').addEventListener('submit', (e) => { e.preventDefault(); $('kw-q').blur(); });
  $('kw-q').addEventListener('input', () => {
    const q = $('kw-q').value;
    history.replaceState(null, '', '#/keywords' + (q.trim() ? '?q=' + encodeURIComponent(q.trim()) : ''));
    renderKeywords(q);
  });

  // ---------- 規則快查（quickref.json）：只能看，可搜尋 ----------
  const QR_KEY = 'taktik-quickref-v1';
  let qrdb = store.get(QR_KEY, null);
  // 分類（設計端「編輯分類」存的 quickrefcats.json）
  const QRC_KEY = 'taktik-quickrefcats-v1';
  const applyQrCats = (c) => { if (c && window.TaktikQR) window.TaktikQR.setCats(c.cats); };
  applyQrCats(store.get(QRC_KEY, null));
  async function loadQuickref() {
    const cats = fetch('../quickrefcats.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((c) => { if (c) { store.set(QRC_KEY, c); applyQrCats(c); } }).catch(() => {});
    try {
      const r = await fetch('../quickref.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      qrdb = await r.json();
      store.set(QR_KEY, qrdb);
    } catch (e) { /* 沒網路就用上次的 */ }
    await cats;
  }
  // 資料卡圖解：拿真的資料卡來標號碼（單位改了就跟著變）。順序要和 quickref.json「資料卡圖解」的表一樣
  const GUIDE = ['.bar-name td:first-child', '.bar-name td.pts', '.kw', '.stats tr.h td:first-child', '@UNIT COMPOSITION', '@ABILITIES', '.wg tr.h td:first-child', '.wg tr:nth-child(3) td:first-child, .wg tr + tr td:first-child', '.opt-wg tr.h td:first-child', '@OPTIONS'];
  function cardGuide(path) {
    const u = units.find((x) => x.path === path);
    if (!u) return el('p', { class: 'empty' }, status === 'loading' ? '讀取中…' : '找不到範例單位。');
    const card = CARD.render(u.data, null, { iconBase: '../icons/', total: u.total, keywords: cardKeywords(), showOptionWeapons: true });
    GUIDE.forEach((s, i) => {
      const t = s[0] === '@' ? [...card.querySelectorAll('.gray')].find((g) => g.textContent.trim().startsWith(s.slice(1))) : card.querySelector(s);
      const box = t && i % 2 ? (t.closest('tr') ? t.closest('tr').lastElementChild : t) : t; // 偶數號放右邊
      if (box) { box.classList.add('cg-t'); box.append(el('span', { class: 'cg-n' + (i % 2 ? ' cg-r' : '') + (i === 2 ? ' cg-d' : '') }, String(i + 1))); }
    });
    const frame = el('div', { class: 'cg-frame' }, card);
    const fit = () => { const w = Math.min(540, Math.floor(frame.clientWidth - 56)); if (w > 0) { frame.style.setProperty('--card-w', w + 'px'); frame.style.setProperty('--s', (1.556 * w / 540).toFixed(4)); } };
    requestAnimationFrame(fit);
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe(frame);
    return frame;
  }
  // #/quickref 分類（可搜尋）  #/quickref/c/<分類> 主題列表  #/quickref/t/<主題> 主題內容（可展開的小段）
  const qrNav = (href, title, desc) => el('li', null, el('a', { class: 'bz-row', href }, el('div', { class: 'row-main' },
    el('div', { class: 'row-name' }, title), desc ? el('div', { class: 'row-path' }, desc) : null), el('div', { class: 'hc-go', 'aria-hidden': 'true' }, '›')));
  function renderQuickref(r) {
    const q = r.q || '';
    const Q = window.TaktikQR;
    const deep = !!r.cat || !!r.topic;
    $('qr-toolbar').hidden = deep;
    $('qr-back').hidden = !deep;
    if ($('qr-q').value !== q) $('qr-q').value = q;
    let title = '規則快查';
    if (!qrdb) { $('qr-count').textContent = '讀取中…'; $('qr-list').replaceChildren(); $('qr-title').textContent = title; return title; }
    if (kwdb) Q.fillKeywords(qrdb, kwdb.items);
    const cats = Q.categories(qrdb);
    const opts = { kwInline, iconBase: '../icons/qr/' };
    if (r.topic) {
      const sec = qrdb.sections.find((s) => s.id === r.topic);
      const cat = cats.find((c) => c.list.includes(sec));
      $('qr-back').setAttribute('href', cat ? '#/quickref/c/' + cat.id : '#/quickref');
      if (!sec) { $('qr-list').replaceChildren(el('div', { class: 'empty' }, el('p', null, '找不到這個主題。'))); }
      else {
        title = `${cat ? cat.no + '.' + (cat.list.indexOf(sec) + 1) + ' ' : ''}${sec.title}`;
        Q.renderTopic($('qr-list'), sec, Object.assign({ part: r.part, card: cardGuide }, opts));
        if (r.part) setTimeout(() => { const d = $('qr-part-' + r.part); if (d) d.scrollIntoView({ block: 'start' }); }, 0);
      }
    } else if (r.cat) {
      const cat = cats.find((c) => c.id === r.cat);
      $('qr-back').setAttribute('href', '#/quickref');
      title = cat ? `${cat.no}. ${cat.title}` : '找不到分類';
      $('qr-list').replaceChildren(cat ? el('ul', { class: 'units bz-list' }, cat.list.map((s, i) => qrNav('#/quickref/t/' + s.id, `${cat.no}.${i + 1} ${s.title}`, s.en))) : el('div', { class: 'empty' }, el('p', null, '找不到這個分類。')));
    } else if (q.trim()) {
      const res = Q.render($('qr-list'), qrdb, Object.assign({ q }, opts));
      $('qr-count').textContent = `找到 ${res.sections} 個主題、${res.rows} 列`;
    } else {
      $('qr-count').textContent = `${qrdb.title || '規則快查表'}・版本 ${qrdb.version || '—'}`;
      $('qr-list').replaceChildren(el('ul', { class: 'units bz-list' }, cats.map((c) => qrNav('#/quickref/c/' + c.id, `${c.no}. ${c.title}`, c.list.map((s) => s.title).join('・')))));
    }
    $('qr-title').textContent = title;
    return title;
  }
  $('qr-search').addEventListener('submit', (e) => { e.preventDefault(); $('qr-q').blur(); });
  $('qr-q').addEventListener('input', () => {
    const q = $('qr-q').value;
    history.replaceState(null, '', '#/quickref' + (q.trim() ? '?q=' + encodeURIComponent(q.trim()) : ''));
    renderQuickref({ q });
  });

  // ---------- 資料 ----------
  let units = [];          // [{ path, segs, data, name, total, hay, keywords }]
  let status = 'idle';     // idle | loading | ready | error
  let statusMsg = '';
  let generatedAt = null;

  function toUnit(path, data) {
    const ps = path.replace(/^units\//, '').replace(/\.json$/, '').split('/');
    const file = ps.pop();
    // 系列 › 陣營 › 子陣營（子陣營空白的就只有兩層）；類別另外存
    const d = data || {};
    const segs = d.series ? [d.series, d.faction, d.subfaction].map(text).filter(Boolean) : ps.slice(0, 3);
    const card = CARD.normalize(data);
    const name = text(card.name) || file;
    const total = data && data.result && data.result.total != null ? data.result.total : null;
    const category = text(data && data.category) || (ps.length > 3 ? ps[3] : '');
    const hay = [
      name, segs.join(' '),
      ...card.profiles.map((p) => `${p.name} ${p.keywords}`),
      ...card.composition,
      ...card.abilities.map((a) => C.parseAbility(a).text),
      ...card.weapons.map((w) => `${w.name} ${w.rules} ${(w.modes || []).map((m) => `${m.name} ${m.rules}`).join(' ')}`),
    ].join(' ').toLowerCase();
    const keywords = [...new Set(card.profiles.map((p) => C.clean(p.keywords)).filter(Boolean))].join('／');
    return { path, segs, data, name, total, hay, keywords, category };
  }
  function useBundle(b) {
    units = (b && Array.isArray(b.units) ? b.units : []).filter((u) => u && u.path && u.data).map((u) => toUnit(u.path, u.data));
    generatedAt = b && b.generatedAt ? new Date(b.generatedAt) : null;
  }

  // 網站上沒有 units.json（例如在自己電腦上測試）時，直接讀公開 repo 的 units/
  async function bundleFromRepo() {
    const files = await R.listUnitFiles();
    const out = [];
    const queue = files.slice();
    async function worker() {
      while (queue.length) {
        const f = queue.shift();
        try { out.push({ path: f.path, data: await R.loadBlob(f.sha) }); } catch (e) { console.warn('讀不到', f.path, e); }
      }
    }
    await Promise.all(Array.from({ length: Math.min(6, files.length) }, worker));
    return { generatedAt: new Date().toISOString(), units: out };
  }

  // 類別（HQ、戰線、菁英…）的順序：編輯器存在 categories.json，玩家端照這個順序排
  const CAT_FALLBACK = ['HQ', '戰線', '菁英', '快攻', '重火力', '專用運輸', '飛行器', '領主級', '工事'];
  let catList = store.get('taktik-cats-v1', CAT_FALLBACK);
  async function loadCats() {
    try {
      const r = await fetch('../categories.json', { cache: 'no-cache' });
      if (r.ok) { const j = await r.json(); if (Array.isArray(j.units)) { catList = j.units; store.set('taktik-cats-v1', catList); } }
    } catch (e) { /* 用上次的或預設 */ }
  }
  const catIndex = (c) => { const i = catList.indexOf(c); return i < 0 ? catList.length + (c ? 0 : 1) : i; };

  async function sync() {
    status = 'loading'; statusMsg = '讀取單位資料…'; render();
    loadCats().then(() => { if (status !== 'loading') render(); });
    try {
      let bundle;
      const r = await fetch('../units.json', { cache: 'no-cache' });
      if (r.ok) bundle = await r.json();
      else if (r.status === 404) bundle = await bundleFromRepo();
      else throw new Error(`${r.status} ${r.statusText}`);
      useBundle(bundle);
      store.set(BUNDLE_KEY, bundle);
      status = 'ready'; statusMsg = '';
    } catch (e) {
      useBundle(store.get(BUNDLE_KEY, null));
      status = 'error'; statusMsg = navigator.onLine === false ? '目前沒有網路' : e.message;
    }
    render();
  }

  // ---------- 狀態（放在網址 # 後面，手機返回鍵可用） ----------
  // #/ 首頁    #/units?p=系列/陣營/子陣營&q=關鍵字&s=排序 單位圖鑑    #/unit/<path> 單位頁
  function parseHash() {
    const h = location.hash.replace(/^#/, '') || '/';
    if (h.startsWith('/unit/')) return { view: 'unit', path: decodeURIComponent(h.slice(6)) };
    if (h === '/armies') return { view: 'armies' };
    if (h === '/mine') return { view: 'mine' };
    if (h.startsWith('/mine/')) return { view: 'mineview', id: decodeURIComponent(h.slice(6)) };
    if (h.startsWith('/army/')) return { view: 'army', id: decodeURIComponent(h.slice(6)) };
    if (h.startsWith('/rules')) return { view: 'rules', q: new URLSearchParams(h.split('?')[1] || '').get('q') || '' };
    if (h.startsWith('/rule/')) return { view: 'rule', id: decodeURIComponent(h.slice(6)) };
    if (h === '/browse' || h.startsWith('/browse/')) return { view: 'browse', p: window.TaktikBrowse ? window.TaktikBrowse.parse(h) : [] };
    if (h.startsWith('/quickref')) {
      const [path, query] = h.split('?');
      const seg = path.split('/').filter(Boolean).map(decodeURIComponent); // quickref, c|t, id
      return { view: 'quickref', q: new URLSearchParams(query || '').get('q') || '', cat: seg[1] === 'c' ? seg[2] : '', topic: seg[1] === 't' ? seg[2] : '', part: seg[1] === 't' ? (seg[3] || '') : '' };
    }
    if (h.startsWith('/keywords')) return { view: 'keywords', q: new URLSearchParams(h.split('?')[1] || '').get('q') || '' };
    const [route0, query] = h.split('?');
    // 舊網址 #/?p=… 也當成單位圖鑑
    if (route0 === '/units' || (route0 === '/' && query)) {
      const qs = new URLSearchParams(query || '');
      return { view: 'list', p: (qs.get('p') || '').split('/').filter(Boolean), q: qs.get('q') || '', s: qs.get('s') || 'cat' };
    }
    return { view: 'home' };
  }
  function listHash(st) {
    const qs = new URLSearchParams();
    if (st.p && st.p.length) qs.set('p', st.p.join('/'));
    if (st.q) qs.set('q', st.q);
    if (st.s && st.s !== 'cat') qs.set('s', st.s);
    const s = qs.toString();
    return '#/units' + (s ? '?' + s : '');
  }
  let listState = { p: [], q: '', s: 'cat' };
  function go(hash, replace) {
    if (replace) history.replaceState(null, '', hash);
    else history.pushState(null, '', hash);
    route();
  }

  // ---------- 列表 ----------
  function matches(u, st) {
    for (let i = 0; i < st.p.length; i++) if (u.segs[i] !== st.p[i]) return false;
    const words = st.q.toLowerCase().split(/\s+/).filter(Boolean);
    return words.every((w) => u.hay.includes(w));
  }

  function renderStatus() {
    const box = $('count');
    if (status === 'loading') box.textContent = statusMsg;
  }

  function render() {
    renderNav();
    const st = listState;
    $('sort').value = st.s;
    // 目前顯示的範圍（篩選從左上 ☰ 選單操作；本頁不放搜尋和資料夾篩選）
    const hits = units.filter((u) => matches(u, st));
    const scope = $('scope');
    scope.replaceChildren();
    const parts = [];
    if (st.p.length) parts.push(st.p.join(' › '));
    if (st.q) parts.push(`搜尋「${st.q}」`);
    scope.append(el('span', null, parts.length ? parts.join('　') : '全部單位'));
    if (parts.length) scope.append(' ', el('a', { href: listHash({ p: [], q: '', s: st.s }), class: 'scope-all' }, '顯示全部'));

    // 排序
    const sorted = hits.slice();
    if (st.s === 'pts-desc') sorted.sort((a, b) => (b.total ?? -1) - (a.total ?? -1));
    else if (st.s === 'pts-asc') sorted.sort((a, b) => (a.total ?? 1e9) - (b.total ?? 1e9));
    else if (st.s === 'cat') sorted.sort((a, b) => catIndex(a.category) - catIndex(b.category) || a.category.localeCompare(b.category, 'zh-Hant') || a.name.localeCompare(b.name, 'zh-Hant'));
    else sorted.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));

    // 數量／狀態
    const count = $('count');
    if (status === 'loading') count.textContent = statusMsg;
    else count.textContent = `共 ${sorted.length} 個單位${generatedAt ? `・資料更新 ${generatedAt.toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}`;

    const list = $('list');
    list.replaceChildren();
    if (status === 'error') list.append(el('div', { class: 'notice' }, `讀取失敗：${statusMsg}${units.length ? '（先顯示上次存在這台裝置的資料）' : ''}`));
    if (status === 'loading' && !units.length) { list.append(el('div', { class: 'empty' }, el('p', null, '讀取中…'))); return; }
    if (!sorted.length) {
      list.append(el('div', { class: 'empty' }, el('p', null, units.length ? '找不到符合的單位。' : '資料庫裡還沒有單位。'),
        st.q || st.p.length ? el('button', { type: 'button', onclick: () => go(listHash({ p: [], q: '', s: st.s })) }, '顯示全部單位') : null));
      return;
    }
    const ul = el('ul', { class: 'units' });
    let lastCat = null;
    sorted.forEach((u) => {
      // 照類別排時，每個類別前面一個小標題（HQ、戰線、菁英…）
      if (st.s === 'cat' && u.category !== lastCat) { lastCat = u.category; ul.append(el('li', { class: 'cat-head' }, u.category || '未分類')); }
      ul.append(el('li', null, el('a', { class: 'unit-row', href: '#/unit/' + encodeURIComponent(u.path) },
        el('div', { class: 'row-main' },
          el('div', { class: 'row-name' }, u.name),
          el('div', { class: 'row-path' }, u.segs.join(' › ')),
          u.keywords ? el('div', { class: 'row-kw' }, u.keywords) : null),
        el('div', { class: 'row-pts' }, u.total != null ? el('span', null, String(u.total), el('small', null, 'pts')) : '—'))));
    });
    list.append(ul);
  }

  // ---------- 單位頁 ----------
  function renderUnit(path) {
    const u = units.find((x) => x.path === path);
    $('unit-title').textContent = u ? u.name : '找不到單位';
    $('unit-path').textContent = u ? u.segs.join(' › ') : '';
    const frame = $('card-frame');
    frame.replaceChildren();
    $('unit-meta').replaceChildren();
    if (!u) {
      frame.append(el('p', { class: 'empty' }, status === 'loading' ? '讀取中…' : '這個單位不在資料庫裡（可能被改名或刪除）。'));
      return;
    }
    const inner = el('div', { class: 'card-scale' }, CARD.render(u.data, null, { iconBase: '../icons/', total: u.total, keywords: cardKeywords(), showOptionWeapons: true }));
    frame.append(inner);
    fitCard();
    // 這個單位適用的陣營／子陣營規則
    const AR = window.TaktikRules;
    const rules = AR ? AR.forUnit(u.segs) : [];
    if (rules.length) $('unit-meta').append(el('span', { class: 'unit-rules' }, '陣營規則：',
      ...rules.flatMap((x, i) => [i ? '、' : '', el('a', { href: '#/rule/' + encodeURIComponent(x.id) }, x.subfaction || (x.faction ? `${x.faction}（陣營共用）` : x.series ? `${x.series}通用規則` : '通用戰術'))])));
  }
  // 資料卡原本 540px 寬；手機上把卡片的寬度和字級變數（--card-w、--s）一起按比例縮小。
  // 不用 CSS zoom：iPhone Safari 的 zoom 只縮框不縮字，字會擠成一團。
  function fitCard() {
    const frame = $('card-frame');
    const avail = frame.clientWidth;
    if (!(avail > 0)) return; // 還沒排版時先用原尺寸
    const w = Math.min(540, Math.floor(avail));
    frame.style.setProperty('--card-w', w + 'px');
    frame.style.setProperty('--s', (1.556 * w / 540).toFixed(4));
  }
  window.addEventListener('resize', fitCard);
  if ('ResizeObserver' in window) new ResizeObserver(fitCard).observe($('card-frame'));

  // ---------- 畫面切換 ----------
  const SCREENS = ['home', 'list', 'unit', 'keywords', 'armies', 'army', 'mine', 'mineview', 'rules', 'rule', 'quickref', 'browse'];
  function showScreen(name) { SCREENS.forEach((x) => { $('screen-' + x).hidden = x !== name; }); }
  function route() {
    closeDrawer(false);
    const r = parseHash();
    if (r.view === 'unit') {
      if (!$('screen-unit').hidden) { renderUnit(r.path); return; }
      if (!$('screen-list').hidden || !$('screen-browse').hidden) listScroll = window.scrollY;
      showScreen('unit');
      renderUnit(r.path);
      document.title = `${$('unit-title').textContent}｜Taktik`;
      window.scrollTo(0, 0);
    } else if (r.view === 'mine' || r.view === 'mineview') {
      const M = window.TaktikMine;
      const same = r.view === 'mineview' && !$('screen-mineview').hidden && $('screen-mineview').dataset.id === r.id;
      showScreen(r.view);
      if (r.view === 'mine') { if (M) M.renderList(); document.title = '我的軍表｜Taktik'; }
      else if (!same) { $('screen-mineview').dataset.id = r.id; if (M) M.renderView(r.id); document.title = `${$('mine-title').textContent}｜Taktik`; }
      renderNav();
      if (!same) window.scrollTo(0, 0);
    } else if (r.view === 'armies' || r.view === 'army') {
      const A = window.TaktikArmy;
      const same = r.view === 'army' && !$('screen-army').hidden && $('screen-army').dataset.id === r.id;
      showScreen(r.view);
      if (r.view === 'armies') { if (A) A.renderList(); document.title = '組軍表｜Taktik'; }
      else { $('screen-army').dataset.id = r.id; if (A) A.renderArmy(r.id); document.title = `${$('army-name').value || '軍表'}｜Taktik`; }
      renderNav();
      if (!same) window.scrollTo(0, 0);
    } else if (r.view === 'rules' || r.view === 'rule') {
      const AR = window.TaktikRules;
      const was = !$('screen-' + r.view).hidden;
      showScreen(r.view);
      if (AR) { if (r.view === 'rules') AR.renderList(r.q); else AR.renderRule(r.id); }
      document.title = r.view === 'rules' ? '陣營規則｜Taktik' : `${$('rule-title').textContent}｜Taktik`;
      renderNav();
      if (!was || r.view === 'rule') window.scrollTo(0, 0);
    } else if (r.view === 'browse') {
      const back = $('screen-unit').hidden ? null : listScroll;
      showScreen('browse');
      const t = window.TaktikBrowse ? window.TaktikBrowse.render(r.p) : '';
      document.title = `${t || '單位與陣營'}｜Taktik`;
      renderNav();
      if (back != null) window.scrollTo(0, back);
      else window.scrollTo(0, 0);
    } else if (r.view === 'quickref') {
      showScreen('quickref');
      const t = renderQuickref(r);
      document.title = `${t || '規則快查'}｜Taktik`;
      renderNav();
      if (!r.q) window.scrollTo(0, 0);
    } else if (r.view === 'keywords') {
      const wasKw = !$('screen-keywords').hidden;
      showScreen('keywords');
      renderKeywords(r.q);
      document.title = '關鍵字｜Taktik';
      if (!wasKw) window.scrollTo(0, 0);
    } else if (r.view === 'list') {
      const back = $('screen-unit').hidden ? null : listScroll;
      listState = { p: r.p, q: r.q, s: r.s };
      const wasList = !$('screen-list').hidden;
      showScreen('list');
      render();
      document.title = '單位圖鑑｜Taktik';
      if (back != null) window.scrollTo(0, back);
      else if (!wasList) window.scrollTo(0, 0);
    } else {
      showScreen('home');
      renderNav();
      document.title = 'Taktik';
      window.scrollTo(0, 0);
    }
  }
  let listScroll = 0;
  window.addEventListener('popstate', (e) => { if (kwOnPop(e)) return; route(); });
  window.addEventListener('hashchange', route);
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a.unit-row');
    if (!a) return;
    e.preventDefault();
    openedFromList = true;
    go(a.getAttribute('href'));
  });
  // 從列表點進來的就用瀏覽器返回（保留捲動位置）；直接開單位網址的就回列表
  let openedFromList = false;
  $('btn-back').addEventListener('click', () => {
    if (openedFromList) { openedFromList = false; history.back(); }
    else {
      const u = units.find((x) => x.path === parseHash().path);
      go(u && window.TaktikBrowse ? window.TaktikBrowse.unitsHash(u.segs) : '#/browse', true);
    }
  });

  $('sort').addEventListener('change', (e) => go(listHash({ ...listState, s: e.target.value }), true));
  $('btn-refresh').addEventListener('click', sync);

  // ---------- 側邊選單 ----------
  // 之後新增功能（規則、武器圖鑑…）就在 MENU 加一項；children 回傳子項目（可以再有 children，一層層展開）
  const seriesList = () => [...new Set(units.map((u) => u.segs[0]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  // 規則快查：分類 › 主題 › 展開段（主題只有一段就不再往下）
  function qrMenu() {
    if (!qrdb || !window.TaktikQR) return [];
    const Q = window.TaktikQR;
    if (kwdb) Q.fillKeywords(qrdb, kwdb.items);
    return Q.categories(qrdb).map((c) => ({ id: 'qr/c/' + c.id, label: `${c.no}. ${c.title}`, href: '#/quickref/c/' + c.id,
      children: () => c.list.map((s, i) => {
        const ps = Q.parts(s, { kwInline: (x) => document.createTextNode(x) });
        return { id: 'qr/t/' + s.id, label: `${c.no}.${i + 1} ${s.title}`, href: '#/quickref/t/' + s.id,
          children: ps.length > 1 ? () => ps.map((p, j) => ({ id: `qr/t/${s.id}/${j}`, label: p.title, href: `#/quickref/t/${s.id}/${j}` })) : null };
      }) }));
  }
  const MENU = [
    { id: 'home', label: '首頁', href: '#/' },
    { id: 'browse', label: '單位與陣營', href: '#/browse', children: () => (window.TaktikBrowse ? window.TaktikBrowse.menuTree() : []) },
    { id: 'quickref', label: '規則快查', href: '#/quickref', children: qrMenu },
    { id: 'keywords', label: '關鍵字', href: '#/keywords' },
    { id: 'mine', label: '我的軍表', href: '#/mine' },
    { id: 'armies', label: '組軍表', href: '#/armies' },
  ];
  const openSub = new Set();
  function menuItems(items, level, activeId) {
    return items.map((m) => {
      const kids = m.children ? m.children() : [];
      const open = openSub.has(m.id);
      const li = el('li', { class: `menu-item lv${level}` + (m.id === activeId ? ' active' : '') });
      const row = el('div', { class: 'menu-row' },
        el('a', { href: m.href, class: 'menu-link', 'aria-current': m.id === activeId ? 'page' : null }, m.label));
      if (kids.length) {
        const tog = el('button', { type: 'button', class: 'menu-toggle', 'aria-expanded': String(open), 'aria-label': `${open ? '收合' : '展開'}${m.label}`,
          onclick: () => { if (openSub.has(m.id)) openSub.delete(m.id); else openSub.add(m.id); renderNav(); } });
        tog.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
        row.append(tog);
      }
      li.append(row);
      if (kids.length && open) li.append(el('ul', { class: 'submenu' }, menuItems(kids, level + 1, activeId)));
      return li;
    });
  }
  function renderNav() {
    const r = parseHash();
    // 目前所在的資料夾也標示出來
    const activeId = r.view === 'home' ? 'home' : r.view === 'keywords' ? 'keywords' : r.view === 'quickref' ? (r.part ? `qr/t/${r.topic}/${r.part}` : r.topic ? 'qr/t/' + r.topic : r.cat ? 'qr/c/' + r.cat : 'quickref') : (r.view === 'rules' || r.view === 'rule') ? 'browse' : r.view === 'browse' ? (r.p.length ? 'browse/' + r.p.slice(0, 3).join('/') : 'browse') : (r.view === 'armies' || r.view === 'army') ? 'armies' : (r.view === 'mine' || r.view === 'mineview') ? 'mine' : 'browse';
    $('menu').replaceChildren(...menuItems(MENU, 0, activeId));
    renderHome();
  }
  // 首頁下方：各功能入口
  function renderHome() {
    const box = $('home-sections');
    if (!box) return;
    const n = units.length;
    const AR = window.TaktikRules;
    box.replaceChildren(el('a', { class: 'home-card', href: '#/browse' },
      el('div', { class: 'hc-title' }, '單位與陣營'),
      el('div', { class: 'hc-desc' }, status === 'loading' && !n ? '讀取中…' : `${seriesList().length} 個系列・${n} 個單位${AR && AR.count() ? `・${AR.tacticCount()} 個戰術` : ''}`),
      el('div', { class: 'hc-go', 'aria-hidden': 'true' }, '›')),
    el('a', { class: 'home-card', href: '#/quickref' },
      el('div', { class: 'hc-title' }, '規則快查'),
      el('div', { class: 'hc-desc' }, qrdb && qrdb.sections ? `${qrdb.sections.length} 個主題` : '讀取中…'),
      el('div', { class: 'hc-go', 'aria-hidden': 'true' }, '›')),
    el('a', { class: 'home-card', href: '#/keywords' },
      el('div', { class: 'hc-title' }, '關鍵字'),
      el('div', { class: 'hc-desc' }, kwdb && kwdb.items ? `${kwVisible(kwdb).items.length} 個關鍵字` : '讀取中…'),
      el('div', { class: 'hc-go', 'aria-hidden': 'true' }, '›')),
    el('a', { class: 'home-card', href: '#/mine' },
      el('div', { class: 'hc-title' }, '我的軍表'),
      el('div', { class: 'hc-desc' }, window.TaktikMine && window.TaktikMine.count() ? `${window.TaktikMine.count()} 份軍表` : '還沒有存好的軍表'),
      el('div', { class: 'hc-go', 'aria-hidden': 'true' }, '›')),
    el('a', { class: 'home-card', href: '#/armies' },
      el('div', { class: 'hc-title' }, '組軍表'),
      el('div', { class: 'hc-desc' }, window.TaktikArmy && window.TaktikArmy.count() ? `${window.TaktikArmy.count()} 份軍表` : '還沒有軍表'),
      el('div', { class: 'hc-go', 'aria-hidden': 'true' }, '›')));
  }

  let lastFocus = null;
  function openDrawer() {
    renderNav();
    lastFocus = document.activeElement;
    ['scrim', 'btn-close', 'drawer'].forEach((id) => { $(id).hidden = false; });
    // 先讓瀏覽器排版一次再加 class，滑入動畫才會出現；不用 requestAnimationFrame，免得在它執行前就關掉時又被打開
    void $('drawer').offsetWidth;
    document.body.classList.add('drawer-open');
    $('btn-menu').setAttribute('aria-expanded', 'true');
    // 焦點放在選單本身（不要直接進搜尋框，免得手機一打開選單就跳出鍵盤）
    setTimeout(() => $('drawer').focus({ preventScroll: true }), 50);
  }
  function closeDrawer(restoreFocus = true) {
    if ($('drawer').hidden) return;
    document.body.classList.remove('drawer-open');
    $('btn-menu').setAttribute('aria-expanded', 'false');
    setTimeout(() => { if (!document.body.classList.contains('drawer-open')) ['scrim', 'btn-close', 'drawer'].forEach((id) => { $(id).hidden = true; }); }, 260);
    if (restoreFocus && lastFocus) lastFocus.focus({ preventScroll: true });
  }
  $('btn-menu').addEventListener('click', openDrawer);
  $('btn-close').addEventListener('click', () => closeDrawer());
  $('scrim').addEventListener('click', () => closeDrawer());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  $('drawer').addEventListener('click', (e) => { if (e.target.closest('a')) closeDrawer(false); });
  // 選單裡的搜尋：關鍵字 → 單位圖鑑（搜尋全部單位）
  $('drawer-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('ds-q').value.trim();
    closeDrawer(false);
    go(listHash({ p: [], q, s: listState.s }));
  });

  // ---------- 加到主畫面（離線也能開） ----------
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('service worker', e));
  }

  // 組軍表（army.js）用的共用工具
  window.__playerAPI = { el, store, CARD, catIndex, go, kwInline, kwRich, kwById, cardKeywords, kwLookup: (t) => KW.lookup(kwIndex, t), listHash, get units() { return units; }, get catList() { return catList; }, get quickref() { return qrdb; } };

  // ---------- 開始 ----------
  useBundle(store.get(BUNDLE_KEY, null));
  if (!location.hash) history.replaceState(null, '', '#/');
  renderNav();
  route();
  sync().then(() => { const v = parseHash().view; if (v === 'unit' || v === 'army' || v === 'armies' || v === 'mine' || v === 'mineview' || v === 'browse') { if (v === 'mineview') $('screen-mineview').dataset.id = ''; route(); } else if (v === 'quickref') route(); });
  loadQuickref().then(() => { renderHome(); const v = parseHash().view; if (v === 'quickref' || v === 'army' || v === 'armies') route(); reMine(); });
  const reMine = () => { if (parseHash().view === 'mineview') { $('screen-mineview').dataset.id = ''; route(); } };
  loadKeywords().then(() => { renderHome(); const v = parseHash().view; if (v === 'unit' || v === 'keywords') route(); reMine(); });

  window.__player = { get units() { return units; }, sync, route };
  // 陣營規則（rules.js 在這個檔案後面載入）
  window.addEventListener('DOMContentLoaded', () => {
    if (!window.TaktikRules) return;
    const v = parseHash().view;
    if (v === 'rules' || v === 'rule' || v === 'browse') route();
    window.TaktikRules.load().then(() => { renderHome(); const v2 = parseHash().view; if (v2 === 'rules' || v2 === 'rule' || v2 === 'unit' || v2 === 'browse' || v2 === 'army' || v2 === 'armies') route(); reMine(); });
  });
  window.addEventListener('load', () => { const v = parseHash().view; if (v === 'army' || v === 'armies' || v === 'mine' || v === 'mineview') { $('screen-mineview').dataset.id = ''; route(); } renderHome(); });
})();
