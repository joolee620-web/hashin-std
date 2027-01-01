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
    const onTouchPill = typeof opts.onTouchPill === 'function' ? opts.onTouchPill : function () {};

    const dimGroup = new THREE.Group();
    dimGroup.name = 'manualDimensions';
    world.scene.add(dimGroup);

    const previewGroup = new THREE.Group();
    previewGroup.name = 'dimDraftPreview';
    world.scene.add(previewGroup);

    let startPt = null;
    let lockedKey = null;
    let snapMode = 'all';
    let visiblePref = global.HashinStorage && global.HashinStorage.loadDimsVisible
      ? global.HashinStorage.loadDimsVisible()
      : true;
    const badgePool = new Map();
    const segmentMeta = []; // { id, code, oa, ob, len, mid, offsetMm }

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
      lockedKey = null;
      onTouchPill(null);
      onLiveChange('');
      world.scheduleRender();
    }

    function project(pt) {
      const rect = world.domElement.getBoundingClientRect();
      const v = new THREE.Vector3(pt.x, pt.y, pt.z || 0).project(world.getActiveCamera());
      return { x: (v.x * 0.5 + 0.5) * rect.width + rect.left, y: (-v.y * 0.5 + 0.5) * rect.height + rect.top, z: v.z };
    }

    function snapPointer(clientX, clientY, isTouch) {
      const doc = global.HashinState.getSnapshot().doc || {};
      const res = global.HashinDimSnap.resolveSnap({
        doc,
        clientX,
        clientY,
        isTouch: Boolean(isTouch),
        project,
        raycastFloor: interact && interact.raycastFloorMm ? interact.raycastFloorMm : null,
        startPt,
        snapMode,
        lockedKey
      });
      lockedKey = res && res.key ? res.key : null;
      return res;
    }

    function collectLanes(dims, doc, skipId) {
      const lanes = [];
      for (let i = 0; i < dims.length; i += 1) {
        const d = dims[i];
        if (!d || d.id === skipId || !d.start || !d.end) continue;
        const { ux, uy, nx, ny, len } = global.HashinDimSnap.getPerpNormal(d.start, d.end);
        const off = (typeof d.offsetMm === 'number' && Number.isFinite(d.offsetMm))
          ? d.offsetMm
          : global.HashinDimSnap.computeAutoOffsetMm(d.start, d.end, doc, lanes);
        lanes.push({
          ux, uy, nx, ny, len,
          mx: ((d.start.x || 0) + (d.end.x || 0)) * 0.5,
          my: ((d.start.y || 0) + (d.end.y || 0)) * 0.5,
          offsetMm: off
        });
      }
      return lanes;
    }

    function drawOffsetCadDim(group, p1, p2, offsetMm, color, opacity, isSel, isDashed) {
      const { ux, uy, nx, ny, len } = global.HashinDimSnap.getPerpNormal(p1, p2);
      if (len < 1) return null;
      const z1 = (p1.z || 0) + 20, z2 = (p2.z || 0) + 20;
      const sign = offsetMm >= 0 ? 1 : -1;
      const extTail = sign * 50;
      const gap = sign * 24;

      const a0 = new THREE.Vector3(p1.x + nx * gap, p1.y + ny * gap, z1);
      const b0 = new THREE.Vector3(p2.x + nx * gap, p2.y + ny * gap, z2);
      const oa = new THREE.Vector3(p1.x + nx * offsetMm, p1.y + ny * offsetMm, z1);
      const ob = new THREE.Vector3(p2.x + nx * offsetMm, p2.y + ny * offsetMm, z2);
      const ea = new THREE.Vector3(p1.x + nx * (offsetMm + extTail), p1.y + ny * (offsetMm + extTail), z1);
      const eb = new THREE.Vector3(p2.x + nx * (offsetMm + extTail), p2.y + ny * (offsetMm + extTail), z2);

      const lineMat = isDashed
        ? new THREE.LineDashedMaterial({ color, dashSize: 90, gapSize: 55, transparent: true, opacity, depthTest: false })
        : new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
      const dimLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([oa, ob]), lineMat);
      if (isDashed) dimLine.computeLineDistances();
      dimLine.renderOrder = isSel ? 82 : 68;
      group.add(dimLine);

      // Thin CAD extension lines
      const extMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: opacity * 0.65, depthTest: false });
      const extSegs = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([a0, ea, b0, eb]), extMat);
      extSegs.renderOrder = isSel ? 81 : 67;
      group.add(extSegs);

      // 45° diagonal CAD end ticks
      const tickHalf = 52;
      const tx = (ux + nx) * 0.7071 * tickHalf;
      const ty = (uy + ny) * 0.7071 * tickHalf;
      const tk = new THREE.Vector3(tx, ty, 0);
      const tickMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
      const ticks = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
        oa.clone().sub(tk), oa.clone().add(tk),
        ob.clone().sub(tk), ob.clone().add(tk)
      ]), tickMat);
      ticks.renderOrder = isSel ? 83 : 69;
      group.add(ticks);

      return { oa, ob, mid: oa.clone().add(ob).multiplyScalar(0.5), len };
    }

    function addRing(x, y, z, r, color) {
      const segs = 16, arr = [];
      for (let i = 0; i < segs; i += 1) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        arr.push(new THREE.Vector3(x + Math.cos(a0) * r, y + Math.sin(a0) * r, z));
        arr.push(new THREE.Vector3(x + Math.cos(a1) * r, y + Math.sin(a1) * r, z));
      }
      const ring = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(arr), new THREE.LineBasicMaterial({ color, depthTest: false }));
      ring.renderOrder = 85;
      previewGroup.add(ring);
    }

    function addSnapMarker(pt, color, withOuterRing) {
      const z = (pt.z || 0) + 24;
      const mat = new THREE.LineBasicMaterial({ color, depthTest: false });
      const r = pt.snapped ? 54 : 32;
      let geo;
      if (pt.kind === 'corner' || pt.kind === 'endpoint') {
        const sq = [[-r, -r], [r, -r], [r, -r], [r, r], [r, r], [-r, r], [-r, r], [-r, -r]];
        geo = new THREE.BufferGeometry().setFromPoints(sq.map(([dx, dy]) => new THREE.Vector3(pt.x + dx, pt.y + dy, z)));
      } else if (pt.kind === 'mid') {
        const dm = [[0, -r], [r, 0], [r, 0], [0, r], [0, r], [-r, 0], [-r, 0], [0, -r]];
        geo = new THREE.BufferGeometry().setFromPoints(dm.map(([dx, dy]) => new THREE.Vector3(pt.x + dx, pt.y + dy, z)));
      } else {
        const segs = 12, arr = [];
        for (let i = 0; i < segs; i += 1) {
          const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
          arr.push(new THREE.Vector3(pt.x + Math.cos(a0) * r, pt.y + Math.sin(a0) * r, z));
          arr.push(new THREE.Vector3(pt.x + Math.cos(a1) * r, pt.y + Math.sin(a1) * r, z));
        }
        geo = new THREE.BufferGeometry().setFromPoints(arr);
      }
      const marker = new THREE.LineSegments(geo, mat);
      marker.renderOrder = 86;
      previewGroup.add(marker);
      if (withOuterRing && pt.snapped) addRing(pt.x, pt.y, z, r + 34, pt.ortho ? 0xfbbf24 : 0x7dd3fc);
    }

    function addOrthoGuide(p1, orthoAxis) {
      const span = 2800, z = (p1.z || 0) + 18;
      const gLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(p1.x - orthoAxis.ux * span, p1.y - orthoAxis.uy * span, z),
          new THREE.Vector3(p1.x + orthoAxis.ux * span, p1.y + orthoAxis.uy * span, z)
        ]),
        new THREE.LineDashedMaterial({ color: 0x22d3ee, dashSize: 120, gapSize: 70, transparent: true, opacity: 0.72, depthTest: false })
      );
      gLine.computeLineDistances();
      gLine.renderOrder = 83;
      previewGroup.add(gLine);
    }

    function renderPreview(curPt, touchClient) {
      clearGroup(previewGroup);
      if (!curPt) { onTouchPill(null); onLiveChange(startPt ? '끝점 탭' : '시작점 탭'); return; }
      const primaryColor = curPt.ortho ? 0xfbbf24 : (curPt.snapped ? 0x38bdf8 : 0xe2e8f0);
      addSnapMarker(curPt, primaryColor, true);

      let dist = null;
      const tag = curPt.snapped && curPt.snapLabel ? curPt.snapLabel : '';
      if (startPt) {
        addSnapMarker(startPt, 0x38bdf8, false);
        if (curPt.ortho && curPt.orthoAxis) addOrthoGuide(startPt, curPt.orthoAxis);
        const snap = global.HashinState.getSnapshot();
        const doc = snap.doc || {};
        const dims = Array.isArray(doc.dimensions) ? doc.dimensions : [];
        const off = global.HashinDimSnap.computeAutoOffsetMm(startPt, curPt, doc, collectLanes(dims, doc, null));
        drawOffsetCadDim(previewGroup, startPt, curPt, off, curPt.ortho ? 0xfbbf24 : 0x38bdf8, 0.92, true, true);
        dist = Math.hypot(curPt.x - startPt.x, curPt.y - startPt.y, (curPt.z || 0) - (startPt.z || 0));
        onLiveChange((tag ? '스냅: ' + tag + ' · ' : '') + fmtMm(dist) + ' mm');
      } else {
        onLiveChange(tag ? ('스냅: ' + tag + ' · 시작점 탭') : '시작점 탭');
      }

      if (touchClient) {
        onTouchPill({ x: touchClient.x, y: touchClient.y, kind: curPt.kind, label: tag || '자유', snapped: Boolean(curPt.snapped), ortho: Boolean(curPt.ortho), distMm: dist !== null ? Math.round(dist) : null });
      } else {
        onTouchPill(null);
      }
      world.scheduleRender();
    }

    function commitPair(p1, p2) {
      const len = Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y, (p2.z || 0) - (p1.z || 0)));
      if (len < 10) { showToast('길이가 너무 짧습니다'); return false; }
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      if (!Array.isArray(nextDoc.dimensions)) nextDoc.dimensions = [];
      const code = global.HashinSchema.nextDimensionCode(nextDoc.dimensions);
      const offsetMm = global.HashinDimSnap.computeAutoOffsetMm(p1, p2, nextDoc, collectLanes(nextDoc.dimensions, nextDoc, null));
      nextDoc.dimensions.push({
        id: global.HashinSchema.generateId('dim'),
        code,
        start: { x: p1.x, y: p1.y, z: p1.z || 0 },
        end: { x: p2.x, y: p2.y, z: p2.z || 0 },
        lengthMm: len,
        valueMm: len,
        offsetMm,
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
      const doc = snap.doc || {};
      const dims = Array.isArray(doc.dimensions) ? doc.dimensions : [];
      const placedLanes = [];
      for (let i = 0; i < dims.length; i += 1) {
        const dm = dims[i];
        if (!dm || !dm.start || !dm.end) continue;
        const { ux, uy, nx, ny, len } = global.HashinDimSnap.getPerpNormal(dm.start, dm.end);
        const off = (typeof dm.offsetMm === 'number' && Number.isFinite(dm.offsetMm))
          ? dm.offsetMm
          : global.HashinDimSnap.computeAutoOffsetMm(dm.start, dm.end, doc, placedLanes);
        placedLanes.push({ ux, uy, nx, ny, len, mx: ((dm.start.x || 0) + (dm.end.x || 0)) * 0.5, my: ((dm.start.y || 0) + (dm.end.y || 0)) * 0.5, offsetMm: off });

        const isSel = snap.selectedId === dm.id;
        const geo = drawOffsetCadDim(dimGroup, dm.start, dm.end, off, isSel ? 0x7dd3fc : 0x38bdf8, isSel ? 1 : 0.9, isSel, false);
        if (geo) segmentMeta.push({ id: dm.id, code: dm.code, oa: geo.oa, ob: geo.ob, len: dm.lengthMm || len, mid: geo.mid, offsetMm: off });
      }
      syncBadges();
      world.scheduleRender();
    }

    function updateOffset(id, transformFn) {
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      const arr = nextDoc.dimensions || [];
      const dm = arr.find((d) => d.id === id);
      if (!dm) return false;
      const curOff = (typeof dm.offsetMm === 'number' && Number.isFinite(dm.offsetMm))
        ? dm.offsetMm
        : global.HashinDimSnap.computeAutoOffsetMm(dm.start, dm.end, nextDoc, collectLanes(arr, nextDoc, id));
      dm.offsetMm = Math.round(transformFn(curOff));
      return global.HashinState.setDocument(nextDoc, { reason: 'doc' });
    }

    function hitTestDim(clientX, clientY) {
      if (!visiblePref) return null;
      let bestId = null, bestD = 26;
      for (let i = 0; i < segmentMeta.length; i += 1) {
        const m = segmentMeta[i];
        const pa = project(m.oa), pb = project(m.ob), pm = project(m.mid);
        const dm = Math.hypot(clientX - pm.x, clientY - pm.y);
        if (dm < 26 && dm < bestD) { bestD = dm; bestId = m.id; }
        const dx = pb.x - pa.x, dy = pb.y - pa.y, l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((clientX - pa.x) * dx + (clientY - pa.y) * dy) / l2)) : 0;
        const d = Math.hypot(clientX - (pa.x + t * dx), clientY - (pa.y + t * dy));
        if (d < 20 && d < bestD) { bestD = d; bestId = m.id; }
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

    function handleHover(cx, cy, pointerType) {
      if (!isActive()) return;
      const isTouch = pointerType === 'touch';
      renderPreview(snapPointer(cx, cy, isTouch), isTouch ? { x: cx, y: cy } : null);
    }

    function handleTap(cx, cy, pointerType) {
      if (!isActive()) return false;
      const isTouch = pointerType === 'touch' || pointerType === undefined;
      const pt = snapPointer(cx, cy, isTouch);
      if (!pt) { showToast('도면 위 점을 탭하세요'); return false; }
      if (!startPt) {
        startPt = pt;
        renderPreview(pt, isTouch ? { x: cx, y: cy } : null);
        showToast(pt.snapped ? ('스냅(' + pt.snapLabel + ') · 끝점을 탭하세요') : '끝점을 탭하세요');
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
      isActive, sync, clearPreview, handleHover, handleTap, hitTestDim, findById, commitPair, snapPointer,
      flipOffset: (id) => updateOffset(id, (v) => -v),
      stepOffset: (id, delta) => updateOffset(id, (v) => v + (v >= 0 ? delta : -delta)),
      setSnapMode: (m) => { snapMode = (m === 'center' || m === 'outer') ? m : 'all'; lockedKey = null; return snapMode; },
      getSnapMode: () => snapMode,
      getSelectedDim: () => findById(global.HashinState.getSnapshot().selectedId),
      deleteSelectedDim: () => deleteById(global.HashinState.getSnapshot().selectedId),
      setVisible: (v) => { visiblePref = Boolean(v); sync(); },
      isVisible: () => visiblePref,
      getDebugState: () => ({
        visible: visiblePref, snapMode, count: segmentMeta.length, hasStart: Boolean(startPt),
        items: segmentMeta.map((m) => ({ id: m.id, code: m.code, len: m.len, offsetMm: m.offsetMm, mid: { x: Math.round(m.mid.x), y: Math.round(m.mid.y) } }))
      }),
      refresh: () => { if (!isActive()) clearPreview(); },
      dispose: () => { unsubRender(); global.removeEventListener('keydown', onKey); clearPreview(); clearGroup(dimGroup); world.scene.remove(dimGroup); world.scene.remove(previewGroup); badgePool.forEach((el) => el.remove()); }
    };
  }

  global.HashinDimManual = { createManualDimensions };
})(window);
