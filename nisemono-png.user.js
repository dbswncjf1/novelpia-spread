// ==UserScript==
// @name         가짜 AI 그림 요청에 PNG 넣기
// @namespace    https://nisemono-ai.pages.dev/
// @version      1.0.1
// @description  가짜 AI에서 AI로 일할 때 '그림' 요청이 오면 PNG/이미지 파일을 캔버스에 넣어 그림으로 보냅니다. (버튼·붙여넣기·끌어다 놓기)
// @match        https://nisemono-ai.pages.dev/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/dbswncjf1/novelpia-spread/main/nisemono-png.user.js
// @downloadURL  https://raw.githubusercontent.com/dbswncjf1/novelpia-spread/main/nisemono-png.user.js
// ==/UserScript==

(function () {
  'use strict';

  const SIZE = 720;          // 사이트 캔버스 크기 (#cv 720x720)
  const PAD = 0;             // 이미지 둘레 여백(px)

  const $ = (id) => document.getElementById(id);

  function ready(fn) {
    if ($('cv') && $('brushes') && $('drawBox')) return fn();
    const mo = new MutationObserver(() => {
      if ($('cv') && $('brushes') && $('drawBox')) { mo.disconnect(); fn(); }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  ready(() => {
    const cv = $('cv');
    const cx = cv.getContext('2d'); // 사이트가 쓰는 것과 같은 컨텍스트
    const box = $('drawBox');
    // #drawBox 는 display: contents 라서 offsetParent/크기로는 판단 못 함 → 캔버스가 실제로 보이는지로 판단
    const drawing = () => !box.hidden && cv.getClientRects().length > 0 && cv.getBoundingClientRect().width > 0;

    // ───── 툴바에 버튼 추가 ─────
    const style = document.createElement('style');
    style.textContent = `
      #npng-btn svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      #drawBox.npng-over .cvw { outline: 3px dashed #1f6fff; outline-offset: -3px; }
      #npng-toast {
        position: fixed; left: 50%; bottom: 90px; transform: translateX(-50%); z-index: 99999;
        background: rgba(30,30,30,.92); color: #fff; padding: 8px 14px; border-radius: 10px;
        font-size: 13px; pointer-events: none; transition: opacity .3s; opacity: 0;
      }
    `;
    document.head.appendChild(style);

    const btn = document.createElement('button');
    btn.id = 'npng-btn';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'PNG 넣기');
    btn.title = 'PNG 넣기 (붙여넣기·끌어다 놓기도 가능)';
    btn.innerHTML = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>';
    const clearBtn = $('clear');
    clearBtn.parentNode.insertBefore(btn, clearBtn.nextSibling);

    const file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/png,image/*';
    file.hidden = true;
    document.body.appendChild(file);

    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); file.click(); });
    file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (f) insert(f);
    });

    // ───── 붙여넣기 (Ctrl+V) ─────
    document.addEventListener('paste', (e) => {
      if (!drawing()) return;
      if (e.target.closest && e.target.closest('textarea, input')) return;
      const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
      if (!item) return;
      e.preventDefault();
      insert(item.getAsFile());
    });

    // ───── 끌어다 놓기 ─────
    const area = box.querySelector('.cvw') || box;
    const hasFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    area.addEventListener('dragover', (e) => { if (!hasFile(e)) return; e.preventDefault(); box.classList.add('npng-over'); });
    area.addEventListener('dragleave', () => box.classList.remove('npng-over'));
    area.addEventListener('drop', (e) => {
      box.classList.remove('npng-over');
      const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
      if (!f) return;
      e.preventDefault(); e.stopPropagation();
      insert(f);
    }, true);

    // ───── 캔버스에 그리기 ─────
    async function insert(blob) {
      if (!drawing()) return toast('그림 요청 화면에서만 넣을 수 있어요');
      let bmp;
      try { bmp = await createImageBitmap(blob); }
      catch (_) { return toast('이미지를 불러오지 못했어요'); }

      // '모두 지우기'를 눌러 되돌리기 기록을 남기고 그림 양 카운터를 초기화 (되돌리기로 이전 그림 복구 가능)
      clearBtn.click();

      // 비율 유지하며 캔버스 안에 맞춤 (가운데 정렬)
      const fit = SIZE - PAD * 2;
      const k = Math.min(fit / bmp.width, fit / bmp.height);
      const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
      const x = Math.round((SIZE - w) / 2), y = Math.round((SIZE - h) / 2);
      cx.save();
      cx.globalAlpha = 1;
      cx.globalCompositeOperation = 'source-over';
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(bmp, x, y, w, h);
      cx.restore();
      bmp.close && bmp.close();

      // 사이트의 '그리는 중' 신호(잠수 경고 방지)를 한 번 보냄
      box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      toast('이미지를 넣었어요 · 되돌리기로 취소');
    }

    let tT;
    function toast(msg) {
      let t = $('npng-toast');
      if (!t) { t = document.createElement('div'); t.id = 'npng-toast'; document.body.appendChild(t); }
      t.textContent = msg;
      t.style.opacity = '1';
      clearTimeout(tT);
      tT = setTimeout(() => { t.style.opacity = '0'; }, 1800);
    }
  });
})();
