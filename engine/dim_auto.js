(function (global) {
  'use strict';

  function fmtMm(v) {
    return Math.round(Number(v) || 0).toLocaleString('ko-KR');
  }

  function wallBasis(w) {
    const p1 = w.p1 || { x: 0, y: 0 };
    const p2 = w.p2 || { x: 0, y: 0 };
    const x1 = Number(p1.x) || 0, y1 = Number(p1.y) || 0;
    const x2 = Number(p2.x) || 0, y2 = Number(p2.y) || 0;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.max(1, Math.hypot(dx, dy));
    return { x1, y1, x2, y2, ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len, len, thickness: Number(w.thicknessMm) || 120, height: Number(w.heightMm) || 2400 };
  }

  function computeCentroid(walls) {
    const seen = new Set();
    let sx = 0, sy = 0, cnt = 0;
    const list = Array.isArray(walls) ? walls : [];
    for (let i = 0; i < list.length; i += 1) {
      const w = list[i];
      if (!w) continue;
      [w.p1, w.p2].forEach((pt) => {
        if (!pt) return;
        const x = Number(pt.x) || 0, y = Number(pt.y) || 0;
        const key = Math.round(x / 5) + ':' + Math.round(y / 5);
        if (!seen.has(key)) { seen.add(key); sx += x; sy += y; cnt += 1; }
      });
    }
    return cnt > 0 ? { x: sx / cnt, y: sy / cnt } : { x: 0, y: 0 };
  }

  function getOutwardNormal(w, centroid) {
    const b = wallBasis(w);
    const mx = (b.x1 + b.x2) * 0.5, my = (b.y1 + b.y2) * 0.5;
    const c = centroid || { x: 0, y: 0 };
    const dPos = Math.hypot(mx + b.nx * 100 - c.x, my + b.ny * 100 - c.y);
    const dNeg = Math.hypot(mx - b.nx * 100 - c.x, my - b.ny * 100 - c.y);
    return dPos >= dNeg ? { nx: b.nx, ny: b.ny } : { nx: -b.nx, ny: -b.ny };
  }

  function createAutoDimensions(world, labelLayer) {
    const THREE = global.THREE;
    const group = new THREE.Group();
    group.name = 'autoDimensions';
    world.scene.add(group);

    let items = []; // { x, y, z, text, cls }
    const badgePool = [];
    let visiblePref = global.HashinStorage && global.HashinStorage.loadDimsVisible
      ? global.HashinStorage.loadDimsVisible()
      : true;

    const lineMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.72, depthTest: false });
    const extMat = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.55, depthTest: false });
    const tickMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.88, depthTest: false });

    function clearAll() {
      if (global.HashinGeometry && global.HashinGeometry.clearGroup) global.HashinGeometry.clearGroup(group);
      items = [];
      for (let i = 0; i < badgePool.length; i += 1) badgePool[i].hidden = true;
    }

    function addLine(pts, mat, order) {
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const ln = new THREE.LineSegments(geo, mat);
      ln.renderOrder = order || 60;
      group.add(ln);
    }

    function addDim3D(a, b, offVec, text, cls, meta) {
      const a2 = new THREE.Vector3(a.x + offVec.x, a.y + offVec.y, a.z + offVec.z);
      const b2 = new THREE.Vector3(b.x + offVec.x, b.y + offVec.y, b.z + offVec.z);
      const dir = new THREE.Vector3().subVectors(b2, a2);
      const len = dir.length();
      if (len < 2) return;
      dir.normalize();
      const offDir = offVec.clone();
      if (offDir.lengthSq() > 0.0001) offDir.normalize();
      else offDir.set(0, 0, 1);

      // Extension lines slightly past dim line
      const extTail = offDir.clone().multiplyScalar(40);
      addLine([
        new THREE.Vector3(a.x, a.y, a.z), a2.clone().add(extTail),
        new THREE.Vector3(b.x, b.y, b.z), b2.clone().add(extTail)
      ], extMat, 59);

      // Main dimension line
      addLine([a2, b2], lineMat, 60);

      // Crisp 45-degree CAD end ticks
      const tk = dir.clone().add(offDir).normalize().multiplyScalar(48);
      addLine([
        a2.clone().sub(tk), a2.clone().add(tk),
        b2.clone().sub(tk), b2.clone().add(tk)
      ], tickMat, 61);

      items.push({
        x: (a2.x + b2.x) * 0.5,
        y: (a2.y + b2.y) * 0.5,
        z: (a2.z + b2.z) * 0.5,
        text,
        cls: cls || 'auto',
        meta: meta || null
      });
    }

    function getInsets(w, b, walls) {
      const fn = global.HashinWallTempDims && global.HashinWallTempDims.computeWallInsets;
      if (fn) return fn(w, b, walls);
      return { leftInset: 0, rightInset: 0, clearStart: 0, clearEnd: Math.round(b.len), overallClear: Math.round(b.len) };
    }

    function buildPlanDims(doc) {
      const walls = Array.isArray(doc.walls) ? doc.walls : [];
      const centroid = computeCentroid(walls);
      for (let i = 0; i < walls.length; i += 1) {
        const w = walls[i];
        const b = wallBasis(w);
        if (b.len < 20) continue;
        const insets = getInsets(w, b, walls);
        const hasInset = insets.leftInset > 0 || insets.rightInset > 0;
        const cStart = Math.max(0, Math.min(b.len, insets.clearStart));
        const cEnd = Math.max(cStart + 1, Math.min(b.len, insets.clearEnd));
        const clearLen = Math.round(insets.overallClear || (cEnd - cStart));
        const out = getOutwardNormal(w, centroid);
        const thick = Math.max(60, Number(w.thicknessMm) || 120);
        const h = Math.max(300, Number(w.heightMm) || 2400);
        const offDist = thick + 220;
        const off = new THREE.Vector3(out.nx * offDist, out.ny * offDist, 0);
        // Anchor extension lines right on the inner face of this wall & perpendicular corner walls
        const inShift = -thick * 0.5;
        addDim3D(
          { x: b.x1 + b.ux * cStart + out.nx * inShift, y: b.y1 + b.uy * cStart + out.ny * inShift, z: h + 16 },
          { x: b.x1 + b.ux * cEnd + out.nx * inShift, y: b.y1 + b.uy * cEnd + out.ny * inShift, z: h + 16 },
          off,
          fmtMm(clearLen),
          'auto',
          { wallId: w.id, kind: 'wallLen', value: clearLen, title: (w.code || 'W?') + (hasInset ? ' · 내경 길이' : ' · 전체 길이'), isClearLen: hasInset }
        );
      }
    }

    function buildElevationDims(doc, selWall) {
      const b = wallBasis(selWall);
      const wallH = Math.max(300, Number(selWall.heightMm) || 2400);
      const ops = (Array.isArray(doc.openings) ? doc.openings : [])
        .filter((o) => o && o.wallId === selWall.id)
        .map((o) => {
          const w = Math.max(200, Math.min(b.len, Number(o.widthMm) || 900));
          const off = Math.max(w * 0.5, Math.min(b.len - w * 0.5, Number(o.offsetMm) || b.len * 0.5));
          return { op: o, w, h: Math.max(200, Number(o.heightMm) || 2100), sill: Math.max(0, Number(o.sillMm) || 0), start: off - w * 0.5, end: off + w * 0.5, mid: off };
        })
        .sort((a, c) => a.start - c.start);

      const ptAt = (s, z) => ({ x: b.x1 + b.ux * s, y: b.y1 + b.uy * s, z });

      const wCode = selWall.code || 'W?';
      const insets = getInsets(selWall, b, doc.walls || []);
      const hasInset = insets.leftInset > 0 || insets.rightInset > 0;
      const cStart = Math.max(0, Math.min(b.len, insets.clearStart));
      const cEnd = Math.max(cStart + 1, Math.min(b.len, insets.clearEnd));
      const clearLen = Math.round(insets.overallClear || (cEnd - cStart));
      // Overall clear inner width across top (matches temp-dim 내경!)
      addDim3D(ptAt(cStart, wallH), ptAt(cEnd, wallH), new THREE.Vector3(0, 0, 320), fmtMm(clearLen), 'auto', {
        wallId: selWall.id, kind: 'wallLen', value: clearLen, title: wCode + (hasInset ? ' · 내경 길이' : ' · 전체 길이'), isClearLen: hasInset
      });
      // Overall height along right inner edge
      addDim3D(ptAt(cEnd, 0), ptAt(cEnd, wallH), new THREE.Vector3(b.ux * 320, b.uy * 320, 0), fmtMm(wallH), 'auto', {
        wallId: selWall.id, kind: 'wallHeight', value: Math.round(wallH), title: wCode + ' · 벽 높이'
      });

      // Chain dimensions across bottom strictly aligned to inner clear faces (clearStart .. clearEnd)
      if (ops.length > 0) {
        let cursor = cStart;
        for (let i = 0; i < ops.length; i += 1) {
          const cur = ops[i];
          const opCode = cur.op.code || 'OP';
          if (cur.start - cursor > 5) {
            const gapMeta = i === 0
              ? { wallId: selWall.id, kind: 'left', openingId: cur.op.id, value: Math.round(cur.start - cursor), title: wCode + ' · 좌여유 (' + opCode + ')', isClearLen: true }
              : { wallId: selWall.id, kind: 'gap', prevOpeningId: ops[i - 1].op.id, openingId: cur.op.id, value: Math.round(cur.start - cursor), title: wCode + ' · 사이간격', isClearLen: true };
            addDim3D(ptAt(cursor, 0), ptAt(cur.start, 0), new THREE.Vector3(0, 0, -250), fmtMm(cur.start - cursor), 'chain', gapMeta);
          }
          addDim3D(ptAt(cur.start, 0), ptAt(cur.end, 0), new THREE.Vector3(0, 0, -250), fmtMm(cur.w), 'chain', {
            wallId: selWall.id, kind: 'width', openingId: cur.op.id, value: Math.round(cur.w), title: opCode + ' · 폭', isClearLen: true
          });
          cursor = cur.end;

          const calloutText = cur.sill > 0
            ? (fmtMm(cur.h) + ' (턱 ' + fmtMm(cur.sill) + ')')
            : fmtMm(cur.h);
          const cp = ptAt(cur.mid, cur.sill + cur.h * 0.5);
          items.push({ x: cp.x, y: cp.y, z: cp.z, text: calloutText, cls: 'callout' });
        }
        if (cEnd - cursor > 5) {
          const lastOp = ops[ops.length - 1].op;
          addDim3D(ptAt(cursor, 0), ptAt(cEnd, 0), new THREE.Vector3(0, 0, -250), fmtMm(cEnd - cursor), 'chain', {
            wallId: selWall.id, kind: 'right', openingId: lastOp.id, value: Math.round(cEnd - cursor), title: wCode + ' · 우여유 (' + (lastOp.code || 'OP') + ')', isClearLen: true
          });
        }
      }
    }

    function projectBadges() {
      if (!visiblePref || !items.length) {
        for (let i = 0; i < badgePool.length; i += 1) badgePool[i].hidden = true;
        return;
      }
      const rect = world.domElement.getBoundingClientRect();
      const cam = world.getActiveCamera();
      while (badgePool.length < items.length) {
        const el = document.createElement('span');
        el.className = 'dim-badge auto';
        el.hidden = true;
        labelLayer.appendChild(el);
        badgePool.push(el);
      }
      for (let i = 0; i < badgePool.length; i += 1) {
        const el = badgePool[i];
        if (i >= items.length) { el.hidden = true; continue; }
        const it = items[i];
        const v = new THREE.Vector3(it.x, it.y, it.z).project(cam);
        const sx = (v.x * 0.5 + 0.5) * rect.width + rect.left;
        const sy = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
        const vis = v.z >= -1 && v.z <= 1 && sx >= -40 && sx <= global.innerWidth + 40 && sy >= -40 && sy <= global.innerHeight + 40;
        el.hidden = !vis;
        if (vis) {
          el.textContent = it.text;
          el.className = 'dim-badge ' + it.cls + (it.meta ? ' is-editable' : '');
          if (it.meta) {
            el.dataset.dimWallId = it.meta.wallId || '';
            el.dataset.dimKind = it.meta.kind || '';
            el.dataset.dimVal = String(Math.round(Number(it.meta.value) || 0));
            el.dataset.dimTitle = it.meta.title || '치수 수정';
            el.dataset.dimOpeningId = it.meta.openingId || '';
            el.dataset.dimPrevOpeningId = it.meta.prevOpeningId || '';
            el.dataset.dimClear = it.meta.isClearLen ? '1' : '0';
          } else {
            delete el.dataset.dimWallId; delete el.dataset.dimKind; delete el.dataset.dimVal;
            delete el.dataset.dimTitle; delete el.dataset.dimOpeningId; delete el.dataset.dimPrevOpeningId;
            delete el.dataset.dimClear;
          }
          el.style.left = Math.round(sx) + 'px';
          el.style.top = Math.round(sy) + 'px';
        }
      }
    }

    function sync() {
      clearAll();
      if (!visiblePref) { world.scheduleRender(); return; }
      const snap = global.HashinState.getSnapshot();
      const doc = snap.doc || {};
      const viewMode = snap.viewMode || world.getViewMode();
      if (viewMode === 'plan') {
        buildPlanDims(doc);
      } else if (viewMode === 'elevation') {
        const selWall = (doc.walls || []).find((w) => w.id === snap.selectedId);
        if (selWall) buildElevationDims(doc, selWall);
      }
      projectBadges();
      world.scheduleRender();
    }

    const unsub = world.onAfterRender(projectBadges);

    return {
      sync,
      setVisible: (v) => { visiblePref = Boolean(v); sync(); },
      isVisible: () => visiblePref,
      getDebugState: () => ({
        visible: visiblePref,
        count: items.length,
        labels: items.map((i) => ({ text: i.text, cls: i.cls }))
      }),
      dispose: () => {
        unsub();
        clearAll();
        world.scene.remove(group);
        badgePool.forEach((el) => el.remove());
      }
    };
  }

  global.HashinDimAuto = { createAutoDimensions, computeCentroid, getOutwardNormal };
})(window);
