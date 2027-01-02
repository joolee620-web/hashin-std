(function (global) {
  'use strict';

  const LONG_PRESS_MS = 500;
  const SHORT_TAP_MAX_MS = 450;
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

  function extractMatInfo(mesh, fallbackName) {
    const info = (mesh && mesh.userData && mesh.userData.hsMatInfo) || {};
    const m = mesh && mesh.material;
    const hex = info.hex || (m && m.color ? '#' + m.color.getHexString().toUpperCase() : '#94A3B8');
    const roughness = info.roughness != null ? info.roughness : (m && typeof m.roughness === 'number' ? Number(m.roughness.toFixed(2)) : 0.72);
    const metalness = info.metalness != null ? info.metalness : (m && typeof m.metalness === 'number' ? Number(m.metalness.toFixed(2)) : 0.08);
    const hasBaseTex = info.hasBaseTex != null ? info.hasBaseTex : !!(m && m.map);
    const hasNormalTex = info.hasNormalTex != null ? info.hasNormalTex : !!(m && m.normalMap);
    const opacity = info.opacity != null ? info.opacity : (m && typeof m.opacity === 'number' ? Number(m.opacity.toFixed(2)) : 1);
    return {
      nodeName: info.nodeName || fallbackName || 'GLB 객체',
      materialName: info.materialName || (m && m.name) || '기본 재질',
      hex: hex,
      roughness: roughness,
      metalness: metalness,
      hasBaseTex: !!hasBaseTex,
      hasNormalTex: !!hasNormalTex,
      opacity: opacity
    };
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

    let hiddenEntries = [];
    let pendingTarget = null;
    let pressTimer = null;
    let downPt = null;
    let downAt = 0;
    let meshIndexCounter = 0;
    let pulseTimer = null;
    let pulseRestore = [];

    // Material Tag Inspector + Hide Popover
    const ctxMenu = document.createElement('div');
    ctxMenu.id = 'meetingHideCtxMenu';
    ctxMenu.className = 'hide-context-menu meeting-hide-ctx mat-insp-card';
    ctxMenu.hidden = true;
    ctxMenu.setAttribute('role', 'dialog');
    ctxMenu.setAttribute('aria-label', '마감재 태그 정보');
    ctxMenu.innerHTML =
      '<div class="mat-insp-head">' +
        '<span class="mat-insp-label">부재</span>' +
        '<span id="meetingHideCtxTitle" class="mat-insp-node">GLB 객체</span>' +
      '</div>' +
      '<div class="mat-tag-row">' +
        '<span id="meetingMatSwatch" class="mat-swatch"></span>' +
        '<span id="meetingMatTagName" class="mat-tag-name">기본 재질</span>' +
        '<span id="meetingMatHex" class="mat-hex">#94A3B8</span>' +
      '</div>' +
      '<div id="meetingMatProps" class="mat-props">거칠기 0.72 · 금속성 0.08</div>' +
      '<div class="hide-ctx-actions">' +
        '<button type="button" id="meetingMatSameBtn" class="hide-ctx-btn same">같은 마감재</button>' +
        '<button type="button" id="meetingHideCtxHideBtn" class="hide-ctx-btn hide">숨김</button>' +
        '<button type="button" id="meetingHideCtxCancelBtn" class="hide-ctx-btn edit">닫기</button>' +
      '</div>';
    document.body.appendChild(ctxMenu);

    const badgeBtn = document.createElement('button');
    badgeBtn.type = 'button';
    badgeBtn.id = 'meetingHiddenBadgeBtn';
    badgeBtn.className = 'meeting-hidden-badge';
    badgeBtn.hidden = true;
    badgeBtn.textContent = '숨김 0';
    document.body.appendChild(badgeBtn);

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
    const swatchEl = document.getElementById('meetingMatSwatch');
    const tagNameEl = document.getElementById('meetingMatTagName');
    const hexEl = document.getElementById('meetingMatHex');
    const propsEl = document.getElementById('meetingMatProps');
    const listBody = document.getElementById('meetingHiddenListBody');
    const listCount = document.getElementById('meetingHiddenListCount');

    function restorePulse() {
      if (pulseTimer) { clearTimeout(pulseTimer); pulseTimer = null; }
      pulseRestore.forEach((rec) => {
        if (rec.mat && rec.mat.emissive) {
          rec.mat.emissive.copy(rec.emissive);
          rec.mat.emissiveIntensity = rec.intensity;
          rec.mat.needsUpdate = true;
        }
      });
      pulseRestore = [];
    }

    function highlightSameMaterial(materialName) {
      restorePulse();
      const root = glb.getRootGroup ? glb.getRootGroup() : null;
      if (!root) return 0;
      const seenMats = new Set();
      let meshHits = 0;
      root.traverse((obj) => {
        if (!obj.isMesh || !obj.visible) return;
        const mi = extractMatInfo(obj, obj.name);
        if (mi.materialName !== materialName) return;
        meshHits++;
        const mat = obj.material;
        if (mat && mat.emissive && !seenMats.has(mat)) {
          seenMats.add(mat);
          pulseRestore.push({
            mat: mat,
            emissive: mat.emissive.clone(),
            intensity: typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 1
          });
          mat.emissive.setHex(0x38bdf8);
          mat.emissiveIntensity = 0.52;
          mat.needsUpdate = true;
        }
      });
      if (world.render) world.render();
      pulseTimer = setTimeout(() => {
        restorePulse();
        if (world.render) world.render();
      }, 1400);
      showToast('같은 마감재 ' + meshHits + '개 표시');
      return meshHits;
    }

    function closeCtx() {
      ctxMenu.hidden = true;
      pendingTarget = null;
    }

    function closeList() { listPop.hidden = true; }

    function cancelTimer() {
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
      downPt = null;
      downAt = 0;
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
        btn.addEventListener('click', () => unhideById(entry.id));
        row.appendChild(nm);
        row.appendChild(btn);
        listBody.appendChild(row);
      });
    }

    function hideMesh(mesh, name) {
      if (!mesh || hiddenEntries.some((e) => e.mesh === mesh)) return;
      restorePulse();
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
      restorePulse();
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
      const name = friendlyMeshName(hitMesh, hiddenEntries.length);
      return { mesh: hitMesh, name: name, matInfo: extractMatInfo(hitMesh, name) };
    }

    function openCtxAt(clientX, clientY, target) {
      pendingTarget = target;
      const mi = target.matInfo || extractMatInfo(target.mesh, target.name);
      ctxTitle.textContent = mi.nodeName || target.name;
      tagNameEl.textContent = mi.materialName;
      swatchEl.style.background = mi.hex;
      hexEl.textContent = mi.hex;
      const parts = [
        '거칠기 ' + mi.roughness.toFixed(2),
        '금속성 ' + mi.metalness.toFixed(2),
        mi.hasBaseTex ? ('텍스처 O' + (mi.hasNormalTex ? ' (노멀 O)' : '')) : '텍스처 X'
      ];
      if (mi.opacity < 0.99) parts.push('투명 ' + mi.opacity.toFixed(2));
      propsEl.textContent = parts.join(' · ');

      ctxMenu.hidden = false;
      const cw = ctxMenu.offsetWidth || 248;
      const ch = ctxMenu.offsetHeight || 128;
      const x = Math.max(12, Math.min(window.innerWidth - cw - 12, clientX - cw / 2));
      const y = Math.max(64, Math.min(window.innerHeight - ch - 16, clientY - ch - 16));
      ctxMenu.style.left = x + 'px';
      ctxMenu.style.top = y + 'px';
    }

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
        downAt = Date.now();
        pressTimer = setTimeout(() => {
          pressTimer = null;
          if (!downPt) return;
          const hit = raycastGlb(downPt.x, downPt.y);
          if (hit) openCtxAt(downPt.x, downPt.y, hit);
        }, LONG_PRESS_MS);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!downPt) return;
        if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) >= MOVE_CANCEL_PX) {
          cancelTimer();
        }
      });
      canvas.addEventListener('pointerup', (e) => {
        if (downPt && pressTimer) {
          const dt = Date.now() - downAt;
          const dist = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
          const pt = { x: downPt.x, y: downPt.y };
          cancelTimer();
          if (dt < SHORT_TAP_MAX_MS && dist < MOVE_CANCEL_PX) {
            const hit = raycastGlb(pt.x, pt.y);
            if (hit) openCtxAt(pt.x, pt.y, hit);
          }
          return;
        }
        cancelTimer();
      });
      canvas.addEventListener('pointercancel', cancelTimer);
    }

    document.getElementById('meetingMatSameBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (pendingTarget && pendingTarget.matInfo) {
        highlightSameMaterial(pendingTarget.matInfo.materialName);
      }
    });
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
      hideMesh: hideMesh,
      highlightSameMaterial: highlightSameMaterial
    };
  }

  global.HashinMeetingHide = { init: init };
})(window);
