// 規則快查表（quickref.json，從「Taktik規則快查表.docx」轉出來）：圖鑑和設計端共用的顯示＋搜尋。
// TaktikQR.render(host, data, { q, kwInline, iconBase, onJump })
//   q：搜尋字（空白分開＝全部都要符合）。段落標題符合 → 整段顯示；否則只留符合的列（連同它的分組列和表頭）
//   kwInline(str)：把 [關鍵字] 變成連結的函式（沒給就照原文字）
(function (global) {
  'use strict';

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) Object.entries(attrs).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    kids.flat(Infinity).forEach((k) => { if (k != null && k !== false) e.append(k.nodeType ? k : String(k)); });
    return e;
  }
  const norm = (s) => String(s || '').toLowerCase().replace(/[\s　]+/g, ' ');
  const words = (q) => norm(q).split(' ').filter(Boolean);

  // 一個儲存格／一列／一張表的純文字（搜尋用）
  const cellText = (c) => [...(c.t || []), c.table ? tableText(c.table) : ''].join(' ');
  const rowText = (r) => r.c.map(cellText).join(' ');
  function tableText(tb) { return tb.rows.map(rowText).join(' '); }
  const hit = (s, ws) => { const t = norm(s); return ws.every((w) => t.includes(w)); };

  // 計數：整份有幾列（不算表頭、分組）
  function countRows(data) {
    let n = 0;
    (data.sections || []).forEach((s) => s.blocks.forEach((b) => { if (b.table) n += b.table.rows.filter((r) => !r.k).length; }));
    return n;
  }

  // 表格／文字的產生器（搜尋結果頁、主題頁共用）
  function builder(opts) {
    opts = opts || {};
    const kwInline = opts.kwInline || ((s) => document.createTextNode(s));
    const iconBase = opts.iconBase || 'icons/qr/';
    // 一行文字：「下坡<TAB>+1D6」→ 左右兩欄（修正值靠右）；「成功：…」「暴擊：…」的標頭加粗
    const line = (s) => {
      const parts = String(s).split('\t').map((x) => x.trim()).filter((x) => x !== '');
      if (parts.length > 1) return el('div', { class: 'qr-line qr-mod' }, el('span', null, kwInline(parts.slice(0, -1).join(' '))), el('span', { class: 'qr-modv' }, parts[parts.length - 1]));
      const m = String(s).match(/^(成功|失敗|暴擊|擦傷|貫穿|輕微|嚴重|隱蔽|半隱蔽|濃煙霧|淡煙霧|潰逃|士氣測試|模糊目標|近戰施法)：/);
      if (m) return el('div', { class: 'qr-line' }, el('b', null, m[1] + '：'), kwInline(String(s).slice(m[0].length)));
      return el('div', { class: 'qr-line' }, kwInline(s));
    };
    const cellNode = (tag, c, extra) => {
      const td = el(tag, Object.assign({ colspan: c.span > 1 ? String(c.span) : null }, extra || {}));
      if (c.icon) td.append(el('img', { class: 'qr-icon', src: iconBase + c.icon + '.png', alt: '' }));
      let mods = null;
      (c.t || []).forEach((t) => {
        const ps = String(t).split('\t').map((x) => x.trim()).filter((x) => x !== '');
        if (ps.length > 1) {
          if (!mods) { mods = el('div', { class: 'qr-mods' }); td.append(mods); }
          mods.append(el('span', null, kwInline(ps.slice(0, -1).join(' '))), el('b', { class: 'qr-modv' }, ps[ps.length - 1]));
          return;
        }
        mods = null;
        td.append(line(t));
      });
      if (c.table) td.append(tableNode(c.table, null));
      return td;
    };
    function tableNode(tb, keep) {
      const t = el('table', { class: 'qr-tbl' + (tb.cols >= 6 ? ' qr-wide' : '') });
      tb.rows.forEach((r, i) => {
        if (keep && !keep.has(i)) return;
        const cls = r.k === 'head' ? 'qr-head' : r.k === 'group' ? 'qr-group' : r.k === 'note' ? 'qr-note' : '';
        t.append(el('tr', { class: cls || null }, r.c.map((c) => cellNode(r.k === 'head' ? 'th' : 'td', c))));
      });
      return el('div', { class: 'qr-scroll' }, t);
    }
    return { kwInline, iconBase, line, cellNode, tableNode };
  }

  function render(host, data, opts) {
    opts = opts || {};
    const { kwInline, tableNode } = builder(opts);
    const ws = words(opts.q);
    const secs = (data && data.sections) || [];
    let shownRows = 0, shownSecs = 0;

    // 搜尋時：一張表要留哪些列（符合的列＋往上找它的分組列、表頭；分組標題本身符合就整組留下）
    function keepRows(tb, ws, secHit) {
      if (secHit || !ws.length) return { keep: null, n: tb.rows.filter((r) => !r.k).length };
      const keep = new Set(); let n = 0;
      let group = -1, head = -1, groupHit = false;
      tb.rows.forEach((r, i) => {
        if (r.k === 'group') { group = i; head = -1; groupHit = hit(rowText(r), ws); return; }
        if (r.k === 'head') { head = i; return; }
        if (groupHit || hit(rowText(r), ws)) {
          keep.add(i); if (!r.k) n++;
          if (group >= 0) keep.add(group);
          if (head >= 0) keep.add(head);
          else { const h0 = tb.rows.findIndex((x) => x.k === 'head'); if (h0 >= 0 && h0 < i) keep.add(h0); }
        }
      });
      return { keep, n };
    }

    const out = [];
    secs.forEach((s) => {
      const secHit = ws.length ? hit(`${s.title} ${s.en}`, ws) : true;
      const body = [];
      let n = 0;
      s.blocks.forEach((b) => {
        if (b.p != null) {
          if (secHit || hit(b.p, ws)) body.push(el('p', { class: 'qr-p' }, kwInline(b.p)));
          return;
        }
        const { keep, n: k } = keepRows(b.table, ws, secHit);
        if (keep && !keep.size) return;
        n += k;
        body.push(tableNode(b.table, keep));
      });
      if (!body.length) return;
      shownSecs++; shownRows += n;
      out.push(el('section', { class: 'qr-sec', id: 'qr-' + s.id },
        el('h3', { class: 'qr-h' }, s.title, s.en ? el('span', { class: 'qr-en' }, s.en) : null),
        body));
    });

    // 目錄：點了捲到該段
    const toc = el('nav', { class: 'qr-toc', 'aria-label': '快查表目錄' },
      secs.map((s) => el('button', { type: 'button', class: 'qr-chip', onclick: () => {
        const t = host.querySelector('#qr-' + s.id);
        if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
        else if (opts.onJump) opts.onJump(s);
      } }, s.title)));

    host.replaceChildren(...[
      ws.length ? null : toc,
      out.length ? el('div', { class: 'qr-body' }, out) : el('p', { class: 'qr-empty' }, '找不到符合的規則。')].filter(Boolean));
    if (ws.length) highlight(host, ws);
    return { sections: shownSecs, rows: shownRows };
  }

  // 把符合搜尋的字標成 <mark>（只動純文字節點）
  function highlight(root, ws) {
    const re = new RegExp('(' + ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((n) => {
      const s = n.nodeValue;
      if (!re.test(s)) return;
      re.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0;
      s.replace(re, (m, _g, i) => { frag.append(s.slice(last, i), el('mark', null, m)); last = i + m.length; return m; });
      frag.append(s.slice(last));
      n.parentNode.replaceChild(frag, n);
    });
  }


  // ---------- 分類（原文件沒有分類，這裡自己分；沒列到的主題放「其他」） ----------
  const CATS = [
    { id: 'basics', title: '基本規則', en: 'Basics', secs: ['回合流程', '姿態', '能力測試', '狀態列表'] },
    { id: 'actions', title: '動作與反應', en: 'Actions & Reactions', secs: ['基礎動作', '反應', '特殊動作'] },
    { id: 'shooting', title: '攻擊與傷害', en: 'Attacking', secs: ['攻擊修正', '擊中部位表', '造傷擲骰', '特殊擲骰', '特殊攻擊'] },
    { id: 'melee', title: '衝鋒與近戰', en: 'Assault & Melee', secs: ['衝鋒/近戰', '先攻值修正', '決鬥'] },
    { id: 'artillery', title: '砲擊與轟炸', en: 'Artillery & Barrage', secs: ['砲擊', '轟炸'] },
    { id: 'damage', title: '損傷表', en: 'Damage Tables', secs: ['載具損傷表', '巨獸損傷表'] },
    { id: 'terrain', title: '地形與物件', en: 'Terrain', secs: ['地形&物件'] },
  ];
  function categories(data) {
    const secs = (data && data.sections) || [];
    const used = new Set();
    const out = CATS.map((c, i) => {
      const list = c.secs.map((t) => secs.find((s) => s.title === t)).filter(Boolean);
      list.forEach((s) => used.add(s.id));
      return Object.assign({}, c, { no: i + 1, list });
    }).filter((c) => c.list.length);
    const other = secs.filter((s) => !used.has(s.id));
    if (other.length) out.push({ id: 'other', title: '其他', en: 'Other', no: out.length + 1, list: other });
    return out;
  }

  // 主題拆成可展開的小段：
  //   文字段落 → 第一段「概要」；表格有分組列 → 一組一段；
  //   一列就是一個項目的表（反應、狀態、步驟…）→ 一列一段；其他（擲骰表、地形表）→ 整張表一段
  const PER_ROW = ['回合流程', '姿態', '狀態列表', '反應', '特殊動作', '特殊擲骰', '攻擊修正', '衝鋒/近戰', '決鬥', '砲擊'];
  function parts(sec, opts) {
    const B = builder(opts);
    const out = [];
    const paras = sec.blocks.filter((b) => b.p != null);
    if (paras.length) out.push({ title: '概要', nodes: paras.map((b) => el('p', { class: 'qr-p' }, B.kwInline(b.p))) });
    sec.blocks.forEach((b) => {
      if (!b.table) return;
      const tb = b.table;
      const head = tb.rows.find((r) => r.k === 'head');
      if (tb.rows.some((r) => r.k === 'group')) {
        let cur = null;
        tb.rows.forEach((r) => {
          if (r.k === 'group') { cur = { title: r.c.map((c) => c.t.join(' ')).join(' '), rows: [] }; out.push(cur); return; }
          if (!cur) { cur = { title: sec.title, rows: [] }; out.push(cur); }
          cur.rows.push(r);
        });
        out.forEach((p) => {
          if (!p.rows) return;
          const h = p.rows.find((r) => r.k === 'head') || head;
          p.nodes = [wide(tb) ? cardsNode(B, p.rows, h) : B.tableNode({ cols: tb.cols, rows: p.rows }, null)];
          // 「主動動作 Targeted Actions(除了施法…)」括號裡的說明移到內容最上面
          const m = p.title.match(/^([^(（]+)[(（](.+)[)）]\s*$/);
          if (m) { p.title = m[1].trim(); p.nodes.unshift(el('p', { class: 'qr-cnote' }, m[2])); }
          delete p.rows;
        });
        return;
      }
      if (PER_ROW.includes(sec.title)) {
        tb.rows.forEach((r) => {
          if (r.k) return;
          const first = r.c[0];
          const title = (first.t || []).join(' ').replace(/\s+/g, ' ').trim() || sec.title;
          let nodes;
          if (tb.cols === 2 || r.c.length === 2) {
            nodes = r.c.slice(1).map((c) => B.cellNode('div', c, { class: 'qr-cellbox' }));
          } else {
            nodes = [head ? rowDl(B, r, headLabels(head), longCols(tb.rows)) : B.tableNode({ cols: tb.cols, rows: [r] }, null)];
          }
          out.push({ title, icon: first.icon, nodes });
        });
        return;
      }
      out.push({ title: sec.title, nodes: [wide(tb) ? cardsNode(B, tb.rows, head) : B.tableNode(tb, null)] });
    });
    return out;
  }
  // 主題頁：一段一個可展開的框（只有一段就直接展開）
  // 寬表（5～8 欄，例如基礎動作、地形）在主題頁改成一列一張小卡：名稱＋「表頭：內容」
  const headLabels = (head) => (head ? head.c.map((c) => (c.t || []).map((t) => String(t).split('\t')[0].trim()).join(' ')) : []);
  // 一列 → 「表頭：內容」清單（第一欄是名稱，不重複列；空白或「-」的欄位略過）
  // 一欄裡只要有一格是長內容，整欄都當長內容（同一張表的卡片排法一致）
  const isShort = (c) => { const t = (c.t || []).map((x) => String(x).trim()).filter((x) => x && x !== '-'); return !c.table && !c.icon && t.length <= 1 && !(t[0] || '').includes('\t') && (t[0] || '').length <= 6; };
  function longCols(rows) {
    const out = new Set();
    rows.forEach((r) => { if (r.k) return; let col = 0; r.c.forEach((c) => { if (!isShort(c)) out.add(col); col += c.span || 1; }); });
    return out;
  }
  function rowDl(B, r, labels, longs) {
    const [first, ...rest] = r.c;
    let col = first.span || 1;
    const stats = [], long = [];
    rest.forEach((c) => {
      const at = col; const lab = labels[col] || ''; col += c.span || 1;
      const t = (c.t || []).map((x) => String(x).trim()).filter((x) => x && x !== '-');
      if (!t.length && !c.table) return;
      // 短的數值（M、CON、3、STR 4…）排成一行小格子；長的說明照「表頭：內容」往下列
      if (!(longs ? longs.has(at) : !isShort(c))) stats.push(el('span', { class: 'qr-stat' }, el('small', null, lab), el('b', null, B.kwInline(t[0]))));
      else long.push(el('dt', null, lab), B.cellNode('dd', c));
    });
    return el('div', { class: 'qr-row' }, stats.length ? el('div', { class: 'qr-stats' }, stats) : null, long.length ? el('dl', { class: 'qr-dl' }, long) : null);
  }
  function cardsNode(B, rows, head) {
    const labels = headLabels(head);
    const longs = longCols(rows);
    return el('div', { class: 'qr-cards' }, rows.map((r) => {
      if (r.k === 'head') return null;
      if (r.k === 'note' || r.k === 'group') return el('p', { class: 'qr-cnote' }, B.kwInline(r.c.map((c) => (c.t || []).join(' ')).join(' ')));
      return el('div', { class: 'qr-card' }, el('div', { class: 'qr-ctitle' }, (r.c[0].t || []).join(' ')), rowDl(B, r, labels, longs));
    }));
  }
  const wide = (tb) => tb.cols >= 5 && tb.cols <= 8;

  function renderTopic(host, sec, opts) {
    const ps = parts(sec, opts);
    const iconBase = (opts && opts.iconBase) || 'icons/qr/';
    host.replaceChildren(el('div', { class: 'qr-acc' }, ps.map((p) => el('details', { class: 'qr-part', open: ps.length === 1 || null },
      el('summary', null, p.icon ? el('img', { class: 'qr-sicon', src: iconBase + p.icon + '.png', alt: '' }) : null, el('span', null, p.title)),
      el('div', { class: 'qr-pbody' }, p.nodes)))));
    return ps.length;
  }

  global.TaktikQR = { render, countRows, categories, parts, renderTopic };
})(window);
