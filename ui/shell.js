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
    document.querySelectorAll('.view-btn[data-view]').forEach((btn) => {
      const active = btn.dataset.view === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function updateAppModeUI(appMode, activeTool) {
    const root = document.getElementById('app');
    if (root) root.dataset.appMode = appMode;

    document.querySelectorAll('.mode-btn[data-app-mode]').forEach((btn) => {
      const active = btn.dataset.appMode === appMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    const snapBtn = document.getElementById('snapshotBtn');
    if (snapBtn) snapBtn.hidden = appMode !== 'meeting';

    const railEl = document.getElementById('toolRail');
    if (global.HashinToolRail && railEl) {
      global.HashinToolRail.renderToolRail(railEl, appMode, activeTool, (toolId, label) => {
        global.HashinState.setActiveTool(toolId);
        if (toolId === 'select' || toolId === 'orbit') {
          showToast(label + ' 도구 활성');
        } else {
          showToast(label + ' · 준비됨 (v0.3.0 작도 연결 예정)');
        }
      });
    }
  }

  function syncBleDot(status) {
    const dot = document.getElementById('bleStatusDot');
    if (dot) dot.className = 'ble-dot' + (status ? ' ' + status : '');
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
      setPolarDeg: () => {},
      getPolarDeg: () => 58,
      resetCamera: () => {},
      getCameraPose: () => ({ mode: '3d', pos: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, orthoHalf: 5600 }),
      resize: () => {},
      render: () => {},
      scheduleRender: () => {},
      dispose: () => {}
    };
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isLocal = global.location.hostname === 'localhost' || global.location.hostname === '127.0.0.1';
    if (global.location.protocol !== 'https:' && !isLocal) return;
    navigator.serviceWorker.register('./sw.js').catch(() => {});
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
      showToast('WebGL 비활성 환경 — 메뉴 모드로 실행됩니다.');
    }

    const savedDoc = global.HashinStorage.loadDocument();
    if (savedDoc) {
      global.HashinState.setDocument(savedDoc, { recordHistory: false, reason: 'restore' });
    }

    const savedView = global.HashinStorage.loadViewMode();
    world.setViewMode(savedView);
    global.HashinState.setViewMode(savedView);
    updateViewButtons(savedView);

    const savedAppMode = global.HashinStorage.loadAppMode();
    global.HashinState.setAppMode(savedAppMode);
    const snap0 = global.HashinState.getSnapshot();
    updateAppModeUI(snap0.appMode, snap0.activeTool);
    if (typeof world.setGridVisible === 'function') {
      world.setGridVisible(global.HashinStorage.loadGridVisible());
    }
    if (interact) interact.syncCursor();

    document.querySelectorAll('.mode-btn[data-app-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.appMode;
        global.HashinState.setAppMode(mode);
        global.HashinStorage.saveAppMode(mode);
        const s = global.HashinState.getSnapshot();
        updateAppModeUI(s.appMode, s.activeTool);
      });
    });

    document.querySelectorAll('.view-btn[data-view]').forEach((btn) => {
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

    const ghostBtn = document.getElementById('zoneGhostBtn');
    if (ghostBtn) {
      ghostBtn.addEventListener('click', () => {
        const active = ghostBtn.getAttribute('aria-pressed') !== 'true';
        ghostBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
        ghostBtn.classList.toggle('active', active);
        showToast(active ? '고스트 모드 준비됨 (v0.4.0 구역 연동)' : '고스트 모드 해제');
      });
    }

    const snapBtn = document.getElementById('snapshotBtn');
    if (snapBtn) {
      snapBtn.addEventListener('click', () => {
        showToast('스냅샷 촬영 · 준비됨 (v0.5.0 미팅 리뷰 연결 예정)');
      });
    }

    global.HashinState.subscribe((snapshot, reason) => {
      if (reason === 'doc' || reason === 'import' || reason === 'reset' || reason === 'undo' || reason === 'redo') {
        if (!world.isFallback) global.HashinGeometry.syncDocument(world, snapshot.doc);
        if (reason !== 'reset') global.HashinStorage.saveDocument(snapshot.doc);
      }
      if (reason === 'view') updateViewButtons(snapshot.viewMode);
      if (reason === 'tool' || reason === 'appMode') updateAppModeUI(snapshot.appMode, snapshot.activeTool);
      if (reason === 'ble') syncBleDot(snapshot.bleStatus);
    });

    global.HashinMenu.initMenu({ world: world, showToast: showToast });
    global.addEventListener('resize', () => world.resize());
    if (!world.isFallback) global.HashinGeometry.syncDocument(world, global.HashinState.getSnapshot().doc);

    global.HashinApp = { world: world, interact: interact, version: global.HashinSchema.APP_VERSION };
    registerServiceWorker();
  }

  global.HashinShell = { showToast: showToast, boot: boot };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})(window);
