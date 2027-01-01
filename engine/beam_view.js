(function (global) {
  'use strict';

  function createBeamView(world) {
    const THREE = global.THREE;
    const beamGroup = new THREE.Group();
    beamGroup.name = 'beams';
    world.scene.add(beamGroup);

    let labelLayer = document.getElementById('beamLabelLayer');
    if (!labelLayer) {
      labelLayer = document.createElement('div');
      labelLayer.id = 'beamLabelLayer';
      labelLayer.className = 'beam-label-layer';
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

    function findBeamById(id) {
      if (!id) return null;
      const beams = (global.HashinState.getSnapshot().doc && global.HashinState.getSnapshot().doc.beams) || [];
      for (let i = 0; i < beams.length; i += 1) {
        if (beams[i].id === id) return beams[i];
      }
      return null;
    }

    function clampBeamEndpoints(s, e, walls) {
      const sx = Number(s.x) || 0, sy = Number(s.y) || 0;
      const ex = Number(e.x) || 0, ey = Number(e.y) || 0;
      const mx = (sx + ex) * 0.5, my = (sy + ey) * 0.5;
      const list = Array.isArray(walls) ? walls : [];
      const clampRay = (tx, ty) => {
        const rdx = tx - mx, rdy = ty - my;
        const rlen = Math.hypot(rdx, rdy);
        if (rlen < 10) return { x: tx, y: ty };
        const ux = rdx / rlen, uy = rdy / rlen;
        let bestT = rlen;
        for (let i = 0; i < list.length; i += 1) {
          const w = list[i];
          if (!w || !w.p1 || !w.p2) continue;
          const x1 = Number(w.p1.x), y1 = Number(w.p1.y);
          const x2 = Number(w.p2.x), y2 = Number(w.p2.y);
          const wx = x2 - x1, wy = y2 - y1;
          const wlen = Math.hypot(wx, wy);
          if (wlen < 10) continue;
          const denom = rdx * wy - rdy * wx;
          if (Math.abs(denom) < 1e-4) continue;
          const t = ((x1 - mx) * wy - (y1 - my) * wx) / denom;
          const u = ((x1 - mx) * rdy - (y1 - my) * rdx) / denom;
          if (t > 0.05 && t < 1.0 && u >= -0.02 && u <= 1.02) {
            const dot = Math.abs(ux * (wx / wlen) + uy * (wy / wlen));
            const sinT = Math.max(0.25, Math.sqrt(Math.max(0, 1 - dot * dot)));
            const halfT = (Math.max(10, Number(w.thicknessMm) || 120) * 0.5) / sinT;
            const hitDist = t * rlen - halfT;
            if (hitDist > 50 && hitDist < bestT) bestT = hitDist;
          }
        }
        return { x: mx + ux * bestT, y: my + uy * bestT };
      };
      return { s: clampRay(sx, sy), e: clampRay(ex, ey) };
    }

    function makeBeamObject(beam, isSelected, isGhost, isPlan) {
      const snap = global.HashinState && global.HashinState.getSnapshot();
      const walls = (snap && snap.doc && snap.doc.walls) || [];
      const clamped = clampBeamEndpoints(beam.start || { x: 0, y: 0 }, beam.end || { x: 0, y: 0 }, walls);
      const s = clamped.s;
      const e = clamped.e;
      const dx = (Number(e.x) || 0) - (Number(s.x) || 0);
      const dy = (Number(e.y) || 0) - (Number(s.y) || 0);
      const len = Math.max(10, Math.hypot(dx, dy));
      const ang = Math.atan2(dy, dx);
      const w = Math.max(50, Number(beam.widthMm) || 200);
      const d = Math.max(50, Number(beam.depthMm) || 400);
      const ceilZ = Math.max(100, Number(beam.ceilingMm) || 2400);
      const botZ = Math.max(0, ceilZ - d);
      const actualH = Math.max(50, ceilZ - botZ);

      const group = new THREE.Group();
      group.name = 'beam_' + beam.id;
      group.position.set(
        ((Number(s.x) || 0) + (Number(e.x) || 0)) * 0.5,
        ((Number(s.y) || 0) + (Number(e.y) || 0)) * 0.5,
        (ceilZ + botZ) * 0.5
      );
      group.rotation.z = ang;
      group.userData = { type: 'beam', id: beam.id };

      if (isPlan) {
        // Subtle hit target plane (invisible fill) so tapping a beam works reliably in plan view
        const hitGeo = new THREE.PlaneGeometry(len, w);
        const hitMat = new THREE.MeshBasicMaterial({
          color: isSelected ? 0x38bdf8 : 0x334155,
          transparent: true,
          opacity: isSelected ? 0.16 : 0.04,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        const hitPlane = new THREE.Mesh(hitGeo, hitMat);
        hitPlane.position.z = actualH * 0.5 + 2;
        hitPlane.userData = { type: 'beam', id: beam.id };
        hitPlane.renderOrder = 39;
        group.add(hitPlane);

        // Crisp dashed hidden-line footprint rectangle on top plane
        const hl = len * 0.5;
        const hw = w * 0.5;
        const zTop = actualH * 0.5 + 6;
        const pts = [
          new THREE.Vector3(-hl, -hw, zTop),
          new THREE.Vector3(hl, -hw, zTop),
          new THREE.Vector3(hl, hw, zTop),
          new THREE.Vector3(-hl, hw, zTop),
          new THREE.Vector3(-hl, -hw, zTop)
        ];
        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const lineMat = new THREE.LineDashedMaterial({
          color: isSelected ? 0x38bdf8 : 0x94a3b8,
          dashSize: 160,
          gapSize: 110,
          transparent: true,
          opacity: isSelected ? 1 : 0.92,
          depthTest: false,
          depthWrite: false
        });
        const dashedRect = new THREE.Line(lineGeo, lineMat);
        dashedRect.computeLineDistances();
        dashedRect.name = 'beamDashedFootprint';
        dashedRect.renderOrder = isSelected ? 78 : 40;
        group.add(dashedRect);
        return group;
      }

      const boxGeo = new THREE.BoxGeometry(len, w, actualH);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0x0f172a,
        emissiveIntensity: 0.35,
        roughness: 0.88,
        metalness: 0.08,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isGhost ? 0.14 : 0.88,
        depthWrite: !isGhost
      });
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.userData = { type: 'beam', id: beam.id };
      mesh.renderOrder = isGhost ? 1 : 4;
      group.add(mesh);

      const edgeGeo = new THREE.EdgesGeometry(boxGeo);
      const edgeMat = new THREE.LineBasicMaterial({
        color: isSelected ? 0x38bdf8 : 0x94a3b8,
        transparent: true,
        opacity: isGhost ? 0.16 : (isSelected ? 1 : 0.88),
        depthTest: !isSelected,
        depthWrite: !isGhost
      });
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      edges.name = 'beamEdges';
      edges.renderOrder = isSelected ? 78 : (isGhost ? 2 : 5);
      group.add(edges);

      return group;
    }

    function syncBadges() {
      const snap = global.HashinState.getSnapshot();
      const showBadges = world.getViewMode() === 'plan';
      const beams = (snap.doc && Array.isArray(snap.doc.beams)) ? snap.doc.beams : [];
      const activeIds = new Set();

      if (!showBadges) {
        badgePool.forEach((el) => { el.hidden = true; });
        return;
      }

      for (let i = 0; i < beams.length; i += 1) {
        const b = beams[i];
        const id = b.id || ('bm_' + i);
        activeIds.add(id);

        let el = badgePool.get(id);
        if (!el) {
          el = document.createElement('span');
          el.className = 'beam-code-badge';
          labelLayer.appendChild(el);
          badgePool.set(id, el);
        }

        const isSel = snap.selectedId === b.id;
        const label = b.code || ('B' + (i + 1));
        el.textContent = label;
        el.dataset.beamId = id;
        el.dataset.beamCode = label;
        el.classList.toggle('selected', isSel);

        const s = b.start || { x: 0, y: 0 };
        const e = b.end || { x: 0, y: 0 };
        const mx = ((Number(s.x) || 0) + (Number(e.x) || 0)) * 0.5;
        const my = ((Number(s.y) || 0) + (Number(e.y) || 0)) * 0.5;
        const ceilZ = Number(b.ceilingMm) || 2400;
        const sc = projectPoint(mx, my, ceilZ + 12);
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
      clearGroup(beamGroup);
      const snap = global.HashinState.getSnapshot();
      const beams = (snap.doc && Array.isArray(snap.doc.beams)) ? snap.doc.beams : [];
      const walls = (snap.doc && Array.isArray(snap.doc.walls)) ? snap.doc.walls : [];
      const selectedWall = walls.find((w) => w.id === snap.selectedId) || null;
      const inWallElevIsolate = snap.viewMode === 'elevation' && Boolean(selectedWall);
      const isGhost = Boolean(snap.ghostMode);
      const isPlan = snap.viewMode === 'plan';

      for (let i = 0; i < beams.length; i += 1) {
        const b = beams[i];
        if (inWallElevIsolate && !isGhost) continue;
        const isSel = snap.selectedId === b.id;
        beamGroup.add(makeBeamObject(b, isSel, inWallElevIsolate && isGhost, isPlan));
      }

      syncBadges();
      world.scheduleRender();
    }

    function hitTestBeam(clientX, clientY) {
      const rect = world.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, world.getActiveCamera());
      const hits = raycaster.intersectObjects(beamGroup.children, true);
      for (let i = 0; i < hits.length; i += 1) {
        let obj = hits[i].object;
        while (obj) {
          if (obj.userData && obj.userData.type === 'beam' && obj.userData.id) {
            return obj.userData.id;
          }
          obj = obj.parent;
        }
      }
      return null;
    }

    function deleteBeamById(beamId) {
      if (!beamId) return false;
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      const idx = (nextDoc.beams || []).findIndex((b) => b.id === beamId);
      if (idx < 0) return false;
      const removedCode = nextDoc.beams[idx].code || '보';
      nextDoc.beams.splice(idx, 1);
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
      hitTestBeam: hitTestBeam,
      findBeamById: findBeamById,
      getSelectedBeam: () => findBeamById(global.HashinState.getSnapshot().selectedId),
      deleteSelectedBeam: () => deleteBeamById(global.HashinState.getSnapshot().selectedId),
      deleteBeamById: deleteBeamById,
      getDebugState: () => {
        const snap = global.HashinState.getSnapshot();
        const sel = findBeamById(snap.selectedId);
        let dashedCount = 0;
        let sampleOpacity = null;
        beamGroup.children.forEach((g) => {
          if (g.getObjectByName('beamDashedFootprint')) dashedCount += 1;
          if (sampleOpacity === null && g.children[0] && g.children[0].material) {
            sampleOpacity = g.children[0].material.opacity;
          }
        });
        return {
          renderedCount: beamGroup.children.length,
          dashedCount: dashedCount,
          selectedCode: sel ? sel.code : null,
          visibleBadges: Array.from(badgePool.values()).filter((el) => !el.hidden).map((el) => el.textContent),
          sampleOpacity: sampleOpacity
        };
      },
      dispose: function () {
        unsubRender();
        clearGroup(beamGroup);
        world.scene.remove(beamGroup);
        badgePool.forEach((el) => el.remove());
        badgePool.clear();
      }
    };
  }

  global.HashinBeamView = { createBeamView: createBeamView };
})(window);
