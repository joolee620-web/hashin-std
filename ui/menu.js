(function (global) {
  'use strict';

  function updateToggleBadge(id, isOn) {
    const badge = document.getElementById(id);
    if (!badge) return;
    badge.textContent = isOn ? 'ON' : 'OFF';
    badge.className = 'menu-badge' + (isOn ? ' on' : '');
  }

  function requestFsSafe() {
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el && typeof el.requestFullscreen === 'function') {
        const p = el.requestFullscreen();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (err) {}
  }

  function exitFsSafe() {
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        const p = document.exitFullscreen();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (err) {}
  }

  function initMenu(ctx) {
    const toggleBtn = document.getElementById('menuToggleBtn');
    const drawer = document.getElementById('appMenu');
    const btnBle = document.getElementById('btnBleConnect');
    const btnGrid = document.getElementById('btnGridToggle');
    const btnCenter = document.getElementById('btnCenterlineToggle');
    const btnDims = document.getElementById('btnDimsToggle');
    const btnFs = document.getElementById('btnFullscreenToggle');
    const btnImport = document.getElementById('btnJsonImport');
    const btnExport = document.getElementById('btnJsonExport');
    const btnFit = document.getElementById('btnCameraFit');
    const btnHardReload = document.getElementById('btnHardReload');
    const btnReset = document.getElementById('btnResetAll');
    const fileInput = document.getElementById('jsonFileInput');

    if (!toggleBtn || !drawer) return null;

    let gridVisible = global.HashinStorage.loadGridVisible();
    let centerVisible = global.HashinStorage.loadCenterlineVisible();
    let dimsVisible = global.HashinStorage.loadDimsVisible ? global.HashinStorage.loadDimsVisible() : true;
    let fsEnabled = global.HashinStorage.loadFullscreenPref();
    updateToggleBadge('gridToggleBadge', gridVisible);
    updateToggleBadge('centerlineToggleBadge', centerVisible);
    updateToggleBadge('dimsToggleBadge', dimsVisible);
    updateToggleBadge('fullscreenToggleBadge', fsEnabled);

    if (fsEnabled && !document.fullscreenElement) {
      document.addEventListener('pointerdown', () => {
        if (global.HashinStorage.loadFullscreenPref() && !document.fullscreenElement) {
          requestFsSafe();
        }
      }, { once: true, capture: true });
    }

    function setOpen(open) {
      const next = Boolean(open);
      drawer.hidden = !next;
      toggleBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
      global.HashinState.setMenuOpen(next);
    }

    toggleBtn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(drawer.hidden); });
    drawer.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', () => { if (!drawer.hidden) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !drawer.hidden) setOpen(false); });

    if (btnBle) {
      btnBle.addEventListener('click', () => {
        if (typeof global.connectBoschBle === 'function') {
          global.connectBoschBle();
        } else {
          ctx.showToast('BLE 모듈을 불러오지 못했습니다.');
        }
      });
    }

    if (btnGrid) {
      btnGrid.addEventListener('click', () => {
        gridVisible = !gridVisible;
        global.HashinStorage.saveGridVisible(gridVisible);
        if (ctx.world && typeof ctx.world.setGridVisible === 'function') {
          ctx.world.setGridVisible(gridVisible);
        }
        updateToggleBadge('gridToggleBadge', gridVisible);
        ctx.showToast(gridVisible ? '그리드 표시 ON' : '그리드 표시 OFF');
      });
    }

    if (btnCenter) {
      btnCenter.addEventListener('click', () => {
        centerVisible = !centerVisible;
        global.HashinStorage.saveCenterlineVisible(centerVisible);
        updateToggleBadge('centerlineToggleBadge', centerVisible);
        if (ctx.world && !ctx.world.isFallback && global.HashinGeometry) {
          global.HashinGeometry.syncDocument(ctx.world, global.HashinState.getSnapshot().doc);
          if (global.HashinApp && global.HashinApp.wallLabels) global.HashinApp.wallLabels.sync();
          if (global.HashinApp && global.HashinApp.columnView) global.HashinApp.columnView.sync();
          if (global.HashinApp && global.HashinApp.beamView) global.HashinApp.beamView.sync();
        }
        ctx.showToast(centerVisible ? '센터선 표시 ON' : '센터선 표시 OFF');
      });
    }

    if (btnDims) {
      btnDims.addEventListener('click', () => {
        dimsVisible = !dimsVisible;
        if (global.HashinStorage.saveDimsVisible) global.HashinStorage.saveDimsVisible(dimsVisible);
        updateToggleBadge('dimsToggleBadge', dimsVisible);
        if (global.HashinApp && global.HashinApp.dims) global.HashinApp.dims.setVisible(dimsVisible);
        ctx.showToast(dimsVisible ? '치수 표시 ON' : '치수 표시 OFF');
      });
    }

    if (global.HashinDimUI && typeof global.HashinDimUI.init === 'function') {
      queueMicrotask(() => {
        global.HashinDimUI.init(ctx);
      });
    }

    if (btnFs) {
      btnFs.addEventListener('click', () => {
        fsEnabled = !fsEnabled;
        global.HashinStorage.saveFullscreenPref(fsEnabled);
        updateToggleBadge('fullscreenToggleBadge', fsEnabled);
        if (fsEnabled) {
          requestFsSafe();
          ctx.showToast('전체화면 모드 ON');
        } else {
          exitFsSafe();
          ctx.showToast('전체화면 모드 OFF');
        }
      });
    }

    if (btnImport && fileInput) {
      btnImport.addEventListener('click', () => { fileInput.value = ''; fileInput.click(); setOpen(false); });
      fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const parsed = global.HashinStorage.parseJsonText(String(reader.result || ''));
          if (!parsed.valid) {
            ctx.showToast(parsed.errors[0] || '유효하지 않은 JSON 파일입니다.');
            return;
          }
          global.HashinState.setDocument(parsed.document, { reason: 'import' });
          global.HashinStorage.saveDocument(parsed.document);
          ctx.showToast('JSON을 불러왔습니다.');
        };
        reader.onerror = () => ctx.showToast('파일을 읽을 수 없습니다.');
        reader.readAsText(file, 'utf-8');
      });
    }

    if (btnExport) {
      btnExport.addEventListener('click', () => {
        global.HashinStorage.exportJsonFile(global.HashinState.getSnapshot().doc);
        ctx.showToast('JSON 내보내기가 완료되었습니다.');
        setOpen(false);
      });
    }

    if (btnFit) {
      btnFit.addEventListener('click', () => {
        ctx.world.resetCamera();
        ctx.showToast('카메라를 초기화했습니다.');
        setOpen(false);
      });
    }

    if (btnHardReload) {
      btnHardReload.addEventListener('click', async () => {
        ctx.showToast('캐시 비우고 새로고침 중...');
        setOpen(false);
        try {
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((r) => r.unregister()));
          }
          if (global.caches && typeof global.caches.keys === 'function') {
            const keys = await global.caches.keys();
            await Promise.all(keys.map((k) => global.caches.delete(k)));
          }
        } catch (err) {}
        global.location.replace(global.location.origin + global.location.pathname + '?r=' + Date.now());
      });
    }

    if (btnReset) {
      btnReset.addEventListener('click', () => {
        global.HashinStorage.clearAll();
        global.HashinState.resetDocument();
        ctx.world.resetCamera();
        gridVisible = true;
        centerVisible = false;
        fsEnabled = false;
        if (ctx.world && typeof ctx.world.setGridVisible === 'function') ctx.world.setGridVisible(true);
        updateToggleBadge('gridToggleBadge', true);
        updateToggleBadge('centerlineToggleBadge', false);
        updateToggleBadge('fullscreenToggleBadge', false);
        exitFsSafe();
        ctx.showToast('모든 데이터를 초기화했습니다.');
        setOpen(false);
      });
    }

    return { setOpen: setOpen };
  }

  global.HashinMenu = { initMenu: initMenu };
})(window);
