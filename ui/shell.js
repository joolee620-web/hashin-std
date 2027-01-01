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

  function updateWallDraftBar(appMode, activeTool, wallDrafter) {
    const bar = document.getElementById('wallDraftBar');
    if (!bar) return;
    const show = appMode === 'measure' && activeTool === 'wall';
    bar.hidden = !show;
    const undoBtn = document.getElementById('wallUndoBtn');
    if (undoBtn) {
      undoBtn.disabled = !global.HashinState.getSnapshot().canUndo;
    }
    if (!show && wallDrafter && wallDrafter.hasStartPoint()) {
      wallDrafter.endChain(true);
    } else if (show && wallDrafter) {
      wallDrafter.refresh();
    }
  }

  function updateAppModeUI(appMode, activeTool, wallDrafter) {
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
        const cur = global.HashinState.getSnapshot().activeTool;
        const fallbackTool = appMode === 'meeting' ? 'orbit' : 'select';
        if (toolId !== fallbackTool && cur === toolId) {
          global.HashinState.setActiveTool(fallbackTool);
          showToast(fallbackTool === 'select' ? '선택 도구 활성' : '회전/선택 도구 활성');
          return;
        }
        global.HashinState.setActiveTool(toolId);
        if (toolId === 'select' || toolId === 'orbit') {
          showToast(label + ' 도구 활성');
        } else if (toolId === 'wall') {
          showToast('벽 그리기 · 시작점 탭 후 치수 입력 또는 끝점 탭');
        } else if (toolId === 'column') {
          showToast('기둥 배치 · 코너/벽면 스냅 또는 바닥 탭');
        } else {
          showToast(label + ' · 준비됨');
        }
      });
    }
    updateWallDraftBar(appMode, activeTool, wallDrafter);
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
      setElevationFrame: () => {},
      onAfterRender: () => function () {},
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
    let wallDrafter = null;
    let wallLabels = null;
    let columnView = null, columnDrafter = null, columnUI = null, beamView = null, beamDrafter = null, beamUI = null, heightUI = null;

    try {
      world = global.HashinWorld.createWorld(viewport);
      interact = global.HashinInteract.attachInteractions(world);
      if (global.HashinWallDraft) {
        wallDrafter = global.HashinWallDraft.createWallDrafter(world, interact, {
          showToast: showToast,
          onStateChange: () => {
            const s = global.HashinState.getSnapshot();
            updateWallDraftBar(s.appMode, s.activeTool, wallDrafter);
          }
        });
        interact.setDraftHandler(wallDrafter);
      }
      if (global.HashinWallLabels) {
        wallLabels = global.HashinWallLabels.createWallLabels(world, interact);
      }
      if (global.HashinColumnView) {
        columnView = global.HashinColumnView.createColumnView(world);
      }
      if (global.HashinColumnDraft) {
        columnDrafter = global.HashinColumnDraft.createColumnDrafter(world, interact, {
          showToast: showToast,
          onStateChange: () => { if (columnUI) columnUI.updateBar(); }
        });
      }
      if (global.HashinBeamView) beamView = global.HashinBeamView.createBeamView(world);
      if (global.HashinBeamDraft) beamDrafter = global.HashinBeamDraft.createBeamDrafter(world, interact, { showToast, onStateChange: () => { if (columnUI) columnUI.updateBar(); } });
      if (interact) {
        interact.setSelectHandler((x, y) => {
          const s = global.HashinState.getSnapshot();
          if (s.appMode !== 'measure' || s.activeTool !== 'select') return false;
          if (columnView) {
            const colId = columnView.hitTestColumn(x, y);
            if (colId) { global.HashinState.setSelectedId(colId); return true; }
          }
          if (beamView) {
            const bmId = beamView.hitTestBeam(x, y);
            if (bmId) { global.HashinState.setSelectedId(bmId); return true; }
          }
          return wallLabels && wallLabels.handleSelectTap ? wallLabels.handleSelectTap(x, y) : false;
        });
      }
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
    function syncDraftHandler(tool) {
      if (!interact) return;
      const useBeam = tool === 'column' && beamUI && beamUI.getSubMode() === 'beam';
      interact.setDraftHandler(useBeam ? beamDrafter : (tool === 'column' ? columnDrafter : wallDrafter));
    }
    if (global.HashinColumnUI) columnUI = global.HashinColumnUI.bindColumnUI({ columnDrafter, columnView, showToast });
    if (global.HashinHeightChip) heightUI = global.HashinHeightChip.bindAll({ wallDrafter, columnDrafter, beamDrafter, wallLabels, columnView, beamView, showToast });
    if (global.HashinBeamUI) beamUI = global.HashinBeamUI.bindBeamUI({ beamDrafter, beamView, showToast, onSubModeChange: () => { syncDraftHandler(global.HashinState.getSnapshot().activeTool); if (interact) interact.syncCursor(); } });
    const snap0 = global.HashinState.getSnapshot();
    syncDraftHandler(snap0.activeTool);
    updateAppModeUI(snap0.appMode, snap0.activeTool, wallDrafter);
    if (columnUI) columnUI.updateBar(snap0);
    if (typeof world.setGridVisible === 'function') {
      world.setGridVisible(global.HashinStorage.loadGridVisible());
    }
    if (interact) interact.syncCursor();

    const lenInput = document.getElementById('wallLengthInput');
    if (lenInput && global.HashinInputCad) {
      global.HashinInputCad.bindTwoTapMmInput(lenInput, {
        min: 10,
        max: 999999,
        onCommit: (mm) => {
          if (wallDrafter && wallDrafter.hasStartPoint()) {
            wallDrafter.commitLengthMm(mm);
          } else {
            showToast('먼저 시작점을 탭하세요');
          }
        }
      });
    }

    const wallUndoBtn = document.getElementById('wallUndoBtn');
    if (wallUndoBtn) {
      wallUndoBtn.addEventListener('click', () => {
        if (global.HashinState.undo()) {
          showToast('이전 벽 되돌리기');
          if (wallDrafter) wallDrafter.refresh();
        }
      });
    }

    const thickBtn = document.getElementById('wallThickBtn');
    const thickPop = document.getElementById('wallThickPopover');
    const thickInput = document.getElementById('wallThickInput');
    function syncThickUI(mm) {
      if (thickBtn) thickBtn.textContent = '두께 ' + mm;
      if (thickInput && document.activeElement !== thickInput) thickInput.value = String(mm);
      if (thickPop) {
        thickPop.querySelectorAll('.thick-preset-btn').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.thick) === Number(mm));
        });
      }
    }
    syncThickUI(global.HashinStorage.loadWallThickness());
    if (thickBtn && thickPop) {
      thickBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = thickPop.hidden;
        thickPop.hidden = !open;
        thickBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      thickPop.addEventListener('click', (e) => e.stopPropagation());
      document.addEventListener('click', () => {
        if (!thickPop.hidden) {
          thickPop.hidden = true;
          thickBtn.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !thickPop.hidden) {
          e.preventDefault();
          thickPop.hidden = true;
          thickBtn.setAttribute('aria-expanded', 'false');
        }
      });
      thickPop.querySelectorAll('.thick-preset-btn').forEach((b) => {
        b.addEventListener('click', () => {
          const val = Number(b.dataset.thick);
          const applied = wallDrafter ? wallDrafter.setThicknessMm(val) : global.HashinStorage.saveWallThickness(val);
          syncThickUI(applied);
          thickPop.hidden = true;
          thickBtn.setAttribute('aria-expanded', 'false');
          showToast('벽 두께: ' + applied + ' mm');
        });
      });
    }
    if (thickInput && global.HashinInputCad) {
      global.HashinInputCad.bindTwoTapMmInput(thickInput, {
        min: 10, max: 1000,
        onCommit: (mm) => {
          const applied = wallDrafter ? wallDrafter.setThicknessMm(mm) : global.HashinStorage.saveWallThickness(mm);
          syncThickUI(applied);
          showToast('벽 두께: ' + applied + ' mm');
        }
      });
    }

    const wallCloseBtn = document.getElementById('wallCloseBtn');
    if (wallCloseBtn) {
      wallCloseBtn.addEventListener('click', () => {
        if (thickPop) thickPop.hidden = true;
        if (wallDrafter) wallDrafter.endChain(true);
        global.HashinState.setActiveTool('select');
        showToast('선택 도구 활성');
      });
    }

    document.querySelectorAll('.mode-btn[data-app-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.appMode;
        global.HashinState.setAppMode(mode);
        global.HashinStorage.saveAppMode(mode);
        const s = global.HashinState.getSnapshot();
        updateAppModeUI(s.appMode, s.activeTool, wallDrafter);
        if (interact) interact.syncCursor();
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
        if (wallDrafter) wallDrafter.refresh();
        if (wallLabels) { wallLabels.applyElevation(); wallLabels.sync(); }
        if (columnView) columnView.sync(); if (beamView) beamView.sync();
        if (columnUI) columnUI.updateSelectHud(); if (beamUI) beamUI.updateSelectHud();
        if (heightUI) heightUI.syncSelectedHUDs();
    updateWallElevHud();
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
    const allZoneBtn = document.querySelector('.zone-pill[data-zone="all"]');
    function syncGhostUI(active) {
      const on = Boolean(active);
      if (ghostBtn) {
        ghostBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        ghostBtn.classList.toggle('active', on);
      }
      if (allZoneBtn) {
        allZoneBtn.classList.toggle('active', !on);
      }
    }
    if (ghostBtn) {
      ghostBtn.addEventListener('click', () => {
        const next = !global.HashinState.getSnapshot().ghostMode;
        global.HashinState.setGhostMode(next);
        syncGhostUI(next);
        showToast(next ? '고스트 모드 ON' : '고스트 모드 OFF');
      });
    }
    if (allZoneBtn) {
      allZoneBtn.addEventListener('click', () => {
        global.HashinState.setGhostMode(false);
        syncGhostUI(false);
        showToast('전체 표시 (고스트 해제)');
      });
    }

    const snapBtn = document.getElementById('snapshotBtn');
    if (snapBtn) {
      snapBtn.addEventListener('click', () => {
        showToast('스냅샷 촬영 · 준비됨 (v0.5.0 미팅 리뷰 연결 예정)');
      });
    }

    const elevHud = document.getElementById('wallElevHud');
    const elevCode = document.getElementById('wallElevCode');
    const elevHint = document.getElementById('wallElevHint');
    const faceFrontBtn = document.getElementById('wallFaceFrontBtn');
    const faceBackBtn = document.getElementById('wallFaceBackBtn');
    const elevJumpBtn = document.getElementById('wallElevJumpBtn');
    const wallDelBtn = document.getElementById('wallDeleteBtn');

    function updateWallElevHud(snapshot) {
      const s = snapshot || global.HashinState.getSnapshot();
      const selWall = wallLabels ? wallLabels.getSelectedWall() : null;
      const isElev = s.viewMode === 'elevation';
      if (elevHud) elevHud.hidden = !selWall;
      if (elevHint) elevHint.hidden = !(isElev && !selWall);
      if (!selWall) return;
      if (elevCode) elevCode.textContent = selWall.code || 'W?';
      const face = s.selectedWallFace === 'back' ? 'back' : 'front';
      if (faceFrontBtn) {
        const fl = selWall.frontLabel ? ('앞 (' + selWall.frontLabel + ')') : '앞';
        faceFrontBtn.textContent = fl;
        faceFrontBtn.classList.toggle('active', face === 'front');
        faceFrontBtn.setAttribute('aria-pressed', face === 'front' ? 'true' : 'false');
      }
      if (faceBackBtn) {
        const bl = selWall.backLabel ? ('뒤 (' + selWall.backLabel + ')') : '뒤';
        faceBackBtn.textContent = bl;
        faceBackBtn.classList.toggle('active', face === 'back');
        faceBackBtn.setAttribute('aria-pressed', face === 'back' ? 'true' : 'false');
      }
      if (elevJumpBtn) elevJumpBtn.hidden = isElev;
    }

    if (faceFrontBtn) {
      faceFrontBtn.addEventListener('click', () => {
        global.HashinState.setSelectedWallFace('front');
        if (wallLabels) { wallLabels.sync(); wallLabels.applyElevation(); }
      });
    }
    if (faceBackBtn) {
      faceBackBtn.addEventListener('click', () => {
        global.HashinState.setSelectedWallFace('back');
        if (wallLabels) { wallLabels.sync(); wallLabels.applyElevation(); }
      });
    }
    if (elevJumpBtn) {
      elevJumpBtn.addEventListener('click', () => {
        global.HashinState.setViewMode('elevation');
        global.HashinStorage.saveViewMode('elevation');
        world.setViewMode('elevation');
        updateViewButtons('elevation');
        if (interact) interact.syncCursor();
        if (wallLabels) { wallLabels.applyElevation(); wallLabels.sync(); }
        updateWallElevHud();
      });
    }
    if (wallDelBtn) {
      wallDelBtn.addEventListener('click', () => {
        if (wallLabels) wallLabels.deleteSelectedWall();
      });
    }
    global.addEventListener('keydown', (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (beamView && beamView.getSelectedBeam()) { e.preventDefault(); beamView.deleteSelectedBeam(); }
      else if (columnView && columnView.getSelectedColumn()) { e.preventDefault(); columnView.deleteSelectedColumn(); }
      else if (wallLabels && wallLabels.getSelectedWall()) {
        e.preventDefault();
        wallLabels.deleteSelectedWall();
      }
    });

    global.HashinState.subscribe((snapshot, reason) => {
      if (reason === 'doc' || reason === 'import' || reason === 'reset' || reason === 'undo' || reason === 'redo' || reason === 'restore') {
        if (!world.isFallback) global.HashinGeometry.syncDocument(world, snapshot.doc);
        if (reason !== 'reset' && reason !== 'restore') global.HashinStorage.saveDocument(snapshot.doc);
        if (reason === 'reset') { if (wallDrafter) { wallDrafter.setThicknessMm(120); wallDrafter.endChain(true); } if (columnDrafter) columnDrafter.clearPreview(); if (beamDrafter) beamDrafter.endChain(); syncThickUI(120); syncGhostUI(false); }
        updateWallDraftBar(snapshot.appMode, snapshot.activeTool, wallDrafter);
        if (wallLabels) { wallLabels.sync(); if (snapshot.viewMode === 'elevation') wallLabels.applyElevation(); }
        if (columnView) columnView.sync(); if (beamView) beamView.sync();
        if (columnUI) { columnUI.updateBar(snapshot); columnUI.updateSelectHud(snapshot); } if (beamUI) { beamUI.syncDimsUI(); beamUI.updateSelectHud(snapshot); }
        if (heightUI) { if (reason === 'reset') heightUI.syncReset(); heightUI.syncSelectedHUDs(); }
        updateWallElevHud(snapshot);
      }
      if (reason === 'view') {
        updateViewButtons(snapshot.viewMode);
        if (wallLabels) { wallLabels.applyElevation(); wallLabels.sync(); }
        if (columnView) columnView.sync(); if (beamView) beamView.sync();
        if (columnUI) columnUI.updateSelectHud(snapshot); if (beamUI) beamUI.updateSelectHud(snapshot);
        updateWallElevHud(snapshot);
      }
      if (reason === 'selection' || reason === 'wallFace' || reason === 'ghost') {
        if (heightUI) heightUI.syncSelectedHUDs();
        if (reason === 'ghost') syncGhostUI(snapshot.ghostMode);
        if (wallLabels) { wallLabels.sync(); if (snapshot.viewMode === 'elevation' && reason !== 'ghost') wallLabels.applyElevation(); }
        if (columnView) columnView.sync(); if (beamView) beamView.sync();
        if (columnUI) columnUI.updateSelectHud(snapshot); if (beamUI) beamUI.updateSelectHud(snapshot);
        updateWallElevHud(snapshot);
      }
      if (reason === 'tool' || reason === 'appMode') {
        if (snapshot.activeTool !== 'column' || snapshot.appMode !== 'measure') { if (columnDrafter) columnDrafter.clearPreview(); if (beamDrafter) beamDrafter.endChain(); }
        syncDraftHandler(snapshot.activeTool);
        updateAppModeUI(snapshot.appMode, snapshot.activeTool, wallDrafter);
        if (columnUI) columnUI.updateBar(snapshot);
        if (interact) interact.syncCursor();
      }
      if (reason === 'ble') syncBleDot(snapshot.bleStatus);
    });

    global.HashinMenu.initMenu({ world: world, showToast: showToast });
    global.addEventListener('resize', () => {
      world.resize();
      if (wallDrafter) wallDrafter.refresh();
    });
    if (!world.isFallback) global.HashinGeometry.syncDocument(world, global.HashinState.getSnapshot().doc);
    if (wallLabels) { wallLabels.applyElevation(); wallLabels.sync(); }
    if (columnView) columnView.sync(); if (beamView) beamView.sync();
    if (columnUI) columnUI.updateSelectHud(); if (beamUI) beamUI.updateSelectHud();
    updateWallElevHud();

    global.HashinApp = { world, interact, wallDrafter, wallLabels, columnView, columnDrafter, beamView, beamDrafter, beamUI, version: global.HashinSchema.APP_VERSION };
    if (global.HashinOpeningUI) global.HashinOpeningUI.init({ world, interact, showToast });
    registerServiceWorker();
  }

  global.HashinShell = { showToast: showToast, boot: boot };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})(window);
