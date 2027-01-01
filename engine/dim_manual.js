(function (global) {
  'use strict';

  function fmtMm(v) {
    return Math.round(Number(v) || 0).toLocaleString('ko-KR');
  }

  function createManualDimensions(world, interact, labelLayer, options) {
    const THREE = global.THREE;
    const opts = options || {};
    const showToast = typeof opts.showToast === 'function' ? opts.showToast : function () {};
    const onLiveChange = typeof opts.onLiveChange === 'function' ? opts.onLiveChange : function () {};

    const dimGroup = new THREE.Group();
    dimGroup.name = 'manualDimensions';
    world.scene.add(dimGroup);

    const previewGroup = new THREE.Group();
    previewGroup.name = 'dimDraftPreview';
    world.scene.add(previewGroup);

    let startPt = null;
    let visiblePref = global.HashinStorage && global.HashinStorage.loadDimsVisible
      ? global.HashinStorage.loadDimsVisible()
      : true;
    const badgePool = new Map();
    const segmentMeta = []; // { id, a, b, mid }

    function isActive() {
      const s = global.HashinState.getSnapshot();
      return s.appMode === 'measure' && s.activeTool === 'dim';
    }

    function clearGroup(g) {
      if (global.HashinGeometry && global.HashinGeometry.clearGroup) global.HashinGeometry.clearGroup(g);
    }

    function clearPreview() {
      clearGroup(previewGroup);
      startPt = null;
      onLiveChange('');
      world.scheduleRender();
    }

    function collectSnapPoints() {
      const doc = global.HashinState.getSnapshot().doc || {};
      const pts = [];
      const walls = Array.isArray(doc.walls) ? doc.walls : [];
      walls.forEach((w) => {
        const p1 = w.p1 || { x: 0, y: 0 }, p2 = w.p2 || { x: 0, y: 0 };
        const x1 = Number(p1.x) || 0, y1 = Number(p1.y) || 0;
        const x2 = Number(p2.x) || 0, y2 = Number(p2.y) || 0;
        const h = Math.max(300, Number(w.heightMm) || 2400);
        pts.push({ x: x1, y: y1, z: 0 }, { x: x2, y: y2, z: 0 });
        pts.push({ x: x1, y: y1, z: h }, { x: x2, y: y2, z: h });
        pts.push({ x: (x1 + x2) * 0.5, y: (y1 + y2) * 0.5, z: 0 });
      });
      (doc.columns || []).forEach((c) => {
        const cx = Number(c.x) || 0, cy = Number(c.y) || 0;
        const hw = (Number(c.widthMm) || 400) * 0.5, hd = (Number(c.depthMm) || 400) * 0.5;
        const a = ((Number(c.rotationDeg) || 0) * Math.PI) / 180;
        const ca = Math.cos(a), sa = Math.sin(a);
        pts.push({ x: cx, y: cy, z: 0 });
        [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].forEach(([lx, ly]) => {
          pts.push({ x: cx + lx * ca - ly * sa, y: cy + lx * sa + ly * ca, z: 0 });
        });
      });
      (doc.beams || []).forEach((b) => {
        const s = b.start || { x: 0, y: 0 }, e = b.end || { x: 0, y: 0 };
        const z = Number(b.ceilingMm) || 2400;
        pts.push({ x: Number(s.x) || 0, y: Number(s.y) || 0, z }, { x: Number(e.x) || 0, y: Number(e.y) || 0, z });
      });
      (doc.openings || []).forEach((o) => {
        const w = walls.find((x) => x.id === o.wallId);
        if (!w) return;
        const b = global.HashinOpeningView ? global.HashinOpeningView.getWallBasis(w) : null;
        if (!b) return;
        const ow = Number(o.widthMm) || 900;
        const off = Number(o.offsetMm) || 0;
        const z0 = Math.max(0, Number(o.sillMm) || 0);
        const z1 = z0 + (Number(o.heightMm) || 2100);
        [off - ow * 0.5, off + ow * 0.5].forEach((sOff) => {
          pts.push({ x: b.p1.x + b.ux * sOff, y: b.p1.y + b.uy * sOff, z: z0 });
          pts.push({ x: b.p1.x + b.ux * sOff, y: b.p1.y + b.uy * sOff, z: z1 });
        });
      });
      return pts;
    }

    function project(pt) {
      const rect = world.domElement.getBoundingClientRect();
      const v = new THREE.Vector3(pt.x, pt.y, pt.z).project(world.getActiveCamera());
      return { x: (v.x * 0.5 + 0.5) * rect.width + rect.left, y: (-v.y * 0.5 + 0.5) * rect.height + rect.top, z: v.z };
    }

    function snapPointer(clientX, clientY) {
      const pts = collectSnapPoints();
      let best = null;
      let bestPx = 24;
      for (let i = 0; i < pts.length; i += 1) {
        const sc = project(pts[i]);
        if (sc.z < -1 || sc.z > 1) continue;
        const d = Math.hypot(clientX - sc.x, clientY - sc.y);
        if (d < bestPx) { bestPx = d; best = { x: Math.round(pts[i].x), y: Math.round(pts[i].y), z: Math.round(pts[i].z), snapped: true }; }
      }
      if (best) return best;
      const fh = interact.raycastFloorMm(clientX, clientY);
      return fh ? { x: Math.round(fh.x), y: Math.round(fh.y), z: 0, snapped: false } : null;
    }

    function renderPreview(curPt) {
      clearGroup(previewGroup);
      if (!curPt) { onLiveChange(startPt ? '끝점 탭' : '시작점 탭'); return; }
      const dotMat = new THREE.MeshBasicMaterial({ color: curPt.snapped ? 0x38bdf8 : 0xe2e8f0, depthTest: false });
      const dot = new THREE.Mesh(new THREE.SphereGeometry(curPt.snapped ? 42 : 28, 12, 12), dotMat);
      dot.position.set(curPt.x, curPt.y, curPt.z + 18);
      dot.renderOrder = 85;
      previewGroup.add(dot);

      if (startPt) {
        const sd = new THREE.Mesh(new THREE.SphereGeometry(38, 12, 12), new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false }));
        sd.position.set(startPt.x, startPt.y, startPt.z + 18);
        sd.renderOrder = 85;
        previewGroup.add(sd);

        const geo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(startPt.x, startPt.y, startPt.z + 18),
          new THREE.Vector3(curPt.x, curPt.y, curPt.z + 18)
        ]);
        const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: 0x38bdf8, dashSize: 90, gapSize: 55, depthTest: false }));
        line.computeLineDistances();
        line.renderOrder = 84;
        previewGroup.add(line);
        const dist = Math.hypot(curPt.x - startPt.x, curPt.y - startPt.y, curPt.z - startPt.z);
        onLiveChange(fmtMm(dist) + ' mm');
      } else {
        onLiveChange(curPt.snapped ? '스냅 준비 · 시작점 탭' : '시작점 탭');
      }
      world.scheduleRender();
    }

    function commitPair(p1, p2) {
      const len = Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z));
      if (len < 10) { showToast('길이가 너무 짧습니다'); return false; }
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      if (!Array.isArray(nextDoc.dimensions)) nextDoc.dimensions = [];
      const code = global.HashinSchema.nextDimensionCode(nextDoc.dimensions);
      nextDoc.dimensions.push({
        id: global.HashinSchema.generateId('dim'),
        code,
        start: { x: p1.x, y: p1.y, z: p1.z },
        end: { x: p2.x, y: p2.y, z: p2.z },
        lengthMm: len,
        valueMm: len,
        source: 'manual'
      });
      if (!global.HashinState.setDocument(nextDoc, { reason: 'doc' })) return false;
      showToast(code + ' · ' + fmtMm(len) + 'mm');
      clearPreview();
      return true;
    }

    function syncBadges() {
      const snap = global.HashinState.getSnapshot();
      const activeIds = new Set();
      if (!visiblePref) { badgePool.forEach((el) => { el.hidden = true; }); return; }
      for (let i = 0; i < segmentMeta.length; i += 1) {
        const m = segmentMeta[i];
        activeIds.add(m.id);
        let el = badgePool.get(m.id);
        if (!el) {
          el = document.createElement('span');
          el.className = 'dim-badge manual';
          labelLayer.appendChild(el);
          badgePool.set(m.id, el);
        }
        el.textContent = fmtMm(m.len);
        el.className = 'dim-badge manual' + (snap.selectedId === m.id ? ' selected' : '');
        const sc = project(m.mid);
        const vis = sc.z >= -1 && sc.z <= 1 && sc.x >= -40 && sc.x <= global.innerWidth + 40 && sc.y >= -40 && sc.y <= global.innerHeight + 40;
        el.hidden = !vis;
        if (vis) { el.style.left = Math.round(sc.x) + 'px'; el.style.top = Math.round(sc.y) + 'px'; }
      }
      badgePool.forEach((el, id) => { if (!activeIds.has(id)) { el.remove(); badgePool.delete(id); } });
    }

    function sync() {
      clearGroup(dimGroup);
      segmentMeta.length = 0;
      if (!visiblePref) { syncBadges(); world.scheduleRender(); return; }
      const snap = global.HashinState.getSnapshot();
      const dims = (snap.doc && Array.isArray(snap.doc.dimensions)) ? snap.doc.dimensions : [];
      for (let i = 0; i < dims.length; i += 1) {
        const dm = dims[i];
        if (!dm || !dm.start || !dm.end) continue;
        const a = new THREE.Vector3(dm.start.x, dm.start.y, (dm.start.z || 0) + 20);
        const b = new THREE.Vector3(dm.end.x, dm.end.y, (dm.end.z || 0) + 20);
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = dir.length();
        if (len < 1) continue;
        dir.normalize();
        const isSel = snap.selectedId === dm.id;
        const mat = new THREE.LineBasicMaterial({ color: isSel ? 0x38bdf8 : 0xf8fafc, transparent: true, opacity: isSel ? 1 : 0.9, depthTest: false });
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mat);
        line.renderOrder = isSel ? 82 : 68;
        dimGroup.add(line);

        const perp = Math.abs(dir.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(-dir.y, dir.x, 0).normalize();
        const tk = perp.multiplyScalar(55);
        const ticks = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([a.clone().sub(tk), a.clone().add(tk), b.clone().sub(tk), b.clone().add(tk)]), mat);
        ticks.renderOrder = 69;
        dimGroup.add(ticks);

        segmentMeta.push({ id: dm.id, code: dm.code, a, b, len: dm.lengthMm || len, mid: a.clone().add(b).multiplyScalar(0.5) });
      }
      syncBadges();
      world.scheduleRender();
    }

    function hitTestDim(clientX, clientY) {
      if (!visiblePref) return null;
      let bestId = null;
      let bestD = 18;
      for (let i = 0; i < segmentMeta.length; i += 1) {
        const m = segmentMeta[i];
        const pa = project(m.a), pb = project(m.b);
        const dx = pb.x - pa.x, dy = pb.y - pa.y;
        const l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((clientX - pa.x) * dx + (clientY - pa.y) * dy) / l2)) : 0;
        const px = pa.x + t * dx, py = pa.y + t * dy;
        const d = Math.hypot(clientX - px, clientY - py);
        if (d < bestD) { bestD = d; bestId = m.id; }
      }
      return bestId;
    }

    function findById(id) {
      if (!id) return null;
      const arr = (global.HashinState.getSnapshot().doc && global.HashinState.getSnapshot().doc.dimensions) || [];
      return arr.find((d) => d.id === id) || null;
    }

    function deleteById(id) {
      const dm = findById(id);
      if (!dm) return false;
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      const idx = (nextDoc.dimensions || []).findIndex((d) => d.id === id);
      if (idx < 0) return false;
      nextDoc.dimensions.splice(idx, 1);
      if (!global.HashinState.setDocument(nextDoc, { reason: 'doc' })) return false;
      global.HashinState.setSelectedId(null);
      showToast((dm.code || '치수') + ' 삭제됨');
      return true;
    }

    function handleHover(cx, cy) {
      if (!isActive()) return;
      renderPreview(snapPointer(cx, cy));
    }

    function handleTap(cx, cy) {
      if (!isActive()) return false;
      const pt = snapPointer(cx, cy);
      if (!pt) { showToast('도면 위 점을 탭하세요'); return false; }
      if (!startPt) {
        startPt = pt;
        renderPreview(pt);
        showToast('끝점을 탭하세요');
        return true;
      }
      return commitPair(startPt, pt);
    }

    const unsubRender = world.onAfterRender(syncBadges);
    const onKey = (e) => {
      if (e.key === 'Escape' && isActive()) { clearPreview(); global.HashinState.setActiveTool('select'); showToast('선택 도구 활성'); }
    };
    global.addEventListener('keydown', onKey);

    return {
      isActive, sync, clearPreview, handleHover, handleTap, hitTestDim, findById, commitPair,
      getSelectedDim: () => findById(global.HashinState.getSnapshot().selectedId),
      deleteSelectedDim: () => deleteById(global.HashinState.getSnapshot().selectedId),
      setVisible: (v) => { visiblePref = Boolean(v); sync(); },
      isVisible: () => visiblePref,
      getDebugState: () => ({ visible: visiblePref, count: segmentMeta.length, codes: segmentMeta.map((m) => m.code) }),
      refresh: () => { if (!isActive()) clearPreview(); },
      dispose: () => { unsubRender(); global.removeEventListener('keydown', onKey); clearPreview(); clearGroup(dimGroup); world.scene.remove(dimGroup); world.scene.remove(previewGroup); badgePool.forEach((el) => el.remove()); }
    };
  }

  global.HashinDimManual = { createManualDimensions };
})(window);
