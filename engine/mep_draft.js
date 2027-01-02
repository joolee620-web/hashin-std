(function (global) {
  'use strict';

  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const WALL_SNAP_RADIUS_MM = 1200;
  const GRID_SNAP_MM = 50;

  function roundTo(v, step) { return Math.round(v / step) * step; }

  function snapToWallFace(pt, walls, depthMm) {
    if (!Array.isArray(walls) || walls.length === 0) return null;
    let best = null;
    for (let i = 0; i < walls.length; i += 1) {
      const w = walls[i];
      if (!w || !w.p1 || !w.p2) continue;
      const dx = Number(w.p2.x) - Number(w.p1.x);
      const dy = Number(w.p2.y) - Number(w.p1.y);
      const len = Math.hypot(dx, dy);
      if (len < 10) continue;
      const ux = dx / len;
      const uy = dy / len;
      const vx = pt.x - Number(w.p1.x);
      const vy = pt.y - Number(w.p1.y);
      const proj = vx * ux + vy * uy;
      const clampedProj = Math.max(0, Math.min(len, proj));
      const cx = Number(w.p1.x) + ux * clampedProj;
      const cy = Number(w.p1.y) + uy * clampedProj;
      const dist = Math.hypot(pt.x - cx, pt.y - cy);
      if (dist > WALL_SNAP_RADIUS_MM) continue;
      if (!best || dist < best.dist) {
        const nx = -uy;
        const ny = ux;
        const side = ((pt.x - cx) * nx + (pt.y - cy) * ny) >= 0 ? 1 : -1;
        const halfT = (Number(w.thicknessMm) || 120) * 0.5;
        const outOffset = halfT + (Number(depthMm) || 40) * 0.5;
        const wx = cx + nx * side * outOffset;
        const wy = cy + ny * side * outOffset;
        const rotDeg = Math.round(Math.atan2(uy, ux) * RAD2DEG);
        best = {
          dist,
          hostWallId: w.id,
          hostWallCode: w.code || 'W?',
          wallOffsetMm: Math.round(clampedProj),
          x: Math.round(wx),
          y: Math.round(wy),
          rotDeg: side > 0 ? rotDeg : (rotDeg + 180)
        };
      }
    }
    return best;
  }

  function createMepDrafter(world, interact, opts) {
    const THREE = global.THREE;
    const cat = global.HashinMepCatalog;
    const showToast = (opts && opts.showToast) || function () {};
    const onCommit = (opts && opts.onCommit) || function () {};

    const previewGroup = new THREE.Group();
    previewGroup.name = 'mepDraftPreview';
    world.scene.add(previewGroup);

    let activeType = 'outlet';
    let activeStatus = 'keep';
    let lastClient = null;

    function isActive() {
      const s = global.HashinState.getSnapshot();
      return s.appMode === 'measure' && s.activeTool === 'mep';
    }

    function setActiveType(type) {
      if (cat && cat.getItem(type)) {
        activeType = type;
        if (lastClient) handleHover(lastClient.x, lastClient.y);
      }
    }

    function getActiveType() { return activeType; }

    function clearPreview() {
      while (previewGroup.children.length > 0) {
        const ch = previewGroup.children[0];
        previewGroup.remove(ch);
        ch.traverse((node) => {
          if (node.geometry) node.geometry.dispose();
          if (node.material) node.material.dispose();
        });
      }
    }

    function resolvePlacement(clientX, clientY) {
      const item = cat ? cat.getItem(activeType) : null;
      if (!item) return null;
      const snap = global.HashinState.getSnapshot();
      const doc = snap.doc || {};
      const ceilH = (doc.project && Number(doc.project.ceilingHeightMm)) || 2400;
      const zPlane = item.mount === 'ceiling' ? ceilH : (item.mount === 'wall' ? Math.min(ceilH, item.elevZ || 1000) : 0);
      const hit = interact.raycastPlaneZ ? interact.raycastPlaneZ(clientX, clientY, zPlane) : interact.raycastFloorMm(clientX, clientY);
      if (!hit) return null;

      let x = roundTo(hit.x, GRID_SNAP_MM);
      let y = roundTo(hit.y, GRID_SNAP_MM);
      let rotDeg = 0;
      let hostWallId = '';
      let hostWallCode = '';
      let wallOffsetMm = 0;
      let elevZ = item.mount === 'ceiling' ? ceilH : (Number(item.elevZ) || 0);

      if (item.mount === 'wall') {
        const wSnap = snapToWallFace(hit, doc.walls || [], item.depthMm);
        if (wSnap) {
          x = wSnap.x;
          y = wSnap.y;
          rotDeg = wSnap.rotDeg;
          hostWallId = wSnap.hostWallId;
          hostWallCode = wSnap.hostWallCode;
          wallOffsetMm = wSnap.wallOffsetMm;
        }
      }

      return { item, x, y, elevZ, rotDeg, hostWallId, hostWallCode, wallOffsetMm };
    }

    function drawPreview(p) {
      clearPreview();
      if (!p) return;
      const it = p.item;
      const w = it.widthMm;
      const d = it.depthMm;
      const h = it.heightMm;
      const zCenter = it.mount === 'ceiling' ? Math.max(0, p.elevZ - h * 0.5) : (p.elevZ + h * 0.5);
      const geo = it.shape === 'cylinder'
        ? new THREE.CylinderGeometry(Math.max(w, d) * 0.5, Math.max(w, d) * 0.5, h, 20)
        : new THREE.BoxGeometry(w, d, h);
      if (it.shape === 'cylinder') geo.rotateX(Math.PI * 0.5);

      const mat = new THREE.MeshBasicMaterial({
        color: p.hostWallId ? 0x38bdf8 : 0xcbd5e1,
        transparent: true,
        opacity: 0.42,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(p.x, p.y, zCenter);
      mesh.rotation.z = p.rotDeg * DEG2RAD;
      previewGroup.add(mesh);

      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.9 })
      );
      edge.position.copy(mesh.position);
      edge.rotation.copy(mesh.rotation);
      previewGroup.add(edge);

      world.scheduleRender();
    }

    function handleHover(clientX, clientY) {
      if (!isActive()) return;
      lastClient = { x: clientX, y: clientY };
      const p = resolvePlacement(clientX, clientY);
      drawPreview(p);
    }

    function handleTap(clientX, clientY) {
      if (!isActive()) return;
      lastClient = { x: clientX, y: clientY };
      // Immediate resolve on tap (no prior pointermove required for touch)
      const p = resolvePlacement(clientX, clientY);
      if (!p) {
        showToast('배치할 위치를 찾지 못했습니다.');
        return;
      }
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      if (!Array.isArray(nextDoc.mep)) nextDoc.mep = [];
      const code = global.HashinSchema.nextMepCode(nextDoc.mep, p.item.prefix);
      const id = global.HashinSchema.generateId('mep');
      const rec = {
        id,
        code,
        category: p.item.category,
        type: p.item.type,
        tag: p.item.tag,
        mount: p.item.mount,
        x: p.x,
        y: p.y,
        elevZ: p.elevZ,
        widthMm: p.item.widthMm,
        depthMm: p.item.depthMm,
        heightMm: p.item.heightMm,
        rotDeg: p.rotDeg,
        status: activeStatus,
        memo: ''
      };
      if (p.hostWallId) {
        rec.hostWallId = p.hostWallId;
        rec.wallOffsetMm = p.wallOffsetMm;
      }
      nextDoc.mep.push(rec);
      const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
      if (ok) {
        const msg = p.hostWallCode
          ? (code + ' ' + p.item.label + ' · ' + p.hostWallCode + ' +' + p.wallOffsetMm.toLocaleString('ko-KR') + 'mm')
          : (code + ' ' + p.item.label + ' 배치됨');
        showToast(msg);
        onCommit(rec);
      }
      clearPreview();
    }

    function refresh() {
      if (!isActive()) { clearPreview(); return; }
      if (lastClient) handleHover(lastClient.x, lastClient.y);
    }

    return {
      isActive,
      setActiveType,
      getActiveType,
      setActiveStatus: (st) => { activeStatus = (st === 'demo' || st === 'new') ? st : 'keep'; },
      getActiveStatus: () => activeStatus,
      handleHover,
      handleTap,
      clearPreview,
      refresh
    };
  }

  global.HashinMepDraft = { createMepDrafter, snapToWallFace };
})(window);
