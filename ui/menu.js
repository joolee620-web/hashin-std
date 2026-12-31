(function (global) {
  'use strict';

  function initMenu(ctx) {
    const toggleBtn = document.getElementById('menuToggleBtn');
    const drawer = document.getElementById('appMenu');
    const btnBle = document.getElementById('btnBleConnect');
    const btnImport = document.getElementById('btnJsonImport');
    const btnExport = document.getElementById('btnJsonExport');
    const btnFit = document.getElementById('btnCameraFit');
    const btnReset = document.getElementById('btnResetAll');
    const fileInput = document.getElementById('jsonFileInput');

    if (!toggleBtn || !drawer) return null;

    function setOpen(open) {
      const next = Boolean(open);
      drawer.hidden = !next;
      toggleBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
      global.HashinState.setMenuOpen(next);
    }

    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(drawer.hidden);
    });

    drawer.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    document.addEventListener('click', () => {
      if (!drawer.hidden) setOpen(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !drawer.hidden) {
        setOpen(false);
      }
    });

    if (btnBle) {
      btnBle.addEventListener('click', () => {
        if (typeof global.connectBoschBle === 'function') {
          global.connectBoschBle();
        } else {
          ctx.showToast('BLE 모듈을 불러오지 못했습니다.');
        }
      });
    }

    if (btnImport && fileInput) {
      btnImport.addEventListener('click', () => {
        fileInput.value = '';
        fileInput.click();
        setOpen(false);
      });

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
        reader.onerror = () => {
          ctx.showToast('파일을 읽을 수 없습니다.');
        };
        reader.readAsText(file, 'utf-8');
      });
    }

    if (btnExport) {
      btnExport.addEventListener('click', () => {
        const snap = global.HashinState.getSnapshot();
        global.HashinStorage.exportJsonFile(snap.doc);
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

    if (btnReset) {
      btnReset.addEventListener('click', () => {
        global.HashinStorage.clearAll();
        global.HashinState.resetDocument();
        ctx.world.resetCamera();
        ctx.showToast('모든 데이터를 초기화했습니다.');
        setOpen(false);
      });
    }

    return { setOpen: setOpen };
  }

  global.HashinMenu = {
    initMenu: initMenu
  };
})(window);
