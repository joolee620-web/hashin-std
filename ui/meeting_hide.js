(function (global) {
  'use strict';

  const LONG_PRESS_MS = 500;
  const MOVE_CANCEL_PX = 8;

  function friendlyMeshName(obj, fallbackIdx) {
    let cur = obj;
    while (cur && cur.name !== 'meetingGlbRoot') {
      const n = (cur.name || '').trim();
      if (n && !/^mesh_\d+$/i.test(n) && !/^node_\d+$/i.test(n)) {
        return n;
      }
      cur = cur.parent;
    }
    return 'GLB 객체 ' + (fallbackIdx + 1);
  }

  function collectVisibleMeshes(root) {
    const out = [];
    if (!root || !root.visible) return out;
    root.traverse((obj) => {
      if (obj.isMesh && obj.visible) {
        let p = obj.parent;
        let vis = true;
        while (p) {
          if (!p.visible) { vis = false; break; }
          p = p.parent;
        }
        if (vis) out.push(obj);
      }
    });
    return out;
  }

  function init(ctx) {
    const world = ctx && ctx.world;
    const glb = ctx && ctx.glb;
    const showToast = (ctx && ctx.showToast) || function () {};
    if (!world || !glb || !global.THREE) return null;

    const THREE = global.THREE;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    let hiddenEntries = []; // { id, name, mesh }
    let pendingTarget = null;
    let pressTimer = null;
    let downPt = null;
    let meshIndexCounter = 0;

    // Context popover for long-press hide
    const ctxMenu = document.createElement('div');
    ctxMenu.id = 'meetingHideCtxMenu';
    ctxMenu.className = 'hide-context-menu meeting-hide-ctx';
    ctxMenu.hidden = true;
    ctxMenu.setAttribute('role', 'menu');
    ctxMenu.innerHTML =
      '<div id="meetingHideCtxTitle" class="hide-ctx-title">GLB 객체</div>' +
      '<div class="hide-ctx-actions">' +
        '<button type="button" id="meetingHideCtxHideBtn" class="hide-ctx-btn hide" role="menuitem">숨김</button>' +
        '<button type="button" id="meetingHideCtxCancelBtn" class="hide-ctx-btn edit" role="menuitem">취소</button>' +
      '</div>';
    document.body.appendChild(ctxMenu);

    // Floating hidden count pill (shown in Meeting mode when hiddenEntries.length > 0)
    const badgeBtn = document.createElement('button');
    badgeBtn.type = 'button';
    badgeBtn.id = 'meetingHiddenBadgeBtn';
    badgeBtn.className = 'meeting-hidden-badge';
    badgeBtn.hidden = true;
    badgeBtn.textContent = '숨김 0';
    document.body.appendChild(badgeBtn);

    // Left-aligned hidden items list popup
    const listPop = document.createElement('div');
    listPop.id = 'meetingHiddenListPop';
    listPop.className = 'meeting-hidden-list-pop';
    listPop.hidden = true;
    listPop.setAttribute('role', 'dialog');
    listPop.setAttribute('aria-label', '숨긴 GLB 객체 목록');
    listPop.innerHTML =
      '<div class="hide-list-head">' +
        '<span class="hide-list-title">숨긴 GLB 객체 (<span id="meetingHiddenListCount">0</span>)</span>' +
        '<button type="button" id="meetingHiddenListCloseBtn" class="hide-close-btn" aria-label="닫기">×</button>' +
      '</div>' +
      '<div id="meetingHiddenListBody" class="meeting-hidden-list-body"></div>' +
      '<button type="button" id="meetingShowAllBtn" class="meeting-btn primary" style="width:100%">모두 표시</button>';
    document.body.appendChild(listPop);

    const ctxTitle = document.getElementById('meetingHideCtxTitle');
    const listBody = document.getElementById('meetingHiddenListBody');
    const listCount = document.getElementById('meetingHiddenListCount');

    function closeCtx() {
      ctxMenu.hidden = true;
      pendingTarget = null;
    }

    function closeList() {
      listPop.hidden = true;
    }

    function cancelTimer() {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
      downPt = null;
    }

    function syncBadge() {
      const st = global.HashinState ? global.HashinState.getSnapshot() : { appMode: 'measure' };
      const active = st.appMode === 'meeting' && glb.hasModel() && hiddenEntries.length > 0;
      badgeBtn.hidden = !active;
      badgeBtn.textContent = '숨김 ' + hiddenEntries.length;
      if (listCount) listCount.textContent = String(hiddenEntries.length);
      if (!active) closeList();
    }

    function renderList() {
      if (!listBody) return;
      listBody.innerHTML = '';
      hiddenEntries.forEach((entry) => {
        const row = document.createElement('div');
        row.className = 'meeting-hidden-row';
        const nm = document.createElement('span');
        nm.className = 'meeting-hidden-name';
        nm.textContent = entry.name;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'meeting-btn';
        btn.textContent = '표시';
        btn.addEventListener('click', () => {
          unhideById(entry.id);
        });
        row.appendChild(nm);
        row.appendChild(btn);
        listBody.appendChild(row);
      });
    }

    function hideMesh(mesh, name) {
      if (!mesh) return;
      if (hiddenEntries.some((e) => e.mesh === mesh)) return;
      mesh.visible = false;
      const entry = { id: 'gh_' + (++meshIndexCounter), name: name || 'GLB 객체', mesh: mesh };
      hiddenEntries.push(entry);
      if (world.render) world.render();
      syncBadge();
      if (!listPop.hidden) renderList();
      showToast(entry.name + ' 숨김');
    }

    function unhideById(id) {
      const idx = hiddenEntries.findIndex((e) => e.id === id);
      if (idx < 0) return;
      const entry = hiddenEntries[idx];
      entry.mesh.visible = true;
      hiddenEntries.splice(idx, 1);
      if (world.render) world.render();
      syncBadge();
      renderList();
      showToast(entry.name + ' 표시');
    }

    function showAll() {
      hiddenEntries.forEach((e) => { if (e.mesh) e.mesh.visible = true; });
      hiddenEntries = [];
      if (world.render) world.render();
      syncBadge();
      closeList();
      showToast('숨긴 GLB 객체 모두 표시');
    }

    function clearAll() {
      hiddenEntries = [];
      closeCtx();
      closeList();
      syncBadge();
    }

    function raycastGlb(clientX, clientY) {
      const root = glb.getRootGroup ? glb.getRootGroup() : null;
      const canvas = world.renderer && world.renderer.domElement;
      if (!root || !canvas || !world.getActiveCamera) return null;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, world.getActiveCamera());
      const meshes = collectVisibleMeshes(root);
      if (!meshes.length) return null;
      const hits = raycaster.intersectObjects(meshes, false);
      if (!hits.length) return null;
      const hitMesh = hits[0].object;
      return { mesh: hitMesh, name: friendlyMeshName(hitMesh, hiddenEntries.length) };
    }

    function openCtxAt(clientX, clientY, target) {
      pendingTarget = target;
      ctxTitle.textContent = target.name;
      ctxMenu.hidden = false;
      const cw = ctxMenu.offsetWidth || 168;
      const ch = ctxMenu.offsetHeight || 72;
      const x = Math.max(12, Math.min(window.innerWidth - cw - 12, clientX - cw / 2));
      const y = Math.max(64, Math.min(window.innerHeight - ch - 12, clientY - ch - 16));
      ctxMenu.style.left = x + 'px';
      ctxMenu.style.top = y + 'px';
    }

    // Bind canvas long-press
    const canvas = world.renderer && world.renderer.domElement;
    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        const st = global.HashinState ? global.HashinState.getSnapshot() : { appMode: 'measure' };
        if (st.appMode !== 'meeting' || !glb.hasModel()) return;
        const markup = document.getElementById('meetingMarkupOverlay');
        if (markup && !markup.hidden) return;
        if (e.button != null && e.button !== 0) return;
        closeCtx();
        downPt = { x: e.clientX, y: e.clientY };
        pressTimer = setTimeout(() => {
          pressTimer = null;
          if (!downPt) return;
          const hit = raycastGlb(downPt.x, downPt.y);
          if (hit) openCtxAt(downPt.x, downPt.y, hit);
        }, LONG_PRESS_MS);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!downPt || !pressTimer) return;
        if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) >= MOVE_CANCEL_PX) {
          cancelTimer();
        }
      });
      canvas.addEventListener('pointerup', cancelTimer);
      canvas.addEventListener('pointercancel', cancelTimer);
    }

    document.getElementById('meetingHideCtxHideBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (pendingTarget) hideMesh(pendingTarget.mesh, pendingTarget.name);
      closeCtx();
    });
    document.getElementById('meetingHideCtxCancelBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      closeCtx();
    });
    badgeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCtx();
      const willOpen = listPop.hidden;
      listPop.hidden = !willOpen;
      if (willOpen) renderList();
    });
    document.getElementById('meetingHiddenListCloseBtn').addEventListener('click', closeList);
    document.getElementById('meetingShowAllBtn').addEventListener('click', showAll);
    ctxMenu.addEventListener('pointerdown', (e) => e.stopPropagation());
    listPop.addEventListener('pointerdown', (e) => e.stopPropagation());

    document.addEventListener('pointerdown', (e) => {
      if (!ctxMenu.hidden && !ctxMenu.contains(e.target)) closeCtx();
    });

    if (global.HashinState) global.HashinState.subscribe(syncBadge);

    return {
      syncBadge: syncBadge,
      clearAll: clearAll,
      showAll: showAll,
      getHiddenCount: () => hiddenEntries.length,
      raycastGlb: raycastGlb,
      hideMesh: hideMesh
    };
  }

  global.HashinMeetingHide = { init: init };
})(window);
