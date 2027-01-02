(function (global) {
  'use strict';

  const ENDPOINT_SNAP_PX = 20;
  const AXIS_SNAP_DEG = 12;
  const CLOSE_LOOP_MM = 15;
  const MIN_WALL_MM = 10;

  function createWallDrafter(world, interact, options) {
    const THREE = global.THREE;
    const opts = options || {};
    const showToast = typeof opts.showToast === 'function' ? opts.showToast : function () {};
    const onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function () {};

    const draftGroup = new THREE.Group();
    draftGroup.name = 'wallDraftOverlay';
    world.scene.add(draftGroup);

    const pillEl = document.getElementById('wallDimPill');
    const lengthInput = document.getElementById('wallLengthInput');

    let startPt = null;
    let dimMode = 'inner'; // 'inner' (내경, default for laser) | 'center' (중심선)
    let chainOrigin = null;
    let previewEnd = null;
    let lastDir = { x: 1, y: 0 };
    let wallThicknessMm = global.HashinStorage ? global.HashinStorage.loadWallThickness() : global.HashinGeometry.DEFAULT_WALL_THICKNESS_MM;
    let wallHeightMm = global.HashinStorage ? global.HashinStorage.loadWallHeight() : 2400;
    let snapInfo = { type: 'free', angleDeg: 0, lengthMm: 0 };

    function isWallToolActive() {
      const s = global.HashinState.getSnapshot();
      return s.appMode === 'measure' && s.activeTool === 'wall';
    }

    function projectToScreen(pt) {
      const rect = world.domElement.getBoundingClientRect();
      const v = new THREE.Vector3(pt.x, pt.y, pt.z || 0).project(world.getActiveCamera());
      return {
        x: (v.x * 0.5 + 0.5) * rect.width + rect.left,
        y: (-v.y * 0.5 + 0.5) * rect.height + rect.top,
        z: v.z
      };
    }

    function collectSnapTargets() {
      const out = [];
      const walls = (global.HashinState.getSnapshot().doc.walls) || [];
      for (let i = 0; i < walls.length; i += 1) {
        const w = walls[i];
        if (w.p1) out.push({ x: w.p1.x, y: w.p1.y, isOrigin: false });
        if (w.p2) out.push({ x: w.p2.x, y: w.p2.y, isOrigin: false });
      }
      if (chainOrigin) {
        out.push({ x: chainOrigin.x, y: chainOrigin.y, isOrigin: true });
      }
      return out;
    }

    function findEndpointSnap(clientX, clientY, excludePt) {
      const targets = collectSnapTargets();
      let best = null;
      let bestDist = ENDPOINT_SNAP_PX;
      for (let i = 0; i < targets.length; i += 1) {
        const t = targets[i];
        if (excludePt && Math.hypot(t.x - excludePt.x, t.y - excludePt.y) < 1) continue;
        const sc = projectToScreen({ x: t.x, y: t.y, z: 0 });
        const d = Math.hypot(sc.x - clientX, sc.y - clientY);
        if (d <= bestDist) {
          bestDist = d;
          best = t;
        }
      }
      return best;
    }

    function normalizeAngleDeg(dx, dy) {
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      return Math.round(deg * 10) / 10;
    }

    function computeSnapEnd(rawHit, clientX, clientY) {
      const ep = findEndpointSnap(clientX, clientY, startPt);
      if (ep) {
        const dx = ep.x - startPt.x;
        const dy = ep.y - startPt.y;
        const len = Math.hypot(dx, dy);
        return {
          pt: { x: ep.x, y: ep.y },
          type: ep.isOrigin ? 'origin' : 'endpoint',
          angleDeg: len > 0.1 ? normalizeAngleDeg(dx, dy) : 0,
          lengthMm: Math.round(len)
        };
      }

      const dx = rawHit.x - startPt.x;
      const dy = rawHit.y - startPt.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) {
        return { pt: { x: rawHit.x, y: rawHit.y }, type: 'free', angleDeg: 0, lengthMm: 0 };
      }

      const angRad = Math.atan2(dy, dx);
      const absDeg = Math.abs((angRad * 180) / Math.PI);
      const snapX = absDeg <= AXIS_SNAP_DEG || absDeg >= 180 - AXIS_SNAP_DEG;
      const snapY = Math.abs(absDeg - 90) <= AXIS_SNAP_DEG;

      if (snapX) {
        const sx = Math.round(rawHit.x);
        const ad = dx >= 0 ? 0 : 180;
        return { pt: { x: sx, y: startPt.y }, type: 'x', angleDeg: ad, lengthMm: Math.round(Math.abs(sx - startPt.x)) };
      }
      if (snapY) {
        const sy = Math.round(rawHit.y);
        const ad = dy >= 0 ? 90 : 270;
        return { pt: { x: startPt.x, y: sy }, type: 'y', angleDeg: ad, lengthMm: Math.round(Math.abs(sy - startPt.y)) };
      }

      return {
        pt: { x: Math.round(rawHit.x), y: Math.round(rawHit.y) },
        type: 'free',
        angleDeg: normalizeAngleDeg(dx, dy),
        lengthMm: Math.round(len)
      };
    }

    function clearOverlay() {
      global.HashinGeometry.clearGroup(draftGroup);
      if (pillEl) pillEl.hidden = true;
    }

    function addSnapRing(pt, isOrigin) {
      const ringGeo = new THREE.RingGeometry(110, 165, 28);
      const ringMat = new THREE.MeshBasicMaterial({
        color: isOrigin ? 0x22c55e : 0xf8fafc,
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
        opacity: 0.95
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(pt.x, pt.y, 4);
      ring.renderOrder = 998;
      draftGroup.add(ring);
    }

    function addAxisGuide(p1, axisType) {
      const isX = axisType === 'x';
      const dir = isX ? [1, 0] : [0, 1];
      const span = 24000;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(p1.x - dir[0] * span, p1.y - dir[1] * span, 2),
        new THREE.Vector3(p1.x + dir[0] * span, p1.y + dir[1] * span, 2)
      ]);
      const mat = new THREE.LineDashedMaterial({
        color: isX ? 0xef4444 : 0x22c55e,
        transparent: true,
        opacity: 0.72,
        dashSize: 220,
        gapSize: 160,
        depthTest: false
      });
      const line = new THREE.Line(geo, mat);
      line.computeLineDistances();
      line.renderOrder = 995;
      draftGroup.add(line);
    }

    function renderOverlay() {
      clearOverlay();
      if (!isWallToolActive()) {
        world.scheduleRender();
        return;
      }

      const snapDoc = global.HashinState.getSnapshot().doc;
      const ceilingH = (snapDoc.project && Number(snapDoc.project.ceilingHeightMm)) || 2400;

      if (startPt) {
        addSnapRing(startPt, true);
      }

      if (startPt && previewEnd) {
        if (snapInfo.type === 'x' || snapInfo.type === 'y') {
          addAxisGuide(startPt, snapInfo.type);
        }
        if (snapInfo.type === 'endpoint' || snapInfo.type === 'origin') {
          addSnapRing(previewEnd, snapInfo.type === 'origin');
        }
        const previewWall = {
          id: 'preview',
          p1: startPt,
          p2: previewEnd,
          thicknessMm: wallThicknessMm,
          heightMm: wallHeightMm
        };
        const previewMesh = global.HashinGeometry.createWallMesh(THREE, previewWall, {
          isPreview: true,
          defaultHeightMm: ceilingH
        });
        if (previewMesh) draftGroup.add(previewMesh);

        if (pillEl && snapInfo.lengthMm >= 1) {
          const mid = projectToScreen({
            x: (startPt.x + previewEnd.x) * 0.5,
            y: (startPt.y + previewEnd.y) * 0.5,
            z: 80
          });
          pillEl.textContent = snapInfo.lengthMm.toLocaleString('ko-KR') + ' mm · ' + snapInfo.angleDeg + '°';
          pillEl.style.left = Math.max(60, Math.min(global.innerWidth - 60, Math.round(mid.x))) + 'px';
          pillEl.style.top = Math.max(70, Math.min(global.innerHeight - 90, Math.round(mid.y) - 22)) + 'px';
          pillEl.hidden = false;
        }
        if (lengthInput && document.activeElement !== lengthInput && snapInfo.lengthMm >= MIN_WALL_MM) {
          lengthInput.value = String(snapInfo.lengthMm);
        }
      } else if (previewEnd && (snapInfo.type === 'endpoint' || snapInfo.type === 'origin')) {
        addSnapRing(previewEnd, false);
      }

      world.scheduleRender();
    }

    function commitWallTo(endPt) {
      if (!startPt || !endPt) return false;
      const dx = endPt.x - startPt.x;
      const dy = endPt.y - startPt.y;
      const len = Math.hypot(dx, dy);
      if (len < MIN_WALL_MM) return false;

      lastDir = { x: dx / len, y: dy / len };
      const p2 = { x: Math.round(endPt.x), y: Math.round(endPt.y) };
      const snapDoc = global.HashinState.getSnapshot().doc;
      const nextDoc = JSON.parse(JSON.stringify(snapDoc));
      const ceilingH = (nextDoc.project && Number(nextDoc.project.ceilingHeightMm)) || 2400;

      nextDoc.walls.push({
        id: global.HashinSchema.generateId('wal'),
        code: global.HashinSchema.nextWallCode(nextDoc.walls),
        frontLabel: '',
        backLabel: '',
        p1: { x: Math.round(startPt.x), y: Math.round(startPt.y) },
        p2: p2,
        thicknessMm: wallThicknessMm,
        heightMm: wallHeightMm,
        referenceFace: 'inner',
        zoneIds: [],
        dirtySync: false
      });

      const closedLoop = chainOrigin && Math.hypot(p2.x - chainOrigin.x, p2.y - chainOrigin.y) <= CLOSE_LOOP_MM;
      if (closedLoop) {
        nextDoc.walls[nextDoc.walls.length - 1].p2 = { x: chainOrigin.x, y: chainOrigin.y };
      }

      const ok = global.HashinState.setDocument(nextDoc, { reason: 'doc' });
      if (!ok) return false;

      if (global.navigator && typeof global.navigator.vibrate === 'function') {
        try { global.navigator.vibrate(25); } catch (err) { /* ignore */ }
      }

      if (closedLoop) {
        startPt = null;
        chainOrigin = null;
        previewEnd = null;
        showToast('폐합 벽 완성 (' + nextDoc.walls.length + '개)');
      } else {
        startPt = { x: p2.x, y: p2.y };
        previewEnd = { x: p2.x + Math.round(lastDir.x * 1200), y: p2.y + Math.round(lastDir.y * 1200) };
        snapInfo = {
          type: Math.abs(lastDir.y) < 0.01 ? 'x' : (Math.abs(lastDir.x) < 0.01 ? 'y' : 'free'),
          angleDeg: normalizeAngleDeg(lastDir.x, lastDir.y),
          lengthMm: 1200
        };
      }
      renderOverlay();
      onStateChange();
      return true;
    }

    function lockOrthoDir(dir) {
      if (!dir) return { x: 1, y: 0 };
      const ang = Math.atan2(dir.y, dir.x);
      const nearest = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
      let diff = ang - nearest;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= (18 * Math.PI) / 180) {
        const q = Math.round(nearest / (Math.PI / 2));
        if (q === 0) return { x: 1, y: 0 };
        if (q === 1 || q === -3) return { x: 0, y: 1 };
        if (q === 2 || q === -2) return { x: -1, y: 0 };
        return { x: 0, y: -1 };
      }
      return dir;
    }

    function commitLengthMm(mm) {
      const inputMm = Math.round(Number(mm));
      if (!isWallToolActive() || !startPt || !Number.isFinite(inputMm) || inputMm < MIN_WALL_MM) {
        return false;
      }
      const centerLen = dimMode === 'inner' ? (inputMm + Math.round(wallThicknessMm)) : inputMm;
      let dir = lastDir;
      if (previewEnd) {
        const dx = previewEnd.x - startPt.x;
        const dy = previewEnd.y - startPt.y;
        const d = Math.hypot(dx, dy);
        if (d > 1) dir = { x: dx / d, y: dy / d };
      }
      dir = lockOrthoDir(dir);
      const target = {
        x: Math.round(startPt.x + dir.x * centerLen),
        y: Math.round(startPt.y + dir.y * centerLen)
      };
      return commitWallTo(target);
    }

    function setDimMode(mode) {
      dimMode = mode === 'center' ? 'center' : 'inner';
      renderOverlay();
      return dimMode;
    }

    function handleHover(clientX, clientY) {
      if (!isWallToolActive()) return;
      const rawHit = interact.raycastFloorMm(clientX, clientY);
      if (!rawHit) return;

      if (!startPt) {
        const ep = findEndpointSnap(clientX, clientY, null);
        if (ep) {
          previewEnd = { x: ep.x, y: ep.y };
          snapInfo = { type: 'endpoint', angleDeg: 0, lengthMm: 0 };
        } else {
          previewEnd = null;
          snapInfo = { type: 'free', angleDeg: 0, lengthMm: 0 };
        }
        renderOverlay();
        return;
      }

      const snapped = computeSnapEnd(rawHit, clientX, clientY);
      previewEnd = snapped.pt;
      snapInfo = { type: snapped.type, angleDeg: snapped.angleDeg, lengthMm: snapped.lengthMm };
      const dx = previewEnd.x - startPt.x;
      const dy = previewEnd.y - startPt.y;
      const d = Math.hypot(dx, dy);
      if (d > 1) lastDir = { x: dx / d, y: dy / d };
      renderOverlay();
    }

    function handleTap(clientX, clientY) {
      if (!isWallToolActive()) return false;
      const rawHit = interact.raycastFloorMm(clientX, clientY);
      if (!rawHit) return false;

      if (!startPt) {
        const ep = findEndpointSnap(clientX, clientY, null);
        const pt = ep ? { x: ep.x, y: ep.y } : { x: Math.round(rawHit.x), y: Math.round(rawHit.y) };
        startPt = pt;
        chainOrigin = { x: pt.x, y: pt.y };
        previewEnd = null;
        lastDir = { x: 1, y: 0 };
        snapInfo = { type: 'x', angleDeg: 0, lengthMm: 0 };
        renderOverlay();
        onStateChange();
        return true;
      }

      const snapped = computeSnapEnd(rawHit, clientX, clientY);
      previewEnd = snapped.pt;
      snapInfo = { type: snapped.type, angleDeg: snapped.angleDeg, lengthMm: snapped.lengthMm };
      return commitWallTo(snapped.pt);
    }

    function endChain(silent) {
      const hadChain = Boolean(startPt);
      startPt = null;
      chainOrigin = null;
      previewEnd = null;
      snapInfo = { type: 'free', angleDeg: 0, lengthMm: 0 };
      clearOverlay();
      world.scheduleRender();
      if (!silent) {
        onStateChange();
        if (hadChain) showToast('벽 작도 완료');
      }
    }

    function onMeasureEvent(e) {
      const detail = e && e.detail ? e.detail : null;
      if (!detail || !Number.isFinite(Number(detail.mm))) return;
      if (!isWallToolActive() || !startPt) return;
      commitLengthMm(Number(detail.mm));
    }

    function setHeightMm(mm) {
      const n = Math.max(300, Math.min(10000, Math.round(Number(mm) || 2400)));
      wallHeightMm = n;
      if (global.HashinStorage) global.HashinStorage.saveWallHeight(n);
      if (startPt && previewEnd) renderDraftPreview();
      return n;
    }

    function setThicknessMm(mm) {
      const n = Math.max(10, Math.min(1000, Math.round(Number(mm) || 120)));
      wallThicknessMm = n;
      if (global.HashinStorage) global.HashinStorage.saveWallThickness(n);
      renderOverlay();
      return n;
    }

    function onKeyDown(e) {
      if (e.key !== 'Escape' || e.defaultPrevented || !isWallToolActive()) return;
      const appMenu = document.getElementById('appMenu');
      const thickPop = document.getElementById('wallThickPopover');
      if ((appMenu && !appMenu.hidden) || (thickPop && !thickPop.hidden)) return;
      if (startPt) {
        endChain(false);
      } else {
        global.HashinState.setActiveTool('select');
        showToast('선택 도구 활성');
      }
    }

    function onDimModeEvent(e) {
      if (e && e.detail && e.detail.mode) setDimMode(e.detail.mode);
    }
    global.addEventListener('hashin:wall-dim-mode', onDimModeEvent);
    global.addEventListener('hashin:measure', onMeasureEvent);
    global.addEventListener('keydown', onKeyDown);

    return {
      isActive: isWallToolActive,
      hasStartPoint: () => Boolean(startPt),
      handleHover: handleHover,
      handleTap: handleTap,
      commitLengthMm: commitLengthMm,
      getDimMode: () => dimMode,
      setDimMode: setDimMode,
      setThicknessMm: setThicknessMm,
      setHeightMm: setHeightMm,
      getHeightMm: () => wallHeightMm,
      getThicknessMm: () => wallThicknessMm,
      endChain: endChain,
      refresh: renderOverlay,
      getDebugState: () => ({ startPt, chainOrigin, previewEnd, snapInfo }),
      dispose: function () {
        global.removeEventListener('hashin:wall-dim-mode', onDimModeEvent);
        global.removeEventListener('hashin:measure', onMeasureEvent);
        global.removeEventListener('keydown', onKeyDown);
        clearOverlay();
        world.scene.remove(draftGroup);
      }
    };
  }

  global.HashinWallDraft = {
    createWallDrafter: createWallDrafter
  };
})(window);
