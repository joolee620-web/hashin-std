(function (global) {
  'use strict';

  function getWallBasis(wall) {
    const p1 = wall.p1 || { x: 0, y: 0 };
    const p2 = wall.p2 || { x: 0, y: 0 };
    const dx = (Number(p2.x) || 0) - (Number(p1.x) || 0);
    const dy = (Number(p2.y) || 0) - (Number(p1.y) || 0);
    const len = Math.max(1, Math.hypot(dx, dy));
    return {
      p1: { x: Number(p1.x) || 0, y: Number(p1.y) || 0 },
      ux: dx / len,
      uy: dy / len,
      len: len,
      ang: Math.atan2(dy, dx)
    };
  }

  function createOpeningView(world) {
    const THREE = global.THREE;
    const openingGroup = new THREE.Group();
    openingGroup.name = 'openings';
    world.scene.add(openingGroup);

    let labelLayer = document.getElementById('openingLabelLayer');
    if (!labelLayer) {
      labelLayer = document.createElement('div');
      labelLayer.id = 'openingLabelLayer';
      labelLayer.className = 'opening-label-layer';
      labelLayer.setAttribute('aria-hidden', 'true');
      (document.getElementById('app') || document.body).appendChild(labelLayer);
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

    function clearGroup(g) {
      if (global.HashinGeometry && typeof global.HashinGeometry.clearGroup === 'function') {
        global.HashinGeometry.clearGroup(g);
      }
    }

    function findById(id) {
      if (!id) return null;
      const arr = (global.HashinState.getSnapshot().doc && global.HashinState.getSnapshot().doc.openings) || [];
      for (let i = 0; i < arr.length; i += 1) {
        if (arr[i].id === id) return arr[i];
      }
      return null;
    }

    function findWall(walls, id) {
      for (let i = 0; i < walls.length; i += 1) {
        if (walls[i].id === id) return walls[i];
      }
      return null;
    }

    function buildOpeningMesh(op, wall, isSelected, isGhost, isPlan) {
      const basis = getWallBasis(wall);
      const kind = (op.kind === 'window' || op.type === 'window') ? 'window' : ((op.kind === 'open' || op.type === 'open') ? 'open' : 'door');
      const isDoor = kind === 'door';
      const isOpen = kind === 'open';
      const w = Math.max(200, Math.min(basis.len, Number(op.widthMm) || (isDoor ? 900 : 1200)));
      const h = Math.max(200, Number(op.heightMm) || (isDoor ? 2100 : 1200));
      const sill = isDoor ? Math.max(0, Number(op.sillMm) || 0) : Math.max(0, op.sillMm != null ? Number(op.sillMm) : 900);
      const wallThick = Math.max(60, Number(wall.thicknessMm) || 120);
      const thick = wallThick + 4;
      const offset = Math.max(w * 0.5, Math.min(basis.len - w * 0.5, Number(op.offsetMm) || basis.len * 0.5));
      const cx = basis.p1.x + basis.ux * offset;
      const cy = basis.p1.y + basis.uy * offset;
      const cz = sill + h * 0.5;
      const wallH = Math.max(h + sill, Number(wall.heightMm) || 2400);

      const group = new THREE.Group();
      group.name = 'op_' + op.id;
      group.position.set(cx, cy, isPlan ? wallH + 8 : cz);
      group.rotation.z = basis.ang;
      group.userData = { type: 'opening', id: op.id };

      if (isPlan) {
        if (isOpen && global.HashinOpeningOpen) {
          return global.HashinOpeningOpen.buildOpenPlanGroup(THREE, group, op, w, thick, isSelected);
        }
        const hw = w * 0.5;
        const ht = thick * 0.5;
        const hitGeo = new THREE.PlaneGeometry(w, thick + (isDoor ? w * 0.6 : 0));
        const hitMat = new THREE.MeshBasicMaterial({
          color: isSelected ? 0x38bdf8 : (isDoor ? 0x0f172a : 0x0ea5e9),
          transparent: true,
          opacity: isSelected ? 0.24 : 0.14,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.userData = { type: 'opening', id: op.id };
        hitMesh.renderOrder = 42;
        group.add(hitMesh);

        const barGeo = new THREE.PlaneGeometry(w, thick);
        const barMat = new THREE.MeshBasicMaterial({
          color: isSelected ? 0x0e7490 : 0x0b0f17,
          transparent: true,
          opacity: isSelected ? 0.65 : 0.92,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        const bar = new THREE.Mesh(barGeo, barMat);
        bar.position.z = 1;
        bar.userData = { type: 'opening', id: op.id };
        bar.renderOrder = 43;
        group.add(bar);

        const lineColor = isSelected ? 0x38bdf8 : (isDoor ? 0xfbbf24 : 0x7dd3fc);
        const lineMat = new THREE.LineBasicMaterial({
          color: lineColor,
          transparent: true,
          opacity: isSelected ? 1 : 0.95,
          depthTest: false
        });

        if (isDoor) {
          const jPts = [
            new THREE.Vector3(-hw, -ht, 2), new THREE.Vector3(-hw, ht, 2),
            new THREE.Vector3(hw, -ht, 2), new THREE.Vector3(hw, ht, 2)
          ];
          const jLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(jPts), lineMat);
          jLines.renderOrder = 45;
          group.add(jLines);

          const hingeX = op.hingeSide === 'right' ? hw : -hw;
          const swingDir = op.swingSide === 'back' ? -1 : 1;
          const openSign = op.hingeSide === 'right' ? -1 : 1;
          const hingeY = swingDir * ht;
          const leafEnd = new THREE.Vector3(hingeX, hingeY + swingDir * w, 2);
          const leafGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(hingeX, hingeY, 2), leafEnd]);
          const leafLine = new THREE.Line(leafGeo, lineMat);
          leafLine.name = 'doorLeaf';
          leafLine.renderOrder = 46;
          group.add(leafLine);

          const arcPts = [];
          const segs = 18;
          for (let i = 0; i <= segs; i += 1) {
            const t = (i / segs) * (Math.PI * 0.5);
            const ax = hingeX + openSign * w * Math.cos(t);
            const ay = hingeY + swingDir * w * Math.sin(t);
            arcPts.push(new THREE.Vector3(ax, ay, 2));
          }
          const arcMat = new THREE.LineDashedMaterial({
            color: lineColor,
            dashSize: 65,
            gapSize: 45,
            transparent: true,
            opacity: isSelected ? 0.95 : 0.72,
            depthTest: false
          });
          const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(arcPts), arcMat);
          arc.computeLineDistances();
          arc.name = 'doorSwingArc';
          arc.renderOrder = 44;
          group.add(arc);
        } else {
          const winPts = [
            new THREE.Vector3(-hw, -ht, 2), new THREE.Vector3(hw, -ht, 2),
            new THREE.Vector3(-hw, ht, 2), new THREE.Vector3(hw, ht, 2),
            new THREE.Vector3(-hw, -ht, 2), new THREE.Vector3(-hw, ht, 2),
            new THREE.Vector3(hw, -ht, 2), new THREE.Vector3(hw, ht, 2),
            new THREE.Vector3(-hw, -22, 2), new THREE.Vector3(hw, -22, 2),
            new THREE.Vector3(-hw, 22, 2), new THREE.Vector3(hw, 22, 2)
          ];
          const winLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(winPts), lineMat);
          winLines.name = 'windowDoubleLines';
          winLines.renderOrder = 46;
          group.add(winLines);
        }
        return group;
      }

      // 3D & Elevation view: depth-separated frame/panel/glass to eliminate Z-fighting
      if (isOpen && global.HashinOpeningOpen) {
        return global.HashinOpeningOpen.buildOpen3DGroup(THREE, group, op, w, h, wallThick, isSelected, isGhost);
      }
      const edgeColor = isSelected ? 0x38bdf8 : (isDoor ? 0xfbbf24 : 0xbae6fd);
      const edgeMat = new THREE.LineBasicMaterial({
        color: edgeColor,
        transparent: true,
        opacity: isGhost ? 0.16 : (isSelected ? 1 : 0.92),
        depthTest: !isSelected,
        depthWrite: !isGhost
      });

      if (isDoor) {
        const doorThick = wallThick + 12;
        const boxGeo = new THREE.BoxGeometry(w, doorThick, h);
        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: 0x0b0f17,
          emissiveIntensity: 0.45,
          roughness: 0.78,
          metalness: 0.12,
          transparent: Boolean(isGhost),
          opacity: isGhost ? 0.14 : 1.0,
          depthWrite: !isGhost,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2
        });
        const body = new THREE.Mesh(boxGeo, bodyMat);
        body.userData = { type: 'opening', id: op.id };
        body.renderOrder = isGhost ? 1 : 6;
        group.add(body);

        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), edgeMat);
        edges.name = 'openingEdges';
        edges.scale.set(1.002, 1.01, 1.002);
        edges.renderOrder = isSelected ? 79 : (isGhost ? 2 : 7);
        group.add(edges);
        return group;
      }

      // Window: 4-bar outer frame (proud +7mm each face) + two face-offset glass panes (proud +9mm)
      const frameDepth = wallThick + 14;
      const barT = Math.max(28, Math.min(55, Math.round(Math.min(w, h) * 0.08)));
      const innerW = Math.max(40, w - barT * 2);
      const innerH = Math.max(40, h - barT * 2);
      const frameMat = new THREE.MeshStandardMaterial({
        color: isSelected ? 0x0ea5e9 : 0x475569,
        emissive: 0x0f172a,
        emissiveIntensity: 0.35,
        roughness: 0.55,
        metalness: 0.25,
        transparent: Boolean(isGhost),
        opacity: isGhost ? 0.14 : 1.0,
        depthWrite: !isGhost,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      });
      const bars = [
        [w, frameDepth, barT, 0, 0, h * 0.5 - barT * 0.5],
        [w, frameDepth, barT, 0, 0, -h * 0.5 + barT * 0.5],
        [barT, frameDepth, innerH, -w * 0.5 + barT * 0.5, 0, 0],
        [barT, frameDepth, innerH, w * 0.5 - barT * 0.5, 0, 0]
      ];
      for (let i = 0; i < bars.length; i += 1) {
        const b = bars[i];
        const m = new THREE.Mesh(new THREE.BoxGeometry(b[0], b[1], b[2]), frameMat);
        m.position.set(b[3], b[4], b[5]);
        m.userData = { type: 'opening', id: op.id };
        m.renderOrder = isGhost ? 1 : 6;
        group.add(m);
      }

      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0c4a6e,
        emissiveIntensity: 0.28,
        roughness: 0.18,
        metalness: 0.25,
        transparent: true,
        opacity: isGhost ? 0.10 : 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4
      });
      const glassGeo = new THREE.PlaneGeometry(innerW, innerH);
      const glassOffsetY = wallThick * 0.5 + 9;
      [-1, 1].forEach((sgn) => {
        const pane = new THREE.Mesh(glassGeo, glassMat);
        pane.rotation.x = Math.PI * 0.5;
        pane.position.set(0, sgn * glassOffsetY, 0);
        pane.userData = { type: 'opening', id: op.id };
        pane.renderOrder = isGhost ? 2 : 7;
        group.add(pane);
      });

      const edgeGeo = new THREE.BoxGeometry(w, frameDepth + 2, h);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(edgeGeo), edgeMat);
      edges.name = 'openingEdges';
      edges.renderOrder = isSelected ? 79 : (isGhost ? 2 : 8);
      group.add(edges);
      return group;
    }

    function syncBadges() {
      const snap = global.HashinState.getSnapshot();
      const showBadges = world.getViewMode() === 'plan';
      const ops = (snap.doc && Array.isArray(snap.doc.openings)) ? snap.doc.openings : [];
      const walls = (snap.doc && Array.isArray(snap.doc.walls)) ? snap.doc.walls : [];
      const activeIds = new Set();

      if (!showBadges) {
        badgePool.forEach((el) => { el.hidden = true; });
        return;
      }

      for (let i = 0; i < ops.length; i += 1) {
        const op = ops[i];
        const wall = findWall(walls, op.wallId);
        if (!wall) continue;
        const id = op.id;
        activeIds.add(id);

        let el = badgePool.get(id);
        if (!el) {
          el = document.createElement('span');
          el.className = 'opening-code-badge';
          labelLayer.appendChild(el);
          badgePool.set(id, el);
        }
        const bKind = (op.kind === 'window' || op.type === 'window') ? 'window' : ((op.kind === 'open' || op.type === 'open') ? 'open' : 'door');
        const isDoor = bKind === 'door';
        el.textContent = op.code || (bKind === 'window' ? 'WN?' : (bKind === 'open' ? 'OP?' : 'D?'));
        el.className = 'opening-code-badge ' + bKind + (snap.selectedId === id ? ' selected' : '');

        const basis = getWallBasis(wall);
        const w = Number(op.widthMm) || (isDoor ? 900 : 1200);
        const wallThick = Math.max(60, Number(wall.thicknessMm) || 120);
        const off = Math.max(w * 0.5, Math.min(basis.len - w * 0.5, Number(op.offsetMm) || basis.len * 0.5));
        const nx = -basis.uy;
        const ny = basis.ux;
        // Offset cleanly outside wall edge (for doors: opposite swing side)
        const side = isDoor ? (op.swingSide === 'back' ? 1 : -1) : -1;
        const badgeDist = wallThick * 0.5 + 190;
        const bx = basis.p1.x + basis.ux * off + nx * side * badgeDist;
        const by = basis.p1.y + basis.uy * off + ny * side * badgeDist;
        const sc = projectPoint(bx, by, (Number(wall.heightMm) || 2400) + 18);
        const vis = sc.z >= -1 && sc.z <= 1 && sc.x >= -40 && sc.x <= global.innerWidth + 40 && sc.y >= -40 && sc.y <= global.innerHeight + 40;
        el.hidden = !vis;
        if (vis) {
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
      clearGroup(openingGroup);
      const snap = global.HashinState.getSnapshot();
      const ops = (snap.doc && Array.isArray(snap.doc.openings)) ? snap.doc.openings : [];
      const walls = (snap.doc && Array.isArray(snap.doc.walls)) ? snap.doc.walls : [];
      const selWall = findWall(walls, snap.selectedId);
      const inElevIsolate = snap.viewMode === 'elevation' && Boolean(selWall);
      const isGhost = Boolean(snap.ghostMode);
      const isPlan = snap.viewMode === 'plan';

      for (let i = 0; i < ops.length; i += 1) {
        const op = ops[i];
        const wall = findWall(walls, op.wallId);
        if (!wall) continue;
        const hostedOnSelWall = selWall && op.wallId === selWall.id;
        if (inElevIsolate && !hostedOnSelWall && !isGhost) continue;
        openingGroup.add(buildOpeningMesh(op, wall, snap.selectedId === op.id, inElevIsolate && !hostedOnSelWall && isGhost, isPlan));
      }

      syncBadges();
      world.scheduleRender();
    }

    function hitTestOpening(clientX, clientY) {
      const rect = world.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, world.getActiveCamera());
      const hits = raycaster.intersectObjects(openingGroup.children, true);
      for (let i = 0; i < hits.length; i += 1) {
        let obj = hits[i].object;
        while (obj) {
          if (obj.userData && obj.userData.type === 'opening' && obj.userData.id) {
            return obj.userData.id;
          }
          obj = obj.parent;
        }
      }
      return null;
    }

    function mutateOpening(id, fn, toastMsg) {
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      const idx = (nextDoc.openings || []).findIndex((o) => o.id === id);
      if (idx < 0) return false;
      fn(nextDoc.openings[idx]);
      if (global.HashinState.setDocument(nextDoc, { reason: 'doc' })) {
        if (toastMsg && global.HashinShell && global.HashinShell.showToast) global.HashinShell.showToast(toastMsg);
        return true;
      }
      return false;
    }

    function deleteOpeningById(id) {
      const op = findById(id);
      if (!op) return false;
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      const idx = (nextDoc.openings || []).findIndex((o) => o.id === id);
      if (idx < 0) return false;
      nextDoc.openings.splice(idx, 1);
      if (!global.HashinState.setDocument(nextDoc, { reason: 'doc' })) return false;
      global.HashinState.setSelectedId(null);
      if (global.HashinShell && global.HashinShell.showToast) global.HashinShell.showToast((op.code || '개구부') + ' 삭제됨');
      return true;
    }

    const unsubRender = world.onAfterRender(syncBadges);

    return {
      sync: syncAll,
      hitTestOpening,
      findById,
      getSelectedOpening: () => findById(global.HashinState.getSnapshot().selectedId),
      deleteSelectedOpening: () => deleteOpeningById(global.HashinState.getSnapshot().selectedId),
      flipHinge: (id) => mutateOpening(id, (o) => { o.hingeSide = o.hingeSide === 'right' ? 'left' : 'right'; }, '문 경첩 좌우 반전'),
      flipSwing: (id) => mutateOpening(id, (o) => { o.swingSide = o.swingSide === 'back' ? 'front' : 'back'; }, '문 열림 앞뒤 반전'),
      updateOpeningDimensions: (id, patch) => {
        const snap = global.HashinState.getSnapshot();
        const doc = snap.doc || {};
        const op = (doc.openings || []).find((o) => o.id === id);
        if (!op) return false;
        const wall = findWall(doc.walls || [], op.wallId);
        if (!wall) return false;
        const wallH = Math.max(200, Number(wall.heightMm) || 2400);
        const toast = (m) => { if (global.HashinShell && global.HashinShell.showToast) global.HashinShell.showToast(m); };
        if (patch.widthMm != null) {
          const nw = Math.max(200, Math.min(5000, Math.round(Number(patch.widthMm))));
          const check = global.HashinOpeningDraft && global.HashinOpeningDraft.checkResizeValidity
            ? global.HashinOpeningDraft.checkResizeValidity(wall, doc.walls, doc.openings, op, nw)
            : { ok: true };
          if (!check.ok) { toast(check.reason || '폭을 변경할 수 없습니다'); return false; }
          return mutateOpening(id, (o) => { o.widthMm = nw; }, (op.code || '개구부') + ' 폭 ' + nw + 'mm');
        }
        if (patch.heightMm != null) {
          const sill = Math.max(0, Number(op.sillMm) || 0);
          const nh = Math.max(200, Math.min(wallH - sill, Math.round(Number(patch.heightMm))));
          return mutateOpening(id, (o) => { o.heightMm = nh; }, (op.code || '개구부') + ' 높이 ' + nh + 'mm');
        }
        if (patch.sillMm != null) {
          const hCur = Math.max(200, Number(op.heightMm) || 1200);
          const ns = Math.max(0, Math.min(Math.max(0, wallH - hCur), Math.round(Number(patch.sillMm))));
          return mutateOpening(id, (o) => { o.sillMm = ns; }, (op.code || '개구부') + ' 턱 ' + ns + 'mm');
        }
        return false;
      },
      getDebugState: () => ({
        renderedCount: openingGroup.children.length,
        visibleBadges: Array.from(badgePool.values()).filter((el) => !el.hidden).map((el) => el.textContent),
        badgeRects: Array.from(badgePool.entries()).filter(([, el]) => !el.hidden).map(([id, el]) => ({
          id,
          code: el.textContent,
          left: el.style.left,
          top: el.style.top
        })),
        items: openingGroup.children.map((g) => ({
          name: g.name,
          hasArc: Boolean(g.getObjectByName('doorSwingArc')),
          hasDouble: Boolean(g.getObjectByName('windowDoubleLines')),
          childCount: g.children.length,
          opacity: g.children[0] && g.children[0].material ? g.children[0].material.opacity : null
        }))
      }),
      dispose: () => {
        unsubRender();
        clearGroup(openingGroup);
        world.scene.remove(openingGroup);
        badgePool.forEach((el) => el.remove());
        badgePool.clear();
      }
    };
  }

  global.HashinOpeningView = { createOpeningView, getWallBasis };
})(window);
