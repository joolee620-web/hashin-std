(function (global) {
  'use strict';

  function fmtMm(v) {
    return Math.round(Number(v) || 0).toLocaleString('ko-KR');
  }

  function snapGlyph(kind) {
    if (kind === 'corner' || kind === 'endpoint') return '□';
    if (kind === 'mid') return '◇';
    if (kind === 'ortho') return '┼';
    return '○';
  }

  function init(ctx) {
    if (global.HashinApp && global.HashinApp.dims) return global.HashinApp.dims;
    const world = ctx.world;
    const interact = ctx.interact;
    const showToast = ctx.showToast || function () {};
    if (!world || world.isFallback || !global.HashinDimAuto || !global.HashinDimManual) return null;

    let labelLayer = document.getElementById('dimLabelLayer');
    if (!labelLayer) {
      labelLayer = document.createElement('div');
      labelLayer.id = 'dimLabelLayer';
      labelLayer.className = 'dim-label-layer';
      labelLayer.setAttribute('aria-hidden', 'true');
      (document.getElementById('app') || document.body).appendChild(labelLayer);
    }

    let touchPill = document.getElementById('dimSnapFloat');
    if (!touchPill) {
      touchPill = document.createElement('div');
      touchPill.id = 'dimSnapFloat';
      touchPill.className = 'dim-snap-float';
      touchPill.hidden = true;
      touchPill.setAttribute('aria-hidden', 'true');
      (document.getElementById('app') || document.body).appendChild(touchPill);
    }

    const bar = document.getElementById('dimDraftBar');
    const readout = document.getElementById('dimLiveReadout');
    const undoBtn = document.getElementById('dimUndoBtn');
    const closeBtn = document.getElementById('dimCloseBtn');
    const selHud = document.getElementById('dimSelectHud');
    const selCode = document.getElementById('dimSelCode');
    const selLen = document.getElementById('dimSelLen');
    const selDelBtn = document.getElementById('dimDeleteBtn');
    const selFlipBtn = document.getElementById('dimFlipBtn');
    const selMinusBtn = document.getElementById('dimStepMinusBtn');
    const selPlusBtn = document.getElementById('dimStepPlusBtn');

    function updateTouchPill(info) {
      if (!touchPill) return;
      if (!info) { touchPill.hidden = true; return; }
      const glyph = snapGlyph(info.kind);
      const txt = glyph + ' ' + info.label + (info.distMm !== null ? ' · ' + fmtMm(info.distMm) + 'mm' : '');
      touchPill.textContent = txt;
      touchPill.className = 'dim-snap-float' + (info.ortho ? ' ortho' : (info.snapped ? ' snapped' : ''));
      const px = Math.max(72, Math.min(global.innerWidth - 72, Math.round(info.x)));
      const py = Math.max(56, Math.min(global.innerHeight - 130, Math.round(info.y - 52)));
      touchPill.style.left = px + 'px';
      touchPill.style.top = py + 'px';
      touchPill.hidden = false;
    }

    const autoDim = global.HashinDimAuto.createAutoDimensions(world, labelLayer);
    const manualDim = global.HashinDimManual.createManualDimensions(world, interact, labelLayer, {
      showToast,
      onLiveChange: (txt) => { if (readout) readout.textContent = txt || '시작점 탭'; },
      onTouchPill: updateTouchPill
    });

    // Wire compact snap-mode toggle chip inside #dimDraftBar (전체 -> 중심 -> 외곽)
    let modeBtn = document.getElementById('dimSnapModeBtn');
    const modeLabels = { all: '전체', center: '중심', outer: '외곽' };
    const modeOrder = ['all', 'center', 'outer'];
    if (bar && !modeBtn) {
      modeBtn = document.createElement('button');
      modeBtn.type = 'button';
      modeBtn.id = 'dimSnapModeBtn';
      modeBtn.className = 'wall-bar-btn dim-snap-mode-btn';
      modeBtn.textContent = modeLabels.all;
      modeBtn.setAttribute('aria-label', '스냅 기준 전환');
      bar.insertBefore(modeBtn, readout || bar.firstChild);
    }
    if (modeBtn) {
      modeBtn.addEventListener('click', () => {
        const cur = manualDim.getSnapMode();
        const next = modeOrder[(modeOrder.indexOf(cur) + 1) % modeOrder.length];
        manualDim.setSnapMode(next);
        modeBtn.textContent = modeLabels[next];
        showToast('스냅: ' + modeLabels[next]);
      });
    }

    function syncAll() {
      autoDim.sync();
      manualDim.sync();
    }

    function updateBar(snap) {
      const s = snap || global.HashinState.getSnapshot();
      const show = s.appMode === 'measure' && s.activeTool === 'dim';
      if (bar) bar.hidden = !show;
      if (undoBtn) undoBtn.disabled = !s.canUndo;
      if (!show) manualDim.clearPreview();
      else if (interact) interact.setDraftHandler(manualDim);
    }

    function updateSelectHud(snap) {
      if (!selHud) return;
      const s = snap || global.HashinState.getSnapshot();
      const dm = manualDim.getSelectedDim();
      const show = Boolean(dm) && s.viewMode !== 'elevation';
      selHud.hidden = !show;
      if (!dm || !show) return;
      if (selCode) selCode.textContent = dm.code || 'DM?';
      if (selLen) selLen.textContent = fmtMm(dm.lengthMm || dm.valueMm || 0) + 'mm';
    }

    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        manualDim.clearPreview();
        if (global.HashinState.undo()) showToast('이전 치수 되돌리기');
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        manualDim.clearPreview();
        global.HashinState.setActiveTool('select');
        showToast('선택 도구 활성');
      });
    }
    if (selFlipBtn) selFlipBtn.addEventListener('click', () => {
      const dm = manualDim.getSelectedDim();
      if (dm && manualDim.flipOffset(dm.id)) showToast('치수 방향 반전');
    });
    if (selMinusBtn) selMinusBtn.addEventListener('click', () => {
      const dm = manualDim.getSelectedDim();
      if (dm) manualDim.stepOffset(dm.id, -200);
    });
    if (selPlusBtn) selPlusBtn.addEventListener('click', () => {
      const dm = manualDim.getSelectedDim();
      if (dm) manualDim.stepOffset(dm.id, 200);
    });
    if (selDelBtn) selDelBtn.addEventListener('click', () => manualDim.deleteSelectedDim());

    global.addEventListener('keydown', (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (manualDim.getSelectedDim()) { e.preventDefault(); manualDim.deleteSelectedDim(); }
    });

    if (interact) {
      const prevSelect = function (x, y) {
        const s = global.HashinState.getSnapshot();
        if (s.appMode !== 'measure' || s.activeTool !== 'select') return false;
        if (global.HashinApp && global.HashinApp.openingView) {
          const oid = global.HashinApp.openingView.hitTestOpening(x, y);
          if (oid) { global.HashinState.setSelectedId(oid); return true; }
        }
        if (global.HashinApp && global.HashinApp.columnView) {
          const cid = global.HashinApp.columnView.hitTestColumn(x, y);
          if (cid) { global.HashinState.setSelectedId(cid); return true; }
        }
        if (global.HashinApp && global.HashinApp.beamView) {
          const bid = global.HashinApp.beamView.hitTestBeam(x, y);
          if (bid) { global.HashinState.setSelectedId(bid); return true; }
        }
        return global.HashinApp && global.HashinApp.wallLabels && global.HashinApp.wallLabels.handleSelectTap
          ? global.HashinApp.wallLabels.handleSelectTap(x, y) : false;
      };
      interact.setSelectHandler((x, y) => {
        const s = global.HashinState.getSnapshot();
        if (s.appMode !== 'measure' || s.activeTool !== 'select') return false;
        const did = manualDim.hitTestDim(x, y);
        if (did) { global.HashinState.setSelectedId(did); return true; }
        return prevSelect(x, y);
      });
    }

    global.HashinState.subscribe((snap, reason) => {
      if (reason === 'doc' || reason === 'import' || reason === 'reset' || reason === 'undo' || reason === 'redo' || reason === 'restore' || reason === 'view' || reason === 'selection' || reason === 'ghost') {
        if (reason === 'reset') manualDim.clearPreview();
        syncAll();
        updateBar(snap);
        updateSelectHud(snap);
      }
      if (reason === 'tool' || reason === 'appMode') {
        if (snap.appMode === 'measure' && snap.activeTool === 'dim' && snap.selectedId) {
          global.HashinState.setSelectedId(null);
        }
        updateBar(snap);
        if (interact) interact.syncCursor();
      }
    });

    syncAll();
    updateBar();
    updateSelectHud();

    const api = {
      autoDim,
      manualDim,
      sync: syncAll,
      setVisible: (v) => { autoDim.setVisible(v); manualDim.setVisible(v); }
    };
    if (global.HashinApp) global.HashinApp.dims = api;
    return api;
  }

  global.HashinDimUI = { init };
})(window);
