(function (global) {
  'use strict';

  function init(ctx) {
    const world = ctx.world;
    const interact = ctx.interact;
    const showToast = ctx.showToast || function () {};
    if (!world || world.isFallback || !global.HashinOpeningView || !global.HashinOpeningDraft) return null;

    const openingView = global.HashinOpeningView.createOpeningView(world);
    const openingDrafter = global.HashinOpeningDraft.createOpeningDrafter(world, interact, { showToast });

    const bar = document.getElementById('openingDraftBar');
    const doorBtn = document.getElementById('opModeDoorBtn');
    const winBtn = document.getElementById('opModeWinBtn');
    const wBtn = document.getElementById('opWidthBtn');
    const wPop = document.getElementById('opWidthPopover');
    const wPresets = document.getElementById('opWidthPresets');
    const wInput = document.getElementById('opWidthInput');
    const hBtn = document.getElementById('opHeightBtn');
    const hPop = document.getElementById('opHeightPopover');
    const hInput = document.getElementById('opHeightInput');
    const sBtn = document.getElementById('opSillBtn');
    const sPop = document.getElementById('opSillPopover');
    const sInput = document.getElementById('opSillInput');
    const undoBtn = document.getElementById('opUndoBtn');
    const closeBtn = document.getElementById('opCloseBtn');

    const selHud = document.getElementById('openingSelectHud');
    const selCode = document.getElementById('opSelCode');
    const selDim = document.getElementById('opSelDim');
    const flipHingeBtn = document.getElementById('opFlipHingeBtn');
    const flipSwingBtn = document.getElementById('opFlipSwingBtn');
    const selDelBtn = document.getElementById('opDeleteBtn');

    function closePops() {
      [wPop, hPop, sPop].forEach((p) => { if (p) p.hidden = true; });
      [wBtn, hBtn, sBtn].forEach((b) => { if (b) b.setAttribute('aria-expanded', 'false'); });
    }

    function syncDraftUI() {
      const cfg = openingDrafter.getConfig();
      if (doorBtn) {
        doorBtn.classList.toggle('active', cfg.kind === 'door');
        doorBtn.setAttribute('aria-pressed', cfg.kind === 'door' ? 'true' : 'false');
      }
      if (winBtn) {
        winBtn.classList.toggle('active', cfg.kind === 'window');
        winBtn.setAttribute('aria-pressed', cfg.kind === 'window' ? 'true' : 'false');
      }
      if (wBtn) wBtn.textContent = '폭 ' + cfg.widthMm;
      if (wInput && document.activeElement !== wInput) wInput.value = String(cfg.widthMm);
      if (hBtn) hBtn.textContent = '높이 ' + cfg.heightMm;
      if (hInput && document.activeElement !== hInput) hInput.value = String(cfg.heightMm);
      if (sBtn) sBtn.textContent = '턱 ' + cfg.sillMm;
      if (sInput && document.activeElement !== sInput) sInput.value = String(cfg.sillMm);

      if (wPresets) {
        const list = cfg.kind === 'door' ? [800, 900, 1000, 1200] : [900, 1200, 1500, 1800];
        wPresets.innerHTML = list.map((v) =>
          '<button type="button" class="col-preset-btn' + (v === cfg.widthMm ? ' active' : '') + '" data-v="' + v + '">' + v + '</button>'
        ).join('');
        wPresets.querySelectorAll('button').forEach((b) => {
          b.addEventListener('click', () => {
            openingDrafter.setWidthMm(Number(b.dataset.v));
            syncDraftUI();
            closePops();
          });
        });
      }
    }

    function updateBar(snap) {
      const s = snap || global.HashinState.getSnapshot();
      const show = s.appMode === 'measure' && s.activeTool === 'opening';
      if (bar) bar.hidden = !show;
      if (undoBtn) undoBtn.disabled = !s.canUndo;
      if (!show) {
        closePops();
        openingDrafter.clearPreview();
      } else if (interact) {
        interact.setDraftHandler(openingDrafter);
      }
    }

    function updateSelectHud(snap) {
      if (!selHud) return;
      const s = snap || global.HashinState.getSnapshot();
      const op = openingView.getSelectedOpening();
      const show = Boolean(op) && s.viewMode !== 'elevation';
      selHud.hidden = !show;
      if (!op || !show) return;
      const isDoor = op.kind !== 'window' && op.type !== 'window';
      if (selCode) selCode.textContent = op.code || (isDoor ? 'D?' : 'WN?');
      if (selDim) selDim.textContent = isDoor
        ? (Math.round(op.widthMm) + '×' + Math.round(op.heightMm))
        : (Math.round(op.widthMm) + '×' + Math.round(op.heightMm) + ' (턱 ' + Math.round(op.sillMm || 0) + ')');
      if (flipHingeBtn) flipHingeBtn.hidden = !isDoor;
      if (flipSwingBtn) flipSwingBtn.hidden = !isDoor;
    }

    if (doorBtn) doorBtn.addEventListener('click', () => { openingDrafter.setKind('door'); syncDraftUI(); showToast('문 배치 · 벽 위 탭'); });
    if (winBtn) winBtn.addEventListener('click', () => { openingDrafter.setKind('window'); syncDraftUI(); showToast('창문 배치 · 벽 위 탭'); });

    function bindPop(btn, pop, inp, min, max, setter) {
      if (btn && pop) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const open = pop.hidden;
          closePops();
          if (open) { pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
        });
        pop.addEventListener('click', (e) => e.stopPropagation());
      }
      if (inp && global.HashinInputCad) {
        global.HashinInputCad.bindTwoTapMmInput(inp, { min, max, onCommit: (mm) => { setter(mm); syncDraftUI(); closePops(); } });
      }
    }
    bindPop(wBtn, wPop, wInput, 200, 5000, (v) => openingDrafter.setWidthMm(v));
    bindPop(hBtn, hPop, hInput, 200, 5000, (v) => openingDrafter.setHeightMm(v));
    bindPop(sBtn, sPop, sInput, 0, 4000, (v) => openingDrafter.setSillMm(v));

    document.addEventListener('click', closePops);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); });

    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        openingDrafter.clearPreview();
        if (global.HashinState.undo()) showToast('이전 개구부 되돌리기');
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        closePops();
        openingDrafter.clearPreview();
        global.HashinState.setActiveTool('select');
        showToast('선택 도구 활성');
      });
    }
    if (flipHingeBtn) flipHingeBtn.addEventListener('click', () => { const op = openingView.getSelectedOpening(); if (op) openingView.flipHinge(op.id); });
    if (flipSwingBtn) flipSwingBtn.addEventListener('click', () => { const op = openingView.getSelectedOpening(); if (op) openingView.flipSwing(op.id); });
    if (selDelBtn) selDelBtn.addEventListener('click', () => openingView.deleteSelectedOpening());

    global.addEventListener('keydown', (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (openingView.getSelectedOpening()) { e.preventDefault(); openingView.deleteSelectedOpening(); }
    });

    // Chain selectHandler cleanly so tapping an opening selects it before walls/columns
    if (interact && global.HashinApp) {
      const prevSelect = function (x, y) {
        const s = global.HashinState.getSnapshot();
        if (s.appMode !== 'measure' || s.activeTool !== 'select') return false;
        if (global.HashinApp.columnView) {
          const cid = global.HashinApp.columnView.hitTestColumn(x, y);
          if (cid) { global.HashinState.setSelectedId(cid); return true; }
        }
        if (global.HashinApp.beamView) {
          const bid = global.HashinApp.beamView.hitTestBeam(x, y);
          if (bid) { global.HashinState.setSelectedId(bid); return true; }
        }
        return global.HashinApp.wallLabels && global.HashinApp.wallLabels.handleSelectTap
          ? global.HashinApp.wallLabels.handleSelectTap(x, y) : false;
      };
      interact.setSelectHandler((x, y) => {
        const s = global.HashinState.getSnapshot();
        if (s.appMode !== 'measure' || s.activeTool !== 'select') return false;
        const oid = openingView.hitTestOpening(x, y);
        if (oid) { global.HashinState.setSelectedId(oid); return true; }
        return prevSelect(x, y);
      });
    }

    global.HashinState.subscribe((snap, reason) => {
      if (reason === 'doc' || reason === 'import' || reason === 'reset' || reason === 'undo' || reason === 'redo' || reason === 'restore' || reason === 'view' || reason === 'selection' || reason === 'ghost') {
        if (reason === 'reset') openingDrafter.clearPreview();
        openingView.sync();
        updateBar(snap);
        updateSelectHud(snap);
      }
      if (reason === 'tool' || reason === 'appMode') {
        updateBar(snap);
        if (interact) interact.syncCursor();
      }
    });

    syncDraftUI();
    openingView.sync();
    updateBar();
    updateSelectHud();

    if (global.HashinApp) {
      global.HashinApp.openingView = openingView;
      global.HashinApp.openingDrafter = openingDrafter;
    }
    return { openingView, openingDrafter };
  }

  global.HashinOpeningUI = { init };
})(window);
