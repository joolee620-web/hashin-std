(function (global) {
  'use strict';

  function fmtMm(n) {
    return Math.round(Number(n) || 0).toLocaleString('en-US');
  }

  function bindBeamUI(ctx) {
    const beamDrafter = ctx.beamDrafter;
    const beamView = ctx.beamView;
    const onSubModeChange = ctx.onSubModeChange || function () {};
    const showToast = ctx.showToast || function () {};

    let subMode = 'column'; // 'column' | 'beam'

    const modeColBtn = document.getElementById('structModeColBtn');
    const modeBeamBtn = document.getElementById('structModeBeamBtn');
    const colControls = document.getElementById('colControlsGroup');
    const beamControls = document.getElementById('beamControlsGroup');

    const widthBtn = document.getElementById('beamWidthBtn');
    const widthPop = document.getElementById('beamWidthPopover');
    const widthInput = document.getElementById('beamWidthInput');

    const depthBtn = document.getElementById('beamDepthBtn');
    const depthPop = document.getElementById('beamDepthPopover');
    const depthInput = document.getElementById('beamDepthInput');

    const bottomInfo = document.getElementById('beamBottomInfo');

    const selHud = document.getElementById('beamSelectHud');
    const selCode = document.getElementById('beamSelCode');
    const selDim = document.getElementById('beamSelDim');
    const selDelBtn = document.getElementById('beamDeleteBtn');

    function closePopovers() {
      if (widthPop) widthPop.hidden = true;
      if (widthBtn) widthBtn.setAttribute('aria-expanded', 'false');
      if (depthPop) depthPop.hidden = true;
      if (depthBtn) depthBtn.setAttribute('aria-expanded', 'false');
    }

    function syncDimsUI() {
      const dims = beamDrafter ? beamDrafter.getDims() : { widthMm: 200, depthMm: 400, ceilingMm: 2400, bottomMm: 2000 };
      if (widthBtn) widthBtn.textContent = '폭 ' + dims.widthMm;
      if (widthInput && document.activeElement !== widthInput) widthInput.value = String(dims.widthMm);
      if (widthPop) {
        widthPop.querySelectorAll('.beam-w-preset').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.val) === Number(dims.widthMm));
        });
      }
      if (depthBtn) depthBtn.textContent = '춤 ' + dims.depthMm;
      if (depthInput && document.activeElement !== depthInput) depthInput.value = String(dims.depthMm);
      if (depthPop) {
        depthPop.querySelectorAll('.beam-d-preset').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.val) === Number(dims.depthMm));
        });
      }
      if (bottomInfo) bottomInfo.textContent = '하단 ' + fmtMm(dims.bottomMm);
    }

    function setSubMode(next) {
      subMode = next === 'beam' ? 'beam' : 'column';
      if (modeColBtn) {
        modeColBtn.classList.toggle('active', subMode === 'column');
        modeColBtn.setAttribute('aria-pressed', subMode === 'column' ? 'true' : 'false');
      }
      if (modeBeamBtn) {
        modeBeamBtn.classList.toggle('active', subMode === 'beam');
        modeBeamBtn.setAttribute('aria-pressed', subMode === 'beam' ? 'true' : 'false');
      }
      if (colControls) colControls.hidden = subMode !== 'column';
      if (beamControls) beamControls.hidden = subMode !== 'beam';
      closePopovers();
      if (beamDrafter) beamDrafter.setSubModeEnabled(subMode === 'beam');
      syncDimsUI();
      onSubModeChange(subMode);
    }

    function updateSelectHud(snapshot) {
      if (!selHud) return;
      const s = snapshot || global.HashinState.getSnapshot();
      const bm = beamView ? beamView.getSelectedBeam() : null;
      const show = Boolean(bm) && s.viewMode !== 'elevation';
      selHud.hidden = !show;
      if (!bm || !show) return;
      const ceil = Number(bm.ceilingMm) || 2400;
      const bot = Math.max(0, ceil - (Number(bm.depthMm) || 400));
      if (selCode) selCode.textContent = bm.code || 'B?';
      if (selDim) selDim.textContent = Math.round(bm.widthMm) + '×' + Math.round(bm.depthMm) + ' (하단 ' + fmtMm(bot) + ')';
    }

    if (modeColBtn) {
      modeColBtn.addEventListener('click', () => {
        setSubMode('column');
        showToast('기둥 배치 · 코너/벽면 스냅 또는 바닥 탭');
      });
    }
    if (modeBeamBtn) {
      modeBeamBtn.addEventListener('click', () => {
        setSubMode('beam');
        showToast('보 작도 · 시작점 → 끝점 2점 탭');
      });
    }

    function bindPopover(btn, pop, presetSel, inputEl, setter, label) {
      if (btn && pop) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const wasOpen = !pop.hidden;
          closePopovers();
          if (!wasOpen) {
            pop.hidden = false;
            btn.setAttribute('aria-expanded', 'true');
          }
        });
        pop.addEventListener('click', (e) => e.stopPropagation());
        pop.querySelectorAll(presetSel).forEach((b) => {
          b.addEventListener('click', () => {
            const v = Number(b.dataset.val);
            setter(v);
            syncDimsUI();
            closePopovers();
            showToast(label + ' ' + v + ' mm');
          });
        });
      }
      if (inputEl && global.HashinInputCad) {
        global.HashinInputCad.bindTwoTapMmInput(inputEl, {
          min: 50,
          max: 2000,
          onCommit: (mm) => {
            setter(mm);
            syncDimsUI();
            showToast(label + ' ' + mm + ' mm');
          }
        });
      }
    }

    bindPopover(widthBtn, widthPop, '.beam-w-preset', widthInput, (v) => beamDrafter && beamDrafter.setWidthMm(v), '보 폭');
    bindPopover(depthBtn, depthPop, '.beam-d-preset', depthInput, (v) => beamDrafter && beamDrafter.setDepthMm(v), '보 춤');

    document.addEventListener('click', closePopovers);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closePopovers();
    });

    if (selDelBtn) {
      selDelBtn.addEventListener('click', () => {
        if (beamView) beamView.deleteSelectedBeam();
      });
    }

    setSubMode('column');

    return {
      getSubMode: () => subMode,
      setSubMode: setSubMode,
      syncDimsUI: syncDimsUI,
      updateSelectHud: updateSelectHud,
      closePopovers: closePopovers
    };
  }

  global.HashinBeamUI = { bindBeamUI: bindBeamUI };
})(window);
