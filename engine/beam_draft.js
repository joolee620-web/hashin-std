(function (global) {
  'use strict';

  const ENDPOINT_SNAP_MM = 320;
  const WALL_FACE_SNAP_MM = 220;
  const AXIS_SNAP_DEG = 12;
  const MIN_SIZE_MM = 50;
  const MAX_SIZE_MM = 2000;
  const MIN_BEAM_LEN_MM = 100;

  function createBeamDrafter(world, interact, options) {
    const THREE = global.THREE;
    const opts = options || {};
    const showToast = typeof opts.showToast === 'function' ? opts.showToast : function () {};
    const onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function () {};

    const previewGroup = new THREE.Group();
    previewGroup.name = 'beamDraftPreview';
    world.scene.add(previewGroup);

    let activeMode = false;
    let widthMm = 200;
    let depthMm = 400;
    let ceilingMm = 2400;
    let startPt = null;
    let lastEndPt = null;

    function isActive() {
      const s = global.HashinState.getSnapshot();
      return s.appMode === 'measure' && s.activeTool === 'column' && activeMode;
    }

    function setSubModeEnabled(on) {
      activeMode = Boolean(on);
      if (!activeMode) {
        startPt = null;
        lastEndPt = null;
        clearPreview();
      }
      onStateChange();
    }

    function clearPreview() {
      if (global.HashinGeometry && typeof global.HashinGeometry.clearGroup === 'function') {
        global.HashinGeometry.clearGroup(previewGroup);
      }
      previewGroup.visible = false;
      world.scheduleRender();
    }

    function getCeilingMm() {
      const doc = global.HashinState.getSnapshot().doc;
      ceilingMm = Number(doc && doc.project && doc.project.ceilingHeightMm) || ceilingMm || 2400;
      return ceilingMm;
    }

    function pickBeamPoint(clientX, clientY) {
      const ceilZ = getCeilingMm();
      const rect = world.domElement.getBoundingClientRect();
      if (rect.width && rect.height && world.entityGroup && world.entityGroup.children.length) {
        const ndc = new THREE.Vector2(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        const rc = new THREE.Raycaster();
        rc.setFromCamera(ndc, world.getActiveCamera());
        const hits = rc.intersectObjects(world.entityGroup.children, true);
        for (let i = 0; i < hits.length; i += 1) {
          let obj = hits[i].object;
          while (obj) {
            if (obj.userData && obj.userData.type === 'wall' && hits[i].point) {
              return { x: hits[i].point.x, y: hits[i].point.y, source: 'wall-mesh' };
            }
            obj = obj.parent;
          }
        }
      }
      const planeHit = interact.raycastPlaneZ
        ? interact.raycastPlaneZ(clientX, clientY, ceilZ)
        : interact.raycastFloorMm(clientX, clientY);
      return planeHit ? { x: planeHit.x, y: planeHit.y, source: 'ceiling-plane' } : null;
    }

    function snapPoint(raw, anchor) {
      const doc = global.HashinState.getSnapshot().doc || {};
      const walls = Array.isArray(doc.walls) ? doc.walls : [];
      const cols = Array.isArray(doc.columns) ? doc.columns : [];

      let best = null;
      let bestDist = ENDPOINT_SNAP_MM;

      function tryCandidate(x, y, type) {
        const d = Math.hypot(raw.x - x, raw.y - y);
        if (d <= bestDist) {
          bestDist = d;
          best = { x: Math.round(x), y: Math.round(y), snapType: type };
        }
      }

      for (let i = 0; i < cols.length; i += 1) {
        tryCandidate(Number(cols[i].x) || 0, Number(cols[i].y) || 0, 'column');
      }
      for (let i = 0; i < walls.length; i += 1) {
        const w = walls[i];
        if (!w || !w.p1 || !w.p2) continue;
        tryCandidate(w.p1.x, w.p1.y, 'corner');
        tryCandidate(w.p2.x, w.p2.y, 'corner');
      }
      if (best) return best;

      // Wall face snap
      let bestFace = null;
      let bestFaceDist = WALL_FACE_SNAP_MM;
      for (let i = 0; i < walls.length; i += 1) {
        const w = walls[i];
        if (!w || !w.p1 || !w.p2) continue;
        const dx = w.p2.x - w.p1.x;
        const dy = w.p2.y - w.p1.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const t = Math.max(0, Math.min(1, ((raw.x - w.p1.x) * dx + (raw.y - w.p1.y) * dy) / (len * len)));
        const px = w.p1.x + dx * t;
        const py = w.p1.y + dy * t;
        const dist = Math.hypot(raw.x - px, raw.y - py);
        if (dist <= bestFaceDist) {
          bestFaceDist = dist;
          bestFace = { x: Math.round(px), y: Math.round(py), snapType: 'wall' };
        }
      }
      if (bestFace) return bestFace;

      // ±12° X/Y axis snap relative to anchor
      let x = raw.x;
      let y = raw.y;
      if (anchor) {
        const dx = x - anchor.x;
        const dy = y - anchor.y;
        const len = Math.hypot(dx, dy);
        if (len > 10) {
          const deg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
          const toX = Math.min(deg, Math.abs(180 - deg));
          const toY = Math.abs(90 - deg);
          if (toX <= AXIS_SNAP_DEG) {
            y = anchor.y;
          } else if (toY <= AXIS_SNAP_DEG) {
            x = anchor.x;
          }
        }
      }
      return { x: Math.round(x), y: Math.round(y), snapType: 'free' };
    }

    function renderHoverMarker(pt) {
      clearPreview();
      if (!pt) return;
      const ceilZ = getCeilingMm();
      previewGroup.visible = true;
      const ringGeo = new THREE.RingGeometry(55, 85, 24);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(pt.x, pt.y, ceilZ + 12);
      ring.renderOrder = 81;
      previewGroup.add(ring);
      const dotGeo = new THREE.SphereGeometry(28, 10, 10);
      const dotMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false });
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.set(pt.x, pt.y, ceilZ + 12);
      dot.renderOrder = 82;
      previewGroup.add(dot);
      world.scheduleRender();
    }

    function renderPreview(p1, p2) {
      clearPreview();
      if (!p1) return;
      previewGroup.visible = true;
      const ceilZ = getCeilingMm();
      const botZ = Math.max(0, ceilZ - depthMm);
      const actualH = Math.max(50, ceilZ - botZ);

      const dotGeo = new THREE.SphereGeometry(48, 12, 12);
      const dotMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false });
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.set(p1.x, p1.y, ceilZ + 10);
      dot.renderOrder = 80;
      previewGroup.add(dot);

      if (!p2) {
        world.scheduleRender();
        return;
      }
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 10) {
        world.scheduleRender();
        return;
      }
      const ang = Math.atan2(dy, dx);
      const boxGeo = new THREE.BoxGeometry(len, widthMm, actualH);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.position.set((p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5, (ceilZ + botZ) * 0.5);
      mesh.rotation.z = ang;
      mesh.renderOrder = 70;
      previewGroup.add(mesh);

      const edgeGeo = new THREE.EdgesGeometry(boxGeo);
      const edgeMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        depthTest: false
      });
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      edges.position.copy(mesh.position);
      edges.rotation.copy(mesh.rotation);
      edges.renderOrder = 72;
      previewGroup.add(edges);
      world.scheduleRender();
    }

    function commitBeam(p1, p2) {
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (len < MIN_BEAM_LEN_MM) {
        showToast('보 길이가 너무 짧습니다 (' + Math.round(len) + 'mm)');
        return false;
      }
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      if (!Array.isArray(nextDoc.beams)) nextDoc.beams = [];
      const docCeil = Number(nextDoc.project && nextDoc.project.ceilingHeightMm) || ceilingMm;
      const code = global.HashinSchema.nextBeamCode(nextDoc.beams);
      const beam = {
        id: global.HashinSchema.generateId('bm'),
        code: code,
        start: { x: Math.round(p1.x), y: Math.round(p1.y) },
        end: { x: Math.round(p2.x), y: Math.round(p2.y) },
        widthMm: widthMm,
        depthMm: depthMm,
        ceilingMm: docCeil
      };
      nextDoc.beams.push(beam);
      const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
      if (!ok) return false;
      showToast(code + ' 배치 (' + widthMm + '×' + depthMm + ', ' + Math.round(len) + 'mm)');
      startPt = null;
      lastEndPt = null;
      clearPreview();
      onStateChange();
      return true;
    }

    function handleHover(clientX, clientY) {
      if (!isActive()) return;
      const hit = pickBeamPoint(clientX, clientY);
      if (!hit) return;
      const pt = snapPoint({ x: hit.x, y: hit.y }, startPt);
      if (!startPt) {
        renderHoverMarker(pt);
        return;
      }
      lastEndPt = pt;
      renderPreview(startPt, pt);
    }

    function handleTap(clientX, clientY) {
      if (!isActive()) return;
      const hit = pickBeamPoint(clientX, clientY);
      if (!hit) return;
      const pt = snapPoint({ x: hit.x, y: hit.y }, startPt);
      if (!startPt) {
        startPt = pt;
        lastEndPt = pt;
        renderPreview(startPt, null);
        showToast('보 끝점을 탭하거나 레이저 측정');
        onStateChange();
        return;
      }
      commitBeam(startPt, pt);
    }

    function commitLengthMm(mm) {
      if (!startPt) return false;
      const targetLen = Number(mm);
      if (!Number.isFinite(targetLen) || targetLen < MIN_BEAM_LEN_MM) return false;
      let ux = 1;
      let uy = 0;
      if (lastEndPt) {
        const dx = lastEndPt.x - startPt.x;
        const dy = lastEndPt.y - startPt.y;
        const d = Math.hypot(dx, dy);
        if (d > 1) { ux = dx / d; uy = dy / d; }
      }
      return commitBeam(startPt, {
        x: Math.round(startPt.x + ux * targetLen),
        y: Math.round(startPt.y + uy * targetLen)
      });
    }

    function onMeasureEvent(e) {
      if (!isActive() || !startPt) return;
      const detail = e && e.detail;
      const mm = detail && (detail.distanceMm || detail.mm || detail.valueMm);
      if (Number.isFinite(Number(mm)) && Number(mm) >= MIN_BEAM_LEN_MM) {
        commitLengthMm(Number(mm));
      }
    }

    global.addEventListener('hashin:measure', onMeasureEvent);

    function setWidthMm(w) {
      const nw = Math.round(Math.max(MIN_SIZE_MM, Math.min(MAX_SIZE_MM, Number(w) || 200)));
      widthMm = nw;
      if (startPt && lastEndPt) renderPreview(startPt, lastEndPt);
      return nw;
    }

    function setDepthMm(d) {
      const nd = Math.round(Math.max(MIN_SIZE_MM, Math.min(ceilingMm - 100, Number(d) || 400)));
      depthMm = nd;
      if (startPt && lastEndPt) renderPreview(startPt, lastEndPt);
      return nd;
    }

    function getDims() {
      const doc = global.HashinState.getSnapshot().doc;
      const ceil = Number(doc && doc.project && doc.project.ceilingHeightMm) || ceilingMm;
      ceilingMm = ceil;
      return {
        widthMm: widthMm,
        depthMm: depthMm,
        ceilingMm: ceil,
        bottomMm: Math.max(0, ceil - depthMm)
      };
    }

    function endChain() {
      startPt = null;
      lastEndPt = null;
      clearPreview();
      onStateChange();
    }

    function onKeyDown(e) {
      if (e.key === 'Escape' && isActive() && startPt) {
        e.preventDefault();
        endChain();
      }
    }
    global.addEventListener('keydown', onKeyDown);

    return {
      isActive: isActive,
      setSubModeEnabled: setSubModeEnabled,
      handleHover: handleHover,
      handleTap: handleTap,
      commitBeam: commitBeam,
      commitLengthMm: commitLengthMm,
      snapPoint: snapPoint,
      hasStartPoint: () => Boolean(startPt),
      setWidthMm: setWidthMm,
      setDepthMm: setDepthMm,
      getDims: getDims,
      endChain: endChain,
      clearPreview: clearPreview,
      pickBeamPoint: pickBeamPoint,
      isPreviewVisible: () => Boolean(previewGroup.visible && previewGroup.children.length > 0),
      refresh: () => { if (!isActive()) clearPreview(); else if (startPt) renderPreview(startPt, lastEndPt); },
      dispose: () => {
        global.removeEventListener('hashin:measure', onMeasureEvent);
        global.removeEventListener('keydown', onKeyDown);
        clearPreview();
        world.scene.remove(previewGroup);
      }
    };
  }

  global.HashinBeamDraft = { createBeamDrafter: createBeamDrafter };
})(window);
