(function (global) {
  'use strict';

  const CORNER_SNAP_TOL_MM = 5;

  function createOpeningDrafter(world, interact, options) {
    const THREE = global.THREE;
    const opts = options || {};
    const showToast = typeof opts.showToast === 'function' ? opts.showToast : function () {};

    const previewGroup = new THREE.Group();
    previewGroup.name = 'openingDraftPreview';
    world.scene.add(previewGroup);

    let kind = 'door'; // 'door' | 'window' | 'open'
    let widthMm = 900;
    let heightMm = 2100;
    let sillMm = 0;

    function isActive() {
      const s = global.HashinState.getSnapshot();
      return s.appMode === 'measure' && s.activeTool === 'opening';
    }

    function clearPreview() {
      if (global.HashinGeometry && typeof global.HashinGeometry.clearGroup === 'function') {
        global.HashinGeometry.clearGroup(previewGroup);
      }
      previewGroup.visible = false;
      world.scheduleRender();
    }

    function setKind(next) {
      kind = next === 'window' ? 'window' : (next === 'open' ? 'open' : 'door');
      if (kind === 'door') {
        widthMm = 900;
        heightMm = 2100;
        sillMm = 0;
      } else if (kind === 'window') {
        widthMm = 1200;
        heightMm = 1200;
        sillMm = 900;
      } else {
        widthMm = 1200;
        heightMm = 2100;
        sillMm = 0;
      }
      clearPreview();
      return getConfig();
    }

    function getConfig() {
      return { kind, widthMm, heightMm, sillMm };
    }

    function setWidthMm(v) {
      widthMm = Math.max(200, Math.min(5000, Math.round(Number(v) || (kind === 'door' ? 900 : 1200))));
      return widthMm;
    }

    function setHeightMm(v) {
      heightMm = Math.max(200, Math.min(5000, Math.round(Number(v) || (kind === 'door' ? 2100 : 1200))));
      return heightMm;
    }

    function setSillMm(v) {
      sillMm = Math.max(0, Math.min(4000, Math.round(Number(v) || 0)));
      return sillMm;
    }

    function ptsNear(a, b, tol) {
      if (!a || !b) return false;
      return Math.hypot((Number(a.x) || 0) - (Number(b.x) || 0), (Number(a.y) || 0) - (Number(b.y) || 0)) <= tol;
    }

    function getEndClearances(wall, walls) {
      const hostThick = Math.max(60, Number(wall.thicknessMm) || 120);
      let startClear = 0;
      let endClear = 0;
      const list = Array.isArray(walls) ? walls : [];
      for (let i = 0; i < list.length; i += 1) {
        const ow = list[i];
        if (!ow || ow.id === wall.id) continue;
        const otherThick = Math.max(60, Number(ow.thicknessMm) || 120);
        const halfMax = Math.max(hostThick, otherThick) * 0.5;
        if (ptsNear(wall.p1, ow.p1, CORNER_SNAP_TOL_MM) || ptsNear(wall.p1, ow.p2, CORNER_SNAP_TOL_MM)) {
          startClear = Math.max(startClear, halfMax);
        }
        if (ptsNear(wall.p2, ow.p1, CORNER_SNAP_TOL_MM) || ptsNear(wall.p2, ow.p2, CORNER_SNAP_TOL_MM)) {
          endClear = Math.max(endClear, halfMax);
        }
      }
      return { startClear, endClear };
    }

    function hasOpeningOverlap(wallId, offsetMm, wMm, openings, excludeId) {
      const list = Array.isArray(openings) ? openings : [];
      const targetId = String(wallId || '');
      if (!targetId) return false;
      const aMin = Number(offsetMm) - Number(wMm) * 0.5;
      const aMax = Number(offsetMm) + Number(wMm) * 0.5;
      for (let i = 0; i < list.length; i += 1) {
        const o = list[i];
        if (!o || (excludeId && String(o.id) === String(excludeId)) || String(o.wallId || '') !== targetId) continue;
        const ow = Math.max(200, Number(o.widthMm) || 900);
        const oOff = Number(o.offsetMm) || 0;
        const bMin = oOff - ow * 0.5;
        const bMax = oOff + ow * 0.5;
        // Strict overlap > 1mm blocked; exact touching (0mm gap) allowed
        if (aMin < bMax - 1 && bMin < aMax - 1) return true;
      }
      return false;
    }

    function projectOntoWall(wall, pt, allWalls, allOpenings) {
      const doc = global.HashinState.getSnapshot().doc || {};
      const walls = Array.isArray(allWalls) ? allWalls : (Array.isArray(doc.walls) ? doc.walls : []);
      const openings = Array.isArray(allOpenings) ? allOpenings : (Array.isArray(doc.openings) ? doc.openings : []);
      const b = global.HashinOpeningView.getWallBasis(wall);
      const rawOff = (pt.x - b.p1.x) * b.ux + (pt.y - b.p1.y) * b.uy;
      const { startClear, endClear } = getEndClearances(wall, walls);
      const wEff = Math.round(widthMm);
      const minOff = startClear + wEff * 0.5;
      const maxOff = b.len - endClear - wEff * 0.5;

      let cornerBlocked = false;
      let offsetMm;
      if (maxOff < minOff) {
        cornerBlocked = true;
        offsetMm = Math.round(b.len * 0.5);
      } else {
        offsetMm = Math.round(Math.max(minOff, Math.min(maxOff, rawOff)));
      }

      const overlap = hasOpeningOverlap(wall.id, offsetMm, wEff, openings);
      const invalid = cornerBlocked || overlap;
      const invalidReason = cornerBlocked
        ? '벽이 너무 짧아 개구부를 배치할 수 없습니다'
        : (overlap ? '기존 개구부와 겹쳐 배치할 수 없습니다' : '');

      return {
        wall,
        offsetMm,
        widthMm: wEff,
        startClear,
        endClear,
        x: b.p1.x + b.ux * offsetMm,
        y: b.p1.y + b.uy * offsetMm,
        ang: b.ang,
        cornerBlocked,
        overlap,
        invalid,
        invalidReason
      };
    }

    function findWallSnap(clientX, clientY) {
      const doc = global.HashinState.getSnapshot().doc || {};
      const walls = Array.isArray(doc.walls) ? doc.walls : [];
      const openings = Array.isArray(doc.openings) ? doc.openings : [];
      if (!walls.length) return null;

      // 1. Direct raycast against wall meshes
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
            if (obj.userData && obj.userData.type === 'opening') break;
            if (obj.userData && obj.userData.type === 'wall' && obj.userData.id) {
              const w = walls.find((x) => String(x.id) === String(obj.userData.id));
              if (w && hits[i].point) return projectOntoWall(w, hits[i].point, walls, openings);
            }
            obj = obj.parent;
          }
        }
      }

      // 2. Fallback: floor plane nearest wall within 600mm
      const floorHit = interact.raycastFloorMm(clientX, clientY);
      if (!floorHit) return null;
      let bestWall = null;
      let bestDist = 600;
      for (let i = 0; i < walls.length; i += 1) {
        const w = walls[i];
        const b = global.HashinOpeningView.getWallBasis(w);
        const t = Math.max(0, Math.min(1, ((floorHit.x - b.p1.x) * b.ux + (floorHit.y - b.p1.y) * b.uy) / b.len));
        const px = b.p1.x + b.ux * b.len * t;
        const py = b.p1.y + b.uy * b.len * t;
        const dist = Math.hypot(floorHit.x - px, floorHit.y - py);
        if (dist <= bestDist) {
          bestDist = dist;
          bestWall = w;
        }
      }
      return bestWall ? projectOntoWall(bestWall, floorHit, walls, openings) : null;
    }

    function renderPreview(snapHit) {
      clearPreview();
      if (!snapHit) return;
      previewGroup.visible = true;
      const isBad = Boolean(snapHit.invalid);
      const color = isBad ? 0xef4444 : (kind === 'door' ? 0xfbbf24 : (kind === 'open' ? 0xcbd5e1 : 0x38bdf8));
      const thick = (Number(snapHit.wall.thicknessMm) || 120) + 18;
      const cz = sillMm + heightMm * 0.5;
      const boxGeo = new THREE.BoxGeometry(snapHit.widthMm, thick, heightMm);
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: isBad ? 0.44 : 0.34,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.position.set(snapHit.x, snapHit.y, cz);
      mesh.rotation.z = snapHit.ang;
      mesh.renderOrder = 72;
      mesh.userData = { invalid: isBad, color: isBad ? '#ef4444' : (kind === 'door' ? '#fbbf24' : (kind === 'open' ? '#cbd5e1' : '#38bdf8')) };
      previewGroup.add(mesh);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(boxGeo),
        new THREE.LineBasicMaterial({ color, depthTest: false })
      );
      edges.position.copy(mesh.position);
      edges.rotation.copy(mesh.rotation);
      edges.renderOrder = 74;
      previewGroup.add(edges);
      world.scheduleRender();
    }

    function commitAtSnap(snapHit) {
      if (!snapHit || !snapHit.wall) return false;
      const snap = global.HashinState.getSnapshot();
      const nextDoc = JSON.parse(JSON.stringify(snap.doc));
      if (!Array.isArray(nextDoc.openings)) nextDoc.openings = [];
      const walls = Array.isArray(nextDoc.walls) ? nextDoc.walls : [];
      const freshWall = walls.find((w) => w.id === snapHit.wall.id) || snapHit.wall;
      const freshBasis = global.HashinOpeningView.getWallBasis(freshWall);
      const { startClear, endClear } = getEndClearances(freshWall, walls);
      const wEff = Math.round(snapHit.widthMm || widthMm);
      const minOff = startClear + wEff * 0.5;
      const maxOff = freshBasis.len - endClear - wEff * 0.5;

      if (maxOff < minOff) {
        const msg = '벽이 너무 짧아 개구부를 배치할 수 없습니다';
        renderPreview(Object.assign({}, snapHit, { invalid: true, cornerBlocked: true, invalidReason: msg }));
        showToast(msg);
        return false;
      }

      const safeOffset = Math.round(Math.max(minOff, Math.min(maxOff, Number(snapHit.offsetMm) || freshBasis.len * 0.5)));
      if (hasOpeningOverlap(freshWall.id, safeOffset, wEff, nextDoc.openings)) {
        const msg = '기존 개구부와 겹쳐 배치할 수 없습니다';
        renderPreview(Object.assign({}, snapHit, { offsetMm: safeOffset, invalid: true, overlap: true, invalidReason: msg }));
        showToast(msg);
        return false;
      }

      const code = global.HashinSchema.nextOpeningCode(nextDoc.openings, kind);
      nextDoc.openings.push({
        id: global.HashinSchema.generateId('opn'),
        code,
        kind,
        type: kind,
        wallId: freshWall.id,
        offsetMm: safeOffset,
        widthMm: wEff,
        heightMm,
        sillMm,
        shape: 'rect',
        casingMm: 0,
        swingSide: 'front',
        hingeSide: 'left'
      });
      if (!global.HashinState.setDocument(nextDoc, { reason: 'doc' })) return false;
      showToast(code + ' 배치 (' + wEff + '×' + heightMm + ')');
      clearPreview();
      return true;
    }

    function handleHover(clientX, clientY) {
      if (!isActive()) return;
      renderPreview(findWallSnap(clientX, clientY));
    }

    function handleTap(clientX, clientY) {
      if (!isActive()) return false;
      clearPreview();
      const hit = findWallSnap(clientX, clientY);
      if (!hit) {
        showToast('벽 위를 탭해 개구부를 배치하세요');
        return false;
      }
      return commitAtSnap(hit);
    }

    function onKeyDown(e) {
      if (e.key === 'Escape' && isActive()) {
        clearPreview();
        global.HashinState.setActiveTool('select');
        showToast('선택 도구 활성');
      }
    }
    global.addEventListener('keydown', onKeyDown);

    return {
      isActive,
      setKind,
      getConfig,
      setWidthMm,
      setHeightMm,
      setSillMm,
      getEndClearances,
      hasOpeningOverlap,
      projectOntoWall,
      findWallSnap,
      renderPreview,
      commitAtSnap,
      handleHover,
      handleTap,
      clearPreview,
      isPreviewVisible: () => Boolean(previewGroup.visible && previewGroup.children.length > 0),
      getPreviewState: () => {
        const mesh = previewGroup.children[0];
        return {
          visible: Boolean(previewGroup.visible && mesh),
          invalid: Boolean(mesh && mesh.userData && mesh.userData.invalid),
          color: mesh && mesh.userData ? mesh.userData.color : null
        };
      },
      refresh: () => { if (!isActive()) clearPreview(); },
      dispose: () => {
        global.removeEventListener('keydown', onKeyDown);
        clearPreview();
        world.scene.remove(previewGroup);
      }
    };
  }

  global.HashinOpeningDraft = {
    createOpeningDrafter,
    checkResizeValidity: function (wall, allWalls, openings, op, nextWidthMm) {
      if (!wall || !op) return { ok: false, reason: '개구부를 찾을 수 없습니다' };
      const hostThick = Math.max(60, Number(wall.thicknessMm) || 120);
      const p1 = wall.p1 || { x: 0, y: 0 }, p2 = wall.p2 || { x: 0, y: 0 };
      const len = Math.max(1, Math.hypot((Number(p2.x) || 0) - (Number(p1.x) || 0), (Number(p2.y) || 0) - (Number(p1.y) || 0)));
      const near = (a, b) => a && b && Math.hypot((Number(a.x) || 0) - (Number(b.x) || 0), (Number(a.y) || 0) - (Number(b.y) || 0)) <= CORNER_SNAP_TOL_MM;
      let sc = 0, ec = 0;
      (allWalls || []).forEach((ow) => {
        if (!ow || ow.id === wall.id) return;
        const hm = Math.max(hostThick, Math.max(60, Number(ow.thicknessMm) || 120)) * 0.5;
        if (near(p1, ow.p1) || near(p1, ow.p2)) sc = Math.max(sc, hm);
        if (near(p2, ow.p1) || near(p2, ow.p2)) ec = Math.max(ec, hm);
      });
      const wEff = Math.round(nextWidthMm);
      const off = Number(op.offsetMm) || len * 0.5;
      if (off - wEff * 0.5 < sc - 1 || off + wEff * 0.5 > len - ec + 1) {
        return { ok: false, reason: '벽 길이 또는 코너 여유 공간을 초과합니다' };
      }
      const aMin = off - wEff * 0.5, aMax = off + wEff * 0.5;
      const hit = (openings || []).some((o) => {
        if (!o || String(o.id) === String(op.id) || String(o.wallId || '') !== String(wall.id)) return false;
        const ow = Math.max(200, Number(o.widthMm) || 900), oo = Number(o.offsetMm) || 0;
        return aMin < oo + ow * 0.5 - 1 && oo - ow * 0.5 < aMax - 1;
      });
      if (hit) return { ok: false, reason: '기존 개구부와 겹쳐 폭을 변경할 수 없습니다' };
      return { ok: true, reason: '' };
    }
  };
})(window);
