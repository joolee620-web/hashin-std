(function (global) {
  'use strict';

  function bindColumnUI(ctx) {
    const columnDrafter = ctx.columnDrafter;
    const columnView = ctx.columnView;
    const showToast = ctx.showToast || function () {};

    const bar = document.getElementById('columnDraftBar');
    const sizeBtn = document.getElementById('colSizeBtn');
    const sizePop = document.getElementById('colSizePopover');
    const wInput = document.getElementById('colWidthInput');
    const dInput = document.getElementById('colDepthInput');
    const undoBtn = document.getElementById('colUndoBtn');
    const closeBtn = document.getElementById('colCloseBtn');

    const selHud = document.getElementById('colSelectHud');
    const selCode = document.getElementById('colSelCode');
    const selDim = document.getElementById('colSelDim');
    const selDelBtn = document.getElementById('colDeleteBtn');

    function syncSizeUI(w, d) {
      if (sizeBtn) sizeBtn.textContent = w + '×' + d;
      if (wInput && document.activeElement !== wInput) wInput.value = String(w);
      if (dInput && document.activeElement !== dInput) dInput.value = String(d);
      if (sizePop) {
        sizePop.querySelectorAll('.col-preset-btn').forEach((b) => {
          const bw = Number(b.dataset.w);
          const bd = Number(b.dataset.d);
          b.classList.toggle('active', bw === Number(w) && bd === Number(d));
        });
      }
    }

    function updateBar(snapshot) {
      if (!bar) return;
      const s = snapshot || global.HashinState.getSnapshot();
      const show = s.appMode === 'measure' && s.activeTool === 'column';
      bar.hidden = !show;
      if (!show && sizePop) sizePop.hidden = true;
      if (!show && columnDrafter) columnDrafter.clearPreview();
      if (undoBtn) undoBtn.disabled = !s.canUndo;
    }

    function updateSelectHud(snapshot) {
      if (!selHud) return;
      const s = snapshot || global.HashinState.getSnapshot();
      const col = columnView ? columnView.getSelectedColumn() : null;
      const show = Boolean(col) && s.viewMode !== 'elevation';
      selHud.hidden = !show;
      if (!col || !show) return;
      if (selCode) selCode.textContent = col.code || 'C?';
      if (selDim) selDim.textContent = Math.round(col.widthMm) + '×' + Math.round(col.depthMm);
    }

    const initSize = columnDrafter ? columnDrafter.getSizeMm() : { widthMm: 400, depthMm: 400 };
    syncSizeUI(initSize.widthMm, initSize.depthMm);

    if (sizeBtn && sizePop) {
      sizeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = sizePop.hidden;
        sizePop.hidden = !open;
        sizeBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      sizePop.addEventListener('click', (e) => e.stopPropagation());
      document.addEventListener('click', () => {
        if (!sizePop.hidden) {
          sizePop.hidden = true;
          sizeBtn.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !sizePop.hidden) {
          e.preventDefault();
          sizePop.hidden = true;
          sizeBtn.setAttribute('aria-expanded', 'false');
        }
      });
      sizePop.querySelectorAll('.col-preset-btn').forEach((b) => {
        b.addEventListener('click', () => {
          const w = Number(b.dataset.w) || 400;
          const d = Number(b.dataset.d) || w;
          const res = columnDrafter ? columnDrafter.setSizeMm(w, d) : { widthMm: w, depthMm: d };
          syncSizeUI(res.widthMm, res.depthMm);
          sizePop.hidden = true;
          sizeBtn.setAttribute('aria-expanded', 'false');
          showToast('기둥 크기: ' + res.widthMm + '×' + res.depthMm + ' mm');
        });
      });
    }

    if (wInput && global.HashinInputCad) {
      global.HashinInputCad.bindTwoTapMmInput(wInput, {
        min: 50, max: 3000,
        onCommit: (mm) => {
          const cur = columnDrafter ? columnDrafter.getSizeMm() : { widthMm: 400, depthMm: 400 };
          const res = columnDrafter ? columnDrafter.setSizeMm(mm, cur.depthMm) : { widthMm: mm, depthMm: cur.depthMm };
          syncSizeUI(res.widthMm, res.depthMm);
          showToast('기둥 크기: ' + res.widthMm + '×' + res.depthMm + ' mm');
        }
      });
    }
    if (dInput && global.HashinInputCad) {
      global.HashinInputCad.bindTwoTapMmInput(dInput, {
        min: 50, max: 3000,
        onCommit: (mm) => {
          const cur = columnDrafter ? columnDrafter.getSizeMm() : { widthMm: 400, depthMm: 400 };
          const res = columnDrafter ? columnDrafter.setSizeMm(cur.widthMm, mm) : { widthMm: cur.widthMm, depthMm: mm };
          syncSizeUI(res.widthMm, res.depthMm);
          showToast('기둥 크기: ' + res.widthMm + '×' + res.depthMm + ' mm');
        }
      });
    }

    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        if (global.HashinState.undo()) {
          if (columnDrafter) columnDrafter.clearPreview();
          if (global.HashinApp && global.HashinApp.beamDrafter) global.HashinApp.beamDrafter.endChain();
          const isBeam = global.HashinApp && global.HashinApp.beamUI && global.HashinApp.beamUI.getSubMode() === 'beam';
          showToast(isBeam ? '이전 보 되돌리기' : '이전 기둥 되돌리기');
        }
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        if (sizePop) sizePop.hidden = true;
        if (columnDrafter) columnDrafter.clearPreview();
        if (global.HashinApp && global.HashinApp.beamDrafter) global.HashinApp.beamDrafter.endChain();
        global.HashinState.setActiveTool('select');
        showToast('선택 도구 활성');
      });
    }
    if (selDelBtn) {
      selDelBtn.addEventListener('click', () => {
        if (columnView) columnView.deleteSelectedColumn();
      });
    }

    return {
      updateBar: updateBar,
      updateSelectHud: updateSelectHud,
      syncSizeUI: syncSizeUI
    };
  }

  global.HashinColumnUI = { bindColumnUI: bindColumnUI };
})(window);
