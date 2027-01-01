(function (global) {
  'use strict';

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

    const bar = document.getElementById('dimDraftBar');
    const readout = document.getElementById('dimLiveReadout');
    const undoBtn = document.getElementById('dimUndoBtn');
    const closeBtn = document.getElementById('dimCloseBtn');
    const selHud = document.getElementById('dimSelectHud');
    const selCode = document.getElementById('dimSelCode');
    const selLen = document.getElementById('dimSelLen');
    const selDelBtn = document.getElementById('dimDeleteBtn');

    const autoDim = global.HashinDimAuto.createAutoDimensions(world, labelLayer);
    const manualDim = global.HashinDimManual.createManualDimensions(world, interact, labelLayer, {
      showToast,
      onLiveChange: (txt) => { if (readout) readout.textContent = txt || '시작점 탭'; }
    });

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
      if (selLen) selLen.textContent = Math.round(dm.lengthMm || dm.valueMm || 0).toLocaleString('ko-KR') + 'mm';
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
    if (selDelBtn) selDelBtn.addEventListener('click', () => manualDim.deleteSelectedDim());

    global.addEventListener('keydown', (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (manualDim.getSelectedDim()) { e.preventDefault(); manualDim.deleteSelectedDim(); }
    });

    // Chain selectHandler cleanly so tapping a manual dim selects it first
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
