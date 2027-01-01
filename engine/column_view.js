(function (global) {
  'use strict';

  function createColumnView(world) {
    const THREE = global.THREE;
    const columnGroup = new THREE.Group();
    columnGroup.name = 'columns';
    world.scene.add(columnGroup);

    const overlayGroup = new THREE.Group();
    overlayGroup.name = 'columnSelectionOverlay';
    world.scene.add(overlayGroup);

    let labelLayer = document.getElementById('columnLabelLayer');
    if (!labelLayer) {
      labelLayer = document.createElement('div');
      labelLayer.id = 'columnLabelLayer';
      labelLayer.className = 'column-label-layer';
      labelLayer.setAttribute('aria-hidden', 'true');
      const app = document.getElementById('app') || document.body;
      app.appendChild(labelLayer);
    }

    const badgePool = new Map();
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    function projectPoint(x, y, z) {
      const rect = world.domElement.getBoundingClientRect();
      const v = new THREE.Vector3(x, y, z).project(world.getActiveCamera());
      return {
        x: (v.x * 0.5 + 0.5) * rect.width + rect.left,
        y: (-v.y * 0.5 + 0.5) * rect.height + rect.top,
        z: v.z
      };
    }

    function clearGroup(group) {
      if (global.HashinGeometry && typeof global.HashinGeometry.clearGroup === 'function') {
        global.HashinGeometry.clearGroup(group);
      }
    }

    function findColumnById(id) {
      if (!id) return null;
      const cols = (global.HashinState.getSnapshot().doc && global.HashinState.getSnapshot().doc.columns) || [];
      for (let i = 0; i < cols.length; i += 1) {
        if (cols[i].id === id) return cols[i];
      }
      return null;
    }

    function makeColumnMesh(col, isSelected, isGhost) {
      const w = Math.max(50, Number(col.widthMm) || 400);
      const d = Math.max(50, Number(col.depthMm) || 400);
      const h = Math.max(50, Number(col.heightMm) || 2400);
      const rot = ((Number(col.rotationDeg) || 0) * Math.PI) / 180;

      const group = new THREE.Group();
      group.name = 'col_' + col.id;
      group.position.set(Number(col.x) || 0, Number(col.y) || 0, h * 0.5);
      group.rotation.z = rot;
      group.userData = { type: 'column', id: col.id };

      const boxGeo = new THREE.BoxGeometry(w, d, h);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0x0f172a,
        emissiveIntensity: 0.42,
        roughness: 0.9,
        metalness: 0.08,
        side: THREE.DoubleSide,
        transparent: Boolean(isGhost),
        opacity: isGhost ? 0.14 : 1,
        depthWrite: !isGhost
      });
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.userData = { type: 'column', id: col.id };
      mesh.renderOrder = isGhost ? 1 : 2;
      group.add(mesh);

      const edgeGeo = new THREE.EdgesGeometry(boxGeo);
      const edgeMat = new THREE.LineBasicMaterial({
        color: isSelected ? 0x38bdf8 : 0xcbd5e1,
        transparent: true,
        opacity: isGhost ? 0.16 : (isSelected ? 0.98 : 0.82),
        depthTest: !isSelected,
        depthWrite: !isGhost
      });
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      edges.renderOrder = isSelected ? 76 : (isGhost ? 2 : 3);
      group.add(edges);

      if (!isGhost) {
        const hw = w * 0.5;
        const hd = d * 0.5;
        const topZ = h * 0.5 + 3;
        const xPts = [
          new THREE.Vector3(-hw, -hd, topZ),
          new THREE.Vector3(hw, hd, topZ),
          new THREE.Vector3(-hw, hd, topZ),
          new THREE.Vector3(hw, -hd, topZ)
        ];
        const xGeo = new THREE.BufferGeometry().setFromPoints(xPts);
        const xMat = new THREE.LineBasicMaterial({
          color: isSelected ? 0x38bdf8 : 0xcbd5e1,
          transparent: true,
          opacity: isSelected ? 0.9 : 0.65,
          depthTest: false,
          depthWrite: false
        });
        const xLines = new THREE.LineSegments(xGeo, xMat);
        xLines.name = 'columnCrossX';
        xLines.renderOrder = isSelected ? 77 : 55;
        group.add(xLines);
      }

      return group;
    }

    function syncBadges() {
      const snap = global.HashinState.getSnapshot();
      const showBadges = world.getViewMode() === 'plan';
      const cols = (snap.doc && Array.isArray(snap.doc.columns)) ? snap.doc.columns : [];
      const activeIds = new Set();

      if (!showBadges) {
        badgePool.forEach((el) => { el.hidden = true; });
        return;
      }

      for (let i = 0; i < cols.length; i += 1) {
        const c = cols[i];
        const id = c.id || ('col_' + i);
        activeIds.add(id);

        let el = badgePool.get(id);
        if (!el) {
          el = document.createElement('span');
          el.className = 'column-code-badge';
          labelLayer.appendChild(el);
          badgePool.set(id, el);
        }

        const isSel = snap.selectedId === c.id;
        const label = c.code || ('C' + (i + 1));
        el.textContent = label;
        el.dataset.colId = id;
        el.dataset.colCode = label;
        el.classList.toggle('selected', isSel);

        const h = Number(c.heightMm) || 2400;
        const d = Number(c.depthMm) || 400;
        const sc = projectPoint(Number(c.x) || 0, (Number(c.y) || 0) - d * 0.5 - 180, h + 12);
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

    function syncAll() {
      clearGroup(columnGroup);
      clearGroup(overlayGroup);
      const snap = global.HashinState.getSnapshot();
      const cols = (snap.doc && Array.isArray(snap.doc.columns)) ? snap.doc.columns : [];
      const walls = (snap.doc && Array.isArray(snap.doc.walls)) ? snap.doc.walls : [];
      const selectedWall = walls.find((w) => w.id === snap.selectedId) || null;
      const inWallElevIsolate = snap.viewMode === 'elevation' && Boolean(selectedWall);
      const isGhost = Boolean(snap.ghostMode);

      for (let i = 0; i < cols.length; i += 1) {
        const c = cols[i];
        if (inWallElevIsolate && !isGhost) continue;
        const isSel = snap.selectedId === c.id;
        const meshGroup = makeColumnMesh(c, isSel, inWallElevIsolate && isGhost);
        columnGroup.add(meshGroup);
      }

      syncBadges();
      world.scheduleRender();
    }

    function hitTestColumn(clientX, clientY) {
      const rect = world.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, world.getActiveCamera());
      const hits = raycaster.intersectObjects(columnGroup.children, true);
      for (let i = 0; i < hits.length; i += 1) {
        let obj = hits[i].object;
        while (obj) {
          if (obj.userData && obj.userData.type === 'column' && obj.userData.id) {
            return obj.userData.id;
          }
          obj = obj.parent;
        }
      }
      return null;
    }

    function deleteColumnById(colId) {
      if (!colId) return false;
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      const idx = nextDoc.columns.findIndex((c) => c.id === colId);
      if (idx < 0) return false;
      const removedCode = nextDoc.columns[idx].code || '기둥';
      nextDoc.columns.splice(idx, 1);
      const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
      if (!ok) return false;
      global.HashinState.setSelectedId(null);
      if (global.HashinShell && global.HashinShell.showToast) {
        global.HashinShell.showToast(removedCode + ' 삭제됨');
      }
      return true;
    }

    const unsubRender = world.onAfterRender(syncBadges);

    return {
      sync: syncAll,
      hitTestColumn: hitTestColumn,
      findColumnById: findColumnById,
      getSelectedColumn: () => findColumnById(global.HashinState.getSnapshot().selectedId),
      deleteSelectedColumn: () => deleteColumnById(global.HashinState.getSnapshot().selectedId),
      deleteColumnById: deleteColumnById,
      getDebugState: () => {
        const snap = global.HashinState.getSnapshot();
        const sel = findColumnById(snap.selectedId);
        return {
          renderedCount: columnGroup.children.length,
          selectedCode: sel ? sel.code : null,
          visibleBadges: Array.from(badgePool.values()).filter((el) => !el.hidden).map((el) => el.textContent),
          crossCount: columnGroup.children.reduce((acc, g) => acc + (g.getObjectByName('columnCrossX') ? 1 : 0), 0),
          sampleOpacity: columnGroup.children[0] && columnGroup.children[0].children[0] ? columnGroup.children[0].children[0].material.opacity : null
        };
      },
      dispose: function () {
        unsubRender();
        clearGroup(columnGroup);
        clearGroup(overlayGroup);
        world.scene.remove(columnGroup);
        world.scene.remove(overlayGroup);
        badgePool.forEach((el) => el.remove());
        badgePool.clear();
      }
    };
  }

  global.HashinColumnView = { createColumnView: createColumnView };
})(window);
