// ==UserScript==
// @name         Novelpia 2-Page Spread (Fold)
// @namespace    https://novelpia.com/
// @version      2.4.0
// @description  노벨피아 뷰어를 넓은 화면(폴드 펼침 등)에서 책처럼 2단 펼침면으로 보여주고, 종이를 넘기듯 페이지를 넘깁니다.
// @match        https://novelpia.com/viewer/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/dbswncjf1/novelpia-spread/main/novelpia-spread.user.js
// @downloadURL  https://raw.githubusercontent.com/dbswncjf1/novelpia-spread/main/novelpia-spread.user.js
// @homepageURL  https://github.com/dbswncjf1/novelpia-spread
// ==/UserScript==

(function () {
  'use strict';

  // ───── 설정 ─────
  const CFG = {
    minWidth: 600,          // 이 너비 이상일 때만 2단 (px, CSS 기준)
    minAspect: 0.7,         // 가로/세로 비율이 이 이상일 때만 2단 (폴드 펼침 ≈ 0.9)
    gap: 48,                // 두 단 사이 간격(px) — 화면 좌우 여백은 이 값의 절반
    bottomReserve: 56,      // 하단 고정 바 등을 피하기 위한 여백(px)
    swipeMin: 40,           // 스와이프로 인정할 최소 가로 이동(px)
    edgeTap: 0.18,          // 화면 좌/우 이 비율 영역을 탭하면 페이지 넘김 (0이면 끔)
    nextEpisodeAtEnd: true, // 마지막 페이지에서 한 번 더 넘기면 다음 화로
    flip: true,             // 종이 넘김 효과 (false면 단순 슬라이드)
    flipMs: 650,            // 한 장 넘어가는 시간(ms)
    commitRatio: 0.28,      // 드래그로 이만큼 이상 넘기면 손을 떼도 넘어감
    fullscreenButton: true, // 전체화면 버튼 표시 (주소창·하단 바 숨김)
    volumeKeys: true,       // 음량 버튼으로 페이지 넘김 (브라우저가 키 이벤트를 넘겨줄 때만 동작)
    volumeInvert: false,    // true면 음량+ = 다음, 음량- = 이전 (기본은 음량- = 다음)
    fsTopGap: 56,           // 전체화면일 때 위쪽 여백(px) — 전면 카메라를 피해 본문을 아래로
  };
  const FS_KEY = 'np2p_fs';   // '1' 이면 다음 화로 넘어가도 첫 탭에 전체화면 복귀
  const LS_KEY = 'np2p_mode'; // 'auto' | 'on' | 'off'

  let mode = localStorage.getItem(LS_KEY) || 'auto';
  let active = false;
  let page = 0, pages = 1, step = 1;
  let endArmed = false;
  let flip = null; // 진행 중인 넘김 상태

  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  // 전체화면 상태로 다음 화를 볼 때는 바깥 페이지가 다음 화를 iframe 으로 띄움 (전체화면 유지용)
  const topDoc = (() => { try { return window.top.document; } catch (_) { return document; } })();
  const framed = topDoc !== document; // 바깥 페이지(호스트) 안의 iframe 에서 실행 중
  let hosting = false;                // 이 페이지가 iframe 호스트 역할 중

  // ───── 스타일 ─────
  const style = document.createElement('style');
  style.textContent = `
    html.np2p #novel_box {
      overflow: hidden !important;
      padding-left: calc(var(--np2p-gap) / 2) !important;
      padding-right: calc(var(--np2p-gap) / 2) !important;
      touch-action: pinch-zoom;
      overscroll-behavior: contain;
    }
    html.np2p.np2p-fs #novel_box { padding-top: var(--np2p-top) !important; }
    html.np2p #novel_text {
      height: var(--np2p-h) !important;
      column-count: 2;
      column-gap: var(--np2p-gap);
      column-fill: auto;
      box-sizing: border-box;
      max-width: none !important;
      width: 100% !important;
      margin: 0 !important;
      transform: translateX(calc(var(--np2p-x) * -1px));
    }
    html.np2p.np2p-anim #novel_text { transition: transform .22s ease-out; }
    html.np2p #novel_drawing { height: 100%; }
    html.np2p #novel_drawing img {
      max-height: calc(var(--np2p-h) - 24px) !important;
      max-width: 100% !important;
      width: auto !important;
      height: auto !important;
      object-fit: contain;
      break-inside: avoid;
      display: block;
      margin-left: auto; margin-right: auto;
    }
    html.np2p #novel_drawing > div { break-inside: avoid; }
    html.np2p #novel_drawing > br:first-child { display: none; }

    /* 책 가운데 접힌 부분 그림자 */
    html.np2p #np2p-spine {
      position: fixed; z-index: 2; pointer-events: none;
      background: linear-gradient(to right,
        rgba(0,0,0,0) 0%, rgba(0,0,0,.05) 38%, rgba(0,0,0,.13) 50%,
        rgba(0,0,0,.05) 62%, rgba(0,0,0,0) 100%);
    }
    html:not(.np2p) #np2p-spine { display: none; }

    /* 넘김 레이어 */
    .np2p-ov { position: fixed; z-index: 9990; pointer-events: none; }
    .np2p-half { position: absolute; top: 0; overflow: hidden; }
    .np2p-half > #novel_box { position: absolute !important; top: 0 !important; margin: 0 !important; }
    .np2p-leaf { position: absolute; top: 0; transform-style: preserve-3d; will-change: transform; }
    .np2p-face {
      position: absolute; inset: 0; overflow: hidden;
      backface-visibility: hidden; -webkit-backface-visibility: hidden;
    }
    .np2p-face .np2p-half { left: 0 !important; }
    .np2p-gloss { position: absolute; inset: 0; pointer-events: none; opacity: 0; }
    .np2p-shadow { position: absolute; top: 0; pointer-events: none; opacity: 0; }

    html.np2p-host body > *:not(#np2p-frame) { display: none !important; }
    html.np2p-host, html.np2p-host body { overflow: hidden !important; }
    #np2p-frame {
      position: fixed; left: 0; top: 0; width: 100vw; height: 100vh;
      border: 0; margin: 0; padding: 0; z-index: 2147483647; display: block;
    }
    #np2p-ctl {
      position: fixed; z-index: 99999; right: 10px; bottom: 8px;
      display: flex; gap: 6px; align-items: center;
    }
    #np2p-ind, #np2p-fs {
      font: 12px/1 sans-serif; padding: 5px 8px; border-radius: 10px;
      background: rgba(0,0,0,.45); color: #fff; pointer-events: auto;
      user-select: none; opacity: .75; cursor: pointer;
    }
    #np2p-fs { padding: 3px 7px; line-height: 0; }
    #np2p-fs svg { width: 16px; height: 16px; display: block; }
    #np2p-ind.end { background: rgba(60,110,220,.8); opacity: 1; }
  `;
  document.head.appendChild(style);

  const spine = document.createElement('div');
  spine.id = 'np2p-spine';
  document.body.appendChild(spine);

  // 페이지 표시 + 모드 토글 버튼 (탭하면 auto → on → off 순환)
  const ind = document.createElement('div');
  ind.id = 'np2p-ind';
  ind.title = '탭: 2단 모드 전환 (자동/켜짐/꺼짐)';
  ind.addEventListener('click', (e) => {
    e.stopPropagation();
    mode = mode === 'auto' ? 'on' : mode === 'on' ? 'off' : 'auto';
    localStorage.setItem(LS_KEY, mode);
    apply(true);
  });
  const ctl = document.createElement('div');
  ctl.id = 'np2p-ctl';
  document.body.appendChild(ctl);

  // ───── 전체화면 (윈도우 F11 같은 기능: 주소창·하단 바 숨김) ─────
  const fsEl = () => topDoc.fullscreenElement || topDoc.webkitFullscreenElement;
  const fsRoot = topDoc.documentElement;
  const fsBtn = document.createElement('div');
  fsBtn.id = 'np2p-fs';
  const ICON_FS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  const ICON_EXIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  const fsLabel = () => {
    const on = !!fsEl();
    fsBtn.innerHTML = on ? ICON_EXIT : ICON_FS;
    fsBtn.title = on ? '전체화면 끄기' : '전체화면';
    root.classList.toggle('np2p-fs', on);
    root.style.setProperty('--np2p-top', CFG.fsTopGap + 'px');
  };
  function enterFs() {
    const r = fsRoot.requestFullscreen ? fsRoot.requestFullscreen({ navigationUI: 'hide' })
      : fsRoot.webkitRequestFullscreen ? fsRoot.webkitRequestFullscreen() : null;
    if (r && r.catch) r.catch(() => {});
  }
  function exitFs() {
    const r = topDoc.exitFullscreen ? topDoc.exitFullscreen()
      : topDoc.webkitExitFullscreen ? topDoc.webkitExitFullscreen() : null;
    if (r && r.catch) r.catch(() => {});
  }
  fsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (fsEl()) { localStorage.setItem(FS_KEY, '0'); exitFs(); }
    else { localStorage.setItem(FS_KEY, '1'); enterFs(); }
  });
  let leaving = false;
  window.addEventListener('pagehide', () => { leaving = true; });
  const onFsChange = () => {
    fsLabel();
    // 뒤로가기 제스처 등으로 직접 빠져나오면 자동 복귀도 끔
    if (!fsEl() && !leaving && document.visibilityState === 'visible') localStorage.setItem(FS_KEY, '0');
    settle(); schedule();
  };
  topDoc.addEventListener('fullscreenchange', onFsChange);
  topDoc.addEventListener('webkitfullscreenchange', onFsChange);
  // iframe 안에서 실행 중이면, 다음 화로 바뀔 때 바깥 문서에 붙인 리스너 정리
  if (framed) window.addEventListener('pagehide', () => {
    topDoc.removeEventListener('fullscreenchange', onFsChange);
    topDoc.removeEventListener('webkitfullscreenchange', onFsChange);
  });
  // 다음 화로 이동하면 페이지가 새로 열리면서 전체화면이 풀림 → 첫 탭/스와이프 때 다시 켬
  // (브라우저 정책상 사용자 터치 없이는 전체화면을 켤 수 없음)
  const reEnter = () => {
    if (localStorage.getItem(FS_KEY) === '1' && !fsEl()) enterFs();
  };
  document.addEventListener('touchend', reEnter, { capture: true, passive: true });
  document.addEventListener('click', reEnter, true);
  fsLabel();
  if (CFG.fullscreenButton && (fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen)) ctl.appendChild(fsBtn);
  ctl.appendChild(ind);

  function wantActive() {
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    const w = window.innerWidth, h = window.innerHeight;
    return w >= CFG.minWidth && w / h >= CFG.minAspect;
  }

  function updateInd() {
    const label = { auto: '자동', on: '2단', off: '끔' }[mode];
    if (!active) { ind.textContent = `📖 ${label}`; ind.classList.remove('end'); return; }
    ind.textContent = endArmed ? '한 번 더 → 다음화' : `${page + 1} / ${pages} · ${label}`;
    ind.classList.toggle('end', endArmed);
  }

  function measure() {
    const box = $('novel_box'), text = $('novel_text');
    if (!box || !text) return;
    root.style.setProperty('--np2p-gap', CFG.gap + 'px');
    const top = text.getBoundingClientRect().top - box.getBoundingClientRect().top;
    const h = Math.max(200, box.clientHeight - Math.max(0, top) - CFG.bottomReserve);
    root.style.setProperty('--np2p-h', h + 'px');
    // 박스 좌우 패딩 = gap/2 이므로 한 펼침면(두 단 + 간격) 폭 = 박스 폭
    step = box.clientWidth;
    pages = Math.max(1, Math.ceil((text.scrollWidth + CFG.gap - 4) / step));
    const r = box.getBoundingClientRect();
    Object.assign(spine.style, {
      left: (r.left + box.clientWidth / 2 - 30) + 'px', width: '60px',
      // 위아래 여백까지 포함해 화면 위에서 아래까지 이어지게
      top: r.top + 'px', height: box.clientHeight + 'px',
    });
  }

  function go(p, smooth) {
    page = Math.max(0, Math.min(pages - 1, p));
    root.classList.toggle('np2p-anim', !!smooth);
    root.style.setProperty('--np2p-x', String(page * step));
    endArmed = false;
    updateInd();
  }

  // ───── 종이 넘김 ─────
  function paperColor(el) {
    for (; el; el = el.parentElement) {
      const c = getComputedStyle(el).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(c)) return c;
    }
    return '#fff';
  }

  // 펼침면 spread 의 왼쪽(L)/오른쪽(R) 반쪽을 그대로 복제한 정지 화면
  function halfView(box, spread, side, W, H) {
    const wrap = document.createElement('div');
    wrap.className = 'np2p-half';
    Object.assign(wrap.style, { width: W / 2 + 'px', height: H + 'px', left: side === 'R' ? W / 2 + 'px' : '0' });
    const c = box.cloneNode(true);
    c.style.setProperty('left', (side === 'R' ? -W / 2 : 0) + 'px', 'important');
    c.style.setProperty('width', box.offsetWidth + 'px', 'important');
    c.style.setProperty('height', box.offsetHeight + 'px', 'important');
    const t = c.querySelector('#novel_text');
    if (t) {
      t.style.setProperty('transform', `translateX(${-spread * step}px)`, 'important');
      t.style.setProperty('transition', 'none', 'important');
    }
    wrap.appendChild(c);
    return wrap;
  }

  function div(cls, css) {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    if (css) Object.assign(d.style, css);
    return d;
  }

  function startFlip(dir) {
    const box = $('novel_box');
    const from = page, to = page + dir;
    if (!box || to < 0 || to >= pages) return null;
    const r = box.getBoundingClientRect();
    const W = box.clientWidth, H = box.clientHeight, half = W / 2;
    const bg = paperColor(box);
    const fwd = dir > 0;

    const ov = div('np2p-ov', {
      left: r.left + 'px', top: r.top + 'px', width: W + 'px', height: H + 'px',
      perspective: (W * 2.2) + 'px',
    });

    // 넘어가는 종이 아래로 드러나는 면에 드리우는 그림자
    const under = div('np2p-shadow', {
      left: fwd ? half + 'px' : '0', width: half + 'px', height: H + 'px',
      background: `linear-gradient(${fwd ? 'to right' : 'to left'}, rgba(0,0,0,.38), rgba(0,0,0,.12) 35%, rgba(0,0,0,0) 70%)`,
    });

    // 넘어가지 않는 쪽(현재 페이지) 정지 화면
    const stat = halfView(box, from, fwd ? 'L' : 'R', W, H);
    stat.style.background = bg;
    // 종이가 내려앉을 때 그 위에 생기는 그림자
    const land = div('np2p-shadow', {
      left: fwd ? '0' : half + 'px', width: half + 'px', height: H + 'px',
      background: `linear-gradient(${fwd ? 'to left' : 'to right'}, rgba(0,0,0,.30), rgba(0,0,0,0) 60%)`,
    });

    // 넘어가는 종이 한 장 (앞면 = 지금 페이지, 뒷면 = 다음 페이지)
    const leaf = div('np2p-leaf', {
      left: fwd ? half + 'px' : '0', width: half + 'px', height: H + 'px',
      transformOrigin: fwd ? 'left center' : 'right center',
    });
    const front = div('np2p-face', { background: bg });
    front.appendChild(halfView(box, from, fwd ? 'R' : 'L', W, H));
    const back = div('np2p-face', { background: bg, transform: 'rotateY(180deg)' });
    back.appendChild(halfView(box, to, fwd ? 'L' : 'R', W, H));
    // 종이가 휘면서 생기는 명암 (접힌 축 쪽이 어둡게, 바깥쪽에 살짝 하이라이트)
    const fg = div('np2p-gloss', {
      background: `linear-gradient(${fwd ? 'to right' : 'to left'}, rgba(0,0,0,.35), rgba(0,0,0,.08) 40%, rgba(255,255,255,.10) 85%, rgba(0,0,0,.06))`,
    });
    const bgl = div('np2p-gloss', {
      background: `linear-gradient(${fwd ? 'to left' : 'to right'}, rgba(0,0,0,.30), rgba(0,0,0,.06) 45%, rgba(255,255,255,.12) 85%, rgba(0,0,0,.05))`,
    });
    front.appendChild(fg);
    back.appendChild(bgl);
    leaf.append(front, back);

    ov.append(under, stat, land, leaf);
    document.body.appendChild(ov);

    // 실제 본문은 미리 목적지 펼침면으로 이동 (오버레이가 가리고 있음)
    go(to, false);

    const f = { dir, from, to, ov, leaf, front, back, under, land, fg, bgl, t: 0, raf: 0, target: null };
    setT(f, 0);
    return f;
  }

  function setT(f, t) {
    f.t = t;
    const s = Math.sin(Math.PI * t);
    const ang = (f.dir > 0 ? -180 : 180) * t;
    // 들릴 때 살짝 떠오르는 느낌
    f.leaf.style.transform = `rotateY(${ang}deg) translateZ(${s * 6}px)`;
    f.under.style.opacity = String(Math.min(1, s * 1.4) * (1 - t * 0.6));
    f.land.style.opacity = String(t > 0.5 ? s * 1.1 : 0);
    f.fg.style.opacity = String(t < 0.5 ? Math.min(1, t * 2.2) : 0);
    f.bgl.style.opacity = String(t >= 0.5 ? Math.min(1, (1 - t) * 2.2) : 0);
    const sh = `0 0 ${Math.round(24 * s)}px rgba(0,0,0,${(0.28 * s).toFixed(3)})`;
    f.front.style.boxShadow = sh;
    f.back.style.boxShadow = sh;
  }

  const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const easeOut = (k) => 1 - Math.pow(1 - k, 3);

  function animateTo(f, target, ease) {
    cancelAnimationFrame(f.raf);
    f.target = target;
    const t0 = f.t, dist = Math.abs(target - t0);
    const dur = Math.max(80, CFG.flipMs * dist);
    const start = performance.now();
    const tick = (now) => {
      if (flip !== f) return;
      const k = Math.min(1, (now - start) / dur);
      setT(f, t0 + (target - t0) * ease(k));
      if (k < 1) f.raf = requestAnimationFrame(tick);
      else endFlip(f, target === 1);
    };
    f.raf = requestAnimationFrame(tick);
  }

  function endFlip(f, commit) {
    cancelAnimationFrame(f.raf);
    f.ov.remove();
    if (!commit) go(f.from, false);
    if (flip === f) flip = null;
  }

  // 진행 중인 넘김을 즉시 마무리
  function settle() {
    if (!flip) return;
    const f = flip;
    endFlip(f, f.target === null ? true : f.target === 1);
  }

  // ───── 다음 화 (전체화면 유지) ─────
  function nextEpisodeUrl(btn) {
    const m = (btn.getAttribute('onclick') || '').match(/check_next_episode_link\(\s*(\d+)\s*\)/);
    return m ? `/viewer/${m[1]}/` : null;
  }
  function goNextEpisode(btn) {
    // 바깥 페이지에서 전체화면 중이면, 페이지를 다시 열지 않고 iframe 으로 다음 화를 띄움
    if (!framed && fsEl()) {
      const url = nextEpisodeUrl(btn);
      if (url) return hostEpisode(url);
    }
    btn.click(); // iframe 안이면 iframe 만 다음 화로 바뀜 → 전체화면 유지
  }
  function hostEpisode(url) {
    settle();
    hosting = true;
    active = false;
    root.classList.remove('np2p');
    root.classList.add('np2p-host');
    let fr = $('np2p-frame');
    if (!fr) {
      fr = document.createElement('iframe');
      fr.id = 'np2p-frame';
      fr.setAttribute('allow', 'fullscreen');
      fr.style.background = paperColor($('novel_box') || document.body);
      fr.addEventListener('load', () => {
        try {
          const w = fr.contentWindow;
          if (w.location.href === 'about:blank') return;
          // 주소창/새로고침/북마크가 지금 보는 화와 맞도록 바깥 주소도 바꿔 둠
          history.replaceState(null, w.document.title, w.location.pathname + w.location.search);
          document.title = w.document.title;
          w.focus();
        } catch (_) {}
      });
      fr.src = url;
      document.body.appendChild(fr);
      return;
    }
    fr.src = url;
  }
  // 사이트의 '다음화 보기' 버튼을 직접 눌러도 같은 방식으로
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('#next_epi_btn_bottom');
    if (!btn || framed || hosting || !fsEl()) return;
    const url = nextEpisodeUrl(btn);
    if (!url) return;
    e.preventDefault(); e.stopPropagation();
    hostEpisode(url);
  }, true);

  function turn(dir) {
    if (!active) return;
    settle();
    if (dir > 0) {
      if (page < pages - 1) return flipOrSlide(1);
      if (!CFG.nextEpisodeAtEnd) return;
      const btn = $('next_epi_btn_bottom');
      if (!btn) return;
      if (endArmed) { endArmed = false; goNextEpisode(btn); }
      else { endArmed = true; updateInd(); }
    } else {
      if (endArmed) { endArmed = false; updateInd(); return; }
      if (page > 0) flipOrSlide(-1);
    }
  }
  const next = () => turn(1);
  const prev = () => turn(-1);

  function flipOrSlide(dir) {
    if (!CFG.flip) return go(page + dir, true);
    const f = startFlip(dir);
    if (!f) return;
    flip = f;
    animateTo(f, 1, easeInOut);
  }

  // ───── 모드 적용 ─────
  function apply(force) {
    if (hosting) return;
    const box = $('novel_box');
    if (!box) return;
    settle();
    const want = wantActive();
    if (want === active && !force) { if (active) relayout(); return; }
    // 현재 읽던 위치 비율 유지
    let ratio = 0;
    if (active) ratio = pages > 1 ? page / (pages - 1) : 0;
    else ratio = box.scrollHeight > box.clientHeight ? box.scrollTop / (box.scrollHeight - box.clientHeight) : 0;

    active = want;
    root.classList.toggle('np2p', active);
    if (active) {
      box.scrollTop = 0; box.scrollLeft = 0;
      measure();
      go(Math.round(ratio * (pages - 1)));
    } else {
      root.style.setProperty('--np2p-x', '0');
      box.scrollTop = ratio * (box.scrollHeight - box.clientHeight);
      updateInd();
    }
  }

  function relayout() {
    if (!active || flip) return;
    const ratio = pages > 1 ? page / (pages - 1) : 0;
    measure();
    go(Math.round(ratio * (pages - 1)));
  }

  // ───── 터치: 손가락을 따라 종이가 넘어감 ─────
  let sx = 0, sy = 0, st = 0, tracking = false, axis = null, dragDir = 0;

  document.addEventListener('touchstart', (e) => {
    if (!active || e.touches.length !== 1 || !e.target.closest('#novel_box')) { tracking = false; return; }
    settle();
    tracking = true; axis = null; dragDir = 0;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = performance.now();
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!tracking || !active) return;
    if (e.touches.length !== 1) { // 두 손가락(확대) → 넘김 취소
      if (flip && flip.target === null) animateTo(flip, 0, easeOut);
      tracking = false; return;
    }
    const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
    if (!axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }
    if (axis !== 'x') return;
    if (e.cancelable) e.preventDefault();
    if (!CFG.flip) return;

    if (!flip) {
      const dir = dx < 0 ? 1 : -1;
      if (page + dir < 0 || page + dir >= pages) return; // 끝 페이지는 touchend 에서 처리
      flip = startFlip(dir);
      if (!flip) return;
      dragDir = dir;
    }
    const W = $('novel_box').clientWidth;
    // 손가락이 반대 방향으로 가면 0 으로
    const t = Math.max(0, Math.min(1, (-dragDir * dx) / (W * 0.85)));
    setT(flip, t);
  }, { passive: false });

  function touchEnd(e) {
    if (!tracking || !active) return;
    tracking = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    const v = dx / Math.max(1, performance.now() - st); // px/ms

    if (flip && flip.target === null) {
      e.preventDefault(); // 넘김 후 클릭(메뉴 열림) 방지
      const f = flip;
      const fling = Math.abs(v) > 0.45 && Math.sign(-v) === f.dir;
      const back = Math.abs(v) > 0.45 && Math.sign(-v) === -f.dir;
      const commit = !back && (fling || f.t > CFG.commitRatio);
      animateTo(f, commit ? 1 : 0, easeOut);
      return;
    }
    // 넘김 효과가 없거나 끝 페이지일 때
    if (axis === 'x' && Math.abs(dx) >= CFG.swipeMin && Math.abs(dx) > Math.abs(dy) * 1.2) {
      e.preventDefault();
      dx < 0 ? next() : prev();
    }
  }
  document.addEventListener('touchend', touchEnd, { passive: false });
  document.addEventListener('touchcancel', (e) => {
    tracking = false;
    if (flip && flip.target === null) animateTo(flip, 0, easeOut);
  });

  // 좌/우 가장자리 탭 → 페이지 넘김 (가운데 탭은 원래대로 메뉴)
  document.addEventListener('click', (e) => {
    if (!active || !CFG.edgeTap || !e.target.closest('#novel_box')) return;
    if (e.target.closest('a,button,[onclick]:not(#novel_drawing),input,#np2p-ctl')) return;
    const x = e.clientX / window.innerWidth;
    if (x < CFG.edgeTap) { e.stopPropagation(); e.preventDefault(); prev(); }
    else if (x > 1 - CFG.edgeTap) { e.stopPropagation(); e.preventDefault(); next(); }
  }, true);

  // 휠 / 키보드
  let wheelLock = 0;
  document.addEventListener('wheel', (e) => {
    if (!active || !e.target.closest('#novel_box')) return;
    e.preventDefault();
    const now = Date.now();
    if (now < wheelLock) return;
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(d) < 4) return;
    wheelLock = now + 400;
    d > 0 ? next() : prev();
  }, { passive: false, capture: true });

  // 음량 버튼: Chrome 계열은 keyCode 174/175, Firefox 는 182/183, key 이름은 AudioVolumeDown/Up
  const volDir = (e) => {
    const k = e.key, c = e.keyCode;
    if (k === 'AudioVolumeDown' || k === 'VolumeDown' || c === 174 || c === 182) return CFG.volumeInvert ? -1 : 1;
    if (k === 'AudioVolumeUp' || k === 'VolumeUp' || c === 175 || c === 183) return CFG.volumeInvert ? 1 : -1;
    return 0;
  };
  let volLock = 0;
  const onVolKey = (e) => {
    if (!active || !CFG.volumeKeys) return false;
    const d = volDir(e);
    if (!d) return false;
    e.preventDefault(); e.stopPropagation(); // 소리 크기는 바뀌지 않게
    if (e.type === 'keydown') {
      const now = Date.now();
      if (now >= volLock) { volLock = now + 280; d > 0 ? next() : prev(); } // 꾹 누르면 연속 넘김
    }
    return true;
  };
  document.addEventListener('keyup', onVolKey, true);

  document.addEventListener('keydown', (e) => {
    if (onVolKey(e)) return;
    if (!active || (e.target.closest && e.target.closest('input,textarea,[contenteditable]'))) return;
    const k = e.key;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(k)) { e.preventDefault(); e.stopPropagation(); next(); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(k)) { e.preventDefault(); e.stopPropagation(); prev(); }
  }, true);

  // ───── 레이아웃 변화 감지 ─────
  let rT;
  const schedule = () => { clearTimeout(rT); rT = setTimeout(() => { if (!flip) apply(false); else schedule(); }, 150); };
  window.addEventListener('resize', () => { settle(); schedule(); });
  window.addEventListener('orientationchange', () => { settle(); schedule(); });

  // 글꼴 크기/줄간격 변경, 이미지 로드 등으로 본문이 바뀌면 다시 계산
  const watch = () => {
    const d = $('novel_drawing');
    if (!d) return setTimeout(watch, 300);
    new MutationObserver(schedule).observe(d, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    d.addEventListener('load', schedule, true); // 이미지 로드
    new MutationObserver(schedule).observe($('novel_box') || document.body, { attributes: true, attributeFilter: ['style', 'class'] });
    apply(true);
  };
  watch();
})();
