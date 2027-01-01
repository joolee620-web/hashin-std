(function (global) {
  'use strict';

  const STORAGE_KEY = 'hashin_std_v1_hidden';

  function loadHiddenSet() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return new Set();
      const arr = JSON.parse(raw);
      return new Set(Array.isArray(arr) ? arr.filter((v) => typeof v === 'string' && v.trim()) : []);
    } catch (err) {
      return new Set();
    }
  }

  function saveHiddenSet(set) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set)));
    } catch (err) { /* ignore quota */ }
  }

  function describeEntity(doc, id) {
    if (!doc || !id) return null;
    const walls = Array.isArray(doc.walls) ? doc.walls : [];
    const cols = Array.isArray(doc.columns) ? doc.columns : [];
    const beams = Array.isArray(doc.beams) ? doc.beams : [];
    const ops = Array.isArray(doc.openings) ? doc.openings : [];
    const meps = Array.isArray(doc.mep) ? doc.mep : [];

    const w = walls.find((x) => x.id === id);
    if (w) return { id: w.id, kind: 'wall', code: w.code || 'W?', label: '벽체', text: (w.code || 'W?') + ' · 벽체' };
    const c = cols.find((x) => x.id === id);
    if (c) return { id: c.id, kind: 'column', code: c.code || 'C?', label: '기둥', text: (c.code || 'C?') + ' · 기둥' };
    const b = beams.find((x) => x.id === id);
    if (b) return { id: b.id, kind: 'beam', code: b.code || 'B?', label: '보', text: (b.code || 'B?') + ' · 보' };
    const o = ops.find((x) => x.id === id);
    if (o) {
      const lbl = o.kind === 'window' ? '창문' : (o.kind === 'open' ? '오픈' : '문');
      return { id: o.id, kind: 'opening', code: o.code || 'D?', label: lbl, text: (o.code || 'D?') + ' · ' + lbl };
    }
    const m = meps.find((x) => x.id === id);
    if (m) {
      const meta = global.HashinMepCatalog ? global.HashinMepCatalog.getItem(m.type) : null;
      const lbl = meta ? meta.label : (m.type || '설비');
      return { id: m.id, kind: 'mep', code: m.code || 'M?', label: lbl, text: (m.code || 'M?') + ' · ' + lbl };
    }
    return null;
  }

  function init(ctx) {
    if (global.HashinHide) return global.HashinHide;
    const world = ctx.world;
    const interact = ctx.interact;
    const showToast = ctx.showToast || function () {};
    if (!world || world.isFallback) return null;

    const THREE = global.THREE;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const hiddenIds = loadHiddenSet();

    const badgeBtn = document.getElementById('hiddenCountBtn');
    const ctxMenu = document.getElementById('hideContextMenu');
    const ctxTitle = document.getElementById('hideCtxTitle');
    const ctxEditBtn = document.getElementById('hideCtxEditBtn');
    const ctxHideBtn = document.getElementById('hideCtxHideBtn');
    const listPopup = document.getElementById('hiddenListPopup');
    const listBody = document.getElementById('hiddenListBody');
    const listCount = document.getElementById('hiddenListCount');
    const showAllBtn = document.getElementById('hiddenShowAllBtn');
    const closeListBtn = document.getElementById('hiddenListCloseBtn');

    let pendingTarget = null;

    function isHidden(id) {
      if (!id) return false;
      if (hiddenIds.has(id)) return true;
      const doc = global.HashinState.getSnapshot().doc;
      if (!doc) return false;
      const ops = Array.isArray(doc.openings) ? doc.openings : [];
      const o = ops.find((x) => x.id === id);
      if (o && o.wallId && hiddenIds.has(o.wallId)) return true;
      const meps = Array.isArray(doc.mep) ? doc.mep : [];
      const m = meps.find((x) => x.id === id);
      if (m && m.hostWallId && hiddenIds.has(m.hostWallId)) return true;
      return false;
    }

    function getActiveHiddenEntries() {
      const doc = global.HashinState.getSnapshot().doc;
      if (!doc) return [];
      const out = [];
      hiddenIds.forEach((id) => {
        const info = describeEntity(doc, id);
        if (info) out.push(info);
      });
      return out;
    }

    function applyVisibility() {
      const doc = global.HashinState.getSnapshot().doc;
      const hiddenWalls = new Set();
      hiddenIds.forEach((id) => {
        if (doc && Array.isArray(doc.walls) && doc.walls.some((w) => w.id === id)) hiddenWalls.add(id);
      });

      const hiddenOps = new Set();
      const hiddenMeps = new Set();
      if (doc && Array.isArray(doc.openings)) {
        doc.openings.forEach((o) => {
          if (hiddenIds.has(o.id) || (o.wallId && hiddenWalls.has(o.wallId))) hiddenOps.add(o.id);
        });
      }
      if (doc && Array.isArray(doc.mep)) {
        doc.mep.forEach((m) => {
          if (hiddenIds.has(m.id) || (m.hostWallId && hiddenWalls.has(m.hostWallId))) hiddenMeps.add(m.id);
        });
      }

      // 3D meshes
      if (world.entityGroup) {
        world.entityGroup.children.forEach((ch) => {
          if (ch.userData && ch.userData.type === 'wall' && hiddenIds.has(ch.userData.id)) ch.visible = false;
        });
      }
      const colGroup = world.scene.getObjectByName('columns');
      if (colGroup) colGroup.children.forEach((ch) => {
        const cid = ch.userData && ch.userData.id ? ch.userData.id : ch.name.replace(/^col_/, '');
        if (hiddenIds.has(cid)) ch.visible = false;
      });
      const beamGroup = world.scene.getObjectByName('beams');
      if (beamGroup) beamGroup.children.forEach((ch) => {
        const bid = ch.userData && ch.userData.id ? ch.userData.id : ch.name.replace(/^beam_/, '');
        if (hiddenIds.has(bid)) ch.visible = false;
      });
      const opGroup = world.scene.getObjectByName('openings');
      if (opGroup) opGroup.children.forEach((ch) => {
        const oid = ch.userData && ch.userData.id ? ch.userData.id : ch.name.replace(/^op_/, '');
        if (hiddenOps.has(oid)) ch.visible = false;
      });
      const mepGroup = world.scene.getObjectByName('mepMarkers');
      if (mepGroup) mepGroup.children.forEach((ch) => {
        const mid = ch.userData ? ch.userData.mepId : '';
        if (hiddenMeps.has(mid)) ch.visible = false;
      });

      // DOM badges
      document.querySelectorAll('#wallLabelLayer .wall-code-badge[data-wall-id]').forEach((el) => {
        if (hiddenIds.has(el.dataset.wallId)) el.hidden = true;
      });
      document.querySelectorAll('#columnLabelLayer [data-col-id]').forEach((el) => {
        if (hiddenIds.has(el.dataset.colId)) el.hidden = true;
      });
      document.querySelectorAll('#beamLabelLayer [data-beam-id]').forEach((el) => {
        if (hiddenIds.has(el.dataset.beamId)) el.hidden = true;
      });
      document.querySelectorAll('#openingLabelLayer [data-opening-id]').forEach((el) => {
        if (hiddenOps.has(el.dataset.openingId)) el.hidden = true;
      });
      document.querySelectorAll('#mepLabelLayer .mep-badge[data-mep-id]').forEach((el) => {
        if (hiddenMeps.has(el.dataset.mepId)) el.hidden = true;
      });
    }

    function syncBadge() {
      const entries = getActiveHiddenEntries();
      if (badgeBtn) {
        badgeBtn.hidden = entries.length === 0;
        badgeBtn.textContent = '숨김 ' + entries.length;
      }
      if (listCount) listCount.textContent = String(entries.length);
      if (listPopup && !listPopup.hidden) renderPopupList(entries);
    }

    function renderPopupList(entries) {
      if (!listBody) return;
      listBody.innerHTML = '';
      if (entries.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'hide-list-empty';
        empty.textContent = '숨긴 객체가 없습니다.';
        listBody.appendChild(empty);
        return;
      }
      entries.forEach((info) => {
        const row = document.createElement('div');
        row.className = 'hide-list-row';
        const span = document.createElement('span');
        span.className = 'hide-list-label';
        span.textContent = info.text;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hide-row-btn';
        btn.dataset.unhideId = info.id;
        btn.textContent = '해제';
        btn.addEventListener('click', () => unhideId(info.id));
        row.appendChild(span);
        row.appendChild(btn);
        listBody.appendChild(row);
      });
    }

    function refreshAll() {
      const app = global.HashinApp || {};
      if (app.wallLabels && app.wallLabels.sync) app.wallLabels.sync();
      if (app.columnView && app.columnView.sync) app.columnView.sync();
      if (app.beamView && app.beamView.sync) app.beamView.sync();
      if (app.openingView && app.openingView.sync) app.openingView.sync();
      if (app.mepView && app.mepView.sync) app.mepView.sync();
      applyVisibility();
      syncBadge();
      world.scheduleRender();
    }

    function hideId(id) {
      if (!id) return false;
      const doc = global.HashinState.getSnapshot().doc;
      const info = describeEntity(doc, id);
      hiddenIds.add(id);
      saveHiddenSet(hiddenIds);
      const selId = global.HashinState.getSnapshot().selectedId;
      if (selId && isHidden(selId)) global.HashinState.setSelectedId(null);
      if (global.navigator && typeof global.navigator.vibrate === 'function') {
        try { global.navigator.vibrate(12); } catch (err) {}
      }
      refreshAll();
      if (info) showToast(info.code + ' 숨김 처리됨');
      return true;
    }

    function unhideId(id) {
      if (!hiddenIds.has(id)) return false;
      const doc = global.HashinState.getSnapshot().doc;
      const info = describeEntity(doc, id);
      hiddenIds.delete(id);
      saveHiddenSet(hiddenIds);
      refreshAll();
      if (info) showToast(info.code + ' 다시 표시됨');
      if (getActiveHiddenEntries().length === 0) closeAll();
      return true;
    }

    function clearAll() {
      hiddenIds.clear();
      saveHiddenSet(hiddenIds);
      closeAll();
      refreshAll();
      showToast('숨김 전체 해제됨');
    }

    function closeContextMenu() {
      pendingTarget = null;
      if (ctxMenu) ctxMenu.hidden = true;
    }

    function closeListPopup() {
      if (listPopup) listPopup.hidden = true;
    }

    function closeAll() {
      closeContextMenu();
      closeListPopup();
    }

    function openContextMenu(clientX, clientY, targetInfo) {
      if (!ctxMenu || !targetInfo) return;
      closeListPopup();
      pendingTarget = targetInfo;
      if (ctxTitle) ctxTitle.textContent = targetInfo.text;
      ctxMenu.hidden = false;
      const mw = ctxMenu.offsetWidth || 168;
      const mh = ctxMenu.offsetHeight || 76;
      const pad = 8;
      const left = Math.max(pad, Math.min(global.innerWidth - mw - pad, Math.round(clientX - mw * 0.5)));
      const top = Math.max(pad, Math.min(global.innerHeight - mh - pad, Math.round(clientY - mh - 14)));
      ctxMenu.style.left = left + 'px';
      ctxMenu.style.top = top + 'px';
    }

    function raycastWalls(clientX, clientY) {
      if (!world.entityGroup) return null;
      const rect = world.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, world.getActiveCamera());
      const hits = raycaster.intersectObjects(world.entityGroup.children, true);
      for (let i = 0; i < hits.length; i += 1) {
        let obj = hits[i].object;
        while (obj) {
          if (obj.userData && obj.userData.type === 'wall' && obj.userData.id && obj.visible) {
            if (!isHidden(obj.userData.id)) return obj.userData.id;
            break;
          }
          obj = obj.parent;
        }
      }
      return null;
    }

    function hitTestAny(clientX, clientY) {
      const app = global.HashinApp || {};
      if (app.mepView && app.mepView.hitTestMep) {
        const mid = app.mepView.hitTestMep(clientX, clientY);
        if (mid && !isHidden(mid)) return mid;
      }
      if (app.openingView && app.openingView.hitTestOpening) {
        const oid = app.openingView.hitTestOpening(clientX, clientY);
        if (oid && !isHidden(oid)) return oid;
      }
      if (app.columnView && app.columnView.hitTestColumn) {
        const cid = app.columnView.hitTestColumn(clientX, clientY);
        if (cid && !isHidden(cid)) return cid;
      }
      if (app.beamView && app.beamView.hitTestBeam) {
        const bid = app.beamView.hitTestBeam(clientX, clientY);
        if (bid && !isHidden(bid)) return bid;
      }
      return raycastWalls(clientX, clientY);
    }

    function pulseHud(el) {
      if (!el) return;
      el.classList.remove('hud-edit-pulse');
      void el.offsetWidth;
      el.classList.add('hud-edit-pulse');
      global.setTimeout(() => el.classList.remove('hud-edit-pulse'), 700);
    }

    function openEditForTarget(target) {
      if (!target) return;
      global.HashinState.setSelectedId(target.id);
      const map = {
        wall: ['wallElevHud', 'wallSelHeightBtn', 'wallSelHeightPopover'],
        column: ['colSelectHud', 'colSelHeightBtn', 'colSelHeightPopover'],
        beam: ['beamSelectHud', 'beamSelLenBtn', 'beamSelLenPopover'],
        opening: ['openingSelectHud', '', ''],
        mep: ['mepSelectHud', '', '']
      };
      const spec = map[target.kind];
      if (!spec) return;
      global.setTimeout(() => {
        const hud = document.getElementById(spec[0]);
        pulseHud(hud);
        const btn = spec[1] ? document.getElementById(spec[1]) : (hud && hud.querySelector('button:not([hidden]), input:not([hidden])'));
        const pop = spec[2] ? document.getElementById(spec[2]) : null;
        if (btn) {
          if (pop && pop.hidden) btn.click();
          btn.focus({ preventScroll: true });
        }
      }, 40);
    }

    // Events
    if (ctxMenu) {
      ctxMenu.addEventListener('pointerdown', (e) => e.stopPropagation());
      ctxMenu.addEventListener('pointerup', (e) => e.stopPropagation());
      ctxMenu.addEventListener('click', (e) => e.stopPropagation());
    }
    if (ctxEditBtn) ctxEditBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (!pendingTarget) return;
      const target = pendingTarget;
      closeContextMenu();
      openEditForTarget(target);
    });
    if (ctxHideBtn) ctxHideBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (!pendingTarget) return;
      const id = pendingTarget.id;
      closeContextMenu();
      hideId(id);
    });

    if (badgeBtn) badgeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeContextMenu();
      if (!listPopup) return;
      const open = listPopup.hidden;
      listPopup.hidden = !open;
      if (open) renderPopupList(getActiveHiddenEntries());
    });
    if (listPopup) listPopup.addEventListener('pointerdown', (e) => e.stopPropagation());
    if (showAllBtn) showAllBtn.addEventListener('click', clearAll);
    if (closeListBtn) closeListBtn.addEventListener('click', closeListPopup);

    document.addEventListener('pointerdown', (e) => {
      if (ctxMenu && !ctxMenu.hidden && !ctxMenu.contains(e.target)) closeContextMenu();
      if (listPopup && !listPopup.hidden && !listPopup.contains(e.target) && e.target !== badgeBtn) closeListPopup();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });

    if (interact && typeof interact.setLongPressHandler === 'function') {
      interact.setLongPressHandler((x, y) => {
        const s = global.HashinState.getSnapshot();
        if (s.appMode !== 'measure') return;
        const id = hitTestAny(x, y);
        if (!id) return;
        const info = describeEntity(s.doc, id);
        if (info) openContextMenu(x, y, info);
      });
    }

    // Wrap selectHandler so hidden objects can never be selected accidentally
    if (interact) {
      const app = global.HashinApp || {};
      interact.setSelectHandler((x, y) => {
        const s = global.HashinState.getSnapshot();
        if (s.appMode !== 'measure' || s.activeTool !== 'select') return false;
        if (app.mepView && app.mepView.hitTestMep) {
          const mid = app.mepView.hitTestMep(x, y);
          if (mid && !isHidden(mid)) { global.HashinState.setSelectedId(mid); return true; }
        }
        if (app.dims && app.dims.manualDim && app.dims.manualDim.hitTestDim) {
          const did = app.dims.manualDim.hitTestDim(x, y);
          if (did) { global.HashinState.setSelectedId(did); return true; }
        }
        if (app.openingView && app.openingView.hitTestOpening) {
          const oid = app.openingView.hitTestOpening(x, y);
          if (oid && !isHidden(oid)) { global.HashinState.setSelectedId(oid); return true; }
        }
        if (app.columnView && app.columnView.hitTestColumn) {
          const cid = app.columnView.hitTestColumn(x, y);
          if (cid && !isHidden(cid)) { global.HashinState.setSelectedId(cid); return true; }
        }
        if (app.beamView && app.beamView.hitTestBeam) {
          const bid = app.beamView.hitTestBeam(x, y);
          if (bid && !isHidden(bid)) { global.HashinState.setSelectedId(bid); return true; }
        }
        const wid = raycastWalls(x, y);
        if (wid) { global.HashinState.setSelectedId(wid); return true; }
        global.HashinState.setSelectedId(null);
        return false;
      });
    }

    global.HashinState.subscribe((snap, reason) => {
      if (reason === 'doc' || reason === 'import' || reason === 'reset' || reason === 'undo' || reason === 'redo' || reason === 'restore' || reason === 'view' || reason === 'selection' || reason === 'ghost') {
        if (reason === 'reset') { hiddenIds.clear(); saveHiddenSet(hiddenIds); closeAll(); }
        applyVisibility();
        syncBadge();
      }
      if (reason === 'tool' || reason === 'appMode') closeContextMenu();
    });

    if (typeof world.onAfterRender === 'function') {
      world.onAfterRender(applyVisibility);
    }

    applyVisibility();
    syncBadge();

    const api = {
      getHiddenIds: () => Array.from(hiddenIds),
      isHidden,
      hideId,
      unhideId,
      clearAll,
      applyVisibility,
      hitTestAny,
      openContextMenu,
      closeAll
    };
    global.HashinHide = api;
    if (global.HashinApp) global.HashinApp.hide = api;
    return api;
  }

  function autoBoot() {
    let tries = 0;
    function attempt() {
      if (global.HashinApp && global.HashinApp.world && global.HashinApp.interact && global.HashinApp.mepUI) {
        init({
          world: global.HashinApp.world,
          interact: global.HashinApp.interact,
          showToast: global.HashinShell ? global.HashinShell.showToast : function () {}
        });
        return;
      }
      tries += 1;
      if (tries < 30) global.setTimeout(attempt, 25);
    }
    attempt();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoBoot, { once: true });
  } else {
    autoBoot();
  }
})(window);
