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

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (global.location.protocol !== 'https:' && global.location.hostname !== 'localhost' && global.location.hostname !== '127.0.0.1') {
      return;
    }
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Service worker registration skipped on unsupported context
    });
  }

  function boot() {
    const viewport = document.getElementById('viewport');
    if (!viewport) return;

    const world = global.HashinWorld.createWorld(viewport);
    global.HashinInteract.attachInteractions(world);

    const savedDoc = global.HashinStorage.loadDocument();
    if (savedDoc) {
      global.HashinState.setDocument(savedDoc, { recordHistory: false, reason: 'restore' });
    }

    const savedView = global.HashinStorage.loadViewMode();
    world.setViewMode(savedView);
    global.HashinState.setViewMode(savedView);
    updateViewButtons(savedView);

    const buttons = document.querySelectorAll('.view-btn[data-view]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.view;
        global.HashinState.setViewMode(mode);
        global.HashinStorage.saveViewMode(mode);
        world.setViewMode(mode);
        updateViewButtons(mode);
      });
    });

    global.HashinState.subscribe((snapshot, reason) => {
      if (reason === 'doc' || reason === 'import' || reason === 'reset' || reason === 'undo' || reason === 'redo') {
        global.HashinGeometry.syncDocument(world, snapshot.doc);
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

    global.HashinGeometry.syncDocument(world, global.HashinState.getSnapshot().doc);
    global.HashinApp = {
      world: world,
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
