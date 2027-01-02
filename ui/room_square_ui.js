(function (global) {
  'use strict';

  let modalEl = null;
  let overlayEl = null;
  let pickActive = false;
  let refWallId = null;
  let targetWallId = null;
  let anchorEndOverride = null;
  let rafId = 0;

  function injectStyles() {
    if (document.getElementById('roomSquareStyles')) return;
    const style = document.createElement('style');
    style.id = 'roomSquareStyles';
    style.textContent = [
      '.rsq-rail-sep{width:22px;height:1px;margin:2px auto;background:rgba(148,163,184,.28);flex-shrink:0;}',
      '.rsq-rail-btn{color:#7dd3fc;}',
      '.rsq-rail-btn.is-open{background:rgba(14,116,144,.42);border-color:rgba(56,189,248,.75);color:#e0f2fe;}',
      '.rsq-panel{position:fixed;top:50%;left:60px;z-index:220;width:min(276px,calc(100vw - 72px));max-width:calc(100vw - 72px);pointer-events:auto;}',
      '.rsq-panel[hidden]{display:none;}',
      '.rsq-card{width:100%;padding:12px 12px 11px;border-radius:12px;background:rgba(15,23,42,.95);backdrop-filter:blur(10px);border:1px solid rgba(148,163,184,.36);box-shadow:0 14px 36px rgba(0,0,0,.48);color:#f1f5f9;font-family:inherit;box-sizing:border-box;}',
      '.rsq-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;}',
      '.rsq-title{font-size:13px;font-weight:700;color:#f8fafc;}',
      '.rsq-close{width:24px;height:24px;border-radius:6px;border:1px solid rgba(148,163,184,.28);background:rgba(30,41,59,.8);color:#cbd5e1;font-size:14px;line-height:1;cursor:pointer;}',
      '.rsq-step{padding:8px 9px;border-radius:8px;background:rgba(2,6,23,.55);border:1px solid rgba(148,163,184,.2);font-size:11.5px;line-height:1.45;color:#e2e8f0;margin-bottom:9px;word-break:keep-all;}',
      '.rsq-row-ref{color:#38bdf8;font-weight:600;}',
      '.rsq-row-tgt{color:#fbbf24;font-weight:600;margin-top:2px;}',
      '.rsq-row-hint{color:#94a3b8;font-size:10.5px;margin-top:3px;}',
      '.rsq-row-err{color:#f87171;font-size:11px;font-weight:600;margin-top:3px;}',
      '.rsq-sub-actions{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:7px;}',
      '.rsq-actions{display:grid;grid-template-columns:1fr 1.25fr;gap:6px;}',
      '.rsq-btn{height:29px;padding:0 6px;border-radius:7px;border:1px solid rgba(148,163,184,.32);background:rgba(30,41,59,.85);color:#cbd5e1;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;}',
      '.rsq-btn.primary{color:#f0f9ff;background:rgba(14,116,144,.78);border-color:rgba(56,189,248,.85);font-weight:700;}',
      '.rsq-btn:disabled{opacity:.4;cursor:not-allowed;}',
      '.rsq-overlay{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:12;pointer-events:none;overflow:visible;}',
      '.rsq-overlay[hidden]{display:none;}'
    ].join('');
    document.head.appendChild(style);
  }

  function showToast(msg) {
    if (global.HashinShell && typeof global.HashinShell.showToast === 'function') {
      global.HashinShell.showToast(msg);
    }
  }

  function projectToScreen(xMm, yMm, zMm) {
    const world = global.HashinApp && global.HashinApp.world;
    if (!world || world.isFallback || !world.getActiveCamera || !global.THREE) return null;
    const cam = world.getActiveCamera();
    const dom = world.renderer && world.renderer.domElement;
    if (!cam || !dom) return null;
    const rect = dom.getBoundingClientRect();
    const v = new global.THREE.Vector3(xMm, yMm, zMm || 0).project(cam);
    if (v.z > 1) return null;
    return { x: rect.left + (v.x * 0.5 + 0.5) * rect.width, y: rect.top + (-v.y * 0.5 + 0.5) * rect.height };
  }

  function ensureOverlay() {
    if (overlayEl) return overlayEl;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.id = 'rsqOverlay';
    svg.setAttribute('class', 'rsq-overlay');
    svg.setAttribute('hidden', '');
    document.body.appendChild(svg);
    overlayEl = svg;
    return svg;
  }

  function renderHighlightOverlay() {
    const svg = ensureOverlay();
    const vw = global.innerWidth || 0;
    const vh = global.innerHeight || 0;
    if (vw > 0 && vh > 0) {
      svg.setAttribute('width', String(vw));
      svg.setAttribute('height', String(vh));
      svg.setAttribute('viewBox', '0 0 ' + vw + ' ' + vh);
    }
    if (!pickActive || (!refWallId && !targetWallId)) {
      svg.setAttribute('hidden', '');
      svg.innerHTML = '';
      return;
    }
    const snap = global.HashinState && global.HashinState.getSnapshot();
    const walls = (snap && snap.doc && Array.isArray(snap.doc.walls)) ? snap.doc.walls : [];
    const lines = [];
    const pairs = [
      { id: refWallId, color: '#38bdf8', label: '기준' },
      { id: targetWallId, color: '#fbbf24', label: '대상' }
    ];
    for (const item of pairs) {
      if (!item.id) continue;
      const w = walls.find((x) => x && x.id === item.id);
      if (!w || !w.p1 || !w.p2) continue;
      const a = projectToScreen(w.p1.x, w.p1.y, 0);
      const b = projectToScreen(w.p2.x, w.p2.y, 0);
      if (!a || !b) continue;
      lines.push(
        '<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '" stroke="' + item.color + '" stroke-width="5" stroke-linecap="round" stroke-opacity="0.85"/>'
      );
    }
    if (refWallId && targetWallId && global.HashinRoomSquare) {
      const prev = global.HashinRoomSquare.previewTwoWallAlign(snap.doc, refWallId, targetWallId, anchorEndOverride);
      if (prev && prev.ok) {
        const ap = projectToScreen(prev.anchorPt.x, prev.anchorPt.y, 0);
        const np = projectToScreen(prev.newMovingPt.x, prev.newMovingPt.y, 0);
        if (ap) lines.push('<circle cx="' + ap.x.toFixed(1) + '" cy="' + ap.y.toFixed(1) + '" r="6" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>');
        if (np) lines.push('<circle cx="' + np.x.toFixed(1) + '" cy="' + np.y.toFixed(1) + '" r="5" fill="#fbbf24" fill-opacity="0.9"/>');
      }
    }
    svg.innerHTML = lines.join('');
    svg.removeAttribute('hidden');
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
    const left = anchorRect ? Math.max(54, Math.round(anchorRect.right + 8)) : 60;
    const panelW = Math.min(276, Math.max(200, global.innerWidth - left - pad));
    modalEl.style.left = left + 'px';
    modalEl.style.width = panelW + 'px';
    modalEl.style.maxWidth = panelW + 'px';
    const ph = modalEl.offsetHeight || 190;
    const desiredTop = anchorRect ? Math.round(anchorRect.top - ph * 0.5 + anchorRect.height * 0.5) : 160;
    const maxTop = Math.max(56, global.innerHeight - ph - pad);
    modalEl.style.top = Math.max(56, Math.min(maxTop, desiredTop)) + 'px';
  }

  function renderPanel() {
    if (!modalEl || !global.HashinState) return;
    const snap = global.HashinState.getSnapshot();
    const walls = (snap.doc && Array.isArray(snap.doc.walls)) ? snap.doc.walls : [];
    const stepEl = modalEl.querySelector('#rsqStepBox');
    const swapBtn = modalEl.querySelector('#rsqSwapBtn');
    const resetBtn = modalEl.querySelector('#rsqResetBtn');
    const applyBtn = modalEl.querySelector('#rsqApplyBtn');

    if (!refWallId) {
      stepEl.innerHTML = '<div class="rsq-row-ref">1. 기준 벽을 눌러줘</div><div class="rsq-row-hint">맞출 길이의 기준이 되는 벽 선택</div>';
      swapBtn.disabled = true;
      resetBtn.disabled = true;
      applyBtn.disabled = true;
    } else if (!targetWallId) {
      const rw = walls.find((w) => w && w.id === refWallId);
      const rLen = rw ? Math.round(Math.hypot(rw.p2.x - rw.p1.x, rw.p2.y - rw.p1.y)) : 0;
      stepEl.innerHTML =
        '<div class="rsq-row-ref">기준 ' + (rw ? (rw.code || 'W?') : '') + ' · ' + rLen.toLocaleString('ko-KR') + 'mm</div>' +
        '<div class="rsq-row-tgt">2. 맞출 벽을 눌러줘</div>' +
        '<div class="rsq-row-hint">마주보는 벽을 탭해서 선택</div>';
      swapBtn.disabled = true;
      resetBtn.disabled = false;
      applyBtn.disabled = true;
    } else {
      const prev = global.HashinRoomSquare.previewTwoWallAlign(snap.doc, refWallId, targetWallId, anchorEndOverride);
      swapBtn.disabled = !prev.anchorEnd;
      resetBtn.disabled = false;
      if (prev.ok) {
        const sign = prev.delta > 0 ? '+' : '';
        stepEl.innerHTML =
          '<div class="rsq-row-ref">기준 ' + prev.refCode + ' · ' + prev.refLen.toLocaleString('ko-KR') + 'mm</div>' +
          '<div class="rsq-row-tgt">대상 ' + prev.targetCode + ' · ' + prev.oldLen.toLocaleString('ko-KR') + ' → ' + prev.newLen.toLocaleString('ko-KR') + 'mm (' + sign + prev.delta + 'mm)</div>' +
          '<div class="rsq-row-hint">' + prev.anchorLabel + '</div>';
        applyBtn.disabled = false;
      } else {
        stepEl.innerHTML =
          '<div class="rsq-row-err">' + (prev.error || '정렬할 수 없어') + '</div>' +
          '<div class="rsq-row-hint">다른 벽을 선택하거나 취소해줘</div>';
        applyBtn.disabled = true;
      }
    }

    if (!modalEl.hidden) positionPanelBesideRail();
    renderHighlightOverlay();
  }

  function stopOverlayLoop() {
    if (rafId) { global.cancelAnimationFrame(rafId); rafId = 0; }
  }

  function startOverlayLoop() {
    if (rafId) return;
    function tick() {
      if (!pickActive) { rafId = 0; return; }
      renderHighlightOverlay();
      rafId = global.requestAnimationFrame(tick);
    }
    rafId = global.requestAnimationFrame(tick);
  }

  function closeModal() {
    stopOverlayLoop();
    pickActive = false;
    refWallId = null;
    targetWallId = null;
    anchorEndOverride = null;
    if (modalEl) modalEl.hidden = true;
    renderHighlightOverlay();
    syncRailBtnState();
  }

  function handleWallPick(wallId) {
    if (!pickActive || !wallId) return false;
    const snap = global.HashinState.getSnapshot();
    if (!refWallId) {
      refWallId = wallId;
      targetWallId = null;
      anchorEndOverride = null;
      renderPanel();
      return true;
    }
    if (wallId === refWallId) return true;
    const prev = global.HashinRoomSquare.previewTwoWallAlign(snap.doc, refWallId, wallId, null);
    if (!prev.ok && prev.error === '마주보는 벽 2개를 선택해줘') {
      showToast(prev.error);
      return true;
    }
    targetWallId = wallId;
    anchorEndOverride = prev.anchorEnd || null;
    renderPanel();
    return true;
  }

  function pickWallAtClient(clientX, clientY) {
    const world = global.HashinApp && global.HashinApp.world;
    if (!world || world.isFallback || !world.getActiveCamera || !global.THREE) return null;
    const dom = world.renderer && world.renderer.domElement;
    if (!dom) return null;
    const rect = dom.getBoundingClientRect();
    const ndc = new global.THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new global.THREE.Raycaster();
    rc.setFromCamera(ndc, world.getActiveCamera());
    const group = world.entityGroup || world.wallGroup;
    if (group) {
      const hits = rc.intersectObjects(group.children, true);
      for (let i = 0; i < hits.length; i += 1) {
        let obj = hits[i].object;
        while (obj) {
          if (obj.userData && obj.userData.type === 'wall' && obj.userData.id && obj.visible) {
            return obj.userData.id;
          }
          obj = obj.parent;
        }
      }
    }
    // Plan-view floor distance fallback (Z-up: floor is Z = 0, world coords are x, y)
    const plane = new global.THREE.Plane(new global.THREE.Vector3(0, 0, 1), 0);
    const pt = new global.THREE.Vector3();
    if (!rc.ray.intersectPlane(plane, pt)) return null;
    const snap = global.HashinState.getSnapshot();
    const walls = (snap.doc && Array.isArray(snap.doc.walls)) ? snap.doc.walls : [];
    let bestId = null, bestDist = 260;
    for (let i = 0; i < walls.length; i += 1) {
      const w = walls[i];
      if (!w || !w.p1 || !w.p2) continue;
      const dx = w.p2.x - w.p1.x, dy = w.p2.y - w.p1.y;
      const l2 = dx * dx + dy * dy;
      if (l2 < 1) continue;
      const t = Math.max(0, Math.min(1, ((pt.x - w.p1.x) * dx + (pt.y - w.p1.y) * dy) / l2));
      const d = Math.hypot(pt.x - (w.p1.x + t * dx), pt.y - (w.p1.y + t * dy));
      if (d < bestDist) { bestDist = d; bestId = w.id; }
    }
    return bestId;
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
      '    <span class="rsq-title">방 정렬 (기준 → 대상)</span>',
      '    <button type="button" id="rsqCloseBtn" class="rsq-close" aria-label="닫기">×</button>',
      '  </div>',
      '  <div id="rsqStepBox" class="rsq-step"></div>',
      '  <div class="rsq-sub-actions">',
      '    <button type="button" id="rsqSwapBtn" class="rsq-btn" disabled>고정 끝 전환</button>',
      '    <button type="button" id="rsqResetBtn" class="rsq-btn" disabled>다시 선택</button>',
      '  </div>',
      '  <div class="rsq-actions">',
      '    <button type="button" id="rsqCancelBtn" class="rsq-btn">취소</button>',
      '    <button type="button" id="rsqApplyBtn" class="rsq-btn primary" disabled>적용</button>',
      '  </div>',
      '</div>'
    ].join('');

    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.querySelector('#rsqCloseBtn').addEventListener('click', closeModal);
    el.querySelector('#rsqCancelBtn').addEventListener('click', closeModal);
    el.querySelector('#rsqResetBtn').addEventListener('click', () => {
      refWallId = null; targetWallId = null; anchorEndOverride = null; renderPanel();
    });
    el.querySelector('#rsqSwapBtn').addEventListener('click', () => {
      if (!refWallId || !targetWallId) return;
      anchorEndOverride = anchorEndOverride === 'p1' ? 'p2' : 'p1';
      renderPanel();
    });
    el.querySelector('#rsqApplyBtn').addEventListener('click', () => {
      if (!refWallId || !targetWallId || !global.HashinRoomSquare) return;
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      const res = global.HashinRoomSquare.applyTwoWallAlign(nextDoc, refWallId, targetWallId, anchorEndOverride);
      if (!res.ok) { showToast(res.error || '정렬할 수 없어'); return; }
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
    pickActive = true;
    refWallId = null;
    targetWallId = null;
    anchorEndOverride = null;
    if (global.HashinState && global.HashinState.setSelectedId) {
      global.HashinState.setSelectedId(null);
    }
    const el = ensureModal();
    el.hidden = false;
    renderPanel();
    positionPanelBesideRail();
    syncRailBtnState();
    startOverlayLoop();
  }

  function ensureRailButton() {
    const rail = document.getElementById('toolRail');
    if (!rail) return;
    const snap = global.HashinState && global.HashinState.getSnapshot ? global.HashinState.getSnapshot() : null;
    const isMeasure = !snap || !snap.appMode || snap.appMode === 'measure';
    const sep = rail.querySelector('#rsqRailSep');
    const btn = rail.querySelector('#btnRoomSquareRail');
    if (!isMeasure) {
      if (sep) sep.remove();
      if (btn) btn.remove();
      closeModal();
      return;
    }
    if (btn) { syncRailBtnState(); return; }
    injectStyles();
    const s = document.createElement('div');
    s.id = 'rsqRailSep';
    s.className = 'rsq-rail-sep';
    s.setAttribute('role', 'separator');
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'btnRoomSquareRail';
    b.className = 'rail-btn rsq-rail-btn';
    b.title = '방 정렬';
    b.setAttribute('aria-label', '방 정렬');
    b.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M5 5h14v14H5z"/><path d="M5 10h5V5"/></svg>';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (modalEl && !modalEl.hidden) closeModal();
      else openModal();
    });
    rail.appendChild(s);
    rail.appendChild(b);
    syncRailBtnState();
  }

  function init() {
    injectStyles();
    ensureRailButton();
    let downPt = null;
    let suppressNextClick = false;
    function isInsideUi(target) {
      if (!target || !target.closest) return false;
      return Boolean(target.closest('#roomSquareModal, #toolRail, #appMenu, .top-bar, .hud-bar, #wallDimEditor, #hideContextMenu, button'));
    }
    function getBadgeWallId(target) {
      if (!target || !target.closest) return null;
      const badge = target.closest('.wall-code-badge, .wall-label-badge, [data-wall-id]');
      return badge ? (badge.dataset.wallId || badge.getAttribute('data-wall-id') || null) : null;
    }
    document.addEventListener('pointerdown', (e) => {
      if (!pickActive) { downPt = null; return; }
      if (isInsideUi(e.target)) { downPt = null; return; }
      downPt = { x: e.clientX, y: e.clientY, badgeWallId: getBadgeWallId(e.target) };
    }, true);
    document.addEventListener('pointerup', (e) => {
      if (!pickActive) { downPt = null; return; }
      if (isInsideUi(e.target)) { downPt = null; return; }
      const move = downPt ? Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) : 0;
      const badgeId = (downPt && downPt.badgeWallId) || getBadgeWallId(e.target);
      downPt = null;
      if (move > 10) return;
      const wid = badgeId || pickWallAtClient(e.clientX, e.clientY);
      if (wid) {
        suppressNextClick = true;
        global.setTimeout(() => { suppressNextClick = false; }, 180);
        const world = global.HashinApp && global.HashinApp.world;
        const dom = world && world.renderer && world.renderer.domElement;
        if (dom && e.target === dom) {
          try {
            dom.dispatchEvent(new PointerEvent('pointercancel', {
              pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY,
              pointerType: e.pointerType || 'touch', bubbles: false, cancelable: false
            }));
          } catch (_) {}
          try { if (dom.releasePointerCapture) dom.releasePointerCapture(e.pointerId); } catch (_) {}
        }
        e.stopPropagation();
        e.preventDefault();
        handleWallPick(wid);
      }
    }, true);
    document.addEventListener('click', (e) => {
      if (!pickActive) return;
      if (isInsideUi(e.target)) return;
      if (suppressNextClick) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      const wid = getBadgeWallId(e.target) || pickWallAtClient(e.clientX, e.clientY);
      if (wid) {
        e.stopPropagation();
        e.preventDefault();
        handleWallPick(wid);
      }
    }, true);
    if (global.HashinState && global.HashinState.subscribe) {
      global.HashinState.subscribe((snap, reason) => {
        if (reason === 'appMode') ensureRailButton();
        if (pickActive && (reason === 'tool' || reason === 'reset')) { closeModal(); return; }
        if (pickActive && reason === 'selection' && snap.selectedId) {
          global.setTimeout(() => {
            if (pickActive && global.HashinState.getSnapshot().selectedId) {
              global.HashinState.setSelectedId(null);
            }
          }, 0);
        }
        if (pickActive && reason === 'doc') renderPanel();
      });
    }
    const rail = document.getElementById('toolRail');
    if (rail && typeof MutationObserver === 'function') {
      new MutationObserver(() => {
        if (!rail.querySelector('#btnRoomSquareRail')) ensureRailButton();
      }).observe(rail, { childList: true });
    }
    global.addEventListener('resize', () => {
      if (modalEl && !modalEl.hidden) positionPanelBesideRail();
      renderHighlightOverlay();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modalEl && !modalEl.hidden) closeModal();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

  global.HashinRoomSquareUI = {
    openModal,
    closeModal,
    pickWall: handleWallPick,
    isPicking: () => pickActive,
    swapAnchor: () => {
      if (!refWallId || !targetWallId) return;
      anchorEndOverride = anchorEndOverride === 'p1' ? 'p2' : 'p1';
      renderPanel();
    },
    renderPanel
  };
})(window);
