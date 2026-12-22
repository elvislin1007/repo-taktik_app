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

  function render(host, data, opts) {
    opts = opts || {};
    const kwInline = opts.kwInline || ((s) => document.createTextNode(s));
    const iconBase = opts.iconBase || 'icons/qr/';
    const ws = words(opts.q);
    const secs = (data && data.sections) || [];
    let shownRows = 0, shownSecs = 0;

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
      (c.t || []).forEach((t) => td.append(line(t)));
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

  global.TaktikQR = { render, countRows };
})(window);
