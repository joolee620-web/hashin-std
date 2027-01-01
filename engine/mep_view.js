(function (global) {
  'use strict';

  const DEG2RAD = Math.PI / 180;

  function createMepView(world) {
    const THREE = global.THREE;
    const cat = global.HashinMepCatalog;
    const mepGroup = new THREE.Group();
    mepGroup.name = 'mepMarkers';
    world.scene.add(mepGroup);

    let labelLayer = document.getElementById('mepLabelLayer');
    if (!labelLayer) {
      labelLayer = document.createElement('div');
      labelLayer.id = 'mepLabelLayer';
      labelLayer.className = 'mep-label-layer';
      labelLayer.setAttribute('aria-hidden', 'true');
      (document.getElementById('app') || document.body).appendChild(labelLayer);
    }

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const badgePool = new Map();
    const meshMap = new Map();

    function disposeGroup() {
      while (mepGroup.children.length > 0) {
        const ch = mepGroup.children[0];
        mepGroup.remove(ch);
        ch.traverse((node) => {
          if (node.geometry) node.geometry.dispose();
          if (node.material) {
            if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose());
            else node.material.dispose();
          }
        });
      }
      meshMap.clear();
    }

    function projectPoint(x, y, z) {
      const rect = world.domElement.getBoundingClientRect();
      const v = new THREE.Vector3(x, y, z).project(world.getActiveCamera());
      return {
        x: (v.x * 0.5 + 0.5) * rect.width + rect.left,
        y: (-v.y * 0.5 + 0.5) * rect.height + rect.top,
        z: v.z
      };
    }

    function isVisibleInCurrentView(m, snap) {
      if (snap.viewMode !== 'elevation') return true;
      const selId = snap.selectedId;
      if (!selId) return true;
      const walls = (snap.doc && Array.isArray(snap.doc.walls)) ? snap.doc.walls : [];
      const selWall = walls.find((w) => w.id === selId);
      if (selWall) {
        return m.hostWallId === selWall.id;
      }
      const mepList = (snap.doc && Array.isArray(snap.doc.mep)) ? snap.doc.mep : [];
      const selMep = mepList.find((it) => it.id === selId);
      if (selMep && selMep.hostWallId) {
        return m.hostWallId === selMep.hostWallId;
      }
      return true;
    }

    function buildMarkerMesh(m, isSel, isPlan) {
      const meta = cat ? cat.getItem(m.type) : { shape: 'box' };
      const st = cat ? cat.getStatusMeta(m.status) : { hex: 0xcbd5e1 };
      const color = isSel ? 0x38bdf8 : st.hex;
      const w = Math.max(40, Number(m.widthMm) || 120);
      const d = Math.max(30, Number(m.depthMm) || 120);
      const h = Math.max(40, Number(m.heightMm) || 150);
      const zBottom = Math.max(0, Number(m.elevZ) || 0);
      const zCenter = m.mount === 'ceiling' ? Math.max(0, zBottom - h * 0.5) : (zBottom + h * 0.5);

      const g = new THREE.Group();
      g.position.set(Number(m.x) || 0, Number(m.y) || 0, zCenter);
      g.rotation.z = (Number(m.rotDeg) || 0) * DEG2RAD;
      g.userData.mepId = m.id;

      let geo;
      if (meta.shape === 'cylinder') {
        const r = Math.max(w, d) * 0.5;
        geo = new THREE.CylinderGeometry(r, r, h, 20);
        geo.rotateX(Math.PI * 0.5);
      } else {
        geo = new THREE.BoxGeometry(w, d, h);
      }

      const isDemo = m.status === 'demo';
      const fillMat = new THREE.MeshStandardMaterial({
        color: color,
        roughness: 0.65,
        metalness: 0.12,
        transparent: isDemo || isSel || isPlan,
        opacity: isDemo ? 0.34 : (isSel ? 0.78 : (m.type === 'free_box' ? 0.55 : 0.72))
      });
      const mesh = new THREE.Mesh(geo, fillMat);
      mesh.userData.mepId = m.id;
      mesh.renderOrder = isSel ? 32 : 24;
      g.add(mesh);

      const edgeGeo = new THREE.EdgesGeometry(geo);
      const edgeMat = isDemo
        ? new THREE.LineDashedMaterial({ color: color, dashSize: 45, gapSize: 30, transparent: true, opacity: 0.95 })
        : new THREE.LineBasicMaterial({ color: isSel ? 0xe0f2fe : color, transparent: true, opacity: isSel ? 1 : 0.88 });
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      if (isDemo && typeof edges.computeLineDistances === 'function') edges.computeLineDistances();
      edges.userData.mepId = m.id;
      edges.renderOrder = isSel ? 33 : 25;
      g.add(edges);

      return g;
    }

    function syncBadges(mepList, snap) {
      const viewMode = world.getViewMode();
      const showBadges = viewMode === 'plan' || viewMode === 'elevation';
      const activeIds = new Set();

      if (!showBadges) {
        badgePool.forEach((el) => { el.hidden = true; });
        return;
      }

      for (let i = 0; i < mepList.length; i += 1) {
        const m = mepList[i];
        if (!isVisibleInCurrentView(m, snap)) continue;
        activeIds.add(m.id);

        let el = badgePool.get(m.id);
        if (!el) {
          el = document.createElement('button');
          el.type = 'button';
          el.className = 'mep-badge';
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            const s = global.HashinState.getSnapshot();
            if (s.appMode === 'measure' && s.activeTool === 'select') {
              global.HashinState.setSelectedId(el.dataset.mepId);
            }
          });
          labelLayer.appendChild(el);
          badgePool.set(m.id, el);
        }

        const meta = cat ? cat.getItem(m.type) : { svg: '', label: m.type };
        const isSel = snap.selectedId === m.id;
        el.dataset.mepId = m.id;
        el.dataset.mepCode = m.code || '';
        el.dataset.status = m.status || 'keep';
        el.className = 'mep-badge status-' + (m.status || 'keep') + (isSel ? ' selected' : '');
        el.setAttribute('aria-label', (m.code || 'MEP') + ' ' + meta.label);
        el.title = (m.code || '') + ' ' + meta.label + (m.memo ? ' · ' + m.memo : '');

        // Safe DOM build: static trusted SVG from catalog + textContent for dynamic code
        el.innerHTML =
          '<svg class="mep-badge-ico" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          (meta.svg || '') +
          '</svg><span class="mep-badge-code"></span>';
        const codeSpan = el.querySelector('.mep-badge-code');
        if (codeSpan) codeSpan.textContent = m.code || 'M?';

        const h = Math.max(40, Number(m.heightMm) || 150);
        const zRef = m.mount === 'ceiling'
          ? Math.max(0, (Number(m.elevZ) || 2400) - h * 0.5)
          : ((Number(m.elevZ) || 0) + (viewMode === 'plan' ? h + 20 : h * 0.5));
        const sc = projectPoint(Number(m.x) || 0, Number(m.y) || 0, zRef);
        const visible = sc.z >= -1 && sc.z <= 1 && sc.x >= -40 && sc.x <= global.innerWidth + 40 && sc.y >= -40 && sc.y <= global.innerHeight + 40;
        el.hidden = !visible;
        if (visible) {
          el.style.left = Math.round(sc.x) + 'px';
          el.style.top = Math.round(sc.y) + 'px';
        }
      }

      badgePool.forEach((el, id) => {
        if (!activeIds.has(id)) {
          el.remove();
          badgePool.delete(id);
        }
      });
    }

    function sync() {
      const snap = global.HashinState.getSnapshot();
      const mepList = (snap.doc && Array.isArray(snap.doc.mep)) ? snap.doc.mep : [];
      const isPlan = snap.viewMode === 'plan';
      disposeGroup();
      for (let i = 0; i < mepList.length; i += 1) {
        const m = mepList[i];
        if (!isVisibleInCurrentView(m, snap)) continue;
        const g = buildMarkerMesh(m, snap.selectedId === m.id, isPlan);
        mepGroup.add(g);
        meshMap.set(m.id, g);
      }
      syncBadges(mepList, snap);
      world.scheduleRender();
    }

    function refreshBadges() {
      const snap = global.HashinState.getSnapshot();
      const mepList = (snap.doc && Array.isArray(snap.doc.mep)) ? snap.doc.mep : [];
      syncBadges(mepList, snap);
    }

    function hitTestMep(clientX, clientY) {
      const rect = world.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, world.getActiveCamera());
      const hits = raycaster.intersectObjects(mepGroup.children, true);
      for (let i = 0; i < hits.length; i += 1) {
        const id = hits[i].object && hits[i].object.userData ? hits[i].object.userData.mepId : null;
        if (id) return id;
      }
      return null;
    }

    function getSelectedMep() {
      const snap = global.HashinState.getSnapshot();
      if (!snap.selectedId || !snap.doc || !Array.isArray(snap.doc.mep)) return null;
      return snap.doc.mep.find((m) => m.id === snap.selectedId) || null;
    }

    function updateMep(id, patch) {
      const snap = global.HashinState.getSnapshot();
      if (!snap.doc || !Array.isArray(snap.doc.mep)) return false;
      const idx = snap.doc.mep.findIndex((m) => m.id === id);
      if (idx < 0) return false;
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      nextDoc.mep[idx] = Object.assign({}, nextDoc.mep[idx], patch);
      return global.HashinState.setDocument(nextDoc, { reason: 'doc' });
    }

    function deleteSelectedMep() {
      const sel = getSelectedMep();
      if (!sel) return false;
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      nextDoc.mep = nextDoc.mep.filter((m) => m.id !== sel.id);
      global.HashinState.setSelectedId(null);
      return global.HashinState.setDocument(nextDoc, { reason: 'doc' });
    }

    if (typeof world.onAfterRender === 'function') {
      world.onAfterRender(refreshBadges);
    }

    return {
      sync,
      refreshBadges,
      hitTestMep,
      getSelectedMep,
      updateMep,
      deleteSelectedMep
    };
  }

  global.HashinMepView = { createMepView };
})(window);
