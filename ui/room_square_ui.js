(function (global) {
  'use strict';

  const TOLERANCES = [20, 30, 50, 100];
  let activeTol = 50;
  let modalEl = null;

  function injectStyles() {
    if (document.getElementById('roomSquareStyles')) return;
    const style = document.createElement('style');
    style.id = 'roomSquareStyles';
    style.textContent = [
      '.rsq-rail-sep{width:22px;height:1px;margin:2px auto;background:rgba(148,163,184,.28);flex-shrink:0;}',
      '.rsq-rail-btn{color:#7dd3fc;}',
      '.rsq-rail-btn.is-open{background:rgba(14,116,144,.42);border-color:rgba(56,189,248,.75);color:#e0f2fe;}',
      '.rsq-panel{position:fixed;top:50%;left:62px;z-index:220;width:min(288px,calc(100vw - 74px));max-width:calc(100vw - 74px);pointer-events:auto;}',
      '.rsq-panel[hidden]{display:none;}',
      '.rsq-card{width:100%;padding:12px 12px 11px;border-radius:12px;background:rgba(15,23,42,.95);backdrop-filter:blur(10px);border:1px solid rgba(148,163,184,.36);box-shadow:0 14px 36px rgba(0,0,0,.48);color:#f1f5f9;font-family:inherit;box-sizing:border-box;}',
      '.rsq-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:9px;}',
      '.rsq-title{font-size:13px;font-weight:700;color:#f8fafc;}',
      '.rsq-close{width:24px;height:24px;border-radius:6px;border:1px solid rgba(148,163,184,.28);background:rgba(30,41,59,.8);color:#cbd5e1;font-size:14px;line-height:1;cursor:pointer;}',
      '.rsq-label{font-size:10.5px;color:#94a3b8;margin-bottom:5px;}',
      '.rsq-tols{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-bottom:9px;}',
      '.rsq-tol-btn{height:27px;padding:0 3px;border-radius:6px;border:1px solid rgba(148,163,184,.28);background:rgba(30,41,59,.8);color:#cbd5e1;font-size:10.5px;font-weight:600;font-variant-numeric:tabular-nums;cursor:pointer;white-space:nowrap;}',
      '.rsq-tol-btn.is-active{color:#e0f2fe;background:rgba(14,116,144,.65);border-color:rgba(56,189,248,.85);}',
      '.rsq-summary{padding:8px 9px;border-radius:8px;background:rgba(2,6,23,.55);border:1px solid rgba(148,163,184,.2);font-size:11px;line-height:1.45;color:#e2e8f0;margin-bottom:10px;word-break:keep-all;}',
      '.rsq-line-ok{color:#7dd3fc;font-weight:600;}',
      '.rsq-line-skip{color:#fbbf24;margin-top:3px;font-size:10.5px;}',
      '.rsq-line-dim{color:#94a3b8;margin-top:3px;font-size:10px;}',
      '.rsq-actions{display:grid;grid-template-columns:1fr 1.25fr;gap:6px;}',
      '.rsq-btn{height:30px;border-radius:7px;border:1px solid rgba(148,163,184,.32);background:rgba(30,41,59,.85);color:#cbd5e1;font-size:11.5px;font-weight:600;cursor:pointer;}',
      '.rsq-btn.primary{color:#f0f9ff;background:rgba(14,116,144,.75);border-color:rgba(56,189,248,.85);font-weight:700;}',
      '.rsq-btn:disabled{opacity:.42;cursor:not-allowed;}'
    ].join('');
    document.head.appendChild(style);
  }

  function showToast(msg) {
    if (global.HashinShell && typeof global.HashinShell.showToast === 'function') {
      global.HashinShell.showToast(msg);
    }
  }

  function syncRailBtnState() {
    const btn = document.getElementById('btnRoomSquareRail');
    if (btn) btn.classList.toggle('is-open', Boolean(modalEl && !modalEl.hidden));
  }

  function positionPanelBesideRail() {
    if (!modalEl) return;
    const btn = document.getElementById('btnRoomSquareRail');
    const rail = document.getElementById('toolRail');
    const anchorRect = btn ? btn.getBoundingClientRect() : (rail ? rail.getBoundingClientRect() : null);
    const pad = 10;
    const left = anchorRect ? Math.max(54, Math.round(anchorRect.right + 8)) : 62;
    const panelW = Math.min(288, Math.max(200, global.innerWidth - left - pad));
    modalEl.style.left = left + 'px';
    modalEl.style.width = panelW + 'px';
    modalEl.style.maxWidth = panelW + 'px';

    const ph = modalEl.offsetHeight || 210;
    const desiredTop = anchorRect ? Math.round(anchorRect.top - ph * 0.5 + anchorRect.height * 0.5) : 160;
    const maxTop = Math.max(56, global.innerHeight - ph - pad);
    const top = Math.max(56, Math.min(maxTop, desiredTop));
    modalEl.style.top = top + 'px';
  }

  function closeModal() {
    if (modalEl) modalEl.hidden = true;
    syncRailBtnState();
  }

  function renderPreview() {
    if (!modalEl || !global.HashinRoomSquare || !global.HashinState) return;
    const snap = global.HashinState.getSnapshot();
    const res = global.HashinRoomSquare.analyzeRooms(snap.doc, activeTol);

    modalEl.querySelectorAll('.rsq-tol-btn').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.tol) === activeTol);
    });

    const sumEl = modalEl.querySelector('#rsqSummary');
    const applyBtn = modalEl.querySelector('#rsqApplyBtn');
    if (sumEl) {
      const parts = [];
      if (res.eligible.length > 0) {
        const first = res.eligible[0];
        parts.push('<div class="rsq-line-ok">정렬 가능 ' + res.eligible.length + '개 (예: ' + first.previewText + ')</div>');
      } else {
        parts.push('<div class="rsq-line-ok">정렬 가능 0개</div>');
      }
      parts.push('<div class="' + (res.skipped.length > 0 ? 'rsq-line-skip' : 'rsq-line-dim') + '">제외 ' + res.skipped.length + '개 (기준 초과)</div>');
      if (res.skipped.length > 0) {
        const s0 = res.skipped[0];
        parts.push('<div class="rsq-line-dim">· ' + s0.reason + ' (' + s0.previewText + ')</div>');
      } else if (res.eligible.length === 0 && res.alreadySquare > 0) {
        parts.push('<div class="rsq-line-dim">· 이미 직각 정렬된 방 ' + res.alreadySquare + '개</div>');
      }
      sumEl.innerHTML = parts.join('');
    }
    if (applyBtn) applyBtn.disabled = res.eligible.length === 0;
    if (!modalEl.hidden) positionPanelBesideRail();
  }

  function ensureModal() {
    if (modalEl) return modalEl;
    injectStyles();
    const el = document.createElement('div');
    el.id = 'roomSquareModal';
    el.className = 'rsq-panel';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '방 정렬');
    el.innerHTML = [
      '<div class="rsq-card">',
      '  <div class="rsq-head">',
      '    <span class="rsq-title">방 정렬 (최소 치수 · 90°)</span>',
      '    <button type="button" id="rsqCloseBtn" class="rsq-close" aria-label="닫기">×</button>',
      '  </div>',
      '  <div class="rsq-label">허용 오차 기준</div>',
      '  <div class="rsq-tols">',
      TOLERANCES.map((t) => '<button type="button" class="rsq-tol-btn" data-tol="' + t + '">' + t + 'mm</button>').join(''),
      '  </div>',
      '  <div id="rsqSummary" class="rsq-summary"></div>',
      '  <div class="rsq-actions">',
      '    <button type="button" id="rsqCancelBtn" class="rsq-btn">취소</button>',
      '    <button type="button" id="rsqApplyBtn" class="rsq-btn primary">작은 쪽 정렬</button>',
      '  </div>',
      '</div>'
    ].join('');

    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.querySelector('#rsqCloseBtn').addEventListener('click', closeModal);
    el.querySelector('#rsqCancelBtn').addEventListener('click', closeModal);
    el.querySelectorAll('.rsq-tol-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTol = Number(btn.dataset.tol) || 50;
        renderPreview();
      });
    });
    el.querySelector('#rsqApplyBtn').addEventListener('click', () => {
      if (!global.HashinRoomSquare || !global.HashinState) return;
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      const res = global.HashinRoomSquare.applySquare(nextDoc, activeTol);
      if (!res.ok) {
        showToast(res.message);
        renderPreview();
        return;
      }
      const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
      if (ok) {
        closeModal();
        showToast(res.message);
      }
    });

    document.body.appendChild(el);
    modalEl = el;
    return modalEl;
  }

  function openModal() {
    activeTol = 50;
    const el = ensureModal();
    el.hidden = false;
    renderPreview();
    positionPanelBesideRail();
    syncRailBtnState();
  }

  function toggleModal() {
    if (modalEl && !modalEl.hidden) closeModal();
    else openModal();
  }

  function ensureRailButton() {
    const rail = document.getElementById('toolRail');
    if (!rail) return;
    const snap = global.HashinState && global.HashinState.getSnapshot ? global.HashinState.getSnapshot() : null;
    const isMeasure = !snap || !snap.appMode || snap.appMode === 'measure';
    const existingSep = rail.querySelector('#rsqRailSep');
    const existingBtn = rail.querySelector('#btnRoomSquareRail');

    if (!isMeasure) {
      if (existingSep) existingSep.remove();
      if (existingBtn) existingBtn.remove();
      closeModal();
      return;
    }
    if (existingBtn) {
      syncRailBtnState();
      return;
    }
    injectStyles();
    const sep = document.createElement('div');
    sep.id = 'rsqRailSep';
    sep.className = 'rsq-rail-sep';
    sep.setAttribute('role', 'separator');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'btnRoomSquareRail';
    btn.className = 'rail-btn rsq-rail-btn';
    btn.title = '방 정렬';
    btn.setAttribute('aria-label', '방 정렬');
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M5 5h14v14H5z"/><path d="M5 10h5V5"/></svg>';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleModal();
    });

    rail.appendChild(sep);
    rail.appendChild(btn);
    syncRailBtnState();
  }

  function init() {
    injectStyles();
    ensureRailButton();
    if (global.HashinState && global.HashinState.subscribe) {
      global.HashinState.subscribe((snap, reason) => {
        if (reason === 'appMode') ensureRailButton();
        if (modalEl && !modalEl.hidden && reason === 'doc') renderPreview();
      });
    }
    const rail = document.getElementById('toolRail');
    if (rail && typeof MutationObserver === 'function') {
      const obs = new MutationObserver(() => {
        if (!rail.querySelector('#btnRoomSquareRail')) ensureRailButton();
      });
      obs.observe(rail, { childList: true });
    }
    global.addEventListener('resize', () => {
      if (modalEl && !modalEl.hidden) positionPanelBesideRail();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modalEl && !modalEl.hidden) closeModal();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  global.HashinRoomSquareUI = {
    openModal,
    closeModal,
    setTolerance(tol) { activeTol = Number(tol) || 50; renderPreview(); },
    renderPreview
  };
})(window);
