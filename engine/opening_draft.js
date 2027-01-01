(function (global) {
  'use strict';

  function createOpeningDrafter(world, interact, options) {
    const THREE = global.THREE;
    const opts = options || {};
    const showToast = typeof opts.showToast === 'function' ? opts.showToast : function () {};

    const previewGroup = new THREE.Group();
    previewGroup.name = 'openingDraftPreview';
    world.scene.add(previewGroup);

    let kind = 'door'; // 'door' | 'window'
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
      kind = next === 'window' ? 'window' : 'door';
      if (kind === 'door') {
        widthMm = 900;
        heightMm = 2100;
        sillMm = 0;
      } else {
        widthMm = 1200;
        heightMm = 1200;
        sillMm = 900;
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

    function projectOntoWall(wall, pt) {
      const b = global.HashinOpeningView.getWallBasis(wall);
      const rawOff = (pt.x - b.p1.x) * b.ux + (pt.y - b.p1.y) * b.uy;
      const wEff = Math.min(widthMm, b.len);
      const offsetMm = Math.max(wEff * 0.5, Math.min(b.len - wEff * 0.5, rawOff));
      return {
        wall,
        offsetMm: Math.round(offsetMm),
        widthMm: Math.round(wEff),
        x: b.p1.x + b.ux * offsetMm,
        y: b.p1.y + b.uy * offsetMm,
        ang: b.ang
      };
    }

    function findWallSnap(clientX, clientY) {
      const doc = global.HashinState.getSnapshot().doc || {};
      const walls = Array.isArray(doc.walls) ? doc.walls : [];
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
            if (obj.userData && obj.userData.type === 'wall' && obj.userData.id) {
              const w = walls.find((x) => x.id === obj.userData.id);
              if (w && hits[i].point) return projectOntoWall(w, hits[i].point);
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
      return bestWall ? projectOntoWall(bestWall, floorHit) : null;
    }

    function renderPreview(snapHit) {
      clearPreview();
      if (!snapHit) return;
      previewGroup.visible = true;
      const thick = (Number(snapHit.wall.thicknessMm) || 120) + 14;
      const cz = sillMm + heightMm * 0.5;
      const boxGeo = new THREE.BoxGeometry(snapHit.widthMm, thick, heightMm);
      const mat = new THREE.MeshBasicMaterial({
        color: kind === 'door' ? 0xfbbf24 : 0x38bdf8,
        transparent: true,
        opacity: 0.34,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.position.set(snapHit.x, snapHit.y, cz);
      mesh.rotation.z = snapHit.ang;
      mesh.renderOrder = 72;
      previewGroup.add(mesh);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(boxGeo),
        new THREE.LineBasicMaterial({ color: kind === 'door' ? 0xfbbf24 : 0x38bdf8, depthTest: false })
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
      const code = global.HashinSchema.nextOpeningCode(nextDoc.openings, kind);
      nextDoc.openings.push({
        id: global.HashinSchema.generateId('opn'),
        code,
        kind,
        type: kind,
        wallId: snapHit.wall.id,
        offsetMm: snapHit.offsetMm,
        widthMm: snapHit.widthMm,
        heightMm,
        sillMm,
        swingSide: 'front',
        hingeSide: 'left'
      });
      if (!global.HashinState.setDocument(nextDoc, { reason: 'doc' })) return false;
      showToast(code + ' 배치 (' + snapHit.widthMm + '×' + heightMm + ')');
      clearPreview();
      return true;
    }

    function handleHover(clientX, clientY) {
      if (!isActive()) return;
      renderPreview(findWallSnap(clientX, clientY));
    }

    function handleTap(clientX, clientY) {
      if (!isActive()) return false;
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
      findWallSnap,
      commitAtSnap,
      handleHover,
      handleTap,
      clearPreview,
      isPreviewVisible: () => Boolean(previewGroup.visible && previewGroup.children.length > 0),
      refresh: () => { if (!isActive()) clearPreview(); },
      dispose: () => {
        global.removeEventListener('keydown', onKeyDown);
        clearPreview();
        world.scene.remove(previewGroup);
      }
    };
  }

  global.HashinOpeningDraft = { createOpeningDrafter };
})(window);
