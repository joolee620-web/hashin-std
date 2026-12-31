(function (global) {
  'use strict';

  let toastTimer = 0;

  function showToast(message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = String(message || '');
    el.hidden = false;
    if (toastTimer) global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  function updateViewButtons(mode) {
    const buttons = document.querySelectorAll('.view-btn[data-view]');
    buttons.forEach((btn) => {
      const active = btn.dataset.view === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function createFallbackWorld(viewport) {
    if (viewport) {
      viewport.innerHTML =
        '<div class="webgl-fallback">' +
          '<strong>3D 뷰포트를 초기화할 수 없습니다</strong>' +
          '<span>이 브라우저 환경에서 WebGL을 사용할 수 없습니다. 메뉴 및 파일 기능은 계속 사용할 수 있습니다.</span>' +
        '</div>';
    }
    return {
      isFallback: true,
      entityGroup: null,
      getViewMode: () => global.HashinState.getSnapshot().viewMode,
      setViewMode: () => {},
      resetCamera: () => {},
      resize: () => {},
      render: () => {},
      scheduleRender: () => {},
      dispose: () => {}
    };
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isLocal = global.location.hostname === 'localhost' || global.location.hostname === '127.0.0.1';
    if (global.location.protocol !== 'https:' && !isLocal) {
      return;
    }
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Service worker registration skipped on unsupported context
    });
  }

  function boot() {
    const viewport = document.getElementById('viewport');
    if (!viewport) return;

    let world = null;
    let interact = null;

    try {
      world = global.HashinWorld.createWorld(viewport);
      interact = global.HashinInteract.attachInteractions(world);
    } catch (err) {
      world = createFallbackWorld(viewport);
      showToast('WebGL 비활성 환경 — 2D 메뉴 모드로 실행됩니다.');
    }

    const savedDoc = global.HashinStorage.loadDocument();
    if (savedDoc) {
      global.HashinState.setDocument(savedDoc, { recordHistory: false, reason: 'restore' });
    }

    const savedView = global.HashinStorage.loadViewMode();
    world.setViewMode(savedView);
    global.HashinState.setViewMode(savedView);
    updateViewButtons(savedView);
    if (interact) interact.syncCursor();

    const buttons = document.querySelectorAll('.view-btn[data-view]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.view;
        global.HashinState.setViewMode(mode);
        global.HashinStorage.saveViewMode(mode);
        world.setViewMode(mode);
        updateViewButtons(mode);
        if (interact) interact.syncCursor();
      });
    });

    const panBtn = document.getElementById('panToggleBtn');
    if (panBtn) {
      let panEnabled = false;
      panBtn.addEventListener('click', () => {
        panEnabled = !panEnabled;
        panBtn.classList.toggle('active', panEnabled);
        panBtn.setAttribute('aria-pressed', panEnabled ? 'true' : 'false');
        if (interact) interact.setPanMode(panEnabled);
      });
    }

    global.HashinState.subscribe((snapshot, reason) => {
      if (reason === 'doc' || reason === 'import' || reason === 'reset' || reason === 'undo' || reason === 'redo') {
        if (!world.isFallback) {
          global.HashinGeometry.syncDocument(world, snapshot.doc);
        }
        if (reason !== 'reset') {
          global.HashinStorage.saveDocument(snapshot.doc);
        }
      }
      if (reason === 'view') {
        updateViewButtons(snapshot.viewMode);
      }
    });

    global.HashinMenu.initMenu({
      world: world,
      showToast: showToast
    });

    global.addEventListener('resize', () => {
      world.resize();
    });

    if (!world.isFallback) {
      global.HashinGeometry.syncDocument(world, global.HashinState.getSnapshot().doc);
    }

    global.HashinApp = {
      world: world,
      interact: interact,
      version: global.HashinSchema.APP_VERSION
    };
    registerServiceWorker();
  }

  global.HashinShell = {
    showToast: showToast,
    boot: boot
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})(window);
