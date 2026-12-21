// ==UserScript==
// @name         Novelpia Finder
// @namespace    https://novelpia.com/
// @version      1.2.0
// @description  노벨피아 소설을 여러 태그(포함/제외)·완결 여부·회차 범위·유형·이용 연령으로 한 번에 찾는 파인더
// @match        https://novelpia.com/*
// @exclude      https://novelpia.com/viewer/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/dbswncjf1/novelpia-spread/main/novelpia-finder.user.js
// @downloadURL  https://raw.githubusercontent.com/dbswncjf1/novelpia-spread/main/novelpia-finder.user.js
// @homepageURL  https://github.com/dbswncjf1/novelpia-spread
// ==/UserScript==

(function () {
  'use strict';
  if (window.top !== window) return; // iframe 안에서는 띄우지 않음

  const LS = 'npf_state_v1';
  const ROWS = 100;          // 서버 한 번 요청에 받는 작품 수
  const SHOW_STEP = 30;      // '더 보기' 한 번에 채우는 개수
  const MAX_PAGES_PER_STEP = 15; // 제외 태그 등으로 걸러질 때 한 번에 더 불러오는 최대 페이지

  const DEFAULT = {
    inc: [], exc: [], exact: false,
    complete: '', minBook: '', maxBook: '', type: '', age: '', sort: 'count_view',
  };
  let st = Object.assign({}, DEFAULT, load());
  function load() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (_) { return {}; } }
  function save() { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (_) {} }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').trim().replace(/^#/, '').toLowerCase();
  const fmt = (n) => {
    n = Number(n) || 0;
    if (n >= 1e8) return (n / 1e8).toFixed(1).replace(/\.0$/, '') + '억';
    if (n >= 1e4) return (n / 1e4).toFixed(1).replace(/\.0$/, '') + '만';
    return n.toLocaleString();
  };

  // ───── 스타일 ─────
  const css = document.createElement('style');
  css.textContent = `
  #npf-fab {
    position: fixed; left: 14px; bottom: 14px; z-index: 2147483000;
    width: 48px; height: 48px; border-radius: 50%; border: 0; cursor: pointer;
    background: #5b4cdb; color: #fff; box-shadow: 0 4px 14px rgba(0,0,0,.25);
    display: flex; align-items: center; justify-content: center;
  }
  #npf-fab svg { width: 22px; height: 22px; }
  #npf {
    position: fixed; inset: 0; z-index: 2147483001; display: none;
    background: rgba(20,18,30,.45); backdrop-filter: blur(2px);
    font-family: 'Noto Sans KR', system-ui, sans-serif; color: #1d1b26;
  }
  #npf.open { display: flex; justify-content: center; }
  #npf * { box-sizing: border-box; }
  #npf .wrap {
    width: min(1080px, 100%); height: 100%; background: #f7f6fb;
    box-shadow: 0 0 40px rgba(0,0,0,.25);
    overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain;
  }
  #npf .head {
    display: flex; align-items: center; gap: 10px; padding: 10px 16px;
    background: #fff; border-bottom: 1px solid #e6e3f0;
    position: sticky; top: 0; z-index: 2;
  }
  #npf .toggle {
    border: 1px solid #d9d5e8; border-radius: 10px; background: #fff; padding: 6px 10px;
    font-size: 13px; cursor: pointer; color: #3d31b0; white-space: nowrap;
  }
  #npf .summary { font-size: 12px; color: #6a6680; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #npf.collapsed .form { display: none; }
  #npf:not(.collapsed) .summary { display: none; }
  #npf .head h2 { margin: 0; font-size: 17px; font-weight: 700; white-space: nowrap; }
  #npf:not(.collapsed) .head h2 { flex: 1; }
  #npf .x { border: 0; background: none; font-size: 26px; line-height: 1; cursor: pointer; color: #777; padding: 0 4px; }
  #npf .form {
    padding: 12px 16px; background: #fff; border-bottom: 1px solid #e6e3f0;
    display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px;
  }
  @media (max-width: 640px) {
    #npf .form { grid-template-columns: 1fr; gap: 8px; padding: 10px 12px; }
    #npf .head { padding: 8px 12px; }
    #npf .body { padding: 10px 10px 40px; }
    #npf .list { grid-template-columns: 1fr; }
    #npf .seg button { padding: 7px 10px; }
  }
  #npf .field label.t { display: block; font-size: 12px; color: #6a6680; margin-bottom: 4px; font-weight: 600; }
  #npf .chips {
    display: flex; flex-wrap: wrap; gap: 6px; align-items: center;
    border: 1px solid #d9d5e8; border-radius: 10px; padding: 6px 8px; background: #fff; min-height: 40px;
  }
  #npf .chips:focus-within { border-color: #5b4cdb; }
  #npf .chip {
    display: inline-flex; align-items: center; gap: 4px; padding: 3px 6px 3px 10px;
    border-radius: 999px; font-size: 13px; background: #ece9ff; color: #3d31b0;
  }
  #npf .chips.exc .chip { background: #ffe9ec; color: #b0313f; }
  #npf .chip button { border: 0; background: none; cursor: pointer; color: inherit; font-size: 15px; line-height: 1; padding: 0 2px; }
  #npf .chips input { border: 0; outline: 0; flex: 1; min-width: 90px; font-size: 14px; padding: 4px 2px; background: transparent; }
  #npf .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  #npf .seg { display: inline-flex; border: 1px solid #d9d5e8; border-radius: 10px; overflow: hidden; }
  #npf .seg button { border: 0; background: #fff; padding: 8px 12px; font-size: 13px; cursor: pointer; color: #444; }
  #npf .seg button + button { border-left: 1px solid #d9d5e8; }
  #npf .seg button.on { background: #5b4cdb; color: #fff; }
  #npf input.num, #npf select {
    border: 1px solid #d9d5e8; border-radius: 10px; padding: 8px 10px; font-size: 14px; background: #fff; color: #222;
  }
  #npf input.num { width: 90px; }
  #npf .chk { font-size: 13px; color: #444; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
  #npf .actions { grid-column: 1 / -1; display: flex; gap: 8px; align-items: center; }
  #npf .go {
    border: 0; border-radius: 10px; background: #5b4cdb; color: #fff; font-weight: 700;
    padding: 10px 22px; font-size: 15px; cursor: pointer;
  }
  #npf .reset { border: 1px solid #d9d5e8; border-radius: 10px; background: #fff; padding: 9px 14px; cursor: pointer; font-size: 13px; }
  #npf .status { font-size: 13px; color: #6a6680; margin-left: auto; text-align: right; }
  #npf .body { padding: 12px 16px 40px; }
  #npf .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(330px, 100%), 1fr)); gap: 10px; }
  #npf .card {
    display: flex !important; flex-direction: row !important; flex-wrap: nowrap !important; align-items: flex-start; gap: 12px; padding: 10px; background: #fff; border-radius: 12px;
    border: 1px solid #ebe8f4; text-decoration: none; color: inherit; min-width: 0;
  }
  #npf .card:hover { border-color: #b9b0f0; }
  #npf .cover { width: 76px; height: 108px; flex: none; border-radius: 6px; object-fit: cover; background: #e9e6f3; }
  #npf .info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
  #npf .ttl { font-weight: 700; font-size: 15px; line-height: 1.3; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  #npf .meta { font-size: 12px; color: #6a6680; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  #npf .b { font-size: 11px; font-weight: 700; padding: 1px 6px; border-radius: 4px; }
  #npf .b.done { background: #e3f6ea; color: #17803d; }
  #npf .b.ing { background: #eef0f4; color: #556; }
  #npf .b.plus { background: #ece9ff; color: #4b3fd0; }
  #npf .b.free { background: #f1f1f1; color: #666; }
  #npf .b.mono { background: #fff1dc; color: #b56a00; }
  #npf .b.adult { background: #ffe3e3; color: #c42b2b; }
  #npf .b.teen { background: #fff4d6; color: #a86b00; }
  #npf .seg { flex-wrap: wrap; }
  #npf .story { font-size: 12px; color: #555; line-height: 1.45; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  #npf .tags { display: flex; flex-wrap: wrap; gap: 4px; }
  #npf .tag { font-size: 11px; padding: 1px 6px; border-radius: 4px; background: #f3f2f8; color: #666; cursor: pointer; }
  #npf .tag.hit { background: #ece9ff; color: #3d31b0; font-weight: 700; }
  #npf .more { display: block; margin: 16px auto 0; border: 1px solid #d9d5e8; background: #fff; border-radius: 10px; padding: 10px 26px; cursor: pointer; font-size: 14px; }
  #npf .empty { text-align: center; color: #888; padding: 50px 0; font-size: 14px; }
  #npf .hint { font-size: 11px; color: #999; margin-top: 3px; }
  `;
  document.head.appendChild(css);

  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';

  const fab = document.createElement('button');
  fab.id = 'npf-fab';
  fab.title = '노벨피아 파인더';
  fab.innerHTML = ICON;
  document.body.appendChild(fab);

  const root = document.createElement('div');
  root.id = 'npf';
  root.innerHTML = `
    <div class="wrap">
      <div class="head"><h2>노벨피아 파인더</h2><div class="summary"></div><button class="toggle">조건 접기</button><button class="x" title="닫기">×</button></div>
      <div class="form">
        <div class="field">
          <label class="t">포함 태그 (모두 포함)</label>
          <div class="chips inc"><input placeholder="태그 입력 후 Enter" data-k="inc"></div>
          <label class="chk" style="margin-top:6px"><input type="checkbox" class="exact"> 태그 정확히 일치 <span class="hint">(끄면 '판타지'가 '현대판타지'도 포함)</span></label>
        </div>
        <div class="field">
          <label class="t">제외 태그 (하나라도 있으면 제외)</label>
          <div class="chips exc"><input placeholder="예: NTR, 피폐" data-k="exc"></div>
        </div>
        <div class="field">
          <label class="t">연재 상태</label>
          <div class="seg complete">
            <button data-v="">전체</button><button data-v="1">완결</button><button data-v="2">연재중</button>
          </div>
        </div>
        <div class="field">
          <label class="t">회차</label>
          <div class="row">
            <input class="num minBook" type="number" min="0" inputmode="numeric" placeholder="최소"> ~
            <input class="num maxBook" type="number" min="0" inputmode="numeric" placeholder="최대">
            <span class="hint">회차</span>
          </div>
        </div>
        <div class="field">
          <label class="t">유형</label>
          <div class="seg type">
            <button data-v="">전체</button><button data-v="1">PLUS</button><button data-v="2">자유</button>
          </div>
        </div>
        <div class="field">
          <label class="t">이용 연령</label>
          <div class="seg age">
            <button data-v="">전체</button><button data-v="0">전체이용가</button><button data-v="15">15세</button><button data-v="19">19세</button><button data-v="no19">19세 제외</button>
          </div>
        </div>
        <div class="field">
          <label class="t">정렬</label>
          <select class="sort">
            <option value="count_view">조회순</option>
            <option value="count_good">추천순</option>
            <option value="count_book">회차 많은 순</option>
            <option value="last_write_date">최근 업데이트 순</option>
            <option value="start_date">최신 작품 순</option>
          </select>
        </div>
        <div class="actions">
          <button class="go">검색</button>
          <button class="reset">초기화</button>
          <div class="status"></div>
        </div>
      </div>
      <div class="body"><div class="list"></div><div class="foot"></div></div>
    </div>`;
  document.body.appendChild(root);

  const $ = (sel) => root.querySelector(sel);
  const listEl = $('.list'), footEl = $('.foot'), statusEl = $('.status'), bodyEl = $('.body'), wrapEl = $('.wrap');
  const summaryEl = $('.summary'), toggleEl = $('.toggle');

  // ───── 조건 접기/펼치기 (좁은 화면에서는 검색하면 자동으로 접힘) ─────
  function summaryText() {
    const p = [];
    if (st.inc.length) p.push(st.inc.map((t) => '#' + t).join(' '));
    if (st.exc.length) p.push('제외 ' + st.exc.join(','));
    if (st.complete) p.push(st.complete === '1' ? '완결' : '연재중');
    if (st.minBook || st.maxBook) p.push(`${st.minBook || 0}~${st.maxBook || ''}화`);
    if (st.type) p.push(st.type === '1' ? 'PLUS' : '자유');
    if (st.age) p.push({ '0': '전체이용가', '15': '15세', '19': '19세', no19: '19세 제외' }[st.age]);
    return p.join(' · ');
  }
  function setCollapsed(on) {
    root.classList.toggle('collapsed', on);
    toggleEl.textContent = on ? '조건 수정' : '조건 접기';
    summaryEl.textContent = summaryText();
  }
  toggleEl.onclick = () => { setCollapsed(!root.classList.contains('collapsed')); wrapEl.scrollTop = 0; };
  const narrow = () => window.innerWidth < 700 || window.innerHeight < 700;

  // ───── 폼 ↔ 상태 ─────
  function renderChips(kind) {
    const box = $('.chips.' + kind);
    box.querySelectorAll('.chip').forEach((c) => c.remove());
    const input = box.querySelector('input');
    st[kind].forEach((t, i) => {
      const c = document.createElement('span');
      c.className = 'chip';
      c.innerHTML = `${esc(t)}<button title="삭제">×</button>`;
      c.querySelector('button').onclick = () => { st[kind].splice(i, 1); save(); renderChips(kind); };
      box.insertBefore(c, input);
    });
  }
  function addTag(kind, raw) {
    raw.split(/[,\s]+/).map((t) => t.trim().replace(/^#/, '')).filter(Boolean).forEach((t) => {
      if (!st[kind].some((x) => norm(x) === norm(t))) st[kind].push(t);
    });
    save(); renderChips(kind);
  }
  ['inc', 'exc'].forEach((kind) => {
    const box = $('.chips.' + kind), input = box.querySelector('input');
    box.addEventListener('click', () => input.focus());
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return; // 한글 조합 중
      if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
        e.preventDefault();
        if (input.value.trim()) { addTag(kind, input.value); input.value = ''; }
        else if (e.key === 'Enter') search();
      } else if (e.key === 'Backspace' && !input.value && st[kind].length) {
        st[kind].pop(); save(); renderChips(kind);
      }
    });
    // 모바일 키보드는 한글 입력 중 스페이스/쉼표를 keydown 으로 안 보내는 경우가 많아서 input 에서도 처리
    input.addEventListener('input', () => {
      if (/[,\s]$/.test(input.value) && input.value.trim()) { addTag(kind, input.value); input.value = ''; }
    });
    input.addEventListener('blur', () => { if (input.value.trim()) { addTag(kind, input.value); input.value = ''; } });
  });
  function segBind(cls, key) {
    const seg = $('.seg.' + cls);
    const paint = () => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(st[key])));
    seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st[key] = b.dataset.v; save(); paint(); });
    paint();
    return paint;
  }
  const paintComplete = segBind('complete', 'complete');
  const paintType = segBind('type', 'type');
  const paintAge = segBind('age', 'age');
  const exactEl = $('.exact'), minEl = $('.minBook'), maxEl = $('.maxBook'), sortEl = $('.sort');
  function fillForm() {
    renderChips('inc'); renderChips('exc');
    exactEl.checked = !!st.exact; minEl.value = st.minBook; maxEl.value = st.maxBook; sortEl.value = st.sort;
    paintComplete(); paintType(); paintAge();
  }
  exactEl.onchange = () => { st.exact = exactEl.checked; save(); };
  minEl.oninput = () => { st.minBook = minEl.value; save(); };
  maxEl.oninput = () => { st.maxBook = maxEl.value; save(); };
  sortEl.onchange = () => { st.sort = sortEl.value; save(); if (run) search(); };
  [minEl, maxEl].forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); }));
  $('.go').onclick = () => search();
  $('.reset').onclick = () => { st = Object.assign({}, DEFAULT, { inc: [], exc: [] }); save(); fillForm(); listEl.innerHTML = ''; footEl.innerHTML = ''; statusEl.textContent = ''; run = null; };

  // ───── 검색 ─────
  let run = null; // { id, params, page, total, done, seen, shown, buffer }
  let runSeq = 0;

  function apiParams(page) {
    return {
      cmd: 'novel_search', page, rows: ROWS,
      search_type: 'novel_genre', search_val: st.inc.join(' '),
      novel_type: st.type, start_count_book: st.minBook, end_count_book: st.maxBook,
      novel_age: st.age === '19' ? 19 : '', start_days: '', sort_col: st.sort, novel_genre: '',
      block_out: 0, block_stop: 0, is_contest: 0, is_complete: st.complete, is_challenge: 0, list_display: 'list',
    };
  }
  async function fetchPage(page) {
    const r = await fetch('/proc/novel?' + new URLSearchParams(apiParams(page)), { credentials: 'include' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (j.status && Number(j.status) !== 200) throw new Error(j.errmsg || ('status ' + j.status));
    return { list: j.list || [], total: Number(j.total_cnt) || 0 };
  }

  // 서버가 못 거르는 조건(정확 일치, 제외 태그)은 여기서 거름
  function pass(n) {
    const age = Number(n.novel_age) || 0;
    if (st.age === '0' && age !== 0) return false;
    if (st.age === '15' && age !== 15) return false;
    if (st.age === '19' && age < 19) return false;
    if (st.age === 'no19' && age >= 19) return false;
    const tags = (n.novel_genre_arr || []).map(norm);
    if (st.exact && !st.inc.every((t) => tags.includes(norm(t)))) return false;
    if (st.exc.some((t) => tags.some((g) => st.exact ? g === norm(t) : g.includes(norm(t))))) return false;
    return true;
  }

  async function search() {
    const inp = root.querySelectorAll('.chips input');
    inp.forEach((i) => { if (i.value.trim()) { addTag(i.dataset.k, i.value); i.value = ''; } });
    if (!st.inc.length) {
      run = null;
      listEl.innerHTML = '<div class="empty">노벨피아 검색은 키워드가 꼭 필요해서, 포함 태그를 하나 이상 넣어 주세요.</div>';
      footEl.innerHTML = ''; statusEl.textContent = '';
      $('.chips.inc input').focus();
      return;
    }
    const id = ++runSeq;
    run = { id, page: 0, total: 0, done: false, seen: 0, shown: 0, buffer: [], ids: new Set() };
    listEl.innerHTML = ''; footEl.innerHTML = '';
    if (narrow()) setCollapsed(true);
    wrapEl.scrollTop = 0;
    await more();
  }

  async function more() {
    const r = run;
    if (!r || r.busy) return;
    r.busy = true;
    footEl.innerHTML = '';
    statusEl.textContent = '불러오는 중…';
    let pages = 0;
    try {
      while (r.buffer.length < SHOW_STEP && !r.done && pages < MAX_PAGES_PER_STEP) {
        const { list, total } = await fetchPage(++r.page);
        if (r !== run) return; // 새 검색이 시작됨
        pages++;
        r.total = total;
        r.seen += list.length;
        list.forEach((n) => { if (!r.ids.has(n.novel_no) && pass(n)) { r.ids.add(n.novel_no); r.buffer.push(n); } });
        if (list.length < ROWS || r.seen >= total) r.done = true;
        statusEl.textContent = `확인 ${r.seen.toLocaleString()} / ${total.toLocaleString()}…`;
      }
    } catch (e) {
      statusEl.textContent = '오류: ' + e.message;
      r.busy = false;
      footEl.innerHTML = '<button class="more">다시 시도</button>';
      footEl.querySelector('.more').onclick = more;
      return;
    }
    const chunk = r.buffer.splice(0, SHOW_STEP);
    chunk.forEach((n) => listEl.appendChild(card(n)));
    r.shown += chunk.length;
    r.busy = false;

    const filtered = st.exact || st.exc.length || ['0', '15', 'no19'].includes(st.age);
    statusEl.textContent = filtered
      ? `${r.shown.toLocaleString()}개 표시 · 서버 결과 ${r.total.toLocaleString()}개 중 ${r.seen.toLocaleString()}개 확인`
      : `${r.shown.toLocaleString()} / ${r.total.toLocaleString()}개`;
    if (!r.shown && r.done) {
      listEl.innerHTML = st.age === '19' && !r.total
        ? '<div class="empty">19세 작품은 성인 인증을 마친 계정으로 로그인해야 검색돼요.</div>'
        : '<div class="empty">조건에 맞는 작품이 없어요.</div>';
    }
    if (!r.done || r.buffer.length) {
      footEl.innerHTML = '<button class="more">더 보기</button>';
      footEl.querySelector('.more').onclick = more;
    }
  }

  // 끝까지 스크롤하면 자동으로 더 불러오기
  wrapEl.addEventListener('scroll', () => {
    if (!run || run.busy || (run.done && !run.buffer.length)) return;
    if (wrapEl.scrollTop + wrapEl.clientHeight > wrapEl.scrollHeight - 300) more();
  });

  function card(n) {
    const a = document.createElement('a');
    a.className = 'card';
    a.href = '/novel/' + n.novel_no;
    a.target = '_blank';
    a.rel = 'noopener';
    const cover = n.cover_url ? (n.cover_url.startsWith('//') ? 'https:' + n.cover_url : n.cover_url) : '';
    const incN = st.inc.map(norm);
    const tags = (n.novel_genre_arr || []).map((t) => {
      const g = norm(t);
      const hit = incN.some((x) => (st.exact ? g === x : g.includes(x)));
      return `<span class="tag${hit ? ' hit' : ''}" data-tag="${esc(t)}">#${esc(t)}</span>`;
    }).join('');
    a.innerHTML = `
      ${cover ? `<img class="cover" loading="lazy" src="${esc(cover)}" alt="">` : '<div class="cover"></div>'}
      <div class="info">
        <div class="ttl">${esc(n.novel_name)}</div>
        <div class="meta">
          <span class="b ${n.is_complete == 1 ? 'done">완결' : 'ing">연재중'}</span>
          <span class="b ${n.novel_type == 1 ? 'plus">PLUS' : 'free">자유'}</span>
          ${n.is_monopoly == 1 ? '<span class="b mono">독점</span>' : ''}
          ${Number(n.novel_age) >= 19 ? '<span class="b adult">19</span>' : Number(n.novel_age) === 15 ? '<span class="b teen">15</span>' : ''}
          <span>${esc(n.writer_nick)}</span>
        </div>
        <div class="meta"><span>📖 ${Number(n.count_book).toLocaleString()}회차</span><span>👁 ${fmt(n.count_view)}</span><span>👍 ${fmt(n.count_good)}</span></div>
        <div class="story">${esc(n.novel_story)}</div>
        <div class="tags">${tags}</div>
      </div>`;
    // 태그를 누르면 포함 태그에 추가 (PC에서 Alt+클릭은 제외 태그로)
    a.querySelectorAll('.tag').forEach((t) => {
      t.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        addTag(e.altKey ? 'exc' : 'inc', t.dataset.tag);
      });
    });
    return a;
  }

  // ───── 열기/닫기 ─────
  function open() {
    fillForm();
    setCollapsed(false);
    root.classList.add('open');
    document.documentElement.style.overflow = 'hidden';
    if (!st.inc.length) setTimeout(() => $('.chips.inc input').focus(), 50);
  }
  function close() {
    root.classList.remove('open');
    document.documentElement.style.overflow = '';
    if (location.hash === '#finder') history.replaceState(null, '', location.pathname + location.search);
  }
  fab.onclick = open;
  $('.x').onclick = close;
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('open')) close(); });
  // https://novelpia.com/#finder 로 바로 열기 (북마크용)
  if (location.hash === '#finder') open();
  window.addEventListener('hashchange', () => { if (location.hash === '#finder') open(); });
})();
